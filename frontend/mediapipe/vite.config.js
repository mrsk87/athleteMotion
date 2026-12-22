import { fileURLToPath, URL } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

// O package.json do MediaPipe declara, por engano, que `pose.js` não tem efeitos secundários.
// Sem isto, o motor de pose ficava fora da versão compilada.
const keepMediaPipePose = {
  name: 'keep-mediapipe-pose',
  transform(code, id) {
    return id.includes('@mediapipe/pose/pose.js') ? { code, map: null, moduleSideEffects: true } : null;
  },
};

export default defineConfig({
  plugins: [vue(), keepMediaPipePose],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 8081,
    strictPort: true,
    // Aceita telemóveis e tablets da mesma rede.
    host: '0.0.0.0',
    allowedHosts: true,
  },
});
