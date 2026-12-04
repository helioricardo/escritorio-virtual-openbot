import { OFFICE_NAMES } from '../../server/status-server.mjs';

// Mocks the local, read-only status endpoint so tests never depend on the
// live ovo-bridge. Defaults to everyone "working", which keeps people at
// their team desk (the neutral baseline used across the test suite).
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
// poll(s) return, to exercise desk <-> waiting room <-> lounge transitions
// without waiting on the real bridge.
export async function mockStatusDynamic(page, initialOverrides = {}) {
  let current = initialOverrides;
  await page.route('**/api/status', (route) => route.fulfill({ json: statusPayload(current) }));
  return (overrides) => {
    current = overrides;
  };
}
