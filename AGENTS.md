# Escritório virtual OpenBot

## Mapa da documentação

Este repositório é o código do app (`index.html`, `src/`, `server/`) mais a documentação em `docs/`. `index.html` é o ponto de entrada da aplicação Vite — não é documentação; para entender o app, comece pelos documentos abaixo.

- `README.md`: como instalar, rodar e testar localmente.
- `relay/`: proxy restrito para o envio real de mensagem (issue #21), fora do processo principal do app — veja `docs/relay.md` para como configurar e usar.
- `docs/glossary.md`: termos do domínio (Sala de espera, Lounge, Tópico, etc.).
- `docs/escritorio.md`: especificação do estado implementado na `main` — cena, status real, demonstração, endereços e o que está em revisão ou pendente. É a referência principal do produto; leia antes de propor mudança de comportamento.
- `docs/adr/`: decisões de arquitetura consolidadas (ex.: derivação de fase, janela de status, mount do `openbot.db`, relay de mensagem). Consulte antes de revisitar uma decisão já tomada.
- `docs/decisoes.md`: índice único de decisões de produto/arquitetura, linkando ADR + issue + PR com um resumo de 2-3 linhas cada — comece por aqui para entender "por que decidimos X" sem abrir as três fontes separadas.
- `docs/design/`: referências visuais do Design, incluindo revisões aprovadas e capturas de tela.
- `docs/evidencias/<issue>/`: capturas e scripts de verificação registrados por issue, como prova de entrega.
- `docs/agents/`: skills consultadas pelos agentes da fábrica (veja abaixo).

## Agent skills

- Siga a fila privada e a revisão liberada conforme `docs/agents/issue-tracker.md`.
- Consulte os critérios para aplicar e retirar labels em `docs/agents/triage-labels.md`.
- Use os termos e referências reunidos em `docs/agents/domain.md`.
