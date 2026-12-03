import {chromium} from 'playwright';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({headless:true});const results=[];
for(const [device,viewport] of [['desktop',{width:1440,height:900}],['celular',{width:390,height:844}]]){
 const page=await browser.newPage({viewport,deviceScaleFactor:1});await page.clock.install();await page.goto('http://127.0.0.1:5173/?simulate=1');
 const shot=async name=>page.screenshot({path:`docs/evidencias/issue-3/automatico/${device}-${name}.png`,fullPage:true});
 await page.clock.fastForward(1300);await shot('trabalho');await page.clock.fastForward(2700);await page.clock.fastForward(1200);await shot('repasse');await page.clock.fastForward(2800);await page.clock.fastForward(1200);await shot('pendencias');await page.clock.fastForward(10800);await page.clock.fastForward(12000);await page.clock.fastForward(1200);await shot('retorno');await page.clock.fastForward(2800);await page.clock.fastForward(500);await shot('caminhada');await page.clock.fastForward(1000);await shot('repouso-1');
 const first=performance.now();await new Promise(r=>setTimeout(r,1050));await shot('repouso-2');results.push({device,realElapsedMs:Math.round(performance.now()-first), viewport});await page.close();
}await writeFile('docs/evidencias/issue-3/automatico/metodo.json',JSON.stringify({method:'Playwright clock.fastForward acelera temporizadores e animações para chegar às etapas; pausa do par de repouso usa relógio real de Node, sem avanço do relógio virtual.',results},null,2));await browser.close();
