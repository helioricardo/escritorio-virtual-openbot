import { defineConfig } from '@playwright/test';
// Testes com a tag @realtime dependem da animação real de caminhada
// (requestAnimationFrame + distância/velocidade), não de um valor mockável:
// sob contenção de CPU, o passo de frame é limitado e a caminhada demora mais
// em tempo real. Isolados num projeto próprio, com retry, fora da suíte
// padrão que roda a cada PR (issue #44).
//
// workers:1 — a cena é WebGL/Three.js (renderização por software em CI
// headless); duas abas rodando em paralelo disputam a mesma CPU e isso por
// si só já atrasa cliques/animações o bastante para estourar timeout,
// independente de qualquer asserção. Serializar custa mais tempo de parede,
// mas remove essa fonte de instabilidade (issue #44).
//
// PORT/STATUS_PORT (issue #71): configuráveis por env, com o mesmo default
// de sempre (5173/8787) quando ninguém os define — não muda nada pra quem
// já roda a suíte hoje. O problema que motivou a issue não era workers>1
// dentro de uma mesma chamada (todos os workers de uma chamada compartilham
// o único webServer que o Playwright já sobe, na mesma porta); era duas
// CHAMADAS separadas de `playwright test` — cada agente com sua própria
// cópia de trabalho — tentando subir seu próprio `npm run dev` na mesma
// porta fixa ao mesmo tempo. Exportando PORT/STATUS_PORT antes do comando,
// cada cópia isolada escolhe portas diferentes.
// backend (issue #73): specs sem page.goto (sem cena 3D) não disputam
// GPU/CPU de renderização, então não precisam da trava workers:1 — podem
// paralelizar livremente. Hoje só tests/status-server.spec.js se qualifica;
// qualquer novo spec de API/relay sem page.goto entra na lista `testMatch`
// abaixo e sai da lista `testIgnore` do projeto default/realtime.
const BACKEND_SPECS = ['**/status-server.spec.js'];

const PORT = Number(process.env.PORT || 5173);
const STATUS_PORT = Number(process.env.STATUS_PORT || 8787);
const baseURL = `http://127.0.0.1:${PORT}`;
export default defineConfig({testDir:'./tests', timeout:120000, expect:{timeout:15000}, workers:1, webServer:{command:'npm run dev',url:baseURL,reuseExistingServer:false,env:{PORT:String(PORT),STATUS_PORT:String(STATUS_PORT)}},use:{baseURL,headless:true},projects:[
  {name:'backend', testMatch:BACKEND_SPECS, fullyParallel:true},
  {name:'default', grepInvert:/@realtime/, testIgnore:BACKEND_SPECS},
  {name:'realtime', grep:/@realtime/, retries:2, timeout:90000, testIgnore:BACKEND_SPECS},
]});
