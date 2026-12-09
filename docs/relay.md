# Relay de mensagem (issue #21)

O código fica em [`relay/`](../relay/) (`relay.mjs`, testes em `relay/tests/`). Este documento cobre como configurar e usar, nos dois cenários pedidos por Hélio. Para o desenho de segurança e a decisão de arquitetura, veja [ADR 0004](adr/0004-relay-de-mensagem.md).

## O que o relay faz

Expõe só duas ações, pela rede local, para o `status-server.mjs` (ou qualquer outro consumidor de servidor, nunca um navegador):

| Rota | O que faz |
|---|---|
| `POST /relay/messages` com `{"agentId": "...", "text": "..."}` | Envia uma mensagem real a um agente permitido. Responde `202` com `{"deliveryId": "...", "status": "queued"}`. |
| `GET /relay/deliveries/:agentId/:deliveryId` | Consulta o status de uma entrega. Responde `200` com `{"deliveryId", "status", "answer", "error"}`. |

Toda chamada exige o header `X-Relay-Secret` com o segredo do relay (não é o token do OpenBot). `agentId` fora da lista permitida é recusado com `403`, sem chegar a chamar o OpenBot. Desde a issue #62 (ver [ADR 0005](adr/0005-cadastro-dinamico-de-agentes.md)), essa lista pode vir do mesmo cadastro versionado (`RELAY_AGENTS_FILE`, relido a cada chamada, sem precisar reiniciar o relay) usado pelo `status-server.mjs`, em vez da variável estática `RELAY_ALLOWED_AGENT_IDS` (que continua funcionando como alternativa, exigindo reinício para mudar).

## Cenário (a): Escritório Virtual numa máquina diferente do OpenBot

Esse é o caso do `escritorio-dev`/produção publicados no Coolify: eles rodam numa máquina diferente da que roda o OpenBot (e, portanto, da que roda a API local de automação).

1. **No host do OpenBot** (a mesma máquina onde fica `~/.config/OpenBot/automation/`):
   - Instale as dependências e rode o relay (a implantação persistente via systemd é documentada separadamente pelo DevOps):
     ```sh
     cd relay
     cp .env.example .env
     ```
   - Edite `.env`:
     - `RELAY_HOST=0.0.0.0` (ou o IP da interface de rede local) — precisa ser alcançável pela outra máquina.
     - `RELAY_PORT=8090` (ou outra porta livre).
     - `RELAY_SHARED_SECRET_FILE=/caminho/para/um/arquivo/com/permissão/600`, com um segredo gerado por você (veja o comando sugerido no `.env.example`). Nunca comite esse arquivo.
     - `RELAY_OPENBOT_AUTOMATION_DIR` só precisa ser definido se os arquivos `{url,token}` não estiverem em `~/.config/OpenBot/automation` (padrão).
     - `RELAY_AGENTS_FILE=/caminho/para/config/agentes-cadastrados.json` — aponte para o mesmo cadastro versionado usado pelo `status-server.mjs` (preferido: habilitar um agente novo na UI do escritório já libera o relay, sem reiniciar). Alternativa estática, se preferir não usar o arquivo: `RELAY_ALLOWED_AGENT_IDS=agent-xxxx,agent-yyyy` (exige reiniciar o relay para mudar).
   - Garanta que a porta escolhida esteja liberada no firewall do host para a máquina/rede que vai consumir o relay.
   - Para rodar manualmente (fora de um serviço systemd já configurado pelo DevOps):
     ```sh
     node --env-file=.env relay.mjs
     ```

2. **No host/container do escritório virtual** (ex. variáveis de ambiente do `escritorio-dev` no Coolify):
   - Aponte para o relay pela rede local: `http://<ip-do-host-do-openbot>:8090`.
   - Guarde o mesmo segredo do passo anterior para enviar no header `X-Relay-Secret` em toda chamada.
   - Essas duas informações (URL do relay + segredo) ainda não têm uma variável própria no `status-server.mjs` — isso faz parte da integração de frontend desta issue seguinte, fora do escopo deste proxy.

3. **Verificação rápida** (de qualquer máquina com rede até o relay):
   ```sh
   curl -i -X POST "http://<ip-do-host-do-openbot>:8090/relay/messages" \
     -H "x-relay-secret: <o-segredo-do-passo-1>" \
     -H "content-type: application/json" \
     -d '{"agentId":"<um-dos-ids-permitidos>","text":"teste"}'
   ```
   Esperado: `202` com um `deliveryId`. Sem o header, ou com o segredo errado: `401`.

## Cenário (b): Escritório Virtual na mesma máquina que o OpenBot

Mais simples: como a API de automação já escuta em loopback na própria máquina, **não é obrigatório rodar o relay** — o `status-server.mjs` pode, nesse caso, falar direto com `http://127.0.0.1:32857` (ou o que estiver em `~/.config/OpenBot/automation/url`) usando o token de automação diretamente, sem o salto extra pelo relay.

Se preferir manter o mesmo caminho de código do cenário (a) (por exemplo, para não distinguir configuração entre ambientes), ainda é possível rodar o relay localmente:

- `RELAY_HOST=127.0.0.1` — não precisa expor na rede, já que o consumidor está na mesma máquina.
- Os demais passos (segredo, lista de agentes permitidos, diretório da automação) são os mesmos do cenário (a).
- O consumidor aponta para `http://127.0.0.1:<RELAY_PORT>` em vez do IP da LAN.

A diferença prática entre os dois cenários é só o valor de `RELAY_HOST` (e, no (b), a opção de nem rodar o relay) — o restante da configuração (segredo, lista de agentes, credenciais de automação) é idêntico.

## O que nunca aparece fora do relay

- O token de automação do OpenBot — só é lido pelo relay, nunca devolvido em resposta, log ou erro.
- O segredo do relay — comparado em tempo constante; nunca logado.
- Corpo ou cabeçalho bruto de uma resposta de erro do OpenBot — sempre traduzido para uma mensagem fixa (ver `relay/relay.mjs`).

## Testes

```sh
cd relay
npm test
```
