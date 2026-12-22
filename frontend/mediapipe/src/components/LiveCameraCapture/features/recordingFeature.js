/** Gravação de clipes, câmara lenta, teste bilateral e sensores Bluetooth. */

import { bleManager } from '../../../services/bleSensorManager';

export const recordingFeature = {
  computed: {
    isRecordingClip() {
      return this.scrubberCtrl.isRecording;
    },

    slowMoScrubberActive() {
      return this.scrubberCtrl.isActive;
    },

    scrubberCurrentIndex: {
      get() {
        return this.scrubberCtrl.currentIndex;
      },
      set(val) {
        this.scrubberCtrl.currentIndex = val;
      },
    },

    isPlayingSlowMo() {
      return this.scrubberCtrl.isPlaying;
    },
  },
  methods: {
    startBilateralTest() {
      this.bilateralTesting = true;
      this.bilateralWiz.start();
    },

    resumeBilateralRightStep() {
      this.bilateralWiz.finishLeftStep({ ...this.liveAngles });
      this.bilateralWiz.resumeRight();
    },

    triggerClipRecording() {
      this.scrubberCtrl.triggerRecording();
    },

    seekToFrame(i) {
      this.scrubberCtrl.seekToFrame(i);
    },

    stepFrame(dir) {
      this.scrubberCtrl.stepFrame(dir);
    },

    toggleSlowMoPlayback() {
      this.scrubberCtrl.toggleSlowMo();
    },

    closeSlowMoScrubber() {
      this.scrubberCtrl.close();
    },

    async connectBleSensors() {
      try {
        await bleManager.connect((data) => (this.bleData = { ...data, connected: true }));
        this.showToast(`Sensor BLE conectado: ${this.bleData.deviceName}`);
      } catch (err) {
        this.showToast(err.message);
      }
    },

    connectBluetoothSensor() {
      return this.connectBleSensors();
    },
  },
};
