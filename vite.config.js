import { defineConfig } from 'vite';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const STATUS_PORT = Number(process.env.STATUS_PORT || 8787);
// Issue #71: porta do próprio Vite também configurável por env (default
// inalterado, 5173) — sem isso, duas cópias de trabalho isoladas (ex. Dev e
// QA revisando PRs diferentes ao mesmo tempo) não conseguem rodar `npm run
// dev`/a suíte em paralelo: a segunda trava na porta fixa da primeira.
const PORT = Number(process.env.PORT || 5173);
const statusServerEntry = fileURLToPath(new URL('./server/status-server.mjs', import.meta.url));
// Issue #91: o prefixo de publicação (`base` do Vite) vem de env, não mais
// fixo no arquivo — dev e validação usam o mesmo `main`, e cada app no
// Coolify define seu próprio VITE_BASE_PATH no build em vez de depender de
// uma branch de infraestrutura separada só para trocar esse valor. Default
// inalterado para quem builda sem a env (ex.: candidate-verification.mjs).
const BASE_PATH = process.env.VITE_BASE_PATH || '/escritorio-dev/';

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
  [`${BASE_PATH}api`]: {
    target: `http://127.0.0.1:${STATUS_PORT}`,
    rewrite: (path) => path.replace(new RegExp(`^${BASE_PATH}api`), ''),
  },
};

export default defineConfig({
  base: BASE_PATH,
  plugins: [statusServerPlugin()],
  server: { proxy, port: PORT, strictPort: true },
  // `preview` só ganha a porta do env quando ninguém já passou --port na
  // linha de comando (candidate-verification.mjs sempre passa o seu — a
  // flag de CLI do Vite vence de qualquer forma, isso é só pra não mudar o
  // padrão de quem roda `vite preview` sem flag nenhuma).
  preview: { proxy, allowedHosts: ['apps.helioricardo.cloud'], port: PORT, strictPort: true },
});
