# Escritório virtual OpenBot · revisão 1

Hélio acompanha dez agentes pelo navegador do computador ou do celular. O escritório abre com a última informação publicada por cada agente. Antes do primeiro evento, mostra “Sem status”. A tela de entrada protege o escritório, seus arquivos, a lista da equipe e o painel.

## Planta aprovada

| Sala ou zona | Estações e acessórios |
|---|---|
| Tech Team | Tech com prancheta, Design com amostras, Dev com chave inglesa, QA com lupa, DevOps com chave de fenda |
| Gerência | Bot com pasta de coordenação, no escritório maior, de canto e com paredes de vidro |
| Áreas | Financeiro com calculadora, único ocupante desta sala |
| Comunicações | WhatsApp Orchestrator com balão de conversa |
| Automação | Domus com miniatura de casa |
| Conhecimento | Curador Digital com livro |
| Sala de espera | Assentos temporários para agentes que pediram uma resposta ou autorização de Hélio |

Cada personagem tem uma cor fosca escolhida para o escritório. A planta reserva espaço livre diante dos nomes no carpete. Copa, lounge, pesquisa, racks com luzes discretas e plantas completam a cena. Na pesquisa, o mapa mostra o Brasil. Gráfico e terminal usam apenas dados públicos estáticos identificados ou eventos genéricos autorizados. Na ausência de amostras, animar somente a interface, por exemplo o cursor.

## Atividade e privacidade

O script de cada agente publica início, marco, espera, falha e conclusão. Um repasse explícito ao Bot aciona o trajeto até a gerência. O Worker recebe a identidade pelo segredo individual do produtor. Aceita somente eventos enumerados e identificador opaco de execução, sequência e identificador de evento. Repetir o mesmo envio tem efeito único. Envios atrasados de uma execução encerrada não reabrem a tarefa. Execuções simultâneas permanecem distintas. A conclusão de uma não encerra as demais. Linhas visíveis vêm de um vocabulário fixo. Exemplos incluem “Em andamento”, “Aguardando resposta” e “Concluído”.

O Durable Object SQLite guarda o último estado necessário e o instante de recebimento. Aos dez minutos sem atualização de trabalho, o agente sai da contagem de ativos e aparece como “Sem atualização”. Espera e falha têm indicadores próprios. Somente repouso confirmado leva o personagem ao lounge. O primeiro acesso usa uma posição neutra para agentes sem sinal.

O Worker confere a saúde do feed a cada cinco minutos. Registra o resultado e o instante do último sinal válido do caminho de publicação separadamente dos eventos de trabalho. Para que um escritório ocioso continue saudável, prever pulso autenticado do produtor pelo mesmo caminho de ingestão. O relógio interno do Worker não atesta que os produtores estão conectados. Mostrar aviso de feed apenas em falha ou com 45 minutos completos de silêncio. O navegador consegue indicar indisponibilidade mesmo quando o Worker inteiro deixa de responder.

## Sala de espera e conversas por tópico

Ao pedir uma resposta ou autorização a Hélio, o agente informa o tipo de espera e referências opacas à pendência, ao agente, à execução e à conversa de origem. Qualquer pendência aberta com Hélio dá prioridade à sala de espera para a posição do personagem. Cada agente aparece uma vez e pode ter várias pendências em tópicos diferentes. O painel permite escolher qual atender. O relógio de dez minutos se aplica ao trabalho em andamento. A espera permanece até o agente ou o OpenBot confirmar a resolução, o cancelamento ou o encerramento correspondente. Resolvida a última espera, a posição volta a refletir a atividade registrada. Publicar apenas indicações genéricas como “Aguardando autorização”. O título do tópico, a pergunta e a resposta ficam dentro da conversa privada.

Selecionar qualquer agente permite conversar pelo escritório, mesmo quando ele está fora da sala de espera. O painel mostra o destinatário, permite abrir a conversa principal ou escolher e criar tópicos independentes. Abrir uma pendência leva diretamente ao tópico de origem. Hélio escreve no painel e acompanha ali a resposta do agente. Mostrar entrega somente após confirmação da integração. Em caso de falha, preservar o rascunho e permitir nova tentativa sem duplicar a mensagem. O envio exige identidade e permissão adequadas no OpenBot. Para autorizações formais, preservar o cartão e suas regras de identidade, confirmação e uso único. Uma mensagem de texto não resolve um cartão. Na simulação, isolar também mensagens e aprovações de demonstração.

Hélio confirmou que o escritório precisa compartilhar a identidade, os chats, o histórico e os tópicos nativos dos clientes desktop, mobile e web do OpenBot. A documentação descreve a conexão autenticada dos clientes oficiais com o host e as permissões por agente. A habilitação de um escritório hospedado em outro domínio permanece em investigação. No teste de aceite, abrir dois tópicos existentes, enviar uma mensagem pelo escritório e verificar sua presença no tópico correto no cliente oficial. Responder a partir do cliente oficial e conferir a mesma resposta no escritório, uma única vez, inclusive após reconexão. Criar um tópico pelo escritório e localizá-lo em outro cliente. Testar falha de envio e resolução de uma entre duas pendências sem afetar a outra.

## Uso, simulação e acesso

Hélio aprovou a mesma fonte autenticada que alimenta o painel Uso do OpenBot. Uma rotina consultará essa fonte três vezes por dia, com horários propostos de 00h, 08h e 16h de São Paulo. Para a conta relevante, identificar a janela semanal pela duração e calcular o percentual restante com a mesma regra do cliente oficial. Mostrar a data de renovação fornecida pela fonte. Se faltar a data, informar “Renovação desconhecida”. Se não houver leitura semanal válida, mostrar “Sem leitura”. Guardar apenas o percentual, a renovação e os horários necessários para indicar a idade do dado. Uma consulta que falhar ou retornar um valor em cache não deve atribuir uma nova data de medição à leitura anterior. Validar o acesso autenticado e comparar a primeira leitura com o painel antes de ativar a coleta.

A leitura por interface web do cliente oficial (captura de tela/popover) foi descartada como fonte permanente: não expõe o instante em que a origem foi atualizada e depende da sessão do navegador continuar aberta. A fonte determinística adotada é uma leitura local por script: o CLI Codex já instalado pelo OpenBot expõe um servidor local (`codex app-server --stdio`, protocolo JSON-RPC) com o método `account/rateLimits/read`, que lê ao vivo da mesma conta autenticada do provedor ChatGPT do OpenBot e devolve percentual usado e reinício em timestamp Unix absoluto para as janelas de 5 horas e semanal, sem leitura de tela. **Ressalva registrada por DevOps:** o comando `codex app-server` é marcado "[experimental]" pelo próprio CLI e seu protocolo pode mudar entre versões do binário; a coleta deve fixar a versão do Codex usada (hoje `0.173.0`) e revalidar o contrato a cada atualização do CLI antes de reativar a rotina. O wrapper de leitura deve expor somente `usedPercent`, `resetsAt` e `windowDurationMins` por janela, sem accountId, tokens ou outros identificadores.

“Simulate Work”, no rodapé, e o parâmetro ?simulate=1 iniciam uma demonstração no navegador com a indicação “Simulation”. Sair dela restaura a leitura real mais recente. O cliente da simulação não tem interface de escrita no feed.

Vite gera os arquivos do Three.js. O Worker autentica antes de servir páginas, arquivos e API. Separar sessão de leitura, chave por produtor e credencial para leitura de uso. Senha pelo cofre, sessão expirada exige novo login, cookies seguros e limitação de tentativas. Publicar pela conexão MCP Cloudflare na conta Free, após verificar o destino. Nenhuma ativação de cobrança.

### Proposta para a primeira configuração do login

Astra revisou o desenho. O instalador local leria a senha pelo caminho protegido do cofre e derivaria um verificador com sal aleatório. O MCP publicaria o Worker com a chave pública de instalação. O instalador enviaria o verificador diretamente por HTTPS em uma solicitação assinada com uma chave privada temporária. A assinatura abrange o destino, a operação, o conteúdo, a validade e um identificador único. O Durable Object deve validar a solicitação e gravar o verificador junto com a marca de instalação em uma única transação. Até concluir a instalação, a planta, os arquivos e o feed ficam fechados.

No ensaio local relatado por DevOps, Terra usou dados descartáveis. Uma alteração no conteúdo invalidou a assinatura. Das 100 tentativas concorrentes de usar o mesmo identificador no SQLite local, apenas uma foi aceita. Nenhum recurso da Cloudflare ou senha real participou do ensaio.

O aceite da fatia 1 requer medir o custo do login no Worker Free e confirmar que o Durable Object aceita uma única instalação, inclusive depois de reiniciar ou republicar o Worker. Verificar que o instalador autorizado consegue ler o cofre, que erros mantêm o acesso fechado e que nem a senha nem o verificador chegam ao Git, aos argumentos do MCP, aos arquivos públicos ou aos logs. A recuperação de uma instalação precisa manter a mesma proteção.

## Entrega e evidências

| Fatia | Depende de | Prova de aceite |
|---|---|---|
| 1 · Entrada privada e planta | Prévia e ambiente aprovados | Senha protege todos os caminhos, dez estações na planta, imagens da entrada e da cena no desktop e celular |
| 2 · Status ao vivo | 1 | Um evento real percorre script, Worker, Durable Object e cena. Confirmar duplicata, concorrência, expiração aos 10 min, falha e silêncio aos 45 min. Instalar e conferir regra nas instruções dos dez agentes |
| 3 · Painel de uso | 1 e acesso à fonte | Comparar uma leitura e reinício com a resposta original, demonstrar o caso sem dados e registrar as três execuções previstas por dia |
| 4 · Simulação e acabamento | 1 e contrato de eventos de 2 | Botão e link iniciam a demonstração. Nenhuma escrita no servidor. Nome completo por toque ou ponteiro. Duas capturas com um segundo de intervalo mostram pose e etiqueta ociosas nas mesmas coordenadas |
| 5 · Sala de espera e conversa | 1–2 e integração de conversas validada | Registrar duas pendências, abrir o tópico de cada uma, trocar mensagens pelo escritório e observar a saída da sala após a última resolução confirmada. Demonstrar isolamento entre tópicos e respeito às permissões de aprovação |
| 6 · Publicação e verificação | 1–5, versão autorizada e plano confirmado | Validar URL protegida, conversa por tópico e simulação em desktop e celular, informar aparelho real ou emulado e anexar capturas por etapa |

Renderizar a cena na resolução física do dispositivo. Reduzir sombras e efeitos antes de sacrificar fluidez. Testar resolução interna contra tamanho CSS e densidade de pixels, acabamento fosco, letreiros desobstruídos e etiquetas fixas. Preferir texturas locais em resolução original e bloom mínimo.

Revisão preparada para design e planejamento. O repositório e as issues ainda precisam ser vinculados. Hélio libera um lote identificado após a prévia e a validação do ambiente.
