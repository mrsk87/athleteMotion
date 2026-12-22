/** Análise e relatórios das fotografias. */

import { CoherentRecommendationEngine } from '../modules/coherentRecommendationEngine';
import { LiveTuningReportManager } from '../modules/liveTuningReportManager';
import { CONVERGENCE_DEFAULTS, convergeStaticPose, extractMedianJointPositions } from '../modules/staticPoseConverger';

export const photoAnalysisFeature = {
  computed: {
    activeImageReport() {
      if (!this.activeImage || this.activeImage.status !== 'done') return null;
      if (this.activeImage.report) return this.activeImage.report;
      return LiveTuningReportManager.generateReport({
        bdcKneeAngle: this.activeImage.crankPosition === 'bdc' ? this.activeImage.angles?.joelho : null,
        liveAngles: this.activeImage.angles || {},
        kopsResult: this.activeImage.kopsResult,
        targets: this.targets,
        isFullBody: this.activeImage.isFullBodyVisible,
        rpm: 0,
        psi: 90,
        crankPosition: this.activeImage.crankPosition,
        posture: this.posture,
      });
    },

    activeImageNonCompliantItems() {
      if (!this.activeImageReport?.items) return [];
      return this.activeImageReport.items.filter((item) => item.status !== 'ok');
    },

    activeImageCompliantItems() {
      if (!this.activeImageReport?.items) return [];
      return this.activeImageReport.items.filter((item) => item.status === 'ok');
    },

    multiPositionSummary() {
      return this.imageRevision >= 0
        ? this.imageAnalysisMgr.getComparisonSummary()
        : { totalUploaded: 0, totalAnalyzed: 0 };
    },
  },
  methods: {
    /** Texto do progresso de estabilização de uma foto (ou string vazia). */
    imageStabilizationLabel() {
      const state = this.imageStabilization;
      if (!state) return '';
      const pass = Math.max(1, state.pass || 1);
      if (state.phase === 'settled') return `🔁 ${state.name}: leitura estabilizada (${pass} passagens).`;
      return `🔁 A estabilizar ${state.name}: passagem ${pass}/${state.maxPasses} — a média ainda se move.`;
    },

    /** Nota por foto analisada: quantas passagens e quanto se afastaram do ponto médio. */
    imageStabilizationNote(item) {
      const state = item?.stabilization;
      if (!state) return '';
      const spread = state.spreadPercent === null || state.spreadPercent === undefined ? null : state.spreadPercent;
      const basis = `ponto médio de ${state.passes} passagem(ns)${state.converged ? '' : ' (não convergiu — leitura menos estável)'}`;
      return spread === null ? basis : `${basis} · desvio ≤ ${spread}%`;
    },

    async analyzeImageItem(id) {
      const item = this.imageAnalysisMgr.items.find((it) => it.id === id);
      if (!item || !item.imageElement) return;

      this.imageAnalysisMgr.setActiveImage(id);
      item.status = 'analyzing';
      this.isAnalyzingSingleImage = true;

      const canvas = this.$refs.canvas;
      const ctx = this.ctx;
      if (!canvas || !ctx) {
        item.status = 'error';
        this.isAnalyzingSingleImage = false;
        return;
      }

      canvas.width = item.imageElement.naturalWidth || item.imageElement.width || 800;
      canvas.height = item.imageElement.naturalHeight || item.imageElement.height || 600;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(item.imageElement, 0, 0, canvas.width, canvas.height);

      try {
        // -------------------------------------------------------------------------------
        // CONVERGÊNCIA ANTES DO DESENHO
        // A mesma foto é inferida várias vezes e o resultado é o PONTO MÉDIO (mediana por marco).
        // Era isto que faltava: uma única passagem dava um esqueleto (e ângulos) diferente de cada
        // vez que se carregava em "re-analisar", porque o modelo não é determinístico na mesma imagem.
        // Cada passagem parte da FOTO limpa — nunca do canvas com o traço anterior por cima.
        // -------------------------------------------------------------------------------
        this.imageStabilization = { name: item.name, pass: 0, maxPasses: CONVERGENCE_DEFAULTS.maxPasses, phase: 'sampling' };

        const convergence = await convergeStaticPose({
          capture: async () => {
            const pass = this.imageStabilization?.pass || 1;
            this.poseRunner.staticPassIndex = pass;
            const results = await this.poseRunner.processStaticImage(item.imageElement);
            return results && results.poseLandmarks && results.poseLandmarks.length >= 33
              ? results.poseLandmarks
              : null;
          },
          onProgress: ({ pass, maxPasses, phase }) => {
            this.imageStabilization = { name: item.name, pass, maxPasses, phase };
          },
        });

        if (convergence.landmarks) {
          item.landmarks = convergence.landmarks;
          item.allSamples = convergence.allSamples || [];
          item.medianJointPositions = extractMedianJointPositions(
            convergence.landmarks,
            this.currentSide,
            canvas.width,
            canvas.height
          );
          item.stabilization = {
            passes: convergence.passes,
            converged: convergence.converged,
            samples: convergence.samples,
            rejected: convergence.rejected,
            shiftPercent: convergence.shiftPercent,
            spreadPercent: convergence.spreadPercent,
          };
          this.lastSmoothedLandmarks = convergence.landmarks;

          // Cálculo único e partilhado: ângulos, KOPS e relatório coerentes com o lado ativo.
          const computed = this.recomputeImageItemForSide(item);

          this.liveAngles = { ...item.angles };
          this.isFullBodyVisible = item.isFullBodyVisible;
          this.missingBodyParts = item.missingSegments;
          this.kopsResult = item.kopsResult;
          this.hasDetectedPose = true;

          if (item.crankPosition === 'bdc' && computed.joelho) {
            this.lastBdcKneeAngle = Math.round(computed.joelho);
          }

          // Só AGORA se desenha o traço corporal — uma vez, a partir do ponto médio estável.
          this.renderOverlayGraphics(ctx, canvas.width, canvas.height);

          try {
            item.analyzedCanvasDataUrl = canvas.toDataURL('image/jpeg', 0.85);
          } catch {
            item.analyzedCanvasDataUrl = item.dataUrl;
          }

          item.status = 'done';
          const spread = convergence.spreadPercent;
          const confidence = convergence.converged
            ? `leitura estabilizada em ${convergence.passes} passagens${spread === null ? '' : ` (desvio ≤ ${spread}%)`}`
            : `ponto médio de ${convergence.samples} passagens (não convergiu — confirme o enquadramento)`;
          this.showToast(`Foto '${item.name}': ${confidence}.`, 4000);
        } else {
          item.status = 'error';
          item.errorMessage = 'Pose não detetada. Verifique o enquadramento do ciclista.';
          this.showToast(`Aviso: Nenhuma pose detetada em '${item.name}'`);
        }
      } catch (err) {
        item.status = 'error';
        item.errorMessage = err?.message || 'Erro durante inferência';
        this.showToast(`Erro ao analisar foto: ${item.errorMessage}`);
      } finally {
        this.isAnalyzingSingleImage = false;
        this.imageStabilization = null;
        this.imageRevision++;
      }
    },

    async analyzeAllImages() {
      if (this.imageAnalysisMgr.isBatchAnalyzing) return;
      this.imageAnalysisMgr.isBatchAnalyzing = true;
      const items = [...this.imageAnalysisMgr.items];
      let doneCount = 0;

      for (const item of items) {
        await this.analyzeImageItem(item.id);
        doneCount++;
        await new Promise((r) => setTimeout(r, 80));
      }

      this.imageAnalysisMgr.isBatchAnalyzing = false;
      this.showToast(`Análise em lote concluída (${doneCount} fotos processadas).`);
    },

    toggleMultiPositionModal() {
      this.showMultiPositionModal = !this.showMultiPositionModal;
    },

    copyMultiPositionReport() {
      const athleteName = this.sessionData?.athlete?.name || 'Ciclista';
      const bikeModel = this.sessionData?.bike?.model || 'Bicicleta';
      // O relatório por posição leva também o resumo técnico (dados que contam + otimização por
      // posição do pé): copiar só as medições deixaria de fora a prova de que cada dado foi usado.
      const summary = this.coherentPrescription?.technicalSummaryText || '';
      const txt = `${this.imageAnalysisMgr.formatMultiPositionReport(athleteName, bikeModel)}\n${summary}`;
      navigator.clipboard.writeText(txt).then(() => {
        this.showToast('Relatório multi-posição copiado para a área de transferência!');
      }).catch(() => {
        this.showToast('Erro ao copiar texto.');
      });
    },

    copyActivePhotoReport() {
      if (!this.activeImageReport) return;
      const athleteName = this.sessionData?.athlete?.name || 'Ciclista';
      const bikeModel = this.sessionData?.bike?.model || 'Bicicleta';
      const txt = LiveTuningReportManager.formatTextSummary(
        this.activeImageReport,
        athleteName,
        `${bikeModel} (${this.activeImage?.name || 'Foto'})`
      );
      navigator.clipboard.writeText(txt).then(() => {
        this.showToast('📋 Diagnóstico da foto atual copiado para a área de transferência!');
      }).catch(() => {
        this.showToast('Erro ao copiar texto.');
      });
    },

    copyConsolidatedPhotoReport() {
      const athleteName = this.sessionData?.athlete?.name || 'Ciclista';
      const bikeModel = this.sessionData?.bike?.model || 'Bicicleta';
      const txt = CoherentRecommendationEngine.formatText(this.coherentPrescription, athleteName, bikeModel);
      navigator.clipboard.writeText(txt).then(() => {
        this.showToast('📋 Prescrição coerente copiada para a área de transferência!');
      }).catch(() => {
        this.showToast('Erro ao copiar texto.');
      });
    },

    printPhotoReport() {
      window.print();
    },
  },
};
