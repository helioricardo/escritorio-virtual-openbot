import { readFileSync, writeFileSync, renameSync } from 'node:fs';

// As 6 salas da cena (src/main.js, const ROOMS) — a mesma enumeração usada
// aqui para validar a sala escolhida por Hélio ao cadastrar um agente novo.
export const ROOMS = ['helio', 'bot', 'lounge', 'tech', 'areas', 'cowork'];

// Issue #62: cadastro agente↔sala versionado no repositório, lido por ambos
// status-server.mjs (para computeStatuses) e relay.mjs (para a allowlist),
// no lugar das antigas listas fixas (OFFICE_NAMES e RELAY_ALLOWED_AGENT_IDS).
// Lê e tolera ausência do arquivo (cadastro vazio), igual ao padrão de
// leitura de dbPath em readAgentPhases: cada chamada reabre o arquivo, sem
// cache em memória, para nunca exigir reinício do processo depois de uma
// escrita (própria ou de outro processo apontando para o mesmo arquivo).
export function readAgentRegistry(path) {
  try {
    const data = JSON.parse(readFileSync(path, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

// Escrita atômica (grava num arquivo temporário no mesmo diretório e troca
// com rename) para nunca deixar o arquivo truncado/inválido para um leitor
// concorrente (ex. o relay, lendo no meio de uma escrita do status-server).
export function writeAgentRegistry(path, entries) {
  const tmpPath = `${path}.tmp-${process.pid}-${Date.now()}`;
  writeFileSync(tmpPath, `${JSON.stringify(entries, null, 2)}\n`);
  renameSync(tmpPath, path);
}

// Compara o cadastro com os agentes reais (projection_agents), por id —
// nome pode mudar, id não. `unregistered`: existe no OpenBot mas não no
// cadastro (issue #62, caso 2: pergunta a sala). `missing`: estava no
// cadastro mas não existe mais no OpenBot (caso 1: pergunta se foi
// removido).
export function diffAgentRegistry(registryEntries, liveAgents) {
  const registeredIds = new Set(registryEntries.map((e) => e.id));
  const liveIds = new Set(liveAgents.map((a) => a.id));
  return {
    unregistered: liveAgents.filter((a) => !registeredIds.has(a.id)).map((a) => ({ id: a.id, name: a.name })),
    missing: registryEntries.filter((e) => !liveIds.has(e.id)).map((e) => ({ id: e.id, name: e.name, room: e.room })),
  };
}
