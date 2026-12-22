<template>
  <div class="sidebar-section-card">
    <div class="sidebar-card-header">
      <span class="card-icon">📐</span>
      <span class="card-title">Telemetria em Direto</span>
    </div>

    <div class="sidebar-card-body">
      <div class="angles-grid">
        <!-- Joelho com Compliance Badge BDC (145°-155°) -->
        <div class="angle-kpi-card" :class="'compliance-' + kneeComplianceStatus">
          <div class="kpi-header">
            <span class="kpi-name">Joelho (Extensão)</span>
            <span class="kpi-compliance-badge">{{ kneeComplianceBadgeText }}</span>
          </div>
          <div class="kpi-value-row">
            <span class="kpi-value">{{ currentKneeAngleText }}</span>
            <span class="kpi-target-hint">Alvo BDC: 145°-155°</span>
          </div>
        </div>

        <!-- Tronco -->
        <div class="angle-kpi-card">
          <div class="kpi-header">
            <span class="kpi-name">Tronco (Inclinação)</span>
            <span class="kpi-subinfo">Sagital</span>
          </div>
          <div class="kpi-value-row">
            <span class="kpi-value">{{ currentTorsoAngleText }}</span>
            <span class="kpi-target-hint">vs Horizontal</span>
          </div>
        </div>

        <!-- Braço / Cotovelo -->
        <div class="angle-kpi-card">
          <div class="kpi-header">
            <span class="kpi-name">Braço / Cotovelo</span>
            <span class="kpi-subinfo">Avanço</span>
          </div>
          <div class="kpi-value-row">
            <span class="kpi-value">{{ currentArmAngleText }}</span>
            <span class="kpi-target-hint">Ombro-Cotovelo-Pulso</span>
          </div>
        </div>
      </div>

      <!-- Botão de Transição para o Relatório -->
      <div class="sidebar-advance-box">
        <button
          type="button"
          class="btn-advance-report"
          :disabled="sampleCount === 0"
          @click="$emit('open-report')"
        >
          <span>📊 Concluir & Ver Relatório</span>
          <span v-if="sampleCount > 0" class="btn-sample-badge">({{ sampleCount }} frames)</span>
        </button>
        <span v-if="sampleCount === 0" class="advance-hint">
          Reproduza o vídeo para recolher a telemetria da pedalada.
        </span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useInferenceStore } from '../../../stores/inferenceStore';

defineEmits(['open-report']);

const inferenceStore = useInferenceStore();
const sampleCount = computed(() => inferenceStore.telemetrySamples.length);

const currentKneeAngle = computed(() => {
  return inferenceStore.latestTelemetry?.angles?.knee ?? null;
});

const currentKneeAngleText = computed(() => {
  const k = currentKneeAngle.value;
  return k !== null ? `${k.toFixed(1)}°` : '--';
});

const kneeComplianceStatus = computed(() => {
  const k = currentKneeAngle.value;
  if (k === null) return 'idle';
  if (k >= 145.0 && k <= 155.0) return 'target';
  if (k < 145.0) return 'low';
  return 'high';
});

const kneeComplianceBadgeText = computed(() => {
  switch (kneeComplianceStatus.value) {
    case 'target': return 'No Alvo BDC';
    case 'low': return 'Fletido (<145°)';
    case 'high': return 'Hiperextensão (>155°)';
    default: return 'Aguardando';
  }
});

const currentTorsoAngleText = computed(() => {
  const t = inferenceStore.latestTelemetry?.angles?.torso ?? null;
  return t !== null ? `${t.toFixed(1)}°` : '--';
});

const currentArmAngleText = computed(() => {
  const a = inferenceStore.latestTelemetry?.angles?.elbow ?? inferenceStore.latestTelemetry?.angles?.arm ?? null;
  return a !== null ? `${a.toFixed(1)}°` : '--';
});
</script>

<style scoped>
/* Secção do Leitor e Barra Lateral */

.sidebar-section-card {
  background-color: var(--bg-surface-2, #18181b);
  border: 1px solid var(--border-subtle, #27272a);
  border-radius: 8px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.sidebar-card-header {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border-subtle, #27272a);
}

.card-icon {
  font-size: 14px;
}

.card-title {
  font-size: 12px;
  font-weight: 700;
  color: #f4f4f5;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.sidebar-card-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* Grelha de Ângulos */
.angles-grid {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.angle-kpi-card {
  background-color: var(--bg-inset, #09090b);
  border: 1px solid var(--border-subtle, #27272a);
  border-radius: 6px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.angle-kpi-card.compliance-target {
  border-color: rgba(16, 185, 129, 0.5);
  background-color: rgba(16, 185, 129, 0.05);
}

.angle-kpi-card.compliance-low,
.angle-kpi-card.compliance-high {
  border-color: rgba(245, 158, 11, 0.5);
  background-color: rgba(245, 158, 11, 0.05);
}

.kpi-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.kpi-name {
  font-size: 11px;
  font-weight: 700;
  color: #e4e4e7;
}

.kpi-compliance-badge {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 8px;
}

.compliance-target .kpi-compliance-badge {
  background-color: rgba(16, 185, 129, 0.2);
  color: #10b981;
}

.compliance-low .kpi-compliance-badge,
.compliance-high .kpi-compliance-badge {
  background-color: rgba(245, 158, 11, 0.2);
  color: #f59e0b;
}

.compliance-idle .kpi-compliance-badge {
  background-color: #27272a;
  color: #71717a;
}

.kpi-subinfo {
  font-size: 10px;
  color: #71717a;
}

.kpi-value-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.kpi-value {
  font-size: 20px;
  font-weight: 800;
  font-family: monospace;
  color: #38bdf8;
}

.compliance-target .kpi-value {
  color: #10b981;
}

.compliance-low .kpi-value,
.compliance-high .kpi-value {
  color: #f59e0b;
}

.kpi-target-hint {
  font-size: 10px;
  color: #a1a1aa;
}

/* Botão de Avanço para o Relatório */
.sidebar-advance-box {
  margin-top: 4px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.btn-advance-report {
  background: linear-gradient(135deg, #10b981, #059669);
  color: #000;
  font-weight: 800;
  border: none;
  border-radius: 6px;
  padding: 9px 12px;
  font-size: 12px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  transition: all 0.15s ease;
}

.btn-advance-report:hover:not(:disabled) {
  background: linear-gradient(135deg, #34d399, #10b981);
  transform: translateY(-1px);
}

.btn-advance-report:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-sample-badge {
  background-color: rgba(0, 0, 0, 0.3);
  color: #fff;
  padding: 1px 6px;
  border-radius: 8px;
  font-size: 10px;
}

.advance-hint {
  font-size: 10px;
  color: #71717a;
  text-align: center;
}

/* Notas, limites declarados e verificações em falta. */

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}
</style>
