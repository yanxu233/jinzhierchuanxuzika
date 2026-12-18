/* ===========================================================
   _smoke_period_narrow.cjs — 经期月历在 280 档窄屏不撑出屏幕（2026-12-04）
   ------------------------------------------------------------
   多机型审计：280 CSS 宽（显示放大到最大档）时，`.pd-cal-grid` 的
   `repeat(7,1fr)` 被 `.pd-cell`（min-height:34 + aspect-ratio:1/1）的
   min-content 撑成 7×34＋6×4，最后一列右缘 290.7 > 屏宽 280。
   修法（CSS v315）：轨道 `minmax(0,1fr)`、格子 `min-width:0`。

   守这些：
     A 源码：v315 两条在、没有改回 1fr
     B 280×727：七列都在、每列右缘不越网格/视口、页面无横向溢出、格子仍是方的
     C 300 / 320：同样在屏内（不是只在 280 特判）
     D 反向对照：注回 `repeat(7,1fr)`＋`min-width:auto`，280 必须越界
     E 零异常
   跑法：node tools/_smoke_period_narrow.cjs   （自起 8900）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8900;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-period-narrow-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};
const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
console.log('[A] 源码');
ok('v317 段在', /v317 · 经期月历/.test(css));
ok('轨道改用 minmax(0,1fr)', /\.pd-cal-grid\{grid-template-columns:repeat\(7,minmax\(0,1fr\)\)\}/.test(css));
ok('格子允许缩到 0', /\.pd-cell\{min-width:0\}/.test(css));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = http.createServer((q, s) => { const u = new URL(q.url, 'http://x'); let p = decodeURIComponent(u.pathname); if (p === '/' || !p) p = '/index.html'; fs.readFile(path.join(ROOT, p), (e, b) => { if (e) { s.writeHead(404); s.end(); return; } s.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); s.end(b); }); });

const MEASURE = `(function(){
  var vw=document.documentElement.clientWidth;
  var cal=document.querySelector('.pd-cal'), grid=document.querySelector('.pd-cal-grid');
  if(!grid) return null;
  var gr=grid.getBoundingClientRect();
  var cells=[].slice.call(grid.querySelectorAll('.pd-cell'));
  var cols=[].slice.call(grid.children).filter(function(n){return n.classList.contains('pd-wd');});
  var xs=cells.map(function(c){var r=c.getBoundingClientRect();return {l:+r.left.toFixed(1),r:+r.right.toFixed(1),w:+r.width.toFixed(1),h:+r.height.toFixed(1)};});
  var days=cells.filter(function(c){return !c.classList.contains('blank');}).length;
  return {vw:vw, grid:[+gr.left.toFixed(1),+gr.right.toFixed(1),+gr.width.toFixed(1)],
    n:cells.length, days:days, wd:cols.length,
    over:xs.filter(function(x){return x.r>vw+1||x.r>gr.right+1||x.l<gr.left-1;}),
    wrongW:xs.filter(function(x){return x.w<10;}).length,
    sq:xs.slice(0,10).map(function(x){return Math.abs(x.w-x.h)<=1.5;}),
    doc:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-vw};
})()`;

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=393,873', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = +fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) { } if (!dp) await sleep(150); }
    const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list; for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) { } await sleep(250); }
    const pg = list.find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const waits = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text); };
    const send = (m, p) => new Promise(r => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
    const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text); return r.result && r.result.result ? r.result.result.value : undefined; };

    await send('Emulation.setDeviceMetricsOverride', { width: 280, height: 727, deviceScaleFactor: 3, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'hover', value: 'none' }, { name: 'pointer', value: 'coarse' }, { name: 'any-hover', value: 'none' }, { name: 'any-pointer', value: 'coarse' }] });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?' + Date.now() });
    for (let i = 0; i < 90; i++) { if (await ev('!!(window.XZ&&document.body.dataset.view)')) break; await sleep(200); }
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);return 1})()`);
    await ev(`XZ.go('period')`); await sleep(800);

    for (const w of [280, 300, 320]) {
      console.log('\n[' + (w === 280 ? 'B' : 'C') + '] ' + w + '×727');
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: 727, deviceScaleFactor: 3, mobile: true });
      await sleep(320);
      const m = await ev(MEASURE);
      ok('月历在、七列都在', m && m.n >= 28 && m.wd === 7, m && ({ n: m.n, wd: m.wd }));
      ok('每格都不越网格/视口', m && m.over.length === 0, m && m.over);
      ok('整页无横向溢出', m && m.doc <= 1, m && m.doc);
      ok('格子仍近似正方形', m && m.sq.every(Boolean), m && m.sq);
      if (w === 280) ok('有可点日期（不是空心月历）', m && m.days > 0, m && m.days);
    }

    console.log('\n[D] 反向对照：注回 repeat(7,1fr)');
    await send('Emulation.setDeviceMetricsOverride', { width: 280, height: 727, deviceScaleFactor: 3, mobile: true });
    await sleep(300);
    await ev(`(function(){var s=document.createElement('style');s.id='pnOld';s.textContent='.pd-cal-grid{grid-template-columns:repeat(7,1fr)!important}.pd-cell{min-width:auto!important;min-height:34px!important}';document.head.appendChild(s);return 1})()`);
    await sleep(200);
    const r = await ev(MEASURE);
    ok('反向：确有格子越出视口（判据非空转）', !!r && r.over.length > 0, r && r.over);
    await ev(`(function(){var s=document.getElementById('pnOld');if(s)s.remove();return 1})()`);

    console.log('\n[E] 收尾');
    ok('零页面异常', exceptions.length === 0, exceptions.slice(0, 3));
  } catch (e) {
    fail++; console.log('  ✗ 运行异常 → ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) { }
    try { chrome.kill('SIGKILL'); } catch (e) { }
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
    try { server.close(); } catch (e) { }
  }
  console.log('\n==== 经期月历窄屏：' + pass + ' 过 / ' + fail + ' 红 ====');
  process.exit(fail ? 1 : 0);
})();
