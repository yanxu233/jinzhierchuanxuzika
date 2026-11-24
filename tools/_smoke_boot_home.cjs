/* 冷启动一律落回聊天页（2026-11-20）
   ① 带上一页的 hash 打开（#/cards、#/profile?cid=…）→ 落聊天页
   ② 无 hash 打开 → 聊天页
   ③ 站内跳转到 #/cards 仍然能进（别把 hashchange 也掐了）
   ④ 停在 #/cards 时刷新 → 回聊天页
   判据量浏览器盒子与 body[data-view]，不查源码字面量。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8831, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-boothome-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function chk(name, ok, got) {
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); }
}

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-proxy-server',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && (t.url === 'about:blank' || t.url.indexOf(BASE) === 0));
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      if (r.result && r.result.error) throw new Error(r.result.error.message);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');

    /* 读屏上现状：view 名、hash、聊天那张图钉在不在 */
    const snap = () => ev(`(function(){
      var v = document.body.dataset.view || '';
      var box = document.querySelector('.composer-dock, .composer-row');
      var r = box ? box.getBoundingClientRect() : null;
      return { view: v, hash: location.hash, chatInput: !!document.querySelector('.composer-row textarea, .composer-row input[type=text], #cxInput'),
               dockH: r ? Math.round(r.height) : 0 };
    })()`);

    const open = async (tail) => {
      await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + (tail || '') });
      await sleep(1400);
      return snap();
    };

    console.log('[1] 带上一页 hash 冷启动');
    let s = await open('#/cards');
    chk('#/cards 冷启动落聊天页', s.view === 'chuanxun', s);
    chk('  hash 被抹平', !s.hash || s.hash === '#/home', s);
    chk('  输入栏在', s.chatInput && s.dockH > 30, s);

    s = await open('#/profile?cid=c0');
    chk('#/profile?cid=c0 冷启动落聊天页', s.view === 'chuanxun', s);

    s = await open('');
    chk('无 hash 冷启动落聊天页', s.view === 'chuanxun', s);

    console.log('[2] 站内跳转照旧');
    await open('');
    await ev(`(function(){ location.hash = '#/cards'; })()`);
    await sleep(900);
    s = await snap();
    chk('站内跳 #/cards 能进字卡库', s.view === 'cards', s);

    console.log('[3] 停在字卡库时刷新');
    await send('Page.reload', { ignoreCache: true });
    await sleep(1600);
    s = await snap();
    chk('刷新后回聊天页', s.view === 'chuanxun', s);

    console.log('[4] 回到聊天后前进后退不受影响');
    await ev(`(function(){ location.hash = '#/cards'; })()`);
    await sleep(700);
    await ev(`(function(){ history.back(); })()`);
    await sleep(900);
    s = await snap();
    chk('后退回聊天页', s.view === 'chuanxun', s);
  } catch (e) {
    fail++;
    console.log('异常：' + (e && e.message));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n结果：' + pass + ' 过 / ' + fail + ' 挂');
    process.exitCode = fail ? 1 : 0;
  }
})();
