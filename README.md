# Escritório virtual OpenBot

> ⚠️ **Este é um projeto pessoal.** Fique à vontade para copiar, usar e evoluir — inclusive para fins comerciais —, mas não espere suporte. O projeto foi feito sob medida para o [OpenBot.run](https://openbot.run) e **não há intenção de ampliar a compatibilidade** com outras plataformas. Licenciado sob [MIT](LICENSE).

**Um escritório em 3D que mostra, ao vivo, o que cada agente do OpenBot está fazendo.**

Quem trabalha com vários agentes no OpenBot precisa saber, num relance, quem está trabalhando, quem está parado e — principalmente — quem está esperando uma resposta sua. O escritório virtual transforma esse estado em um lugar: cada agente tem sua mesa, vai para a **Sala do Hélio** quando precisa de você e descansa no **Lounge** quando está sem tarefa. A cena lê o banco do OpenBot em modo somente leitura e se atualiza a cada cinco segundos.

![Visão geral do escritório com os 10 agentes reais: Design e Dev trabalhando no Tech Team, Curador Digital na Sala do Hélio aguardando você e os demais no Lounge. No painel, o selo “Ao vivo” e a faixa “3 agentes aguardando cadastro · Revisar ›”](docs/readme/visao-geral.jpg)

<sub>Captura com dados reais do OpenBot (commit `ceb604a`, 12/12/2026). A faixa laranja no painel avisa os agentes que existem no OpenBot e ainda não têm sala, como o X (ver [Agentes novos e removidos](#agentes-novos-e-removidos-você-decide-no-próprio-escritório)).</sub>

- **Para quem:** quem coordena um time de agentes no OpenBot e quer acompanhar o trabalho sem abrir conversa por conversa.
- **Como acessar:** os ambientes de [desenvolvimento](https://apps.helioricardo.cloud/escritorio-dev/) e [validação](https://apps.helioricardo.cloud/escritorio-dev/validacao/) são protegidos pelo Cloudflare Access. Para rodar localmente, veja [Como rodar](#como-rodar).

## Funcionalidades

### Planta completa e foco por sala

Os agentes do cadastro (hoje, dez) em seis ambientes: Sala do Hélio, Sala do Bot, Lounge, Tech Team, Áreas e Coworking. Dá para alternar entre 3D e 2D, girar 90°, dar zoom e clicar no nome de uma sala para aproximar. Cada agente tem mesa própria e caminha pela planta quando muda de estado.

![Tech Team em foco: Design, Dev e Tech trabalhando nas suas mesas](docs/readme/tech-team.jpg)

### Selecionar um agente: câmera, rodapé e conversa juntos

Clique (ou toque) num agente — **na planta ou no cartão dele no rodapé** — para selecioná-lo. Uma única seleção faz tudo ao mesmo tempo: o agente fica marcado na cena, o cartão dele fica destacado no rodapé, a conversa com ele abre no painel e a câmera passa a **segui-lo**, com o enquadramento de uma sala, esteja ele parado ou caminhando entre a mesa, a Sala do Hélio e o Lounge. Dá para aproximar ou afastar com a roda do mouse ou a pinça sem perder o agente de vista. Escolher outro agente, por qualquer um dos dois lugares, troca tudo de uma vez — nunca ficam dois agentes selecionados.

**Esc** desfaz a seleção inteira: para o seguimento e fecha a conversa. Clicar de novo no agente, numa sala ou num espaço vazio, arrastar a planta, girar ou usar **Visão geral** param só a câmera; a conversa continua aberta. Pela lista de salas, clicar num agente abre a conversa sem mover a câmera.

<sub>Sem print: o seguimento é um movimento de câmera e não aparece numa imagem parada.</sub>

### Conversar com o agente de verdade

O painel da conversa é real: ao abrir um agente, ele carrega as **últimas 40 mensagens** trocadas com ele no OpenBot. Você escreve e envia ali mesmo — **Enter** envia, **Shift+Enter** quebra a linha — e o painel acompanha a entrega passo a passo: “Enviando mensagem…”, “Mensagem na fila…”, “*Agente* está respondendo…” e, por fim, a resposta dele na conversa. Se o envio falhar ou a resposta demorar demais, a falha aparece na própria conversa.

O envio passa por um relay restrito no servidor, que só entrega mensagens aos agentes cadastrados no escritório e consulta o andamento; o navegador nunca vê o segredo do relay. Com `?demo=1`, a conversa mostra um histórico de exemplo e o envio fica desabilitado.

![Conversa real com o DevOps aberta no painel à direita: no topo, a frase de atividade atual dele; abaixo, as últimas mensagens reais do histórico, com horário; no fim, o campo “Escreva para DevOps…” e o botão Enviar. Na cena, o DevOps aparece selecionado na mesa do Tech Team e o cartão dele está destacado no rodapé](docs/readme/conversa-devops.jpg)

<sub>Conversa real com o DevOps (histórico lido do banco do OpenBot, sem dados de exemplo), aberta pela seleção do agente.</sub>

**Mensagens formatadas.** As mensagens aparecem como o agente escreveu: **negrito**, *itálico*, listas, quebras de linha e links clicáveis, que abrem numa aba nova. O conteúdo que vem dos agentes é tratado como não confiável: todo HTML passa por uma limpeza antes de aparecer, então scripts, `iframe` e links `javascript:` ou `data:` não são executados.

**Maximizar a conversa.** O botão **⤢**, ao lado de minimizar e fechar, abre a conversa na tela quase inteira, deixando só o rodapé à vista. É o jeito confortável de ler respostas longas no telefone. O mesmo botão volta ao tamanho normal; se a conversa estava minimizada, maximizar já a reabre.

<img src="docs/readme/chat-maximizado.jpg" alt="Conversa real com o Design maximizada num telefone: o painel ocupa a tela acima do rodapé, e a mensagem mostra uma lista com itens em negrito, seguida do campo de mensagem e do botão Enviar" width="320">

<sub>Telefone (390×844), conversa real com o Design maximizada, com lista e negrito renderizados.</sub>

### Status real, ao vivo

O selo **“Ao vivo”** indica que a cena está usando o estado real dos agentes, lido diretamente do `openbot.db` (só leitura: a cena nunca grava no banco) e atualizado sozinho a cada cinco segundos. Os contadores mostram quantos estão trabalhando, quantos precisam de você e quantos estão sem tarefa; os filtros destacam cada grupo. Um agente que aguarda outro agente continua na própria mesa, como trabalhando.

<img src="docs/readme/ao-vivo.jpg" alt="Painel com o selo Ao vivo, a faixa 3 agentes aguardando cadastro, contadores 2 trabalhando, 1 precisa de você, 7 sem tarefa e filtros" width="330">

### Sala do Hélio: quem precisa de você, com fila

Quando um agente faz uma pergunta e espera sua resposta, ele vai para a Sala do Hélio. Ali há 5 lugares sentados; quando acabam, os próximos ficam **em pé, na fila**, de frente para a mesa do Hélio, e os excedentes viram o selo laranja **“+N na fila”**. Quando um lugar vaga, quem chegou antes avança. O Lounge segue a mesma regra, com 12 lugares.

![Sala do Hélio lotada: 5 agentes sentados, 3 em pé na fila e o selo +2 na fila](docs/readme/fila-sala-do-helio.jpg)

<sub>Situação simulada com os 10 agentes reais, todos marcados como aguardando, para mostrar a fila cheia.</sub>

### Aguardando outro agente: fica na mesa

Nem toda espera é por você. Quando um agente delega uma parte do trabalho a outro agente — por uma tarefa no canal ou por uma mensagem direta — e espera a resposta, ele **não vai para o Lounge**: o trabalho dele continua em andamento, só depende de um colega. Por isso ele fica na própria mesa, contado como trabalhando, pronto para seguir assim que a resposta chegar.

| Situação do agente | Para onde vai | Como aparece |
|---|---|---|
| Espera uma resposta **sua** | Sala do Hélio | “Precisa de você”, em laranja, primeiro no rodapé |
| Espera a resposta de **outro agente** | Fica na própria mesa | “Trabalhando”, com o monitor ligado |
| Trabalhando | Na própria mesa | “Trabalhando”, com o monitor ligado |
| Sem tarefa | Lounge | “Sem tarefa”, cartão esmaecido no rodapé |

A espera por você sempre vence: se o agente aguarda um colega **e** fez uma pergunta a você, ele vai para a Sala do Hélio. A espera por mensagem direta vale por até 15 minutos sem resposta; depois disso, sem outro sinal de trabalho, o agente volta a contar como sem tarefa.

<sub>Na cena, quem aguarda outro agente usa o mesmo visual de quem está trabalhando; não há um ícone próprio. Por isso não há print separado deste caso.</sub>

### O quadro da Sala do Hélio

Na parede atrás da mesa do Hélio fica um quadro único: uma ilustração da savana africana com o Kilimanjaro ao fundo e os “cinco grandes” — elefante, leão, rinoceronte, búfalo e leopardo. Ele entrou a pedido do Hélio na segunda revisão do projeto visual, no lugar de dois cartazes vermelhos, e dá identidade à sala, que também tem a mesa dele com o laptop, o sofá e as poltronas da espera. O quadro é decorativo: não mostra dados nem muda com o status dos agentes.

![Quadro da savana com os cinco grandes e o Kilimanjaro, atrás da mesa do Hélio com laptop](docs/readme/quadro-sala-do-helio.jpg)

### Lounge com máquinas e pingue-pongue, Tech Team com rack de servidores

O Lounge ganhou duas máquinas automáticas na parede, **Salgadinhos** (vermelha) e **Bebidas** (azul), com vitrine e luz piscando, ao lado do balcão do café. No meio do Lounge há uma mesa de pingue-pongue. No Tech Team, a estante deu lugar a um **rack com dois servidores**, com LEDs que piscam em ritmos diferentes: verde para ligado, azul para rede e âmbar para disco. Ao caminhar, os agentes contornam a mesa de pingue-pongue e as plantas, sem passar por cima delas; um teste automático confere todos os trajetos.

![Lounge com dados reais: as máquinas Salgadinhos (vermelha) e Bebidas (azul) na parede do fundo, o balcão do café ao lado, a mesa de pingue-pongue verde no centro e os agentes sem tarefa nos sofás](docs/readme/lounge-maquinas-pingue-pongue.jpg)

![Tech Team com dados reais: na parede do fundo, os dois gabinetes pretos do rack de servidores com LEDs verdes, azuis e âmbar; DevOps e Tech trabalhando nas mesas](docs/readme/tech-team-rack.jpg)

<sub>Capturas com dados reais do OpenBot (commit `a74ab55`, 14/12/2026). Com `?freeze=1`, os LEDs e as caminhadas ficam parados, para capturas e testes.</sub>

### Rodapé ordenado: o que pede atenção vem primeiro

Os cartões do rodapé seguem a ordem **aguardando você → trabalhando → sem tarefa**. Quem está sem tarefa aparece esmaecido, mas continua legível e clicável. Um espaço separa os grupos. Abaixo do nome aparece o cargo do agente, lido do OpenBot, como “Chefe de Gabinete Digital” no Bot.

![Rodapé com Bot, Tech, Design, Dev e QA trabalhando à esquerda, cada um com o cargo do OpenBot (Chefe de Gabinete Digital, Tech Lead e Arquiteto de Software, Product Designer UI/UX, Engenheiro de Software, QA e Revisor de Código), e o DevOps esmaecido à direita](docs/readme/rodape.jpg)

### O que cada agente está fazendo, nas palavras dele

Em vez de um “Em atividade” genérico, a cena mostra a **frase real** de cada agente:

- **Trabalhando:** a última linha de status que o próprio agente escreveu no OpenBot, como “Vou adicionar à main a seção da #22 no README…”. Vale também entre uma etapa e outra (esperando um deploy, uma suíte de testes ou a resposta de um colega): a cena mantém a última frase real dele, desde que tenha sido escrita nos últimos 15 minutos. Linhas de progresso vazias são ignoradas.
- **Aguardando você:** o texto da pergunta que ele fez e espera que você responda.
- **Sem frase disponível:** sem nenhuma frase real nos últimos 15 minutos, volta ao texto genérico (“Em atividade”).

Os mesmos 15 minutos decidem se o agente continua sentado à mesa como trabalhando: sem nenhum sinal de trabalho nesse intervalo, ele deixa de contar como trabalhando.

Na planta, para não poluir a cena, a frase de quem está **trabalhando** só aparece ao passar o mouse sobre o agente ou enquanto ele está selecionado; a de quem **aguarda você** aparece sempre. No rodapé, a frase aparece em todos os cartões. Frases longas são cortadas com “…”, e selecionar o agente (na planta, no cartão do rodapé ou na lista de salas) abre o painel da conversa com o texto completo.

O ponto colorido ao lado do nome também indica o **frescor** da atividade: quando o agente acabou de fazer algo, o ponto tem a cor dele; se ele segue trabalhando sem nada novo, o ponto vai apagando até perto do cinza de “sem tarefa” em cerca de 10 minutos.

![Tech Team com o mouse sobre o Design: acima dele aparece a frase real “Vou adicionar à main a seção da #22 no README, com prints d…”; o ponto do Design está rosa, na cor dele](docs/readme/atividade-cena.jpg)

<sub>Mouse sobre o Design, no Tech Team: a frase aparece acima do rótulo. O ponto do Design e o do Tech estão na cor de cada um (atividade recente). No rodapé, o Dev mostra a frase dele cortada com “…”.</sub>

<img src="docs/readme/atividade-popup.jpg" alt="Painel da conversa com o Design mostrando a frase completa: Trabalhando — Vou adicionar à main a seção da #22 no README, com prints do commit b0c4cc6 rodando com dados reais. Começo vendo como a frase e o gradiente aparecem na cena." width="370">

<sub>Ao clicar no cartão, o painel da conversa mostra a frase completa.</sub>

O ponto continua na cor do agente **também enquanto ele caminha** entre a mesa, a Sala do Hélio e o Lounge, com o mesmo apagar gradual de quando está sentado. Antes, todo agente em trânsito ficava com o ponto azul fixo. A etiqueta “A caminho: …” continua azul, para indicar o deslocamento.

![QA e Design caminhando para o Lounge: as etiquetas “A caminho: Lounge” são azuis, e o ponto ao lado do nome está violeta no QA e rosa no Design, a cor de cada um](docs/readme/icone-caminhada.jpg)

<sub>Caminhada provocada na captura, com os agentes e as cores reais: QA (violeta) e Design (rosa) seguem para o Lounge com o ponto na cor de cada um.</sub>

### Cor real de cada agente

A camisa de cada personagem usa a cor do avatar escolhida no OpenBot, ajustada para uma paleta legível na cena. Assim, o Tech de azul-céu, o QA de violeta ou o Financeiro de amarelo são reconhecíveis à distância — inclusive no avatar dos cartões.

![Lounge com os agentes sem tarefa, cada um com a camisa na sua cor do OpenBot](docs/readme/camisas-lounge.jpg)

### A mesa conta quem está ali

Cada mesa mostra, sozinha, um de três estados:

- **Agente trabalhando:** ele está sentado e o monitor está **ligado**, com uma animação genérica (barras abstratas, sem nenhum dado real).
- **Agente fora da mesa:** a mesa tem dono, mas ele está no Lounge ou na Sala do Hélio. O monitor fica **apagado** e a cadeira fica **afastada e virada**, como quem acabou de levantar.
- **Mesa livre:** ninguém tem aquela mesa. O monitor fica apagado e a cadeira fica **encostada**, arrumada.

![Tech Team: Design, Dev e DevOps trabalhando — o monitor do DevOps aparece ligado — e, à esquerda, a mesa do QA com a cadeira afastada porque ele está no Lounge](docs/readme/mesa-trabalhando.jpg)

<sub>No Tech Team, o monitor ligado do DevOps (no centro) e, à esquerda, a mesa do QA, que está no Lounge: monitor apagado e cadeira afastada.</sub>

![Coworking com as três mesas dos donos (Curador Digital, Domus e WhatsApp, todos no Lounge) com a cadeira afastada e virada, e as demais mesas livres, com a cadeira encostada](docs/readme/mesas-coworking.jpg)

<sub>No Coworking, as três mesas com dono estão com a cadeira afastada e virada, porque Curador Digital, Domus e WhatsApp estão no Lounge; as mesas livres têm a cadeira encostada.</sub>

### Abre já no lugar certo

O prédio aparece **assim que a página abre**: salas, mesas e móveis já ficam visíveis e navegáveis. Enquanto o status real não chega, só aparece no topo um selo pequeno, **“Carregando agentes…”**. Os agentes, o painel do escritório, os controles de câmera e o rodapé ficam ocultos nesse intervalo, para que nunca apareçam dados de exemplo que não são verdadeiros. Quando chega a primeira resposta do status, o selo some e tudo aparece de uma vez, no desktop e no telefone.

Cada agente surge direto onde está de fato — na mesa, na Sala do Hélio ou no Lounge —, sem atravessar o escritório a partir de uma posição de exemplo. Daí em diante, as mudanças de estado são animadas com a caminhada. Se a consulta ao status falhar, a interface aparece do mesmo jeito, para o escritório não ficar preso no carregamento.

![Escritório durante o carregamento: a planta 3D completa, sem nenhum agente, e só o selo escuro “Carregando agentes…” no topo, sem painel, controles de câmera ou rodapé](docs/readme/carregando.jpg)

<sub>Carregamento real, com a primeira resposta do status segurada por alguns segundos só para a captura. Quando os dados chegam, a tela fica como na [visão geral](#escritório-virtual-openbot).</sub>

### Agentes novos e removidos: você decide no próprio escritório

A lista de agentes do escritório fica num arquivo de cadastro no repositório (`config/agentes-cadastrados.json`), com a sala, a mesa e a aparência de cada um. Não existe agente “fixo” no código: todos entram na cena pelo mesmo caminho, identificados pelo id do OpenBot. Nome e cargo vêm sempre do OpenBot e são atualizados no cadastro quando mudam lá. A cada carga da página, o escritório compara esse cadastro com os agentes que existem de fato no OpenBot. Se algo mudou, abre no centro da tela o diálogo **“Cadastro de agentes”**, com todas as diferenças juntas:

- **Novos no OpenBot:** agente que existe no OpenBot mas ainda não tem sala. Você escolhe a sala entre **Tech Team, Sala do Bot, Áreas e Coworking**. Cada opção mostra a ocupação, por exemplo “Áreas (1/6)”. Sala cheia continua visível, mas marcada como **“lotado”** e sem poder ser escolhida. O diálogo nunca cria nem remove mesas.
- **Não estão mais no OpenBot:** agente cadastrado que sumiu do OpenBot. Você escolhe **“Manter”** ou **“Remover do cadastro”**.

Cada agente novo aparece num cartão com a inicial, o nome e a pergunta “Em qual sala o X vai trabalhar?”, sem nenhum código técnico. Dá para responder só uma parte e salvar; o que ficar sem resposta continua pendente. **“Decidir depois”** (ou `Esc`) fecha sem gravar nada e deixa, no topo do painel do escritório, a faixa laranja **“1 agente aguardando cadastro · Revisar ›”**, que reabre o diálogo. Com o painel minimizado, um ponto laranja no botão do painel avisa que há pendência. No próximo reload, ele abre sozinho de novo. Ao salvar, um aviso confirma a mudança, por exemplo “X entrou em Áreas”, e a câmera vai até a sala do agente novo.

O agente novo entra na cena **completo, sem reload**:

- **Mesa:** recebe a primeira mesa livre da sala escolhida, gravada no cadastro. Se a sala lotar enquanto o diálogo está aberto, nada é gravado: aparece “Coworking lotou enquanto a janela estava aberta. Escolha outra sala.” e a opção passa a “lotado”.
- **Aparência:** pele, cabelo, penteado, óculos, gola e calça saem de uma paleta curada, sorteada a partir do id do agente. O sorteio evita repetir o visual de um agente que já está no escritório, e o resultado fica igual a cada carga.
- **Cor:** como para todos, a camisa e o ponto de atividade seguem a cor do avatar no OpenBot (ver [Cor real de cada agente](#cor-real-de-cada-agente)).
- **Uso:** aparece no rodapé, na lista de salas e na conversa como qualquer outro agente.

![Diálogo “Cadastro de agentes” sobre a cena escurecida: cartão do agente novo X, com a inicial num círculo, o texto “Agente novo no OpenBot” e a pergunta “Em qual sala o X vai trabalhar?”. Áreas (1/6) e Coworking (3/10) aparecem primeiro, disponíveis; Tech Team (5/5) · lotado e Sala do Bot (1/1) · lotado aparecem esmaecidas. Abaixo, “0 de 1 respondida” e os botões Decidir depois e Salvar 0 respostas](docs/readme/cadastro-agentes.jpg)

![Painel do escritório depois de “Decidir depois”: abaixo do título, a faixa laranja “1 agente aguardando cadastro · Revisar ›”](docs/readme/cadastro-pendente.jpg)

<sub>Desktop, com dados reais: o agente X já existe no OpenBot e ainda não tem sala. Capturas feitas sem salvar nenhuma escolha.</sub>

### Desktop, tablet e telefone

O escritório funciona no **computador**, no **tablet** e no **telefone**. A interface se adapta à tela: no desktop e no tablet, o painel de salas fica ao lado da planta; no telefone, os painéis se recolhem para deixar a cena livre e podem ser abertos quando necessário. Mouse, toque e teclado funcionam — arrastar move a planta, a pinça dá zoom e os botões ⟲ ⟳ giram 90°. A suíte de testes confere a cena em perfis de desktop e de celular.

<img src="docs/readme/tablet.png" alt="O escritório num tablet em retrato: painel de salas à esquerda, planta 3D à direita e rodapé com os cartões" width="360">

<sub>Tablet em retrato (820×1180), com dados reais.</sub>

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

### Rodando a suíte em paralelo com outra cópia de trabalho (issue #71)

`npm test`/`npm run test:realtime` sobem seu próprio `npm run dev` nas portas fixas 5173 (Vite) e 8787 (`status-server.mjs`). Duas cópias de trabalho isoladas rodando a suíte ao mesmo tempo (ex. Dev revisando uma issue e QA revisando outro PR) travam uma na porta da outra. Para evitar isso, exporte `PORT`/`STATUS_PORT` com valores diferentes em cada cópia antes de rodar:

```sh
PORT=15173 STATUS_PORT=18787 npm test
PORT=15173 STATUS_PORT=18787 npm run test:realtime
```

Sem as variáveis, o comportamento é o mesmo de sempre (5173/8787). `workers:1` continua fixo de propósito (issue #44): a cena é WebGL/Three.js renderizada por software em modo headless, e duas abas do Chromium disputando a mesma CPU já é o bastante pra estourar timeout de clique/animação, independente de porta — confirmado de novo ao testar com `--workers=2` (issue #71): o tempo de parede não melhorou e um teste sensível a tempo (`activity-text.spec.js`) ficou intermitente.

Durante iteração (antes do commit final), rodar só os arquivos de teste afetados pela mudança é mais rápido do que a suíte completa — ex. `npx playwright test tests/camera-follow.spec.js`. Reserve a rodada completa para o commit final do PR; a revisão independente do QA sempre roda a suíte completa à parte, isso não muda.

### Rodando só a área que o PR toca (issue #73)

A suíte tem três grupos (projetos do Playwright), e cada PR geralmente só precisa de um durante a iteração:

| Grupo | Comando | Specs | Quando usar |
|---|---|---|---|
| `backend` | `npm run test:backend` | `tests/status-server.spec.js` (API/relay/banco, sem `page.goto`) | PR que só toca `server/` ou `status-server.mjs` |
| `default` | `npm test` | os demais specs de UI/cena 3D (câmera, rótulos, interações, carregamento, chat, etc.) | PR que toca `src/` (interface ou cena) |
| `realtime` | `npm run test:realtime` | os 4 cenários `@realtime` (fluxo real completo, issue #44) | sempre, antes do commit final |

O grupo `backend` não tem `workers:1` — ele não abre página/cena 3D, então não sofre a contenção de GPU/CPU que motivou essa trava (issue #44), e roda com `--workers=4` (42 testes em ~4s). `default` e `realtime` continuam exatamente como antes (workers:1, sem mudança de comportamento).

Isso não substitui o gate final: **antes de abrir/fechar um PR, roda-se os três grupos** (`npm run test:full`, que encadeia `backend` → `default` → `realtime`), tanto pelo Dev quanto, de forma independente, pelo QA. A segmentação só acelera a iteração intermediária, candidato a candidato.

## Status real (`OPENBOT_DB_PATH`)

Fora da prévia, o servidor local de status (`server/status-server.mjs`) lê o `openbot.db` diretamente, via `better-sqlite3` em modo `readonly: true`, apontado por `OPENBOT_DB_PATH` (ver `.env.example`). Não há mais chamada de rede a um bridge: isso substitui o antigo `BRIDGE_URL`/`BRIDGE_TOKEN` (ovo-bridge), que não é mais usado pelo código deste projeto — ver [ADR 0001](docs/adr/0001-derivacao-de-fase-real.md) e [ADR 0003](docs/adr/0003-mount-readonly-openbot-db.md).

Sem `OPENBOT_DB_PATH` definido, o servidor local responde com `agents: []` e um campo `error`; a cena mantém os dados de exemplo.

O histórico da conversa também é lido do `openbot.db`. O envio de mensagens usa o relay restrito configurado por `RELAY_URL` e `RELAY_SHARED_SECRET` (ou `RELAY_SHARED_SECRET_FILE`, recomendado em produção), só no servidor — ver `.env.example`. Sem o relay configurado, o envio responde que o relay não está configurado.

## Verificação de ponta a ponta (`npm run verify`)

`npx playwright test` cobre a cena e o `status-server.mjs` com mocks/fixture. `npm run verify` (`candidate-verification.mjs`) é um smoke test complementar, não incluído na suíte: ele builda o app, serve o bundle de produção via `vite preview` num subcaminho (`/escritorio-dev/`) e confirma, com um banco SQLite de exemplo real, que o bundle buildado consulta `/api/status` no caminho relativo correto e mostra o selo "Ao vivo" com dado do banco — cobertura que os testes com mock não exercitam. Rode antes de publicar uma mudança no `status-server.mjs` ou na configuração de subcaminho.

## Documentação

- [docs/escritorio.md](docs/escritorio.md): o que está implementado na `main`, endereços e implantação.
- [docs/adr/](docs/adr/): decisões de arquitetura (derivação de fase, janela de status, leitura do banco).
- [docs/design/escritorio-completo-voxel/DESIGN.md](docs/design/escritorio-completo-voxel/DESIGN.md): referência visual.
- [DESIGN.md da revisão r6](https://github.com/helioricardo/escritorio-virtual-openbot/blob/design/escritorio-voxel-r6/docs/design/escritorio-voxel-r6/DESIGN.md) (na branch `design/escritorio-voxel-r6`): revisão r6 do visual (máquinas e pingue-pongue no Lounge, rack no Tech Team, obstáculos nos trajetos).
- [docs/manutencao-readme.md](docs/manutencao-readme.md): como manter a seção de funcionalidades deste README.

## Licença

Este projeto está sob a licença [MIT](LICENSE) — uso livre, inclusive comercial, sem garantia e sem suporte.
