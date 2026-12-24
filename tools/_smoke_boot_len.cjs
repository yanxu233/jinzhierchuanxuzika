/* ===========================================================
   _smoke_boot_len.cjs — 开屏不再把「想用」的人扣两秒（2026-12-08）
   用户：「优化安卓和 ios 使用流畅度还能怎么优化」→ 开屏缩短。

   原来 minMs = 3200ms（＋700ms 淡出）：首页常常 0.9~1.2 秒就挂好了，
   却还要在窗景里干等两秒多——冷启动到能点约 4 秒。
   2026-12-08 收到 1800ms；同月 20 日窗外照用户初版重画成「小窗＋蓝天白云」后，
   用户：「如果你把动画做长了一点，那开屏动画可以默认时间长一点点。但的时间也是要几秒，
   不要过长过离谱」——提到 2600ms（云要飘一阵才看得见），仍比最早的 3200 短；
   「最短」语义与 7s 兜底都没变。

   守四件事：
     ① 源码：minMs=2600（不是 3200、也不是旧的 1800），兜底 7s 与 sayHold 让路那几处原样；
     ② 运行期：1.0 秒时开屏仍在（不是直接跳过，窗景还在演）；
     ③ 运行期：2.2 秒时还没开始退（最短停留没到）；
     ④ 运行期：4.2 秒内已经退完（boot 节点不在、或已进 boot--out）。
   跑法：node tools/_smoke_boot_len.cjs        （加 XZ_SERVE=dist 量产物）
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
const PROFILE = path.join(os.tmpdir(), 'xz-bootlen-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

console.log('\n[0] 源码');
const boot = fs.readFileSync(path.join(ROOT, 'js/boot.js'), 'utf8');
ok('minMs 是 2600（用户 2026-12-20「可以默认时间长一点点，但也是要几秒」；不是 3200 也不是旧的 1800）',
  /minMs = 2600/.test(boot) && !/minMs = 3200/.test(boot) && !/minMs = 1800/.test(boot));
ok('「最短停留」语义仍在（force 时才 0）', /var wait = force \? 0 : Math\.max\(0, minMs - \(Date\.now\(\) - t0\)\)/.test(boot));
ok('兜底钟都在（4.5s／sayOut）且自动寄语不拦退场（2026-12-19）',
  /bootTimer = setTimeout\(function \(\) \{ hide\(true\); \}, 4500\)/.test(boot) &&
  /function sayOut\(\)/.test(boot) &&
  /if \(!auto\) \{[\s\S]{0,120}?if \(bootTimer\)/.test(boot) &&
  /if \(!sayAuto\) \{ try \{ if \(XZ\.MiniMax && XZ\.MiniMax\.stop\) XZ\.MiniMax\.stop\(\); \} catch \(e\) \{\} \}/.test(boot));
ok('点播让路（sayHold）没动', /if \(sayHold && !force\) return;/.test(boot));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const srv = http.createServer((req, res) => {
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
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  const errs = [];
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
    ws = new WebSocket((list || []).find((t) => t.type === 'page').webSocketDebuggerUrl);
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
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_t=' + Date.now() + '#/home' });

    /* 100ms 一拍，记下「开屏开始退场」这一帧 */
    await sleep(1000);
    const at1s = await ev(`(function(){
      var b=document.getElementById('boot')||document.querySelector('.boot');
      return { has:!!b, out:!!b&&b.classList.contains('boot--out'), view:(document.body.dataset.view||'') };
    })()`);
    ok('1.0 秒时开屏仍在（窗景还在演，不是直接跳过）', at1s.has === true && at1s.out === false, at1s);

    /* 再等到 2.2 秒：最短停留 2600 还没到，不许提前退 */
    await sleep(1200);
    const at22 = await ev(`(function(){
      var b=document.getElementById('boot')||document.querySelector('.boot');
      return { has:!!b, out:!!b&&b.classList.contains('boot--out') };
    })()`);
    ok('2.2 秒时还没开始退（最短停留 2600 未到）', at22.has === true && at22.out === false, at22);

    let mark = null;
    const t0 = Date.now();
    for (let i = 0; i < 45 && mark === null; i++) {
      const s = await ev(`(function(){
        var b=document.getElementById('boot')||document.querySelector('.boot');
        return { has:!!b, out:!!b&&b.classList.contains('boot--out') };
      })()`);
      if (!s.has || s.out) mark = Date.now() - t0 + 2200;
      else await sleep(100);
    }
    ok('不早于 2600ms 开始退场', mark !== null && mark >= 2550, { atMs: mark });
    ok('4.2 秒内已经退场（2600ms ＋ 淡出）', mark !== null && mark < 4200, { atMs: mark });

    const view = await ev(`(document.body.dataset.view||'')`);
    ok('退场后落在聊天页', view === 'chuanxun', view);
    ok('全程没有页面异常', errs.length === 0, errs.slice(0, 3));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    await new Promise((r) => srv.close(r));
  }
  console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAIL', e.stack || e.message); process.exit(1); });
