import { computed } from 'vue';
import { POSTURE_AERO, POSTURE_UPRIGHT } from '../../LiveCameraCapture/modules/postureMode';
import { buildWorkbenchRecommendations, loadWorkbenchAthleteForm } from '../modules/workbenchRecommendations';

const STYLE_LABELS = { road: 'Estrada', gravel: 'Gravel', mtb: 'BTT/MTB', tt: 'TT/Triatlo' };
const CARD_THEMES = { ok: 'success', warning: 'warning', danger: 'warning', attention: 'info', missing: 'neutral' };
/** Mínimo de amostras de BDC para preferir o BDC à média global. */
const MIN_BDC_SAMPLES = 3;

/** Junta as amostras recolhidas e os dados do atleta num diagnóstico pronto a mostrar. */
export function useWorkbenchReport(inferenceStore) {
  // Perfil e medidas do passo 1 guardados no dispositivo: a bancada NÃO volta a interrogar o atleta.
  const athleteRecord = loadWorkbenchAthleteForm();
  const athleteForm = athleteRecord.form || {};
  const athleteDataSourceLabel = athleteRecord.sourceLabel;
  const athleteFormHasBikeData = athleteRecord.hasBikeData;

  const ridingStyle = computed(() => athleteForm.riding_style || 'road');
  const styleLabel = computed(() => STYLE_LABELS[ridingStyle.value] || STYLE_LABELS.road);
  // Um perfil de TT/triatlo é uma posição aerodinâmica: os alvos de tronco e cotovelo são outros.
  const posture = computed(() => (ridingStyle.value === 'tt' ? POSTURE_AERO : POSTURE_UPRIGHT));

  /** Amostras recolhidas no ponto morto inferior (6h) — é aí que a altura do selim se mede. */
  const bdcSamples = computed(() => inferenceStore.telemetrySamples.filter((s) => s.isBdc));
  /**
   * Média de uma métrica angular. O joelho e o tornozelo preferem as amostras do BDC (é a definição
   * do alvo); o tronco e o cotovelo são postura e usam todas as amostras.
   */
  const averageAngle = (key, { preferBdc = false, min = null, max = null } = {}) => {
    const source = preferBdc && bdcSamples.value.length >= MIN_BDC_SAMPLES ? bdcSamples.value : inferenceStore.telemetrySamples;
    const valid = source
      .map((sample) => sample[key])
      .filter((value) => typeof value === 'number' && (min === null || value > min) && (max === null || value < max));
    if (!valid.length) return null;
    return valid.reduce((a, b) => a + b, 0) / valid.length;
  };

  const kneeAverage = computed(() => averageAngle('knee', { preferBdc: true, min: 60 }));
  const torsoAverage = computed(() => averageAngle('torso', { min: 10 }));
  const armAverage = computed(() => averageAngle('arm', { min: 20 }));
  const ankleAverage = computed(() => averageAngle('ankle', { preferBdc: true, min: 40, max: 140 }));
  const kneeFromBdc = computed(() => bdcSamples.value.length >= MIN_BDC_SAMPLES);

  const kneeMeasurementText = computed(() => {
    if (kneeAverage.value === null) return 'sem amostras';
    return `${kneeAverage.value.toFixed(1)}° (${kneeFromBdc.value ? `BDC, ${bdcSamples.value.length} amostras` : 'média de todas as amostras'})`;
  });

  /**
   * Diagnóstico completo da bancada: ângulos medidos × dados do atleta e da bicicleta (passo 1).
   * A construção vive em `modules/workbenchRecommendations.js` (testável sem navegador).
   */
  const recommendations = computed(() =>
    buildWorkbenchRecommendations({
      measurements: {
        knee: kneeAverage.value,
        torso: torsoAverage.value,
        elbow: armAverage.value,
        ankle: ankleAverage.value,
      },
      form: athleteForm,
      posture: posture.value,
      ridingStyle: ridingStyle.value,
      dataSource: athleteRecord.source,
    })
  );

  const recommendationCards = computed(() =>
    recommendations.value.cards.map((card) => ({ ...card, theme: CARD_THEMES[card.status] || 'neutral' }))
  );

  /** Notas, limites e o que ficou por verificar (equipamento + antropometria + regime de medição). */
  const recommendationNotices = computed(() => {
    const measurementNote = kneeFromBdc.value
      ? `Extensão do joelho lida com ${bdcSamples.value.length} amostras no BDC (método Holmes, medição estática).`
      : 'Sem amostras suficientes no BDC: a extensão do joelho foi lida na média de todas as amostras — serve de indicador, não de medida estática do método Holmes.';
    const riderNotes = (recommendations.value.riderNotes || []).map(
      (note) => `${note.icon} ${note.label}: ${note.text}`
    );
    const issues = (recommendations.value.profileIssues || []).map((issue) => `⚠️ ${issue.message}`);
    return [measurementNote, ...recommendations.value.notices, ...riderNotes, ...issues];
  });

  return {
    athleteDataSourceLabel,
    athleteFormHasBikeData,
    kneeMeasurementText,
    recommendationCards,
    recommendationNotices,
    ridingStyle,
    styleLabel,
  };
}
