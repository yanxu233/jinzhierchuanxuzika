/* ===========================================================
   _smoke_chat_order.cjs — 聊天消息时间序（2026-12-16）
   跑法：node tools/_smoke_chat_order.cjs（复用 8766 dev server，没有就自起；CDP，需 Chrome）

   口径（用户：「更新之后聊天里消息时间混乱了」）：
     启动时 dailyEnsure 先落 12-16 的消息，随后中断通话收口用旧 rec.endAt 补一行 12-15 的通话记录；
     XZ.push 原来只往末尾追加 → 旧时间夹在新消息中间，日期分隔行 12-16 → 12-15 → 12-16 乱跳。
     修法：push 按 t 插回时间位；载入旧档时把已乱序的 msgs 稳定重排一次。
     S. 静态源码：sortChatMsgs 在、readArchive 调它、push 不再盲目 append。
     R. 运行期：带旧 t 的 push 插到正确位置；同 t 保序；通话中断收口补的行落在 12-15 消息位；
        旧档乱序 msgs 经 XZ.load() 自愈排序。
     Z. 零异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE_ROOT = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const BASE = 'http://127.0.0.1:8766/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-smoke-chat-order-' + Date.now());
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? '  →  ' + JSON.stringify(extra) : '')); }
}

module.exports = async function run() {
  const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  console.log('S. 静态源码');
  ok('S1 sortChatMsgs 定义在 core', /function sortChatMsgs\(msgs\)/.test(core));
  ok('S2 readArchive 里对 chats.msgs 做重排', /sortChatMsgs\(ch\.msgs\)/.test(core));
  ok('S3 XZ.push 按 t 插回原位（有 while pos 回溯）', /var pos = ms\.length;[\s\S]{0,220}ms\.splice\(pos, 0, m\)/.test(core));
  ok('S4 中断收口仍按 rec.endAt 补记（回填历史），交给排序兜住', /XZ\.push\('system', txt, \{ t: rec\.endAt \|\| Date\.now\(\) \}/.test(core));

  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  let server = null, PORT = 0, ws = null, chrome = null;
  const errors = [];
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  function getJSON(p) {
    return new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
  }
  try {
    let ours = false;
    try {
      const probe = await new Promise((res) => {
        http.get({ host: '127.0.0.1', port: 8766, path: '/index.html' }, (r) => {
          let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
        }).on('error', () => res(''));
      });
      ours = probe.indexOf('序字卡') >= 0 && probe.indexOf('view-chuanxun.js') >= 0;
    } catch (e) {}
    if (!ours) {
      server = http.createServer((req, res) => {
        let p = decodeURIComponent(req.url.split('?')[0]);
        if (p === '/') p = '/index.html';
        const fp = path.join(SERVE_ROOT, p);
        if (!fp.startsWith(SERVE_ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
        const ext = path.extname(fp);
        const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' }); fs.createReadStream(fp).pipe(res);
      });
      await new Promise(r => server.listen(8766, '127.0.0.1', r));
    }
    chrome = spawn(CHROME, [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
      '--window-size=393,800', '--no-proxy-server', 'about:blank'
    ], { stdio: 'ignore' });
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d0 = m.params && m.params.exceptionDetails;
        errors.push(String((d0 && d0.text) || 'exception') + ' :: ' + String((d0 && d0.exception && d0.exception.description) || '').slice(0, 300));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 6000)) { if (await ev(expr)) return true; await sleep(180); }
      return false;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 800, deviceScaleFactor: 2, mobile: true });
    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) { if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break; await sleep(150); }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break; await sleep(250);
      }
    };
    await nav(); await ev(`localStorage.clear()`); await nav();
    await ev(`(function(){var hs=document.querySelectorAll('.hello,.hello-ov,.hello-note,.confirm,#boot');for(var i=0;i<hs.length;i++)hs[i].remove();return 1;})()`);

    console.log('R. 运行期');
    ok('R1 带旧 t 的 push 插回时间位（a,c,b 而不是 a,b,c）', await ev(`(function(){
      var cid = XZ.contactId(), c = XZ.chat(cid); c.msgs.length = 0;
      var base = new Date(2026, 11, 15, 23, 0, 0).getTime();
      XZ.push('me', 'a', { t: base }, cid);
      XZ.push('me', 'b', { t: base + 86400000 }, cid);
      XZ.push('me', 'c', { t: base + 60000 }, cid);
      return c.msgs.map(function(m){return m.text;}).join(',') === 'a,c,b';
    })()`));
    ok('R2 同一时刻的消息保持原到达顺序', await ev(`(function(){
      var cid = XZ.contactId(), c = XZ.chat(cid); c.msgs.length = 0;
      var t = new Date(2026, 11, 16, 8, 0, 0).getTime();
      XZ.push('me', 'x', { t: t }, cid); XZ.push('me', 'y', { t: t }, cid); XZ.push('me', 'z', { t: t }, cid);
      return c.msgs.map(function(m){return m.text;}).join(',') === 'x,y,z';
    })()`));
    ok('R3 正常递增 push 照旧末尾追加', await ev(`(function(){
      var cid = XZ.contactId(), c = XZ.chat(cid); c.msgs.length = 0;
      var t = new Date(2026, 11, 16, 8, 0, 0).getTime();
      XZ.push('me', '1', { t: t }, cid); XZ.push('me', '2', { t: t + 1000 }, cid); XZ.push('me', '3', { t: t + 2000 }, cid);
      return c.msgs.map(function(m){return m.text;}).join(',') === '1,2,3';
    })()`));
    ok('R4 中断通话收口补的行（旧 endAt）落在 12-15，不跑到 12-16 消息后面', await ev(`(function(){
      var cid = XZ.contactId(), c = XZ.chat(cid); c.msgs.length = 0;
      var t0 = new Date(2026, 11, 15, 22, 0, 0).getTime();
      var rec = XZ.callOpen(cid, 'voice');
      rec.connAt = t0;
      var lastSeen = t0 + 4316000;
      localStorage.setItem('xuzika-call-live-seen', JSON.stringify({ id: rec.id, at: lastSeen }));
      XZ.push('me', '今日留言', { t: new Date(2026, 11, 16, 0, 5, 0).getTime() }, cid);
      XZ.callSettleAll();
      var ms = c.msgs;
      var iCall = -1, iDaily = -1;
      for (var i = 0; i < ms.length; i++) { if (/通话中断/.test(ms[i].text || '')) iCall = i; if (ms[i].text === '今日留言') iDaily = i; }
      var sorted = true;
      for (var j = 1; j < ms.length; j++) if ((Number(ms[j].t)||0) < (Number(ms[j-1].t)||0)) sorted = false;
      localStorage.removeItem('xuzika-call-live-seen');
      return rec.outcome === 'drop' && iCall >= 0 && iDaily >= 0 && iCall < iDaily && sorted;
    })()`));
    ok('R5 旧档乱序 msgs 载入时稳定重排（XZ.load 自愈）', await ev(`(function(){
      var cid = XZ.contactId();
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || 'null');
      if (!raw || !raw.chats || !raw.chats[cid]) return false;
      var base = new Date(2026, 11, 15, 23, 0, 0).getTime();
      raw.chats[cid].msgs = [
        { id: 'm_a', from: 'me', text: 'a', t: base },
        { id: 'm_c', from: 'me', text: 'c', t: base + 86400000 },
        { id: 'm_b', from: 'me', text: 'b', t: base + 60000 },
        { id: 'm_d', from: 'system', text: 'd', t: base + 86400000 }
      ];
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      XZ.load();
      var ms = XZ.chat(cid).msgs;
      return ms.map(function(m){return m.text;}).join(',') === 'a,b,c,d' &&
        ms[1].t === base + 60000 && ms[2].t === base + 86400000;
    })()`));

    ok('Z. 全程零异常', errors.length === 0, errors.slice(0, 3));
  } catch (e) {
    fail++;
    console.error('  量具崩了：', e && e.message || e);
    if (errors.length) console.error('  页面异常：', errors.slice(0, 5).join('\n'));
  } finally {
    if (ws) { try { ws.close(); } catch (e) {} }
    if (chrome) { try { chrome.kill(); } catch (e) {} }
    if (server) { try { server.close(); } catch (e) {} }
    for (let i = 0; i < 8; i++) {
      try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
      try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120); } catch (e) {}
    }
  }
  console.log('\n结果：' + pass + ' ok / ' + fail + ' FAIL');
  return fail;
};

if (require.main === module) {
  module.exports().then((f) => process.exit(f ? 1 : 0)).catch((e) => { console.error(e); process.exit(2); });
}
