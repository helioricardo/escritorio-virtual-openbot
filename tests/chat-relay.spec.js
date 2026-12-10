import { test, expect } from '@playwright/test';
import { mockStatus } from './fixtures/status.mjs';

test.describe('janela de conversa (#p-chat) conectada ao relay', () => {
  test('fora de ?demo=1 carrega histórico real ao abrir a conversa', async ({ page }) => {
    await mockStatus(page);
    await page.route('**/api/agents/*/messages', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          agent: 'Dev',
          threadId: 'openbot-thread-agent-dev',
          messages: [
            { id: '1', role: 'user', text: 'Como está o PR?', createdAt: '2026-12-06T12:00:00Z' },
            { id: '2', role: 'assistant', text: 'Testes verdes por aqui.', createdAt: '2026-12-06T12:01:00Z' },
          ],
        }),
      }),
    );

    await page.goto('/');
    await page.locator('#cards .card[title="Dev"]').click();
    await page.locator('#p-chat .min').click();

    await expect(page.locator('#chat-msgs')).toContainText('Como está o PR?');
    await expect(page.locator('#chat-msgs')).toContainText('Testes verdes por aqui.');
    await expect(page.locator('#chat-send')).toBeEnabled();
  });

  test('envia mensagem, acompanha queued -> running -> completed e exibe resposta', async ({ page }) => {
    await mockStatus(page);
    let completed = false;
    const postedBodies = [];
    let releaseSend;
    let releaseRunning;
    const holdRunning = new Promise((resolve) => { releaseRunning = resolve; });
    const holdSend = new Promise((resolve) => { releaseSend = resolve; });
    const history = [{ id: '1', role: 'assistant', text: 'Pronto para ajudar.', createdAt: '2026-12-06T12:00:00Z' }];

    await page.route('**/api/agents/agent-e2936f9f-b8ca-4be5-9da1-46de14e7ab7c/messages', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ agent: 'Dev', threadId: 't1', messages: history }),
        });
        return;
      }
      postedBodies.push(route.request().postDataJSON());
      await holdSend;
      await route.fulfill({
        status: 202,
        contentType: 'application/json',
        body: JSON.stringify({ deliveryId: 'deliv-99', status: 'queued', agent: 'Dev' }),
      });
    });

    await page.route('**/api/agents/agent-e2936f9f-b8ca-4be5-9da1-46de14e7ab7c/deliveries/deliv-99', async (route) => {
      if (!completed) {
        await holdRunning;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ deliveryId: 'deliv-99', status: 'running', answer: null, error: null }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ deliveryId: 'deliv-99', status: 'completed', answer: 'Resposta real do Dev!', error: null }),
      });
    });

    await page.goto('/');
    await page.locator('#cards .card[title="Dev"]').click();
    await page.locator('#p-chat .min').click();
    await expect(page.locator('#chat-msgs')).toContainText('Pronto para ajudar.');

    await page.locator('#chat-text').fill('Rode os testes');
    await page.locator('#chat-send').click();

    try {
      await expect.poll(() => postedBodies).toEqual([{ text: 'Rode os testes' }]);
      const draft = await page.locator('#chat-text').evaluate((input) => {
        input.value = 'Segundo envio';
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        return input.value;
      });
      expect(draft).toBe('Segundo envio');
    } finally {
      releaseSend();
    }
    await expect(page.locator('#chat-msgs')).toContainText('Rode os testes');
    try {
      await expect(page.locator('#chat-msgs')).toContainText('Mensagem na fila');
    } finally {
      releaseRunning();
    }
    await expect(page.locator('#chat-msgs .pending')).toContainText('Dev está respondendo');
    expect(postedBodies).toHaveLength(1);

    history.push(
      { id: '2', role: 'user', text: 'Rode os testes', createdAt: '2026-12-06T12:01:00Z', deliveryId: 'deliv-99', turnId: 'turn-1' },
      { id: '3', role: 'assistant', text: 'Resposta real do Dev!', createdAt: '2026-12-06T12:02:00Z', turnId: 'turn-1' },
    );
    await page.locator('#chat-close').click();
    await page.locator('#cards .card[title="Dev"]').click();
    await page.locator('#p-chat .min').click();
    const answer = page.locator('#chat-msgs .msg').filter({ hasText: 'Resposta real do Dev!' });
    await expect(answer).toHaveCount(1);
    await expect(page.locator('#chat-send')).toBeDisabled();
    completed = true;
    await expect(page.locator('#chat-send')).toBeEnabled();
    await expect(page.locator('#chat-msgs .pending')).toHaveCount(0);
    await expect(page.locator('#chat-msgs .msg').filter({ hasText: 'Rode os testes' })).toHaveCount(1);
    await expect(answer).toHaveCount(1);
    const announcement = page.locator('#chat-announcement');
    await expect(announcement).toHaveAttribute('role', 'status');
    await expect(announcement).toHaveText('Resposta de Dev: Resposta real do Dev!');
  });

  test('exibe erro amigável quando o envio falha no servidor', async ({ page }) => {
    await mockStatus(page);
    await page.route('**/api/agents/agent-e2936f9f-b8ca-4be5-9da1-46de14e7ab7c/messages', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ agent: 'Dev', threadId: 't1', messages: [] }),
        });
        return;
      }
      await route.fulfill({
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Relay de mensagens indisponível.' }),
      });
    });

    await page.goto('/');
    await page.locator('#cards .card[title="Dev"]').click();
    await page.locator('#p-chat .min').click();

    await page.locator('#chat-text').fill('Oi');
    await page.locator('#chat-send').click();

    await expect(page.locator('#chat-msgs .msg.error')).toContainText('Relay de mensagens indisponível.');
    await expect(page.locator('#chat-announcement')).toHaveText('Relay de mensagens indisponível.');
    await expect(page.locator('#chat-send')).toBeEnabled();
  });

  test('em ?demo=1 mantém dados de exemplo e não chama API de mensagens', async ({ page }) => {
    let apiCalled = false;
    await page.route('**/api/agents/**', (route) => {
      apiCalled = true;
      route.abort();
    });

    await page.goto('/?demo=1');
    await page.locator('#cards .card[title="Dev"]').click();
    await page.locator('#p-chat .min').click();

    await expect(page.locator('#chat-msgs')).toContainText('Este histórico é só um exemplo visual da conversa.');
    await expect(page.locator('#chat-send')).toBeDisabled();
    expect(apiCalled).toBe(false);
  });
});
