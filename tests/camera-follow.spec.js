import { test, expect } from '@playwright/test';

// Issue #53: clicar num agente na cena marca ele e a câmera passa a seguir
// sua posição continuamente (inclusive durante a.walk), com o mesmo nível de
// zoom de focusRoom(). Zoom manual ajusta a distância sem perder o alvo;
// qualquer outra interação de câmera, trocar de agente, clicar no vazio/sala
// ou Esc desconecta o seguimento. Independente do popup de chat.

const pill = (page, name) => page.getByRole('button', { name: new RegExp(`^Abrir conversa com ${name} —`) });
const followed = (page) => page.evaluate(() => window.__office.followedAgent?.name ?? null);
const stage = (page) => page.locator('#stage').boundingBox();

test('clicar no agente na cena marca o seguimento; clicar de novo desmarca', async ({ page }) => {
  await page.goto('/');
  expect(await followed(page)).toBeNull();
  await pill(page, 'Dev').click();
  await expect.poll(() => followed(page)).toBe('Dev');
  await pill(page, 'Dev').click();
  await expect.poll(() => followed(page)).toBeNull();
});

test('clicar em outro agente troca o seguimento', async ({ page }) => {
  await page.goto('/');
  await pill(page, 'Dev').click();
  await expect.poll(() => followed(page)).toBe('Dev');
  await pill(page, 'Tech').click();
  await expect.poll(() => followed(page)).toBe('Tech');
});

test('clicar numa sala desmarca o seguimento', async ({ page }) => {
  await page.goto('/');
  await pill(page, 'Dev').click();
  await expect.poll(() => followed(page)).toBe('Dev');
  await page.getByRole('button', { name: /^Tech Team /, exact: false }).click();
  await expect.poll(() => followed(page)).toBeNull();
});

test('clicar no vazio da cena desmarca o seguimento', async ({ page }) => {
  await page.goto('/');
  await pill(page, 'Dev').click();
  await expect.poll(() => followed(page)).toBe('Dev');
  const box = await stage(page);
  // Canto da cena, longe de qualquer agente/sala/rótulo.
  await page.mouse.click(box.x + 6, box.y + 6);
  await expect.poll(() => followed(page)).toBeNull();
});

test('Esc desmarca o seguimento, mesmo sem o popup de chat aberto', async ({ page }) => {
  await page.goto('/');
  await pill(page, 'Dev').click();
  await expect.poll(() => followed(page)).toBe('Dev');
  await page.locator('#chat-close').click(); // fecha o popup, seguimento continua (independente)
  await expect.poll(() => followed(page)).toBe('Dev');
  await page.keyboard.press('Escape');
  await expect.poll(() => followed(page)).toBeNull();
});

test('arrastar a câmera (pan) desmarca o seguimento', async ({ page }) => {
  await page.goto('/');
  await pill(page, 'Dev').click();
  await expect.poll(() => followed(page)).toBe('Dev');
  const box = await stage(page);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 40, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => followed(page)).toBeNull();
});

test('o botão de girar desmarca o seguimento', async ({ page }) => {
  await page.goto('/');
  await pill(page, 'Dev').click();
  await expect.poll(() => followed(page)).toBe('Dev');
  await page.getByRole('button', { name: 'Girar para a direita' }).click();
  await expect.poll(() => followed(page)).toBeNull();
});

test('abrir/fechar o popup de chat é independente do seguimento', async ({ page }) => {
  await page.goto('/');
  // Abre o popup de outro agente sem acionar o seguimento daquele agente pelo
  // card do rodapé (a seleção de seguimento é só na cena, não no rodapé).
  await page.locator('#cards .card', { has: page.locator('b', { hasText: /^Tech$/ }) }).click();
  await expect(page.locator('#chat-name')).toHaveText('Tech');
  expect(await followed(page)).toBeNull();
});

test('enquadramento inicial do seguimento usa o mesmo nível de zoom de uma sala', async ({ page }) => {
  await page.goto('/');
  // Dev é da Tech Team: compara o zoom do seguimento com o de focusRoom('tech').
  await pill(page, 'Dev').click();
  await page.waitForFunction(() => !window.__office.tw);
  const followZoom = await page.evaluate(() => window.__office.camera.zoom);
  await page.evaluate(() => window.__office.focusRoom('tech', 0));
  const roomZoom = await page.evaluate(() => window.__office.camera.zoom);
  expect(followZoom).toBeCloseTo(roomZoom, 1);
});

test('zoom manual durante o seguimento não perde o alvo', async ({ page }) => {
  await page.goto('/');
  await pill(page, 'Dev').click();
  await page.waitForFunction(() => !window.__office.tw);
  const zoomBefore = await page.evaluate(() => window.__office.camera.zoom);
  const box = await stage(page);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -200); // roda pra aproximar
  await page.waitForTimeout(150);
  const zoomAfter = await page.evaluate(() => window.__office.camera.zoom);
  expect(zoomAfter).not.toBe(zoomBefore);
  expect(await followed(page)).toBe('Dev'); // continua seguindo
});

test('a câmera acompanha o agente durante a caminhada entre salas', async ({ page }) => {
  await page.goto('/');
  await pill(page, 'Dev').click();
  await page.waitForFunction(() => !window.__office.tw);
  const devPos = () => page.evaluate(() => {
    const a = window.__office.AGENTS.find((x) => x.name === 'Dev');
    return (a.walk ? a.stand.g : a.sit.g).position.clone();
  });
  const target = () => page.evaluate(() => window.__office.controls.target.clone());
  // Delta entre o alvo da câmera e a posição do agente no início do
  // seguimento — deve se manter constante enquanto ele caminha (o
  // enquadramento/zoom não é recalculado quadro a quadro, só deslocado).
  const [targetBefore, posBefore] = [await target(), await devPos()];
  const offsetX = targetBefore.x - posBefore.x, offsetZ = targetBefore.z - posBefore.z;
  await page.evaluate(() => {
    const { AGENTS, moveTo } = window.__office;
    const a = AGENTS.find((x) => x.name === 'Dev');
    moveTo(a, 'waiting', 'Aguardando sua aprovação'); // sai andando pra outra sala
  });
  await page.waitForTimeout(1200); // o loop de animação avança a caminhada e o seguimento a cada quadro
  const [targetAfter, posAfter] = [await target(), await devPos()];
  // Sala do Hélio e Tech Team têm X parecido (ficam lado a lado na mesma
  // fileira); o que muda de fato ao trocar de sala é o Z. Confirma que o
  // agente andou de verdade pela distância total, não por um eixo fixo.
  expect(Math.hypot(posAfter.x - posBefore.x, posAfter.z - posBefore.z)).toBeGreaterThan(1);
  expect(targetAfter.x - posAfter.x).toBeCloseTo(offsetX, 1);
  expect(targetAfter.z - posAfter.z).toBeCloseTo(offsetZ, 1);
});
