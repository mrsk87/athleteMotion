/** Postura do atleta (estrada ou aero) e os alvos angulares que dela dependem. */

import {
  POSTURE_ASK_COOLDOWN_MS,
  POSTURE_EVAL_EVERY_FRAMES,
  POSTURE_STORAGE_KEY,
  POSTURE_WINDOW_FRAMES,
} from '../constants';
import { ASK_CONFIDENCE, detectAeroPosture } from '../modules/aeroPostureDetector';
import { FinalPrescriptionEngine } from '../modules/finalPrescriptionEngine';
import { applyFlexibilityToTrunkTarget } from '../modules/positionOptimization';
import {
  DEFAULT_POSTURE,
  POSTURE_AERO,
  POSTURE_MODES,
  POSTURE_UPRIGHT,
  isValidPosture,
  resolveTargets,
} from '../modules/postureMode';

export const postureFeature = {
  computed: {
    /** Metadados da postura em vigor (ícone, rótulo e resumo). */
    postureMode() {
      return POSTURE_MODES[this.posture] || POSTURE_MODES[DEFAULT_POSTURE];
    },

    /** De onde veio a postura em vigor. */
    postureSourceLabel() {
      if (this.postureSource === 'manual') return 'escolhida por ti';
      if (this.postureSource === 'auto') return 'detetada automaticamente';
      return 'por omissão';
    },

    /** Linha dos alvos aplicados, igual à que sai no relatório copiado. */
    postureSummaryText() {
      return this.postureMode.summary;
    },

    /** Razões da última deteção (medidas e limiares), para mostrar sob a pergunta. */
    postureDetectionReasons() {
      return this.postureDetection?.reasons || [];
    },

    /** Uma linha com a evidência da deteção, quando há amostras suficientes. */
    postureDetectionLine() {
      const detection = this.postureDetection;
      if (!detection || !detection.sufficient) return '';
      const aero = Math.round((detection.aeroScore || 0) * 100);
      const upright = Math.round((detection.uprightScore || 0) * 100);
      return `Sinais (${detection.samples} amostras): ${detection.reasons.join(' · ')} → aero ${aero}% / estrada ${upright}%.`;
    },
  },
  methods: {
    /** Modalidade declarada na sessão (estrada, MTB, gravel, TT). */
    ridingStyleValue() {
      return this.sessionData?.athlete?.riding_style || 'road';
    },

    /**
     * Recalcula os alvos a partir da POSTURA em vigor e da modalidade.
     *
     * Quem decide os números é `postureMode.js` (fonte única de verdade). Nota de correção:
     * a modalidade TT já NÃO altera o alvo do joelho (148–158°) — a evidência não sustenta um
     * alvo diferente de 145–155° para a altura do selim em TT, e esse valor vinha produzindo
     * ordens de selim erradas em posição aero.
     */
    configureModalityTargets() {
      const base = resolveTargets({ posture: this.posture, ridingStyle: this.ridingStyleValue() });
      // Flexibilidade declarada no passo 1 desloca o alvo do tronco. É aplicado AQUI (e não só no
      // motor) para que as leituras em direto, os relatórios e a prescrição mostrem o MESMO alvo:
      // a flexibilidade tem de contar em todo o lado, não apenas no texto final.
      const flexibility = this.sessionData?.athlete?.flexibility || 'medium';
      const adjust = applyFlexibilityToTrunkTarget(base.back, flexibility, this.posture);
      this.flexibilityAdjust = adjust;
      this.targets = adjust.shift ? { ...base, back: adjust.range } : base;
      // O motor recebe `flexibilityApplied: true` (ver `equipmentContext`) para não deslocar de novo.
    },

    /** Postura guardada neste dispositivo (se existir). */
    loadStoredPosture() {
      try {
        return typeof localStorage !== 'undefined' ? localStorage.getItem(POSTURE_STORAGE_KEY) : null;
      } catch {
        return null;
      }
    },

    /**
     * Muda a postura em vigor, aplica os alvos e (em modo vídeo já analisado) reconstrói a
     * prescrição final com os alvos novos — a prescrição continua a ser uma só e não muda sozinha.
     *
     * @param {string} posture 'upright' | 'aero'
     * @param {string} source 'manual' (escolha do utilizador) | 'auto' (detetada)
     */
    setPosture(posture, source = 'manual') {
      if (!isValidPosture(posture)) return;
      const changed = posture !== this.posture;
      this.posture = posture;
      this.postureSource = source;
      this.showPosturePrompt = false;
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(POSTURE_STORAGE_KEY, posture);
      } catch {
        // Persistência indisponível (modo privado): a escolha vale apenas para esta sessão.
      }
      this.configureModalityTargets();
      if (changed) this.rebuildFinalPrescriptionForPosture();
    },

    /** Resposta afirmativa à pergunta "atleta está em posição aero?" */
    confirmAeroPosture() {
      this.setPosture(POSTURE_AERO, 'manual');
      this.showToast(`🪂 ${POSTURE_MODES[POSTURE_AERO].label}: alvos de aero aplicados.`, 4000);
    },

    /** Resposta negativa: o atleta está em posição de estrada (não voltar a perguntar já). */
    dismissAeroPosture() {
      this.setPosture(POSTURE_UPRIGHT, 'manual');
      this._lastPostureAskAt = Date.now();
      this.showToast('🚴 Postura de estrada confirmada.', 2500);
    },

    /** Escolha manual direta (etiquetas de postura na interface). */
    selectPosture(posture) {
      if (posture === this.posture && this.postureSource === 'manual') return;
      this.setPosture(posture, 'manual');
      this.showToast(`Postura: ${POSTURE_MODES[posture]?.label || posture}.`, 2500);
    },

    /** Volta ao modo automático (a postura passa a ser decidida pelo detetor). */
    useAutomaticPosture() {
      this.postureSource = 'default';
      try {
        if (typeof localStorage !== 'undefined') localStorage.removeItem(POSTURE_STORAGE_KEY);
      } catch {
        // sem persistência: apenas nesta sessão
      }
      this.postureDetection = null;
      this.showPosturePrompt = false;
      this._lastPostureAskAt = 0;
      // Reavalia JÁ com as observações que existem: a postura atual é mantida se os sinais a
      // confirmarem, e corrigida de imediato se os sinais disserem o contrário (em vez de ficar
      // à espera de novos fotogramas, que com a câmara tapada nunca chegariam).
      this.evaluatePosture();
      this.showToast('🤖 Deteção automática de postura reativada.', 3000);
    },

    /**
     * Guarda uma observação para a deteção de postura e reavalia periodicamente.
     * É chamada a cada fotograma analisado (câmara) e a cada amostra do varrimento (vídeo).
     */
    recordPostureFrame({ costas, braco, points }) {
      this._postureFrames.push({ costas, braco, points });
      if (this._postureFrames.length > POSTURE_WINDOW_FRAMES) {
        this._postureFrames.splice(0, this._postureFrames.length - POSTURE_WINDOW_FRAMES);
      }
      this._postureFrameCounter += 1;
      if (this._postureFrameCounter % POSTURE_EVAL_EVERY_FRAMES === 0) this.evaluatePosture();
    },

    /**
     * Reavalia a postura a partir da janela de observações.
     *
     * Duas decisões distintas, de propósito:
     *  - `auto`: evidência franca de aero e o utilizador nunca escolheu → aplica sozinho.
     *  - `ask`: evidência parcial (ou escolha manual em sentido contrário) → PERGUNTA.
     * Nunca se sobrepõe uma escolha manual em silêncio.
     */
    evaluatePosture() {
      const detection = detectAeroPosture({
        frames: this._postureFrames,
        confirmedPosture: this.posture,
        isManualChoice: this.postureSource === 'manual',
      });
      this.postureDetection = detection;
      if (!detection.sufficient) return false;

      if (detection.action === 'auto' && detection.posture !== this.posture) {
        this.setPosture(detection.posture, 'auto');
        this.showToast(
          `🪂 Posição aero detetada (${Math.round(detection.confidence * 100)}% de confiança): alvos de aero aplicados. Corrige com a etiqueta de postura.`,
          5000
        );
        return true;
      }

      if (detection.action === 'ask') {
        return this.requestPostureConfirmation(detection);
      }
      return false;
    },

    /** Mostra a pergunta de confirmação, com intervalo mínimo entre perguntas. */
    requestPostureConfirmation(detection) {
      if (this.showPosturePrompt) return false;
      if (Date.now() - this._lastPostureAskAt < POSTURE_ASK_COOLDOWN_MS) return false;
      if (detection.aeroScore < ASK_CONFIDENCE) return false;
      this._lastPostureAskAt = Date.now();
      this.showPosturePrompt = true;
      return true;
    },

    /** Alvos em vigor, em texto (usado na interface e no relatório copiado). */
    postureTargetsLine(posture = this.posture) {
      const mode = POSTURE_MODES[posture] || POSTURE_MODES[DEFAULT_POSTURE];
      return `${mode.icon} ${mode.label}`;
    },

    /**
     * Reconstrói a prescrição final quando a postura muda DEPOIS da análise do vídeo.
     * Usa o resumo já guardado (`videoScanSummary`): nada é reanalisado, só os alvos mudam.
     * Assim a prescrição continua única e imutável por postura, em vez de "ir mudando".
     */
    rebuildFinalPrescriptionForPosture() {
      if (this.videoSourceMode !== 'file' || !this.videoScanSummary) return;
      this.videoFinalPrescription = FinalPrescriptionEngine.build({
        analysis: this.videoScanSummary,
        scanning: false,
        progress: this.videoScanProgress,
        profile: this.athleteProfile,
        targets: this.targets,
        posture: this.posture,
        postureDetection: this.postureDetection,
        equipment: this.equipmentContext,
        video: { name: this.uploadedVideoName, durationSeconds: this.videoDuration },
      });
    },
  },
};
