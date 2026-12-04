import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const bridge=createServer((req,res)=>{res.setHeader('content-type','application/json');res.end(JSON.stringify([{name:'Dev',phase:'working'}]));}).listen(18789,'127.0.0.1');
const app=spawn('npm',['run','build'],{cwd:process.cwd(),stdio:'ignore'}); await new Promise((ok,fail)=>app.on('exit',n=>n===0?ok():fail(Error('build failed'))));
const server=spawn('npx',['vite','preview','--host','127.0.0.1','--port','14173','--strictPort'],{cwd:process.cwd(),env:{...process.env,BRIDGE_URL:'http://127.0.0.1:18789/api/agents',BRIDGE_TOKEN:'test-only',STATUS_PORT:'18787'},stdio:'ignore'});
let browser;
try {
 for(let i=0;i<50;i++){try{if((await fetch('http://127.0.0.1:14173/escritorio-dev/')).ok)break}catch{} await new Promise(r=>setTimeout(r,200));}
 browser=await chromium.launch({headless:true}); const page=await browser.newPage(); const requests=[]; page.on('request',r=>{if(r.url().includes('/api/status'))requests.push(new URL(r.url()).pathname)});
 await page.goto('http://127.0.0.1:14173/escritorio-dev/'); await page.locator('#data-mode').getByText('Ao vivo').waitFor({timeout:20000});
 if(!requests.includes('/escritorio-dev/api/status'))throw Error('Incorrect API path: '+requests);
 const data=await (await fetch('http://127.0.0.1:14173/escritorio-dev/api/status')).json(); if(!data.agents.some(a=>a.name==='Dev'&&a.status==='working'))throw Error('Fake bridge data absent');
 console.log('PASS: subpath assets, relative status request, fake bridge data and Ao vivo indicator');
} finally {if(browser)await browser.close();server.kill('SIGTERM');bridge.close();}
