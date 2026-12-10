import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readAgentRegistry, writeAgentRegistry, diffAgentRegistry, syncRegistryFromOpenBot, ROOMS } from './agent-registry.mjs';

function withTmpDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'agent-registry-'));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('ROOMS lista as 6 salas da cena', () => {
  assert.deepEqual(ROOMS, ['helio', 'bot', 'lounge', 'tech', 'areas', 'cowork']);
});

test('readAgentRegistry lê o array do arquivo', () => {
  withTmpDir((dir) => {
    const path = join(dir, 'reg.json');
    writeFileSync(path, JSON.stringify([{ id: 'agent-1', name: 'Dev', room: 'tech' }]));
    assert.deepEqual(readAgentRegistry(path), [{ id: 'agent-1', name: 'Dev', room: 'tech' }]);
  });
});

test('readAgentRegistry devolve [] quando o arquivo não existe ou está inválido', () => {
  withTmpDir((dir) => {
    assert.deepEqual(readAgentRegistry(join(dir, 'nao-existe.json')), []);
    const path = join(dir, 'invalido.json');
    writeFileSync(path, 'isto não é json');
    assert.deepEqual(readAgentRegistry(path), []);
  });
});

test('writeAgentRegistry grava de forma atômica e o conteúdo é lido de volta igual', () => {
  withTmpDir((dir) => {
    const path = join(dir, 'reg.json');
    const entries = [{ id: 'agent-1', name: 'Dev', room: 'tech' }];
    writeAgentRegistry(path, entries);
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), entries);
    assert.deepEqual(readAgentRegistry(path), entries);
  });
});

test('diffAgentRegistry acha agente real sem cadastro (unregistered)', () => {
  const registry = [{ id: 'agent-1', name: 'Dev', room: 'tech' }];
  const live = [
    { id: 'agent-1', name: 'Dev' },
    { id: 'agent-2', name: 'X' },
  ];
  assert.deepEqual(diffAgentRegistry(registry, live), {
    unregistered: [{ id: 'agent-2', name: 'X' }],
    missing: [],
  });
});

test('diffAgentRegistry acha agente cadastrado que não existe mais (missing)', () => {
  const registry = [
    { id: 'agent-1', name: 'Dev', room: 'tech' },
    { id: 'agent-2', name: 'Fantasma', room: 'areas' },
  ];
  const live = [{ id: 'agent-1', name: 'Dev' }];
  assert.deepEqual(diffAgentRegistry(registry, live), {
    unregistered: [],
    missing: [{ id: 'agent-2', name: 'Fantasma', room: 'areas' }],
  });
});

test('diffAgentRegistry sem diferença nenhuma devolve as duas listas vazias', () => {
  const registry = [{ id: 'agent-1', name: 'Dev', room: 'tech' }];
  const live = [{ id: 'agent-1', name: 'Dev' }];
  assert.deepEqual(diffAgentRegistry(registry, live), { unregistered: [], missing: [] });
});

// Issue #62: o formato { _help, agents } da 6ª rodada continua lido, mas a
// documentação saiu do JSON (docs/agentes-cadastrados.md): o servidor grava
// sempre a lista simples, sem _help.
test('readAgentRegistry lê a lista "agents" do formato { _help, agents } e ignora _help', () => {
  withTmpDir((dir) => {
    const path = join(dir, 'reg.json');
    writeFileSync(path, JSON.stringify({ _help: { salas: ['tech'] }, agents: [{ id: 'agent-1', name: 'Dev', room: 'tech' }] }));
    assert.deepEqual(readAgentRegistry(path), [{ id: 'agent-1', name: 'Dev', room: 'tech' }]);
  });
});

test('writeAgentRegistry grava a lista simples e descarta o _help de um arquivo antigo', () => {
  withTmpDir((dir) => {
    const path = join(dir, 'reg.json');
    writeFileSync(path, JSON.stringify({ _help: { salas: ['tech', 'cowork'] }, agents: [] }));
    const entries = [{ id: 'agent-1', name: 'Dev', room: 'tech' }];
    writeAgentRegistry(path, entries);
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), entries);
  });
});

// Nome e cargo vêm do OpenBot (casando SEMPRE pelo id), como a camisa (#41):
// o servidor grava no cadastro só quando algo mudou.
test('syncRegistryFromOpenBot atualiza name e profile.role pelo id do OpenBot', () => {
  const registry = [
    { id: 'agent-1', name: 'WhatsApp Orchestrator', room: 'cowork', profile: { slug: 'whatsapp', role: 'Coworking', p: { shirt: '#2f9e63' } } },
    { id: 'agent-2', name: 'Bot', room: 'bot' },
  ];
  const live = [
    { id: 'agent-2', name: 'Bot', title: 'Chefe de Gabinete Digital' },
    { id: 'agent-1', name: 'WhatsApp', title: 'Especialista no WhatsApp' },
  ];
  const { entries, changed } = syncRegistryFromOpenBot(registry, live);
  assert.equal(changed, true);
  assert.deepEqual(entries, [
    { id: 'agent-1', name: 'WhatsApp', room: 'cowork', profile: { slug: 'whatsapp', role: 'Especialista no WhatsApp', p: { shirt: '#2f9e63' } } },
    { id: 'agent-2', name: 'Bot', room: 'bot', profile: { role: 'Chefe de Gabinete Digital' } },
  ]);
  assert.equal(registry[0].name, 'WhatsApp Orchestrator', 'não muta a lista recebida');
});

test('syncRegistryFromOpenBot mantém o gravado sem title, sem agente vivo ou com nome vazio', () => {
  const registry = [
    { id: 'agent-1', name: 'Dev', room: 'tech', profile: { role: 'Engenheiro' } },
    { id: 'agent-2', name: 'Fantasma', room: 'tech', profile: { role: 'Antigo' } },
  ];
  const live = [{ id: 'agent-1', name: '', title: null }, { id: 'agent-9', name: 'Fantasma', title: 'Outro' }];
  const { entries, changed } = syncRegistryFromOpenBot(registry, live);
  assert.equal(changed, false);
  assert.deepEqual(entries, registry);
});
