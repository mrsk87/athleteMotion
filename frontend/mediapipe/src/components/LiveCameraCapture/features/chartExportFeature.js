/** Gráfico de ângulos e exportação para GIF ou clipe. */

import { GifExportService } from '../../../services/gifExportService';
import { AnglesTimelineChart } from '../modules/anglesTimelineChart';
import { composeAnnotatedGifFrame } from '../modules/annotatedGifFrame';

export const chartExportFeature = {
  methods: {
    /**
     * Fotograma ANOTADO para o GIF: imagem do vídeo + traços do MediaPipe, compostos por nós.
     *
     * O GIF tem de mostrar o corpo com o esqueleto e os ângulos. Antes capturava-se o que
     * estivesse no canvas visível naquele instante — e durante a análise integral o canvas não é
     * redesenhado, pelo que o GIF saía sem traço nenhum (ou com um fotograma já antigo). Aqui a
     * composição é feita de propósito, num canvas próprio, com os pontos e os ângulos DAQUELE
     * fotograma.
     *
     * @param {{ landmarks?:Array, angles?:Object }} [frame] - estado a desenhar; sem argumentos
     *        usa os valores ao vivo (reprodução normal).
     * @returns {string|null} data URL JPEG pronto a entrar na sequência do GIF.
     */
    captureAnnotatedGifFrame(frame = {}) {
      const video = this.$refs.video;
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null;

      const w = video.videoWidth;
      const h = video.videoHeight;
      // Canvas próprio (fora da reatividade e fora do ecrã): não mexe no que o utilizador vê.
      const off = this._gifCanvas || (this._gifCanvas = document.createElement('canvas'));
      if (off.width !== w || off.height !== h) {
        off.width = w;
        off.height = h;
      }
      const ctx = off.getContext('2d');
      if (!ctx) return null;

      // Composição explícita (módulo verificado fora do navegador): imagem do vídeo — espelhada
      // se for esse o caso, com os marcos espelhados a condizer — mais os traços da pose
      // DAQUELE fotograma e o mesmo traçado que o utilizador vê (esqueleto, ângulos, guias).
      // Sem marcos no fotograma (reprodução ao vivo) usam-se os do instante atual.
      const composed = composeAnnotatedGifFrame(ctx, video, {
        width: w,
        height: h,
        landmarks: frame.landmarks || this.lastSmoothedLandmarks,
        angles: frame.angles || this.liveAngles,
        targets: this.targets,
        side: this.currentSide,
        flipped: this.isFlippedHorizontal,
      });
      if (!composed) return null;

      try {
        return off.toDataURL('image/jpeg', 0.85);
      } catch (err) {
        this.debugLogMgr.addLog('warn', `Fotograma do GIF não pôde ser codificado: ${err?.message || err}`);
        return null;
      }
    },

    /**
     * Junta um fotograma anotado à sequência do GIF, com o ritmo certo.
     *
     * Dois ritmos, porque são dois momentos diferentes:
     *  - **reprodução** (ao vivo): um fotograma a cada 100 ms, como o GIF a 10 FPS;
     *  - **varrimento integral**: as amostras estão espalhadas por todo o vídeo, pelo que se
     *    guarda UM fotograma por fatia de `duração / 60` s — assim o GIF cobre o vídeo inteiro
     *    (antes da análise não havia fotograma nenhum, e o GIF saía com uma só imagem).
     *
     * @param {number} videoTime - instante do vídeo a que o fotograma pertence
     * @param {{ landmarks?:Array, angles?:Object }} [frame]
     * @param {{ evenSpread?: boolean }} [options]
     * @returns {boolean} `true` se ficou guardado.
     */
    collectGifFrame(videoTime = 0, frame = {}, { evenSpread = false } = {}) {
      // O ritmo é decidido pelo planeador (puro e verificado fora do navegador).
      const allowed = evenSpread
        ? this.gifPlanner.shouldCaptureAtTime(videoTime, this.videoDuration || 0)
        : this.gifPlanner.shouldCaptureLive(performance.now());
      if (!allowed) return false;

      const shot = this.captureAnnotatedGifFrame(frame);
      if (!shot) return false;
      this.videoCapturedFrames.push(shot);
      this.gifPlanner.markCaptured();
      return true;
    },

    renderTimelineChart() {
      if (!this.$refs.chartCanvas) return;
      const chartCanvas = this.$refs.chartCanvas;
      const chartCtx = chartCanvas.getContext('2d');
      if (chartCanvas.width !== chartCanvas.clientWidth || chartCanvas.height !== chartCanvas.clientHeight) {
        chartCanvas.width = chartCanvas.clientWidth || 600;
        chartCanvas.height = chartCanvas.clientHeight || 160;
      }
      AnglesTimelineChart.render(
        chartCtx,
        chartCanvas.width,
        chartCanvas.height,
        this.videoSamplesHistory,
        this.videoCurrentTime,
        this.videoDuration,
        this.targets,
        this.loopRange,
        { emptyLabel: this.t('anglesTimelineEmpty') }
      );
    },

    handleChartCanvasClick(event) {
      if (!this.$refs.chartCanvas || !this.videoDuration) return;
      const rect = this.$refs.chartCanvas.getBoundingClientRect();
      const clickX = event.clientX - rect.left;
      const targetTime = AnglesTimelineChart.getTimeFromClick(clickX, rect.width, this.videoDuration);
      this.seekVideo(targetTime);
    },

    clearVideoChart() {
      this.videoSamplesHistory = [];
      this.chartHasSamples = false;
      this.videoCyclesCount = 0;
      this.averageBdcKneeAngle = null;
      this.torsoStabilityDegrees = null;
      this.renderTimelineChart();
      this.showToast('Gráfico limpo com sucesso.');
    },

    async exportVideoGif() {
      // Sem fotogramas guardados (ex.: análise integral sem nenhuma amostra desenhada) ainda se
      // exporta um fotograma — mas ANOTADO: imagem do vídeo com o esqueleto e os ângulos, em vez
      // do canvas visível tal como estiver. Nunca um GIF às escuras.
      if (!this.videoCapturedFrames.length) {
        const annotated = this.captureAnnotatedGifFrame();
        if (!annotated) {
          this.showToast('Nenhum fotograma de vídeo disponível para o GIF.', 4000);
          return;
        }
        this.videoCapturedFrames.push(annotated);
      }
      this.isExportingGif = true;
      this.showToast(`A compilar GIF animado com ${this.videoCapturedFrames.length} fotograma(s) anotado(s)...`);
      try {
        const compiled = await GifExportService.exportToGif(this.videoCapturedFrames, 100, `bikefit_${this.uploadedVideoName || 'video'}.gif`);
        // Sem API o serviço descarrega um fotograma anotado: dizê-lo, em vez de anunciar um GIF
        // que não foi compilado.
        if (compiled) this.showToast('GIF exportado com sucesso (com os traços do corpo)!');
        else this.showToast('API indisponível: descarregado um fotograma anotado (PNG) em vez do GIF animado.', 5000);
      } catch (err) {
        this.showToast(`Erro ao exportar GIF: ${err.message || err}`);
      } finally {
        this.isExportingGif = false;
      }
    },

    async exportVideoClip() {
      if (!this.$refs.canvas) return;
      this.isExportingClip = true;
      this.showToast('A gravar clipe do vídeo analisado...');
      try {
        const blob = await GifExportService.recordCanvasClip(this.$refs.canvas, 3500, 30);
        GifExportService.triggerDownload(blob, `bikefit_clipe_${this.uploadedVideoName || 'analise'}.webm`);
        this.showToast('Clipe descarregado com sucesso!');
      } catch (err) {
        this.showToast(`Erro ao gravar clipe: ${err.message || err}`);
      } finally {
        this.isExportingClip = false;
      }
    },
  },
};
