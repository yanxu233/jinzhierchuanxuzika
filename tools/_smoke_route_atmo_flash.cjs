/* ===========================================================
   _smoke_route_atmo_flash.cjs — 切页不许「掉一层天气」

   用户（iQOO Neo7 · APK）：「切换页面的时候有概率莫名其妙闪屏」。

   先量到的真因（Chromium 逐帧录屏，APK 桥桩＋下雪天）：
     `.atmo`（雪/雨那一整层）只有一份。聊天页 ↔ 其它页这一跳，route 会把它
     从 `.view.cx` 搬回 `#app`（或搬进新聊天页）；而 playPageSlide 又把**旧页**
     重新插回 `.app` 当 ghost。搬完之后的 ghost 里没有 `.atmo` 了——
     横滑那 260ms 里，滑出去的半页整层雪/雨当场消失（实拍帧：雪片计数
     3775 → 3439 → 435，半页空白），读作「切页闪一下」。

   修法（js/app.js 的 mountApply）：这一跳要搬天气层就不做横滑，硬切。
   搬家与换页同一帧完成，中间没有一帧能看见少了一层。
   其它页之间的横滑照旧（_smoke_swipe_no_film 仍量得到新旧页位移）。

   本支守：
     A. 静态：atmoJump 存在、slideOld 带着 !atmoJump、vtBlocked 认 Capacitor、
        MainActivity 两处把 WebView 底色涂成主题纸色。
     B. 运行期（下雪）：聊天 → 设置：**0 个 ghost、0 帧 xz-turning**，天气层
        仍在、只是搬到了 #app。
     C. 反向对照 1：设置 → 字卡库（不搬天气层）：ghost 与 xz-turning 都出现
        ——横滑没被全局关掉。
     D. 运行期：字卡库 → 聊天：0 ghost；天气层回到新聊天页里。
     E. 反向对照 2：关掉天气（没有 .atmo）后聊天 → 设置：ghost 照旧出现
        ——让路的判据是「这一跳要搬天气层」，不是「聊天页一律硬切」。
     F. 零异常。

   跑法：node tools/_smoke_route_atmo_flash.cjs
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-atmoflash-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function freePort() {
  return new Promise(res => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
  });
}
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; }
    catch (e) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120); } catch (ignore) {} }
  }
});

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };

(async () => {
  console.log('\n[A] 静态');
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const mainSrc = fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java'), 'utf8');
  ok('A1 atmoJump 让路判据在 mountApply 里', /var atmoJump = false;/.test(appSrc) && /atmoJump = \(XZ\.view === 'chuanxun'\) !== \(raw === 'home'\)/.test(appSrc));
  ok('A2 slideOld 带着 !atmoJump（要搬天气层就不横滑）', /var slideOld = navTurn && !skipVt && !rmMotion\(\) && !atmoJump &&/.test(appSrc));
  ok('A3 vtBlocked 认 Capacitor.isNativePlatform（原生桥缺席的 APK 也不开 VT）',
    /isNativePlatform/.test(appSrc.slice(appSrc.indexOf('function vtBlocked'), appSrc.indexOf('function vtBlocked') + 700)));
  ok('A4 MainActivity：WebView 初始底色铺主题纸色', /webView\.setBackgroundColor\(barColor\)/.test(mainSrc));
  ok('A5 MainActivity：换主题时 WebView 底色跟着 --bg 走', /getWindow\(\)\.getDecorView\(\)\.setBackgroundColor\(color\)[\s\S]{0,400}webView\.setBackgroundColor\(color\)/.test(mainSrc));

  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome: ' + CHROME);
  const port = await freePort();
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
    fs.readFile(path.join(ROOT, p), (e, b) => {
      if (e) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(b);
    });
  });
  await new Promise(r => server.listen(port, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--mute-audio', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,932', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let devPort = 0;
    for (let i = 0; i < 90 && !devPort; i++) {
      try { devPort = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej));
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text || 'exception');
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (m, p) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p || {} })); });
    const ev = async x => {
      const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      return r.result && r.result.result && r.result.result.value;
    };
    const waitFor = async (expr, t) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (t || 14000)) { try { if (await ev(expr)) return true; } catch (e) {} await sleep(150); }
      return false;
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 932, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/index.html#/home' });
    const ready = await waitFor(`!!(window.XZ && XZ.view && document.querySelector('#cxInput'))`);
    ok('B0 页面挂起来了', ready);
    await sleep(1400);
    await ev(`(function(){try{XZ.gate.open()}catch(e){};try{XZ.splash.hide(true)}catch(e){}
      var h=document.querySelector('.hello'); if(h&&h.parentNode)h.parentNode.removeChild(h);
      try{XZ.season.setWeather('snow')}catch(e){}
      return 1;})()`);
    await sleep(900);

    /* 采样本：每帧记 ghost / xz-turning / view / 天气层在哪 */
    const switchTo = async (to, ms) => {
      await ev(`(function(){
        window.__s = []; window.__on = true;
        function atmoInView(){ var a=document.querySelector('.atmo'); return !!(a && a.closest && a.closest('.view')); }
        function atmoWhere(){ var a=document.querySelector('.atmo'); if(!a) return 'none'; var v=a.closest&&a.closest('.view'); return v?'view':((a.parentNode&&a.parentNode.id)||'other'); }
        (function loop(){
          if(!window.__on) return;
          window.__s.push({ ghost: !!document.querySelector('.xz-page-ghost'),
            turning: document.documentElement.classList.contains('xz-turning'),
            view: document.body.dataset.view || '',
            atmo: atmoWhere(), atmoInView: atmoInView() });
          requestAnimationFrame(loop);
        })();
        XZ.go(${JSON.stringify(to)});
        return 1;
      })()`);
      await sleep(ms || 620);
      const r = await ev(`(function(){ window.__on=false; return window.__s; })()`);
      return r || [];
    };
    const state = async () => ev(`(function(){
      var a=document.querySelector('.atmo');
      return { view: document.body.dataset.view||'', hash: location.hash,
        atmo: !a ? 'none' : ((a.closest && a.closest('.view')) ? 'view' : ((a.parentNode&&a.parentNode.id)||'other')),
        ghosts: document.querySelectorAll('.xz-page-ghost').length,
        turning: document.documentElement.classList.contains('xz-turning'),
        w: XZ.season ? XZ.season.weather() : '?' };
    })()`);

    console.log('\n[B] 下雪：聊天 → 设置（要搬天气层，必须硬切）');
    const s0 = await state();
    ok('B1 起点在聊天页、天气层在聊天页里', s0.view === 'chuanxun' && s0.atmo === 'view', JSON.stringify(s0));
    const f1 = await switchTo('settings');
    const after1 = await state();
    ok('B2 切页成功（设置页）', after1.view === 'settings' && after1.hash === '#/settings', JSON.stringify(after1));
    ok('B3 全程没有旧页 ghost（不掉半页雪）', f1.length > 2 && !f1.some(x => x.ghost), 'frames=' + f1.length + ' ghost=' + f1.filter(x => x.ghost).length);
    ok('B4 全程没挂 xz-turning（也不暂停/摘玻璃）', !f1.some(x => x.turning));
    ok('B5 天气层还在，只是搬到了 #app', after1.atmo === 'app', JSON.stringify(after1));

    console.log('\n[C] 反向对照 1：设置 → 字卡库（不搬天气层，横滑必须还在）');
    const f2 = await switchTo('cards');
    const after2 = await state();
    ok('C1 切页成功（字卡库）', after2.view === 'cards', JSON.stringify(after2));
    ok('C2 出现旧页 ghost（位移动画没被全局关掉）', f2.some(x => x.ghost), 'frames=' + f2.length + ' ghost=' + f2.filter(x => x.ghost).length);
    ok('C3 xz-turning 也出现（同一套过渡照旧）', f2.some(x => x.turning));

    console.log('\n[D] 下雪：字卡库 → 聊天（搬回聊天页，必须硬切）');
    const f3 = await switchTo('home');
    const after3 = await state();
    ok('D1 回到聊天页', after3.view === 'chuanxun', JSON.stringify(after3));
    ok('D2 全程没有旧页 ghost', f3.length > 2 && !f3.some(x => x.ghost), 'frames=' + f3.length + ' ghost=' + f3.filter(x => x.ghost).length);
    ok('D3 天气层回到新聊天页里', after3.atmo === 'view', JSON.stringify(after3));

    console.log('\n[E] 反向对照 2：关掉天气后 聊天 → 设置，横滑照旧');
    await ev(`(function(){ try{XZ.season.setWeather('none')}catch(e){} return 1; })()`);
    await sleep(700);
    const noAtmo = await state();
    ok('E1 天气层确实没了', noAtmo.atmo === 'none' && noAtmo.w === 'none', JSON.stringify(noAtmo));
    const f4 = await switchTo('settings');
    const after4 = await state();
    ok('E2 不带天气层的一跳仍有 ghost（判据不是「聊天页一律硬切」）', f4.some(x => x.ghost), 'frames=' + f4.length + ' ghost=' + f4.filter(x => x.ghost).length);
    ok('E3 切页成功（设置页）', after4.view === 'settings', JSON.stringify(after4));

    console.log('\n[F] 零异常');
    ok('F1 全程无 JS 异常', exceptions.length === 0, exceptions.slice(0, 3).join(' | '));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' / ' + (pass + fail) + (fail ? '  ✗ 有 FAIL' : '  ✓ 全绿'));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('SMOKE ERROR', e); process.exit(1); });
