import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readAgentRegistry, writeAgentRegistry, diffAgentRegistry, ROOMS } from './agent-registry.mjs';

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

// Issue #62 (6ª rodada): o arquivo de cadastro passou a ser um objeto
// { _help, agents } — o bloco de ajuda (_help) vive no próprio arquivo,
// ignorado pelo código, e sobrevive às regravações do servidor.
test('readAgentRegistry lê a lista "agents" do formato { _help, agents } e ignora _help', () => {
  withTmpDir((dir) => {
    const path = join(dir, 'reg.json');
    writeFileSync(path, JSON.stringify({ _help: { salas: ['tech'] }, agents: [{ id: 'agent-1', name: 'Dev', room: 'tech' }] }));
    assert.deepEqual(readAgentRegistry(path), [{ id: 'agent-1', name: 'Dev', room: 'tech' }]);
  });
});

test('writeAgentRegistry preserva o bloco _help ao regravar a lista de agentes', () => {
  withTmpDir((dir) => {
    const path = join(dir, 'reg.json');
    const help = { salas: ['tech', 'cowork'] };
    writeFileSync(path, JSON.stringify({ _help: help, agents: [] }));
    const entries = [{ id: 'agent-1', name: 'Dev', room: 'tech' }];
    writeAgentRegistry(path, entries);
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), { _help: help, agents: entries });
  });
});
