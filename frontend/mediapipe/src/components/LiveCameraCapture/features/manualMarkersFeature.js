/** Marcadores colocados à mão e calibração da roda. */

export const manualMarkersFeature = {
  computed: {
    hasActiveManualMarkers() {
      return this.hasManualMarkers;
    },

    /**
     * Calibração métrica em curso. Propriedade computada COM setter: era definida em
     * simultâneo em `data` e como computada, o que fazia o Vue avisar que a computada
     * estava sombreada — e as escritas em `this.wheelCalibrating` não chegavam ao gestor.
     */
    wheelCalibrating: {
      get() {
        return this.wheelHandler.isCalibrating;
      },
      set(value) {
        this.wheelHandler.isCalibrating = Boolean(value);
      },
    },
  },
  methods: {
    getJointIndexForName(name, isLeft) {
      switch (name) {
        case 'knee': return isLeft ? 25 : 26;
        case 'hip': return isLeft ? 23 : 24;
        case 'ankle': return isLeft ? 27 : 28;
        case 'shoulder': return isLeft ? 11 : 12;
        case 'elbow': return isLeft ? 13 : 14;
        default: return isLeft ? 25 : 26;
      }
    },

    handleCanvasClick(event) {
      const rect = this.$refs.canvas?.getBoundingClientRect();
      if (!rect) return;
      const x = ((event.clientX - rect.left) / rect.width) * (this.$refs.canvas.width || 640);
      const y = ((event.clientY - rect.top) / rect.height) * (this.$refs.canvas.height || 480);

      if (this.isManualCalibrating) {
        const normX = x / (this.$refs.canvas.width || 640);
        const normY = y / (this.$refs.canvas.height || 480);
        const isLeft = this.currentSide === 'left';
        const lmIdx = this.getJointIndexForName(this.manualCalibratingJoint, isLeft);
        const refLm = this.lastSmoothedLandmarks ? this.lastSmoothedLandmarks[lmIdx] : null;

        this.manualTracker.applyCalibrationClick(
          normX,
          normY,
          refLm,
          this.$refs.video || this.$refs.canvas
        );
        this.hasManualMarkers = true;
        this.isManualCalibrating = false;
        this.showToast(`🎯 Ponto (${this.manualCalibratingJoint.toUpperCase()}) bloqueado no relevo e luz!`);
        return;
      }
      if (this.wheelCalibrating) {
        const calibrated = this.wheelHandler.handleClick({ x, y }, this.sessionData?.athlete?.riding_style || 'road');
        this.wheelPoints = [...this.wheelHandler.points];
        if (calibrated || !this.wheelHandler.isCalibrating) {
          this.wheelCalibrating = false;
        }
        return;
      }
      this.wheelHandler.handleClick({ x, y }, this.sessionData?.athlete?.riding_style || 'road');
    },

    handleCanvasMouseMove(e) {
      if (!this.isManualCalibrating) return;
      const r = this.$refs.canvas?.getBoundingClientRect();
      if (r) this.hoverCrosshair = { x: ((e.clientX - r.left) / r.width) * this.$refs.canvas.width, y: ((e.clientY - r.top) / r.height) * this.$refs.canvas.height };
    },

    handleCanvasMouseLeave() {
      this.hoverCrosshair = null;
    },

    startManualCalibrationFor(joint) {
      this.manualCalibratingJoint = joint;
      this.isManualCalibrating = true;
      this.showMarkerMenu = false;
      this.showToast(`📍 Clique no canvas para posicionar: ${joint.toUpperCase()}`);
    },

    cancelManualCalibration() {
      this.isManualCalibrating = false;
    },

    clearAllManualMarkers() {
      this.manualTracker.clearCalibration();
      this.hasManualMarkers = false;
      this.showToast('Marcadores manuais removidos.');
    },

    toggleManualCalibrationMenu() {
      this.showMarkerMenu = !this.showMarkerMenu;
    },

    startWheelCalibration() {
      this.wheelCalibrating = true;
      this.wheelPoints = [];
      this.wheelHandler.start();
    },

    cancelWheelCalibration() {
      this.wheelCalibrating = false;
      this.wheelPoints = [];
      this.wheelHandler.cancel();
    },
  },
};
