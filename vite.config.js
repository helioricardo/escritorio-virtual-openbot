import { defineConfig } from 'vite';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const STATUS_PORT = Number(process.env.STATUS_PORT || 8787);
const statusServerEntry = fileURLToPath(new URL('./server/status-server.mjs', import.meta.url));

// Starts the local, read-only status process alongside Vite's dev/preview
// server so the browser never opens the OpenBot database directly.
function statusServerPlugin() {
  let child;
  const start = () => {
    if (child) return;
    child = spawn(process.execPath, [statusServerEntry], {
      stdio: 'inherit',
      env: { ...process.env, STATUS_PORT: String(STATUS_PORT) },
    });
  };
  const stop = () => {
    child?.kill();
    child = null;
  };
  return {
    name: 'status-server',
    configureServer(server) {
      start();
      server.httpServer?.once('close', stop);
    },
    configurePreviewServer(server) {
      start();
      server.httpServer?.once('close', stop);
    },
  };
}

const proxy = {
  '/api': {
    target: `http://127.0.0.1:${STATUS_PORT}`,
    rewrite: (path) => path.replace(/^\/api/, ''),
  },
  '/escritorio-dev/api': {
    target: `http://127.0.0.1:${STATUS_PORT}`,
    rewrite: (path) => path.replace(/^\/escritorio-dev\/api/, ''),
  },
};

export default defineConfig({
  base: '/escritorio-dev/',
  plugins: [statusServerPlugin()],
  server: { proxy },
  preview: { proxy, allowedHosts: ['apps.helioricardo.cloud'] },
});
