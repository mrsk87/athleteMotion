/** Estado inicial do componente da câmara. */

import { MultiImageAnalysisManager } from './modules/multiImageAnalysisManager';
import { DEFAULT_POSTURE, resolveTargets } from './modules/postureMode';
import { markRaw } from 'vue';

export function createInitialState() {
  return {
    isAnalyzing: true,
    selectedVisionEngine: 'mediapipe_wasm',
    availableVisionEngines: [],
    currentSide: 'left',
    viewPlane: 'sagittal',
    facingMode: 'environment',
    videoDevices: [],
    selectedDeviceId: '',
    audioEnabled: false,
    voiceEnabled: false,
    toastMessage: '',
    cameraError: '',
    cameraLoading: false,
    recordedSnapshotsCount: 0,
    snapshotsBuffer: [],
    showDebugModal: false,
    // Barra de ferramentas avançadas recolhida por omissão para limpar o ruído visual do ecrã
    showAdvancedTools: false,
    // Painel de ferramentas e controlos (Enquadramento, Alertas, Leitura, Órbita, CromaTrack) recolhível com setinha
    isControlsBarCollapsed: (() => {
      try {
        const saved = localStorage.getItem('athleteMotion_controls_collapsed');
        return saved !== null ? saved === 'true' : true;
      } catch {
        return true;
      }
    })(),
    // Posição do HUD de Telemetria: 'top' (Fora do vídeo, topo), 'bottom' (Fora do vídeo, base), 'overlay' (Sobreposto ao vídeo), 'hidden' (Oculto)
    hudPosition: (() => {
      try {
        const saved = localStorage.getItem('athleteMotion_hud_position');
        return saved && ['top', 'bottom', 'overlay', 'hidden'].includes(saved) ? saved : 'top';
      } catch {
        return 'top';
      }
    })(),
    debugLogs: [],
    cameraFps: 0,
    aiFps: 0,
    activeDeviceLabel: '',
    videoResolution: '',
    mediaPipeStatusText: 'A aguardar câmara...',
    mediaPipeStatusClass: 'status-idle',
    hasDetectedPose: false,
    smoothingLevel: 'ultra',
    focusTarget: 'all',
    showMarkerMenu: false,
    isManualCalibrating: false,
    manualCalibratingJoint: '',
    hasManualMarkers: false,
    hoverCrosshair: null,
    currentRpm: 0,
    lastBdcKneeAngle: null,
    bdcFlashActive: false,
    kopsResult: null,
    frontalResult: null,
    livePsi: 86.0,
    saddleDropCm: null,
    bleData: { connected: false, deviceName: '', powerWatts: null, cadenceRpm: null, heartRateBpm: null },
    bilateralTesting: false,
    bilateralStep: 'idle',
    bilateralCountdown: 20,
    bilateralResults: [],
    liveAngles: { joelho: null, costas: null, braco: null, tornozelo: null, cabeca: null, anca: null, antebraco: null },
    targets: resolveTargets({ posture: DEFAULT_POSTURE, ridingStyle: 'road' }),
    /** Postura em vigor: 'upright' (estrada) ou 'aero' (barras de contra-relógio). */
    posture: DEFAULT_POSTURE,
    /** Como chegou aqui: 'default' (por omissão), 'auto' (detetada) ou 'manual' (escolhida). */
    postureSource: 'default',
    /** Última avaliação do detetor (sinais, pontuações e razões). */
    postureDetection: null,
    /** Pergunta de confirmação visível: "atleta está em posição aero?" */
    showPosturePrompt: false,
    isFullBodyVisible: false,
    missingBodyParts: [],
    wheelPoints: [],
    videoSourceMode: 'camera',
    uploadedVideoFile: null,
    uploadedVideoName: '',
    uploadedVideoSizeMb: 0,
    videoCurrentTime: 0,
    videoDuration: 0,
    isVideoPlaying: false,
    videoPlaybackRate: 1.0,
    playbackDirection: 'forward',
    isReversePlaying: false,
    autoSlowdownEnabled: true,
    autoSlowdownSpeed: 0.25,
    isAutoSlowedDown: false,
    videoSamplesHistory: [],
    // De onde vem a curva do gráfico: 'scan' (varrimento integral, cobre o vídeo todo) ou 'live'.
    chartHasSamples: false,
    // Resumo da dinâmica do pé (voltas, sentido, diâmetro); null enquanto não houver órbita.
    footOrbitSummary: null,
    // Rastreio da órbita do pé ligado por omissão (o seletor no cartão do gráfico desliga-o).
    showFootOrbit: true,
    // Guias de correção e setas de deslocamento desligadas por omissão para não sobrecarregar o vídeo
    showTargetGuides: false,
    videoCapturedFrames: [],
    isExportingGif: false,
    isExportingClip: false,
    bdcAnglesHistory: [],
    isFlippedHorizontal: false,
    loopRange: { start: 0, end: 0, enabled: false },
    isInfiniteLoopActive: true,
    // Entradas de tempo do intervalo A-B (aceitam "20", "20.5" ou "1:20").
    loopAInput: '',
    loopBInput: '',
    /** Arrasto em curso na barra temporal (dois pontos: início e fim do intervalo). */
    isTimelineDragging: false,
    /** Sessão de arrasto (não é lida por nenhum template: só guarda a origem do gesto). */
    timelineDragSession: null,
    /** A reprodução estava a andar quando o arrasto começou na barra? */
    wasPlayingBeforeTimelineDrag: false,
    /** Intervalo provisório enquanto o dedo/rato arrasta (desenhado na barra antes de aplicar). */
    loopPreviewRange: null,
    /**
     * Clique ao estilo VLC: o primeiro clique fixa o ponto A (fica aqui pendente) e o
     * segundo escolhe o ponto B e fecha o intervalo. `null` = nada por fechar.
     */
    timelineClickStart: null,
    /** Instante sob o ponteiro (leitura da régua para escolher os pontos com rigor). */
    timelineHoverTime: null,
    /** Aviso de como escolher o intervalo, mostrado depois do primeiro arrasto. */
    timelineHintSeen: false,
    showTuningReportModal: false,
    imageAnalysisMgr: markRaw(new MultiImageAnalysisManager()),
    // O gestor de fotos é `markRaw` (não reativo). Este contador é incrementado em cada
    // mutação e serve de dependência reativa explícita para as computed da galeria.
    imageRevision: 0,
    isAnalyzingSingleImage: false,
    /**
     * Estado da estabilização de uma foto (múltiplas passagens até ao ponto médio).
     * Enquanto isto estiver preenchido, a interface diz em que passagem vai e NÃO desenha traço
     * corporal: o desenho só aparece depois de os cálculos fecharem sobre o ponto médio.
     */
    imageStabilization: null,
    showMultiPositionModal: false,
    isRangeScrubbing: false,
    // --- Análise integral do vídeo (prescrição final única) ---
    athleteProfile: { weightKg: '', shoeSizeEu: '', waistCm: '', heightCm: '', inseamCm: '', cleatPosition: '' },
    showProfileModal: false,
    profilePendingAction: null,
    isFullVideoScanRunning: false,
    videoScanProgress: { percent: 0, stage: 'idle', scannedSeconds: 0, totalSeconds: 0, samples: 0, failures: 0, elapsedMs: 0 },
    videoScanSummary: null,
    videoFinalPrescription: null,
    // --- CromaTrack: estado visível na interface ---
    // (a deteção e a fusão vivem em campos não reativos: correm a cada fotograma e não fazem
    //  sentido no sistema de reatividade do Vue. Só o resumo abaixo é reativo.)
    chromaEnabled: false,
    chromaSingleColor: false,
    chromaStats: { blobs: 0, ms: 0, joints: 0 },
  };
}
