import { test, expect } from '@playwright/test';
import { mockStatus } from './fixtures/status.mjs';

// Sem mock, /api/status bate no servidor real (openbot.db ao vivo): os
// status dos agentes mudam de verdade durante o teste, sem relação com o
// que cada caso aqui exercita (chat, rodapé, teclado), e quebram a asserção
// "nada muda" de forma imprevisível. Mockado, fica determinístico (issue #44).
test.beforeEach(async ({ page }) => { await mockStatus(page); });

test.describe('conversa (r3)', () => {
  test('(r3-a) clicar num agente sem conversa aberta abre a janela minimizada', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#p-chat')).toBeHidden();
    await page.getByRole('button', { name: /^Bot, Trabalhando\./ }).click();
    await expect(page.locator('#p-chat')).toBeVisible();
    await expect(page.locator('#p-chat')).toHaveClass(/is-min/);
    await expect(page.locator('#chat-name')).toHaveText('Bot');
  });

  test('(r3-b) expandir, digitar e clicar de novo no mesmo agente não muda nada', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /^Bot, Trabalhando\./ }).click();
    await page.getByRole('button', { name: 'Restaurar conversa' }).click();
    await page.locator('#chat-text').fill('Rascunho de teste');
    await page.getByRole('button', { name: /^Bot, Trabalhando\./ }).click();
    await expect(page.locator('#p-chat')).not.toHaveClass(/is-min/);
    await expect(page.locator('#chat-text')).toHaveValue('Rascunho de teste');
    await expect(page.locator('#chat-name')).toHaveText('Bot');
  });

  test('(r3-c) clicar em outro agente troca de agente e mantém o estado (expandida)', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /^Bot, Trabalhando\./ }).click();
    await page.getByRole('button', { name: 'Restaurar conversa' }).click();
    await page.locator('#chat-text').fill('Rascunho do Bot');
    await page.getByRole('button', { name: /^Tech, Trabalhando\./ }).click();
    await expect(page.locator('#chat-name')).toHaveText('Tech');
    await expect(page.locator('#p-chat')).not.toHaveClass(/is-min/); // mantém expandida
    await expect(page.locator('#chat-text')).toHaveValue(''); // rascunho é por conversa
  });

  test('envio real fica habilitado fora de ?demo=1 e sem aviso de mockup', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /^Bot, Trabalhando\./ }).click();
    await page.getByRole('button', { name: 'Restaurar conversa' }).click();
    await expect(page.getByRole('button', { name: 'Enviar' })).toBeEnabled();
    await expect(page.getByText('Mockup visual.')).toHaveCount(0);
  });

  test('Esc fecha a conversa', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /^Bot, Trabalhando\./ }).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#p-chat')).toBeHidden();
  });
});

test.describe('rodapé rolável (r3)', () => {
  test('(r3-d) setas ‹ › avançam e desativam nas pontas', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const prev = page.getByRole('button', { name: 'Agentes anteriores' });
    const next = page.getByRole('button', { name: 'Próximos agentes' });
    await expect(prev).toBeDisabled();
    await next.click();
    await page.waitForTimeout(200);
    await expect(prev).toBeEnabled();
  });

  test('(r3-d) a roda do mouse sobre os cartões rola na horizontal', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const cards = page.locator('#cards');
    const before = await cards.evaluate((el) => el.scrollLeft);
    await cards.hover();
    await page.mouse.wheel(0, 300);
    await expect.poll(() => cards.evaluate((el) => el.scrollLeft)).toBeGreaterThan(before);
  });
});

test.describe('demonstração só por parâmetro (r3-e)', () => {
  test('sem ?demo=1 nada se move e não há botão de simulação na interface', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: /simular/i })).toHaveCount(0);
    const before = await page.evaluate(() => window.__office.AGENTS.map((a) => a.status));
    await page.keyboard.press('d');
    await page.waitForTimeout(200);
    const after = await page.evaluate(() => window.__office.AGENTS.map((a) => a.status));
    expect(after).toEqual(before);
  });

  test('com ?demo=1 a tecla D adianta um passo da demonstração', async ({ page }) => {
    await page.goto('/?demo=1');
    const before = await page.evaluate(() => window.__office.AGENTS.map((a) => ({ status: a.status, walking: !!a.walk })));
    await page.keyboard.press('d');
    await expect.poll(() => page.evaluate(() => window.__office.AGENTS.map((a) => ({ status: a.status, walking: !!a.walk })))).not.toEqual(before);
    await expect(page.locator('#toast')).toHaveClass(/show/);
  });

  test('a tecla D é ignorada enquanto se digita na conversa', async ({ page }) => {
    // O modo demo também tem um setInterval(demoStep, 8000) independente da
    // tecla D. Sob carga de CPU este teste (navegação + 2 cliques + foco) pode
    // passar de 8 s de relógio real, e esse avanço natural muda os status "do
    // nada", imitando o próprio bug que o teste verifica (achado do QA, PR
    // #57). Congelar o relógio da página faz esse timer nunca disparar aqui,
    // isolando o teste de qualquer coisa que não seja a tecla pressionada.
    await page.clock.install();
    await page.clock.pauseAt(Date.now()); // install() por si só ainda deixa o tempo correr normal
    await page.goto('/?demo=1');
    await page.getByRole('button', { name: /^Bot, Trabalhando\./ }).click();
    await page.getByRole('button', { name: 'Restaurar conversa' }).click();
    const chatText = page.locator('#chat-text');
    // Abrir a conversa não foca o textarea sozinho; é preciso clicar e
    // confirmar o foco antes de digitar, senão a tecla pode cair fora do
    // textarea (e.target.closest('textarea') não casa) e disparar o passo.
    await chatText.click();
    await expect(chatText).toBeFocused();
    const before = await page.evaluate(() => window.__office.AGENTS.map((a) => a.status));
    await chatText.pressSequentially('d');
    await expect.poll(() => page.evaluate(() => window.__office.AGENTS.map((a) => a.status))).toEqual(before);
  });
});

test.describe('responsivo (celular 390×844)', () => {
  test('painel do escritório começa minimizado e conversa vira painel inferior', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('#p-office')).toHaveClass(/is-min/);
    await page.getByRole('button', { name: /^Bot,/ }).click();
    await page.getByRole('button', { name: 'Restaurar conversa' }).click();
    const box = await page.locator('#p-chat').boundingBox();
    expect(box.y + box.height).toBeGreaterThan(700); // encostado perto do rodapé, não no topo
  });

  test('a barra da câmera some quando a conversa está aberta e expandida', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('#p-cam')).toBeVisible();
    await page.getByRole('button', { name: /^Bot,/ }).click();
    await page.getByRole('button', { name: 'Restaurar conversa' }).click();
    await expect(page.locator('#p-cam')).toBeHidden();
  });
});
