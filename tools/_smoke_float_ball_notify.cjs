/* ===========================================================
   _smoke_float_ball_notify.cjs — 悬浮小窗收成圆形小球时，后台通知照弹（2026-12-24）
   用户：「为什么有桌面悬浮小框为圆形时，无法触发后台通知弹窗，非常不合理」。
   病根：浮窗页（?float=1）自己就是聊天页，收成小球后网页树留在后台、回话钟照样走；
   notify.js 的 floatVerdict 以前只认「浮窗页 = 正看着 / 用不着通知」，把新消息全吞掉；
   浮窗页又没有 Capacitor 桥（只挂了 XZFloatNative），自己弹不出系统通知。
   现在：XZFloatNative 补 collapsed() / canNotify() / notify(json) 直通 XzNotifier；
   floatVerdict 在小球态不再吞，按后台通知开关与来源筛选走 bg()（同一条通知通道）。
   守：A. 源码判据；B. 浮窗页运行期（小球态走 bg+载荷、展开态仍 in-view、
      别的联系人小球态也弹、关闭后台通知/来源筛掉则不弹）。
   跑法：node tools/_smoke_float_ball_notify.cjs
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-fbn-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('  PASS  ' + n + (e !== undefined ? '  ' + (typeof e === 'string' ? e : JSON.stringify(e)) : '')); } else { fail++; console.log('  FAIL  ' + n + (e !== undefined ? '  ' + JSON.stringify(e) : '')); } };

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const chatJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzChatFloat.java');
  const appJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzApp.java');
  const notifyJs = read('js/notify.js');
  const nativeJs = read('js/native.js');

  console.log('\n[A] 源码');
  ok('A1 浮窗页原生桥：collapsed() / canNotify() / notify(json) 直通 XzNotifier',
    /@JavascriptInterface public boolean collapsed\(\)/.test(chatJava) &&
    /@JavascriptInterface public boolean canNotify\(\)/.test(chatJava) &&
    /@JavascriptInterface public boolean notify\(final String json\)/.test(chatJava) &&
    /XzNotifier\.show\(c, json\)/.test(chatJava) &&
    /XzChatFloat\.this\.collapsed/.test(chatJava));
  ok('A2 notify.js：floatVerdict 小球态不再吞掉（按后台通知开关/来源筛选走 bg）',
    /function floatCollapsedNow\(\)/.test(notifyJs) &&
    /function floatBridgeNotify\(\)/.test(notifyJs) &&
    /if \(floatCollapsedNow\(\)\) \{[\s\S]{0,260}if \(!bgOn\(\)\) return 'off';[\s\S]{0,160}if \(!srcOn\('bg', o\.src\)\) return 'off';[\s\S]{0,120}return bg\(o\) \? 'bg' : 'none';/.test(notifyJs));
  ok('A3 bg()：浮窗页原生通道与 Capacitor 通道同载荷（XZFloatNative.notify）',
    /var natMode = '';/.test(notifyJs) &&
    /else if \(floatBridgeNotify\(\)\) natMode = 'float';/.test(notifyJs) &&
    /if \(natMode === 'float'\) \{[\s\S]{0,200}XZFloatNative\.canNotify/.test(notifyJs) &&
    /if \(natMode === 'cap'\) XZ\.native\.notify\(payload\);/.test(notifyJs) &&
    /window\.XZFloatNative\.notify\(JSON\.stringify\(payload\)\)/.test(notifyJs));
  ok('A4 内存回收不误伤浮窗：TRIM_MEMORY_UI_HIDDEN 不触发拆 parked 浮窗（2027-01-02）',
    /onTrimMemory\(int level\)/.test(appJava) &&
    /TRIM_MEMORY_UI_HIDDEN/.test(appJava) &&
    /level >= android\.content\.ComponentCallbacks2\.TRIM_MEMORY_RUNNING_LOW[\s\S]{0,120}level < TRIM_UI_HIDDEN/.test(appJava) &&
    /level >= TRIM_BG/.test(appJava) &&
    /XzChatFloat\.onTrimMemory\(level\)/.test(appJava));
  ok('A5 小球真状态：collapsed volatile · remove() 复位 · collapse() 在 remove 之后置位 · 解 park 放行定时器',
    /private volatile boolean collapsed = false;/.test(chatJava) &&
    /private void remove\(\) \{[\s\S]{0,260}collapsed = false;/.test(chatJava) &&
    /if \(!keepChatTree\(\)\) remove\(\);[\s\S]{0,80}buildBall\(sx, sy\);[\s\S]{0,80}if \(root == null\) return;[\s\S]{0,80}collapsed = true;/.test(chatJava) &&
    /if \(parked\) \{[\s\S]{0,260}webView\.onResume\(\)[\s\S]{0,220}webView\.resumeTimers\(\)/.test(chatJava));
  ok('A6 主页面小球判定：原生桥读不到/抛错时回落 JS 镜像；native.notify 透传 open/bubble/night',
    /else if \(XZ\.apkFloatCollapsed\) ballNow = !!XZ\.apkFloatCollapsed\(\);/.test(notifyJs) &&
    /try \{ if \(XZ\.apkFloatCollapsed\) ballNow = !!XZ\.apkFloatCollapsed\(\); \} catch \(err2\) \{\}/.test(notifyJs) &&
    /if \(o\.open === 'float'\) payload\.open = 'float';/.test(nativeJs) &&
    /if \(o\.bubble === true\) payload\.bubble = true;/.test(nativeJs) &&
    /if \(o\.night === true\) payload\.night = true;/.test(nativeJs));

  ok('A7 通知/控制条「小窗」动作：小球态点开要把聊天窗摊开（showFromBar 补 expand）',
    /boolean wasCollapsed = inst != null && inst\.collapsed;/.test(chatJava) &&
    /if \(ok && wasCollapsed && inst != null && inst\.collapsed\) \{[\s\S]{0,120}inst\.expand\(\)/.test(chatJava));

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

    console.log('\n[B] 运行期 · 浮窗页收成圆形小球');
    await s('Emulation.setDeviceMetricsOverride', { width: 320, height: 420, deviceScaleFactor: 1, mobile: true });
    await s('Page.navigate', { url: BASE + '?float=1&cid=c0' });
    for (let i = 0; i < 60; i++) { if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('.view.cx')`)) break; await sleep(150); }
    await sleep(350);
    await ev(`(function(){
      window.__fnotify = []; window.__fcol = false;
      window.XZFloatNative = {
        collapsed: function(){ return !!window.__fcol; },
        canNotify: function(){ return true; },
        notify: function(j){ window.__fnotify.push(JSON.parse(j)); return true; }
      };
      XZ.data.settings.bgNotify = true;
      XZ.data.settings.bgNotifySrc = { chat: true, letter: true };
      return 1;
    })()`);

    const rExpand = await ev(`XZ.notify.send({ cid:'c0', title:'小猫咪', body:'展开时这条', src:'chat' })`);
    await sleep(120);
    ok('B1 展开态：仍按「正看着」吞掉（in-view，不弹系统通知）', rExpand === 'in-view' && (await ev(`window.__fnotify.length`)) === 0, rExpand);

    await ev(`window.__fcol = true; window.__fnotify = [];`);
    const rBall = await ev(`XZ.notify.send({ cid:'c0', title:'小猫咪', body:'小球时来的消息', src:'chat' })`);
    await sleep(180);
    const fn = await ev(`window.__fnotify`);
    ok('B2 小球态：不再吞，改走系统通知（bg）', rBall === 'bg', rBall);
    ok('B3 通知载荷走 XZFloatNative.notify（标题/正文/联系人/来源）',
      Array.isArray(fn) && fn.length === 1 && fn[0].body === '小球时来的消息' && fn[0].title === '【聊天】小猫咪' && fn[0].cid === 'c0' && fn[0].src === 'chat', fn);

    await ev(`window.__fnotify = [];`);
    const rOther = await ev(`XZ.notify.send({ cid:'cX', title:'别人', body:'小球时别人的消息', src:'chat' })`);
    await sleep(180);
    ok('B4 小球态别人来的也照弹（不再按浮窗页没人看直接 none）',
      rOther === 'bg' && (await ev(`window.__fnotify.length`)) === 1, rOther);

    await ev(`window.__fnotify = []; XZ.data.settings.bgNotify = false;`);
    const rOff = await ev(`XZ.notify.send({ cid:'c0', title:'小猫咪', body:'开关关着', src:'chat' })`);
    await sleep(120);
    ok('B5 后台通知开关关着：小球态也不弹（off）', rOff === 'off' && (await ev(`window.__fnotify.length`)) === 0, rOff);

    await ev(`XZ.data.settings.bgNotify = true; XZ.data.settings.bgNotifySrc = { chat: false, letter: true }; window.__fnotify = [];`);
    const rSrc = await ev(`XZ.notify.send({ cid:'c0', title:'小猫咪', body:'来源筛掉了', src:'chat' })`);
    await sleep(120);
    ok('B6 来源筛选关掉 chat：小球态也不弹（off）', rSrc === 'off' && (await ev(`window.__fnotify.length`)) === 0, rSrc);

    await ev(`XZ.data.settings.bgNotifySrc = { chat: true, letter: true }; window.__fnotify = [];`);
    const rNo = await ev(`(function(){ window.XZFloatNative.canNotify = function(){ return false; }; var r = XZ.notify.send({ cid:'c0', title:'小猫咪', body:'没权限', src:'chat' }); return r; })()`);
    ok('B7 原生说没通知权限：不调用 notify，返回 none', rNo === 'none' && (await ev(`window.__fnotify.length`)) === 0, rNo);

    ok('B8 全程零脚本异常', errs.length === 0, errs);
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n==== _smoke_float_ball_notify : ' + pass + ' PASS / ' + fail + ' FAIL ====');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
