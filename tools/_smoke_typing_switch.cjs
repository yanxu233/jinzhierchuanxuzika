/* ===========================================================
   _smoke_typing_switch.cjs — 切联系人不许打断上一位的「正在输入」
   2026-12-03：A 发完话切到 B，A 那轮三点曾被全局 typing 开关清掉；
   回话钟照跑，但 A 的三点从此不再回来。现在 typing 按 cid 记，
   列表只画当前联系人那一位。量五件事：
   ① A 起 wait：A 显示三点；
   ② 切到 B：A 的 typing 仍活着，B 的列表不出现 A 的三点；
   ③ 切回 A：三点当场回来（不是等下一句才恢复）；
   ④ A 那轮落地：A 的三点收起、pending 清空；
   ⑤ 零控制台异常。
   用法：node tools/_smoke_typing_switch.cjs（自起 8766，已有服务就复用）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = 'http://127.0.0.1:8766/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-typing-switch-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

let PORT = 0;
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  const rootDir = path.join(__dirname, '..');
  let server = null, reuse = false;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: 8766, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    reuse = probe.indexOf('序字卡') >= 0 && probe.indexOf('app.js') >= 0;
  } catch (e) { reuse = false; }
  if (!reuse) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(rootDir, p);
      if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(8766, '127.0.0.1', r));
  }
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    const tok = 'ts' + Date.now() + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) { await sleep(300); break; }
      await sleep(150);
    }
    await ev(`localStorage.clear()`);

    const init = await ev(`(function(){
      var a = XZ.contacts()[0].id;
      var b = XZ.addContact({ name: '量具B' }).id;
      XZ.switchContact(a);
      var s = XZ.behaviorOf(a);
      s.replyMin = 6; s.replyMax = 6; s.rnOn = false; s.pokeProb = 0; s.bubbles = 1;
      XZ.touch();
      return { a: a, b: b };
    })()`);
    if (!init || !init.a || !init.b) throw new Error('建联系人失败');
    const stateReal = () => ev(`(function(){
      var list = document.querySelector('#chatList');
      return {
        cid: XZ.contactId(),
        pending: !!XZ.cxPending(),
        ta: !!XZ.cxTyping(${JSON.stringify(init.a)}),
        tb: !!XZ.cxTyping(${JSON.stringify(init.b)}),
        dots: !!(list && list.querySelector('.msg-bubble.dots'))
      };
    })()`);

    console.log('\n[1] A 起一轮等待：A 显示三点');
    await ev(`XZ.cxReply()`);
    await sleep(180);
    let s = await stateReal();
    ok('A 的 typing 开着', s.ta === true, JSON.stringify(s));
    ok('A 的聊天列表有三点', s.dots === true, JSON.stringify(s));
    ok('回复链在途', s.pending === true, JSON.stringify(s));

    console.log('\n[2] 切到 B：A 的状态留着，B 的页面不出现 A 的三点');
    await ev(`XZ.switchContact(${JSON.stringify(init.b)})`);
    await sleep(220);
    s = await stateReal();
    ok('切到了 B', s.cid === init.b, JSON.stringify(s));
    ok('A 的 typing 没被打断', s.ta === true, JSON.stringify(s));
    ok('B 自己没有 typing', s.tb === false, JSON.stringify(s));
    ok('B 的列表没有三点', s.dots === false, JSON.stringify(s));

    console.log('\n[3] 切回 A：三点当场回来');
    await ev(`XZ.switchContact(${JSON.stringify(init.a)})`);
    await sleep(220);
    s = await stateReal();
    ok('回到了 A', s.cid === init.a, JSON.stringify(s));
    ok('A 的 typing 仍在', s.ta === true, JSON.stringify(s));
    ok('A 的三点恢复显示', s.dots === true, JSON.stringify(s));

    console.log('\n[4] 这一轮落地：A 的三点收起');
    let settled = false;
    for (let i = 0; i < 60; i++) {
      s = await stateReal();
      if (!s.ta && !s.pending && !s.dots) { settled = true; break; }
      await sleep(200);
    }
    ok('落地后 A 的 typing 收起', settled === true, JSON.stringify(s));

    console.log('\n[5] 零异常');
    ok('控制台无异常', errors.length === 0, errors.join(' | ').slice(0, 240));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error(e && e.stack || String(e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server && server.close(); } catch (e) {}
  }
})();
