/**
 * Câmara em tempo real e análise de vídeo.
 *
 * Este ficheiro só junta as peças:
 * - state.js: valores iniciais.
 * - managers.js: gestores de câmara, vídeo e inferência.
 * - features/: uma funcionalidade por ficheiro, com os seus `computed` e `methods`.
 * - modules/: cálculo e desenho sem dependência do Vue.
 */

import { useI18n } from './../../i18n';
import { useInferenceStore } from './../../stores/inferenceStore';
import HelpTip from './../common/HelpTip';
import VideoScrubberBar from './components/VideoScrubberBar';
import { athleteProfileFeature } from './features/athleteProfileFeature';
import { cameraFeature } from './features/cameraFeature';
import { chartExportFeature } from './features/chartExportFeature';
import { chromaFeature } from './features/chromaFeature';
import { diagnosticsFeature } from './features/diagnosticsFeature';
import { footOrbitFeature } from './features/footOrbitFeature';
import { hudFeature } from './features/hudFeature';
import { liveAnalysisFeature } from './features/liveAnalysisFeature';
import { loopRangeFeature } from './features/loopRangeFeature';
import { manualMarkersFeature } from './features/manualMarkersFeature';
import { overlayFeature } from './features/overlayFeature';
import { photoAnalysisFeature } from './features/photoAnalysisFeature';
import { photoGalleryFeature } from './features/photoGalleryFeature';
import { postureFeature } from './features/postureFeature';
import { recordingFeature } from './features/recordingFeature';
import { reportsFeature } from './features/reportsFeature';
import { timelineGesturesFeature } from './features/timelineGesturesFeature';
import { videoAnalysisFeature } from './features/videoAnalysisFeature';
import { videoPlaybackFeature } from './features/videoPlaybackFeature';
import { visionEngineFeature } from './features/visionEngineFeature';
import { createManagers } from './managers';
import { createInitialState } from './state';

export default {
  name: 'LiveCameraCapture',
  components: { HelpTip, VideoScrubberBar },
  mixins: [
    athleteProfileFeature,
    cameraFeature,
    chartExportFeature,
    chromaFeature,
    diagnosticsFeature,
    footOrbitFeature,
    hudFeature,
    liveAnalysisFeature,
    loopRangeFeature,
    manualMarkersFeature,
    overlayFeature,
    photoAnalysisFeature,
    photoGalleryFeature,
    postureFeature,
    recordingFeature,
    reportsFeature,
    timelineGesturesFeature,
    videoAnalysisFeature,
    videoPlaybackFeature,
    visionEngineFeature,
  ],
  props: {
    sessionData: { type: Object, default: null },
  },
  emits: ['session-completed'],
  setup() {
    const { t } = useI18n();
    return { t };
  },
  data: createInitialState,
  created() {
    createManagers(this);
  },
  mounted() {
    this.configureModalityTargets();
    this.debugLogMgr.setup();
    this.loadAthleteProfileFromStorage();
    // O passo 1 já pediu peso, sapato, cintura, altura e costura: se vieram com a sessão,
    // entram aqui e a análise arranca sem voltar a interrogar o atleta.
    this.prefillProfileFromSession({ override: true });
    if (this.$refs.video) {
      this.videoUploadMgr.attachVideo(this.$refs.video);
    }
    this.backendInferenceStore = useInferenceStore();
    this.backendInferenceStore
      .fetchEngines()
      .then(() => {
        this.availableVisionEngines = this.backendInferenceStore.availableEngines || [];
      })
      .catch(() => {});
    this.$nextTick(() => this.initPipeline());
  },
  beforeUnmount() {
    this.cancelFullVideoAnalysis();
    this.videoUploadMgr.cleanup();
    this.debugLogMgr.teardown();
    this.poseRunner.destroy();
    this.deviceMgr.stopStream();
    this.bilateralWiz.cancel();
    this.scrubberCtrl.close();
    if (this.backendInferenceStore) {
      this.backendInferenceStore.disconnectWebSocket();
    }
  },
};
