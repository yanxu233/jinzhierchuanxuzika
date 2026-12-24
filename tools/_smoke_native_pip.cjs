/* ===========================================================
   _smoke_native_pip.cjs — 系统原生小窗（画中画）＋极窄视口整页等比缩小（2026-12-23）
   用户：「很多依旧不是原生功能，也没有按小框等比缩小，还不如直接把这个应用按手机原生缩小，
          这个apk反而没有这个功能」。
   守这几件事：
     A. 源码：Manifest 开 resizeableActivity / supportsPictureInPicture；MainActivity 接
        onPictureInPictureModeChanged / enterPictureInPictureMode（3:4、Android 12+ 无缝缩放）、
        桥 nativePipSupported/enterNativePip/inPip；pipOn 时不再叠自制悬浮窗；
        native.js 三枚口；app.js 设置页「系统原生小窗」卡 + miniFit；CSS v495 整页 zoom；
        XzChatFloat.fitWebHead 原生顶栏跟窗口等比缩。
     B. 运行期：220 宽整页等比缩（data-mini / --mini-z / --mini-avail / 尺子贴满视口 / 不横溢）；
        360 宽复原；xz:pip 事件挂/摘 data-pip；?float=1 页不叠第二层缩放。
   跑法：node tools/_smoke_native_pip.cjs
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-pip-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('  PASS  ' + n + (e !== undefined ? '  ' + (typeof e === 'string' ? e : JSON.stringify(e)) : '')); } else { fail++; console.log('  FAIL  ' + n + (e !== undefined ? '  ' + JSON.stringify(e) : '')); } };

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const manifest = read('android-app/android/app/src/main/AndroidManifest.xml');
  const java = read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java');
  const chatJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzChatFloat.java');
  const floatJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzFloatView.java');
  const nativeJs = read('js/native.js');
  const appJs = read('js/app.js');
  const css = read('css/muse-views.css');

  console.log('\n[A] 源码');
  ok('A1 Manifest：MainActivity 开 resizeableActivity 与 supportsPictureInPicture',
    /android:resizeableActivity="true"/.test(manifest) &&
    /android:supportsPictureInPicture="true"/.test(manifest));
  ok('A2 MainActivity：画中画进出回调与 3:4 竖比例',
    /private boolean canNativePip\(\)/.test(java) && /private boolean enterPipNow\(\)/.test(java) &&
    /new PictureInPictureParams\.Builder\(\)/.test(java) && /new Rational\(3, 4\)/.test(java) &&
    /setSeamlessResizeEnabled\(true\)/.test(java) &&
    /public void onPictureInPictureModeChanged\(boolean isInPictureInPictureMode, Configuration newConfig\)/.test(java) &&
    /pipOn = isInPictureInPictureMode;/.test(java) && /notifyPipWeb\(isInPictureInPictureMode\)/.test(java));
  ok('A3 原生桥：nativePipSupported / enterNativePip / inPip，网页桥同款',
    /public boolean nativePipSupported\(\)/.test(java) && /public boolean enterNativePip\(\)/.test(java) &&
    /public boolean inPip\(\)/.test(java) &&
    /nativePipAvailable: function/.test(nativeJs) &&
    /enterNativePip: function/.test(nativeJs) && /inPip: function/.test(nativeJs) &&
    /XZAndroid\.enterNativePip\(\)/.test(nativeJs) && /XZAndroid\.inPip\(\)/.test(nativeJs));
  ok('A4 原生小窗开着时不再叠自制聊天/通话悬浮窗',
    /static volatile boolean pipOn = false;/.test(java) &&
    /if \(MainActivity\.pipOn\) \{ hide\(c\); return; \}/.test(chatJava) &&
    /if \(MainActivity\.pipOn\) \{ hide\(c\); return; \}/.test(floatJava) &&
    /onPictureInPictureModeChanged[\s\S]{0,500}XzChatFloat\.hide\(this\)[\s\S]{0,200}XzFloatView\.hide\(this\)/.test(java));
  ok('A5 设置页「系统原生小窗」卡与按钮（APK 专属）',
    /id="cfNativePip"/.test(appJs) && /id="cfPipNow"/.test(appJs) &&
    /缩成系统小窗/.test(appJs) && /XZ\.native\.enterNativePip\(\)/.test(appJs) &&
    /XZ\.go\('home'\)/.test(appJs));
  ok('A6 miniFit：宽 < 320 整页等比缩（--mini-z 夹 0.45~1 / --mini-avail / resize/xz:vp/xz:pip）',
    /function miniFit\(\)/.test(appJs) && /root\.setAttribute\('data-mini', '1'\)/.test(appJs) &&
    /Math\.max\(0\.45, Math\.min\(1, w \/ 320\)\)/.test(appJs) &&
    /setProperty\('--mini-z'/.test(appJs) && /setProperty\('--mini-avail'/.test(appJs) &&
    /window\.addEventListener\('resize', miniFit\)/.test(appJs) &&
    /document\.addEventListener\('xz:vp', miniFit\)/.test(appJs) &&
    /document\.addEventListener\('xz:pip'/.test(appJs) &&
    /root\.hasAttribute\('data-float'\)/.test(appJs));
  ok('A7 CSS v495：只认 html[data-mini="1"]，zoom 整页 + 高度用 --mini-avail',
    /v495 · 原生小窗/.test(css) &&
    /html\[data-mini="1"\] \.app\{zoom:var\(--mini-z,1\);width:100%;height:var\(--mini-avail,100%\);max-width:none\}/.test(css));
  ok('A8 原生顶栏跟小窗等比缩（fitWebHead 与 --fl-z 同尺，夹 0.75~1）',
    /private void fitWebHead\(float wd, float hd\)/.test(chatJava) &&
    /Math\.min\(wd \/ 320f, hd \/ 300f\)/.test(chatJava) &&
    /Math\.max\(0\.75f, Math\.min\(1f, z\)\)/.test(chatJava) &&
    /if \(webChat\) fitWebHead\(wd, hd\);/.test(chatJava));

  /* ---------- 起静态服务与无头 Chrome ---------- */
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const mime = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : ext === '.json' ? 'application/json' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const HTTP_PORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + HTTP_PORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, 'about:blank'], { stdio: 'ignore' });
  let ws, devPort = 0;
  try {
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(200); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') errs.push(String(m.params && m.params.exceptionDetails && m.params.exceptionDetails.text));
    });
    const s = (m, p) => new Promise(res => { const n = ++id; waits.set(n, res); ws.send(JSON.stringify({ id: n, method: m, params: p || {} })); });
    const ev = e => s('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }).then(r => (r.result && r.result.result && r.result.result.value));
    await s('Runtime.enable');
    await s('Page.enable');

    console.log('\n[B] 运行期 · 主页面 220 宽（原生小窗尺寸）');
    await s('Emulation.setDeviceMetricsOverride', { width: 220, height: 380, deviceScaleFactor: 1, mobile: true });
    await s('Page.navigate', { url: BASE });
    await sleep(1600);
    const m220 = await ev(`JSON.stringify({w:innerWidth,h:innerHeight,mini:document.documentElement.getAttribute('data-mini'),z:parseFloat(document.documentElement.style.getPropertyValue('--mini-z'))||0,avail:document.documentElement.style.getPropertyValue('--mini-avail'),sw:document.documentElement.scrollWidth,app:(function(){var a=document.querySelector('.app');if(!a)return null;var r=a.getBoundingClientRect();return {w:Math.round(r.width),h:Math.round(r.height)};})()})`).then(JSON.parse);
    ok('B1 220 宽挂 data-mini 且 --mini-z = 220/320', m220.mini === '1' && Math.abs(m220.z - 0.688) < 0.002, m220);
    ok('B2 整页贴满视口（宽 220 / 高≈380），不横溢', m220.app && Math.abs(m220.app.w - 220) <= 2 && Math.abs(m220.app.h - 380) <= 3 && m220.sw <= 220, m220);
    ok('B3 高度用 --mini-avail 换算（552px）', String(m220.avail) === '552px', m220.avail);

    console.log('\n[B2] 运行期 · 360 宽复原 + 进出画中画事件');
    await s('Emulation.setDeviceMetricsOverride', { width: 360, height: 760, deviceScaleFactor: 1, mobile: true });
    await sleep(350);
    const m360 = await ev(`JSON.stringify({mini:document.documentElement.getAttribute('data-mini'),z:document.documentElement.style.getPropertyValue('--mini-z'),sw:document.documentElement.scrollWidth,app:(function(){var a=document.querySelector('.app');if(!a)return null;var r=a.getBoundingClientRect();return {w:Math.round(r.width),h:Math.round(r.height)};})()})`).then(JSON.parse);
    ok('B4 360 宽摘掉 data-mini，整页复原不缩放', m360.mini === null && !m360.z && m360.app && Math.abs(m360.app.w - 360) <= 2 && Math.abs(m360.app.h - 760) <= 3, m360);
    const pip1 = await ev(`(function(){window.XZAndroid={inPip:function(){return true;},nativePipSupported:function(){return true;},enterNativePip:function(){window.__pipAsked=1;}};document.dispatchEvent(new CustomEvent('xz:pip',{detail:{on:true}}));return document.documentElement.getAttribute('data-pip');})()`);
    ok('B5 xz:pip 进来挂 data-pip=1', pip1 === '1', pip1);
    const pip0 = await ev(`(function(){window.XZAndroid.inPip=function(){return false;};document.dispatchEvent(new CustomEvent('xz:pip',{detail:{on:false}}));return document.documentElement.getAttribute('data-pip');})()`);
    ok('B6 xz:pip 退出摘掉 data-pip', pip0 === null, pip0);

    console.log('\n[B3] 运行期 · 浮窗页不叠第二层缩放');
    await s('Emulation.setDeviceMetricsOverride', { width: 280, height: 340, deviceScaleFactor: 1, mobile: true });
    await s('Page.navigate', { url: BASE + '?float=1&cid=c0' });
    await sleep(1500);
    const fl = await ev(`JSON.stringify({float:document.documentElement.hasAttribute('data-float'),mini:document.documentElement.getAttribute('data-mini'),z:parseFloat(document.documentElement.style.getPropertyValue('--fl-z'))||0,cx:(function(){var v=document.querySelector('.view.cx');if(!v)return null;return getComputedStyle(v).zoom;})()})`).then(JSON.parse);
    ok('B7 浮窗页仍只走 --fl-z（0.875），没有 data-mini', fl.float && fl.mini === null && Math.abs(fl.z - 0.875) < 0.002 && fl.cx, fl);
    ok('B8 全程零脚本异常', errs.length === 0, errs);
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n==== _smoke_native_pip : ' + pass + ' PASS / ' + fail + ' FAIL ====');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
