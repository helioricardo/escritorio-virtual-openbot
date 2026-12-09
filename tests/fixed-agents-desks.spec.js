import { test, expect } from '@playwright/test';
import { mockStatus } from './fixtures/status.mjs';

// Issue #62 (5ª rodada): a mesa dos 9 agentes fixos passou a ser atribuída
// via deskIndex lido de config/agentes-cadastrados.json (ver fixedDeskIndex()/
// deskAt() em src/main.js), em vez do antigo D_[id] = desk(...) amarrado
// direto no código. Este teste garante que a posição de assento de cada um
// continua EXATAMENTE a mesma de antes da mudança (mesmos x/z/r usados pelos
// desk() originais), comparando com o cálculo independente de W(x, z, r, 0, 0.62).
const W = (x, z, r) => ({ x: x + 0.62 * Math.sin(r), z: z + 0.62 * Math.cos(r) });

const EXPECTED = {
  bot: W(-2.5, -8.8, Math.PI),
  design: W(-12.9, 0.78, Math.PI),
  dev: W(-11.55, 0.78, Math.PI),
  qa: W(-12.9, 1.62, 0),
  devops: W(-11.55, 1.62, 0),
  tech: W(-8.4, 0.25, Math.PI),
  financeiro: W(-2.4, 0.78, Math.PI),
  curador: W(7.3, 0.78, Math.PI),
  domus: W(8.65, 0.78, Math.PI),
  whatsapp: W(10.0, 0.78, Math.PI),
};

test('mesa dos 9 fixos (lida de agentes-cadastrados.json) continua na posição exata de antes', async ({ page }) => {
  await mockStatus(page, {}, {});
  await page.goto('/');

  const actual = await page.evaluate((ids) => Object.fromEntries(ids.map((id) => {
    const a = window.__office.AGENTS.find((x) => x.id === id);
    return [id, { x: a.desk.seat.pos.x, z: a.desk.seat.pos.z }];
  })), Object.keys(EXPECTED));

  for (const id of Object.keys(EXPECTED)) {
    expect(actual[id].x, `${id}.x`).toBeCloseTo(EXPECTED[id].x, 5);
    expect(actual[id].z, `${id}.z`).toBeCloseTo(EXPECTED[id].z, 5);
  }
});
