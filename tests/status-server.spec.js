import { test, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { computeStatuses } from '../server/status-server.mjs';

// Builds a disposable in-memory SQLite database shaped like the real OpenBot
// schema, so computeStatuses() can be exercised without touching the
// production openbot.db.
function fixtureDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE projection_agents (agent_id TEXT, thread_id TEXT, agent_json TEXT);
    CREATE TABLE projection_turns (turn_id TEXT, thread_id TEXT, status TEXT);
    CREATE TABLE projection_deliveries (delivery_id TEXT, recipient_agent_id TEXT, status TEXT);
  `);
  return db;
}

test('agente com turno em execução no próprio thread é "working"', () => {
  const db = fixtureDb();
  db.prepare("INSERT INTO projection_agents VALUES ('a1','thread-1','{\"name\":\"Dev\"}')").run();
  db.prepare("INSERT INTO projection_turns VALUES ('t1','thread-1','running')").run();
  const [status] = computeStatuses(db, ['Dev']);
  expect(status).toEqual({ name: 'Dev', status: 'working' });
  db.close();
});

test('agente sem turno em execução mas com entrega na fila é "queued"', () => {
  const db = fixtureDb();
  db.prepare("INSERT INTO projection_agents VALUES ('a1','thread-1','{\"name\":\"QA\"}')").run();
  db.prepare("INSERT INTO projection_deliveries VALUES ('d1','a1','queued')").run();
  const [status] = computeStatuses(db, ['QA']);
  expect(status).toEqual({ name: 'QA', status: 'queued' });
  db.close();
});

test('agente sem turno rodando e sem entrega na fila é "ready"', () => {
  const db = fixtureDb();
  db.prepare("INSERT INTO projection_agents VALUES ('a1','thread-1','{\"name\":\"Design\"}')").run();
  db.prepare("INSERT INTO projection_turns VALUES ('t1','thread-1','completed')").run();
  const [status] = computeStatuses(db, ['Design']);
  expect(status).toEqual({ name: 'Design', status: 'ready' });
  db.close();
});

test('agente sem correspondência em projection_agents é "unknown"', () => {
  const db = fixtureDb();
  const [status] = computeStatuses(db, ['Fantasma']);
  expect(status).toEqual({ name: 'Fantasma', status: 'unknown' });
  db.close();
});

test('turno em execução de outro thread não contamina o agente', () => {
  const db = fixtureDb();
  db.prepare("INSERT INTO projection_agents VALUES ('a1','thread-1','{\"name\":\"Bot\"}')").run();
  db.prepare("INSERT INTO projection_turns VALUES ('t1','thread-2','running')").run();
  const [status] = computeStatuses(db, ['Bot']);
  expect(status).toEqual({ name: 'Bot', status: 'ready' });
  db.close();
});

test('agente sem thread_id (ex.: WhatsApp Orchestrator) nunca é "working"', () => {
  const db = fixtureDb();
  db.prepare("INSERT INTO projection_agents VALUES ('a1',NULL,'{\"name\":\"WhatsApp Orchestrator\"}')").run();
  const [status] = computeStatuses(db, ['WhatsApp Orchestrator']);
  expect(status.status).not.toBe('working');
  db.close();
});

test('agent_json malformado é ignorado sem derrubar a consulta', () => {
  const db = fixtureDb();
  db.prepare("INSERT INTO projection_agents VALUES ('a1','thread-1','not json')").run();
  const result = computeStatuses(db, ['Dev']);
  expect(result).toEqual([{ name: 'Dev', status: 'unknown' }]);
  db.close();
});
