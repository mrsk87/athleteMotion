/** Órbita do pé: rastreio e resumo do movimento do pedal. */

import { FOOT_ORBIT_LIVE_INTERVAL_MS, FOOT_ORBIT_STORAGE_KEY } from '../constants';

export const footOrbitFeature = {
  computed: {
    /**
     * Posição do pé NA PEDALEIRA no instante em reprodução (12h em cima, 6h em baixo, 3h/9h nos
     * intermédios), lida da rotação da própria órbita.
     *
     * Sem órbita registada devolve string vazia (a interface mostra o aviso próprio). Como lê
     * `videoCurrentTime`, acompanha a reprodução: o valor muda com o pé a andar na roda.
     */
    footOrbitPositionText() {
      // O rasto é `markRaw` (não passa pelo sistema de reatividade, porque corre a cada quadro):
      // a dependência reativa é o RESUMO, que é substituído sempre que a órbita ganha um ponto.
      // Sem esta leitura, o computado ficava em cache a devolver vazio até a reprodução mexer.
      if (!this.footOrbitSummary || !this.footOrbitTrace?.isDrawable) return '';
      const position = this.footOrbitTrace.positionAt(this.videoCurrentTime);
      if (!position) return '';
      // Fora da janela de tolerância a hora é aproximada e diz-se quanto (± graus).
      const label = position.atCardinal
        ? position.label
        : `≈ ${position.label} ±${Math.round(position.deltaDeg)}°`;
      return `${this.t('footOrbitPosition')}: ${label} · ${position.time.toFixed(1)}s`;
    },

    /**
     * Rótulo de fase da pedaleira e grau ótimo da posição atual (12h, 3h, 6h, 9h).
     * Permite ao utilizador compreender o ângulo ótimo esperado para cada fase da pedaleira.
     */
    currentCrankPhaseBadge() {
      if (!this.liveAngles.joelho) return '';
      const pos = this.footOrbitTrace?.isDrawable
        ? this.footOrbitTrace.positionAt(this.videoCurrentTime)
        : null;
      if (pos?.key === 'bdc' || (!pos && this.lastBdcKneeAngle && Math.abs(this.liveAngles.joelho - this.lastBdcKneeAngle) < 6)) {
        const [minK, maxK] = this.targets.knee;
        return `🦶 6h (BDC): Joelho ${Math.round(this.liveAngles.joelho)}° · Alvo ${minK}–${maxK}° (Selim)`;
      }
      if (pos?.key === 'tdc' || (!pos && this.liveAngles.joelho < 85)) {
        return `🦶 12h (TDC): Joelho ${Math.round(this.liveAngles.joelho)}° · Ótimo 60–80° (Fecho Anca)`;
      }
      if (pos?.key === '90deg' || (!pos && this.liveAngles.joelho >= 95 && this.liveAngles.joelho <= 125)) {
        return `🦶 3h: Joelho ${Math.round(this.liveAngles.joelho)}° · Ótimo 100–120° (KOPS)`;
      }
      if (pos?.key === '270deg') {
        return `🦶 9h: Joelho ${Math.round(this.liveAngles.joelho)}° · Ótimo 100–125° (Recuperação)`;
      }
      return '';
    },

    /**
     * Linha de resumo da órbita do pé: voltas, sentido, diâmetro e forma do circuito.
     *
     * Sem órbita registada devolve string vazia (a interface mostra então o aviso próprio), pelo
     * que nunca aparecem zeros a fingir de medição.
     */
    footOrbitText() {
      const summary = this.footOrbitSummary;
      if (!summary) return '';
      const parts = [`${summary.turns} ${this.t('footOrbitTurns')}`];
      if (summary.direction) {
        parts.push(this.t(summary.direction === 'cw' ? 'footOrbitClockwise' : 'footOrbitCounterClockwise'));
      }
      if (summary.diameterPx) {
        const value = summary.diameterMm ? `${summary.diameterMm} mm` : `${summary.diameterPx} px`;
        parts.push(`${this.t('footOrbitDiameter')} ≈ ${value}`);
      }
      if (summary.travelPx) {
        parts.push(`${this.t('footOrbitTravel')} ${summary.travelPx.width}×${summary.travelPx.height} px`);
      }
      if (summary.circularity !== null) {
        parts.push(
          summary.isCircular
            ? this.t('footOrbitCircular')
            : `${this.t('footOrbitNotCircular')} ±${Math.round(summary.circularity * 100)}%`
        );
      }
      return parts.join(' · ');
    },
  },
  methods: {
    /** Recupera a preferência do rastreio da órbita do pé (mostrar/ocultar). Falha em silêncio. */
    loadFootOrbitPreference() {
      let prefs = null;
      try {
        const raw = window.localStorage.getItem(FOOT_ORBIT_STORAGE_KEY);
        prefs = raw ? JSON.parse(raw) : null;
      } catch {
        prefs = null;
      }
      // Sem preferência guardada fica ligado: o rastreio é o que o utilizador pediu para ver.
      this.showFootOrbit = !prefs || prefs.enabled !== false;
    },

    /** Grava a preferência do rastreio da órbita do pé neste dispositivo. */
    persistFootOrbitPreference() {
      try {
        window.localStorage.setItem(FOOT_ORBIT_STORAGE_KEY, JSON.stringify({ enabled: this.showFootOrbit }));
      } catch {
        // Sem armazenamento: a escolha vale só para esta sessão.
      }
    },

    /** Seletor mostrar/ocultar a órbita do pé (persistido). */
    toggleFootOrbit(value) {
      if (typeof value === 'boolean') this.showFootOrbit = value;
      this.persistFootOrbitPreference();
      this.showToast(this.showFootOrbit ? '🦶 Rastreio do pé ligado.' : '🦶 Rastreio do pé desligado.');
      this.renderTimelineChart();
      // Redesenha já o fotograma atual: o rasto aparece/desaparece sem esperar pelo próximo quadro.
      if (this.videoSourceMode !== 'camera') this.poseRunner.drawCurrentFrame();
    },

    /**
     * Guarda um ponto da órbita do pé a partir de um fotograma ao vivo.
     *
     * O intervalo mínimo evita repetir o mesmo instante (a inferência pode correr a 60 FPS) e o
     * ponto é guardado em coordenadas normalizadas, para o desenho servir qualquer resolução.
     */
    recordFootOrbitPoint(points, width, height) {
      const ankle = points?.anklePt;
      if (!ankle || !width || !height) return false;
      const now = performance.now();
      if (now - this._lastFootOrbitPointAt < FOOT_ORBIT_LIVE_INTERVAL_MS) return false;
      this._lastFootOrbitPointAt = now;
      const added = this.footOrbitTrace.addPoint(this.videoCurrentTime || now / 1000, ankle.x / width, ankle.y / height);
      if (added) this.refreshFootOrbitSummary();
      return added;
    },

    /** Recalcula o resumo da órbita (voltas, sentido, diâmetro) para a interface. */
    refreshFootOrbitSummary() {
      const trace = this.footOrbitTrace;
      if (!trace || !trace.isDrawable) {
        this.footOrbitSummary = null;
        return null;
      }
      this.footOrbitSummary = trace.summary({ pixelsPerMm: this.spatialCalibrator?.pixelsPerMm || null });
      return this.footOrbitSummary;
    },

    /**
     * Publica as observações do VARRIMENTO INTEGRAL no gráfico e na órbita do pé.
     *
     * PORQUÊ: a análise integral mede os ângulos em centenas de instantes e deitava-os fora — o
     * gráfico da evolução só se enchia durante a reprodução posterior (e uma "A reproduzir vídeo
     * para registar curvas angulares..." ficava no ecrã depois de uma análise completa). Agora a
     * curva do vídeo inteiro aparece assim que a análise acaba, e a reprodução só move o cursor.
     *
     * @param {Array} observations - observações do `FullVideoScanRunner`
     * @param {{ width:number, height:number }} [frame] - resolução em que foram medidas
     * @returns {number} número de amostras publicadas
     */
    publishScanSamples(observations = [], frame = null) {
      const ordered = observations
        .filter((o) => o && Number.isFinite(o.time) && o.angles)
        .slice()
        .sort((a, b) => a.time - b.time);

      this.footOrbitTrace.reset();
      this._lastFootOrbitPointAt = 0;
      if (frame) this.footOrbitTrace.frame = { width: frame.width, height: frame.height };

      ordered.forEach((o) => {
        const angles = o.angles || {};            this.videoSamplesHistory.push({
              time: o.time,
              joelho: angles.joelho ?? null,
              costas: angles.costas ?? null,
              braco: angles.braco ?? null,
              tornozelo: angles.tornozelo ?? null,
              cabeca: angles.cabeca ?? null,
              anca: angles.anca ?? null,
              isFullBody: o.isFullBodyVisible !== false,
            });
            this.footOrbitTrace.addObservation(o, frame);
          });

          this.chartSampleSource = ordered.length ? 'scan' : null;
          this.chartHasSamples = ordered.length >= 1;
      this.refreshFootOrbitSummary();
      this.renderTimelineChart();
      return ordered.length;
    },
  },
};
