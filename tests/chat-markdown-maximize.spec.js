import { test, expect } from '@playwright/test';
import { mockStatus } from './fixtures/status.mjs';

test.describe('Markdown nas mensagens e maximizar a conversa (#64)', () => {
  test('renderiza negrito, itálico, link, lista e quebra de linha', async ({ page }) => {
    await mockStatus(page);
    await page.route('**/api/agents/*/messages', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          agent: 'Dev',
          threadId: 't1',
          messages: [
            {
              id: '1',
              role: 'assistant',
              text: '**PR aberto**\n\n_Resumo:_\n\n- build ok\n- testes ok\n\nVeja [a PR](https://github.com/helioricardo/escritorio-virtual-openbot/pull/75).\nLinha final.',
              createdAt: '2026-12-07T12:00:00Z',
            },
          ],
        }),
      }),
    );

    await page.goto('/');
    await page.locator('#cards .card[title="Dev"]').click();
    await page.locator('#p-chat .min').click();

    const msg = page.locator('#chat-msgs .msg').first();
    await expect(msg.locator('strong')).toHaveText('PR aberto');
    await expect(msg.locator('em')).toHaveText('Resumo:');
    await expect(msg.locator('li')).toHaveCount(2);
    const link = msg.locator('a');
    await expect(link).toHaveAttribute('href', 'https://github.com/helioricardo/escritorio-virtual-openbot/pull/75');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(msg).toContainText('Linha final.');
  });

  test('sanitiza conteúdo perigoso vindo do agente/relay (fonte não confiável)', async ({ page }) => {
    await mockStatus(page);
    await page.route('**/api/agents/*/messages', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          agent: 'Dev',
          threadId: 't1',
          messages: [
            {
              id: '1',
              role: 'assistant',
              text: '<script>window.__xss = true;</script><img src=x onerror="window.__xss2 = true">texto normal',
              createdAt: '2026-12-07T12:00:00Z',
            },
          ],
        }),
      }),
    );

    await page.goto('/');
    await page.locator('#cards .card[title="Dev"]').click();
    await page.locator('#p-chat .min').click();

    await expect(page.locator('#chat-msgs')).toContainText('texto normal');
    await expect(page.locator('#chat-msgs script')).toHaveCount(0);
    await expect(page.locator('#chat-msgs img[onerror]')).toHaveCount(0);
    const xssRan = await page.evaluate(() => Boolean(window.__xss || window.__xss2));
    expect(xssRan).toBe(false);
  });

  test('botão de maximizar expande a conversa e volta ao tamanho normal', async ({ page }) => {
    await mockStatus(page);
    await page.route('**/api/agents/*/messages', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ agent: 'Dev', threadId: 't1', messages: [] }),
      }),
    );

    await page.goto('/');
    await page.locator('#cards .card[title="Dev"]').click();
    await page.locator('#p-chat .min').click();

    const chat = page.locator('#p-chat');
    const maxBtn = chat.locator('.max');
    await expect(chat).not.toHaveClass(/is-max/);
    await expect(maxBtn).toHaveAttribute('aria-pressed', 'false');

    await maxBtn.click();
    await expect(chat).toHaveClass(/is-max/);
    await expect(maxBtn).toHaveAttribute('aria-pressed', 'true');

    await maxBtn.click();
    await expect(chat).not.toHaveClass(/is-max/);
    await expect(maxBtn).toHaveAttribute('aria-pressed', 'false');
  });

  test('maximizar desfaz a minimização para o conteúdo ficar visível', async ({ page }) => {
    await mockStatus(page);
    await page.route('**/api/agents/*/messages', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ agent: 'Dev', threadId: 't1', messages: [] }),
      }),
    );

    await page.goto('/');
    await page.locator('#cards .card[title="Dev"]').click();

    // A conversa abre minimizada por padrão (issue #22); o estado inicial
    // já é is-min, sem precisar clicar em .min para chegar lá.
    const chat = page.locator('#p-chat');
    await expect(chat).toHaveClass(/is-min/);

    await chat.locator('.max').click();
    await expect(chat).not.toHaveClass(/is-min/);
    await expect(chat).toHaveClass(/is-max/);
  });

  test('em ?demo=1 continua funcionando sem chamar a API de mensagens', async ({ page }) => {
    let apiCalled = false;
    await page.route('**/api/agents/**', (route) => {
      apiCalled = true;
      route.abort();
    });

    await page.goto('/?demo=1');
    await page.locator('#cards .card[title="Dev"]').click();
    await page.locator('#p-chat .min').click();

    await chat_max(page);
    expect(apiCalled).toBe(false);
  });
});

async function chat_max(page) {
  const chat = page.locator('#p-chat');
  await chat.locator('.max').click();
  await expect(chat).toHaveClass(/is-max/);
  await chat.locator('.max').click();
  await expect(chat).not.toHaveClass(/is-max/);
}
