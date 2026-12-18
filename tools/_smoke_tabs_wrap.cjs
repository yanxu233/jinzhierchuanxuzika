/* ===========================================================
   _smoke_tabs_wrap.cjs — 系统字体放大后页签条不再横出屏幕（2026-12-03）
   ------------------------------------------------------------
   多机型审计发现：美化设置八枚页签（聊天/页面/屏幕/主页/主题/方案/横幅/装扮权限）
   是 nowrap + 按钮不缩，按 WebView textZoom 把字号 ×1.35 后，393 宽下最后一枚
   「装扮权限」右缘到 407.8（屏宽 393）；320/360 更糟，末几枚被裁掉、点不到。
   修法（CSS v311）：.sheet-tabs / .dv-tabs 允许折行（放得下仍是一行）。

   守这些：
     A 源码：v311 有 flex-wrap:wrap（且不是 overflow-x:auto 横滚）
     B 320×800 ×1.35：八枚都在、每枚右缘不越容器、容器变两行、整页无横向溢出
     C 393×873 ×1.35：八枚都在、都在屏内
     D 正常字号 393：八枚仍同一行（折行只在放不下时生效）
     E 反向对照：现场注回 nowrap，320×1.35 必须立刻量出越界
   跑法：node tools/_smoke_tabs_wrap.cjs   （自起 8996）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8996;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-tabs-wrap-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};

const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
console.log('[A] 源码');
ok('v311 页签条允许折行', /\.sheet-tabs,\.dv-tabs\{flex-wrap:wrap/.test(css));
ok('没有改成横向滚动', !/\.sheet-tabs[^{}]*\{[^}]*overflow-x:auto/.test(css));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'); let p = decodeURIComponent(u.pathname);
  if (p === '/' || !p) p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, b) => {
    if (e) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b);
  });
});

const ZOOM = (z) => `(function(z){var a=document.querySelectorAll('.app *'),v=[];for(var i=0;i<a.length;i++){var f=parseFloat(getComputedStyle(a[i]).fontSize)||0;if(f>0)v.push([a[i],f]);}for(var j=0;j<v.length;j++)v[j][0].style.fontSize=(v[j][1]*z)+'px';return v.length;})(${z})`;
const MEASURE = `(function(){
  var row=document.querySelector('#apTabs');
  if(!row) return null;
  var rr=row.getBoundingClientRect(), btns=[].slice.call(row.querySelectorAll('button'));
  var tops={}, doc=Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-document.documentElement.clientWidth;
  var out=btns.map(function(b){var r=b.getBoundingClientRect();tops[Math.round(r.top)]=1;return {n:(b.textContent||'').trim(),l:+r.left.toFixed(1),r:+r.right.toFixed(1),t:+r.top.toFixed(1)};});
  /* 2026-12-07：页签条按「样式 / 全局」分两行（app.js tabsGroupHTML），量具要能看见
     每组几枚、行首组名、以及组名有没有越界。 */
  var gl=[].slice.call(row.querySelectorAll('.tab-glab')).map(function(e){var r=e.getBoundingClientRect();return {n:(e.textContent||'').trim(),l:+r.left.toFixed(1),r:+r.right.toFixed(1),t:+r.top.toFixed(1)};});
  var byTop={};
  out.forEach(function(b){ (byTop[Math.round(b.t)]=byTop[Math.round(b.t)]||[]).push(b); });
  return {vw:document.documentElement.clientWidth,row:[+rr.left.toFixed(1),+rr.right.toFixed(1)],n:btns.length,rows:Object.keys(tops).length,btns:out,gl:gl,
          rowSizes:Object.keys(byTop).sort(function(a,b){return a-b;}).map(function(k){return byTop[k].length;}),doc:doc};
})()`;

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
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

    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 3, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?' + Date.now() });
    for (let i = 0; i < 90; i++) { if (await ev('!!(window.XZ&&document.body.dataset.view)')) break; await sleep(200); }
    await ev(`XZ.go('appearance')`); await sleep(700);

    console.log('\n[B] 320×800 · 字号 ×1.35');
    await ev(ZOOM(1.35)); await sleep(350);
    const b = await ev(MEASURE);
    ok('九枚页签都在', b && b.n === 9, b && b.n);
    ok('每枚右缘都不越容器', b && b.btns.every(x => x.r <= b.row[1] + 1), b && b.btns.filter(x => x.r > b.row[1] + 1));
    ok('每枚都在屏内', b && b.btns.every(x => x.r <= b.vw + 1), b && b.btns.filter(x => x.r > b.vw + 1));
    ok('放不下时折成两行', b && b.rows >= 2, b && b.rows);
    ok('整页没有横向溢出', b && b.doc <= 1, b && b.doc);
    ok('「装扮权限」仍点得到（末枚在屏内）', b && b.btns.some(x => /装扮权限/.test(x.n) && x.r <= b.vw + 1), b && b.btns.slice(-2));
    await ev(`(function(){var a=document.querySelectorAll('.app *');for(var i=0;i<a.length;i++)a[i].style.fontSize='';})()`);

    console.log('\n[C] 393×873 · 字号 ×1.35');
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 3, mobile: true });
    await sleep(300);
    await ev(ZOOM(1.35)); await sleep(350);
    const c = await ev(MEASURE);
    ok('九枚页签都在', c && c.n === 9, c && c.n);
    ok('每枚都在屏内', c && c.btns.every(x => x.r <= c.vw + 1), c && c.btns.filter(x => x.r > c.vw + 1));
    ok('整页没有横向溢出', c && c.doc <= 1, c && c.doc);
    await ev(`(function(){var a=document.querySelectorAll('.app *');for(var i=0;i<a.length;i++)a[i].style.fontSize='';})()`);
    await sleep(200);

    console.log('\n[D] 正常字号 393：按「样式 / 全局」分两行（2026-12-07 分类收口）');
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 3, mobile: true });
    await sleep(300);
    const d = await ev(MEASURE);
    ok('正常字号九枚都在', d && d.n === 9, d && d.n);
    /* 原来这条判「八枚同一行」（v311 的意图：正常字号不该白折行）。2026-12-07 起
       页签条主动分两行（样式 5 枚 / 全局 3 枚），「一行」不再是判据；2026-12-16
       全局多「字体」→ 5+4。改判「折得整不整齐」：正好两行、5+4、行首对齐、组名两枚。 */
    ok('正好两行，且是 5 + 4（不是乱折）', d && d.rows === 2 && JSON.stringify(d.rowSizes) === '[5,4]', d && ({ rows: d.rows, sizes: d.rowSizes }));
    ok('第二行与第一行行首对齐', !!d && Math.abs(d.btns[5].l - d.btns[0].l) < 1,
      d && d.btns.map(x => [x.n, x.l, x.t]));
    ok('行首组名两枚：样式 / 全局', !!d && d.gl.length === 2 && d.gl[0].n === '样式' && d.gl[1].n === '全局',
      d && d.gl);
    ok('组名与每枚页签都在容器内', !!d && d.gl.every(x => x.r <= d.row[1] + 1) && d.btns.every(x => x.r <= d.row[1] + 1),
      d && { gl: d.gl, over: d.btns.filter(x => x.r > d.row[1] + 1) });

    console.log('\n[E] 反向对照：注回 nowrap，320×1.35 必须越界');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 3, mobile: true });
    await sleep(250);
    await ev(ZOOM(1.35)); await sleep(300);
    await ev(`(function(){var s=document.createElement('style');s.id='twOld';s.textContent='.sheet-tabs,.dv-tabs{flex-wrap:nowrap!important}';document.head.appendChild(s);return 1})()`);
    await sleep(200);
    const e = await ev(MEASURE);
    ok('反向：末枚确实越出容器（判据非空转）', !!e && e.btns.some(x => x.r > e.row[1] + 1), e && e.btns.slice(-2));
    await ev(`(function(){var s=document.getElementById('twOld');if(s)s.remove();var a=document.querySelectorAll('.app *');for(var i=0;i<a.length;i++)a[i].style.fontSize='';})()`);

    console.log('\n[F] 收尾');
    ok('零页面异常', exceptions.length === 0, exceptions.slice(0, 3));
  } catch (e) {
    fail++; console.log('  ✗ 运行异常 → ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) { }
    try { chrome.kill('SIGKILL'); } catch (e) { }
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
    try { server.close(); } catch (e) { }
  }
  console.log('\n==== 页签折行：' + pass + ' 过 / ' + fail + ' 红 ====');
  process.exit(fail ? 1 : 0);
})();
