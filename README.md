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
