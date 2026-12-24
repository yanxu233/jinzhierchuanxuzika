/* ===========================================================
   _smoke_shop_head_wrap.cjs — 商场列表头窄屏放大字后不压字（2026-12-04）
   ------------------------------------------------------------
   280 宽（显示放大档）＋字号 ×1.35：`.shop-grid-title` 被压到 66.5px，
   里面 nowrap 的「日常 / 65 件」溢出，右缘 120 碰到右侧按钮组（左缘 110.5）。
   修法（CSS v319）：表头与按钮组允许折行、标题不再被压缩。

   守这些：
     A 源码：v319 三条在（wrap / 标题不缩 / 按钮组 wrap）
     B 280×1.35 与 320×1.35：标题与按钮组矩形不相交、表头变两行、整页无横溢
     C 393 正常字号：仍是一行（表头高度 ~46，标题与按钮组同一行）
     D 反向对照：注回 nowrap＋可缩标题，280×1.35 必须相交
     E 零异常
   跑法：node tools/_smoke_shop_head_wrap.cjs   （自起 8901）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8901;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-shop-head-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};
const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
console.log('[A] 源码');
ok('v319 段在', /v319 · 商场\/礼物列表头/.test(css));
ok('表头允许折行', /\.gf-gridhd\{flex-wrap:wrap;row-gap:3px\}/.test(css));
ok('标题不再被压缩', /\.shop-grid-title\{flex:0 0 auto\}/.test(css));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = http.createServer((q, s) => { const u = new URL(q.url, 'http://x'); let p = decodeURIComponent(u.pathname); if (p === '/' || !p) p = '/index.html'; fs.readFile(path.join(ROOT, p), (e, b) => { if (e) { s.writeHead(404); s.end(); return; } s.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); s.end(b); }); });

const ZOOM = (z) => `(function(z){var a=document.querySelectorAll('.app *'),v=[];for(var i=0;i<a.length;i++){var f=parseFloat(getComputedStyle(a[i]).fontSize)||0;if(f>0)v.push([a[i],f]);}for(var j=0;j<v.length;j++)v[j][0].style.fontSize=(v[j][1]*z)+'px';return v.length;})(${z})`;
const MEASURE = `(function(){
  var hd=document.querySelector('.gf-gridhd');
  if(!hd) return null;
  var t=hd.querySelector('.shop-grid-title'), a=hd.querySelector('.gf-gridacts');
  if(!t||!a) return null;
  var tr=t.getBoundingClientRect(), ar=a.getBoundingClientRect(), hr=hd.getBoundingClientRect();
  /* 标题盒会被压缩、子项（日常 / 65 件）溢出到盒外——量子项并集才是看得见的字。 */
  var ch=[].slice.call(t.children).map(function(n){return n.getBoundingClientRect();});
  if(ch.length){
    tr={left:Math.min.apply(null,ch.map(function(x){return x.left;})),right:Math.max.apply(null,ch.map(function(x){return x.right;})),
        top:Math.min.apply(null,ch.map(function(x){return x.top;})),bottom:Math.max.apply(null,ch.map(function(x){return x.bottom;}))};
  }
  var ix=Math.min(tr.right,ar.right)-Math.max(tr.left,ar.left);
  var iy=Math.min(tr.bottom,ar.bottom)-Math.max(tr.top,ar.top);
  return {hdH:+hr.height.toFixed(1), t:[+tr.left.toFixed(1),+tr.right.toFixed(1),+tr.top.toFixed(1),+tr.bottom.toFixed(1)],
    a:[+ar.left.toFixed(1),+ar.right.toFixed(1),+ar.top.toFixed(1),+ar.bottom.toFixed(1)],
    inter:(ix>1&&iy>1)?Math.round(ix*iy):0,
    doc:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-document.documentElement.clientWidth};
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
    await sleep(300);

    for (const [w, z] of [[280, 1.35], [320, 1.35]]) {
      console.log('\n[B] ' + w + '×727 · 字号 ×' + z);
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: 727, deviceScaleFactor: 3, mobile: true });
      await sleep(260);
      await ev(`XZ.go('shop')`); await sleep(700);
      await ev(ZOOM(z)); await sleep(320);
      const m = await ev(MEASURE);
      ok('表头在、标题与按钮组都在', !!m, m);
      ok('标题与按钮组不相交', m && m.inter === 0, m && ({ inter: m.inter, t: m.t, a: m.a }));
      ok('放不下时折成两行', m && m.hdH > 60, m && m.hdH);
      ok('整页无横向溢出', m && m.doc <= 1, m && m.doc);
      await ev(`(function(){var a=document.querySelectorAll('.app *');for(var i=0;i<a.length;i++)a[i].style.fontSize='';})()`);
      await sleep(150);
    }

    console.log('\n[C] 393 正常字号：仍是一行');
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 3, mobile: true });
    await sleep(300);
    await ev(`XZ.go('shop')`); await sleep(700);
    const n = await ev(MEASURE);
    ok('表头仍是一行（高度 ~46）', n && Math.abs(n.hdH - 46) <= 4, n && n.hdH);
    ok('标题与按钮组同一行（顶部差 <8）', n && Math.abs(n.t[2] - n.a[2]) < 8, n && ({ t: n.t, a: n.a }));

    console.log('\n[D] 反向对照：注回 nowrap＋可缩标题');
    await send('Emulation.setDeviceMetricsOverride', { width: 280, height: 727, deviceScaleFactor: 3, mobile: true });
    await sleep(260);
    await ev(`XZ.go('shop')`); await sleep(600);
    await ev(ZOOM(1.35)); await sleep(300);
    await ev(`(function(){var s=document.createElement('style');s.id='shOld';s.textContent='.gf-gridhd{flex-wrap:nowrap!important}.shop-grid-title{flex:0 1 auto!important;min-width:0!important}.gf-gridacts{flex-wrap:nowrap!important;min-width:170px!important}';document.head.appendChild(s);return 1})()`);
    await sleep(200);
    const r = await ev(MEASURE);
    ok('反向：标题与按钮组确实相交（判据非空转）', r && r.inter > 0, r && ({ inter: r.inter, t: r.t, a: r.a }));
    await ev(`(function(){var s=document.getElementById('shOld');if(s)s.remove();var a=document.querySelectorAll('.app *');for(var i=0;i<a.length;i++)a[i].style.fontSize='';})()`);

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
  console.log('\n==== 商场表头折行：' + pass + ' 过 / ' + fail + ' 红 ====');
  process.exit(fail ? 1 : 0);
})();
