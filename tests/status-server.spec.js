import { test, expect } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { computeStatuses, readAgentPhases } from '../server/status-server.mjs';
import { buildFixtureDb } from './fixtures/openbot-db.mjs';

test('fase "working" vira status "working"', () => {
  const [status] = computeStatuses([{ name: 'Dev', phase: 'working' }], ['Dev']);
  expect(status).toEqual({ name: 'Dev', status: 'working' });
});

test('fases "blocked" e "restarting" viram "queued"', () => {
  expect(computeStatuses([{ name: 'Tech', phase: 'blocked' }], ['Tech'])).toEqual([{ name: 'Tech', status: 'queued' }]);
  expect(computeStatuses([{ name: 'QA', phase: 'restarting' }], ['QA'])).toEqual([{ name: 'QA', status: 'queued' }]);
});

test('fases "ready" e "idle" viram "ready"', () => {
  expect(computeStatuses([{ name: 'Design', phase: 'ready' }], ['Design'])).toEqual([{ name: 'Design', status: 'ready' }]);
  expect(computeStatuses([{ name: 'Bot', phase: 'idle' }], ['Bot'])).toEqual([{ name: 'Bot', status: 'ready' }]);
});

test('fase "stopped" vira "unknown"', () => {
  const [status] = computeStatuses([{ name: 'Domus', phase: 'stopped' }], ['Domus']);
  expect(status).toEqual({ name: 'Domus', status: 'unknown' });
});

test('agente ausente na resposta do bridge é "unknown"', () => {
  const [status] = computeStatuses([], ['Fantasma']);
  expect(status).toEqual({ name: 'Fantasma', status: 'unknown' });
});

test('fase desconhecida/inesperada cai em "unknown" em vez de quebrar', () => {
  const [status] = computeStatuses([{ name: 'Curador Digital', phase: 'algo-novo' }], ['Curador Digital']);
  expect(status).toEqual({ name: 'Curador Digital', status: 'unknown' });
});

test('mapeia a lista inteira na ordem dos nomes do escritório, ignorando agentes extras do bridge', () => {
  const bridgeAgents = [
    { name: 'DevOps', phase: 'working' },
    { name: 'Outro Agente Não Mapeado', phase: 'working' },
    { name: 'Financeiro', phase: 'idle' },
  ];
  const result = computeStatuses(bridgeAgents, ['Financeiro', 'DevOps']);
  expect(result).toEqual([
    { name: 'Financeiro', status: 'ready' },
    { name: 'DevOps', status: 'working' },
  ]);
});

// readAgentPhases(): derivação das 6 fases (ADR 0001/0002) lendo direto de
// um fixture SQLite próprio (mesmas tabelas/colunas do openbot.db real),
// sem depender do snapshot de produção nem do ovo-bridge.
test.describe('readAgentPhases (leitura direta do openbot.db)', () => {
  const NOW = Date.parse('2026-12-04T12:00:00Z');
  const iso = (msAgo) => new Date(NOW - msAgo).toISOString();
  let dir;

  test.beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-db-fixture-'));
  });

  test.afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function phaseOf(agents) {
    const dbPath = join(dir, 'fixture.db');
    buildFixtureDb(dbPath, agents);
    const [result] = readAgentPhases(dbPath, NOW);
    return result.phase;
  }

  test('"blocked": espera aberta (woken_at nulo) vence qualquer outro sinal', () => {
    expect(phaseOf([{ name: 'Dev', waitOpen: true, activeTurnId: 'turn-1' }])).toBe('blocked');
  });

  test('"restarting": atividade de reinício dentro de RESTART_WINDOW_MS (5min)', () => {
    expect(phaseOf([{ name: 'Dev', restartAt: iso(60_000) }])).toBe('restarting');
  });

  test('"working": turno ativo (active_turn_id não nulo e projection_turns.status = "running")', () => {
    expect(phaseOf([{ name: 'Dev', activeTurnId: 'turn-1' }])).toBe('working');
  });

  // ADR 0001, ressalva de implementação (DevOps): active_turn_id isolado já
  // dessincronizou de projection_turns.status num incidente real (restart
  // manual do OpenBot, entrega órfã). Sem essa validação cruzada, um agente
  // seria exibido como "trabalhando" indefinidamente por um ponteiro obsoleto.
  test('"stopped": active_turn_id aponta para um turno que não está "running" (ponteiro dessincronizado) e não há outra evidência', () => {
    expect(phaseOf([{ name: 'Dev', activeTurnId: 'turn-1', turnStatus: 'completed' }])).toBe('stopped');
  });

  // Issue #32 (ADR 0001, "sinal de pergunta pendente"): um turno "running"
  // cuja última mensagem é um question_prompt não é trabalho em andamento —
  // é espera por resposta humana. Vence sobre "working" e tem a mesma
  // prioridade máxima de `agent_waits` (ambos levam à Sala do Hélio).
  //
  // O sinal usa message_json.questionPrompt.resolution (verdito da própria
  // plataforma: answered/expired/cancelled, ou ausente enquanto pendente),
  // não uma janela de tempo — achado do QA no PR #37: a plataforma decide
  // a expiração no próprio ritmo (~20min observados num caso real, não um
  // teto fixo de 10min), e uma janela por si só não distingue uma pergunta
  // cancelada (ainda "fresca" pelo relógio) de uma genuinamente pendente.
  test('"blocked": pergunta pendente (resolution ausente/null), turno ainda "running"', () => {
    expect(phaseOf([{ name: 'Dev', activeTurnId: 'turn-1', messages: [{ itemType: 'question_prompt', createdAt: iso(2 * 60_000) }] }])).toBe(
      'blocked',
    );
  });

  // Caso real de 04/12: a plataforma encerrou o turno (~10 min depois) com a
  // pergunta ainda aberta no app (resolution NULL). Continua sendo aguardo e
  // vence a evidência recente de trabalho (o próprio turn.completed).
  test('"blocked": pergunta pendente (resolution null) depois que o turno terminou', () => {
    expect(
      phaseOf([
        {
          name: 'QA',
          activeTurnId: null,
          messages: [
            { itemType: 'question_prompt', createdAt: iso(12 * 60_000) },
            { itemType: 'agentMessage', createdAt: iso(2 * 60_000) },
          ],
          lastActivityAt: iso(2 * 60_000),
        },
      ]),
    ).toBe('blocked');
  });

  // Decisão explícita de Hélio: pergunta expirada não é "aguardo" — o agente
  // nunca fica preso na Sala do Hélio nem volta a "working" por essa thread;
  // cai para o que a sessão indicar (aqui, "ready": sessão ativa e recente).
  // A plataforma marca isso via resolution.status = "expired".
  test('pergunta expirada (resolution.status = "expired"): não é "blocked" nem "working", cai para "ready" conforme a sessão', () => {
    expect(
      phaseOf([
        {
          name: 'Dev',
          activeTurnId: 'turn-1',
          messages: [{ itemType: 'question_prompt', createdAt: iso(2 * 60_000), resolution: { status: 'expired' } }],
          session: { state: 'active', updatedAt: iso(2 * 60_000) },
        },
      ]),
    ).toBe('ready');
  });

  // Achado do QA no PR #37: uma pergunta cancelada (resolution.status =
  // "cancelled") ainda pode ser a última mensagem de um turno "running",
  // dentro de qualquer janela de tempo — sem checar `resolution`, isso
  // apareceria como aguardo indevidamente. Não é tratada como aguardo nem
  // como trabalho, cai para a sessão.
  test('pergunta cancelada (resolution.status = "cancelled"), turno ainda "running": não é "blocked" nem "working"', () => {
    expect(
      phaseOf([
        {
          name: 'Dev',
          activeTurnId: 'turn-1',
          messages: [{ itemType: 'question_prompt', createdAt: iso(2 * 60_000), resolution: { status: 'cancelled' } }],
          session: { state: 'active', updatedAt: iso(2 * 60_000) },
        },
      ]),
    ).toBe('ready');
  });

  // Pergunta respondida: o turno deixa de estar "running" (não entra nem na
  // consulta de threads candidatas), então essa thread nunca conta como
  // aguardo — comportamento inalterado em relação à #20; outra evidência de
  // trabalho recente ainda derruba para "working" normalmente.
  test('pergunta já respondida (resolution.status = "answered", turno virou "completed"): comportamento inalterado, não é tratada como aguardo', () => {
    expect(
      phaseOf([
        {
          name: 'Dev',
          activeTurnId: 'turn-1',
          turnStatus: 'completed',
          messages: [
            { itemType: 'question_prompt', createdAt: iso(20 * 60_000), resolution: { status: 'answered' } },
            { itemType: 'assistant_message', createdAt: iso(60_000) },
          ],
          lastActivityAt: iso(60_000),
        },
      ]),
    ).toBe('working');
  });

  test('"working": sem turno ativo, mas com evidência recente de trabalho (STATUS_WINDOW_MS, 10min)', () => {
    expect(phaseOf([{ name: 'Dev', lastActivityAt: iso(5 * 60_000) }])).toBe('working');
  });

  test('"ready": sessão ativa e recente (READY_WINDOW_MS, 10min)', () => {
    expect(phaseOf([{ name: 'Dev', session: { state: 'active', updatedAt: iso(2 * 60_000) } }])).toBe('ready');
  });

  test('"idle": sessão existe mas está velha demais para "ready"', () => {
    expect(phaseOf([{ name: 'Dev', session: { state: 'inactive', updatedAt: iso(60 * 60_000) } }])).toBe('idle');
  });

  test('"stopped": nenhuma linha de sessão', () => {
    expect(phaseOf([{ name: 'Dev' }])).toBe('stopped');
  });

  test('agente ausente do banco não aparece no resultado de readAgentPhases (fica "unknown" só depois, via computeStatuses)', () => {
    const dbPath = join(dir, 'fixture.db');
    buildFixtureDb(dbPath, [{ name: 'Dev', activeTurnId: 'turn-1' }]);
    const agents = readAgentPhases(dbPath, NOW);
    expect(agents).toEqual([{ name: 'Dev', phase: 'working' }]);
    expect(computeStatuses(agents, ['Dev', 'Fantasma'])).toEqual([
      { name: 'Dev', status: 'working' },
      { name: 'Fantasma', status: 'unknown' },
    ]);
  });
});
