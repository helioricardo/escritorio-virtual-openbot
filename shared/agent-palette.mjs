// Issue #62 (3ª rodada): paleta visual de um agente cadastrado dinamicamente —
// spec de Design em /var/lib/openbot/OpenBot/Shared/escritorio-issue-62/
// design-paleta-agentes-novos.md. Chamada UMA VEZ, no servidor, na criação do
// cadastro (server/status-server.mjs, /registry/assign), e gravada no próprio
// registro (config/agentes-cadastrados.json) — nunca recalculada depois, para
// o visual de um agente já cadastrado não mudar a cada reload, nem se esta
// lista curada ganhar/perder opções no futuro (decisão de Hélio).
//
// A camisa NÃO entra aqui: ela sempre vem da cor real do agente no OpenBot
// (issue #41, applyAvatarColor em src/main.js) e nunca é gravada no cadastro.
export const DEFAULT_PALETTE_OPTIONS = {
  pants: ['#2c2838', '#2e3a4a', '#2b2f3a', '#4a4036', '#2f3a2d', '#3d3a33'],
  skinLight: ['#f0cfae', '#e8c4a0', '#e2b48c', '#d9a77f', '#c99470'],
  skinDark: ['#c18a63', '#a8754f', '#8d5e3f', '#6e4a33'],
  hairLight: ['#a0522d', '#b5562e', '#c9a56a'],
  hairDark: ['#151515', '#1e1a1a', '#2a1d16', '#3a2a20', '#5a3a22', '#6b6f75'],
  style: ['short', 'short', 'long', 'bun'], // duplicado para dar 50% curto / 25% longo / 25% coque
  collar: ['#f2f4f7', '#efe9f5', '#f2e6dc', '#e9eef2'],
};

function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}
function pick(list, seed, salt) { return list[hashStr(`${seed}:${salt}`) % list.length]; }
// true em 1 a cada n sorteios (determinístico pela mesma semente).
function chance(seed, salt, n) { return hashStr(`${seed}:${salt}`) % n === 0; }

// Semente: o id do agente (nunca o nome, que pode mudar). options plugável
// para a lista curada do Design poder ser trocada sem mudar este arquivo.
export function generatePalette(seedKey, options = DEFAULT_PALETTE_OPTIONS) {
  const skin = pick([...options.skinLight, ...options.skinDark], seedKey, 'skin');
  const hairPool = options.skinLight.includes(skin) ? [...options.hairLight, ...options.hairDark] : options.hairDark;
  const collar = chance(seedKey, 'collar', 3) ? pick(options.collar, seedKey, 'collar-color') : undefined;
  return {
    pants: pick(options.pants, seedKey, 'pants'),
    skin,
    hair: pick(hairPool, seedKey, 'hair'),
    style: pick(options.style, seedKey, 'style'),
    glasses: chance(seedKey, 'glasses', 3),
    collar,
    longSleeve: chance(seedKey, 'sleeve', 4),
  };
}

// Issue #62 (decisão de Hélio): um agente novo evita, quando possível, a mesma
// aparência de qualquer agente já cadastrado. "Mesma aparência" = mesma
// calça, pele, cabelo, estilo e gola; a camisa só conta quando os dois lados
// têm camisa gravada (a de um agente novo nunca é gravada: vem ao vivo da cor
// do OpenBot), então, na prática, comparar sem ela é a regra mais rígida.
export function sameLook(a, b) {
  const same = (k) => (a?.[k] ?? null) === (b?.[k] ?? null);
  return ['pants', 'skin', 'hair', 'style', 'collar'].every(same) && (!a?.shirt || !b?.shirt || a.shirt === b.shirt);
}

export const MAX_LOOK_TRIES = 32;
// 1ª tentativa = o hash determinístico de sempre (generatePalette(id)); em
// colisão, tenta variações com sal (`${id}#1`, `${id}#2`, ...) até achar uma
// combinação livre, no máximo maxTries. Sem nenhuma livre, devolve a última
// com unique=false (quem chama registra o aviso).
export function generateDistinctPalette(seedKey, taken = [], { maxTries = MAX_LOOK_TRIES, options = DEFAULT_PALETTE_OPTIONS } = {}) {
  let p;
  for (let i = 0; i < maxTries; i++) {
    p = generatePalette(i ? `${seedKey}#${i}` : seedKey, options);
    if (!taken.some((t) => sameLook(p, t))) return { p, tries: i + 1, unique: true };
  }
  return { p, tries: maxTries, unique: false };
}
