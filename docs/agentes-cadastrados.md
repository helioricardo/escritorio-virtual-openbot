# Cadastro dos agentes (`config/agentes-cadastrados.json`)

O arquivo `config/agentes-cadastrados.json` guarda os agentes do Escritório (issue #62) como uma lista JSON simples. Cada entrada traz só as **características** do agente. Status não faz parte do cadastro: o estado real vem do poll de `/status`.

O mesmo arquivo é lido pelo servidor de status (comparação com o OpenBot), pelo relay (lista de agentes liberados) e pela cena (montagem dos avatares e mesas). O servidor ainda aceita os formatos antigos (`{ "_help": …, "agents": […] }`), mas grava sempre a lista simples.

## Entrada

| Campo | O que é |
|---|---|
| `id` | Id real do agente no OpenBot (ex. `agent-d51787e5-…`). É o **único** vínculo com o OpenBot: status, cor da camisa, histórico, envio de mensagens e relay casam por ele. |
| `name` | Nome exibido. Vem do OpenBot (ver [Sincronização](#sincronização-com-o-openbot)). Serve só para a tela: nenhuma busca, rota ou chamada usa o nome. |
| `room` | Sala de trabalho (casa) do agente. Ver [Salas](#salas). |
| `profile` | Características fixas do agente, definidas no setup. Ver [Profile](#profile). |

### Profile

| Campo | O que é |
|---|---|
| `slug` | Só nos 9 fixos: id interno curto da cena (ex. `bot`, `dev`), usado em links como `?walk=dev:working` e nos testes. **Não** é o id do OpenBot. Os agentes dinâmicos não têm slug: o id interno deles é o próprio id do OpenBot. |
| `role` | Cargo exibido no card e na conversa. Vem do `title` do agente no OpenBot (ver [Sincronização](#sincronização-com-o-openbot)), para todos, inclusive os 9 fixos. |
| `deskIndex` | Só nos fixos: qual mesa da sala ele ocupa (0 = primeira mesa construída da sala). Sem `deskIndex`, o agente pega a primeira mesa livre da sala. |
| `items` | Objetos sobre a mesa (lista; a ordem não importa). Ver [Itens de mesa](#itens-de-mesa). |
| `via` | Regra de rota para sair e entrar na mesa. Ver [Vias](#vias). `null` = vai direto, sem desvio. |
| `p` | Aparência. Ver [Aparência](#aparência). Agentes novos ganham `p` sorteado uma única vez no cadastro (sem `shirt`). |

### Estado inicial (fora do cadastro)

O estado de partida dos 9 fixos (antes do 1º poll e no modo demonstração `?demo=1`) fica em `INITIAL_STATE`, em `src/main.js`, pelo `slug`. Agentes dinâmicos nascem em `NEUTRAL_START` (sem tarefa). O poll de `/status` substitui tudo ao vivo.

## Sincronização com o OpenBot

O nome e o cargo seguem o OpenBot, do mesmo jeito que a cor da camisa (#41):

1. **Quando:** a cada sessão, ou seja, a cada leitura de `/status` pelo servidor (`refresh()` em `server/status-server.mjs`).
2. **De onde:** `name` e `title` de `projection_agents.agent_json`, casando pelo `id` do OpenBot.
3. **Para onde:** o servidor grava `name` e `profile.role` neste arquivo (`syncRegistryFromOpenBot`, em `shared/agent-registry.mjs`).
4. **Só quando muda:** se nada mudou, o arquivo não é regravado. O resto de cada entrada fica como está.
5. **Sem dado:** sem `title` no OpenBot, ou com o OpenBot fora do ar, fica o valor gravado.

A cena recebe o cadastro sincronizado em cada poll e atualiza o nome e o cargo na tela, também pelo `id`. Renomear um agente no OpenBot não muda mesa, cor, status nem conversa.

## Salas

| Id | Sala |
|---|---|
| `tech` | Tech Team |
| `bot` | Sala do Bot |
| `areas` | Áreas |
| `cowork` | Coworking |

## Itens de mesa

`mug`, `books`, `plant`, `papers`, `lamp`

## Vias

| Id | Rota |
|---|---|
| `tech` | Tech Team: a fileira de trás sai pelo corredor x = -14.7 |
| `areas` | Áreas: a fileira de trás sai por x = 2.4 |
| `cowork` | Coworking: a fileira de trás sai por x = 14.4 |
| `bot` | Sala do Bot: sai por x = -5.2 |
| `null` | Sem desvio (ex. mesa do Tech) |

O arquivo guarda só o id da regra. O cálculo da rota fica em `VIA_RULES`, em `src/main.js`.

## Aparência

| Campo | Valores |
|---|---|
| `shirt` | Cor **padrão** da camisa (hex). É só reserva: assim que a cor real do agente chega do OpenBot, ela substitui a camisa ao vivo (#41). Agentes dinâmicos não gravam `shirt`. Sugestões: `#c8463f`, `#e0662e`, `#d6a531`, `#7fae3a`, `#3a9f6e`, `#45b3c0`, `#3f7fc4`, `#5a63b8`, `#7c5bc4`, `#c4529a` |
| `longSleeve` | `true` = manga longa da mesma cor da camisa |
| `pants` | `#2c2838`, `#2e3a4a`, `#2b2f3a`, `#4a4036`, `#2f3a2d`, `#3d3a33` |
| `skin` | `#f0cfae`, `#e8c4a0`, `#e2b48c`, `#d9a77f`, `#c99470`, `#c18a63`, `#a8754f`, `#8d5e3f`, `#6e4a33` |
| `hair` | `#a0522d`, `#b5562e`, `#c9a56a`, `#151515`, `#1e1a1a`, `#2a1d16`, `#3a2a20`, `#5a3a22`, `#6b6f75` |
| `style` | `short`, `long`, `bun` |
| `glasses` | `true` ou `false` |
| `collar` | `#f2f4f7`, `#efe9f5`, `#f2e6dc`, `#e9eef2` (omitir = sem colarinho) |

As listas são as paletas curadas do Design (`shared/agent-palette.mjs` e `HUE_SHIRT` em `src/main.js`); qualquer hex `#rrggbb` funciona. Alguns fixos usam tons fora da lista de propósito, para não mudar o visual atual.

## Exemplo

```json
[
  {
    "id": "agent-…",
    "name": "Dev",
    "room": "tech",
    "profile": {
      "slug": "dev",
      "role": "Engenheiro de Software",
      "deskIndex": 1,
      "items": ["books", "mug"],
      "via": "tech",
      "p": { "shirt": "#5c5f92", "longSleeve": true, "pants": "#2e3a4a", "skin": "#e2b48c", "hair": "#2a1d16", "style": "short" }
    }
  }
]
```

(Exemplo ilustrativo; os valores reais estão no arquivo.)
