import { test, expect } from '@playwright/test';
import { mockStatus } from './fixtures/status.mjs';

// Issue #41: a camisa do avatar passa a vir de avatarHue/avatarColor reais
// (expostos crus pelo /api/status), em vez do valor de exemplo fixo. Decisão
// de Design (paleta e algoritmo): https://github.com/helioricardo/escritorio-virtual-openbot/issues/41#issuecomment-7429605230
// e o complemento para hexa livre: https://github.com/helioricardo/escritorio-virtual-openbot/issues/41#issuecomment-7429619815

const shirtOf = (page, name) => page.evaluate((n) => window.__office.AGENTS.find((a) => a.name === n).p.shirt, name);
// Cor efetivamente usada nos meshes 3D (sentado e em pé), não só no objeto p.
const materialShirtOf = (page, name) => page.evaluate((n) => {
  const a = window.__office.AGENTS.find((x) => x.name === n);
  return { sit: '#' + a.sit.shirtMat.color.getHexString(), stand: '#' + a.stand.shirtMat.color.getHexString() };
}, name);

test('avatarColor de um preset (wine) mapeia para a camisa fixa da tabela', async ({ page }) => {
  await mockStatus(page, {}, { DevOps: { avatarHue: 0, avatarColor: '#a8324e' } });
  await page.goto('/');
  await expect.poll(() => shirtOf(page, 'DevOps')).toBe('#9e3a50');
  expect(await materialShirtOf(page, 'DevOps')).toEqual({ sit: '#9e3a50', stand: '#9e3a50' });
});

test('avatarHue sem avatarColor mapeia pelo matiz (hue 150 → WhatsApp)', async ({ page }) => {
  await mockStatus(page, {}, { 'WhatsApp Orchestrator': { avatarHue: 150, avatarColor: null } });
  await page.goto('/');
  await expect.poll(() => shirtOf(page, 'WhatsApp Orchestrator')).toBe('#3a9f6e');
});

test('sem avatarHue nem avatarColor, mantém a camisa de exemplo', async ({ page }) => {
  await mockStatus(page); // sem colors: avatarHue/avatarColor ficam null
  await page.goto('/');
  await expect(page.locator('#data-mode')).toContainText('Ao vivo');
  expect(await shirtOf(page, 'Dev')).toBe('#5c5f92'); // exemplo original de AGENTS
});

test('hexa livre: branco vira camisa clara com gola cinza; preto vira grafite; cinza puro vira o cinza da paleta', async ({ page }) => {
  await mockStatus(page, {}, {
    Dev: { avatarHue: null, avatarColor: '#ffffff' },
    Tech: { avatarHue: null, avatarColor: '#000000' },
    Design: { avatarHue: null, avatarColor: '#808080' },
  });
  await page.goto('/');
  await expect.poll(() => shirtOf(page, 'Dev')).toBe('#f4f5f7');
  expect(await page.evaluate(() => window.__office.AGENTS.find((a) => a.name === 'Dev').p.collar)).toBe('#9aa1ab');
  await expect.poll(() => shirtOf(page, 'Tech')).toBe('#3a3f47');
  await expect.poll(() => shirtOf(page, 'Design')).toBe('#c4c8ce');
});

test('hexa livre colorido sem correspondência exata usa o matiz mais próximo (vermelho puro e verde próximo de hue 150)', async ({ page }) => {
  await mockStatus(page, {}, {
    Bot: { avatarHue: null, avatarColor: '#ff0000' },
    'Curador Digital': { avatarHue: null, avatarColor: '#12ab34' },
  });
  await page.goto('/');
  await expect.poll(() => shirtOf(page, 'Bot')).toBe('#c8463f');
  await expect.poll(() => shirtOf(page, 'Curador Digital')).toBe('#3a9f6e');
});

test('mangas acompanham a camisa quando o exemplo já as tinha na mesma cor (Dev nasce com sleeve === shirt)', async ({ page }) => {
  await mockStatus(page, {}, { Dev: { avatarHue: null, avatarColor: '#38bdf8' } }); // preset sky
  await page.goto('/');
  await expect.poll(() => shirtOf(page, 'Dev')).toBe('#4aa6d6');
  // sleeveMat é o MESMO objeto de material que shirtMat (criado assim por
  // nascer com p.sleeve === p.shirt): recolorir a camisa já recolore a manga,
  // sem nenhum código extra de aplicação.
  const shirtMeshCount = await page.evaluate(() => {
    const a = window.__office.AGENTS.find((x) => x.name === 'Dev');
    let n = 0; a.sit.g.traverse((o) => { if (o.isMesh && o.material === a.sit.shirtMat) n++; });
    return n;
  });
  expect(shirtMeshCount).toBeGreaterThan(1); // torso + pelo menos uma manga, mesmo material
});
