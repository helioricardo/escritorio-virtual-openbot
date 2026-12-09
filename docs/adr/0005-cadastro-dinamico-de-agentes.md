# ADR 0005 · Cadastro dinâmico de agentes (agente↔sala)

- Status: implementado (issue #62).
- Data: 2026-12-09.

## Contexto

Dois lugares do código fixavam, em texto literal, a lista de agentes que o Escritório Virtual conhece:

- `OFFICE_NAMES` (`server/status-server.mjs`): os 10 nomes que `computeStatuses()` casa contra `projection_agents.agent_json.name`, para montar o payload de `/status`.
- `RELAY_ALLOWED_AGENT_IDS` (variável de ambiente do `relay/`, ADR 0004): os ids de agente que o relay tem permissão de acionar.

Cadastrar um agente novo no OpenBot (ou remover um existente) exigia editar código (`OFFICE_NAMES`) e reiniciar dois processos (status-server e relay, este porque `RELAY_ALLOWED_AGENT_IDS` só é lido na subida). Hélio decidiu (issue #62, comentários de 09/12) substituir as duas listas por um único cadastro versionado no repositório.

## Decisão

- **Arquivo único, versionado**: `config/agentes-cadastrados.json`, um array de `{ id, name, room }` — `id` é o `agent_id` real do OpenBot, `room` é uma das 6 salas da cena (`src/main.js`, `ROOMS`: `helio`, `bot`, `lounge`, `tech`, `areas`, `cowork`).
- **Módulo compartilhado**: `shared/agent-registry.mjs` (`readAgentRegistry`, `writeAgentRegistry`, `diffAgentRegistry`, `ROOMS`), importado tanto por `server/status-server.mjs` quanto por `relay/relay.mjs` — a mesma fonte de verdade para os dois processos.
- **Sempre relido do disco, nunca em cache**: igual ao padrão já usado para `dbPath` em `readAgentPhases()` — cada poll (5s, portanto a cada carregamento de página também) e cada chamada ao relay reabrem o arquivo. Uma sala atribuída por Hélio passa a valer sem reiniciar nenhum dos dois processos.
- **Comparação por id, não por nome**: `diffAgentRegistry(registryEntries, liveAgents)` compara o cadastro com `projection_agents` e devolve `unregistered` (agente real sem entrada no cadastro — pede a Hélio a sala) e `missing` (entrada do cadastro sem agente real correspondente — pede a Hélio confirmação de remoção). Isso viaja no payload de `GET /status` (`registryDiff`), para a UI decidir quando perguntar.
- **Escrita pela própria API do escritório**: `POST /registry/assign` (`{agentId, name, room}`, valida `room` contra as 6 salas) e `POST /registry/remove` (`{agentId}`) persistem a resposta de Hélio no arquivo (escrita atômica: grava em arquivo temporário e troca com `rename`), sem endpoint equivalente no relay — o relay só lê.
- **Relay com retrocompatibilidade**: `RELAY_AGENTS_FILE` (novo) aponta para o mesmo arquivo; sem ele, `RELAY_ALLOWED_AGENT_IDS` (ADR 0004) continua funcionando como lista estática, para quem ainda não migrou o deploy.

## Consequência

- Cadastrar ou remover um agente é uma ação na própria UI do escritório (modal/tela — desenho de onde aparece, com Design), não mais uma edição de código + redeploy.
- Nos cenários onde o relay roda numa máquina diferente do status-server (ADR 0004, cenário a), `config/agentes-cadastrados.json` precisa estar acessível (mesmo caminho montado, ou sincronizado) nas duas máquinas para que uma resposta de Hélio habilite o agente no relay sem reinício — isso é uma responsabilidade de implantação do DevOps, fora do código desta issue, igual à distribuição do segredo do relay já é hoje.
- `OFFICE_NAMES` continua exportado por compatibilidade (lido uma vez, na carga do módulo, do mesmo arquivo) para quem só precisa da lista de nomes sem recarregar — o caminho de produção (`createStatusServer`) nunca usa esse snapshot, sempre relê o arquivo a cada poll.
