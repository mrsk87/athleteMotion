/** Galeria de fotografias: carregar, escolher, ordenar e desenhar. */

import { BiomechanicsComputer } from '../modules/biomechanicsComputer';
import { LiveTuningReportManager } from '../modules/liveTuningReportManager';
import { MultiImageAnalysisManager } from '../modules/multiImageAnalysisManager';
import { extractMedianJointPositions } from '../modules/staticPoseConverger';
import { markRaw } from 'vue';

export const photoGalleryFeature = {
  computed: {
    imageItems() {
      return this.imageRevision >= 0 ? this.imageAnalysisMgr.items : [];
    },

    activeImage() {
      return this.imageRevision >= 0 ? this.imageAnalysisMgr.getActiveImage() : null;
    },

    crankPositionsList() {
      return MultiImageAnalysisManager.CRANK_POSITIONS;
    },
  },
  methods: {
    triggerImageFilesInput() {
      if (this.$refs.imageFileInput) {
        this.$refs.imageFileInput.value = '';
        this.$refs.imageFileInput.click();
      }
    },

    async handleImageFilesUpload(event) {
      const files = event.target.files;
      if (!files || !files.length) return;
      if (this.videoSourceMode !== 'images') {
        this.setVideoSourceMode('images');
      }
      const added = await this.imageAnalysisMgr.addFiles(files);
      if (added.length > 0) {
        this.showToast(`${added.length} foto(s) carregada(s). A iniciar análise...`);
        const active = this.imageAnalysisMgr.getActiveImage();
        if (active) {
          this.drawActiveImageToCanvas(active);
          // Analisa automaticamente a foto ativa de imediato para feedback instantâneo
          await this.analyzeImageItem(active.id);
        }
        this.imageRevision++;
      }
    },

    /**
     * Dimensões nativas da imagem de uma foto (independentes do canvas em uso).
     * Usar sempre as dimensões da própria foto mantém o KOPS consistente.
     */
    getImageSize(item) {
      const img = item?.imageElement;
      return {
        w: img?.naturalWidth || img?.width || this.$refs.canvas?.width || 800,
        h: img?.naturalHeight || img?.height || this.$refs.canvas?.height || 600,
      };
    },

    /**
     * Recalcula ângulos, KOPS (linha de prumo) e relatório de UMA foto
     * com o lado de perfil atualmente selecionado. Não desenha nada.
     */
    recomputeImageItemForSide(item) {
      if (!item || !item.landmarks) return null;
      const computed = BiomechanicsComputer.computeFrameAngles({
        lm: item.landmarks,
        side: this.currentSide,
        manualTracker: null, // Modo foto puro: sem deslocamento residual ótico de vídeo
      });

      item.angles = {
        joelho: computed.joelho,
        costas: computed.costas,
        braco: computed.braco,
        tornozelo: computed.tornozelo,
        cabeca: computed.cabeca,
        anca: computed.anca,
      };
      item.isFullBodyVisible = computed.isFullBodyVisible;
      item.missingSegments = computed.missingSegments;

      if (computed.points.kneePt && computed.points.anklePt) {
        const { w, h } = this.getImageSize(item);
        item.kopsResult = this.kopsAnalyzer.analyze(
          computed.points.kneePt,
          computed.points.anklePt,
          w,
          h,
          computed.points.hipPt
        );
      }

      item.report = LiveTuningReportManager.generateReport({
        bdcKneeAngle: item.crankPosition === 'bdc' ? item.angles.joelho : null,
        liveAngles: item.angles,
        kopsResult: item.kopsResult,
        targets: this.targets,
        isFullBody: item.isFullBodyVisible,
        rpm: 0,
        psi: 90,
        crankPosition: item.crankPosition,
      });

      const { w, h } = this.getImageSize(item);
      item.medianJointPositions = extractMedianJointPositions(
        item.landmarks,
        this.currentSide,
        w,
        h
      );

      return computed;
    },

    /**
     * Desenha a foto + sobreposição (esqueleto, ângulos e linha de prumo) no canvas principal,
     * usando o lado de perfil ativo. Devolve a miniatura resultante sem alterar o estado final.
     */
    renderAnalyzedImageToCanvas(item) {
      const canvas = this.$refs.canvas;
      const ctx = this.ctx;
      if (!item || !item.imageElement || !canvas || !ctx) return null;

      const img = item.imageElement;
      canvas.width = img.naturalWidth || img.width || 800;
      canvas.height = img.naturalHeight || img.height || 600;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      if (item.status !== 'done' || !item.landmarks) return null;

      // Guardar e substituir temporariamente o estado reativo para desenhar ESTA foto.
      const previous = {
        landmarks: this.lastSmoothedLandmarks,
        angles: this.liveAngles,
        kops: this.kopsResult,
        fullBody: this.isFullBodyVisible,
        missing: this.missingBodyParts,
        detected: this.hasDetectedPose,
      };

      let thumbnail = null;
      try {
        this.lastSmoothedLandmarks = item.landmarks;
        this.liveAngles = { ...item.angles };
        this.kopsResult = item.kopsResult;
        this.isFullBodyVisible = item.isFullBodyVisible;
        this.missingBodyParts = item.missingSegments || [];
        this.hasDetectedPose = true;
        this.renderOverlayGraphics(ctx, canvas.width, canvas.height);
        thumbnail = canvas.toDataURL('image/jpeg', 0.85);
      } catch (err) {
        thumbnail = item.dataUrl;
      } finally {
        this.lastSmoothedLandmarks = previous.landmarks;
        this.liveAngles = previous.angles;
        this.kopsResult = previous.kops;
        this.isFullBodyVisible = previous.fullBody;
        this.missingBodyParts = previous.missing;
        this.hasDetectedPose = previous.detected;
      }
      return thumbnail;
    },

    /**
     * Regenera a miniatura de todas as fotos analisadas para o lado ativo.
     * É isto que faz a "linha ténue" das miniaturas acompanhar a escolha do utilizador.
     */
    refreshAllImageThumbnails() {
      this.imageAnalysisMgr.items.forEach((item) => {
        if (item.status !== 'done' || !item.landmarks) return;
        const thumbnail = this.renderAnalyzedImageToCanvas(item);
        if (thumbnail) item.analyzedCanvasDataUrl = thumbnail;
      });
      // Obriga a galeria a voltar a ler as miniaturas (gestor não reativo).
      this.imageRevision++;
    },

    drawActiveImageToCanvas(item) {
      if (!item || !item.imageElement || !this.$refs.canvas) return;
      this.poseRunner.stopLoop();
      const canvas = this.$refs.canvas;
      if (!this.ctx && canvas) {
        this.ctx = markRaw(canvas.getContext('2d'));
      }
      if (!this.ctx) return;
      const img = item.imageElement;
      canvas.width = img.naturalWidth || img.width || 800;
      canvas.height = img.naturalHeight || img.height || 600;
      this.ctx.clearRect(0, 0, canvas.width, canvas.height);
      this.ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      if (item.status === 'done' && item.landmarks) {
        this.lastSmoothedLandmarks = item.landmarks;
        this.liveAngles = { ...item.angles };
        this.isFullBodyVisible = item.isFullBodyVisible;
        this.missingBodyParts = item.missingSegments || [];
        this.kopsResult = item.kopsResult;
        this.hasDetectedPose = true;
        this.renderOverlayGraphics(this.ctx, canvas.width, canvas.height);
      }
    },

    selectImageItem(id) {
      this.imageAnalysisMgr.setActiveImage(id);
      const item = this.imageAnalysisMgr.getActiveImage();
      if (item) {
        this.drawActiveImageToCanvas(item);
      }
      this.imageRevision++;
    },

    setImageItemPosition(id, position) {
      this.imageAnalysisMgr.setCrankPosition(id, position);
      const item = this.imageAnalysisMgr.items.find((it) => it.id === id);
      if (item && item.status === 'done') {
        // A posição altera o significado do joelho e a métrica autoritativa:
        // recalculamos tudo para manter a coerência (ex.: KOPS só às 3h).
        this.recomputeImageItemForSide(item);
        if (item.id === this.activeImage?.id) this.drawActiveImageToCanvas(item);
      }
      this.imageRevision++;
    },

    removeImageItem(id) {
      this.imageAnalysisMgr.removeImage(id);
      const active = this.imageAnalysisMgr.getActiveImage();
      if (active) {
        this.drawActiveImageToCanvas(active);
      } else if (this.ctx && this.$refs.canvas) {
        this.ctx.clearRect(0, 0, this.$refs.canvas.width, this.$refs.canvas.height);
      }
      this.imageRevision++;
    },

    clearAllImageItems() {
      this.imageAnalysisMgr.clearAll();
      if (this.ctx && this.$refs.canvas) {
        this.ctx.clearRect(0, 0, this.$refs.canvas.width, this.$refs.canvas.height);
      }
      this.imageRevision++;
    },
  },
};
