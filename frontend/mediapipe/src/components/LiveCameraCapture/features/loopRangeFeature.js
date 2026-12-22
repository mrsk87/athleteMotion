/** Intervalo A-B que se repete durante a reprodução. */

import { clampRange, formatTimecode, loopRegionPercent, percentOf } from '../modules/playbackTimeline';

export const loopRangeFeature = {
  computed: {
    isRangeActive() {
      return (
        this.videoSourceMode === 'file' &&
        Boolean(this.uploadedVideoFile) &&
        (this.loopRange.enabled || this.loopRange.start > 0 || this.loopRange.end > 0)
      );
    },

    rangeDuration() {
      if (!this.loopRange.end || this.loopRange.end <= this.loopRange.start) return 1;
      return Math.max(0.1, this.loopRange.end - this.loopRange.start);
    },

    rangeRelativeCurrentTime() {
      const cur = this.videoCurrentTime || 0;
      const start = this.loopRange.start || 0;
      return Math.max(0, Math.min(this.rangeDuration, cur - start));
    },

    rangeProgressPercent() {
      if (!this.rangeDuration) return 0;
      return Math.min(100, Math.max(0, Math.round((this.rangeRelativeCurrentTime / this.rangeDuration) * 100)));
    },

    /** Existe um intervalo A-B válido (não apenas o vídeo completo). */
    hasLoopRange() {
      return this.loopRange.end > this.loopRange.start + 0.01;
    },

    loopStartPercent() {
      return percentOf(this.loopRange.start, this.videoDuration || 1);
    },

    loopEndPercent() {
      return percentOf(this.loopRange.end || this.videoDuration, this.videoDuration || 1);
    },

    loopRegionStyle() {
      const region = loopRegionPercent(this.loopRange, this.videoDuration || 1);
      return { left: `${region.left}%`, width: `${region.width}%` };
    },

    loopRangeLabel() {
      if (!this.hasLoopRange) return 'o vídeo completo';
      return `A ${formatTimecode(this.loopRange.start)} → B ${formatTimecode(this.loopRange.end)}`;
    },
  },
  methods: {
    /** Sincroniza o estado reativo do loop e do sentido com o gestor de vídeo. */
    syncLoopStateFromManager() {
      const mgr = this.videoUploadMgr;
      this.loopRange = { start: mgr.loopStart, end: mgr.loopEnd, enabled: mgr.loopEnabled };
      this.isInfiniteLoopActive = mgr.infiniteLoop;
      this.playbackDirection = mgr.playbackDirection;
      this.isReversePlaying = mgr.isReversePlaying;
      this.poseRunner.setReverseMode(mgr.isReversePlaying);
    },

    /** Reflete nos campos de texto A/B o intervalo que está realmente aplicado. */
    syncLoopInputsFromManager() {
      const mgr = this.videoUploadMgr;
      this.loopAInput = formatTimecode(mgr.loopStart || 0);
      this.loopBInput = formatTimecode(mgr.loopEnd > 0 ? mgr.loopEnd : this.videoDuration || 0);
    },

    /** Usa o tempo atual da reprodução como ponto A ou B. */
    setLoopFromCurrent(which) {
      const cur = this.videoCurrentTime || 0;
      if (which === 'A') {
        this.videoUploadMgr.setLoopPointA(cur);
      } else {
        this.videoUploadMgr.setLoopPointB(cur);
      }
      this.syncLoopStateFromManager();
      this.syncLoopInputsFromManager();
      this.renderTimelineChart();
      this.showToast(`⏱ Ponto ${which} fixado em ${formatTimecode(cur)}`);
    },

    /**
     * Aplica o intervalo A-B escrito por tempo (ex.: A = 20s e B = 45s).
     * Aceita segundos puros, `mm:ss` ou `h:mm:ss`.
     */
    applyLoopTimes() {
      if (!this.videoDuration) {
        this.showToast('⚠️ Carregue um vídeo antes de definir o intervalo A-B.');
        return;
      }

      const requested = clampRange(this.loopAInput, this.loopBInput, this.videoDuration);
      const applied = this.videoUploadMgr.setLoopRange(this.loopAInput, this.loopBInput);

      if (!applied || !requested.valid) {
        this.showToast('❌ Tempos inválidos: escreva, por exemplo, A = 20 e B = 45.');
        this.syncLoopInputsFromManager();
        return;
      }

      this.syncLoopStateFromManager();
      this.syncLoopInputsFromManager();
      this.renderTimelineChart();
      const span = (this.loopRange.end - this.loopRange.start).toFixed(2);
      this.showToast(`🔁 A reproduzir apenas ${formatTimecode(this.loopRange.start)} → ${formatTimecode(this.loopRange.end)} (${span}s), nos dois sentidos.`);
    },

    /** Ajuste fino de precisão de um dos pontos do intervalo. */
    nudgeLoopBoundary(which, delta) {
      if (!this.videoDuration) return;
      const current = this.hasLoopRange
        ? { start: this.loopRange.start, end: this.loopRange.end }
        : { start: 0, end: this.videoDuration };
      const nextStart = which === 'A' ? current.start + delta : current.start;
      const nextEnd = which === 'B' ? current.end + delta : current.end;
      this.videoUploadMgr.setLoopRange(nextStart, nextEnd);
      this.syncLoopStateFromManager();
      this.syncLoopInputsFromManager();
      this.renderTimelineChart();
      this.showToast(`⏱ Ponto ${which}: ${formatTimecode(which === 'A' ? this.loopRange.start : this.loopRange.end)}`);
    },

    toggleLoop() {
      this.videoUploadMgr.toggleLoop();
      this.syncLoopStateFromManager();
      this.renderTimelineChart();
      this.showToast(
        this.loopRange.enabled
          ? '🔁 Repetição contínua no intervalo A-B ativada'
          : '🔁 Intervalo A-B desativado (mantém os pontos, reproduz uma vez)'
      );
    },

    toggleInfiniteLoop() {
      const active = this.videoUploadMgr.toggleInfiniteLoop();
      this.isInfiniteLoopActive = active;
      this.showToast(
        active
          ? '♾️ Loop Total ativado (reprodução contínua sem fim, nos dois sentidos)'
          : 'Loop Total desativado (pausa ao atingir o fim)'
      );
    },

    clearLoop() {
      this.videoUploadMgr.clearLoop();
      this.loopRange = { start: 0, end: 0, enabled: false };
      this.syncLoopInputsFromManager();
      this.renderTimelineChart();
      this.showToast('Intervalo A-B limpo: a reproduzir o vídeo completo');
    },

    onRangeScrubStart() {
      this.isRangeScrubbing = true;
      this.videoUploadMgr.startScrubbing();
    },

    onRangeScrubInput(event) {
      const newTime = Number(event.target.value);
      this.seekVideo(newTime);
    },

    onRangeScrubEnd() {
      this.isRangeScrubbing = false;
      this.videoUploadMgr.stopScrubbing(false);
    },

    stepRangeFrame(direction) {
      this.videoUploadMgr.stepRangeFrame(direction, 30);
    },

    stepRangeSeconds(delta) {
      this.videoUploadMgr.stepRangeSeconds(delta);
    },
  },
};
