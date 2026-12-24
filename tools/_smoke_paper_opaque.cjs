/* _smoke_paper_opaque.cjs — 页面纸面不再半透明（2026-12-20）
   用户：「为什么很多页面莫名其妙变成半透明了」。
   判据：① themes/winter 的 --paper / --paper-2 昼与夜都是不透实色，且 v464 主要卡片组不再挂 backdrop-filter；
        ② 运行期写信稿纸 / 占卜起卦卡 / 联系人主页卡底色 alpha=1，不再透出底下的背景；
        ③ 夜间切回实色深纸；零异常。
   跑法：node tools/_smoke_paper_opaque.cjs（自起随机端口） */
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PROFILE = path.join(os.tmpdir(), 'xz-paperop-' + Date.now());
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } };
const src = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const opaque = c => { const a = String(c || '').match(/^rgba?\(([^)]+)\)$/i); if (!a) return false; const p = a[1].split(',').map(s => s.trim()); return p.length < 4 || p[3] === '' || parseFloat(p[3]) >= 0.99; };

(async () => {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p === '/') p = '/index.html';
    fs.readFile(path.join(ROOT, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(d); });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const URL = 'http://127.0.0.1:' + PORT + '/index.html';
  let dp = 0;
  const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', URL], { stdio: 'ignore' });
  let ws;
  try {
    console.log('\n[1] 源码口径');
    const th = src('css/themes.css'), wi = src('css/winter.css'), mv = src('css/muse-views.css');
    const v464 = mv.slice(mv.indexOf('v464 · 全站纸面'), mv.indexOf('红包卡再重做'));
    const v464Main = mv.slice(mv.indexOf('/* ---------- 全局主要纸面'), mv.indexOf('/* 小卡与格子'));
    ok('themes.css 昼纸实色 #ffffff / #fafafa，夜纸 #2d2d2d / #222222',
      /--paper:#ffffff;/.test(th) && /--paper-2:#fafafa;/.test(th) && /--paper:#2d2d2d;/.test(th) && /--paper-2:#222222;/.test(th));
    ok('winter.css 昼纸实色 #ffffff / #fdfdfd，夜纸 #2e2e2e / #262626',
      /--paper:#ffffff;/.test(wi) && /--paper-2:#fdfdfd;/.test(wi) && /--paper:#2e2e2e;/.test(wi) && /--paper-2:#262626;/.test(wi));
    ok('v464 主要卡片组不再挂 backdrop-filter（实色纸面不浪费一层模糊）',
      v464Main.indexOf('.lib-list, .lib-cards') >= 0 && v464Main.indexOf('backdrop-filter') < 0);

    for (let i = 0; i < 100 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!dp) await sleep(150); }
    let page = null; for (let i = 0; i < 60 && !page; i++) { try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page'); } catch (e) {} if (!page) await sleep(250); }
    if (!page) throw new Error('no target');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails)); return r.result && r.result.result ? r.result.result.value : undefined; };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: URL + '#/home' });
    for (let i = 0; i < 120; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`)) break; await sleep(150); }
    await sleep(600);
    await ev(`(function(){document.querySelectorAll('.hello,.hello-ov,.confirm,.gate').forEach(function(e){e.remove()}); return 1})()`);

    /* 2026-12-23：全站透明玻璃默认开；这一支守的是「关掉玻璃（或旧实色档）时纸面仍不透」，
       所以先关掉玻璃再量。玻璃开着的半透与可调另由 _smoke_glass_site 守。 */
    await ev(`XZ.glassSet({ on: false }); 1`); await sleep(250);

    console.log('\n[2] 日间页面纸面实色');
    const dayPaper = await ev(`getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()`);
    ok('日间 --paper = #ffffff', /^#ffffff$/i.test(String(dayPaper)), dayPaper);
    for (const [view, sel, label] of [
      ['letter', '.lt-scroll > .lt-paper', '写信稿纸'],
      ['divine', '.dv-page .dv-setup', '占卜起卦卡']
    ]) {
      await ev(`XZ.go('${view}')`);
      for (let k = 0; k < 30; k++) { if (await ev(`!!document.querySelector('${sel}')`).catch(() => false)) break; await sleep(150); }
      await sleep(250);
      const r = await ev(`(function(){var e=document.querySelector('${sel}');if(!e)return null;var s=getComputedStyle(e);return {bg:s.backgroundColor,blur:s.backdropFilter||s.webkitBackdropFilter};})()`);
      ok(label + '不透底（背景 alpha=1、无模糊）', !!r && opaque(r.bg) && !/blur\(/.test(r.blur || ''), r);
    }
    await ev(`XZ.go('ta')`); await sleep(900);
    const pf = await ev(`(function(){var e=document.querySelector('.pcard')||document.querySelector('.view.pane-page .pcard');if(!e)return null;var s=getComputedStyle(e);return {cls:e.className,bg:s.backgroundColor,blur:s.backdropFilter||s.webkitBackdropFilter};})()`);
    ok('回复设置主卡不透底（背景 alpha=1、无模糊）', !!pf && opaque(pf.bg) && !/blur\(/.test(pf.blur || ''), pf);

    console.log('\n[3] 夜间纸面也实色');
    await ev(`XZ.data.settings.theme='night'; XZ.save(); XZ.applyTheme();`); await sleep(350);
    await ev(`XZ.go('letter')`); await sleep(600);
    const night = await ev(`(function(){var e=document.querySelector('.lt-scroll > .lt-paper');return e?{bg:getComputedStyle(e).backgroundColor,paper:getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()}:null;})()`);
    ok('夜间 --paper = #2d2d2d / 冬 #2e2e2e，稿纸深纸实色', !!night && /^#(2d2d2d|2e2e2e)$/i.test(night.paper) && opaque(night.bg) && /^rgb\((45|46), (45|46), (45|46)\)$/.test(night.bg), night);
    await ev(`XZ.data.settings.theme='glass'; XZ.save(); XZ.applyTheme();`); await sleep(200);

    console.log('\n[4] 零异常');
    const err = await ev(`window.__xzErr||null`);
    ok('无运行时异常', !err, err);

    console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
  } catch (e) {
    console.error('ERR', e && e.stack || e); fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { srv.close(); } catch (e) {}
    setTimeout(() => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }, 400);
  }
  process.exit(fail ? 1 : 0);
})();
