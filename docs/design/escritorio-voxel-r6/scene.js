// Escritório OpenBot — prévia de design do escritório completo em voxel (Three.js/WebGL).
// Não é a implementação. Pessoas, status e atividades são DADOS DE EXEMPLO; nada é lido nem enviado.
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

const Q = new URLSearchParams(location.search);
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
  helio:  { name: 'Sala do Hélio', x: [-17, -6],  z: [-11, -4.5], c: '#e08a2c', door: -11.5, aisle: -5.3, note: 'mesa do Hélio · 5 lugares de espera' },
  bot:    { name: 'Sala do Bot',   x: [-6, 1],    z: [-11, -4.5], c: '#7b5ea7', door: -2.5,  aisle: -5.3, note: '1 mesa' },
  lounge: { name: 'Lounge',        x: [1, 17],    z: [-11, -4.5], c: '#b8453a', door: 6,     aisle: -5.3, note: '12 lugares' },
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
// Obstáculos que ninguém pode atravessar ao andar (conferidos pelo roteiro de QA em __office.checkRoutes()).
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
function desk(room, x, z, r, opts = {}) {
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
// Tela em repouso (issue #22): ligada e parada, sem animação — o agente está na mesa sem atividade recente.
const screenRest = new THREE.MeshBasicMaterial({ map: canvasTex(160, 96, (g) => { g.fillStyle = '#16303b'; g.fillRect(0, 0, 160, 96); g.fillStyle = '#21495a'; g.fillRect(0, 0, 160, 10); g.fillRect(0, 10, 30, 86); [70, 96, 52, 84, 40].forEach((w, i) => { g.fillStyle = '#2c6273'; g.fillRect(38, 18 + i * 13, w, 6); }); }) });
function setDesk(D, state) {
  D.s.live = state === 'on';
  D.screen.material = D.s.live ? D.s.on : state === 'rest' ? screenRest : screenOff;
  if (state === 'rest') state = 'on';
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
  const tex = new THREE.TextureLoader().load('./assets/quadro-savana.png'); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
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
B(scene, [0.3, 0.02, 0.2], [-11.9, 0.46, -7.95], '#7fbf8f', false); cyl(scene, 0.06, 0.12, [-11.2, 0.51, -7.85], '#e8e3d9', 10); B(scene, [0.12, 0.12, 0.12], [-11.2, 0.63, -7.85], '#5fa35a');
floorLamp(-16.3, -10.3); plant(-7.0, -10.3, 1.3); plant(-16.3, -5.4, 0.9, '#c9744f');
B(scene, [1.6, 0.55, 0.42], [-7.2, 0.28, -5.6], '#6b4f3a'); B(scene, [1.6, 0.04, 0.44], [-7.2, 0.57, -5.6], '#8a6a4a');

// ---------- 2) Sala do Bot ----------
B(walls.N, [3.2, 1.5, 0.05], [-1.2, 1.7, Z0 + 0.04], '#3a4049');
B(walls.N, [3.05, 1.36, 0.02], [-1.2, 1.7, Z0 + 0.07], '#f3efe6', false);
[[-2.3, 0.5, '#3d7fb8'], [-1.8, 0.75, '#e07a4f'], [-1.3, 0.6, '#4fa36b'], [-0.8, 0.9, '#e0b84f']].forEach(([x, h, c]) => B(walls.N, [0.3, h, 0.02], [x, 1.15 + h / 2, Z0 + 0.09], c, false));
bookshelf(-4.5, -10.75, 0);
rug(-2.5, -8.2, 4.2, 3, '#7b5ea7', '#5f4787');
const botDesk = desk('bot', -2.5, -8.8, Math.PI, { wide: true, top: '#6b4a32', items: ['books', 'lamp', 'mug'], chair: '#3b2f4a', via: (e) => [[-5.2, e.z]] });
chair(scene, -3.1, -7.4, Math.PI + Math.PI, '#5a5f68'); chair(scene, -1.9, -7.4, Math.PI * 2, '#5a5f68');
plant(0.4, -10.4, 1.2); plant(-5.5, -5.2, 0.9, '#c9744f'); cabinet(0.45, -6.2, -Math.PI / 2);

// ---------- 3) Lounge: sofás vermelhos, máquinas de salgadinho e de bebida, pingue-pongue, cantinho do café ----------
// Luzes que piscam (máquinas e servidores): cada LED é uma malha própria fora do "bake", trocando entre aceso e apagado.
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
roundTable(9.5, -8, 0.6); cyl(scene, 0.05, 0.1, [9.3, 0.53, -8.1], '#3d7fb8', 10); cyl(scene, 0.05, 0.1, [9.7, 0.53, -7.9], '#e9e4da', 10);
roundTable(14.6, -8.5, 0.45); pouf(16.3, -9.0, '#8a93a0'); pouf(12.8, -10.4, '#5f6875');
plant(16.4, -10.5, 1.3); plant(7.2, -10.5, 1.1, '#c9744f'); plant(1.55, -5.4, 0.9); // r6: saiu a planta em (16.4, -5.4), que ficava no caminho da poltrona leste até o corredor

// ---------- 4) Tech Team ----------
const techVia = (e) => (e.z > 1.2 ? [[-14.7, e.z]] : []);
// Rack de servidores no lugar da estante: 2 gabinetes com servidores de 1U a 4U e LEDs piscando (verde = ligado, azul = rede, âmbar = disco).
function serverRack(x, z, r) {
  const k = group(scene, x, z, r);
  for (const cx of [-0.42, 0.42]) {
    B(k, [0.8, 2.05, 0.72], [cx, 1.025, 0], '#23272d');
    B(k, [0.82, 0.06, 0.74], [cx, 2.06, 0], '#1a1d22'); for (let i = 0; i < 5; i++) B(k, [0.6, 0.012, 0.02], [cx, 2.095, -0.25 + i * 0.12], '#3a3f46', false);
    for (const sx of [-1, 1]) B(k, [0.04, 1.86, 0.02], [cx + sx * 0.36, 1.02, 0.365], '#4a5058', false);
    let y = 0.12;
    const units = [2, 1, 1, 2, 1, 4, 1, 1, 2, 1, 2];
    units.forEach((u, i) => {
      const h = u * 0.135, top = y + h; if (top > 1.95) return;
      if (i === 5 && cx > 0) { B(k, [0.66, h - 0.02, 0.02], [cx, y + h / 2, 0.36], '#15181c', false); for (let j = 0; j < 4; j++) B(k, [0.6, 0.008, 0.01], [cx, y + 0.08 + j * 0.12, 0.372], '#2b3036', false); y = top; return; } // painel cego
      B(k, [0.68, h - 0.02, 0.03], [cx, y + h / 2, 0.36], i % 3 ? '#3a4049' : '#2f353c', false);
      for (let j = 0; j < (u > 1 ? 6 : 4); j++) B(k, [0.05, Math.min(0.05, h * 0.4), 0.01], [cx - 0.12 + j * 0.06, y + h / 2, 0.378], '#1c2025', false); // gavetas de disco
      const ly = y + h / 2, lz = 0.38;
      led(k, cx - 0.28, ly, lz, 'g', { rate: 2.5, busy: 0.95 });
      led(k, cx - 0.2, ly, lz, 'b', { rate: 0.12 + rnd() * 0.1, busy: 0.55 });
      led(k, cx + 0.26, ly, lz, 'a', { rate: 0.18 + rnd() * 0.12, busy: 0.35 });
      if (u > 1) led(k, cx + 0.26, ly - 0.06, lz, 'g', { rate: 0.1 + rnd() * 0.08, busy: 0.6 });
      y = top + 0.01;
    });
    led(k, cx, 1.99, 0.37, 'g', { w: 0.06, h: 0.025, rate: 3, busy: 1 }); // energia do gabinete
  }
  B(k, [0.08, 1.7, 0.08], [0.0, 1.02, 0.33], '#2b5f8a'); // calha de cabos azuis entre os gabinetes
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
const D_ = {};
D_.design = desk('tech', -12.9, 0.78, Math.PI, { items: ['mug', 'papers', 'plant'], via: techVia });
D_.dev = desk('tech', -11.55, 0.78, Math.PI, { items: ['books', 'mug'], via: techVia });
D_.qa = desk('tech', -12.9, 1.62, 0, { items: ['papers', 'lamp'], via: techVia });
D_.devops = desk('tech', -11.55, 1.62, 0, { items: ['mug', 'plant'], via: techVia });
D_.tech = desk('tech', -8.4, 0.25, Math.PI, { items: ['books', 'lamp', 'mug'] });
B(scene, [2.7, 0.04, 0.06], [-12.22, 0.98, 1.2], '#c9ced6'); // divisória baixa entre as mesas do pod
roundTable(-8.6, 3.9, 0.6, 0.74, '#e1c597');
[[-8.6, 3.05], [-7.75, 4.3], [-9.45, 4.3]].forEach(([x, z]) => chair(scene, x, z, faceTo(x, z, -8.6, 3.9)));
plant(-16.4, -1.9, 1.2); plant(-7.1, 6.0, 1.1, '#c9744f'); plant(-16.4, 6.0, 0.9); cabinet(-7.2, -1.85, Math.PI);

// ---------- 5) Áreas: Financeiro + 5 vagas ----------
const areasVia = (e) => (e.z > 1.2 ? [[2.4, e.z]] : []);
const areaDesks = [
  desk('areas', -2.4, 0.78, Math.PI, { items: ['papers', 'mug', 'books'], via: areasVia }),
  desk('areas', -1.05, 0.78, Math.PI, { via: areasVia }), desk('areas', 0.3, 0.78, Math.PI, { via: areasVia }),
  desk('areas', -2.4, 1.62, 0, { via: areasVia }), desk('areas', -1.05, 1.62, 0, { via: areasVia }), desk('areas', 0.3, 1.62, 0, { via: areasVia }),
];
D_.financeiro = areaDesks[0];
B(scene, [4.0, 0.04, 0.06], [-1.05, 0.98, 1.2], '#c9ced6');
cabinet(2.9, 4.6, -Math.PI / 2); cabinet(2.9, 5.3, -Math.PI / 2); plant(-4.4, 6.0, 1.0); plant(2.9, -1.9, 0.9, '#c9744f');
B(scene, [1.6, 0.9, 0.5], [-3.6, 0.45, 6.0], '#e8e3d9'); B(scene, [0.6, 0.35, 0.45], [-3.9, 1.08, 6.0], '#c9cfd5'); B(scene, [0.4, 0.04, 0.3], [-3.9, 1.27, 5.95], '#3a3f46');

// ---------- 6) Coworking: 10 mesas ----------
const cwVia = (e) => (e.z > 1.2 ? [[14.4, e.z]] : []);
const cwDesks = [];
for (const [z, r] of [[0.78, Math.PI], [1.62, 0]]) for (let i = 0; i < 5; i++) cwDesks.push(desk('cowork', 7.3 + i * 1.35, z, r, { via: cwVia, items: i === 0 && r ? ['books', 'mug'] : i === 1 && r ? ['plant', 'papers'] : i === 2 && r ? ['mug', 'lamp'] : [] }));
D_.curador = cwDesks[0]; D_.domus = cwDesks[1]; D_.whatsapp = cwDesks[2];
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
function sitFigure(p) {
  const g = new THREE.Group(); scene.add(g);
  for (const sx of [-1, 1]) {
    B(g, [0.15, 0.08, 0.22], [sx * 0.09, 0.04, -0.38], p.shoes || '#26292e');
    B(g, [0.14, 0.4, 0.14], [sx * 0.09, 0.28, -0.34], p.pants);
    B(g, [0.15, 0.15, 0.44], [sx * 0.09, 0.555, -0.14], p.pants);
    B(g, [0.1, 0.26, 0.12], [sx * 0.24, 0.93, 0.07], p.shirt);
    B(g, [0.1, 0.1, 0.3], [sx * 0.24, 0.8, -0.08], p.sleeve || p.skin);
    B(g, [0.09, 0.08, 0.1], [sx * 0.22, 0.8, -0.27], p.skin);
  }
  B(g, [0.38, 0.44, 0.22], [0, 0.85, 0.07], p.shirt);
  if (p.collar) B(g, [0.2, 0.05, 0.02], [0, 1.045, -0.045], p.collar, false);
  B(g, [0.14, 0.05, 0.1], [0, 1.095, 0.06], p.skin);
  return { g, anchor: head(g, p, 1.27, 0.05) };
}
function standFigure(p) {
  const g = new THREE.Group(); scene.add(g); const legs = [], arms = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(sx * 0.09, 0.8, 0); g.add(leg); legs.push(leg);
    B(leg, [0.14, 0.72, 0.14], [0, -0.38, 0], p.pants); B(leg, [0.15, 0.08, 0.22], [0, -0.76, -0.03], p.shoes || '#26292e');
    const arm = new THREE.Group(); arm.position.set(sx * 0.24, 1.24, 0); g.add(arm); arms.push(arm);
    B(arm, [0.1, 0.42, 0.12], [0, -0.2, 0], p.sleeve || p.shirt); B(arm, [0.09, 0.09, 0.1], [0, -0.45, 0], p.skin);
  }
  B(g, [0.38, 0.48, 0.22], [0, 1.04, 0], p.shirt);
  if (p.collar) B(g, [0.2, 0.05, 0.02], [0, 1.255, -0.115], p.collar, false);
  B(g, [0.14, 0.05, 0.1], [0, 1.305, 0], p.skin);
  g.visible = false;
  return { g, legs, arms, anchor: head(g, p, 1.48, 0) };
}

// ---------- agentes (aparência, status e atividades: EXEMPLOS) ----------
// ---------- issue #22: indicador "em atividade agora" × "na mesa sem atividade recente" (alternativas A–D, só por parâmetro) ----------
// ?indicador=pulso|tons|anel|icone escolhe a alternativa; sem o parâmetro a prévia fica como a r5 (sem distinção).
// ?resumo=1 troca as atividades curtas por resumos longos de exemplo (espaço do item 2 da issue).
const INDS = ['pulso', 'tons', 'anel', 'icone'];
let indMode = INDS.includes(Q.get('indicador')) ? Q.get('indicador') : (Q.get('alternativas') === 'indicador' ? 'pulso' : '');
const WIN = 10; // min: janela STATUS_WINDOW do ADR 0001
const ind = (a) => (!indMode || a.walk || a.status !== 'working' ? '' : a.recent ? 'recent' : 'live');
const actText = (a, short, allowSummary = true) => (ind(a) === 'recent' ? `${short ? 'Sem' : 'Na mesa · sem'} atividade há ${a.recent} min` : allowSummary && Q.get('resumo') === '1' && a.status === 'working' && a.long ? a.long : a.act);
const indLabel = (a, st) => (ind(a) === 'recent' ? 'Na mesa' : ind(a) === 'live' ? 'Em atividade' : STATUS[st].label);
const indDot = (a, st) => `<i class="dot ${ind(a)}" style="--c:${STATUS[st].c};--p:${a.recent ? (WIN - a.recent) / WIN : 1}"></i>`;
const STATUS = { working: { label: 'Trabalhando', c: '#1f9e94' }, waiting: { label: 'Precisa de você', c: '#e08a2c' }, idle: { label: 'Sem tarefa', c: '#8a93a0' }, walking: { label: 'A caminho', c: '#5b7bd5' } };
const AGENTS = [
  { id: 'bot', name: 'Bot', role: 'Gerência', home: 'bot', status: 'working', act: 'Coordenando as equipes', long: 'Distribuindo os pedidos de hoje entre as equipes', p: { shirt: '#7b5ea7', pants: '#2c2838', skin: '#e2b48c', hair: '#2b2b30', style: 'short', collar: '#efe9f5' } },
  { id: 'tech', name: 'Tech', role: 'Tech Lead', home: 'tech', status: 'working', act: 'Revisando plano', recent: 6, long: 'Revisando o plano da issue #22 com Dev e QA antes de liberar o lote', p: { shirt: '#4f6f86', pants: '#2e3a4a', skin: '#e8c4a0', hair: '#3a2a20', style: 'short', glasses: true, collar: '#e9eef2' } },
  { id: 'design', name: 'Design', role: 'Product Designer', home: 'tech', status: 'working', act: 'Desenhando telas', long: 'Desenhando as alternativas do indicador de atividade (issue #22)', p: { shirt: '#d0857a', pants: '#3b3442', skin: '#f0cfae', hair: '#b5562e', style: 'long', collar: '#f2e6dc' } },
  { id: 'dev', name: 'Dev', role: 'Engenheiro de Software', home: 'tech', status: 'working', act: 'Escrevendo código', long: 'Implementando o degrau dos rótulos em src/main.js e rodando os testes', p: { shirt: '#5c5f92', pants: '#2b2f3a', skin: '#a8754f', hair: '#1b1b1f', style: 'short', sleeve: '#5c5f92', glasses: true } },
  { id: 'qa', name: 'QA', role: 'QA e Revisão', home: 'tech', status: 'waiting', act: 'Aguardando sua aprovação', work: 'Testando entrega', p: { shirt: '#d2a253', pants: '#4a4036', skin: '#d9a77f', hair: '#2a1d16', style: 'bun' } },
  { id: 'devops', name: 'DevOps', role: 'Plataforma', home: 'tech', status: 'idle', act: '', work: 'Ajustando deploy', p: { shirt: '#6f8f63', pants: '#2f3a2d', skin: '#c18a63', hair: '#6b6f75', style: 'short', sleeve: '#6f8f63' } },
  { id: 'financeiro', name: 'Financeiro', role: 'Áreas', home: 'areas', status: 'waiting', act: 'Aguardando sua autorização', work: 'Conciliando lançamentos', p: { shirt: '#3f7fbf', pants: '#263445', skin: '#f0cfae', hair: '#5a3a22', style: 'bun', collar: '#f2f4f7' } },
  { id: 'curador', name: 'Curador Digital', role: 'Coworking', home: 'cowork', status: 'working', act: 'Organizando notas', recent: 8, long: 'Organizando as notas da semana no Obsidian', p: { shirt: '#c25a7c', pants: '#3a2f38', skin: '#c99470', hair: '#1e1a1a', style: 'long', glasses: true } },
  { id: 'domus', name: 'Domus', role: 'Coworking', home: 'cowork', status: 'idle', act: '', work: 'Verificando a casa', p: { shirt: '#d9883a', pants: '#3d3a33', skin: '#8d5e3f', hair: '#151515', style: 'short' } },
  { id: 'whatsapp', name: 'WhatsApp Orchestrator', role: 'Coworking', home: 'cowork', status: 'working', act: 'Respondendo mensagens', long: 'Respondendo 3 conversas do grupo da família', p: { shirt: '#2f9e63', pants: '#26352c', skin: '#e7c3a0', hair: '#a0522d', style: 'short' } },
];
D_.bot = botDesk;
const byId = Object.fromEntries(AGENTS.map((a) => [a.id, a]));
function poolFor(status) { return status === 'waiting' ? waitSeats : loungeSeats; }
function takeSeat(status, a) { const s = poolFor(status).find((x) => !x.occupant); s.occupant = a; return s; }
function seatOf(a, status) { return status === 'working' ? a.desk.seat : takeSeat(status, a); }
function placeSit(a, seat) { a.seat = seat; a.sit.g.position.copy(seat.pos); a.sit.g.rotation.y = seat.rotY; a.sit.g.visible = true; a.stand.g.visible = false; }

AGENTS.forEach((a) => {
  a.desk = D_[a.id];
  a.sit = sitFigure(a.p); a.stand = standFigure(a.p);
  for (const f of [a.sit.g, a.stand.g]) f.traverse((o) => { if (o.isMesh) { o.userData.agent = a; clickables.push(o); } });
  placeSit(a, seatOf(a, a.status));
});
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
  clickables.length = 0;
  AGENTS.forEach((a) => {
    bake(a.sit.g); bake(a.stand.g, new Set([...a.stand.legs, ...a.stand.arms])); [...a.stand.legs, ...a.stand.arms].forEach((l) => bake(l));
    for (const f of [a.sit.g, a.stand.g]) f.traverse((o) => { if (o.isMesh) { o.userData.agent = a; clickables.push(o); } });
  });
}
function syncDesks() {
  const owned = new Map(AGENTS.map((a) => [a.desk, a]));
  desks.forEach((D) => { const a = owned.get(D); setDesk(D, !a ? 'free' : a.status === 'working' && !a.walk ? (ind(a) === 'recent' ? 'rest' : 'on') : 'away'); });
}
syncDesks();

// ---------- caminhada pelos corredores ----------
function routeOut(seat) {
  const pts = [seat.pos.clone(), seat.exit.clone(), ...seat.via.map(([x, z]) => V(x, z))];
  const last = pts.at(-1), r = ROOMS[seat.room];
  pts.push(V(last.x, r.aisle), V(r.door, r.aisle), V(r.door, CORR));
  return pts;
}
function moveTo(a, status, act) {
  if (a.walk) return;
  const from = a.seat;
  if (from.occupant) from.occupant = null;
  const to = seatOf(a, status);
  const pts = [...routeOut(from), ...routeOut(to).reverse()].filter((p, i, arr) => !i || p.distanceTo(arr[i - 1]) > 0.05);
  a.status = status; a.act = act; a.walk = { pts, i: 0, t: 0, to, dest: ROOMS[to.room].name };
  a.sit.g.visible = false; a.stand.g.visible = true; a.stand.g.position.copy(pts[0]);
  syncDesks(); renderUI();
}
function stepWalk(a, dt) {
  const w = a.walk; let move = dt * 3.4;
  while (move > 0 && w.i < w.pts.length - 1) {
    const p0 = w.pts[w.i], p1 = w.pts[w.i + 1], len = p0.distanceTo(p1), left = len * (1 - w.t);
    if (move >= left) { move -= left; w.i++; w.t = 0; } else { w.t += move / len; move = 0; }
  }
  if (w.i >= w.pts.length - 1) { placeSit(a, w.to); a.walk = null; syncDesks(); renderUI(); return; }
  const p0 = w.pts[w.i], p1 = w.pts[w.i + 1];
  a.stand.g.position.lerpVectors(p0, p1, w.t);
  const dx = p1.x - p0.x, dz = p1.z - p0.z;
  a.stand.g.rotation.y = Math.atan2(-dx, -dz);
  const ph = performance.now() / 140;
  a.stand.legs.forEach((l, i) => (l.rotation.x = Math.sin(ph + i * Math.PI) * 0.55));
  a.stand.arms.forEach((l, i) => (l.rotation.x = -Math.sin(ph + i * Math.PI) * 0.45));
  a.stand.g.position.y = Math.abs(Math.sin(ph)) * 0.04;
}
const DEMO = [['devops', 'working'], ['dev', 'waiting', 'Aguardando sua aprovação'], ['qa', 'working'], ['domus', 'working'], ['financeiro', 'working'], ['devops', 'idle'], ['dev', 'working'], ['domus', 'idle'], ['qa', 'waiting', 'Aguardando sua aprovação'], ['financeiro', 'waiting', 'Aguardando sua autorização']];
let demoI = 0;
function demoStep() {
  const [id, st, act] = DEMO[demoI % DEMO.length]; demoI++;
  const a = byId[id];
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
const overview = (ms) => frame(X0, X1, Z0, Z1, { ms, h: mode === '3d' ? 3.6 : 0.6 }); // em 3D reserva altura para os rótulos da fileira do fundo
function focusRoom(id, ms) { const r = ROOMS[id]; frame(r.x[0], r.x[1], r.z[0], r.z[1], { ms, h: mode === '3d' ? 2.7 : 0.4 }); } // altura da parede, para o quadro e as paredes caberem
function focusAgent(a) {
  const p = (a.walk ? a.stand.g : a.sit.g).position;
  frame(p.x - 3.4, p.x + 3.4, p.z - 2.6, p.z + 2.6, { maxZoom: 2.6 });
}
function rotate(step) {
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
const labels = document.getElementById('labels');
let filter = 'all';
AGENTS.forEach((a) => {
  a.tag = document.createElement('div'); a.tag.className = 'tag';
  a.tag.innerHTML = '<span class="act"></span><button class="pill"><i class="dot"></i><span></span></button><i class="stem"></i>';
  a.tag.querySelector('.pill span').textContent = a.name;
  a.tag.querySelector('.pill').onclick = () => openChat(a, true);
  labels.append(a.tag);
});
const vv = new THREE.Vector3();
// Posiciona os rótulos sem sobreposição: o mais à frente fica sobre a cabeça; os demais sobem ou vão para o lado, ligados por uma haste.
let compact = null;
// Estilo de conector quando rótulos colidem: A reta (atual) · B curva · C cotovelo · D degrau · E fila lado a lado.
const HASTES = ['reta', 'curva', 'cotovelo', 'degrau', 'fila'];
let haste = HASTES.includes(Q.get('haste')) ? Q.get('haste') : 'degrau'; // D aprovada por Hélio; as outras só por ?haste= para comparação
const linkSvg = document.getElementById('links');
function setHaste(h) {
  haste = h; HASTES.forEach((x) => labels.classList.toggle('m-' + x, x === h));
  document.querySelectorAll('[data-haste]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.haste === h)));
  AGENTS.forEach((a) => (a.tag._w = 0));
}
function placeLabels() {
  const wpp = (2 * FH) / (camera.zoom * innerHeight), c = wpp > 0.05;
  if (c !== compact) { compact = c; labels.classList.toggle('compact', c); AGENTS.forEach((a) => (a.tag._w = 0)); }
  const items = AGENTS.map((a) => {
    const fig = a.walk ? a.stand : a.sit;
    fig.anchor.getWorldPosition(vv).project(camera);
    if (!a.tag._w) { a.tag._w = a.tag.offsetWidth; a.tag._h = a.tag.offsetHeight; a.tag._pw = a.tag.querySelector('.pill').offsetWidth; }
    return { a, x: (vv.x + 1) * innerWidth / 2, y: (1 - vv.y) * innerHeight / 2, w: a.tag._w, h: a.tag._h };
  }).sort((p, q) => q.y - p.y);
  const placed = [], links = [];
  const vw = document.documentElement.clientWidth, clampX = (x, w) => Math.min(vw - w / 2 - 6, Math.max(w / 2 + 6, x));
  const free = (x, y, w, h) => y - h > 6 && placed.every((o) => Math.abs(x - o.x) >= (w + o.w) / 2 + 4 || y <= o.y - o.h - 3 || y - h >= o.y + 3);
  // E: rótulos que colidem viram uma fila lado a lado sobre o grupo, na ordem das cabeças (da esquerda para a direita).
  const preset = new Map();
  if (haste === 'fila') {
    const box = (p) => [p.x - p.w / 2 - 3, p.y - p.h - 3, p.x + p.w / 2 + 3, p.y + 3];
    const hit = (a, b) => { const A = box(a), B = box(b); return A[0] < B[2] && B[0] < A[2] && A[1] < B[3] && B[1] < A[3]; };
    const root = items.map((_, i) => i), find = (i) => (root[i] === i ? i : (root[i] = find(root[i])));
    items.forEach((a, i) => items.forEach((b, j) => { if (j > i && hit(a, b)) root[find(i)] = find(j); }));
    const groups = new Map(); items.forEach((it, i) => { const r = find(i); groups.set(r, [...(groups.get(r) || []), it]); });
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      g.sort((a, b) => a.x - b.x);
      const W = g.reduce((t, p) => t + p.w, 0) + 6 * (g.length - 1), cx = g.reduce((t, p) => t + p.x, 0) / g.length;
      let x = Math.min(vw - W - 6, Math.max(6, cx - W / 2));
      const y = Math.min(...g.map((p) => p.y)) - 22;
      for (const p of g) { preset.set(p, { x: x + p.w / 2, y }); x += p.w + 6; }
    }
  }
  for (const it of items) {
    let best = preset.get(it) || null;
    if (best && !free(best.x, best.y, it.w, it.h)) best = null;
    if (best) {
      // posição já definida pela fila
    } else if (haste === 'degrau') {
      // D: só sobe, sempre na vertical da cabeça; sem linha.
      for (let k = 0; k < 10 && !best; k++) { const x = clampX(it.x, it.w), y = it.y - k * (it.h + 3); if (free(x, y, it.w, it.h)) best = { x, y }; }
    } else if (haste === 'curva' || haste === 'cotovelo') {
      // B/C: em leque — o rótulo sai para o lado e para cima, para o conector nunca passar por trás de outro rótulo.
      // Também não pode cobrir a cabeça de outro agente, onde nasce o conector dele.
      const ok = (x, y) => free(x, y, it.w, it.h) && items.every((p) => p === it || Math.abs(p.x - x) >= it.w / 2 + 6 || p.y <= y - it.h - 6 || p.y >= y + 6);
      if (ok(clampX(it.x, it.w), it.y)) best = { x: clampX(it.x, it.w), y: it.y };
      // Lado preferido: para fora do grupo (evita conectores cruzados); quem está no meio sobe reto.
      const near = items.filter((p) => p !== it && Math.abs(p.x - it.x) < 140 && Math.abs(p.y - it.y) < 80);
      const mx = near.length ? near.reduce((t, p) => t + p.x, 0) / near.length : it.x, pref = mx > it.x + 8 ? [-1, 0, 1] : mx < it.x - 8 ? [1, 0, -1] : [0, -1, 1];
      search: for (let k = 1; k < 9 && !best; k++) for (const side of pref) {
        const x = clampX(it.x + side * (it.w / 2 + 18 + k * 10), it.w), y = it.y - k * it.h * (side ? 0.55 : 0.9);
        if (ok(x, y)) { best = { x, y }; break search; }
      }
    } else {
      search: for (let k = 0; k < 7; k++) for (const side of [0, 1, -1]) {
        const x = clampX(it.x + side * (it.w / 2 + 14), it.w), y = it.y - k * (it.h + 3) + (side ? it.h * 0.4 : 0);
        if (free(x, y, it.w, it.h)) { best = { x, y }; break search; }
      }
    }
    best ??= { x: clampX(it.x, it.w), y: it.y };
    const ex = it.x - best.x, ey = it.y - best.y, L = Math.hypot(ex, ey);
    const stem = it.a.tag.querySelector('.stem');
    stem.style.height = `${haste === 'reta' && L > 2 ? L : 0}px`;
    stem.style.transform = `rotate(${Math.atan2(-ex, ey)}rad)`;
    if ((haste === 'curva' || haste === 'cotovelo' || haste === 'fila') && L > 4) links.push({ x0: it.x, y0: it.y, x1: best.x, y1: best.y, dim: it.a.tag.classList.contains('dim'), c: it.a.tag.querySelector('.dot').style.getPropertyValue('--c') || '#262a31' });
    // D: o bico fica sobre a cabeça mesmo quando a borda da tela empurra o rótulo (limitado a 10 px das pontas da pílula).
    if (haste === 'degrau') { const pw = it.a.tag._pw; it.a.tag.style.setProperty('--tx', `${Math.min(pw - 10, Math.max(10, it.x - (best.x - pw / 2)))}px`); }
    it.a.tag.style.transform = `translate(${best.x}px,${best.y}px) translate(-50%,-100%)`;
    placed.push({ ...it, ...best });
  }
  // B e C: conectores desenhados num SVG por baixo dos rótulos.
  linkSvg.innerHTML = links.map(({ x0, y0, x1, y1, dim, c }) => {
    const d = haste !== 'cotovelo'
      ? `M${x0},${y0} C${x0},${y0 - (y0 - y1) * 0.65} ${x1},${y1 + (y0 - y1) * 0.45} ${x1},${y1}`
      : (() => { const ym = Math.round((y0 + y1) / 2), r = Math.min(6, Math.abs(x1 - x0) / 2, Math.abs(y0 - ym)), sx = Math.sign(x1 - x0) || 1;
          return `M${x0},${y0} V${ym + r} Q${x0},${ym} ${x0 + sx * r},${ym} H${x1 - sx * r} Q${x1},${ym} ${x1},${ym - r} V${y1}`; })();
    return `<g opacity="${dim ? 0.3 : 1}"><path class="halo" d="${d}"/><path d="${d}" style="stroke:${c}"/><circle cx="${x0}" cy="${y0}" r="4" style="fill:${c}"/></g>`;
  }).join('');
}
function labelContent(a) {
  a.tag._w = 0;
  const st = a.walk ? 'walking' : a.status;
  const act = a.tag.querySelector('.act');
  act.textContent = a.walk ? `A caminho: ${a.walk.dest}` : a.status === 'idle' ? '' : actText(a, false, !mobile);
  act.style.setProperty('--c', STATUS[st].c);
  act.classList.toggle('recent', ind(a) === 'recent');
  const dot = a.tag.querySelector('.dot'); dot.className = `dot ${ind(a)}`;
  dot.style.setProperty('--c', STATUS[st].c); dot.style.setProperty('--p', a.recent ? (WIN - a.recent) / WIN : 1);
  a.tag.querySelector('.pill').setAttribute('aria-label', `Abrir conversa com ${a.name} — ${indLabel(a, st)}`);
  a.tag.classList.toggle('dim', filter !== 'all' && a.status !== filter);
  a.tag.classList.toggle('waiting', !a.walk && a.status === 'waiting');
  a.tag.classList.toggle('walking', !!a.walk);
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
  // Rodapé.
  const cards = el('cards'); cards.innerHTML = '';
  AGENTS.forEach((a) => {
    const st = a.walk ? 'walking' : a.status, b = document.createElement('button');
    b.className = 'card' + (filter !== 'all' && a.status !== filter ? ' dim' : ''); b.style.setProperty('--c', STATUS[st].c);
    if (chatAgent === a) b.setAttribute('aria-current', 'true');
    b.setAttribute('aria-label', `${a.name}, ${indLabel(a, st)}, ${where(a)}. Abrir conversa`);
    b.innerHTML = `<span class="av">${avatar(a.p)}</span><b></b><small class="a">${indMode && st === 'working' ? indDot(a, st) : ''}<span class="st ${ind(a)}" style="--c:${STATUS[st].c}">${indLabel(a, st)}</span><span class="t"></span></small><small class="w"></small>${(st === 'working' && ind(a) !== 'recent') || st === 'walking' ? '<span class="bar"><i></i></span>' : ''}`;
    b.querySelector('b').textContent = a.name; b.title = a.name;
    b.querySelector('.a .t').textContent = a.walk ? `A caminho: ${a.walk.dest}` : a.status === 'idle' ? 'Sem tarefa no momento' : actText(a, true);
    b.querySelector('.w').textContent = `${a.role} · ${where(a)}`;
    b.onclick = () => openChat(a, true);
    cards.append(b);
  });
  AGENTS.forEach(labelContent);
  if (chatAgent) chatHeader(chatAgent);
}
function agentRow(a) {
  const st = a.walk ? 'walking' : a.status, b = document.createElement('button');
  b.className = 'agent-row' + (filter !== 'all' && a.status !== filter ? ' dim' : '');
  b.innerHTML = `<span class="av">${avatar(a.p)}</span><b></b><span class="st-w">${indMode && st === 'working' ? indDot(a, st) : ''}<span class="st ${ind(a)}" style="--c:${STATUS[st].c}">${indLabel(a, st)}</span></span><small></small>`;
  b.querySelector('b').textContent = a.name;
  const away = !a.walk && a.status !== 'working' ? ` · mesa em ${ROOMS[a.home].name}` : '';
  b.querySelector('small').textContent = (a.walk ? `A caminho: ${a.walk.dest}` : a.status === 'idle' ? 'Sem tarefa' : actText(a, true)) + away;
  b.setAttribute('aria-label', `${a.name}, ${indLabel(a, st)}. Abrir conversa`);
  b.onclick = () => openChat(a, true);
  return b;
}
document.querySelectorAll('[data-filter]').forEach((b) => (b.onclick = () => {
  filter = filter === b.dataset.filter && b.classList.contains('counter') ? 'all' : b.dataset.filter;
  document.querySelectorAll('.filters [data-filter]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.filter === filter)));
  renderUI();
}));

// Conversa (mockup).
let chatAgent = null;
function chatHeader(a) {
  const st = a.walk ? 'walking' : a.status;
  el('chat-av').innerHTML = avatar(a.p); el('chat-name').textContent = a.name; el('chat-role').textContent = a.role;
  el('chat-status').innerHTML = indDot(a, st);
  el('chat-status').append(`${indLabel(a, st)}${a.status === 'idle' && !a.walk ? ' — pronto para ajudar' : a.act ? ' — ' + (a.walk ? `a caminho: ${a.walk.dest}` : actText(a)) : ''}`);
}
// Clique em agente: conversa já aberta para ele fica como está; sem conversa aberta, abre minimizada;
// aberta para outro agente, troca de agente mantendo o estado (minimizada ou não). expand: só para capturas por parâmetro.
function setMin(id, min) { const p = el(id); if (p.classList.contains('is-min') !== min) p.querySelector('.min').click(); }
function openChat(a, focus, expand = false) {
  const p = el('p-chat'), wasOpen = !p.hidden;
  if (wasOpen && chatAgent === a) { if (expand) setMin('p-chat', false); if (focus) requestAnimationFrame(() => focusAgent(a)); return; }
  if (chatAgent !== a) el('chat-text').value = ''; // rascunho é por conversa
  chatAgent = a; p.hidden = false;
  if (!wasOpen) setMin('p-chat', !expand);
  document.body.classList.add('chat-open');
  chatHeader(a);
  const msgs = el('chat-msgs'); msgs.innerHTML = '';
  const add = (me, text) => { const m = document.createElement('div'); m.className = 'msg' + (me ? ' me' : ''); m.textContent = text; const t = document.createElement('time'); t.textContent = 'exemplo'; m.append(t); msgs.append(m); };
  add(false, `Olá, Hélio. Sou ${a.name}. Este histórico é só um exemplo visual da conversa.`);
  if (a.status === 'waiting') add(false, 'Exemplo de pedido: preciso da sua resposta para continuar. Os botões de decisão entram com o envio real.');
  add(true, 'Exemplo de mensagem sua.');
  el('chat-text').placeholder = `Escreva para ${a.name}…`;
  renderUI();
  if (focus) requestAnimationFrame(() => focusAgent(a));
}
el('chat-close').onclick = () => { el('p-chat').hidden = true; chatAgent = null; document.body.classList.remove('chat-open'); renderUI(); };
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !el('p-chat').hidden) el('chat-close').click(); });
document.querySelectorAll('.min').forEach((b) => (b.onclick = () => {
  const p = el(b.dataset.min), min = !p.classList.toggle('is-min');
  b.textContent = min ? '–' : '+'; b.setAttribute('aria-expanded', String(min));
  b.setAttribute('aria-label', (min ? 'Minimizar ' : 'Restaurar ') + (p.id === 'p-office' ? 'painel do escritório' : p.id === 'p-chat' ? 'conversa' : 'câmera'));
}));
function minimize(id) { const p = el(id); if (!p.classList.contains('is-min')) p.querySelector('.min').click(); }

el('v-home').onclick = () => overview(650);
el('v-3d').onclick = () => { if (mode !== '3d') { mode = '3d'; applyMode(); overview(650); } };
el('v-2d').onclick = () => { if (mode !== '2d') { mode = '2d'; applyMode(); overview(650); } };
el('rot-l').onclick = () => rotate(Math.PI / 2);
el('rot-r').onclick = () => rotate(-Math.PI / 2);
el('z-in').onclick = () => tween(controls.target.clone(), camera.position.clone(), Math.min(controls.maxZoom, camera.zoom * 1.3), 250);
el('z-out').onclick = () => tween(controls.target.clone(), camera.position.clone(), Math.max(controls.minZoom, camera.zoom / 1.3), 250);
el('v-labels').onclick = (e) => { const on = labels.classList.toggle('off'); e.currentTarget.setAttribute('aria-pressed', String(!on)); };
// Demonstração só por parâmetro (?demo=1): não aparece na interface. Um passo a cada 8 s; tecla D adianta um passo.
if (Q.get('demo') === '1') {
  setInterval(demoStep, 8000);
  addEventListener('keydown', (e) => { if ((e.key === 'd' || e.key === 'D') && !e.target.closest('textarea,input')) demoStep(); });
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

// Clique no avatar (cena) abre a conversa.
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let down = null;
function hit(e) { ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  const h = ray.intersectObjects(clickables, false).find((i) => shown(i.object)); return h && h.object.userData.agent; }
function hitRoom() { const h = ray.intersectObjects(roomLabels, false)[0]; return h && h.object.userData.room; }
renderer.domElement.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]));
renderer.domElement.addEventListener('pointerup', (e) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) { const a = hit(e); if (a) openChat(a, true); else { const r = hitRoom(); if (r) focusRoom(r, 650); } } down = null; });
renderer.domElement.addEventListener('pointermove', (e) => { if (!down) renderer.domElement.style.cursor = hit(e) || hitRoom() ? 'pointer' : ''; });

const clock = () => (el('clock').textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
clock(); setInterval(clock, 10000);

function resize() {
  const aspect = innerWidth / innerHeight;
  Object.assign(camera, { left: -FH * aspect, right: FH * aspect, top: FH, bottom: -FH });
  camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', () => { resize(); });
resize(); applyMode(); renderUI();
setHaste(haste);
function setInd(m) { indMode = m; INDS.forEach((x) => document.body.classList.toggle('ind-' + x, x === m)); document.querySelectorAll('[data-ind]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ind === m))); syncDesks(); renderUI(); }
if (indMode) setInd(indMode);
document.body.classList.toggle('resumo', Q.get('resumo') === '1');
if (Q.get('alternativas') === 'indicador') { el('p-ind').hidden = false; document.querySelectorAll('[data-ind]').forEach((b) => (b.onclick = () => setInd(b.dataset.ind))); }
if (Q.get('alternativas') === '1') {
  el('p-alt').hidden = false;
  document.querySelectorAll('[data-haste]').forEach((b) => (b.onclick = () => setHaste(b.dataset.haste)));
}

// Estado inicial por parâmetro (para capturas reproduzíveis).
if (mobile || Q.get('min') === 'office') minimize('p-office');
if (Q.get('min') === 'all') { minimize('p-office'); minimize('p-cam'); }
overview(0);
if (Q.get('focus')) focusRoom(Q.get('focus'), 0);
if (Q.get('chat')) { openChat(byId[Q.get('chat')], false, true); if (Q.get('chatmin')) minimize('p-chat'); focusAgent(byId[Q.get('chat')]); if (tw) { stepTween(tw.t0 + tw.ms); } }
if (Q.get('walk')) { const [id, st] = Q.get('walk').split(':'); const a = byId[id]; moveTo(a, st, st === 'working' ? a.work || a.act : 'Aguardando sua aprovação'); const t = +(Q.get('t') || 2.5); for (let i = 0; i < t * 30; i++) a.walk && stepWalk(a, 1 / 30); }
// QA: confere se alguma rota (de qualquer lugar até o corredor) cruza um obstáculo. Devolve a lista de cruzamentos.
function checkRoutes() {
  const seats = [...loungeSeats, ...waitSeats, ...desks.map((D) => D.seat)], hits = [];
  const inside = (p, o) => p.x > o.x0 && p.x < o.x1 && p.z > o.z0 && p.z < o.z1;
  seats.forEach((st) => { const pts = routeOut(st);
    for (let i = 1; i < pts.length; i++) for (let k = 0; k <= 40; k++) { const p = pts[i - 1].clone().lerp(pts[i], k / 40);
      obstacles.forEach((o) => { if (inside(p, o) && !hits.some((h) => h.seat === st && h.o === o)) hits.push({ seat: st, o }); }); } });
  return hits.map((h) => ({ sala: h.seat.room, lugar: [+h.seat.pos.x.toFixed(2), +h.seat.pos.z.toFixed(2)], obstaculo: h.o.kind, em: [h.o.x0, h.o.z0] }));
}
window.__office = { renderer, checkRoutes, obstacles, scene, camera, AGENTS, moveTo, focusRoom, overview, openChat, rotate, setMode: (m) => { mode = m; applyMode(); overview(0); } };

let last = 0, prev = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.25, (now - prev) / 1000); prev = now;
  if (now - last > 120) { last = now; screens.forEach((s) => s.live && drawScreen(s, now / 1000)); }
  // LEDs: cada um sorteia aceso/apagado em seu próprio ritmo (determinístico; busy = fração do tempo aceso).
  if (!Q.has('freeze')) leds.forEach((l) => { const n = Math.floor(now / (110 / l.rate)) + l.k, h = ((n * 2654435761) >>> 0) / 4294967296; l.m.material = h < l.busy ? ledMat[l.c] : ledOff; });
  if (!Q.has('freeze')) AGENTS.forEach((a) => a.walk && stepWalk(a, dt));
  stepTween(now);
  controls.update();
  cutaway();
  renderer.render(scene, camera);
  placeLabels();
});
