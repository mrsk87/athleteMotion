/** Consola de diagnóstico. */

export const diagnosticsFeature = {
  computed: {
    diagnosticErrorsCount() {
      return this.debugLogs.filter((l) => l.type === 'error').length;
    },

    formattedDebugLogs() {
      return this.debugLogs.length ? this.debugLogs.map((l) => l.message).join('\n') : 'Sistema operacional.';
    },
  },
  methods: {
    copyDiagnosticLogs() {
      this.debugLogMgr.copyLogsToClipboard().then(() => this.showToast('Logs copiados!')).catch(() => this.showToast('Erro ao copiar'));
    },

    copyDebugLogs() {
      return this.copyDiagnosticLogs();
    },

    clearDebugLogs() {
      this.debugLogMgr.clearLogs();
      this.debugLogs = [];
      this.showToast('Logs de diagnóstico limpos.');
    },

    toggleDebugModal() {
      this.showDebugModal = !this.showDebugModal;
    },
  },
};
