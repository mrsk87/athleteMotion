/** Converte os pontos devolvidos pelo backend para os 33 pontos do MediaPipe. */

const LANDMARK_COUNT = 33;
const NOSE_INDEX = 0;
const NOSE_VISIBILITY = 0.8;

/** Articulações com lado: posição no MediaPipe e visibilidade a usar quando o backend não a envia. */
const PAIRED_JOINTS = [
  { name: 'ear', left: 7, right: 8, visibility: 0.8 },
  { name: 'shoulder', left: 11, right: 12, visibility: 0.9 },
  { name: 'elbow', left: 13, right: 14, visibility: 0.9 },
  { name: 'wrist', left: 15, right: 16, visibility: 0.9 },
  { name: 'hip', left: 23, right: 24, visibility: 0.9 },
  { name: 'knee', left: 25, right: 26, visibility: 0.9 },
  { name: 'ankle', left: 27, right: 28, visibility: 0.9 },
  { name: 'heel', left: 29, right: 30, visibility: 0.85 },
  { name: 'toe', left: 31, right: 32, visibility: 0.85 },
];

/** A orelha fica de fora: só o corpo é copiado para o lado que a câmara não vê. */
const MIRRORED_JOINTS = PAIRED_JOINTS.filter(({ name }) => name !== 'ear');

const toPoint = (point, defaultVisibility) => ({
  x: point.x,
  y: point.y,
  z: 0,
  visibility: point.visibility ?? defaultVisibility,
});

const isMissing = (point) => point.visibility < 0.2 || (point.x === 0 && point.y === 0);

/** Sem isto, o lado oculto seria desenhado no canto da imagem (0, 0). */
function fillHiddenSide(landmarks, side) {
  const hiddenSide = side === 'left' ? 'right' : 'left';
  MIRRORED_JOINTS.forEach((joint) => {
    const visible = landmarks[joint[side]];
    if (visible.visibility > 0.3 && isMissing(landmarks[joint[hiddenSide]])) {
      landmarks[joint[hiddenSide]] = { x: visible.x, y: visible.y, z: -0.05, visibility: 0.35 };
    }
  });
}

/**
 * @param {object} points Pontos do backend, com lado ("left_knee") ou sem ele ("knee").
 * @param {'left'|'right'} side Lado do atleta virado para a câmara; os pontos sem lado pertencem-lhe.
 */
export function toMediaPipeLandmarks(points, side = 'left') {
  const visibleSide = side === 'left' ? 'left' : 'right';
  const landmarks = Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));

  const nose = points.nose || points.ear;
  if (nose) landmarks[NOSE_INDEX] = toPoint(nose, NOSE_VISIBILITY);

  PAIRED_JOINTS.forEach((joint) => {
    ['left', 'right'].forEach((jointSide) => {
      const point = points[`${jointSide}_${joint.name}`] || (jointSide === visibleSide && points[joint.name]);
      if (point) landmarks[joint[jointSide]] = toPoint(point, joint.visibility);
    });
  });

  fillHiddenSide(landmarks, visibleSide);
  return landmarks;
}
