/** Motor de visão: MediaPipe no navegador ou inferência no backend. */

import { useInferenceStore } from '../../../stores/inferenceStore';
import { toMediaPipeLandmarks } from '../modules/backendLandmarks';

export const visionEngineFeature = {
  methods: {
    async onVisionEngineChange() {
      if (this.smoother && typeof this.smoother.resetFilters === 'function') {
        this.smoother.resetFilters();
      }

      if (this.selectedVisionEngine === 'mediapipe_wasm') {
        this.poseRunner.setCustomInferrer(null);
        this.debugLogMgr.addLog('info', 'Motor de visão alterado para MediaPipe (Navegador WASM).');
        this.showToast('Motor: MediaPipe (Navegador WASM)', 2500);
        return;
      }

      if (!this.backendInferenceStore) {
        this.backendInferenceStore = useInferenceStore();
      }

      try {
        await this.backendInferenceStore.switchEngine(this.selectedVisionEngine, this.currentSide);
        this.backendInferenceStore.connectWebSocket();

        this.poseRunner.setCustomInferrer((source, frameTime, timeoutMs) =>
          this.runBackendInference(source, frameTime, timeoutMs)
        );

        const engObj = this.availableVisionEngines.find((e) => e.name === this.selectedVisionEngine);
        const name = engObj ? engObj.display_name : this.selectedVisionEngine;
        this.debugLogMgr.addLog('info', `Motor de visão alterado para ${name} (${engObj?.hardware_provider || 'DirectML'}).`);
        this.showToast(`Motor: ${name}`, 3000);
      } catch (err) {
        this.debugLogMgr.addLog('error', `Falha ao alternar motor: ${err?.message || err}`);
        this.showToast('Erro ao alternar para motor acelerado. A usar MediaPipe.', 3000);
        this.selectedVisionEngine = 'mediapipe_wasm';
        this.poseRunner.setCustomInferrer(null);
      }
    },

    async runBackendInference(source, frameTime, timeoutMs = 1200) {
      const store = this.backendInferenceStore || useInferenceStore();
      if (store.wsStatus !== 'connected') {
        store.connectWebSocket();
      }

      if (!this._backendCanvas) {
        this._backendCanvas = document.createElement('canvas');
        this._backendCtx = this._backendCanvas.getContext('2d', { alpha: false });
      }

      const srcW = source.videoWidth || source.naturalWidth || source.width || 640;
      const srcH = source.videoHeight || source.naturalHeight || source.height || 360;

      // Otimizado: 480px reduz o tempo de toBlob em 60% e reduz o payload de rede sem perder keypoints.
      // Com o motor rápido (rede a 320px) enviar 480px só gasta codificação JPEG e rede —
      // o payload acompanha o motor, porque os keypoints são devolvidos em coordenadas
      // normalizadas e não dependem da resolução enviada.
      const isFastEngine = /fast/i.test(this.selectedVisionEngine || '');
      const maxDim = isFastEngine ? 384 : 480;
      const jpegQuality = isFastEngine ? 0.52 : 0.58;
      let targetW = srcW;
      let targetH = srcH;
      if (targetW > maxDim || targetH > maxDim) {
        const scale = Math.min(maxDim / targetW, maxDim / targetH);
        targetW = Math.round(targetW * scale);
        targetH = Math.round(targetH * scale);
      }

      if (this._backendCanvas.width !== targetW || this._backendCanvas.height !== targetH) {
        this._backendCanvas.width = targetW;
        this._backendCanvas.height = targetH;
      }

      try {
        this._backendCtx.drawImage(source, 0, 0, targetW, targetH);
      } catch (e) {
        return null;
      }

      const jpegBlob = await new Promise((resolve) => {
        this._backendCanvas.toBlob(resolve, 'image/jpeg', jpegQuality);
      });

      if (!jpegBlob) return null;

      // Timestamp rigoroso: em câmara ao vivo ou se frameTime não for positivo e finito, usar performance.now()
      let timestampMs = 0;
      if (this.videoSourceMode === 'camera' || !Number.isFinite(frameTime) || frameTime <= 0) {
        timestampMs = Math.round(performance.now());
      } else {
        timestampMs = Math.round(frameTime * 1000);
      }

      const telemetry = await store.sendFrameAndAwait(jpegBlob, timestampMs, timeoutMs);
      if (!telemetry || !telemetry.landmarks || Object.keys(telemetry.landmarks).length === 0) return null;

      const poseLandmarks = toMediaPipeLandmarks(telemetry.landmarks, this.currentSide);
      return { poseLandmarks };
    },
  },
};
