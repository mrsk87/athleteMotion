/** Reprodução do vídeo: carregar, avançar, recuar e velocidade. */

import { formatTimecode, percentOf } from '../modules/playbackTimeline';

export const videoPlaybackFeature = {
  computed: {
    formattedVideoTime() {
      return formatTimecode(this.videoCurrentTime);
    },

    formattedDuration() {
      const dur = this.videoDuration > 0
        ? this.videoDuration
        : (this.$refs.video && Number.isFinite(this.$refs.video.duration) && this.$refs.video.duration > 0 ? this.$refs.video.duration : 0);
      return formatTimecode(dur);
    },

    formattedMidTime() {
      return formatTimecode((this.videoDuration || 0) / 2);
    },

    playheadPercent() {
      return percentOf(this.videoCurrentTime, this.videoDuration || 1);
    },

    isVideoModeFile() {
      return this.videoSourceMode === 'file';
    },
  },
  methods: {
    triggerVideoFileInput() {
      if (this.$refs.videoFileInput) {
        this.$refs.videoFileInput.value = '';
        this.$refs.videoFileInput.click();
      }
    },

    handleVideoFileUpload(event) {
      const file = event.target.files?.[0];
      if (!file) return;

      this.deviceMgr.stopStream();
      this.poseRunner.stopLoop();

      const loaded = this.videoUploadMgr.loadVideoFile(file);
      if (loaded) {
        this.uploadedVideoFile = file;
        this.uploadedVideoName = file.name;
        this.uploadedVideoSizeMb = Math.round((file.size / (1024 * 1024)) * 10) / 10;
        this.videoSamplesHistory = [];
        this.chartSampleSource = null;
        this.footOrbitTrace.reset();
        this.footOrbitSummary = null;
        this._lastFootOrbitPointAt = 0;
        this.videoCapturedFrames = [];
        this.bdcAnglesHistory = [];
        this.hasDetectedPose = false;

        // Vídeo novo: sentido normal, loop total ligado e intervalo A-B limpo.
        this.isInfiniteLoopActive = true;
        this.playbackDirection = 'forward';
        this.isReversePlaying = false;
        this.loopRange = { start: 0, end: 0, enabled: false };
        this.isRangeScrubbing = false;

        const video = this.$refs.video;
        if (video) {
          video.srcObject = null;
          // O canvas continua a desenhar cada fotograma, mas a INFERÊNCIA durante o
          // varrimento é controlada por ele, uma amostra de cada vez.
          const startLoop = () => {
            this.poseRunner.startLoop(video, this.$refs.canvas, this.ctx, () => this._shouldAnalyzeLive());
          };
          if (video.readyState >= 2) {
            startLoop();
          } else {
            video.oncanplay = () => {
              video.oncanplay = null;
              startLoop();
            };
          }
        }
        this.showToast(`Vídeo carregado: ${file.name} — a seguir, análise integral.`);
      }
    },

    /**
     * O varrimento integral é dono do vídeo (posiciona-o amostra a amostra): avisa em vez de
     * aceitar uma ordem de transporte que os dois emissores de seeks iriam anular um ao outro.
     * @returns {boolean} `true` quando a ordem foi recusada por estar bloqueado.
     */
    warnIfTransportLocked() {
      if (!this.videoUploadMgr.isTransportLocked()) return false;
      this.showToast(
        '⏳ A análise integral está a percorrer o vídeo: os controlos de reprodução ficam livres no fim (ou cancele a análise no painel «Análise Integral do Vídeo»).',
        4500
      );
      return true;
    },

    toggleVideoPlay() {
      if (this.warnIfTransportLocked()) return;
      this.videoUploadMgr.togglePlay();
      this.syncLoopStateFromManager();
    },

    toggleVideoPlayback() {
      this.toggleVideoPlay();
    },

    stepVideoFrame(frames = 1) {
      if (this.warnIfTransportLocked()) return;
      const step = (this.videoUploadMgr?.sourceFrameDuration || (1 / 30)) * frames;
      this.videoUploadMgr.seekRelative(step);
    },

    togglePlaybackDirection() {
      this.setPlaybackDirection(this.playbackDirection === 'forward' ? 'reverse' : 'forward');
    },

    /**
     * Escolhe o sentido de reprodução.
     *
     * A ordem é registada mesmo com o transporte bloqueado (análise integral a correr): durante o
     * varrimento não se emitem seeks — competiriam com ele e deixavam a imagem parada — mas
     * recusar e ESQUECER a ordem era o que fazia o utilizador concluir que "o reverso não anda".
     */
    setPlaybackDirection(direction) {
      // Com o vídeo parado, escolher um sentido é um comando de transporte: o clique começa logo
      // a andar NESSE sentido (antes só mudava a etiqueta e nada se movia).
      this.videoUploadMgr.selectDirection(direction);
      this.syncLoopStateFromManager();
      if (this.videoUploadMgr.isTransportLocked()) {
        this.showToast(
          direction === 'reverse'
            ? '◀ Sentido escolhido (recuar): arranca assim que a análise integral soltar o vídeo.'
            : '▶ Sentido escolhido (avançar): arranca assim que a análise integral soltar o vídeo.',
          4500
        );
        return;
      }
      this.showToast(
        direction === 'reverse'
          ? '◀ A rebobinar (de trás para a frente), tipo cassete'
          : '▶ A avançar (de frente para trás)'
      );
    },

    playReverseVideo() {
      const locked = this.videoUploadMgr.isTransportLocked();
      this.videoUploadMgr.playReverse();
      this.syncLoopStateFromManager();
      this.showToast(
        locked
          ? '◀ Reverso pedido: arranca assim que a análise integral soltar o vídeo.'
          : '◀ A rebobinar o vídeo (marcha-atrás contínua)',
        locked ? 4500 : 0
      );
    },

    seekVideo(seconds) {
      if (this.warnIfTransportLocked()) return;
      this.videoUploadMgr.seekTo(seconds);
    },

    seekRelativeVideo(seconds) {
      if (this.warnIfTransportLocked()) return;
      this.videoUploadMgr.seekRelative(seconds);
    },

    setVideoSpeed(rate) {
      const value = Number(rate) > 0 ? Number(rate) : 1.0;
      // A velocidade escolhida aqui é a velocidade DE BASE: fica guardada mesmo
      // quando a câmara lenta automática está a mandar, e é reposta quando largar.
      this.videoUploadMgr.setUserPlaybackRate(value);
      if (!this.videoUploadMgr.isSlowedDownByMotion) this.videoPlaybackRate = value;
      this.showToast(
        this.videoUploadMgr.isSlowedDownByMotion
          ? `Velocidade de base: ${value}x (entra em vigor quando a câmara lenta automática largar)`
          : `Velocidade: ${value}x`
      );
    },

    toggleAutoSlowdown() {
      this.autoSlowdownEnabled = !this.autoSlowdownEnabled;
      this.videoUploadMgr.setAutoSlowdown(this.autoSlowdownEnabled, this.autoSlowdownSpeed);
      if (!this.autoSlowdownEnabled) {
        this.videoUploadMgr.releaseMotionSlowdown();
      } else {
        this.motionDetector.reset();
      }
      this.showToast(
        this.autoSlowdownEnabled
          ? '🎯 Auto-Slowdown Rigoroso ativado (câmara lenta automática no movimento)'
          : 'Auto-Slowdown desativado (velocidade contínua normal)'
      );
    },

    setAutoSlowdownSpeed(speed) {
      this.autoSlowdownSpeed = speed;
      this.videoUploadMgr.setAutoSlowdown(this.autoSlowdownEnabled, speed);
      this.showToast(`Velocidade de rigor: ${speed}x`);
    },

    /** Retoma a reprodução no sentido que estava escolhido. */
    resumePlaybackInCurrentDirection() {
      if (this.playbackDirection === 'reverse') this.videoUploadMgr.playReverse();
      else this.videoUploadMgr.play();
      this.syncLoopStateFromManager();
    },
  },
};
