import { test, expect } from '@playwright/test';
import { mockStatus, mockStatusDynamic } from './fixtures/status.mjs';

// Issue #22: frase real de atividade ("ativo" = último commentary; "aguardando"
// = pergunta pendente), visível direto no rodapé e só com mouseover/clique na
// cena, com fallback pro texto genérico e frescor do ícone por cor.

const longText = 'Vou investigar o schema real do banco antes de escrever qualquer código, porque a issue #26 já mostrou que o campo mudava.'; // > 70 chars

const tagActDisplay = (page, name) => page.evaluate((n) => {
  const a = window.__office.AGENTS.find((x) => x.name === n);
  return getComputedStyle(a.tag.querySelector('.act')).display;
}, name);
const tagActText = (page, name) => page.evaluate((n) => window.__office.AGENTS.find((x) => x.name === n).tag.querySelector('.act').textContent, name);
const cardText = (page, name) => page.locator('#cards .card', { has: page.locator('b', { hasText: new RegExp(`^${name}$`) }) }).locator('.a .t').textContent();
const dotColor = (page, name) => page.evaluate((n) => window.__office.AGENTS.find((x) => x.name === n).tag.querySelector('.dot').style.getPropertyValue('--c'), name);
// A máquina compartilhada do projeto costuma ficar sob carga pesada (issue
// #44): usamos um timeout generoso, igual ao de outros specs, em vez do
// padrão de 5s.
const POLL = { timeout: 25000 };
// Para o gradiente de frescor, comparamos por proximidade de cor (não
// igualdade exata): o teste mede um `t` real contra o relógio, e um pouco de
// atraso na máquina sob carga desloca o resultado em 1 passo de cada canal
// hex sem invalidar o comportamento (perto da cor viva vs. perto da inativa).
const hexComp = (hex, i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
function closeToColor(actual, expected, maxDeltaPerChannel = 3) {
  for (let i = 0; i < 3; i++) if (Math.abs(hexComp(actual, i) - hexComp(expected, i)) > maxDeltaPerChannel) return false;
  return true;
}

test('"ativo": a frase real (último commentary) aparece no rodapé, truncada se longa', async ({ page }) => {
  await mockStatus(page, {}, { Dev: { activityText: longText, activityAt: new Date().toISOString() } });
  await page.goto('/');
  const text = await cardText(page, 'Dev');
  expect(text.length).toBeLessThanOrEqual(70);
  expect(text.endsWith('…')).toBe(true);
  expect(longText.startsWith(text.slice(0, -1))).toBe(true);
});

test('"ativo": sem commentary real, o rodapé cai no texto genérico ("Em atividade")', async ({ page }) => {
  await mockStatus(page); // sem activityText: fica null
  await page.goto('/');
  await expect.poll(() => cardText(page, 'Dev'), POLL).toBe('Em atividade');
});

test('"aguardando": a frase real (pergunta pendente) aparece no rodapé, sem precisar de hover na cena', async ({ page }) => {
  await mockStatus(page, { Dev: 'queued' }, { Dev: { activityText: 'Posso apagar a branch antiga?', activityAt: new Date().toISOString() } });
  await page.goto('/');
  await expect.poll(() => cardText(page, 'Dev'), POLL).toBe('Posso apagar a branch antiga?');
  // Na cena, "aguardando" não precisa de hover: o .act já fica visível.
  await expect.poll(() => tagActDisplay(page, 'Dev'), POLL).toBe('block');
  expect(await tagActText(page, 'Dev')).toBe('Posso apagar a branch antiga?');
});

test('"ativo": a frase fica oculta na cena por padrão; mouseover na pílula revela', async ({ page }) => {
  await mockStatus(page, {}, { Dev: { activityText: 'Rodando os testes antes do commit.', activityAt: new Date().toISOString() } });
  await page.goto('/');
  await expect.poll(() => tagActDisplay(page, 'Dev'), POLL).toBe('none');
  expect(await tagActText(page, 'Dev')).toBe('Rodando os testes antes do commit.'); // o texto já está lá, só oculto por CSS
  await page.getByRole('button', { name: /^Seguir Dev —/ }).hover();
  await expect.poll(() => tagActDisplay(page, 'Dev'), POLL).toBe('block');
});

test('"ativo": clicar no agente também revela a frase na cena (fica selecionado)', async ({ page }) => {
  await mockStatus(page, {}, { Dev: { activityText: 'Rodando os testes antes do commit.', activityAt: new Date().toISOString() } });
  await page.goto('/');
  await expect.poll(() => tagActDisplay(page, 'Dev'), POLL).toBe('none');
  await page.getByRole('button', { name: /^Seguir Dev —/ }).click();
  await page.mouse.move(5, 5); // a frase continua visível depois de sair da pílula
  await expect.poll(() => tagActDisplay(page, 'Dev'), POLL).toBe('block');
});

test('clicar no card do rodapé abre o popup com o texto completo (não truncado)', async ({ page }) => {
  await mockStatus(page, {}, { Dev: { activityText: longText, activityAt: new Date().toISOString() } });
  await page.goto('/');
  const card = page.locator('#cards .card', { has: page.locator('b', { hasText: /^Dev$/ }) });
  await expect.poll(() => cardText(page, 'Dev'), POLL).toContain('…'); // espera a 1ª renderização com o texto real
  // O poll de status (5s) reconstrói #cards do zero mesmo sem nada ter
  // mudado (comportamento da #42/PR #45, fora do escopo desta issue) — um
  // rebuild pode acontecer entre localizar o card e o clique completar.
  // Reexecuta o bloco inteiro (relocaliza o card a cada tentativa) em vez de
  // depender de um único clique sobreviver à troca de DOM.
  await expect(async () => {
    await card.click();
    await expect(page.locator('#chat-status')).toContainText(longText, { timeout: 2000 });
  }).toPass(POLL);
});

test('issue #55: enquanto o agente está "a caminho" (a.walk), o ícone segue o gradiente de frescor, não a cor fixa de "a caminho"', async ({ page }) => {
  const now = new Date().toISOString();
  const setStatus = await mockStatusDynamic(page, { Dev: 'working' }, { Dev: { activityAt: now } });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => window.__office.AGENTS.find((x) => x.name === 'Dev').status)).toBe('working');
  setStatus({ Dev: 'queued' }, { Dev: { activityAt: now } }); // muda de balde: sai andando pra Sala do Hélio
  await expect.poll(() => page.evaluate(() => !!window.__office.AGENTS.find((x) => x.name === 'Dev').walk), POLL).toBe(true);
  const devShirt = await page.evaluate(() => window.__office.AGENTS.find((x) => x.name === 'Dev').p.shirt);
  expect(closeToColor(await dotColor(page, 'Dev'), devShirt)).toBe(true); // cor real do agente (recente), não STATUS.walking.c (#5b7bd5)
});

test('frescor do ícone: atividade muito recente usa a cor real do agente; há mais de 10min, fica na cor de "sem tarefa"', async ({ page }) => {
  const now = new Date().toISOString();
  const stale = new Date(Date.now() - 20 * 60_000).toISOString(); // > ACTIVITY_FRESH_MS (10min)
  await mockStatus(page, {}, {
    Dev: { activityText: 'Recente.', activityAt: now },
    Tech: { activityText: 'Antigo.', activityAt: stale },
  });
  await page.goto('/');
  // camisa de exemplo do Dev, sem avatarColor/avatarHue (perto, não exato: o
  // "t" do gradiente depende do relógio real).
  await expect.poll(async () => closeToColor(await dotColor(page, 'Dev'), '#5c5f92'), POLL).toBe(true);
  await expect.poll(() => dotColor(page, 'Tech'), POLL).toBe('#8a93a0'); // STATUS.idle.c
});

test('"ativo" sem activityAt: ícone fica na cor de "sem tarefa" (sem evidência de frescor)', async ({ page }) => {
  await mockStatus(page); // nem activityText nem activityAt
  await page.goto('/');
  await expect.poll(() => dotColor(page, 'Dev'), POLL).toBe('#8a93a0');
});

test('"aguardando" e "sem tarefa" não usam o gradiente de frescor: cor fixa de sempre', async ({ page }) => {
  await mockStatus(page, { Dev: 'queued', Tech: 'ready' }, { Dev: { activityAt: new Date().toISOString() } });
  await page.goto('/');
  await expect.poll(() => dotColor(page, 'Dev'), POLL).toBe('#e08a2c'); // STATUS.waiting.c
  await expect.poll(() => dotColor(page, 'Tech'), POLL).toBe('#8a93a0'); // STATUS.idle.c
});
