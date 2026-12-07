import { test, expect } from '@playwright/test';
import { statusPayload } from './fixtures/status.mjs';

// Issue #67: a cena fica coberta por uma tela de carregamento até o 1º
// status (de exemplo ou real) ser definitivo — sem isso, os agentes
// apareceriam na posição de exemplo por alguns segundos e depois saltariam
// pra posição real, quando o primeiro /api/status responde.

test('mostra o carregamento até o status real chegar, só então revela a cena', async ({ page }) => {
  let release;
  const hold = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/status', async (route) => {
    await hold;
    await route.fulfill({ json: statusPayload({ Tech: 'queued' }) });
  });

  await page.goto('/');
  await expect(page.locator('#loading')).toBeVisible();

  release();
  await expect(page.locator('#loading')).toBeHidden();
  // Posição final já aplicada direto (issue #42: 1ª resposta teleporta, sem
  // caminhada) — Tech aparece "Precisa de você" sem transição visível.
  await expect(page.getByRole('button', { name: /^Seguir Tech —/ })).toHaveAccessibleName(/Precisa de você/);
});

test('se o status real nunca chegar (bridge fora do ar), a cena é revelada mesmo assim', async ({ page }) => {
  await page.route('**/api/status', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('#loading')).toBeHidden();
});

test('em ?demo=1 a tela de carregamento nunca aparece (dados de exemplo já são a posição final)', async ({ page }) => {
  await page.goto('/?demo=1');
  await expect(page.locator('#loading')).toBeHidden();
});
