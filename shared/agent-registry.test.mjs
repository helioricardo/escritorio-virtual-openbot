import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readAgentRegistry, writeAgentRegistry, diffAgentRegistry, syncRegistryFromOpenBot, firstFreeDeskIndex, fillMissingDeskIndexes, DESK_COUNT, ROOMS } from './agent-registry.mjs';
import { generatePalette, generateDistinctPalette, sameLook } from './agent-palette.mjs';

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

// Issue #82: profile.role com acentos (cargo do OpenBot sincronizado por
// syncRegistryFromOpenBot) precisa sobreviver à gravação/leitura do arquivo
// sem virar mojibake (padrão visto no ambiente de validação: UTF-8 lido como
// Latin-1 e regravado, ex. "Código" -> "CÃ³digo"). Confere o conteúdo
// decodificado e os bytes UTF-8 crus do arquivo, para pegar uma regressão
// em qualquer ponto da cadeia escrita→disco→leitura.
test('writeAgentRegistry/readAgentRegistry preservam profile.role acentuado sem mojibake (issue #82)', () => {
  withTmpDir((dir) => {
    const path = join(dir, 'reg.json');
    const roles = {
      'agent-qa': 'QA e Revisor de Código',
      'agent-curador': 'Arquitetura da Informação e Governança do Conhecimento',
      'agent-domus': 'Especialista no Home Assistant e Automação Residencial',
    };
    const registry = Object.keys(roles).map((id) => ({ id, name: id, room: 'tech', profile: { deskIndex: 0 } }));
    const live = Object.entries(roles).map(([id, title]) => ({ id, name: id, title }));
    const { entries: synced } = syncRegistryFromOpenBot(registry, live);
    writeAgentRegistry(path, synced);

    const rawBytes = readFileSync(path);
    assert.ok(Buffer.from('Código', 'utf8').length > 'Código'.length, 'sanity: "ó" ocupa mais de 1 byte em utf8');
    for (const title of Object.values(roles)) {
      assert.ok(rawBytes.includes(Buffer.from(title, 'utf8')), `bytes utf-8 de "${title}" ausentes no arquivo gravado`);
      assert.ok(!rawBytes.includes(Buffer.from(title, 'latin1')), `"${title}" foi gravado como latin1 (mojibake)`);
    }

    const read = readAgentRegistry(path);
    for (const entry of read) assert.equal(entry.profile.role, roles[entry.id]);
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
    { id: 'agent-1', name: 'WhatsApp Orchestrator', room: 'cowork', profile: { role: 'Coworking', p: { shirt: '#2f9e63' } } },
    { id: 'agent-2', name: 'Bot', room: 'bot' },
  ];
  const live = [
    { id: 'agent-2', name: 'Bot', title: 'Chefe de Gabinete Digital' },
    { id: 'agent-1', name: 'WhatsApp', title: 'Especialista no WhatsApp' },
  ];
  const { entries, changed } = syncRegistryFromOpenBot(registry, live);
  assert.equal(changed, true);
  assert.deepEqual(entries, [
    { id: 'agent-1', name: 'WhatsApp', room: 'cowork', profile: { role: 'Especialista no WhatsApp', p: { shirt: '#2f9e63' } } },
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

test('firstFreeDeskIndex devolve a menor mesa livre da sala, ou -1 se lotada', () => {
  const entries = [
    { id: 'a', room: 'cowork', profile: { deskIndex: 0 } },
    { id: 'b', room: 'cowork', profile: { deskIndex: 1 } },
    { id: 'c', room: 'tech', profile: { deskIndex: 2 } },
    { id: 'bot', room: 'bot', profile: { deskIndex: 0 } },
  ];
  assert.equal(firstFreeDeskIndex(entries, 'cowork'), 2);
  assert.equal(firstFreeDeskIndex(entries, 'cowork', 'a'), 0, 'a própria entrada não conta como ocupante');
  assert.equal(firstFreeDeskIndex(entries, 'bot'), -1);
  assert.equal(firstFreeDeskIndex(entries, 'lounge'), -1, 'sala sem mesa');
  assert.equal(DESK_COUNT.cowork, 10);
});

test('fillMissingDeskIndexes completa só quem não tem deskIndex, sem repetir mesa', () => {
  const entries = [
    { id: 'a', room: 'tech' },
    { id: 'b', room: 'tech', profile: { deskIndex: 0 } },
    { id: 'c', room: 'tech', profile: { role: 'X' } },
  ];
  const { entries: out, changed } = fillMissingDeskIndexes(entries);
  assert.equal(changed, true);
  assert.deepEqual(out.map((e) => e.profile.deskIndex), [1, 0, 2]);
  assert.equal(out[2].profile.role, 'X');
  assert.equal(fillMissingDeskIndexes(out).changed, false);
});

// Regra anti-repetição (shared/agent-palette.mjs).
test('generateDistinctPalette usa o hash de sempre quando não há colisão', () => {
  const r = generateDistinctPalette('agent-novo', []);
  assert.deepEqual(r, { p: generatePalette('agent-novo'), tries: 1, unique: true });
});

test('generateDistinctPalette com colisão forçada tenta com sal até achar uma aparência livre', () => {
  const taken = [generatePalette('agent-novo'), generatePalette('agent-novo#1')];
  const r = generateDistinctPalette('agent-novo', taken);
  assert.equal(r.unique, true);
  assert.ok(r.tries >= 2);
  assert.ok(taken.every((t) => !sameLook(r.p, t)));
  assert.deepEqual(r.p, generatePalette(`agent-novo#${r.tries - 1}`));
});

test('generateDistinctPalette sem nenhuma aparência livre aceita a última e avisa (unique=false)', () => {
  const one = { pants: ['#111111'], skinLight: ['#f0cfae'], skinDark: [], hairLight: [], hairDark: ['#151515'], style: ['short'], collar: ['#ffffff'] };
  const taken = [{ pants: '#111111', skin: '#f0cfae', hair: '#151515', style: 'short', collar: '#ffffff' }, { pants: '#111111', skin: '#f0cfae', hair: '#151515', style: 'short' }];
  const r = generateDistinctPalette('agent-novo', taken, { maxTries: 5, options: one });
  assert.equal(r.unique, false);
  assert.equal(r.tries, 5);
  assert.deepEqual(r.p, generatePalette('agent-novo#4', one));
});

test('sameLook compara calça, pele, cabelo, estilo e gola; camisa só quando os dois têm', () => {
  const base = { pants: '#1', skin: '#2', hair: '#3', style: 'short', collar: '#4' };
  assert.equal(sameLook(base, { ...base, glasses: true }), true);
  assert.equal(sameLook({ ...base, shirt: '#a' }, base), true);
  assert.equal(sameLook({ ...base, shirt: '#a' }, { ...base, shirt: '#b' }), false);
  assert.equal(sameLook(base, { ...base, collar: undefined }), false);
});
