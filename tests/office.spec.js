import { test, expect } from '@playwright/test';
import { mockStatus } from './fixtures/status.mjs';

test('apresenta dez agentes, estados neutros e identificação acessível', async ({ page }) => {
  await mockStatus(page);
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'Escritório virtual'})).toBeVisible();
  const team=page.getByRole('region',{name:'Equipe'});
  for (const name of ['Bot','Tech','Design','Dev','QA','DevOps','Financeiro','WhatsApp Orchestrator','Domus','Curador Digital'])
    await expect(team.getByRole('button',{name:new RegExp('^'+name+'(?: |$)')})).toBeVisible();
  await expect(team.getByText('Trabalhando')).toHaveCount(10);
  await expect(page.getByText('Sem leitura')).toBeVisible();
  await team.getByRole('button',{name:/^WhatsApp Orchestrator/}).focus();
  await page.keyboard.press('Enter');
  await expect(team.getByRole('button',{name:/^WhatsApp Orchestrator/})).toBeFocused();
  await expect(page.getByRole('status')).toContainText('WhatsApp Orchestrator');
  await expect(page.getByRole('status')).toContainText('Comunicações');
});

test('enquadra Tech Team e restaura a planta, sem cortar o conteúdo em celular', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await mockStatus(page);
  await page.goto('/');
  await page.getByRole('button',{name:'Tech Team',exact:true}).click();
  await expect(page.getByRole('button',{name:'Tech Team',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Planta completa'}).click();
  await expect(page.getByRole('button',{name:'Planta completa'})).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('renderiza o canvas na resolução física em desktop e celular', async ({ browser }) => {
  for (const [width,height,dpr] of [[1440,900,1],[390,844,3]]) {
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:dpr});
    await mockStatus(page);
    await page.goto('/');
    const size=await page.locator('canvas').evaluate(canvas=>({width:canvas.width,height:canvas.height,cssWidth:canvas.clientWidth,cssHeight:canvas.clientHeight,dpr:devicePixelRatio}));
    expect(size.width).toBe(size.cssWidth*size.dpr);
    expect(size.height).toBe(size.cssHeight*size.dpr);
    await page.close();
  }
});

test('seleção por toque mantém nome longo dentro da planta e zoom restringe marcadores', async ({ browser }) => {
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3,hasTouch:true});
  await mockStatus(page);
  await page.goto('/');
  const marker=page.getByRole('button',{name:'WhatsApp Orchestrator, Comunicações, Trabalhando'});
  await marker.tap();
  await expect(page.getByRole('status')).toContainText('WhatsApp Orchestrator');
  const bounds=await marker.locator('span').evaluate(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,width:innerWidth}});
  expect(bounds.left).toBeGreaterThanOrEqual(0);
  expect(bounds.right).toBeLessThanOrEqual(bounds.width);
  await page.getByRole('button',{name:'Tech Team',exact:true}).click();
  await expect(page.locator('.marker:visible')).toHaveCount(5);
  await expect(marker).toBeHidden();
  await page.close();
});

test('identifica a sala de espera ao toque no celular', async ({ browser }) => {
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3,hasTouch:true});
  await mockStatus(page);
  await page.goto('/');
  const room=page.getByRole('button',{name:'Sala de espera',exact:true});
  await room.tap();
  await expect(room.locator('span')).toBeVisible();
  await room.focus();
  await page.keyboard.press('Enter');
  await expect(room).toBeFocused();
  await expect(page.getByRole('status')).toContainText('Sala de espera');
  await page.close();
});
