/* ===========================================================
   _smoke_callvoice.cjs — 通话设置与 MiniMax 语音合并入口（2026-12-15）
   跑法：node tools/_smoke_callvoice.cjs（自起临时端口 server，430×920）

   守这些事：
     A 源码：抽屉「这一位」只有一行 callvoice（旧 minimax/callset 行不再摆）、
       双页签壳 tabbedSheet 接线、DRAWER_FEAT 两枚任一开着才摆、CSS v421 合并选择器、
       英译表有合并后的名字与副标；
     B 运行期：真点合并行开双页签面板（默认落通话设置，切到 MiniMax 语音再切回来）、
       只开一枚功能时只列那一枚页签、两枚都收时抽屉行不摆、抽屉已开着拨开关 CSS 当场藏、
       老口 XZ.openCallSettings / XZ.MiniMax.openPanel 仍各自开得出、零页面异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-callvoice-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

const APP = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
const LANG = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');

(async () => {
  console.log('\n[A] 源码');
  ok('抽屉「这一位」有 callvoice 合并行（短名「通话与语音」）、旧的 minimax/callset 行不在 GROUPS',
    /k: 'callvoice'[^}]*name: '通话与语音'/.test(APP) &&
    !/\{ k: 'minimax', ic:/.test(APP) && !/\{ k: 'callset', ic:/.test(APP));
  ok('DRAWER_FEAT 映射 + 两枚任一开着才摆',
    /callvoice: 'callset'/.test(APP) &&
    /if \(k === 'callvoice'\) \{[\s\S]{0,160}XZ\.featOn\('callset'\) \|\| XZ\.featOn\('minimax'\)/.test(APP));
  ok('抽屉点击走 XZ.openCallVoicePanel、旧 data-k 分叉仍留着',
    /if \(k === 'callvoice'\) \{[\s\S]{0,120}XZ\.openCallVoicePanel\(\)/.test(APP) &&
    /else if \(k === 'minimax'\)/.test(APP) && /else if \(k === 'callset'\)/.test(APP));
  ok('双页签壳用 tabbedSheet，页签＝call/voice，带功能开关筛选',
    /XZ\.openCallVoicePanel = function \(\) \{[\s\S]{0,800}tabbedSheet\('通话设置与 MiniMax 语音', tabs, callOn \? 'call' : 'voice'\)/.test(APP) &&
    /k: 'call', n: '通话设置'/.test(APP) && /k: 'voice', n: 'MiniMax 语音'/.test(APP));
  ok('CSS v421 用合并选择器（callset 与 minimax 都收着才藏）',
    /html\[data-feat-minimax="0"\]\[data-feat-callset="0"\] \.drawer-item\[data-k="callvoice"\]/.test(CSS));
  ok('英译表有合并后的名字与副标（含抽屉短名）',
    /'通话与语音': 'Calls & voice'/.test(LANG) &&
    /'接不接 · 打多久 · 音色模型': 'Answer or not · length · voice'/.test(LANG) &&
    /'通话设置与 MiniMax 语音': 'Calls & MiniMax voice'/.test(LANG));

  /* ---------- 起服务与浏览器（临时端口，别抢别的量具） ---------- */
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    res.writeHead(200, { 'Content-Type': (mime[path.extname(fp)] || 'application/octet-stream') + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const HTTP_PORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + HTTP_PORT + '/index.html';

  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && (m.params.exceptionDetails.text || '')) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: false });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) {
      if (await ev(`typeof XZ === 'object' && !!XZ.openDrawer && !!document.querySelector('.view')`).catch(() => false)) break;
      await sleep(200);
    }
    await sleep(300);

    console.log('\n[B] 运行期');

    /* 1. 抽屉：只剩一行合并入口 */
    await ev(`XZ.openDrawer(); 1`); await sleep(420);
    const rowInfo = await ev(`(function(){
      var g=[].filter.call(document.querySelectorAll('.dw-grp'),function(x){var t=x.querySelector('.dw-gt');return t&&t.textContent==='这一位';})[0];
      var keys=g?[].map.call(g.querySelectorAll('.drawer-item'),function(e){return e.dataset.k;}).join(','):'';
      var b=document.querySelector('.drawer-item[data-k="callvoice"]');
      return {keys:keys, has:!!b, txt:b?b.textContent.trim():''};
    })()`);
    ok('抽屉「这一位」只有一行 callvoice，名字写着短名「通话与语音」（副标带音色）',
      rowInfo.keys === 'appearance,perm,sound,callvoice,askai' && rowInfo.has &&
      rowInfo.txt.indexOf('通话与语音') >= 0 && rowInfo.txt.indexOf('音色') >= 0, JSON.stringify(rowInfo));
    ok('反向：抽屉里没有旧的 minimax/callset 两行',
      await ev(`!document.querySelector('.drawer-item[data-k="minimax"]') && !document.querySelector('.drawer-item[data-k="callset"]')`));

    /* 2. 真点合并行：双页签面板，默认落通话设置 */
    await ev(`document.querySelector('.drawer-item[data-k="callvoice"]').click(); 1`); await sleep(480);
    const p1 = await ev(`(function(){
      var h=document.querySelector('.ov .sheet-hd');
      return {drawer:!!document.querySelector('.drawer-ov'), title:h?h.textContent.trim():'',
        tabs:[].map.call(document.querySelectorAll('.ov .sheet-tabs [data-tk]'),function(b){return b.dataset.tk;}).join(','),
        on:(document.querySelector('.ov .sheet-tabs [data-tk].on')||{dataset:{}}).dataset.tk||'',
        scope:!!document.querySelector('.ov #ckScope'), tryBtn:!!document.querySelector('.ov #ckTryBtn'),
        mm:!!document.querySelector('.ov #mmKey')};
    })()`);
    ok('点合并行：抽屉收、双页签「call,voice」、默认通话设置（全局/这一位与「走一遍」都在）',
      !p1.drawer && p1.title === '通话设置与 MiniMax 语音' && p1.tabs === 'call,voice' &&
      p1.on === 'call' && p1.scope && p1.tryBtn && !p1.mm, JSON.stringify(p1));

    /* 3. 切 MiniMax 页签再切回 */
    await ev(`document.querySelector('.sheet-tabs [data-tk="voice"]').click(); 1`); await sleep(480);
    const p2 = await ev(`(function(){
      var h=document.querySelector('.ov .sheet-hd');
      return {title:h?h.textContent.trim():'', on:(document.querySelector('.ov .sheet-tabs [data-tk].on')||{dataset:{}}).dataset.tk||'',
        key:!!document.querySelector('.ov #mmKey'), voice:!!document.querySelector('.ov #mmVoice'),
        scopeGone:!document.querySelector('.ov #ckScope')};
    })()`);
    ok('切「MiniMax 语音」页签：Key 与这一位音色都在，通话那页已换掉',
      p2.title === '通话设置与 MiniMax 语音' && p2.on === 'voice' && p2.key && p2.voice && p2.scopeGone, JSON.stringify(p2));
    await ev(`document.querySelector('.sheet-tabs [data-tk="call"]').click(); 1`); await sleep(480);
    ok('切回「通话设置」页签：通话那页回来',
      await ev(`!!document.querySelector('.ov #ckScope') && (document.querySelector('.ov .sheet-tabs [data-tk].on')||{dataset:{}}).dataset.tk === 'call'`));
    await ev(`XZ.closeSheet(); 1`); await sleep(240);

    /* 4. 只开一枚功能：页签只列那一枚 */
    await ev(`(function(){ XZ.featSet('callset', false); XZ.featSet('minimax', true); return 1; })()`); await sleep(160);
    await ev(`XZ.openDrawer(); 1`); await sleep(300);
    ok('只收 callset：合并行仍摆', await ev(`!!document.querySelector('.drawer-item[data-k="callvoice"]')`));
    await ev(`document.querySelector('.drawer-item[data-k="callvoice"]').click(); 1`); await sleep(460);
    ok('只收 callset：合并面板只列「MiniMax 语音」一枚页签并直接落它',
      await ev(`document.querySelectorAll('.ov .sheet-tabs [data-tk]').length === 1 && document.querySelector('.ov .sheet-tabs [data-tk]').dataset.tk === 'voice' && !!document.querySelector('.ov #mmKey')`));
    await ev(`XZ.closeSheet(); 1`); await sleep(240);

    await ev(`(function(){ XZ.featSet('callset', true); XZ.featSet('minimax', false); return 1; })()`); await sleep(160);
    await ev(`XZ.openDrawer(); 1`); await sleep(300);
    ok('只收 minimax：合并行仍摆', await ev(`!!document.querySelector('.drawer-item[data-k="callvoice"]')`));
    await ev(`document.querySelector('.drawer-item[data-k="callvoice"]').click(); 1`); await sleep(460);
    ok('只收 minimax：合并面板只列「通话设置」一枚页签并落在通话页',
      await ev(`document.querySelectorAll('.ov .sheet-tabs [data-tk]').length === 1 && document.querySelector('.ov .sheet-tabs [data-tk]').dataset.tk === 'call' && !!document.querySelector('.ov #ckScope')`));
    await ev(`XZ.closeSheet(); 1`); await sleep(240);

    /* 5. 两枚都收：抽屉不摆；已开着时 CSS 当场藏 */
    await ev(`(function(){ XZ.featSet('callset', false); XZ.featSet('minimax', false); return 1; })()`); await sleep(160);
    await ev(`XZ.openDrawer(); 1`); await sleep(300);
    ok('两枚都收：抽屉合并行不摆', await ev(`!document.querySelector('.drawer-item[data-k="callvoice"]')`));
    await ev(`XZ.closeDrawer(); 1`); await sleep(160);
    await ev(`(function(){ XZ.featSet('callset', true); XZ.featSet('minimax', true); return 1; })()`); await sleep(160);
    await ev(`XZ.openDrawer(); 1`); await sleep(300);
    ok('两枚都开：抽屉合并行回来', await ev(`!!document.querySelector('.drawer-item[data-k="callvoice"]')`));
    await ev(`(function(){ XZ.featSet('callset', false); XZ.featSet('minimax', false); return 1; })()`); await sleep(160);
    ok('抽屉已画好时拨两枚开关：CSS 兜底当场把合并行藏掉',
      await ev(`getComputedStyle(document.querySelector('.drawer-item[data-k="callvoice"]')).display === 'none'`));
    await ev(`(function(){ XZ.featSet('callset', true); XZ.featSet('minimax', true); return 1; })()`); await sleep(160);
    await ev(`XZ.closeDrawer(); 1`); await sleep(160);

    /* 6. 老口仍各自开得出 */
    await ev(`XZ.openCallSettings(); 1`); await sleep(420);
    ok('老口 XZ.openCallSettings 仍单独开得出（标题「通话设置」，有 #ckScope）',
      await ev(`!!document.querySelector('.ov #ckScope') && ((document.querySelector('.ov .sheet-hd')||{}).textContent||'').trim() === '通话设置'`));
    await ev(`XZ.closeSheet(); 1`); await sleep(220);
    await ev(`XZ.MiniMax.openPanel(); 1`); await sleep(420);
    ok('老口 XZ.MiniMax.openPanel 仍单独开得出（标题「MiniMax 语音」，有 #mmKey）',
      await ev(`!!document.querySelector('.ov #mmKey') && ((document.querySelector('.ov .sheet-hd')||{}).textContent||'').trim() === 'MiniMax 语音'`));
    await ev(`XZ.closeSheet(); 1`); await sleep(200);

    ok('零页面异常', errors.length === 0, errors.join(' | '));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n==== ' + pass + ' ok / ' + fail + ' FAIL ====');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('量具自己炸了：', e); process.exit(1); });
