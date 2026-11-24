/* 老链接还通不通 + 冷启动落点（2026-11-20 改口径）
   ⚠ 2026-11-20 起应用冷启动一律回聊天页（见 app.js boot 里那段「冷启动落回聊天页」），
     所以「打开 #/xinxun 就自动跳到某页」这条老口径**不再成立**：带任何 hash 进来都先抹平。
     这支量具改成两半：
       ① 冷启动带老 hash → 落聊天页（新口径）
       ② 站内把 hash 改成老链接 → 兼容重定向仍然生效（#/xinxun→#/home，#/xinxun?deck=tarot→#/divine） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8794, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-redir-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function chk(name, ok, got) {
  if (ok) pass++, console.log('  ✓ ' + name);
  else fail++, console.log('  ✗ ' + name + '   → ' + JSON.stringify(got));
}
(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-proxy-server',
    '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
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
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    const state = () => ev(`(location.hash||'(空)') + ' | ' + (document.body.dataset.view || '?')`);

    /* 冷启动：带 hash 进来（新口径＝一律落聊天） */
    const cold = async (tail) => {
      await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + tail });
      await sleep(1400);
      return state();
    };
    console.log('[1] 冷启动（新口径：落聊天页，hash 抹平）');
    let st = await cold('#/xinxun');
    chk('#/xinxun           冷启动 → 聊天页', /chuanxun/.test(st), st);
    st = await cold('#/xinxun?deck=tarot');
    chk('#/xinxun?deck=tarot 冷启动 → 聊天页', /chuanxun/.test(st), st);
    st = await cold('#/divine');
    chk('#/divine           冷启动 → 聊天页', /chuanxun/.test(st), st);

    console.log('[2] 站内跳老链接（兼容重定向仍要生效）');
    await cold('');
    await ev(`(function(){ location.hash = '#/xinxun?deck=tarot'; })()`);
    await sleep(1200);
    st = await state();
    chk('#/xinxun?deck=tarot 站内跳 → 占卜页', /divine/.test(st), st);

    await ev(`(function(){ location.hash = '#/xinxun'; })()`);
    await sleep(1200);
    st = await state();
    chk('#/xinxun 站内跳 → 聊天页', /chuanxun/.test(st), st);

    console.log('[3] 正常入口');
    await ev(`(function(){ location.hash = '#/divine'; })()`);
    await sleep(900);
    st = await state();
    chk('#/divine 站内跳 → 占卜页', /divine/.test(st), st);
  } catch (e) { fail++; console.log('异常：' + (e && e.message)); }
  finally { try { if (ws) ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} console.log('\n结果：' + pass + ' 过 / ' + fail + ' 挂'); process.exitCode = fail ? 1 : 0; }
})();
