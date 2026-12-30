/* ===========================================================
   _smoke_touch_wide_viewport.cjs — 触屏设备被误判成桌面宽屏
   跑法：node tools/_smoke_touch_wide_viewport.cjs（自起 8847 server）

   背景（2026-12-03 小米 civi4 · edge 下载 APK / 网页同）：
   用户报「进去是大长屏，屏幕适配没有正常显示手机端」——应用被画成
   居中的窄条、两边大片留白、文字很小、一屏塞很多消息。
   根因两条叠在一起：
     ① APK 的 Capacitor WebView 没开 setUseWideViewPort，Android WebView
        默认忽略 viewport meta 的 width=device-width，按 980px 布局视口渲染；
     ② 壳布局的 @media (min-width:520px) 没带触屏判断，980px 的触屏
        也被当成桌面，画出 430px 居中窄条 + 圆角边框 + 桌面底色。

   量这些（带桌面反向对照）：
     A. 静态：APK WebView 开了 wide viewport ／ 桌面壳媒体查询带 hover
     B. 触屏 + 宽视口(980)：.app 铺满、不居中、无圆角壳、body 非桌面底色
     C. 桌面 + 宽视口(980)：.app 仍是 430px 居中带圆角（反向对照）
     D. 触屏 + 正常机宽(393)：.app 铺满（回归，别改坏正常手机）
     E. 全屏档触屏 + 宽视口：.app 仍铺满
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8847;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-touch-wide-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}

const mainJava = fs.readFileSync(path.join(ROOT,
  'android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java'), 'utf8');
const floatJava = fs.readFileSync(path.join(ROOT,
  'android-app/android/app/src/main/java/com/xuzika/app/XzChatFloat.java'), 'utf8');
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const museCss = fs.readFileSync(path.join(ROOT, 'css/muse.css'), 'utf8');
const viewsCss = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\nA. 静态守卫');
  ok('A1 APK 开了 wide viewport（尊重 viewport meta）', /setUseWideViewPort\(true\)/.test(mainJava));
  ok('A2 APK 开了 overview 模式（按设备宽度铺满）', /setLoadWithOverviewMode\(true\)/.test(mainJava));
  /* 2026-12-30（用户：「apk 莫名其妙可以双指放大页面」）：
     wide viewport 打开后 WebView 的 setSupportZoom 默认 true，双指能把整页放大；
     主窗、浮窗、viewport meta 三处都得把缩放关掉（textZoom 字体校准不受影响）。 */
  ok('A2a APK 主窗关了手势缩放 + 内置缩放控件 + 缩放按钮',
    /setSupportZoom\(false\)/.test(mainJava) &&
    /setBuiltInZoomControls\(false\)/.test(mainJava) &&
    /setDisplayZoomControls\(false\)/.test(mainJava));
  ok('A2b 浮窗 WebView 同口径关了缩放',
    /ws\.setSupportZoom\(false\)/.test(floatJava) &&
    /ws\.setBuiltInZoomControls\(false\)/.test(floatJava) &&
    /ws\.setDisplayZoomControls\(false\)/.test(floatJava));
  ok('A2c viewport meta 锁住缩放（maximum-scale=1 + user-scalable=no）',
    /<meta name="viewport" content="[^"]*maximum-scale=1[^"]*user-scalable=no/.test(indexHtml) &&
    /viewport-fit=cover/.test(indexHtml));
  /* 桌面壳那条媒体查询必须同时认 hover，触屏宽视口不能命中。 */
  const shellMQ = (museCss.match(/@media \(min-width:520px\)[^{]*/) || [''])[0];
  ok('A3 桌面壳媒体查询带 hover:hover', /min-width:520px/.test(shellMQ) && /hover\s*:\s*hover/.test(shellMQ), shellMQ.trim());
  /* 宽屏全屏底栏/直播坞两处同样口径，别只修壳却留下窄条。 */
  const wideQueries = (viewsCss.match(/@media \(min-width:520px\)[^{]*/g) || []);
  ok('A4 页面层宽屏查询全部带 hover:hover', wideQueries.length >= 2 &&
    wideQueries.every(q => /hover\s*:\s*hover/.test(q)), wideQueries.map(q => q.trim()).join(' | '));
  ok('A5 .app 基础规则不再限宽 430', !/\.app\{\s*position:relative;z-index:1;width:100%;max-width:430px;margin:0 auto/.test(museCss));

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=400,900', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try {
        devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0;
      } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && /index\.html/.test(t.url))
      || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

    let id = 0;
    const waits = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errors.push(String((d && d.text) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP error: ' + r.error);
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 140));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });

    const nav = async () => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_m=' + token + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) {
          await ev(`(function(){var b=document.querySelector('#boot'); if(b) b.remove(); return true;})()`);
          await sleep(350);
          return;
        }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    /* 设视口宽 + 触屏/桌面指针。
       ⚠ Emulation.setEmulatedMedia 的 hover/pointer 特性在 headless 里不生效
         （实测设 none 后 matchMedia 仍报 true）——真阀是 setDeviceMetricsOverride
         的 mobile + setTouchEmulationEnabled：触屏档让 Chrome 自己把 hover 判成 none。 */
    const setEnv = async (width, touch) => {
      await send('Emulation.setDeviceMetricsOverride', {
        width, height: 900, deviceScaleFactor: 1, mobile: !!touch
      });
      await send('Emulation.setTouchEmulationEnabled', { enabled: !!touch, maxTouchPoints: touch ? 5 : 1 });
      await send('Emulation.setEmulatedMedia', {
        media: 'screen',
        features: touch
          ? [{ name: 'hover', value: 'none' }, { name: 'pointer', value: 'coarse' }]
          : [{ name: 'hover', value: 'hover' }, { name: 'pointer', value: 'fine' }]
      });
    };
    const shell = () => ev(`(function(){
      var app = document.querySelector('.app');
      if (!app) return null;
      var cs = getComputedStyle(app), bs = getComputedStyle(document.body);
      var r = app.getBoundingClientRect();
      return {
        w: Math.round(r.width), left: Math.round(r.left),
        radius: cs.borderTopLeftRadius, border: cs.borderTopWidth,
        shadow: cs.boxShadow, bodyBg: bs.backgroundColor,
        hover: matchMedia('(hover:hover)').matches,
        wide: matchMedia('(min-width:520px)').matches,
        inner: window.innerWidth
      };
    })()`);

    console.log('\nB. 触屏 + 宽视口（复刻小米 civi4 误判）');
    await setEnv(980, true);
    await nav();
    let s = await shell();
    ok('B0 模拟生效：宽视口 + hover:none', s && s.wide === true && s.hover === false, JSON.stringify(s));
    ok('B1 .app 铺满视口，不是 430px 窄条', s && s.w >= 970, 'w=' + (s && s.w));
    ok('B2 .app 不居中留白', s && s.left <= 1, 'left=' + (s && s.left));
    ok('B3 没有桌面圆角壳', s && parseFloat(s.radius) < 2, 'radius=' + (s && s.radius));
    ok('B4 没有桌面边框', s && (s.border === '0px' || parseFloat(s.border) < 0.01), 'border=' + (s && s.border));

    console.log('\nC. 桌面 + 宽视口（反向对照：桌面外观必须还在）');
    await setEnv(980, false);
    await nav();
    s = await shell();
    ok('C0 模拟生效：hover:hover', s && s.hover === true);
    ok('C1 .app 仍是 430px 居中', s && s.w === 430 && s.left >= 270 && s.left <= 285, 'w=' + s.w + ' left=' + s.left);
    ok('C2 桌面圆角壳保留', s && parseFloat(s.radius) >= 20, 'radius=' + s.radius);
    /* DPR=1 下 1px 发丝 computed 是 0.666667px（不是 1），只认「非 0」。 */
    ok('C3 桌面边框保留', s && parseFloat(s.border) > 0.5, 'border=' + s.border);

    console.log('\nD. 触屏 + 正常机宽（回归）');
    await setEnv(393, true);
    await nav();
    s = await shell();
    ok('D1 .app 铺满 393', s && s.w >= 390 && s.w <= 395, 'w=' + s.w);
    ok('D2 没画桌面壳', s && parseFloat(s.radius) < 2 && parseFloat(s.border) < 1);

    console.log('\nE. 全屏档触屏 + 宽视口');
    await setEnv(980, true);
    await nav();
    await ev(`document.documentElement.classList.add('xz-fs'); true`);
    await sleep(200);
    s = await shell();
    ok('E1 全屏档 .app 铺满', s && s.w >= 970, 'w=' + s.w);
    ok('E2 全屏档 .app 贴左边', s && s.left <= 1, 'left=' + s.left);

    ok('Z. 全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++;
    console.log('\n  FAIL 量具自身异常: ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }

  console.log('\n结果: ' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
