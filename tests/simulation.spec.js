import { test, expect } from '@playwright/test';
import { mockStatus } from './fixtures/status.mjs';

test('simulação demonstra duas pendências independentes e restaura estado neutro', async ({ page }) => {
  await mockStatus(page);
  await page.goto('/?simulate=1');
  await expect(page.getByText('Simulation', {exact:true})).toBeVisible();
  await expect(page.getByText('Em andamento').first()).toBeVisible();
  await page.getByRole('button',{name:'Avançar demonstração'}).click();
  await expect(page.getByText('Repasse à gerência')).toBeVisible();
  await page.getByRole('button',{name:'Avançar demonstração'}).click();
  await expect(page.getByRole('button',{name:/Abrir pendência: Revisão da proposta/})).toBeVisible();
  await page.getByRole('button',{name:/Abrir pendência: Revisão da proposta/}).click();
  await expect(page.getByText('Tópico: Revisão da proposta')).toBeVisible();
  await expect(page.getByRole('button',{name:'Enviar indisponível'})).toBeDisabled();
  await page.getByRole('button',{name:'Resolver pendência demonstrativa'}).click();
  await expect(page.getByRole('button',{name:/Abrir pendência: Aprovação do plano/})).toBeVisible();
  await expect(page.getByRole('region',{name:'Equipe'}).getByRole('button',{name:/^Tech /})).toContainText('Aguardando autorização');
  await page.getByRole('button',{name:/Abrir pendência: Aprovação do plano/}).click();
  await expect(page.getByText('Tópico: Aprovação do plano')).toBeVisible();
  await page.getByRole('button',{name:'Resolver pendência demonstrativa'}).click();
  await expect(page.getByText('Retomada do trabalho')).toBeVisible();
  await page.getByRole('button',{name:'Avançar demonstração'}).click();
  await expect(page.getByText('Repouso no lounge')).toBeVisible();
  await page.getByRole('button',{name:'Sair da simulação'}).click();
  await expect(page.getByText('Simulation', {exact:true})).toBeHidden();
  await expect(page.getByRole('region',{name:'Equipe'}).getByText('Trabalhando')).toHaveCount(10);
  await expect(page.getByText('Nenhuma espera informada.',{exact:false})).toBeVisible();
});

test('personagem se desloca, espera até última resolução e fica imóvel no repouso', async ({ page }) => {
  const writes=[];
  page.on('request',r=>{if(!['GET','HEAD'].includes(r.method())) writes.push(r.url())});
  await mockStatus(page);
  await page.goto('/');
  await page.getByRole('button',{name:'Simulate Work'}).click();
  const marker=page.getByRole('button',{name:/^Tech, Tech Team,/});
  const center=async()=>{const b=await marker.boundingBox(); return [b.x+b.width/2,b.y+b.height/2]};
  await page.waitForTimeout(1300);
  const station=await center();
  await page.getByRole('button',{name:'Avançar demonstração'}).click();
  await page.waitForTimeout(500);
  const walking=await center();
  expect(walking).not.toEqual(station);
  await page.waitForTimeout(1000);
  const management=await center();
  expect(management).not.toEqual(walking);
  await page.getByRole('button',{name:'Avançar demonstração'}).click();
  await page.waitForTimeout(1300);
  const waiting=await center();
  expect(waiting).not.toEqual(management);
  await page.getByRole('button',{name:'Sala de espera',exact:true}).click();
  await expect(page.getByRole('status')).toContainText('Aguardando resposta');
  for(const name of ['Revisão da proposta','Aprovação do plano']) {
    await page.getByRole('button',{name:`Abrir pendência: ${name}`}).click();
    await page.getByRole('button',{name:'Resolver pendência demonstrativa'}).click();
  }
  await page.waitForTimeout(1300);
  await page.getByRole('button',{name:'Avançar demonstração'}).click();
  await page.waitForTimeout(1300);
  await page.getByRole('button',{name:'Abrir lounge'}).click();
  const rest=await center();
  expect(rest).not.toEqual(waiting);
  await page.waitForTimeout(1000);
  expect(await center()).toEqual(rest);
  expect(writes).toEqual([]);
});


test('resolver autorização primeiro preserva resposta e restaura a sala selecionada', async ({page}) => {
  await mockStatus(page);
  await page.goto('/');
  await page.getByRole('button',{name:'Sala de espera',exact:true}).click();
  await page.getByRole('button',{name:'Simulate Work'}).click();
  await page.getByRole('button',{name:'Avançar demonstração'}).click();
  await page.getByRole('button',{name:'Avançar demonstração'}).click();
  await page.getByRole('button',{name:/Abrir pendência: Aprovação do plano/}).click();
  await page.getByRole('button',{name:'Resolver pendência demonstrativa'}).click();
  await expect(page.locator('#waiting-copy')).toContainText('Aguardando resposta');
  await expect(page.getByRole('button',{name:/Abrir pendência: Revisão da proposta/})).toBeVisible();
  await page.getByRole('button',{name:'Sair da simulação'}).click();
  await expect(page.getByRole('button',{name:'Sala de espera',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('status')).toContainText('Sala de espera');
});

test('Design caminha para a estação durante a demonstração e volta ao estado neutro ao sair', async ({page}) => {
  await mockStatus(page);
  await page.goto('/');
  const marker=page.getByRole('button',{name:/^Design, Tech Team,/});
  const center=async()=>{const b=await marker.boundingBox(), v=await page.locator('#viewport').boundingBox();return [b.x+b.width/2-v.x,b.y+b.height/2-v.y]};
  const neutral=await center();
  await page.getByRole('button',{name:'Simulate Work'}).click();
  await expect(marker).toHaveAccessibleName('Design, Tech Team, Em andamento');
  await page.waitForTimeout(350);
  expect(await center()).not.toEqual(neutral);
  await page.getByRole('button',{name:'Sair da simulação'}).click();
  await expect(marker).toHaveAccessibleName('Design, Tech Team, Trabalhando');
  expect(await center()).toEqual(neutral);
  await page.waitForTimeout(1200);
  expect(await center()).toEqual(neutral);
});

test('sala selecionada acompanha as pendências e mantém foco nos controles', async ({page}) => {
  await mockStatus(page);
  await page.goto('/');
  await page.getByRole('button',{name:'Sala de espera',exact:true}).click();
  await page.getByRole('button',{name:'Simulate Work'}).click();
  const advance=page.getByRole('button',{name:'Avançar demonstração'});
  await advance.click();
  await advance.click();
  await expect(page.getByRole('status')).toContainText('Aguardando resposta');
  await page.waitForTimeout(1300);
  const tech=page.getByRole('button',{name:/^Tech, Tech Team,/});
  const position=async()=>{const b=await tech.boundingBox(),v=await page.locator('#viewport').boundingBox();return [b.x-v.x,b.y-v.y]};
  const waitingPosition=await position();
  await page.getByRole('button',{name:/Abrir pendência: Revisão da proposta/}).click();
  await page.getByRole('button',{name:'Resolver pendência demonstrativa'}).click();
  await expect(page.getByRole('status')).toContainText('Aguardando autorização');
  expect(await position()).toEqual(waitingPosition);
  const second=page.getByRole('button',{name:/Abrir pendência: Aprovação do plano/});
  await second.focus();
  await expect(second).toBeFocused();
  await second.click();
  await page.getByRole('button',{name:'Resolver pendência demonstrativa'}).click();
  await expect(page.getByRole('status')).toContainText('Nenhuma espera informada');
});

test('ambas entradas iniciam dia automático para toda a equipe sem apagar tópicos', async ({page}) => {
  await page.clock.install();
  await mockStatus(page);
  for (const entry of ['link', 'button']) {
    await page.goto(entry === 'link' ? '/?simulate=1' : '/');
    if (entry === 'button') await page.getByRole('button',{name:'Simulate Work'}).click();
    const team=page.getByRole('region',{name:'Equipe'});
    for (const name of ['Bot','Tech','Design','Dev','QA','DevOps','Financeiro','WhatsApp Orchestrator','Domus','Curador Digital'])
      await expect(team.getByRole('button',{name:new RegExp('^'+name+' ')})).toContainText('Em andamento');
    await page.clock.fastForward(4000);
    await page.clock.fastForward(4000);
    await expect(page.getByRole('button',{name:/Abrir pendência: Revisão da proposta/})).toBeVisible();
    await page.getByRole('button',{name:/Abrir pendência: Revisão da proposta/}).click();
    await page.getByLabel('Compor resposta').fill('Rascunho preservado');
    await page.getByRole('button',{name:/Abrir pendência: Aprovação do plano/}).click();
    await page.getByLabel('Compor resposta').fill('Outro rascunho');
    await page.getByRole('button',{name:/Abrir pendência: Revisão da proposta/}).click();
    await page.clock.fastForward(30000);
    await expect(page.getByText('Tópico: Revisão da proposta')).toBeVisible();
    await expect(page.getByLabel('Compor resposta')).toHaveValue('Rascunho preservado');
    await expect(page.getByRole('button',{name:/Abrir pendência: Aprovação do plano/})).toBeVisible();
    await page.getByRole('button',{name:'Sair da simulação'}).click();
    await page.clock.fastForward(30000);
    await expect(team.getByText('Trabalhando')).toHaveCount(10);
  }
});

for (const entry of ['link', 'button']) test(`dia automático completo por ${entry}`, async ({page}) => {
  await page.clock.install();
  await mockStatus(page);
  await page.goto(entry === 'link' ? '/?simulate=1' : '/');
  if(entry === 'button') await page.getByRole('button',{name:'Simulate Work'}).click();
  const team=page.getByRole('region',{name:'Equipe'});
  await expect(team.getByText('Em andamento')).toHaveCount(10);
  for(const ms of [4000,4000,12000,12000,4000]) await page.clock.fastForward(ms);
  await expect(page.getByText('Caminho ao lounge')).toBeVisible();
  await page.clock.fastForward(1200);
  await expect(page.getByText('Repouso no lounge')).toBeVisible();
  await expect(team.getByText('Repouso')).toHaveCount(10);
  await expect(page.locator('#pending button')).toHaveCount(0);
});

test('os dez se deslocam e repousam em posições distintas enquadradas', async ({page}) => {
  await page.clock.install();
  await mockStatus(page);
  await page.goto('/?simulate=1');
  const markers=page.locator('.marker:not(.room-marker):not(.lounge-marker)');
  const positions=()=>markers.evaluateAll(es=>es.map(e=>({x:e.offsetLeft,y:e.offsetTop,hidden:e.hidden})));
  const start=await positions();
  await page.clock.fastForward(1200);
  const work=await positions();
  for(let i=0;i<10;i++) expect(work[i]).not.toEqual(start[i]);
  for(const ms of [2800,4000,12000,12000,4000,1200]) await page.clock.fastForward(ms);
  await expect(page.getByText('Repouso no lounge')).toBeVisible();
  expect((await positions()).every(p=>p.hidden)).toBeTruthy();
  await page.getByRole('button',{name:'Abrir lounge'}).click();
  const rest=await positions();
  expect(rest.every(p=>!p.hidden)).toBeTruthy();
  expect(new Set(rest.map(p=>`${p.x},${p.y}`)).size).toBe(10);
  for(let i=0;i<10;i++) expect(rest[i]).not.toEqual(work[i]);
});
