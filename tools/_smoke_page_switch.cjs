/* ===========================================================
   _smoke_page_switch.cjs — 切页那一拍：顶栏不跟着滑、过渡里不发脏
   2026-12-08（用户：「页面滑动还能怎么优化更流畅，有页面切换，
   顶部栏莫名其妙动画有黑影」）

   守的三条：
     ① 新页不再做入场位移动画——真机切页走 app.js 的 playPageSlide，
        旧版给新页 from ±22% 滑进来，顶栏（标题/返回键/圆钮）跟着整页横移；
     ② 拖动页边时那道 `inset 18px 0 28px var(--scrim-soft)` 深色内阴影撤掉，
        只留 1px 发丝线（顶栏留白上那道黑影就是它）；
     ③ 过渡里（xz-turning / xz-vt）页眉玻璃立刻落成实色——
        backdrop-filter 被摘掉后 66% 半透会把底下的字透上来。

   静态 8 条 ＋ 运行期两跳（cards→letter、letter→cards）各 5 条。
   用法：node tools/_smoke_page_switch.cjs（自起 9021；XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT_DIR = process.env.XZ_SERVE === 'dist' ? path.join(__dirname, '..', 'dist') : path.join(__dirname, '..');
const SRC_DIR = path.join(__dirname, '..');            /* 静态判据永远读源码 */
const PORT = Number(process.env.XZ_PORT) || 9021;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-pswitch-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.webm': 'video/webm' };

/* ---------- 静态（源码） ---------- */
(function staticChecks() {
  console.log('\n[0] 静态');
  const appSrc = fs.readFileSync(path.join(SRC_DIR, 'js/app.js'), 'utf8');
  const muse = fs.readFileSync(path.join(SRC_DIR, 'css/muse.css'), 'utf8');
  const mv = fs.readFileSync(path.join(SRC_DIR, 'css/muse-views.css'), 'utf8');

  ok('新页不再做入场动画（newView.animate 不再出现）', appSrc.indexOf('newView.animate(') < 0);
  ok('入场动画改成显式置空（inAnim = null）', appSrc.indexOf('inAnim = null;') > 0);
  const oldAt = appSrc.indexOf('oldView.animate([');
  ok('旧页滑走的位移动画仍在（翻页手感没丢）',
    oldAt > 0 && appSrc.slice(oldAt, oldAt + 260).indexOf('translate3d') >= 0);
  const swipeSrc = fs.readFileSync(path.join(SRC_DIR, 'js/swipe-nav.js'), 'utf8');
  ok('赋 location.hash 带出的 popstate 不当成系统后退（只认带 xzSwipeNav 的条目）',
    /typeof st\.xzSwipeNav !== 'number'/.test(swipeSrc));
  ok('整页不再常驻 will-change（只在 xz-swiping / ghost 上）',
    /\.stage > \.view\{position:relative\}/.test(muse) &&
    /\.stage > \.view\.xz-swiping\{[^}]*will-change:transform/.test(muse));
  ok('拖动时的深色内阴影已撤（没有 box-shadow:inset 18px…）', muse.indexOf('box-shadow:inset 18px 0 28px') < 0);
  ok('改留 1px 发丝线（左右两个方向）',
    /xz-swiping\[data-swipe-dir="back"\]\{box-shadow:inset 1px 0 0/.test(muse) &&
    /xz-swiping\[data-swipe-dir="forward"\]\{box-shadow:inset -1px 0 0/.test(muse));
  ok('nav-* 关键帧不再带 opacity（没有那层膜）',
    !/@keyframes nav-(back|forward)-(in|out)\{[^}]*opacity/.test(muse));
  ok('页眉单独成组 ＋ 过渡里立刻实色',
    mv.indexOf('view-transition-name:xz-page-head') > 0 &&
    mv.indexOf('view-transition-name:xz-chat-head') > 0 &&
    /html\.xz-turning \.cx-hero\{--chrome-bg:/.test(mv) &&
    /html\.xz-turning \.topbar \.tb,[^{]*\{[^}]*background:var\(--solid\)[^}]*transition:none/.test(mv));
})();

/* ---------- 运行期 ---------- */
(async () => {
  if (!fs.existsSync(CHROME)) { console.log('找不到 Chrome：' + CHROME); process.exit(1); }
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    fs.readFile(path.join(ROOT_DIR, p), (e, b) => {
      if (e) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(b);
    });
  }).listen(PORT, '127.0.0.1');
  const chrome = spawn(CHROME, ['--headless=new', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  const stop = () => { try { chrome.kill(); } catch (e) {} try { server.close(); } catch (e) {} };
  const errors = [];
  try {
    let devPort = 0;
    for (let i = 0; i < 100 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(200); }
    const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description || m.params.exceptionDetails.text);
    };
    const send = (m, p) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p || {} })); });
    const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) return { __err: r.result.exceptionDetails.text }; return r.result && r.result.result ? r.result.result.value : undefined; };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    /* ⚠ 冷启那一页是聊天页：天气层在场时「聊天 ↔ 其它页」这一跳是**硬切**
       （app.js 的 atmoJump，搬天气层那些帧不做横滑）。所以量切页必须先落到
       一个路由页（cards），再从它去 letter——别拿首屏那一跳当样本。 */
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`)) break; await sleep(150); }
    await sleep(2200);
    await ev(`(function(){var o=document.querySelector('.hello-ok');if(o)o.click();var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);return 1})()`);
    await ev(`(function(){location.hash='#/cards';return 1})()`);
    for (let i = 0; i < 60; i++) { if (await ev(`XZ.view === 'cards' && !!document.querySelector('.stage > .view > .topbar')`)) break; await sleep(120); }
    await sleep(700);

    /* 一跳：cards → letter。量切页那一拍新页的 transform / 动画数 / 顶栏落点 / 按钮底色 */
    const trip = `(function(to){return new Promise(function(res){
      var v0=document.querySelector('.stage > .view');
      var h0=v0&&v0.querySelector('.topbar');
      var before=h0?{top:Math.round(h0.getBoundingClientRect().top),left:Math.round(h0.getBoundingClientRect().left)}:null;
      /* 前进切页旧页 ghost 必须往左滑出（-w）：赋 location.hash 也会发 popstate，
         swipe-nav 若把它当系统后退，就会滑成 +w（用户读作切页莫名抖动）。 */
      window.__gto=[]; var origAn=Element.prototype.animate;
      Element.prototype.animate=function(kf,opt){ try{ if(this.classList&&this.classList.contains('xz-page-ghost')) window.__gto.push(kf&&kf[1]&&kf[1].transform); }catch(e){} return origAn.apply(this,arguments); };
      setTimeout(function(){ try{ Element.prototype.animate=origAn; }catch(e){} }, 700);
      XZ.swipeNav.mark('forward', -110);
      location.hash='#'+to;
      var t=setInterval(function(){
        var g=document.querySelector('.xz-page-ghost');
        var v=document.querySelector('.stage > .view');
        var h=v&&v.querySelector('.topbar');
        seen.push((g?'g':'-')+(v?'v':'-')+(h?'h':'-')+(v?':'+getComputedStyle(v).transform:''));
        if(seen.length>20)seen.shift();
        if(!g||!v||!h) return;
        clearInterval(t);
        var tb=h.querySelector('.tb');
        var cs=tb?getComputedStyle(tb):null;
        res({
          before:before,
          ghost:!!g,
          anims:v.getAnimations().length,
          transform:getComputedStyle(v).transform,
          head:{top:Math.round(h.getBoundingClientRect().top),left:Math.round(h.getBoundingClientRect().left)},
          tbBg:cs?cs.backgroundColor:null,
          tbBlur:cs?cs.backdropFilter:null,
          ghostTo:(window.__gto||[]).length?(window.__gto[window.__gto.length-1]):null,
          turning:document.documentElement.classList.contains('xz-turning')
        });
      },16);
      var seen=[];
      setTimeout(function(){clearInterval(t);res({timeout:true,seen:seen,hash:location.hash,view:XZ.view,turning:document.documentElement.classList.contains('xz-turning'),nav:document.documentElement.dataset.navDir});},2500);
    })})`;
    async function runTrip(to, label, sign) {
      const r = await ev(trip + "('" + to + "')");
      console.log('  -- ' + label + ' --');
      const good = !!r && !r.timeout;
      ok(label + '：旧页 ghost 在场', good && r.ghost === true, good ? '' : JSON.stringify(r));
      ok(label + '：新页没有入场动画', good && r.anims === 0, 'anims=' + (r && r.anims));
      ok(label + '：新页 transform 是 none（没有横移）', good && r.transform === 'none', r && r.transform);
      ok(label + '：顶栏落在原位（与切页前同一坐标）',
        good && JSON.stringify(r.before) === JSON.stringify(r.head), JSON.stringify(r && r.before) + ' → ' + JSON.stringify(r && r.head));
      ok(label + '：过渡里顶栏钮是实色、没有模糊',
        good && /^rgb\(/.test(String(r.tbBg)) && (r.tbBlur === 'none' || r.tbBlur === ''), (r && r.tbBg) + ' / ' + (r && r.tbBlur));
      ok(label + (sign === '+' ? '：退回已访问过的上一页往右滑出' : '：前进切页旧页往左滑出（不是被 popstate 带成后退往右甩）'),
        good && (sign === '+' ? /translate3d\(\+?\d/.test(String(r.ghostTo)) : /translate3d\(-\d/.test(String(r.ghostTo))), String(r && r.ghostTo));
      await sleep(500);
      ok(label + '：过渡收干净（无 ghost / 无 xz-turning / 无残留 transform）',
        await ev(`(function(){var v=document.querySelector('.stage > .view');return !document.querySelector('.xz-page-ghost')&&!document.documentElement.classList.contains('xz-turning')&&(!v||!v.style.transform)})()`));
      return r;
    }
    console.log('\n[1] cards → letter（真机切页那条 playPageSlide）');
    console.log('  pre:', JSON.stringify(await ev(`({hash:location.hash,view:XZ.view,swipe:!!XZ.swipeNav,st:XZ.swipeNav&&XZ.swipeNav.state(),rm:matchMedia('(prefers-reduced-motion: reduce)').matches,vt:!!document.startViewTransition,atmo:!!document.querySelector('.atmo')})`)));
    let first = await runTrip('/letter', 'cards→letter', '-');
    if (first && first.timeout) {
      console.log('  diag timeout:', JSON.stringify(first));
      await ev(`(function(){location.hash='#/cards';return 1})()`);
      await sleep(900);
      console.log('  -- 重来一次（冷启那一跳没赶上 ghost） --');
      first = await runTrip('/letter', 'cards→letter(2)', '-');
    }
    console.log('\n[2] letter → cards（退回已访问过的上一页，方向＝后退）');
    await runTrip('/cards', 'letter→cards', '+');

    console.log('\n[2b] 浏览器历史前进/后退：前进往左、后退往右');
    const hop = (call) => ev(`(function(){ return new Promise(function(res){
      window.__gto=[]; var origAn=Element.prototype.animate;
      Element.prototype.animate=function(kf,opt){ try{ if(this.classList&&this.classList.contains('xz-page-ghost')) window.__gto.push(kf&&kf[1]&&kf[1].transform); }catch(e){} return origAn.apply(this,arguments); };
      ${call};
      var t=setInterval(function(){ if(window.__gto.length){ clearInterval(t); var to=window.__gto[0]; setTimeout(function(){ try{ Element.prototype.animate=origAn; }catch(e){} }, 600); res({to:to,hash:location.hash}); } }, 16);
      setTimeout(function(){ clearInterval(t); try{ Element.prototype.animate=origAn; }catch(e){} res({to:null,timeout:true,hash:location.hash}); }, 2500);
    }); })()`);
    /* 先落回 letter（新浏览器条目，前进方向），再真走历史后退／前进。 */
    await ev(`location.hash='#/letter'; 1`);
    await sleep(700);
    const rbk = await hop('history.back()');
    ok('[2b] 历史后退 → 往右滑出（translate3d 到 +w）',
      !!rbk && rbk.timeout !== true && /translate3d\(\+?\d/.test(String(rbk.to)), JSON.stringify(rbk));
    await sleep(700);
    const rf = await hop('history.forward()');
    ok('[2b] 历史前进 → 往左滑出（translate3d 到 -w）',
      !!rf && rf.timeout !== true && /translate3d\(-\d/.test(String(rf.to)), JSON.stringify(rf));
    await sleep(700);

    console.log('\n[3] 过渡结束后玻璃回来');
    const back = await ev(`(function(){var tb=document.querySelector('.topbar .tb');var cs=tb&&getComputedStyle(tb);return cs?{bg:cs.backgroundColor,blur:cs.backdropFilter,tr:cs.transitionDuration}:null})()`);
    ok('顶栏钮回到半透玻璃（不是一直实底）', !!back && !/^rgb\(/.test(back.bg), JSON.stringify(back));
    ok('模糊与过渡都回来了', !!back && back.blur !== 'none' && back.tr !== '0s', JSON.stringify(back));
    ok('零脚本异常', errors.length === 0, errors.slice(0, 2).join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL 运行出错：' + (e && e.message));
  }
  stop();
  console.log('\n===== ' + pass + ' PASS / ' + fail + ' FAIL =====');
  process.exit(fail ? 1 : 0);
})();
