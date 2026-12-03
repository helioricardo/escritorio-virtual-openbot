import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
const browser=await chromium.launch();const result=[];
for(const [device,viewport,dpr] of [['desktop',{width:1440,height:900},1],['celular',{width:390,height:844},3]]){
 const page=await browser.newPage({viewport,deviceScaleFactor:dpr,hasTouch:device==='celular'});
 await page.goto('http://127.0.0.1:5173/?simulate=1');
 const advance=page.getByRole('button',{name:'Avançar demonstração'});
 await advance.click();await advance.click();
 for(const topic of ['Revisão da proposta','Aprovação do plano']){
  await page.getByRole('button',{name:new RegExp('Abrir pendência: '+topic)}).click();
  await page.getByRole('button',{name:'Resolver pendência demonstrativa'}).click();
 }
 await advance.click();await page.getByText('Repouso no lounge').waitFor();
 await page.getByRole('button',{name:'Abrir lounge'}).click();
 const person=page.getByRole('button',{name:/^Tech, Tech Team, Repouso$/});await person.click();
 const before=await person.boundingBox();const first=performance.now();
 await page.screenshot({path:`docs/evidencias/issue-3/lounge/${device}-foco-1.png`});
 await new Promise(r=>setTimeout(r,Math.max(0,1000-(performance.now()-first))));
 const second=performance.now();const after=await person.boundingBox();
 await page.screenshot({path:`docs/evidencias/issue-3/lounge/${device}-foco-2.png`});
 result.push({device,intervaloInicioCapturasMs:Math.round(second-first),viewport,dpr,pessoa:'Tech',antes:before,depois:after});await page.close();
}
await writeFile('docs/evidencias/issue-3/lounge/repouso-real.json',JSON.stringify({metodo:'Sem relógio virtual; intervalo entre inícios das capturas medido com performance.now no Node.',result},null,2));await browser.close();
