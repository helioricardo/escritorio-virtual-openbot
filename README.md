# Escritório virtual OpenBot

**Um escritório em 3D que mostra, ao vivo, o que cada agente do OpenBot está fazendo.**

Quem trabalha com vários agentes no OpenBot precisa saber, num relance, quem está trabalhando, quem está parado e — principalmente — quem está esperando uma resposta sua. O escritório virtual transforma esse estado em um lugar: cada agente tem sua mesa, vai para a **Sala do Hélio** quando precisa de você e descansa no **Lounge** quando está sem tarefa. A cena lê o banco do OpenBot em modo somente leitura e se atualiza a cada cinco segundos.

![Visão geral do escritório com os 10 agentes reais: Tech, Design e Dev trabalhando no Tech Team, os demais no Lounge](docs/readme/visao-geral.jpg)

<sub>Captura com dados reais do OpenBot (commit `4d5380d`, 05/12/2026).</sub>

- **Para quem:** quem coordena um time de agentes no OpenBot e quer acompanhar o trabalho sem abrir conversa por conversa.
- **Como acessar:** os ambientes de [desenvolvimento](https://apps.helioricardo.cloud/escritorio-dev/) e [validação](https://apps.helioricardo.cloud/escritorio-dev/validacao/) são protegidos pelo Cloudflare Access. Para rodar localmente, veja [Como rodar](#como-rodar).

## Funcionalidades

### Planta completa e foco por sala

Dez agentes em seis ambientes: Sala do Hélio, Sala do Bot, Lounge, Tech Team, Áreas e Coworking. Dá para alternar entre 3D e 2D, girar 90°, dar zoom e clicar no nome de uma sala para aproximar. Cada agente tem mesa própria e caminha pela planta quando muda de estado.

![Tech Team em foco: Design, Dev e Tech trabalhando nas suas mesas](docs/readme/tech-team.jpg)

### Status real, ao vivo e somente leitura

O selo **“Ao vivo · somente leitura”** indica que a cena está usando o estado real dos agentes, lido diretamente do `openbot.db`. Os contadores mostram quantos estão trabalhando, quantos precisam de você e quantos estão sem tarefa; os filtros destacam cada grupo. Um agente que aguarda outro agente continua na própria mesa, como trabalhando.

<img src="docs/readme/ao-vivo.jpg" alt="Painel com o selo Ao vivo, contadores 3 trabalhando, 0 precisam de você, 7 sem tarefa e filtros" width="330">

### Sala do Hélio: quem precisa de você, com fila

Quando um agente faz uma pergunta e espera sua resposta, ele vai para a Sala do Hélio. Ali há 5 lugares sentados; quando acabam, os próximos ficam **em pé, na fila**, de frente para a mesa do Hélio, e os excedentes viram o selo laranja **“+N na fila”**. Quando um lugar vaga, quem chegou antes avança. O Lounge segue a mesma regra, com 12 lugares.

![Sala do Hélio lotada: 5 agentes sentados, 3 em pé na fila e o selo +2 na fila](docs/readme/fila-sala-do-helio.jpg)

<sub>Situação simulada com os 10 agentes reais, todos marcados como aguardando, para mostrar a fila cheia.</sub>

### Rodapé ordenado: o que pede atenção vem primeiro

Os cartões do rodapé seguem a ordem **aguardando você → trabalhando → sem tarefa**. Quem está sem tarefa aparece esmaecido, mas continua legível e clicável. Um espaço separa os grupos.

![Rodapé com Tech, Design e Dev trabalhando à esquerda e Bot, QA e DevOps esmaecidos à direita](docs/readme/rodape.jpg)

### Cor real de cada agente

A camisa de cada personagem usa a cor do avatar escolhida no OpenBot, ajustada para uma paleta legível na cena. Assim, o Tech de azul-céu, o QA de violeta ou o Financeiro de amarelo são reconhecíveis à distância — inclusive no avatar dos cartões.

![Lounge com os agentes sem tarefa, cada um com a camisa na sua cor do OpenBot](docs/readme/camisas-lounge.jpg)

### Abre já no lugar certo

Ao carregar a página, cada agente aparece direto onde está de fato — na mesa, na Sala do Hélio ou no Lounge —, sem atravessar o escritório a partir de uma posição de exemplo. Daí em diante, as mudanças de estado são animadas com a caminhada.

> **Mantenha esta seção atualizada.** Toda feature que mudar o que aparece na cena deve atualizar esta seção — print real e descrição curta — no mesmo PR ou no seguinte. Ver [docs/manutencao-readme.md](docs/manutencao-readme.md).

## Como rodar

A prévia local não possui autenticação; não publique nem exponha na rede.

```sh
npm ci
npx playwright install chromium
npm test
npm run build
npm run dev
```

O servidor inicia em `http://127.0.0.1:5173/`. Use os botões Planta completa e Tech Team para mudar o enquadramento. A lista e as estações podem ser ativadas por mouse, toque ou teclado. A suíte confere estados neutros, seleção, enquadramento e resolução física do canvas em perfis desktop e celular. Para encerrar o servidor, pressione Ctrl+C.

Para identificar a sala de espera, selecione seu piso na planta completa; o nome aparece junto à sala e no painel. Para reproduzir as capturas locais, use Chromium em 1440×900 com DPR 1 e em 390×844 com DPR 3 e toque habilitado; capture a planta antes e depois de selecionar a sala.

## Status real (`OPENBOT_DB_PATH`)

Fora da prévia, o servidor local de status (`server/status-server.mjs`) lê o `openbot.db` diretamente, via `better-sqlite3` em modo `readonly: true`, apontado por `OPENBOT_DB_PATH` (ver `.env.example`). Não há mais chamada de rede a um bridge: isso substitui o antigo `BRIDGE_URL`/`BRIDGE_TOKEN` (ovo-bridge), que não é mais usado pelo código deste projeto — ver [ADR 0001](docs/adr/0001-derivacao-de-fase-real.md) e [ADR 0003](docs/adr/0003-mount-readonly-openbot-db.md).

Sem `OPENBOT_DB_PATH` definido, o servidor local responde com `agents: []` e um campo `error`; a cena mantém os dados de exemplo.

## Verificação de ponta a ponta (`npm run verify`)

`npx playwright test` cobre a cena e o `status-server.mjs` com mocks/fixture. `npm run verify` (`candidate-verification.mjs`) é um smoke test complementar, não incluído na suíte: ele builda o app, serve o bundle de produção via `vite preview` num subcaminho (`/escritorio-dev/`) e confirma, com um banco SQLite de exemplo real, que o bundle buildado consulta `/api/status` no caminho relativo correto e mostra o selo "Ao vivo" com dado do banco — cobertura que os testes com mock não exercitam. Rode antes de publicar uma mudança no `status-server.mjs` ou na configuração de subcaminho.

## Documentação

- [docs/escritorio.md](docs/escritorio.md): o que está implementado na `main`, endereços e implantação.
- [docs/adr/](docs/adr/): decisões de arquitetura (derivação de fase, janela de status, leitura do banco).
- [docs/design/escritorio-completo-voxel/DESIGN.md](docs/design/escritorio-completo-voxel/DESIGN.md): referência visual.
- [docs/manutencao-readme.md](docs/manutencao-readme.md): como manter a seção de funcionalidades deste README.
