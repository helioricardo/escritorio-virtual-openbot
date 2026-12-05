# ADR 0001 · Derivação de fase real dos agentes

- Status: decisão de regra aceita por Hélio; mapeamento de sala confirmado e implementado (issue #17, PR #19).
- Data: 2026-12-03 (regra de fase); 2026-12-04 (roteamento de sala confirmado).

## Contexto

A issue #9 implementou status real em três baldes (`working`, `queued`, `ready` como padrão de qualquer coisa que não fosse os dois primeiros), lendo só `projection_agents`, `projection_turns` e `projection_deliveries` do `openbot.db`. Na prévia da issue #5, esse balde "ready" ficou pouco informativo: 9 de 10 agentes apareciam como "Pronto" ao mesmo tempo, sem distinguir quem estava de fato disponível de quem estava ocioso há horas.

Hélio comparou com a referência `abewisnu/openbot-virtual-office` (OVO), que já instalamos como `ovo-bridge` em outro app no Coolify, e trouxe a documentação da própria fonte do OVO sobre `derivePhase()` (`src/data/openbotSource.node.ts:114-151`). Instruiu: "Siga esta regra".

## Decisão

Adotar a lógica de derivação de fase do OVO, com as mesmas seis fases, ordem de avaliação e janelas de tempo, aplicada às tabelas equivalentes do nosso próprio `openbot.db`. DevOps validou com `SELECT`s somente leitura (`file:...?mode=ro`) que as tabelas e colunas existem no nosso schema real, nome por nome, sem precisar inventar coluna ou tabela nova:

| Ordem | Fase | Condição | Tabela/coluna confirmada no nosso banco |
|---|---|---|---|
| 1 | `blocked` | existe linha em `agent_waits` com `woken_at IS NULL` | `agent_waits.woken_at` existe (0 linhas abertas em 2026-12-03) |
| 2 | `restarting` | `projection_thread_activities.activity_type LIKE '%restart%'` mais recente que `RESTART_WINDOW_MS` | `activity_type` tem valores reais `turn.interrupted-by-restart`, `turn.reconciled-after-restart` (5 linhas em 2026-12-03) |
| 3 | `working` | `projection_threads.active_turn_id IS NOT NULL`, ou evidência de uso/turno/entrega mais recente que `STATUS_WINDOW_MS` | `active_turn_id` existe (1 linha não nula em 2026-12-03) |
| 4 | `ready` | sessão com `state = 'active'` e (`updated_at` dentro de `READY_WINDOW_MS` ou tráfego dentro de `SESSION_STALE_MS`) | `projection_provider_sessions.state`/`updated_at` existem (6 `active`, 231 `inactive` em 2026-12-03) |
| 5 | `idle` | o agente tem alguma linha de sessão, mesmo que velha | mesma tabela acima |
| 6 | `stopped` | não tem linha de sessão nenhuma | mesma tabela acima |

Janelas adotadas originalmente do OVO. A decisão de 90 s para `STATUS_WINDOW_MS` foi substituída pelo [ADR 0002](0002-janela-de-status.md); as demais decisões deste ADR permanecem em vigor:

| Constante | Valor | Significado |
|---|---|---|
| `STATUS_WINDOW_MS` | 90\_000 (90s), histórico; substituído por 600\_000 (10min) no ADR 0002 | "está trabalhando agora" |
| `RESTART_WINDOW_MS` | 5 × 60\_000 (5min) | marcador de reinício só importa enquanto recente |
| `READY_WINDOW_MS` | 10 × 60\_000 (10min) | a sessão precisa ter se movido recentemente |
| `SESSION_STALE_MS` | 30 × 60\_000 (30min) | teto de graça antes de `ready` decair para `idle` |

A fase é avaliada do topo para baixo; a primeira condição que casar vence (nunca mais de uma fase simultânea).

Isso supera o balde único "ready" da issue #9: `ready` passa a ser estritamente "disponível, sessão ativa e recente"; `idle` vira o que hoje chamamos de repouso confirmado (rótulo "Standby"/Ocioso na UI); `blocked` cobre o que o glossário já chama de Sala de espera (agente com pedido explícito de resposta/autorização).

## Ressalva de implementação (DevOps)

O OVO usa só `projection_threads.active_turn_id` como sinal primário de `working`. No incidente do turno travado do Dev (restart manual do OpenBot), DevOps observou esse ponteiro ficar dessincronizado de `projection_turns.status` por causa de uma entrega órfã. A implementação deve validar os dois juntos — `active_turn_id` não nulo **e** o turno referenciado com `status = 'running'` em `projection_turns` — e não confiar no ponteiro isolado, para não repetir essa inconsistência na tela.

## Sinal de pergunta pendente (`awaitingAnswer`, issue #32)

Hélio pediu uma pergunta a um agente (via Bot) e observou, pela interface, que o agente parecia só "parado" — sem nenhum sinal distinto de "esperando resposta sua". Investigação inicial no `openbot.db` levantou duas ideias que pareciam não se sustentar:

- **`agent_waits`**: é a tabela que já alimenta o sinal `blocked` deste ADR, mas na prática fica vazia nesse cenário — a plataforma não grava linha ali quando o agente está apenas aguardando resposta a uma pergunta dentro do próprio turno; é usada para outro tipo de espera (issue #26, aguardando outro agente). Essa conclusão se mantém.
- **`question_prompt.resolution`**: a investigação inicial (e a primeira versão deste ADR) afirmou que esse campo não existia, levando a PR original a inferir "pendente"/"expirado" só pela combinação `item_type = 'question_prompt'` + janela de tempo (`STATUS_WINDOW_MS`, 10min). **Correção (revisão de QA no PR #37): o campo existe**, só com outro caminho — `message_json.questionPrompt.resolution` (chave aninhada, confirmada via `json_extract(message_json, '$.questionPrompt.resolution')` no snapshot real) — e é `NULL` enquanto a pergunta está pendente, ou `{"status": "answered" | "expired" | "cancelled", ...}` quando resolvida pela própria plataforma.

Sinal adotado (revisado), lendo direto de `projection_thread_messages` (já usada só para listar itens de thread, agora também para status):

- **Atualização (04/12, após o merge da #32):** a pendência **não depende mais do turno estar `running`**. Caso real: a plataforma encerrou os turnos de 5 agentes cerca de 10 min depois da pergunta (`turn.completed`), mas as perguntas continuavam abertas no app ("Responder") com `resolution` NULL. Com a regra abaixo, os 5 saíram da Sala do Hélio e apareceram como "Em atividade", porque o próprio `turn.completed` contava como trabalho recente. Regra vigente: `awaitingAnswer` é verdadeiro se **qualquer** `question_prompt` do agente tiver `message_json.questionPrompt.resolution IS NULL`. A verificação contra o banco real deu exatamente a lista "Precisa de você" do app. O texto abaixo continua valendo para o sinal `active`: uma thread `running` cuja última mensagem é `question_prompt` não conta como trabalho.
- Entre as threads do agente cujo `active_turn_id` aponta para um turno com `status = 'running'` (mesma validação cruzada da ressalva de implementação abaixo), olhar a mensagem de maior `ordinal` (a última) de cada uma.
- Se essa última mensagem tem `item_type = 'question_prompt'` **e** `message_json.questionPrompt.resolution IS NULL`: sinal `awaitingAnswer` verdadeiro — é a própria plataforma quem ainda não resolveu a pergunta, não uma heurística de janela.
- Se a última mensagem é `question_prompt` mas `resolution` já tem `status` (`answered`, `expired` ou `cancelled`): não é aguardo.
- `awaitingAnswer` tem a mesma prioridade máxima de `waits` em `derivePhase()` — qualquer um dos dois leva a fase para `blocked` (Sala do Hélio).

**Por que abandonar a janela de tempo (`STATUS_WINDOW_MS`) como critério de expiração**, depois de implementada na primeira versão deste sinal: QA, revisando o PR #37, encontrou um caso real onde a plataforma levou ~20min para marcar uma pergunta como `expired`, não os 10min que a janela assumia — ou seja, a heurística podia divergir da decisão real da plataforma, tanto liberando cedo demais quanto tarde demais. Mais grave: a janela por si só não distinguia uma pergunta **cancelada** (`resolution.status = 'cancelled'`) de uma genuinamente pendente, caso ela ainda fosse a última mensagem de um turno `running` dentro dos 10min — o agente apareceria errado na Sala do Hélio como se estivesse esperando, quando a pergunta já tinha sido retirada. Como a plataforma já registra esse veredito em `resolution`, a implementação passou a confiar nele diretamente, sem depender de nenhuma janela: é mais simples e reflete com exatidão a decisão que a própria plataforma já tomou, em vez de reconstruí-la por heurística.

Decisão explícita de Hélio sobre o caso de a pergunta não ser respondida a tempo: *"Se a pergunta expirou sem resposta, não tratamos ele como aguardo. Se passar o tempo de inatividade, ele volta para o lounge."* Duas consequências na implementação:

1. Uma pergunta pendente **expirada** (`resolution.status = 'expired'`, decisão da própria plataforma) não ativa `awaitingAnswer` — o agente não fica preso na Sala do Hélio indefinidamente por uma pergunta velha.
2. Uma thread presa nesse estado (turno `running` cuja última mensagem é `question_prompt`) **nunca** conta para o sinal `active`/`working`, resolvida ou não — do contrário, o agente reapareceria como "trabalhando" por um turno que na verdade só está esperando (ou esperou) uma pessoa. Uma vez resolvida (`answered`, `expired` ou `cancelled`), a fase cai para o que a sessão (`projection_provider_sessions`) indicar: `ready`, `idle` ou `stopped`, igual a qualquer outro agente sem evidência de trabalho.

## Sinal de aguardo de outro agente (`peerWaiting`, issue #26)

Diferente do aguardo de Hélio (`awaitingAnswer`, acima), a #26 trata do agente que está esperando **outro agente** responder — nesse caso ele deve ficar na própria mesa (conta para `working`), não ir para a Sala do Hélio nem para o Lounge. Duas investigações no `openbot.db` real (Tech) encontraram dois mecanismos distintos, cobrindo os dois jeitos como os agentes de fato se coordenam neste projeto:

**Sinal 1 — delegação pelo canal (`channel_assign`/`channel_transfer`)**: cada linha de `projection_channel_tasks` é uma tarefa, com `ownerAgentId`, `state` (`running`/`queued`/`completed`/`cancelled`) e `dependencies` (lista de `task_id` de outras tarefas) dentro de `task_json`. Um agente A está aguardando quando é dono de uma tarefa **ainda não `completed`/`cancelled`** cuja lista de `dependencies` inclui uma tarefa de outro agente B também ainda não `completed`/`cancelled`. Validado reconstruindo o grafo de dependências das tarefas reais do canal — bate com o fluxo observado (ex.: uma tarefa do Tech dependendo da tarefa do DevOps até ele responder).

**Correção (revisão de QA no PR #43):** a primeira versão checava só o estado da dependência, nunca o da própria tarefa-dona. Em teste manual (tarefa dona `completed` + dependência ainda `running`), isso dava `peerWaiting` incorretamente — sem ocorrência real encontrada (a tarefa dona parece só fechar depois da dependência, no fluxo atual), mas era um buraco de lógica real. Corrigido para checar os dois estados.

**Sinal 2 — conversa direta entre agentes (`send_message`, fora de canal)**: toda mensagem gera duas linhas ligadas por `message_id`: `projection_mailbox_messages` (`sender_agent_id`, `message_json.expectsReply` — **padrão `true` quando o campo não aparece** —, `reply_to_message_id` se for resposta a outra) e `projection_deliveries` (`recipient_agent_id`, pela mesma `message_id`). Um agente A está aguardando quando mandou uma mensagem entregue a outro agente B, com `expectsReply` verdadeiro (explícito ou implícito pela ausência do campo), **ainda sem resposta** (nenhuma mensagem com `reply_to_message_id` apontando de volta) **e recente** (`created_at` dentro de `STATUS_WINDOW_MS`). Validado de ponta a ponta com um teste ao vivo (Bot pediu ao WhatsApp Orchestrator para enviar uma mensagem; o Bot ficou "aguardando WhatsApp" entre o envio e a resposta — a janela observada bate exatamente com o sinal) e com um caso antigo (DevOps→QA).

**Correção (achado bloqueante de QA no PR #43):** a primeira versão não tinha nenhum critério de abandono — uma mensagem sem resposta formal contava como aguardo para sempre, não importa a idade. QA encontrou 4 mensagens reais de 26/11, 28/11 e 03/12 (conversas já encerradas) que, sem esse limite, faziam Curador Digital e Bot aparecerem como `working` indefinidamente. Diferente da #32/#40 (pergunta pendente de Hélio), a plataforma **não grava nenhum campo equivalente a `resolution`** para mensagens entre agentes — não há veredito explícito de "essa conversa foi abandonada" para ler. Na ausência desse sinal autoritativo, a salvaguarda possível é uma janela de tempo; adotada `STATUS_WINDOW_MS`, a mesma já usada em todo o resto deste módulo para "evidência recente de trabalho", em vez de inventar uma constante nova.

**Por que nenhuma das duas ideias descartadas na #32 (`agent_waits`, `question_prompt.resolution`) serve aqui**: `agent_waits` continua vazia (é para outro cenário, aguardo de Hélio); e um `question_prompt` é especificamente uma pergunta à pessoa, não uma mensagem entre agentes — não existe para esse caso.

Implementação: `peerWaiting = sinal1 OR sinal2`, lido uma vez por chamada a `readAgentPhases()` (tarefas do canal carregadas em um mapa; a consulta do sinal 2 é por agente, filtrando por recência em JS após a consulta). Em `derivePhase()`, `peerWaiting` entra na mesma condição de `active`/`recentWork` (`if (active || recentWork || peerWaiting) return 'working'`) — **nunca** sobrepõe `waits`/`awaitingAnswer`, que são checados antes: se o mesmo agente também está com um aguardo de Hélio aberto, a fase continua `blocked`.

## Roteamento de sala (confirmado, issue #17 / PR #19)

Decisão final, diferente da proposta em avaliação quando este ADR foi aberto (ver histórico abaixo): `ready` fica dentro do Lounge, junto com `idle`/`stopped`, não fora dele. Regra implementada e validada fim a fim (QA, PR #19):

- `working` → mesa da equipe do agente (Tech Team, Áreas, Coworking ou Sala do Bot, conforme o agente).
- `blocked`/`restarting` → Sala do Hélio (sofá/poltronas, sala de espera) — "precisa de você".
- `ready`/`idle`/`stopped` → Lounge — "sem tarefa".

Histórico: a proposta original avaliada aqui sugeria `ready` fora do Lounge (na própria estação ou na sala de espera). Hélio e QA confirmaram, na implementação, que `ready` deve ir para o Lounge como os demais estados de repouso — mantido por registro, não vale mais como regra.

## Consequência

Este ADR substitui o modelo de três baldes da issue #9 como base de dados para qualquer nova fatia de trabalho sobre status real. Implementado nas issues #16 (porte visual) e #17 (status e roteamento de sala reais via `ovo-bridge`, PR #19).
