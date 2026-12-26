/* 序字卡 · Chrome 主屏键盘掉帧/黑带：整页重合成补丁只认原生壳，不按 Android UA 一刀切
   ------------------------------------------------------------
   2026-12-26（小米 18 Pro · 澎湃 OS 4.0.6.0 · Chrome 添加到主屏，
   「点键盘掉帧 卡出一截黑色，改数值也是」；其他机型浏览器同样出现）：
   诊断 dvh=811、vv=422、--xzk-kb=388 —— 让位本身是对的。病在 viewport.js
   的 kickRepaint（挪 body.style.opacity 0.999 两帧逼整页重合成）旧闸只看
   UA 含 Android，把 Chrome/PWA 一起抬成独立合成层，键盘起落时 Adreno 漏帧
   与黑带；数字框弹同一只键盘，所以改数值一样。

   口径：按能力认壳（XZAndroid 桥 / Capacitor 原生平台），只有 APK WebView
   才跑这条专用补丁；浏览器／PWA 一律不跑，且键盘让位与数值编辑一字不变。
   反向对照：挂上 XZAndroid 桥后补丁照旧只踢一次（K80 灰屏兜底不丢）。

   用法：node tools/_smoke_kb_black_band.cjs（自起随机端口） */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-kbblack-' + Date.now());
const CHROME_UA = 'Mozilla/5.0 (Linux; Android 16; 25019PNB0G) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Mobile Safari/537.36';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (e !== undefined ? ' → ' + JSON.stringify(e) : '')); } };
const read = r => fs.readFileSync(path.join(ROOT, r), 'utf8');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };

/* ---------- A. 静态口径 ---------- */
console.log('\n[A] 源码口径');
const vp = read('js/viewport.js');
ok('A1 整页重画兜底按原生壳能力判（XZAndroid / Capacitor），不按 Android UA 一刀切',
  /function nativeShell\(\)/.test(vp) &&
  /window\.XZAndroid && typeof window\.XZAndroid\.getSafeTop === 'function'/.test(vp) &&
  /window\.Capacitor && typeof window\.Capacitor\.isNativePlatform === 'function'/.test(vp) &&
  /if \(was >= 0 && nativeShell\(\)\) queueKick\(\)/.test(vp) &&
  !/var ANDROID = \/Android\/i\.test/.test(vp));
ok('A2 浏览器不碰 body.style.opacity（0.999 只在 kickRepaint 内，且由 nativeShell 闸住）',
  /b\.style\.opacity = '0\.999'/.test(vp) && !/if \(was >= 0 && ANDROID\)/.test(vp));
ok('A3 键盘让位主路径与停稳补滚一字未动',
  /px = Math\.max\(0, Math\.round\(layoutH - vh - off\)\)/.test(vp) &&
  /function scheduleSettle\(\)/.test(vp) && /Math\.min\(180, kickDue - now\)/.test(vp));

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  let p = path.join(SERVE, decodeURIComponent(u.pathname).replace(/^\/+/, ''));
  if (!p.startsWith(SERVE)) { res.writeHead(403); res.end(); return; }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--mute-audio', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=390,844', 'about:blank'], { stdio: 'ignore' });
  let ws;
  const errs = [];
  try {
    let devPort = 0;
    for (let i = 0; i < 90 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    if (!devPort) throw new Error('no devtools port');
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej));
    const list = await getJSON('/json/list');
    ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener('open', r, { once: true }));
    let id = 0; const pend = new Map();
    ws.addEventListener('message', e => {
      const m = JSON.parse(e.data);
      if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.text);
      if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    });
    const send = (method, params = {}) => new Promise((res, rej) => {
      const n = ++id;
      pend.set(n, m => m.error ? rej(new Error(method + ': ' + JSON.stringify(m.error))) : res(m.result));
      ws.send(JSON.stringify({ id: n, method, params }));
    });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
      return r && r.result ? r.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
    await send('Network.setUserAgentOverride', { userAgent: CHROME_UA });
    await send('Page.navigate', { url: BASE + '?_kbblack=' + Date.now() });
    for (let i = 0; i < 90; i++) { if (await ev(`!!(window.XZ && XZ.viewport && document.querySelector('#cxInput'))`)) break; await sleep(150); }
    await ev(`(function(){ ['#boot','.hello','.gate'].forEach(function(s){var e=document.querySelector(s); if(e&&e.parentNode)e.parentNode.removeChild(e);}); return 1; })()`);
    await sleep(250);

    /* 挂 MutationObserver 盯 body.style.opacity（整页重合成的唯一信号） */
    await ev(`(function(){
      window.__kicks = 0;
      new MutationObserver(function(){ if (document.body.style.opacity === '0.999') window.__kicks++; })
        .observe(document.body, { attributes: true, attributeFilter: ['style'] });
      var vv = window.visualViewport; window.__vvH = vv.height;
      Object.defineProperty(vv, 'height', { configurable: true, get: function () { return window.__vvH - window.__kbPx; } });
      window.__kbPx = 0;
      return 1;
    })()`);

    /* ---------- B. Chrome 主屏：点聊天输入框 ---------- */
    console.log('\n[B] Chrome 主屏 · 点键盘（聊天输入）');
    await ev(`(function(){ document.querySelector('#cxInput').focus(); return 1; })()`);
    for (const px of [120, 240, 320, 388]) {
      await ev(`window.__kbPx = ${px}; window.visualViewport.dispatchEvent(new Event('resize')); 1`);
      await sleep(40);
    }
    await sleep(320);
    const chat = await ev(`({ kicks: window.__kicks, kb: XZ.viewport.keyboard(),
      css: getComputedStyle(document.documentElement).getPropertyValue('--xzk-kb').trim(),
      appH: document.querySelector('.app').getBoundingClientRect().height,
      opacity: document.body.style.opacity, bridge: !!(window.XZAndroid && XZAndroid.getSafeTop) })`);
    ok('B1 无原生桥：body 透明度一次都没动（不重建整页合成层 → 不掉帧/不冒黑带）', chat.kicks === 0 && chat.opacity === '' && !chat.bridge, chat);
    ok('B2 键盘让位仍算对（--xzk-kb=388，壳高跟着矮）', chat.kb === 388 && chat.css === '388px' && chat.appH <= 844 - 388 + 2, chat);

    /* ---------- C. Chrome 主屏：改数值（数字框弹同一只键盘） ---------- */
    console.log('\n[C] Chrome 主屏 · 改数值（设置数字框）');
    await ev(`(function(){
      document.querySelector('#cxInput').blur(); window.__kbPx = 0;
      window.visualViewport.dispatchEvent(new Event('resize'));
      window.__kicks = 0;
      var el = document.createElement('input');
      el.id = '__kbNum'; el.type = 'text'; el.inputMode = 'decimal'; el.value = '20';
      el.style.cssText = 'position:fixed;left:20px;top:200px;z-index:9999';
      document.body.appendChild(el);
      el.focus();
      return 1;
    })()`);
    for (const px of [120, 240, 388]) {
      await ev(`window.__kbPx = ${px}; window.visualViewport.dispatchEvent(new Event('resize')); 1`);
      await sleep(40);
    }
    await sleep(320);
    const num = await ev(`({ kicks: window.__kicks, kb: XZ.viewport.keyboard(),
      opacity: document.body.style.opacity, active: document.activeElement.id })`);
    ok('C1 改数值时同样 0 次 body 透明度重合成', num.kicks === 0 && num.opacity === '' && num.active === '__kbNum', num);
    ok('C2 数字框的键盘让位仍为 388', num.kb === 388, num);

    /* ---------- D. 反向对照：挂上 APK 原生桥，K80 灰屏兜底仍在 ---------- */
    console.log('\n[D] 反向对照：APK 原生 WebView 兜底未丢');
    await ev(`(function(){
      window.XZAndroid = { getSafeTop: function () { return 0; } };
      window.__kicks = 0; window.__kbPx = 0;
      document.querySelector('#__kbNum').blur();
      window.visualViewport.dispatchEvent(new Event('resize'));
      return 1;
    })()`);
    await sleep(260);
    await ev(`(function(){ window.__kicks = 0; document.querySelector('#__kbNum').focus(); return 1; })()`);
    for (const px of [120, 240, 388]) {
      await ev(`window.__kbPx = ${px}; window.visualViewport.dispatchEvent(new Event('resize')); 1`);
      await sleep(40);
    }
    await sleep(420);
    const apk = await ev(`({ kicks: window.__kicks, opacity: document.body.style.opacity,
      kb: XZ.viewport.keyboard(), bridge: !!(window.XZAndroid && XZAndroid.getSafeTop) })`);
    ok('D1 原生壳下停稳后仍补一次重画，且透明度已复原', apk.bridge && apk.kicks === 1 && apk.opacity === '', apk);
    ok('D2 全程零异常', errs.length === 0, errs.slice(0, 3));
  } catch (e) {
    fail++;
    console.log('  ✗ 探针异常 → ' + (e && e.message || e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail ? 1 : 0);
  }
})();
