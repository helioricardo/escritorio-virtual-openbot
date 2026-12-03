import { test, expect } from '@playwright/test';
import { mockStatus, mockStatusDynamic } from './fixtures/status.mjs';

// Markers keep the `hidden` attribute even when hidden, so a plain CSS
// attribute selector (unlike getByRole, which drops hidden elements from the
// accessibility tree) can still find and assert on them.
const marker = (page, prefix) => page.locator(`.marker[aria-label^="${prefix}"]`);

test('"working" mantém a pessoa na estação; demais ficam no lounge', async ({ page }) => {
  await mockStatus(page, { Bot: 'ready' });
  await page.goto('/');
  const dev = marker(page, 'Dev, Tech Team,');
  const bot = marker(page, 'Bot, Gerência,');
  await expect(dev).toHaveAttribute('aria-label', 'Dev, Tech Team, Trabalhando');
  await expect(dev).toBeVisible();
  await expect(bot).toHaveAttribute('aria-label', 'Bot, Gerência, Pronto');
  await expect(bot).toBeHidden();
  await page.getByRole('button', { name: 'Abrir lounge' }).click();
  await expect(bot).toBeVisible();
  await expect(dev).toBeHidden();
});

test('mudar de "working" para "queued" manda a pessoa da estação para o lounge', async ({ page }) => {
  const setStatus = await mockStatusDynamic(page, { Dev: 'working' });
  await page.goto('/');
  const dev = marker(page, 'Dev, Tech Team,');
  await expect(dev).toHaveAttribute('aria-label', 'Dev, Tech Team, Trabalhando');
  await expect(dev).toBeVisible();
  setStatus({ Dev: 'queued' });
  await expect(dev).toHaveAttribute('aria-label', 'Dev, Tech Team, Na fila', { timeout: 7000 });
  await expect(dev).toBeHidden();
  await page.getByRole('button', { name: 'Abrir lounge' }).click();
  await expect(dev).toBeVisible();
});

test('voltar de "queued" para "working" manda a pessoa do lounge para a estação', async ({ page }) => {
  const setStatus = await mockStatusDynamic(page, { Dev: 'queued' });
  await page.goto('/');
  const dev = marker(page, 'Dev, Tech Team,');
  await expect(dev).toHaveAttribute('aria-label', 'Dev, Tech Team, Na fila');
  await expect(dev).toBeHidden();
  setStatus({ Dev: 'working' });
  await expect(dev).toHaveAttribute('aria-label', 'Dev, Tech Team, Trabalhando', { timeout: 7000 });
  await expect(dev).toBeVisible();
});

test('status real não interfere na demonstração "Simulate Work"', async ({ page }) => {
  await mockStatus(page, { Dev: 'queued' });
  await page.goto('/?simulate=1');
  const dev = marker(page, 'Dev, Tech Team,');
  await page.waitForTimeout(300);
  await expect(dev).toHaveAttribute('aria-label', 'Dev, Tech Team, Em andamento');
  await expect(dev).toBeVisible();
  await expect(page.locator('#live-badge')).toBeHidden();
});

test('indicador de status ao vivo aparece só fora do modo de demonstração', async ({ page }) => {
  await mockStatus(page);
  await page.goto('/');
  await expect(page.locator('#live-badge')).toBeVisible();
  await page.getByRole('button', { name: 'Simulate Work' }).click();
  await expect(page.locator('#live-badge')).toBeHidden();
  await page.getByRole('button', { name: 'Sair da simulação' }).click();
  await expect(page.locator('#live-badge')).toBeVisible();
});
