# escritorio-relay

Proxy restrito entre o `status-server.mjs` (do app `escritorio-virtual-openbot`) e a API local de automação do OpenBot, usado para o envio real de mensagem (issue #21). Veja `docs/relay.md` na raiz do repositório para os dois cenários de uso (mesmo computador do OpenBot / computador diferente) e o desenho de segurança completo.

## Por que existe

A API local de automação do OpenBot só escuta em `127.0.0.1`, no host onde o OpenBot roda. Quando o escritório virtual roda em outra máquina (ou em outro container, como no Coolify), ele nunca alcança esse loopback diretamente. Este relay roda **no mesmo host do OpenBot** e expõe, pela rede local, só duas ações restritas — nunca a API do OpenBot inteira.

## Rodando localmente

```sh
cd relay
cp .env.example .env   # edite com os valores reais
node --env-file=.env relay.mjs
```

Ou defina as variáveis diretamente no ambiente (veja `.env.example` para a lista e o significado de cada uma).

## Testes

```sh
cd relay
npm test
```

Sem dependências de terceiros — usa só `node --test` e módulos nativos do Node.
