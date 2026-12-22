/** Interface: painel de telemetria, barra de ferramentas e avisos. */

export const hudFeature = {
  computed: {
    hudPositionLabel() {
      const labels = {
        top: 'Fora (Topo)',
        bottom: 'Fora (Base)',
        overlay: 'Sobre o Vídeo',
        hidden: 'Oculto',
      };
      return labels[this.hudPosition] || 'Fora (Topo)';
    },
  },
  methods: {
    showToast(msg, ms = 2500) {
    this.toastMessage = msg;
    setTimeout(() => {
      if (this.toastMessage === msg) this.toastMessage = '';
    }, ms);
    },

    toggleControlsBar() {
      this.isControlsBarCollapsed = !this.isControlsBarCollapsed;
      try {
        localStorage.setItem('athleteMotion_controls_collapsed', String(this.isControlsBarCollapsed));
      } catch {
        // Ignora se localStorage indisponível
      }
    },

    setHudPosition(pos) {
      this.hudPosition = pos;
      try {
        localStorage.setItem('athleteMotion_hud_position', pos);
      } catch {
        // Ignora se localStorage indisponível
      }
      const labels = {
        top: 'HUD posicionado no topo (fora do vídeo)',
        bottom: 'HUD posicionado na base (fora do vídeo)',
        overlay: 'HUD sobreposto ao vídeo',
        hidden: 'HUD oculto (reexiba nas Ferramentas)',
      };
      this.showToast(labels[pos] || 'Posição do HUD atualizada');
    },

    cycleHudPosition() {
      const order = ['top', 'bottom', 'overlay', 'hidden'];
      const nextIdx = (order.indexOf(this.hudPosition) + 1) % order.length;
      this.setHudPosition(order[nextIdx]);
    },

    toggleHudVisibility() {
      if (this.hudPosition === 'hidden') {
        const prev = localStorage.getItem('athleteMotion_hud_prev') || 'top';
        this.setHudPosition(prev === 'hidden' ? 'top' : prev);
      } else {
        localStorage.setItem('athleteMotion_hud_prev', this.hudPosition);
        this.setHudPosition('hidden');
      }
    },
  },
};
