/* ===========================================================
   _smoke_solid_chrome.cjs — 「实底」档连玻璃一起关（2026-12-08）
   用户：「优化安卓和 ios 使用流畅度还能怎么优化」→ 实底档补全。

   病根：html[data-chrome="solid"] 只关 --chrome-blur，.tb / .ent / .cb-ic /
   .cx-knock-card 吃的是 --glass-blur——选了实底仍每帧 backdrop-filter。

   守五件事：
     ① 源码：实底档把 --glass-blur 也置 none；
     ② 源码：那四件（含 .tb 的两处页面级覆盖）落到不透明 --solid；
     ③ 源码：没有顺手改 blur 半径（22px 那条注释的底线）；
     ④ 运行期：glass 档照旧有模糊、半透；solid 档 backdrop-filter=none、底色不透明；
     ⑤ 运行期：切回 glass 模糊与半透都回来（不是一次性写死）。
   跑法：node tools/_smoke_solid_chrome.cjs        （加 XZ_SERVE=dist 量产物）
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
const PROFILE = path.join(os.tmpdir(), 'xz-solid-chrome-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

console.log('\n[0] 源码');
const mv = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
const tail = mv.slice(mv.indexOf('v418 · 「实底」'));
ok('实底档把 --glass-blur 也置 none（带 !important，压过季节层）', /html\[data-chrome="solid"\]\{--glass-blur:none!important\}/.test(tail));
ok('四件落到不透明 --solid（含 .tb 的两处页面级覆盖）',
  /\.sppage \.topbar \.tb/.test(tail) && /\.ruapage \.ru-bar \.tb/.test(tail) &&
  /\.ent,/.test(tail) && /\.cb-ic,/.test(tail) && /\.cx-knock-card\{background:var\(--solid\)\}/.test(tail));
ok('没有顺手改 blur 半径', !/--chrome-blur\s*:\s*blur\(/.test(tail));
ok('只认 data-chrome="solid"，glass 档没被牵连', !/data-chrome="glass"[^\n]*glass-blur/.test(tail));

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
    const until = async (expr, ms) => {
      const end = Date.now() + (ms || 10000);
      while (Date.now() < end) { try { if (await ev(expr)) return true; } catch (e) {} await sleep(80); }
      return false;
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_t=' + Date.now() + '#/home' });
    if (!await until(`window.XZ && XZ.chromeMatSet`, 15000)) throw new Error('页面没起来');
    await ev(`(function(){
      document.querySelectorAll('.hello').forEach(function(h){h.remove()});
      var nb=document.querySelector('.confirm [data-r="never"]'); if(nb) nb.click();
      document.querySelectorAll('.confirm').forEach(function(c){c.remove()});
      try{ XZ.splash && XZ.splash.hide(true); }catch(e){}
      var b=document.getElementById('boot'); if(b) b.remove();
      var box=document.createElement('div');
      box.id='solidProbe';
      box.innerHTML='<button class="tb" type="button"></button><div class="ent"></div><div class="cb-ic"></div><div class="cx-knock-card"></div>';
      document.body.appendChild(box);
      return 1})()`);

    const read = `(function(){
      function st(sel){
        var e=document.querySelector(sel); if(!e) return null;
        var s=getComputedStyle(e);
        return { bf:s.backdropFilter||s.webkitBackdropFilter||'', bg:s.backgroundColor };
      }
      var root=getComputedStyle(document.documentElement);
      return { tb:st('#solidProbe .tb'), ent:st('#solidProbe .ent'), cb:st('#solidProbe .cb-ic'),
               knock:st('#solidProbe .cx-knock-card'), glassBlur:root.getPropertyValue('--glass-blur').trim(),
               chrome:document.documentElement.getAttribute('data-chrome') };
    })()`;

    console.log('\n[1] 玻璃档（出厂）：有模糊、半透');
    await ev(`XZ.chromeMatSet('glass'); 1`);
    await sleep(120);
    const g = await ev(read);
    ok('glass：.tb 有 backdrop-filter 模糊', /blur\(/.test(g.tb.bf), g.tb);
    ok('glass：.tb 底色半透（不是实底）', /rgba\([^)]*,\s*0?\.\d+\)/.test(g.tb.bg), g.tb.bg);
    ok('glass：--glass-blur 那档还在', g.glassBlur !== 'none' && g.glassBlur !== '', g.glassBlur);

    console.log('\n[2] 切到实底：模糊全关、该实底的实底');
    await ev(`XZ.chromeMatSet('solid'); 1`);
    await sleep(420);   /* .tb 的 background 有 .16s 过渡：120ms 读到的是中间值 */
    const s = await ev(read);
    ok('solid：.tb 的 backdrop-filter 为 none', s.tb.bf === 'none', s.tb);
    ok('solid：.tb 底色落成不透明', /^rgb\(/.test(s.tb.bg), s.tb.bg);
    ok('solid：--glass-blur 置 none', s.glassBlur === 'none', s.glassBlur);
    ok('solid：.ent / .cb-ic / .cx-knock-card 也都不透明',
      /^rgb\(/.test(s.ent.bg) && /^rgb\(/.test(s.cb.bg) && /^rgb\(/.test(s.knock.bg),
      { ent: s.ent.bg, cb: s.cb.bg, knock: s.knock.bg });

    console.log('\n[3] 反向对照：切回玻璃档要能回来');
    await ev(`XZ.chromeMatSet('glass'); 1`);
    await sleep(420);
    const back = await ev(read);
    ok('切回 glass：.tb 模糊回来', /blur\(/.test(back.tb.bf), back.tb.bf);
    ok('切回 glass：.tb 回到半透', /rgba\([^)]*,\s*0?\.\d+\)/.test(back.tb.bg), back.tb.bg);
    ok('全程没有页面异常', errs.length === 0, errs.slice(0, 3));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    await new Promise((r) => srv.close(r));
  }
  console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAIL', e.stack || e.message); process.exit(1); });
