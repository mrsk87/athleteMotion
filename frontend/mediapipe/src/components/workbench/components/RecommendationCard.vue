<template>
  <div class="rec-card" :class="'theme-' + card.theme">
    <div class="rec-card-header">
      <span class="rec-icon">{{ card.icon }}</span>
      <span class="rec-title">{{ card.title }}</span>
      <span class="rec-badge">{{ card.badge }}</span>
    </div>
    <div class="rec-metric-row">
      <span class="metric-big">{{ card.measuredText }}</span>
      <span class="metric-label">{{ card.measuredLabel }}</span>
    </div>
    <p v-if="card.targetText" class="rec-target">🎯 {{ card.targetText }}</p>
    <p class="rec-description">{{ card.action }}</p>
    <p class="rec-description rec-why">{{ card.why }}</p>
    <p v-if="card.harm" class="rec-harm">⚠️ {{ card.harm }}</p>
    <ul v-if="card.references && card.references.length" class="rec-evidence">
      <li v-for="(ref, index) in card.references" :key="card.key + '-ref-' + index">
        {{ ref.brand }} {{ ref.model }} → <strong>{{ ref.label }}</strong> ({{ ref.bandText }}<span
          v-if="ref.seatTubeCm"
        > · tubo {{ ref.seatTubeCm }} cm</span>)
      </li>
    </ul>
    <ul v-if="card.evidence && card.evidence.length" class="rec-evidence">
      <li v-for="(line, index) in card.evidence" :key="card.key + '-ev-' + index">{{ line }}</li>
    </ul>
    <span class="rec-source">Fonte: {{ card.source }}</span>
  </div>
</template>

<script setup>
defineProps({ card: { type: Object, required: true } });
</script>

<style scoped>
/* Secção de Recomendações Clínicas */

.rec-card {
  background-color: var(--bg-surface-2, #18181b);
  border: 1px solid var(--border-subtle, #27272a);
  border-radius: 8px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: border-color 0.15s;
}

.rec-card.theme-success {
  border-color: rgba(16, 185, 129, 0.4);
  background: linear-gradient(180deg, rgba(16, 185, 129, 0.05), var(--bg-surface-2, #18181b));
}

.rec-card.theme-warning {
  border-color: rgba(245, 158, 11, 0.4);
  background: linear-gradient(180deg, rgba(245, 158, 11, 0.05), var(--bg-surface-2, #18181b));
}

.rec-card.theme-info {
  border-color: rgba(56, 189, 248, 0.4);
  background: linear-gradient(180deg, rgba(56, 189, 248, 0.05), var(--bg-surface-2, #18181b));
}

.rec-card-header {
  display: flex;
  align-items: center;
  gap: 6px;
}

.rec-icon {
  font-size: 16px;
}

.rec-title {
  font-size: 12px;
  font-weight: 700;
  color: #fff;
  flex: 1;
}

.rec-badge {
  font-size: 10px;
  font-weight: 800;
  padding: 2px 8px;
  border-radius: 10px;
}

.theme-success .rec-badge {
  background-color: rgba(16, 185, 129, 0.2);
  color: #10b981;
}

.theme-warning .rec-badge {
  background-color: rgba(245, 158, 11, 0.2);
  color: #f59e0b;
}

.theme-info .rec-badge {
  background-color: rgba(56, 189, 248, 0.2);
  color: #38bdf8;
}

.theme-neutral .rec-badge {
  background-color: #27272a;
  color: #71717a;
}

.rec-metric-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.metric-big {
  font-size: 26px;
  font-weight: 800;
  font-family: monospace;
  color: #fff;
}

.theme-success .metric-big {
  color: #10b981;
}

.theme-warning .metric-big {
  color: #f59e0b;
}

.theme-info .metric-big {
  color: #38bdf8;
}

.metric-label {
  font-size: 11px;
  color: #a1a1aa;
}

.rec-description {
  font-size: 12px;
  line-height: 1.5;
  color: #d4d4d8;
  margin: 0;
}

/* Ação a tomar (primeira linha) em destaque; a explicação e a evidência seguem em tom menor. */
.rec-card > .rec-description:first-of-type {
  color: #fff;
  font-weight: 600;
}

.rec-target {
  margin: 0;
  font-size: 11px;
  font-weight: 700;
  color: #a1a1aa;
}

.rec-why {
  color: #a1a1aa;
  font-size: 11.5px;
}

.rec-harm {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.5;
  color: #f59e0b;
}

.rec-evidence {
  margin: 0;
  padding-left: 16px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.rec-evidence li {
  font-size: 11px;
  color: #a1a1aa;
}

.rec-source {
  font-size: 10px;
  color: #71717a;
  border-top: 1px dashed var(--border-subtle, #27272a);
  padding-top: 6px;
}

/* Notas, limites declarados e verificações em falta. */

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}

@media print {
  /* O relatório impresso tem de trazer os cartões inteiros: nada de cortar a meio da página. */
  .rec-card {
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .rec-description,
  .rec-why,
  .rec-why,
  .rec-evidence li {
    color: #333 !important;
  }
}
</style>
