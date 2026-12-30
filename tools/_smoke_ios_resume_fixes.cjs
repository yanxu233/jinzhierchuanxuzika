/* ===========================================================
   _smoke_ios_resume_fixes.cjs — iPhone 主屏 PWA 切后台回来的三件修复（2026-12-31）
   用户（iPhone 17 Pro Max · iOS 27.2.1 · Safari 添加到主屏）：
     ① 发消息频率 100% 也没有消息
     ② 切到后台之后表情包排序拖不动
     ③ 切后台后屏幕上移了，背景图片比例奇怪也显示不全（图上：整页上移 62px，底下一截空白）
   病根与修法：
     A 可视区被 iOS 顶上去（visualViewport.offsetTop>0，键盘收起后 kb=0 却没拉回）：
       整页上移一个状态栏高度、底下露出空白、壁纸与底栏被切；拖动点也跟着差一截。
       js/viewport.js recenterNow/recenterSoon/onResumeViewport：scale≈1 时回前台与 offsetTop>0.5 都拉回 0。
     B iOS 主屏回前台偶尔不派 visibilitychange 或 visibilityState 卡 hidden：
       30 秒拍落进隐藏支、asTick 让位、聊天页 hiddenDirty 不重画 → 概率 100% 也没消息。
       js/app.js resumeChatClockNow(true) 强制补拍 + pointerdown/touchstart/keydown 自愈 +
       30 秒拍 hidden 时 rAF 探活；view-chuanxun 听 xz:resumed 强制重画。
     C 切后台掐断指针流时 iOS 不一定派 pointercancel，旧 drag 留在 state 里：
       #/barbtn 下一次 onDown 被 if(drag) return 挡掉 → 再也拖不动；字卡排序残留 rAF/class。
       两处都在 visibilitychange hidden/pagehide/blur 主动取消在拖的那一把，新起拖先清残留。
     D 诊断里「夜间免打扰」读了一个不存在的键 settings.nightDnd，永远报「关」；
       夜间免打扰开着时主动开口按设计让过去，用户看到的却是「100% 没消息、免打扰关」。
       改读 XZ.nightCfg()/XZ.nightOn()，另加「主动开口=概率/间隔/条数/夜免中」诊断行，
       「主动开口」设置行摘要也标「夜间免打扰中」。
   用法：node tools/_smoke_ios_resume_fixes.cjs（自起随机端口 HTTP + CDP；XZ_SERVE=dist 跑产物）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-resume-fix-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } };

(async () => {
  /* ---------- A. 源码 ---------- */
  console.log('[A] 源码');
  const VP = read('js/viewport.js');
  const APP = read('js/app.js');
  const CX = read('js/view-chuanxun.js');
  const CARDS = read('js/view-cards.js');
  const DIAG = read('js/diag.js');

  ok('A1 viewport.js：新增 recenterNow / recenterSoon（scale≈1 才拉、有键盘让给 pullRootBack）',
    VP.indexOf('function recenterNow()') >= 0 && VP.indexOf('function recenterSoon(delay)') >= 0 &&
    VP.indexOf('!(Number(vv.scale) > 1.05)') >= 0 && VP.indexOf('if (kb > 0) return;') >= 0);
  ok('A2 viewport.js：无焦点/无键盘 measure 发现 offsetTop>0.5 就排 recenter',
    VP.indexOf('if (!focused && px <= 0 && vv && (Number(vv.offsetTop) || 0) > 0.5') >= 0);
  ok('A3 viewport.js：回前台接 onResumeViewport（visibilitychange 可见 / pageshow / focus / resume / xz:resumed）',
    VP.indexOf('function onResumeViewport()') >= 0 &&
    VP.indexOf("window.addEventListener('pageshow', onResumeViewport)") >= 0 &&
    VP.indexOf("window.addEventListener('focus', onResumeViewport)") >= 0 &&
    VP.indexOf("document.addEventListener('resume', onResumeViewport)") >= 0 &&
    VP.indexOf("document.addEventListener('xz:resumed', onResumeViewport)") >= 0 &&
    VP.indexOf('onResumeViewport();') >= 0);
  ok('A4 viewport.js：对外暴露 recenter / recenterSoon / vvTop（量具与 app.js 共用）',
    VP.indexOf('recenter: function () { recenterNow(); }') >= 0 &&
    VP.indexOf('recenterSoon: function (d) { recenterSoon(d || 0); }') >= 0 &&
    VP.indexOf('vvTop: function ()') >= 0);
  ok('A5 app.js：resumeChatClock 支持强制补拍（卡住 hidden 也能跑）且先 recenter、末尾派 xz:resumed',
    APP.indexOf('var force = chatClockForce;') >= 0 &&
    APP.indexOf('if (document.hidden && !force) return;') >= 0 &&
    APP.indexOf('function resumeChatClockNow(force)') >= 0 &&
    APP.indexOf('if (XZ.viewport && XZ.viewport.recenter) XZ.viewport.recenter();') >= 0 &&
    APP.indexOf("document.dispatchEvent(new CustomEvent('xz:resumed'))") > 0);
  ok('A6 app.js：pageshow / focus / resume 再兜一道强制补拍（不被 !document.hidden 挡）',
    APP.indexOf("window.addEventListener('pageshow', function () { resumeChatClockNow(true); });") >= 0 &&
    APP.indexOf("window.addEventListener('focus', function () { resumeChatClockNow(true); });") >= 0 &&
    APP.indexOf("document.addEventListener('resume', function () { resumeChatClockNow(true); });") >= 0);
  ok('A7 app.js：pointerdown / touchstart / keydown 见 hidden、data-hidden 或 45 秒没心跳就自愈补钟',
    APP.indexOf('function maybeResumeAfterBackground()') >= 0 &&
    APP.indexOf('Date.now() - lastClockBeat > 45000') >= 0 &&
    APP.indexOf("['pointerdown', 'touchstart', 'keydown'].forEach") >= 0);
  ok('A8 app.js：30 秒拍 hidden 支用 rAF 探活自愈（真后台不跑 rAF，能跑＝页面其实可见）',
    APP.indexOf('var probeAt = Date.now();') >= 0 &&
    APP.indexOf('Date.now() - probeAt < 1500') >= 0 &&
    APP.indexOf('resumeChatClockNow(true);') > 0);
  ok('A9 view-chuanxun.js：onVisible 认 xz:resumed（hidden 卡住也补画）并挂上监听',
    CX.indexOf("if (document.hidden && !(ev && ev.type === 'xz:resumed')) return;") >= 0 &&
    CX.indexOf("document.addEventListener('xz:resumed', onVisible);") >= 0);
  ok('A10 view-chuanxun.js：#/barbtn 拖动切后台必取消（visibility/pagehide/blur）＋残留 drag 新起拖先清',
    CX.indexOf('function cancelActiveDrag()') >= 0 &&
    CX.indexOf('if (drag) { cancelActiveDrag(); }') >= 0 &&
    CX.indexOf("document.addEventListener('visibilitychange', onDragVis);") >= 0 &&
    CX.indexOf("window.addEventListener('pagehide', cancelActiveDrag);") >= 0 &&
    CX.indexOf("window.addEventListener('blur', cancelActiveDrag);") >= 0 &&
    CX.indexOf('if (document.hidden) { cancelActiveDrag(); return; }') >= 0);
  ok('A11 view-cards.js：组内排序拖动同样后台取消＋startDrag 先清残留＋长按计时收起',
    CARDS.indexOf('function cancelCardDrag()') >= 0 &&
    CARDS.indexOf('if (lg.drag) cancelCardDrag();') >= 0 &&
    CARDS.indexOf("document.addEventListener('visibilitychange', cardDragVis);") >= 0 &&
    CARDS.indexOf("window.addEventListener('pagehide', cardBgCancel);") >= 0 &&
    CARDS.indexOf("window.addEventListener('blur', cardBgCancel);") >= 0 &&
    CARDS.indexOf('if (document.hidden) { cancelCardDrag(); return; }') >= 0);
  ok('A12 diag.js：夜间免打扰改读真实 data.night（不再读不存在的 settings.nightDnd），并报主动开口参数',
    DIAG.indexOf('(s.nightDnd ?') < 0 && DIAG.indexOf("parts.push('夜间免打扰=' + (s.nightDnd") < 0 && DIAG.indexOf('XZ.nightCfg()') >= 0 && DIAG.indexOf('XZ.nightOn && XZ.nightOn()') >= 0 &&
    DIAG.indexOf("parts.push('主动开口='") >= 0);
  ok('A13 主动开口设置行摘要标「夜间免打扰中」',
    APP.indexOf("var night = (XZ.nightOn && XZ.nightOn()) ? ' · 夜间免打扰中' : '';") >= 0);

  /* ---------- B. 运行期 ---------- */
  const WEB = await new Promise(res => {
    const st = http.createServer((req, resp) => {
      let rel = (req.url || '/').split('?')[0]; if (rel === '/') rel = '/index.html';
      const f = path.join(SERVE, decodeURIComponent(rel).replace(/^\/+/, ''));
      fs.readFile(f, (e, d) => {
        if (e) { resp.writeHead(404).end(); return; }
        resp.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        resp.end(d);
      });
    });
    st.listen(0, '127.0.0.1', () => res({ port: st.address().port, srv: st }));
  });
  const BASE = 'http://127.0.0.1:' + WEB.port + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=440,956', 'about:blank'], { stdio: 'ignore' });
  let devPort = 0, ws = null;
  const errs = [];
  try {
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    const list = await getJSON('/json/list');
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errs.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 1280, deviceScaleFactor: 3, mobile: true });
    await send('Network.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1' });
    const boot = async () => {
      await send('Page.navigate', { url: BASE + '?_rf=' + Date.now() + '#/home' });
      for (let i = 0; i < 100; i++) { if (await ev(`typeof XZ === 'object' && typeof XZ.asTick === 'function' && !!document.querySelector('#cxInput')`)) break; await sleep(150); }
      await sleep(400);
      await ev(`(function(){ ['boot','.hello','.gate'].forEach(function(sel){var e=sel==='boot'?document.getElementById('boot'):document.querySelector(sel);if(e&&e.parentNode)e.parentNode.removeChild(e);}); return 1; })()`);
    };
    await boot();
    await ev(`localStorage.clear()`);
    await boot();

    const setup = await ev(`(function(){
      var g = XZ.newGroup({ name: '恢复测试', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['在吗，想跟你说件事', '今天过得怎么样？', '我刚想到一句话']);
      var cid = XZ.contactId();
      var c = XZ.asCfg(cid);
      c.on = true; c.pct = 100; c.minMin = 1; c.maxMin = 1; c.minN = 1; c.maxN = 1; c.grpPct = 0;
      XZ.behaviorOf(cid).asChat = c;
      XZ.settingSet(cid, 'askSurveyPct', 0);
      XZ.data.night = { mode: 'off', on: false, by: '', exp: '', askedDay: '' };
      XZ.callState = function(){ return null; };
      XZ.save();
      return { cid: cid, cards: XZ.cardCount() };
    })()`);
    ok('B0 局面：有卡可抽、主动开口 100% 1 分档', setup.cards >= 3, setup);

    /* ---------- B1. 可视区被顶上去 → 拉回 ---------- */
    console.log('\n[B1] visualViewport.offsetTop 上移拉回（切后台整页上移/壁纸被切）');
    const mock = await ev(`(function(){
      var vv = window.visualViewport;
      window.__vvTop = 0; window.__vvScale = 1;
      try {
        Object.defineProperty(vv, 'offsetTop', { configurable: true, get: function(){ return window.__vvTop; } });
        Object.defineProperty(vv, 'scale', { configurable: true, get: function(){ return window.__vvScale; } });
      } catch (e) { return { err: String(e) }; }
      window.__scrolls = 0;
      var orig = window.scrollTo.bind(window);
      window.__origScrollTo = orig;
      window.scrollTo = function(){ window.__scrolls++; return orig.apply(window, arguments); };
      return { ok: true };
    })()`);
    ok('B1.1 假 visualViewport 装好（offsetTop / scale 可读可改）', mock && mock.ok === true, mock);
    await ev(`window.__vvTop = 62; window.__vvScale = 1; window.__scrolls = 0; XZ.viewport.recenter(); 1`);
    ok('B1.2 scale＝1、offsetTop＝62：recenter 调 window.scrollTo 拉回顶',
      (await ev(`window.__scrolls`)) >= 1);
    await ev(`window.__vvTop = 62; window.__vvScale = 1.4; window.__scrolls = 0; XZ.viewport.recenter(); 1`);
    ok('B1.3 用户双指放大（scale＝1.4）：recenter 不抢视图（0 次 scrollTo）',
      (await ev(`window.__scrolls`)) === 0);
    await ev(`window.__vvTop = 62; window.__vvScale = 1; window.__scrolls = 0; window.dispatchEvent(new Event('focus')); 1`);
    let sc = 0;
    for (let i = 0; i < 15; i++) { sc = await ev(`window.__scrolls`); if (sc >= 1) break; await sleep(80); }
    ok('B1.4 回前台（focus）：viewport 的 onResumeViewport 自动排 recenter 拉回', sc >= 1, { scrolls: sc });
    await ev(`window.__vvTop = 62; window.__vvScale = 1; window.__scrolls = 0; window.visualViewport.dispatchEvent(new Event('resize')); 1`);
    let sc2 = 0;
    for (let i = 0; i < 15; i++) { sc2 = await ev(`window.__scrolls`); if (sc2 >= 1) break; await sleep(80); }
    ok('B1.5 无键盘时 measure 见 offsetTop>0：recenterSoon 自动拉回', sc2 >= 1, { scrolls: sc2 });
    await ev(`window.__vvTop = 0; window.__vvScale = 1; 1`);
    await sleep(120);

    /* ---------- B2. 卡住 hidden：pointerdown 自愈补钟并重画聊天 ---------- */
    console.log('\n[B2] visibilityState 卡 hidden：点一下屏幕当场补钟并重画新消息');
    const before = await ev(`({ ta: XZ.chat(XZ.contactId()).msgs.filter(function(m){return m.from==='ta';}).length,
      dom: document.querySelectorAll('.chat-list .msg').length })`);
    const stuck = await ev(`(function(){
      window.__fakeHidden = true;
      try { Object.defineProperty(document, 'hidden', { configurable: true, get: function(){ return window.__fakeHidden; } }); }
      catch (e) { return { err: String(e) }; }
      document.documentElement.setAttribute('data-hidden', '1');
      var cid = XZ.contactId();
      XZ.data.asAt[cid] = Date.now() - 60000;
      XZ.save();
      document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
      return { ok: document.hidden === true };
    })()`);
    ok('B2.1 造局：document.hidden 卡 true + data-hidden 挂着，pointerdown 一下', stuck && stuck.ok === true, stuck);
    await sleep(800);
    const after = await ev(`(function(){
      var msgs = XZ.chat(XZ.contactId()).msgs;
      var domTxt = Array.prototype.map.call(document.querySelectorAll('.chat-list .msg'), function(e){ return e.textContent; }).join('|');
      var lastTa = null;
      for (var i = msgs.length - 1; i >= 0; i--) if (msgs[i].from === 'ta') { lastTa = msgs[i]; break; }
      return {
        ta: msgs.filter(function(m){ return m.from === 'ta'; }).length,
        dom: document.querySelectorAll('.chat-list .msg').length,
        hiddenAttr: document.documentElement.hasAttribute('data-hidden'),
        last: lastTa ? (lastTa.text || '') : '',
        shown: lastTa ? domTxt.indexOf(lastTa.text) >= 0 : false,
        ahead: XZ.data.asAt[XZ.contactId()] > Date.now()
      };
    })()`);
    ok('B2.2 强制补拍真的落了 1 条主动消息、钟重排未来', after.ta === before.ta + 1 && after.ahead === true, { before: before.ta, after: after.ta, ahead: after.ahead, last: after.last });
    ok('B2.3 data-hidden 被摘掉（卡住的 hidden 被自愈）', after.hiddenAttr === false);
    ok('B2.4 聊天页经 xz:resumed 把新消息重画出来（hiddenDirty 不是死的）', after.dom > before.dom && after.shown === true, { before: before.dom, after: after.dom, shown: after.shown });
    await ev(`(function(){ try { delete document.hidden; } catch (e) {} window.__fakeHidden = false; document.dispatchEvent(new Event('visibilitychange')); return document.hidden; })()`);
    ok('B2.5 收尾：document.hidden 恢复真实（false）', (await ev(`document.hidden`)) === false);

    /* ---------- B3. 底栏按钮排序拖动：切后台取消后仍能拖 ---------- */
    console.log('\n[B3] #/barbtn 拖动：切后台那一下取消在拖的，回来照样拖得动');
    await ev(`XZ.go('barbtn'); 1`);
    for (let i = 0; i < 90; i++) { if (await ev(`!!document.querySelector('#nvoRow2 .nvo-item[data-k="gift"]')`)) break; await sleep(150); }
    await sleep(350);
    const rectOf = async sel => JSON.parse(await ev(`JSON.stringify((function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,top:r.top,bottom:r.bottom,left:r.left,right:r.right};})())`));
    const dragTo = async (fromSel, toSel, where) => {
      const a = await rectOf(fromSel), b = await rectOf(toSel);
      if (!a || !b) throw new Error('拖动目标找不到：' + fromSel + ' / ' + toSel);
      const tx = b.x, ty = where === 'above' ? b.top + 3 : b.bottom - 3;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a.x, y: a.y, button: 'left', clickCount: 1 });
      for (let i = 1; i <= 10; i++) {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.x + (tx - a.x) * i / 10, y: a.y + (ty - a.y) * i / 10, button: 'left', buttons: 1 });
        await sleep(16);
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: tx, y: ty, button: 'left', clickCount: 1 });
      await sleep(240);
    };
    const navOrder = async () => String(await ev(`[].map.call(document.querySelectorAll('#nvoRow2 .nvo-item'),function(e){return e.getAttribute('data-k');}).join(',')`));
    const ord0 = await navOrder();
    const a0 = await rectOf('#nvoRow2 .nvo-item[data-k="gift"] .nvo-h');
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a0.x, y: a0.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a0.x, y: a0.y - 24, button: 'left', buttons: 1 });
    await sleep(80);
    const dragging = await ev(`({ item: !!document.querySelector('.nvo-item.is-drag'), body: document.body.classList.contains('nvo-drag') })`);
    ok('B3.1 起拖确实进了拖动态（is-drag / body.nvo-drag）', dragging.item === true && dragging.body === true, dragging);
    await ev(`(function(){
      window.__fakeHidden = true;
      Object.defineProperty(document, 'hidden', { configurable: true, get: function(){ return window.__fakeHidden; } });
      document.dispatchEvent(new Event('visibilitychange'));
      return 1;
    })()`);
    await sleep(150);
    const cancelled = await ev(`({ item: !!document.querySelector('.nvo-item.is-drag'), body: document.body.classList.contains('nvo-drag'), ord: [].map.call(document.querySelectorAll('#nvoRow2 .nvo-item'),function(e){return e.getAttribute('data-k');}).join(',') })`);
    ok('B3.2 切后台（visibilitychange hidden）：在拖的那把被取消、拖动类摘掉、顺序没乱', cancelled.item === false && cancelled.body === false && cancelled.ord === ord0, cancelled);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: a0.x, y: a0.y - 24, button: 'left', clickCount: 1 });
    await ev(`(function(){ try { delete document.hidden; } catch (e) {} window.__fakeHidden = false; document.dispatchEvent(new Event('visibilitychange')); return 1; })()`);
    await sleep(160);
    await dragTo('#nvoRow2 .nvo-item[data-k="gift"] .nvo-h', '#nvoRow2 .nvo-item[data-k="cards"]', 'above');
    const ord1 = await navOrder();
    ok('B3.3 切后台回来后仍能拖动（gift 拖到 cards 前，存盘生效）', ord1 !== ord0 && ord1.indexOf('gift,cards') === 0, { before: ord0, after: ord1 });
    const a1 = await rectOf('#nvoRow2 .nvo-item[data-k="ask"] .nvo-h');
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a1.x, y: a1.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a1.x, y: a1.y - 20, button: 'left', buttons: 1 });
    await sleep(70);
    await ev(`window.dispatchEvent(new Event('blur')); 1`);
    await sleep(100);
    const blurCancel = await ev(`({ item: !!document.querySelector('.nvo-item.is-drag'), body: document.body.classList.contains('nvo-drag') })`);
    ok('B3.4 失焦（blur）同样取消在拖的那把', blurCancel.item === false && blurCancel.body === false, blurCancel);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: a1.x, y: a1.y - 20, button: 'left', clickCount: 1 });
    await sleep(120);

    /* ---------- B3b. 字卡库组内排序拖动：切后台取消后仍能拖 ---------- */
    console.log('\n[B3b] 字卡库组内排序（表情包组）：切后台取消后仍能拖');
    await ev(`(function(){
      var gs = XZ.data.groups = XZ.data.groups || [];
      gs = gs.filter(function(x){ return x.id !== 'g_sm_sort'; });
      gs.push({ id: 'g_sm_sort', name: '表情包排序测试', category: 'emoji', scope: 'public', contactId: '', cards: ['😀', '😎', '🥰'] });
      XZ.data.groups = gs; XZ.save();
      XZ.go('cards');
      return 1;
    })()`);
    await sleep(700);
    await ev(`(function(){
      var c = document.querySelector('#libCats [data-c="emoji"]');
      if (c) c.click();
      return !!c;
    })()`);
    await sleep(450);
    await ev(`(function(){
      var rows = [].slice.call(document.querySelectorAll('.lib-row'));
      var r = rows.filter(function(x){ return (x.textContent || '').indexOf('表情包排序测试') >= 0; })[0];
      if (r) r.click();
      return !!r;
    })()`);
    for (let i = 0; i < 30; i++) { if (await ev(`!!document.querySelector('.lib-cards')`)) break; await sleep(120); }
    await sleep(260);
    const clickSel = async sel => {
      const c = await rectOf(sel);
      if (!c) throw new Error('点击目标找不到：' + sel);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'left', clickCount: 1 });
      await sleep(280);
    };
    await clickSel('[data-lg-act="sort"]');
    ok('B3b.1 进排序态：卡片出把手（[data-lg-drag] ≥ 3）',
      await ev(`!!document.querySelector('.lib-cards.sorting') && document.querySelectorAll('[data-lg-drag]').length >= 3`));
    const sortOrd = async () => await ev(`XZ.groupById('g_sm_sort').cards.join(',')`);
    const so0 = await sortOrd();
    const g1 = await rectOf('.lib-cards .lib-card[data-i="1"] [data-lg-drag]');
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: g1.x, y: g1.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: g1.x, y: g1.y - 22, button: 'left', buttons: 1 });
    await sleep(100);
    const sortDraging = await ev(`({ cls: document.body.classList.contains('lg-dragging'), item: !!document.querySelector('.lgdragging') })`);
    ok('B3b.2 起拖进了排序拖动态', sortDraging.cls === true && sortDraging.item === true, sortDraging);
    await ev(`(function(){
      window.__fakeHidden = true;
      Object.defineProperty(document, 'hidden', { configurable: true, get: function(){ return window.__fakeHidden; } });
      document.dispatchEvent(new Event('visibilitychange'));
      return 1;
    })()`);
    await sleep(150);
    const sortCancel = await ev(`({ cls: document.body.classList.contains('lg-dragging'), item: !!document.querySelector('.lgdragging'), cards: XZ.groupById('g_sm_sort').cards.join(',') })`);
    ok('B3b.3 切后台取消在拖的那把：拖动类摘掉、顺序没乱', sortCancel.cls === false && sortCancel.item === false && sortCancel.cards === so0, sortCancel);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: g1.x, y: g1.y - 22, button: 'left', clickCount: 1 });
    await ev(`(function(){ try { delete document.hidden; } catch (e) {} window.__fakeHidden = false; document.dispatchEvent(new Event('visibilitychange')); return 1; })()`);
    await sleep(180);
    await dragTo('.lib-cards .lib-card[data-i="1"] [data-lg-drag]', '.lib-cards .lib-card[data-i="0"]', 'above');
    const so1 = await sortOrd();
    ok('B3b.4 切后台回来后排序拖动生效（😎 挪到最前、存盘）', so1 !== so0 && so1.indexOf('😎') === 0, { before: so0, after: so1 });

    /* ---------- B4. 诊断里的夜间免打扰与主动开口 ---------- */
    console.log('\n[B4] 信息诊断：夜间免打扰真实状态 + 主动开口参数');
    const diag = await ev(`(function(){
      var oldNight = JSON.parse(JSON.stringify(XZ.data.night));
      var oldOn = XZ.nightOn;
      XZ.nightOn = function(){ return true; };
      XZ.data.night = { mode: 'auto', on: true, by: 'auto', exp: '', askedDay: '' };
      var t = XZ.Diag.info();
      XZ.nightOn = oldOn;
      XZ.data.night = oldNight;
      XZ.save();
      return {
        nightOn: t.indexOf('夜间免打扰=开（此刻拦截中）') >= 0,
        nightOff: t.indexOf('夜间免打扰=关') >= 0,
        asLine: t.indexOf('主动开口=') >= 0 && t.indexOf('主动开口=100%') >= 0,
        asNight: t.indexOf('夜间免打扰中') >= 0
      };
    })()`);
    ok('B4.1 夜间免打扰开着且正在拦截时诊断写「开（此刻拦截中）」（旧版永远写关）', diag.nightOn === true, diag);
    ok('B4.2 主动开口诊断行报 100% 与夜间免打扰中', diag.asLine === true && diag.asNight === true, diag);
    const diagOff = await ev(`(function(){
      var oldOn = XZ.nightOn;
      XZ.nightOn = function(){ return false; };
      XZ.data.night = { mode: 'off', on: false, by: '', exp: '', askedDay: '' };
      var t = XZ.Diag.info();
      XZ.nightOn = oldOn;
      return { off: t.indexOf('夜间免打扰=关 · 模式=off') >= 0 };
    })()`);
    ok('B4.3 关着时报「夜间免打扰=关 · 模式=off」', diagOff.off === true, diagOff);

    ok('B5 全程无控制台异常', errs.length === 0, errs.slice(0, 3));
    console.log('\n=== ' + pass + ' PASS / ' + fail + ' FAIL ===');
    process.exitCode = fail ? 1 : 0;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { WEB.srv.close(); } catch (e) {}
    setTimeout(function () { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }, 200);
  }
})().catch(e => { console.error('量具本身出错：', e); process.exitCode = 1; });
