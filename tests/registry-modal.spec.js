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
  await expect(dialog).toContainText('X');
  await expect(dialog).toContainText('…6fb8fd4b');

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
});

test('sem diferença no cadastro: o diálogo não aparece', async ({ page }) => {
  await mockStatus(page, {}, {}, { unregistered: [], missing: [] });
  await page.goto('/');
  await page.waitForTimeout(300);
  await expect(page.locator('#p-registry')).toBeHidden();
  await expect(page.locator('#registry-pending')).toBeHidden();
});

test('"Decidir depois" fecha sem gravar e mostra a pílula de pendência, que reabre o diálogo', async ({ page }) => {
  await mockStatus(page, {}, {}, { unregistered: [NEW_AGENT], missing: [] });
  await page.goto('/');

  const dialog = page.locator('#p-registry'), pill = page.locator('#registry-pending');
  await expect(dialog).toBeVisible();
  await dialog.locator('#registry-later').click();
  await expect(dialog).toBeHidden();
  await expect(pill).toBeVisible();
  await expect(pill).toContainText('1 pendência');

  await pill.click();
  await expect(dialog).toBeVisible();
});
