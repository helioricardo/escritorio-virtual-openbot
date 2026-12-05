import { test, expect } from '@playwright/test';
import { mockStatusDynamic } from './fixtures/status.mjs';

// A caminhada entre a mesa da Tech Team e a Sala do Hélio passa do timeout
// padrão de teste (30s) nas máquinas mais carregadas (mesma observação de
// tests/real-status.spec.js e tests/queue.spec.js).
test.describe.configure({ timeout: 90000 });

// Issue #29: no rodapé, quem aguarda Hélio aparece primeiro, depois quem
// trabalha (inclui peerWaiting, já "working" no servidor) e por último quem
// está sem tarefa; dentro de cada grupo mantém a ordem de AGENTS; quem está
// sem tarefa fica com o card esmaecido (classe .rest), sem usar opacity no
// card nem no texto. Decisão de Design: https://github.com/helioricardo/escritorio-virtual-openbot/issues/29#issuecomment-7429602448

test('ordem dos cards: aguardando → trabalhando → sem tarefa (dados de exemplo)', async ({ page }) => {
  await page.goto('/');
  const names = await page.locator('#cards .card b').allTextContents();
  // Exemplo (src/main.js AGENTS): QA e Financeiro aguardam; DevOps e Domus
  // estão sem tarefa; os demais seis trabalham.
  expect(names).toEqual(['QA', 'Financeiro', 'Bot', 'Tech', 'Design', 'Dev', 'Curador Digital', 'WhatsApp Orchestrator', 'DevOps', 'Domus']);
});

test('cards sem tarefa ficam com a classe "rest" (esmaecido); aguardando e trabalhando não', async ({ page }) => {
  await page.goto('/');
  const cards = page.locator('#cards .card');
  await expect(cards.filter({ has: page.locator('b', { hasText: 'DevOps' }) })).toHaveClass(/rest/);
  await expect(cards.filter({ has: page.locator('b', { hasText: 'Domus' }) })).toHaveClass(/rest/);
  await expect(cards.filter({ has: page.locator('b', { hasText: 'QA' }) })).not.toHaveClass(/rest/);
  await expect(cards.filter({ has: page.locator('b', { hasText: 'Bot' }) })).not.toHaveClass(/rest/);
});

test('o 1º card de cada grupo (depois do primeiro) recebe "group-start"; o 1º card geral não', async ({ page }) => {
  await page.goto('/');
  const cards = page.locator('#cards .card');
  const classes = await cards.evaluateAll((els) => els.map((el) => el.className));
  // Ordem esperada: QA(aguardando, 1º geral), Financeiro(aguardando), Bot(trabalhando, 1º do grupo),
  // ..., DevOps(sem tarefa, 1º do grupo), Domus.
  expect(classes[0]).not.toContain('group-start'); // QA: primeiro geral
  expect(classes[1]).not.toContain('group-start'); // Financeiro: mesmo grupo de QA
  expect(classes[2]).toContain('group-start'); // Bot: início do grupo "trabalhando"
  expect(classes[8]).toContain('group-start'); // DevOps: início do grupo "sem tarefa"
  expect(classes[9]).not.toContain('group-start'); // Domus: mesmo grupo de DevOps
});

test('mudança de status reposiciona o card no rodapé', async ({ page }) => {
  const setStatus = await mockStatusDynamic(page, { QA: 'queued' });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => window.__office.AGENTS.find((a) => a.name === 'QA').status)).toBe('waiting');
  // No exemplo (AGENTS), Dev vem antes de QA; ao passar também a aguardar,
  // Dev deve furar para o grupo "aguardando" e ficar antes de QA (ordem de AGENTS).
  setStatus({ QA: 'queued', Dev: 'queued' });
  await expect.poll(() => page.evaluate(() => {
    const dev = window.__office.AGENTS.find((x) => x.name === 'Dev');
    return !dev.walk && dev.status === 'waiting';
  }), { timeout: 60000 }).toBe(true);
  const names = await page.locator('#cards .card b').allTextContents();
  expect(names.slice(0, 2)).toEqual(['Dev', 'QA']);
});

test('com 2 aguardando, 2 trabalhando e o resto sem tarefa, a ordem é aguardando → trabalhando → sem tarefa', async ({ page }) => {
  await mockStatusDynamic(page, {
    QA: 'queued', Financeiro: 'queued',
    Dev: 'working', Tech: 'working',
    Bot: 'ready', Design: 'ready', DevOps: 'ready', 'Curador Digital': 'ready', Domus: 'ready', 'WhatsApp Orchestrator': 'ready',
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => window.__office.AGENTS.every((a) => !a.walk))).toBe(true);
  const cardsInfo = await page.evaluate(() => window.__office.AGENTS.map((a) => a.status));
  const waitingCount = cardsInfo.filter((s) => s === 'waiting').length;
  const workingCount = cardsInfo.filter((s) => s === 'working').length;
  expect(waitingCount).toBe(2);
  expect(workingCount).toBe(2);
  const names = await page.locator('#cards .card b').allTextContents();
  const statusByName = Object.fromEntries(await page.evaluate(() => window.__office.AGENTS.map((a) => [a.name, a.status])));
  const groupOf = (s) => (s === 'waiting' ? 0 : s === 'working' ? 1 : 2);
  const groups = names.map((n) => groupOf(statusByName[n]));
  expect(groups).toEqual([...groups].sort((a, b) => a - b));
});
