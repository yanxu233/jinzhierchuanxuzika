/* ===========================================================
   _smoke_webfloat_balldrag.cjs — 网页版站内浮窗「收成圆形小球」后拖得动（2026-12-24）
   用户：「悬浮小框的圆形会莫名其妙无法拖动。这个问题其他设备型号也有出现。」
   病根两条：
     ① js/app.js 的 pointerdown 只认 chat 档的 .wf-hd 头行，收成 .wf--ball 后
        模式还是 'chat'，指针一按就被 return 挡掉——默认聊天档收起的小球完全拖不动
        （字幕/小卡档收起反而能拖，所以像「时好时坏」）；
     ② CSS .wf--ball 没写 touch-action:none / user-select:none，手机浏览器会把
        手指滑动判成滚页/系统手势，发 pointercancel 把拖动掐断（各机型浏览器不一样）。
   守这几件事：
     A. 源码：小球可起手、window 兜底监听、指针 id 校验、CSS 收手势、重画不抢拖动位置；
     B. 运行期（触摸）：chat 档小球拖得动、不误展开、松手位置落盘、700ms 重画不回弹、
        点一下照常展开；字幕档收起小球同样拖得动；展开后头行照旧能拖、正文拖不动；
     C. 手指拖球时页面不被带着滚；多指/异 pointerId 不打断；
     D. 全程零异常。
   跑法：node tools/_smoke_webfloat_balldrag.cjs（自起 8993 静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
/* XZ_SERVE=dist 时量发布产物（dist/）；默认量源码。 */
const SERVE_DIR = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PORT_HTTP = 8993;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-wfballdrag-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');

  /* ---------- A. 源码 ---------- */
  console.log('\n[A] 源码');
  ok('A1 收成小球可起手：isBall 认 webFloatCollapsed / .wf-ball，不再被 chat 档 .wf-hd 挡掉',
    /var isBall = !!webFloatCollapsed \|\| !!e\.target\.closest\('\.wf-ball'\);/.test(appSrc) &&
    /if \(!isBall && mode === 'chat' && !e\.target\.closest\('\.wf-hd'\)\) return;/.test(appSrc) &&
    !/if \(mode === 'chat' && !e\.target\.closest\('\.wf-hd'\)\) return;\s*\n\s*if \(e\.pointerType === 'mouse' && e\.button !== 0\) return;\s*\n\s*var r = webFloatEl\.getBoundingClientRect\(\);/.test(appSrc));
  ok('A2 指针事件 window 兜底（捕获失败/移出小球也收得到），一次按下只认一个 pointerId',
    /function wfDragLive\(e\)/.test(appSrc) && /e\.pointerId !== webFloatDrag\.pid/.test(appSrc) &&
    /window\.addEventListener\('pointermove', wfDragMove, \{ passive: false \}\)/.test(appSrc) &&
    /window\.addEventListener\('pointerup', wfDragEnd, true\)/.test(appSrc) &&
    /window\.addEventListener\('pointercancel', wfDragEnd, true\)/.test(appSrc) &&
    /if \(webFloatDrag\) return;/.test(appSrc));
  ok('A3 拖完位置写法照旧（球档 pos 落盘、点一下仍展开）',
    /wfPosSet\('ball', parseFloat\(webFloatEl\.style\.left\) \|\| 0, parseFloat\(webFloatEl\.style\.top\) \|\| 0\)/.test(appSrc) &&
    /if \(webFloatCollapsed\) \{\s*if \(d\.moved\) \{[\s\S]{0,220}?\} else \{\s*expandWebFloat\(\);/.test(appSrc));
  ok('A4 700ms 重画时手指按着就不抢 left/top（按下未过阈值也算）',
    /var draggingNow = !!webFloatDrag;/.test(appSrc));
  ok('A5 CSS：圆形小球收掉触摸手势/选中/长按菜单',
    /\.wf--ball\{[\s\S]{0,700}touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;cursor:grab;/.test(cssSrc) &&
    /\.wf-ball\{[^}]*touch-action:none/.test(cssSrc) &&
    /\.wf-ball \.wf-ava,\.wf-ball \.wf-badge\{pointer-events:none/.test(cssSrc));
  ok('A6 原来守着的跨机型修复没被冲掉（贴底/签名/美化/键盘让位仍在）',
    /wfBodySig/.test(appSrc) && /wfFollow/.test(appSrc) && /wfApplyLook\(el, cid\)/.test(appSrc) &&
    /wfViewBox/.test(appSrc) && /visualViewport/.test(appSrc));

  /* ---------- 起服务与浏览器 ---------- */
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'], { cwd: SERVE_DIR, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port: PORT_HTTP, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    await sleep(400);
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { res(null); } });
      }).on('error', rej);
    });
    let list = null, page = null;
    for (let i = 0; i < 40; i++) {
      list = await getJSON('/json/list');
      page = (list || []).find(t => t.type === 'page' && t.url === 'about:blank') ||
        (list || []).find(t => t.type === 'page' && /^https?:/.test(t.url));
      if (page) break;
      await sleep(250);
    }
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errs = [];
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errs.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
    };
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text);
      return r.result.result.value;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Page.navigate', { url: BASE + '#/home' });
    let ready = false;
    for (let i = 0; i < 160; i++) {
      if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('.cx-nav')`)) { ready = true; break; }
      await sleep(200);
    }
    ok('页面启动', ready);
    if (!ready) throw new Error('页面没起来');
    await ev(`(function(){ try{ XZ.gate&&XZ.gate.open&&XZ.gate.open(); }catch(e){}
      try{ XZ.confirmClose&&XZ.confirmClose(); }catch(e){}
      return 1; })()`);
    const clearHello = async () => {
      /* 公告卡（.hello，z-index 110）会盖在站内浮窗上面：点「确认进入」/× 等它退场，
         不然这一屏的触摸全被它吃掉、量出来像「拖不动」。
         它常在门退场 380ms 后才挂出来，所以「连续几次都没见着」才算真的没了。 */
      for (let quiet = 0, i = 0; i < 30 && quiet < 3; i++) {
        const has = await ev(`(function(){ var h=document.querySelector('.hello'); if(!h) return false;
          var b=h.querySelector('.hello-ok')||h.querySelector('.hello-x'); if(b) b.click(); return true; })()`);
        if (has) { quiet = 0; await sleep(450); } else { quiet++; await sleep(250); }
      }
    };
    await sleep(900);   /* 门退场后 380ms 才挂公告卡 */
    await clearHello();

    /* 开浮窗、造消息、去其它页面让站内小窗浮出来，再收成球 */
    const setup = await ev(`(function(){
      try{ localStorage.removeItem('xuzika-chatfloat-web-pos'); localStorage.removeItem('xuzika-chatfloat-web-ball'); }catch(e){}
      try{ XZ.apkFloatSetWhen('always'); XZ.apkFloatSetMode('chat'); XZ.apkFloatSetSize('medium'); XZ.apkFloatSet(true); }catch(e){}
      var cid = XZ.data.activeChat || (XZ.contacts()[0]||{}).id;
      if(!cid) return {err:'no cid'};
      XZ.switchContact && XZ.switchContact(cid);
      for(var i=0;i<8;i++){ XZ.quickSay && XZ.quickSay(cid, '历史消息第'+i+'条'); }
      try{ XZ.data.cxReplyAtByCid = {}; }catch(e){}
      try{ XZ.cxReplay = function(){}; }catch(e){}
      XZ.go('shop');
      XZ.webFloatSync && XZ.webFloatSync();
      return {cid:cid};
    })()`);
    await sleep(1200);
    const chatBase = await ev(`(function(){ var el=document.getElementById('xzWebFloat'); return el?{cls:el.className,disp:getComputedStyle(el).display}:null; })()`);
    ok('站内小窗已浮出（chat 档）', !!chatBase && /wf--chat/.test(chatBase.cls) && chatBase.disp === 'flex', JSON.stringify(chatBase));
    if (!chatBase) throw new Error('小窗没浮出来');
    await clearHello();

    await ev(`(function(){ var b=document.querySelector('#xzWebFloat [data-wf="min"]'); if(b) b.click(); return 1; })()`);
    await sleep(400);
    await clearHello();
    const ball0 = await ev(`(function(){
      var el=document.querySelector('#xzWebFloat'); var r=el.getBoundingClientRect(); var cs=getComputedStyle(el);
      return {cls:el.className,l:r.left,t:r.top,w:r.width,h:r.height,
        ta:cs.touchAction,us:cs.userSelect||cs.webkitUserSelect,ballTa:getComputedStyle(el.querySelector('.wf-ball')).touchAction};
    })()`);
    ok('收成圆形小球（54×54）', !!ball0 && /wf--ball/.test(ball0.cls) && Math.round(ball0.w) === 54 && Math.round(ball0.h) === 54, JSON.stringify(ball0));
    ok('小球 touch-action:none + 不可选（浏览器不抢手势）',
      !!ball0 && ball0.ta === 'none' && ball0.ballTa === 'none' && ball0.us === 'none', JSON.stringify(ball0));

    /* ---------- B. 触摸拖小球（chat 档） ---------- */
    console.log('\n[B] 触摸拖小球');
    async function touchDrag(x0, y0, dx, dy, steps) {
      steps = steps || 8;
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
      for (let k = 1; k <= steps; k++) {
        await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + dx * k / steps, y: y0 + dy * k / steps, id: 1 }] });
        await sleep(18);
      }
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(360);
    }
    const c0x = ball0.l + ball0.w / 2, c0y = ball0.t + ball0.h / 2;
    await touchDrag(c0x, c0y, -70, 90);
    const ball1 = await ev(`(function(){
      var el=document.querySelector('#xzWebFloat'); var r=el.getBoundingClientRect();
      var st={}; try{ st=JSON.parse(localStorage.getItem('xuzika-chatfloat-web-pos')||'{}'); }catch(e){}
      return {cls:el.className,l:r.left,t:r.top,pos:st.ball||null};
    })()`);
    ok('chat 档小球拖得动（向左 70 / 向下 90）',
      !!ball1 && /wf--ball/.test(ball1.cls) && Math.abs((ball1.l - ball0.l) - (-70)) <= 3 && Math.abs((ball1.t - ball0.t) - 90) <= 3,
      JSON.stringify({ before: { l: ball0.l, t: ball0.t }, after: ball1 }));
    ok('拖完没被当成点击展开，仍是小球', !!ball1 && /wf--ball/.test(ball1.cls));
    ok('松手位置写进 ball 档（刷新/重开还在这一格）',
      !!ball1 && !!ball1.pos && Math.abs(ball1.pos.x - ball1.l) <= 2 && Math.abs(ball1.pos.y - ball1.t) <= 2,
      JSON.stringify(ball1 && ball1.pos));
    await sleep(1100);   /* 走过 700ms 重画两拍，不能被拽回旧落点 */
    const ball1b = await ev(`(function(){ var el=document.querySelector('#xzWebFloat'); var r=el.getBoundingClientRect(); return {l:r.left,t:r.top,cls:el.className}; })()`);
    ok('700ms 重画后位置不回弹', Math.abs(ball1b.l - ball1.l) <= 2 && Math.abs(ball1b.t - ball1.t) <= 2, JSON.stringify(ball1b));

    /* 手指拖球时页面不被带着滚（touch-action:none 的实拍） */
    const scrollBefore = await ev(`(function(){ try{ if(window.scrollY < 40) window.scrollTo(0, 160); }catch(e){} return window.scrollY || document.scrollingElement.scrollTop || 0; })()`);
    await sleep(120);
    const b1cx = ball1b.l + 27, b1cy = ball1b.t + 27;
    await touchDrag(b1cx, b1cy, 0, -110);
    const scrollAfter = await ev(`(function(){ return window.scrollY || document.scrollingElement.scrollTop || 0; })()`);
    ok('手指拖球时页面不被带着滚', Math.abs(scrollAfter - scrollBefore) <= 2, scrollBefore + ' → ' + scrollAfter);
    const ball2 = await ev(`(function(){ var el=document.querySelector('#xzWebFloat'); var r=el.getBoundingClientRect(); return {l:r.left,t:r.top,cls:el.className}; })()`);
    ok('竖直向上拖也跟手（-110）', /wf--ball/.test(ball2.cls) && Math.abs((ball2.t - ball1b.t) - (-110)) <= 3, JSON.stringify({ before: ball1b.t, after: ball2.t }));

    /* 异 pointerId 的 move 不打断当前拖动（合成 PointerEvent 只测守卫） */
    const pidTest = await ev(`(function(){
      var el=document.querySelector('#xzWebFloat'); var r=el.getBoundingClientRect();
      var x=r.left+r.width/2, y=r.top+r.height/2, l0=parseFloat(el.style.left)||0;
      function pe(type,id,dx,dy){ return new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType:'touch',clientX:x+dx,clientY:y+dy,button:0}); }
      el.dispatchEvent(pe('pointerdown',101,0,0));
      window.dispatchEvent(pe('pointermove',102,-40,0));   /* 另一根手指：不该动 */
      var mid=parseFloat(el.style.left)||0;
      window.dispatchEvent(pe('pointermove',101,-40,0));   /* 原手指：该动 */
      var moved=parseFloat(el.style.left)||0;
      window.dispatchEvent(pe('pointerup',101,-40,0));
      return {mid:mid,moved:moved,l0:l0};
    })()`);
    ok('异物 pointerId 的 move 不会带动小球，原手指照常拖',
      Math.abs(pidTest.mid - pidTest.l0) <= 1 && pidTest.moved < pidTest.l0 - 20, JSON.stringify(pidTest));
    await sleep(900);

    /* 点一下小球：照常展开回聊天窗 */
    const tapAt = await ev(`(function(){ var el=document.querySelector('#xzWebFloat'); var r=el.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tapAt.x, y: tapAt.y, id: 1 }] });
    await sleep(60);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(450);
    const expanded = await ev(`(function(){ var el=document.querySelector('#xzWebFloat'); return el?{cls:el.className,w:el.offsetWidth,h:el.offsetHeight}:null; })()`);
    ok('轻点小球照常展开回聊天窗', !!expanded && /wf--chat/.test(expanded.cls) && expanded.w > 150, JSON.stringify(expanded));

    /* 展开后：头行照旧能拖，正文拖不动 */
    const hd = await ev(`(function(){ var el=document.querySelector('#xzWebFloat'); var r=el.getBoundingClientRect(); var h=el.querySelector('.wf-hd').getBoundingClientRect();
      return {l:r.left,t:r.top,x:h.left+30,y:h.top+h.height/2}; })()`);
    await touchDrag(hd.x, hd.y, -40, 30, 6);
    const hdAfter = await ev(`(function(){ var r=document.querySelector('#xzWebFloat').getBoundingClientRect(); return {l:r.left,t:r.top}; })()`);
    ok('展开后头行照旧能拖', Math.abs((hdAfter.l - hd.l) - (-40)) <= 3 && Math.abs((hdAfter.t - hd.t) - 30) <= 3,
      JSON.stringify({ before: { l: hd.l, t: hd.t }, after: hdAfter }));
    const bodyPt = await ev(`(function(){ var el=document.querySelector('#xzWebFloat'); var b=el.querySelector('.wf-body').getBoundingClientRect(); return {l:parseFloat(el.style.left)||0,t:parseFloat(el.style.top)||0,x:b.left+30,y:b.top+10}; })()`);
    await touchDrag(bodyPt.x, bodyPt.y, 30, 30, 5);
    const bodyAfter = await ev(`(function(){ var el=document.querySelector('#xzWebFloat'); return {l:parseFloat(el.style.left)||0,t:parseFloat(el.style.top)||0}; })()`);
    ok('聊天档正文起手不会把窗拖走', Math.abs(bodyAfter.l - bodyPt.l) <= 1 && Math.abs(bodyAfter.t - bodyPt.t) <= 1, JSON.stringify(bodyAfter));

    /* 字幕档收起的小球同样拖得动（老路径转一圈，确认没被改坏） */
    await ev(`(function(){ XZ.apkFloatSetMode('caption'); XZ.webFloatSync&&XZ.webFloatSync(); return 1; })()`);
    await sleep(900);
    await ev(`(function(){ var b=document.querySelector('#xzWebFloat [data-wf="min"]'); if(b) b.click(); else { XZ.apkFloatSetMode('chat'); XZ.webFloatSync&&XZ.webFloatSync(); } return 1; })()`);
    await sleep(500);
    /* caption 模式没有 − 钮：先收成球再切回 caption，让 wfPaint 把它重新挂成球 */
    const capBall = await ev(`(function(){
      var el=document.querySelector('#xzWebFloat');
      if(!/wf--ball/.test(el.className)){ return null; }
      return {cls:el.className};
    })()`);
    if (!capBall) {
      /* 若当前还是 caption 聊天窗：点球的前提是球；用 localStorage + 重载太绕，
         这里直接再走一遍 chat 收起、再切 caption（球态跨模式保留）。 */
      await ev(`(function(){ XZ.apkFloatSetMode('chat'); XZ.webFloatSync&&XZ.webFloatSync(); return 1; })()`);
      await sleep(800);
      await ev(`(function(){ var b=document.querySelector('#xzWebFloat [data-wf="min"]'); if(b) b.click(); return 1; })()`);
      await sleep(400);
      await ev(`(function(){ XZ.apkFloatSetMode('caption'); XZ.webFloatSync&&XZ.webFloatSync(); return 1; })()`);
      await sleep(900);
    }
    const cap0 = await ev(`(function(){ var el=document.querySelector('#xzWebFloat'); var r=el.getBoundingClientRect(); return {cls:el.className,l:r.left,t:r.top,w:r.width}; })()`);
    ok('切字幕档后仍是小球', !!cap0 && /wf--ball/.test(cap0.cls) && Math.round(cap0.w) === 54, JSON.stringify(cap0));
    if (cap0 && /wf--ball/.test(cap0.cls)) {
      await touchDrag(cap0.l + 27, cap0.t + 27, -50, -40, 6);
      const cap1 = await ev(`(function(){ var el=document.querySelector('#xzWebFloat'); var r=el.getBoundingClientRect(); return {cls:el.className,l:r.left,t:r.top}; })()`);
      ok('字幕档收起的小球同样拖得动', /wf--ball/.test(cap1.cls) &&
        Math.abs((cap1.l - cap0.l) - (-50)) <= 3 && Math.abs((cap1.t - cap0.t) - (-40)) <= 3,
        JSON.stringify({ before: { l: cap0.l, t: cap0.t }, after: cap1 }));
    }

    const errsOut = errs.filter(e => !/favicon/i.test(e));
    ok('零控制台异常', errsOut.length === 0, errsOut.slice(0, 3).join(' | '));
  } catch (e) {
    fail++;
    console.error('\nERROR', (e && e.stack) || e);
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    for (let i = 0; i < 8; i++) {
      try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
      await sleep(150);
    }
  }
  console.log('\n合计 PASS=' + pass + '  FAIL=' + fail);
  process.exit(fail ? 1 : 0);
})();
