/* ===========================================================
   _smoke_call_float_style.cjs — 通话小框三副外貌（2026-11-30 v197）
   跑法：node tools/_smoke_call_float_style.cjs（自起 8769，CDP 需 Chrome）

   量四层：
     A. 原生 XzFloatView.java 静态——style 折档 / 收放态 / 点空白翻面 / 来电强制摊开；
     B. 真值本机档：默认 deco、三档白名单往返、follow 现读这一通 chatMode；
     C. 桥载荷：切后台 floatSync 的 style 与网页折出来的同一值；
     D. 网页 .call-mini 真点：deco 收起→点一下浮出按钮→再点收回→点「展开」回全屏、
        bubble 收起时名字让位、classic 按钮常显、挂断仍走原判定；
     E. 设置页 #cflStyle 三枚真点落账。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = 'http://127.0.0.1:8769/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-callstyle-' + Date.now());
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
  const nativeJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzFloatView.java');
  const appJs = read('js/app.js');
  const cxJs = read('js/view-chuanxun.js');
  const css = read('css/muse-views.css');

  console.log('  -- A. 原生静态 --');
  ok('A1 原生读 style 并收编三档', /optString\("style"/.test(nativeJava) &&
    /"deco"\.equals\(nextStyle\)/.test(nativeJava) && /"bubble"\.equals\(nextStyle\)/.test(nativeJava));
  ok('A2 收放态不拆 View、点空白翻面', /paintFold\(\)/.test(nativeJava) &&
    /actsBox\.setVisibility/.test(nativeJava) && /__reveal__/.test(nativeJava) && /__fold__/.test(nativeJava));
  ok('A3 来电强制摊开（接听/拒绝不被藏）', /!"incoming"\.equals\(state\)/.test(nativeJava));
  /* app.js 2026-12-04 从 0.3.442 包里恢复过一次：XZ 在文件里是短名别名，
     别钉死 `XZ.` 前缀（认得属性名就够）。 */
  ok('A4 网页把折好的 style 交给桥', /style: \(XZ\.callFloatVisual/.test(cxJs) &&
    /[A-Za-z_$][\w$]*\.callFloatVisual = function/.test(appJs) && /callFloatSetStyle = function/.test(appJs));
  ok('A5 CSS 三档齐（含收起名让位与设置样张）', /call-mini--bubble\.is-folded \.cm-name\{display:none\}/.test(css) &&
    /xf-callmock--deco \.xf-cbtns/.test(css) && /#cflStyle/.test(appJs));
  /* v533（2026-12-26）：长昵称在小卡里折两行读全——网页 .cm-name 与原生 nameText 同修 */
  ok('A6 长昵称两行显示（网页＋原生）', /v535 · 通话小卡长昵称/.test(css) &&
    /\.call-mini \.cm-name\{\s*max-width:min\(46vw,150px\);[\s\S]*?-webkit-line-clamp:2;/.test(css) &&
    /nameText\.setMaxWidth\(dp\(120\)\)/.test(nativeJava) && /nameText\.setMaxLines\(2\)/.test(nativeJava) &&
    !/nameText\.setSingleLine\(true\)/.test(nativeJava));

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
  await new Promise(r => server.listen(8769, '127.0.0.1', r));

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
    /* 真时钟过 23 点会弹夜间免打扰问询（.confirm）盖住后续真点击，先按「先不用」收掉。 */
    const dismissConfirm = async () => {
      /* 2026-12-04：「找到更早的自动备份」那张确认（并行会话加的）会在这条
         用例里冒出来；它的两颗钮是「再 想 想 / 查看备份」，旧逻辑取最后一颗
         ＝查看备份，会把悬浮小窗面板顶掉（n 3→0）。这里优先点「再 想 想」。 */
      await ev(`(function(){for(var i=0;i<8;i++){var c=document.querySelector('.confirm');if(!c)break;var bs=[].slice.call(c.querySelectorAll('button'));var b=bs.filter(function(x){return /再\\s*想\\s*想|先不用|别再问我|不用了|稍后|取消/.test(x.textContent);})[0]||bs[0];if(!b)break;b.click();}return 1;})()`);
    };
    const tap = async (sel, dx) => {
      await dismissConfirm();
      /* 悬浮小窗面板 2026-12-04 多了「通话时只浮一个窗」那段说明，通话卡的按钮
         可能被推到首屏外；真点前先把它滚进视野，否则鼠标坐标落在视口外。 */
      const pt = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;try{e.scrollIntoView({block:'center'});}catch(_){}var r=e.getBoundingClientRect();return {x:r.left+r.width*${dx || 0.5},y:r.top+r.height/2}})()`);
      if (!pt) return false;
      for (const t of ['mousePressed', 'mouseReleased']) {
        await send('Input.dispatchMouseEvent', { type: t, x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      }
      return true;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.Capacitor={isNativePlatform:function(){return true},isNative:true};
      window.capacitorLocalNotifications={LocalNotifications:{checkPermissions:function(){return Promise.resolve({display:'granted'})},requestPermissions:function(){return Promise.resolve({display:'granted'})},schedule:function(){return Promise.resolve({})},addListener:function(){}}};
      window.__fs=[];window.XZAndroid={floatPerm:function(){return 1},floatAsk:function(){},floatSync:function(j){window.__fs.push(j)},floatHide:function(){},notify:function(){},callNotify:function(){},callCancel:function(){}};`
    });
    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) { if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break; await sleep(150); }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break; await sleep(250);
      }
    };
    await nav();
    /* 开屏公告卡（v237 起不点不关）会盖住屏幕下半——小卡真点全打在它身上。
       轮询等它出现再点「确认进入」，并等退场动画走完。 */
    for (let i = 0; i < 14; i++) {
      const st = await ev(`(function(){var o=document.querySelector('.hello-ok'); if(o){o.click(); return 'ok';} return document.querySelector('.hello')?'wait':'none';})()`);
      if (st === 'ok') break;
      await sleep(200);
    }
    await sleep(500);
    await ev(`localStorage.clear()`);
    await nav();
    for (let i = 0; i < 14; i++) {
      const st = await ev(`(function(){var o=document.querySelector('.hello-ok'); if(o){o.click(); return 'ok';} return document.querySelector('.hello')?'wait':'none';})()`);
      if (st === 'ok') break;
      await sleep(200);
    }
    await sleep(500);

    console.log('  -- B. 真值三档 --');
    ok('B1 出厂＝deco', await ev(`XZ.callFloatStyle()==='deco'`));
    ok('B2 三档白名单往返', await ev(`(function(){XZ.callFloatSetStyle('bubble');var a=XZ.callFloatStyle();XZ.callFloatSetStyle('follow');var b=XZ.callFloatStyle();XZ.callFloatSetStyle('乱写');var c=XZ.callFloatStyle();return a==='bubble'&&b==='follow'&&c==='deco'})()`));
    ok('B3 follow 现读这一通的 chatMode', await ev(`(function(){XZ.callFloatSetStyle('follow');XZ.callSet({chatMode:'decor'});var a=XZ.callFloatVisual('c0');XZ.callSet({chatMode:'boost'});var b=XZ.callFloatVisual('c0');return a==='deco'&&b==='classic'})()`));
    ok('B4 固定档不被 chatMode 带跑', await ev(`(function(){XZ.callFloatSetStyle('bubble');XZ.callSet({chatMode:'boost'});return XZ.callFloatVisual('c0')==='bubble'})()`));

    console.log('  -- C. 设置页三枚 --');
    await ev(`(function(){XZ.go('home');XZ.openCallFloatPanel();return 1})()`);
    ok('C1 设置页三枚齐', await ev(`(function(){var b=document.querySelectorAll('#cflStyle button[data-cfl-style]');return b.length===3})()`));
    await tap('#cflStyle button[data-cfl-style="bubble"]');
    ok('C2 真点落账 bubble', await ev(`XZ.callFloatStyle()==='bubble' && !!document.querySelector('.xf-callmock--bubble')`));
    await tap('#cflStyle button[data-cfl-style="deco"]');
    ok('C3 真点落账 deco', await ev(`XZ.callFloatStyle()==='deco'`), await ev(`XZ.callFloatStyle()`));
    await ev(`(function(){var s=document.querySelector('.sheet');if(s)XZ.sheetClose&&XZ.sheetClose();return 1})()`);

    async function freshCall(style, chatMode) {
      await ev(`(function(){var s=XZ.callState();if(s)XZ.callFloatAction('hangup');return 1})()`);
      await until(`!XZ.callState()`, 4000);
      await until(`!document.querySelector('.call-ov')`, 4000);
      await ev(`(function(){XZ.callFloatSetStyle(${JSON.stringify(style)});XZ.callSet({answerProb:100,rejectProb:0,missProb:0,busyProb:0,ringMin:0.3,ringMax:0.4,noAutoHangup:true,voiceGreetProb:0,talkEnable:false,chatMode:${JSON.stringify(chatMode || 'boost')}});return 1})()`);
      await ev(`XZ.openCall('voice')`);
      await until(`(function(){var s=XZ.callState();return s&&s.state==='connected'})()`, 6000);
      await ev(`(function(){var b=document.querySelector('.call-ov [data-act="min"]');if(b)b.click();return 1})()`);
      await until(`!!document.querySelector('.call-mini')`, 4000);
    }

    console.log('  -- D. 网页小卡真点 --');
    await freshCall('deco');
    ok('D1 deco 小卡收起、按钮藏', await ev(`(function(){var m=document.querySelector('.call-mini');return m&&m.classList.contains('call-mini--deco')&&m.classList.contains('is-folded')&&getComputedStyle(m.querySelector('.cm-acts')).display==='none'})()`));
    await tap('.call-mini', 0.2);
    ok('D2 点一下浮出按钮', await ev(`(function(){var m=document.querySelector('.call-mini');return m&&!m.classList.contains('is-folded')&&getComputedStyle(m.querySelector('.cm-acts')).display!=='none'&&!!m.querySelector('.cm-expand')&&!!m.querySelector('.cm-hang')})()`));
    await tap('.call-mini', 0.2);
    ok('D3 再点空白收回按钮', await ev(`!!document.querySelector('.call-mini.is-folded')`));
    ok('D4 桥载荷带折好的 style', await ev(`(function(){window.__fs=[];document.__defineGetter__('hidden',function(){return true});document.dispatchEvent(new Event('visibilitychange'));var a=window.__fs[window.__fs.length-1];return !!a&&JSON.parse(a).style==='deco'})()`));
    await ev(`(function(){document.__defineGetter__('hidden',function(){return false});document.dispatchEvent(new Event('visibilitychange'));return 1})()`);
    await tap('.call-mini', 0.2);
    await tap('.call-mini .cm-expand');
    ok('D5 点「展开」回全屏', await ev(`!document.querySelector('.call-mini') && !!document.querySelector('.call-ov') && XZ.callState().view==='full'`));

    await freshCall('bubble');
    ok('D6 bubble 收起只留头像＋计时', await ev(`(function(){var m=document.querySelector('.call-mini');return m&&m.classList.contains('call-mini--bubble')&&m.classList.contains('is-folded')&&getComputedStyle(m.querySelector('.cm-name')).display==='none'&&getComputedStyle(m.querySelector('.cm-time')).display!=='none'})()`));
    await tap('.call-mini', 0.2);
    ok('D7 bubble 点一下摊成整卡', await ev(`(function(){var m=document.querySelector('.call-mini');return m&&!m.classList.contains('is-folded')&&getComputedStyle(m.querySelector('.cm-name')).display!=='none'})()`));

    await freshCall('follow', 'boost');
    ok('D8 follow＋增频＝按钮常显', await ev(`(function(){var m=document.querySelector('.call-mini');return m&&m.classList.contains('call-mini--classic')&&!m.classList.contains('is-folded')&&getComputedStyle(m.querySelector('.cm-acts')).display!=='none'})()`));
    await tap('.call-mini .cm-hang');
    ok('D9 挂断仍走原判定', await until(`!XZ.callState()`, 4000));

    ok('D10 无页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n  === ' + pass + ' PASS / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
