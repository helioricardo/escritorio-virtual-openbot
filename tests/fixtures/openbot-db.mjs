import Database from 'better-sqlite3';

// Minimal slice of the real openbot.db schema (ADR 0001/0003): just the
// tables and columns readAgentPhases() reads, not a full replica. Lets tests
// build a disposable SQLite file per phase scenario without the production
// snapshot.
export function buildFixtureDb(path, agents, extra = {}) {
  const db = new Database(path);
  db.exec(`
    CREATE TABLE projection_agents (agent_id TEXT PRIMARY KEY, sort_order INTEGER, agent_json TEXT);
    CREATE TABLE agent_usage_activity (agent_id TEXT, occurred_at TEXT, session_id TEXT);
    CREATE TABLE projection_threads (thread_id TEXT PRIMARY KEY, agent_id TEXT, active_turn_id TEXT);
    CREATE TABLE projection_turns (turn_id TEXT PRIMARY KEY, status TEXT);
    CREATE TABLE projection_thread_activities (thread_id TEXT, activity_type TEXT, created_at TEXT);
    CREATE TABLE projection_deliveries (message_id TEXT, recipient_agent_id TEXT, status TEXT, created_at TEXT);
    CREATE TABLE agent_waits (agent_id TEXT, woken_at TEXT);
    CREATE TABLE projection_provider_sessions (thread_id TEXT, state TEXT, updated_at TEXT, last_event_sequence INTEGER);
    CREATE TABLE projection_thread_messages (thread_id TEXT, ordinal INTEGER, item_type TEXT, created_at TEXT, message_json TEXT);
    CREATE TABLE projection_channel_tasks (task_id TEXT PRIMARY KEY, channel_id TEXT, task_json TEXT);
    CREATE TABLE projection_mailbox_messages (message_id TEXT PRIMARY KEY, sender_agent_id TEXT, reply_to_message_id TEXT, created_at TEXT, message_json TEXT);
  `);

  const insertAgent = db.prepare('INSERT INTO projection_agents (agent_id, sort_order, agent_json) VALUES (?, ?, ?)');
  const insertThread = db.prepare('INSERT INTO projection_threads (thread_id, agent_id, active_turn_id) VALUES (?, ?, ?)');
  const insertTurn = db.prepare('INSERT INTO projection_turns (turn_id, status) VALUES (?, ?)');
  const insertActivity = db.prepare('INSERT INTO projection_thread_activities (thread_id, activity_type, created_at) VALUES (?, ?, ?)');
  const insertDelivery = db.prepare('INSERT INTO projection_deliveries (message_id, recipient_agent_id, status, created_at) VALUES (?, ?, ?, ?)');
  const insertWait = db.prepare('INSERT INTO agent_waits (agent_id, woken_at) VALUES (?, ?)');
  const insertSession = db.prepare('INSERT INTO projection_provider_sessions (thread_id, state, updated_at, last_event_sequence) VALUES (?, ?, ?, ?)');
  const insertUsage = db.prepare('INSERT INTO agent_usage_activity (agent_id, occurred_at, session_id) VALUES (?, ?, ?)');
  const insertMessage = db.prepare(
    'INSERT INTO projection_thread_messages (thread_id, ordinal, item_type, created_at, message_json) VALUES (?, ?, ?, ?, ?)',
  );
  const insertChannelTask = db.prepare('INSERT INTO projection_channel_tasks (task_id, channel_id, task_json) VALUES (?, ?, ?)');
  const insertMailboxMessage = db.prepare(
    'INSERT INTO projection_mailbox_messages (message_id, sender_agent_id, reply_to_message_id, created_at, message_json) VALUES (?, ?, ?, ?, ?)',
  );

  agents.forEach((agent, i) => {
    const agentId = agent.agentId || `agent-${i}`;
    const threadId = `thread-${i}`;
    // Issue #41: avatarHue/avatarColor crus, repassados por readAgentPhases().
    insertAgent.run(agentId, i, JSON.stringify({ name: agent.name, avatarHue: agent.avatarHue ?? null, avatarColor: agent.avatarColor ?? null }));
    insertThread.run(threadId, agentId, agent.activeTurnId ?? null);
    if (agent.activeTurnId) insertTurn.run(agent.activeTurnId, agent.turnStatus ?? 'running');
    if (agent.waitOpen) insertWait.run(agentId, null);
    if (agent.restartAt) insertActivity.run(threadId, 'turn.interrupted-by-restart', agent.restartAt);
    if (agent.lastActivityAt) insertActivity.run(threadId, 'turn.completed', agent.lastActivityAt);
    if (agent.deliveryAt) insertDelivery.run(null, agentId, 'completed', agent.deliveryAt);
    if (agent.usageAt) insertUsage.run(agentId, agent.usageAt, agent.usageSessionId ?? null);
    // Issue #89: sessões de manutenção da plataforma (memory-review,
    // finish-check) escrevem em agent_usage_activity sem ser trabalho real.
    (agent.usageEvents ?? []).forEach((e) => insertUsage.run(agentId, e.occurredAt, e.sessionId ?? null));
    if (agent.session) insertSession.run(threadId, agent.session.state, agent.session.updatedAt, agent.session.sequence ?? 1);
    // Issue #22: commentary (texto livre, item.text) e question_prompt (texto
    // da pergunta em questionPrompt.questions[0].question, além da resolution
    // já usada desde a #32).
    (agent.messages ?? []).forEach((msg, ordinal) => {
      const messageJson =
        msg.itemType === 'commentary'
          ? { text: msg.text ?? '' }
          : { questionPrompt: { resolution: msg.resolution ?? null, questions: [{ question: msg.question ?? '' }] } };
      insertMessage.run(threadId, ordinal, msg.itemType, msg.createdAt, JSON.stringify(messageJson));
    });
  });

  // Issue #26, sinal 1 (delegação por canal): cada tarefa do canal
  // (channel_assign/channel_transfer) tem ownerAgentId, state e
  // dependencies (ids de outras tarefas) no próprio task_json.
  (extra.channelTasks ?? []).forEach((task) => {
    insertChannelTask.run(
      task.taskId,
      task.channelId ?? 'channel-1',
      JSON.stringify({ id: task.taskId, ownerAgentId: task.ownerAgentId, state: task.state ?? 'running', dependencies: task.dependencies ?? [] }),
    );
  });

  // Issue #26, sinal 2 (conversa direta via send_message): mensagem em
  // projection_mailbox_messages (quem mandou, se espera resposta, e se é
  // resposta a outra) ligada por message_id a uma entrega em
  // projection_deliveries (para quem foi).
  (extra.mailboxMessages ?? []).forEach((msg) => {
    insertMailboxMessage.run(
      msg.messageId,
      msg.senderAgentId,
      msg.replyToMessageId ?? null,
      msg.createdAt ?? new Date().toISOString(),
      JSON.stringify(msg.expectsReply === undefined ? {} : { expectsReply: msg.expectsReply }),
    );
    if (msg.recipientAgentId) insertDelivery.run(msg.messageId, msg.recipientAgentId, 'completed', msg.createdAt ?? new Date().toISOString());
  });

  db.close();
}
