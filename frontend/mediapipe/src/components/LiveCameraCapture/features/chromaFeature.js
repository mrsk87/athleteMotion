/** CromaTrack: rastreio por marcadores coloridos. */

import { CHROMA_JOINTS, CHROMA_JOINT_COLORS, CHROMA_JOINT_LABELS } from '../../../services/chroma/markerPalette';
import { CHROMA_STORAGE_KEY } from '../constants';
import { CanvasOverlayRenderer } from '../modules/canvasOverlayRenderer';
import { applyChromaMarkers, createChromaState } from '../modules/chromaFusion';

export const chromaFeature = {
  methods: {
    /** Recupera as preferências do CromaTrack (ligado/desligado e paleta). Falha em silêncio. */
    loadChromaPreference() {
      let prefs = null;
      try {
        const raw = window.localStorage.getItem(CHROMA_STORAGE_KEY);
        prefs = raw ? JSON.parse(raw) : null;
      } catch {
        prefs = null;
      }
      this.chromaEnabled = Boolean(prefs && prefs.enabled);
      this.chromaSingleColor = Boolean(prefs && prefs.singleColor);
      this.chromaTracker.setMarkers({ singleColor: this.chromaSingleColor });
      this.chromaTracker.setEnabled(this.chromaEnabled);
    },

    /** Grava as preferências do CromaTrack neste dispositivo. */
    persistChromaPreference() {
      try {
        window.localStorage.setItem(
          CHROMA_STORAGE_KEY,
          JSON.stringify({ enabled: this.chromaEnabled, singleColor: this.chromaSingleColor })
        );
      } catch {
        // Armazenamento bloqueado: a preferência vale só para esta sessão. Não é erro.
      }
    },

    /** Liga/desliga o CromaTrack. */
    toggleChroma() {
      this.chromaEnabled = !this.chromaEnabled;
      this.chromaTracker.setEnabled(this.chromaEnabled);
      if (!this.chromaEnabled) {
        this.chromaState = createChromaState();
        this.chromaPoints = {};
        this.chromaBlobs = [];
        this.chromaStats = { blobs: 0, ms: 0, joints: 0 };
      }
      this.persistChromaPreference();
      this.showToast(this.chromaEnabled ? this.t('chromaOnToast') : this.t('chromaOffToast'));
    },

    /**
     * Escolhe o modo de identificação dos marcadores:
     * cores distintas (uma cor por articulação) ou uma só cor (identificação por proximidade).
     */
    setChromaPaletteMode(single) {
      this.chromaSingleColor = Boolean(single);
      this.chromaTracker.setMarkers({ singleColor: this.chromaSingleColor });
      this.chromaState = createChromaState();
      this.persistChromaPreference();
    },

    /**
     * Deteta os marcadores no fotograma atual e funde-os com os marcos do modelo de pose.
     *
     * Corre ao ritmo da inferência (≈30 FPS) e **não** ao ritmo de render (60 FPS): o custo da
     * leitura de píxeis é o gargalo, portanto não se paga duas vezes pelo mesmo fotograma.
     */
    runChromaDetection() {
      if (!this.chromaEnabled) return;
      const video = this.$refs.video;
      if (!video || video.readyState < 2 || !video.videoWidth) return;

      const blobs = this.chromaTracker.detect(video, video.videoWidth, video.videoHeight);
      const fused = applyChromaMarkers(this.chromaState, this.lastSmoothedLandmarks, blobs, {
        side: this.currentSide,
        frameWidth: this.chromaTracker.processingWidth,
        singleColor: this.chromaSingleColor,
        markers: this.chromaTracker.markers,
      });

      this.chromaBlobs = blobs;
      this.chromaState = fused.state;
      this.chromaPoints = fused.points;
      this.chromaStats = {
        blobs: blobs.length,
        ms: Math.round(this.chromaTracker.lastDurationMs * 10) / 10,
        joints: fused.report.total,
      };
    },

    /**
     * Origem de um ponto articular, por ordem de prioridade:
     * 1. Calibração manual (ação explícita do técnico) — manda sempre.
     * 2. Marcador cromático confirmado (CromaTrack).
     * 3. Marco bruto do modelo de pose.
     */
    resolveTrackedPoint(joint, fallback) {
      const manual = this.manualTracker ? this.manualTracker.getAdjustedPoint(joint, fallback) : null;
      if (manual && manual.isManual) return manual;

      const chroma = this.chromaEnabled ? this.chromaPoints[joint] : null;
      if (chroma && chroma.weight > 0) return chroma;

      return manual || fallback;
    },

    /** Linha de estado do CromaTrack: quantas articulações, quantos blobs e quanto custou. */
    chromaStatusText() {
      const { blobs, joints, ms } = this.chromaStats;
      if (!joints) return this.t('chromaNoMarkers');
      return `${joints} ${this.t('chromaStatusJoints')} · ${blobs} blob(s) · ${ms} ms`;
    },

    /** Entradas da legenda do CromaTrack (só as articulações onde há marcador a atuar). */
    chromaLegendEntries() {
      return CHROMA_JOINTS.filter(
        (joint) => this.chromaPoints[joint] && this.chromaPoints[joint].source !== 'pose'
      ).map((joint) => ({ label: CHROMA_JOINT_LABELS[joint], color: CHROMA_JOINT_COLORS[joint] }));
    },

    /** Desenha os retículos dos marcadores cromáticos e a legenda de cores. */
    drawChromaOverlay(ctx, w, h) {
      if (!this.chromaEnabled) return;
      CHROMA_JOINTS.forEach((joint) => {
        const point = this.chromaPoints[joint];
        // Só se desenha onde o marcador está realmente a atuar — nunca um ponto "do modelo" com
        // a aparência de marcador (isso seria mentir ao técnico sobre a fonte da medição).
        if (!point || point.source === 'pose') return;
        CanvasOverlayRenderer.drawChromaMarker(
          ctx,
          point,
          CHROMA_JOINT_LABELS[joint],
          CHROMA_JOINT_COLORS[joint],
          w,
          h
        );
      });
      CanvasOverlayRenderer.drawChromaLegend(ctx, this.chromaLegendEntries(), 12, 12);
    },
  },
};
