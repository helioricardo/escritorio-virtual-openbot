import { test, expect } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { computeStatuses, readAgentPhases } from '../server/status-server.mjs';
import { buildFixtureDb } from './fixtures/openbot-db.mjs';

const NULLABLE = { avatarHue: null, avatarColor: null, activityText: null, activityAt: null };
// O vínculo com o OpenBot é o id; o nome só é exibido.
const idOf = (name) => `id-${name}`;
const office = (...names) => names.map((name) => ({ id: idOf(name), name }));

test('fase "working" vira status "working"', () => {
  const [status] = computeStatuses([{ id: idOf('Dev'), name: 'Dev', phase: 'working' }], office('Dev'));
  expect(status).toEqual({ id: idOf('Dev'), name: 'Dev', status: 'working', ...NULLABLE });
});

test('fases "blocked" e "restarting" viram "queued"', () => {
  expect(computeStatuses([{ id: idOf('Tech'), name: 'Tech', phase: 'blocked' }], office('Tech'))).toEqual([
    { id: idOf('Tech'), name: 'Tech', status: 'queued', ...NULLABLE },
  ]);
  expect(computeStatuses([{ id: idOf('QA'), name: 'QA', phase: 'restarting' }], office('QA'))).toEqual([
    { id: idOf('QA'), name: 'QA', status: 'queued', ...NULLABLE },
  ]);
});

test('fases "ready" e "idle" viram "ready"', () => {
  expect(computeStatuses([{ id: idOf('Design'), name: 'Design', phase: 'ready' }], office('Design'))).toEqual([
    { id: idOf('Design'), name: 'Design', status: 'ready', ...NULLABLE },
  ]);
  expect(computeStatuses([{ id: idOf('Bot'), name: 'Bot', phase: 'idle' }], office('Bot'))).toEqual([
    { id: idOf('Bot'), name: 'Bot', status: 'ready', ...NULLABLE },
  ]);
});

test('fase "stopped" vira "unknown"', () => {
  const [status] = computeStatuses([{ id: idOf('Domus'), name: 'Domus', phase: 'stopped' }], office('Domus'));
  expect(status).toEqual({ id: idOf('Domus'), name: 'Domus', status: 'unknown', ...NULLABLE });
});

test('agente ausente na resposta do bridge é "unknown"', () => {
  const [status] = computeStatuses([], office('Fantasma'));
  expect(status).toEqual({ id: idOf('Fantasma'), name: 'Fantasma', status: 'unknown', ...NULLABLE });
});

test('fase desconhecida/inesperada cai em "unknown" em vez de quebrar', () => {
  const [status] = computeStatuses([{ id: idOf('Curador Digital'), name: 'Curador Digital', phase: 'algo-novo' }], office('Curador Digital'));
  expect(status).toEqual({ id: idOf('Curador Digital'), name: 'Curador Digital', status: 'unknown', ...NULLABLE });
});

test('mapeia a lista inteira na ordem dos nomes do escritório, ignorando agentes extras do bridge', () => {
  const bridgeAgents = [
    { id: idOf('DevOps'), name: 'DevOps', phase: 'working' },
    { id: idOf('Outro Agente Não Mapeado'), name: 'Outro Agente Não Mapeado', phase: 'working' },
    { id: idOf('Financeiro'), name: 'Financeiro', phase: 'idle' },
  ];
  const result = computeStatuses(bridgeAgents, office('Financeiro', 'DevOps'));
  expect(result).toEqual([
    { id: idOf('Financeiro'), name: 'Financeiro', status: 'ready', ...NULLABLE },
    { id: idOf('DevOps'), name: 'DevOps', status: 'working', ...NULLABLE },
  ]);
});

test('agente renomeado no OpenBot continua com status e cor: casa pelo id, nunca pelo nome', () => {
  const [status] = computeStatuses(
    [{ id: 'agent-x', name: 'Nome Novo', phase: 'working', avatarHue: 10, avatarColor: '#123456' }],
    [{ id: 'agent-x', name: 'Nome Antigo' }],
  );
  expect(status).toEqual({ id: 'agent-x', name: 'Nome Antigo', status: 'working', avatarHue: 10, avatarColor: '#123456', activityText: null, activityAt: null });
  // Mesmo nome com outro id não casa.
  const [other] = computeStatuses([{ id: 'agent-y', name: 'Dev', phase: 'working' }], [{ id: 'agent-z', name: 'Dev' }]);
  expect(other.status).toBe('unknown');
});

// Issue #41: avatarHue/avatarColor crus repassados de projection_agents.agent_json,
// com avatarColor vencendo avatarHue quando ambos existem (igual à regra do OpenBot).
test('computeStatuses repassa avatarHue e avatarColor crus do agente (avatarColor presente)', () => {
  const [status] = computeStatuses([{ id: idOf('DevOps'), name: 'DevOps', phase: 'working', avatarHue: 0, avatarColor: '#a8324e' }], office('DevOps'));
  expect(status).toEqual({ id: idOf('DevOps'), name: 'DevOps', status: 'working', avatarHue: 0, avatarColor: '#a8324e', activityText: null, activityAt: null });
});

test('computeStatuses repassa avatarHue sem avatarColor', () => {
  const [status] = computeStatuses([{ id: idOf('WhatsApp'), name: 'WhatsApp', phase: 'working', avatarHue: 150, avatarColor: null }], office('WhatsApp'));
  expect(status).toEqual({ id: idOf('WhatsApp'), name: 'WhatsApp', status: 'working', avatarHue: 150, avatarColor: null, activityText: null, activityAt: null });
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

  function phaseOf(agents, extra) {
    const dbPath = join(dir, 'fixture.db');
    buildFixtureDb(dbPath, agents, extra);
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

  // Issue #26 (ADR 0001, "sinal de aguardo de outro agente", peerWaiting):
  // quem delega uma tarefa pelo canal (channel_assign/channel_transfer) e
  // ainda não recebeu o resultado fica na própria mesa — nem Sala do Hélio,
  // nem Lounge. Sinal 1: projection_channel_tasks, task_json.dependencies
  // apontando para uma tarefa de outro agente ainda não completed/cancelled.
  test('"working" (peerWaiting via tarefa de canal): dono de uma tarefa com dependência pendente de outro agente', () => {
    expect(
      phaseOf([{ name: 'Tech', agentId: 'agent-tech' }], {
        channelTasks: [
          { taskId: 'task-pai', ownerAgentId: 'agent-tech', dependencies: ['task-filho'], state: 'running' },
          { taskId: 'task-filho', ownerAgentId: 'agent-devops', dependencies: [], state: 'running' },
        ],
      }),
    ).toBe('working');
  });

  // Caso de borda: a dependência já foi resolvida (completed) — não é mais
  // aguardo, mesmo que a tarefa-pai ainda exista com a lista de dependências.
  test('não é "working" por peerWaiting quando a tarefa dependida já está "completed"', () => {
    expect(
      phaseOf([{ name: 'Tech', agentId: 'agent-tech' }], {
        channelTasks: [
          { taskId: 'task-pai', ownerAgentId: 'agent-tech', dependencies: ['task-filho'], state: 'running' },
          { taskId: 'task-filho', ownerAgentId: 'agent-devops', dependencies: [], state: 'completed' },
        ],
      }),
    ).toBe('stopped');
  });

  // Caso de borda: dependência cancelada também não é aguardo (mesmo
  // tratamento de "resolvida" que "completed").
  test('não é "working" por peerWaiting quando a tarefa dependida está "cancelled"', () => {
    expect(
      phaseOf([{ name: 'Tech', agentId: 'agent-tech' }], {
        channelTasks: [
          { taskId: 'task-pai', ownerAgentId: 'agent-tech', dependencies: ['task-filho'], state: 'running' },
          { taskId: 'task-filho', ownerAgentId: 'agent-devops', dependencies: [], state: 'cancelled' },
        ],
      }),
    ).toBe('stopped');
  });

  // Sinal 2: conversa direta via send_message (fora de canal), cruzando
  // projection_mailbox_messages (sender_agent_id, expectsReply,
  // reply_to_message_id) com projection_deliveries (recipient_agent_id)
  // pelo message_id — caso real validado pelo Tech (Bot aguardando o
  // WhatsApp Orchestrator responder a um pedido).
  test('"working" (peerWaiting via mensagem direta): mandou mensagem a outro agente, espera resposta, ainda sem resposta', () => {
    expect(
      phaseOf([{ name: 'Bot', agentId: 'agent-bot' }], {
        mailboxMessages: [{ messageId: 'msg-1', senderAgentId: 'agent-bot', recipientAgentId: 'agent-whatsapp', createdAt: iso(2 * 60_000) }],
      }),
    ).toBe('working');
  });

  // Caso de borda: expectsReply: false (ex.: um relatório de status) não é
  // aguardo, mesmo sem nenhuma resposta ligada a ela.
  test('não é "working" por peerWaiting quando a mensagem tem expectsReply: false', () => {
    expect(
      phaseOf([{ name: 'Bot', agentId: 'agent-bot' }], {
        mailboxMessages: [
          { messageId: 'msg-1', senderAgentId: 'agent-bot', recipientAgentId: 'agent-whatsapp', expectsReply: false, createdAt: iso(2 * 60_000) },
        ],
      }),
    ).toBe('stopped');
  });

  // Caso de borda: a mensagem já foi respondida (existe uma mensagem com
  // reply_to_message_id apontando para ela) — deixa de ser aguardo.
  test('não é "working" por peerWaiting quando a mensagem já foi respondida', () => {
    expect(
      phaseOf([{ name: 'Bot', agentId: 'agent-bot' }], {
        mailboxMessages: [
          { messageId: 'msg-1', senderAgentId: 'agent-bot', recipientAgentId: 'agent-whatsapp', createdAt: iso(10 * 60_000) },
          { messageId: 'msg-2', senderAgentId: 'agent-whatsapp', replyToMessageId: 'msg-1', expectsReply: false, createdAt: iso(2 * 60_000) },
        ],
      }),
    ).toBe('stopped');
  });

  // Achado do QA no PR #43: sem limite de idade, uma mensagem sem resposta
  // formal travava o agente em "working" para sempre — reproduzido com 4
  // mensagens reais de dias atrás (conversas já encerradas, sem resposta
  // formal via reply_to_message_id). A plataforma não grava nenhum veredito
  // equivalente a `resolution` para esse caso, então o abandono usa a mesma
  // janela de "evidência recente" do resto do módulo (STATUS_WINDOW_MS).
  test('não é "working" por peerWaiting quando a mensagem sem resposta é antiga (passou STATUS_WINDOW_MS)', () => {
    expect(
      phaseOf([{ name: 'Curador Digital', agentId: 'agent-curador' }], {
        mailboxMessages: [{ messageId: 'msg-1', senderAgentId: 'agent-curador', recipientAgentId: 'agent-bot', createdAt: iso(3 * 24 * 60 * 60_000) }],
      }),
    ).toBe('stopped');
  });

  // Achado secundário do QA no PR #43: a própria tarefa dona (não só a
  // dependência) precisa estar em aberto — uma tarefa-pai já completed não
  // é mais aguardo, mesmo que a dependência (ex.: registrada antes de um
  // replanejamento) ainda conste como running.
  test('não é "working" por peerWaiting quando a tarefa dona (owner) já está "completed", mesmo com dependência "running"', () => {
    expect(
      phaseOf([{ name: 'Tech', agentId: 'agent-tech' }], {
        channelTasks: [
          { taskId: 'task-pai', ownerAgentId: 'agent-tech', dependencies: ['task-filho'], state: 'completed' },
          { taskId: 'task-filho', ownerAgentId: 'agent-devops', dependencies: [], state: 'running' },
        ],
      }),
    ).toBe('stopped');
  });

  // Caso de borda explícito pedido pela #26: peerWaiting nunca sobrepõe o
  // aguardo de Hélio — se o mesmo agente também tem uma pergunta pendente
  // (awaitingAnswer) ou um agent_waits aberto, a fase continua "blocked".
  test('peerWaiting não sobrepõe o aguardo de Hélio: pergunta pendente do próprio agente ainda vence (blocked)', () => {
    expect(
      phaseOf(
        [{ name: 'Tech', agentId: 'agent-tech', activeTurnId: 'turn-1', messages: [{ itemType: 'question_prompt', createdAt: iso(2 * 60_000) }] }],
        {
          channelTasks: [
            { taskId: 'task-pai', ownerAgentId: 'agent-tech', dependencies: ['task-filho'], state: 'running' },
            { taskId: 'task-filho', ownerAgentId: 'agent-devops', dependencies: [], state: 'running' },
          ],
        },
      ),
    ).toBe('blocked');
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
    expect(agents).toEqual([{ id: 'agent-0', name: 'Dev', phase: 'working', avatarHue: null, avatarColor: null, activityText: null, activityAt: null }]);
    expect(computeStatuses(agents, [{ id: 'agent-0', name: 'Dev' }, { id: 'agent-fantasma', name: 'Fantasma' }])).toEqual([
      { id: 'agent-0', name: 'Dev', status: 'working', avatarHue: null, avatarColor: null, activityText: null, activityAt: null },
      { id: 'agent-fantasma', name: 'Fantasma', status: 'unknown', avatarHue: null, avatarColor: null, activityText: null, activityAt: null },
    ]);
  });

  // Issue #41: readAgentPhases lê avatarHue/avatarColor de projection_agents.agent_json.
  test('readAgentPhases lê avatarHue e avatarColor do agent_json', () => {
    const dbPath = join(dir, 'fixture.db');
    buildFixtureDb(dbPath, [{ name: 'Dev', activeTurnId: 'turn-1', avatarHue: 0, avatarColor: '#a8324e' }]);
    const [agent] = readAgentPhases(dbPath, NOW);
    expect(agent).toEqual({ id: 'agent-0', name: 'Dev', phase: 'working', avatarHue: 0, avatarColor: '#a8324e', activityText: null, activityAt: null });
  });

  test('readAgentPhases devolve avatarHue e avatarColor null quando o agente não os tem', () => {
    const dbPath = join(dir, 'fixture.db');
    buildFixtureDb(dbPath, [{ name: 'Dev', activeTurnId: 'turn-1' }]);
    const [agent] = readAgentPhases(dbPath, NOW);
    expect(agent).toEqual({ id: 'agent-0', name: 'Dev', phase: 'working', avatarHue: null, avatarColor: null, activityText: null, activityAt: null });
  });

  // Issue #22: frase real de atividade (activityText) e timestamp de frescor (activityAt).
  test('"ativo": activityText é o último commentary da thread em execução', () => {
    const dbPath = join(dir, 'fixture.db');
    buildFixtureDb(dbPath, [
      {
        name: 'Dev',
        activeTurnId: 'turn-1',
        messages: [
          { itemType: 'commentary', createdAt: iso(5 * 60_000), text: 'Vou investigar o schema primeiro.' },
          { itemType: 'commentary', createdAt: iso(60_000), text: 'Rodando os testes antes do commit.' },
        ],
      },
    ]);
    const [agent] = readAgentPhases(dbPath, NOW);
    expect(agent.activityText).toBe('Rodando os testes antes do commit.'); // o mais recente, não o primeiro
  });

  test('"ativo": sem nenhum commentary, activityText fica null (front cai no fallback)', () => {
    expect(readAgentPhases((() => { const p = join(dir, 'fixture.db'); buildFixtureDb(p, [{ name: 'Dev', activeTurnId: 'turn-1' }]); return p; })(), NOW)[0].activityText).toBe(null);
  });

  test('"ativo": commentary com texto vazio ("") conta como ausente, igual a não ter nenhum', () => {
    const dbPath = join(dir, 'fixture.db');
    buildFixtureDb(dbPath, [{ name: 'Dev', activeTurnId: 'turn-1', messages: [{ itemType: 'commentary', createdAt: iso(60_000), text: '' }] }]);
    expect(readAgentPhases(dbPath, NOW)[0].activityText).toBe(null);
  });

  // Issue #81: commentary vazio (linha de progresso sem texto, comum em
  // resumo de raciocínio) não deve apagar o último texto real já visto —
  // a busca ignora linhas vazias/só espaço e mantém a mais recente não vazia.
  test('"ativo": commentary vazio após um commentary com texto não apaga o activityText (mantém o texto real mais recente)', () => {
    const dbPath = join(dir, 'fixture.db');
    buildFixtureDb(dbPath, [
      {
        name: 'Dev',
        activeTurnId: 'turn-1',
        messages: [
          { itemType: 'commentary', createdAt: iso(5 * 60_000), text: 'Rodando a suíte' },
          { itemType: 'commentary', createdAt: iso(60_000), text: '' },
        ],
      },
    ]);
    const [agent] = readAgentPhases(dbPath, NOW);
    expect(agent.activityText).toBe('Rodando a suíte');
  });

  // Issue #81: "working" também vale sem turno "running" (evidência recente
  // de trabalho, ex. lastActivityAt) — o texto de atividade deve ser
  // buscado em qualquer thread do agente, não só nas com turno "running".
  test('"working" sem turno "running", com evidência recente: activityText é o último commentary (dentro de STATUS_WINDOW_MS)', () => {
    const dbPath = join(dir, 'fixture.db');
    buildFixtureDb(dbPath, [
      {
        name: 'Dev',
        lastActivityAt: iso(2 * 60_000),
        messages: [{ itemType: 'commentary', createdAt: iso(2 * 60_000), text: 'Esperando a suíte terminar' }],
      },
    ]);
    const [agent] = readAgentPhases(dbPath, NOW);
    expect(agent.phase).toBe('working');
    expect(agent.activityText).toBe('Esperando a suíte terminar');
  });

  // Mesmo cenário, mas o commentary é mais velho que STATUS_WINDOW_MS
  // (10min): não é mais "evidência recente", então activityText fica null.
  test('"working" sem turno "running", mas commentary mais velho que STATUS_WINDOW_MS: activityText fica null', () => {
    const dbPath = join(dir, 'fixture.db');
    buildFixtureDb(dbPath, [
      {
        name: 'Dev',
        lastActivityAt: iso(2 * 60_000),
        messages: [{ itemType: 'commentary', createdAt: iso(20 * 60_000), text: 'Texto antigo' }],
      },
    ]);
    const [agent] = readAgentPhases(dbPath, NOW);
    expect(agent.phase).toBe('working');
    expect(agent.activityText).toBe(null);
  });

  test('"aguardando": activityText é o texto da pergunta pendente (questionPrompt.questions[0].question), não o commentary', () => {
    const dbPath = join(dir, 'fixture.db');
    buildFixtureDb(dbPath, [
      {
        name: 'Dev',
        activeTurnId: 'turn-1',
        messages: [
          { itemType: 'commentary', createdAt: iso(5 * 60_000), text: 'Rodando os testes antes do commit.' },
          { itemType: 'question_prompt', createdAt: iso(60_000), question: 'Posso apagar a branch antiga?' },
        ],
      },
    ]);
    const [agent] = readAgentPhases(dbPath, NOW);
    expect(agent.phase).toBe('blocked');
    expect(agent.activityText).toBe('Posso apagar a branch antiga?');
  });

  test('"aguardando": pergunta já resolvida (resolution preenchida) não entra como activityText', () => {
    const dbPath = join(dir, 'fixture.db');
    buildFixtureDb(dbPath, [
      {
        name: 'Dev',
        activeTurnId: 'turn-1',
        turnStatus: 'completed',
        messages: [{ itemType: 'question_prompt', createdAt: iso(60_000), question: 'Já respondida?', resolution: { status: 'answered' } }],
      },
    ]);
    const [agent] = readAgentPhases(dbPath, NOW);
    expect(agent.phase).not.toBe('blocked');
    expect(agent.activityText).toBe(null);
  });

  test('activityAt é o mais recente entre usageAt/lastActivityAt/deliveryAt (mesmos sinais de "evidência recente")', () => {
    const dbPath = join(dir, 'fixture.db');
    buildFixtureDb(dbPath, [{ name: 'Dev', activeTurnId: 'turn-1', usageAt: iso(8 * 60_000), lastActivityAt: iso(60_000), deliveryAt: iso(5 * 60_000) }]);
    const [agent] = readAgentPhases(dbPath, NOW);
    expect(agent.activityAt).toBe(iso(60_000)); // o mais recente dos três
  });

  test('activityAt é null quando nenhum dos três sinais existe', () => {
    const dbPath = join(dir, 'fixture.db');
    buildFixtureDb(dbPath, [{ name: 'Dev', activeTurnId: 'turn-1' }]);
    expect(readAgentPhases(dbPath, NOW)[0].activityAt).toBe(null);
  });

  test('computeStatuses repassa activityText e activityAt crus', () => {
    const [status] = computeStatuses([{ id: idOf('Dev'), name: 'Dev', phase: 'working', activityText: 'Rodando os testes.', activityAt: iso(60_000) }], office('Dev'));
    expect(status).toEqual({ id: idOf('Dev'), name: 'Dev', status: 'working', avatarHue: null, avatarColor: null, activityText: 'Rodando os testes.', activityAt: iso(60_000) });
  });

  // Issue #89: memory-review e finish-check são manutenção automática da
  // plataforma (sem turno ativo, sem texto), não trabalho real do agente.
  test('"working" não deve persistir só por sessão memory-review recente em agent_usage_activity', () => {
    const dbPath = join(dir, 'fixture.db');
    buildFixtureDb(dbPath, [{ name: 'Dev', usageEvents: [{ occurredAt: iso(60_000), sessionId: 'memory-review:abc123' }] }]);
    const [agent] = readAgentPhases(dbPath, NOW);
    expect(agent.phase).not.toBe('working');
    expect(agent.activityAt).toBe(null);
  });

  test('"working" não deve persistir só por sessão finish-check recente em agent_usage_activity', () => {
    const dbPath = join(dir, 'fixture.db');
    buildFixtureDb(dbPath, [{ name: 'Dev', usageEvents: [{ occurredAt: iso(60_000), sessionId: 'finish-check:abc123' }] }]);
    const [agent] = readAgentPhases(dbPath, NOW);
    expect(agent.phase).not.toBe('working');
    expect(agent.activityAt).toBe(null);
  });

  test('"working" continua valendo para uma rotina real (routine:*) em agent_usage_activity', () => {
    const dbPath = join(dir, 'fixture.db');
    buildFixtureDb(dbPath, [{ name: 'Dev', usageEvents: [{ occurredAt: iso(60_000), sessionId: 'routine:daily-report' }] }]);
    const [agent] = readAgentPhases(dbPath, NOW);
    expect(agent.phase).toBe('working');
    expect(agent.activityAt).toBe(iso(60_000));
  });

  test('usageAt ignora memory-review/finish-check mas ainda considera um turno real (session_id null) mais antigo', () => {
    const dbPath = join(dir, 'fixture.db');
    buildFixtureDb(dbPath, [
      {
        name: 'Dev',
        usageAt: iso(12 * 60_000),
        usageEvents: [
          { occurredAt: iso(60_000), sessionId: 'memory-review:abc123' },
          { occurredAt: iso(2 * 60_000), sessionId: 'finish-check:abc123' },
        ],
      },
    ]);
    const [agent] = readAgentPhases(dbPath, NOW);
    expect(agent.phase).toBe('working');
    expect(agent.activityAt).toBe(iso(12 * 60_000));
  });
});
