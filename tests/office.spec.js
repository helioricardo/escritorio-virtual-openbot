import { test, expect } from '@playwright/test';

const ROOM_NAMES = ['Sala do Hélio', 'Sala do Bot', 'Lounge', 'Tech Team', 'Áreas', 'Coworking'];
const AGENT_NAMES = ['Bot', 'Tech', 'Design', 'Dev', 'QA', 'DevOps', 'Financeiro', 'Curador Digital', 'Domus', 'WhatsApp Orchestrator'];

test('apresenta as 6 salas e os 10 agentes com nome e status sempre visíveis', async ({ page }) => {
  await page.goto('/');
  for (const name of ROOM_NAMES) await expect(page.getByRole('button', { name: new RegExp(`^${name} `) })).toBeVisible();
  const cards = page.locator('#cards .card');
  await expect(cards).toHaveCount(AGENT_NAMES.length);
  for (const name of AGENT_NAMES) await expect(page.locator('#cards .card b').filter({ hasText: new RegExp(`^${name}$`) })).toBeVisible();
  // Rótulo de nome sobre a cabeça: sempre visível, um por agente.
  await expect(page.locator('#labels .tag .pill span').filter({ hasText: /./ })).toHaveCount(AGENT_NAMES.length);
});

test('contadores e filtros refletem os status de exemplo', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#c-working')).toHaveText('6');
  await expect(page.locator('#c-waiting')).toHaveText('2');
  await expect(page.locator('#c-idle')).toHaveText('2');
  await page.locator('.filters button[data-filter=working]').click();
  await expect(page.locator('.filters button[aria-pressed=true]')).toHaveText(/Trabalhando/);
  await expect(page.locator('#cards .card:not(.dim)')).toHaveCount(6);
});

test('(r2-a) arrastar com o botão esquerdo move a câmera sem girar', async ({ page }) => {
  await page.goto('/');
  const before = await page.evaluate(() => window.__office.camera.position.clone());
  const box = await page.locator('#stage').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 40, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  const after = await page.evaluate(() => window.__office.camera.position.clone());
  expect(after).not.toEqual(before);
  // Isometria fixa: a elevação (componente y da direção câmera->alvo) não muda ao
  // arrastar (só pan, nunca giro ou inclinação).
  const tilt = await page.evaluate(() => {
    const { camera, controls } = window.__office;
    return camera.position.clone().sub(controls.target).normalize().y;
  });
  expect(tilt).toBeCloseTo(0.5774, 2);
});

test('(r2-b) os botões ⟲ ⟳ giram 90° mantendo a inclinação isométrica', async ({ page }) => {
  await page.goto('/');
  // A inclinação isométrica fixa é a componente y da direção câmera->alvo normalizada
  // (~0.5774 = 1/√3); girar (azimute) só muda x/z dessa direção, nunca a elevação.
  const tilt = () => page.evaluate(() => {
    const { camera, controls } = window.__office;
    return camera.position.clone().sub(controls.target).normalize().y;
  });
  const before = await tilt();
  await page.getByRole('button', { name: 'Girar para a direita' }).click();
  await page.waitForFunction(() => !window.__office.tw);
  const after = await tilt();
  expect(after).toBeCloseTo(before, 2);
});

test('(r2-c) clicar no cabeçalho da sala no painel aproxima a sala', async ({ page }) => {
  await page.goto('/');
  const zoomBefore = await page.evaluate(() => window.__office.camera.zoom);
  await page.getByRole('button', { name: /^Sala do Hélio /, exact: false }).click();
  await page.waitForTimeout(700);
  const zoomAfter = await page.evaluate(() => window.__office.camera.zoom);
  expect(zoomAfter).not.toBe(zoomBefore);
});

test('(r2-e) alterna entre 3D e 2D', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: '3D' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '2D' }).click();
  await expect(page.getByRole('button', { name: '2D' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: '3D' })).toHaveAttribute('aria-pressed', 'false');
});

test('vaga livre aparece como mesa/cadeira vazia (mesas livres contadas por sala)', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: /^Áreas /, exact: false })).toContainText('5 mesas livres');
});

test('monitor animado respeita prefers-reduced-motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const animation = await page.locator('#cards .card .bar i').first().evaluate((el) => getComputedStyle(el).animationName);
  expect(animation).toBe('none');
});

test('painéis flutuantes minimizam e restauram', async ({ page }) => {
  await page.goto('/');
  const office = page.locator('#p-office');
  await expect(office).not.toHaveClass(/is-min/);
  await page.getByRole('button', { name: 'Minimizar painel do escritório' }).click();
  await expect(office).toHaveClass(/is-min/);
  await page.getByRole('button', { name: 'Restaurar painel do escritório' }).click();
  await expect(office).not.toHaveClass(/is-min/);
});
