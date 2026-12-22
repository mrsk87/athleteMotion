<template>
  <div class="workbench-tab-content report-tab-content">
    <!-- Barra Superior do Relatório -->
    <div class="report-top-bar">
      <button type="button" class="btn-back-to-video" @click="$emit('back')">
        ◀ Voltar ao Vídeo
      </button>

      <div class="session-meta-chips">
        <span class="meta-chip">Motor: <strong>{{ activeEngineLabel }}</strong></span>
        <span class="meta-chip">Lado: <strong>{{ activeSideLabel }}</strong></span>
        <span class="meta-chip">Amostras: <strong>{{ sampleCount }} frames</strong></span>
        <span class="meta-chip">Duração: <strong>{{ duration.toFixed(1) }}s</strong></span>
      </div>

      <button type="button" class="btn-print-report" @click="printReport">
        🖨️ Imprimir / Guardar PDF
      </button>
    </div>

    <!-- Painel de Recomendações Clínicas de Bike Fit -->
    <div class="clinical-recommendations-section">
      <div class="section-title-row">
        <h4 class="section-heading">🩺 Diagnóstico & Recomendações de Ajuste</h4>
        <span class="section-subheading">
          Análise postural automatizada cruzada com os dados da sua bicicleta (passo 1)
        </span>
      </div>

      <!-- De onde vêm os dados: nada é inventado se o passo 1 estiver vazio. -->
      <div class="workbench-data-source">
        <span class="data-chip">Dados do atleta: <strong>{{ athleteDataSourceLabel }}</strong></span>
        <span class="data-chip">Modalidade: <strong>{{ styleLabel }}</strong></span>
        <span class="data-chip">Joelho: <strong>{{ kneeMeasurementText }}</strong></span>
        <span v-if="!athleteFormHasBikeData" class="data-warning">
          ⚠️ Sem medidas da bicicleta no passo 1 — os cartões de equipamento dizem exatamente o que falta.
        </span>
      </div>

      <div class="recommendations-cards-grid">
        <RecommendationCard v-for="card in recommendationCards" :key="card.key" :card="card" />
      </div>

      <!-- Tabelas publicadas: o atleta vê a que altura corresponde cada tamanho, com a fonte. -->
      <PublishedSizeTable :riding-style="ridingStyle" :style-label="styleLabel" />

      <!-- Notas de contexto e limites declarados (o que ficou por verificar). -->
      <div v-if="recommendationNotices.length" class="workbench-notices">
        <h5 class="notices-title">📌 Notas, limites e verificações em falta</h5>
        <ul>
          <li v-for="(notice, index) in recommendationNotices" :key="'notice-' + index">{{ notice }}</li>
        </ul>
      </div>
    </div>

    <!-- Dashboard Estatístico: Cadência RPM, BDC Médio, Oscilação -->
    <div class="workbench-stats-section">
      <BiomechanicalStatsDashboard :samples="inferenceStore.telemetrySamples" />
    </div>

    <!-- Gráfico Sincronizado ECharts com Faixa BDC 145°-155° -->
    <div class="workbench-chart-section">
      <TelemetrySyncChart
        :samples="inferenceStore.telemetrySamples"
        :currentTime="currentTime"
        :duration="duration"
        @seek="$emit('seek', $event)"
        @clear="inferenceStore.clearTelemetry()"
      />
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useInferenceStore } from '../../../stores/inferenceStore';
import BiomechanicalStatsDashboard from '../../telemetry/BiomechanicalStatsDashboard.vue';
import TelemetrySyncChart from '../../telemetry/TelemetrySyncChart.vue';
import { useWorkbenchReport } from '../composables/useWorkbenchReport';
import PublishedSizeTable from './PublishedSizeTable.vue';
import RecommendationCard from './RecommendationCard.vue';

defineProps({
  currentTime: { type: Number, required: true },
  duration: { type: Number, required: true },
});
defineEmits(['back', 'seek']);

const inferenceStore = useInferenceStore();
const {
  athleteDataSourceLabel,
  athleteFormHasBikeData,
  kneeMeasurementText,
  recommendationCards,
  recommendationNotices,
  ridingStyle,
  styleLabel,
} = useWorkbenchReport(inferenceStore);

const sampleCount = computed(() => inferenceStore.telemetrySamples.length);

const activeEngineLabel = computed(() => {
  const current = inferenceStore.availableEngines.find((e) => e.name === inferenceStore.activeEngine);
  return current ? current.display_name : inferenceStore.activeEngine;
});

const activeSideLabel = computed(() => {
  if (inferenceStore.activeSide === 'left') return 'Esquerdo';
  if (inferenceStore.activeSide === 'right') return 'Direito';
  return 'Ambos';
});

const printReport = () => {
  window.print();
};
</script>

<style scoped>
/* ETAPA 2: Relatório Clínico & Gráficos */
.report-tab-content {
  display: flex;
  flex-direction: column;
  gap: 16px;
  animation: fadeIn 0.25s ease;
}

.report-top-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  background-color: var(--bg-surface-2, #18181b);
  border: 1px solid var(--border-subtle, #27272a);
  border-radius: 8px;
  padding: 10px 14px;
}

.btn-back-to-video {
  background-color: var(--bg-inset, #27272a);
  border: 1px solid var(--border, #3f3f46);
  color: #38bdf8;
  font-weight: 700;
  padding: 6px 12px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 12px;
}

.btn-back-to-video:hover {
  background-color: #3f3f46;
}

.session-meta-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.meta-chip {
  background-color: var(--bg-inset, #09090b);
  border: 1px solid var(--border-subtle, #27272a);
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 11px;
  color: #a1a1aa;
}

.meta-chip strong {
  color: #fff;
}

.btn-print-report {
  background-color: #27272a;
  border: 1px solid var(--border, #3f3f46);
  color: #fff;
  font-weight: 600;
  padding: 6px 14px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 12px;
  transition: all 0.15s;
}

.btn-print-report:hover {
  background-color: #38bdf8;
  color: #000;
  border-color: #38bdf8;
}

/* Origem dos dados do atleta: a bancada diz sempre de onde vêm as medidas. */
.workbench-data-source {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.data-chip {
  font-size: 11px;
  color: #a1a1aa;
  background-color: var(--bg-surface-2, #18181b);
  border: 1px solid var(--border-subtle, #27272a);
  border-radius: 10px;
  padding: 3px 10px;
}

.data-chip strong {
  color: #fff;
}

.data-warning {
  font-size: 11px;
  color: #f59e0b;
}

/* Secção de Recomendações Clínicas */
.clinical-recommendations-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.section-title-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.section-heading {
  margin: 0;
  font-size: 14px;
  font-weight: 800;
  color: #fff;
}

.section-subheading {
  font-size: 11px;
  color: #a1a1aa;
}

.recommendations-cards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 12px;
}

/* Notas, limites declarados e verificações em falta. */
.workbench-notices {
  border: 1px dashed var(--border-subtle, #27272a);
  border-radius: 8px;
  padding: 10px 12px;
  background-color: rgba(56, 189, 248, 0.04);
}

.notices-title {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 700;
  color: #fff;
}

.workbench-notices ul {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.workbench-notices li {
  font-size: 11.5px;
  line-height: 1.5;
  color: #a1a1aa;
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}

@media print {
  .report-top-bar,
  .btn-print-report,
  .btn-back-to-video {
    display: none !important;
  }
  /* O relatório impresso tem de trazer os cartões inteiros: nada de cortar a meio da página. */
  .workbench-notices {
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .workbench-notices li {
    color: #333 !important;
  }
}
</style>
