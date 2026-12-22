/** Análise ao vivo: ângulos de cada fotograma, alarmes e recomendações imediatas. */

import { apiService } from '../../../services/api';
import { audioService } from '../../../services/audioFeedback';
import { STABILITY_POSITIONS } from '../constants';
import { BiomechanicsComputer } from '../modules/biomechanicsComputer';
import { POSTURE_AERO } from '../modules/postureMode';

export const liveAnalysisFeature = {
  computed: {
    smoothingLevelText() {
      const map = {
        ultra: 'Rigor Máximo',
        high: 'Suave',
        medium: 'Médio',
        low: 'Leve',
        off: 'Desligado',
      };
      return map[this.smoothingLevel] || this.smoothingLevel;
    },

    liveKneeStatus() {
      if (!this.liveAngles.joelho) return 'status-idle';
      const [minK, maxK] = this.targets.knee;
      return this.liveAngles.joelho >= minK && this.liveAngles.joelho <= maxK ? 'status-ok' : 'status-warn';
    },

    liveBackStatus() {
      if (!this.liveAngles.costas) return 'status-idle';
      const [minB, maxB] = this.targets.back;
      return this.liveAngles.costas >= minB && this.liveAngles.costas <= maxB ? 'status-ok' : 'status-warn';
    },

    missingBodyPartsText() {
      return this.missingBodyParts.length ? this.missingBodyParts.join(', ') : '';
    },

    realtimeRecommendations() {
      if (!this.isFullBodyVisible) return [];
      const recs = [];
      const [minK, maxK] = this.targets.knee;
      // RIGOR BIOMECÂNICO: A altura do selim SÓ é avaliada no Ponto Morto Inferior (6h / BDC).
      // Quando o ciclista pedala, o joelho flete naturalmente até 65°-75° ao subir (12h).
      // Avaliar o joelho fora do BDC gerava conselhos contraditórios de "subir" e "descer" selim.
      const knee = this.lastBdcKneeAngle;
      if (knee) {
        if (knee < minK) recs.push(`Selim Baixo (BDC ${knee}°): Eleve o selim entre 5mm e 10mm para atingir a meta ${minK}°–${maxK}°.`);
        else if (knee > maxK) recs.push(`Selim Alto (BDC ${knee}°): Desça o selim entre 5mm e 8mm para prevenir hiperextensão (${minK}°–${maxK}°).`);
        else recs.push(`Selim Alinhado (BDC ${knee}°): Extensão ideal dentro da meta ergonómica ${minK}°–${maxK}°.`);
      } else if (this.currentRpm > 0) {
        recs.push('A analisar pedalada: aguarde passagem no Ponto Morto Inferior (6h / BDC) para avaliar a altura do selim.');
      } else if (this.liveAngles.joelho && this.liveAngles.joelho >= 120) {
        if (this.liveAngles.joelho < minK) recs.push('Selim Baixo: Eleve o selim entre 5mm e 10mm para atingir extensão ideal.');
        else if (this.liveAngles.joelho > maxK) recs.push('Selim Alto: Desça o selim entre 5mm e 8mm para prevenir hiperextensão.');
      }
      // O KOPS prescreve recuo/avanço do selim só em posição ERETA: a referência de aero é o
      // ângulo de assento (78–86°), pelo que em aero o desvio é informação, não ordem.
      if (this.kopsResult && !this.kopsResult.isAligned) {
        if (this.posture === POSTURE_AERO) {
          recs.push(
            `KOPS (${this.kopsResult.offsetMm > 0 ? '+' : ''}${this.kopsResult.offsetMm} mm): descritivo em posição aero — a referência é o ângulo de assento (78–86°), não o joelho sobre o eixo do pedal.`
          );
        } else {
          recs.push(`KOPS: ${this.kopsResult.actionPt}.`);
        }
      }
      if (this.posture === POSTURE_AERO && typeof this.liveAngles.antebraco === 'number' && Array.isArray(this.targets.antebraco)) {
        const maxF = this.targets.antebraco[1];
        if (this.liveAngles.antebraco > maxF) {
          recs.push('Antebraço inclinado acima do alvo aero: eleve a ponta das extensões para nivelar o antebraço com o solo.');
        }
      }
      if (this.liveAngles.costas) {
        const [minB, maxB] = this.targets.back;
        if (this.liveAngles.costas < minB) recs.push('Tronco muito rebaixado: Eleve o guiador ou adicione espaçadores para aliviar a coluna.');
        else if (this.liveAngles.costas > maxB) recs.push('Tronco muito ereto: Pode descer o avanço para obter melhor perfil aerodinâmico.');
      }
      if (this.liveAngles.braco) {
        const [minE, maxE] = this.targets.elbow;
        if (this.liveAngles.braco > maxE) recs.push('Braços hiperestendidos: Reduza o alcance do avanço para fletir cotovelos.');
        else if (this.liveAngles.braco < minE) recs.push('Braços muito fletidos: Cockpit curto. Considere avançar o selim ou mesa mais longa.');
      }
      if (this.liveAngles.cabeca && this.targets.head) {
        const [minH, maxH] = this.targets.head;
        if (this.liveAngles.cabeca > maxH) {
          recs.push('Cabeça em sobre-extensão cervical: Mantenha o olhar relaxado na linha do horizonte.');
        } else if (this.liveAngles.cabeca < minH) {
          recs.push('Cabeça demasiado descaída: Eleve ligeiramente o queixo para desobstruir as vias respiratórias.');
        }
      }
      return recs;
    },

    activeRecommendations() {
      // Em modo vídeo SÓ o relatório final pode produzir recomendações.
      if (this.videoSourceMode === 'file') {
        if (!this.videoFinalPrescription || this.videoFinalPrescription.status !== 'ready') return [];
        return this.videoFinalPrescription.prescriptions.map((item) => `${item.badge} ${item.component}: ${item.action}`);
      }
      if (!this.isAnalyzing || !this.hasDetectedPose) return [];
      if (!this.isFullBodyVisible) {
        const missing = this.missingBodyParts.length ? this.missingBodyParts.join(', ') : 'membros em falta';
        return [`⚠️ Enquadramento Incompleto: Posicione-se para visualizar a totalidade do corpo (cabeça, braços, tronco e pernas). Em falta: ${missing}. Recomendações biomecânicas pausadas.`];
      }
      return this.realtimeRecommendations;
    },

    averageBdcKneeAngle() {
      if (this.videoSourceMode === 'file') {
        const metric = this.videoFinalPrescription?.positions?.bdc?.metrics?.find((m) => m.key === 'knee');
        return metric ? Math.round(metric.value) : null;
      }
      if (!this.bdcAnglesHistory.length) return this.lastBdcKneeAngle || null;
      const sum = this.bdcAnglesHistory.reduce((acc, v) => acc + v, 0);
      return Math.round(sum / this.bdcAnglesHistory.length);
    },

    torsoStabilityDegrees() {
      if (this.videoSourceMode === 'file') {
        const positions = this.videoFinalPrescription?.positions || {};
        const mads = STABILITY_POSITIONS.map((key) => positions[key]?.madAngles?.costas).filter(
          (v) => typeof v === 'number'
        );
        if (!mads.length) return null;
        // Dispersão mediana do tronco entre pedaladas: medida de estabilidade, não de posição.
        return Math.round(Math.max(...mads) * 10) / 10;
      }
      const backSamples = this.videoSamplesHistory.map((s) => s.costas).filter((v) => typeof v === 'number');
      if (backSamples.length < 5) return null;
      const minB = Math.min(...backSamples);
      const maxB = Math.max(...backSamples);
      return Math.round((maxB - minB) * 10) / 10;
    },

    videoCyclesCount() {
      if (this.videoSourceMode === 'file') {
        return this.videoFinalPrescription?.phase?.completeRevolutions ?? 0;
      }
      return this.bdcAnglesHistory.length;
    },

    /**
     * O corpo inteiro está enquadrado para orientações clínicas seguras?
     * Em modo vídeo isto lê a ANÁLISE FINAL (fração de amostras com corpo inteiro), não o flag
     * instantâneo da câmara — caso contrário o relatório final ficaria sem os cartões clínicos
     * porque a última inferência ao vivo não via o corpo todo.
     */
    analysisBodyComplete() {
      if (this.videoSourceMode === 'file') {
        const final = this.videoFinalPrescription;
        if (!final || final.status !== 'ready') return false;
        return (final.fullBodyRatio ?? 1) >= 0.8;
      }
      return this.isFullBodyVisible;
    },
  },
  methods: {
    onPoseResults(results, frameTime = null) {
      if (!this.isAnalyzing || !results?.poseLandmarks?.length) {
        this.hasDetectedPose = false;
        return;
      }
      this.hasDetectedPose = true;
      this.mediaPipeStatusText = 'A analisar pose...';
      this.mediaPipeStatusClass = 'status-ok';

      const rawLandmarks = this.isFlippedHorizontal
        ? results.poseLandmarks.map((lm) => ({ ...lm, x: 1.0 - lm.x }))
        : results.poseLandmarks;
      // O instante de VÍDEO do fotograma analisado acompanha a suavização: depois de um
      // seek ou de um fotograma novo, o filtro recomeça da leitura crua em vez de arrastar
      // a posição antiga — de outro modo o esqueleto chegava visivelmente atrasado à perna.
      this.lastSmoothedLandmarks = this.smoother.smooth(rawLandmarks, {
        time: Number.isFinite(frameTime) ? frameTime : this.videoCurrentTime,
      });

      const isLeft = this.currentSide === 'left';
      // Rastreio contínuo de características óticas (luz, relevo e bordas) nos fotogramas
      // Ímpares = Esquerdo, Pares = Direito (Lado da transmissão)
      if ((this.$refs.video || this.$refs.canvas) && this.hasManualMarkers) {
        this.manualTracker.updateOpticalTracking(this.$refs.video || this.$refs.canvas, {
          knee: this.lastSmoothedLandmarks[isLeft ? 25 : 26],
          ankle: this.lastSmoothedLandmarks[isLeft ? 27 : 28],
          hip: this.lastSmoothedLandmarks[isLeft ? 23 : 24],
          shoulder: this.lastSmoothedLandmarks[isLeft ? 11 : 12],
          elbow: this.lastSmoothedLandmarks[isLeft ? 13 : 14],
        });
      }

      // CromaTrack: marcadores cromáticos do fotograma atual, fundidos com a pose.
      this.runChromaDetection();

      const computed = BiomechanicsComputer.computeFrameAngles({
        lm: this.lastSmoothedLandmarks,
        side: this.currentSide,
        manualTracker: this.manualTracker,
        // Cadeia de origem dos pontos: manual (ação explícita) → cromático → marco do modelo.
        resolvePoint: (joint, fallback) => this.resolveTrackedPoint(joint, fallback),
      });

      this.liveAngles.joelho = computed.joelho;
      this.liveAngles.costas = computed.costas;
      this.liveAngles.braco = computed.braco;
      this.liveAngles.tornozelo = computed.tornozelo;
      this.liveAngles.cabeca = computed.cabeca;
      this.liveAngles.anca = computed.anca;
      this.liveAngles.antebraco = computed.antebraco;
      this.isFullBodyVisible = computed.isFullBodyVisible;
      this.missingBodyParts = computed.missingSegments;

      // Observação para o detetor de postura (janela deslizante + reavaliação periódica).
      this.recordPostureFrame({ costas: computed.costas, braco: computed.braco, points: computed.points });

      const video = this.$refs.video;
      const w = video?.videoWidth || 640;
      const h = video?.videoHeight || 480;

      if (computed.points.anklePt) {
        const bdc = this.pedalTracker.addSample(computed.points.anklePt.y * h, computed.joelho);
        this.currentRpm = this.bleData.connected && this.bleData.cadenceRpm ? this.bleData.cadenceRpm : bdc.rpm;
        if (bdc.isBdc) {
          this.lastBdcKneeAngle = bdc.bdcKneeAngle;
          if (bdc.bdcKneeAngle) {
            this.bdcAnglesHistory.push(bdc.bdcKneeAngle);
          }
          this.triggerBdcFlash();
          this.handleBdcAudioAlarm(bdc.bdcKneeAngle);
        }
      }

      if (computed.points.kneePt && computed.points.anklePt) {
        this.kopsResult = this.kopsAnalyzer.analyze(computed.points.kneePt, computed.points.anklePt, w, h, computed.points.hipPt);
      }

      if (this.viewPlane === 'frontal' && results.poseLandmarks[23] && results.poseLandmarks[24]) {
        const hipCenter = { x: (results.poseLandmarks[23].x + results.poseLandmarks[24].x) / 2, y: (results.poseLandmarks[23].y + results.poseLandmarks[24].y) / 2 };
        this.frontalResult = this.frontalAnalyzer.analyze(hipCenter, computed.points.kneePt, computed.points.anklePt, w, h, this.currentSide);
      }

      if (computed.points.kneePt) {
        this.polarPlotter.addSample(computed.joelho || 90, this.bleData.powerWatts || Math.max(100, this.currentRpm * 2.2));
        this.livePsi = this.polarPlotter.calculatePsi();
      }

      if (this.videoSourceMode === 'file') {
        if (this.videoDuration <= 0 && this.$refs.video && Number.isFinite(this.$refs.video.duration) && this.$refs.video.duration > 0) {
          this.videoDuration = this.$refs.video.duration;
        }
        // Deteção Dinâmica de Movimento para Auto-Slowdown Inteligente (Análise Rigorosa no Movimento)
        if (this.autoSlowdownEnabled && this.isVideoPlaying) {
          // A velocidade angular do joelho é medida em TEMPO DE VÍDEO: com o tempo de
          // relógio, o próprio abrandamento faria baixar a velocidade medida e o motor
          // largava o travão, voltava a 1x e travava outra vez (oscilação sem fim).
          const decision = this.motionDetector.addSample({
            angle: computed.joelho,
            time: this.videoCurrentTime,
          });
          if (decision.enter) {
            const slowed = this.videoUploadMgr.triggerMotionSlowdown();
            if (slowed) this.showToast(`🎯 Movimento rápido (${Math.round(decision.speed)}°/s): câmara lenta automática a ${this.autoSlowdownSpeed}x.`, 3000);
          } else if (decision.release) {
            this.videoUploadMgr.releaseMotionSlowdown();
          }
        } else if (this.videoUploadMgr.isSlowedDownByMotion) {
          // Sem auto-slowdown (ou vídeo parado) o travão não fica preso.
          this.videoUploadMgr.releaseMotionSlowdown();
        }

        // Rastreio da dinâmica do pé: cada inferência ao vivo acrescenta um ponto à órbita.
        this.recordFootOrbitPoint(computed.points, w, h);

        // Curva do gráfico: depois de uma análise integral a curva do vídeo INTEIRO já existe
        // (publicada pelo varrimento); misturar amostras ao vivo por cima dela daria uma linha em
        // zigue-zague, pelo que a reprodução só move o cursor. Sem análise, a curva é a ao vivo.
        if (this.chartSampleSource !== 'scan') {
          this.chartSampleSource = this.chartSampleSource || 'live';
          this.chartHasSamples = true;
          this.videoSamplesHistory.push({
            time: this.videoCurrentTime,
            joelho: computed.joelho,
            costas: computed.costas,
            braco: computed.braco,
            tornozelo: computed.tornozelo,
            cabeca: computed.cabeca,
            isFullBody: computed.isFullBodyVisible,
          });
        }

        // Fotogramas do GIF: vídeo + traços do MediaPipe, compostos pelo próprio analisador
        // (nunca o canvas visível tal como estiver), a 10 FPS.
        this.collectGifFrame(this.videoCurrentTime || 0);

        this.renderTimelineChart();
      }

      this.handleAudioAlarms();
    },

    /**
     * Alarme sonoro e vocal em pedalada ativa: avaliado RIGOROSAMENTE e EXCLUSIVAMENTE no BDC (6h).
     * O joelho flete naturalmente para 60°-75° no ponto mais alto (12h); alertar fora do BDC gerava
     * a incoerência de mandar elevar o selim a cada pedalada.
     */
     handleBdcAudioAlarm(bdcKneeAngle) {
      if (!bdcKneeAngle || !this.audioEnabled || !this.isFullBodyVisible) return;
      const [minK, maxK] = this.targets.knee;
      if (bdcKneeAngle < minK || bdcKneeAngle > maxK) {
        audioService.playBeep(440, 0.2);
        this.consecutiveWarnFrames++;
        if (this.consecutiveWarnFrames >= 2 && this.voiceEnabled) {
          audioService.speak(bdcKneeAngle < minK ? 'Elevar selim' : 'Baixar selim');
          this.consecutiveWarnFrames = 0;
        }
      } else {
        this.consecutiveWarnFrames = 0;
      }
    },

    handleAudioAlarms() {
      if (!this.audioEnabled || !this.isFullBodyVisible) return;
      // Em ciclismo ativo (RPM > 0), a altura do selim é avaliada exclusivamente no BDC via handleBdcAudioAlarm.
      // Em modo estático (RPM = 0), só avalia se a perna estiver voluntariamente estendida no BDC (>= 120°).
      if (this.currentRpm === 0 && this.liveAngles.joelho && this.liveAngles.joelho >= 120) {
        const [minK, maxK] = this.targets.knee;
        if (this.liveAngles.joelho < minK || this.liveAngles.joelho > maxK) {
          this.consecutiveWarnFrames++;
          audioService.playBeep(440, 0.2);
          if (this.consecutiveWarnFrames > 90 && this.voiceEnabled) {
            audioService.speak(this.liveAngles.joelho < minK ? 'Elevar selim' : 'Baixar selim');
            this.consecutiveWarnFrames = 0;
          }
        } else {
          this.consecutiveWarnFrames = 0;
        }
      }
    },

    triggerBdcFlash() {
      this.bdcFlashActive = true;
      setTimeout(() => (this.bdcFlashActive = false), 250);
    },

    onSmoothingChange() {
      this.smoother.setSmoothingLevel(this.smoothingLevel);
      this.showToast(`Estabilização: ${this.smoothingLevel.toUpperCase()}`);
    },

    onFocusChange() {
      this.showToast(`Foco: ${this.focusTarget.toUpperCase()}`);
    },

    toggleAudio() {
      audioService.toggleAudio(this.audioEnabled);
    },

    toggleVoice() {
      audioService.toggleVoice(this.voiceEnabled);
    },

    toggleAnalysis() {
      this.isAnalyzing = !this.isAnalyzing;
      this.showToast(this.isAnalyzing ? 'Análise em direto retomada.' : 'Análise em direto pausada.');
    },

    getComplianceClass(angle, targetRange) {
      if (angle === null || angle === undefined || !targetRange || targetRange.length < 2) return '';
      const [minVal, maxVal] = targetRange;
      if (angle >= minVal && angle <= maxVal) {
        return 'metric-compliant';
      }
      const tolerance = 8;
      const diff = angle < minVal ? minVal - angle : angle - maxVal;
      if (diff <= tolerance) {
        return 'metric-warning';
      }
      return 'metric-danger';
    },

    captureSnapshot() {
      if (!this.liveAngles.joelho) return;
      const snap = {
        frame_index: this.recordedSnapshotsCount++,
        knee_angle: this.lastBdcKneeAngle || this.liveAngles.joelho,
        back_angle: this.liveAngles.costas,
        arm_angle: this.liveAngles.braco,
        ankle_angle: this.liveAngles.tornozelo,
        head_angle: this.liveAngles.cabeca,
      };
      this.snapshotsBuffer.push(snap);
      if (this.sessionData?.session?.id && this.sessionData.session.id !== 'local-session') {
        apiService.recordSnapshot(this.sessionData.session.id, snap).catch(() => {});
      }
      this.showToast(`Snapshot guardado (#${this.recordedSnapshotsCount})`);
    },

    async completeSession() {
      this.deviceMgr.stopStream();
      this.poseRunner.stopLoop();
      let rep = null;
      if (this.sessionData?.session?.id && this.sessionData.session.id !== 'local-session') {
        rep = await apiService.completeFitSession(this.sessionData.session.id).catch(() => null);
      }
      if (!rep) {
        rep = {
          session_id: this.sessionData?.session?.id || 'local-fit-session',
          athlete: this.sessionData?.athlete || { name: 'Ciclista', riding_style: 'road' },
          bike: this.sessionData?.bike || {},
          average_angles: { knee_angle: this.lastBdcKneeAngle || this.liveAngles.joelho || 148, back_angle: this.liveAngles.costas || 44, arm_angle: this.liveAngles.braco || 158, ankle_angle: this.liveAngles.tornozelo || 98 },
          target_ranges: this.targets,
          snapshots_count: this.recordedSnapshotsCount,
          kops_metric: this.kopsResult,
          frontal_valgus_metric: this.frontalResult,
          bilateral_asymmetry: this.bilateralResults,
          pedaling_smoothness: { psi_percentage: this.livePsi },
          spatial_metrics: { is_calibrated: this.spatialCalibrator.isCalibrated, saddle_drop_cm: this.saddleDropCm },
          ai_coach_verdict: { summary: `Sessão finalizada. RPM: ${this.currentRpm || 85}, PSI: ${this.livePsi}%`, adjustments: this.realtimeRecommendations },
        };
      }
      this.$emit('session-completed', rep);
    },

    /** A inferência ao vivo só corre fora do varrimento (nunca duas em paralelo). */
    _shouldAnalyzeLive() {
      return !this.isFullVideoScanRunning;
    },
  },
};
