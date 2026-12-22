/** Barra temporal: clicar e arrastar para escolher o intervalo. */

import { TIMELINE_DRAG_SEEK_INTERVAL_MS } from '../constants';
import {
  DRAG_THRESHOLD_PX,
  buildTimeTicks,
  clampTime,
  formatTimecode,
  loopRegionPercent,
  percentOf,
  resolveTimelineClick,
  resolveTimelineDrag,
} from '../modules/playbackTimeline';

export const timelineGesturesFeature = {
  computed: {
    /** Marcações da régua: minutos (ou passos "bonitos" em vídeos curtos). */
    timeTicks() {
      return buildTimeTicks(this.videoDuration || 0, { maxTicks: 12 });
    },

    /** Região desenhada na barra: a provisória (a arrastar) tem prioridade sobre a aplicada. */
    timelineRegionStyle() {
      const range = this.timelineShownRange;
      // Sem intervalo fechado não se pinta região nenhuma (só o marcador do ponto A).
      if (!range || !(range.end > range.start + 0.01)) return { display: 'none' };
      const region = loopRegionPercent(range, this.videoDuration || 1);
      return { left: `${region.left}%`, width: `${region.width}%` };
    },

    /**
     * Existe algo para pintar na barra: um intervalo aplicado, um arrasto em curso ou
     * um ponto A já fixado à espera do segundo clique.
     */
    hasTimelineRegion() {
      return Boolean(this.timelineShownRange);
    },

    /**
     * Intervalo que está a ser mostrado na barra: o arrasto em curso, o intervalo
     * aplicado, ou o par em construção por cliques (A já fixado, B à espera).
     */
    timelineShownRange() {
      if (this.loopPreviewRange) return this.loopPreviewRange;
      if (this.hasLoopRange) return { start: this.loopRange.start, end: this.loopRange.end };
      if (Number.isFinite(this.timelineClickStart)) {
        return { start: this.timelineClickStart, end: this.timelineClickStart };
      }
      return null;
    },

    /** Percentagem do marcador A (segue o arrasto em curso, quando existe). */
    timelineRangeStartPercent() {
      const range = this.timelineShownRange;
      if (!range) return 0;
      return percentOf(range.start, this.videoDuration || 1);
    },

    /** Percentagem do marcador B (segue o arrasto em curso, quando existe). */
    timelineRangeEndPercent() {
      const range = this.timelineShownRange;
      if (!range) return 0;
      return percentOf(range.end || this.videoDuration, this.videoDuration || 1);
    },

    /** Texto do intervalo provisório enquanto se arrasta na barra. */
    loopPreviewLabel() {
      if (!this.loopPreviewRange) return '';
      return `${formatTimecode(this.loopPreviewRange.start)} → ${formatTimecode(this.loopPreviewRange.end)}`;
    },

    /** Etiqueta do tempo sob o ponteiro (escolher A e B com rigor). */
    timelineHoverLabel() {
      if (!Number.isFinite(this.timelineHoverTime)) return '';
      return formatTimecode(this.timelineHoverTime);
    },

    /** Posição (percentagem) da leitura sob o ponteiro. */
    timelineHoverPercent() {
      if (!Number.isFinite(this.timelineHoverTime)) return 0;
      return percentOf(this.timelineHoverTime, this.videoDuration || 1);
    },

    /** Instante do ponto A já fixado (à espera do B) — `null` quando não há nada pendente. */
    pendingLoopPointA() {
      return Number.isFinite(this.timelineClickStart) ? this.timelineClickStart : null;
    },

    /** O mesmo ponto A, já escrito como relógio para as mensagens da interface. */
    pendingLoopPointLabel() {
      return this.pendingLoopPointA === null ? '' : formatTimecode(this.pendingLoopPointA);
    },

    /** Passo da régua em segundos (para legendas e atalhos). */
    timelineTickStepLabel() {
      const ticks = this.timeTicks;
      if (ticks.length < 2) return '';
      const step = ticks[1].time - ticks[0].time;
      return step >= 60 ? `${Math.round(step / 60)} min` : `${step}s`;
    },
  },
  methods: {
    /** Instante do vídeo correspondente a um gesto sobre a barra. */
    timelineTimeFromEvent(event) {
      const track =
        event?.currentTarget ||
        (event?.target?.closest && event.target.closest('.vtl-track-area')) ||
        this.$refs.videoScrubberBar?.$refs?.timelineTrack ||
        this.$refs.timelineTrack;
      if (!track || !this.videoDuration) return 0;
      const rect = track.getBoundingClientRect();
      const ratio = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0;
      return clampTime(ratio * this.videoDuration, this.videoDuration);
    },

    /**
     * Carregar na barra e arrastar define um intervalo de tempo com DOIS pontos:
     * onde se carregou é o início (A) e onde se soltou é o fim (B). Sem arrasto, um
     * simples clique salta para esse instante (comportamento clássico, mantido).
     */
    onTimelinePointerDown(event) {
      if (!this.videoDuration) return;
      if (event.button !== undefined && event.button !== 0) return;
      const time = this.timelineTimeFromEvent(event);
      this.timelineHoverTime = time;
      this.timelineDragSession = {
        startTime: time,
        startX: event.clientX,
        movedPx: 0,
        lastSeekAt: 0,
      };
      this.isTimelineDragging = true;
      this.loopPreviewRange = null;
      this.wasPlayingBeforeTimelineDrag = this.isVideoPlaying || this.isReversePlaying;
      if (this.wasPlayingBeforeTimelineDrag) this.videoUploadMgr.pause();
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch (err) {
        // ignorar: alguns navegadores não permitem capturar o ponteiro
      }
      this.seekVideo(time);
      this.renderTimelineChart();
    },

    onTimelinePointerMove(event) {
      // Leitura do instante sob o ponteiro: é o que permite escolher A e B com rigor
      // (o tempo aparece por baixo do cursor antes de se carregar).
      if (this.videoDuration) this.timelineHoverTime = this.timelineTimeFromEvent(event);

      const drag = this.timelineDragSession;
      if (!drag) return;
      drag.movedPx = event.clientX - drag.startX;
      if (Math.abs(drag.movedPx) < DRAG_THRESHOLD_PX) return;

      const current = this.timelineTimeFromEvent(event);
      // Região provisória (preview) enquanto se arrasta: ainda não está aplicada.
      this.loopPreviewRange = {
        start: Math.min(drag.startTime, current),
        end: Math.max(drag.startTime, current),
      };
      // Ver o fotograma do ponto que está a ser escolhido, mas sem inundar o descodificador
      // de seeks (dois seeks sobrepostos é o que deixava a imagem parada).
      const now = performance.now();
      if (now - drag.lastSeekAt >= TIMELINE_DRAG_SEEK_INTERVAL_MS) {
        drag.lastSeekAt = now;
        this.seekVideo(current);
      }
    },

    onTimelinePointerUp(event) {
      const drag = this.timelineDragSession;
      if (!drag) return;
      this.timelineDragSession = null;
      this.isTimelineDragging = false;
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch (err) {
        // ignorar
      }

      const endTime = this.timelineTimeFromEvent(event);
      const gesture = resolveTimelineDrag({
        startTime: drag.startTime,
        endTime,
        duration: this.videoDuration,
        movedPx: drag.movedPx,
        thresholdPx: DRAG_THRESHOLD_PX,
      });
      this.loopPreviewRange = null;
      const wasPlaying = this.wasPlayingBeforeTimelineDrag;
      this.wasPlayingBeforeTimelineDrag = false;

      if (gesture.mode === 'loop') {
        this.timelineClickStart = null;
        this.applyLoopFromTimeline(gesture.range);
        return;
      }

      // Sem arrasto: um CLIQUE escolhe os pontos como no VLC (A e depois B).
      if (wasPlaying) this.resumePlaybackInCurrentDirection();
      this.handleTimelineClick(drag.startTime);
    },

    onTimelinePointerCancel() {
      this.timelineDragSession = null;
      this.isTimelineDragging = false;
      this.loopPreviewRange = null;
    },

    /** Sai da barra: a leitura do ponteiro já não faz sentido. */
    onTimelinePointerLeave() {
      if (!this.timelineDragSession) this.timelineHoverTime = null;
    },

    /**
     * CLIQUE na barra ao estilo VLC: o primeiro clique fixa o ponto A e o segundo
     * fixa o B e fecha o intervalo — a partir daí a reprodução só anda lá dentro.
     * Um clique depois de fechado recomeça a escolha (novo A).
     */
    handleTimelineClick(time) {
      const step = resolveTimelineClick({
        time,
        duration: this.videoDuration,
        pendingStart: this.timelineClickStart,
      });

      if (step.mode === 'none') return;

      if (step.mode === 'pending') {
        this.timelineClickStart = step.start;
        this.seekVideo(step.seekTo);
        this.renderTimelineChart();
        this.showToast(
          `⏱ Ponto A = ${formatTimecode(step.start)}. Carregue noutro ponto da barra para fixar o fim (B) e repetir só esse intervalo.`,
          4500
        );
        return;
      }

      this.timelineClickStart = null;
      this.applyLoopFromTimeline(step.range);
    },

    /** Cancela a escolha do ponto A pendente (clique na barra já não fecha nada). */
    clearPendingLoopPoint() {
      if (this.timelineClickStart === null) return;
      this.timelineClickStart = null;
      this.renderTimelineChart();
      this.showToast('Escolha do ponto A cancelada (a barra volta a saltar para o instante carregado).');
    },

    /**
     * Aplica o intervalo escolhido na barra e começa imediatamente a repeti-lo
     * (nos dois sentidos, se o sentido inverso estiver escolhido).
     */
    applyLoopFromTimeline(range) {
      if (!range || !range.valid) return;
      // O loop fechado passa a ser a única coisa que anda: nada de ficar a meio caminho.
      this.videoUploadMgr.setLoopRange(range.start, range.end);
      this.videoUploadMgr.setInfiniteLoop(true);
      this.syncLoopStateFromManager();
      this.syncLoopInputsFromManager();
      const span = (range.end - range.start).toFixed(2);
      this.showToast(
        `🔁 Intervalo escolhido na barra: ${formatTimecode(range.start)} → ${formatTimecode(range.end)} (${span}s). A repetir já.`,
        5000
      );
      // Escolher um intervalo só faz sentido se ele começar a rodar: arranca dentro dele,
      // no sentido que está escolhido (para trás, se for o caso).
      const backwards = this.playbackDirection === 'reverse';
      this.seekVideo(backwards ? range.end : range.start);
      if (backwards) this.videoUploadMgr.playReverse();
      else this.videoUploadMgr.play();
      this.syncLoopStateFromManager();
      this.timelineHintSeen = true;
      this.renderTimelineChart();
    },
  },
};
