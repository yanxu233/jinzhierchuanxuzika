/* ===========================================================
   _smoke_route_anim_resume.cjs — 路由返回聊天后动画必须继续（2026-12-04）
   用户：荣耀 GT90 · APK，从其他功能返回聊天时表情包像盖了一层颜色，
        有时候雪景也会停住。其他机型也有同样反馈。

   真因：页面横滑过渡把 xz-turning 挂到 html，CSS 会暂停 .view 内所有动画。
         旧版在两次 Element.animate 之后才挂清理钟；部分 WebView 的 animate
         抛错时，暂停类与旧页 ghost 都会遗留。新聊天里的图片淡入因此永远停在
         opacity:.3，雪景也永远停在暂停帧。

   守四件事：
     A. 过渡清理钟先于 animate，异常时当场收 ghost 与暂停类；
     B. 真路由返回 + 模拟 animate 抛错：无残留类、雪景 running、贴图 opacity:1；
     C. 图片淡入有 animationend + 超时双兜底，暂停时也能回到正常透明度；
     D. VT 的 finished 挂起时有独立回收钟。
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-route-anim-' + Date.now());
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGP8HxDAgA0wYRUdtBIASMABrxOIl18AAAAASUVORK5CYII=';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function freePort() {
  return new Promise(res => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
  });
}
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; }
    catch (e) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120); } catch (ignore) {} }
  }
});

(async () => {
  console.log('\n[A] 静态');
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const cxSrc = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
  const slideAt = appSrc.indexOf('function playPageSlide');
  const slide = appSrc.slice(slideAt, appSrc.indexOf('\n  function route()', slideAt));
  ok('A1 过渡清理钟挂在 animate 之前', slide.indexOf('setTimeout(dropPageGhost, 280)') >= 0 &&
    slide.indexOf('setTimeout(dropPageGhost, 280)') < slide.indexOf('oldView.animate('));
  ok('A2 动画异常会收掉暂停类与 ghost', /catch\s*\(e\)/.test(slide) &&
    slide.slice(slide.indexOf('catch (e)')).indexOf('dropPageGhost()') >= 0);
  ok('A3 VT 有独立回收钟且不只等 finished', appSrc.indexOf('route._vtTimer = vtTimer') >= 0 &&
    appSrc.indexOf('vt.finished.then(finishVT, finishVT)') >= 0);
  ok('A4 图片淡入有超时兜底', cxSrc.indexOf("img.addEventListener('animationend', settle") >= 0 &&
    cxSrc.indexOf('setTimeout(settle, 500)') >= 0);

  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const PORT = await freePort();
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const SERVE_ROOT = process.env.XZ_TEST_ROOT ? path.resolve(ROOT, process.env.XZ_TEST_ROOT) : ROOT;
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: SERVE_ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; }
      catch (e) { await sleep(150); }
    }
    await sleep(300);
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej));
    let list = [];
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list.length) break; } catch (e) {} await sleep(200); }
    const page = list.find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(), errors = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
        errors.push(m.params.args.map(a => a.value || a.description || '').join(' '));
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text);
      return r.result.result.value;
    };
    await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE + '?_routeanim=' + Date.now() });
    for (let i = 0; i < 80; i++) {
      if (await ev(`typeof XZ==='object'&&!!document.querySelector('.view.cx')`).catch(() => false)) break;
      await sleep(150);
    }
    await ev(`(function(){
      window.XZAndroid={getSafeTop:function(){return 0;},isStatusBarShown:function(){return true;}};
      try{XZ.splash.hide();}catch(e){}
      var h=document.querySelector('.hello-x');if(h)h.click();
      var b=document.querySelector('#boot');if(b)b.remove();
      var c=document.querySelector('.confirm');if(c){var o=c.querySelector('[data-r="0"],[data-r="off"]');if(o)o.click();}
      XZ.season.setWeather('snow');return 1;
    })()`);
    await sleep(500);
    const key = await ev(`XZ.media.putData(${JSON.stringify(PNG)}).then(function(r){return r.key;})`);
    await ev(`XZ.push('me','',{kind:'image',imgKind:'sticker',media:${JSON.stringify(key)}});XZ.touch();1`);
    await sleep(500);
    await ev(`XZ.media.forget(${JSON.stringify(key)});1`);

    console.log('\n[B] 返回聊天 + 模拟 WebView 动画抛错');
    await ev(`location.hash='#/letter';1`);
    await sleep(500);
    await ev(`(function(){
      window.__origAnimate=Element.prototype.animate;
      Element.prototype.animate=function(){
        if(this.classList&&this.classList.contains('cx'))throw new Error('mock WebView animate failure');
        return window.__origAnimate.apply(this,arguments);
      };
      XZ.back('home');return 1;
    })()`);
    await sleep(80);
    const justBack = await ev(`(function(){return {view:XZ.view,turning:document.documentElement.classList.contains('xz-turning'),ghost:!!document.querySelector('.xz-page-ghost')};})()`);
    ok('B1 返回后没有残留暂停类与旧页 ghost', justBack.view === 'chuanxun' && !justBack.turning && !justBack.ghost, JSON.stringify(justBack));
    await sleep(700);
    const resumed = await ev(`(function(){
      var f=document.querySelector('.atmo .flake'),a=f&&f.getAnimations?f.getAnimations()[0]:null;
      var imgs=document.querySelectorAll('#chatList .msg-bubble.pic img[data-media]'),im=imgs[imgs.length-1];
      return {snow:a?a.playState:'none',opacity:im?getComputedStyle(im).opacity:'none',arrive:im?im.classList.contains('arrive'):false,src:im?!!im.getAttribute('src'):false};
    })()`);
    ok('B2 雪景动画继续 running', resumed.snow === 'running', JSON.stringify(resumed));
    ok('B3 贴图淡入结束且 opacity 为 1', resumed.src && resumed.opacity === '1' && !resumed.arrive, JSON.stringify(resumed));
    await ev(`Element.prototype.animate=window.__origAnimate;1`);

    console.log('\n[C] 暂停类遗留时，贴图也有独立兜底');
    await ev(`document.documentElement.classList.add('xz-turning');1`);
    const key2 = await ev(`XZ.media.putData(${JSON.stringify(PNG)}).then(function(r){return r.key;})`);
    await ev(`XZ.push('me','',{kind:'image',imgKind:'sticker',media:${JSON.stringify(key2)}});XZ.touch();1`);
    await sleep(120);
    const mid = await ev(`(function(){var a=document.querySelectorAll('#chatList .msg-bubble.pic img[data-media]'),i=a[a.length-1];return i?{opacity:getComputedStyle(i).opacity,arrive:i.classList.contains('arrive')}:null;})()`);
    ok('C1 暂停时确实会进入半透明淡入帧（反向对照）', !!mid && mid.arrive && Number(mid.opacity) < 1, JSON.stringify(mid));
    await sleep(650);
    const settled = await ev(`(function(){var a=document.querySelectorAll('#chatList .msg-bubble.pic img[data-media]'),i=a[a.length-1];document.documentElement.classList.remove('xz-turning');return i?{opacity:getComputedStyle(i).opacity,arrive:i.classList.contains('arrive')}:null;})()`);
    ok('C2 超时兜底把淡入类摘掉、透明度回 1', !!settled && settled.opacity === '1' && !settled.arrive, JSON.stringify(settled));

    console.log('\n[D] VT finished 挂起也能回收暂停类');
    await ev(`(function(){
      delete window.XZAndroid;
      window.__origTake=XZ.swipeNav.takeTransition;XZ.swipeNav.takeTransition=function(){return null;};
      window.__origVT=document.startViewTransition;
      document.startViewTransition=function(cb){try{cb();}catch(e){}return {finished:new Promise(function(){})};};
      location.hash='#/letter';return 1;
    })()`);
    await sleep(1050);
    const vt = await ev(`({view:XZ.view,vt:document.documentElement.classList.contains('xz-vt')})`);
    ok('D1 finished 永不完成时，xz-vt 仍被回收', vt.view === 'letter' && !vt.vt, JSON.stringify(vt));
    await ev(`XZ.swipeNav.takeTransition=window.__origTake;document.startViewTransition=window.__origVT;1`);
    ok('D2 全程零未捕获异常', errors.length === 0, JSON.stringify(errors));
  } catch (e) {
    console.error('ERR', e && e.stack || e);
    fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    await sleep(300);
  }
  console.log('\n' + (fail ? 'FAIL' : 'ALL PASS') + ' ' + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
