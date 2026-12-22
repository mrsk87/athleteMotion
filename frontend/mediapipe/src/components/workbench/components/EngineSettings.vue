<template>
  <div class="sidebar-section-card">
    <div class="sidebar-card-header">
      <span class="card-icon">⚙️</span>
      <span class="card-title">Motor de Visão & Configurações</span>
    </div>

    <div class="sidebar-card-body">
      <!-- Botão Hero de Carregar / Trocar Vídeo -->
      <button
        type="button"
        class="btn-upload-hero"
        title="Carregar ou substituir o vídeo do ciclista"
        @click="$emit('upload')"
      >
        📁 Carregar / Trocar Vídeo
      </button>

      <!-- Seletor do Motor de Visão DirectML -->
      <div class="setting-item">
        <label for="engine-select" class="setting-label">Motor DirectML:</label>
        <select
          id="engine-select"
          class="setting-select"
          :value="inferenceStore.activeEngine"
          @change="$emit('switch-engine', $event.target.value)"
        >
          <option
            v-for="eng in inferenceStore.availableEngines"
            :key="eng.name"
            :value="eng.name"
            :disabled="eng.available === false"
            :title="eng.notes || eng.description"
          >
            {{ eng.display_name }} ({{ eng.hardware_provider }}){{ eng.available === false ? ' — indisponível' : '' }}
          </option>
        </select>
      </div>

      <!-- Lado Analisado -->
      <div class="setting-item">
        <label class="setting-label">Lado do Corpo / Perfil:</label>
        <div class="side-selector-segmented">
          <button
            type="button"
            class="btn-side-segment"
            :class="{ 'is-active': inferenceStore.activeSide === 'left' }"
            title="Analisar e desenhar apenas o perfil Esquerdo"
            @click="$emit('select-side', 'left')"
          >
            ◀ Esquerdo
          </button>
          <button
            type="button"
            class="btn-side-segment"
            :class="{ 'is-active': inferenceStore.activeSide === 'right' }"
            title="Analisar e desenhar apenas o perfil Direito"
            @click="$emit('select-side', 'right')"
          >
            Direito ▶
          </button>
          <button
            type="button"
            class="btn-side-segment"
            :class="{ 'is-active': inferenceStore.activeSide === 'both' }"
            title="Analisar e desenhar Ambos os lados"
            @click="$emit('select-side', 'both')"
          >
            Ambos
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { useInferenceStore } from '../../../stores/inferenceStore';

defineEmits(['upload', 'switch-engine', 'select-side']);

const inferenceStore = useInferenceStore();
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

.btn-upload-hero {
  background: linear-gradient(135deg, #27272a, #3f3f46);
  color: #fff;
  border: 1px solid var(--border, #52525b);
  border-radius: 6px;
  padding: 8px 14px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  transition: all 0.15s ease;
}

.btn-upload-hero:hover {
  background: linear-gradient(135deg, #3f3f46, #52525b);
  border-color: #38bdf8;
  color: #38bdf8;
}

.setting-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.setting-label {
  font-size: 11px;
  font-weight: 600;
  color: #a1a1aa;
}

.setting-select {
  background-color: var(--bg-inset, #09090b);
  color: #fff;
  border: 1px solid var(--border, #3f3f46);
  border-radius: 6px;
  padding: 6px 10px;
  font-size: 12px;
  width: 100%;
}

.side-selector-segmented {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 4px;
  background-color: var(--bg-inset, #09090b);
  padding: 3px;
  border-radius: 6px;
  border: 1px solid var(--border, #3f3f46);
}

.btn-side-segment {
  background: transparent;
  border: none;
  color: #a1a1aa;
  font-size: 11px;
  font-weight: 600;
  padding: 6px 4px;
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.15s ease;
  text-align: center;
}

.btn-side-segment:hover {
  color: #f4f4f5;
  background-color: rgba(255, 255, 255, 0.06);
}

.btn-side-segment.is-active {
  background: var(--accent, #38bdf8);
  color: #0b0b0d;
  font-weight: 700;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
}

/* Notas, limites declarados e verificações em falta. */

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}
</style>
