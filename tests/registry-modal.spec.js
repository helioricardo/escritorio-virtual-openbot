import { test, expect } from '@playwright/test';
import { mockStatus, statusPayload } from './fixtures/status.mjs';

// Issue #62: diálogo do próprio app que pergunta a Hélio sobre agentes novos
// (sem cadastro) ou removidos (cadastrados, mas ausentes no OpenBot), seguindo
// a spec de Design em design-modal-cadastro.md (diálogo central adiável,
// decisões por linha, toast de confirmação).

const NEW_AGENT = { id: 'agent-8c47f808-749a-4ba9-8992-25c96fb8fd4b', name: 'X' };
const REMOVED_AGENT = { id: 'agent-removed-0001', name: 'Antigo', room: 'cowork' };

test('agente novo no OpenBot: diálogo abre, pede a sala e salva via /registry/assign', async ({ page }) => {
  await mockStatus(page, {}, {}, { unregistered: [NEW_AGENT], missing: [] });
  let assignBody = null;
  await page.route('**/api/registry/assign', async (route) => {
    assignBody = route.request().postDataJSON();
    await route.fulfill({ json: statusPayload({}, {}, { unregistered: [], missing: [] }) });
  });
  await page.goto('/');

  const dialog = page.locator('#p-registry');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.reg-group')).toContainText('Novos no OpenBot (1)');
  await expect(dialog).toContainText('Em qual sala o X vai trabalhar?');
  await expect(dialog).not.toContainText('8c47f808'); // Revisão 2: nenhum id técnico na tela

  await dialog.locator('input[type=radio][value=cowork]').check();
  const save = dialog.locator('#registry-save');
  await expect(save).toBeEnabled();
  await expect(save).toContainText('Salvar 1 resposta');
  await save.click();

  await expect.poll(() => assignBody).toEqual({ agentId: NEW_AGENT.id, name: NEW_AGENT.name, room: 'cowork' });
  await expect(dialog).toBeHidden();
  await expect(page.locator('#toast')).toContainText('X entrou em Coworking');
});

test('agente removido do OpenBot: diálogo pede confirmação e salva via /registry/remove', async ({ page }) => {
  await mockStatus(page, {}, {}, { unregistered: [], missing: [REMOVED_AGENT] });
  let removeBody = null;
  await page.route('**/api/registry/remove', async (route) => {
    removeBody = route.request().postDataJSON();
    await route.fulfill({ json: statusPayload({}, {}, { unregistered: [], missing: [] }) });
  });
  await page.goto('/');

  const dialog = page.locator('#p-registry');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.reg-group')).toContainText('Não estão mais no OpenBot (1)');
  await expect(dialog).toContainText('Antigo');

  await dialog.locator('input[type=radio][value=remove]').check();
  const save = dialog.locator('#registry-save');
  await save.click();

  await expect.poll(() => removeBody).toEqual({ agentId: REMOVED_AGENT.id });
  await expect(dialog).toBeHidden();
  await expect(page.locator('#toast')).toContainText('Antigo saiu do cadastro');
});

test('seletor de sala: só as 4 salas de trabalho, com ocupação e "lotado" para quem está sem vaga (decisão de Hélio)', async ({ page }) => {
  await mockStatus(page, {}, {}, { unregistered: [NEW_AGENT], missing: [] });
  await page.goto('/');

  const dialog = page.locator('#p-registry');
  await expect(dialog).toBeVisible();
  const chips = dialog.locator('.room-chip');
  await expect(chips).toHaveCount(4);
  await expect(dialog.locator('input[type=radio][value=helio]')).toHaveCount(0);
  await expect(dialog.locator('input[type=radio][value=lounge]')).toHaveCount(0);

  // Dados de exemplo: Tech Team e Sala do Bot já estão cheias (5/5 e 1/1).
  const techChip = chips.filter({ hasText: 'Tech Team' });
  await expect(techChip).toContainText('Tech Team (5/5)');
  await expect(techChip).toContainText('lotado');
  await expect(techChip.locator('input')).toBeDisabled();

  const botChip = chips.filter({ hasText: 'Sala do Bot' });
  await expect(botChip).toContainText('Sala do Bot (1/1)');
  await expect(botChip.locator('input')).toBeDisabled();

  const coworkChip = chips.filter({ hasText: 'Coworking' });
  await expect(coworkChip).toContainText('Coworking (3/10)');
  await expect(coworkChip).not.toContainText('lotado');
  await expect(coworkChip.locator('input')).toBeEnabled();

  // Revisão 2b (Design, 09/12): com pelo menos uma sala lotada, uma única
  // frase (fora dos chips) explica que dá para pedir mudança de layout ao Tech.
  await expect(dialog.locator('#reg-layout-hint')).toHaveCount(1);
  await expect(dialog.locator('#reg-layout-hint')).toHaveText('Para abrir vaga em uma sala lotada, peça ao Tech uma mudança de layout.');
});

test('sem diferença no cadastro: o diálogo não aparece', async ({ page }) => {
  await mockStatus(page, {}, {}, { unregistered: [], missing: [] });
  await page.goto('/');
  await page.waitForTimeout(300);
  await expect(page.locator('#p-registry')).toBeHidden();
  await expect(page.locator('#registry-banner')).toBeHidden();
});

// Revisão 2 (Design, 09/12): a faixa de pendência não cabe no cabeçalho do
// painel — vira uma faixa de largura total dentro do corpo do painel, e só
// aparece depois que o diálogo é adiado (nunca com o diálogo aberto).
test('"Decidir depois" fecha sem gravar e mostra a faixa de pendência (fora do cabeçalho), que reabre o diálogo', async ({ page }) => {
  await mockStatus(page, {}, {}, { unregistered: [NEW_AGENT], missing: [] });
  await page.goto('/');

  const dialog = page.locator('#p-registry'), banner = page.locator('#registry-banner'), dot = page.locator('#office-min-dot');
  await expect(dialog).toBeVisible();
  await expect(banner).toBeHidden(); // nunca junto com o diálogo aberto
  await dialog.locator('#registry-later').click();
  await expect(dialog).toBeHidden();
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('1 agente aguardando cadastro');
  await expect(page.locator('#p-office > .pbody > #registry-banner')).toHaveCount(1); // faixa no corpo, não no cabeçalho

  // Revisão 2b (Design, 09/12): o ponto no botão "–" só aparece minimizado —
  // com o painel aberto a faixa já avisa, o ponto duplicava o aviso.
  await expect(dot).toBeHidden();
  await page.locator('[data-min="p-office"]').click();
  await expect(dot).toBeVisible();
  await page.locator('[data-min="p-office"]').click();
  await expect(dot).toBeHidden();

  await banner.click();
  await expect(dialog).toBeVisible();
  await expect(banner).toBeHidden();
});

test('sala lotou entre abrir e salvar (409): mensagem clara, chip vira "lotado" e a janela continua usável', async ({ page }) => {
  await mockStatus(page, {}, {}, { unregistered: [NEW_AGENT], missing: [] });
  let calls = 0;
  await page.route('**/api/registry/assign', async (route) => {
    calls++;
    await route.fulfill({ status: 409, json: { error: 'sala lotada' } });
  });
  await page.goto('/');

  const dialog = page.locator('#p-registry');
  await expect(dialog).toBeVisible();
  await dialog.locator('input[type=radio][value=cowork]').check();
  await dialog.locator('#registry-save').click();

  await expect.poll(() => calls).toBe(1);
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('#registry-error')).toBeVisible();
  await expect(dialog.locator('#registry-error')).toContainText('Coworking lotou enquanto a janela estava aberta. Escolha outra sala.');
  await expect(dialog.locator('input[type=radio][value=cowork]')).toBeDisabled();
  await expect(dialog.locator('input[type=radio][value=cowork]')).not.toBeChecked();
  await expect(dialog.locator('#registry-save')).toBeDisabled();
  // As outras salas continuam escolhíveis.
  await dialog.locator('input[type=radio][value=areas]').check();
  await expect(dialog.locator('#registry-save')).toBeEnabled();
});
