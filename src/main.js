import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import quadroSavanaUrl from './assets/quadro-savana.png';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { generatePalette } from '../shared/agent-palette.mjs';
import agentRegistryFile from '../config/agentes-cadastrados.json';
// Issue #62: config/agentes-cadastrados.json é a fonte única de todos os
// agentes da cena. Todos seguem o mesmo caminho (addAgent(), mais abaixo):
// o id interno é sempre o id do OpenBot, a mesa vem de profile.deskIndex
// (índice entre as mesas da sala) e o resto do perfil (role, items, p)
// também vem do cadastro. Documentação: docs/agentes-cadastrados.md.
const agentRegistryData = Array.isArray(agentRegistryFile) ? agentRegistryFile : agentRegistryFile.agents || [];
// Dono de cada mesa, por "sala:deskIndex" — desk() lê os itens dele.
const DESK_OWNER = new Map(agentRegistryData
  .filter((e) => typeof e.profile?.deskIndex === 'number')
  .map((e) => [`${e.room}:${e.profile.deskIndex}`, e.profile]));
// Cena voxel do escritório completo (issue #16), portada da prévia aprovada (r3).
// Pessoas, status e atividades aqui ainda são DADOS DE EXEMPLO: a leitura real
// do ovo-bridge entra na issue #17, substituindo só a origem dos dados, não a cena.

const Q = new URLSearchParams(location.search);
// Issue #67 (revisão de Hélio): fora de ?demo=1, os agentes nascem ocultos —
// só a posição real (1ª resposta de /api/status, com sucesso ou falha) os
// revela. O prédio em si nunca depende disso. A interface de GUI (rodapé,
// painel do escritório, controles de câmera) também fica escondida até lá
// (.ui-pending no <body>, ver style.css): sem isso, o rodapé mostrava os
// cards com os dados de exemplo (ex. "QA"/"Financeiro" aguardando) antes do
// dado real chegar — achado de Hélio no candidato anterior.
let agentsRevealed = Q.get('demo') === '1';
if (!agentsRevealed) document.body.classList.add('ui-pending');
const mobile = matchMedia('(max-width:760px)').matches;
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
stage.append(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#dce5eb');

// ---------- utilitários ----------
const V = (x, z, y = 0) => new THREE.Vector3(x, y, z);
const mats = {};
const mat = (c) => (mats[c] ??= new THREE.MeshStandardMaterial({ color: c, roughness: 0.86 }));
const geo = new THREE.BoxGeometry(1, 1, 1);
const clickables = [];
function B(parent, [w, h, d], [x, y, z], color, shadow = true) {
  const m = new THREE.Mesh(geo, typeof color === 'string' ? mat(color) : color);
  m.scale.set(w, h, d); m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  parent.add(m); return m;
}
function cyl(parent, r, h, [x, y, z], color, seg = 20) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat(color));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  parent.add(m); return m;
}
function group(parent, x, z, r = 0) { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = r; parent.add(g); return g; }
let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// Ponto local (lx, lz) de um objeto em (x, z) girado r → mundo.
function W(x, z, r, lx, lz) { return V(x + lx * Math.cos(r) + lz * Math.sin(r), z - lx * Math.sin(r) + lz * Math.cos(r)); }
const faceTo = (x, z, tx, tz) => Math.atan2(-(tx - x), -(tz - z));
const glass = new THREE.MeshStandardMaterial({ color: '#cfeaf2', transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false });

// ---------- luz ----------
scene.add(new THREE.HemisphereLight('#ffffff', '#8a7a66', 1.65));
const sun = new THREE.DirectionalLight('#fff3df', 2.2);
sun.position.set(14, 24, 12); sun.target.position.set(0, 0, -2);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 22, bottom: -22, near: 1, far: 70 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025;
scene.add(sun, sun.target);
const fill = new THREE.DirectionalLight('#cfe0ff', 0.5); fill.position.set(-14, 10, -6); scene.add(fill);

// ---------- planta (unidades de cena; x = leste, z = sul) ----------
const X0 = -17, X1 = 17, Z0 = -11, Z1 = 6.5, CORR = -3.5;
const ROOMS = {
  helio:  { name: 'Sala do Hélio', x: [-17, -6],  z: [-11, -4.5], c: '#e08a2c', door: -11.5, aisle: -5.3, note: 'mesa do Hélio · 5 lugares + 3 em pé' },
  bot:    { name: 'Sala do Bot',   x: [-6, 1],    z: [-11, -4.5], c: '#7b5ea7', door: -2.5,  aisle: -5.3, note: '1 mesa' },
  lounge: { name: 'Lounge',        x: [1, 17],    z: [-11, -4.5], c: '#b8453a', door: 6,     aisle: -5.3, note: '12 lugares + 3 em pé' },
  tech:   { name: 'Tech Team',     x: [-17, -6.5], z: [-2.5, 6.5], c: '#1f9e94', door: -9,    aisle: -1.6, note: '5 mesas' },
  areas:  { name: 'Áreas',         x: [-5, 3.5],  z: [-2.5, 6.5], c: '#3f7fbf', door: -0.75, aisle: -1.6, note: '6 mesas' },
  cowork: { name: 'Coworking',     x: [5, 17],    z: [-2.5, 6.5], c: '#c25a7c', door: 11,    aisle: -1.6, note: '10 mesas' },
};

// Terreno, laje e árvores externas.
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), mat('#c3cfbd'));
ground.rotation.x = -Math.PI / 2; ground.position.y = -0.4; ground.receiveShadow = true; scene.add(ground);
B(scene, [34.8, 0.4, 18.3], [0, -0.2, (Z0 + Z1) / 2], '#8f969d');
function tree(x, z, k = 1) {
  const t = group(scene, x, z); t.scale.setScalar(k);
  B(t, [0.35, 1.2, 0.35], [0, 0.2, 0], '#7a5a3c');
  [[0, 1.3, 0, 1.3, '#5f9a58'], [0.35, 1.9, 0.1, 0.9, '#6fae63'], [-0.3, 1.8, -0.2, 0.9, '#4f8a4d'], [0, 2.4, 0, 0.7, '#7cba6c']].forEach(([a, b, c, s, col]) => B(t, [s, s, s], [a, b, c], col));
}
[[-19.5, -9], [-20, -1], [-19.2, 5], [-12, 9.2], [-3, 9.6], [8, 9.3], [15, 9.4], [19.6, 3], [19.8, -6], [-6, -13.4], [7, -13.6], [14, -13.2]].forEach(([x, z], i) => tree(x, z, 0.9 + (i % 3) * 0.15));

// Pisos.
function floor(x0, x1, z0, z1, kind, tones) {
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (kind === 'wood') {
    const n = Math.round(d / 0.5);
    for (let i = 0; i < n; i++) B(scene, [w, 0.06, d / n - 0.02], [cx, 0.03, z0 + (i + 0.5) * d / n], tones[i % tones.length], false);
    B(scene, [w, 0.03, d], [cx, 0.015, cz], '#6f5640', false);
  } else if (kind === 'carpet') {
    const nx = Math.round(w), nz = Math.round(d), tw = w / nx, td = d / nz;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) B(scene, [tw - 0.02, 0.05, td - 0.02], [x0 + (i + 0.5) * tw, 0.025, z0 + (j + 0.5) * td], tones[(i + j) % 2], false);
    B(scene, [w, 0.03, d], [cx, 0.015, cz], '#59616b', false);
  } else {
    B(scene, [w, 0.05, d], [cx, 0.025, cz], '#dcdfe2', false);
  }
}
floor(-17, -6, -11, -4.5, 'wood', ['#c99d6b', '#c39566', '#cfa574']);
floor(-6, 1, -11, -4.5, 'wood', ['#a07a54', '#98714c', '#a8825b']);
floor(1, 17, -11, -4.5, 'wood', ['#e0c49a', '#d9bc90', '#e5cba3']);
floor(-17, -6.5, -2.5, 6.5, 'wood', ['#d8b88a', '#d0ae7f', '#dcc095']);
floor(-5, 3.5, -2.5, 6.5, 'carpet', ['#a9b8c6', '#a1b0bf']);
floor(5, 17, -2.5, 6.5, 'carpet', ['#cdbca6', '#c6b49e']);
floor(-17, 17, -4.5, -2.5, 'concrete');
floor(-6.5, -5, -2.5, 6.5, 'concrete');
floor(3.5, 5, -2.5, 6.5, 'concrete');
// Faixa de circulação no corredor (pontilhado de piso).
for (let x = -16.4; x < 16.6; x += 1.2) B(scene, [0.6, 0.012, 0.08], [x, 0.056, CORR], '#b9bfc6', false);
for (const cx of [-5.75, 4.25]) for (let z = -1.9; z < 6.2; z += 1.2) B(scene, [0.08, 0.012, 0.6], [cx, 0.056, z], '#b9bfc6', false);

// Letreiros no piso.
function decal(text, x, z, w = 3.6, color = 'rgba(38,42,49,.5)') {
  const h = w * 0.18;
  const tex = canvasTex(1024, 184, (g, cw, ch) => {
    g.fillStyle = color; g.font = '900 118px "Nunito","Inter","DejaVu Sans",sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if ('letterSpacing' in g) g.letterSpacing = '10px';
    g.fillText(text, cw / 2, ch / 2 + 6, cw - 20);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.9 }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, 0.075, z); m.receiveShadow = true; scene.add(m);
  return m;
}
// Letreiros de sala clicáveis: o clique enquadra a sala. A área de toque é maior que o texto (mín. 44 px no celular).
const roomLabels = [];
[['helio', 'SALA DO HÉLIO', -11.5, -5.0, 4.2], ['bot', 'SALA DO BOT', -2.5, -5.0, 3.6], ['lounge', 'LOUNGE', 9.5, -5.15, 3.2],
 ['tech', 'TECH TEAM', -11.8, 5.9, 3.8], ['areas', 'ÁREAS', -0.75, 5.9, 2.8], ['cowork', 'COWORKING', 11, 5.9, 3.8]].forEach(([room, t, x, z, w]) => {
  decal(t, x, z, w);
  const hitBox = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.1), new THREE.MeshBasicMaterial({ visible: false }));
  hitBox.rotation.x = -Math.PI / 2; hitBox.position.set(x, 0.08, z); hitBox.userData.room = room; scene.add(hitBox); roomLabels.push(hitBox);
});

// ---------- paredes externas (somem quando ficam entre a câmera e as salas) ----------
const walls = { N: new THREE.Group(), S: new THREE.Group(), E: new THREE.Group(), W: new THREE.Group() };
Object.values(walls).forEach((g) => scene.add(g));
const WH = 2.7, wallC = '#d3d8de', capC = '#f1f2f4';
B(walls.N, [34.4, WH, 0.2], [0, WH / 2, Z0 - 0.1], wallC); B(walls.N, [34.4, 0.06, 0.26], [0, WH + 0.03, Z0 - 0.1], capC);
B(walls.S, [34.4, WH, 0.2], [0, WH / 2, Z1 + 0.1], wallC); B(walls.S, [34.4, 0.06, 0.26], [0, WH + 0.03, Z1 + 0.1], capC);
B(walls.W, [0.2, WH, 17.9], [X0 - 0.1, WH / 2, (Z0 + Z1) / 2], '#c7cdd4'); B(walls.W, [0.26, 0.06, 17.9], [X0 - 0.1, WH + 0.03, (Z0 + Z1) / 2], capC);
B(walls.E, [0.2, WH, 17.9], [X1 + 0.1, WH / 2, (Z0 + Z1) / 2], '#c7cdd4'); B(walls.E, [0.26, 0.06, 17.9], [X1 + 0.1, WH + 0.03, (Z0 + Z1) / 2], capC);
// Janelas nas paredes externas (faixa de vidro).
for (let x = -15; x <= 15; x += 3.4) { if (x > -7 && x < 1) continue; B(walls.N, [2.2, 1.1, 0.06], [x, 1.75, Z0 + 0.01], '#9cc7dc', false); }
for (let z = -1; z <= 5; z += 3) B(walls.W, [0.06, 1.1, 2], [X0 + 0.01, 1.75, z], '#9cc7dc', false);

// ---------- divisórias internas ----------
function part(len, cx, cz, rot, kind) {
  const g = group(scene, cx, cz, rot);
  if (kind === 'low') {
    B(g, [len, 0.5, 0.12], [0, 0.25, 0], '#ece6db');
    const gl = B(g, [len, 0.62, 0.03], [0, 0.82, 0], glass, false); gl.receiveShadow = false;
    B(g, [len, 0.05, 0.14], [0, 1.15, 0], '#a1a9b2');
    for (const e of [-1, 1]) B(g, [0.08, 1.17, 0.15], [e * (len / 2 - 0.04), 0.585, 0], '#a1a9b2');
  } else {
    B(g, [len, 0.1, 0.14], [0, 0.05, 0], '#8e97a1');
    const gl = B(g, [len, 2.4, 0.03], [0, 1.3, 0], glass, false); gl.receiveShadow = false;
    B(g, [len, 0.08, 0.14], [0, 2.54, 0], '#8e97a1');
    const n = Math.max(1, Math.round(len / 1.8));
    for (let i = 0; i <= n; i++) B(g, [0.06, 2.5, 0.1], [-len / 2 + (i * len) / n, 1.25, 0], '#8e97a1');
  }
}
function seg(axis, at, a0, a1, gaps, kind) {
  let cur = a0;
  for (const [g0, g1] of [...gaps, [a1, a1]]) {
    if (g0 > cur + 0.01) {
      const len = g0 - cur, mid = (cur + g0) / 2;
      if (axis === 'h') part(len, mid, at, 0, kind); else part(len, at, mid, Math.PI / 2, kind);
    }
    cur = g1;
  }
}
seg('h', -4.5, -17, -6, [[-12.25, -10.75]], 'tall');
seg('h', -4.5, -6, 1, [[-3.25, -1.75]], 'tall');
seg('v', -6, -11, -4.5, [], 'tall');
seg('v', 1, -11, -4.5, [], 'tall');
seg('h', -2.5, -17, -6.5, [[-9.75, -8.25]], 'low');
seg('h', -2.5, -5, 3.5, [[-1.5, 0]], 'low');
seg('h', -2.5, 5, 17, [[10.25, 11.75]], 'low');
for (const x of [-6.5, -5, 3.5, 5]) seg('v', x, -2.5, 6.5, [], 'low');
// Lounge aberto para o corredor: floreiras baixas marcam o limite.
for (const x of [2.4, 3.9, 12.6, 14.1, 15.6]) { B(scene, [1.2, 0.4, 0.4], [x, 0.2, -4.75], '#e8e3d9'); B(scene, [1.1, 0.2, 0.3], [x, 0.5, -4.75], '#5fa35a'); B(scene, [0.3, 0.2, 0.3], [x - 0.3, 0.68, -4.75], '#6fae63'); }

// ---------- mobília ----------
// Obstáculos que ninguém pode atravessar ao andar (conferidos em __office.checkRoutes(), issue #93).
const obstacles = [];
function plant(x, z, k = 1, pot = '#e8e3d9') {
  obstacles.push({ kind: 'planta', x0: x - 0.3 * k, x1: x + 0.3 * k, z0: z - 0.3 * k, z1: z + 0.3 * k });
  const p = group(scene, x, z); p.scale.setScalar(k);
  B(p, [0.38, 0.36, 0.38], [0, 0.18, 0], pot); B(p, [0.42, 0.06, 0.42], [0, 0.37, 0], '#d4cdbf'); B(p, [0.32, 0.02, 0.32], [0, 0.4, 0], '#5a4330', false);
  [[0, 0.58, 0, 0.36, '#4f8f4f'], [0.15, 0.78, 0.06, 0.26, '#5fa35a'], [-0.13, 0.82, -0.07, 0.26, '#3f7a43'], [0.02, 1.02, 0.02, 0.22, '#6bb865'], [-0.06, 0.7, 0.16, 0.2, '#5fa35a'], [0.1, 0.95, -0.13, 0.18, '#4f8f4f']]
    .forEach(([lx, ly, lz, s, c]) => B(p, [s, s, s], [lx, ly, lz], c));
}
function bookshelf(x, z, r = 0) {
  const s = group(scene, x, z, r); const wood = '#a87b4f';
  B(s, [0.05, 2.0, 0.42], [-0.875, 1.0, 0], wood); B(s, [0.05, 2.0, 0.42], [0.875, 1.0, 0], wood);
  B(s, [1.8, 0.05, 0.42], [0, 1.975, 0], wood); B(s, [1.8, 0.08, 0.42], [0, 0.04, 0], wood);
  B(s, [1.75, 2.0, 0.03], [0, 1.0, -0.195], '#8c6440');
  const pal = ['#2f4d7a', '#b34a3c', '#e2d3b5', '#2b2f36', '#4f7a5a', '#c99a3e', '#6b4f8a', '#d7dde4'];
  [0.08, 0.56, 1.04, 1.52].forEach((y0, lv) => {
    if (lv) B(s, [1.75, 0.04, 0.4], [0, y0 - 0.02, 0], wood);
    let bx = -0.82;
    while (bx < 0.78) {
      if (rnd() < 0.12) { bx += 0.12; continue; }
      const binder = rnd() < 0.3, w = binder ? 0.1 : 0.05 + rnd() * 0.05, h = binder ? 0.38 : 0.26 + rnd() * 0.12;
      if (bx + w > 0.82) break;
      B(s, [w - 0.008, h, 0.3], [bx + w / 2, y0 + h / 2, 0.02], pal[Math.floor(rnd() * pal.length)]);
      if (binder) B(s, [w * 0.6, 0.06, 0.01], [bx + w / 2, y0 + h * 0.7, 0.175], '#f3efe6', false);
      bx += w;
    }
  });
}
function cabinet(x, z, r = 0) {
  const c = group(scene, x, z, r);
  B(c, [0.6, 1.1, 0.5], [0, 0.55, 0], '#8d96a3');
  [0.32, 0.62, 0.92].forEach((y) => { B(c, [0.5, 0.012, 0.012], [0, y + 0.12, 0.256], '#6f7884', false); B(c, [0.14, 0.03, 0.02], [0, y, 0.26], '#d6dbe1', false); });
}
function rug(x, z, w, d, c, border) { B(scene, [w, 0.02, d], [x, 0.07, z], border, false); B(scene, [w - 0.2, 0.022, d - 0.2], [x, 0.072, z], c, false); }

// Monitor com animação genérica: só barras abstratas (nenhum dado real ou inventado).
const screens = [];
const screenOff = new THREE.MeshStandardMaterial({ color: '#111418', roughness: 0.35 });
function screenMaterial(phase) {
  const c = document.createElement('canvas'); c.width = 160; c.height = 96;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = { g: c.getContext('2d'), tex, phase, on: new THREE.MeshBasicMaterial({ map: tex }), live: false };
  screens.push(s); return s;
}
function drawScreen(s, t) {
  const { g } = s; t += s.phase;
  g.fillStyle = '#0e2330'; g.fillRect(0, 0, 160, 96);
  g.fillStyle = '#1e4f66'; g.fillRect(0, 0, 160, 10);
  g.fillStyle = '#163b4d'; g.fillRect(0, 10, 30, 86);
  for (let i = 0; i < 5; i++) { const w = 30 + (Math.sin(t * 1.4 + i * 1.7) * 0.5 + 0.5) * 80; g.fillStyle = ['#57c7c2', '#8fdde0', '#3b8fa6'][i % 3]; g.fillRect(38, 18 + i * 13, w, 6); }
  if (Math.floor(t * 2) % 2) { g.fillStyle = '#e8fbff'; g.fillRect(38 + ((t * 30) % 90), 84, 6, 6); }
  g.fillStyle = '#2a6b80'; g.fillRect(38, 86, 110, 4); g.fillStyle = '#7fe0d0'; g.fillRect(38, 86, (t * 18) % 110, 4);
  s.tex.needsUpdate = true;
}
function chair(parent, x, z, r = 0, color = '#2f3439') {
  const c = group(parent, x, z, r);
  B(c, [0.5, 0.08, 0.48], [0, 0.44, 0.02], color); B(c, [0.48, 0.56, 0.07], [0, 0.83, 0.3], color);
  B(c, [0.06, 0.16, 0.05], [0, 0.55, 0.28], '#4a4f56');
  for (const sx of [-1, 1]) { B(c, [0.05, 0.04, 0.3], [sx * 0.31, 0.65, 0.08], '#3f444b'); B(c, [0.04, 0.18, 0.04], [sx * 0.31, 0.54, 0.12], '#4a4f56'); }
  cyl(c, 0.035, 0.32, [0, 0.24, 0.02], '#5a6068', 10);
  B(c, [0.62, 0.04, 0.07], [0, 0.07, 0.02], '#3b4047'); B(c, [0.07, 0.04, 0.62], [0, 0.07, 0.02], '#3b4047');
  [[0.3, 0], [-0.3, 0], [0, 0.32], [0, -0.28]].forEach(([wx, wz]) => B(c, [0.07, 0.06, 0.07], [wx, 0.03, wz], '#1f2226'));
  return c;
}
// Mesa: tampo, pés, gabinete, monitor, teclado, mouse, objetos e cadeira. Pessoa senta em local (0, 0.62) olhando para -z.
const desks = [];
// Mesa de um agente: profile.deskIndex é o índice entre as mesas da sala, na
// ordem em que são construídas abaixo (o servidor grava esse índice na hora
// do cadastro: a primeira mesa livre da sala).
function deskAt(room, index) { return desks.filter((d) => d.room === room)[index]; }
// Regras de rota: desvio que o agente faz ao sair da mesa até o corredor,
// sempre pela sala da mesa (não é característica do agente). Cada regra já
// cobre sozinha, pela posição de saída (exit.z), as mesas que não precisam de
// desvio — por isso não há exceção por mesa aqui.
const VIA_RULES = {
  bot: (e) => [[-5.2, e.z]],
  tech: (e) => (e.z > 1.2 ? [[-14.7, e.z]] : []),
  areas: (e) => (e.z > 1.2 ? [[2.4, e.z]] : []),
  cowork: (e) => (e.z > 1.2 ? [[14.4, e.z]] : []),
};
// Mesa sem dono no cadastro não tem itens, mas segue a mesma regra de rota da sala.
function deskSetup(room) {
  const owner = DESK_OWNER.get(`${room}:${desks.filter((D) => D.room === room).length}`);
  return { items: owner?.items || [], via: VIA_RULES[room] || null };
}
function desk(room, x, z, r, opts = {}) {
  opts = { ...opts, ...deskSetup(room) };
  const d = group(scene, x, z, r), wide = opts.wide ? 1.9 : 1.3;
  B(d, [wide, 0.05, 0.72], [0, 0.725, 0], opts.top || '#e1c597');
  for (const sx of [-1, 1]) { for (const sz of [-1, 1]) B(d, [0.05, 0.7, 0.05], [sx * (wide / 2 - 0.05), 0.35, sz * 0.31], '#454b53'); B(d, [0.05, 0.05, 0.62], [sx * (wide / 2 - 0.05), 0.12, 0], '#454b53'); }
  B(d, [0.2, 0.42, 0.44], [wide / 2 - 0.2, 0.21, -0.08], '#2f343b'); B(d, [0.04, 0.02, 0.01], [wide / 2 - 0.2, 0.36, 0.145], '#7fe0d0', false);
  B(d, [0.24, 0.02, 0.16], [0, 0.76, -0.2], '#2a2e34'); B(d, [0.05, 0.16, 0.04], [0, 0.85, -0.24], '#2a2e34');
  B(d, [0.66, 0.4, 0.04], [0, 1.06, -0.22], '#1f2328');
  const s = screenMaterial(rnd() * 10);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.34), screenOff); screen.position.set(0, 1.06, -0.199); d.add(screen);
  B(d, [0.44, 0.02, 0.14], [0, 0.76, 0.24], '#3a3f46'); B(d, [0.4, 0.006, 0.1], [0, 0.773, 0.24], '#5a6069', false); B(d, [0.06, 0.025, 0.1], [0.33, 0.762, 0.26], '#3a3f46');
  const ex = wide / 2 - 0.2;
  (opts.items || []).forEach((it) => {
    if (it === 'mug') cyl(d, 0.045, 0.1, [-ex, 0.8, 0.12], opts.mug || '#e9e4da', 12);
    if (it === 'books') ['#2f4d7a', '#b34a3c', '#e2d3b5'].forEach((c, i) => B(d, [0.24 - i * 0.02, 0.045, 0.17], [-ex, 0.775 + i * 0.047, -0.15], c));
    if (it === 'plant') { B(d, [0.12, 0.12, 0.12], [ex + 0.05, 0.81, -0.2], '#e8e3d9'); B(d, [0.15, 0.15, 0.15], [ex + 0.05, 0.94, -0.2], '#5fa35a'); }
    if (it === 'papers') { const p = B(d, [0.22, 0.012, 0.3], [-ex + 0.07, 0.756, 0.1], '#f4f1ea', false); p.rotation.y = 0.25; }
    if (it === 'lamp') { B(d, [0.12, 0.02, 0.12], [-ex - 0.07, 0.76, -0.22], '#33383f'); B(d, [0.025, 0.32, 0.025], [-ex - 0.07, 0.92, -0.22], '#33383f'); B(d, [0.16, 0.07, 0.1], [-ex - 0.02, 1.08, -0.2], '#e0b84f'); }
  });
  const ch = chair(d, 0, 0.5, 0, opts.chair);
  const D = { room, d, s, screen, ch, seat: { room, pos: W(x, z, r, 0, 0.62), rotY: r, exit: W(x, z, r, 0, 1.32), via: opts.via ? opts.via(W(x, z, r, 0, 1.32)) : [] } };
  D.seat.desk = D; desks.push(D); return D;
}
// Estado visual da mesa: 'on' (trabalhando), 'away' (dono fora: cadeira afastada), 'free' (vaga livre: cadeira encostada).
function setDesk(D, state) {
  D.s.live = state === 'on';
  D.screen.material = D.s.live ? D.s.on : screenOff;
  D.ch.position.z = state === 'free' ? 0.5 : state === 'away' ? 0.95 : 0.62;
  D.ch.rotation.y = state === 'away' ? 0.5 : 0;
}
// Sofá de n lugares, frente para -z local. Devolve os assentos.
function sofa(room, x, z, r, n, color, back, pillow, via) {
  const g = group(scene, x, z, r), w = n * 0.72 + 0.36;
  B(g, [w, 0.22, 0.86], [0, 0.17, 0], back);
  for (let i = 0; i < n; i++) B(g, [0.7, 0.15, 0.62], [-(n - 1) * 0.36 + i * 0.72, 0.355, -0.06], color);
  B(g, [w, 0.62, 0.22], [0, 0.59, 0.32], back);
  for (let i = 0; i < n; i++) B(g, [0.66, 0.34, 0.12], [-(n - 1) * 0.36 + i * 0.72, 0.62, 0.17], color);
  for (const e of [-1, 1]) B(g, [0.18, 0.52, 0.86], [e * (w / 2 - 0.09), 0.36, 0], back);
  for (const [fx, fz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B(g, [0.07, 0.06, 0.07], [fx * (w / 2 - 0.1), 0.03, fz * 0.36], '#2a2622');
  if (pillow && n > 1) { const p = B(g, [0.3, 0.28, 0.1], [w / 2 - 0.42, 0.6, 0.08], pillow); p.rotation.z = 0.25; }
  const seats = [];
  for (let i = 0; i < n; i++) {
    const lx = -(n - 1) * 0.36 + i * 0.72, exit = W(x, z, r, lx, -0.8);
    seats.push({ room, pos: W(x, z, r, lx, 0.05), rotY: r, exit, via: via ? via(exit) : [], occupant: null });
  }
  return seats;
}
function coffeeTable(x, z, w, d, top = '#8a5f3b') {
  B(scene, [w, 0.06, d], [x, 0.42, z], top);
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B(scene, [0.05, 0.4, 0.05], [x + a * (w / 2 - 0.08), 0.2, z + b * (d / 2 - 0.08)], '#2f2a26');
}
function roundTable(x, z, rad, h = 0.45, top = '#f3f1ec') { cyl(scene, rad, 0.05, [x, h, z], top, 24); cyl(scene, 0.05, h, [x, h / 2, z], '#3a3f46', 10); cyl(scene, rad * 0.5, 0.03, [x, 0.02, z], '#3a3f46', 16); }
function floorLamp(x, z) { cyl(scene, 0.16, 0.03, [x, 0.02, z], '#2a2e34', 14); cyl(scene, 0.02, 1.5, [x, 0.77, z], '#2a2e34', 8); const l = cyl(scene, 0.2, 0.26, [x, 1.6, z], '#f3ead7', 16); l.castShadow = false; }
function pouf(x, z, c) { B(scene, [0.55, 0.38, 0.55], [x, 0.19, z], c); B(scene, [0.5, 0.04, 0.5], [x, 0.4, z], c); }
function poster(g, x, y, z, r, lines, bg = '#c8372d') {
  const p = group(g, x, z, r); p.position.y = y;
  const tex = canvasTex(400, 260, (c, w, h) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = '900 46px "Nunito","DejaVu Sans",sans-serif'; c.textAlign = 'center';
    lines.forEach((t, i) => c.fillText(t, w / 2, h / 2 - (lines.length - 1) * 28 + i * 56 + 16));
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.04), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
  p.add(m);
}

// ---------- 1) Sala do Hélio (sala de espera): sofá em L, poltronas, mesa de centro ----------
for (let x = -16.7; x <= -6.4; x += 0.2) B(walls.N, [0.12, 2.45, 0.06], [x, 1.3, Z0 + 0.04], '#9a6b43');
// Quadro único (savana com o Kilimanjaro) na parede oeste, atrás da mesa do Hélio.
{
  const q = group(walls.W, X0 + 0.02, -7.7, Math.PI / 2); q.position.y = 1.75;
  B(q, [2.6, 1.78, 0.06], [0, 0, 0.03], '#6b4a32');
  B(q, [2.48, 1.66, 0.02], [0, 0, 0.065], '#efe6d2', false);
  const tex = new THREE.TextureLoader().load(quadroSavanaUrl); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const art = new THREE.Mesh(new THREE.PlaneGeometry(2.28, 1.52), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 }));
  art.position.z = 0.078; q.add(art);
}
rug(-11.6, -7.9, 6.2, 3.8, '#ecebe6', '#d6d4cd');
// Posto de trabalho do Hélio (no lugar do sofá de 2 lugares): mesa, cadeira e laptop. Ele senta de costas para o quadro, olhando a sala.
{
  const hd = group(scene, -15.45, -7.7, -Math.PI / 2);
  B(hd, [1.7, 0.06, 0.8], [0, 0.75, 0], '#6b4a32');
  for (const sx of [-1, 1]) { B(hd, [0.06, 0.72, 0.7], [sx * 0.8, 0.36, 0], '#4a3424'); }
  B(hd, [1.5, 0.42, 0.03], [0, 0.5, -0.3], '#5a3e2b');
  // laptop aberto, tela virada para a cadeira (sem conteúdo: só um brilho neutro)
  B(hd, [0.5, 0.02, 0.34], [0, 0.79, 0.08], '#b9bfc6');
  B(hd, [0.44, 0.006, 0.2], [0, 0.802, 0.06], '#8d949b', false);
  const lid = new THREE.Group(); lid.position.set(0, 0.8, -0.09); lid.rotation.x = -0.28; hd.add(lid);
  B(lid, [0.5, 0.32, 0.02], [0, 0.16, 0], '#b9bfc6');
  const ls = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.27), new THREE.MeshBasicMaterial({ color: '#2b4a5c' })); ls.position.set(0, 0.165, 0.011); lid.add(ls);
  cyl(hd, 0.045, 0.1, [-0.55, 0.83, 0.12], '#e9e4da', 12);
  { const p = B(hd, [0.22, 0.012, 0.3], [0.5, 0.786, 0.05], '#f4f1ea', false); p.rotation.y = -0.2; }
  B(hd, [0.12, 0.12, 0.12], [0.68, 0.84, -0.22], '#e8e3d9'); B(hd, [0.16, 0.16, 0.16], [0.68, 0.98, -0.22], '#5fa35a');
  chair(hd, 0, 0.62, 0, '#2e2a27');
}
const waitSeats = [
  ...sofa('helio', -11.7, -10.15, Math.PI, 3, '#3b3e44', '#2e3136', '#6d7a8a', (e) => [[-9.4, e.z]]),
  ...sofa('helio', -8.3, -8.75, Math.PI / 2, 1, '#43474e', '#33363c'),
  ...sofa('helio', -8.3, -7.15, Math.PI / 2, 1, '#43474e', '#33363c'),
];
coffeeTable(-11.6, -7.9, 1.6, 0.85);
// Fila em pé (issue #38): quando os 5 lugares lotam, os próximos esperam em pé
// junto à parede da porta, de frente para a mesa do Hélio; o 1º da fila é o
// mais perto da mesa.
function standSpot(room, x, z, tx, tz) { const pos = V(x, z); return { room, pos, rotY: faceTo(x, z, tx, tz), exit: pos.clone(), via: [], occupant: null, standing: true }; }
const helioStands = [-13.6, -12.7, -11.8].map((x) => standSpot('helio', x, -5.95, -15.45, -7.7));
B(scene, [0.3, 0.02, 0.2], [-11.9, 0.46, -7.95], '#7fbf8f', false); cyl(scene, 0.06, 0.12, [-11.2, 0.51, -7.85], '#e8e3d9', 10); B(scene, [0.12, 0.12, 0.12], [-11.2, 0.63, -7.85], '#5fa35a');
floorLamp(-16.3, -10.3); plant(-7.0, -10.3, 1.3); plant(-16.3, -5.4, 0.9, '#c9744f');
B(scene, [1.6, 0.55, 0.42], [-7.2, 0.28, -5.6], '#6b4f3a'); B(scene, [1.6, 0.04, 0.44], [-7.2, 0.57, -5.6], '#8a6a4a');

// ---------- 2) Sala do Bot ----------
B(walls.N, [3.2, 1.5, 0.05], [-1.2, 1.7, Z0 + 0.04], '#3a4049');
B(walls.N, [3.05, 1.36, 0.02], [-1.2, 1.7, Z0 + 0.07], '#f3efe6', false);
[[-2.3, 0.5, '#3d7fb8'], [-1.8, 0.75, '#e07a4f'], [-1.3, 0.6, '#4fa36b'], [-0.8, 0.9, '#e0b84f']].forEach(([x, h, c]) => B(walls.N, [0.3, h, 0.02], [x, 1.15 + h / 2, Z0 + 0.09], c, false));
bookshelf(-4.5, -10.75, 0);
rug(-2.5, -8.2, 4.2, 3, '#7b5ea7', '#5f4787');
desk('bot', -2.5, -8.8, Math.PI, { wide: true, top: '#6b4a32', chair: '#3b2f4a' });
chair(scene, -3.1, -7.4, Math.PI + Math.PI, '#5a5f68'); chair(scene, -1.9, -7.4, Math.PI * 2, '#5a5f68');
plant(0.4, -10.4, 1.2); plant(-0.5, -10.4, 0.9, '#c9744f'); cabinet(0.45, -6.2, -Math.PI / 2);

// ---------- 3) Lounge: sofás vermelhos, máquinas de salgadinho e de bebida, pingue-pongue, cantinho do café ----------
// Luzes que piscam (máquinas e servidores): cada LED é uma malha própria fora do "bake", trocando entre aceso e apagado (issue #93).
const leds = [];
const ledMat = { g: new THREE.MeshBasicMaterial({ color: '#57ff8f' }), a: new THREE.MeshBasicMaterial({ color: '#ffc23d' }), b: new THREE.MeshBasicMaterial({ color: '#5cc8ff' }), r: new THREE.MeshBasicMaterial({ color: '#ff5a4f' }) };
const ledOff = new THREE.MeshBasicMaterial({ color: '#1e2723' });
function led(parent, x, y, z, c, { w = 0.06, h = 0.045, rate = 1, busy = 0.8 } = {}) {
  const m = new THREE.Mesh(geo, ledMat[c]); m.scale.set(w, h, 0.012); m.position.set(x, y, z); parent.add(m);
  leds.push({ m, c, rate, busy, k: Math.floor(rnd() * 1e6) }); return m;
}
// Máquina automática: vitrine à esquerda com prateleiras de produtos, painel à direita (visor, teclado, moedeiro), gaveta embaixo. Frente para +z local.
function vending(x, z, r, kind) {
  const v = group(scene, x, z, r), snack = kind === 'snack', body = snack ? '#c8372d' : '#2f5d8a', dark = snack ? '#8f241c' : '#1f3f60';
  B(v, [1.0, 1.95, 0.78], [0, 0.975, 0], body);
  B(v, [1.02, 0.06, 0.8], [0, 1.97, 0], dark); B(v, [1.02, 0.08, 0.8], [0, 0.04, 0], '#2a2e34');
  B(v, [0.66, 1.28, 0.01], [-0.13, 1.12, 0.395], '#eef1f3', false); // fundo claro da vitrine (produtos ficam à frente dele, atrás do vidro)
  const prod = snack ? ['#e0b84f', '#e07a4f', '#4fa36b', '#7b5ea7', '#c8372d', '#3d7fb8'] : ['#c8372d', '#2f9e63', '#3d7fb8', '#e0b84f', '#f4f1ea', '#e07a4f'];
  for (let row = 0; row < 5; row++) {
    const y = 0.56 + row * 0.25;
    B(v, [0.64, 0.02, 0.07], [-0.13, y - 0.02, 0.43], '#b8bfc6', false);
    for (let i = 0; i < 4; i++) {
      const c = prod[(row * 2 + i) % prod.length], px = -0.4 + i * 0.18;
      if (snack) B(v, [0.13, 0.17, 0.04], [px, y + 0.08, 0.43], c, false);
      else { cyl(v, 0.035, 0.17, [px, y + 0.085, 0.43], c, 10).castShadow = false; B(v, [0.04, 0.03, 0.04], [px, y + 0.185, 0.43], '#e9e4da', false); }
    }
  }
  for (const sx of [-1, 1]) B(v, [0.04, 1.34, 0.1], [-0.13 + sx * 0.36, 1.12, 0.44], dark, false);
  B(v, [0.76, 0.04, 0.1], [-0.13, 1.79, 0.44], dark, false); B(v, [0.76, 0.04, 0.1], [-0.13, 0.45, 0.44], dark, false);
  const g = new THREE.Mesh(geo, glass); g.scale.set(0.68, 1.3, 0.01); g.position.set(-0.13, 1.12, 0.48); v.add(g);
  B(v, [0.22, 1.28, 0.02], [0.37, 1.12, 0.39], dark, false); // painel
  B(v, [0.16, 0.08, 0.01], [0.37, 1.58, 0.4], '#16303b', false);
  led(v, 0.37, 1.58, 0.406, snack ? 'a' : 'b', { w: 0.12, h: 0.05, rate: 0.5, busy: 0.92 });
  for (let i = 0; i < 9; i++) B(v, [0.04, 0.04, 0.012], [0.33 + (i % 3) * 0.04, 1.43 - Math.floor(i / 3) * 0.05, 0.402], '#d6dbe1', false);
  B(v, [0.05, 0.1, 0.012], [0.37, 1.2, 0.402], '#16181b', false);
  led(v, 0.37, 1.07, 0.405, 'g', { rate: 0.7, busy: 0.85 });
  B(v, [0.62, 0.2, 0.03], [-0.13, 0.3, 0.39], '#16181b', false); // gaveta de retirada
  const t = canvasTex(256, 64, (c, w, h) => { c.fillStyle = dark; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = '900 28px "Nunito","DejaVu Sans",sans-serif'; c.textAlign = 'center'; c.fillText(snack ? 'SALGADINHOS' : 'BEBIDAS', w / 2, 45); });
  const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.23), new THREE.MeshBasicMaterial({ map: t })); lab.position.set(0, 1.86, 0.395); v.add(lab);
}
vending(2.05, -10.52, 0, 'snack');
vending(3.2, -10.52, 0, 'drink');
plant(4.15, -10.5, 0.9);
// Cantinho do café (sem pia): balcão curto com cafeteira, xícaras e a placa CAFÉ.
const lc = group(scene, 5.5, -10.62);
B(lc, [1.7, 0.9, 0.62], [0, 0.45, 0], '#f1ece3'); B(lc, [1.74, 0.05, 0.66], [0, 0.925, 0], '#8a6a4a');
B(lc, [0.02, 0.7, 0.01], [0, 0.45, 0.315], '#d4ccbf', false);
B(lc, [0.5, 0.56, 0.42], [-0.45, 1.23, -0.05], '#2c3036'); B(lc, [0.38, 0.12, 0.05], [-0.45, 1.38, 0.17], '#c0c6cc');
B(lc, [0.08, 0.08, 0.08], [-0.45, 1.07, 0.15], '#16181b'); B(lc, [0.32, 0.03, 0.2], [-0.45, 0.965, 0.12], '#8d949b'); cyl(lc, 0.04, 0.08, [-0.45, 1.02, 0.13], '#ffffff', 10);
B(lc, [0.05, 0.05, 0.02], [-0.27, 1.38, 0.2], '#7fe0d0', false);
for (let i = 0; i < 4; i++) cyl(lc, 0.045, 0.09, [0.12 + i * 0.13, 0.995, 0.12], ['#e9e4da', '#c8372d', '#e9e4da', '#3d7fb8'][i], 10);
B(walls.N, [1.7, 0.62, 0.36], [5.5, 2.05, Z0 + 0.18], '#e8e2d6'); B(walls.N, [0.02, 0.5, 0.01], [5.5, 2.05, Z0 + 0.365], '#cfc6b8', false);
const signT = canvasTex(256, 90, (g, w, h) => { g.fillStyle = '#2c3036'; g.fillRect(0, 0, w, h); g.fillStyle = '#f2c46d'; g.font = '900 54px "Nunito","DejaVu Sans",sans-serif'; g.textAlign = 'center'; g.fillText('CAFÉ', w / 2, 66); });
const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.39), new THREE.MeshStandardMaterial({ map: signT })); sign.position.set(5.5, 1.5, Z0 + 0.04); walls.N.add(sign);
// Mesa de pingue-pongue no lugar das banquetas: tampo verde com linhas brancas, rede, 2 raquetes e a bolinha.
{
  const pp = group(scene, 3.95, -7.75);
  obstacles.push({ kind: 'pingue-pongue', x0: 3.95 - 1.25, x1: 3.95 + 1.25, z0: -7.75 - 0.8, z1: -7.75 + 0.8 });
  B(pp, [2.4, 0.05, 1.34], [0, 0.76, 0], '#2f6f5a');
  for (const sz of [-1, 1]) B(pp, [2.4, 0.006, 0.03], [0, 0.788, sz * 0.655], '#f4f1ea', false);
  for (const sx of [-1, 1]) B(pp, [0.03, 0.006, 1.34], [sx * 1.185, 0.788, 0], '#f4f1ea', false);
  B(pp, [2.4, 0.006, 0.015], [0, 0.788, 0], '#f4f1ea', false);
  B(pp, [0.02, 0.15, 1.5], [0, 0.86, 0], '#2a2e34'); B(pp, [0.03, 0.02, 1.5], [0, 0.94, 0], '#f4f1ea', false);
  for (const sz of [-1, 1]) B(pp, [0.04, 0.2, 0.04], [0, 0.86, sz * 0.75], '#8d949b');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B(pp, [0.06, 0.74, 0.06], [sx * 1.0, 0.37, sz * 0.55], '#3a3f46');
  for (const sx of [-1, 1]) B(pp, [0.06, 0.06, 1.16], [sx * 1.0, 0.18, 0], '#3a3f46');
  B(pp, [2.0, 0.05, 0.06], [0, 0.6, 0], '#3a3f46');
  [[-0.75, 0.25, '#c8372d', 0.4], [0.8, -0.3, '#2a2e34', -0.6]].forEach(([px, pz, c, ry]) => {
    const r = group(pp, px, pz, ry); r.position.y = 0.795;
    cyl(r, 0.09, 0.015, [0, 0, 0], c, 16); B(r, [0.035, 0.02, 0.13], [0, 0, 0.14], '#a87b4f');
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), mat('#ffffff')); ball.position.set(0.3, 0.81, 0.1); pp.add(ball);
}
rug(9.5, -8, 5.2, 4.2, '#efe3cf', '#d8c6a8');
const RED = '#b8453a', RED_D = '#963429';
const viaA = (e) => [[7.3, e.z]];
const loungeSeats = [
  ...sofa('lounge', 9.5, -9.75, Math.PI, 3, RED, RED_D, '#3d5a7a', viaA),
  ...sofa('lounge', 14.6, -9.85, Math.PI, 3, RED, RED_D, '#e0b84f', (e) => [[12.5, e.z]]),
  ...sofa('lounge', 11.85, -8, Math.PI / 2, 1, RED, RED_D),
  ...sofa('lounge', 13.5, -7.25, 0, 1, '#d9cbb3', '#bfae92', null, (e) => [[12.5, e.z]]),
  ...sofa('lounge', 15.7, -7.25, 0, 1, '#d9cbb3', '#bfae92', null, (e) => [[16.6, e.z]]),
  ...sofa('lounge', 9.5, -6.25, 0, 3, RED, RED_D, null, viaA),
];
// Fila em pé do Lounge (issue #38): de frente para a bancada do café.
const loungeStands = [3.0, 4.2, 5.4].map((x) => standSpot('lounge', x, -9.05, x, -10.6));
// issue #93: a mesa de pingue-pongue ficou entre a fila e o corredor; contorna por x=0.8 antes de descer até a passagem.
loungeStands.forEach((s) => { s.via = [[2.25, -9.05]]; });
roundTable(9.5, -8, 0.6); cyl(scene, 0.05, 0.1, [9.3, 0.53, -8.1], '#3d7fb8', 10); cyl(scene, 0.05, 0.1, [9.7, 0.53, -7.9], '#e9e4da', 10);
roundTable(14.6, -8.5, 0.45); pouf(16.3, -9.0, '#8a93a0'); pouf(12.8, -10.4, '#5f6875');
plant(16.4, -10.5, 1.3); plant(7.2, -10.5, 1.1, '#c9744f'); plant(1.55, -5.4, 0.9);

// ---------- 4) Tech Team ----------
// Rack de servidores no lugar da estante: 2 gabinetes pretos com unidades, bandejas de disco e LEDs animados (verde=energia, azul=rede, âmbar=disco), fora do grupo estático (issue #93).
function serverRack(x, z, r) {
  const rk = group(scene, x, z, r);
  for (const sx of [-0.52, 0.52]) {
    const cab = group(rk, sx, 0);
    B(cab, [0.9, 2.0, 0.9], [0, 1.0, 0], '#1c1f24');
    B(cab, [0.92, 0.04, 0.92], [0, 2.01, 0], '#101316'); B(cab, [0.92, 0.04, 0.92], [0, 0.01, 0], '#101316');
    let y = 1.84;
    for (let u = 0; u < 7; u++) {
      const big = u % 3 === 0, h = big ? 0.16 : 0.1;
      B(cab, [0.86, h, 0.02], [0, y - h / 2, 0.455], '#2a2e34', false);
      led(cab, -0.33, y - h / 2, 0.462, 'g', { rate: 2.5, busy: 0.9 });
      led(cab, -0.22, y - h / 2, 0.462, 'b', { rate: 0.12 + (u % 3) * 0.05, busy: 0.4 });
      led(cab, -0.11, y - h / 2, 0.462, 'a', { rate: 0.18 + (u % 2) * 0.08, busy: 0.35 });
      if (big) led(cab, 0.33, y - h / 2, 0.462, 'g', { rate: 1.7, busy: 0.85 });
      for (let d = 0; d < (big ? 4 : 2); d++) B(cab, [0.1, h * 0.7, 0.01], [0.02 + d * 0.13, y - h / 2, 0.464], '#15181c', false);
      y -= h + 0.03;
    }
    B(cab, [0.86, 0.5, 0.02], [0, 0.42, 0.455], '#22262b', false); // painel cego inferior
    B(cab, [0.04, 1.9, 0.86], [0.47, 1.0, 0], '#2f5d8a', false); // calha de cabos lateral
  }
}
serverRack(-16.62, 1.4, Math.PI / 2);
B(walls.W, [0.05, 1.2, 1.95], [X0 + 0.03, 1.7, 4.2], '#3a4049');
const board = new THREE.Mesh(new THREE.PlaneGeometry(1.84, 1.09), new THREE.MeshStandardMaterial({ roughness: 0.6, map: canvasTex(512, 304, (g, w, h) => {
  g.fillStyle = '#f7f8fa'; g.fillRect(0, 0, w, h);
  [0.45, 0.7, 0.55, 0.85, 0.62].forEach((v, i) => { g.fillStyle = ['#3d7fb8', '#e07a4f', '#3d7fb8', '#4fa36b', '#e0b84f'][i]; g.fillRect(40 + i * 46, 250 - v * 180, 30, v * 180); });
  g.fillStyle = '#3d7fb8'; g.beginPath(); g.moveTo(400, 110); g.arc(400, 110, 70, 0, Math.PI * 1.25); g.fill();
  g.fillStyle = '#e07a4f'; g.beginPath(); g.moveTo(400, 110); g.arc(400, 110, 70, Math.PI * 1.25, Math.PI * 2); g.fill();
}) }));
board.rotation.y = Math.PI / 2; board.position.set(X0 + 0.06, 1.7, 4.2); walls.W.add(board);
[[3.4, 1.95, '#f6d65a'], [3.15, 1.75, '#f39cb0'], [3.4, 1.55, '#8fd3e8']].forEach(([z, y, c]) => B(walls.W, [0.012, 0.17, 0.17], [X0 + 0.01, y, z], c, false));
// Itens e rota de cada mesa vêm do dono no cadastro (deskSetup()).
desk('tech', -12.9, 0.78, Math.PI);
desk('tech', -11.55, 0.78, Math.PI);
desk('tech', -12.9, 1.62, 0);
desk('tech', -11.55, 1.62, 0);
desk('tech', -8.4, 0.25, Math.PI);
B(scene, [2.7, 0.04, 0.06], [-12.22, 0.98, 1.2], '#c9ced6'); // divisória baixa entre as mesas do pod
roundTable(-8.6, 3.9, 0.6, 0.74, '#e1c597');
[[-8.6, 3.05], [-7.75, 4.3], [-9.45, 4.3]].forEach(([x, z]) => chair(scene, x, z, faceTo(x, z, -8.6, 3.9)));
plant(-16.4, -1.9, 1.2); plant(-7.1, 6.0, 1.1, '#c9744f'); plant(-16.4, 6.0, 0.9); cabinet(-7.2, -1.85, Math.PI);

// ---------- 5) Áreas: Financeiro + 5 vagas ----------
for (const [z, r] of [[0.78, Math.PI], [1.62, 0]]) for (const x of [-2.4, -1.05, 0.3]) desk('areas', x, z, r);
B(scene, [4.0, 0.04, 0.06], [-1.05, 0.98, 1.2], '#c9ced6');
cabinet(2.9, 4.6, -Math.PI / 2); cabinet(2.9, 5.3, -Math.PI / 2); plant(-4.4, 6.0, 1.0); plant(3.3, -1.9, 0.9, '#c9744f');
B(scene, [1.6, 0.9, 0.5], [-3.6, 0.45, 6.0], '#e8e3d9'); B(scene, [0.6, 0.35, 0.45], [-3.9, 1.08, 6.0], '#c9cfd5'); B(scene, [0.4, 0.04, 0.3], [-3.9, 1.27, 5.95], '#3a3f46');

// ---------- 6) Coworking: 10 mesas ----------
for (const [z, r] of [[0.78, Math.PI], [1.62, 0]]) for (let i = 0; i < 5; i++) desk('cowork', 7.3 + i * 1.35, z, r);
B(scene, [6.7, 0.04, 0.06], [10, 0.98, 1.2], '#c9ced6');
for (let i = 0; i < 4; i++) { B(scene, [0.55, 1.6, 0.5], [16.6, 0.8, 0.2 + i * 0.6], ['#7fa7c9', '#e0b84f', '#7fa7c9', '#c25a7c'][i]); B(scene, [0.02, 0.1, 0.05], [16.33, 0.95, 0.2 + i * 0.6], '#f3efe6', false); }
plant(16.4, -1.9, 1.2); plant(16.4, 6.0, 1.0, '#c9744f'); plant(5.6, 6.0, 0.9); roundTable(15.4, 4.6, 0.5, 0.74, '#e1c597'); chair(scene, 14.55, 4.6, faceTo(14.55, 4.6, 15.4, 4.6)); chair(scene, 16.25, 4.6, faceTo(16.25, 4.6, 15.4, 4.6));

// ---------- pessoas voxel ----------
function head(g, p, y0, z0) {
  B(g, [0.32, 0.32, 0.3], [0, y0, z0], p.skin);
  for (const sx of [-1, 1]) {
    B(g, [0.055, 0.065, 0.012], [sx * 0.07, y0 + 0.01, z0 - 0.156], '#1d1f24', false);
    B(g, [0.02, 0.02, 0.013], [sx * 0.07 + 0.012, y0 + 0.025, z0 - 0.158], '#ffffff', false);
    B(g, [0.07, 0.016, 0.012], [sx * 0.07, y0 + 0.06, z0 - 0.156], p.hair, false);
  }
  B(g, [0.08, 0.018, 0.012], [0, y0 - 0.08, z0 - 0.156], '#9a5249', false);
  if (p.glasses) for (const sx of [-1, 1]) {
    B(g, [0.1, 0.012, 0.012], [sx * 0.07, y0 + 0.045, z0 - 0.163], '#22262c', false);
    B(g, [0.1, 0.012, 0.012], [sx * 0.07, y0 - 0.025, z0 - 0.163], '#22262c', false);
    B(g, [0.012, 0.08, 0.012], [sx * 0.12, y0 + 0.01, z0 - 0.163], '#22262c', false);
  }
  const long = p.style === 'long';
  B(g, [0.34, 0.08, 0.32], [0, y0 + 0.18, z0], p.hair);
  B(g, [0.34, long ? 0.4 : 0.22, 0.06], [0, long ? y0 - 0.02 : y0 + 0.06, z0 + 0.16], p.hair);
  for (const sx of [-1, 1]) B(g, [0.04, long ? 0.32 : 0.14, 0.28], [sx * 0.17, long ? y0 + 0.01 : y0 + 0.09, z0 + 0.01], p.hair);
  B(g, [0.34, 0.05, 0.04], [0, y0 + 0.13, z0 - 0.15], p.hair);
  if (p.style === 'bun') B(g, [0.15, 0.13, 0.13], [0, y0 + 0.25, z0 + 0.09], p.hair);
  const anchor = new THREE.Object3D(); anchor.position.set(0, y0 + 0.38, z0); g.add(anchor); return anchor;
}
// shirtMat/sleeveMat/collarMat ficam fora do cache mat() (issue #41): são
// exclusivos de cada agente, para recolorir em runtime (avatarHue/avatarColor
// reais) sem afetar a camisa de nenhum outro. sleeveMat é o MESMO objeto que
// shirtMat quando p.sleeve === p.shirt, para a manga acompanhar a camisa.
function bodyMats(p) {
  const shirtMat = new THREE.MeshStandardMaterial({ color: p.shirt, roughness: 0.86 });
  const sleeveMat = !p.sleeve ? null : p.sleeve === p.shirt ? shirtMat : new THREE.MeshStandardMaterial({ color: p.sleeve, roughness: 0.86 });
  const collarMat = new THREE.MeshStandardMaterial({ color: p.collar || '#000000', roughness: 0.86 });
  return { shirtMat, sleeveMat, collarMat };
}
function sitFigure(p) {
  const g = new THREE.Group(); scene.add(g);
  const { shirtMat, sleeveMat, collarMat } = bodyMats(p);
  for (const sx of [-1, 1]) {
    B(g, [0.15, 0.08, 0.22], [sx * 0.09, 0.04, -0.38], p.shoes || '#26292e');
    B(g, [0.14, 0.4, 0.14], [sx * 0.09, 0.28, -0.34], p.pants);
    B(g, [0.15, 0.15, 0.44], [sx * 0.09, 0.555, -0.14], p.pants);
    B(g, [0.1, 0.26, 0.12], [sx * 0.24, 0.93, 0.07], shirtMat);
    B(g, [0.1, 0.1, 0.3], [sx * 0.24, 0.8, -0.08], sleeveMat || p.skin);
    B(g, [0.09, 0.08, 0.1], [sx * 0.22, 0.8, -0.27], p.skin);
  }
  B(g, [0.38, 0.44, 0.22], [0, 0.85, 0.07], shirtMat);
  const collar = B(g, [0.2, 0.05, 0.02], [0, 1.045, -0.045], collarMat, false);
  collar.visible = !!p.collar;
  B(g, [0.14, 0.05, 0.1], [0, 1.095, 0.06], p.skin);
  return { g, anchor: head(g, p, 1.27, 0.05), shirtMat, collarMat, collar };
}
function standFigure(p) {
  const g = new THREE.Group(); scene.add(g); const legs = [], arms = [];
  const { shirtMat, sleeveMat, collarMat } = bodyMats(p);
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(sx * 0.09, 0.8, 0); g.add(leg); legs.push(leg);
    B(leg, [0.14, 0.72, 0.14], [0, -0.38, 0], p.pants); B(leg, [0.15, 0.08, 0.22], [0, -0.76, -0.03], p.shoes || '#26292e');
    const arm = new THREE.Group(); arm.position.set(sx * 0.24, 1.24, 0); g.add(arm); arms.push(arm);
    B(arm, [0.1, 0.42, 0.12], [0, -0.2, 0], sleeveMat || shirtMat); B(arm, [0.09, 0.09, 0.1], [0, -0.45, 0], p.skin);
  }
  B(g, [0.38, 0.48, 0.22], [0, 1.04, 0], shirtMat);
  const collar = B(g, [0.2, 0.05, 0.02], [0, 1.255, -0.115], collarMat, false);
  collar.visible = !!p.collar;
  B(g, [0.14, 0.05, 0.1], [0, 1.305, 0], p.skin);
  g.visible = false;
  return { g, legs, arms, anchor: head(g, p, 1.48, 0), shirtMat, collarMat, collar };
}

// ---------- issue #41: cor real da camisa a partir de avatarHue/avatarColor ----------
// Paleta fixa (10 matizes do OpenBot + 7 cores prontas), decisão de Design
// (issue #41, comentário): https://github.com/helioricardo/escritorio-virtual-openbot/issues/41#issuecomment-7429605230
const HUE_SHIRT = { 0: '#c8463f', 30: '#e0662e', 55: '#d6a531', 100: '#7fae3a', 150: '#3a9f6e', 185: '#45b3c0', 215: '#3f7fc4', 245: '#5a63b8', 280: '#7c5bc4', 320: '#c4529a' };
const EXACT_HEX_TO_SHIRT = {
  '#e8483f': HUE_SHIRT[0], '#f08a24': HUE_SHIRT[30], '#f0b429': HUE_SHIRT[55], '#8ece34': HUE_SHIRT[100], '#3ecf8e': HUE_SHIRT[150],
  '#2fbfa0': HUE_SHIRT[185], '#3b93f0': HUE_SHIRT[215], '#5d67ee': HUE_SHIRT[245], '#8b5cf6': HUE_SHIRT[280], '#e152b0': HUE_SHIRT[320],
  '#f27ba5': '#e07a9c', '#38bdf8': '#4aa6d6', '#34479c': '#3a4c94', '#a8324e': '#9e3a50', '#8b5e3c': '#5b3d2e', '#d6b98c': '#a89a6a', '#a3a3a3': '#c4c8ce',
};
const HUE_DEGREES = Object.keys(HUE_SHIRT).map(Number);
function hexToHsl(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60; if (h < 0) h += 360;
  return { h, s, l };
}
function nearestHueDegree(h) {
  return HUE_DEGREES.reduce((best, deg) => (Math.min(Math.abs(h - deg), 360 - Math.abs(h - deg)) < Math.min(Math.abs(h - best), 360 - Math.abs(h - best)) ? deg : best));
}
// Complemento de Design (hexa livre vindo do banco, ex. #ffffff):
// https://github.com/helioricardo/escritorio-virtual-openbot/issues/41#issuecomment-7429619815
function resolveShirtColor(avatarHue, avatarColor) {
  if (typeof avatarColor === 'string' && /^#[0-9a-f]{6}$/.test(avatarColor)) {
    if (EXACT_HEX_TO_SHIRT[avatarColor]) return { shirt: EXACT_HEX_TO_SHIRT[avatarColor] };
    const { h, s, l } = hexToHsl(avatarColor);
    if (s < 0.15) {
      if (l >= 0.8) return { shirt: '#f4f5f7', collar: '#9aa1ab' };
      if (l >= 0.3) return { shirt: '#c4c8ce' };
      return { shirt: '#3a3f47' };
    }
    return { shirt: HUE_SHIRT[nearestHueDegree(h)] };
  }
  if (typeof avatarHue === 'number' && HUE_SHIRT[avatarHue] !== undefined) return { shirt: HUE_SHIRT[avatarHue] };
  return null; // sem sinal: mantém a camisa de exemplo
}
// Aplica a cor real na camisa (3D: materiais próprios do agente, recoloridos
// no lugar; 2D: a.p.shirt/collar, usados por avatar()). Mangas acompanham a
// camisa porque, na criação (sitFigure/standFigure), usam o MESMO material
// quando p.sleeve === p.shirt — sem nenhum código extra aqui.
function applyAvatarColor(a, avatarHue, avatarColor) {
  const resolved = resolveShirtColor(avatarHue, avatarColor);
  if (!resolved) return;
  if (a.p.shirt !== resolved.shirt) {
    a.sit.shirtMat.color.set(resolved.shirt); a.stand.shirtMat.color.set(resolved.shirt);
    a.p.shirt = resolved.shirt;
  }
  if (resolved.collar && a.p.collar !== resolved.collar) {
    a.sit.collarMat.color.set(resolved.collar); a.stand.collarMat.color.set(resolved.collar);
    a.sit.collar.visible = true; a.stand.collar.visible = true;
    a.p.collar = resolved.collar;
  }
}

// ---------- issue #22: frase real de atividade e frescor do ícone ----------
// activityText/activityAt chegam de /api/status (server/status-server.mjs:
// último commentary da thread ativa, ou a pergunta pendente em "aguardando"),
// independentes de status/sala — atualizados a cada poll, como a cor (#41).
function applyActivityText(a, text, at) {
  a.activityText = text || null;
  a.activityAt = at || null;
}
// Texto efetivo pros dois lugares que mostram a frase (cena e rodapé): o
// real quando existe, senão o texto genérico (fallback) já usado em a.act.
// Só se aplica a "ativo" e "aguardando" — "sem tarefa" nunca mostra frase.
function effectiveText(a) {
  if (a.status === 'idle') return null;
  return a.activityText || a.act || null;
}
function truncate(text, max) {
  return !text || text.length <= max ? text : text.slice(0, max - 1).trimEnd() + '…';
}
// Frescor do ícone (issue #22, parte 3): no estado "ativo", o ponto de
// status vai da cor real do agente (#41) quando a atividade é muito
// recente, até perto da cor de "sem tarefa" quando "ativo" há um tempo sem
// nada novo — sem janela nova, reaproveita o mesmo activityAt. Os outros
// estados continuam com a cor fixa de sempre (STATUS[st].c).
// 10min, igual ao STATUS_WINDOW_MS de server/status-server.mjs (ADR 0002) —
// mesmo valor, repetido aqui porque o bundle do front não importa o módulo
// do servidor (Node/better-sqlite3).
const ACTIVITY_FRESH_MS = 600_000;
function lerpColor(hexA, hexB, t) {
  const comp = (hex, i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const mix = (i) => Math.round(comp(hexA, i) + (comp(hexB, i) - comp(hexA, i)) * t).toString(16).padStart(2, '0');
  return `#${mix(0)}${mix(1)}${mix(2)}`;
}
function activityIconColor(a, st) {
  // Issue #55: "andando" é "trabalhando" em trânsito (mesmo balde da #26) —
  // o ícone deve seguir o mesmo gradiente de frescor, não a cor fixa de
  // STATUS.walking.c.
  if (st !== 'working' && st !== 'walking') return STATUS[st].c;
  if (!a.activityAt) return STATUS.idle.c; // sem evidência de frescor: trata como apagado
  const t = Math.min(1, Math.max(0, (Date.now() - Date.parse(a.activityAt)) / ACTIVITY_FRESH_MS));
  return lerpColor(a.p.shirt, STATUS.idle.c, t);
}

// ---------- agentes (aparência, status e atividades: EXEMPLOS) ----------
const STATUS = { working: { label: 'Trabalhando', c: '#1f9e94' }, waiting: { label: 'Precisa de você', c: '#e08a2c' }, idle: { label: 'Sem tarefa', c: '#8a93a0' }, walking: { label: 'A caminho', c: '#5b7bd5' } };
// Status NÃO é característica do cadastro: o estado inicial (antes do 1º
// poll e no modo demonstração ?demo=1) mora aqui, em INITIAL_STATE, pelo id
// do OpenBot; o poll de /status sobrescreve tudo ao vivo. Quem não tem
// entrada aqui (ex.: um agente recém-cadastrado) nasce em NEUTRAL_START.
// p.shirt no cadastro é só a camisa PADRÃO: a cor real do OpenBot a substitui
// ao vivo assim que chega (#41, applyAvatarColor). longSleeve = manga igual à
// camisa (sleeve === shirt compartilha o material, então a manga acompanha a
// recoloração ao vivo).
const NEUTRAL_START = { status: 'idle', act: '' };
const INITIAL_STATE = {
  'agent-d51787e5-77d8-4e6f-b26d-45ca7e97cc1d': { status: 'working', act: 'Coordenando as equipes' }, // Bot
  'agent-41d9a9a5-7169-442a-8f9a-4fef1a6ff3dc': { status: 'working', act: 'Revisando plano' }, // Tech
  'agent-9e330299-10f6-4a63-ab7e-0cb17c5e254a': { status: 'working', act: 'Desenhando telas' }, // Design
  'agent-e2936f9f-b8ca-4be5-9da1-46de14e7ab7c': { status: 'working', act: 'Escrevendo código' }, // Dev
  'agent-161d59e1-ae11-4ddc-9a9c-042fd27f458d': { status: 'waiting', act: 'Aguardando sua aprovação', work: 'Testando entrega' }, // QA
  'agent-4a96e6e9-3552-4cab-8453-5da86cde21e7': { status: 'idle', act: '', work: 'Ajustando deploy' }, // DevOps
  'agent-c322431d-881c-4950-b992-8638705ab296': { status: 'waiting', act: 'Aguardando sua autorização', work: 'Conciliando lançamentos' }, // Financeiro
  'agent-ec15a81f-f992-4ec6-831e-017b66c8e32b': { status: 'working', act: 'Organizando notas' }, // Curador Digital
  'agent-ce52fe8e-de5d-48de-b30c-114d020777bf': { status: 'idle', act: '', work: 'Verificando a casa' }, // Domus
  'agent-31ab9ca7-28ff-4aad-9737-f67e9c1c8ba8': { status: 'working', act: 'Respondendo mensagens' }, // WhatsApp
};
const startStateOf = (id) => ({ ...(INITIAL_STATE[id] || NEUTRAL_START) });
const AGENTS = [];
const byId = {};
// Lotação (issue #38): cada sala de espera tem lugares sentados, depois
// posições em pé e, por fim, um excesso sem limite (agentes ocultos, contados
// no selo "+N" sobre o último da fila). Nunca falta lugar: nenhum status real
// pode deixar o agente preso na mesa.
const POOLS = {
  waiting: { room: 'helio', seats: waitSeats, stands: helioStands, overflow: [] },
  idle: { room: 'lounge', seats: loungeSeats, stands: loungeStands, overflow: [] },
};
let queueSeq = 0;
function poolFor(status) { return status === 'waiting' ? POOLS.waiting : POOLS.idle; }
function poolOfRoom(room) { return Object.values(POOLS).find((P) => P.room === room); }
function takeSeat(status, a) {
  const P = poolFor(status);
  let s = P.seats.find((x) => !x.occupant) || P.stands.find((x) => !x.occupant);
  if (!s) { const last = P.stands.at(-1); s = { ...last, pos: last.pos.clone(), exit: last.exit.clone(), overflow: true, occupant: null }; P.overflow.push(s); }
  s.occupant = a; a.queuedAt = ++queueSeq;
  return s;
}
function releaseSeat(seat) {
  seat.occupant = null;
  if (seat.overflow) Object.values(POOLS).forEach((P) => { const i = P.overflow.indexOf(seat); if (i >= 0) P.overflow.splice(i, 1); });
}
function seatOf(a, status) { return status === 'working' ? a.desk.seat : takeSeat(status, a); }
function placeSit(a, seat) {
  a.seat = seat;
  if (seat.overflow) { a.sit.g.visible = false; a.stand.g.visible = false; return; }
  if (seat.standing) {
    a.stand.g.position.copy(seat.pos); a.stand.g.rotation.y = seat.rotY;
    [...a.stand.legs, ...a.stand.arms].forEach((l) => (l.rotation.x = 0));
    a.sit.g.visible = false; a.stand.g.visible = true; return;
  }
  a.sit.g.position.copy(seat.pos); a.sit.g.rotation.y = seat.rotY; a.sit.g.visible = true; a.stand.g.visible = false;
}
// Quem chegou antes sobe de nível quando vaga um lugar: do excesso para em pé,
// de em pé para sentado. Só move quem já está parado; quem ainda caminha é
// reavaliado ao chegar (stepWalk).
function rebalance(P) {
  if (!P) return;
  const tiers = [P.seats, P.stands];
  tiers.forEach((tier, t) => tier.forEach((spot) => {
    if (spot.occupant) return;
    const next = [...tiers.slice(t + 1).flat(), ...P.overflow].map((s) => s.occupant)
      .filter((a) => a && !a.walk).sort((p, q) => p.queuedAt - q.queuedAt)[0];
    if (next) shiftInRoom(next, spot);
  }));
}
function shiftInRoom(a, spot) {
  const from = a.seat;
  releaseSeat(from); spot.occupant = a;
  const pts = [from.pos.clone(), ...(spot.standing ? [] : [spot.exit.clone()]), spot.pos.clone()].filter((p, i, arr) => !i || p.distanceTo(arr[i - 1]) > 0.05);
  a.walk = { pts, i: 0, t: 0, to: spot, dest: ROOMS[spot.room].name };
  a.sit.g.visible = false; a.stand.g.visible = true; a.stand.g.position.copy(pts[0]);
}

// ---------- montagem dos agentes: um único caminho para todos ----------
// Na abertura da página, cada entrada do cadastro passa por aqui, na ordem do
// arquivo; depois, a cada poll, as entradas novas que o servidor gravou
// (cadastro feito pelo modal) passam pelo mesmo caminho (syncAgents()).
// Mesa: profile.deskIndex. Sem deskIndex válido, ou com a mesa já ocupada, o
// agente fica de fora por ora (aviso no console) e o próximo poll tenta de
// novo — o servidor completa o deskIndex que faltar no cadastro.
const labels = document.getElementById('labels');
function addAgent(entry) {
  if (!entry?.id || byId[entry.id]) return null;
  const home = entry.room, prof = entry.profile || {};
  const desk = Number.isInteger(prof.deskIndex) ? deskAt(home, prof.deskIndex) : undefined;
  if (!desk || AGENTS.some((x) => x.desk === desk)) { console.warn(`Issue #62: sem mesa livre para ${entry.id} em "${home}" ainda — tenta no próximo poll.`); return null; }
  const { longSleeve, ...p } = prof.p || entry.p || generatePalette(entry.id);
  if (!p.shirt) p.shirt = shirtFallback(entry.id);
  if (longSleeve) p.sleeve = p.shirt;
  const a = { id: entry.id, openbotId: entry.id, name: entry.name, role: prof.role || ROOMS[home]?.name || home, home, ...startStateOf(entry.id), p, desk };
  a.sit = sitFigure(a.p); a.stand = standFigure(a.p);
  // Junta a geometria de mesmo material (ver bake(), mais abaixo).
  bake(a.sit.g); bake(a.stand.g, new Set([...a.stand.legs, ...a.stand.arms])); [...a.stand.legs, ...a.stand.arms].forEach((l) => bake(l));
  for (const f of [a.sit.g, a.stand.g]) f.traverse((o) => { if (o.isMesh) { o.userData.agent = a; clickables.push(o); } });
  a.tag = document.createElement('div'); a.tag.className = 'tag';
  a.tag.innerHTML = '<span class="act"></span><button class="pill"><i class="dot"></i><span></span></button>';
  a.tag.querySelector('.pill span').textContent = a.name;
  a.tag.querySelector('.pill').onclick = () => toggleFollow(a);
  setFollowSelected(a, false);
  labels.append(a.tag);
  placeSit(a, seatOf(a, a.status));
  if (!agentsRevealed) { a.sit.g.visible = false; a.stand.g.visible = false; }
  AGENTS.push(a);
  byId[a.id] = a;
  return a;
}
agentRegistryData.forEach(addAgent);
// Issue #67: revela todos os agentes na posição já calculada (de exemplo ou
// real, a que estiver em a.seat nesse momento) — chamado uma única vez, no
// 1º retorno (sucesso ou falha) de /api/status.
function revealAgents() {
  if (agentsRevealed) return;
  agentsRevealed = true;
  document.body.classList.remove('ui-pending');
  AGENTS.forEach((a) => placeSit(a, a.seat));
  syncDesks();
  renderUI();
  // placeLabels() já roda a cada frame do loop de animação (ver tick()), mas
  // sem isso aqui os rótulos recém-revelados ficariam sem posição calculada
  // (sobrepostos, no transform padrão) até o próximo frame — achado do QA no
  // PR #70 (reposicionar já aqui fecha essa janela de corrida).
  placeLabels();
}
// ---------- desempenho: junta a geometria de mesmo material (visual idêntico, muito menos chamadas de desenho) ----------
function bake(node, skip = new Set()) {
  const plain = new Set(Object.values(mats));
  node.updateMatrixWorld(true);
  const inv = node.matrixWorld.clone().invert(), buckets = new Map(), victims = [], m4 = new THREE.Matrix4();
  const visit = (o) => {
    if (o !== node && skip.has(o)) return;
    if (o.isMesh && o !== ground && plain.has(o.material)) {
      const key = o.material.uuid + (o.castShadow ? 's' : 'n');
      let b = buckets.get(key); if (!b) buckets.set(key, (b = { mat: o.material, cast: o.castShadow, pos: [], nor: [] }));
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld));
      b.pos.push(g.attributes.position.array); b.nor.push(g.attributes.normal.array); victims.push(o);
    }
    o.children.forEach(visit);
  };
  visit(node);
  victims.forEach((o) => o.parent.remove(o));
  for (const b of buckets.values()) {
    const n = b.pos.reduce((t, a) => t + a.length, 0), P = new Float32Array(n), N = new Float32Array(n); let off = 0;
    b.pos.forEach((a, i) => { P.set(a, off); N.set(b.nor[i], off); off += a.length; });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, b.mat); m.castShadow = b.cast; m.receiveShadow = true; node.add(m);
  }
}
{
  const dyn = new Set([...Object.values(walls), ...desks.map((D) => D.ch), ...AGENTS.flatMap((a) => [a.sit.g, a.stand.g])]);
  bake(scene, dyn);
  Object.values(walls).forEach((g) => bake(g));
  desks.forEach((D) => bake(D.ch));
}
function syncDesks() {
  const owned = new Map(AGENTS.map((a) => [a.desk, a]));
  desks.forEach((D) => { const a = owned.get(D); setDesk(D, !a ? 'free' : a.status === 'working' && !a.walk ? 'on' : 'away'); });
}
syncDesks();

// ---------- caminhada pelos corredores ----------
function routeOut(seat) {
  const pts = [seat.pos.clone(), seat.exit.clone(), ...seat.via.map(([x, z]) => V(x, z))];
  const last = pts.at(-1), r = ROOMS[seat.room];
  pts.push(V(last.x, r.aisle), V(r.door, r.aisle), V(r.door, CORR));
  return pts;
}
// Verificação (issue #93): cada segmento das rotas reais (mesas, espera, lounge e filas em pé)
// contra a folga do agente, testado nos mesmos pontos que moveTo/stepWalk usam de fato.
const AGENT_CLEARANCE = 0.3;
function inside(p, o) { return p.x > o.x0 - AGENT_CLEARANCE && p.x < o.x1 + AGENT_CLEARANCE && p.z > o.z0 - AGENT_CLEARANCE && p.z < o.z1 + AGENT_CLEARANCE; }
function checkRoutes() {
  const seats = [...loungeSeats, ...waitSeats, ...desks.map((D) => D.seat), ...helioStands, ...loungeStands];
  const hits = [];
  for (const seat of seats) {
    const pts = routeOut(seat);
    for (let i = 0; i < pts.length - 1; i++) {
      for (let s = 0; s <= 40; s++) {
        const p = pts[i].clone().lerp(pts[i + 1], s / 40);
        for (const o of obstacles) {
          if (inside(p, o) && !hits.some((h) => h.seat === seat && h.o === o)) hits.push({ seat, o });
        }
      }
    }
  }
  return hits.map((h) => ({ sala: h.seat.room, lugar: h.seat.pos, obstaculo: h.o.kind, em: h.o }));
}
function moveTo(a, status, act) {
  if (a.walk) return;
  const from = a.seat;
  if (from.occupant === a) releaseSeat(from);
  const to = seatOf(a, status);
  const pts = [...routeOut(from), ...routeOut(to).reverse()].filter((p, i, arr) => !i || p.distanceTo(arr[i - 1]) > 0.05);
  a.status = status; a.act = act; a.walk = { pts, i: 0, t: 0, to, dest: ROOMS[to.room].name };
  a.sit.g.visible = false; a.stand.g.visible = true; a.stand.g.position.copy(pts[0]);
  rebalance(poolOfRoom(from.room));
  syncDesks(); renderUI();
}
function stepWalk(a, dt) {
  const w = a.walk; let move = dt * 3.4;
  while (move > 0 && w.i < w.pts.length - 1) {
    const p0 = w.pts[w.i], p1 = w.pts[w.i + 1], len = p0.distanceTo(p1), left = len * (1 - w.t);
    if (move >= left) { move -= left; w.i++; w.t = 0; } else { w.t += move / len; move = 0; }
  }
  if (w.i >= w.pts.length - 1) { placeSit(a, w.to); a.walk = null; rebalance(poolOfRoom(w.to.room)); syncDesks(); renderUI(); return; }
  const p0 = w.pts[w.i], p1 = w.pts[w.i + 1];
  a.stand.g.position.lerpVectors(p0, p1, w.t);
  const dx = p1.x - p0.x, dz = p1.z - p0.z;
  a.stand.g.rotation.y = Math.atan2(-dx, -dz);
  const ph = performance.now() / 140;
  a.stand.legs.forEach((l, i) => (l.rotation.x = Math.sin(ph + i * Math.PI) * 0.55));
  a.stand.arms.forEach((l, i) => (l.rotation.x = -Math.sin(ph + i * Math.PI) * 0.45));
  a.stand.g.position.y = Math.abs(Math.sin(ph)) * 0.04;
}
// Roteiro do modo demonstração, pelo id do OpenBot (DevOps, Dev, QA, Domus, Financeiro).
const DEMO_IDS = { devops: 'agent-4a96e6e9-3552-4cab-8453-5da86cde21e7', dev: 'agent-e2936f9f-b8ca-4be5-9da1-46de14e7ab7c', qa: 'agent-161d59e1-ae11-4ddc-9a9c-042fd27f458d', domus: 'agent-ce52fe8e-de5d-48de-b30c-114d020777bf', financeiro: 'agent-c322431d-881c-4950-b992-8638705ab296' };
const DEMO = [['devops', 'working'], ['dev', 'waiting', 'Aguardando sua aprovação'], ['qa', 'working'], ['domus', 'working'], ['financeiro', 'working'], ['devops', 'idle'], ['dev', 'working'], ['domus', 'idle'], ['qa', 'waiting', 'Aguardando sua aprovação'], ['financeiro', 'waiting', 'Aguardando sua autorização']].map(([k, ...rest]) => [DEMO_IDS[k], ...rest]);
let demoI = 0;
function demoStep() {
  const [id, st, act] = DEMO[demoI % DEMO.length]; demoI++;
  const a = byId[id];
  if (!a) return; // agente do roteiro fora do cadastro
  if (!a.work && st === 'working') a.work = a.act;
  if (a.status === 'working') a.work = a.act;
  moveTo(a, st, st === 'working' ? a.work : act || '');
  toast(`Demonstração local: ${a.name} vai para ${a.walk ? a.walk.dest : ''}`);
}

// ---------- câmera ----------
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.12;
controls.minZoom = 0.12; controls.maxZoom = 7; controls.screenSpacePanning = false;
controls.listenToKeyEvents(window); controls.keyPanSpeed = 24;
const FH = 10; let mode = Q.get('view') === '2d' ? '2d' : '3d';
// Isométrica verdadeira: câmera ortográfica (sem perspectiva), 45° de azimute e ~35,26° de elevação, fixos.
const DIR3 = new THREE.Vector3(1, 1, 1).normalize();
function applyMode() {
  // Sem rotação por mouse/toque: botão esquerdo e 1 dedo movem (pan); o giro fica só nos botões ⟲ ⟳ (90°, mantém o ângulo isométrico).
  controls.enableRotate = false;
  controls.mouseButtons.LEFT = THREE.MOUSE.PAN; controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
  controls.touches.ONE = THREE.TOUCH.PAN; controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
  document.getElementById('v-3d').setAttribute('aria-pressed', String(mode === '3d'));
  document.getElementById('v-2d').setAttribute('aria-pressed', String(mode === '2d'));
  document.getElementById('hint').textContent = 'Arrastar: mover · roda ou pinça: zoom · ⟲ ⟳: girar 90° · clique no nome da sala: aproximar';
}
let azimuth = 0; // giro extra pelos botões, em passos de 90°
function dirFor() {
  if (mode === '2d') { const d = new THREE.Vector3(Math.sin(azimuth) * 0.001, 1, Math.cos(azimuth) * 0.001); return d.normalize(); }
  return DIR3.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), azimuth);
}
function panelPad() {
  // Issue #67: enquanto a GUI está escondida (.ui-pending — carregamento),
  // os painéis medem 0 (display:none), e cam.top = 0 inflaria pad.b para
  // quase a tela inteira, quebrando o enquadramento inicial. Sem nenhum
  // painel na tela, a margem base já é a correta.
  if (document.body.classList.contains('ui-pending')) return { l: 16, r: 16, t: 16, b: 16 };
  const r = (el) => (el.hidden ? null : el.getBoundingClientRect());
  const o = r(document.getElementById('p-office')), c = r(document.getElementById('p-chat')), cam = document.getElementById('p-cam').getBoundingClientRect();
  const pad = { l: 16, r: 16, t: 16, b: innerHeight - cam.top + 8 };
  const cMin = c && el('p-chat').classList.contains('is-min');
  if (mobile) { if (o) pad.t = Math.max(pad.t, o.bottom + 8); if (c && cMin) pad.t = Math.max(pad.t, c.bottom + 8); else if (c) pad.b = innerHeight - c.top + 8; }
  else { if (o) pad.l = o.right + 12; if (c) pad.r = innerWidth - c.left + 12; }
  return pad;
}
// Enquadra uma caixa (no piso) na área livre entre os painéis.
function frame(x0, x1, z0, z1, { ms = 650, maxZoom = 6, h = 1.6 } = {}) {
  const dir = dirFor();
  const center = V((x0 + x1) / 2, (z0 + z1) / 2, 0.4);
  const tmp = camera.clone(); tmp.position.copy(center).addScaledVector(dir, 80); tmp.up.set(0, 1, 0); tmp.lookAt(center); tmp.updateMatrixWorld();
  const inv = tmp.matrixWorldInverse; let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const x of [x0, x1]) for (const z of [z0, z1]) for (const y of [0, h]) {
    const p = V(x, z, y).applyMatrix4(inv); minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const pad = panelPad(), aw = innerWidth - pad.l - pad.r, ah = innerHeight - pad.t - pad.b;
  const zoom = Math.min(maxZoom, (aw * 2 * FH) / (innerHeight * (maxX - minX)), (ah * 2 * FH) / (innerHeight * (maxY - minY)));
  const wpp = (2 * FH) / (zoom * innerHeight);
  const right = new THREE.Vector3().setFromMatrixColumn(tmp.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(tmp.matrixWorld, 1);
  const mid = V(0, 0).copy(center).addScaledVector(right, (minX + maxX) / 2).addScaledVector(up, (minY + maxY) / 2);
  const target = mid.addScaledVector(right, -((pad.l - pad.r) / 2) * wpp).addScaledVector(up, ((pad.t - pad.b) / 2) * wpp);
  tween(target, target.clone().addScaledVector(dir, 80), zoom, ms);
}
let tw = null;
function tween(target, pos, zoom, ms) {
  if (!ms) { controls.target.copy(target); camera.position.copy(pos); camera.zoom = zoom; camera.updateProjectionMatrix(); controls.update(); return; }
  tw = { t0: performance.now(), ms, a: { t: controls.target.clone(), p: camera.position.clone(), z: camera.zoom }, b: { t: target, p: pos, z: zoom } };
}
function stepTween(now) {
  if (!tw) return;
  const k = Math.min(1, (now - tw.t0) / tw.ms), e = 1 - Math.pow(1 - k, 3);
  controls.target.lerpVectors(tw.a.t, tw.b.t, e);
  // posição: interpola a direção em torno do alvo para girar sem cortar pelo meio
  const da = tw.a.p.clone().sub(tw.a.t), db = tw.b.p.clone().sub(tw.b.t);
  const dir = da.normalize().lerp(db.normalize(), e).normalize();
  camera.position.copy(controls.target).addScaledVector(dir, 80);
  camera.zoom = tw.a.z + (tw.b.z - tw.a.z) * e; camera.updateProjectionMatrix();
  if (k >= 1) tw = null;
}
function overview(ms) {
  stopFollow();
  frame(X0, X1, Z0, Z1, { ms, h: mode === '3d' ? 3.6 : 0.6 });
}
function focusRoom(id, ms) {
  stopFollow();
  const r = ROOMS[id];
  frame(r.x[0], r.x[1], r.z[0], r.z[1], { ms, h: mode === '3d' ? 2.7 : 0.4 });
}
function focusAgent(a) {
  if (followedAgent) return; // abrir uma conversa não altera o enquadramento do seguimento
  const p = (a.walk ? a.stand.g : a.sit.g).position;
  frame(p.x - 3.4, p.x + 3.4, p.z - 2.6, p.z + 2.6, { maxZoom: 2.6 });
}

// ---------- issue #53: câmera segue o agente selecionado ----------
// Independente do popup de chat (chatAgent). Começa com um enquadramento
// suave (mesmo nível de zoom de focusRoom/frame, pela sala atual do agente)
// e depois só desloca alvo/posição pelo delta de movimento do agente a cada
// quadro, sem recalcular o zoom — assim um zoom manual (roda/pinça) durante
// o seguimento não é desfeito no próximo quadro.
let followedAgent = null, followPos = null;
function agentPos(a) { return (a.walk ? a.stand.g : a.sit.g).position; }
function startFollow(a) {
  followedAgent = a; followPos = agentPos(a).clone();
  setFollowSelected(a, true);
  const room = ROOMS[a.walk ? a.walk.to.room : a.seat.room], p = followPos;
  const w = (room.x[1] - room.x[0]) / 2, d = (room.z[1] - room.z[0]) / 2;
  frame(p.x - w, p.x + w, p.z - d, p.z + d, { h: mode === '3d' ? 2.7 : 0.4 });
}
function setFollowSelected(a, selected) {
  a.tag.classList.toggle('selected', selected);
  a.tag.querySelector('.pill').setAttribute('aria-pressed', String(selected));
}
function stopFollow() {
  if (!followedAgent) return;
  setFollowSelected(followedAgent, false);
  followedAgent = null;
  followPos = null;
  tw = null;
}
function toggleFollow(a) {
  const wasFollowing = followedAgent === a;
  stopFollow();
  // Issue #65: clicar no agente na cena também seleciona ele no rodapé/popup,
  // unificando as duas seleções antes independentes (#22/#29/#53). openChat
  // vem antes de startFollow: abrir o popup muda o layout disponível pra
  // cena (panelPad), e o enquadramento do seguimento precisa calcular o
  // zoom já considerando esse layout final, não o de antes do clique.
  if (!wasFollowing) { openChat(a, true); startFollow(a); }
}
// Issue #65: clicar no card do rodapé passa a também seguir o agente com a
// câmera, parado ou andando — unificado com a seleção na cena (toggleFollow).
function followFromCard(a) {
  openChat(a, true);
  if (followedAgent !== a) { stopFollow(); startFollow(a); }
}
function updateFollow() {
  if (!followedAgent || tw) return; // deixa a transição inicial terminar antes de passar a só acompanhar
  const p = agentPos(followedAgent);
  if (p.equals(followPos)) return;
  const delta = p.clone().sub(followPos);
  controls.target.add(delta); camera.position.add(delta);
  followPos.copy(p);
}
function rotate(step) {
  stopFollow(); // issue #53: giro é uma interação de câmera, desconecta o seguimento
  azimuth += step;
  const d = camera.position.clone().sub(controls.target);
  d.applyAxisAngle(new THREE.Vector3(0, 1, 0), step);
  tween(controls.target.clone(), controls.target.clone().add(d), camera.zoom, 450);
}

// Paredes cortadas pelo lado da câmera, para nunca esconder as salas.
function cutaway() {
  const d = camera.position.clone().sub(controls.target);
  walls.N.visible = d.z >= 0; walls.S.visible = d.z < 0; walls.W.visible = d.x >= 0; walls.E.visible = d.x < 0;
  if (mode === '2d') { walls.S.visible = walls.E.visible = true; walls.N.visible = walls.W.visible = true; }
}

// ---------- rótulos sobre as cabeças ----------
let filter = 'all';
// Selo "+N" (issue #38): agentes além das posições em pé ficam ocultos e são
// contados aqui, sobre o último da fila. Clicar aproxima a câmera da sala.
Object.values(POOLS).forEach((P) => {
  P.badge = document.createElement('div'); P.badge.className = 'tag queue-more'; P.badge.hidden = true;
  P.badge.innerHTML = '<button class="pill"><span></span></button>';
  P.badge.querySelector('.pill').onclick = () => focusRoom(P.room, 650);
  labels.append(P.badge);
});
function syncBadges() {
  Object.values(POOLS).forEach((P) => {
    const n = P.overflow.filter((s) => s.occupant && !s.occupant.walk).length, was = P.badge.hidden;
    P.badge.hidden = !n;
    if (!n) return;
    P.badge.querySelector('.pill span').textContent = `+${n} na fila`;
    P.badge.querySelector('.pill').setAttribute('aria-label', `Mais ${n} ${n === 1 ? 'agente' : 'agentes'} na fila: ${ROOMS[P.room].name}. Aproximar a sala`);
    if (was) P.badge._w = 0;
  });
}
const vv = new THREE.Vector3();
// Posiciona os rótulos sem sobreposição: o mais à frente fica sobre a cabeça; os demais sobem em degraus, sempre na vertical da própria cabeça, sem conector (D · Degrau).
let compact = null;
function placeLabels() {
  const wpp = (2 * FH) / (camera.zoom * innerHeight), c = wpp > 0.05;
  if (c !== compact) { compact = c; labels.classList.toggle('compact', c); AGENTS.forEach((a) => (a.tag._w = 0)); }
  const measure = (el, x, y) => {
    if (!el._w) { el._w = el.offsetWidth; el._h = el.offsetHeight; el._pw = el.querySelector('.pill').offsetWidth; }
    return { el, x: (x + 1) * innerWidth / 2, y: (1 - y) * innerHeight / 2, w: el._w, h: el._h };
  };
  const items = AGENTS.filter((a) => !a.tag.hidden).map((a) => {
    const fig = a.walk || a.seat.standing ? a.stand : a.sit;
    fig.anchor.getWorldPosition(vv).project(camera);
    return measure(a.tag, vv.x, vv.y);
  });
  Object.values(POOLS).forEach((P) => {
    if (P.badge.hidden) return;
    vv.copy(P.stands.at(-1).pos).setY(1.75).project(camera);
    items.push(measure(P.badge, vv.x, vv.y));
  });
  items.sort((p, q) => q.y - p.y);
  const placed = [];
  const vw = document.documentElement.clientWidth, clampX = (x, w) => Math.min(vw - w / 2 - 6, Math.max(w / 2 + 6, x));
  const free = (x, y, w, h) => y - h > 6 && placed.every((o) => Math.abs(x - o.x) >= (w + o.w) / 2 + 4 || y <= o.y - o.h - 3 || y - h >= o.y + 3);
  // D · Degrau (docs/design/escritorio-completo-voxel/DESIGN.md, "Rótulos
  // próximos"): o rótulo só sobe, sempre alinhado na vertical com a própria
  // cabeça — nunca desloca para o lado. Sem conector; a pílula tem um bico
  // (CSS, ::after) que aponta para a cabeça mesmo quando a borda da tela
  // empurra o rótulo (--tx).
  for (const it of items) {
    let best = null;
    for (let k = 0; k < 10 && !best; k++) { const x = clampX(it.x, it.w), y = it.y - k * (it.h + 3); if (free(x, y, it.w, it.h)) best = { x, y }; }
    best ??= { x: clampX(it.x, it.w), y: it.y };
    const pw = it.el._pw;
    it.el.style.setProperty('--tx', `${Math.min(pw - 10, Math.max(10, it.x - (best.x - pw / 2)))}px`);
    it.el.style.transform = `translate(${best.x}px,${best.y}px) translate(-50%,-100%)`;
    placed.push({ ...it, ...best });
  }
}
function labelContent(a) {
  a.tag._w = 0;
  a.tag.hidden = !agentsRevealed || (!a.walk && !!a.seat.overflow);
  const st = a.walk ? 'walking' : a.status;
  const act = a.tag.querySelector('.act');
  act.textContent = a.walk ? `A caminho: ${a.walk.dest}` : truncate(effectiveText(a), 60) || '';
  act.style.setProperty('--c', STATUS[st].c);
  a.tag.querySelector('.dot').style.setProperty('--c', activityIconColor(a, st));
  a.tag.querySelector('.pill').setAttribute('aria-label', `Seguir ${a.name} — ${STATUS[st].label}`);
  a.tag.classList.toggle('dim', filter !== 'all' && a.status !== filter);
  a.tag.classList.toggle('waiting', !a.walk && a.status === 'waiting');
  a.tag.classList.toggle('walking', !!a.walk);
  // Issue #22: no estado "ativo", a frase (.act) fica oculta por padrão —
  // só aparece com mouseover (.hovered, via pointermove no avatar 3D ou
  // :hover no CSS sobre a própria pílula) ou seleção na cena (.selected).
  // "Aguardando"/"a caminho" (.waiting/.walking) sempre
  // mostram, sem precisar de hover — classes já tratadas acima.
}

// ---------- painéis ----------
function avatar(p) {
  const r = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
  const long = p.style === 'long';
  return `<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${r(0, 0, 16, 16, '#efe6d6')}${long ? r(3, 3, 10, 10, p.hair) : ''}${r(4, 4, 8, 8, p.skin)}${r(4, 2, 8, 3, p.hair)}${p.style === 'bun' ? r(6, 0, 4, 2, p.hair) : ''}${r(5, 7, 2, 2, '#1d1f24')}${r(9, 7, 2, 2, '#1d1f24')}${p.glasses ? r(4, 6, 8, 1, '#22262c') : ''}${r(7, 10, 2, 1, '#9a5249')}${r(2, 12, 12, 4, p.shirt)}${p.collar ? r(6, 12, 4, 1, p.collar) : ''}</svg>`;
}
const el = (id) => document.getElementById(id);
function where(a) { return a.walk ? `A caminho: ${a.walk.dest}` : ROOMS[a.seat.room].name; }
function renderUI() {
  const n = { working: 0, waiting: 0, idle: 0 };
  AGENTS.forEach((a) => n[a.status]++);
  for (const k in n) { el(`c-${k}`).textContent = n[k]; el(`f-${k}`).textContent = n[k]; }
  el('f-all').textContent = AGENTS.length;
  // Salas pela localização atual de cada agente.
  const list = el('room-list'); list.innerHTML = '';
  Object.entries(ROOMS).forEach(([id, r]) => {
    const here = AGENTS.filter((a) => !a.walk && a.seat.room === id);
    const roomDesks = desks.filter((D) => D.room === id), free = roomDesks.filter((D) => !AGENTS.some((a) => a.desk === D)).length;
    const box = document.createElement('div'); box.className = 'room';
    const extra = roomDesks.length ? `${free} ${free === 1 ? 'mesa livre' : 'mesas livres'}` : r.note;
    box.innerHTML = `<button class="room-h" style="--c:${r.c}"><i></i><b>${r.name}</b><small>${here.length} agora · ${extra}</small></button>`;
    box.querySelector('.room-h').onclick = () => focusRoom(id, 650);
    here.forEach((a) => box.append(agentRow(a)));
    if (!here.length) { const e = document.createElement('div'); e.className = 'empty-row'; e.textContent = id === 'helio' ? 'Ninguém aguardando você' : id === 'lounge' ? 'Ninguém sem tarefa' : 'Ninguém na sala agora'; box.append(e); }
    list.append(box);
  });
  const walking = AGENTS.filter((a) => a.walk);
  if (walking.length) { const box = document.createElement('div'); box.className = 'room'; box.innerHTML = `<div class="room-h" style="--c:${STATUS.walking.c}"><i></i><b>Nos corredores</b><small>${walking.length}</small></div>`; walking.forEach((a) => box.append(agentRow(a))); list.append(box); }
  // Rodapé (issue #29): quem aguarda Hélio primeiro, depois quem trabalha
  // (inclui peerWaiting, já "working" no servidor), por último sem tarefa —
  // empate mantém a ordem de AGENTS (sort estável), sem ordenar por tempo,
  // para os cards não pularem a cada atualização. Agente a caminho conta
  // pelo grupo de destino (a.status já muda na saída, em moveTo/teleportTo).
  const CARD_GROUP = { waiting: 0, working: 1, idle: 2 };
  const cards = el('cards'); cards.innerHTML = '';
  const sortedAgents = AGENTS.map((a, i) => ({ a, i })).sort((p, q) => CARD_GROUP[p.a.status] - CARD_GROUP[q.a.status] || p.i - q.i).map(({ a }) => a);
  let prevGroup = null;
  sortedAgents.forEach((a) => {
    const st = a.walk ? 'walking' : a.status, b = document.createElement('button');
    const groupStart = prevGroup !== null && prevGroup !== a.status;
    prevGroup = a.status;
    b.className = ['card', filter !== 'all' && a.status !== filter ? 'dim' : '', a.status === 'idle' ? 'rest' : '', groupStart ? 'group-start' : ''].filter(Boolean).join(' ');
    b.style.setProperty('--c', STATUS[st].c);
    if (chatAgent === a) b.setAttribute('aria-current', 'true');
    b.setAttribute('aria-label', `${a.name}, ${STATUS[st].label}, ${where(a)}. Abrir conversa`);
    b.innerHTML = `<span class="av">${avatar(a.p)}</span><b></b><small class="a"><span class="st" style="--c:${STATUS[st].c}">${STATUS[st].label}</span><span class="t"></span></small><small class="w"></small>${st === 'working' || st === 'walking' ? '<span class="bar"><i></i></span>' : ''}`;
    b.querySelector('b').textContent = a.name; b.title = a.name;
    // Issue #22: no rodapé a frase (real ou fallback) aparece sempre que
    // possível, sem o ocultamento de hover da cena — truncada, com o texto
    // completo disponível no popup de conversa ao clicar (chatHeader()).
    b.querySelector('.a .t').textContent = a.walk ? `A caminho: ${a.walk.dest}` : a.status === 'idle' ? 'Sem tarefa no momento' : truncate(effectiveText(a), 70);
    b.querySelector('.w').textContent = `${a.role} · ${where(a)}`;
    b.onclick = () => followFromCard(a);
    cards.append(b);
  });
  AGENTS.forEach(labelContent);
  syncBadges();
  if (chatAgent) chatHeader(chatAgent);
}
function agentRow(a) {
  const st = a.walk ? 'walking' : a.status, b = document.createElement('button');
  b.className = 'agent-row' + (filter !== 'all' && a.status !== filter ? ' dim' : '');
  b.innerHTML = `<span class="av">${avatar(a.p)}</span><b></b><span class="st" style="--c:${STATUS[st].c}">${STATUS[st].label}</span><small></small>`;
  b.querySelector('b').textContent = a.name;
  const away = !a.walk && a.status !== 'working' ? `${a.seat.standing ? ' · em pé, na fila' : ''} · mesa em ${ROOMS[a.home].name}` : '';
  b.querySelector('small').textContent = (a.walk ? `A caminho: ${a.walk.dest}` : a.status === 'idle' ? 'Sem tarefa' : a.act) + away;
  b.setAttribute('aria-label', `${a.name}, ${STATUS[st].label}. Abrir conversa`);
  b.onclick = () => openChat(a, true);
  return b;
}
document.querySelectorAll('[data-filter]').forEach((b) => (b.onclick = () => {
  filter = filter === b.dataset.filter && b.classList.contains('counter') ? 'all' : b.dataset.filter;
  document.querySelectorAll('.filters [data-filter]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.filter === filter)));
  renderUI();
}));

// ---------- issue #62: cadastro -> agente na cena ----------
// A paleta (pele/cabelo/estilo/óculos/colarinho/manga) já vem PRONTA e GRAVADA
// no cadastro (profile.p, sorteada uma única vez pelo servidor na criação —
// ver shared/agent-palette.mjs e /registry/assign) e nunca é recalculada aqui.
// generatePalette() só entra como rede de segurança para uma entrada sem p.
// Sem camisa gravada, shirtFallback() dá uma cor provisória da paleta curada
// HUE_SHIRT (#41), trocada pela cor real do OpenBot em applyAvatarColor().
function shirtFallback(seedKey) {
  const hues = Object.values(HUE_SHIRT);
  let h = 0; for (let i = 0; i < seedKey.length; i++) h = (h * 31 + seedKey.charCodeAt(i)) >>> 0;
  return hues[h % hues.length];
}
// Chamado a cada pollStatus(), ANTES de applyRealStatus(list): uma entrada
// nova no cadastro entra pelo mesmo addAgent() da abertura da página e já
// recebe o status real na mesma leva.
function syncAgents(registryEntries) {
  if (!Array.isArray(registryEntries)) return;
  if (registryEntries.map(addAgent).some(Boolean)) { syncDesks(); renderUI(); }
  registryEntries.forEach(refreshNameAndRole);
}
// Nome e cargo vêm do OpenBot (o servidor grava no cadastro a cada sessão).
// Aqui só atualiza o texto na tela, casando pelo id.
function refreshNameAndRole(entry) {
  const a = entry?.id && AGENTS.find((x) => x.openbotId === entry.id);
  if (!a) return;
  const role = entry.profile?.role || a.role;
  if (entry.name && (entry.name !== a.name || role !== a.role)) {
    a.name = entry.name; a.role = role;
    a.tag.querySelector('.pill span').textContent = a.name;
    if (chatAgent === a) { el('chat-name').textContent = a.name; el('chat-role').textContent = a.role; }
  }
}

// Conversa (issue #61: histórico real + envio via relay fora de ?demo=1).
const isDemo = Q.get('demo') === '1';
const apiUrl = (path) => new URL(path, document.baseURI);
let chatAgent = null;
let chatHistory;
// Issue #68: a conversa abre rolada pro final; novas mensagens mantêm o
// scroll no final, a menos que o usuário tenha rolado pra cima de propósito.
let chatStickToBottom = true;
const chatSessionMsgs = new Map(); // agent.openbotId -> mensagens locais
const chatDeliveries = new Map(); // agent.openbotId -> { deliveryId, status }

function formatMsgTime(iso) {
  if (!iso) return 'agora';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

// Issue #64: o texto das mensagens vem de agentes/relay — fonte não confiável
// de conteúdo. `marked` converte negrito/itálico/links/listas/quebras de linha
// em HTML; `DOMPurify` sanitiza esse HTML antes de injetar no DOM, removendo
// qualquer `<script>`/handler de evento embutido no texto da mensagem.
marked.setOptions({ breaks: true, gfm: true });
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
});
function renderMessageHtml(text) {
  return DOMPurify.sanitize(marked.parse(text ?? ''));
}

function appendChatMessage(msgsEl, { role, text, createdAt, pending, error }) {
  const m = document.createElement('div');
  m.className = 'msg' + (role === 'user' ? ' me' : '') + (pending ? ' pending' : '') + (error ? ' error' : '');
  m.innerHTML = renderMessageHtml(text);
  const t = document.createElement('time');
  t.textContent = pending ? 'em andamento' : formatMsgTime(createdAt);
  m.append(t);
  msgsEl.append(m);
}

function renderChatMessages(a) {
  if (chatAgent !== a) return;
  const { messages: baseMessages, notice } = chatHistory;
  const msgs = el('chat-msgs');
  msgs.innerHTML = '';
  const projectedDeliveries = new Map(baseMessages
    .filter((message) => message.role === 'user' && message.deliveryId)
    .map((message) => [message.deliveryId, message]));
  const localMessages = (chatSessionMsgs.get(a.openbotId) || []).filter((message) => {
    const projected = projectedDeliveries.get(message.deliveryId);
    if (!projected || message.error) return true;
    if (message.role === 'user') return false;
    return !projected.turnId || !baseMessages.some((item) =>
      item.role === 'assistant' && item.turnId === projected.turnId && item.text === message.text);
  });
  const all = [...baseMessages, ...localMessages];
  if (all.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'chat-empty';
    empty.textContent = notice || `Nenhuma mensagem recente com ${a.name}. Escreva abaixo para iniciar.`;
    msgs.append(empty);
  } else {
    all.forEach((m) => appendChatMessage(msgs, m));
  }
  const delivery = chatDeliveries.get(a.openbotId);
  if (delivery) {
    appendChatMessage(msgs, { role: 'assistant', text: deliveryLabel(a, delivery.status), pending: true });
  }
  // Minimizada, .pbody fica display:none e scrollHeight é 0 — o restaurar
  // (botão .min) reaplica o scroll quando a conversa estava colada no final.
  if (chatStickToBottom) msgs.scrollTop = msgs.scrollHeight;
}
el('chat-msgs').addEventListener('scroll', () => {
  const m = el('chat-msgs');
  chatStickToBottom = m.scrollHeight - m.scrollTop - m.clientHeight < 24;
});

function deliveryLabel(a, status) {
  if (status === 'sending') return 'Enviando mensagem…';
  if (status === 'running') return `${a.name} está respondendo…`;
  return 'Mensagem na fila…';
}

function syncChatControls(a) {
  const sendBtn = el('chat-send');
  const hint = el('chat-hint');
  if (isDemo) {
    sendBtn.disabled = true;
    sendBtn.setAttribute('aria-disabled', 'true');
    hint.textContent = 'Modo demonstração · envio desabilitado';
    return;
  }
  const delivery = a ? chatDeliveries.get(a.openbotId) : null;
  if (delivery) {
    sendBtn.disabled = true;
    sendBtn.setAttribute('aria-disabled', 'true');
    hint.textContent = deliveryLabel(a, delivery.status);
  } else {
    sendBtn.disabled = false;
    sendBtn.setAttribute('aria-disabled', 'false');
    hint.textContent = 'Enter envia · Shift+Enter quebra linha';
  }
}

async function loadChatHistory(a) {
  const history = { messages: [], notice: 'Carregando histórico…' };
  chatHistory = history;
  renderChatMessages(a);
  try {
    const res = await fetch(apiUrl(`api/agents/${encodeURIComponent(a.openbotId)}/messages`), { cache: 'no-store' });
    const data = await res.json();
    if (res.ok) {
      history.messages = Array.isArray(data?.messages) ? data.messages : [];
      history.notice = '';
    } else {
      history.notice = data?.error || 'Histórico indisponível no momento.';
    }
  } catch {
    history.notice = 'Não foi possível carregar o histórico.';
  }
  if (chatHistory === history) renderChatMessages(a);
}

function pushSessionMsg(agentId, msg) {
  const list = chatSessionMsgs.get(agentId) || [];
  list.push(msg);
  chatSessionMsgs.set(agentId, list);
}

function finishDeliveryUI(a, msg) {
  const delivery = chatDeliveries.get(a.openbotId);
  chatDeliveries.delete(a.openbotId);
  pushSessionMsg(a.openbotId, { ...msg, deliveryId: delivery?.deliveryId });
  if (chatAgent === a) {
    renderChatMessages(a);
    syncChatControls(a);
    el('chat-announcement').textContent = msg.error ? msg.text : `Resposta de ${a.name}: ${msg.text}`;
  }
}

async function pollDelivery(a, deliveryId) {
  const maxAttempts = 125;
  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((r) => setTimeout(r, 1200));
    try {
      const res = await fetch(
        apiUrl(`api/agents/${encodeURIComponent(a.openbotId)}/deliveries/${encodeURIComponent(deliveryId)}`),
        { cache: 'no-store', signal: AbortSignal.timeout(12_000) },
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        finishDeliveryUI(a, { role: 'assistant', text: data?.error || 'Falha ao consultar resposta do agente.', error: true, createdAt: new Date().toISOString() });
        return;
      }
      if (data?.status === 'completed') {
        finishDeliveryUI(a, { role: 'assistant', text: data.answer || '(Sem resposta textual)', createdAt: new Date().toISOString() });
        return;
      }
      if (data?.status === 'failed') {
        finishDeliveryUI(a, { role: 'assistant', text: data.error || 'O agente não conseguiu concluir a resposta.', error: true, createdAt: new Date().toISOString() });
        return;
      }
      const cur = chatDeliveries.get(a.openbotId);
      if (cur && cur.deliveryId === deliveryId && data?.status && cur.status !== data.status) {
        cur.status = data.status;
        if (chatAgent === a) {
          syncChatControls(a);
          const pendingEl = el('chat-msgs').querySelector('.msg.pending');
          if (pendingEl) pendingEl.firstChild.textContent = deliveryLabel(a, cur.status);
        }
      }
    } catch {
      // Erro transitório de rede durante polling: continua tentando até o limite.
    }
  }
  finishDeliveryUI(a, { role: 'assistant', text: 'Tempo limite aguardando resposta do agente.', error: true, createdAt: new Date().toISOString() });
}

async function sendChatMessage() {
  if (isDemo || !chatAgent) return;
  const a = chatAgent;
  if (chatDeliveries.has(a.openbotId)) return;
  const input = el('chat-text');
  const text = input.value.trim();
  if (!text) return;

  input.value = '';
  const delivery = { deliveryId: null, status: 'sending' };
  chatDeliveries.set(a.openbotId, delivery);
  syncChatControls(a);

  const message = { role: 'user', text, createdAt: new Date().toISOString() };
  pushSessionMsg(a.openbotId, message);
  el('chat-announcement').textContent = '';
  renderChatMessages(a);

  let error;
  try {
    const res = await fetch(apiUrl(`api/agents/${encodeURIComponent(a.openbotId)}/messages`), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(12_000),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.deliveryId) {
      delivery.deliveryId = data.deliveryId;
      message.deliveryId = data.deliveryId;
      delivery.status = data.status || 'queued';
      if (chatAgent === a) {
        renderChatMessages(a);
        syncChatControls(a);
      }
      void pollDelivery(a, delivery.deliveryId);
      return;
    }
    error = data?.error || 'Não foi possível enviar a mensagem.';
  } catch {
    error = 'Falha de conexão ao enviar mensagem.';
  }
  finishDeliveryUI(a, { role: 'assistant', text: error, error: true, createdAt: new Date().toISOString() });
}

el('chat-send').onclick = sendChatMessage;
el('chat-text').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    sendChatMessage();
  }
});

function chatHeader(a) {
  const st = a.walk ? 'walking' : a.status;
  el('chat-av').innerHTML = avatar(a.p); el('chat-name').textContent = a.name; el('chat-role').textContent = a.role;
  el('chat-status').innerHTML = `<i class="dot" style="--c:${activityIconColor(a, st)}"></i>`;
  // Issue #22: o popup mostra o texto completo (sem truncar) — é o destino
  // da conversa aberta no painel ou no rodapé quando a frase é longa.
  const text = a.walk ? `a caminho: ${a.walk.dest}` : effectiveText(a);
  el('chat-status').append(`${STATUS[st].label}${a.status === 'idle' && !a.walk ? ' — pronto para ajudar' : text ? ' — ' + text : ''}`);
}
// Clique em agente: conversa já aberta para ele fica como está; sem conversa aberta, abre minimizada;
// aberta para outro agente, troca de agente mantendo o estado (minimizada ou não). expand: só para capturas por parâmetro.
function setMin(id, min) { const p = el(id); if (p.classList.contains('is-min') !== min) p.querySelector('.min').click(); }
function openChat(a, focus, expand = false) {
  const p = el('p-chat'), wasOpen = !p.hidden;
  if (wasOpen && chatAgent === a) { if (expand) setMin('p-chat', false); if (focus) requestAnimationFrame(() => focusAgent(a)); return; }
  if (chatAgent !== a) el('chat-text').value = ''; // rascunho é por conversa
  chatStickToBottom = true; // issue #68: toda conversa recém-aberta começa colada no final
  chatAgent = a; p.hidden = false;
  if (!wasOpen) setMin('p-chat', !expand);
  document.body.classList.add('chat-open');
  chatHeader(a);
  el('chat-announcement').textContent = '';
  el('chat-text').placeholder = `Escreva para ${a.name}…`;
  syncChatControls(a);
  if (isDemo) {
    const msgs = el('chat-msgs'); msgs.innerHTML = '';
    const add = (me, text) => { const m = document.createElement('div'); m.className = 'msg' + (me ? ' me' : ''); m.textContent = text; const t = document.createElement('time'); t.textContent = 'exemplo'; m.append(t); msgs.append(m); };
    add(false, `Olá, Hélio. Sou ${a.name}. Este histórico é só um exemplo visual da conversa.`);
    if (a.status === 'waiting') add(false, 'Exemplo de pedido: preciso da sua resposta para continuar.');
    add(true, 'Exemplo de mensagem sua.');
  } else {
    loadChatHistory(a);
  }
  renderUI();
  if (focus) requestAnimationFrame(() => focusAgent(a));
}
el('chat-close').onclick = () => { el('p-chat').hidden = true; chatAgent = null; document.body.classList.remove('chat-open'); renderUI(); };
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    // Issue #65: as duas seleções (câmera e popup) agora nascem juntas pelos
    // mesmos cliques (cena e rodapé), então um só Esc desfaz as duas.
    if (followedAgent) stopFollow();
    if (!el('p-chat').hidden) el('chat-close').click();
  } else if (e.defaultPrevented && e.code.startsWith('Arrow') && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    stopFollow(); // o OrbitControls já aplicou o pan de teclado
  }
});
document.querySelectorAll('.min').forEach((b) => (b.onclick = () => {
  const p = el(b.dataset.min), min = !p.classList.toggle('is-min');
  b.textContent = min ? '–' : '+'; b.setAttribute('aria-expanded', String(min));
  b.setAttribute('aria-label', (min ? 'Minimizar ' : 'Restaurar ') + (p.id === 'p-office' ? 'painel do escritório' : p.id === 'p-chat' ? 'conversa' : 'câmera'));
  // Issue #68: minimizada, #chat-msgs fica display:none (scrollHeight 0) —
  // ao restaurar, reaplica o scroll que renderChatMessages não conseguiu fazer.
  if (p.id === 'p-chat' && min && chatStickToBottom) {
    const msgs = el('chat-msgs'); msgs.scrollTop = msgs.scrollHeight;
  }
}));
function minimize(id) { const p = el(id); if (!p.classList.contains('is-min')) p.querySelector('.min').click(); }
// Issue #64: maximizar a conversa (sobretudo mobile/iOS, onde o popup fica
// pequeno demais pra ler com conforto), com volta ao tamanho normal no mesmo
// botão. Maximizar também desfaz a minimização, para o conteúdo ficar visível.
document.querySelectorAll('.max').forEach((b) => (b.onclick = () => {
  const p = el(b.dataset.max);
  if (p.classList.contains('is-min')) p.querySelector('.min').click();
  const max = p.classList.toggle('is-max');
  b.setAttribute('aria-pressed', String(max));
  b.setAttribute('aria-label', max ? 'Restaurar tamanho normal da conversa' : 'Maximizar conversa');
  b.textContent = max ? '⤡' : '⤢';
  if (chatStickToBottom) { const msgs = el('chat-msgs'); msgs.scrollTop = msgs.scrollHeight; }
}));

el('v-home').onclick = () => overview(650);
el('v-3d').onclick = () => { if (mode !== '3d') { mode = '3d'; applyMode(); overview(650); } };
el('v-2d').onclick = () => { if (mode !== '2d') { mode = '2d'; applyMode(); overview(650); } };
el('rot-l').onclick = () => rotate(Math.PI / 2);
el('rot-r').onclick = () => rotate(-Math.PI / 2);
el('z-in').onclick = () => tween(controls.target.clone(), camera.position.clone(), Math.min(controls.maxZoom, camera.zoom * 1.3), 250);
el('z-out').onclick = () => tween(controls.target.clone(), camera.position.clone(), Math.max(controls.minZoom, camera.zoom / 1.3), 250);
el('v-labels').onclick = (e) => { const on = labels.classList.toggle('off'); e.currentTarget.setAttribute('aria-pressed', String(!on)); };
// Issue #67 (revisão de Hélio): esconde só o indicador de carregamento — a
// cena (prédio) nunca ficou escondida; quem estava oculto eram os agentes
// (ver agentsRevealed/revealAgents), pra não saltarem da posição de exemplo
// pra posição real.
function hideLoading() { el('loading').hidden = true; }
// Demonstração só por parâmetro (?demo=1): não aparece na interface. Um passo a cada 8 s; tecla D adianta um passo.
if (Q.get('demo') === '1') {
  hideLoading(); // dados de exemplo já são a posição final, sem busca assíncrona
  setInterval(demoStep, 8000);
  addEventListener('keydown', (e) => { if ((e.key === 'd' || e.key === 'D') && !e.target.closest('textarea,input')) demoStep(); });
} else {
  // Status real (issue #17): consome /api/status (server/status-server.mjs, que já
  // fala com o ovo-bridge — ver PR #15) e reaplica a regra de sala do ADR 0001:
  // working fica na mesa da equipe, queued/blocked (precisa de você) vai para a
  // Sala do Hélio, ready/idle/stopped/unknown (sem tarefa) vai para o Lounge.
  const REAL_TO_LOCAL = { working: 'working', queued: 'waiting', ready: 'idle', unknown: 'idle' };
  const REAL_ACT = { working: 'Em atividade', waiting: 'Aguardando sua ação', idle: '' };
  const dataMode = el('data-mode');
  let live = false;
  function setLive(on) {
    if (live === on) return;
    live = on;
    dataMode.className = on ? 'live' : 'demo';
    dataMode.innerHTML = on ? '<i class="dot live"></i>Ao vivo' : '<i class="dot demo"></i>Prévia · dados de exemplo';
  }
  // Issue #42: na primeira resposta válida, posiciona direto no lugar certo
  // (mesa/Sala do Hélio/Lounge), sem caminhada — a troca de balde de status
  // de exemplo para o real não é uma transição de verdade, é a cena abrindo
  // já no estado correto. Trocas de status depois da carga inicial continuam
  // andando normalmente (moveTo).
  let firstRealApplied = false;
  function teleportTo(a, status, act) {
    const from = a.seat;
    if (from.occupant === a) releaseSeat(from);
    const to = seatOf(a, status);
    a.status = status; a.act = act;
    placeSit(a, to);
    rebalance(poolOfRoom(from.room));
    syncDesks();
  }
  // Issue #62: cadastro de agentes. `data.registryDiff` (server/status-
  // server.mjs) traz agentes reais ainda sem sala cadastrada (`unregistered`) e
  // agentes cadastrados que não existem mais no OpenBot (`missing`). A pergunta
  // é um diálogo do próprio app (decisão de Hélio de 09/12, spec de Design em
  // /var/lib/openbot/OpenBot/Shared/escritorio-issue-62/design-modal-cadastro.md),
  // não uma pergunta de chat. Só a 1ª carga/reload com dados reais abre o
  // diálogo sozinho; respostas adiadas voltam como pílula no cabeçalho.
  let registryDiff = { unregistered: [], missing: [] };
  let registryChecked = false;
  let registrySaving = false;
  const registryDecisions = new Map(); // agentId -> sala (novo) | 'keep'/'remove' (removido)
  // Salas que o servidor recusou com 409 (lotou entre abrir a janela e salvar):
  // valem como lotadas até a cena receber o agente novo no próximo poll.
  const roomsFullByServer = new Set();
  const scrim = el('registry-scrim'), dlg = el('p-registry'), regBody = el('registry-body');
  const regCount = el('registry-count'), regError = el('registry-error'), regInfo = el('registry-info');
  const regLater = el('registry-later'), regSave = el('registry-save'), regClose = el('registry-close');
  let regLaterIsClose = false; // 10/12: vira "Fechar" quando só resta o aviso de "já cadastrado".
  const regBanner = el('registry-banner'), regBannerText = el('registry-banner-text');
  const officeMin = el('p-office').querySelector('.min'), officeMinDot = el('office-min-dot');
  // Issue #62 (Revisão 2): minimizar/restaurar o escritório reaplica o ponto
  // e o complemento do aria-label de pendência, que o listener genérico de
  // ".min" (declarado antes deste bloco, sem acesso a este estado) acabou de sobrescrever.
  officeMin.addEventListener('click', () => updateRegistryBanner());
  const registryTotalCount = () => registryDiff.unregistered.length + registryDiff.missing.length;
  const registryAnsweredCount = () => {
    let n = 0;
    registryDiff.unregistered.forEach((a) => { if (registryDecisions.has(a.id)) n++; });
    registryDiff.missing.forEach((a) => { if (registryDecisions.has(a.id)) n++; });
    return n;
  };
  function roomFreeInfo(id) {
    const total = desks.filter((D) => D.room === id).length;
    const free = roomsFullByServer.has(id) ? 0 : desks.filter((D) => D.room === id && !AGENTS.some((a) => a.desk === D)).length;
    return { total, free };
  }
  // Issue #62 (decisão de Hélio, 09/12, comentário na issue): o seletor de
  // sala só oferece as 4 salas com mesa de trabalho (Sala do Hélio e Lounge
  // são lugares de espera/descanso, não opção de cadastro). A ocupação vem só
  // da leitura de `desks`/`AGENTS` já existentes — o modal nunca cria ou
  // remove mesa, isso é manual, fora da UI.
  const WORK_ROOMS = ['tech', 'bot', 'areas', 'cowork'];
  function escapeHtml(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
  function sortByName(list) { return [...list].sort((x, y) => x.name.localeCompare(y.name, 'pt-BR')); }
  function initialOf(name) { return escapeHtml((name.trim().charAt(0) || '?').toUpperCase()); }
  // Revisão 2 (Design, 09/12): salas livres primeiro, lotadas depois, cada
  // chip com um texto só ("Nome (ocupadas/total)", "· lotado" quando cheia).
  function roomChipsHtml(agentId) {
    const rooms = WORK_ROOMS.map((id) => {
      const r = ROOMS[id];
      const { total, free } = roomFreeInfo(id);
      const occupied = total - free;
      return { id, r, total, occupied, full: free <= 0 };
    });
    const ordered = [...rooms.filter((x) => !x.full), ...rooms.filter((x) => x.full)];
    const allFull = rooms.every((x) => x.full);
    const chips = ordered.map(({ id, r, total, occupied, full }) => {
      const checked = registryDecisions.get(agentId) === id;
      const text = full ? `${escapeHtml(r.name)} (${occupied}/${total}) · lotado` : `${escapeHtml(r.name)} (${occupied}/${total})`;
      const a11y = `${r.name}, ${occupied} de ${total} mesas${full ? ', lotado' : ''}`;
      return `<label class="chip room-chip${full ? ' is-disabled' : ''}" style="--c:${r.c}"><input type="radio" name="room-${agentId}" value="${id}" aria-label="${escapeHtml(a11y)}"${checked ? ' checked' : ''}${full ? ' disabled' : ''}><i></i><span>${text}</span></label>`;
    }).join('');
    return { chips, allFull };
  }
  function renderRegistryBody() {
    regBody.innerHTML = '';
    regLaterIsClose = false; regInfo.hidden = true;
    if (registryDiff.unregistered.length) {
      const sec = document.createElement('section'); sec.className = 'reg-group';
      sec.innerHTML = `<h3>Novos no OpenBot (${registryDiff.unregistered.length})</h3>`;
      // Revisão 2b (Design, 09/12): a ocupação é a mesma para todo o grupo —
      // a frase sobre pedir mudança de layout ao Tech aparece uma única vez,
      // depois do último cartão, nunca repetida por agente.
      const anyRoomFull = WORK_ROOMS.some((id) => roomFreeInfo(id).free <= 0);
      sortByName(registryDiff.unregistered).forEach((a) => {
        const dup = registryDiff.unregistered.filter((x) => x.name === a.name).length > 1;
        const headId = `reg-head-${a.id}`, qId = `reg-q-${a.id}`;
        const { chips, allFull } = roomChipsHtml(a.id);
        const row = document.createElement('div'); row.className = 'reg-row'; row.dataset.agentId = a.id;
        row.innerHTML = `<div class="reg-head"><span class="reg-avatar" aria-hidden="true">${initialOf(a.name)}</span><div><b id="${headId}">${escapeHtml(a.name)}</b><small>Agente novo no OpenBot</small>${dup ? '<small class="reg-dup">outro agente com o mesmo nome</small>' : ''}</div></div><p class="reg-q" id="${qId}">Em qual sala o ${escapeHtml(a.name)} vai trabalhar?</p><div class="reg-chips" role="radiogroup" aria-labelledby="${headId} ${qId}"${anyRoomFull ? ' aria-describedby="reg-layout-hint"' : ''}>${chips}</div>${allFull ? '<p class="reg-full-hint">Nenhuma sala com mesa livre.</p>' : ''}`;
        row.querySelectorAll('input[type=radio]').forEach((inp) => inp.addEventListener('change', () => { registryDecisions.set(a.id, inp.value); updateRegistryFooter(); }));
        sec.append(row);
      });
      if (anyRoomFull) {
        const hint = document.createElement('p'); hint.className = 'reg-layout-hint'; hint.id = 'reg-layout-hint';
        hint.textContent = 'Para abrir vaga em uma sala lotada, peça ao Tech uma mudança de layout.';
        sec.append(hint);
      }
      regBody.append(sec);
    }
    if (registryDiff.missing.length) {
      const sec = document.createElement('section'); sec.className = 'reg-group';
      sec.innerHTML = `<h3>Não estão mais no OpenBot (${registryDiff.missing.length})</h3>`;
      sortByName(registryDiff.missing).forEach((a) => {
        const roomName = ROOMS[a.room] ? ROOMS[a.room].name : a.room;
        const dec = registryDecisions.get(a.id);
        const row = document.createElement('div'); row.className = 'reg-row'; row.dataset.agentId = a.id;
        row.innerHTML = `<div class="reg-head"><span class="reg-avatar is-muted" aria-hidden="true">${initialOf(a.name)}</span><div><b>${escapeHtml(a.name)}</b><small>Não aparece mais no OpenBot · estava em ${escapeHtml(roomName)}</small></div></div><div class="reg-toggle" role="radiogroup" aria-label="Ação de cadastro para ${escapeHtml(a.name)}"><label class="chip"><input type="radio" name="rm-${a.id}" value="keep"${dec === 'keep' ? ' checked' : ''}>Manter</label><label class="chip"><input type="radio" name="rm-${a.id}" value="remove"${dec === 'remove' ? ' checked' : ''}>Remover do cadastro</label></div>`;
        row.querySelectorAll('input[type=radio]').forEach((inp) => inp.addEventListener('change', () => { registryDecisions.set(a.id, inp.value); updateRegistryFooter(); }));
        sec.append(row);
      });
      regBody.append(sec);
    }
    updateRegistryFooter();
  }
  function updateRegistryFooter() {
    const total = registryTotalCount(), answered = registryAnsweredCount();
    regCount.textContent = `${answered} de ${total} respondida${total === 1 ? '' : 's'}`;
    regSave.disabled = answered === 0 || registrySaving;
    regSave.textContent = registrySaving ? 'Salvando…' : `Salvar ${answered} resposta${answered === 1 ? '' : 's'}`;
    regSave.hidden = regLaterIsClose;
    regLater.textContent = regLaterIsClose ? 'Fechar' : 'Decidir depois';
  }
  // Revisão 2: a faixa só aparece com o diálogo fechado (adiado ou parcial).
  function updateRegistryBanner() {
    const total = registryTotalCount();
    const pending = total > 0 && dlg.hidden;
    regBanner.hidden = !pending;
    if (pending) {
      regBannerText.textContent = registryDiff.missing.length
        ? `${total} alteraç${total === 1 ? 'ão' : 'ões'} de cadastro pendente${total === 1 ? '' : 's'}`
        : `${total} agente${total === 1 ? '' : 's'} aguardando cadastro`;
    }
    const isMin = el('p-office').classList.contains('is-min');
    // Revisão 2b (Design, 09/12): o ponto só aparece minimizado — com o
    // painel aberto a própria faixa já avisa, o ponto duplicava o aviso.
    officeMinDot.hidden = !(pending && isMin);
    officeMin.setAttribute('aria-label', (isMin ? 'Restaurar' : 'Minimizar') + ' painel do escritório' + (pending ? `, ${total} cadastro${total === 1 ? '' : 's'} pendente${total === 1 ? '' : 's'}` : ''));
  }
  function registryTrapKeydown(e) {
    if (e.key === 'Escape') { e.preventDefault(); regLater.click(); return; }
    if (e.key !== 'Tab') return;
    const focusables = [...dlg.querySelectorAll('button, input:not([disabled])')].filter((n) => n.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0], last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  function openRegistryModal() {
    if (dlg.hidden) roomsFullByServer.clear(); // janela nova: ocupação volta a vir da cena
    renderRegistryBody();
    if (!dlg.hidden) return;
    scrim.hidden = false; dlg.hidden = false;
    updateRegistryBanner(); // Revisão 2: nunca junto com o diálogo aberto
    [...document.body.children].forEach((c) => { if (c !== scrim && c !== dlg) c.setAttribute('inert', ''); });
    document.addEventListener('keydown', registryTrapKeydown, true);
    const firstUnanswered = [...dlg.querySelectorAll('.reg-row')].find((row) => !row.querySelector('input:checked'));
    const target = (firstUnanswered && firstUnanswered.querySelector('input,button')) || regClose;
    requestAnimationFrame(() => target.focus());
  }
  function closeRegistryModal() {
    if (dlg.hidden) return;
    scrim.hidden = true; dlg.hidden = true;
    document.removeEventListener('keydown', registryTrapKeydown, true);
    [...document.body.children].forEach((c) => c.removeAttribute('inert'));
    updateRegistryBanner();
    (regBanner.hidden ? el('p-office') : regBanner).focus();
  }
  regLater.onclick = () => closeRegistryModal();
  regClose.onclick = () => regLater.click();
  // 10/12: um fetch de /registry/assign ou /registry/remove pode falhar (rede,
  // conexão caindo atrás de um refresh lento — issue #78) mesmo com a escrita
  // já concluída no servidor. Antes de tratar como falha de verdade, confere
  // o cadastro real (GET /api/status, sem custo — devolve o cache em memória)
  // para distinguir "não salvou" de "já estava salvo assim".
  async function fetchRegistrySnapshot() {
    try {
      const r = await fetch(new URL('api/status', document.baseURI), { cache: 'no-store' });
      if (!r.ok) return null;
      const data = await r.json();
      return Array.isArray(data.registry) ? data.registry : null;
    } catch { return null; }
  }
  async function alreadyApplied(id, room) {
    const registry = await fetchRegistrySnapshot();
    if (!registry) return false;
    const entry = registry.find((e) => e.id === id);
    return room === 'remove' ? !entry : !!entry && entry.room === room;
  }
  async function saveRegistryDecisions() {
    if (registrySaving) return;
    const entries = [...registryDecisions.entries()];
    if (!entries.length) return;
    registrySaving = true; updateRegistryFooter();
    const results = [];
    for (const [id, value] of entries) {
      const newAgent = registryDiff.unregistered.find((a) => a.id === id);
      const name = newAgent?.name || registryDiff.missing.find((a) => a.id === id)?.name;
      try {
        if (newAgent) {
          const r = await fetch(new URL('api/registry/assign', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agentId: id, name: newAgent.name, room: value }) });
          if (r.status === 409) {
            roomsFullByServer.add(value);
            registryDecisions.delete(id); // a escolha some e o chip volta desativado como "lotado"
            results.push({ id, ok: false, full: true, room: value });
            continue;
          }
          if (!r.ok) throw new Error();
          results.push({ id, ok: true, kind: 'assign', room: value, name: newAgent.name });
        } else if (value === 'remove') {
          const missingAgent = registryDiff.missing.find((a) => a.id === id);
          const r = await fetch(new URL('api/registry/remove', document.baseURI), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agentId: id }) });
          if (!r.ok) throw new Error();
          results.push({ id, ok: true, kind: 'remove', name: missingAgent.name });
        } else {
          results.push({ id, ok: true, kind: 'keep' }); // "Manter": nada a gravar, volta no próximo reload enquanto continuar ausente.
        }
      } catch {
        if (await alreadyApplied(id, newAgent ? value : 'remove')) {
          results.push({ id, ok: true, already: true, kind: newAgent ? 'assign' : 'remove', room: value, name });
        } else {
          results.push({ id, ok: false });
        }
      }
    }
    registrySaving = false;
    const ok = results.filter((r) => r.ok), failed = results.filter((r) => !r.ok), already = ok.filter((r) => r.already);
    ok.forEach((r) => {
      registryDecisions.delete(r.id);
      registryDiff.unregistered = registryDiff.unregistered.filter((a) => a.id !== r.id);
      registryDiff.missing = registryDiff.missing.filter((a) => a.id !== r.id);
    });
    const fullRooms = [...new Set(failed.filter((r) => r.full).map((r) => ROOMS[r.room].name))];
    regError.textContent = fullRooms.length
      ? `${fullRooms.join(', ')} lotou enquanto a janela estava aberta. Escolha outra sala.`
      : 'Não consegui salvar. Suas escolhas continuam aqui.';
    regError.hidden = !failed.length;
    if (!failed.length && !already.length && registryTotalCount() === 0) {
      closeRegistryModal();
    } else {
      renderRegistryBody(); updateRegistryBanner();
      // O aviso de "já cadastrado" é informativo, não um erro a corrigir: se
      // não sobrou mais nada para responder, a única ação que faz sentido é
      // fechar — renderRegistryBody() já limpou regInfo/regLaterIsClose acima.
      if (already.length) {
        const names = [...new Set(already.map((r) => r.name))].join(', ');
        regInfo.textContent = already.length === 1
          ? `${names} já estava cadastrado no servidor — nada para salvar.`
          : `${names} já estavam cadastrados no servidor — nada para salvar.`;
        regInfo.hidden = false;
        if (!failed.length && registryTotalCount() === 0) { regLaterIsClose = true; updateRegistryFooter(); }
      }
    }
    if (ok.length === 1 && ok[0].kind !== 'keep' && !ok[0].already) {
      const r = ok[0];
      toast(r.kind === 'assign' ? `${r.name} entrou em ${ROOMS[r.room].name}` : `${r.name} saiu do cadastro`);
      if (r.kind === 'assign') focusRoom(r.room, 650);
    } else if (ok.length > already.length + (ok.some((r) => r.kind === 'keep') ? 1 : 0) && ok.length - already.length > 1) {
      toast(`Cadastro atualizado: ${ok.length - already.length} alterações`);
    }
  }
  regSave.onclick = saveRegistryDecisions;
  regBanner.onclick = () => openRegistryModal();
  function initRegistry(diff) {
    registryDiff = diff || { unregistered: [], missing: [] };
    if (registryTotalCount() > 0) openRegistryModal();
  }
  function applyRealStatus(list) {
    const isFirstLoad = !firstRealApplied;
    // Um agente com problema não pode travar a atualização dos demais (issue #38).
    list.forEach(({ id, name, status, avatarHue, avatarColor, activityText, activityAt }) => { try {
      const a = AGENTS.find((x) => x.openbotId === id);
      if (!a) return;
      applyAvatarColor(a, avatarHue, avatarColor); // issue #41: independente da posição/sala
      applyActivityText(a, activityText, activityAt); // issue #22: idem
      const local = REAL_TO_LOCAL[status] || 'idle';
      if (a.walk) return; // em trânsito: o próximo poll reavalia quando chegar
      if (a.status === local) {
        // Mesmo balde de status (ex.: o balde de exemplo já era "waiting" e o
        // real também caiu em "waiting"): não há sala para mudar, mas o texto
        // da atividade ainda precisa refletir o dado real, não o de exemplo.
        if (a.act !== REAL_ACT[local]) { a.act = REAL_ACT[local]; renderUI(); }
        return;
      }
      if (isFirstLoad) teleportTo(a, local, REAL_ACT[local]); else moveTo(a, local, REAL_ACT[local]);
    } catch (err) { console.error(`Status real de ${name} não aplicado:`, err); } });
    firstRealApplied = true;
    setLive(true);
    renderUI();
  }
  async function pollStatus() {
    try {
      // Caminho relativo à base do documento: um fetch absoluto ('/api/status')
      // ignora qualquer prefixo de deploy (ex.: /escritorio-dev/pr-19/) e sempre
      // resolve para a raiz do domínio, causando 404 silencioso (mascarado pelo
      // catch abaixo) em qualquer ambiente que não sirva a app na raiz.
      const res = await fetch(new URL('api/status', document.baseURI), { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.agents) && data.agents.length) {
          syncAgents(data.registry);
          applyRealStatus(data.agents);
          if (!registryChecked) { registryChecked = true; initRegistry(data.registryDiff); }
        }
      }
    } catch { /* bridge/status server fora do ar: mantém a última posição conhecida */ }
    // Revela os agentes depois da 1ª tentativa, com sucesso ou não — senão o
    // indicador de carregamento ficaria preso pra sempre se o bridge estiver
    // fora do ar. O prédio já estava visível desde o início.
    revealAgents();
    hideLoading();
  }
  pollStatus();
  setInterval(pollStatus, 5000);
}
// Rodapé: roda do mouse rola na horizontal; setas ‹ › avançam uma página; somem quando todos os cartões cabem.
{
  const cards = el('cards'), dock = cards.parentElement, prev = el('dock-prev'), next = el('dock-next');
  const sync = () => {
    const max = cards.scrollWidth - cards.clientWidth;
    dock.classList.toggle('fits', max <= 1);
    prev.disabled = cards.scrollLeft <= 1; next.disabled = cards.scrollLeft >= max - 1;
  };
  const page = (dir) => cards.scrollBy({ left: dir * Math.max(200, cards.clientWidth * 0.85) });
  prev.onclick = () => page(-1); next.onclick = () => page(1);
  cards.addEventListener('wheel', (e) => {
    if (cards.scrollWidth <= cards.clientWidth) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    e.preventDefault(); cards.scrollBy({ left: d * (e.deltaMode === 1 ? 40 : 1), behavior: 'instant' });
  }, { passive: false });
  cards.addEventListener('scroll', sync, { passive: true });
  addEventListener('resize', sync);
  new MutationObserver(sync).observe(cards, { childList: true });
  requestAnimationFrame(sync);
}
let toastT;
function toast(t) { const x = el('toast'); x.textContent = t; x.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => x.classList.remove('show'), 2600); }

// Clique no avatar seleciona o agente na cena.
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const pointers = new Map();
let dragOrigin, pinchCenter, hadMultiplePointers;
const pointerPoint = (e) => [e.clientX, e.clientY];
const moved = (origin, point) => Math.hypot(point[0] - origin[0], point[1] - origin[1]) >= 6;
function midpoint() {
  const [a, b] = pointers.values();
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}
function hit(e) { ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  const h = ray.intersectObjects(clickables, false).find((i) => shown(i.object)); return h && h.object.userData.agent; }
function hitRoom() { const h = ray.intersectObjects(roomLabels, false)[0]; return h && h.object.userData.room; }
renderer.domElement.addEventListener('wheel', () => { if (followedAgent) tw = null; }, { capture: true, passive: true });
renderer.domElement.addEventListener('pointerdown', (e) => {
  const point = pointerPoint(e);
  pointers.set(e.pointerId, point);
  if (pointers.size === 1) {
    dragOrigin = point;
    hadMultiplePointers = false;
  } else {
    hadMultiplePointers = true;
    pinchCenter = pointers.size === 2 ? midpoint() : null;
    if (followedAgent) tw = null;
  }
});
function endPointer(e) {
  if (!pointers.has(e.pointerId)) return;
  const point = pointerPoint(e);
  if (e.type === 'pointerup') {
    if (pointers.size === 2 && pinchCenter) {
      // Os dedos emitem eventos separados. No fim da pinça, o deslocamento
      // do centro distingue o pan da mudança de distância entre os dedos.
      pointers.set(e.pointerId, point);
      if (moved(pinchCenter, midpoint())) stopFollow();
    } else if (pointers.size === 1 && moved(dragOrigin, point)) {
      stopFollow();
    } else if (!hadMultiplePointers && e.button === 0) {
      const a = hit(e), room = a ? null : hitRoom();
      if (a) toggleFollow(a);
      else if (room) focusRoom(room, 650);
      else stopFollow();
    }
  }
  pointers.delete(e.pointerId);
  pinchCenter = null;
  if (pointers.size === 1) dragOrigin = pointers.values().next().value;
}
renderer.domElement.addEventListener('pointerup', endPointer);
renderer.domElement.addEventListener('pointercancel', endPointer);
// Issue #22: mouseover no avatar 3D revela a frase de atividade (.hovered),
// igual ao mouseover na própria pílula do rótulo (CSS :hover, src/style.css).
let hoveredAgent = null;
function setHovered(a) {
  if (a === hoveredAgent) return;
  hoveredAgent?.tag.classList.remove('hovered');
  hoveredAgent = a || null;
  hoveredAgent?.tag.classList.add('hovered');
}
renderer.domElement.addEventListener('pointermove', (e) => {
  if (pointers.size) {
    if (pointers.has(e.pointerId)) {
      const point = pointerPoint(e);
      pointers.set(e.pointerId, point);
      if (pointers.size === 1 && moved(dragOrigin, point)) stopFollow();
    }
    return;
  }
  const a = hit(e);
  renderer.domElement.style.cursor = a || hitRoom() ? 'pointer' : '';
  setHovered(a);
});

const clock = () => (el('clock').textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
clock(); setInterval(clock, 10000);

function resize() {
  const aspect = innerWidth / innerHeight;
  Object.assign(camera, { left: -FH * aspect, right: FH * aspect, top: FH, bottom: -FH });
  camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', () => { resize(); });
resize(); applyMode(); renderUI();

// Estado inicial por parâmetro (para capturas reproduzíveis).
if (mobile || Q.get('min') === 'office') minimize('p-office');
if (Q.get('min') === 'all') { minimize('p-office'); minimize('p-cam'); }
overview(0);
if (Q.get('focus')) focusRoom(Q.get('focus'), 0);
if (Q.get('chat')) { openChat(byId[Q.get('chat')], false, true); if (Q.get('chatmin')) minimize('p-chat'); focusAgent(byId[Q.get('chat')]); if (tw) { stepTween(tw.t0 + tw.ms); } }
if (Q.get('walk')) { const [id, st] = Q.get('walk').split(':'); const a = byId[id]; moveTo(a, st, st === 'working' ? a.work || a.act : 'Aguardando sua aprovação'); const t = +(Q.get('t') || 2.5); for (let i = 0; i < t * 30; i++) a.walk && stepWalk(a, 1 / 30); }
window.__office = { renderer, scene, camera, controls, AGENTS, POOLS, desksIn: (room) => desks.filter((D) => D.room === room).length, moveTo, focusRoom, overview, openChat, rotate, setMode: (m) => { mode = m; applyMode(); overview(0); }, get tw() { return tw; }, get followedAgent() { return followedAgent; }, checkRoutes, obstacles };

let last = 0, prev = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.25, (now - prev) / 1000); prev = now;
  if (now - last > 120) { last = now; screens.forEach((s) => s.live && drawScreen(s, now / 1000)); }
  if (!Q.has('freeze')) AGENTS.forEach((a) => a.walk && stepWalk(a, dt));
  if (!Q.has('freeze')) leds.forEach((l) => { const n = Math.floor(now / (110 / l.rate)) + l.k, h = ((n * 2654435761) >>> 0) / 4294967296; l.m.material = h < l.busy ? ledMat[l.c] : ledOff; });
  stepTween(now);
  updateFollow(); // issue #53
  controls.update();
  cutaway();
  renderer.render(scene, camera);
  placeLabels();
});
