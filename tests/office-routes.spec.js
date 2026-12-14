import { test, expect } from '@playwright/test';

// Issue #93 (r6): nenhuma rota real da aplicação (mesas, espera, lounge, fila
// em pé) pode cruzar a mesa de pingue-pongue ou qualquer planta. `checkRoutes`
// testa, segmento a segmento com a folga do agente, as mesmas rotas fixas que
// `moveTo`/`stepWalk` usam (via `routeOut`), e não um grafo à parte.
test('nenhuma rota de agente cruza a mesa de pingue-pongue ou uma planta', async ({ page }) => {
  await page.goto('/');
  const hits = await page.evaluate(() => window.__office.checkRoutes());
  expect(hits).toEqual([]);
});

test('checkRoutes detecta de fato um trajeto bloqueado (obstáculo de teste)', async ({ page }) => {
  await page.goto('/');
  // Sem desenhar nada novo: empilha um obstáculo de teste bem em cima da rota
  // de saída de uma mesa de trabalho real, comprovando que a verificação
  // rejeitaria uma regressão em vez de aprovar `[]` de forma vazia.
  const hits = await page.evaluate(() => {
    const { obstacles, AGENTS } = window.__office;
    const seat = AGENTS[0].desk.seat;
    const mid = seat.pos.clone().lerp(seat.exit, 0.5);
    obstacles.push({ kind: 'teste', x0: mid.x - 0.5, x1: mid.x + 0.5, z0: mid.z - 0.5, z1: mid.z + 0.5 });
    const result = window.__office.checkRoutes();
    obstacles.pop();
    return result;
  });
  expect(hits.length).toBeGreaterThan(0);
  expect(hits[0].obstaculo).toBe('teste');
});
