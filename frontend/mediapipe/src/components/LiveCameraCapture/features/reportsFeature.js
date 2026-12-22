/** Relatórios: conteúdo, cópia, impressão e comparação de sessões. */

import { CoherentRecommendationEngine } from '../modules/coherentRecommendationEngine';
import { FinalPrescriptionEngine } from '../modules/finalPrescriptionEngine';
import { LiveTuningReportManager } from '../modules/liveTuningReportManager';
import { buildPhaseCards } from '../modules/positionOptimization';

export const reportsFeature = {
  computed: {
    /**
     * Relatório de afinações mostrado na interface.
     *
     * MODO VÍDEO: devolve o RELATÓRIO FINAL já calculado — ou, enquanto o varrimento corre,
     * o estado bloqueado com a percentagem. Deliberadamente NÃO lê `liveAngles` nem
     * `lastBdcKneeAngle` (que mudam a cada fotograma): era precisamente isso que fazia a
     * recomendação mudar conforme o vídeo avançava. A telemetria ao vivo continua na HUD,
     * porque uma MEDIDA instantânea não é a mesma coisa que uma PRESCRIÇÃO.
     */
    activeTuningReport() {
      if (this.videoSourceMode === 'file') {
        return this.videoFinalReport;
      }
      return LiveTuningReportManager.generateReport({
        bdcKneeAngle: this.lastBdcKneeAngle,
        liveAngles: this.liveAngles,
        kopsResult: this.kopsResult,
        targets: this.targets,
        isFullBody: this.isFullBodyVisible,
        rpm: this.currentRpm,
        psi: this.livePsi,
        posture: this.posture,
        postureDetection: this.postureDetection,
      });
    },

    nonCompliantItems() {
      if (!this.activeTuningReport || !this.activeTuningReport.items) return [];
      return this.activeTuningReport.items.filter((item) => item.status !== 'ok');
    },

    /**
     * Dados do passo 1 (atleta + bicicleta) que o motor de recomendações usa para PESAR AS PEÇAS:
     * largura do guiador contra os ombros, crenque contra o cavalo, forma do guiador contra o
     * tronco, e alvos absolutos no selim (cm) e no avanço (mm).
     *
     * Sem isto o motor só via ângulos — e podia mandar trocar um guiador de 420 mm a quem tem
     * 40 cm de ombros, ou uma ordem em milímetros relativos a quem já disse quanto tem montado.
     * A costura do perfil (peso/sapato/altura) serve de reserva quando a sessão não a traz.
     */
    equipmentContext() {
      const athlete = this.sessionData?.athlete || {};
      return {
        athlete: {
          ...athlete,
          inseam_cm: athlete.inseam_cm ?? this.athleteProfile?.inseamCm ?? null,
          height_cm: athlete.height_cm ?? this.athleteProfile?.heightCm ?? null,
        },
        bike: this.sessionData?.bike || null,
        geometry: this.sessionData?.geometry || null,
        // Perfil da análise (peso, nº de sapato): entra no resumo técnico e nas notas mecânicas.
        profile: this.athleteProfile || {},
        // Flexibilidade + postura: os alvos em `this.targets` JÁ levam o deslocamento por
        // flexibilidade (ver `configureModalityTargets`), pelo que o motor não o aplica outra vez.
        flexibility: this.sessionData?.athlete?.flexibility || 'medium',
        flexibilityApplied: true,
      };
    },

    /**
     * Prescrição coerente, única, agregada a partir de todas as fotos analisadas.
     * Só existe com >= 2 fotos e nunca contém direções contraditórias.
     */
    coherentPrescription() {
      // Lê `imageRevision` de forma explícita: o gestor de fotos é `markRaw`,
      // pelo que só este contador garante a invalidação desta computed.
      const options = { posture: this.posture, ...this.equipmentContext };
      return this.imageRevision >= 0
        ? CoherentRecommendationEngine.build(this.imageItems, this.targets, options)
        : CoherentRecommendationEngine.build([], this.targets, options);
    },

    /**
     * Resumo técnico de ajuste (todos os dados fornecidos), por grupo, para a interface.
     * `null` enquanto não houver nada para resumir.
     */
    technicalSummaryRows() {
      return this.coherentPrescription?.dataAccounting?.rows || [];
    },

    technicalSummaryCounts() {
      const accounting = this.coherentPrescription?.dataAccounting;
      if (!accounting) return null;
      return { counted: accounting.counted, context: accounting.context, missing: accounting.missing };
    },

    /** Otimização por posição do pé: medido → alvo → ordem, para a tabela da interface. */
    positionOptimizationRows() {
      return this.coherentPrescription?.positionOptimization || [];
    },

    /**
     * Quadro clínico comparativo das QUATRO fases da pedalada (12h → 3h → 6h → 9h), gerado a partir
     * do MESMO motor que avalia as fotos.
     *
     * PORQUÊ ASSIM: o quadro antigo tinha metas fixas de estrada (joelho 145–155°, KOPS ±10 mm, anca
     * > 50°) escritas na marcação — o que contradizia o motor numa bicicleta de MTB, numa medição
     * dinâmica e numa posição aero — e só mostrava três fases (as 9h não existiam). Aqui cada fase
     * traz o objetivo declarado na SSOT das posições (`crankPositionRules`), as métricas COM medição
     * com o alvo próprio daquela posição e a ordem de ajuste que saiu para a peça (se saiu).
     */
    phaseCards() {
      return buildPhaseCards({
        evaluations: this.positionOptimizationRows,
        prescriptions: this.coherentPrescription?.prescriptions || [],
        positionMeta: (id) => this.imageAnalysisMgr.getPositionMeta(id),
        // O veredicto profissional depende da postura, da flexibilidade declarada e do regime de
        // medição: os mesmos 140° no joelho não significam o mesmo em estrada e em MTB, nem em
        // medição estática e em pedalada ativa.
        posture: this.posture,
        flexibility: this.sessionData?.athlete?.flexibility || 'medium',
        // O alvo do joelho desta galeria é o da convenção ESTÁTICA de Holmes (145–155°), que é o
        // que o motor de prescrição usa hoje. Declarar o regime mantém o alvo e o veredicto na
        // MESMA convenção — se o motor passar a usar o alvo dinâmico, passa a 'dynamic' aqui.
        regime: 'static',
      });
    },

    copyTechnicalSummary() {
      const text = this.coherentPrescription?.technicalSummaryText;
      if (!text) return;
      const athleteName = this.sessionData?.athlete?.name || 'Ciclista';
      const bikeModel = this.sessionData?.bike?.brand_model || this.sessionData?.bike?.model || 'Bicicleta';
      const full = `${text}\n${CoherentRecommendationEngine.formatText(this.coherentPrescription, athleteName, bikeModel)}`;
      navigator.clipboard.writeText(full).then(() => {
        this.showToast('📋 Resumo técnico (dados que contam) copiado!');
      }).catch(() => {
        this.showToast('Erro ao copiar texto.');
      });
    },

    coherentPrescriptionScore() {
      return CoherentRecommendationEngine.scoreOf(this.coherentPrescription);
    },
  },
  methods: {
    /** Copia o relatório FINAL (análise integral) para a área de transferência. */
    copyFinalVideoReport() {
      const final = this.videoFinalPrescription;
      if (!final) {
        this.showToast('Sem relatório final: a análise do vídeo ainda não terminou.');
        return;
      }
      const athleteName = this.sessionData?.athlete?.name || 'Ciclista';
      const bikeModel = this.sessionData?.bike?.model || 'Bicicleta';
      const text = FinalPrescriptionEngine.formatText(final, { athleteName, bikeModel });
      if (navigator.clipboard) {
        navigator.clipboard
          .writeText(text)
          .then(() => this.showToast('📋 Relatório final da análise integral copiado!'))
          .catch(() => this.showToast('Erro ao copiar o relatório.'));
      } else {
        this.showToast('Área de transferência indisponível.');
      }
    },

    toggleTuningReportModal() {
      this.showTuningReportModal = !this.showTuningReportModal;
    },

    copyTuningReport() {
      // Em modo vídeo só existe o relatório final (análise integral), que tem o seu próprio texto.
      if (this.videoSourceMode === 'file') {
        this.copyFinalVideoReport();
        return;
      }
      const athleteName = this.sessionData?.athlete?.name || 'Ciclista';
      const bikeModel = this.sessionData?.bike?.model || 'Bicicleta';
      const text = LiveTuningReportManager.formatTextSummary(
        this.activeTuningReport,
        athleteName,
        bikeModel
      );
      if (navigator.clipboard) {
        navigator.clipboard.writeText(text);
        this.showToast('📋 Relatório copiado para a área de transferência!');
      } else {
        this.showToast('Área de transferência indisponível.');
      }
    },

    printTuningReport() {
      window.print();
    },

    /**
     * Guarda a sessão atual como linha de base (pré-ajuste) para comparação posterior.
     */
    saveAsBaselineSession() {
      const session = {
        id: `session-baseline-${Date.now()}`,
        name: `${this.uploadedVideoName || 'Vídeo'} (Linha de Base - Pré-Ajuste)`,
        created_at: new Date().toISOString(),
        video_name: this.uploadedVideoName,
        angles: {
          knee_angle: this.lastBdcKneeAngle || this.liveAngles.joelho || 148,
          back_angle: this.liveAngles.costas || 44,
          arm_angle: this.liveAngles.braco || 158,
          ankle_angle: this.liveAngles.tornozelo || 98,
        },
        prescription: this.videoFinalPrescription,
        report: this.activeTuningReport,
      };
      try {
        window.localStorage.setItem('athleteMotion_baseline_session', JSON.stringify(session));
        this.showToast('💾 Sessão guardada como Linha de Base! Após aplicar as afinações na bicicleta, grave ou carregue o novo vídeo e clique em "Comparar Antes vs Depois".', 7000);
      } catch (err) {
        this.showToast('Erro ao guardar a linha de base no dispositivo.');
      }
    },

    /**
     * Navega para o comparador de sessões para comparar o pré-fit com o pós-fit.
     */
    openComparatorWithSession() {
      const current = {
        id: `session-current-${Date.now()}`,
        name: `${this.uploadedVideoName || 'Vídeo'} (Sessão Atual)`,
        created_at: new Date().toISOString(),
        angles: {
          knee_angle: this.lastBdcKneeAngle || this.liveAngles.joelho || 148,
          back_angle: this.liveAngles.costas || 44,
          arm_angle: this.liveAngles.braco || 158,
          ankle_angle: this.liveAngles.tornozelo || 98,
        },
        report: this.activeTuningReport,
      };
      this.$emit('session-completed', current);
      this.$emit('open-comparator', current);
      this.toggleTuningReportModal();
    },
  },
};
