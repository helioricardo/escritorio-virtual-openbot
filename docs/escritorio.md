# Escritório virtual OpenBot

Este documento descreve o código integrado à `main` em **dc000fa**, após o PR #34 (issue #20). Uma aprovação ou uma implementação na `main` não comprova que a mesma versão esteja publicada em validação ou produção. A [revisão anterior deste documento](https://github.com/helioricardo/escritorio-virtual-openbot/blob/290e70f/docs/escritorio.md) registra propostas históricas, não o estado implementado.

## Cena e navegação integradas

A cena voxel em Three.js apresenta dez agentes em seis ambientes: Sala do Hélio, Sala do Bot, Lounge, Tech Team, Áreas e Coworking. As mesas de origem são: Bot na Sala do Bot; Tech, Design, Dev, QA e DevOps no Tech Team; Financeiro em Áreas; Curador Digital, Domus e WhatsApp Orchestrator no Coworking. A Sala do Hélio abriga a espera; o Lounge, o repouso. O [design do escritório completo](design/escritorio-completo-voxel/DESIGN.md) documenta a referência visual.

Os agentes, suas mesas e aparência estão em `config/agentes-cadastrados.json`; os campos, o estado inicial e a sincronização de nome e cargo com o OpenBot (sempre pelo id) estão em [Cadastro dos agentes](agentes-cadastrados.md).

A interface oferece visão geral, foco em sala ou agente, zoom, rotação de 90°, modos 2D e 3D, filtros por status, painéis minimizáveis e cartões de agentes. Os personagens caminham ao mudar de local. O cabeçalho da conversa usa a função ou equipe cadastrada no personagem; não representa necessariamente a sala atual.

## Status real: leitura direta do banco

Fora da demonstração, o navegador consulta `api/status` a cada cinco segundos, relativo à base do documento. O servidor local de status lê o `openbot.db` (ou um snapshot/mount somente leitura dele) diretamente, via `better-sqlite3` em modo `readonly: true`, apontado por `OPENBOT_DB_PATH` (ver `.env.example`), também a cada cinco segundos por padrão; o navegador não acessa o banco diretamente. O Vite faz o proxy de `/api` para o servidor local, que escuta em loopback. A configuração de proxy e acesso precisa ser preservada pelo ambiente de publicação.

A leitura via `ovo-bridge` (`BRIDGE_URL`/`BRIDGE_TOKEN`) foi substituída por completo pela leitura direta acima — não é um modo alternativo, é uma troca (issue #20, ADR 0001/0003): o código deste projeto não faz mais nenhuma chamada de rede ao bridge. O mount somente leitura do `openbot.db` (via snapshot + NFS) está implementado e verificado conforme o [ADR 0003](adr/0003-mount-readonly-openbot-db.md). O `ovo-bridge` continua existindo como serviço separado só para o frontend do OVO, fora do escopo deste projeto.

A derivação de fase, antes feita pelo bridge, agora roda dentro do `status-server.mjs`, com as mesmas seis fases; o servidor as reduz aos estados usados na cena, segundo o [ADR 0001](adr/0001-derivacao-de-fase-real.md):

| Fase derivada | Estado na cena | Destino |
|---|---|---|
| `working` | Em atividade | Mesa da equipe |
| `blocked` ou `restarting` | Precisa de você | Sala do Hélio |
| `ready` ou `idle` | Sem tarefa | Lounge |
| `stopped`, fase desconhecida ou agente ausente | Sem tarefa | Lounge |

O [ADR 0002](adr/0002-janela-de-status.md) registra a janela de dez minutos para evidência recente de trabalho; isso não significa que cada agente tenha recebido atividade nesse intervalo, nem altera as outras janelas do ADR 0001. O texto de atividade real é genérico, como “Em atividade” ou “Aguardando sua ação”; não é um resumo da tarefa.

**Lotação (issue #38).** A Sala do Hélio tem 5 lugares sentados e o Lounge, 12. Quando acabam, o próximo agente fica **em pé, na fila**: na Sala do Hélio, junto à parede da porta, de frente para a mesa do Hélio (3 posições, o 1º mais perto da mesa); no Lounge, de frente para a bancada do café (3 posições). Além disso, os excedentes não aparecem individualmente na cena: um selo laranja “+N na fila” fica sobre o último da fila e, ao ser clicado, aproxima a sala; eles continuam listados no painel da sala, nos cartões do rodapé e na contagem. Quando um lugar vaga, quem chegou antes sobe um nível (do selo para em pé, de em pé para sentado), com uma caminhada curta dentro da sala. No painel, quem está em pé aparece como “em pé, na fila”. O status real de cada agente é aplicado de forma independente: uma falha em um agente não impede a atualização dos demais.

Antes de uma resposta válida não vazia, a cena mostra dados iniciais de exemplo e o selo “Prévia · dados de exemplo”. Após receber status, mostra “Ao vivo”. Se a consulta falhar ou vier sem agentes, mantém a última posição conhecida e não sinaliza a falha; assim, o selo ao vivo não garante que os dados continuem atualizados. Os personagens em trânsito são reavaliados após chegar, em uma consulta posterior.

## Demonstração e conversa

Com `?demo=1`, a cena usa uma sequência local de exemplo a cada oito segundos; a tecla D adianta um passo quando não se está digitando. Esse modo não consulta status real. A conversa é uma prévia visual com histórico de exemplo e botão de envio desabilitado. Não há integração de mensagens, tópicos ou cartões de autorização nesta interface.

## Em revisão ou pendente

- A [issue #38](https://github.com/helioricardo/escritorio-virtual-openbot/issues/38) trata da lotação da Sala do Hélio e do Lounge (fila em pé e selo “+N”), em revisão.
- A [issue #26](https://github.com/helioricardo/escritorio-virtual-openbot/issues/26) trata de manter na própria mesa o agente que aguarda resposta de outro agente (distinto da #32).
- A [issue #22](https://github.com/helioricardo/escritorio-virtual-openbot/issues/22) trata de tornar o indicador e o resumo de atividade mais informativos; o status real atual não fornece resumo da tarefa. Por decisão de Hélio, só é retomada depois das #20 (concluída) e #26.
- A [issue #21](https://github.com/helioricardo/escritorio-virtual-openbot/issues/21) trata de envio real de mensagens. Consulte as issues para decisões, critérios e situação atual.
- A revisão histórica previa, entre outros pontos, autenticação e ingestão por Worker/Durable Object, conversas nativas, painel de uso e monitoramento do feed. Não se deve inferir que esses recursos estejam implementados ou autorizados para publicação a partir daquela proposta.

## Endereços e implantação

- Desenvolvimento: [apps.helioricardo.cloud/escritorio-dev/](https://apps.helioricardo.cloud/escritorio-dev/).
- Validação: [apps.helioricardo.cloud/escritorio-dev/validacao/](https://apps.helioricardo.cloud/escritorio-dev/validacao/).

Os dois endereços são protegidos pelo Cloudflare Access. A proteção das rotas antigas pelo IP não foi confirmada: a verificação HTTPS falhou por falta de confiança no certificado. O acesso ao endereço, por si só, não identifica o commit publicado; DevOps registra a versão de cada implantação autorizada.

Desde a [issue #91](https://github.com/helioricardo/escritorio-virtual-openbot/issues/91), o prefixo `base` do Vite (e o proxy correspondente da API) vem da env `VITE_BASE_PATH` definida no build de cada app, não mais de uma branch de infraestrutura separada: `main` serve tanto dev (`VITE_BASE_PATH=/escritorio-dev/`, também o default quando a env não é definida) quanto validação (`VITE_BASE_PATH=/escritorio-dev/validacao/`), eliminando a mesclagem manual de `config/agentes-cadastrados.json` entre branches antes de cada deploy. O proxy deve encaminhar a API usada pelo bundle para o servidor de status. A publicação e a verificação da versão servida cabem ao DevOps após autorização.

Em 4 de dezembro de 2026, segundo DevOps, o bundle de desenvolvimento ainda consulta `/api/status` na raiz do domínio; há uma rota temporária específica para ele, protegida pelos mesmos controles de acesso. A validação consulta `/escritorio-dev/validacao/api/status`. Antes de alterar ou remover a rota temporária, confira qual versão está servida e qual caminho ela consulta.

## Verificação local

`npm install`, `npm run dev`, `npm run build` e `npx playwright test --workers=1` são os comandos do projeto. Sem configuração e acesso à ponte, a prévia permanece com dados de exemplo. O servidor Vite local não fornece por si só autenticação de acesso: não exponha a prévia sem os controles do ambiente autorizado. A validação de uma versão publicada e do acesso real à ponte depende do ambiente correspondente.
