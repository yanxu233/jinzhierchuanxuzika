/* _smoke_feats_opt.cjs — 功能开关优化（2026-12-20）：撤销/高影响确认/按人直达/跨标签/统一出口/无障碍 */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8976;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-featopt-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120); } catch (e) {}
  }
});
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const APP = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const CORE = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
const EN = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  console.log('\n[A] 源码');
  ok('A1 高影响名单有字卡库/状态字卡 + 二次确认', /var FEAT_HIGH = \{/.test(APP) && /lib:/.test(APP) && /cardlib:/.test(APP) && /XZ\.confirm/.test(APP));
  ok('A2 撤销条与关闭浮层监听在', /function featUndoShow/.test(APP) && /xz:featchange/.test(APP) && /featUndoShow/.test(APP));
  ok('A3 按人功能行有直达入口', /data-feat-per=/.test(APP) && /watch\?tab=people/.test(APP));
  ok('A4 跨标签同步（storage 事件 + 广播写入）', /xz-feat-sync/.test(CORE) && /featSyncApply/.test(CORE) && /featSyncPush/.test(CORE));
  ok('A5 统一消息出口兜底 featMsgBlocked', /function featMsgBlocked/.test(CORE) && /featMsgBlocked\(m, cid\)/.test(CORE));
  ok('A6 CSS：44px 热区/撤销条/焦点/减少动效', /feat-swwrap/.test(CSS) && /min-height:44px/.test(CSS) && /\.feat-undo\{/.test(CSS) && /focus-visible/.test(CSS) && /prefers-reduced-motion/.test(CSS));
  ok('A7 动态英文规则（已关闭 N 项 · 开启 M 项 等）', /已关闭 \(\\d\+\) 项 · 开启 \(\\d\+\) 项/.test(EN) && /开启全部 \(\\d\+\) 项功能/.test(EN));
  ok('A8 备份整包随 data 导出（含开关状态）', /JSON\.parse\(JSON\.stringify\(XZ\.data\)\)/.test(CORE) && /XZ\.backupBundle/.test(CORE));

  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 140));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: BASE + '?_ms=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) {
      if (await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false)) { await sleep(500); break; }
      await sleep(150);
    }
    await ev(`location.hash = '#/feats'; 1`);
    for (let i = 0; i < 90; i++) {
      if (await ev(`!!document.querySelector('#ftAll')`).catch(() => false)) { await sleep(300); break; }
      await sleep(150);
    }
    console.log('\n[B] 运行期');
    ok('B1 功能面板已开，按人行（per）有直达按钮', await ev(`(function(){
      var per = XZ.FEATS.filter(function(m){return m.per;}).length;
      return document.querySelectorAll('[data-feat-per]').length === per && per >= 5;
    })()`));
    ok('B2 开关热区 ≥44px（外层 label），checkbox 可聚焦', await ev(`(function(){
      var wrap = document.querySelector('.feat-swwrap'); var sw = document.querySelector('#ftSw-cards');
      return !!wrap && wrap.getBoundingClientRect().height >= 43.5 && getComputedStyle(wrap).cursor === 'pointer' && !!sw && sw.getAttribute('role') === 'switch';
    })()`));

    /* 普通开关 + 撤销 */
    await ev(`document.querySelector('#ftSw-cards').click(); 1`);
    await sleep(200);
    ok('B3 普通关闭立即生效并出现撤销条', await ev(`!XZ.featOn('cards') && !!document.getElementById('featUndo') && document.querySelector('.feat-undo-btn').textContent === '撤销'`));
    await ev(`document.querySelector('.feat-undo-btn').click(); 1`);
    await sleep(200);
    ok('B4 点撤销恢复原状态且撤销条消失', await ev(`XZ.featOn('cards') && !document.getElementById('featUndo')`));

    /* 高影响：字卡库先确认，再撤销 */
    await ev(`document.querySelector('#ftSw-lib').click(); 1`);
    await sleep(160);
    ok('B5 关字卡库先出二次确认、确认前仍是开的', await ev(`!!document.querySelector('.confirm') && /关闭「字卡库」/.test(document.querySelector('.confirm h3').textContent) && XZ.featOn('lib') === true`));
    await ev(`document.querySelector('.confirm [data-r="0"]').click(); 1`);
    await sleep(160);
    ok('B6 取消后仍开着、不出撤销条', await ev(`XZ.featOn('lib') === true && !document.getElementById('featUndo')`));
    await ev(`document.querySelector('#ftSw-lib').click(); 1`);
    await sleep(160);
    await ev(`document.querySelector('.confirm [data-r="1"]').click(); 1`);
    await sleep(220);
    ok('B7 确认后真的关闭并给撤销', await ev(`!XZ.featOn('lib') && !!document.getElementById('featUndo') && XZ.data.settings.feats.lib === false`));
    await ev(`document.querySelector('.feat-undo-btn').click(); 1`);
    await sleep(200);
    ok('B8 撤销后字卡库恢复', await ev(`XZ.featOn('lib') === true`));

    /* 全部开启：先确认，确认后带撤销 */
    await ev(`document.querySelector('#ftSw-cards').click(); 1`);
    await sleep(200);
    await ev(`document.querySelector('#ftSw-gift').click(); 1`);
    await sleep(240);
    await ev(`document.querySelector('#ftAll').click(); 1`);
    await sleep(160);
    ok('B9 全部开启先确认、确认前仍关着', await ev(`!!document.querySelector('.confirm') && /开启全部 2 项功能/.test(document.querySelector('.confirm h3').textContent) && !XZ.featOn('cards') && !XZ.featOn('gift')`));
    await ev(`document.querySelector('.confirm [data-r="1"]').click(); 1`);
    await sleep(220);
    ok('B10 确认后全部开启并给撤销', await ev(`XZ.featOn('cards') && XZ.featOn('gift') && !!document.getElementById('featUndo')`));
    await ev(`document.querySelector('.feat-undo-btn').click(); 1`);
    await sleep(200);
    ok('B11 撤销全部开启后恢复原先两项关闭', await ev(`!XZ.featOn('cards') && !XZ.featOn('gift')`));
    await ev(`(function(){ XZ.featsReset(); return 1; })()`);

    /* 按人直达 */
    await ev(`document.querySelector('[data-feat-per="sched"]').click(); 1`);
    await sleep(700);
    ok('B12 点「仅对某位关」直达 监视 → 联系人权限', await ev(`location.hash.indexOf('#/watch?tab=people') === 0`));
    await ev(`location.hash = '#/feats'; 1`);
    await sleep(500);

    /* 跨标签同步（模拟 storage 事件） */
    await ev(`window.dispatchEvent(new StorageEvent('storage', { key:'xz-feat-sync', newValue: JSON.stringify({ t: Date.now(), feats: { cards: false }, by: {} }) })); 1`);
    await sleep(220);
    ok('B13 收到别的标签页广播后当场关掉对应功能并更新属性', await ev(`!XZ.featOn('cards') && document.documentElement.getAttribute('data-feat-cards') === '0'`));
    await ev(`(function(){ XZ.featsReset(); return 1; })()`);

    /* 统一出口兜底 */
    await ev(`XZ.featSet('gift', false)`);
    await sleep(120);
    const pushed = await ev(`(function(){
      var c = XZ.contactId(); var before = (XZ.chat(c).msgs || []).length;
      var r = XZ.push('ta', 'should-not-land', { kind: 'gift' }, c);
      return { blocked: !!(r && r.blocked), same: (XZ.chat(c).msgs || []).length === before };
    })()`);
    ok('B14 关闭后漏网定时器走 XZ.push 也被拦截（不落消息）', pushed && pushed.blocked === true && pushed.same === true, JSON.stringify(pushed));
    await ev(`XZ.featSet('gift', true)`);

    /* 关功能时收起对应浮层 */
    await ev(`(function(){
      var p = document.getElementById('giftPanel'); if (p) p.hidden = false;
      XZ.featSet('gift', false);
      return 1;
    })()`);
    await sleep(160);
    ok('B15 关掉商场后聊天礼物面板当场收起', await ev(`(function(){ var p = document.getElementById('giftPanel'); return !p || p.hidden === true; })()`));
    await ev(`XZ.featSet('gift', true)`);

    ok('B16 全程零未捕获异常', errors.length === 0, errors.join(' | '));
    console.log('\n合计：' + pass + ' 过 / ' + fail + ' 败');
    if (fail) process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
})();
