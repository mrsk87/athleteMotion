/**
 * Cria os gestores usados pelo componente.
 * São marcados com markRaw porque a reatividade do Vue provocava fugas de memória no MediaPipe.
 */

import { audioService } from './../../services/audioFeedback';
import { ChromaMarkerTracker } from './../../services/chroma/chromaMarkerTracker';
import { FrontalPlaneAnalyzer } from './../../services/frontalPlaneAnalyzer';
import { KopsAnalyzer } from './../../services/kopsAnalyzer';
import { LandmarkSmoother } from './../../services/landmarkSmoother';
import { ManualMarkerTracker } from './../../services/manualMarkerTracker';
import { PedalStrokeTracker } from './../../services/pedalStrokeTracker';
import { PolarPlotter } from './../../services/polarPlotter';
import { SpatialCalibrator } from './../../services/spatialCalibrator';
import { VideoClipRecorder } from './../../services/videoClipRecorder';
import { BilateralWizard } from './modules/bilateralWizard';
import { CameraDeviceManager } from './modules/cameraDeviceManager';
import { createChromaState } from './modules/chromaFusion';
import { DebugLogger } from './modules/debugLogger';
import { FootOrbitTrace } from './modules/footOrbitTrace';
import { GifFramePlanner } from './modules/gifFramePlanner';
import { MotionSlowdownDetector } from './modules/motionSlowdown';
import { PosePipelineRunner } from './modules/posePipelineRunner';
import { DEFAULT_POSTURE, isValidPosture } from './modules/postureMode';
import { ScrubberController } from './modules/scrubberController';
import { VideoUploadManager } from './modules/videoUploadManager';
import { WheelCalibratorHandler } from './modules/wheelCalibratorHandler';
import { markRaw } from 'vue';

/** Postura guardada, câmara, suavização e analisadores. */
function createTrackers(vm) {
  // Janela deslizante de observações para a deteção de postura. Não é reativa de propósito:
  // é atualizada a cada fotograma e não deve provocar re-render.
  vm._postureFrames = [];
  vm._postureFrameCounter = 0;
  vm._lastPostureAskAt = 0;
  const storedPosture = vm.loadStoredPosture();
  vm.posture = isValidPosture(storedPosture) ? storedPosture : DEFAULT_POSTURE;
  vm.postureSource = isValidPosture(storedPosture) ? 'manual' : 'default';
  // Gestores e hardware isolados da reatividade do Vue 3 para prevenir vazamento de memória Emscripten
  vm.deviceMgr = markRaw(new CameraDeviceManager());
  vm.smoother = markRaw(new LandmarkSmoother('ultra'));
  vm.manualTracker = markRaw(new ManualMarkerTracker());
  vm.pedalTracker = markRaw(new PedalStrokeTracker(15));
  // Planeador do GIF: decide QUANDO se guarda cada fotograma (reprodução a 10 FPS vs
  // varrimento integral distribuído pelo vídeo todo). Fora da reatividade de propósito.
  vm.gifPlanner = markRaw(new GifFramePlanner());
  vm.kopsAnalyzer = markRaw(new KopsAnalyzer(5.0));
  vm.spatialCalibrator = markRaw(new SpatialCalibrator());
  vm.clipRecorder = markRaw(new VideoClipRecorder(180));
  vm.frontalAnalyzer = markRaw(new FrontalPlaneAnalyzer(10.0));
  vm.polarPlotter = markRaw(new PolarPlotter(24));
}

/** Diagnóstico, câmara lenta, roda e teste bilateral. */
function createToolManagers(vm) {
  vm.debugLogMgr = markRaw(
    new DebugLogger({
      onNewLog: (logs) => {
        vm.debugLogs = [...logs];
      },
    })
  );
  vm.scrubberCtrl = markRaw(
    new ScrubberController(vm.clipRecorder, {
      onRenderFrame: (canvas) => {
        if (vm.ctx) vm.ctx.drawImage(canvas, 0, 0);
      },
      onAnglesUpdate: (angles) => {
        vm.liveAngles = { ...angles };
      },
      onToast: (msg) => vm.showToast(msg),
    })
  );
  vm.wheelHandler = markRaw(
    new WheelCalibratorHandler(vm.spatialCalibrator, {
      onCalibrated: (pxPerMm) => {
        vm.saddleDropCm = 6.4;
        vm.debugLogMgr.addLog('info', `Escala calibrada: ${pxPerMm.toFixed(2)} px/mm`);
      },
      onToast: (msg) => vm.showToast(msg),
    })
  );
  vm.bilateralWiz = markRaw(
    new BilateralWizard({
      onTick: (cd) => {
        vm.bilateralCountdown = cd;
      },
      onStepChange: (step, side) => {
        vm.bilateralStep = step;
        vm.currentSide = side;
      },
      onVoicePrompt: () => audioService.speak(vm.t('turnBikePrompt')),
      onComplete: (results) => {
        vm.bilateralResults = results;
        vm.bilateralTesting = false;
        vm.showToast(vm.t('bilateralDonePrompt') || 'Teste Bilateral concluído com sucesso!', 4000);
      },
    })
  );
}

/** Ciclo de inferência e detetor de movimento. */
function createPoseRunner(vm) {
  vm.poseRunner = markRaw(
    new PosePipelineRunner({
      onResults: (res, frameTime) => vm.onPoseResults(res, frameTime),
      onFpsUpdate: (camFps, aiFps) => {
        vm.cameraFps = camFps;
        vm.aiFps = aiFps;
      },
      onRenderOverlay: (ctx, w, h) => vm.renderOverlayGraphics(ctx, w, h),
      onDebugLog: (type, msg) => vm.debugLogMgr.addLog(type, msg),
    })
  );
  // Detetor de movimento do Auto-Slowdown: estado fora da reatividade do Vue.
  vm.motionDetector = markRaw(new MotionSlowdownDetector());
}

/** Vídeo carregado pelo utilizador. */
function createVideoManager(vm) {
  vm.videoUploadMgr = markRaw(
    new VideoUploadManager({
      onTimeUpdate: (cur, dur) => {
        vm.videoCurrentTime = cur;
        if (dur > 0) {
          vm.videoDuration = dur;
        } else if (vm.$refs.video && Number.isFinite(vm.$refs.video.duration) && vm.$refs.video.duration > 0) {
          vm.videoDuration = vm.$refs.video.duration;
        }
        vm.renderTimelineChart();
      },
      onVideoLoaded: (dur) => {
        const effectiveDur = dur > 0 ? dur : (vm.$refs.video && Number.isFinite(vm.$refs.video.duration) && vm.$refs.video.duration > 0 ? vm.$refs.video.duration : 0);
        vm.videoDuration = effectiveDur;
        vm.videoSamplesHistory = [];
      vm.videoCapturedFrames = [];
      vm.chartHasSamples = false;
      vm.bdcAnglesHistory = [];
      vm.syncLoopInputsFromManager();
        vm.syncLoopStateFromManager();
        // Reprodução fluida a 60 FPS: o vídeo corre no seu framerate nativo enquanto a IA infere
        // de forma assíncrona sem encravar nem estrangular o fluxo de fotogramas.
        vm.poseRunner.setFrameAlignment(false);
        // O gestor de vídeo tem de saber o estado real do Auto-Slowdown: sem isto, o
        // interruptor nascia ligado na interface e desligado no motor, e não fazia nada.
        vm.videoUploadMgr.setAutoSlowdown(vm.autoSlowdownEnabled, vm.autoSlowdownSpeed);
        vm.videoUploadMgr.setUserPlaybackRate(vm.videoPlaybackRate);
        vm.timelineClickStart = null;
        vm.motionDetector.reset();
        vm.smoother.reset();
        // A ordem correta é: ANALISAR tudo primeiro, reproduzir depois. Sem análise
        // completa não há prescrição nenhuma (nem recomendações que vão mudando).
        vm.resetVideoAnalysisState();
        vm.requestFullVideoAnalysis();
      },
      onLoopWrap: () => {
        vm.renderTimelineChart();
      },
      onFramePresented: () => {
        // Um fotograma NOVO está descodificado (seek concluído ou fotograma nativo):
        // redesenha o canvas já. Sem isto, a marcha-atrás (e qualquer seek) ficava
        // dependente do rAF, e um rAF estrangulado deixava a imagem parada.
        vm.poseRunner.drawCurrentFrame();
      },
      onDebugLog: (type, msg) => vm.debugLogMgr.addLog(type, msg),
      onEnded: () => {
        vm.isVideoPlaying = false;
        vm.isReversePlaying = false;
        vm.poseRunner.setReverseMode(false);
      },
      onPlayStateChange: (playing) => {
        vm.isVideoPlaying = playing;
        vm.isReversePlaying = vm.videoUploadMgr.isReversePlaying;
        vm.poseRunner.setReverseMode(vm.isReversePlaying);
      },
      onDirectionChange: (dir) => {
        vm.playbackDirection = dir;
      },
      onAutoSlowdownChange: (active, rate) => {
        vm.isAutoSlowedDown = active;
        vm.videoPlaybackRate = rate;
      },
    })
  );
}

/** CromaTrack e órbita do pé. */
function createChromaAndOrbit(vm) {
  // --- CromaTrack: rastreio por marcadores cromáticos (fora da reatividade) ---
  vm.chromaTracker = markRaw(new ChromaMarkerTracker());
  vm.chromaState = createChromaState();
  vm.chromaPoints = {};
  // pontos fundidos do último fotograma
  vm.chromaBlobs = [];
  // blobs detetados (para diagnóstico/desenho)
  vm.loadChromaPreference();
  // Órbita do pé: rastreio próprio (fora da reatividade — são centenas de pontos por análise).
  vm.footOrbitTrace = markRaw(new FootOrbitTrace());
  vm.loadFootOrbitPreference();
  vm._lastFootOrbitPointAt = 0;
  vm.ctx = null;
  vm.lastSmoothedLandmarks = null;
  vm.consecutiveWarnFrames = 0;
}

export function createManagers(vm) {
  createTrackers(vm);
  createToolManagers(vm);
  createPoseRunner(vm);
  createVideoManager(vm);
  createChromaAndOrbit(vm);
}
