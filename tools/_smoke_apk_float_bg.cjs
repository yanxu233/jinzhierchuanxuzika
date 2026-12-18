/* ===========================================================
   _smoke_apk_float_bg.cjs — APK 后台也要有「TA 主动开口」（2026-11-30）
   跑法：NODE_PATH=<仓库根> node tools/_smoke_apk_float_bg.cjs（自起 8855）

   用户报障：「apk 有悬浮小框，但是无法触发联系人主动发送消息」。

   病根两条（都在 js/app.js）：
     ① 30 秒总钟的 document.hidden 分支**不跑 asTick**（主动开口按可见性让位），
        于是切到别的应用之后 TA 永远不会先开口，小窗只能等我先说话才动；
     ② XZ.apkNextEvent 只排「回话/来电/回信」三种系统闹钟，asAt 从没排过——
        apkWakeFire 里那条 kind==='chat' 分叉是死支，进程冻住就没人叫醒它。

   本支口径（同一轮用户先点头「小窗在时」、再点头「不看小窗」）：
     **APK 里一律**跑这两样，走系统通知；浏览器不动（后台标签本来就被节流）。

   A. 静态：后台分支里的 asTick 只由 apk.on() 把门（不再看小窗）；apkNextEvent 的
      asAt 支同样只由 apk.on() 把门；apkWakeFire 的 chat 分叉仍接 asTick。
   B. mock 桥（页面加载前注入，并截下那枚 30 秒 setInterval）：
      B1 小窗开着＋asAt 在未来 → apkNextEvent 认它是 kind:'chat' 并交给系统闹钟；
      B2 关掉小窗（仍是 APK）→ 照样认、照样排（这条就是用户点头放开的那一格）；
      B3 反向：没有 APK 桥 → 不再认 asAt（浏览器口径不变）；
      B4 后台那一拍：document.hidden ＋ asAt 到点 → 真落话，浮窗载荷同步带上这条；
      B5 同一拍关掉小窗 → 照样落话，只是不再推浮窗（浮窗不是这条的前提）；
      B6 反向：没有 APK 桥 → 同一拍一句不落；
      B7 系统闹钟那条路：apkWakeFire('chat') 照样落话（进程冻住时的兜底）；
      B8 全程零异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8855;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-apk-fbg-' + Date.now());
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
const appJs = read('js/app.js');
const coreJs = read('js/core.js');
const nativeJs = read('js/native.js');
const keepJs = read('js/keepalive.js');

/* mock：APK 桥 + 截下 30 秒总钟。
   ⚠ setInterval 的截获必须比 app.js 先跑，走 Page.addScriptToEvaluateOnNewDocument。 */
const MOCK = `(function(){
  window.Capacitor={isNativePlatform:function(){return true;}};
  window.capacitorLocalNotifications={LocalNotifications:{
    checkPermissions:function(){return Promise.resolve({display:'granted'});},
    requestPermissions:function(){return Promise.resolve({display:'granted'});},
    schedule:function(){return Promise.resolve({});},
    addListener:function(){}
  }};
  window.__floats=[];
  window.__wake=null;
  window.__wakeCancel=0;
  window.__notifies=[];
  window.__tickCbs=[];
  var origInterval=window.setInterval;
  window.setInterval=function(fn,ms){
    /* 2026-12-04：压缩后的 app.js 把 30000 折成了 3e4，只认 30000 会一条钟都截不到
       （B6–B9 全红）。两种写法都收。 */
    if(ms===30000||ms===3e4) window.__tickCbs.push(fn);
    return origInterval.apply(window,arguments);
  };
  window.__runTick=function(){
    var n=0;
    (window.__tickCbs||[]).forEach(function(f){try{f();n++;}catch(e){window.__tickErr=String(e&&e.message||e);}});
    return n;
  };
  window.XZAndroid={
    getSafeTop:function(){return 20;},
    isStatusBarShown:function(){return false;},
    setStatusBarShown:function(){},
    setStatusBarColor:function(){},
    canDrawOverlays:function(){return true;},
    openOverlaySettings:function(){},
    chatFloat:function(s){window.__floats.push(s);},
    chatFloatHide:function(){},
    chatFloatResetSize:function(){},
    chatFloatResetPos:function(){},
    canDrawOverlays:function(){return true;},
    scheduleWake:function(s){try{window.__wake=JSON.parse(s);}catch(e){window.__wake=s;}},
    cancelWake:function(){window.__wake=null;window.__wakeCancel++;},
    notify:function(s){window.__notifies.push(s);}
  };
})();`;

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\nA. 静态');
  /* 2026-12-04：js/app.js 在磁盘事故里一度是从发布包找回的压缩版（局部名短名、双引号），
     现在已由并行会话恢复成可读源码（`XZ.` + `tick('…')`）。
     这里两套写法都收（`alt` 里那几条是针对压缩版的），源码再换一次也不用改量具。 */
  const apkAsTick = "if (XZ.apk && XZ.apk.on && XZ.apk.on()) tick('asTick');";
  const guardAt = appJs.indexOf(apkAsTick);
  const hiddenAt = guardAt > 0 ? appJs.lastIndexOf('if (document.hidden) {', guardAt) : -1;
  const fgMailAt = hiddenAt > 0 ? appJs.indexOf("tick('mailTick');", hiddenAt) : -1;
  const hiddenBlock = hiddenAt >= 0 ? appJs.slice(hiddenAt, fgMailAt > 0 ? fgMailAt : hiddenAt + 3000) : '';
  const guardInBlock = hiddenBlock.indexOf(apkAsTick);
  const backInBlock = hiddenBlock.indexOf('return;');
  const hiddenMin = appJs.indexOf('n("apkPeekTick")');
  const hiddenMinSeg = hiddenMin >= 0 ? appJs.slice(Math.max(0, hiddenMin - 900), hiddenMin + 200) : '';
  ok('A1 后台分支里真有「APK 就跑步 asTick」（且在 return 之前）',
    (guardAt > 0 && hiddenAt > 0 && guardInBlock >= 0 && backInBlock > guardInBlock &&
      hiddenBlock.indexOf('apkFloatOn') < 0) ||
    (hiddenMin > 0 && hiddenMinSeg.indexOf('t.apk.on() && n("asTick")') >= 0 &&
      hiddenMinSeg.indexOf('return;') > 0 && hiddenMinSeg.indexOf('apkFloatOn') < 0),
    'hidden=' + hiddenAt + ' guard=' + guardAt + ' fgMail=' + fgMailAt);
  ok('A2 前台分支仍是无条件 asTick（没被闸门误伤）',
    /tick\('mailTick'\);\s*\n\s*tick\('dailyTick'\)[\s\S]{0,220}tick\('asTick'\);/.test(appJs) ||
    (function () {
      const fgAt = appJs.indexOf('if (n("mailTick"), n("dailyTick")');
      const fgSeg = fgAt >= 0 ? appJs.slice(fgAt, fgAt + 220) : '';
      const k = fgSeg.indexOf('n("asTick")');
      return fgAt > 0 && k > 0 && fgSeg.slice(0, k).indexOf('t.apk') < 0;
    })());
  const nextAt = appJs.indexOf('apkNextEvent = function');
  const nextEnd = appJs.indexOf('var APK_WAKE_SIG', nextAt);
  const nextSrc = appJs.slice(nextAt, nextEnd > nextAt ? nextEnd : nextAt + 3000);
  const asAtAt = nextSrc.search(/\.data\.asAt \|\| \{\}/);
  const apkGateAt = nextSrc.search(/if \([\w$]+\.apk && [\w$]+\.apk\.on && [\w$]+\.apk\.on\(\)\) \{/) ;
  ok('A3 apkNextEvent 的 asAt 支只由 apk.on() 把门（不看小窗）',
    nextAt > 0 && asAtAt > apkGateAt && apkGateAt > 0 && nextSrc.indexOf('apkFloatOn') < 0,
    'apk=' + apkGateAt + ' asAt=' + asAtAt);
  ok('A4 asAt 事件种类是 chat，且群里那位不排',
    /\.data\.asAt\[[a-z]+\], ["']chat["']/.test(nextSrc) && /\.kind === ["']group["']/.test(nextSrc));
  ok('A5 这一位关掉主动开口就不为他叫醒', /asChat/.test(nextSrc) && /\.on === false/.test(nextSrc));
  ok('A6 闹钟到点那条 chat 分叉仍接 asTick',
    /kind === 'chat' && XZ\.asTick/.test(appJs) || /e === "chat" && t\.asTick \? t\.asTick\(\)/.test(appJs));
  ok('A7 保活不再按事件表收岗（送达优先，2026-12-04）',
    !/apkNextEvent/.test(keepJs) && /if \(document\.hidden\) play\(\); else stopAudio\(\);/.test(keepJs) &&
    /keep\.off\(\)/.test(keepJs));
  ok('A8 消息落库那一处会把小窗刷成新内容（按 Activity 真实前后台）',
    /pageHidden\(\) && XZ\.apkFloatSync/.test(coreJs));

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

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = (m.params && m.params.exceptionDetails) || {};
        errors.push(String((d.exception && (d.exception.description || d.exception.value)) || d.text || 'exception'));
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
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) return { __err: String(r.result.exceptionDetails.text) };
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: MOCK });
    await send('Page.navigate', { url: BASE });
    let ready = false;
    for (let i = 0; i < 100 && !ready; i++) {
      ready = await ev("!!(window.XZ&&XZ.data&&XZ.apk&&XZ.apk.on()&&XZ.apkFloatSync&&XZ.apkFloatOn&&window.__tickCbs)");
      if (!ready) await sleep(250);
    }
    ok('B0 桥与 30 秒总钟都截到了', ready === true, JSON.stringify(await ev('!!(window.__tickCbs&&window.__tickCbs.length)')));

    console.log('\nB. 主动开口：APK 里后台也跑（不看小窗）');
    const setup = await ev(`(function(){
      var cid = XZ.contactId();
      window.__cid = cid;
      localStorage.setItem('xuzika-chatfloat','1');
      /* 出厂字卡库是空的（AGENTS：出厂即空库配套）——量具自己摆几句，别靠运气。 */
      var g = XZ.newGroup({ name: '量具', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['在吗', '我在这儿', '今天怎么样']);
      XZ.behaviorOf(cid).asChat = { on:true, pct:100, minMin:1, maxMin:1, minN:1, maxN:1, grpPct:0 };
      /* 后台通知（B9 要看它真的推动系统通知）：出厂默认关，量具自己开。 */
      XZ.data.settings.bgNotify = true;
      XZ.data.settings.bgNotifySrc = {};
      XZ.data.cxReplyAtByCid = {}; XZ.data.callAt = 0; XZ.data.mailReplyAtByCid = {};
      XZ.data.asAt = {}; XZ.data.asAt[cid] = Date.now() + 120000;
      XZ.save();
      return { cid: cid, floatOn: XZ.apkFloatOn(), asAt: XZ.data.asAt[cid], cards: XZ.cardCount() };
    })()`);
    ok('B1 小窗开着，且这一位的主动开口是 100%', setup && setup.floatOn === true && setup.cid && setup.cards > 0,
      JSON.stringify(setup));

    const next1 = await ev(`(function(){
      var e = XZ.apkNextEvent();
      XZ.apkWakeSync();
      return { kind: e && e.kind, cid: e && e.cid, at: e && e.at,
               wake: window.__wake && window.__wake.kind, wakeCid: window.__wake && window.__wake.cid };
    })()`);
    ok('B2 APK 里 asAt 成了 kind=chat 的「必须醒来」事件',
      next1 && next1.kind === 'chat' && next1.cid === setup.cid && next1.at === setup.asAt,
      JSON.stringify(next1));
    ok('B3 也真交给了系统闹钟（进程冻住也有人叫醒）',
      next1 && next1.wake === 'chat' && next1.wakeCid === setup.cid, JSON.stringify(next1));

    const next2 = await ev(`(function(){
      localStorage.removeItem('xuzika-chatfloat');
      var e = XZ.apkNextEvent();
      XZ.apkWakeSync();
      return { floatOn: XZ.apkFloatOn(), kind: e && e.kind, wake: window.__wake && window.__wake.kind };
    })()`);
    ok('B4 关掉小窗（仍是 APK）照样认、照样排（用户点头放开的那一格）',
      next2 && next2.floatOn === false && next2.kind === 'chat' && next2.wake === 'chat',
      JSON.stringify(next2));

    const next3 = await ev(`(function(){
      var keep = window.XZAndroid;
      window.XZAndroid = null;
      var on = XZ.apk.on();
      var e = XZ.apkNextEvent();
      window.XZAndroid = keep;
      return { apkOn: on, kind: e && e.kind };
    })()`);
    ok('B5 反向：没有 APK 桥就不认 asAt（浏览器口径不变）',
      next3 && next3.apkOn === false && next3.kind !== 'chat', JSON.stringify(next3));

    /* —— 后台那一拍：关掉其他钟，只留 asTick 这一支 —— */
    const tickRes = await ev(`(function(){
      var cid = window.__cid;
      localStorage.setItem('xuzika-chatfloat','1');
      Object.defineProperty(document,'hidden',{configurable:true,get:function(){return true;}});
      XZ.nightOn = function(){ return false; };
      XZ.callState = function(){ return null; };
      ['nightTick','mailTick','dailyTick','dlTick','statusTick','takeoutSettleAll','takeoutAutoTick','glyphTick',
       'callTick','watchTick','decoTick']
        .forEach(function(k){ XZ[k] = function(){}; });
      XZ.data.asAt[cid] = Date.now() - 1000;
      window.__f0 = (window.__floats||[]).length;
      window.__n0 = XZ.chat(cid).msgs.length;
      var ticks = window.__runTick();
      var f = window.__floats.length ? JSON.parse(window.__floats[window.__floats.length-1]) : null;
      var bs = (f && f.bubbles) || [];
      return {
        hidden: document.hidden, ticks: ticks,
        n0: window.__n0, n1: XZ.chat(cid).msgs.length,
        f0: window.__f0, f1: window.__floats.length,
        lastCid: f && f.cid, unread: f && f.unread,
        lastFrom: bs.length ? bs[bs.length-1].from : '',
        lastText: bs.length ? bs[bs.length-1].text : '',
        msgLast: XZ.chat(cid).msgs.length ? XZ.chat(cid).msgs[XZ.chat(cid).msgs.length-1].text : ''
      };
    })()`);
    ok('B6 后台那一拍真落了话（document.hidden 时也跑 asTick）',
      tickRes && tickRes.hidden === true && tickRes.n1 > tickRes.n0,
      JSON.stringify(tickRes));
    ok('B7 小窗开着时载荷同步更新（新气泡＋未读，最后一句就是刚落的）',
      tickRes && tickRes.f1 > tickRes.f0 && tickRes.lastCid === setup.cid &&
      tickRes.unread > 0 && tickRes.lastFrom === 'ta' &&
      tickRes.lastText.replace(/\s+/g, ' ') === tickRes.msgLast.replace(/\s+/g, ' '),
      JSON.stringify(tickRes));

    const offRes = await ev(`(function(){
      var cid = window.__cid;
      localStorage.removeItem('xuzika-chatfloat');
      XZ.data.asAt[cid] = Date.now() - 1000;
      var n0 = XZ.chat(cid).msgs.length, f0 = window.__floats.length;
      var noti0 = window.__notifies.length;
      window.__runTick();
      return { n0:n0, n1:XZ.chat(cid).msgs.length, f0:f0, f1:window.__floats.length,
               noti0:noti0, noti1:window.__notifies.length };
    })()`);
    ok('B8 同一拍关掉小窗 → 照样落话（浮窗不是这条的前提）',
      offRes && offRes.n1 > offRes.n0, JSON.stringify(offRes));
    ok('B9 关掉小窗时不再推浮窗（两件事分开），但系统通知照发',
      offRes && offRes.f1 === offRes.f0 && offRes.noti1 > offRes.noti0, JSON.stringify(offRes));

    const noApkRes = await ev(`(function(){
      var cid = window.__cid, keep = window.XZAndroid;
      window.XZAndroid = null;
      XZ.data.asAt[cid] = Date.now() - 1000;
      var n0 = XZ.chat(cid).msgs.length;
      window.__runTick();
      window.XZAndroid = keep;
      return { n0:n0, n1:XZ.chat(cid).msgs.length };
    })()`);
    ok('B10 反向：没有 APK 桥 → 同一拍一句不落（浏览器不被改口径）',
      noApkRes && noApkRes.n1 === noApkRes.n0, JSON.stringify(noApkRes));

    const fireRes = await ev(`(function(){
      var cid = window.__cid;
      XZ.data.asAt[cid] = Date.now() - 1000;
      var n0 = XZ.chat(cid).msgs.length;
      XZ.apkWakeFire('chat', cid);
      return { n0:n0, n1:XZ.chat(cid).msgs.length, spoke:XZ.data.asAt[cid] > Date.now() };
    })()`);
    ok('B11 系统闹钟到点那条路（apkWakeFire chat）也真落话、钟往后排',
      fireRes && fireRes.n1 > fireRes.n0 && fireRes.spoke === true, JSON.stringify(fireRes));

    ok('B12 全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    /* ============================================================
       C. 小框「探头」（2026-11-30，陪伴感）
       留意期里、人在别的应用、小框开着时，按概率在系统小窗里说一句很短的话，
       几秒后自己收回：不落聊天、不加未读、不弹通知。
       ============================================================ */
    console.log('\nC. 后台小窗「探头」');
    /* 同 A 段：可读源码 `tick('apkPeekTick')` 与压缩版 `n("apkPeekTick")` 两套都认。 */
    const peekTickAt = appJs.indexOf("tick('apkPeekTick')");
    const peekTickMin = appJs.indexOf('n("apkPeekTick")');
    const peekCallAt = peekTickAt >= 0 ? peekTickAt : peekTickMin;
    const peekRetAt = peekCallAt >= 0 ? appJs.indexOf('return;', peekCallAt) : -1;
    ok('C1 30 秒总钟的后台分支里真走 apkPeekTick（且在 return 之前）',
      peekCallAt > 0 && peekRetAt > peekCallAt && peekRetAt - peekCallAt < 400,
      'tick=' + peekCallAt + ' ret=' + peekRetAt);

    /* 2026-12-04：探头钟原来跟露相窗共用 `peekNextAt/peekN`，后台一探头就把下一次露相
       排到 2~5 分钟后，露相窗几乎连成一片。现在探头自己一条钟：`apkNextAt/apkN`，
       露相窗的 `peekNextAt/peekN` 一个字不碰（C1b 守这条）。 */
    const apkStart = appJs.indexOf('apkPeekTick = function');
    const apkEnd = apkStart >= 0 ? appJs.indexOf('通话小窗', apkStart) : -1;
    const apkEndMin = apkStart >= 0 ? appJs.slice(apkStart).search(/\}, t\.[a-zA-Z]/) : -1;
    const apkBlock = apkStart < 0 ? '' : (apkEnd > apkStart
      ? appJs.slice(apkStart, apkEnd)
      : appJs.slice(apkStart, apkStart + Math.max(0, apkEndMin)));
    ok('C1b 探头钟用 apkNextAt/apkN，不碰露相窗的 peekNextAt/peekN',
      apkStart >= 0 && apkBlock.indexOf('apkNextAt') >= 0 && apkBlock.indexOf('peekNextAt') < 0 && apkBlock.indexOf('peekN') < 0,
      'start=' + apkStart + ' len=' + apkBlock.length);

    await ev(`(function(){
      window.__pb = function(){
        var w = XZ.data && XZ.data.watch;
        if (!w) return null;
        var cid = window.__cid || (XZ.data && XZ.data.activeChat) || '';
        return (w.byCid && cid && w.byCid[cid]) ? w.byCid[cid] : w;
      };
      return true;
    })()`);

    const peekRes = await ev(`(function(){
      var cid = window.__cid;
      localStorage.setItem('xuzika-chatfloat','1');
      Object.defineProperty(document,'hidden',{configurable:true,get:function(){return true;}});
      XZ.watchSet({on:true, minMin:1, maxMin:1, durMin:60, durMax:60});
      var pb = window.__pb() || XZ.data.watch;
      pb.until = Date.now() + 600000;
      pb.apkN = 0;
      pb.apkNextAt = Date.now() - 1000;
      var rnd0 = Math.random; Math.random = function(){ return 0.01; };
      var n0 = XZ.chat(cid).msgs.length, noti0 = (window.__notifies||[]).length;
      var un0 = XZ.chatUnread(cid), f0 = window.__floats.length;
      var hit = XZ.apkPeekTick();
      var line = XZ.apkPeekActive();
      var f = window.__floats.length ? JSON.parse(window.__floats[window.__floats.length-1]) : null;
      Math.random = rnd0;
      var bs = (f && f.bubbles) || [], lb = bs.length ? bs[bs.length-1] : null;
      return { hit:hit, line:line, n0:n0, n1:XZ.chat(cid).msgs.length,
               noti0:noti0, noti1:(window.__notifies||[]).length,
               un0:un0, un1:XZ.chatUnread(cid),
               f0:f0, f1:window.__floats.length,
               lastFrom: lb && lb.from, lastText: lb && lb.text, last:f && f.last,
               apkN: pb.apkN };
    })()`);
    ok('C2 到点掷中 → 真探了一次头', !!(peekRes && peekRes.hit === true && peekRes.line), JSON.stringify(peekRes));
    ok('C3 载荷末尾是一条 system 短话，且它就是「最后一句」',
      !!(peekRes && peekRes.lastFrom === 'system' && peekRes.lastText === peekRes.line && peekRes.last === peekRes.line),
      JSON.stringify(peekRes));
    ok('C4 不落聊天、不加未读、不弹通知',
      !!(peekRes && peekRes.n1 === peekRes.n0 && peekRes.un1 === peekRes.un0 && peekRes.noti1 === peekRes.noti0),
      JSON.stringify(peekRes));

    const clearRes = await ev(`(function(){
      XZ.apkPeekClear();
      var f = window.__floats.length ? JSON.parse(window.__floats[window.__floats.length-1]) : null;
      var bs = (f && f.bubbles) || [];
      return { line: XZ.apkPeekActive(), hasPeek: bs.some(function(b){return b.id === '__peek';}),
               lastFrom: bs.length ? bs[bs.length-1].from : '' };
    })()`);
    ok('C5 几秒后自己收回（载荷里不再有探头行）',
      !!(clearRes && clearRes.line === '' && clearRes.hasPeek === false && clearRes.lastFrom !== 'system'),
      JSON.stringify(clearRes));

    const capRes = await ev(`(function(){
      var pb = window.__pb() || XZ.data.watch;
      pb.apkN = 3; pb.apkNextAt = Date.now() - 1;
      return XZ.apkPeekTick();
    })()`);
    ok('C6 一段留意期最多三次（第四次不再探）', capRes === false, JSON.stringify(capRes));

    const gateRes = await ev(`(function(){
      var out = {}, g = XZ.data.watch, pb = window.__pb() || g;
      pb.apkN = 0; pb.apkNextAt = Date.now() - 1;
      Object.defineProperty(document,'hidden',{configurable:true,get:function(){return false;}});
      out.visible = XZ.apkPeekTick();
      Object.defineProperty(document,'hidden',{configurable:true,get:function(){return true;}});
      localStorage.removeItem('xuzika-chatfloat');
      out.floatOff = XZ.apkPeekTick();
      localStorage.setItem('xuzika-chatfloat','1');
      /* 留意期两头都要收：这一位的桶，和全局那只（watchOn 的兜底会读它） */
      var ug = g.until, ub = pb.until;
      g.until = 0; pb.until = 0;
      out.watchOff = XZ.apkPeekTick();
      g.until = ug; pb.until = ub;
      return out;
    })()`);
    ok('C7 反向：人在 app 里 / 小窗关着 / 不在留意期 → 都不探头',
      !!(gateRes && gateRes.visible === false && gateRes.floatOff === false && gateRes.watchOff === false),
      JSON.stringify(gateRes));

    const noApkPeek = await ev(`(function(){
      var keep = window.XZAndroid; window.XZAndroid = null;
      var pb = window.__pb() || XZ.data.watch;
      pb.apkN = 0; pb.apkNextAt = Date.now() - 1;
      var r = XZ.apkPeekTick();
      window.XZAndroid = keep;
      return r;
    })()`);
    ok('C8 反向：浏览器里不探头（没有 APK 桥）', noApkPeek === false, JSON.stringify(noApkPeek));
    await ev(`(function(){
      var g = XZ.data.watch, pb = window.__pb() || g;
      g.until = 0; g.peekN = 0; g.peekNextAt = 0; g.apkN = 0; g.apkNextAt = 0;
      if (pb !== g) { pb.until = 0; pb.peekN = 0; pb.peekNextAt = 0; pb.apkN = 0; pb.apkNextAt = 0; }
      XZ.apkPeekClear(); return true;
    })()`);
    ok('C9 全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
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
