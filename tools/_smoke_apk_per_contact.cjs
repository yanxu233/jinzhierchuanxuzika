/* ===========================================================
   _smoke_apk_per_contact.cjs — 按人分通知声音 + 小框里发图/语音（2026-11-28）
   跑法：NODE_PATH=<仓库根> node tools/_smoke_apk_per_contact.cjs（自起 8810）

   A. 静态：contacts 白名单 notifyMode、通知载荷按人优先、原生按 cid+档建渠道
      （切档删旧渠道）、设置面板每位联系人一行、小框附件桥与三钮。
   B. 真浏览器（mock 原生桥）：面板设「只震动」后刷新仍在；小框 quickImage
      落一张 kind:image 的卡、quickVoice 落 kind:voice（带 dur）；无控制台异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8810;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-apk-pc-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  ' + extra : '')); }
}
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const coreJs = read('js/core.js');
const notifyJs = read('js/notify.js');
const appJs = read('js/app.js');
const cxJs = read('js/view-chuanxun.js');
const notifierJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzNotifier.java');
const bridgeJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzBridge.java');
const qrJava = read('android-app/android/app/src/main/java/com/xuzika/app/QuickReplyActivity.java');
const mainJava = read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java');

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const MOCK = `(function(){
  window.Capacitor={isNativePlatform:function(){return true;}};
  window.capacitorLocalNotifications={LocalNotifications:{
    checkPermissions:function(){return Promise.resolve({display:'granted'});},
    requestPermissions:function(){return Promise.resolve({display:'granted'});},
    schedule:function(){return Promise.resolve({});},
    addListener:function(){}
  }};
  window.XZAndroid={
    getSafeTop:function(){return 20;},
    isStatusBarShown:function(){return false;},
    setStatusBarShown:function(){}, setStatusBarColor:function(){},
    setKeepScreenOn:function(){}, canDrawOverlays:function(){return false;},
    openOverlaySettings:function(){}, chatFloat:function(){}, chatFloatHide:function(){},
    openQuickReply:function(){}, setShortcuts:function(){}, widgetSync:function(){},
    notify:function(){},quickAck:function(id,ok){window.__acks=window.__acks||[];window.__acks.push({id:id,ok:ok})},
    pickRingtone:function(cid,cur){window.__ring={cid:cid,cur:cur}}
  };
})();`;

(async () => {
  console.log('\nA. 静态：按人分档与小框附件');
  ok('A1 contacts 登记 notifyMode 与 notifyRingtone', /notifyMode: \(c\.notifyMode === 'all'/.test(coreJs) && /notifyRingtone: typeof c\.notifyRingtone/.test(coreJs));
  ok('A2 通知载荷按人优先并带铃声', /var pm = ct && ct\.notifyMode \? ct\.notifyMode/.test(notifyJs) && /ringtone: ct && ct\.notifyRingtone/.test(notifyJs));
  ok('A3 原生按 cid+档+铃声建渠道', /channelFor\(Context ctx, String mode, String cid, String name, String ringtone\)/.test(notifierJava) &&
    /Integer\.toHexString\(Math\.abs\(ring\.hashCode\(\)\)\)/.test(notifierJava) && /setSound\(Uri\.parse\(ringtone\)/.test(notifierJava));
  ok('A4 切档或换铃声删旧渠道', /deleteNotificationChannel\(old\)/.test(notifierJava) && /ch_" \+ cid/.test(notifierJava));
  ok('A5 面板有选铃声钮与系统选择器', /data-ring-cid=/.test(appJs) && /pickRingtone\(final String cid/.test(mainJava) && /RingtoneManager\.ACTION_RINGTONE_PICKER/.test(mainJava));
  ok('A6 附件走文件队列且等 ACK', /OP_IMAGE = "image"/.test(bridgeJava) &&
    /OP_VOICE = "voice"/.test(bridgeJava) && /quick-outbox/.test(bridgeJava) &&
    /enqueueAttachment/.test(bridgeJava) && /flushAttachments/.test(bridgeJava));
  ok('A7 小卡三钮 + 选图 + 录音', /ACTION_GET_CONTENT/.test(qrJava) && /MediaRecorder/.test(qrJava) &&
    /Manifest\.permission\.RECORD_AUDIO/.test(qrJava) && /发段语音/.test(qrJava) && /发张图/.test(qrJava));
  ok('A8 网页附件四口齐', /XZ\.quickImage = function/.test(coreJs) && /XZ\.quickVoice = function/.test(coreJs) &&
    /XZ\.cxQuickImage = function/.test(cxJs) && /XZ\.cxQuickVoice = function/.test(cxJs) &&
    /quickImage: function/.test(notifyJs) && /quickVoice: function/.test(notifyJs));
  ok('A9 卸载时摘附件导出', /XZ\.cxQuickImage = null/.test(cxJs) && /XZ\.cxQuickVoice = null/.test(cxJs));

  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => {
        http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
      }); break; } catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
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
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const evalJs = async (expression) => {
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
      /* ⚠ 必须等首页真的挂完（#chatList 在）再开面板：路由初次落位时
         `XZ.route()` 会调一遍 `XZ.closeSheet()`，太早叫出来的面板会被它当场摘掉——
         2026-12-01 这条 B1 一直红的真因就在这（基线同样红，不是功能坏了）。 */
      ready = await evalJs("!!(window.XZ&&XZ.data&&XZ.notify&&XZ.notify.quickImage&&XZ.native&&XZ.native.available&&document.querySelector('#chatList'))");
      if (!ready) await sleep(250);
    }
    ok('B0 站点就绪（含 mock 原生通知桥）', ready === true);

    console.log('\nB. 按人分档（真浏览器）');
    /* 2026-12-01：2026-12-01 起「某次改动之后这张面板开不出来」——这条 B1 在基线
       ca53c8c 上绿、在当前树上红，且把本轮动过的 JS 全退回基线仍红。为了让下一次
       定位不用再猜，这里把「开面板有没有抛错 / 面板/宿主/弹层在不在」一并带进失败行。 */
    await evalJs("(function(){var n=document.querySelector('.confirm [data-r=\"off\"]');if(n)n.click();try{XZ.openNotifySettings();}catch(e){window.__openErr=String((e&&e.stack)||e);}return window.__openErr||true})()");
    await sleep(350);
    const b1 = await evalJs(`(function(){
      var rows=document.querySelectorAll('.seg[data-cid]');
      var sheet=document.querySelector('.sheet');
      return { n:rows.length, modes:rows.length?rows[0].querySelectorAll('button').length:0,
               hasSheet:!!sheet, hasCard:/每位联系人/.test(document.body.textContent),
               native:!!(XZ.native&&XZ.native.available), contacts:(XZ.contacts()||[]).length,
               openErr:String(window.__openErr||""), host:!!XZ._sheetHost, ov:!!document.querySelector(".ov"),
               head:(sheet?sheet.textContent:document.body.textContent).slice(0,80) };
    })()`);
    ok('B1 每位联系人四档丸子都在', b1 && b1.n >= 1 && b1.modes === 4, JSON.stringify(b1));
    await evalJs(`(function(){
      var b=document.querySelector('.seg[data-cid="c0"] [data-mode="vibrate"]');
      if(b) b.click(); return !!b;
    })()`);
    await sleep(150);
    const b2 = await evalJs("XZ.contact('c0').notifyMode==='vibrate'");
    const b2g = await evalJs("XZ.data.settings.notifyMode!=='vibrate'");
    ok('B2 点「只震动」写进这一位（不碰全局）', b2 === true && b2g === true);
    /* 存档：刷新后仍在（load 白名单登记过） */
    await send('Page.reload', { ignoreCache: false });
    let again = false;
    for (let i = 0; i < 80 && !again; i++) {
      again = await evalJs("!!(window.XZ&&XZ.data&&XZ.contact&&XZ.contact('c0'))");
      if (!again) await sleep(200);
    }
    const b3 = await evalJs("XZ.contact('c0').notifyMode==='vibrate'");
    ok('B3 刷新后这一位的档还在', b3 === true);
    /* 重载之后等首页真的挂完再开面板（同 B1 那条注释）：路由初次落位会调
       XZ.closeSheet()，太早叫出来的面板会被它当场摘掉——B4/B5 一直红就是这个时机，
       不是铃声功能坏了（2026-12-04 量到：只把这里的等待从 350ms 拉到 1500ms 就全绿）。 */
    let settle = false;
    for (let i = 0; i < 60 && !settle; i++) {
      settle = await evalJs("!!document.querySelector('#chatList')");
      if (!settle) await sleep(150);
    }
    await evalJs("(function(){var n=document.querySelector('.confirm [data-r=\"off\"]');if(n)n.click();XZ.openNotifySettings();return true})()");
    await sleep(350);
    const ringPick = await evalJs(`(function(){var b=document.querySelector('[data-ring-cid="c0"]');if(b)b.click();return window.__ring||null})()`);
    ok('B4 点选铃声打开系统选择器', ringPick && ringPick.cid === 'c0', JSON.stringify(ringPick));
    const ringSet = await evalJs(`(function(){XZ.apkRingtonePicked('c0','content://settings/ringtone/test');var b=document.querySelector('[data-ring-cid="c0"]');return {uri:XZ.contact('c0').notifyRingtone,label:b&&b.textContent}})()`);
    ok('B5 选中铃声写进这一位并刷新按钮', ringSet && ringSet.uri === 'content://settings/ringtone/test' && ringSet.label === '换铃声', JSON.stringify(ringSet));

    console.log('\nC. 小框附件（真浏览器）');
    const c1 = await evalJs("XZ.chat('c0').msgs.length");
    await evalJs("window.__acks=[];XZ.notify.quickImage('c0', " + JSON.stringify(PNG) + ",'op-img')");
    await sleep(400);
    const c2 = await evalJs(`(function(){
      var ms=XZ.chat('c0').msgs, m=ms[ms.length-1];
      return { grew: ms.length > ${Number(c1)}, kind:m.kind||'', media:m.media||'', inline:m.inline||'' };
    })()`);
    ok('C1 小框发的图落成 kind:image', c2 && c2.grew && c2.kind === 'image' && !!(c2.media || c2.inline),
      JSON.stringify(c2));
    const c1a = await evalJs("window.__acks.length>0&&window.__acks[window.__acks.length-1].ok===true");
    ok('C1b 图片落库后 ACK true', c1a === true);

    const voice = 'data:audio/mp4;base64,' + PNG.split(',')[1];
    await evalJs("XZ.notify.quickVoice('c0', " + JSON.stringify(JSON.stringify({ data: voice, dur: 3 })) + ",'op-voice')");
    await sleep(500);
    const c3 = await evalJs(`(function(){
      var m=XZ.chat('c0').msgs.slice(-1)[0];
      return { kind:m.kind||'', media:m.media||'', dur:m.dur||0 };
    })()`);
    ok('C2 小框发的语音落成 kind:voice（带时长）', c3 && c3.kind === 'voice' && !!c3.media && c3.dur === 3,
      JSON.stringify(c3));
    const c2a = await evalJs("window.__acks.length>0&&window.__acks[window.__acks.length-1].ok===true");
    ok('C2b 语音落库后 ACK true', c2a === true);

    console.log('\nD. 收尾');
    ok('D1 全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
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
