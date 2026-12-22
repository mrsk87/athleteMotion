/** Análise integral do vídeo, do varrimento à prescrição final. */

import { STABILITY_POSITIONS } from '../constants';
import { detectAeroPosture } from '../modules/aeroPostureDetector';
import { BiomechanicsComputer } from '../modules/biomechanicsComputer';
import { CRANK_POSITION_RULES } from '../modules/crankPositionRules';
import { FinalPrescriptionEngine } from '../modules/finalPrescriptionEngine';
import { FullVideoAnalysisPipeline } from '../modules/fullVideoAnalysisPipeline';
import { FullVideoScanRunner } from '../modules/fullVideoScanRunner';

export const videoAnalysisFeature = {
  computed: {
    /**
     * Vista do relatório final, no formato que a interface já sabe mostrar.
     * `null` só quando não há qualquer estado (ex.: modo câmara).
     */
    videoFinalReport() {
      const final = this.videoFinalPrescription;
      if (final) return FinalPrescriptionEngine.toReportView(final);
      if (!this.isFullVideoScanRunning && !this.uploadedVideoFile) return null;
      return FinalPrescriptionEngine.toReportView(
        FinalPrescriptionEngine.build({
          analysis: null,
          scanning: this.isFullVideoScanRunning,
          progress: this.videoScanProgress,
          profile: this.athleteProfile,
          targets: this.targets,
          posture: this.posture,
          equipment: this.equipmentContext,
          video: { name: this.uploadedVideoName, durationSeconds: this.videoDuration },
        })
      );
    },

    /** Posições do cranque da análise final, na ordem canónica 12h → 3h → 6h → 9h. */
    videoPositionsList() {
      const positions = this.videoFinalPrescription?.positions || {};
      return STABILITY_POSITIONS.map((key) => positions[key]).filter(Boolean);
    },

    /**
     * Ajustes da análise integral do vídeo, prontos para a tabela que aparece por baixo dos
     * cartões por posição — o mesmo formato que a análise de fotos já mostra.
     *
     * Cada linha diz EM QUE POSIÇÃO DO PÉ (pedal) a medida foi feita: o ângulo da perna só é
     * interpretável com essa etiqueta (o joelho com o pé em cima é ~2x mais fletido do que com o
     * pé em baixo). É esta a fidelidade que o relatório tem de ter.
     */
    videoAdjustments() {
      const items = this.activeTuningReport?.items;
      if (!Array.isArray(items)) return [];
      return items.map((item) => {
        const rule = item.position ? CRANK_POSITION_RULES[item.position] : null;
        const positionLabel = item.positionLabel || (rule ? rule.label : null);
        const positionFoot = item.positionFoot || item.statistics?.footPositionPt || (rule ? rule.footPositionPt : null);
        const measured = item.measured ?? (item.statistics?.median !== undefined ? String(item.statistics.median) : null);
        const target = item.target || (Array.isArray(item.statistics?.target) ? `${item.statistics.target[0]} – ${item.statistics.target[1]}` : null);
        return {
          ...item,
          positionLabel,
          positionFoot,
          measuredLine: [measured, target ? `alvo ${target}` : null].filter(Boolean).join(' · ') || '—',
          positionLine: [positionLabel, positionFoot].filter(Boolean).join(' · ') || 'vídeo completo',
        };
      });
    },

    /** Quantos componentes têm mesmo de ser afinados (os descritivos não são ordens). */
    videoAdjustmentCount() {
      return this.videoAdjustments.filter((item) => item.status !== 'ok').length;
    },

    /** Existe prescrição pronta com ajustes para mostrar por baixo da análise? */
    videoHasAdjustments() {
      return this.videoFinalPrescription?.status === 'ready' && this.videoAdjustments.length > 0;
    },

    videoScanLabel() {
      const stage = this.videoScanProgress.stage;
      if (stage === 'refine') return 'A refinar os fotogramas das posições 12h / 3h / 6h / 9h';
      if (stage === 'grid' || stage === 'grid-complete') return 'A percorrer o vídeo inteiro (passagem de reconhecimento)';
      return 'A preparar a análise integral do vídeo';
    },
  },
  methods: {
    /** Reinicia o estado da análise (obrigatório a cada vídeo novo). */
    resetVideoAnalysisState() {
      this.videoScanSummary = null;
      this.videoFinalPrescription = null;
      // A curva dos ângulos e a órbita do pé pertencem AO VÍDEO: uma análise nova começa com o
      // gráfico vazio (o varrimento volta a publicar a curva completa quando terminar).
      this.videoSamplesHistory = [];
      this.chartSampleSource = null;
      this.footOrbitTrace.reset();
      this.footOrbitSummary = null;
      this._lastFootOrbitPointAt = 0;
      // Álbum do GIF: uma análise nova começa com uma sequência nova (o varrimento enche-a com
      // fotogramas anotados distribuídos pelo vídeo todo).
      this.videoCapturedFrames = [];
      this.gifPlanner.reset();
      // A janela de postura também é reiniciada: as observações antigas pertenciam a outro vídeo.
      this._postureFrames = [];
      this._postureFrameCounter = 0;
      this.showPosturePrompt = false;
      this.videoScanProgress = {
        percent: 0,
        stage: 'idle',
        scannedSeconds: 0,
        totalSeconds: this.videoDuration || 0,
        samples: 0,
        failures: 0,
        elapsedMs: 0,
      };
    },

    /** Pede o perfil do atleta (se faltar) e arranca a análise integral do vídeo. */
    async requestFullVideoAnalysis() {
      if (this.videoSourceMode !== 'file' || !this.uploadedVideoFile) return;
      // A duração tem de estar resolvida ANTES: sem ela o varrimento não sabe onde acabar.
      await this.resolveVideoDuration();
      if (!this.athleteProfileComplete) {
        this.prefillProfileFromSession();
      }
      this.startFullVideoAnalysis();
    },

    /**
     * Duração finita do vídeo (delegada em `VideoUploadManager.resolveDuration`).
     *
     * Sem ela a análise não sabe onde acabar e a marcha-atrás não sabe onde é o fim, pelo que
     * esta resolução serve os dois caminhos.
     */
    async resolveVideoDuration() {
      // A receita vive no gestor do vídeo (é ele que conhece o elemento e é lá que a MARCHA-ATRÁS
      // também precisa dela): uma única implementação para os dois caminhos — análise e recuo.
      const duration = await this.videoUploadMgr.resolveDuration();
      if (duration > 0) this.videoDuration = duration;
      return duration;
    },

    /**
     * Varre o vídeo INTEIRO (malha + refinação) e só no fim calcula a prescrição final.
     * Enquanto corre, não existe nenhuma recomendação em nenhum painel.
     */
    async startFullVideoAnalysis() {
      const video = this.$refs.video;
      if (!video || this.isFullVideoScanRunning) return;
      if (!this.videoDuration || this.videoDuration <= 0) {
        this.showToast('⚠️ Duração do vídeo desconhecida — análise impossível.', 4000);
        return;
      }

      // A partir daqui o vídeo pertence ao varrimento: nenhum controlo de reprodução pode
      // emitir seeks em paralelo (dois seeks sobrepostos = imagem parada).
      this.videoUploadMgr.setTransportLocked(true);
      this.resetVideoAnalysisState();
      this.isFullVideoScanRunning = true;
      this.videoScanProgress = {
        percent: 0,
        stage: 'grid',
        scannedSeconds: 0,
        totalSeconds: this.videoDuration,
        samples: 0,
        failures: 0,
        elapsedMs: 0,
      };
      this.hasDetectedPose = false;
      this.showToast('🔎 A analisar o vídeo inteiro. A prescrição só sai no fim.', 6000);
      this.debugLogMgr.addLog('info', `Varrimento integral iniciado (${this.videoDuration.toFixed(2)}s de vídeo).`);

      const scanner = new FullVideoScanRunner({
        processFrame: (time) => this._processScanFrame(time),
        onLog: (type, msg) => this.debugLogMgr.addLog(type, msg),
      });

      const pipeline = new FullVideoAnalysisPipeline({
        scanner,
        onProgress: (payload) => this.updateScanProgress(payload),
        onLog: (type, msg) => this.debugLogMgr.addLog(type, msg),
      });
      this._videoPipeline = pipeline;

      try {
        const analysis = await pipeline.run({ duration: this.videoDuration });
        this.videoScanSummary = analysis;
        this.announceDetectedPosture();
        this.videoFinalPrescription = FinalPrescriptionEngine.build({
          analysis,
          scanning: false,
          progress: this.videoScanProgress,
          profile: this.athleteProfile,
          targets: this.targets,
          posture: this.posture,
          postureDetection: this.postureDetection,
          equipment: this.equipmentContext,
          video: { name: this.uploadedVideoName, durationSeconds: this.videoDuration },
        });
        this.announceFinalAnalysis();
        if (this.videoFinalPrescription?.status === 'ready') {
          this.showTuningReportModal = true;
        }
      } catch (err) {
        this.debugLogMgr.addLog('error', `Análise integral falhou: ${err?.message || err}`);
        this.videoFinalPrescription = FinalPrescriptionEngine.build({
          analysis: { status: 'failed', reason: `Falha inesperada na análise: ${err?.message || err}` },
          profile: this.athleteProfile,
          targets: this.targets,
          posture: this.posture,
          video: { name: this.uploadedVideoName, durationSeconds: this.videoDuration },
        });
      } finally {
        // A curva dos ângulos e a órbita do pé saem da PRÓPRIA análise (o varrimento mediu
        // centenas de instantes: não se deitam fora nem se espera por uma reprodução posterior
        // para o gráfico deixar de estar vazio). Em caso de cancelamento ou falha publica-se o
        // que o vídeo realmente foi analisado — parcial, como a percentagem que fica no relatório.
        this.publishScanSamples(scanner.observations, {
          width: video.videoWidth || this.$refs.canvas?.width || 0,
          height: video.videoHeight || this.$refs.canvas?.height || 0,
        });
        this.isFullVideoScanRunning = false;
        this._videoPipeline = null;
        // Devolver o controlo ao utilizador ANTES de retomar a reprodução.
        this.videoUploadMgr.setTransportLocked(false);
        // NÃO se força 100% aqui: se o varrimento abortou a meio, a percentagem que fica no
        // relatório é a que o vídeo realmente foi analisado (o motivo é mostrado ao lado).
        // Só DEPOIS da análise o vídeo começa a rodar, para estudo visual (loop total) — e, se o
        // utilizador pediu para recuar durante a análise, é o RECUO que retoma.
        this.poseRunner.startLoop(video, this.$refs.canvas, this.ctx, () => this._shouldAnalyzeLive());
        this.videoUploadMgr.play({ automatic: true });
        this.syncLoopStateFromManager();
      }
    },

    /**
     * Depois de varrer o vídeo, decide a postura com base no vídeo inteiro.
     * Aplica sozinho quando a evidência é franca; quando é parcial, deixa a PERGUNTA aberta
     * (é o pedido explícito: "detetar e perguntar para confirmar").
     */
    announceDetectedPosture() {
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
          `🪂 O vídeo mostra uma posição aero (${Math.round(detection.confidence * 100)}%): alvos de aero aplicados.`,
          6000
        );
        return true;
      }
      if (detection.action === 'ask') {
        this.showPosturePrompt = true;
        this._lastPostureAskAt = Date.now();
        return true;
      }
      return false;
    },

    /** Comunica o desfecho da análise, incluindo o motivo quando não há prescrição. */
    announceFinalAnalysis() {
      const final = this.videoFinalPrescription;
      if (!final) return;
      if (final.status === 'ready') {
        const revolutions = final.phase?.completeRevolutions ?? 0;
        this.showToast(
          `✅ Análise concluída: ${revolutions} pedalada(s) em 12h/3h/6h/9h. ` +
            `Prescrição final: ${final.prescriptions.length} componente(s) a ajustar (confiança ${final.confidence.label.toLowerCase()}).`,
          9000
        );
      } else {
        this.showToast(`⚠️ Análise concluída sem prescrição: ${final.lockReason}`, 9000);
      }
    },

    cancelFullVideoAnalysis() {
      if (this._videoPipeline) this._videoPipeline.cancel();
    },

    updateScanProgress(payload = {}) {
      const previous = this.videoScanProgress;
      this.videoScanProgress = {
        percent:
          typeof payload.percent === 'number' ? Math.round(payload.percent * 10) / 10 : previous.percent,
        stage: payload.stage || previous.stage,
        scannedSeconds: typeof payload.time === 'number' ? Math.round(payload.time * 100) / 100 : previous.scannedSeconds,
        totalSeconds: this.videoDuration || 0,
        samples: payload.samples ?? previous.samples,
        failures: payload.failures ?? previous.failures,
        elapsedMs: payload.elapsedMs ?? previous.elapsedMs,
      };
    },

    /**
     * Processa UM fotograma do varrimento: coloca o vídeo no instante pedido, espera pela
     * descodificação e infere a pose — devolvendo a observação biomecânica desse instante.
     */
    async _processScanFrame(time) {
      const video = this.$refs.video;
      if (!video) return null;

      await this._seekVideoTo(time);
      if (!this.poseRunner.poseInstance) this.poseRunner.initPose();
      const results = await this.poseRunner.inferFrame(video, 4000);
      if (!results) return null;

      const observation = this._buildScanObservation(results, time, video);

      // O GIF sai também da análise integral: cada amostra do varrimento pode contribuir com um
      // fotograma anotado, distribuído pelo vídeo inteiro. É isto que garante que o GIF exportado
      // depois de analisar tem os traços do corpo em todo o vídeo, e não uma só imagem.
      if (observation) {
        this.collectGifFrame(time, {
          landmarks: results.poseLandmarks,
          angles: observation.angles,
        }, { evenSpread: true });
      }

      return observation;
    },

    /**
     * Posiciona o vídeo num instante e espera pelo evento `seeked`.
     * SEMPRE um seek de cada vez: atribuir `currentTime` cancela o seek anterior, e foi
     * exatamente esse sobrepor de seeks que deixava o vídeo "parado".
     */
    _seekVideoTo(time) {
      const video = this.$refs.video;
      return new Promise((resolve) => {
        if (!video) return resolve(false);
        const maxTime = Math.max(0, (video.duration || this.videoDuration || 0) - 0.001);
        const target = Math.max(0, Math.min(time, maxTime));
        let settled = false;
        let timer = null;

        const finish = (ok) => {
          if (settled) return;
          settled = true;
          video.removeEventListener('seeked', onSeeked);
          if (timer) clearTimeout(timer);
          resolve(ok);
        };
        const onSeeked = () => finish(true);

        video.addEventListener('seeked', onSeeked);
        timer = setTimeout(() => finish(false), 900);
        try {
          video.currentTime = target;
        } catch (err) {
          finish(false);
          return;
        }
        // Se já estava exatamente neste instante, o evento não dispara: resolver já.
        if (Math.abs((video.currentTime || 0) - target) < 0.0005) finish(true);
      });
    },

    /** Converte o resultado do MediaPipe numa observação com ângulos, pontos e KOPS. */
    _buildScanObservation(results, time, video) {
      const landmarks = results?.poseLandmarks;
      if (!landmarks || landmarks.length < 33) return null;

      const w = video.videoWidth || this.$refs.canvas?.width || 640;
      const h = video.videoHeight || this.$refs.canvas?.height || 480;
      const computed = BiomechanicsComputer.computeFrameAngles({
        lm: landmarks,
        side: this.currentSide,
        manualTracker: null,
      });
      const { anklePt, kneePt, hipPt } = computed.points || {};
      if (!anklePt || !kneePt || !hipPt) return null;

      // Cada amostra do varrimento alimenta também o detetor de postura: é assim que a análise
      // integral do vídeo consegue dizer se o atleta pedalava em aero ou em posição ereta.
      this.recordPostureFrame({ costas: computed.costas, braco: computed.braco, points: computed.points });

      const toPx = (pt) => ({ x: pt.x * w, y: pt.y * h });
      let kops = null;
      try {
        kops = this.kopsAnalyzer.analyze(kneePt, anklePt, w, h, hipPt, this.spatialCalibrator?.pixelsPerMm || null);
      } catch (err) {
        kops = null;
      }

      return {
        time,
        ankle: toPx(anklePt),
        knee: toPx(kneePt),
        hip: toPx(hipPt),
        angles: {
          joelho: computed.joelho,
          costas: computed.costas,
          braco: computed.braco,
          tornozelo: computed.tornozelo,
          cabeca: computed.cabeca,
          anca: computed.anca,
          antebraco: computed.antebraco,
        },
        kops: kops ? { offsetMm: kops.offsetMm, status: kops.status } : null,
        isFullBodyVisible: computed.isFullBodyVisible,
        missingSegments: computed.missingSegments || [],
      };
    },
  },
};
