# Escritório virtual OpenBot

Prévia local da planta 3D da issue #2, sem conexão a status, uso ou conversas reais. Não possui autenticação; não publique nem exponha na rede.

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
