import { OFFICE_NAMES } from '../../server/status-server.mjs';

// Mocks the local, read-only status endpoint so tests never depend on the
// live ovo-bridge. Defaults to everyone "working", which keeps people at
// their team desk (the neutral baseline used across the test suite).
// extra: por nome do agente, campos crus adicionais do /api/status além de
// status — avatarHue/avatarColor (#41) e activityText/activityAt (#22).
// registryDiff (issue #62): simula a saída de diffAgentRegistry (shared/agent-
// registry.mjs) para exercitar o diálogo de cadastro sem depender do arquivo
// real nem do openbot.db.
export function statusPayload(overrides = {}, extra = {}, registryDiff = { unregistered: [], missing: [] }) {
  return {
    type: 'agent.status',
    at: new Date().toISOString(),
    agents: OFFICE_NAMES.map((name) => ({
      name,
      status: overrides[name] || 'working',
      avatarHue: extra[name]?.avatarHue ?? null,
      avatarColor: extra[name]?.avatarColor ?? null,
      activityText: extra[name]?.activityText ?? null,
      activityAt: extra[name]?.activityAt ?? null,
    })),
    registryDiff,
  };
}

export async function mockStatus(page, overrides = {}, extra = {}, registryDiff) {
  await page.route('**/api/status', (route) => route.fulfill({ json: statusPayload(overrides, extra, registryDiff) }));
}

// Like mockStatus, but returns a setter so a test can change what the next
// poll(s) return, to exercise desk <-> waiting room <-> lounge transitions
// without waiting on the real bridge.
export async function mockStatusDynamic(page, initialOverrides = {}, initialExtra = {}) {
  let current = initialOverrides, currentExtra = initialExtra;
  await page.route('**/api/status', (route) => route.fulfill({ json: statusPayload(current, currentExtra) }));
  return (overrides, extra) => {
    current = overrides;
    if (extra) currentExtra = extra;
  };
}
