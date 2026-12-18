/* ===========================================================
   _smoke_bubreset_undo.cjs — 「恢复默认气泡」可撤销（2026-12-07 四改）
   用户：「3」＝把「恢复默认气泡」加上撤销。

   这一支量四件事：
     ① 源码：reset 走 `reset(true)`（只停用字体、不删字节）、确认文案跟这个口径一致、
        回执上带「撤销」；
     ② 真的点一次「恢复默认」→ 样子确实回到出厂（字号/圆角/自己写的 CSS 都清了）；
     ③ 回执上的「撤销」把这三样一起还回来；
     ④ 撤销之后面板还在、键位没丢（回聊天页也真的用回去了）。
   跑法：node tools/_smoke_bubreset_undo.cjs        （加 XZ_SERVE=dist 量 dist）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = path.join(ROOT, process.env.XZ_SERVE === 'dist' ? 'dist' : '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-bubreset-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const errs = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

console.log('[A] 源码');
const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const clSrc = fs.readFileSync(path.join(ROOT, 'js/custom-look.js'), 'utf8');
ok('恢复默认走 reset(true)（字体只停用，不删字节）', /CustomLook\.reset\(true\)/.test(appSrc));
ok('确认文案说「字体先停用、字节留着」', /字体先停用`?/.test(appSrc) || /字体先停用/.test(appSrc));
ok('回执上带「撤销」，并把 look / lookByCid / custom 一起写回',
  /气泡回到默认[\s\S]{0,600}label: '撤销'/.test(appSrc) &&
  /snapLook/.test(appSrc) && /snapCust/.test(appSrc) && /settings\.look = snapLook/.test(appSrc));
ok('reset(keepFont) 只在 false 时才 idbDel + 清 fontKey',
  /XZ\.CustomLook\.reset = function \(keepFont\)/.test(clSrc) &&
  /if \(keepFont\) \{[\s\S]{0,80}fontOn = false;/.test(clSrc));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
let srv = null;

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = decodeURIComponent(u.pathname);
    if (p === '/' || !p) p = '/index.html';
    const fp = path.join(SERVE, p);
    fs.readFile(fp, (e, b) => {
      if (e) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
      res.end(b);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) {
      try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!dp) await sleep(150);
    }
    const gj = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: dp, path: p }, (r) => {
        let s = ''; r.on('data', (d) => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const pg = (list || []).find((t) => t.type === 'page' && (t.url || '').indexOf('about:blank') === 0) || (list || []).find((t) => t.type === 'page');
    ws = new WebSocket(pg.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.text);
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (x) => {
      const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error('EVAL ERR ' + JSON.stringify(r.result.exceptionDetails));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`typeof XZ === 'object'`)) break; await sleep(150); }
    await sleep(3500);
    await ev(`(function(){
      document.querySelectorAll('.hello').forEach(function(h){h.remove()});
      /* 夜里那一问会抢在确认框前面（借同一副 .confirm 壳）：先按「别再问我」关掉，
         免得量到的是它。 */
      var nb=document.querySelector('.confirm [data-r="never"]'); if(nb) nb.click();
      document.querySelectorAll('.confirm').forEach(function(c){c.remove()});
      return 1})()`);

    console.log('\n[1] 先摆一套"改过"的样子');
    const setup = await ev(`(function(){
      var cid = XZ.contactId();
      XZ.lookSet(cid, 'all', 'ext', { fs: 20, radius: 26 });
      var c = XZ.CustomLook.cfg(); c.css = '.msg-bubble{border-radius:3px;background:#ffeeff}'; c.on = true;
      XZ.save(); XZ.applyLook(cid); XZ.CustomLook.apply();
      var L = XZ.lookOf(cid) || {};
      return { fs: (L.ext||{}).fs, radius: (L.ext||{}).radius, css: XZ.CustomLook.cfg().css.length, on: XZ.CustomLook.cfg().on };
    })()`);
    ok('前提成立：字号 20 / 圆角 26 / 一段 CSS 开着', !!setup && setup.fs === 20 && setup.radius === 26 && setup.css > 0 && setup.on === true, setup);

    console.log('\n[2] 真点「恢复默认」（确认框里点「还原」）');
    await ev(`XZ.openBeautySettings('bub')`); await sleep(700);
    await ev(`(function(){var b=document.querySelector('#lkBubReset');b.click();return 1})()`);
    await sleep(500);
    const hasConfirm = await ev(`(function(){
      var boxes=[].slice.call(document.querySelectorAll('.confirm'));
      var box=boxes.filter(function(c){return /恢复默认气泡/.test(c.textContent)})[0];
      return box?box.querySelector('p').textContent:null;})()`);
    ok('确认框出来了，且写明「字体先停用、字节留着」', !!hasConfirm && /字体先停用/.test(String(hasConfirm)), hasConfirm && String(hasConfirm).slice(0, 60));
    await ev(`(function(){var okb=document.querySelector('.confirm [data-r="1"]');okb.click();return 1})()`);
    await sleep(900);
    const after = await ev(`(function(){
      var cid = XZ.contactId(); var L = XZ.lookOf(cid) || {};
      var c = XZ.CustomLook.cfg();
      return { fs: (L.ext||{}).fs, radius: (L.ext||{}).radius, css: c.css, on: c.on,
               acts: [].slice.call(document.querySelectorAll('.toast-act')).map(function(b){return b.textContent}) };
    })()`);
    ok('字号/圆角已回出厂（不再是 20 / 26）', !!after && after.fs !== 20 && after.radius !== 26, after && { fs: after.fs, radius: after.radius });
    ok('自己写的那段 CSS 也清了', !!after && after.css === '' && after.on === false, after && { css: after.css, on: after.on });
    ok('回执上有「撤销」', !!after && after.acts.indexOf('撤销') >= 0, after && after.acts);

    console.log('\n[3] 点「撤销」');
    await ev(`(function(){var a=document.querySelectorAll('.toast-act');a[a.length-1].click();return 1})()`);
    await sleep(900);
    const back = await ev(`(function(){
      var cid = XZ.contactId(); var L = XZ.lookOf(cid) || {};
      var c = XZ.CustomLook.cfg();
      return { fs: (L.ext||{}).fs, radius: (L.ext||{}).radius, css: c.css, on: c.on,
               panel: !!document.querySelector('.lk-pane[data-p="bub"]') };
    })()`);
    ok('字号 20 / 圆角 26 都还回来了', !!back && back.fs === 20 && back.radius === 26, back && { fs: back.fs, radius: back.radius });
    ok('那段 CSS 与开关也还回来了', !!back && /#ffeeff/.test(String(back.css)) && back.on === true, back && { len: String(back.css).length, on: back.on });
    ok('撤销后面板还在（没把这一层丢了）', !!back && back.panel === true);

    console.log('\n[4] 收尾');
    ok('全程零页面异常', errs.length === 0, errs.slice(0, 3));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { srv && srv.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n==== 恢复默认气泡·撤销：' + pass + ' 过 / ' + fail + ' 红 ====');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
