import { test, expect } from '@playwright/test';
import { OFFICE_AGENTS } from '../server/status-server.mjs';
import { mockStatusDynamic } from './fixtures/status.mjs';

// Issue #38: Sala do Hélio e Lounge lotados não podem travar a cena. Quem não
// tem lugar sentado fica em pé na fila; além das posições em pé, entra no selo
// "+N na fila". O aguardo sempre vence: ninguém fica preso na mesa.
test.describe.configure({ timeout: 150000 });

const all = (status) => Object.fromEntries(OFFICE_AGENTS.map(({ name }) => [name, status]));
const helio = (page) => page.evaluate(() => {
  const { AGENTS, POOLS } = window.__office;
  const P = POOLS.waiting;
  return {
    settled: AGENTS.filter((a) => a.status === 'waiting').every((a) => !a.walk),
    waitingInRoom: AGENTS.filter((a) => a.status === 'waiting' && a.seat.room === 'helio').length,
    seated: P.seats.filter((s) => s.occupant).length,
    standing: P.stands.filter((s) => s.occupant).length,
    overflow: P.overflow.length,
  };
});

test('10 agentes aguardando: 5 sentados, 3 em pé, +2 no selo, sem erro', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await mockStatusDynamic(page, all('queued'));
  await page.goto('/');
  await expect.poll(() => helio(page), { timeout: 120000, intervals: [1000] })
    .toEqual({ settled: true, waitingInRoom: 10, seated: 5, standing: 3, overflow: 2 });
  const badge = page.locator('.tag.queue-more:not([hidden])');
  await expect(badge).toHaveCount(1);
  await expect(badge.locator('.pill')).toHaveText('+2 na fila');
  // Nenhum agente aguardando fica com rótulo de atividade.
  const stuck = await page.evaluate(() => window.__office.AGENTS.filter((a) => a.seat.room !== 'helio').map((a) => a.name));
  expect(stuck).toEqual([]);
  expect(errors).toEqual([]);
});

test('quando vagam lugares, a fila anda: excesso sobe para em pé e o selo some', async ({ page }) => {
  const setStatus = await mockStatusDynamic(page, all('queued'));
  await page.goto('/');
  await expect.poll(async () => (await helio(page)).overflow, { timeout: 120000, intervals: [1000] }).toBe(2);
  await expect.poll(async () => (await helio(page)).settled, { timeout: 120000, intervals: [1000] }).toBe(true);
  // Dois agentes sentados voltam ao trabalho.
  const leaving = await page.evaluate(() => window.__office.POOLS.waiting.seats.slice(0, 2).map((s) => s.occupant.name));
  setStatus({ ...all('queued'), ...Object.fromEntries(leaving.map((n) => [n, 'working'])) });
  await expect.poll(() => helio(page), { timeout: 120000, intervals: [1000] })
    .toEqual({ settled: true, waitingInRoom: 8, seated: 5, standing: 3, overflow: 0 });
  await expect(page.locator('.tag.queue-more:not([hidden])')).toHaveCount(0);
});

test('Lounge lotado: o próximo sem tarefa fica em pé, de frente para o café', async ({ page }) => {
  await mockStatusDynamic(page, all('working'));
  await page.goto('/?min=all');
  await expect(page.locator('#data-mode')).toContainText('Ao vivo');
  await page.route('**/api/status', (route) => route.abort()); // congela o status real para o teste controlar
  await page.evaluate(() => {
    const { POOLS, AGENTS, moveTo } = window.__office;
    POOLS.idle.seats.forEach((s) => { if (!s.occupant) s.occupant = { name: 'ocupado', queuedAt: 0 }; });
    moveTo(AGENTS.find((a) => a.name === 'Dev'), 'idle', '');
  });
  await expect.poll(() => page.evaluate(() => {
    const a = window.__office.AGENTS.find((x) => x.name === 'Dev');
    return { walking: !!a.walk, room: a.seat.room, standing: !!a.seat.standing, visible: a.stand.g.visible };
  }), { timeout: 90000, intervals: [1000] }).toEqual({ walking: false, room: 'lounge', standing: true, visible: true });
});
