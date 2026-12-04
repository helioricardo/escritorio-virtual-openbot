import { test, expect } from '@playwright/test';
import { mockStatus, mockStatusDynamic } from './fixtures/status.mjs';

// A caminhada entre salas distantes (ex.: Tech Team -> Lounge) leva bem mais
// que o timeout padrão de teste em tempo real de simulação.
test.describe.configure({ timeout: 60000 });

test('"working" mantém o agente na mesa da equipe', async ({ page }) => {
  await mockStatus(page);
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => {
    const a = window.__office.AGENTS.find((x) => x.name === 'Dev');
    return { status: a.status, room: a.seat.room };
  })).toEqual({ status: 'working', room: 'tech' });
});

test('"queued" (precisa de você) manda o agente para a Sala do Hélio', async ({ page }) => {
  await mockStatus(page, { Dev: 'queued' });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => {
    const a = window.__office.AGENTS.find((x) => x.name === 'Dev');
    return { status: a.status, room: a.seat.room };
  }), { timeout: 25000 }).toEqual({ status: 'waiting', room: 'helio' });
});

test('"ready" e "stopped/unknown" (sem tarefa) mandam o agente para o Lounge', async ({ page }) => {
  await mockStatus(page, { Dev: 'ready', QA: 'stopped' });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => {
    const a = window.__office.AGENTS.find((x) => x.name === 'Dev');
    return { status: a.status, room: a.seat.room };
  }), { timeout: 25000 }).toEqual({ status: 'idle', room: 'lounge' });
  await expect.poll(() => page.evaluate(() => {
    const a = window.__office.AGENTS.find((x) => x.name === 'QA');
    return { status: a.status, room: a.seat.room };
  }), { timeout: 25000 }).toEqual({ status: 'idle', room: 'lounge' });
});

test('mudar de "working" para "queued" tira o agente da mesa e manda para a Sala do Hélio', async ({ page }) => {
  const setStatus = await mockStatusDynamic(page, { Dev: 'working' });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => window.__office.AGENTS.find((x) => x.name === 'Dev').status)).toBe('working');
  setStatus({ Dev: 'queued' });
  await expect.poll(() => page.evaluate(() => {
    const a = window.__office.AGENTS.find((x) => x.name === 'Dev');
    return !a.walk && a.status === 'waiting' && a.seat.room === 'helio';
  }), { timeout: 25000 }).toBe(true);
});

test('status real não interfere no modo de demonstração (?demo=1)', async ({ page }) => {
  await mockStatus(page, { Dev: 'queued' });
  await page.goto('/?demo=1');
  await page.waitForTimeout(300);
  const dev = await page.evaluate(() => window.__office.AGENTS.find((x) => x.name === 'Dev').status);
  expect(dev).toBe('working');
  await expect(page.locator('#data-mode')).toHaveClass(/demo/);
});

test('indicador "ao vivo" aparece só fora do modo de demonstração, após o primeiro status real', async ({ page }) => {
  await mockStatus(page);
  await page.goto('/');
  await expect(page.locator('#data-mode')).toContainText('Ao vivo');
  await expect(page.locator('#data-mode .dot')).toHaveClass(/live/);
});
