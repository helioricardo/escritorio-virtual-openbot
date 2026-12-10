import { OFFICE_AGENTS } from '../../server/status-server.mjs';

// Mocks the local, read-only status endpoint so tests never depend on the
// live ovo-bridge. Defaults to everyone "working", which keeps people at
// their team desk (the neutral baseline used across the test suite).
// extra: por nome do agente, campos crus adicionais do /api/status além de
// status — avatarHue/avatarColor (#41) e activityText/activityAt (#22).
// registryDiff (issue #62): simula a saída de diffAgentRegistry (shared/agent-
// registry.mjs) para exercitar o diálogo de cadastro sem depender do arquivo
// real nem do openbot.db.
export function statusPayload(overrides = {}, extra = {}, registryDiff = { unregistered: [], missing: [] }, registry = []) {
  // Entradas extras do cadastro (registry: agentes cadastrados depois da
  // abertura da página) também entram em `agents`, como no servidor real (que
  // monta a lista a partir de TODO o cadastro). O vínculo é sempre o id; overrides/extra ficam por nome
  // só por conveniência dos testes.
  const office = [...OFFICE_AGENTS, ...registry.filter((r) => !OFFICE_AGENTS.some((o) => o.id === r.id))];
  return {
    type: 'agent.status',
    at: new Date().toISOString(),
    agents: office.map(({ id, name }) => ({
      id,
      name,
      status: overrides[name] || 'working',
      avatarHue: extra[name]?.avatarHue ?? null,
      avatarColor: extra[name]?.avatarColor ?? null,
      activityText: extra[name]?.activityText ?? null,
      activityAt: extra[name]?.activityAt ?? null,
    })),
    // Issue #62: entradas do cadastro além das do arquivo, para a UI montar
    // avatar + mesa de um agente novo — vazio por padrão.
    registry,
    registryDiff,
  };
}

export async function mockStatus(page, overrides = {}, extra = {}, registryDiff, registry) {
  await page.route('**/api/status', (route) => route.fulfill({ json: statusPayload(overrides, extra, registryDiff, registry) }));
}

// Like mockStatus, but returns a setter so a test can change what the next
// poll(s) return, to exercise desk <-> waiting room <-> lounge transitions
// without waiting on the real bridge.
export async function mockStatusLive(page, initialOverrides = {}, initialExtra = {}, initialRegistry = []) {
  let current = initialOverrides, currentExtra = initialExtra, currentRegistry = initialRegistry;
  await page.route('**/api/status', (route) => route.fulfill({ json: statusPayload(current, currentExtra, undefined, currentRegistry) }));
  return (overrides, extra, registry) => {
    current = overrides;
    if (extra) currentExtra = extra;
    if (registry) currentRegistry = registry;
  };
}
