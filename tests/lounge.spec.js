import { test, expect } from '@playwright/test';
import { mockStatus } from './fixtures/status.mjs';

const names = ['Bot', 'Tech', 'Design', 'Dev', 'QA', 'DevOps', 'Financeiro', 'WhatsApp Orchestrator', 'Domus', 'Curador Digital'];

for (const device of [
  { name: 'desktop', viewport: { width: 1440, height: 900 }, hasTouch: false, deviceScaleFactor: 1 },
  { name: 'celular', viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 3 },
  { name: 'celular estreito', viewport: { width: 320, height: 700 }, hasTouch: true, deviceScaleFactor: 3 },
]) {
  test(`lounge em repouso permite selecionar cada pessoa por ${device.name}`, async ({ browser }) => {
    const page = await browser.newPage(device);
    await page.clock.install();
    await mockStatus(page);
    await page.goto('/?simulate=1');
    for (const ms of [4000, 4000, 12000, 12000, 4000, 2200]) await page.clock.fastForward(ms);
    await expect(page.getByText('Repouso no lounge')).toBeVisible();
    const lounge = page.getByRole('button', { name: 'Abrir lounge' });
    if (device.hasTouch) await lounge.tap({ timeout: 3000 }); else await lounge.click({ timeout: 3000 });
    const viewport = await page.locator('#viewport').boundingBox();
    const boxes = [];
    for (const name of names) {
      const target = page.getByRole('button', { name: new RegExp(`^${name}, .*Repouso$`) });
      const bounds = await target.boundingBox();
      expect(bounds, name).not.toBeNull();
      expect(bounds.width, name).toBeGreaterThanOrEqual(44);
      expect(bounds.height, name).toBeGreaterThanOrEqual(44);
      expect(bounds.x, name).toBeGreaterThanOrEqual(viewport.x);
      expect(bounds.y, name).toBeGreaterThanOrEqual(viewport.y);
      expect(bounds.x + bounds.width, name).toBeLessThanOrEqual(viewport.x + viewport.width);
      expect(bounds.y + bounds.height, name).toBeLessThanOrEqual(viewport.y + viewport.height);
      for (const previous of boxes) {
        const intersects = bounds.x < previous.x + previous.width + 8 && previous.x < bounds.x + bounds.width + 8 && bounds.y < previous.y + previous.height + 8 && previous.y < bounds.y + bounds.height + 8;
        expect(intersects, `${name}: alvos devem manter 8 px de distância`).toBe(false);
      }
      boxes.push(bounds);
      // Coordinates exercise browser hit testing, including near each corner.
      for (const [dx, dy] of [[.5, .5], [.05, .05], [.95, .05], [.05, .95], [.95, .95]]) {
        const x = bounds.x + bounds.width * dx, y = bounds.y + bounds.height * dy;
        if (device.hasTouch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
        await expect(page.getByRole('status').locator('strong')).toHaveText(name);
      }
    }
    await page.close();
  });
}

test('alvo coletivo fica disponível na planta e não cobre pessoas', async ({ browser }) => {
  for (const viewport of [{width:1440,height:900},{width:390,height:844},{width:320,height:700}]) {
    const page=await browser.newPage({viewport});
    await mockStatus(page);
    await page.goto('/');
    const lounge=page.getByRole('button',{name:'Abrir lounge'});
    const a=await lounge.boundingBox();
    expect(a).not.toBeNull();
    const people=page.locator('.marker:not(.room-marker):not(.lounge-marker):visible');
    for(const b of await people.evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})))
      expect(a.x < b.x+b.width && b.x < a.x+a.width && a.y < b.y+b.height && b.y < a.y+a.height).toBe(false);
    await lounge.click();
    await page.getByRole('button',{name:'Planta completa'}).click();
    await expect(lounge).toBeVisible();
    await page.close();
  }
});
