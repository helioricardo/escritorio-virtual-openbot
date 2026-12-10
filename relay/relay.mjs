import { createServer } from 'node:http';
import { timingSafeEqual, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { readAgentRegistry } from '../shared/agent-registry.mjs';

// Issue #21: a API local de automação do OpenBot só escuta em loopback, numa
// máquina que pode ser diferente da que roda o escritorio-dev/produção. Este
// relay roda no host do OpenBot (onde o loopback funciona) e expõe, pela
// rede local, só as duas ações que o status-server.mjs precisa — nunca um
// passthrough genérico da API do OpenBot.
const MAX_TEXT_LENGTH = 4000;

export function readSecretFile(path) {
  return readFileSync(path, 'utf8').trim();
}

export function readAutomationCredentials(dir) {
  const url = readFileSync(join(dir, 'url'), 'utf8').trim();
  const token = readFileSync(join(dir, 'token'), 'utf8').trim();
  return { url, token };
}

// Comparação de tempo constante: evita que a diferença de tempo de resposta
// revele, byte a byte, até onde um segredo tentado bate com o real.
function secretsMatch(provided, expected) {
  const a = Buffer.from(String(provided || ''));
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

// Nunca repassa o corpo/cabeçalho bruto do OpenBot ao chamador: um 401 do
// OpenBot normalmente significa que é o TOKEN DO PROXY que está errado (erro
// de operação nossa, não do chamador), e um corpo de erro do OpenBot pode
// conter detalhes internos que não são do chamador. Cada status vira uma
// mensagem fixa, e o detalhe real só vai para o log de auditoria.
function translateAutomationError(status) {
  if (status === 404) return { status: 404, message: 'Agente ou entrega não encontrados.' };
  if (status === 401 || status === 403) return { status: 502, message: 'Falha de autenticação do proxy com o OpenBot.' };
  if (status >= 400 && status < 500) return { status: 502, message: 'O OpenBot rejeitou a solicitação.' };
  return { status: 502, message: 'Falha ao comunicar com o OpenBot.' };
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req, maxBytes = 16 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw Object.assign(new Error('corpo grande demais'), { statusCode: 413 });
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('JSON inválido'), { statusCode: 400 });
  }
}

async function postAutomationMessage(config, agentId, text) {
  // A API de automação do OpenBot exige clientMessageId (um UUID) no corpo;
  // sem ele, responde 400 "clientMessageId is invalid" (achado do DevOps ao
  // implantar o PR #60 — confirmado contra a API real, com e sem o campo).
  const res = await fetch(new URL(`v1/agents/${agentId}/messages`, config.automationUrl), {
    method: 'POST',
    headers: { authorization: `Bearer ${config.automationToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ text, clientMessageId: randomUUID() }),
  });
  const bodyText = await res.text();
  let body = null;
  try { body = bodyText ? JSON.parse(bodyText) : null; } catch { /* ignorado: cai no ramo de erro */ }
  return { ok: res.ok, status: res.status, body };
}

async function getAutomationDelivery(config, agentId, deliveryId) {
  const res = await fetch(new URL(`v1/agents/${agentId}/deliveries/${deliveryId}`, config.automationUrl), {
    method: 'GET',
    headers: { authorization: `Bearer ${config.automationToken}` },
  });
  const bodyText = await res.text();
  let body = null;
  try { body = bodyText ? JSON.parse(bodyText) : null; } catch { /* ignorado: cai no ramo de erro */ }
  return { ok: res.ok, status: res.status, body };
}

// Issue #62: a lista permitida pode vir do arquivo de cadastro versionado
// (config.agentsFile), relido a cada chamada — igual ao padrão de dbPath em
// status-server.mjs — para uma sala/agente novo cadastrado por Hélio valer
// sem reiniciar o relay. Sem agentsFile, cai no Set estático (compatível com
// RELAY_ALLOWED_AGENT_IDS e com os testes existentes).
function getAllowedAgentIds(config) {
  if (!config.agentsFile) return config.allowedAgentIds;
  return new Set(readAgentRegistry(config.agentsFile).map((entry) => entry.id));
}

function audit(config, entry) {
  // Nunca inclua segredo/token aqui — só identidade observável (IP de
  // origem), ação e resultado.
  config.auditLog({ at: new Date().toISOString(), ...entry });
}

/**
 * @param {object} config
 * @param {string} config.sharedSecret segredo próprio do relay (não é o token do OpenBot)
 * @param {string} config.automationUrl base da API local de automação do OpenBot
 * @param {string} config.automationToken token da API local de automação (nunca sai deste processo)
 * @param {Set<string>} config.allowedAgentIds lista permitida de ids de agente
 * @param {(entry: object) => void} [config.auditLog] receptor do log de auditoria (padrão: console.log)
 */
export function createRelayServer(config) {
  const auditLog = config.auditLog || ((entry) => console.log(JSON.stringify(entry)));
  const cfg = { ...config, auditLog };

  return createServer(async (req, res) => {
    const remoteAddress = req.socket.remoteAddress;
    const url = new URL(req.url, 'http://relay.local');

    // Sem CORS: nenhuma resposta (nem a de erro/CORS preflight) recebe
    // cabeçalhos Access-Control-*. Isso fecha o acesso via navegador; quem
    // chama este relay é sempre um processo de servidor (status-server.mjs).
    if (req.method === 'OPTIONS') { res.writeHead(404); res.end(); return; }

    const providedSecret = req.headers['x-relay-secret'];
    if (!secretsMatch(providedSecret, cfg.sharedSecret)) {
      audit(cfg, { action: 'auth', result: 'denied', remoteAddress });
      sendJson(res, 401, { error: 'Segredo do relay ausente ou inválido.' });
      return;
    }

    try {
      if (req.method === 'POST' && url.pathname === '/relay/messages') {
        const body = await readJsonBody(req);
        const { agentId, text } = body;
        if (typeof agentId !== 'string' || !agentId) {
          sendJson(res, 400, { error: 'agentId é obrigatório.' });
          return;
        }
        if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT_LENGTH) {
          sendJson(res, 400, { error: `text é obrigatório (até ${MAX_TEXT_LENGTH} caracteres).` });
          return;
        }
        if (!getAllowedAgentIds(cfg).has(agentId)) {
          audit(cfg, { action: 'messages.send', result: 'not-allowed', agentId, remoteAddress });
          sendJson(res, 403, { error: 'Agente não está na lista permitida.' });
          return;
        }

        const upstream = await postAutomationMessage(cfg, agentId, text);
        if (!upstream.ok) {
          audit(cfg, { action: 'messages.send', result: 'upstream-error', agentId, remoteAddress, upstreamStatus: upstream.status });
          const translated = translateAutomationError(upstream.status);
          sendJson(res, translated.status, { error: translated.message });
          return;
        }
        const delivery = upstream.body?.deliveries?.[0];
        audit(cfg, { action: 'messages.send', result: 'ok', agentId, remoteAddress, deliveryId: delivery?.id });
        sendJson(res, 202, { deliveryId: delivery?.id ?? null, status: delivery?.status ?? null });
        return;
      }

      const deliveryMatch = req.method === 'GET' && url.pathname.match(/^\/relay\/deliveries\/([^/]+)\/([^/]+)$/);
      if (deliveryMatch) {
        const [, agentId, deliveryId] = deliveryMatch;
        if (!getAllowedAgentIds(cfg).has(agentId)) {
          audit(cfg, { action: 'deliveries.get', result: 'not-allowed', agentId, remoteAddress });
          sendJson(res, 403, { error: 'Agente não está na lista permitida.' });
          return;
        }
        const upstream = await getAutomationDelivery(cfg, agentId, deliveryId);
        if (!upstream.ok) {
          audit(cfg, { action: 'deliveries.get', result: 'upstream-error', agentId, deliveryId, remoteAddress, upstreamStatus: upstream.status });
          const translated = translateAutomationError(upstream.status);
          sendJson(res, translated.status, { error: translated.message });
          return;
        }
        audit(cfg, { action: 'deliveries.get', result: 'ok', agentId, deliveryId, remoteAddress });
        sendJson(res, 200, {
          deliveryId: upstream.body?.id ?? deliveryId,
          status: upstream.body?.status ?? null,
          answer: upstream.body?.answer ?? null,
          error: upstream.body?.error ?? null,
        });
        return;
      }

      res.writeHead(404);
      res.end();
    } catch (err) {
      // Qualquer falha inesperada (ex.: automação fora do ar) pode conter
      // detalhes do ambiente do proxy — nunca repassada ao chamador.
      audit(cfg, { action: 'error', result: 'internal-error', remoteAddress, message: String(err?.message || err) });
      const statusCode = err?.statusCode && err.statusCode < 500 ? err.statusCode : 502;
      sendJson(res, statusCode, { error: statusCode < 500 ? String(err.message) : 'Falha interna do proxy.' });
    }
  });
}

export function loadConfigFromEnv(env = process.env) {
  const automationDir = env.RELAY_OPENBOT_AUTOMATION_DIR || join(homedir(), '.config/OpenBot/automation');
  const { url: automationUrl, token: automationToken } = readAutomationCredentials(automationDir);

  const sharedSecret = env.RELAY_SHARED_SECRET_FILE ? readSecretFile(env.RELAY_SHARED_SECRET_FILE) : env.RELAY_SHARED_SECRET;
  if (!sharedSecret) throw new Error('RELAY_SHARED_SECRET_FILE ou RELAY_SHARED_SECRET precisa estar definido.');

  // Issue #62: RELAY_AGENTS_FILE aponta para o mesmo cadastro versionado
  // (config/agentes-cadastrados.json) que o status-server.mjs lê e escreve —
  // substitui RELAY_ALLOWED_AGENT_IDS, que fica como alternativa (lista
  // fixa, exige reinício para mudar) para quem ainda não migrou.
  const agentsFile = env.RELAY_AGENTS_FILE || '';
  const allowedAgentIds = new Set((env.RELAY_ALLOWED_AGENT_IDS || '').split(',').map((s) => s.trim()).filter(Boolean));
  if (!agentsFile && allowedAgentIds.size === 0) {
    throw new Error('RELAY_AGENTS_FILE (cadastro versionado) ou RELAY_ALLOWED_AGENT_IDS precisa estar definido.');
  }

  return {
    port: Number(env.RELAY_PORT || 8090),
    host: env.RELAY_HOST || '0.0.0.0',
    sharedSecret,
    automationUrl,
    automationToken,
    agentsFile,
    allowedAgentIds,
  };
}

function startServer() {
  const config = loadConfigFromEnv();
  const server = createRelayServer(config);
  server.listen(config.port, config.host);
  return server;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) startServer();
