import { test, expect } from '@playwright/test';
import { statusPayload } from './fixtures/status.mjs';

// Issue #67 (revisão de Hélio): o prédio (cena 3D) aparece de imediato, sem
// esperar nada — só os agentes (posição/avatares) e toda a GUI (painel do
// escritório, controles de câmera, rodapé de agentes) ficam ocultos até o
// 1º /api/status responder ou falhar, com um indicador de carregamento
// visível por cima enquanto isso. Sem isso, os agentes apareceriam na
// posição de exemplo (ou o rodapé mostraria cards de exemplo) antes de
// saltar pra posição/dado real.

function agentsVisible(page) {
  return page.evaluate(() => window.__office.AGENTS.some((a) => a.sit.g.visible || a.stand.g.visible));
}

test('o prédio aparece de imediato, mesmo com o status real pendente — agentes e GUI ficam de fora', async ({ page }) => {
  let release;
  const hold = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/status', async (route) => {
    await hold;
    await route.fulfill({ json: statusPayload({ Tech: 'queued' }) });
  });

  await page.goto('/');
  // A cena (prédio, mesas, salas) não depende de /api/status: já está
  // montada no carregamento do módulo, antes de qualquer fetch resolver.
  await expect.poll(() => page.evaluate(() => window.__office.scene.children.length)).toBeGreaterThan(50);
  await expect(page.locator('#loading')).toBeVisible();
  // Só os agentes e a GUI (painel do escritório, câmera, rodapé) ficam de
  // fora enquanto o indicador de carregamento está visível.
  expect(await agentsVisible(page)).toBe(false);
  await expect(page.locator('.office')).toBeHidden();
  await expect(page.locator('.cam')).toBeHidden();
  await expect(page.locator('.dock')).toBeHidden();

  release();
  await expect(page.locator('#loading')).toBeHidden();
  await expect.poll(() => agentsVisible(page)).toBe(true);
  await expect(page.locator('.office')).toBeVisible();
  await expect(page.locator('.cam')).toBeVisible();
  await expect(page.locator('.dock')).toBeVisible();
  // Posição final já aplicada direto (issue #42: 1ª resposta teleporta, sem
  // caminhada) — Tech aparece "Precisa de você" sem transição visível.
  await expect(page.getByRole('button', { name: /^Seguir Tech —/ })).toHaveAccessibleName(/Precisa de você/);
});

test('se o status real nunca chegar (bridge fora do ar), os agentes e a GUI aparecem mesmo assim', async ({ page }) => {
  await page.route('**/api/status', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('#loading')).toBeHidden();
  expect(await agentsVisible(page)).toBe(true);
  await expect(page.locator('.office')).toBeVisible();
  await expect(page.locator('.cam')).toBeVisible();
  await expect(page.locator('.dock')).toBeVisible();
});

test('em ?demo=1 o indicador de carregamento nunca aparece e os agentes/GUI já vêm visíveis (dados de exemplo já são a posição final)', async ({ page }) => {
  await page.goto('/?demo=1');
  await expect(page.locator('#loading')).toBeHidden();
  expect(await agentsVisible(page)).toBe(true);
  await expect(page.locator('.office')).toBeVisible();
  await expect(page.locator('.cam')).toBeVisible();
  await expect(page.locator('.dock')).toBeVisible();
});
