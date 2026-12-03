import { OFFICE_NAMES } from '../../server/status-server.mjs';

// Mocks the local, read-only status endpoint so tests never depend on the
// live OpenBot database. Defaults to everyone "working", which keeps people
// at their station (visible on the floor) exactly like the old fictitious
// neutral baseline before issue #9 replaced "Sem status" with real status.
export function statusPayload(overrides = {}) {
  return {
    type: 'agent.status',
    at: new Date().toISOString(),
    agents: OFFICE_NAMES.map((name) => ({ name, status: overrides[name] || 'working' })),
  };
}

export async function mockStatus(page, overrides = {}) {
  await page.route('**/api/status', (route) => route.fulfill({ json: statusPayload(overrides) }));
}

// Like mockStatus, but returns a setter so a test can change what the next
// poll(s) return, to exercise station <-> lounge transitions without waiting
// on the real database.
export async function mockStatusDynamic(page, initialOverrides = {}) {
  let current = initialOverrides;
  await page.route('**/api/status', (route) => route.fulfill({ json: statusPayload(current) }));
  return (overrides) => {
    current = overrides;
  };
}
