import { test, expect } from '@playwright/test';
import { mockStatus, mockStatusDynamic } from './fixtures/status.mjs';

// Issue #62 (3ª rodada): um agente cadastrado dinamicamente (config/agentes-
// cadastrados.json, servido em data.registry) precisa aparecer DE VERDADE na
// cena — avatar 3D próprio, mesa na sala escolhida no cadastro, e caminhada
// normal até lá quando o status real chega — não só ficar salvo num arquivo.
test.describe.configure({ timeout: 260000 });

const NEW_AGENT = { id: 'agent-dyn-0001', name: 'Agente Teste', room: 'cowork' };

test('agente cadastrado dinamicamente ganha avatar e mesa na sala escolhida', async ({ page }) => {
  await mockStatus(page, { [NEW_AGENT.name]: 'working' }, {}, undefined, [NEW_AGENT]);
  await page.goto('/');

  await expect.poll(() => page.evaluate((name) => {
    const a = window.__office.AGENTS.find((x) => x.name === name);
    return a && { home: a.home, room: a.seat.room, hasDesk: !!a.desk, deskRoom: a.desk?.room };
  }, NEW_AGENT.name)).toEqual({ home: 'cowork', room: 'cowork', hasDesk: true, deskRoom: 'cowork' });

  // Entrou mesmo na cena: rótulo próprio, sem reaproveitar nenhum dos 9 fixos.
  await expect(page.locator('#labels .tag .pill span', { hasText: 'Agente Teste' })).toHaveCount(1);
});

test('agente cadastrado dinamicamente CAMINHA até a mesa quando o status real chega (não teleporta)', async ({ page }) => {
  // 1ª leva: ainda sem cadastro (fecha o isFirstLoad geral sem este agente).
  const setStatus = await mockStatusDynamic(page, {}, {});
  await page.goto('/');
  await expect(page.locator('#data-mode')).toContainText('Ao vivo');

  // 2ª leva: cadastro aparece com status "working" -> addDynamicAgent entra
  // parado (idle, no Lounge) e, na MESMA leva, applyRealStatus chama moveTo().
  setStatus({ [NEW_AGENT.name]: 'working' }, undefined, [NEW_AGENT]);

  await expect.poll(() => page.evaluate((name) => {
    const a = window.__office.AGENTS.find((x) => x.name === name);
    return a && !!a.walk;
  }, NEW_AGENT.name)).toBe(true);

  await expect.poll(() => page.evaluate((name) => {
    const a = window.__office.AGENTS.find((x) => x.name === name);
    return a && { status: a.status, room: a.seat.room, walking: !!a.walk };
  }, NEW_AGENT.name), { timeout: 120000 }).toEqual({ status: 'working', room: 'cowork', walking: false });
});

test('a cor da camisa (e o ícone de atividade) de um agente novo vem da cor real capturada no OpenBot, não da paleta sorteada', async ({ page }) => {
  // Decisão do Hélio (lembrete no canal): a camisa/ícone sempre refletem a cor
  // capturada do agente no OpenBot no início da sessão — o sorteio da paleta
  // (generatePalette) é só um fallback transitório até esse dado real chegar,
  // nunca deve "vencer" quando avatarHue/avatarColor existe (regra da #41,
  // reaproveitada sem mudança: applyAvatarColor roda pra qualquer agente em
  // AGENTS, incluindo os dinâmicos, já na mesma leva em que eles são criados).
  await mockStatus(page, { [NEW_AGENT.name]: 'working' }, { [NEW_AGENT.name]: { avatarHue: 215 } }, undefined, [NEW_AGENT]);
  await page.goto('/');

  await expect.poll(() => page.evaluate((name) => {
    const a = window.__office.AGENTS.find((x) => x.name === name);
    return a?.p.shirt;
  }, NEW_AGENT.name)).toBe('#3f7fc4'); // HUE_SHIRT[215]
});

test('sala cheia na hora do cadastro não trava a cena: agente fica pendente, sem mesa', async ({ page }) => {
  // Sala do Bot só tem 1 mesa, já ocupada pelo próprio Bot (fixo).
  const FULL_ROOM_AGENT = { id: 'agent-dyn-0002', name: 'Agente Lotado', room: 'bot' };
  await mockStatus(page, { [FULL_ROOM_AGENT.name]: 'working' }, {}, undefined, [FULL_ROOM_AGENT]);
  await page.goto('/');

  // Não deve existir na cena (addDynamicAgent desistiu com segurança) nem
  // travar o carregamento dos demais agentes.
  await expect(page.locator('#data-mode')).toContainText('Ao vivo');
  const found = await page.evaluate((name) => !!window.__office.AGENTS.find((x) => x.name === name), FULL_ROOM_AGENT.name);
  expect(found).toBe(false);
});
