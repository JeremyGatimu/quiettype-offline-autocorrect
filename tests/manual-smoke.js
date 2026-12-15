'use strict';
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const chrome = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'quiettype-manual-'));
const fixture = fs.readFileSync(path.join(__dirname, 'fixture.html'));
const server = http.createServer((req, res) => {
  res.writeHead(req.url === '/' ? 200 : 404, { 'content-type':'text/html; charset=utf-8' });
  res.end(req.url === '/' ? fixture : 'Not found');
});
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
function cdp(url) {
  const ws = new WebSocket(url), pending = new Map(); let id = 0;
  const opened = new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = event => { const m = JSON.parse(event.data); if (pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); } };
  return { ready:() => opened, call(method, params={}) { const n=++id; return new Promise((resolve,reject)=>{pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));}); }, close:() => ws.close() };
}
let browserCdp, proc, stopping = false;
async function cleanup() {
  if (stopping) return; stopping = true;
  try { if (browserCdp) await browserCdp.call('Browser.close'); } catch (_) {}
  try { if (browserCdp) browserCdp.close(); } catch (_) {}
  if (proc && proc.exitCode == null) proc.kill();
  await new Promise(resolve => server.close(resolve));
  for (let i=0;i<5;i++) { try { fs.rmSync(profile,{recursive:true,force:true}); break; } catch (_) { await sleep(300); } }
}

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  proc = spawn(chrome, ['--no-first-run','--no-default-browser-check','--disable-gpu','--window-position=160,100','--window-size=1150,800','--enable-unsafe-extension-debugging',`--user-data-dir=${profile}`,'--remote-debugging-port=0','about:blank'], { stdio:['ignore','ignore','ignore'] });
  const portFile=path.join(profile,'DevToolsActivePort');
  let port=0;
  for(let i=0;i<200&&!port;i++){if(fs.existsSync(portFile))port=Number(fs.readFileSync(portFile,'utf8').split(/\r?\n/)[0]);else await sleep(100);}
  if(!port)throw new Error('Chrome did not open its test profile.');
  const version=await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  browserCdp=cdp(version.webSocketDebuggerUrl); await browserCdp.ready();
  const installed=await browserCdp.call('Extensions.loadUnpacked',{path:root});
  const targets=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page=cdp(targets.find(target=>target.type==='page').webSocketDebuggerUrl); await page.ready();
  await page.call('Page.enable');
  await page.call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`});
  console.log(`Manual Chrome smoke test ready (extension ${installed.id}). Test the fields, then press q and Enter here to close the temporary browser.`);
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) if (chunk.trim().toLowerCase()==='q') break;
  page.close(); await cleanup();
})().catch(async error => { console.error(error.message); await cleanup(); process.exitCode=1; });
process.on('SIGINT', async () => { await cleanup(); process.exit(0); });
