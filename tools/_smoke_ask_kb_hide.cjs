/* ===========================================================
   _smoke_ask_kb_hide.cjs — 提问面板敲字时，底栏两行一起让位（2026-12-03）
   跑法：node tools/_smoke_ask_kb_hide.cjs（自起 8921 server）

   用户报：点「提问」→ 点题目框弹键盘，功能行（#cxNavPop / .cx-nav）
   与聊天输入行（.composer-row）还杵在键盘上方。正常打字时功能行本该让位。

   病根：v129 的让位规则只认 html[data-kb]，而 data-kb 只在「网页还要补
   多少高度」>0 时挂。adjustResize 型 ROM（布局视口与 visualViewport 一起
   缩）根本不需要补，data-kb 恒无——让位规则永远不触发。
   修法：viewport.js 另记 data-ime（有输入焦点 + 版面比无焦点基准矮 90+），
   CSS v290 用它收起功能行；焦点在面板输入框里时连聊天输入行一起收。

   A. 源码：data-ime 的记号与 CSS v290 两条都在，v129 老规则还在。
   B. adjustResize（只缩布局视口与 vv，不缩「差值」）：data-kb 不挂，
      data-ime 挂上；功能行与输入行都收起；恢复后两行回来。
   C. 只缩 visualViewport（APK 边到边）：data-kb 与 data-ime 都挂，
      焦点在聊天输入框时输入行留在原位（照旧可打字）。
   D. adjustResize + 焦点在聊天输入框：功能行收起、输入行不收起。
   E. 全程无控制台异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8921;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ask-kb-hide-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120); } catch (e) {}
  }
});

const VW = 430, VH = 900, KB = 320;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\n[A] 源码口径');
  const vp = fs.readFileSync(path.join(ROOT, 'js/viewport.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  ok('viewport 写 data-ime', /setAttribute\('data-ime', '1'\)/.test(vp));
  ok('viewport 摘 data-ime', /removeAttribute\('data-ime'\)/.test(vp));
  ok('viewport 有 adjustResize 那句判据', /imeByLayout/.test(vp) && /baseH/.test(vp));
  ok('CSS v290 用 data-ime 收功能行',
    /html\[data-ime\]\s+\.cx\s+\.cx-nav\s*\{\s*display\s*:\s*none\s*\}/.test(css));
  ok('CSS v290 焦点在面板里时收输入行', /\.ask-panel:focus-within/.test(css) &&
    /\.composer:has\(/.test(css));
  ok('v129 老规则没被删', /html\[data-kb\]\s+\.cx\s+\.cx-nav\s*\{\s*display\s*:\s*none\s*\}/.test(css));

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => {
        http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
      }); break; } catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String(m.params?.exceptionDetails?.text || 'exception'));
      if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + (d.exception?.description || d.exception?.value || '') + ' :: ' + expression.slice(0, 120));
      }
      return r.result?.result?.value;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true, screenWidth: VW, screenHeight: VH });

    const metrics = (h) => send('Emulation.setDeviceMetricsOverride', {
      width: VW, height: h, deviceScaleFactor: 1, mobile: true, screenWidth: VW, screenHeight: VH
    });

    await send('Page.navigate', { url: BASE + '?_akh=' + Date.now() });
    for (let i = 0; i < 90; i++) {
      if (await ev(`!!window.XZ && !!XZ.Ask && !!document.querySelector('.view.cx')`)) break;
      await sleep(150);
    }
    await ev(`localStorage.clear()`);
    await send('Page.navigate', { url: BASE + '?_akh2=' + Date.now() });
    for (let i = 0; i < 90; i++) {
      if (await ev(`!!window.XZ && !!document.querySelector('.view.cx')`)) break;
      await sleep(150);
    }

    const state = () => ev(`(function(){
      var pop = document.querySelector('#cxNavPop');
      var row = document.querySelector('.composer-row');
      var nav = document.querySelector('.cx-nav:not(.cx-nav-pop)');
      var pan = document.querySelector('#askPanel');
      return {
        dkb: document.documentElement.getAttribute('data-kb'),
        dime: document.documentElement.getAttribute('data-ime'),
        kbVar: getComputedStyle(document.documentElement).getPropertyValue('--xzk-kb').trim(),
        inner: innerHeight,
        vv: window.visualViewport ? Math.round(window.visualViewport.height) : null,
        popShown: !!(pop && !pop.hidden),
        popDisp: pop ? getComputedStyle(pop).display : 'none',
        navDisp: nav ? getComputedStyle(nav).display : 'none',
        rowDisp: getComputedStyle(row).display,
        panOpen: !!(pan && !pan.hidden),
        active: document.activeElement ? document.activeElement.id : '',
        visBottom: window.visualViewport ? Math.round(window.visualViewport.height + (window.visualViewport.offsetTop || 0)) : innerHeight,
        panBottom: pan ? Math.round(pan.getBoundingClientRect().bottom) : 0
      };
    })()`);

    /* ---------- B. adjustResize：布局与 vv 一起缩，差值恒 0 ---------- */
    console.log('\n[B] 提问面板 + adjustResize 型键盘');
    ok('出厂功能行是收起的', (await ev(`document.querySelector('.cx-nav:not(.cx-nav-pop)').hidden`)) === true);
    await ev(`document.querySelector('[data-act="image"]').click(); true`);
    await sleep(100);
    let s = await state();
    ok('点 + 请出功能行', s.popShown && s.popDisp !== 'none', JSON.stringify(s));
    await ev(`document.querySelector('#cxNavPop [data-act="ask"]').click(); true`);
    await sleep(280);
    s = await state();
    ok('提问面板打开', s.panOpen, JSON.stringify(s));
    await ev(`document.querySelector('#askQ').focus(); true`);
    await sleep(180);
    s = await state();
    ok('键盘没弹时两行都在', s.dime === null && s.rowDisp !== 'none' && s.popDisp !== 'none', JSON.stringify(s));

    await metrics(VH - KB);   /* adjustResize：100dvh 与 vv 同步缩 */
    await sleep(420);
    s = await state();
    ok('adjustResize 不挂 data-kb／不补偿高度', s.dkb === null && (s.kbVar === '' || s.kbVar === '0px'), JSON.stringify(s));
    ok('但 data-ime 挂上了', s.dime === '1', JSON.stringify(s));
    ok('功能行收起', s.popDisp === 'none', s.popDisp);
    ok('聊天输入行也收起', s.rowDisp === 'none', s.rowDisp);
    ok('面板落在可视区内', s.panBottom <= s.visBottom + 1, JSON.stringify({ panBottom: s.panBottom, visBottom: s.visBottom }));

    await metrics(VH);
    await sleep(360);
    s = await state();
    ok('键盘收起 → data-ime 摘掉', s.dime === null, JSON.stringify(s));
    ok('两行回来', s.popDisp !== 'none' && s.rowDisp !== 'none', JSON.stringify(s));

    /* ---------- C. 只缩 vv：聊天输入框照旧可打字 ---------- */
    console.log('\n[C] 只缩 visualViewport（APK 边到边）+ 聊天输入框');
    await ev(`(function(){
      var vv = window.visualViewport;
      if (!window.__vv0) window.__vv0 = vv.height;
      Object.defineProperty(vv, 'height', { configurable: true, get: function () { return window.__vv0 - ${KB}; } });
      document.querySelector('#cxInput').focus();
      vv.dispatchEvent(new Event('resize'));
      return true;
    })()`);
    await sleep(360);
    s = await state();
    ok('data-kb 与 data-ime 都挂', s.dkb === String(KB) && s.dime === '1', JSON.stringify(s));
    ok('功能行收起', s.popDisp === 'none', s.popDisp);
    ok('聊天输入行留在原位（可继续打字）', s.rowDisp !== 'none', s.rowDisp);

    await ev(`(function(){
      var vv = window.visualViewport;
      Object.defineProperty(vv, 'height', { configurable: true, get: function () { return window.__vv0; } });
      vv.dispatchEvent(new Event('resize'));
      return true;
    })()`);
    await sleep(360);
    s = await state();
    ok('收起后 data-ime 摘掉', s.dime === null, JSON.stringify(s));

    /* ---------- D. adjustResize + 焦点在聊天输入框：只收功能行 ---------- */
    console.log('\n[D] adjustResize + 焦点在聊天输入框');
    await ev(`document.querySelector('#cxInput').focus(); true`);
    await sleep(160);
    await metrics(VH - KB);
    await sleep(420);
    s = await state();
    ok('data-ime 挂上、data-kb 不挂', s.dime === '1' && s.dkb === null, JSON.stringify(s));
    ok('功能行收起', s.popDisp === 'none', s.popDisp);
    ok('聊天输入行不收起', s.rowDisp !== 'none', s.rowDisp);
    await metrics(VH);
    await sleep(360);
    s = await state();
    ok('复原后 data-ime 摘掉', s.dime === null, JSON.stringify(s));

    /* ---------- E. 零异常 ---------- */
    console.log('\n[E] 控制台');
    ok('零异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n结果：' + pass + ' / ' + (pass + fail) + ' 通过' + (fail ? '，' + fail + ' 项失败' : ''));
    process.exitCode = fail ? 1 : 0;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
