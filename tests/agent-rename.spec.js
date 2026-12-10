import { test, expect } from '@playwright/test';
import { mockStatus } from './fixtures/status.mjs';
import { OFFICE_AGENTS } from '../server/status-server.mjs';
import { ID } from './fixtures/agent-ids.mjs';

// Nome e cargo vêm do OpenBot e podem mudar a qualquer momento. O vínculo com
// o OpenBot é sempre o id: um agente renomeado mantém mesa, cor, status e
// envio de mensagens. O nome só aparece na tela.
const DEV = OFFICE_AGENTS.find((e) => e.id === ID.dev);
const NEW_NAME = 'Dev Renomeado';
const NEW_ROLE = 'Cargo Novo do OpenBot';

const deskOf = (page) => page.evaluate((id) => {
  const a = window.__office.AGENTS.find((x) => x.openbotId === id);
  return Object.fromEntries(Object.entries(a.desk).filter(([, v]) => typeof v !== 'object' && typeof v !== 'function'));
}, DEV.id);

test('agente renomeado no OpenBot mantém mesa, cor, status e envio pelo id', async ({ page, browser }) => {
  // Mesa de referência com o nome original.
  const base = await browser.newPage();
  await mockStatus(base);
  await base.goto('/');
  const originalDesk = await deskOf(base);
  await base.close();

  const renamedEntry = { ...DEV, name: NEW_NAME, profile: { ...DEV.profile, role: NEW_ROLE } };
  await page.route('**/api/status', (route) => route.fulfill({ json: {
    type: 'agent.status',
    at: new Date().toISOString(),
    agents: OFFICE_AGENTS.map(({ id, name }) => ({
      id,
      name: id === DEV.id ? NEW_NAME : name,
      status: 'working',
      avatarHue: id === DEV.id ? 0 : null,
      avatarColor: id === DEV.id ? '#a8324e' : null,
      activityText: id === DEV.id ? 'Trabalhando com nome novo' : null,
      activityAt: id === DEV.id ? new Date().toISOString() : null,
    })),
    registry: OFFICE_AGENTS.map((e) => (e.id === DEV.id ? renamedEntry : e)),
    registryDiff: { unregistered: [], missing: [] },
  } }));
  const posted = [];
  await page.route(`**/api/agents/${DEV.id}/messages`, async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ json: { agent: DEV.id, threadId: 't1', messages: [] } });
      return;
    }
    posted.push(route.request().postDataJSON());
    await route.fulfill({ status: 202, json: { deliveryId: 'd-rename', status: 'queued', agent: DEV.id } });
  });
  await page.route(`**/api/agents/${DEV.id}/deliveries/d-rename`, (route) =>
    route.fulfill({ json: { deliveryId: 'd-rename', status: 'completed', answer: 'Recebido.', error: null } }));

  await page.goto('/');

  // Nome e cargo na tela vêm do cadastro sincronizado; status e cor casam pelo id.
  await expect.poll(() => page.evaluate((id) => {
    const a = window.__office.AGENTS.find((x) => x.openbotId === id);
    return { name: a.name, role: a.role, status: a.status, shirt: a.p.shirt, seatRoom: a.seat.room, deskRoom: a.desk.room };
  }, DEV.id)).toEqual({ name: NEW_NAME, role: NEW_ROLE, status: 'working', shirt: '#9e3a50', seatRoom: 'tech', deskRoom: 'tech' });
  expect(await deskOf(page)).toEqual(originalDesk);
  expect(await page.evaluate(() => window.__office.AGENTS.filter((a) => a.name === 'Dev').length)).toBe(0);

  // Envio vai para o id do OpenBot, não para o nome.
  await page.locator(`#cards .card[title="${NEW_NAME}"]`).click();
  await page.locator('#p-chat .min').click();
  await expect(page.locator('#chat-name')).toHaveText(NEW_NAME);
  await expect(page.locator('#chat-role')).toHaveText(NEW_ROLE);
  await page.locator('#chat-text').fill('Olá com nome novo');
  await page.locator('#chat-send').click();
  await expect.poll(() => posted).toEqual([{ text: 'Olá com nome novo' }]);
  await expect(page.locator('#chat-msgs')).toContainText('Recebido.');
});
