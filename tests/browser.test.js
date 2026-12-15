'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { performance } = require('node:perf_hooks');

const root = path.resolve(__dirname, '..');
const fixture = fs.readFileSync(path.join(__dirname, 'fixture.html'));
const chromePath = process.env.CHROME_PATH || [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
].find(p => fs.existsSync(p));
if (!chromePath) throw new Error('Chrome or Chromium was not found. Set CHROME_PATH to its executable.');

let checks = 0;
function check(name, fn) { fn(); checks++; console.log('✓', name); }
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const server = http.createServer((req, res) => {
  if (req.url === '/' || req.url === '/fixture.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(fixture); }
  else { res.writeHead(404); res.end(); }
});

async function json(url, init) {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`DevTools HTTP ${response.status} for ${url}`);
  return response.json();
}
async function waitFor(fn, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { try { const value = await fn(); if (value) return value; } catch (_) {} await sleep(100); }
  throw new Error('Timed out waiting for Chrome.');
}
function connect(url) {
  const ws = new WebSocket(url), pending = new Map(), events = []; let serial = 0;
  ws.onmessage = event => {
    const message = JSON.parse(event.data), waiter = pending.get(message.id);
    if (waiter) { pending.delete(message.id); message.error ? waiter.reject(new Error(message.error.message)) : waiter.resolve(message.result); }
    else events.push(message);
  };
  const opened = new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  return {
    async ready() { await opened; },
    call(method, params = {}) { const id = ++serial; return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); }); },
    events,
    close() { ws.close(); }
  };
}
async function evaluate(cdp, expression) {
  const result = await cdp.call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'Page evaluation failed');
  return result.result.value;
}
async function selectPage(port) {
  const target = await waitFor(async () => (await json(`http://127.0.0.1:${port}/json/list`)).find(t => t.type === 'page'));
  const cdp = connect(target.webSocketDebuggerUrl); await cdp.ready();
  await cdp.call('Page.enable'); await cdp.call('Runtime.enable');
  return cdp;
}
async function launch(profile, pageUrl, installExtension = true, knownExtensionId = null) {
  const stalePortFile = path.join(profile, 'DevToolsActivePort');
  if (fs.existsSync(stalePortFile)) fs.rmSync(stalePortFile, { force:true });
  const proc = spawn(chromePath, [
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--window-position=-32000,-32000', '--window-size=1200,800',
    '--enable-unsafe-extension-debugging', `--user-data-dir=${profile}`,
    '--remote-debugging-port=0', 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let stderr = '';
  proc.stderr.on('data', chunk => { stderr = (stderr + chunk.toString()).slice(-6000); });
  const portFile = path.join(profile, 'DevToolsActivePort');
  const port = await waitFor(() => fs.existsSync(portFile) && Number(fs.readFileSync(portFile, 'utf8').split(/\r?\n/)[0]), 20000).catch(error => { throw new Error(`${error.message}\n${stderr}`); });
  const browserTarget = await json(`http://127.0.0.1:${port}/json/version`);
  const browserCdp = connect(browserTarget.webSocketDebuggerUrl); await browserCdp.ready();
  let extensionId = knownExtensionId;
  if (installExtension) {
    try { extensionId = (await browserCdp.call('Extensions.loadUnpacked', { path:root })).id; }
    catch (error) {
      try { await browserCdp.call('Browser.close'); } catch (_) {}
      browserCdp.close();
      throw new Error(`Chrome could not load the unpacked extension through DevTools: ${error.message}\n${stderr}`);
    }
  }
  const cdp = await selectPage(port);
  await cdp.call('Page.navigate', { url: pageUrl });
  await waitFor(async () => (await evaluate(cdp, 'document.readyState')) === 'complete');
  await sleep(400); // lets document_start scripts finish loading local storage
  return { proc, cdp, browserCdp, port, extensionId };
}
async function type(cdp, value) {
  const started = performance.now();
  for (const char of value) await cdp.call('Input.insertText', { text: char });
  return performance.now() - started;
}
async function focus(cdp, id, value = '') {
  await evaluate(cdp, `(()=>{const e=document.getElementById(${JSON.stringify(id)});e.focus();${value ? `e.value=${JSON.stringify(value)};` : "if(e instanceof HTMLInputElement||e instanceof HTMLTextAreaElement)e.value='';else e.textContent='';"}if(e.setSelectionRange)e.setSelectionRange(${value.length},${value.length});return true})()`);
}
async function field(cdp, id, prop = 'value') { return evaluate(cdp, `document.getElementById(${JSON.stringify(id)}).${prop}`); }
async function stopBrowser(browser) {
  try { await browser.browserCdp.call('Browser.close'); } catch (_) {}
  browser.cdp.close(); browser.browserCdp.close();
  await Promise.race([
    new Promise(resolve => browser.proc.once('exit', resolve)),
    sleep(4000)
  ]);
  if (browser.proc.exitCode == null) {
    if (process.platform === 'win32') {
      const { spawnSync } = require('node:child_process');
      spawnSync('taskkill', ['/PID', String(browser.proc.pid), '/T', '/F'], { stdio:'ignore', windowsHide:true });
    } else browser.proc.kill('SIGTERM');
    await sleep(500);
  }
}
async function readPersonalData(browser, id) {
  await browser.cdp.call('Page.navigate', { url: `chrome-extension://${id}/tests/storage-probe.html` });
  const raw = await waitFor(async () => {
    const text = await evaluate(browser.cdp, 'document.getElementById("result")?.textContent');
    if (text && text !== 'loading') return text;
  });
  return JSON.parse(raw);
}
async function backspace(cdp) {
  return evaluate(cdp, '(()=>{const e=document.activeElement;window.backspacePrevented=!e.dispatchEvent(new KeyboardEvent("keydown",{key:"Backspace",code:"Backspace",bubbles:true,cancelable:true}));return {prevented:window.backspacePrevented,target:e.id,anchor:getSelection()?.anchorNode?.data,offset:getSelection()?.anchorOffset}})()');
}

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'quiettype-profile-'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const pageUrl = `http://127.0.0.1:${server.address().port}/fixture.html`;
  let browser;
  try {
    browser = await launch(profile, pageUrl);
    console.log('Loaded extension id:', browser.extensionId);
    assert.match(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'), /manifest_version"\s*:\s*3/);
    assert.match(browser.extensionId, /^[a-p]{32}$/);
    check('Chrome loads the MV3 extension on a real page', () => {});

    await focus(browser.cdp, 'plain'); await type(browser.cdp, 'I said teh ');
    assert.equal(await field(browser.cdp, 'plain'), 'I said the ', JSON.stringify(await evaluate(browser.cdp, 'window.inputLog')));
    check('common spelling correction runs at the boundary', () => {});

    await focus(browser.cdp, 'plain'); await type(browser.cdp, 'i luv eating cookis ');
    assert.equal(await field(browser.cdp, 'plain'), 'I love eating cookies ');
    check('the reported sentence corrects as typed', () => {});

    await focus(browser.cdp, 'plain'); await type(browser.cdp, 'recieve definately seperate becuase adress thier house writting occured tommorow dont cant doesnt ');
    assert.equal(await field(browser.cdp, 'plain'), "Receive definitely separate because address their house writing occurred tomorrow don't can't doesn't ");
    check('spelling, transposition, repeated letters and apostrophe cases correct in sequence', () => {});

    await focus(browser.cdp, 'plain'); await type(browser.cdp, 'I went too school ');
    assert.equal(await field(browser.cdp, 'plain'), 'I went to school ');
    await focus(browser.cdp, 'plain'); await type(browser.cdp, 'Their going home ');
    assert.equal(await field(browser.cdp, 'plain'), "They're going home ");
    await focus(browser.cdp, 'plain'); await type(browser.cdp, 'Your welcome ');
    assert.equal(await field(browser.cdp, 'plain'), "You're welcome ");
    await focus(browser.cdp, 'plain'); await type(browser.cdp, 'I want too go ');
    assert.equal(await field(browser.cdp, 'plain'), 'I want to go ');
    check('contextual homophones use the following word', () => {});

    await focus(browser.cdp, 'plain'); await type(browser.cdp, 'I ate the food. Their house is large. I want to go too. ');
    assert.equal(await field(browser.cdp, 'plain'), 'I ate the food. Their house is large. I want to go too. ');
    check('valid words and unambiguous homophone use stay unchanged', () => {});

    await focus(browser.cdp, 'plain', 'say end');
    await evaluate(browser.cdp, 'document.getElementById("plain").setSelectionRange(4,4)');
    await type(browser.cdp, 'teh ');
    assert.equal(await field(browser.cdp, 'plain'), 'say the end');
    assert.equal(await field(browser.cdp, 'plain', 'selectionStart'), 8);
    check('mid-line correction preserves suffix and caret position', () => {});

    await focus(browser.cdp, 'plain'); await type(browser.cdp, 'teh ');
    assert.equal(await field(browser.cdp, 'plain'), 'The ');
    await backspace(browser.cdp);
    assert.equal(await field(browser.cdp, 'plain'), 'teh', JSON.stringify(await evaluate(browser.cdp, 'window.keyLog')));
    await focus(browser.cdp, 'plain'); await type(browser.cdp, 'teh ');
    assert.equal(await field(browser.cdp, 'plain'), 'teh ');
    check('Backspace restores a rejected correction and remembers the rejection', () => {});

    await focus(browser.cdp, 'area'); await type(browser.cdp, 'becuase ');
    assert.equal(await field(browser.cdp, 'area'), 'Because ');
    await focus(browser.cdp, 'editable'); await type(browser.cdp, 'writting ');
    assert.equal(await field(browser.cdp, 'editable', 'textContent'), 'Writing\u00a0');
    const editableUndo = await backspace(browser.cdp);
    assert.equal(await field(browser.cdp, 'editable', 'textContent'), 'writting', JSON.stringify(editableUndo));
    await evaluate(browser.cdp, '(()=>{const e=document.getElementById("rich");e.innerHTML="<b id=richWord>recieve</b>";e.focus();const r=document.createRange(),s=getSelection(),n=document.getElementById("richWord").firstChild;r.setStart(n,n.length);r.collapse(true);s.removeAllRanges();s.addRange(r)})()');
    await type(browser.cdp, ' ');
    assert.equal(await field(browser.cdp, 'rich', 'textContent'), 'Receive\u00a0');
    assert.equal(await field(browser.cdp, 'richWord', 'textContent'), 'Receive\u00a0');
    check('textarea and contenteditable fields correct words', () => {});

    await focus(browser.cdp, 'react'); await type(browser.cdp, 'adress ');
    assert.equal(await field(browser.cdp, 'react'), 'Address ');
    assert.equal(await evaluate(browser.cdp, 'window.getReactState()'), 'Address ');
    check('controlled-input event listeners receive the corrected value', () => {});

    await focus(browser.cdp, 'late'); await type(browser.cdp, 'tommorow ');
    assert.equal(await field(browser.cdp, 'late'), 'Tomorrow ');
    check('dynamically inserted textareas are supported', () => {});

    await focus(browser.cdp, 'selection', 'teh');
    await evaluate(browser.cdp, '(()=>{const e=document.getElementById("selection"),r=document.createRange(),s=getSelection();r.selectNodeContents(e);s.removeAllRanges();s.addRange(r)})()');
    await evaluate(browser.cdp, '(()=>{const e=document.getElementById("selection");e.dispatchEvent(new KeyboardEvent("keydown",{key:" ",code:"Space",bubbles:true,cancelable:true}));document.execCommand("insertText",false," ")})()');
    assert.equal(await field(browser.cdp, 'selection', 'textContent'), '\u00a0');
    check('selected text is not autocorrected while replaced', () => {});

    await focus(browser.cdp, 'password'); await type(browser.cdp, 'teh ');
    assert.equal(await field(browser.cdp, 'password'), 'teh ');
    check('password fields are skipped', () => {});

    await focus(browser.cdp, 'code'); await type(browser.cdp, 'teh ');
    assert.equal(await field(browser.cdp, 'code'), 'teh ');
    check('code editor fields are skipped', () => {});

    await focus(browser.cdp, 'plain');
    await evaluate(browser.cdp, 'document.getElementById("plain").dispatchEvent(new CompositionEvent("compositionstart",{bubbles:true,data:""}))');
    await type(browser.cdp, 'teh ');
    assert.equal(await field(browser.cdp, 'plain'), 'teh ');
    await evaluate(browser.cdp, 'document.getElementById("plain").dispatchEvent(new CompositionEvent("compositionend",{bubbles:true,data:""}))');
    check('IME composition is left alone', () => {});

    await focus(browser.cdp, 'plain');
    const elapsed = await type(browser.cdp, 'rapid typing should stay responsive and corrections wait for boundaries ');
    assert.ok(elapsed < 5000, `typing took ${elapsed.toFixed(0)} ms`);
    assert.equal(await field(browser.cdp, 'plain'), 'Rapid typing should stay responsive and corrections wait for boundaries ');
    check('rapid sequential typing completes without a visible pause', () => console.log(`  input sequence: ${elapsed.toFixed(0)} ms (CDP round trips included)`));

    await focus(browser.cdp, 'plain'); await type(browser.cdp, 'qzxqzxqzx qzxqzxqzx ');
    await sleep(1500); // background-page timer throttling can defer the local save timer
    const saved = await readPersonalData(browser, browser.extensionId);
    assert.ok(saved.learned.includes('qzxqzxqzx'));
    assert.equal(saved.rejected.teh, 'the');
    check('repeated unknown words and rejected corrections persist in Chrome storage', () => {});

    const extensionId = browser.extensionId;
    await stopBrowser(browser); browser = null;
    browser = await launch(profile, pageUrl, true, extensionId);
    const restarted = await readPersonalData(browser, extensionId);
    assert.ok(restarted.learned.includes('qzxqzxqzx'));
    assert.equal(restarted.rejected.teh, 'the');
    check('personal vocabulary survives a Chrome restart', () => {});
    console.log(`\n${checks} browser checks passed.`);
  } finally {
    if (browser) await stopBrowser(browser);
    await new Promise(resolve => server.close(resolve));
    for (let attempt = 0; attempt < 6; attempt++) {
      try { fs.rmSync(profile, { recursive:true, force:true }); break; }
      catch (error) { if (attempt === 5) console.warn(`Temporary browser profile could not be removed: ${profile} (${error.code})`); else await sleep(300); }
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
