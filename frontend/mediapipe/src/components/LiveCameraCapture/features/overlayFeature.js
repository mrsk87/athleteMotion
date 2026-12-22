/** Desenho sobre a imagem: esqueleto, órbita e marcadores. */

import { drawAnnotatedOverlay } from '../modules/annotatedGifFrame';
import { CanvasOverlayRenderer } from '../modules/canvasOverlayRenderer';
import { drawFootOrbit } from '../modules/footOrbitTrace';

export const overlayFeature = {
  methods: {
    renderOverlayGraphics(ctx, w, h) {
      if (!this.lastSmoothedLandmarks) return;

      const isLeft = this.currentSide === 'left';
      const isImage = this.videoSourceMode === 'images';
      // Ímpares = Esquerdo, Pares = Direito (Lado da transmissão)
      const kneePt = (isImage ? null : this.manualTracker?.getAdjustedPoint('knee', this.lastSmoothedLandmarks[isLeft ? 25 : 26])) || this.lastSmoothedLandmarks[isLeft ? 25 : 26];
      const anklePt = (isImage ? null : this.manualTracker?.getAdjustedPoint('ankle', this.lastSmoothedLandmarks[isLeft ? 27 : 28])) || this.lastSmoothedLandmarks[isLeft ? 27 : 28];
      const shoulderPt = (isImage ? null : this.manualTracker?.getAdjustedPoint('shoulder', this.lastSmoothedLandmarks[isLeft ? 11 : 12])) || this.lastSmoothedLandmarks[isLeft ? 11 : 12];
      const elbowPt = (isImage ? null : this.manualTracker?.getAdjustedPoint('elbow', this.lastSmoothedLandmarks[isLeft ? 13 : 14])) || this.lastSmoothedLandmarks[isLeft ? 13 : 14];
      const headPt = this.lastSmoothedLandmarks[isLeft ? 7 : 8] || this.lastSmoothedLandmarks[0];

      // Esqueleto, guias de correção e valores angulares: a MESMA camada que compõe o fotograma
      // do GIF (ver annotatedGifFrame.js), para o GIF nunca divergir do que o utilizador vê.
      drawAnnotatedOverlay(ctx, w, h, {
        landmarks: this.lastSmoothedLandmarks,
        angles: this.liveAngles,
        targets: this.targets,
        side: this.currentSide,
        joints: { knee: kneePt, shoulder: shoulderPt, elbow: elbowPt, ankle: anklePt, head: headPt },
        isImage,
        showGuides: this.showTargetGuides || isImage,
      });

      // CromaTrack: retículos dos marcadores cromáticos por cima do esqueleto.
      if (!isImage) this.drawChromaOverlay(ctx, w, h);

      if (!isImage) {
        // Renderização de Retículos de Bloqueio Ótico e Lupa de Relevo em Tempo Real (modo vídeo/câmara)
        const opticalJoints = [
          { pt: kneePt, label: 'Joelho' },
          { pt: anklePt, label: 'Tornozelo' },
          { pt: shoulderPt, label: 'Ombro' },
          { pt: elbowPt, label: 'Cotovelo' },
        ];
        const activeOptical = opticalJoints.find((j) => j.pt && j.pt.isOptical);

        opticalJoints.forEach(({ pt, label }) => {
          if (pt && pt.isOptical) {
            CanvasOverlayRenderer.drawOpticalLockReticle(ctx, pt.x * w, pt.y * h, label, pt.confidence, pt.status);
          }
        });

        if (activeOptical && activeOptical.pt && (this.$refs.video || this.$refs.canvas)) {
          CanvasOverlayRenderer.drawMagnifyingLoupe(
            ctx,
            this.$refs.video || this.$refs.canvas,
            activeOptical.pt.x * w,
            activeOptical.pt.y * h,
            activeOptical.label,
            activeOptical.pt.confidence || 100,
            w
          );
        }
      }

      if (kneePt && anklePt) this.kopsAnalyzer.drawPlumbLine(ctx, kneePt, anklePt, w, h);

      // Rastreio da dinâmica do pé: o circuito que o pé desenha ao rodar a roda pedaleira, com o
      // círculo ajustado e o marcador do instante em reprodução. Só quando o seletor está ligado.
      if (this.showFootOrbit && this.footOrbitTrace?.isDrawable) {
        const position = this.footOrbitTrace.positionAt(this.videoCurrentTime);
        drawFootOrbit(ctx, this.footOrbitTrace, {
          width: w,
          height: h,
          currentTime: this.videoCurrentTime,
          showCircle: true,
          showHours: true,
          // A etiqueta do marcador diz em que posição da pedaleira está o pé NAQUELE instante.
          currentLabel: position ? `${position.label} · ${position.time.toFixed(1)}s` : null,
        });
      }

      if (this.isManualCalibrating && this.hoverCrosshair) {
        CanvasOverlayRenderer.drawCalibrationCrosshair(ctx, this.hoverCrosshair.x, this.hoverCrosshair.y, w, h, `FIXAR ${this.manualCalibratingJoint.toUpperCase()}`);
      }
    },
  },
};
