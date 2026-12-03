import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
const browser=await chromium.launch({headless:true});
const measurements=[];
for (const [name,width,height,dpr] of [['desktop',1440,900,1],['celular',390,844,3]]) {
 const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:dpr});
 await page.clock.install();
 await page.goto('http://127.0.0.1:5173/');
 await page.clock.pauseAt(Date.now());
 await page.getByRole('button',{name:'Simulate Work'}).click();
 const shot=async stage=>page.screenshot({path:`docs/evidencias/issue-3/${name}-${stage}.png`,fullPage:true});
 const positions=()=>page.evaluate(()=>Object.fromEntries(['Tech','Design'].map(name=>{const button=document.querySelector(`[aria-label^="${name}, Tech Team,"]`);const view=document.querySelector('#viewport').getBoundingClientRect(),r=button.getBoundingClientRect();return [name,[r.x-view.x,r.y-view.y]]})));
 await page.clock.runFor(300);const walking=await positions();const walkingImage=await shot('0-caminhada');await page.clock.resume();await page.waitForTimeout(1500);const working=await positions();const workingImage=await shot('1-trabalho');
 for(const agent of ['Tech','Design'])if(JSON.stringify(walking[agent])===JSON.stringify(working[agent]))throw new Error(`${agent} não se deslocou entre as capturas`);
 if(walkingImage.equals(workingImage))throw new Error('As capturas de caminhada e trabalho são idênticas');
 measurements.push(`${name}: posições relativas à planta: caminhada ${JSON.stringify(walking)}, trabalho ${JSON.stringify(working)}; imagens diferentes.`);
 await page.getByRole('button',{name:'Avançar demonstração'}).click();await page.waitForTimeout(1500);await shot('2-repasse');
 await page.getByRole('button',{name:'Avançar demonstração'}).click();await page.waitForTimeout(1500);await shot('3-espera');
 for(const topic of ['Revisão da proposta','Aprovação do plano']){await page.getByRole('button',{name:`Abrir pendência: ${topic}`}).click();const layout=await page.locator('#conversation').evaluate(el=>{const label=el.querySelector('label').getBoundingClientRect(),field=el.querySelector('textarea').getBoundingClientRect();return {below:field.top>=label.bottom, width:field.width, available:el.clientWidth-parseFloat(getComputedStyle(el).paddingLeft)-parseFloat(getComputedStyle(el).paddingRight), noOverflow:document.documentElement.scrollWidth<=innerWidth}});if(!layout.below||Math.abs(layout.width-layout.available)>2||!layout.noOverflow)throw new Error('Layout da conversa inválido: '+JSON.stringify(layout));await shot(topic.startsWith('Revisão')?'4-topico-1':'5-topico-2');await page.getByRole('button',{name:'Resolver pendência demonstrativa'}).click()}
 await page.waitForTimeout(1500);await shot('6-retomada');
 await page.getByRole('button',{name:'Avançar demonstração'}).click();await page.waitForTimeout(1500);
 const marker=page.getByRole('button',{name:'Tech, Tech Team, Repouso'});await marker.click();
 await shot('7-repouso');
 const scene=page.locator('#viewport');const start=performance.now();const first=await scene.screenshot();await page.waitForTimeout(Math.max(0,1000-(performance.now()-start)));const secondStart=performance.now();const second=await scene.screenshot();const elapsed=secondStart-start;
 await writeFile(`docs/evidencias/issue-3/${name}-ocioso-1.png`,first);await writeFile(`docs/evidencias/issue-3/${name}-ocioso-2.png`,second);
 measurements.push(`${name}: ${elapsed.toFixed(1)} ms entre as chamadas de início das capturas; PNGs ${first.equals(second)?'idênticos':'diferentes'} byte a byte.`);
 await page.close();
}
await browser.close();
await writeFile('docs/evidencias/issue-3/medicoes.txt',measurements.join('\n')+'\n');
