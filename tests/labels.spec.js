import { test, expect } from '@playwright/test';

// Opção D · Degrau (docs/design/escritorio-completo-voxel/DESIGN.md, "Rótulos
// próximos — especificação final (D · Degrau)"), aprovada por Hélio no lugar
// da haste reta (.stem) do PR #19.

test('não há mais conector .stem (linha reta) nos rótulos', async ({ page }) => {
  await page.goto('/');
  const stems = await page.evaluate(() => document.querySelectorAll('.tag .stem').length);
  expect(stems).toBe(0);
});

test('a pílula do nome tem um bico (::after) apontando para a cabeça', async ({ page }) => {
  await page.goto('/');
  const beak = await page.evaluate(() => {
    const pill = document.querySelector('.tag .pill');
    const after = getComputedStyle(pill, '::after');
    return { content: after.content, borderTopColor: after.borderTopColor, position: getComputedStyle(pill).position };
  });
  expect(beak.content).not.toBe('none');
  expect(beak.borderTopColor).not.toBe('rgba(0, 0, 0, 0)');
  expect(beak.position).toBe('relative');
});

test('rótulos próximos (QA e Financeiro no sofá da Sala do Hélio) nunca se sobrepõem', async ({ page }) => {
  // Mesma janela usada na verificação do Design no DESIGN.md (1440×900):
  // em janelas mais baixas, perto do topo, o degrau pode esgotar os 10
  // passos sem achar espaço livre acima — limite aceito e documentado no
  // próprio DESIGN.md (ponto 3 da regra), não um caso a cobrir aqui.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  // Issue #67 (revisão de Hélio): fora de ?demo=1, os agentes (e os rótulos)
  // só aparecem depois do 1º /api/status responder ou falhar — espera isso
  // antes de medir os rótulos.
  await expect.poll(() => page.evaluate(() => window.__office.AGENTS.find((a) => a.name === 'QA').tag.hidden)).toBe(false);
  // QA e Financeiro já nascem como "waiting" nos dados de exemplo, sentados
  // lado a lado no sofá da Sala do Hélio — o caso de colisão do roteiro do QA.
  const rects = await page.evaluate(() => {
    const office = window.__office;
    return ['QA', 'Financeiro'].map((name) => {
      const a = office.AGENTS.find((x) => x.name === name);
      return a.tag.getBoundingClientRect();
    });
  });
  const [a, b] = rects;
  const overlap = a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  expect(overlap).toBe(false);
});
