<template>
  <div class="biomechanical-workbench">
    <!-- Cabeçalho Principal do Estúdio com Navegação de Etapas / Abas -->
    <div class="workbench-header">
      <div class="header-titles">
        <h3 class="workbench-title">⚡ Estação de Análise Biomecânica DirectML</h3>
        <span class="workbench-subtitle">Inferência GPU AMD RX 580 / CPU Xeon AVX2</span>
      </div>

      <!-- Seletor de Etapas: 1. Vídeo | 2. Relatório -->
      <div class="workbench-tabs-nav">
        <button
          type="button"
          class="workbench-tab-btn"
          :class="{ active: activeTab === 'video' }"
          @click="activeTab = 'video'"
        >
          🎥 1. Estúdio de Vídeo
        </button>
        <button
          type="button"
          class="workbench-tab-btn"
          :class="{ active: activeTab === 'report' }"
          @click="activeTab = 'report'"
        >
          📊 2. Relatório & Recomendações
          <span v-if="sampleCount > 0" class="tab-badge-counter">{{ sampleCount }}</span>
        </button>
      </div>

      <div class="header-badges">
        <span class="ws-status-pill" :class="'ws-' + inferenceStore.wsStatus">
          ● {{ wsStatusLabel }}
        </span>
      </div>
    </div>

    <!-- ETAPA 1: Estúdio de Vídeo Focado (Sem gráficos nem distrações) -->
    <div v-show="activeTab === 'video'" class="workbench-tab-content video-tab-content">
      <!-- Banner Notificação de Vídeo Concluído -->
      <div v-if="videoEndedBanner && sampleCount > 0" class="video-ended-banner">
        <div class="banner-text">
          <span class="banner-icon">🏁</span>
          <strong>Vídeo concluído!</strong> Foram analisadas {{ sampleCount }} frames com sucesso.
        </div>
        <button type="button" class="btn-banner-action" @click="activeTab = 'report'">
          Ver Relatório & Recomendações ▶
        </button>
      </div>

      <!-- Leitor VLC Lossless 2-Coluna com Palco e Painel Lateral -->
      <div class="workbench-player-section">
        <VideoPlayerVLC
          ref="playerRef"
          @timeupdate="onPlayerTimeUpdate"
          @loadedmetadata="onPlayerMetadata"
          @videoLoaded="onPlayerVideoLoaded"
          @seeked="onPlayerSeeked"
          @ended="onPlayerEnded"
        >
          <!-- Slot Central: Canvas Biomecânico sobreposto ao vídeo -->
          <template #default="{ currentTime: videoTime, videoElement }">
            <BiomechanicalOverlayCanvas
              :landmarks="inferenceStore.latestTelemetry.landmarks"
              :angles="inferenceStore.latestTelemetry.angles"
              :timestampMs="videoTime * 1000"
              :videoElement="videoElement"
              :side="inferenceStore.activeSide"
            />
          </template>

          <!-- Slot Lateral Superior: Definições do Motor & Ciclista -->
          <template #sidebar-top>
            <EngineSettings @upload="onTriggerUpload" @switch-engine="onSwitchEngine" @select-side="onSelectSide" />
          </template>

          <!-- Slot Lateral Inferior: Telemetria Instantânea + Botão de Avanço -->
          <template #sidebar-bottom>
            <LiveTelemetryPanel @open-report="activeTab = 'report'" />
          </template>
        </VideoPlayerVLC>
      </div>
    </div>

    <!-- ETAPA 2: Relatório Clínico, Gráficos & Recomendações de Bike Fit -->
    <WorkbenchReport
      v-show="activeTab === 'report'"
      :current-time="currentTime"
      :duration="duration"
      @back="activeTab = 'video'"
      @seek="onChartSeek"
    />

  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useInferenceStore } from '../../stores/inferenceStore';
import BiomechanicalOverlayCanvas from '../video/BiomechanicalOverlayCanvas.vue';
import VideoPlayerVLC from '../video/VideoPlayerVLC.vue';
import EngineSettings from './components/EngineSettings.vue';
import LiveTelemetryPanel from './components/LiveTelemetryPanel.vue';
import WorkbenchReport from './components/WorkbenchReport.vue';
import { useFrameInference } from './composables/useFrameInference';

const inferenceStore = useInferenceStore();
const playerRef = ref(null);
const currentTime = ref(0);
const duration = ref(10);
const activeTab = ref('video'); // 'video' | 'report'
const videoEndedBanner = ref(false);

const { analyzeNow, restart } = useFrameInference(() => playerRef.value?.videoRef, inferenceStore);

const sampleCount = computed(() => inferenceStore.telemetrySamples.length);

const wsStatusLabel = computed(() => {
  switch (inferenceStore.wsStatus) {
    case 'connected': return 'Conectado (DirectML Ativo)';
    case 'connecting': return 'A conectar...';
    case 'error': return 'Erro WS';
    default: return 'Desconectado';
  }
});

const updateTime = ({ currentTime: time, duration: total }) => {
  currentTime.value = time;
  if (total > 0) duration.value = total;
};

const onTriggerUpload = () => playerRef.value?.triggerFileInput?.();

const onPlayerTimeUpdate = (event) => {
  updateTime(event);
  // Em pausa, o ciclo de reprodução não corre: cada passo manual pede a sua análise.
  if (playerRef.value?.videoRef?.paused) analyzeNow();
};

const onPlayerSeeked = (event) => {
  updateTime(event);
  analyzeNow();
};

const onPlayerMetadata = ({ duration: total }) => {
  if (total > 0) duration.value = total;
  analyzeNow(150);
};

const onPlayerVideoLoaded = () => {
  inferenceStore.telemetrySamples = [];
  videoEndedBanner.value = false;
  restart();
  analyzeNow(200);
};

const onPlayerEnded = () => {
  videoEndedBanner.value = true;
};

const onSwitchEngine = (engineName) => {
  inferenceStore.switchEngine(engineName);
  analyzeNow(200);
};

const onSelectSide = (side) => {
  inferenceStore.setSide(side);
  analyzeNow(100);
};

const onChartSeek = (seconds) => {
  if (!playerRef.value?.seekTo) return;
  playerRef.value.seekTo(seconds);
  activeTab.value = 'video';
  analyzeNow();
};
</script>

<style scoped>
.biomechanical-workbench {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
  background-color: var(--bg-surface-1, #121214);
  border-radius: 10px;
  border: 1px solid var(--border-subtle, #27272a);
}

.workbench-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border-subtle, #27272a);
}

.workbench-title {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
  color: #fff;
}

.workbench-subtitle {
  font-size: 12px;
  color: #a1a1aa;
}

/* Navegação por Abas */
.workbench-tabs-nav {
  display: flex;
  align-items: center;
  gap: 6px;
  background-color: var(--bg-inset, #09090b);
  padding: 4px;
  border-radius: 8px;
  border: 1px solid var(--border-subtle, #27272a);
}

.workbench-tab-btn {
  background: transparent;
  border: none;
  color: #a1a1aa;
  padding: 6px 14px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  transition: all 0.15s ease;
}

.workbench-tab-btn:hover {
  color: #fff;
  background-color: rgba(255, 255, 255, 0.05);
}

.workbench-tab-btn.active {
  background-color: #38bdf8;
  color: #000;
  font-weight: 800;
}

.tab-badge-counter {
  background-color: #10b981;
  color: #000;
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 10px;
  font-weight: 800;
}

.header-badges {
  display: flex;
  align-items: center;
  gap: 10px;
}

.ws-status-pill {
  font-size: 11px;
  padding: 4px 10px;
  border-radius: 12px;
  font-weight: 700;
}

.ws-connected {
  background-color: rgba(16, 185, 129, 0.15);
  color: #10b981;
  border: 1px solid rgba(16, 185, 129, 0.3);
}

.ws-connecting {
  background-color: rgba(245, 158, 11, 0.15);
  color: #f59e0b;
}

.ws-disconnected, .ws-error {
  background-color: rgba(239, 68, 68, 0.15);
  color: #ef4444;
}

/* Banner de Vídeo Concluído */
.video-ended-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: linear-gradient(90deg, rgba(16, 185, 129, 0.15), rgba(56, 189, 248, 0.15));
  border: 1px solid #10b981;
  border-radius: 8px;
  padding: 10px 14px;
  color: #fff;
  animation: fadeIn 0.3s ease;
}

.banner-text {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}

.banner-icon {
  font-size: 18px;
}

.btn-banner-action {
  background-color: #10b981;
  color: #000;
  border: none;
  font-weight: 800;
  padding: 6px 14px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 12px;
  transition: background-color 0.15s;
}

.btn-banner-action:hover {
  background-color: #34d399;
}

/* Secção do Leitor e Barra Lateral */
.workbench-player-section {
  width: 100%;
}

/* Notas, limites declarados e verificações em falta. */

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}

@media print {
  .workbench-header {
    display: none !important;
  }
  .biomechanical-workbench {
    background-color: #fff !important;
    color: #000 !important;
    border: none !important;
  }
  /* O relatório impresso tem de trazer os cartões inteiros: nada de cortar a meio da página. */
}
</style>
