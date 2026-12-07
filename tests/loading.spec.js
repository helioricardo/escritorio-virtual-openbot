import { test, expect } from '@playwright/test';
import { statusPayload } from './fixtures/status.mjs';

// Issue #67 (revisão de Hélio): o prédio (cena 3D) aparece de imediato, sem
// esperar nada — só os agentes (posição/avatares) ficam ocultos até o 1º
// /api/status responder ou falhar, com um indicador de carregamento visível
// por cima enquanto isso. Sem isso, os agentes apareceriam na posição de
// exemplo por alguns segundos e depois saltariam pra posição real.

function agentsVisible(page) {
  return page.evaluate(() => window.__office.AGENTS.some((a) => a.sit.g.visible || a.stand.g.visible));
}

test('o prédio aparece de imediato, mesmo com o status real pendente', async ({ page }) => {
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
  // Só os agentes ficam de fora enquanto o indicador de carregamento está visível.
  expect(await agentsVisible(page)).toBe(false);

  release();
  await expect(page.locator('#loading')).toBeHidden();
  await expect.poll(() => agentsVisible(page)).toBe(true);
  // Posição final já aplicada direto (issue #42: 1ª resposta teleporta, sem
  // caminhada) — Tech aparece "Precisa de você" sem transição visível.
  await expect(page.getByRole('button', { name: /^Seguir Tech —/ })).toHaveAccessibleName(/Precisa de você/);
});

test('se o status real nunca chegar (bridge fora do ar), os agentes aparecem mesmo assim', async ({ page }) => {
  await page.route('**/api/status', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('#loading')).toBeHidden();
  expect(await agentsVisible(page)).toBe(true);
});

test('em ?demo=1 o indicador de carregamento nunca aparece e os agentes já vêm visíveis (dados de exemplo já são a posição final)', async ({ page }) => {
  await page.goto('/?demo=1');
  await expect(page.locator('#loading')).toBeHidden();
  expect(await agentsVisible(page)).toBe(true);
});
