import { test, expect } from '@playwright/test';
import { mockStatus } from './fixtures/status.mjs';
import { ID } from './fixtures/agent-ids.mjs';

// Issue #62: a mesa de cada agente vem do deskIndex gravado em
// config/agentes-cadastrados.json (deskAt() em src/main.js), em vez do antigo
// D_[id] = desk(...) amarrado direto no código. Este teste garante que a posição de assento de cada um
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

test('mesa dos 10 agentes (lida de agentes-cadastrados.json) continua na posição exata de antes', async ({ page }) => {
  await mockStatus(page, {}, {});
  await page.goto('/');

  const actual = await page.evaluate((ids) => Object.fromEntries(ids.map(([k, id]) => {
    const a = window.__office.AGENTS.find((x) => x.id === id);
    return [k, { x: a.desk.seat.pos.x, z: a.desk.seat.pos.z }];
  })), Object.keys(EXPECTED).map((k) => [k, ID[k]]));

  for (const id of Object.keys(EXPECTED)) {
    expect(actual[id].x, `${id}.x`).toBeCloseTo(EXPECTED[id].x, 5);
    expect(actual[id].z, `${id}.z`).toBeCloseTo(EXPECTED[id].z, 5);
  }
});

// Issue #62 (6ª rodada): paleta (com a camisa padrão, agora em profile.p.shirt)
// e itens (profile.items) dos agentes passaram para o cadastro. A rota nunca
// foi gravada no cadastro: depende só da sala (VIA_RULES em src/main.js).
// Os valores abaixo são os literais que estavam hardcoded em src/main.js antes
// da mudança — a cena tem de continuar exatamente igual.
const ORIGINAL_P = {
  bot: { shirt: '#7b5ea7', pants: '#2c2838', skin: '#e2b48c', hair: '#2b2b30', style: 'short', collar: '#efe9f5' },
  tech: { shirt: '#4f6f86', pants: '#2e3a4a', skin: '#e8c4a0', hair: '#3a2a20', style: 'short', glasses: true, collar: '#e9eef2' },
  design: { shirt: '#d0857a', pants: '#3b3442', skin: '#f0cfae', hair: '#b5562e', style: 'long', collar: '#f2e6dc' },
  dev: { shirt: '#5c5f92', pants: '#2b2f3a', skin: '#a8754f', hair: '#1b1b1f', style: 'short', sleeve: '#5c5f92', glasses: true },
  qa: { shirt: '#d2a253', pants: '#4a4036', skin: '#d9a77f', hair: '#2a1d16', style: 'bun' },
  devops: { shirt: '#6f8f63', pants: '#2f3a2d', skin: '#c18a63', hair: '#6b6f75', style: 'short', sleeve: '#6f8f63' },
  financeiro: { shirt: '#3f7fbf', pants: '#263445', skin: '#f0cfae', hair: '#5a3a22', style: 'bun', collar: '#f2f4f7' },
  curador: { shirt: '#c25a7c', pants: '#3a2f38', skin: '#c99470', hair: '#1e1a1a', style: 'long', glasses: true },
  domus: { shirt: '#d9883a', pants: '#3d3a33', skin: '#8d5e3f', hair: '#151515', style: 'short' },
  whatsapp: { shirt: '#2f9e63', pants: '#26352c', skin: '#e7c3a0', hair: '#a0522d', style: 'short' },
};
// Desvio de rota original (techVia/areasVia/cwVia/bot) aplicado na saída da mesa W(x,z,r,0,1.32).
const exitOf = (x, z, r) => ({ x: x + 1.32 * Math.sin(r), z: z + 1.32 * Math.cos(r) });
const backRow = (cx) => (x, z, r) => { const e = exitOf(x, z, r); return e.z > 1.2 ? [[cx, e.z]] : []; };
const ORIGINAL_VIA = {
  bot: ((x, z, r) => [[-5.2, exitOf(x, z, r).z]])(-2.5, -8.8, Math.PI),
  tech: [],
  design: backRow(-14.7)(-12.9, 0.78, Math.PI),
  dev: backRow(-14.7)(-11.55, 0.78, Math.PI),
  qa: backRow(-14.7)(-12.9, 1.62, 0),
  devops: backRow(-14.7)(-11.55, 1.62, 0),
  financeiro: backRow(2.4)(-2.4, 0.78, Math.PI),
  curador: backRow(14.4)(7.3, 0.78, Math.PI),
  domus: backRow(14.4)(8.65, 0.78, Math.PI),
  whatsapp: backRow(14.4)(10.0, 0.78, Math.PI),
};

test('paleta (com camisa padrão) e rota dos agentes, lidas do cadastro, iguais às de antes', async ({ page }) => {
  await mockStatus(page, {}, {});
  await page.goto('/?demo=1');
  const live = await page.evaluate((ids) => Object.fromEntries(ids.map(([k, id]) => {
    const a = window.__office.AGENTS.find((x) => x.id === id);
    return [k, { p: { ...a.p }, via: a.desk.seat.via }];
  })), Object.keys(ORIGINAL_P).map((k) => [k, ID[k]]));
  for (const id of Object.keys(ORIGINAL_P)) {
    expect(live[id].p, `${id}.p`).toEqual(ORIGINAL_P[id]);
    expect(live[id].via.length, `${id}.via`).toBe(ORIGINAL_VIA[id].length);
    live[id].via.forEach(([x, z], i) => {
      expect(x, `${id}.via[${i}].x`).toBeCloseTo(ORIGINAL_VIA[id][i][0], 5);
      expect(z, `${id}.via[${i}].z`).toBeCloseTo(ORIGINAL_VIA[id][i][1], 5);
    });
  }
});

// Issue #62: shared/agent-registry.mjs (DESK_COUNT) é o que o servidor usa
// para dar a primeira mesa livre a um agente novo; tem de bater com a cena.
test('DESK_COUNT do servidor bate com as mesas da cena', async ({ page }) => {
  const { DESK_COUNT } = await import('../shared/agent-registry.mjs');
  await mockStatus(page, {}, {});
  await page.goto('/?demo=1');
  await page.waitForFunction(() => window.__office?.AGENTS?.length);
  const counts = await page.evaluate((rooms) => Object.fromEntries(rooms.map((r) => [r, window.__office.desksIn(r)])), Object.keys(DESK_COUNT));
  expect(counts).toEqual(DESK_COUNT);
});

// ?walk= usa o id do OpenBot (não há mais apelido interno).
test('?walk=<id do OpenBot>:waiting põe o agente a caminho da sala de espera', async ({ page }) => {
  await mockStatus(page, {}, {});
  await page.goto(`/?demo=1&walk=${ID.dev}:waiting&t=0.5`);
  await page.waitForFunction(() => window.__office?.AGENTS?.length);
  const a = await page.evaluate((id) => { const x = window.__office.AGENTS.find((y) => y.id === id); return { status: x.status, to: x.walk?.to.room ?? x.seat.room }; }, ID.dev);
  expect(a).toEqual({ status: 'waiting', to: 'helio' });
});
