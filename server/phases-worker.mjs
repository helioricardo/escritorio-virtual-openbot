// Issue #78: readAgentPhases() consulta o openbot-snapshot.db real e pode
// levar ~24s. Rodar isso numa worker thread, em vez do event loop principal
// do status-server, mantém /status, /registry/assign e /registry/remove
// respondendo durante esse tempo (ver lastAgents em status-server.mjs).
import { parentPort } from 'node:worker_threads';
import { readAgentPhases } from './status-server.mjs';

parentPort.on('message', ({ id, dbPath, nowMs }) => {
  try {
    const agents = readAgentPhases(dbPath, nowMs);
    parentPort.postMessage({ id, ok: true, agents });
  } catch (err) {
    parentPort.postMessage({ id, ok: false, error: String(err?.message || err) });
  }
});
