import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

// Names as they appear in the office scene (src/main.js `agents`), matched
// against each agent's display name in OpenBot's own database.
export const OFFICE_NAMES = ['Bot', 'Tech', 'Design', 'Dev', 'QA', 'DevOps', 'Financeiro', 'WhatsApp Orchestrator', 'Domus', 'Curador Digital'];

// Pure mapping function, independent of the HTTP server, so it can run
// against a disposable fixture database in tests without touching the real
// OpenBot database or starting a listener.
export function computeStatuses(db, officeNames = OFFICE_NAMES) {
  const byName = new Map();
  for (const row of db.prepare('SELECT agent_id, thread_id, agent_json FROM projection_agents').all()) {
    let name;
    try {
      name = JSON.parse(row.agent_json)?.name;
    } catch {
      // Malformed agent_json: skip this row rather than fail the whole poll.
    }
    if (name) byName.set(name, { agentId: row.agent_id, threadId: row.thread_id });
  }
  const runningThreads = new Set(
    db.prepare("SELECT DISTINCT thread_id FROM projection_turns WHERE status = 'running'").all().map((r) => r.thread_id),
  );
  const queuedAgents = new Set(
    db.prepare("SELECT DISTINCT recipient_agent_id FROM projection_deliveries WHERE status = 'queued'").all().map((r) => r.recipient_agent_id),
  );
  return officeNames.map((name) => {
    const match = byName.get(name);
    if (!match) return { name, status: 'unknown' };
    const working = Boolean(match.threadId) && runningThreads.has(match.threadId);
    const queued = !working && queuedAgents.has(match.agentId);
    return { name, status: working ? 'working' : queued ? 'queued' : 'ready' };
  });
}

function refresh(dbPath) {
  let db;
  try {
    // Short-lived, read-only connection per poll: no open transaction, no
    // writes, and no schema changes to OpenBot's own database.
    db = new DatabaseSync(`file:${dbPath}?mode=ro`, { readOnly: true });
    return { type: 'agent.status', at: new Date().toISOString(), agents: computeStatuses(db) };
  } catch (err) {
    return { type: 'agent.status', at: new Date().toISOString(), agents: [], error: String(err?.message || err) };
  } finally {
    db?.close();
  }
}

function startServer() {
  const dbPath = process.env.OPENBOT_DB_PATH || '/var/lib/openbot/.config/OpenBot/openbot.db';
  const port = Number(process.env.STATUS_PORT || 8787);
  const pollMs = Number(process.env.STATUS_POLL_MS || 5000);

  let cache = refresh(dbPath);
  const timer = setInterval(() => {
    cache = refresh(dbPath);
  }, pollMs);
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
