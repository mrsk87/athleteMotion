<template>
  <details v-if="publishedSizeRows.length" class="published-size-tables" open>
    <summary>
      📚 Tabelas publicadas de tamanho ({{ styleLabel }}) — {{ publishedSizeRows.length }} tamanhos
    </summary>
    <p class="published-size-note">{{ publishedSizeNote }}</p>
    <table>
      <thead>
        <tr>
          <th>Marca</th>
          <th>Modelo</th>
          <th>Tamanho</th>
          <th>Altura do atleta</th>
          <th>Tubo do selim</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, index) in publishedSizeRows" :key="'size-' + index">
          <td>{{ row.brand }}</td>
          <td>{{ row.model }}</td>
          <td><strong>{{ row.label }}</strong></td>
          <td>{{ row.heightText }}</td>
          <td>{{ row.seatTubeCm === null ? '—' : row.seatTubeCm + ' cm' }}</td>
        </tr>
      </tbody>
    </table>
    <p class="published-size-note">
      Fontes:
      <span v-for="(source, index) in publishedSizeSources" :key="'src-' + index">
        {{ index > 0 ? ' · ' : '' }}<a :href="source" target="_blank" rel="noopener noreferrer">{{ source }}</a>
      </span>
    </p>
  </details>
</template>

<script setup>
import { computed } from 'vue';
import { STYLE_SIZING_NOTE, chartRowsForStyle } from '../modules/bikeSizeGuide';

const props = defineProps({
  ridingStyle: { type: String, required: true },
  styleLabel: { type: String, required: true },
});

/** Tabelas publicadas de tamanho da modalidade declarada (com as fontes de cada marca). */
const publishedSizeRows = computed(() => chartRowsForStyle(props.ridingStyle));
const publishedSizeSources = computed(() => [...new Set(publishedSizeRows.value.map((row) => row.source))]);
const publishedSizeNote = computed(
  () =>
    `${STYLE_SIZING_NOTE[props.ridingStyle] || STYLE_SIZING_NOTE.road} As faixas SOBREPÕEM-SE entre tamanhos e não são convertíveis entre marcas.`
);
</script>

<style scoped>
/* Tabelas publicadas de tamanho (altura do atleta → tamanho), com as fontes de cada marca. */
.published-size-tables {
  border: 1px solid var(--border-subtle, #27272a);
  border-radius: 8px;
  background-color: var(--bg-surface-2, #18181b);
  padding: 10px 12px;
}

.published-size-tables summary {
  cursor: pointer;
  font-size: 12px;
  font-weight: 700;
  color: #fff;
}

.published-size-tables table {
  width: 100%;
  margin-top: 10px;
  border-collapse: collapse;
  font-size: 11px;
}

.published-size-tables th,
.published-size-tables td {
  text-align: left;
  padding: 4px 6px;
  border-bottom: 1px solid var(--border-subtle, #27272a);
  color: #d4d4d8;
}

.published-size-tables th {
  color: #a1a1aa;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  font-size: 10px;
}

.published-size-note {
  margin: 8px 0 0;
  font-size: 11px;
  line-height: 1.5;
  color: #a1a1aa;
}

.published-size-note a {
  color: #38bdf8;
  word-break: break-all;
}

/* Notas, limites declarados e verificações em falta. */

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}

@media print {
  /* O relatório impresso tem de trazer os cartões inteiros: nada de cortar a meio da página. */
  .published-size-tables {
    break-inside: avoid;
    page-break-inside: avoid;
  }
}
</style>
