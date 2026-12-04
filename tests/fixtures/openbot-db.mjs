import Database from 'better-sqlite3';

// Minimal slice of the real openbot.db schema (ADR 0001/0003): just the
// tables and columns readAgentPhases() reads, not a full replica. Lets tests
// build a disposable SQLite file per phase scenario without the production
// snapshot.
export function buildFixtureDb(path, agents) {
  const db = new Database(path);
  db.exec(`
    CREATE TABLE projection_agents (agent_id TEXT PRIMARY KEY, sort_order INTEGER, agent_json TEXT);
    CREATE TABLE agent_usage_activity (agent_id TEXT, occurred_at TEXT);
    CREATE TABLE projection_threads (thread_id TEXT PRIMARY KEY, agent_id TEXT, active_turn_id TEXT);
    CREATE TABLE projection_turns (turn_id TEXT PRIMARY KEY, status TEXT);
    CREATE TABLE projection_thread_activities (thread_id TEXT, activity_type TEXT, created_at TEXT);
    CREATE TABLE projection_deliveries (recipient_agent_id TEXT, status TEXT, created_at TEXT);
    CREATE TABLE agent_waits (agent_id TEXT, woken_at TEXT);
    CREATE TABLE projection_provider_sessions (thread_id TEXT, state TEXT, updated_at TEXT, last_event_sequence INTEGER);
    CREATE TABLE projection_thread_messages (thread_id TEXT, ordinal INTEGER, item_type TEXT, created_at TEXT, message_json TEXT);
  `);

  const insertAgent = db.prepare('INSERT INTO projection_agents (agent_id, sort_order, agent_json) VALUES (?, ?, ?)');
  const insertThread = db.prepare('INSERT INTO projection_threads (thread_id, agent_id, active_turn_id) VALUES (?, ?, ?)');
  const insertTurn = db.prepare('INSERT INTO projection_turns (turn_id, status) VALUES (?, ?)');
  const insertActivity = db.prepare('INSERT INTO projection_thread_activities (thread_id, activity_type, created_at) VALUES (?, ?, ?)');
  const insertDelivery = db.prepare('INSERT INTO projection_deliveries (recipient_agent_id, status, created_at) VALUES (?, ?, ?)');
  const insertWait = db.prepare('INSERT INTO agent_waits (agent_id, woken_at) VALUES (?, ?)');
  const insertSession = db.prepare('INSERT INTO projection_provider_sessions (thread_id, state, updated_at, last_event_sequence) VALUES (?, ?, ?, ?)');
  const insertUsage = db.prepare('INSERT INTO agent_usage_activity (agent_id, occurred_at) VALUES (?, ?)');
  const insertMessage = db.prepare(
    'INSERT INTO projection_thread_messages (thread_id, ordinal, item_type, created_at, message_json) VALUES (?, ?, ?, ?, ?)',
  );

  agents.forEach((agent, i) => {
    const agentId = agent.agentId || `agent-${i}`;
    const threadId = `thread-${i}`;
    insertAgent.run(agentId, i, JSON.stringify({ name: agent.name }));
    insertThread.run(threadId, agentId, agent.activeTurnId ?? null);
    if (agent.activeTurnId) insertTurn.run(agent.activeTurnId, agent.turnStatus ?? 'running');
    if (agent.waitOpen) insertWait.run(agentId, null);
    if (agent.restartAt) insertActivity.run(threadId, 'turn.interrupted-by-restart', agent.restartAt);
    if (agent.lastActivityAt) insertActivity.run(threadId, 'turn.completed', agent.lastActivityAt);
    if (agent.deliveryAt) insertDelivery.run(agentId, 'completed', agent.deliveryAt);
    if (agent.usageAt) insertUsage.run(agentId, agent.usageAt);
    if (agent.session) insertSession.run(threadId, agent.session.state, agent.session.updatedAt, agent.session.sequence ?? 1);
    (agent.messages ?? []).forEach((msg, ordinal) =>
      insertMessage.run(threadId, ordinal, msg.itemType, msg.createdAt, JSON.stringify({ questionPrompt: { resolution: msg.resolution ?? null } })),
    );
  });

  db.close();
}
