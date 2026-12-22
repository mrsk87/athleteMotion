import { onBeforeUnmount, onMounted } from 'vue';

/** 480 px chegam para detetar a pose e mantêm 30 a 40 FPS na GPU. */
const MAX_FRAME_SIZE = 480;
const JPEG_QUALITY = 0.58;
/** Se a resposta se perder, volta a enviar ao fim deste tempo. */
const RESPONSE_TIMEOUT_MS = 75;
/** Diferença mínima entre dois fotogramas enviados durante a reprodução. */
const MIN_FRAME_INTERVAL_S = 0.025;

function drawScaled(video, canvas) {
  const scale = Math.min(1, MAX_FRAME_SIZE / Math.max(video.videoWidth, video.videoHeight));
  const width = Math.round(video.videoWidth * scale);
  const height = Math.round(video.videoHeight * scale);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  canvas.getContext('2d', { alpha: false }).drawImage(video, 0, 0, width, height);
}

const isReady = (video) => Boolean(video && video.readyState >= 2 && video.videoWidth && video.videoHeight);

/**
 * Envia fotogramas do vídeo para o backend, um de cada vez.
 *
 * @param {() => HTMLVideoElement|undefined} getVideo
 * @param {object} inferenceStore
 */
export function useFrameInference(getVideo, inferenceStore) {
  const canvas = document.createElement('canvas');
  let isSending = false;
  let isAwaitingResponse = false;
  let responseTimer = null;
  let lastSentTime = -1;
  let animationFrame = null;
  let unsubscribe = null;

  async function sendFrame() {
    const video = getVideo();
    if (!isReady(video) || inferenceStore.wsStatus !== 'connected' || isSending || isAwaitingResponse) return;
    try {
      drawScaled(video, canvas);
    } catch {
      return; // o fotograma ainda não está disponível
    }

    isSending = true;
    isAwaitingResponse = true;
    lastSentTime = video.currentTime;
    const timestampMs = Math.round(video.currentTime > 0 ? video.currentTime * 1000 : performance.now());
    clearTimeout(responseTimer);
    responseTimer = setTimeout(acceptNextFrame, RESPONSE_TIMEOUT_MS);

    try {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
      if (blob && inferenceStore.wsStatus === 'connected') await inferenceStore.sendFrame(blob, timestampMs);
      else acceptNextFrame();
    } catch {
      acceptNextFrame();
    } finally {
      isSending = false;
    }
  }

  function acceptNextFrame() {
    isAwaitingResponse = false;
  }

  /** Analisa o fotograma atual sem esperar pela resposta anterior. */
  function analyzeNow(delayMs = 0) {
    acceptNextFrame();
    if (delayMs > 0) setTimeout(sendFrame, delayMs);
    else sendFrame();
  }

  function restart() {
    lastSentTime = -1;
    acceptNextFrame();
  }

  function followPlayback() {
    const video = getVideo();
    if (video && !video.paused && !video.seeking && Math.abs(video.currentTime - lastSentTime) >= MIN_FRAME_INTERVAL_S) {
      sendFrame();
    }
    animationFrame = requestAnimationFrame(followPlayback);
  }

  onMounted(() => {
    inferenceStore.fetchEngines();
    inferenceStore.connectWebSocket();
    unsubscribe = inferenceStore.onFrameTelemetry(() => {
      acceptNextFrame();
      clearTimeout(responseTimer);
    });
    followPlayback();
  });

  onBeforeUnmount(() => {
    cancelAnimationFrame(animationFrame);
    clearTimeout(responseTimer);
    if (unsubscribe) unsubscribe();
    inferenceStore.disconnectWebSocket();
  });

  return { analyzeNow, restart };
}
