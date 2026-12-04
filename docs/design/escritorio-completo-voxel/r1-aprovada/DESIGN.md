# Escritório OpenBot — escritório completo em voxel (prévia de design)

Prévia navegável do escritório **inteiro**, no padrão de qualidade da amostra da Tech Team (`../escritorio-voxel-preview/sala-tech-team`). Substitui as direções anteriores. **Não é a implementação**: pessoas, status, atividades e mensagens são **dados de exemplo**; nada é lido do OpenBot e nada é enviado.

- Tecnologia: Three.js (WebGL) + HTML/CSS, sem build. Arquivos: `index.html`, `style.css`, `scene.js`, `vendor/`.
- Abrir: os módulos ES não carregam por `file://`. Na pasta, rode `python3 -m http.server 8791` e abra `http://127.0.0.1:8791/`.
- Parâmetros de captura (só para revisão): `?view=2d`, `?chat=qa`, `?focus=helio`, `?min=all`, `?walk=dev:waiting&t=1.3&freeze=1`.

## Conferência item a item (o que está desenhado na cena)

| Pedido | Situação | Evidência |
|---|---|---|
| Sala do Hélio com sofá e poltronas, onde aguardam os agentes que precisam dele (layout da referência) | ✓ Sofá de 3 lugares + sofá de 2 em L, 2 poltronas, mesa de centro, tapete, ripado de madeira, 2 quadros vermelhos, luminária. 7 lugares de espera | `capturas/desktop-3d-conversa-qa-sala-helio.png` |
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
| Câmera: girar, zoom, pan; 2D (de cima) e 3D (isométrica) | ✓ Órbita livre por arraste, botões ⟲ ⟳ (45°), roda/pinça, botão direito/2 dedos/setas para mover. Paredes do lado da câmera somem para não cobrir as salas | `desktop-3d-girado-45.png`, `desktop-2d-planta.png` |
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
- **Rótulo**: nome em pílula clara + atividade em etiqueta da cor do status. Quando dois rótulos colidem, o de trás sobe ou vai para o lado e fica ligado à cabeça por uma haste. Com o zoom afastado (celular, visão geral), só “Precisa de você” e “A caminho” mantêm a atividade; as outras voltam ao aproximar.
- **Painel do escritório**: marca, aviso “Prévia · dados de exemplo”, relógio, 3 contadores (trabalhando / precisam de você / sem tarefa — clicáveis como filtro), filtros por status, lista de salas pela localização atual (“2 agora · 5 mesas livres”), agentes fora da mesa mostram “mesa em <sala>”.
- **Conversa**: avatar, nome, função, status com atividade, aviso de mockup, histórico rotulado “exemplo”, campo de mensagem, botão Enviar desabilitado com “Envio real fica para um lote futuro”. Não modal; Esc ou × fecha. Abrir enquadra o agente na área livre da cena.
- **Câmera**: Visão geral, 3D/2D, ⟲ ⟳, − +, Rótulos, Simular mudança (demonstração local que leva um agente por vez entre mesa, Sala do Hélio e Lounge pelos corredores), dica de gestos.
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
4. Clicar em “Simular mudança” algumas vezes: ver o agente levantar, o monitor apagar, a caminhada pelo corredor e a chegada à Sala do Hélio ou ao Lounge.
5. Usar os contadores e filtros; minimizar e restaurar os três painéis.
6. Repetir no celular.
