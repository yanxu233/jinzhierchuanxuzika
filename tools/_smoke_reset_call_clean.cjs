/* ===========================================================
   _smoke_reset_call_clean.cjs — 清除全部数据后的通话/浮窗残留收口（2026-12-24）
   用户（红米 K70）：「重置数据后依然保留联系人头像和通话状态，点击无法挂断，要等一会才会消失」。
   病根：
     ① 清除全部数据只删 localStorage/IDB 再 reload，没有先把正在打的那一通收掉，
        也不通知原生收起两套悬浮窗、撤回来电通知、擦掉桌面小组件里缓存的旧联系人头像；
     ② reload 之后 JS 里已经没有通话会话，原生浮窗/通知上的头像、通话状态却还在；
        点挂断走 XZ.callFloatAction 时 floatActionHandler 是 null → 返回 false，
        原生重试 5 秒后放弃，按钮看着就是「点了没反应」，残留要等系统/回前台才散。
   现在：
     · XZ.callAbort() 静默收掉会话（不写聊天、不落账、不排下一通）并撤浮窗/活标记；
     · wipeAllData 清除前先 callAbort + XZ.native.clearAllUi()（原生 hide 两套浮窗 +
       清 XzChatFloat 旧头像/通话态 + cancelAllCalls + 清桌面小组件缓存）；
     · XZ.callFloatAction 无处理者时兜底收掉原生残留并返回 true（点挂断立刻有反应）；
     · 启动 callRestoreOrSettle 无可接回通话时也收掉原生残留。
   守：A. 源码判据（JS + Java）；B. 运行期：真开一通电话→收口→reload 后数据/浮窗干净、
      残留挂断有反应、wipe 全链路调用原生收尾、零异常。
   跑法：node tools/_smoke_reset_call_clean.cjs
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-rcc-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('  PASS  ' + n + (e !== undefined ? '  ' + (typeof e === 'string' ? e : JSON.stringify(e)) : '')); } else { fail++; console.log('  FAIL  ' + n + (e !== undefined ? '  ' + JSON.stringify(e) : '')); } };

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const appJs = read('js/app.js');
  const cxJs = read('js/view-chuanxun.js');
  const nativeJs = read('js/native.js');
  const mainJava = read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java');
  const notifierJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzNotifier.java');
  const chatJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzChatFloat.java');
  const widgetJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzWidgetProvider.java');

  console.log('\n[A] 源码');
  ok('A1 wipeAllData 清除前先 callAbort + clearAllUi，并清 call-live 标记',
    /XZ\.callAbort/.test(appJs) &&
    /XZ\.native\.clearAllUi/.test(appJs) &&
    appJs.indexOf('XZ.callAbort') < appJs.indexOf('XZ.idbClear ? XZ.idbClear()') &&
    /localStorage\.removeItem\('xuzika-call-live-seen'\)/.test(appJs) &&
    /sessionStorage\.removeItem\('xuzika-call-live'\)/.test(appJs));
  ok('A2 view-chuanxun：sess.abort → abortForWipe（不落账/不写聊天）',
    /abort: abortForWipe/.test(cxJs) &&
    /function abortForWipe\(\)/.test(cxJs) &&
    /function abortForWipe\(\)[\s\S]{0,900}liveClear\(\)[\s\S]{0,300}floatActionHandler = null/.test(cxJs) &&
    !/function abortForWipe\(\)[\s\S]{0,900}XZ\.callEnd/.test(cxJs));
  ok('A3 XZ.callAbort 出口在位', /XZ\.callAbort = function/.test(cxJs) && /sess\.abort\(\)/.test(cxJs));
  ok('A4 callFloatAction 无处理者时兜底收原生残留并返回 true',
    /function dismissNativeCallUi\(withChatFloat\)/.test(cxJs) &&
    /if \(!h\) \{[\s\S]{0,260}dismissNativeCallUi\(true\);[\s\S]{0,400}return true;/.test(cxJs));
  ok('A5 启动无可接回通话时也收原生残留',
    /else \{\s*callLiveWipe\(\);[\s\S]{0,300}dismissNativeCallUi\(false\);/.test(cxJs));
  ok('A6 native.js 新增 callCancelAll / clearAllUi 转发',
    /callCancelAll: function/.test(nativeJs) && /XZAndroid\.callCancelAll/.test(nativeJs) &&
    /clearAllUi: function/.test(nativeJs) && /XZAndroid\.clearAllUi/.test(nativeJs));
  ok('A7 Java 桥：MainActivity 补 callCancelAll / clearAllUi',
    /public void callCancelAll\(\)/.test(mainJava) &&
    /public void clearAllUi\(\)/.test(mainJava) &&
    /XzNotifier\.cancelAllCalls/.test(mainJava) &&
    /XzChatFloat\.resetForDataClear/.test(mainJava) &&
    /XzFloatView\.hide/.test(mainJava) &&
    /XzWidgetProvider\.clear/.test(mainJava));
  ok('A8 XzNotifier.cancelAllCalls 只摘来电号段（3e8~4e8）',
    /static void cancelAllCalls\(Context ctx\)/.test(notifierJava) &&
    /getActiveNotifications\(\)/.test(notifierJava) &&
    /id >= 300000000 && id < 400000000/.test(notifierJava));
  ok('A9 XzChatFloat.resetForDataClear 关窗并清旧头像/通话态/气泡',
    /static void resetForDataClear\(Context c\)/.test(chatJava) &&
    /f\.remove\(\)/.test(chatJava) &&
    /f\.callState = ""/.test(chatJava) &&
    /f\.avatarData = ""/.test(chatJava) &&
    /f\.avatarBmp = null/.test(chatJava) &&
    /f\.currentBubbles\.clear\(\)/.test(chatJava));
  ok('A10 XzWidgetProvider.clear 擦掉原生小组件缓存并刷新',
    /static void clear\(Context ctx\)/.test(widgetJava) &&
    /remove\(KEY_PAYLOAD\)/.test(widgetJava) &&
    /PAYLOAD_PREFIX/.test(widgetJava) &&
    /push\(ctx\)/.test(widgetJava));

  const SERVE_ROOT = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
  console.log('  服务目录：' + (process.env.XZ_SERVE === 'dist' ? 'dist 产物' : '源码'));
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(SERVE_ROOT, p);
    if (!fp.startsWith(SERVE_ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const mime = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : ext === '.json' ? 'application/json' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const BASE = 'http://127.0.0.1:' + server.address().port + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=393,852', 'about:blank'], { stdio: 'ignore' });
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
    const send = (m, p) => new Promise(res => { const n = ++id; waits.set(n, res); ws.send(JSON.stringify({ id: n, method: m, params: p || {} })); });
    const ev = e => send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }).then(r => {
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300) + ' :: ' + e.slice(0, 80));
      return r.result && r.result.result ? r.result.result.value : undefined;
    });
    const until = async (expr, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 6000)) {
if (await ev(expr)) return true; await sleep(150); } return false; };
    await send('Runtime.enable');
    await send('Page.enable');

    const mock = `(function(){
      window.Capacitor = { isNativePlatform: function(){ return true; }, isNative: true };
      window.capacitorLocalNotifications = { LocalNotifications: { checkPermissions: function(){ return Promise.resolve({display:'granted'}); }, requestPermissions: function(){ return Promise.resolve({display:'granted'}); }, schedule: function(){ return Promise.resolve({}); }, addListener: function(){} } };
      var LOGKEY = '__nativeLog';
      function rec(k){ try { var a = JSON.parse(sessionStorage.getItem(LOGKEY) || '[]'); a.push(k); sessionStorage.setItem(LOGKEY, JSON.stringify(a)); } catch(e){} }
      window.__rec = rec;
      window.__nativeLog = function(){ try { return JSON.parse(sessionStorage.getItem(LOGKEY) || '[]'); } catch(e) { return []; } };
      window.XZAndroid = {
        floatPerm: function(){ return true; }, floatAsk: function(){ rec('floatAsk'); },
        floatSync: function(j){ rec('floatSync'); }, floatHide: function(){ rec('floatHide'); },
        chatFloat: function(j){ rec('chatFloat'); }, chatFloatHide: function(){ rec('chatFloatHide'); },
        chatFloatBusy: function(){ return false; }, collapsed: function(){ return false; },
        callNotify: function(j){ rec('callNotify'); }, callCancel: function(cid){ rec('callCancel:' + cid); },
        callCancelAll: function(){ rec('callCancelAll'); },
        clearAllUi: function(){ rec('clearAllUi'); },
        notify: function(){ rec('notify'); }, widgetSync: function(){ rec('widgetSync'); },
        canDrawOverlays: function(){ return true; }, inPip: function(){ return false; },
        isForeground: function(){ return !document.hidden; }, isLocked: function(){ return false; },
        setKeepScreenOn: function(){}, keepHealth: function(){ return '{}'; },
        nativePipSupported: function(){ return false; }
      };
    })()`;
    await send('Page.addScriptToEvaluateOnNewDocument', { source: mock });
    await send('Page.navigate', { url: BASE + '?t=' + Date.now() + '#/home' });
    const ready = await until(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList') && typeof XZ.callState === 'function'`, 10000);
    ok('B0 页面就绪（含原生 mock）', ready);
    await until(`(function(){var b=document.querySelector('#boot');if(!b||b.hidden)return true;var s=getComputedStyle(b);return s.pointerEvents==='none'||+s.opacity===0})()`, 6000);

    console.log('\n[B] 运行期 · 清除前静默收口');
    await ev(`(function(){try{sessionStorage.removeItem('__nativeLog')}catch(e){};XZ.callSet({answerProb:100,rejectProb:0,missProb:0,busyProb:0,ringMin:0.2,ringMax:0.3,noAutoHangup:true,voiceGreetProb:0,talkEnable:false});XZ.openCall('voice');return 1})()`);
    ok('B1 开起一通电话并接通', await until(`(function(){var s=XZ.callState();return s&&s.state==='connected'})()`, 6000));
    await ev(`(function(){document.__defineGetter__('hidden',function(){return true});document.dispatchEvent(new Event('visibilitychange'));return 1})()`);
    await sleep(120);
    ok('B2 切后台把通话推到原生浮窗', await ev(`window.__nativeLog().some(function(k){return k==='floatSync'})`));
    const ab = await ev(`XZ.callAbort()`);
    ok('B3 callAbort 返回 true 且会话/通话层/活标记都清掉',
      ab === true && (await ev(`(function(){return XZ.callState()===null && !document.querySelector('.call-ov') && !sessionStorage.getItem('xuzika-call-live') && !localStorage.getItem('xuzika-call-live-seen')})()`)));
    ok('B4 callAbort 没写聊天也没给这通落账（静默）', await ev(`(function(){var ms=XZ.chat('c0').msgs||[];var last=ms[ms.length-1]||{};var cs=XZ.data.calls||[];var r=cs[cs.length-1]||{};return !r.outcome && !(last.text&&/通话/.test(last.text||''))})()`));
    ok('B5 callAbort 通知原生收掉浮窗/来电通知',
      await ev(`(function(){var l=window.__nativeLog();return l.indexOf('floatHide')>=0&&l.indexOf('chatFloatHide')>=0&&l.some(function(k){return k.indexOf('callCancel')===0})})()`));
    ok('B6 静默收口后回到前台/重算不会冒回通话', await ev(`(function(){document.__defineGetter__('hidden',function(){return false});document.dispatchEvent(new Event('visibilitychange'));XZ.callRestoreOrSettle();return XZ.callState()===null})()`));

    console.log('\n[C] 没有会话时原生残留按钮仍有反应');
    await ev(`(function(){try{sessionStorage.removeItem('__nativeLog')}catch(e){};return 1})()`);
    const staleRes = await ev(`XZ.callFloatAction('hangup')`);
    ok('C1 无会话点挂断返回 true（让原生停止重试而不是空转 5 秒）', staleRes === true);
    ok('C2 同时把残留浮窗/来电通知收掉',
      await ev(`(function(){var l=window.__nativeLog();return l.indexOf('floatHide')>=0&&l.indexOf('chatFloatHide')>=0&&l.indexOf('callCancelAll')>=0})()`));
    ok('C3 残留状态不复活通话', await ev(`XZ.callState()===null`));

    console.log('\n[D] 清除全部数据全链路（含 reload 后不残留）');
    await ev(`(function(){
      try{sessionStorage.removeItem('__nativeLog')}catch(e){}
      XZ.data.contacts[0].name='旧头像用户'; XZ.data.contacts[0].avatar='data:image/png;base64,AAAA'; XZ.save();
      XZ.callSet({answerProb:100,rejectProb:0,missProb:0,busyProb:0,ringMin:0.2,ringMax:0.3,noAutoHangup:true,voiceGreetProb:0,talkEnable:false});
      XZ.openCall('voice'); return 1;
    })()`);
    ok('D1 清除前又开起一通电话', await until(`(function(){var s=XZ.callState();return s&&s.state==='connected'})()`, 6000));
    await ev(`(function(){ XZ.confirm = function(){ return Promise.resolve(true); }; XZ.wipeAllData(); return 1; })()`);
    await sleep(900);
    await send('Page.navigate', { url: BASE + '?after=' + Date.now() + '#/home' });
    const ready2 = await until(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList') && typeof XZ.callState === 'function'`, 10000);
    ok('D2 reload 后页面重新就绪', ready2);
    const logD = await ev(`window.__nativeLog()`);
    ok('D3 清除全链路调到了原生收尾 clearAllUi（或老包回落浮窗/通知收口）',
      Array.isArray(logD) && (logD.indexOf('clearAllUi') >= 0 || (logD.indexOf('floatHide') >= 0 && logD.indexOf('chatFloatHide') >= 0 && logD.indexOf('callCancelAll') >= 0)), logD);
    await until(`(function(){var b=document.querySelector('#boot');if(!b||b.hidden)return true;var s=getComputedStyle(b);return s.pointerEvents==='none'||+s.opacity===0})()`, 6000);
    ok('D4 reload 后没有复活旧通话/旧联系人头像',
      await ev(`(function(){try{return XZ.callState()===null && XZ.data.contacts[0].name==='联系人' && !XZ.data.contacts[0].avatar && !document.querySelector('.call-ov') && !sessionStorage.getItem('xuzika-call-live')}catch(e){return false}})()`));
    ok('D5 清完数据后点残留挂断仍有响应',
      (await ev(`XZ.callFloatAction('reject')`)) === true && await ev(`(function(){var l=window.__nativeLog();return l.indexOf('floatHide')>=0&&l.indexOf('chatFloatHide')>=0})()`));
    ok('D6 全程零页面异常', errs.length === 0, errs.slice(0, 4).join(' | '));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n  === ' + pass + ' PASS / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
