# ADR 0004 · Relay restrito para envio real de mensagem

- Status: desenhado por Tech e provado por PoC ponta a ponta (canal, 2026-12-05/06); código implementado nesta issue (#21). Implantação persistente no host do OpenBot fica com o DevOps.
- Data: 2026-12-06.

## Contexto

A janela de conversa do escritório virtual é hoje um mockup: o botão "Enviar" está desabilitado. A issue #21 investigou tornar esse envio real, usando a API local de automação que o OpenBot expõe por agente (`~/.config/OpenBot/automation/{url,token}`, Bearer token, escopo "Local scripts").

Essa API só escuta em loopback (`127.0.0.1:32857`) no host do OpenBot (`192.168.86.110`). O `escritorio-dev`/produção rodam em containers Coolify num host diferente (`192.168.86.123`). Loopback dentro desses containers nunca alcança `.110` — não é firewall, é a própria API nunca aceitando conexão de fora da máquina.

Três caminhos foram avaliados (registrados no canal):

1. Abrir a API de automação na rede local (`0.0.0.0` ou IP da LAN) — expõe o token (que controla todos os agentes) a qualquer coisa na rede.
2. Um proxy dedicado, fora do container, rodando no próprio host do OpenBot (onde o loopback funciona), chamado pela rede local pelo `status-server.mjs`.
3. Túnel reverso (SSH ou similar) do host do OpenBot para dentro da rede do Coolify — mais peça operacional e mais um segredo para proteger.

Hélio escolheu o caminho 2, provado ponta a ponta com uma PoC descartável (container do Coolify → relay no host do OpenBot → API local de automação → entrega real a um agente, via `qm guest exec` na VM do Coolify — sem SSH direto nem atalho).

## Decisão

Implementar o caminho 2 como um pacote próprio e versionado, `relay/`, com as seguintes restrições de design (todas obrigatórias, não opcionais):

- **Nunca um passthrough genérico**: o relay expõe só duas rotas —
  - `POST /relay/messages` com `{ agentId, text }`, que chama `POST /v1/agents/{agentId}/messages` na API de automação.
  - `GET /relay/deliveries/:agentId/:deliveryId`, que chama `GET /v1/agents/{agentId}/deliveries/{deliveryId}`.
- **Lista de agentes permitidos configurável, nunca hardcoded no código** — `RELAY_ALLOWED_AGENT_IDS` (variável de ambiente), obrigatória e não vazia para o relay iniciar.
- **O token de automação do OpenBot nunca sai do processo do relay** — não aparece em resposta, log ou erro repassado ao chamador.
- **Autenticação própria do relay**: um segredo compartilhado dedicado (`RELAY_SHARED_SECRET`/`RELAY_SHARED_SECRET_FILE`), diferente do token do OpenBot, comparado em tempo constante (`crypto.timingSafeEqual`), enviado pelo `status-server.mjs` no header `X-Relay-Secret`.
- **Erros do OpenBot sempre traduzidos** — nunca repassa corpo/cabeçalho bruto da resposta do OpenBot; cada status HTTP vira uma mensagem fixa (ver `relay/relay.mjs`, `translateAutomationError`). Em especial, um 401/403 do OpenBot (token do relay errado — erro nosso, não do chamador) nunca aparece como tal: vira 502 genérico.
- **Log de auditoria** de toda chamada (ação, agente, resultado, IP de origem, timestamp), nunca incluindo segredo ou token.
- **Sem CORS** — nenhuma resposta (incluindo `OPTIONS`) recebe cabeçalhos `Access-Control-*`. Aceitável porque quem chama o relay é sempre um processo de servidor (`status-server.mjs`), nunca um navegador.
- **Node puro, sem framework** — zero dependências de runtime; usa só `node:http`, `node:crypto`, `node:fs` e `fetch` nativo. Testes com `node --test` (nativo), sem Playwright nem outra dependência de teste.

A implantação persistente (serviço systemd no host do OpenBot) é tratada fora desta decisão de código — ver critério de aceite da issue #21.

## Consequência

O `escritorio-dev`/produção passam a depender de uma nova peça de infraestrutura fora do container (o relay, rodando no host do OpenBot). Dois cenários de configuração resultam disso, documentados em `docs/relay.md`: quem roda o escritório virtual numa máquina diferente do OpenBot aponta para o relay pela rede local (com o segredo do relay); quem roda os dois na mesma máquina tem a opção mais simples de falar direto com a API de automação por loopback, sem precisar do relay.

A integração do `status-server.mjs` com este relay (consumo real pelo botão "Enviar" da UI) não está no código desta issue — a issue #21 definiu que essa integração de frontend pode ficar para uma issue seguinte, já que este trabalho é a infraestrutura do proxy.
