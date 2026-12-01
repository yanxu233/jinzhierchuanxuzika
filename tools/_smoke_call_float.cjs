/* ===========================================================
   _smoke_call_float.cjs — 通话悬浮小窗（JS 侧桥接）2026-11-28
   跑法：node tools/_smoke_call_float.cjs（自起 8767，CDP 需 Chrome）

   原生 overlay 只能真机验；这里验网页这半边的「接线」是否对：
     A. 浏览器（没有 XZAndroid）：floatAvailable=false，四支全空转、不抛错；
     B. 注入 mock 的 XZAndroid + Capacitor(native)：getter 运行时变 true；
        floatSync/floatHide/floatPerm 正确转发；
     C. 开一通语音通话，接通后「切后台」（document.hidden=true + visibilitychange）
        会调 floatSync 且 payload 是 connected；回前台调 floatHide；
     D. XZ.callFloatAction('hangup') 能结束这一通（判定仍走原 hangup）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = 'http://127.0.0.1:8767/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-callfloat-' + Date.now());
const VW = 393, VH = 800;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const rootDir = path.join(__dirname, '..');
  const read = p => fs.readFileSync(path.join(rootDir, p), 'utf8');
  const notifierJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzNotifier.java');
  const receiverJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzQuickActionReceiver.java');
  const bridgeJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzBridge.java');
  const mainJava = read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java');
  const manifestXml = read('android-app/android/app/src/main/AndroidManifest.xml');
  const nativeJs = read('js/native.js');
  const notifyJs = read('js/notify.js');
  const cxJs = read('js/view-chuanxun.js');
  console.log('  -- A0. 原生来电静态 --');
  ok('A0.1 全屏来电权限与桥', /USE_FULL_SCREEN_INTENT/.test(manifestXml) && /callNotify\(/.test(mainJava) && /callCancel\(/.test(mainJava));
  ok('A0.2 来电通知带接听/拒绝与全屏意图', /showCall\(/.test(notifierJava) && /CATEGORY_CALL/.test(notifierJava) &&
    /setFullScreenIntent/.test(notifierJava) && /OP_CALL_ANSWER/.test(notifierJava) && /OP_CALL_REJECT/.test(notifierJava));
  ok('A0.3 Action 走独立 requestCode 与原会话', /callCode\(/.test(notifierJava) && /XzBridge\.callAction/.test(receiverJava) &&
    /XzFloatView\.EXTRA_ACTION/.test(receiverJava));
  ok('A0.4 网页来电口与未接恢复', /incoming: function/.test(notifyJs) && /callAvailable/.test(nativeJs) &&
    /resumeIncoming/.test(cxJs) && /p\.incoming && !p\.outcome/.test(cxJs));
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(rootDir, p);
    if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(8767, '127.0.0.1', r));

  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, '--no-proxy-server', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        var d0 = m.params && m.params.exceptionDetails;
        errors.push(String((d0 && d0.text) || 'exception') + ' :: ' + String((d0 && d0.exception && d0.exception.description) || '').slice(0, 300));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 6000)) { if (await ev(expr)) return true; await sleep(180); } return false; };
    await send('Runtime.enable');
    await send('Page.enable');

    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) { if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break; await sleep(150); }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break; await sleep(250);
      }
    };

    /* ---- A. 浏览器无桥：全空转 ---- */
    console.log('  -- A. 浏览器（无 XZAndroid）--');
    await nav();
    ok('A1 浏览器 floatAvailable=false', await ev(`XZ.native.floatAvailable === false`));
    ok('A2 floatSync 空转不抛', await ev(`(function(){try{XZ.native.floatSync({state:'connected'});return true}catch(e){return false}})()`));
    ok('A3 floatHide 空转不抛', await ev(`(function(){try{XZ.native.floatHide();return true}catch(e){return false}})()`));
    ok('A4 浏览器 floatPerm 视为已放行', await ev(`XZ.native.floatPerm() === true`));

    /* ---- B. 注入 mock XZAndroid + Capacitor(native) 后重导航 ---- */
    console.log('  -- B. mock 原生桥 --');
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.Capacitor={isNativePlatform:function(){return true},isNative:true};
      window.capacitorLocalNotifications={LocalNotifications:{checkPermissions:function(){return Promise.resolve({display:'granted'})},requestPermissions:function(){return Promise.resolve({display:'granted'})},schedule:function(){return Promise.resolve({})},addListener:function(){}}};
      window.__fs=[];window.__fh=0;window.__fa=0;window.__fp=1;window.__call=null;window.__callCancel=0;
      window.XZAndroid={floatPerm:function(){return window.__fp===1},floatAsk:function(){window.__fa++},floatSync:function(j){window.__fs.push(j)},floatHide:function(){window.__fh++},notify:function(){},callNotify:function(j){window.__call=j},callCancel:function(){window.__callCancel++}};`
    });
    await nav();
    ok('B1 mock 后 getter 运行时=true', await ev(`XZ.native.floatAvailable === true`));
    ok('B2 floatSync 转发到原生', await ev(`(function(){window.__fs=[];XZ.native.floatSync({state:'connected',name:'A'});return window.__fs.length===1 && JSON.parse(window.__fs[0]).name==='A'})()`));
    ok('B3 floatHide 转发到原生', await ev(`(function(){var n=window.__fh;XZ.native.floatHide();return window.__fh===n+1})()`));
    ok('B4 floatAsk 转发', await ev(`(function(){var n=window.__fa;XZ.native.floatAsk();return window.__fa===n+1})()`));
    ok('B5 来电通知桥可用并转发', await ev(`(function(){window.__call=null;var ok=XZ.native.callNotify({title:'A 来电了',body:'语音来电',cid:'c0',video:false,lock:'full',mode:'all'});var o=window.__call&&JSON.parse(window.__call);return ok&&o&&o.cid==='c0'&&o.title==='A 来电了'})()`));

    /* ---- C. 真开一通语音通话，验 hidden 门控 ---- */
    console.log('  -- C. 通话状态同步 --');
    await ev(`localStorage.clear()`);
    await nav();
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.Capacitor={isNativePlatform:function(){return true},isNative:true};
      window.capacitorLocalNotifications={LocalNotifications:{checkPermissions:function(){return Promise.resolve({display:'granted'})},requestPermissions:function(){return Promise.resolve({display:'granted'})},schedule:function(){return Promise.resolve({})},addListener:function(){}}};
      window.__fs=[];window.__fh=0;window.__fa=0;window.__fp=1;window.__call=null;window.__callCancel=0;
      window.XZAndroid={floatPerm:function(){return window.__fp===1},floatAsk:function(){window.__fa++},floatSync:function(j){window.__fs.push(j)},floatHide:function(){window.__fh++},notify:function(){},callNotify:function(j){window.__call=j},callCancel:function(){window.__callCancel++}};`
    });
    await nav();
    /* 钉死结局＝接通、响铃 1 秒内起 */
    await ev(`(function(){XZ.callSet({answerProb:100,rejectProb:0,missProb:0,busyProb:0,ringMin:0.3,ringMax:0.4,noAutoHangup:true,voiceGreetProb:0,talkEnable:false});return 1})()`);
    await ev(`XZ.openCall('voice')`);
    const conn = await until(`(function(){var s=XZ.callState();return s&&s.state==='connected'})()`, 6000);
    ok('C1 接通成功', conn);
    const startAt = await ev(`(function(){window.__fs=[];document.__defineGetter__('hidden',function(){return true});document.dispatchEvent(new Event('visibilitychange'));return window.__fs.length?JSON.parse(window.__fs[window.__fs.length-1]).startAt:0})()`);
    ok('C2 切后台落窗且 state=connected', await ev(`(function(){var a=window.__fs[window.__fs.length-1];if(!a)return false;var o=JSON.parse(a);return o.state==='connected' && o.startAt>0})()`), 'startAt=' + startAt);
    ok('C3 payload 带 night 字段', await ev(`(function(){var o=JSON.parse(window.__fs[window.__fs.length-1]);return typeof o.night==='boolean'})()`));
    await ev(`(function(){window.__fh=0;document.__defineGetter__('hidden',function(){return false});document.dispatchEvent(new Event('visibilitychange'));return 1})()`);
    ok('C4 回前台收窗', await ev(`window.__fh>=1`));

    /* ---- D. 原生回传 hangup ---- */
    console.log('  -- D. 点击回传 --');
    ok('D1 callFloatAction 是函数', await ev(`typeof XZ.callFloatAction === 'function'`));
    const routed = await ev(`XZ.callFloatAction('hangup')`);
    ok('D2 回传 hangup 返回 true', routed === true);
    const ended = await until(`!XZ.callState()`, 4000);
    ok('D3 这一通确实结束了', ended);

    /* ---- E. 后台 TA 来电：原生通知 + 拒绝 + 冷启动恢复 ---- */
    console.log('  -- E. 原生来电 --');
    await until(`!document.querySelector('.call-ov')`, 4000);
    await ev(`(function(){XZ.data.night.on=false;XZ.data.night.mode='off';XZ.callSet({incomingEnable:true,noAutoHangup:true});XZ.data.callAt=Date.now()-1000;document.__defineGetter__('hidden',function(){return true});window.__call=null;XZ.callTick();return 1})()`);
    const incoming = await until(`(function(){var s=XZ.callState();return s&&s.state==='incoming'})()`, 4000);
    ok('E1 到点进入来电态', incoming);
    const e2 = await ev(`(function(){var o=window.__call&&JSON.parse(window.__call);var r=XZ.data.calls[XZ.data.calls.length-1];return !!(o&&o.cid==='c0'&&r&&r.incoming===true)})()`);
    ok('E2 原生来电载荷与 incoming 账都落下', e2);
    await ev(`XZ.callFloatAction('reject')`);
    const rejected = await until(`!XZ.callState()`, 4000);
    ok('E3 拒绝动作收口且撤来电通知', rejected && await ev(`window.__callCancel>=1`));
    await until(`!document.querySelector('.call-ov')`, 4000);
    await ev(`(function(){var r=XZ.callOpen('c0','voice');r.incoming=true;r.startAt=Date.now();XZ.save();XZ.callRestoreOrSettle();return 1})()`);
    const restored = await until(`(function(){var s=XZ.callState();return s&&s.state==='incoming'})()`, 4000);
    ok('E4 无活标记时三分钟内来电仍能恢复', restored);
    await ev(`XZ.callFloatAction('reject')`);
    await until(`!XZ.callState()`, 4000);
    ok('E5 无页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }

  console.log('\n  === ' + pass + ' PASS / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
