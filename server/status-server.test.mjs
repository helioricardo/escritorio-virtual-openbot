import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { computeStatuses, createStatusServer, readAgentMessages } from './status-server.mjs';

function buildChatFixtureDb(dbPath) {
  const db = new Database(dbPath);
  db.exec(`
    CREATE TABLE projection_agents (agent_id TEXT PRIMARY KEY, sort_order INTEGER, agent_json TEXT);
    CREATE TABLE agent_usage_activity (agent_id TEXT, occurred_at TEXT);
    CREATE TABLE projection_threads (thread_id TEXT PRIMARY KEY, agent_id TEXT, title TEXT, active_turn_id TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE projection_turns (turn_id TEXT PRIMARY KEY, status TEXT);
    CREATE TABLE projection_thread_activities (thread_id TEXT, activity_type TEXT, created_at TEXT);
    CREATE TABLE projection_deliveries (message_id TEXT, recipient_agent_id TEXT, status TEXT, created_at TEXT);
    CREATE TABLE agent_waits (agent_id TEXT, woken_at TEXT);
    CREATE TABLE projection_provider_sessions (thread_id TEXT, state TEXT, updated_at TEXT, last_event_sequence INTEGER);
    CREATE TABLE projection_thread_messages (thread_id TEXT, message_id TEXT, author TEXT, item_type TEXT, created_at TEXT, ordinal INTEGER, message_json TEXT);
    CREATE TABLE projection_channel_tasks (task_id TEXT PRIMARY KEY, channel_id TEXT, task_json TEXT);
    CREATE TABLE projection_mailbox_messages (message_id TEXT PRIMARY KEY, sender_agent_id TEXT, reply_to_message_id TEXT, created_at TEXT, message_json TEXT);
  `);

  db.prepare('INSERT INTO projection_agents (agent_id, sort_order, agent_json) VALUES (?, ?, ?)').run(
    'agent-dev-1',
    0,
    JSON.stringify({ name: 'Dev' }),
  );
  db.prepare('INSERT INTO projection_agents (agent_id, sort_order, agent_json) VALUES (?, ?, ?)').run(
    'agent-wpp-1',
    1,
    JSON.stringify({ name: 'WhatsApp Orchestrator', title: 'Orquestrador de WhatsApp' }),
  );

  // Dev: thread principal + thread de canal (não deve vazar para a conversa direta)
  db.prepare('INSERT INTO projection_threads (thread_id, agent_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(
    'openbot-thread-agent-dev-1',
    'agent-dev-1',
    'Dev',
    '2026-12-01T10:00:00Z',
    '2026-12-06T10:00:00Z',
  );
  db.prepare('INSERT INTO projection_threads (thread_id, agent_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(
    'openbot-thread-channel-1',
    'agent-dev-1',
    'Escritório Openbot',
    '2026-12-02T10:00:00Z',
    '2026-12-06T11:00:00Z',
  );

  const insMsg = db.prepare(
    'INSERT INTO projection_thread_messages (thread_id, message_id, author, item_type, created_at, ordinal, message_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  // Mensagem de usuário
  insMsg.run(
    'openbot-thread-agent-dev-1',
    'm1',
    'user',
    null,
    '2026-12-06T10:00:00Z',
    1,
    JSON.stringify({ text: 'Oi Dev', source: 'user' }),
  );
  // Commentary intermediário (não deve aparecer no histórico de chat)
  insMsg.run(
    'openbot-thread-agent-dev-1',
    'm2',
    'assistant',
    'commentary',
    '2026-12-06T10:00:05Z',
    2,
    JSON.stringify({ text: 'Vou checar os arquivos...' }),
  );
  // Resposta final do assistente
  insMsg.run(
    'openbot-thread-agent-dev-1',
    'm3',
    'assistant',
    'final_answer',
    '2026-12-06T10:00:10Z',
    3,
    JSON.stringify({ text: 'Tudo pronto por aqui!' }),
  );
  // Disparo automático de rotina (não deve aparecer como mensagem do usuário)
  insMsg.run(
    'openbot-thread-agent-dev-1',
    'm4',
    'user',
    null,
    '2026-12-06T10:01:00Z',
    4,
    JSON.stringify({ text: 'Routine payload', source: 'routine' }),
  );
  // Mensagem na thread de canal (não deve aparecer na conversa direta)
  insMsg.run(
    'openbot-thread-channel-1',
    'm5',
    'assistant',
    'final_answer',
    '2026-12-06T11:00:00Z',
    1,
    JSON.stringify({ text: 'Mensagem de canal' }),
  );

  // WhatsApp Orchestrator: thread antiga de contato criada antes, e thread principal openbot-thread-<agentId>
  db.prepare('INSERT INTO projection_threads (thread_id, agent_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(
    'openbot-thread-contato-1',
    'agent-wpp-1',
    '+5511999999999',
    '2026-12-01T08:00:00Z',
    '2026-12-06T09:00:00Z',
  );
  db.prepare('INSERT INTO projection_threads (thread_id, agent_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(
    'openbot-thread-agent-wpp-1',
    'agent-wpp-1',
    'WhatsApp Orchestrator',
    '2026-12-01T09:00:00Z',
    '2026-12-06T08:00:00Z',
  );
  insMsg.run(
    'openbot-thread-contato-1',
    'mw1',
    'user',
    null,
    '2026-12-06T09:00:00Z',
    1,
    JSON.stringify({ text: 'Mensagem de outro contato', source: 'user' }),
  );
  insMsg.run(
    'openbot-thread-agent-wpp-1',
    'mw2',
    'assistant',
    'agentMessage',
    '2026-12-06T08:00:00Z',
    1,
    JSON.stringify({ text: 'Olá da thread principal' }),
  );

  db.close();
}

function startFakeRelay(handler) {
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null;
    handler(req, res, body);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function baseUrl(server) {
  const { port } = server.address();
  return `http://127.0.0.1:${port}`;
}

async function withServer(relayHandler, fn, serverOverrides = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'status-server-chat-'));
  const dbPath = join(dir, 'openbot.db');
  buildChatFixtureDb(dbPath);
  const relay = await startFakeRelay(relayHandler || ((_req, res) => { res.writeHead(404); res.end(); }));
  const server = createStatusServer({
    dbPath,
    pollMs: 60_000,
    relayUrl: baseUrl(relay),
    relaySecret: 'segredo-super-privado',
    ...serverOverrides,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await fn({ url: baseUrl(server), dir, dbPath, relay });
  } finally {
    server.close();
    relay.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

test('readAgentMessages lê apenas a thread principal do agente e filtra commentary/rotina', () => {
  const dir = mkdtempSync(join(tmpdir(), 'status-msg-unit-'));
  const dbPath = join(dir, 'openbot.db');
  try {
    buildChatFixtureDb(dbPath);
    const devHistory = readAgentMessages(dbPath, 'agent-dev-1');
    assert.equal(devHistory.agent, 'agent-dev-1');
    assert.deepEqual(
      devHistory.messages.map((m) => ({ role: m.role, text: m.text })),
      [
        { role: 'user', text: 'Oi Dev' },
        { role: 'assistant', text: 'Tudo pronto por aqui!' },
      ],
    );

    const wppHistory = readAgentMessages(dbPath, 'agent-wpp-1');
    assert.deepEqual(
      wppHistory.messages.map((m) => ({ role: m.role, text: m.text })),
      [{ role: 'assistant', text: 'Olá da thread principal' }],
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('histórico fica vazio quando o agente tem apenas uma conversa secundária', async () => {
  await withServer(null, async ({ url, dbPath }) => {
    const db = new Database(dbPath);
    db.prepare('DELETE FROM projection_threads WHERE thread_id = ?').run('openbot-thread-agent-wpp-1');
    db.close();

    const res = await fetch(`${url}/agents/agent-wpp-1/messages`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { agent: 'agent-wpp-1', threadId: null, messages: [] });
  });
});

test('GET /agents/:id/messages retorna histórico do agente e 404 para agente desconhecido', async () => {
  await withServer(null, async ({ url }) => {
    const res = await fetch(`${url}/agents/agent-wpp-1/messages`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.agent, 'agent-wpp-1');
    assert.equal(data.messages.length, 1);
    assert.equal(data.messages[0].text, 'Olá da thread principal');

    const notFound = await fetch(`${url}/agents/agent-desconhecido/messages`);
    assert.equal(notFound.status, 404);
  });
});

test('POST /agents/:id/messages envia ao relay com X-Relay-Secret sem expor o segredo', async () => {
  let receivedHeaders = null;
  let receivedBody = null;
  await withServer(
    (req, res, body) => {
      receivedHeaders = req.headers;
      receivedBody = body;
      res.writeHead(202, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ deliveryId: 'deliv-123', status: 'queued' }));
    },
    async ({ url }) => {
      const res = await fetch(`${url}/agents/agent-dev-1/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'Olá pelo escritório' }),
      });
      assert.equal(res.status, 202);
      const raw = await res.text();
      assert.ok(!raw.includes('segredo-super-privado'), 'segredo não pode aparecer na resposta');
      const data = JSON.parse(raw);
      assert.deepEqual(data, { deliveryId: 'deliv-123', status: 'queued', agent: 'agent-dev-1' });
      assert.equal(receivedHeaders['x-relay-secret'], 'segredo-super-privado');
      assert.deepEqual(receivedBody, { agentId: 'agent-dev-1', text: 'Olá pelo escritório' });
    },
  );
});

test('POST /agents/:id/messages rejeita confirmação do relay sem ID de entrega', async () => {
  await withServer(
    (_req, res) => {
      res.writeHead(202, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ deliveryId: null, status: 'queued' }));
    },
    async ({ url }) => {
      const res = await fetch(`${url}/agents/agent-dev-1/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'Oi' }),
      });
      assert.equal(res.status, 502);
      assert.deepEqual(await res.json(), { error: 'O relay não confirmou a entrega da mensagem.' });
    },
  );
});

test('POST /agents/:id/messages rejeita texto vazio e trata erro do relay sem vazar segredo', async () => {
  await withServer(
    (_req, res) => {
      res.writeHead(401, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'Segredo do relay ausente ou inválido.' }));
    },
    async ({ url }) => {
      const plainText = await fetch(`${url}/agents/agent-dev-1/messages`, {
        method: 'POST',
        body: JSON.stringify({ text: 'Oi' }),
      });
      assert.equal(plainText.status, 415);

      const bad = await fetch(`${url}/agents/agent-dev-1/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: '   ' }),
      });
      assert.equal(bad.status, 400);

      const fail = await fetch(`${url}/agents/agent-dev-1/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'Oi' }),
      });
      assert.equal(fail.status, 502);
      const body = await fail.text();
      assert.ok(!body.includes('segredo-super-privado'));
    },
  );
});

test('GET /agents/:id/deliveries/:deliveryId consulta entrega no relay', async () => {
  let requestedPath = null;
  await withServer(
    (req, res) => {
      requestedPath = req.url;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ deliveryId: 'deliv-123', status: 'completed', answer: 'Feito!', error: null }));
    },
    async ({ url }) => {
      const res = await fetch(`${url}/agents/agent-dev-1/deliveries/deliv-123`);
      assert.equal(res.status, 200);
      assert.equal(requestedPath, '/relay/deliveries/agent-dev-1/deliv-123');
      const data = await res.json();
      assert.deepEqual(data, { deliveryId: 'deliv-123', status: 'completed', answer: 'Feito!', error: null });
    },
  );
});

test('retorna 503 quando RELAY_URL/RELAY_SHARED_SECRET não estão configurados', async () => {
  await withServer(
    null,
    async ({ url }) => {
      const res = await fetch(`${url}/agents/agent-dev-1/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'Oi' }),
      });
      assert.equal(res.status, 503);
    },
    { relayUrl: '', relaySecret: '' },
  );
});

test('lê segredo de arquivo quando configurado por relaySecretFile', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'status-secret-file-'));
  const secretFile = join(dir, 'secret');
  writeFileSync(secretFile, 'segredo-do-arquivo\n');
  let gotSecret = null;
  try {
    await withServer(
      (req, res) => {
        gotSecret = req.headers['x-relay-secret'];
        res.writeHead(202, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ deliveryId: 'd1', status: 'queued' }));
      },
      async ({ url }) => {
        const res = await fetch(`${url}/agents/agent-dev-1/messages`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: 'Oi' }),
        });
        assert.equal(res.status, 202);
        assert.equal(gotSecret, 'segredo-do-arquivo');
      },
      { relaySecret: '', relaySecretFile: secretFile },
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Issue #62: cadastro dinâmico agente↔sala. O fixture (buildChatFixtureDb)
// tem agent-dev-1 ("Dev") e agent-wpp-1 ("WhatsApp Orchestrator") — o
// registro inicial abaixo só cadastra o primeiro, deixando o segundo como
// "agente novo" e um terceiro id fictício como "cadastrado mas removido".
async function withRegistry(initialEntries, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'status-registry-'));
  const registryPath = join(dir, 'agentes-cadastrados.json');
  writeFileSync(registryPath, JSON.stringify(initialEntries));
  try {
    await withServer(null, (ctx) => fn({ ...ctx, registryPath }), { registryPath });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('GET /status relata agente novo (sem cadastro) e agente removido (cadastrado, ausente do banco)', async () => {
  await withRegistry(
    [
      { id: 'agent-dev-1', name: 'Dev', room: 'tech' },
      { id: 'agent-fantasma', name: 'Fantasma', room: 'tech' },
    ],
    async ({ url }) => {
      const res = await fetch(`${url}/status`);
      const body = await res.json();
      assert.deepEqual(body.registryDiff.unregistered, [{ id: 'agent-wpp-1', name: 'WhatsApp Orchestrator' }]);
      assert.deepEqual(body.registryDiff.missing, [{ id: 'agent-fantasma', name: 'Fantasma', room: 'tech' }]);
    },
  );
});

test('POST /registry/assign cadastra o agente novo na sala escolhida e some do diff', async () => {
  await withRegistry([{ id: 'agent-dev-1', name: 'Dev', room: 'tech' }], async ({ url, registryPath }) => {
    const res = await fetch(`${url}/registry/assign`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ agentId: 'agent-wpp-1', name: 'WhatsApp Orchestrator', room: 'cowork' }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body.registryDiff.unregistered, []);

    const onDisk = JSON.parse(readFileSync(registryPath, 'utf8'));
    assert.equal(onDisk.length, 2);
    assert.deepEqual(onDisk[0], { id: 'agent-dev-1', name: 'Dev', room: 'tech' });
    assert.equal(onDisk[1].id, 'agent-wpp-1');
    assert.equal(onDisk[1].name, 'WhatsApp Orchestrator');
    assert.equal(onDisk[1].room, 'cowork');
    // Issue #62 (3ª rodada): a paleta visual sorteada (p) é gravada no cadastro
    // na criação e nunca mais muda — sem "shirt" (camisa continua vindo da
    // cor real capturada no OpenBot, issue #41). 6ª rodada: característica
    // fica em `profile` (mesmo esquema dos 9 fixos), não solta na entrada.
    const p = onDisk[1].profile?.p;
    assert.ok(p, 'paleta (profile.p) deve ser gravada no cadastro na criação');
    assert.equal(onDisk[1].p, undefined);
    assert.equal(p.shirt, undefined);
    assert.ok('pants' in p);
    assert.ok('skin' in p);
    assert.ok('hair' in p);
    assert.ok('style' in p);
  });
});

test('POST /registry/assign reaproveita a paleta já sorteada ao trocar a sala do mesmo agente', async () => {
  await withRegistry([], async ({ url, registryPath }) => {
    const first = await fetch(`${url}/registry/assign`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ agentId: 'agent-wpp-1', name: 'WhatsApp Orchestrator', room: 'cowork' }),
    });
    assert.equal(first.status, 200);
    const afterFirst = JSON.parse(readFileSync(registryPath, 'utf8'));
    const palette = afterFirst.find((entry) => entry.id === 'agent-wpp-1').profile.p;

    const second = await fetch(`${url}/registry/assign`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ agentId: 'agent-wpp-1', name: 'WhatsApp Orchestrator', room: 'tech' }),
    });
    assert.equal(second.status, 200);
    const afterSecond = JSON.parse(readFileSync(registryPath, 'utf8'));
    const entry = afterSecond.find((e) => e.id === 'agent-wpp-1');
    assert.equal(entry.room, 'tech');
    assert.deepEqual(entry.profile.p, palette, 'a paleta não deve mudar ao trocar de sala');
  });
});

test('POST /registry/assign não copia status antigo para o cadastro (status não é característica)', async () => {
  await withRegistry(
    [{ id: 'agent-wpp-1', name: 'WhatsApp Orchestrator', room: 'cowork', profile: { role: 'Antigo', p: { pants: '#2c2838' } }, status: { status: 'working', act: 'x' } }],
    async ({ url, registryPath }) => {
      const res = await fetch(`${url}/registry/assign`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ agentId: 'agent-wpp-1', name: 'WhatsApp Orchestrator', room: 'tech' }),
      });
      assert.equal(res.status, 200);
      const [entry] = JSON.parse(readFileSync(registryPath, 'utf8'));
      assert.deepEqual(entry.profile.p, { pants: '#2c2838' });
      assert.equal(entry.status, undefined);
    },
  );
});

// Nome e cargo vêm do OpenBot pelo id: um agente renomeado no OpenBot (cadastro
// ainda com o nome antigo) continua com status e conversa, e o cadastro recebe
// o nome novo e o title como cargo.
test('agente renomeado no OpenBot: /status casa pelo id e grava name e cargo no cadastro', async () => {
  await withRegistry(
    [
      { id: 'agent-dev-1', name: 'Dev Antigo', room: 'tech' },
      { id: 'agent-wpp-1', name: 'Nome Antigo', room: 'cowork', profile: { slug: 'whatsapp', role: 'Coworking', p: { shirt: '#2f9e63' } } },
    ],
    async ({ url, registryPath }) => {
      const body = await (await fetch(`${url}/status`)).json();
      const wpp = body.agents.find((a) => a.id === 'agent-wpp-1');
      assert.equal(wpp.name, 'WhatsApp Orchestrator');
      const dev = body.agents.find((a) => a.id === 'agent-dev-1');
      assert.equal(dev.name, 'Dev');
      // Status e cor seguem o id mesmo com o nome do cadastro desatualizado.
      const [renamed] = computeStatuses(
        [{ id: 'agent-dev-1', name: 'Dev Novo', phase: 'working', avatarColor: '#123456' }],
        [{ id: 'agent-dev-1', name: 'Dev Antigo' }],
      );
      assert.equal(renamed.status, 'working');
      assert.equal(renamed.avatarColor, '#123456');
      assert.deepEqual(body.registryDiff.unregistered, []);
      const onDisk = JSON.parse(readFileSync(registryPath, 'utf8'));
      assert.deepEqual(onDisk[1], { id: 'agent-wpp-1', name: 'WhatsApp Orchestrator', room: 'cowork', profile: { slug: 'whatsapp', role: 'Orquestrador de WhatsApp', p: { shirt: '#2f9e63' } } });
      assert.deepEqual(onDisk[0], { id: 'agent-dev-1', name: 'Dev', room: 'tech' }, 'sem title no OpenBot: só o nome muda');
      const history = await fetch(`${url}/agents/agent-wpp-1/messages`);
      assert.equal(history.status, 200);
    },
  );
});

test('POST /registry/assign rejeita sala fora das 6 salas da cena', async () => {
  await withRegistry([], async ({ url }) => {
    const res = await fetch(`${url}/registry/assign`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ agentId: 'agent-wpp-1', name: 'WhatsApp Orchestrator', room: 'garagem' }),
    });
    assert.equal(res.status, 400);
  });
});

test('POST /registry/remove confirma a remoção de um agente que não existe mais no OpenBot', async () => {
  await withRegistry(
    [
      { id: 'agent-dev-1', name: 'Dev', room: 'tech' },
      { id: 'agent-fantasma', name: 'Fantasma', room: 'tech' },
    ],
    async ({ url, registryPath }) => {
      const res = await fetch(`${url}/registry/remove`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ agentId: 'agent-fantasma' }),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.deepEqual(body.registryDiff.missing, []);

      const onDisk = JSON.parse(readFileSync(registryPath, 'utf8'));
      assert.deepEqual(onDisk, [{ id: 'agent-dev-1', name: 'Dev', room: 'tech' }]);
    },
  );
});
