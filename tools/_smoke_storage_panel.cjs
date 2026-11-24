/* ===========================================================
   _smoke_storage_panel.cjs — 「查看存储」面板浏览器实测
   跑法：先起 python -m http.server 8766，再 node tools/_smoke_storage_panel.cjs

   量四件事（CDP 真浏览器，不是源码正则）：
   1. 本机其他字节把 xuzika-pics 内联图和草稿都数进去；
   2. 孤儿媒体报出条数、清理按钮可点；
   3. 清理后面板还在原处（按钮上的 marker 没丢），不 closeSheet+openStorage；
   4. 实际删掉了那条孤儿，toast 报出清掉的项数。
   用完自清 Chrome profile，别在 C 盘堆 xz-*。
   =========================================================== */
'use strict';

const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

const APP_PORT = 8766;
const URL = 'http://127.0.0.1:' + APP_PORT + '/index.html';
let DBG_PORT = 0;   // Chrome 自己的调试端口（跟站点 8766 不是一回事）
const PROFILE = path.join(os.tmpdir(), 'xz-storp0-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: DBG_PORT, path: p }, r => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  let chrome = null, ws = null;
  try {
    chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
      '--no-default-browser-check', '--remote-debugging-port=0',
      '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
    for (let i = 0; i < 80 && !DBG_PORT; i++) {
      try { DBG_PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!DBG_PORT) await sleep(150);
    }
    if (!DBG_PORT) throw new Error('Chrome 调试端口没起来');
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    if (!list || !list.length) throw new Error('拿不到 Chrome 页列表');
    const page = list.find(t => t.type === 'page') || list[0];
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      }
    });
    const send = (method, params) => new Promise(res => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + (d.exception && d.exception.description || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: URL });
    await sleep(1200);
    for (let i = 0; i < 60; i++) { if (await ev(`typeof XZ==='object' && !!document.querySelector('.view')`)) break; await sleep(100); }

    console.log('\n[1] 本机字节分组统计');
    await ev(`(function(){
      localStorage.setItem('xuzika-pics','p'.repeat(20));
      localStorage.setItem('xuzika-mail-draft:c0','d'.repeat(10));
      return 1;
    })()`);
    await ev(`XZ.idbSet('img-orphan-cdp','data:image/png;base64,AAAA')`);
    await ev(`XZ.confirm=function(){return Promise.resolve(true);}; XZ.openStorage(); 1`);
    await sleep(500);
    const txt = async k => ev(`(function(){var e=document.querySelector('#${k}');return e?e.textContent:'';})()`);
    ok('面板开得起来', await ev(`!!document.querySelector('#svClean')`));
    ok('整份存档不是「…」', (await txt('svSave')) !== '…', await txt('svSave'));
    ok('本机其他字节 60 B（图 40 + 草稿 20）', (await txt('svLocalOther')).indexOf('60 B') >= 0, await txt('svLocalOther'));
    ok('小字点出内联图与其余项数', /内联图/.test(await txt('svLocalTip')) && /1 项/.test(await txt('svLocalTip')), await txt('svLocalTip'));

    console.log('\n[2] 孤儿报数 / 就地刷新 / 真删');
    ok('孤儿报出 1 项', /1 项/.test(await txt('svOrphanTip')), await txt('svOrphanTip'));
    ok('清理按钮可点', await ev(`!document.querySelector('#svClean').disabled`));
    await ev(`document.querySelector('#svClean').dataset.mark='keep'; document.querySelector('#svClean').click(); 1`);
    await sleep(800);
    ok('清理后面板还在原处（按钮标记没丢）', await ev(`document.querySelector('#svClean') && document.querySelector('#svClean').dataset.mark==='keep'`));
    ok('清完报「已经干净了」', /已经干净/.test(await txt('svOrphanTip')), await txt('svOrphanTip'));
    ok('清完按钮又禁用', await ev(`document.querySelector('#svClean').disabled`));
    const left = await ev(`XZ.idbKeys().then(function(r){return r.map(function(o){return o.key;}).join(',');})`);
    ok('孤儿字节真删掉', left.indexOf('img-orphan-cdp') < 0, left);
    ok('无页面异常', errs.length === 0, errs.slice(0, 2).join(' | '));

    console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' + (pass + fail) : 'ALL PASS ' + pass));
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.log('\nERROR ' + String(e && e.stack || e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome && chrome.kill(); } catch (e) {}
  }
})();
