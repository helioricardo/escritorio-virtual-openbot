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

Hélio pediu uma pergunta a um agente (via Bot) e observou, pela interface, que o agente parecia só "parado" — sem nenhum sinal distinto de "esperando resposta sua". Investigação no `openbot.db` mostrou duas ideias óbvias e as duas não se sustentam:

- **`agent_waits`**: é a tabela que já alimenta o sinal `blocked` deste ADR, mas na prática fica vazia nesse cenário — a plataforma não grava linha ali quando o agente está apenas aguardando resposta a uma pergunta dentro do próprio turno; é usada para outro tipo de espera (issue #26, aguardando outro agente).
- **`question_prompt.resolution`**: não existe. O JSON real do item de mensagem (`projection_thread_messages`) não tem esse campo; qualquer lógica que dependesse dele estaria lendo uma coluna inventada.

Sinal adotado, lendo direto de `projection_thread_messages` (já usada só para listar itens de thread, agora também para status):

- Entre as threads do agente cujo `active_turn_id` aponta para um turno com `status = 'running'` (mesma validação cruzada da ressalva de implementação abaixo), olhar a mensagem de maior `ordinal` (a última) de cada uma.
- Se essa última mensagem tem `item_type = 'question_prompt'` **e** seu `created_at` está dentro de `STATUS_WINDOW_MS` (10min): sinal `awaitingAnswer` verdadeiro.
- `awaitingAnswer` tem a mesma prioridade máxima de `waits` em `derivePhase()` — qualquer um dos dois leva a fase para `blocked` (Sala do Hélio).

Decisão explícita de Hélio sobre o caso de a pergunta não ser respondida a tempo: *"Se a pergunta expirou sem resposta, não tratamos ele como aguardo. Se passar o tempo de inatividade, ele volta para o lounge."* Duas consequências na implementação:

1. Uma pergunta pendente **expirada** (`created_at` mais antigo que `STATUS_WINDOW_MS`) não ativa `awaitingAnswer` — o agente não fica preso na Sala do Hélio indefinidamente por uma pergunta velha.
2. Uma thread presa nesse estado (turno `running` cuja última mensagem é `question_prompt`) **nunca** conta para o sinal `active`/`working`, esteja a pergunta fresca ou expirada — do contrário, ao expirar, o agente reapareceria como "trabalhando" por um turno que na verdade só está esperando uma pessoa. Ao expirar, a fase cai para o que a sessão (`projection_provider_sessions`) indicar: `ready`, `idle` ou `stopped`, igual a qualquer outro agente sem evidência de trabalho.

## Roteamento de sala (confirmado, issue #17 / PR #19)

Decisão final, diferente da proposta em avaliação quando este ADR foi aberto (ver histórico abaixo): `ready` fica dentro do Lounge, junto com `idle`/`stopped`, não fora dele. Regra implementada e validada fim a fim (QA, PR #19):

- `working` → mesa da equipe do agente (Tech Team, Áreas, Coworking ou Sala do Bot, conforme o agente).
- `blocked`/`restarting` → Sala do Hélio (sofá/poltronas, sala de espera) — "precisa de você".
- `ready`/`idle`/`stopped` → Lounge — "sem tarefa".

Histórico: a proposta original avaliada aqui sugeria `ready` fora do Lounge (na própria estação ou na sala de espera). Hélio e QA confirmaram, na implementação, que `ready` deve ir para o Lounge como os demais estados de repouso — mantido por registro, não vale mais como regra.

## Consequência

Este ADR substitui o modelo de três baldes da issue #9 como base de dados para qualquer nova fatia de trabalho sobre status real. Implementado nas issues #16 (porte visual) e #17 (status e roteamento de sala reais via `ovo-bridge`, PR #19).
