import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

// Names as they appear in the office scene (src/main.js `agents`), matched
// against each agent's `name` in ovo-bridge's /api/agents response.
export const OFFICE_NAMES = ['Bot', 'Tech', 'Design', 'Dev', 'QA', 'DevOps', 'Financeiro', 'WhatsApp Orchestrator', 'Domus', 'Curador Digital'];

// ovo-bridge's `phase` enum (blocked > restarting > working > ready > idle >
// stopped, mutually exclusive) collapsed into the three states the office
// scene understands: working keeps the person at their station; everything
// else sends them to the lounge.
const PHASE_TO_STATUS = {
  working: 'working',
  blocked: 'queued',
  restarting: 'queued',
  ready: 'ready',
  idle: 'ready',
  stopped: 'unknown',
};

// Pure mapping function, independent of the HTTP server/fetch, so it can be
// tested against a canned ovo-bridge response without any network call.
export function computeStatuses(bridgeAgents, officeNames = OFFICE_NAMES) {
  const phaseByName = new Map(bridgeAgents.map((a) => [a.name, a.phase]));
  return officeNames.map((name) => ({ name, status: PHASE_TO_STATUS[phaseByName.get(name)] || 'unknown' }));
}

async function fetchBridgeAgents(url, token) {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`ovo-bridge respondeu ${res.status}`);
  return res.json();
}

async function refresh(url, token) {
  try {
    const bridgeAgents = await fetchBridgeAgents(url, token);
    return { type: 'agent.status', at: new Date().toISOString(), agents: computeStatuses(bridgeAgents) };
  } catch (err) {
    return { type: 'agent.status', at: new Date().toISOString(), agents: [], error: String(err?.message || err) };
  }
}

function startServer() {
  const url = process.env.BRIDGE_URL;
  const token = process.env.BRIDGE_TOKEN;
  const port = Number(process.env.STATUS_PORT || 8787);
  const pollMs = Number(process.env.STATUS_POLL_MS || 5000);

  let cache = { type: 'agent.status', at: new Date().toISOString(), agents: [] };
  const poll = async () => {
    cache = await refresh(url, token);
  };
  poll();
  const timer = setInterval(poll, pollMs);
  timer.unref?.();

  const server = createServer((req, res) => {
    if (req.url === '/status') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(cache));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  // Loopback only: the browser never reaches this except through Vite's
  // same-origin proxy, and it never binds beyond localhost.
  server.listen(port, '127.0.0.1');
  return server;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) startServer();
