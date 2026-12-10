import { readFileSync, writeFileSync, renameSync } from 'node:fs';

// As 6 salas da cena (src/main.js, const ROOMS) — a mesma enumeração usada
// aqui para validar a sala escolhida por Hélio ao cadastrar um agente novo.
export const ROOMS = ['helio', 'bot', 'lounge', 'tech', 'areas', 'cowork'];
// Quantas mesas de trabalho cada sala tem na cena (src/main.js, chamadas de
// desk()); o teste tests/registry-desks.spec.js confere que bate com a cena.
// Sala do Hélio e Lounge não têm mesa (são lugares de espera/descanso).
export const DESK_COUNT = { helio: 0, bot: 1, lounge: 0, tech: 5, areas: 6, cowork: 10 };

// Primeira mesa livre da sala (menor deskIndex que nenhuma outra entrada da
// mesma sala usa). -1 quando a sala está lotada.
export function firstFreeDeskIndex(entries, room, exceptId) {
  const used = new Set(entries.filter((e) => e.id !== exceptId && e.room === room).map((e) => e.profile?.deskIndex));
  for (let i = 0; i < (DESK_COUNT[room] || 0); i++) if (!used.has(i)) return i;
  return -1;
}

// Toda entrada precisa de profile.deskIndex. Uma entrada antiga sem ele
// recebe a primeira mesa livre da sala; `changed` diz se vale regravar.
export function fillMissingDeskIndexes(registryEntries) {
  let changed = false;
  const entries = [];
  for (const entry of registryEntries) {
    if (Number.isInteger(entry.profile?.deskIndex)) { entries.push(entry); continue; }
    const deskIndex = firstFreeDeskIndex([...entries, ...registryEntries.filter((e) => Number.isInteger(e.profile?.deskIndex))], entry.room, entry.id);
    if (deskIndex < 0) { entries.push(entry); continue; }
    changed = true;
    entries.push({ ...entry, profile: { ...entry.profile, deskIndex } });
  }
  return { entries, changed };
}

// Issue #62: cadastro agente↔sala versionado no repositório, lido por ambos
// status-server.mjs (para computeStatuses) e relay.mjs (para a allowlist),
// no lugar das antigas listas fixas (OFFICE_NAMES e RELAY_ALLOWED_AGENT_IDS).
// Lê e tolera ausência do arquivo (cadastro vazio), igual ao padrão de
// leitura de dbPath em readAgentPhases: cada chamada reabre o arquivo, sem
// cache em memória, para nunca exigir reinício do processo depois de uma
// escrita (própria ou de outro processo apontando para o mesmo arquivo).
// Formato do arquivo: lista simples de entradas (docs/agentes-cadastrados.md).
// O formato { _help, agents } da 6ª rodada continua aceito na leitura.
export function readAgentRegistry(path) {
  try {
    const data = JSON.parse(readFileSync(path, 'utf8'));
    if (Array.isArray(data)) return data;
    return Array.isArray(data?.agents) ? data.agents : [];
  } catch {
    return [];
  }
}

// Escrita atômica (grava num arquivo temporário no mesmo diretório e troca
// com rename) para nunca deixar o arquivo truncado/inválido para um leitor
// concorrente (ex. o relay, lendo no meio de uma escrita do status-server).
// Grava sempre a lista simples: um arquivo antigo { _help, agents } vira lista
// no primeiro cadastro/remoção feito pela UI.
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

// Nome e cargo são do OpenBot (como a cor da camisa, #41): a cada leitura do
// banco, cada entrada do cadastro recebe o `name` e o `title` (→ profile.role)
// do agente com o MESMO id. Sem agente vivo, sem title ou com nome vazio,
// mantém o valor gravado. `changed` diz se vale regravar o arquivo.
export function syncRegistryFromOpenBot(registryEntries, liveAgents) {
  const liveById = new Map(liveAgents.map((a) => [a.id, a]));
  let changed = false;
  const entries = registryEntries.map((entry) => {
    const live = liveById.get(entry.id);
    if (!live) return entry;
    const name = typeof live.name === 'string' && live.name.trim() ? live.name.trim() : entry.name;
    const role = typeof live.title === 'string' && live.title.trim() ? live.title.trim() : entry.profile?.role;
    if (name === entry.name && role === entry.profile?.role) return entry;
    changed = true;
    return role === undefined ? { ...entry, name } : { ...entry, name, profile: { ...entry.profile, role } };
  });
  return { entries, changed };
}
