/* ===========================================================
   _smoke_profile_foot.cjs — 联系人主页「页尾收口句」已删（2026-11-28 圈图直派）
   用户圈出 #/profile 五个页签底部的「今天先到这儿／下一次日常 · 约 18:01」，
   口径：很奇怪，删掉。本量具守这条删除，带反向对照。
   量这些：
   1. .pfpage 里没有 #pfFoot / .pf-foot 节点；CSS 里没有 .pf-foot 规则。
   2. 五个页签逐一打开，整页文本都搜不到「先到这儿」「下一次日常」。
   3. 右上日历打开→换档→关闭（onClose 会重画面板），不抛异常、页尾仍不出现。
   4. 反向对照：把旧页尾 DOM 注回去后，「无节点」「无文案」两条断言必须翻红。
   跑法：node tools/_smoke_profile_foot.cjs
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8779;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-foot-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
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
    const page = (list || []).find(t => t.type === 'page' && String(t.url).indexOf('127.0.0.1') >= 0) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    /* 冷启动先落聊天页（app.js boot 抹 hash），再站内写 hash 进联系人页。 */
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken });
      for (let i = 0; i < 80; i++) {
        const up = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object'`);
        if (up) break;
        await sleep(150);
      }
      if (hash && hash !== '#/home') { await ev('location.hash = ' + JSON.stringify(hash)); await sleep(150); }
      for (let i = 0; i < 80; i++) {
        if (await ev(`!!document.querySelector('.view')`)) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('页面没就绪');
    };

    await nav('#/profile?cid=c0');
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('.pfpage')`)) break;
      if (i === 18 || i === 36) await ev(`location.hash = '#/profile?cid=c0'; 1`);
      await sleep(150);
    }
    await sleep(300);
    ok('联系人主页已打开', await ev(`!!document.querySelector('.pfpage')`));

    /* 1. DOM 与 CSS 都没有页尾 */
    const shape = await ev(`(function(){
      var p = document.querySelector('.pfpage');
      return { hasId: !!document.querySelector('#pfFoot'), hasCls: !!document.querySelector('.pf-foot'),
        kids: p ? p.children.length : -1 };
    })()`);
    ok('联系人页没有 #pfFoot 节点', shape.hasId === false, JSON.stringify(shape));
    ok('联系人页没有 .pf-foot 节点', shape.hasCls === false);

    const cssTxt = await ev(`fetch('css/muse-views.css?_ms=' + Date.now()).then(function(r){return r.text()})`);
    ok('CSS 里不再有 .pf-foot 规则', !/\.pf-foot\s*\{/.test(cssTxt || ''));

    /* 2. 六个页签逐一打开，页面文本里都没有那两句 */
    const tabs = await ev(`Array.prototype.map.call(document.querySelectorAll('.pf-tab'), function(b){return b.dataset.k})`);
    ok('六枚页签都在（2026-11-30 补外卖；2026-12-16 撤掉小屋）',
      JSON.stringify(tabs.slice().sort()) === JSON.stringify(['bank', 'gift', 'letter', 'sched', 'status', 'takeout']),
      JSON.stringify(tabs));
    for (const k of tabs) {
      await ev(`(function(){var b=document.querySelector('.pf-tab[data-k="${k}"]'); if(b) b.click(); return !!b})()`);
      await sleep(120);
      const txt = await ev(`document.querySelector('.pfpage').innerText`);
      const bad = /先到这儿|下一次日常/.test(String(txt || ''));
      ok('页签 ' + k + ' 底部不再有页尾收口句', !bad, bad ? String(txt).slice(-60) : '');
    }

    /* 3. 日历换档再关闭：onClose 曾调 paintFoot，删除后不能抛异常 */
    const cal = await ev(`(function(){var b=document.querySelector('.pf-baracts [data-act="date"], [data-act="date"]'); if(b){b.click(); return true} return false})()`);
    ok('右上日历可打开', cal === true);
    await sleep(200);
    const ds = await ev(`(function(){var b=document.querySelector('.pf-span[data-s="week"]'); if(b){b.click(); return true} return false})()`);
    ok('日历可切到周档', ds === true);
    await sleep(150);
    const closed = await ev(`(function(){var b=document.querySelector('#dsDone') || document.querySelector('.ov .sheet-back') || document.querySelector('.ov .sheet-x') || document.querySelector('.sheet-x'); if(b){b.click(); return true} return false})()`);
    await sleep(250);
    ok('关掉日历后仍无页尾', await ev(`!document.querySelector('#pfFoot') && !document.querySelector('.pf-foot')`), 'closed=' + closed);

    /* 4. 反向对照：把旧页尾注回去，前面两条「无」断言必须翻红 */
    const rev = await ev(`(function(){
      var p = document.querySelector('#pfPane');
      var d = document.createElement('div');
      d.className = 'pf-foot'; d.id = 'pfFoot';
      d.innerHTML = '<span>今天先到这儿</span>';
      p.parentNode.insertBefore(d, p.nextSibling);
      return { hasId: !!document.querySelector('#pfFoot'),
        hasWord: document.querySelector('.pfpage').innerText.indexOf('今天先到这儿') >= 0 };
    })()`);
    ok('【反向对照】注回旧页尾后，「无 #pfFoot」断言必须翻红', rev.hasId === true);
    ok('【反向对照】注回旧页尾后，「无收口句」断言必须翻红', rev.hasWord === true);

    ok('全程无控制台异常', errors.length === 0, errors.length ? errors.slice(0, 3).join(' | ') : '');

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('BOOT FAIL', e && e.message || e);
    process.exitCode = 2;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
