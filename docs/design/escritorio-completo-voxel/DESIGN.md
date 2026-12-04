# Escritório OpenBot — escritório completo em voxel (prévia de design)

Prévia navegável do escritório **inteiro**, no padrão de qualidade da amostra da Tech Team (`../escritorio-voxel-preview/sala-tech-team`). Substitui as direções anteriores. **Não é a implementação**: pessoas, status, atividades e mensagens são **dados de exemplo**; nada é lido do OpenBot e nada é enviado.

- Tecnologia: Three.js (WebGL) + HTML/CSS, sem build. Arquivos: `index.html`, `style.css`, `scene.js`, `vendor/`.
- Abrir: os módulos ES não carregam por `file://`. Na pasta, rode `python3 -m http.server 8791` e abra `http://127.0.0.1:8791/`.
- Parâmetros de captura (só para revisão): `?view=2d`, `?chat=qa`, `?focus=helio`, `?min=all`, `?walk=dev:waiting&t=1.3&freeze=1`.

## Conferência item a item (o que está desenhado na cena)

| Pedido | Situação | Evidência |
|---|---|---|
| Sala do Hélio com sofá e poltronas, onde aguardam os agentes que precisam dele (layout da referência) | ✓ (r2) Mesa de trabalho do Hélio com cadeira e laptop no lugar do sofá de almofada vermelha; sofá de 3 lugares, 2 poltronas, mesa de centro, tapete, ripado de madeira, luminária; quadro único da savana (assets/quadro-savana.png) na parede atrás da mesa. 5 lugares de espera | `capturas-r2/desktop-3d-clique-rotulo-sala-helio-mesa-quadro.png` |
| Sala do Bot ao lado da do Hélio | ✓ Mesa executiva com monitor, estante, 2 cadeiras de visita, tapete roxo, quadro, divisória de vidro | `desktop-3d-visao-geral.png` |
| Em frente: Tech Team (5 mesas: Tech, Design, Dev, QA, DevOps) | ✓ Bloco de 4 mesas + mesa do Tech, mesa redonda de reunião, estante, quadro branco | `desktop-3d-visao-geral.png`, `desktop-2d-planta.png` |
| Áreas: Financeiro + espaço para mais 5 | ✓ 6 mesas; 5 vazias | idem |
| Coworking: Curador Digital, Domus, WhatsApp Orchestrator; capacidade 10 | ✓ 10 mesas (3 com dono), armários, mesa redonda | idem |
| Lounge para quem está sem tarefa: sofás e cafeteira | ✓ Balcão com cafeteira, moedor, xícaras, pia, armário e placa CAFÉ; 3 banquetas; 2 conjuntos de sofás vermelhos, poltronas, pufes, mesas redondas. 12 lugares | `desktop-paineis-minimizados-lounge.png` |
| Corredores livres para caminhar | ✓ Corredor principal leste–oeste (2 un.) + 2 corredores verticais entre as salas da frente, com faixa de circulação no piso | `desktop-3d-caminhada-corredor.png` |
| Vagas livres como mesa/cadeira vazia, sem ocupante | ✓ Cadeira encostada e monitor apagado | `desktop-2d-planta.png` |
| Monitor com animação genérica ao trabalhar; apaga quando o agente sai | ✓ Barras abstratas animadas (nada de dado real ou inventado). Ao levantar, o monitor apaga e a cadeira fica afastada e girada | `desktop-3d-caminhada-corredor.png` (mesa do Dev) |
| Nome sempre acima da cabeça; atividade acima da cabeça | ✓ Rótulo de nome sempre visível; atividade numa etiqueta colorida acima do nome. Ver exceção de zoom abaixo | todas |
| Clique no avatar abre a conversa (mockup) | ✓ Clique no boneco 3D, no rótulo, na lista ou no cartão do rodapé. Envio desabilitado | `desktop-3d-conversa-qa-sala-helio.png`, `celular-conversa-financeiro.png` |
| Câmera: girar, zoom, pan; 2D (de cima) e 3D (isométrica) | ✓ (r2) Câmera ortográfica em isometria verdadeira fixa (45° de azimute, ~35,26° de elevação), sem órbita livre. Botão esquerdo/1 dedo/direito/setas movem (pan); roda/pinça dão zoom; ⟲ ⟳ giram 90° mantendo a isometria. Clique no nome da sala no piso enquadra a sala. Paredes do lado da câmera somem | `capturas-r2/desktop-3d-isometrica-*.png`, `capturas-r2/desktop-2d-planta.png` |
| Rodapé com todos os agentes, nome e status | ✓ Cartão por agente: avatar, nome, status, atividade, função e local | todas |
| Cena em tela cheia, sem cabeçalho de site | ✓ | todas |
| Painéis flutuantes (contadores, chat, lista/filtros) minimizáveis | ✓ Painel do escritório, conversa e câmera minimizam para um botão “+” e restauram | `desktop-paineis-minimizados-lounge.png` |
| Rodapé fixo | ✓ | todas |

## Planta (unidades de cena; x = leste, z = sul; 1 un. ≈ 1 m)

| Ambiente | x | z | Porta (x) |
|---|---|---|---|
| Sala do Hélio | −17 a −6 | −11 a −4,5 | −11,5 |
| Sala do Bot | −6 a 1 | −11 a −4,5 | −2,5 |
| Lounge (aberto ao corredor, floreiras baixas) | 1 a 17 | −11 a −4,5 | aberto |
| Corredor principal | −17 a 17 | −4,5 a −2,5 | — |
| Tech Team | −17 a −6,5 | −2,5 a 6,5 | −9 |
| Corredor vertical | −6,5 a −5 / 3,5 a 5 | −2,5 a 6,5 | — |
| Áreas | −5 a 3,5 | −2,5 a 6,5 | −0,75 |
| Coworking | 5 a 17 | −2,5 a 6,5 | 11 |

Salas de cima com divisórias de vidro até o teto; salas da frente com mureta baixa + vidro (1,15 de altura). Paredes externas com 2,7 de altura e janelas.

## Componentes e estados

- **Agente na cena**: boneco voxel com rosto, cabelo, roupa e cor próprios (aparência de exemplo). Estados: *Trabalhando* (sentado na mesa, monitor animado, verde-azulado `#1f9e94`), *Precisa de você* (no sofá da Sala do Hélio, laranja `#e08a2c`), *Sem tarefa* (no Lounge, cinza `#8a93a0`), *A caminho* (em pé caminhando pelo corredor, azul `#5b7bd5`, etiqueta “A caminho: <sala>”).
- **Rótulo**: nome em pílula clara + atividade em etiqueta da cor do status. Quando dois rótulos colidem, o de trás sobe em degraus, sempre na vertical da própria cabeça, sem conector (ver Revisão 4). Com o zoom afastado (celular, visão geral), só “Precisa de você” e “A caminho” mantêm a atividade; as outras voltam ao aproximar.
- **Painel do escritório**: marca, aviso “Prévia · dados de exemplo”, relógio, 3 contadores (trabalhando / precisam de você / sem tarefa — clicáveis como filtro), filtros por status, lista de salas pela localização atual (“2 agora · 5 mesas livres”), agentes fora da mesa mostram “mesa em <sala>”.
- **Conversa**: avatar, nome, função, status com atividade, aviso de mockup, histórico rotulado “exemplo”, campo de mensagem, botão Enviar desabilitado com “Envio real fica para um lote futuro”. Não modal; Esc ou × fecha. Abrir enquadra o agente na área livre da cena.
- **Câmera**: Visão geral, 3D/2D, ⟲ ⟳, − +, Rótulos, dica de gestos. (r3: a demonstração de deslocamento saiu da interface; ver `?demo=1` na Revisão 3.)
- **Rodapé**: cartões roláveis na horizontal; o agente em conversa fica destacado.

## Direção visual

- Paleta do próprio escritório voxel: madeira (`#b08458`, `#7a5a3c`), painéis creme translúcidos (`rgba(250,246,238,.86)` + desfoque 12 px), tinta `#262a31`, apoio `#6b7280`. Sem tema escuro: a referência “Halden & Co.” foi usada só pela mecânica (cena em tela cheia + painéis flutuantes), como pedido.
- Céu `#dce5eb`, gramado `#c3cfbd` com árvores voxel; luz de céu + sol com sombras.
- Letreiros no piso de cada sala; placa CAFÉ no Lounge.

## Responsividade e acessibilidade

- Desktop 1440×900 conferido. Celular 390×844 conferido: o painel do escritório começa minimizado, a planta gira 45° para o lado comprido ficar na vertical, a barra da câmera vai para duas linhas com alvos de 44 px, a conversa vira painel inferior (até 50% da altura) e a barra da câmera some enquanto ela está aberta.
- Todos os controles são botões com nome acessível; filtros e modos usam `aria-pressed`; minimizar usa `aria-expanded`; rótulos da cena são botões “Abrir conversa com <agente> — <status>”.
- `prefers-reduced-motion` para a barra animada dos cartões.

## Limitações e o que não foi verificado

- Dados de exemplo apenas; nenhuma integração com o status real do OpenBot.
- Caminhada da demonstração: rotas por pontos fixos (saída da cadeira → corredor lateral da sala → porta → corredor). Não há desvio dinâmico de obstáculos; pode raspar em móveis em combinações não testadas.
- Desempenho: com a geometria agrupada por material, um quadro leva ~7 ms nesta máquina (410 chamadas de desenho). O navegador de captura do servidor limita os quadros em segundo plano, então a fluidez real precisa ser vista num navegador normal.
- Não testado em Safari/iPhone real nem com leitor de tela. Na captura de celular, a faixa de ~15 px à direita é a barra de rolagem do navegador de captura, não da página.
- Os vídeos do Instagram da referência não foram assistidos.

## Roteiro de validação para Hélio

1. Abrir a visão geral 3D: conferir posição das 6 salas e dos corredores.
2. Clicar em ⟲ ⟳ e arrastar para girar; usar a roda e o botão direito; alternar 2D/3D.
3. Clicar no QA (Sala do Hélio) e num agente de mesa; ver a conversa e o aviso de mockup.
4. Abrir com `?demo=1` (e usar a tecla D): ver o agente levantar, o monitor apagar, a caminhada pelo corredor e a chegada à Sala do Hélio ou ao Lounge.
5. Usar os contadores e filtros; minimizar e restaurar os três painéis.
6. Repetir no celular.


## Revisão 2 (ajustes pedidos por Hélio após aprovar a r1)

Só estes 5 itens mudaram; o resto é a r1 aprovada (cópia em `r1-aprovada/`, capturas antigas em `capturas/`).

1. **Clique no nome da sala → zoom nela.** Cada letreiro do piso tem área de clique de 1,1 unidade de profundidade (maior que o texto) e enquadra a sala inteira, incluindo a altura das paredes. O cabeçalho da sala no painel continua fazendo o mesmo.
2. **Posto de trabalho do Hélio.** O sofá de 2 lugares com almofada vermelha saiu. No lugar: mesa de madeira escura 1,7 × 0,8, cadeira de escritório e laptop aberto. A tela é um brilho neutro, sem conteúdo. Também há caneca, papel e vaso. Hélio senta de costas para a parede oeste, olhando a sala. Não há boneco do Hélio. A espera segue no sofá de 3 lugares e nas 2 poltronas, com 5 lugares.
3. **Botão esquerdo = pan.** A rotação por mouse e toque foi removida (`enableRotate = false`). O botão direito, 1 dedo e as setas também movem; 2 dedos fazem pinça e movem. Girar fica só nos botões ⟲ ⟳.
4. **Isométrica sem distorção.** A câmera já era ortográfica. A sensação de distorção vinha da órbita livre (qualquer inclinação e ângulo) e dos giros de 45°, que davam vistas oblíquas. Agora o ângulo é a isometria verdadeira e fixa, e os giros são de 90°, sempre isométricos. A visão geral reserva altura no topo para os rótulos da fileira do fundo. No celular, a planta não gira mais 45° (isso não era isométrico); por isso a visão geral fica menor e a sala se vê melhor pelo zoom/clique.
5. **Quadro único.** Os dois quadros vermelhos ("PENSE COM CALMA…", "FAÇA AGORA") saíram. Na parede oeste, atrás da mesa, há um quadro 2,6 × 1,78 com moldura de madeira e passe-partout, com a ilustração da savana com o Kilimanjaro (`assets/quadro-savana.png`).

Capturas r2 (`capturas-r2/`): `desktop-3d-isometrica-visao-geral.png`, `desktop-3d-clique-rotulo-sala-helio-mesa-quadro.png` (resultado de um clique real no letreiro), `desktop-3d-isometrica-girada-90.png`, `desktop-2d-planta.png`, `celular-3d-isometrica-visao-geral.png`, `celular-3d-foco-sala-helio.png`.

Roteiro r2: (a) arrastar com o botão esquerdo deve mover, sem girar; (b) ⟲ ⟳ giram 90° sem mudar a inclinação; (c) clicar em "SALA DO HÉLIO" no piso deve aproximar a sala; (d) conferir a mesa, a cadeira, o laptop e o quadro único; (e) alternar 2D/3D.


## Revisão 3 (3 ajustes de Hélio sobre a r2 aprovada)

Só estes itens mudaram. A cópia da r2 está em `r2-aprovada/` e as capturas da r3 em `capturas-r3/`.

1. **Clique em agente e janela de conversa.** Vale para o boneco, o rótulo, a lista do painel e o cartão do rodapé.
   - Se a conversa com esse agente já está aberta, nada muda: o estado minimizado ou aberto, o histórico e o rascunho ficam como estão. A câmera só centraliza o agente.
   - Se nenhuma conversa está aberta, ela abre **minimizada**, só com o cabeçalho: avatar, nome, status e os botões + e ×.
   - Se está aberta a conversa de outro agente, a janela troca para o novo agente e mantém o estado (minimizada ou aberta). O rascunho é limpo, porque é de outra conversa.
   - No celular, a conversa minimizada fica logo abaixo da barra do escritório (topo 70 px). A barra da câmera continua visível; ela só some com a conversa aberta.
2. **Rodapé rolável.**
   - A roda do mouse sobre os cartões rola na horizontal.
   - As setas ‹ › avançam cerca de 85% da largura visível. Ficam desativadas no início e no fim e somem quando todos os cartões cabem.
   - O tamanho das setas é 32 px no desktop e 44 px no celular. O toque e a barra de rolagem continuam funcionando.
   - O rodapé suporta qualquer quantidade de agentes.
3. **Sem botão "Simular mudança".** A demonstração só existe por parâmetro na URL:
   - `?demo=1` faz um agente por vez caminhar entre a mesa, a Sala do Hélio e o Lounge, a cada 8 s, com aviso no topo.
   - Com `?demo=1`, a tecla **D** adianta um passo; ela é ignorada enquanto se digita no campo da conversa.
   - Sem o parâmetro, nada se move sozinho.
   - Exemplo: `http://127.0.0.1:8791/?demo=1`. Combina com os demais parâmetros, como `&min=office`.
   - Isso vale só para a prévia: a versão real, com dados do ovo-bridge, não tem simulação.

Outros parâmetros de captura, que já existiam: `view=2d`, `min=office|all`, `focus=<sala>`, `chat=<id>` (abre a conversa expandida, para captura), `chatmin=1`, `walk=<id>:<status>&t=<s>`, `freeze=1`.

Roteiro r3:
- (a) Clicar num agente sem conversa aberta: a janela deve abrir minimizada.
- (b) Expandir a janela, digitar e clicar de novo no mesmo agente: nada deve mudar.
- (c) Clicar em outro agente: a janela troca de agente e mantém o estado.
- (d) No rodapé, rolar com a roda e usar ‹ ›.
- (e) Sem `?demo=1` não aparece botão de simulação e nada se move; com `?demo=1`, testar a tecla D.


## Revisão 4 — Rótulos próximos: conector (Hélio escolheu D · Degrau)

A prévia comparou 5 alternativas de conector para rótulos que colidem (A Reta, B Curva, C Cotovelo, D Degrau, E Fila). Hélio escolheu **D · Degrau**. Substitui a haste reta (`.stem`) da versão anterior (porto no app real pela issue #17/PR #19). Não há conector de nenhum tipo.

**Anatomia do rótulo** (de cima para baixo, centralizado):
- Atividade: etiqueta na cor do status, 11 px/700, padding 3×8, raio 8. Altura 19 px; 15 px no modo compacto. Fica oculta quando vazia ou no modo compacto, salvo "Precisa de você" e "A caminho".
- 3 px de espaço.
- Pílula do nome: 12 px/800, fundo `rgba(255,252,246,.95)`, borda `rgba(60,48,36,.2)`, raio 9. Altura 26 px; 22 px no modo compacto.
- **Bico**: um triângulo apontando para baixo, logo abaixo da pílula. Tem 12 px de largura e 6 px de altura, na mesma cor de fundo da pílula, com `drop-shadow(0 1px 0 rgba(60,48,36,.25))`. O rótulo ganha `padding-bottom: 6px` para o bico caber, e **a ponta do bico é o ponto âncora** do rótulo.
- Altura total medida: 54 px normal; 46 px compacto com atividade; 28 px compacto sem atividade.

**Âncora**: é o ponto 0,38 unidade acima do topo da cabeça, projetado na tela. É o mesmo ponto usado antes.

**Regra de posicionamento**, recalculada a cada quadro:
1. Ordene os agentes pela âncora, da mais baixa para a mais alta na tela (maior `y` primeiro). Quem está mais à frente escolhe primeiro e fica junto da cabeça.
2. Para cada agente, teste os degraus `k = 0, 1, … 9`:
   - Horizontal: `x = âncora.x`, limitado a `[w/2 + 6, larguraDaJanela − w/2 − 6]`.
   - Vertical (base do rótulo): `y = âncora.y − k·(h + 3)`. Cada degrau sobe a altura do próprio rótulo mais 3 px; **nunca desloca para o lado**.
   - Use o primeiro degrau **livre**. Livre quando o topo fica a mais de 6 px do topo da janela (`y − h > 6`) e, contra cada rótulo já colocado `o`, vale pelo menos uma destas: `|x − o.x| ≥ (w + o.w)/2 + 4`, `y ≤ o.y − o.h − 3` ou `y − h ≥ o.y + 3`.
3. Se nenhum dos 10 degraus estiver livre, o rótulo fica em `k = 0`. Esse é um caso raro, que só ocorre com 10 ou mais rótulos empilhados na mesma coluna (ou perto do topo da janela, onde subir esgota a margem antes de achar espaço livre).
4. **Bico sobre a cabeça**:
   - Em geral, `left` do bico = `âncora.x − (x − larguraDaPílula/2)`, limitado a `[10, larguraDaPílula − 10]` px.
   - O bico só sai do centro quando a borda da tela empurra o rótulo.
   - É feito com a variável CSS `--tx` na pílula.
5. Removida a `.stem` e o cálculo de `L`/rotação.

**Estados que não mudam**: esmaecimento pelo filtro (opacidade 0,3), botão Rótulos (oculta tudo), clique na pílula abre a conversa.

**Limite aceito**: com a visão bem afastada (visão geral no celular), ou perto do topo da janela, um rótulo empilhado alto pode ficar distante da cabeça.

**Verificação**, feita na prévia e repetida na implementação (`tests/labels.spec.js`):
- 0 sobreposições entre rótulos na Sala do Hélio com 3 agentes, na visão geral do desktop (1440×900) e na visão geral do celular (390×844).
- Quando a borda direita empurra o rótulo do Bot, ele para a 6 px da borda (direita em 1434 numa janela de 1440) e o bico vai para 44 px numa pílula de 54 px, o limite de 10 px da ponta.

Capturas em `capturas-d/`: `desktop-sala-helio-3-agentes-degrau.png`, `desktop-visao-geral-degrau.png` e `celular-visao-geral-degrau.png`.

Roteiro r4:
- (a) Com Dev, QA e Financeiro no sofá, os rótulos ficam em degraus, cada um na vertical da própria cabeça, sem linha.
- (b) Aproxime e afaste o zoom: nunca pode haver sobreposição.
- (c) Arraste até um agente encostar na borda da tela: o rótulo para na margem de 6 px e o bico continua sobre a cabeça.
- (d) Na visão geral do celular, só "Precisa de você" e "A caminho" mostram atividade.
