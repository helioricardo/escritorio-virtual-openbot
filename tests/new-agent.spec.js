import { test, expect } from '@playwright/test';
import { mockStatus, mockStatusLive } from './fixtures/status.mjs';

// Issue #62: um agente cadastrado depois da abertura da página (o servidor
// grava a entrada, com deskIndex, em config/agentes-cadastrados.json e a
// serve em data.registry) entra na cena pelo mesmo caminho dos outros
// (addAgent): avatar 3D próprio, a mesa do deskIndex gravado e caminhada
// normal até lá quando o status real chega.
test.describe.configure({ timeout: 260000 });

// Cowork: mesas 0, 1 e 2 já são de Curador Digital, Domus e WhatsApp.
const NEW_AGENT = { id: 'agent-new-0001', name: 'Agente Teste', room: 'cowork', profile: { deskIndex: 3 } };
const W = (x, z, r) => ({ x: x + 0.62 * Math.sin(r), z: z + 0.62 * Math.cos(r) });
const COWORK_DESK_3 = W(7.3 + 3 * 1.35, 0.78, Math.PI);

const view = (page, id) => page.evaluate((agentId) => {
  const a = window.__office.AGENTS.find((x) => x.id === agentId);
  return a && { home: a.home, room: a.seat.room, deskRoom: a.desk?.room, status: a.status, walking: !!a.walk, x: a.desk.seat.pos.x, z: a.desk.seat.pos.z };
}, id);

test('agente novo ganha avatar e a mesa do deskIndex gravado no cadastro', async ({ page }) => {
  await mockStatus(page, { [NEW_AGENT.name]: 'working' }, {}, undefined, [NEW_AGENT]);
  await page.goto('/');

  await expect.poll(async () => (await view(page, NEW_AGENT.id))?.deskRoom).toBe('cowork');
  const v = await view(page, NEW_AGENT.id);
  expect(v.home).toBe('cowork');
  expect(v.x).toBeCloseTo(COWORK_DESK_3.x, 5);
  expect(v.z).toBeCloseTo(COWORK_DESK_3.z, 5);
  await expect(page.locator('#labels .tag .pill span', { hasText: 'Agente Teste' })).toHaveCount(1);
});

test('agente novo CAMINHA até a mesa quando o status real chega (não teleporta)', async ({ page }) => {
  // 1ª leva: ainda sem cadastro (fecha o isFirstLoad geral sem este agente).
  const setStatus = await mockStatusLive(page, {}, {});
  await page.goto('/');
  await expect(page.locator('#data-mode')).toContainText('Ao vivo');

  // 2ª leva: a entrada aparece com status "working" -> addAgent() o monta
  // parado (idle, no Lounge) e, na MESMA leva, applyRealStatus chama moveTo().
  setStatus({ [NEW_AGENT.name]: 'working' }, undefined, [NEW_AGENT]);

  await expect.poll(async () => (await view(page, NEW_AGENT.id))?.walking).toBe(true);
  await expect.poll(async () => {
    const v = await view(page, NEW_AGENT.id);
    return v && { status: v.status, room: v.room, walking: v.walking };
  }, { timeout: 120000 }).toEqual({ status: 'working', room: 'cowork', walking: false });
});

test('a cor da camisa de um agente novo vem da cor real capturada no OpenBot, não da paleta sorteada', async ({ page }) => {
  await mockStatus(page, { [NEW_AGENT.name]: 'working' }, { [NEW_AGENT.name]: { avatarHue: 215 } }, undefined, [NEW_AGENT]);
  await page.goto('/');

  await expect.poll(() => page.evaluate((id) => window.__office.AGENTS.find((x) => x.id === id)?.p.shirt, NEW_AGENT.id)).toBe('#3f7fc4'); // HUE_SHIRT[215]
});

test('mesa já ocupada ou sem deskIndex não trava a cena: o agente fica de fora por ora', async ({ page }) => {
  // Sala do Bot só tem 1 mesa (deskIndex 0), já do próprio Bot.
  const TAKEN = { id: 'agent-new-0002', name: 'Agente Lotado', room: 'bot', profile: { deskIndex: 0 } };
  const NO_DESK = { id: 'agent-new-0003', name: 'Agente Sem Mesa', room: 'cowork', profile: {} };
  await mockStatus(page, { [TAKEN.name]: 'working', [NO_DESK.name]: 'working' }, {}, undefined, [TAKEN, NO_DESK]);
  await page.goto('/');

  await expect(page.locator('#data-mode')).toContainText('Ao vivo');
  const found = await page.evaluate((ids) => ids.filter((id) => window.__office.AGENTS.some((x) => x.id === id)), [TAKEN.id, NO_DESK.id]);
  expect(found).toEqual([]);
  expect(await page.evaluate(() => window.__office.AGENTS.length)).toBe(10);
});
