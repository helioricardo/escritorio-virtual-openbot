import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRelayServer } from '../relay.mjs';

// Sobe uma API fake de automação do OpenBot (mesmo contrato real: POST
// /v1/agents/:id/messages -> 202 com deliveries[]; GET
// /v1/agents/:id/deliveries/:id -> 200 com status/answer/error) para testar
// o relay sem depender do OpenBot de verdade.
function startFakeAutomation(handler) {
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null;
    handler(req, res, body);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function startRelay(config) {
  const server = createRelayServer(config);
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function baseUrl(server) {
  const { port } = server.address();
  return `http://127.0.0.1:${port}`;
}

async function withFixture(automationHandler, configOverrides, fn) {
  const automation = await startFakeAutomation(automationHandler);
  const auditEntries = [];
  const config = {
    sharedSecret: 'segredo-de-teste',
    automationUrl: baseUrl(automation),
    automationToken: 'token-super-secreto-do-openbot',
    allowedAgentIds: new Set(['agent-permitido']),
    auditLog: (entry) => auditEntries.push(entry),
    ...configOverrides,
  };
  const relay = await startRelay(config);
  try {
    await fn({ relay, automation, auditEntries, config });
  } finally {
    relay.close();
    automation.close();
  }
}

test('sem o header do segredo, responde 401 e não chama o OpenBot', async () => {
  let automationCalled = false;
  await withFixture((req, res) => { automationCalled = true; res.writeHead(200); res.end('{}'); }, {}, async ({ relay }) => {
    const res = await fetch(`${baseUrl(relay)}/relay/messages`, {
      method: 'POST',
      body: JSON.stringify({ agentId: 'agent-permitido', text: 'oi' }),
    });
    assert.equal(res.status, 401);
    assert.equal(automationCalled, false);
  });
});

test('com segredo errado, responde 401', async () => {
  await withFixture(() => {}, {}, async ({ relay }) => {
    const res = await fetch(`${baseUrl(relay)}/relay/messages`, {
      method: 'POST',
      headers: { 'x-relay-secret': 'segredo-errado', 'content-type': 'application/json' },
      body: JSON.stringify({ agentId: 'agent-permitido', text: 'oi' }),
    });
    assert.equal(res.status, 401);
  });
});

test('agente fora da lista permitida é recusado sem chamar o OpenBot', async () => {
  let automationCalled = false;
  await withFixture((req, res) => { automationCalled = true; res.writeHead(200); res.end('{}'); }, {}, async ({ relay, auditEntries }) => {
    const res = await fetch(`${baseUrl(relay)}/relay/messages`, {
      method: 'POST',
      headers: { 'x-relay-secret': 'segredo-de-teste', 'content-type': 'application/json' },
      body: JSON.stringify({ agentId: 'agent-nao-permitido', text: 'oi' }),
    });
    assert.equal(res.status, 403);
    assert.equal(automationCalled, false);
    assert.ok(auditEntries.some((e) => e.result === 'not-allowed'));
  });
});

test('text ausente ou vazio é rejeitado com 400', async () => {
  await withFixture(() => {}, {}, async ({ relay }) => {
    const res = await fetch(`${baseUrl(relay)}/relay/messages`, {
      method: 'POST',
      headers: { 'x-relay-secret': 'segredo-de-teste', 'content-type': 'application/json' },
      body: JSON.stringify({ agentId: 'agent-permitido', text: '   ' }),
    });
    assert.equal(res.status, 400);
  });
});

test('envio bem-sucedido repassa só deliveryId e status, nunca o token', async () => {
  await withFixture((req, res, body) => {
    assert.equal(req.headers.authorization, 'Bearer token-super-secreto-do-openbot');
    assert.equal(body.text, 'Olá agente');
    res.writeHead(202, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ messageId: 'm1', deliveries: [{ id: 'd1', recipientAgentId: 'agent-permitido', status: 'queued' }] }));
  }, {}, async ({ relay, auditEntries }) => {
    const res = await fetch(`${baseUrl(relay)}/relay/messages`, {
      method: 'POST',
      headers: { 'x-relay-secret': 'segredo-de-teste', 'content-type': 'application/json' },
      body: JSON.stringify({ agentId: 'agent-permitido', text: 'Olá agente' }),
    });
    const text = await res.text();
    assert.equal(res.status, 202);
    assert.deepEqual(JSON.parse(text), { deliveryId: 'd1', status: 'queued' });
    assert.ok(!text.includes('token-super-secreto-do-openbot'));
    assert.ok(auditEntries.every((e) => !JSON.stringify(e).includes('token-super-secreto')));
  });
});

test('envio inclui clientMessageId (UUID), exigido pela API de automação do OpenBot', async () => {
  const seenClientMessageIds = [];
  await withFixture((req, res, body) => {
    seenClientMessageIds.push(body.clientMessageId);
    res.writeHead(202, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ deliveries: [{ id: 'd1', status: 'queued' }] }));
  }, {}, async ({ relay }) => {
    const fire = () => fetch(`${baseUrl(relay)}/relay/messages`, {
      method: 'POST',
      headers: { 'x-relay-secret': 'segredo-de-teste', 'content-type': 'application/json' },
      body: JSON.stringify({ agentId: 'agent-permitido', text: 'oi' }),
    });
    await fire();
    await fire();

    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    assert.equal(seenClientMessageIds.length, 2);
    for (const id of seenClientMessageIds) assert.match(id, uuidPattern);
    assert.notEqual(seenClientMessageIds[0], seenClientMessageIds[1]);
  });
});

test('consulta de entrega repassa status/answer/error filtrados', async () => {
  await withFixture((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id: 'd1', status: 'completed', answer: 'pronto', error: null, turnId: 'interno-nao-deveria-importar' }));
  }, {}, async ({ relay }) => {
    const res = await fetch(`${baseUrl(relay)}/relay/deliveries/agent-permitido/d1`, {
      headers: { 'x-relay-secret': 'segredo-de-teste' },
    });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(json, { deliveryId: 'd1', status: 'completed', answer: 'pronto', error: null });
  });
});

test('401 do OpenBot (token do proxy errado) nunca aparece bruto na resposta', async () => {
  await withFixture((req, res) => {
    res.writeHead(401, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'invalid_token', hint: 'detalhe interno que não deve ir ao chamador' }));
  }, {}, async ({ relay, auditEntries }) => {
    const res = await fetch(`${baseUrl(relay)}/relay/messages`, {
      method: 'POST',
      headers: { 'x-relay-secret': 'segredo-de-teste', 'content-type': 'application/json' },
      body: JSON.stringify({ agentId: 'agent-permitido', text: 'oi' }),
    });
    const text = await res.text();
    assert.equal(res.status, 502);
    assert.ok(!text.includes('invalid_token'));
    assert.ok(!text.includes('detalhe interno'));
    assert.ok(auditEntries.some((e) => e.result === 'upstream-error' && e.upstreamStatus === 401));
  });
});

test('404 do OpenBot (agente/entrega inexistente) é traduzido', async () => {
  await withFixture((req, res) => {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'not_found' }));
  }, {}, async ({ relay }) => {
    const res = await fetch(`${baseUrl(relay)}/relay/deliveries/agent-permitido/inexistente`, {
      headers: { 'x-relay-secret': 'segredo-de-teste' },
    });
    assert.equal(res.status, 404);
    const text = await res.text();
    assert.ok(!text.includes('not_found'));
  });
});

test('OpenBot inalcançável (erro de rede) não expõe detalhe interno nem o token', async () => {
  await withFixture(() => {}, { automationUrl: 'http://127.0.0.1:1' }, async ({ relay }) => {
    const res = await fetch(`${baseUrl(relay)}/relay/messages`, {
      method: 'POST',
      headers: { 'x-relay-secret': 'segredo-de-teste', 'content-type': 'application/json' },
      body: JSON.stringify({ agentId: 'agent-permitido', text: 'oi' }),
    });
    const text = await res.text();
    assert.equal(res.status, 502);
    assert.ok(!text.includes('token-super-secreto-do-openbot'));
    assert.ok(!text.toLowerCase().includes('econnrefused'));
  });
});

test('nenhuma resposta inclui cabeçalhos de CORS', async () => {
  await withFixture((req, res) => { res.writeHead(202); res.end('{"deliveries":[]}'); }, {}, async ({ relay }) => {
    const res = await fetch(`${baseUrl(relay)}/relay/messages`, {
      method: 'POST',
      headers: { 'x-relay-secret': 'segredo-de-teste', 'content-type': 'application/json' },
      body: JSON.stringify({ agentId: 'agent-permitido', text: 'oi' }),
    });
    assert.equal(res.headers.get('access-control-allow-origin'), null);

    const preflight = await fetch(`${baseUrl(relay)}/relay/messages`, { method: 'OPTIONS' });
    assert.equal(preflight.status, 404);
    assert.equal(preflight.headers.get('access-control-allow-origin'), null);
  });
});

test('rota desconhecida dá 404', async () => {
  await withFixture(() => {}, {}, async ({ relay }) => {
    const res = await fetch(`${baseUrl(relay)}/nao-existe`, { headers: { 'x-relay-secret': 'segredo-de-teste' } });
    assert.equal(res.status, 404);
  });
});

// Issue #62: allowedAgentIds pode vir de config.agentsFile (o mesmo cadastro
// versionado que o status-server.mjs escreve), relido a cada chamada — sem
// precisar reiniciar o relay quando Hélio cadastra um agente novo.
function withAgentsFile(initialEntries, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'relay-agents-file-'));
  const agentsFile = join(dir, 'agentes-cadastrados.json');
  writeFileSync(agentsFile, JSON.stringify(initialEntries));
  return (async () => {
    try {
      await fn({ agentsFile, writeEntries: (entries) => writeFileSync(agentsFile, JSON.stringify(entries)) });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  })();
}

test('com agentsFile, agente cadastrado no arquivo é permitido mesmo sem allowedAgentIds', async () => {
  await withAgentsFile([{ id: 'agent-no-arquivo', name: 'Dev', room: 'tech' }], async ({ agentsFile }) => {
    await withFixture(
      (req, res) => { res.writeHead(202); res.end('{"deliveries":[{"id":"d1","status":"queued"}]}'); },
      { agentsFile, allowedAgentIds: new Set() },
      async ({ relay }) => {
        const res = await fetch(`${baseUrl(relay)}/relay/messages`, {
          method: 'POST',
          headers: { 'x-relay-secret': 'segredo-de-teste', 'content-type': 'application/json' },
          body: JSON.stringify({ agentId: 'agent-no-arquivo', text: 'oi' }),
        });
        assert.equal(res.status, 202);
      },
    );
  });
});

test('com agentsFile, um agente fora dele é recusado mesmo que já tenha sido permitido antes', async () => {
  await withAgentsFile([{ id: 'agent-no-arquivo', name: 'Dev', room: 'tech' }], async ({ agentsFile }) => {
    await withFixture(() => {}, { agentsFile, allowedAgentIds: new Set() }, async ({ relay }) => {
      const res = await fetch(`${baseUrl(relay)}/relay/messages`, {
        method: 'POST',
        headers: { 'x-relay-secret': 'segredo-de-teste', 'content-type': 'application/json' },
        body: JSON.stringify({ agentId: 'agent-fora-do-arquivo', text: 'oi' }),
      });
      assert.equal(res.status, 403);
    });
  });
});

test('com agentsFile, um agente cadastrado depois do relay já no ar passa a ser permitido sem reinício', async () => {
  await withAgentsFile([], async ({ agentsFile, writeEntries }) => {
    await withFixture(
      (req, res) => { res.writeHead(202); res.end('{"deliveries":[{"id":"d1","status":"queued"}]}'); },
      { agentsFile, allowedAgentIds: new Set() },
      async ({ relay }) => {
        const before = await fetch(`${baseUrl(relay)}/relay/messages`, {
          method: 'POST',
          headers: { 'x-relay-secret': 'segredo-de-teste', 'content-type': 'application/json' },
          body: JSON.stringify({ agentId: 'agent-novo', text: 'oi' }),
        });
        assert.equal(before.status, 403);

        writeEntries([{ id: 'agent-novo', name: 'X', room: 'tech' }]);

        const after = await fetch(`${baseUrl(relay)}/relay/messages`, {
          method: 'POST',
          headers: { 'x-relay-secret': 'segredo-de-teste', 'content-type': 'application/json' },
          body: JSON.stringify({ agentId: 'agent-novo', text: 'oi' }),
        });
        assert.equal(after.status, 202);
      },
    );
  });
});
