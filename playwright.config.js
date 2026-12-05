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
export default defineConfig({testDir:'./tests', timeout:120000, expect:{timeout:15000}, workers:1, webServer:{command:'npm run dev',url:'http://127.0.0.1:5173',reuseExistingServer:false},use:{baseURL:'http://127.0.0.1:5173',headless:true},projects:[
  {name:'default', grepInvert:/@realtime/},
  {name:'realtime', grep:/@realtime/, retries:2, timeout:90000},
]});
