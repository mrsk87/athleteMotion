/** Câmara: dispositivos, arranque e troca de câmara. */

import { BiomechanicsComputer } from '../modules/biomechanicsComputer';
import { markRaw } from 'vue';

export const cameraFeature = {
  methods: {
    async initPipeline() {
      const canvas = this.$refs.canvas;
      if (canvas) this.ctx = markRaw(canvas.getContext('2d'));

      this.poseRunner.initPose();
      await this.refreshVideoDevices();
      await this.startPipeline();
      await this.refreshVideoDevices();
    },

    async refreshVideoDevices() {
      const { devices, selectedDeviceId } = await this.deviceMgr.enumerateDevices(this.selectedDeviceId);
      this.videoDevices = devices;
      this.selectedDeviceId = selectedDeviceId;
    },

    async startPipeline() {
      if (this.videoSourceMode !== 'camera') return;
      const video = this.$refs.video;
      if (!video) return;

      this.cameraLoading = true;
      this.cameraError = '';
      this.poseRunner.stopLoop();
      this.deviceMgr.stopStream();

      const { stream, selectedDeviceId, activeLabel } = await this.deviceMgr.requestStream(
        this.selectedDeviceId,
        this.facingMode
      );
      if (this.videoSourceMode !== 'camera') {
        if (stream) {
          try {
            stream.getTracks().forEach((t) => t.stop());
          } catch (e) {
            console.debug('stream stop error', e);
          }
        }
        return;
      }
      if (stream) {
        this.selectedDeviceId = selectedDeviceId;
        this.activeDeviceLabel = activeLabel;
        video.srcObject = stream;
        await new Promise((r) => {
          if (video.readyState >= 1) r();
          else video.onloadedmetadata = r;
          setTimeout(r, 1200);
        });
        if (this.videoSourceMode !== 'camera') {
          video.srcObject = null;
          this.deviceMgr.stopStream();
          return;
        }
        await video.play().catch(() => {});
        if (this.videoSourceMode !== 'camera') {
          video.srcObject = null;
          this.deviceMgr.stopStream();
          return;
        }
        this.cameraLoading = false;
        this.poseRunner.startLoop(video, this.$refs.canvas, this.ctx, () => this.isAnalyzing && !this.slowMoScrubberActive);
      } else {
        this.cameraLoading = false;
        this.cameraError = this.t('camLockedWarning');
        this.showToast(this.cameraError);
      }
    },

    async restartCamera() {
      if (this.cameraLoading) return;
      this.poseRunner.stopLoop();
      this.deviceMgr.stopStream();
      await new Promise((r) => setTimeout(r, 200));
      await this.startPipeline();
    },

    toggleFacingMode() {
      this.facingMode = this.facingMode === 'environment' ? 'user' : 'environment';
      this.restartCamera();
    },

    /**
     * Comuta o perfil ativo (lado da transmissão ⇄ lado sem corrente).
     *
     * Garante que TUDO acompanha a escolha: ângulos, KOPS, linha de prumo (linha ténue)
     * e as miniaturas da galeria são recalculados e repintados para o lado novo.
     */
    setProfileSide(side) {
      if (this.currentSide === side) return;
      this.currentSide = side;
      if (this.selectedVisionEngine !== 'mediapipe_wasm' && this.backendInferenceStore) {
        this.backendInferenceStore.setSide(side);
      }
      // A órbita é DO PÉ filmado: mudar de lado (outro tornozelo) começa um rasto novo.
      this.footOrbitTrace.reset();
      this.footOrbitSummary = null;
      this._lastFootOrbitPointAt = 0;
      this.showToast(
        side === 'right'
          ? 'Perfil Direito (Lado da Transmissão) ativado'
          : 'Perfil Esquerdo (Lado sem corrente) ativado'
      );

      // 1. Recalcular as métricas de TODAS as fotos analisadas com o novo lado.
      this.imageAnalysisMgr.items.forEach((item) => {
        if (item.status === 'done' && item.landmarks) this.recomputeImageItemForSide(item);
      });

      if (!this.ctx || !this.$refs.canvas) return;

      if (this.videoSourceMode === 'images') {
        // 2. Regenerar as miniaturas e repintar a foto ativa.
        this.refreshAllImageThumbnails();
        const active = this.imageAnalysisMgr.getActiveImage();
        if (active) this.drawActiveImageToCanvas(active);
        return;
      }

      // Modo câmara/vídeo: recalcular os ângulos do fotograma atual.
      if (this.lastSmoothedLandmarks) {
        const computed = BiomechanicsComputer.computeFrameAngles({
          lm: this.lastSmoothedLandmarks,
          side: this.currentSide,
          manualTracker: this.manualTracker,
        });
        this.liveAngles = {
          joelho: computed.joelho,
          costas: computed.costas,
          braco: computed.braco,
          tornozelo: computed.tornozelo,
          cabeca: computed.cabeca,
          anca: computed.anca,
        };
        this.isFullBodyVisible = computed.isFullBodyVisible;
        this.missingBodyParts = computed.missingSegments;
        if (computed.points.kneePt && computed.points.anklePt) {
          this.kopsResult = this.kopsAnalyzer.analyze(
            computed.points.kneePt,
            computed.points.anklePt,
            this.$refs.canvas.width,
            this.$refs.canvas.height,
            computed.points.hipPt
          );
        }
        this.renderOverlayGraphics(this.ctx, this.$refs.canvas.width, this.$refs.canvas.height);
      }
    },

    setViewPlane(plane) {
      this.viewPlane = plane;
      this.showToast(plane === 'frontal' ? 'Modo Frontal (Valgo/Varo)' : 'Modo Sagital');
    },

    setVideoSourceMode(mode) {
      if (this.videoSourceMode === mode) return;
      this.videoSourceMode = mode;
      // Modo fluído contínuo a 60 FPS: o vídeo nunca é estrangulado pela taxa de processamento da IA
      this.poseRunner.setFrameAlignment(false);
      this.timelineClickStart = null;
      this.timelineHoverTime = null;
      if (mode === 'images') {
        this.deviceMgr.stopStream();
        this.poseRunner.stopLoop();
        this.videoUploadMgr.pause();
        this.cameraLoading = false;
        this.cameraError = '';
        const video = this.$refs.video;
        if (video) {
          video.pause();
          video.srcObject = null;
          video.removeAttribute('src');
          video.load();
        }
        if (this.ctx && this.$refs.canvas) {
          this.ctx.clearRect(0, 0, this.$refs.canvas.width, this.$refs.canvas.height);
        }
        const active = this.imageAnalysisMgr.getActiveImage();
        if (active) {
          this.drawActiveImageToCanvas(active);
        } else {
          this.$nextTick(() => this.triggerImageFilesInput());
        }
        this.showToast('Modo de fotos das posições da pedalada ativado.');
      } else if (mode === 'file') {
        this.deviceMgr.stopStream();
        this.poseRunner.stopLoop();
        this.cameraLoading = false;
        this.cameraError = '';
        this.hasDetectedPose = false;

        const video = this.$refs.video;
        if (video) {
          video.pause();
          video.srcObject = null;
          if (this.uploadedVideoFile) {
            this.videoUploadMgr.loadVideoFile(this.uploadedVideoFile);
            this.poseRunner.startLoop(video, this.$refs.canvas, this.ctx, () => this._shouldAnalyzeLive());
          } else {
            video.removeAttribute('src');
            video.load();
          }
        }
        if (this.ctx && this.$refs.canvas) {
          this.ctx.clearRect(0, 0, this.$refs.canvas.width, this.$refs.canvas.height);
        }

        if (!this.uploadedVideoFile) {
          this.$nextTick(() => this.triggerVideoFileInput());
        }
        this.showToast('Modo de leitura de vídeo ativado.');
      } else {
        this.videoUploadMgr.pause();
        const video = this.$refs.video;
        if (video) {
          video.removeAttribute('src');
          video.load();
        }
        if (this.ctx && this.$refs.canvas) {
          this.ctx.clearRect(0, 0, this.$refs.canvas.width, this.$refs.canvas.height);
        }
        this.startPipeline();
      }
    },

    toggleFlipHorizontal() {
      this.isFlippedHorizontal = !this.isFlippedHorizontal;
      this.poseRunner.setFlipped(this.isFlippedHorizontal);
      this.showToast(
        this.isFlippedHorizontal
          ? 'Modo espelho horizontal ativado (reflexão ótica da imagem)'
          : 'Orientação de imagem original ativada'
      );
    },
  },
};
