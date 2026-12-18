/* ===========================================================
   _smoke_swipe_no_film.cjs — 横滑回聊天页不再蒙气泡色膜（2026-12-03 荣耀 gt90）

   用户报障：「点开其他功能返回聊天界面，屏幕会出现和气泡颜色一样的膜」。
   录屏密集抽帧定位到 3.00s 那一帧：横滑返回时旧页（信箱）在右、新页（聊天）
   在左两页并排，**整张聊天页泛浅蓝发虚**，3.20s 才恢复清楚。

   病根不是 View Transitions（APK 早被 vtBlocked 关掉），是 playPageSlide
   给新页的入场动画 from{opacity:.72}——整页半透明，底下冬季档浅蓝 --bg
   （跟气泡一个色）透上来就成了膜。

   验什么：
   A. 静态：app.js 的 inAnim keyframes 里没有 opacity。
   B. 反向对照：手动给新页套旧的 opacity .72→1 动画，动画中途 computed
      opacity 必须 <1 —— 证明量具真能测出「膜」，不是空转。
   C. 本支：真实横滑从信箱返回聊天页，动画中途新页 opacity 恒为 1。
   D. 切页确实成功、全程零异常。

   跑法：node tools/_smoke_swipe_no_film.cjs（自起 8863）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8863;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-swipe-nofilm-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', function () {
  for (let i = 0; i < 8; i++) { try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120); } catch (x) {} } }
});

const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const SWIPE_HELPER = `(function(){
  window.__xzSwipeTest = function (x0, y0, x1, y1, steps) {
    function T(x, y) {
      return new Touch({ identifier: 7, target: document.body,
        clientX: x, clientY: y, pageX: x, pageY: y, screenX: x, screenY: y });
    }
    function fire(type, x, y, touches) {
      var ev = new TouchEvent(type, {
        bubbles: true, cancelable: true, composed: true,
        touches: touches, targetTouches: touches, changedTouches: [T(x, y)]
      });
      document.dispatchEvent(ev);
    }
    fire('touchstart', x0, y0, [T(x0, y0)]);
    for (var i = 1; i <= steps; i++) {
      var x = x0 + (x1 - x0) * i / steps, y = y0 + (y1 - y0) * i / steps;
      fire('touchmove', x, y, [T(x, y)]);
    }
    fire('touchend', x1, y1, []);
  };
  return 1;
})();`;

(async () => {
  console.log('\nA. 静态');
  /* 2026-12-08 v408：新页不再做入场位移（顶栏跟着整页滑＝用户报的
     「顶部栏莫名其妙动画有黑影」），只保留旧页滑走。A1/A2 跟着改口径：
     新页那段动画必须不存在，旧页那段必须在。 */
  const newAnimAt = appSrc.indexOf('newView.animate(');
  const oldAnimAt = appSrc.indexOf('oldView.animate([');
  const oldAnimBlock = appSrc.slice(oldAnimAt, appSrc.indexOf('], { duration: 260', oldAnimAt));
  ok('A1 新页不做入场动画（顶栏不跟着整页滑）',
    newAnimAt < 0 && appSrc.indexOf('inAnim = null;') > 0, 'newView.animate=' + newAnimAt);
  ok('A2 旧页滑走的位移动画仍在（翻页手感没丢）',
    oldAnimAt > 0 && oldAnimBlock.indexOf('translate3d') >= 0);

  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome: ' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; }
      catch (e) { await sleep(150); }
    }
    await sleep(400);
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch (e) {}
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
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(), errors = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text + ' :: ' + expr.slice(0, 120));
      return r.result.result.value;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE + '?_nofilm=' + Date.now() });
    for (let i = 0; i < 80; i++) {
      if (await ev(`typeof XZ==='object'&&!!document.querySelector('.view.cx')`).catch(() => false)) break;
      await sleep(150);
    }
    await ev(`XZ.splash.hide()`);
    await ev(`(function(){var x=document.querySelector('.hello-x');if(x)x.click();var b=document.querySelector('#boot');if(b)b.remove();var c=document.querySelector('.confirm');if(c){var o=c.querySelector('[data-r="0"],[data-r="off"]');if(o)o.click();}return true;})()`);
    await ev(SWIPE_HELPER);
    /* 2026-12-04：雪/雨那一层在场时，「进/出聊天页」这一跳改成硬切
       （js/app.js 的 atmoJump——旧页 ghost 里没有天气层，横滑会掉一片雪）。
       要把「横滑这条路上没有膜」量出来，先把天气关掉；不然 C2 连 ghost
       都看不见，那不是在验膜，是在验一条已经不走的路径。 */
    await ev(`(function(){try{XZ.season.setWeather('none')}catch(e){}return 1;})()`);
    await sleep(450);
    ok('B0 手势助手已就位', await ev(`typeof window.__xzSwipeTest==='function'`) === true);

    /* —— 反向对照：旧动画确实会造出膜 —— */
    const oldFilm = await ev(`new Promise(function(res){
      var v = document.querySelector('.stage > .view');
      var a = v.animate([{opacity:.72},{opacity:1}], {duration:260, fill:'both'});
      setTimeout(function(){
        var o = parseFloat(getComputedStyle(v).opacity);
        a.cancel();
        res(o);
      }, 80);
    })`);
    ok('B1 反向对照：旧 from{opacity:.72} 动画中途确实半透明（能测出膜）',
      oldFilm < 1 && oldFilm >= .7, 'opacity=' + oldFilm);

    /* —— 本支：真实横滑从信箱回聊天 —— */
    await ev(`(function(){ location.hash='#/letter'; return true; })()`);
    await sleep(500);
    const geom = await ev(`(function(){
      var v=document.querySelector('.stage > .view');
      if(!v) return null;
      var r=v.getBoundingClientRect();
      return {left:Math.round(r.left),cy:Math.round(r.top+r.height*0.5),w:Math.round(r.width)};
    })()`);
    ok('C0 信箱页手势区量得到', !!geom, JSON.stringify(geom));
    const x0 = geom.left + 6;
    const mid = await ev(`(function(){
      window.__xzSwipeTest(${x0}, ${geom.cy}, ${x0 + Math.min(170, Math.round(geom.w * .35))}, ${geom.cy + 3}, 9);
      return new Promise(function(res){
        setTimeout(function(){
          var v = document.querySelector('.stage > .view');
          res({ opacity: getComputedStyle(v).opacity, view: XZ.view,
                ghost: !!document.querySelector('.xz-page-ghost') });
        }, 80);
      });
    })()`);
    ok('C1 横滑回聊天页：动画中途新页 opacity 恒为 1（没有膜）',
      mid.opacity === '1' && mid.view === 'chuanxun', JSON.stringify(mid));
    ok('C2 翻页 ghost 确实在场（证明走的是横滑那条路）', mid.ghost === true);
    await sleep(400);
    ok('C3 动画结束后仍在聊天页、无残留 ghost',
      await ev(`XZ.view==='chuanxun'&&!document.querySelector('.xz-page-ghost')`));
    ok('C4 全程零异常', errors.length === 0, 'errors=' + errors.length);
    console.log('\n' + (fail ? 'FAIL' : 'ALL PASS') + ' ' + pass + '/' + (pass + fail));
  } catch (e) {
    console.error('ERR', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
})();
