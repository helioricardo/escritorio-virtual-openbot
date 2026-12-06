import { test, expect, devices } from '@playwright/test';
import { mockStatus } from './fixtures/status.mjs';

// Issue #53: clicar num agente na cena marca ele e a câmera passa a seguir
// sua posição continuamente (inclusive durante a.walk), com o mesmo nível de
// zoom de focusRoom(). Zoom manual ajusta a distância sem perder o alvo;
// qualquer outra interação de câmera, trocar de agente, clicar no vazio/sala
// ou Esc desconecta o seguimento.
// Issue #65: a seleção na cena e a seleção no rodapé (popup + destaque do
// card) foram unificadas — clicar num agente em qualquer das duas
// superfícies abre/atualiza o popup, destaca o card dele no rodapé e liga o
// seguimento de câmera (parado ou andando). Um só Esc desfaz as duas.

const pill = (page, name) => page.getByRole('button', { name: new RegExp(`^Seguir ${name} —`) });
const card = (page, name) => page.locator('#cards .card', { has: page.locator('b', { hasText: new RegExp(`^${name}$`) }) });
const followed = (page) => page.evaluate(() => window.__office.followedAgent?.name ?? null);
const stage = (page) => page.locator('#stage').boundingBox();
const zoom = (page) => page.evaluate(() => window.__office.camera.zoom);

test.beforeEach(async ({ page }) => {
  await mockStatus(page);
});

test('clicar no agente na cena marca o seguimento; clicar de novo desmarca', async ({ page }) => {
  await page.goto('/');
  expect(await followed(page)).toBeNull();
  await pill(page, 'Dev').click();
  await expect.poll(() => followed(page)).toBe('Dev');
  await expect(pill(page, 'Dev')).toHaveAttribute('aria-pressed', 'true');
  await pill(page, 'Dev').click();
  await expect.poll(() => followed(page)).toBeNull();
  await expect(pill(page, 'Dev')).toHaveAttribute('aria-pressed', 'false');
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

test('Esc desmarca o seguimento e fecha o popup aberto junto pela cena', async ({ page }) => {
  await page.goto('/');
  await pill(page, 'Dev').click();
  await expect.poll(() => followed(page)).toBe('Dev');
  await expect(page.locator('#p-chat')).toBeVisible(); // issue #65: a seleção na cena também abre o popup
  await page.keyboard.press('Escape');
  await expect.poll(() => followed(page)).toBeNull();
  await expect(page.locator('#p-chat')).toBeHidden();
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

test('Visão geral cancela o seguimento', async ({ page }) => {
  await page.goto('/');
  await pill(page, 'Dev').click();
  await expect.poll(() => followed(page)).toBe('Dev');
  await page.getByRole('button', { name: /Visão geral/ }).click();
  expect(await followed(page)).toBeNull();
});

test('clicar no agente na cena também abre o popup e destaca o card dele no rodapé', async ({ page }) => {
  await page.goto('/');
  await pill(page, 'Dev').click();
  await expect.poll(() => followed(page)).toBe('Dev');
  await expect(page.locator('#chat-name')).toHaveText('Dev');
  await expect(card(page, 'Dev')).toHaveAttribute('aria-current', 'true');
});

test('clicar no card do rodapé também inicia o seguimento de câmera', async ({ page }) => {
  await page.goto('/');
  expect(await followed(page)).toBeNull();
  await card(page, 'Tech').click();
  await expect(page.locator('#chat-name')).toHaveText('Tech');
  await expect.poll(() => followed(page)).toBe('Tech'); // issue #65: não só quando o agente está andando
  await expect(pill(page, 'Tech')).toHaveAttribute('aria-pressed', 'true');
});

test('clicar no card do rodapé inicia o seguimento mesmo com o agente andando', async ({ page }) => {
  test.setTimeout(30000);
  await page.goto('/');
  await page.evaluate(() => {
    const { AGENTS, moveTo } = window.__office;
    const a = AGENTS.find((x) => x.name === 'Dev');
    moveTo(a, 'waiting', 'Aguardando sua aprovação'); // sai andando pra outra sala
  });
  await expect.poll(() => page.evaluate(() => !!window.__office.AGENTS.find((x) => x.name === 'Dev').walk)).toBe(true);
  await card(page, 'Dev').click();
  await expect.poll(() => followed(page)).toBe('Dev');
  await expect(page.locator('#chat-name')).toHaveText('Dev');
});

test('selecionar outro agente pelo card do rodapé troca o seguimento e o destaque, mantendo só uma seleção', async ({ page }) => {
  await page.goto('/');
  await pill(page, 'Dev').click();
  await expect.poll(() => followed(page)).toBe('Dev');
  await expect(card(page, 'Dev')).toHaveAttribute('aria-current', 'true');
  await card(page, 'Tech').click();
  await expect.poll(() => followed(page)).toBe('Tech');
  await expect(page.locator('#chat-name')).toHaveText('Tech');
  await expect(card(page, 'Tech')).toHaveAttribute('aria-current', 'true');
  await expect(card(page, 'Dev')).not.toHaveAttribute('aria-current', 'true');
  await expect(pill(page, 'Dev')).toHaveAttribute('aria-pressed', 'false');
});

test.describe('toque em telefone', () => {
  test.describe.configure({ timeout: 60000 });
  const { viewport, isMobile, hasTouch } = devices['Pixel 7'];
  test.use({ viewport, isMobile, hasTouch });

  async function moveTwoFingers(page, left, right) {
    const center = await page.evaluate(({ left, right }) => {
      const canvas = document.querySelector('#stage canvas');
      const x = Math.round(innerWidth / 2);
      // Chromium pode direcionar um toque perto de um botão para esse botão.
      for (let y = Math.round(innerHeight * 0.65); y > innerHeight * 0.2; y -= 24) {
        const clear = [-20, 20, left, right].every((dx) => [-30, 0, 30].every((marginX) =>
          [-30, 0, 30].every((marginY) => document.elementFromPoint(x + dx + marginX, y + marginY) === canvas)));
        if (clear) return { x, y };
      }
      return null;
    }, { left, right });
    expect(center, 'os dois dedos devem tocar a cena, fora de rótulos e painéis').not.toBeNull();
    const { x, y } = center;
    const touchPoints = (a, b) => [{ x: x + a, y, id: 1 }, { x: x + b, y, id: 2 }];
    const session = await page.context().newCDPSession(page);
    try {
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touchPoints(-20, 20) });
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touchPoints(left, right) });
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally {
      await session.detach();
    }
  }

  test('a pinça ajusta o zoom sem desmarcar o agente', async ({ page }) => {
    await page.goto('/');
    await pill(page, 'Dev').tap();
    await expect.poll(() => followed(page)).toBe('Dev');
    await page.waitForFunction(() => !window.__office.tw);
    const before = await zoom(page);
    await moveTwoFingers(page, -65, 65);
    await expect.poll(() => zoom(page)).toBeGreaterThan(before);
    expect(await followed(page)).toBe('Dev');
  });

  test('deslizar com dois dedos desmarca o agente', async ({ page }) => {
    await page.goto('/');
    await pill(page, 'Dev').tap();
    await expect.poll(() => followed(page)).toBe('Dev');
    await page.waitForFunction(() => !window.__office.tw);
    await moveTwoFingers(page, 25, 65);
    expect(await followed(page)).toBeNull();
  });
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
  await expect.poll(() => zoom(page)).toBeGreaterThan(zoomBefore);
  expect(await followed(page)).toBe('Dev'); // continua seguindo
});

test('a câmera acompanha o agente durante a caminhada entre salas', async ({ page }) => {
  await page.goto('/');
  await pill(page, 'Dev').click();
  await page.waitForFunction(() => !window.__office.tw);
  const sample = () => page.evaluate(() => {
    const a = window.__office.AGENTS.find((x) => x.name === 'Dev');
    return { pos: (a.walk ? a.stand.g : a.sit.g).position.clone(), target: window.__office.controls.target.clone() };
  });
  // Delta entre o alvo da câmera e a posição do agente no início do
  // seguimento — deve se manter constante enquanto ele caminha (o
  // enquadramento/zoom não é recalculado quadro a quadro, só deslocado).
  const { target: targetBefore, pos: posBefore } = await sample();
  const offsetX = targetBefore.x - posBefore.x, offsetZ = targetBefore.z - posBefore.z;
  await page.evaluate(() => {
    const { AGENTS, moveTo } = window.__office;
    const a = AGENTS.find((x) => x.name === 'Dev');
    moveTo(a, 'waiting', 'Aguardando sua aprovação'); // sai andando pra outra sala
  });
  await expect(async () => {
    const { target: targetAfter, pos: posAfter } = await sample();
    expect(Math.hypot(posAfter.x - posBefore.x, posAfter.z - posBefore.z)).toBeGreaterThan(1);
    expect(targetAfter.x - posAfter.x).toBeCloseTo(offsetX, 1);
    expect(targetAfter.z - posAfter.z).toBeCloseTo(offsetZ, 1);
  }).toPass({ timeout: 10000 });
});
