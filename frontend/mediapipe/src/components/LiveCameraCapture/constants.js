/** Constantes partilhadas pelas funcionalidades da câmara. */

/** Posições do cranque usadas para medir a dispersão do tronco entre pedaladas. */
export const STABILITY_POSITIONS = ['tdc', '90deg', 'bdc', '270deg'];

/** Chave de persistência local do perfil do atleta. */
export const ATHLETE_PROFILE_STORAGE_KEY = 'athleteMotion.athleteProfile';

/** Chave de persistência local da postura confirmada (ereta vs aero). */
export const POSTURE_STORAGE_KEY = 'athleteMotion.posture';

/** Chave de persistência local das preferências do CromaTrack (ligado/desligado + paleta). */
export const CHROMA_STORAGE_KEY = 'athleteMotion.chromaTrack';

/** Chave de persistência local do rastreio da órbita do pé (mostrar/ocultar). */
export const FOOT_ORBIT_STORAGE_KEY = 'athleteMotion.footOrbit';

/** Intervalo mínimo entre pontos da órbita ao vivo (ms) — não se guarda o mesmo instante duas vezes. */
export const FOOT_ORBIT_LIVE_INTERVAL_MS = 40;

/** Quantos fotogramas entram na decisão de postura (≈2 s a 30 FPS). */
export const POSTURE_WINDOW_FRAMES = 90;

/** De quanto em quantos fotogramas se reavalia a postura (não a cada fotograma). */
export const POSTURE_EVAL_EVERY_FRAMES = 20;

/** Intervalo máximo entre seeks de pré-visualização enquanto se arrasta o intervalo na barra (ms). */
export const TIMELINE_DRAG_SEEK_INTERVAL_MS = 60;

/** Intervalo mínimo entre perguntas de confirmação (evita insistir com o utilizador). */
export const POSTURE_ASK_COOLDOWN_MS = 60000;
