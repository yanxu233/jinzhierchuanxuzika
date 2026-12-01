/* APK 后台可靠性：系统闹钟 + 按需保活（2026-11-28）
   跑法：NODE_PATH=. node tools/_smoke_apk_wake.cjs（自起 8816） */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8816;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-apk-wake-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  ' + extra : '')); }
}
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const nativeJs = read('js/native.js');
const appJs = read('js/app.js');
const keepJs = read('js/keepalive.js');
const mainJava = read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java');
const receiverJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzQuickActionReceiver.java');
const bridgeJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzBridge.java');
const notifierJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzNotifier.java');
const keepAliveJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzKeepAliveService.java');
const manifestXml = read('android-app/android/app/src/main/AndroidManifest.xml');

const MOCK = `(function(){
  window.Capacitor={isNativePlatform:function(){return true}};
  window.capacitorLocalNotifications={LocalNotifications:{checkPermissions:function(){return Promise.resolve({display:'granted'})},requestPermissions:function(){return Promise.resolve({display:'granted'})},schedule:function(){return Promise.resolve({})},addListener:function(){}}};
  window.capacitorExports={registerPlugin:function(){return {start:function(){window.__keepStart++;return Promise.resolve({running:true})},stop:function(){window.__keepStop++;return Promise.resolve({running:false})},isRunning:function(){return Promise.resolve({running:false})}}}};
  window.__wake=null;window.__wakeCancel=0;window.__keepStart=0;window.__keepStop=0;window.__fired=0;
  window.XZAndroid={getSafeTop:function(){return 0},isStatusBarShown:function(){return false},setStatusBarShown:function(){},setStatusBarColor:function(){},scheduleWake:function(j){window.__wake=JSON.parse(j)},cancelWake:function(){window.__wake=null;window.__wakeCancel++},notify:function(){}};
})();`;

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  console.log('\nA. 静态');
  ok('A1 网页三支与桥', /scheduleWake: function/.test(nativeJs) && /cancelWake: function/.test(nativeJs) &&
    /scheduleWake\(final String payload\)/.test(mainJava) && /cancelWake\(\)/.test(mainJava));
  ok('A2 最近事件与补跑', /XZ\.apkNextEvent = function/.test(appJs) && /XZ\.apkWakeSync = function/.test(appJs) &&
    /XZ\.apkWakeFire = function/.test(appJs));
  ok('A3 按需保活在前台合法起服务（带幂等）', /sync: function/.test(keepJs) && /nativeDesired/.test(keepJs) &&
    /XZ\.native\.keepStart\(\); else XZ\.native\.keepStop\(\)/.test(keepJs) && /XZ\.apkNextEvent/.test(keepJs));
  ok('A4 系统闹钟与重启恢复', /setExactAndAllowWhileIdle/.test(receiverJava) && /ACTION_BOOT_COMPLETED/.test(receiverJava) &&
    /RECEIVE_BOOT_COMPLETED/.test(manifestXml) && /com\.xuzika\.app\.WAKE/.test(manifestXml));
  ok('A5 进程死后的兜底提醒', /XzBridge\.wake/.test(receiverJava) && /showWake\(/.test(receiverJava) && /showWake\(/.test(notifierJava));
  ok('A6 FGS 类型守卫与前台启动入口', /startForegroundCompat/.test(keepAliveJava) &&
    /FOREGROUND_SERVICE_TYPE_SPECIAL_USE/.test(keepAliveJava) && /startIfWanted/.test(keepAliveJava) &&
    /setWanted/.test(keepAliveJava) && /keepAliveProbe/.test(receiverJava));
  ok('A7 原生状态真实回读', /keepSeq/.test(nativeJs) && /XZ\.native\.keepState/.test(keepJs) &&
    /XZ\.keep\.probe/.test(appJs));

  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej));
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && /index\.html/.test(t.url)) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String(m.params.exceptionDetails.text));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expression => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) return { __err: String(r.result.exceptionDetails.text) };
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: MOCK });
    await send('Page.navigate', { url: BASE });
    let ready = false;
    for (let i = 0; i < 80 && !ready; i++) {
      ready = await ev("!!(window.XZ&&XZ.data&&XZ.apkWakeSync&&XZ.keep&&XZ.keep.sync)");
      if (!ready) await sleep(200);
    }
    ok('B0 APK mock 与唤醒口就位', ready === true);

    const b1 = await ev(`(function(){
      XZ.data.cxReplyAt=null;XZ.data.cxReplyAtByCid={};XZ.data.callAt=0;XZ.data.mailReplyAt=0;XZ.data.mailReplyAtByCid={};XZ.data.mailReplyToByCid={};XZ.data.asAt={};XZ.data.mailAt={};
      XZ.cxReplySet('c0',{at:Date.now()+60000,dice:true,silent:''});
      XZ.apkWakeSync();var o=window.__wake;return o&&{kind:o.kind,cid:o.cid,at:o.at};
    })()`);
    ok('B1 最近回话时刻交给系统闹钟', b1 && b1.kind === 'reply' && b1.cid === 'c0' && b1.at > Date.now(), JSON.stringify(b1));

    const b2 = await ev(`(function(){
      XZ.cxReplySet('c0',{at:Date.now()+120000,dice:true,silent:''});XZ.data.callAt=Date.now()+30000;XZ.apkWakeSync();var o=window.__wake;var n=XZ.apkNextEvent();return {kind:o&&o.kind,next:n&&n.kind,call:XZ.data.callAt,reply:(XZ.data.cxReplyAtByCid.c0||{}).at};
    })()`);
    ok('B2 更近的来电顶掉旧闹钟', b2 && b2.kind === 'call', JSON.stringify(b2));

    const b3 = await ev(`(function(){
      XZ.data.cxReplyAt=null;XZ.data.cxReplyAtByCid={};XZ.data.callAt=0;XZ.data.mailReplyAt=0;XZ.data.mailReplyAtByCid={};XZ.data.mailReplyToByCid={};XZ.data.asAt={};XZ.data.mailAt={};
      XZ.apkWakeSync();return window.__wake===null&&window.__wakeCancel>=1;
    })()`);
    ok('B3 没有临近事件撤掉闹钟', b3 === true);

    const b4 = await ev(`(function(){window.__fired=0;XZ.cxReplay=function(){window.__fired++};XZ.apkWakeFire('reply','c0');return window.__fired===1})()`);
    ok('B4 到点只跑网页原有回复链', b4 === true);

    const b5 = await ev(`(function(){
      document.__defineGetter__('hidden',function(){return true});
      XZ.data.settings.keepAlive=true;XZ.data.cxReplyAt=null;XZ.data.cxReplyAtByCid={};XZ.cxReplySet('c0',{at:Date.now()+60000,dice:true,silent:''});
      var a=window.__keepStart;XZ.keep.sync();return window.__keepStart>a;
    })()`);
    ok('B5 后台武装并起前台 Service（常驻口径）', b5 === true);
    const b6 = await ev(`(function(){
      XZ.data.cxReplyAt=null;XZ.data.cxReplyAtByCid={};var a=window.__keepStop;XZ.keep.sync();
      return window.__keepStop===a && XZ.keep.state().on===true;
    })()`);
    ok('B6 事件走远 Service 仍常驻（不再收岗，2026-12-01）', b6 === true);
    const b8 = await ev(`(function(){
      Object.defineProperty(document,'hidden',{configurable:true,get:function(){return false}});
      XZ.data.settings.keepAlive=true;XZ.data.cxReplyAt=null;XZ.data.cxReplyAtByCid={};XZ.data.callAt=0;XZ.data.mailReplyAt=0;XZ.data.mailReplyAtByCid={};XZ.data.mailReplyToByCid={};XZ.data.asAt={};XZ.data.mailAt={};
      XZ.cxReplySet('c0',{at:Date.now()+60000,dice:true,silent:''});
      var a=window.__keepStart;XZ.keep.sync();
      return window.__keepStart===a && XZ.keep.state().armed===true;
    })()`);
    ok('B8 常驻口径：Service 已在守不重复拉（幂等），武装保持', b8 === true);
    ok('B7 全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++; console.log('  FAIL runner: ' + (e && e.message));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  console.log('\n' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
