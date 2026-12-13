import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Worker } from 'node:worker_threads';
import Database from 'better-sqlite3';
import { readAgentRegistry, writeAgentRegistry, diffAgentRegistry, syncRegistryFromOpenBot, fillMissingDeskIndexes, firstFreeDeskIndex, ROOMS } from '../shared/agent-registry.mjs';
import { generateDistinctPalette } from '../shared/agent-palette.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
// Issue #62: cadastro versionado agente↔sala (config/agentes-cadastrados.json),
// no lugar da antiga lista fixa de nomes — lido de novo a cada refresh(), nunca
// em cache, para uma sala atribuída por Hélio valer sem reiniciar o processo.
export const DEFAULT_REGISTRY_PATH = join(__dirname, '..', 'config', 'agentes-cadastrados.json');

// Cadastro do escritório (config/agentes-cadastrados.json), lido uma vez na
// carga do módulo — só para quem precisa da lista sem servidor (ex. fixtures
// de teste) e como padrão de computeStatuses(). createStatusServer() relê o
// arquivo a cada refresh(), nunca deste snapshot. O vínculo com o OpenBot é
// sempre pelo id; o nome serve só para exibição.
export const OFFICE_AGENTS = readAgentRegistry(DEFAULT_REGISTRY_PATH);

// Six-phase enum (blocked > restarting > working > ready > idle > stopped,
// mutually exclusive, evaluated top to bottom) collapsed into the three
// states the office scene understands: working keeps the person at their
// station; everything else sends them to the waiting room or the lounge.
const PHASE_TO_STATUS = {
  working: 'working',
  blocked: 'queued',
  restarting: 'queued',
  ready: 'ready',
  idle: 'ready',
  stopped: 'unknown',
};

// Time windows from ADR 0001, with STATUS_WINDOW_MS updated by ADR 0002,
// e novamente pela issue #81 (15 min), para acompanhar melhor pausas entre
// etapas de trabalho sem cair no texto genérico.
export const PHASE_WINDOWS = {
  STATUS_WINDOW_MS: 900_000,
  RESTART_WINDOW_MS: 5 * 60_000,
  READY_WINDOW_MS: 10 * 60_000,
  SESSION_STALE_MS: 30 * 60_000,
};

function isRecent(isoValue, windowMs, nowMs) {
  const t = Date.parse(isoValue);
  return Number.isFinite(t) && nowMs - t >= 0 && nowMs - t <= windowMs;
}

// Pure phase derivation, independent of SQLite, so it can be tested directly
// against constructed signals. Mirrors ovo-bridge's `bridge.py` (which in
// turn ported OVO's `derivePhase()`), one condition per phase, evaluated in
// order; the first match wins.
export function derivePhase(signals, nowMs = Date.now(), windows = PHASE_WINDOWS) {
  const { waits, awaitingAnswer, restartAt, active, peerWaiting, usageAt, lastActivityAt, deliveryAt, session } = signals;
  const recentWork = [usageAt, lastActivityAt, deliveryAt].some((v) => isRecent(v, windows.STATUS_WINDOW_MS, nowMs));
  const warm = [usageAt, lastActivityAt, deliveryAt].some((v) => isRecent(v, windows.SESSION_STALE_MS, nowMs));
  if (waits || awaitingAnswer) return 'blocked';
  if (isRecent(restartAt, windows.RESTART_WINDOW_MS, nowMs)) return 'restarting';
  if (active || recentWork || peerWaiting) return 'working';
  if (session && session.state === 'active' && (isRecent(session.updatedAt, windows.READY_WINDOW_MS, nowMs) || warm)) return 'ready';
  if (session) return 'idle';
  return 'stopped';
}

// Reads the signals derivePhase() needs straight from the openbot.db (or a
// read-only snapshot of it) — same tables/columns as ovo-bridge's
// `bridge.py`, minus the fields (activity, unreadCount) this app's contract
// never consumed. Opens and closes the connection per call: cheap at the
// 5s poll interval used here, and avoids holding a handle open on a file
// that may be replaced by the snapshot writer between polls.
export function readAgentPhases(dbPath, nowMs = Date.now(), windows = PHASE_WINDOWS) {
  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    const scalar = (sql, ...args) => db.prepare(sql).get(...args)?.v ?? null;
    const agentRows = db.prepare('SELECT agent_id, agent_json FROM projection_agents ORDER BY sort_order').all();
    // Uma consulta só para todos os agentes: quem tem pergunta sem veredito.
    const pendingAgents = new Set(
      db
        .prepare(
          `SELECT DISTINCT t.agent_id AS agentId FROM projection_thread_messages m
           JOIN projection_threads t ON t.thread_id = m.thread_id
           WHERE m.item_type = 'question_prompt'
             AND json_extract(m.message_json, '$.questionPrompt.resolution') IS NULL`,
        )
        .all()
        .map((r) => r.agentId),
    );
    // Issue #26, sinal 1 (delegação por canal, channel_assign/channel_transfer):
    // cada linha de projection_channel_tasks é uma tarefa com ownerAgentId,
    // state e dependencies (ids de outras tarefas) dentro de task_json. Lida
    // uma vez só e montada em mapa, para achar sem reconsultar por agente.
    const taskById = new Map(
      db
        .prepare('SELECT task_id AS taskId, task_json AS taskJson FROM projection_channel_tasks')
        .all()
        .map((r) => [r.taskId, JSON.parse(r.taskJson)]),
    );
    // Achado do QA no PR #43: a própria tarefa dona (não só a dependência)
    // precisa estar ainda em aberto — uma tarefa "pai" já completed/cancelled
    // não representa mais aguardo, mesmo que a dependência (ex.: registrada
    // antes de um replanejamento) ainda conste como running.
    const peerWaitingViaTask = (aid) =>
      [...taskById.values()].some(
        (task) =>
          task.ownerAgentId === aid &&
          task.state !== 'completed' &&
          task.state !== 'cancelled' &&
          (task.dependencies ?? []).some((depId) => {
            const dep = taskById.get(depId);
            return dep && dep.ownerAgentId !== aid && dep.state !== 'completed' && dep.state !== 'cancelled';
          }),
      );
    // Issue #26, sinal 2 (conversa direta via send_message, fora de canal):
    // o remetente de uma mensagem entregue a outro agente, com resposta
    // esperada (message_json.expectsReply, cujo padrão é true quando o
    // campo não aparece) e ainda sem nenhuma mensagem respondendo a ela
    // (reply_to_message_id), está aguardando esse outro agente responder.
    // Achado do QA no PR #43: sem limite de idade, uma conversa encerrada há
    // dias (observado em 4 mensagens reais de 26/11, 28/11 e 03/12) travava
    // o agente em "working" para sempre — diferente da #32/#40, a plataforma
    // não grava nenhum veredito equivalente a `resolution` para esse tipo de
    // mensagem, então a única salvaguarda de abandono possível é uma janela
    // de tempo (STATUS_WINDOW_MS, a mesma usada para "evidência recente" em
    // todo o resto deste módulo).
    const peerWaitingViaMessage = (aid) =>
      db
        .prepare(
          `SELECT m.created_at AS createdAt FROM projection_mailbox_messages m
           JOIN projection_deliveries d ON d.message_id = m.message_id
           WHERE m.sender_agent_id = ?
             AND COALESCE(json_extract(m.message_json, '$.expectsReply'), 1) = 1
             AND NOT EXISTS (SELECT 1 FROM projection_mailbox_messages r WHERE r.reply_to_message_id = m.message_id)`,
        )
        .all(aid)
        .some((row) => isRecent(row.createdAt, windows.STATUS_WINDOW_MS, nowMs));
    return agentRows.map((row) => {
      const aid = row.agent_id;
      const agentJson = JSON.parse(row.agent_json);
      const name = agentJson.name || '';
      // Issue #62: cargo do agente no OpenBot, só sugestão no modal de cadastro.
      const title = typeof agentJson.title === 'string' && agentJson.title.trim() ? agentJson.title.trim() : null;
      // Issue #41: cor real da camisa. avatarColor (preset pronto) vence
      // avatarHue (matiz), igual à própria regra do OpenBot — o front decide
      // o mapeamento para a paleta da cena, aqui só repassamos os valores crus.
      const avatarHue = agentJson.avatarHue ?? null;
      const avatarColor = agentJson.avatarColor ?? null;
      // Issue #89: memory-review e finish-check são manutenção automática da
      // plataforma, não trabalho do agente — ignoradas aqui para não manter
      // o agente em "working" sem motivo real. Rotinas (routine:*) e turnos
      // reais continuam contando.
      const usageAt = scalar(
        `SELECT MAX(occurred_at) AS v FROM agent_usage_activity
         WHERE agent_id = ?
           AND (session_id IS NULL OR (session_id NOT LIKE 'memory-review:%' AND session_id NOT LIKE 'finish-check:%'))`,
        aid,
      );
      const lastActivityAt = scalar(
        `SELECT MAX(a.created_at) AS v FROM projection_thread_activities a
         JOIN projection_threads t ON t.thread_id = a.thread_id
         WHERE t.agent_id = ? AND a.activity_type IN ('turn.completed', 'delivery.completed')`,
        aid,
      );
      const deliveryAt = scalar("SELECT MAX(created_at) AS v FROM projection_deliveries WHERE recipient_agent_id = ? AND status = 'completed'", aid);
      const restartAt = scalar(
        `SELECT MAX(a.created_at) AS v FROM projection_thread_activities a
         JOIN projection_threads t ON t.thread_id = a.thread_id
         WHERE t.agent_id = ? AND a.activity_type LIKE '%restart%'`,
        aid,
      );
      const waits = scalar('SELECT COUNT(*) AS v FROM agent_waits WHERE agent_id = ? AND woken_at IS NULL', aid) > 0;
      // ADR 0001 ressalva: active_turn_id alone can desync from the turn it
      // points to (observed after a manual OpenBot restart, via an orphaned
      // delivery), so it's validated jointly with projection_turns.status.
      // Among those running threads, one whose last message is a pending
      // question (ADR 0001, "Sinal de pergunta pendente") never counts
      // toward `active`/working — resolved or not, it's stuck on a human
      // answer, not doing work.
      const runningThreads = db
        .prepare(
          `SELECT t.thread_id AS threadId FROM projection_threads t
           JOIN projection_turns tu ON tu.turn_id = t.active_turn_id
           WHERE t.agent_id = ? AND t.active_turn_id IS NOT NULL AND tu.status = 'running'`,
        )
        .all(aid);
      // message_json.questionPrompt.resolution is the platform's own verdict
      // (answered/expired/cancelled, or absent while still pending) — more
      // reliable than a fixed time window: the platform decides expiry on
      // its own schedule (observed ~20min in one real case, not a fixed
      // 10min), and a window alone can't tell a cancelled question (still
      // "fresh" by timestamp) from a genuinely open one.
      const lastMessageOf = (threadId) =>
        db
          .prepare(
            `SELECT item_type AS itemType, json_extract(message_json, '$.questionPrompt.resolution') AS resolution
             FROM projection_thread_messages WHERE thread_id = ? ORDER BY ordinal DESC LIMIT 1`,
          )
          .get(threadId);
      let active = false;
      for (const { threadId } of runningThreads) {
        if (lastMessageOf(threadId)?.itemType !== 'question_prompt') active = true;
      }
      // A pergunta pendente vale enquanto a plataforma não der o veredito
      // (resolution), mesmo depois que o turno que a fez terminou: em 04/12 a
      // plataforma encerrou os turnos ~10 min após a pergunta, mas as
      // perguntas seguiam abertas no app ("Responder") com resolution NULL.
      // Exigir turno "running" tirava esses agentes da Sala do Hélio.
      const awaitingAnswer = pendingAgents.has(aid);
      // peerWaiting: aguarda outro agente (não Hélio) — fica na própria
      // mesa (contribui para "working"), nunca sobrepõe o aguardo de
      // Hélio (waits/awaitingAnswer, checados primeiro em derivePhase()).
      const peerWaiting = peerWaitingViaTask(aid) || peerWaitingViaMessage(aid);
      // Issue #22: frase real de atividade. Em "aguardando", o texto é a
      // pergunta pendente (o que o agente espera que Hélio decida), não o
      // último commentary — mais útil, e já é o mesmo question_prompt sem
      // resolution usado para awaitingAnswer acima. Em "ativo", é o último
      // commentary (a linha curta que a própria convenção de estilo do
      // OpenBot pede antes de uma ferramenta) da MESMA thread em execução
      // usada para calcular `active`. Sem um ou outro, fica null (o front
      // cai no texto genérico atual).
      // Issue #81: um commentary vazio/só espaço (linha de progresso sem
      // texto, comum em resumo de raciocínio) nunca vira o texto exibido —
      // filtrado nas duas consultas de commentary desta função.
      let activityText = null, activityTextAt = null;
      if (awaitingAnswer) {
        const row = db
          .prepare(
            `SELECT json_extract(m.message_json, '$.questionPrompt.questions[0].question') AS question, m.created_at AS createdAt
             FROM projection_thread_messages m JOIN projection_threads t ON t.thread_id = m.thread_id
             WHERE t.agent_id = ? AND m.item_type = 'question_prompt' AND json_extract(m.message_json, '$.questionPrompt.resolution') IS NULL
             ORDER BY m.created_at DESC LIMIT 1`,
          )
          .get(aid);
        if (row?.question) { activityText = row.question; activityTextAt = row.createdAt; }
      } else {
        for (const { threadId } of runningThreads) {
          const row = db
            .prepare(
              `SELECT json_extract(message_json, '$.text') AS text, created_at AS createdAt
               FROM projection_thread_messages WHERE thread_id = ? AND item_type = 'commentary'
                 AND trim(coalesce(json_extract(message_json, '$.text'), '')) <> ''
               ORDER BY created_at DESC LIMIT 1`,
            )
            .get(threadId);
          if (row?.text && (!activityTextAt || row.createdAt > activityTextAt)) { activityText = row.text; activityTextAt = row.createdAt; }
        }
      }
      // Frescor para a cor do ícone (issue #22, parte 3): reaproveita os
      // mesmos sinais já usados para "evidência recente de trabalho", sem
      // nenhuma janela nova.
      const activityAt = [usageAt, lastActivityAt, deliveryAt].filter(Boolean).sort().at(-1) ?? null;
      const sessionRow = db
        .prepare(
          `SELECT s.state AS state, s.updated_at AS updatedAt FROM projection_provider_sessions s
           JOIN projection_threads t ON t.thread_id = s.thread_id
           WHERE t.agent_id = ? ORDER BY s.last_event_sequence DESC LIMIT 1`,
        )
        .get(aid);
      const phase = derivePhase(
        { waits, awaitingAnswer, restartAt, active, peerWaiting, usageAt, lastActivityAt, deliveryAt, session: sessionRow },
        nowMs,
        windows,
      );
      // Issue #81: "working" também vale sem turno "running" (evidência
      // recente dentro de STATUS_WINDOW_MS, ou peerWaiting) — ex. entre o
      // fim de uma etapa e o início da próxima, esperando um deploy/suíte
      // terminar. Nesses casos a busca acima (restrita às runningThreads)
      // nunca acha nada. Busca o último commentary não vazio do agente em
      // qualquer thread dele; só usa se ainda estiver dentro da mesma janela
      // usada para considerar a evidência de trabalho "recente".
      if (phase === 'working' && activityText === null) {
        const row = db
          .prepare(
            `SELECT json_extract(m.message_json, '$.text') AS text, m.created_at AS createdAt
             FROM projection_thread_messages m JOIN projection_threads t ON t.thread_id = m.thread_id
             WHERE t.agent_id = ? AND m.item_type = 'commentary'
               AND trim(coalesce(json_extract(m.message_json, '$.text'), '')) <> ''
             ORDER BY m.created_at DESC LIMIT 1`,
          )
          .get(aid);
        if (row?.text && isRecent(row.createdAt, windows.STATUS_WINDOW_MS, nowMs)) {
          activityText = row.text;
          activityTextAt = row.createdAt;
        }
      }
      return { id: aid, name, ...(title ? { title } : {}), phase, avatarHue, avatarColor, activityText, activityAt };
    });
  } finally {
    db.close();
  }
}

// Pure mapping function, independent of the data source, so it can be
// tested against a canned phase list without any database or network call.
export function computeStatuses(liveAgents, officeAgents = OFFICE_AGENTS) {
  const byId = new Map(liveAgents.map((a) => [a.id, a]));
  return officeAgents.map(({ id, name }) => {
    const agent = byId.get(id);
    return {
      id,
      name,
      status: PHASE_TO_STATUS[agent?.phase] || 'unknown',
      avatarHue: agent?.avatarHue ?? null,
      avatarColor: agent?.avatarColor ?? null,
      activityText: agent?.activityText ?? null,
      activityAt: agent?.activityAt ?? null,
    };
  });
}

// Confere que o id existe no OpenBot. Nunca procura agente pelo nome.
function findAgentId(db, agentId) {
  const row = db.prepare('SELECT agent_id AS agentId FROM projection_agents WHERE agent_id = ? LIMIT 1').get(agentId);
  return row?.agentId ?? null;
}

export function resolveAgentId(dbPath, agentId) {
  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    return findAgentId(db, agentId);
  } finally {
    db.close();
  }
}

// Lê o histórico recente de conversa direta do agente (somente leitura).
// Prioriza a thread principal `openbot-thread-<agentId>` (onde o relay também
// entrega mensagens), evitando misturar threads de canal ou de contatos
// externos quando o agente possui múltiplas threads.
export function readAgentMessages(dbPath, requestedId, limit = 40) {
  const safeLimit = Math.max(1, Math.min(100, Math.trunc(Number(limit)) || 40));
  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    const agentId = findAgentId(db, requestedId);
    if (!agentId) return null;

    const thread = db
      .prepare('SELECT thread_id AS threadId FROM projection_threads WHERE thread_id = ? AND agent_id = ?')
      .get(`openbot-thread-${agentId}`, agentId);

    if (!thread) return { agent: agentId, threadId: null, messages: [] };

    const rows = db
      .prepare(
        `SELECT
           message_id AS id,
           author,
           json_extract(message_json, '$.text') AS text,
           created_at AS createdAt,
           json_extract(message_json, '$.delivery.id') AS deliveryId,
           json_extract(message_json, '$.turnId') AS turnId
         FROM projection_thread_messages
         WHERE thread_id = ?
           AND (
             (author = 'user' AND (item_type IS NULL OR item_type = 'userMessage') AND COALESCE(json_extract(message_json, '$.source'), 'user') = 'user')
             OR (author = 'assistant' AND item_type IN ('final_answer', 'agentMessage'))
           )
           AND json_extract(message_json, '$.text') IS NOT NULL
           AND TRIM(json_extract(message_json, '$.text')) != ''
         ORDER BY created_at DESC, ordinal DESC
         LIMIT ?`,
      )
      .all(thread.threadId, safeLimit);

    return {
      agent: agentId,
      threadId: thread.threadId,
      messages: rows.reverse().map((r) => ({
        id: r.id,
        role: r.author === 'user' ? 'user' : 'assistant',
        text: r.text,
        createdAt: r.createdAt,
        deliveryId: r.deliveryId,
        turnId: r.turnId,
      })),
    };
  } finally {
    db.close();
  }
}

// Issue #62: a cada refresh (poll de 5s, portanto também a cada carregamento
// da página), o cadastro é relido do disco e comparado aos agentes reais.
// `registryDiff` viaja no payload de /status para a UI perguntar a Hélio
// sobre agentes sem cadastro (`unregistered`) ou cadastrados que não existem
// mais no OpenBot (`missing`). `registry` (issue #62, 2ª rodada) viaja os
// próprios cadastros (id/name/room) — a UI precisa disso para montar o
// avatar/mesa de cada agente cadastrado.
// Monta o payload de /status a partir de agentes já lidos (sem tocar o
// banco) — usado tanto pelo refresh() periódico quanto, direto, por quem já
// tem os sinais em mãos (ver poll() e os handlers de escrita do cadastro).
function buildStatus(agents, registryEntries) {
  return {
    type: 'agent.status',
    at: new Date().toISOString(),
    agents: computeStatuses(agents, registryEntries),
    registry: registryEntries,
    registryDiff: diffAgentRegistry(registryEntries, agents),
  };
}

// Monta o resultado de um refresh a partir de agentes já obtidos (síncrono e
// rápido: leitura/gravação do cadastro, nunca da consulta pesada ao banco).
function buildRefreshResult(agents, registryPath) {
  // Nome e cargo do OpenBot entram no cadastro (pelo id) a cada leitura, e
  // uma entrada antiga sem deskIndex recebe a primeira mesa livre da sala;
  // o arquivo só é regravado quando algo mudou.
  const synced = syncRegistryFromOpenBot(readAgentRegistry(registryPath), agents);
  const { entries: registryEntries, changed } = fillMissingDeskIndexes(synced.entries);
  if (synced.changed || changed) writeAgentRegistry(registryPath, registryEntries);
  return { agents, status: buildStatus(agents, registryEntries) };
}

function refreshErrorResult(err) {
  const status = { type: 'agent.status', at: new Date().toISOString(), agents: [], registry: [], registryDiff: { unregistered: [], missing: [] }, error: String(err?.message || err) };
  return { agents: [], status };
}

// Issue #78: readAgentPhases() consulta o openbot-snapshot.db real e pode
// levar ~24s — rodar isso no event loop principal travava /status e as
// respostas de /registry/assign e /registry/remove atrás dela. Uma worker
// thread dedicada roda só essa consulta; o resto do refresh (síncrono,
// cadastro em disco) continua na thread principal. Um worker por servidor,
// serializando consultas (não dispara uma 2ª antes da anterior responder).
function createPhasesWorker() {
  const workerPath = fileURLToPath(new URL('./phases-worker.mjs', import.meta.url));
  const worker = new Worker(workerPath);
  let nextId = 1;
  const pending = new Map();
  worker.on('message', (msg) => {
    const resolver = pending.get(msg.id);
    if (!resolver) return;
    pending.delete(msg.id);
    if (msg.ok) resolver.resolve(msg.agents);
    else resolver.reject(new Error(msg.error));
  });
  worker.on('error', (err) => {
    for (const { reject } of pending.values()) reject(err);
    pending.clear();
  });
  worker.unref?.();
  return {
    query(dbPath, nowMs) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ id, dbPath, nowMs });
      });
    },
    terminate() {
      return worker.terminate();
    },
  };
}

function sendJson(res, status, body) {
  // Issue #82: charset explícito, mesmo application/json já sendo UTF-8 por
  // padrão (RFC 8259) — alguma ferramenta de infraestrutura no caminho de
  // publicação pode assumir Latin-1 sem essa declaração.
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body), 'utf8');
}

async function readJsonBody(req, maxBytes = 16 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw Object.assign(new Error('Corpo grande demais.'), { statusCode: 413 });
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('JSON inválido.'), { statusCode: 400 });
  }
}

function loadRelaySecret(options) {
  if (options.relaySecretFile) {
    try {
      return readFileSync(options.relaySecretFile, 'utf8').trim();
    } catch {
      return '';
    }
  }
  return (options.relaySecret || '').trim();
}

export function createStatusServer(options = {}) {
  const dbPath = options.dbPath ?? process.env.OPENBOT_DB_PATH ?? '';
  const registryPath = options.registryPath ?? process.env.AGENT_REGISTRY_PATH ?? DEFAULT_REGISTRY_PATH;
  const pollMs = Number(options.pollMs ?? process.env.STATUS_POLL_MS ?? 5000);
  const relayUrl = (options.relayUrl ?? process.env.RELAY_URL ?? '').trim();
  const relaySecret = loadRelaySecret({
    relaySecret: options.relaySecret ?? process.env.RELAY_SHARED_SECRET,
    relaySecretFile: options.relaySecretFile ?? process.env.RELAY_SHARED_SECRET_FILE,
  });

  let cache = { type: 'agent.status', at: new Date().toISOString(), agents: [], registryDiff: { unregistered: [], missing: [] } };
  // Últimos sinais crus do OpenBot (id/name/title/...), do poll mais recente
  // — para os handlers de /registry/assign e /registry/remove responderem
  // com um status correto sem precisar esperar um novo readAgentPhases()
  // (bug ativo, 10/12: essa consulta pode levar ~24s no banco real — issue
  // #78 — e travava a resposta de uma escrita já concluída com sucesso,
  // fazendo a UI achar que não salvou).
  let lastAgents = [];
  const phasesWorker = createPhasesWorker();
  const poll = async () => {
    if (!dbPath) {
      const result = refreshErrorResult(new Error('OPENBOT_DB_PATH não definido'));
      lastAgents = result.agents;
      cache = result.status;
      return;
    }
    try {
      const agents = await phasesWorker.query(dbPath, Date.now());
      const result = buildRefreshResult(agents, registryPath);
      lastAgents = result.agents;
      cache = result.status;
    } catch (err) {
      const result = refreshErrorResult(err);
      lastAgents = result.agents;
      cache = result.status;
    }
  };
  // issue #78: a consulta pesada roda na worker thread; nunca duas ao mesmo
  // tempo — um poll em andamento (periódico ou disparado por uma escrita)
  // segura o próximo até terminar, em vez de empilhar na worker.
  let pollInFlight = null;
  const schedulePoll = () => {
    if (!pollInFlight) pollInFlight = poll().finally(() => { pollInFlight = null; });
    return pollInFlight;
  };
  let initialPoll = schedulePoll();
  const timer = setInterval(schedulePoll, pollMs);
  timer.unref?.();

  function relayError(upstream, fallback) {
    if (upstream.status === 403) return 'Envio indisponível para este agente.';
    if (upstream.status === 404) return 'Entrega não encontrada.';
    return upstream.message || fallback;
  }

  async function callRelay(path, init = {}) {
    if (!relayUrl || !relaySecret) {
      return { ok: false, status: 503, message: 'Relay de mensagens não configurado no servidor.' };
    }
    try {
      const target = new URL(path.replace(/^\//, ''), relayUrl.endsWith('/') ? relayUrl : `${relayUrl}/`);
      const res = await fetch(target, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
        headers: {
          ...init.headers,
          'x-relay-secret': relaySecret,
        },
      });
      const text = await res.text();
      let body = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        body = null;
      }
      if (res.status === 401) {
        return { ok: false, status: 502, message: 'Falha de autenticação do servidor com o relay.' };
      }
      return { ok: res.ok, status: res.status, body };
    } catch {
      return { ok: false, status: 502, message: 'Relay de mensagens indisponível.' };
    }
  }

  const server = createServer(async (req, res) => {
    // Primeira requisição espera o poll inicial terminar (como era antes,
    // quando ele rodava de forma síncrona antes de listen()); nas próximas,
    // cache/lastAgents já estão prontos e ninguém espera a worker thread.
    if (initialPoll) {
      await initialPoll;
      initialPoll = null;
    }

    let url;
    try {
      url = new URL(req.url, 'http://status.local');
    } catch {
      sendJson(res, 400, { error: 'URL inválida.' });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/status') {
      sendJson(res, 200, cache);
      return;
    }

    // Issue #62: resposta de Hélio ao modal de agente sem cadastro — grava a
    // sala escolhida no arquivo versionado (id entra no cadastro e, por
    // compartilhar o mesmo arquivo, fica permitido no relay também, sem
    // reinício manual de nenhum dos dois processos).
    if (req.method === 'POST' && url.pathname === '/registry/assign') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message });
        return;
      }
      const agentId = typeof body?.agentId === 'string' ? body.agentId.trim() : '';
      const name = typeof body?.name === 'string' ? body.name.trim() : '';
      const room = typeof body?.room === 'string' ? body.room.trim() : '';
      if (!agentId || !name) {
        sendJson(res, 400, { error: 'agentId e name são obrigatórios.' });
        return;
      }
      if (!ROOMS.includes(room)) {
        sendJson(res, 400, { error: `room precisa ser uma das salas: ${ROOMS.join(', ')}.` });
        return;
      }
      const existing = readAgentRegistry(registryPath);
      // Issue #62: a paleta visual (p) é sorteada só na 1ª vez que o agente
      // entra no cadastro e fica gravada — uma troca de sala NUNCA gera uma
      // paleta nova. Na 1ª vez, evita a aparência de quem já está cadastrado
      // (generateDistinctPalette, regra em shared/agent-palette.mjs).
      const previous = existing.find((entry) => entry.id === agentId);
      const others = existing.filter((entry) => entry.id !== agentId);
      let p = previous?.profile?.p || previous?.p;
      if (!p) {
        const look = generateDistinctPalette(agentId, others.map((entry) => entry.profile?.p || entry.p).filter(Boolean));
        if (!look.unique) console.warn(`Issue #62: nenhuma aparência livre para ${agentId} em ${look.tries} tentativas; ficou com a última (repete a de outro agente).`);
        p = look.p;
      }
      // Mesa: na mesma sala, mantém a que já tinha; senão, a primeira livre
      // da sala escolhida, gravada como profile.deskIndex.
      const keepDesk = previous?.room === room && Number.isInteger(previous?.profile?.deskIndex);
      const deskIndex = keepDesk ? previous.profile.deskIndex : firstFreeDeskIndex(others, room);
      if (deskIndex < 0) {
        sendJson(res, 409, { error: `A sala ${room} não tem mesa livre.` });
        return;
      }
      // Itens da mesa antiga saem numa troca de sala (a rota vem sempre da
      // sala, não é gravada no cadastro). Status não é característica: nunca
      // vai para o cadastro.
      const { items, ...kept } = previous?.profile || {};
      const profile = keepDesk ? { ...previous.profile, deskIndex, p } : { ...kept, deskIndex, p };
      const entries = [...others, { id: agentId, name, room, profile }];
      writeAgentRegistry(registryPath, entries);
      // A escrita já está em disco: responde com o status montado a partir
      // dela e dos últimos sinais conhecidos (sem reconsultar o banco), e só
      // então faz um refresh() completo fora do caminho da resposta — se
      // ficar lento (#78), quem já tinha salvo não vê mais "falha".
      cache = buildStatus(lastAgents, entries);
      sendJson(res, 200, cache);
      setImmediate(schedulePoll);
      return;
    }

    // Issue #62: resposta de Hélio ao modal de agente removido — confirma e
    // tira o agente do cadastro (desabilitando-o no relay pelo mesmo efeito).
    if (req.method === 'POST' && url.pathname === '/registry/remove') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message });
        return;
      }
      const agentId = typeof body?.agentId === 'string' ? body.agentId.trim() : '';
      if (!agentId) {
        sendJson(res, 400, { error: 'agentId é obrigatório.' });
        return;
      }
      const entries = readAgentRegistry(registryPath).filter((entry) => entry.id !== agentId);
      writeAgentRegistry(registryPath, entries);
      cache = buildStatus(lastAgents, entries);
      sendJson(res, 200, cache);
      setImmediate(schedulePoll);
      return;
    }

    const messagesMatch = url.pathname.match(/^\/agents\/([^/]+)\/messages$/);
    if (messagesMatch) {
      let agentParam;
      try {
        agentParam = decodeURIComponent(messagesMatch[1]);
      } catch {
        sendJson(res, 400, { error: 'Id de agente inválido.' });
        return;
      }

      if (!dbPath) {
        sendJson(res, 503, { error: 'Banco de dados do OpenBot não configurado.' });
        return;
      }

      if (req.method === 'GET') {
        try {
          const limit = url.searchParams.get('limit');
          const history = readAgentMessages(dbPath, agentParam, limit ?? undefined);
          if (!history) {
            sendJson(res, 404, { error: 'Agente não encontrado.' });
            return;
          }
          sendJson(res, 200, history);
        } catch {
          sendJson(res, 500, { error: 'Falha ao ler histórico do agente.' });
        }
        return;
      }

      if (req.method === 'POST') {
        if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
          sendJson(res, 415, { error: 'Envie a mensagem em JSON.' });
          return;
        }
        let body;
        try {
          body = await readJsonBody(req);
        } catch (err) {
          sendJson(res, err.statusCode || 400, { error: err.message });
          return;
        }
        const text = typeof body?.text === 'string' ? body.text.trim() : '';
        if (!text || text.length > 4000) {
          sendJson(res, 400, { error: 'Mensagem obrigatória (até 4000 caracteres).' });
          return;
        }
        let agentId;
        try {
          agentId = resolveAgentId(dbPath, agentParam);
        } catch {
          sendJson(res, 500, { error: 'Falha ao consultar agente no banco.' });
          return;
        }
        if (!agentId) {
          sendJson(res, 404, { error: 'Agente não encontrado.' });
          return;
        }
        const upstream = await callRelay('/relay/messages', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ agentId, text }),
        });
        if (!upstream.ok) {
          sendJson(res, upstream.status, { error: relayError(upstream, 'Falha ao enviar mensagem ao agente.') });
          return;
        }
        const deliveryId = upstream.body?.deliveryId;
        if (typeof deliveryId !== 'string' || !deliveryId.trim()) {
          sendJson(res, 502, { error: 'O relay não confirmou a entrega da mensagem.' });
          return;
        }
        sendJson(res, 202, {
          deliveryId,
          status: upstream.body?.status ?? 'queued',
          agent: agentId,
        });
        return;
      }
    }

    const deliveryMatch = req.method === 'GET' && url.pathname.match(/^\/agents\/([^/]+)\/deliveries\/([^/]+)$/);
    if (deliveryMatch) {
      let agentParam;
      let deliveryId;
      try {
        agentParam = decodeURIComponent(deliveryMatch[1]);
        deliveryId = decodeURIComponent(deliveryMatch[2]);
      } catch {
        sendJson(res, 400, { error: 'Parâmetros inválidos.' });
        return;
      }
      if (!deliveryId || deliveryId.includes('/') || deliveryId.includes('..')) {
        sendJson(res, 400, { error: 'deliveryId inválido.' });
        return;
      }
      if (!dbPath) {
        sendJson(res, 503, { error: 'Banco de dados do OpenBot não configurado.' });
        return;
      }
      let agentId;
      try {
        agentId = resolveAgentId(dbPath, agentParam);
      } catch {
        sendJson(res, 500, { error: 'Falha ao consultar agente no banco.' });
        return;
      }
      if (!agentId) {
        sendJson(res, 404, { error: 'Agente não encontrado.' });
        return;
      }
      const upstream = await callRelay(
        `/relay/deliveries/${encodeURIComponent(agentId)}/${encodeURIComponent(deliveryId)}`,
        { method: 'GET' },
      );
      if (!upstream.ok) {
        sendJson(res, upstream.status, { error: relayError(upstream, 'Falha ao consultar entrega.') });
        return;
      }
      sendJson(res, 200, {
        deliveryId: upstream.body?.deliveryId ?? deliveryId,
        status: upstream.body?.status ?? null,
        answer: upstream.body?.answer ?? null,
        error: upstream.body?.status === 'failed' ? 'O agente não conseguiu concluir a resposta.' : null,
      });
      return;
    }

    res.writeHead(404);
    res.end();
  });

  server.on('close', () => {
    clearInterval(timer);
    phasesWorker.terminate();
  });
  return server;
}

function startServer() {
  const port = Number(process.env.STATUS_PORT || 8787);
  const server = createStatusServer();
  // Loopback only: the browser never reaches this except through Vite's
  // same-origin proxy, and it never binds beyond localhost.
  server.listen(port, '127.0.0.1');
  return server;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) startServer();
