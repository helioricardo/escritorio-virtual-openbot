import { test, expect } from '@playwright/test';
import { mockStatus } from './fixtures/status.mjs';

test.describe('navegação livre na planta (desktop)', () => {
  test('arrastar com o mouse desloca a câmera e os marcadores acompanham', async ({ page }) => {
    await mockStatus(page);
    await page.goto('/');
    const marker = page.locator('.marker').first();
    const before = await marker.boundingBox();
    const box = await page.locator('#viewport').boundingBox();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 120, cy + 60, { steps: 6 });
    await page.mouse.up();
    const after = await marker.boundingBox();
    expect(after.x).toBeCloseTo(before.x + 120, 0);
    expect(after.y).toBeCloseTo(before.y + 60, 0);
  });

  test('arrastar além dos limites do piso satura em vez de deslocar sem fim', async ({ page }) => {
    await mockStatus(page);
    await page.goto('/');
    const box = await page.locator('#viewport').boundingBox();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 2000, cy, { steps: 5 });
    await page.waitForTimeout(50);
    const atLimit = await page.screenshot();
    await page.mouse.move(cx + 9000, cy, { steps: 5 });
    await page.waitForTimeout(50);
    const beyondLimit = await page.screenshot();
    await page.mouse.up();
    expect(Buffer.compare(atLimit, beyondLimit)).toBe(0);
  });

  test('roda do mouse aplica zoom dentro de limites que mantêm a planta legível', async ({ page }) => {
    await mockStatus(page);
    await page.goto('/');
    const marker = page.locator('.marker').first();
    const base = await marker.boundingBox();
    const box = await page.locator('#viewport').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -200);
    await page.waitForTimeout(50);
    const zoomedIn = await marker.boundingBox();
    expect(Math.hypot(zoomedIn.x - base.x, zoomedIn.y - base.y)).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) await page.mouse.wheel(0, -200);
    await page.waitForTimeout(50);
    const maxZoomIn = await page.screenshot();
    for (let i = 0; i < 2; i++) await page.mouse.wheel(0, -200);
    await page.waitForTimeout(50);
    const stillMaxZoomIn = await page.screenshot();
    expect(Buffer.compare(maxZoomIn, stillMaxZoomIn)).toBe(0);
    for (let i = 0; i < 200; i++) await page.mouse.wheel(0, 200);
    await page.waitForTimeout(50);
    const maxZoomOut = await page.screenshot();
    for (let i = 0; i < 2; i++) await page.mouse.wheel(0, 200);
    await page.waitForTimeout(50);
    const stillMaxZoomOut = await page.screenshot();
    expect(Buffer.compare(maxZoomOut, stillMaxZoomOut)).toBe(0);
    await expect(page.getByText('TECH TEAM')).toBeVisible();
  });

  test('setas do teclado movem a câmera quando a planta tem foco', async ({ page }) => {
    await mockStatus(page);
    await page.goto('/');
    const marker = page.locator('.marker').first();
    const before = await marker.boundingBox();
    await page.locator('#viewport').focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(50);
    const after = await marker.boundingBox();
    expect(after).not.toEqual(before);
  });

  test('alternar para os enquadramentos fixos restaura câmera e zoom padrão', async ({ page }) => {
    await mockStatus(page);
    await page.goto('/');
    const marker = page.locator('.marker').first();
    const base = await marker.boundingBox();
    const box = await page.locator('#viewport').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 200, box.y + box.height / 2 + 100, { steps: 5 });
    await page.mouse.up();
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(50);
    await page.getByRole('button', { name: 'Tech Team', exact: true }).click();
    await page.getByRole('button', { name: 'Planta completa', exact: true }).click();
    await page.waitForTimeout(50);
    const restored = await marker.boundingBox();
    expect(restored).toEqual(base);
  });

  test('marcador coletivo "Abrir lounge" tem indicação visível em repouso, sem precisar de hover', async ({ page }) => {
    await mockStatus(page);
    await page.goto('/');
    const lounge = page.getByRole('button', { name: 'Abrir lounge' });
    await expect(lounge).toBeVisible();
    const border = await lounge.evaluate((el) => getComputedStyle(el).borderWidth);
    expect(parseFloat(border)).toBeGreaterThan(0);
  });

  test('seleção de um agente continua funcionando após arrastar e aplicar zoom', async ({ page }) => {
    await mockStatus(page);
    await page.goto('/');
    const box = await page.locator('#viewport').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 40, { steps: 5 });
    await page.mouse.up();
    await page.mouse.wheel(0, -150);
    await page.waitForTimeout(50);
    await page.getByRole('button', { name: /^Bot, /, exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Bot');
  });
});
