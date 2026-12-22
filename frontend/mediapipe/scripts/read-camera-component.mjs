import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const CAMERA_DIR = new URL('../src/components/LiveCameraCapture/', import.meta.url).pathname;

/** Código do componente da câmara: o ficheiro principal, o estado, os gestores e as funcionalidades. */
export function readCameraComponent() {
  const features = readdirSync(join(CAMERA_DIR, 'features')).map((name) => join('features', name));
  return ['LiveCameraCapture.js', 'constants.js', 'state.js', 'managers.js', ...features]
    .map((name) => readFileSync(join(CAMERA_DIR, name), 'utf8'))
    .join('\n');
}
