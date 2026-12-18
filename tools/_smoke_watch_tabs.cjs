/* ===========================================================
   _smoke_watch_tabs.cjs — 监视页页签吸顶保留玻璃底（2026-12-18 v466 改判）
   用户圈「记录与统计」的胶囊开关说「所有页面ui还是没改成圈起的这样的风格，还显示很丑的黑线」——
   页签条统一成玻璃胶囊（v466）：吸顶条仍是 sticky，但底色由不透明 --bg 改成半透玻璃 + blur。
   量四件事：
     ① 静态：v466 段里 `.wv-tabs.wv-tabs` 带 position:sticky、半透玻璃底（color-mix）、
        backdrop-filter:var(--glass-blur)，且之后没有再写回透明；
     ② 白天：滚 150px 后吸顶条 computed 背景是半透玻璃（0.5 < alpha < 1）并带 blur；
     ③ 夜间：同一枚仍是半透玻璃、带 blur；
     ④ 零控制台异常。
   用法：node tools/_smoke_watch_tabs.cjs（自起 8958；XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8958;
const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-wtab-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

let PORT = 0;
const getJSON = (p) => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
    let s = ''; r.on('data', d => s += d);
    r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej);
});

/* ---------- 静态判据 ---------- */
(function staticChecks() {
  console.log('[0] 静态：v466 玻璃胶囊吸顶规则在');
  const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'muse-views.css'), 'utf8');
  const v466 = css.indexOf('v466 · 页签条统一成玻璃胶囊');
  const seg = v466 >= 0 ? css.slice(v466) : '';
  ok('v466 页签胶囊段存在', v466 > 0, 'at ' + v466);
  ok('吸顶条保留 position:sticky + 玻璃模糊', /\.wv-tabs\.wv-tabs\{[^}]*position:sticky[^}]*backdrop-filter:var\(--glass-blur\)/.test(seg));
  ok('吸顶条底色是半透玻璃（color-mix，不是 transparent、也不是死白）', /\.wv-tabs\.wv-tabs\{[^}]*background:color-mix\(in srgb,var\(--bg\)/.test(seg));
  const after = v466 > 0 ? css.slice(v466) : '';
  ok('v466 之后没有再把它改回透明', !/\.wv-tabs\.wv-tabs\{[^}]*background\s*:\s*transparent/.test(after));
})();

(async () => {
  let server = null, reuse = false;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: PORT_SRV, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    reuse = probe.indexOf('序字卡') >= 0 && probe.indexOf('app.js') >= 0;
  } catch (e) { reuse = false; }
  if (!reuse) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(ROOT_DIR, p);
      if (!fp.startsWith(ROOT_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(PORT_SRV, '127.0.0.1', r));
  }
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0',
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

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    const tok = 'wt' + Date.now();
    await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    for (const sel of ['#boot', '.confirm', '.hello-card', '.hello-ok']) {
      await ev(`(function(){ var n=document.querySelector(${JSON.stringify(sel)}); if(n){ var b=n.querySelector('button,[data-act],.ok')||n; b.click(); } })()`).catch(() => {});
      await sleep(120);
    }
    await sleep(300);
    await ev(`XZ.go('watch')`);
    await sleep(900);
    await ev(`(function(){ try{ XZ.closeSheet(); }catch(e){} var h=document.querySelector('.hello'); if(h&&h.parentNode) h.parentNode.removeChild(h); var b=document.querySelector('#boot'); if(b&&b.parentNode) b.parentNode.removeChild(b); })()`);
    await sleep(300);

    const read = () => ev(`(function(){
      var t=document.querySelector('.wv-tabs'), pg=document.querySelector('.wv-page'), vb=document.querySelector('.vbody');
      if(!t||!pg) return {none:true};
      var cs=getComputedStyle(t), ps=getComputedStyle(pg);
      var bg=cs.backgroundColor, alpha=1;
      var m=/rgba?\\(([^)]+)\\)/.exec(bg);
      if(m){var parts=(m[1]||'').split(',').map(function(x){return parseFloat(x)});alpha=parts.length>3?parts[3]:1;}
      else {var cm=/color\\([^)]*\\/\\s*([\\d.]+)\\)/.exec(bg);if(cm)alpha=parseFloat(cm[1]);else if(bg==='transparent'||/\\(\\s*0\\s*\\)$/.test(bg))alpha=0;}
      var r=t.getBoundingClientRect(), vr=vb?vb.getBoundingClientRect():null;
      return { bg:bg, page:ps.backgroundColor, alpha:alpha, filter:cs.backdropFilter||cs.webkitBackdropFilter||'',
        top:Math.round(r.top), vtop:vr?Math.round(vr.top):null, scroll:vb?vb.scrollTop:0,
        sticky:cs.position };
    })()`);

    console.log('[1] 白天：滚下去以后仍是玻璃胶囊吸顶');
    const s0 = await read();
    ok('页签栏在', !s0.none, JSON.stringify(s0));
    await ev(`(function(){ var vb=document.querySelector('.vbody'); vb.scrollTop=150; return vb.scrollTop; })()`);
    await sleep(300);
    const s1 = await read();
    ok('滚动生效', s1.scroll >= 100, String(s1.scroll));
    ok('吸顶（top 贴着滚动区顶）', Math.abs(s1.top - s1.vtop) <= 2, s1.top + '/' + s1.vtop);
    ok('玻璃底半透（0.5 < alpha < 1，不是全透）', s1.alpha > 0.5 && s1.alpha < 1, s1.bg);
    ok('吸顶条带玻璃模糊（backdrop-filter blur）', /blur/.test(s1.filter), s1.filter);
    ok('sticky 仍生效', s1.sticky === 'sticky', s1.sticky);

    console.log('[2] 夜间：同一枚仍是半透玻璃');
    await ev(`document.documentElement.setAttribute('data-theme','night')`);
    await sleep(400);
    const s2 = await read();
    ok('夜间玻璃底仍半透（不是全透明）', s2.alpha > 0.5 && s2.alpha < 1, s2.bg);
    ok('夜间仍带玻璃模糊', /blur/.test(s2.filter), s2.filter);
    await ev(`document.documentElement.removeAttribute('data-theme')`);

    console.log('[3] 零异常');
    const realErr = errors.filter(e => !/favicon|net::ERR|Failed to load resource/i.test(e));
    ok('控制台无异常', realErr.length === 0, realErr.join(' | ').slice(0, 240));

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
