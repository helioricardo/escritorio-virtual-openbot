import { test, expect } from '@playwright/test';
import { mockStatus } from './fixtures/status.mjs';

// Issue #68: abrir a conversa já rola pro final (sem exigir scroll manual);
// mensagens novas mantêm o scroll no final, a menos que o usuário tenha
// rolado pra cima de propósito (então uma resposta que chega não "puxa" ele
// de volta pro final).

const longHistory = Array.from({ length: 30 }, (_, i) => ({
  id: String(i + 1),
  role: i % 2 === 0 ? 'user' : 'assistant',
  text: `Mensagem número ${i + 1} do histórico, só pra ocupar espaço.`,
  createdAt: `2026-12-06T12:${String(i).padStart(2, '0')}:00Z`,
}));

const atBottom = (page) => page.locator('#chat-msgs').evaluate((m) => m.scrollHeight - m.scrollTop - m.clientHeight < 2);

test.describe('scroll da conversa (#68)', () => {
  test('abre o popup já rolado para a última mensagem, com histórico longo', async ({ page }) => {
    await mockStatus(page);
    await page.route('**/api/agents/agent-e2936f9f-b8ca-4be5-9da1-46de14e7ab7c/messages', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ agent: 'Dev', threadId: 't1', messages: longHistory }) }));

    await page.goto('/');
    await page.locator('#cards .card[title="Dev"]').click();
    await page.locator('#p-chat .min').click(); // restaura (estava minimizada)

    await expect(page.locator('#chat-msgs')).toContainText('Mensagem número 30');
    await expect.poll(() => atBottom(page)).toBe(true);
  });

  test('resposta a uma mensagem enviada mantém o scroll no final', async ({ page }) => {
    await mockStatus(page);
    await page.route('**/api/agents/agent-e2936f9f-b8ca-4be5-9da1-46de14e7ab7c/messages', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ agent: 'Dev', threadId: 't1', messages: longHistory }) });
        return;
      }
      await route.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify({ deliveryId: 'd1', status: 'queued', agent: 'Dev' }) });
    });
    await page.route('**/api/agents/agent-e2936f9f-b8ca-4be5-9da1-46de14e7ab7c/deliveries/d1', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ deliveryId: 'd1', status: 'completed', answer: 'Resposta nova.', error: null }) }));

    await page.goto('/');
    await page.locator('#cards .card[title="Dev"]').click();
    await page.locator('#p-chat .min').click();
    await expect.poll(() => atBottom(page)).toBe(true);

    await page.locator('#chat-text').fill('Oi, Dev');
    await page.locator('#chat-send').click();
    await expect(page.locator('#chat-msgs')).toContainText('Resposta nova.');
    await expect.poll(() => atBottom(page)).toBe(true);
  });

  test('não força o scroll para o final se o usuário rolou pra cima de propósito', async ({ page }) => {
    await mockStatus(page);
    await page.route('**/api/agents/agent-e2936f9f-b8ca-4be5-9da1-46de14e7ab7c/messages', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ agent: 'Dev', threadId: 't1', messages: longHistory }) });
        return;
      }
      await route.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify({ deliveryId: 'd2', status: 'queued', agent: 'Dev' }) });
    });
    let release;
    const hold = new Promise((resolve) => { release = resolve; });
    await page.route('**/api/agents/agent-e2936f9f-b8ca-4be5-9da1-46de14e7ab7c/deliveries/d2', async (route) => {
      await hold;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ deliveryId: 'd2', status: 'completed', answer: 'Resposta que não deve puxar o scroll.', error: null }) });
    });

    await page.goto('/');
    await page.locator('#cards .card[title="Dev"]').click();
    await page.locator('#p-chat .min').click();
    await expect.poll(() => atBottom(page)).toBe(true);

    await page.locator('#chat-text').fill('Pergunta');
    await page.locator('#chat-send').click();
    await expect(page.locator('#chat-msgs')).toContainText('Pergunta');

    // Rola pra cima de propósito enquanto a resposta ainda não chegou.
    await page.locator('#chat-msgs').evaluate((m) => { m.scrollTop = 0; m.dispatchEvent(new Event('scroll')); });
    await expect.poll(() => atBottom(page)).toBe(false);

    release();
    await expect(page.locator('#chat-msgs')).toContainText('Resposta que não deve puxar o scroll.');
    expect(await atBottom(page)).toBe(false); // continua onde o usuário deixou, não pulou pro final

    // Rolar de volta pro final retoma o acompanhamento de novas mensagens.
    await page.locator('#chat-msgs').evaluate((m) => { m.scrollTop = m.scrollHeight; m.dispatchEvent(new Event('scroll')); });
    await expect.poll(() => atBottom(page)).toBe(true);
  });
});
