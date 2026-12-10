# Cadastro dos agentes (`config/agentes-cadastrados.json`)

O arquivo `config/agentes-cadastrados.json` guarda os agentes do Escritório (issue #62) como uma lista JSON simples. Cada entrada traz só as **características** do agente. Status não faz parte do cadastro: o estado real vem do poll de `/status`.

O mesmo arquivo é lido pelo servidor de status (comparação com o OpenBot), pelo relay (lista de agentes liberados) e pela cena (montagem dos avatares e mesas). Todos os agentes seguem o mesmo caminho: não há agente especial no código. A cena monta cada entrada, na ordem do arquivo, pela mesma função (`addAgent()` em `src/main.js`), tanto ao abrir a página quanto quando um agente novo é cadastrado durante a sessão. O servidor ainda aceita os formatos antigos (`{ "_help": …, "agents": […] }`), mas grava sempre a lista simples.

## Entrada

| Campo | O que é |
|---|---|
| `id` | Id real do agente no OpenBot (ex. `agent-d51787e5-…`). É o **único** vínculo com o OpenBot e também o id interno da cena: status, cor da camisa, histórico, envio de mensagens, relay e links como `?walk=<id>:working` usam ele. |
| `name` | Nome exibido. Vem do OpenBot (ver [Sincronização](#sincronização-com-o-openbot)). Serve só para a tela: nenhuma busca, rota ou chamada usa o nome. |
| `room` | Sala de trabalho (casa) do agente. Ver [Salas](#salas). |
| `profile` | Características do agente. Ver [Profile](#profile). |

### Profile

| Campo | O que é |
|---|---|
| `role` | Cargo exibido no card e na conversa. Vem do `title` do agente no OpenBot (ver [Sincronização](#sincronização-com-o-openbot)). |
| `deskIndex` | Qual mesa da sala o agente ocupa (0 = primeira mesa construída da sala). Todo agente tem. Ver [Mesa de um agente novo](#mesa-de-um-agente-novo). |
| `items` | Objetos sobre a mesa (lista; a ordem não importa). Ver [Itens de mesa](#itens-de-mesa). |
| `p` | Aparência. Ver [Aparência](#aparência). Um agente novo ganha `p` sorteado uma única vez no cadastro (sem `shirt`), evitando repetir a aparência de outro agente (ver [Aparência sem repetição](#aparência-sem-repetição)). |

### Estado inicial (fora do cadastro)

O estado de partida (antes do 1º poll e no modo demonstração `?demo=1`) fica em `INITIAL_STATE`, em `src/main.js`, pelo `id` do OpenBot. Quem não tem entrada ali (ex. um agente recém-cadastrado) nasce em `NEUTRAL_START` (sem tarefa). O poll de `/status` substitui tudo ao vivo.

### Mesa de um agente novo

Quando Hélio escolhe a sala de um agente novo no modal, o servidor (`/registry/assign`) grava na entrada a **primeira mesa livre** da sala como `deskIndex` (a menor que nenhuma outra entrada da sala usa; `firstFreeDeskIndex` em `shared/agent-registry.mjs`). Sala sem mesa livre recusa o cadastro (409). Na mesma sala, a mesa não muda; numa troca de sala, o agente ganha a primeira mesa livre da sala nova, e `items` da mesa antiga saem da entrada. Uma entrada antiga sem `deskIndex` recebe a primeira mesa livre na próxima leitura de `/status`. A rota de saída até o corredor nunca é gravada no cadastro: ela depende só da sala, nunca do agente (ver [Vias](#vias)).

O número de mesas de cada sala fica em `DESK_COUNT` (`shared/agent-registry.mjs`); um teste confere que ele bate com as mesas da cena.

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

A rota de saída não é característica do agente: depende só da sala da mesa, nunca entra no cadastro. Cada regra, em `VIA_RULES` (`src/main.js`), já decide pela posição de saída da própria mesa (`exit.z`) se o desvio se aplica — por isso não há exceção por agente nem por mesa.

| Sala (`room`) | Rota |
|---|---|
| `tech` | Tech Team: a fileira de trás (exit.z > 1.2) sai pelo corredor x = -14.7; a fileira da frente vai direto |
| `areas` | Áreas: a fileira de trás sai por x = 2.4; a da frente vai direto |
| `cowork` | Coworking: a fileira de trás sai por x = 14.4; a da frente vai direto |
| `bot` | Sala do Bot: sai por x = -5.2 |

## Aparência

| Campo | Valores |
|---|---|
| `shirt` | Cor **padrão** da camisa (hex). É só reserva: assim que a cor real do agente chega do OpenBot, ela substitui a camisa ao vivo (#41). Um agente novo não grava `shirt`. Sugestões: `#c8463f`, `#e0662e`, `#d6a531`, `#7fae3a`, `#3a9f6e`, `#45b3c0`, `#3f7fc4`, `#5a63b8`, `#7c5bc4`, `#c4529a` |
| `longSleeve` | `true` = manga longa da mesma cor da camisa |
| `pants` | `#2c2838`, `#2e3a4a`, `#2b2f3a`, `#4a4036`, `#2f3a2d`, `#3d3a33` |
| `skin` | `#f0cfae`, `#e8c4a0`, `#e2b48c`, `#d9a77f`, `#c99470`, `#c18a63`, `#a8754f`, `#8d5e3f`, `#6e4a33` |
| `hair` | `#a0522d`, `#b5562e`, `#c9a56a`, `#151515`, `#1e1a1a`, `#2a1d16`, `#3a2a20`, `#5a3a22`, `#6b6f75` |
| `style` | `short`, `long`, `bun` |
| `glasses` | `true` ou `false` |
| `collar` | `#f2f4f7`, `#efe9f5`, `#f2e6dc`, `#e9eef2` (omitir = sem colarinho) |

As listas são as paletas curadas do Design (`shared/agent-palette.mjs` e `HUE_SHIRT` em `src/main.js`); qualquer hex `#rrggbb` funciona. Alguns agentes usam tons fora da lista de propósito, para não mudar o visual atual.

### Aparência sem repetição

Ao cadastrar um agente novo, o servidor evita a mesma combinação de calça, pele, cabelo, estilo e gola de qualquer agente já cadastrado (`generateDistinctPalette` em `shared/agent-palette.mjs`). A camisa só conta quando os dois lados têm camisa gravada; a de um agente novo nunca é gravada (vem da cor do OpenBot), então, na prática, a comparação sem a camisa é a mais rígida.

1. A 1ª tentativa é o sorteio determinístico de sempre, pelo `id`.
2. Se a combinação já existe, tenta variações com sal (`<id>#1`, `<id>#2`, …), até 32 tentativas.
3. Se nenhuma estiver livre, fica com a última e o servidor registra um aviso no log.

## Exemplo

```json
[
  {
    "id": "agent-…",
    "name": "Dev",
    "room": "tech",
    "profile": {
      "role": "Engenheiro de Software",
      "deskIndex": 1,
      "items": ["books", "mug"],
      "p": { "shirt": "#5c5f92", "longSleeve": true, "pants": "#2e3a4a", "skin": "#e2b48c", "hair": "#2a1d16", "style": "short" }
    }
  }
]
```

(Exemplo ilustrativo; os valores reais estão no arquivo.)
