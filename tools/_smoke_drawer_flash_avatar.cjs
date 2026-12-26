/* 序字卡 · 抽屉开合闪一下 / Chrome 网页默认头像空白 / 键盘偶发不跟手
   ------------------------------------------------------------
   2026-12-26 小米 18 Pro · 澎湃 OS 4.0.6.0 补充报障（v0.4.114）：
     ① 点左上角三条杠开侧边栏、再点回去，屏幕闪一下（Chrome 网页与 APK 都有）；
     ② Chrome 直接打开网站时网页头像空白、没有默认人形矢量图；
     ③ Chrome 网页整体不卡，点输入框弹/收键盘偶尔顿一下、轻微不跟手。
   录屏逐帧量到：抽屉开时遮罩一帧从 0 跳到全暗（亮度 233→148），关时抽屉
   滑完遮罩一帧从全暗跳回亮（206→234）—— v375 把 .drawer-ov 的 opacity
   动画整条禁掉，遮罩硬开硬关；改为独立 ::before 伪元素做短促淡入淡出，
   .drawer-ov 与 .drawer 本身不挂 opacity 动画，避开合成层交叉重建。
   头像：XZ.face() 的 fill 钉在 svg/g/path 三级；带 data-xz-ava 的坏头像图
   由 document 捕获 error 回默认人形，不再留空白圆牌。
   键盘：pullRootBack 只在首次弹起或可视区刚被顶起时排两帧 rAF，停稳两拍
   仍由 scheduleSettle 兜住，不再每帧排几十组 rAF 读 scrollTop。

   用法：node tools/_smoke_drawer_flash_avatar.cjs（自起随机端口） */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-drawerflash-' + Date.now());
const CHROME_UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Mobile Safari/537.36';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (e !== undefined ? ' → ' + JSON.stringify(e) : '')); } };
const read = r => fs.readFileSync(path.join(ROOT, r), 'utf8');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };

console.log('\n[A] 源码口径');
const css = read('css/muse-views.css');
const core = read('js/core.js');
const vp = read('js/viewport.js');
ok('A1 v542 遮罩挪进 ::before 做淡入淡出，.drawer-ov 与 .drawer 不再挂 opacity 动画',
  /\.drawer-ov\{background:transparent;animation:none\}/.test(css) &&
  /\.drawer-ov::before\{[\s\S]{0,220}background:var\(--scrim\);\s*animation:ovin/.test(css) &&
  /\.drawer-ov\.closing::before\{animation:ovout/.test(css) &&
  /html\.xz-drawer-open \{\s*--chrome-blur:none;/.test(css.replace('html.xz-drawer-open{', 'html.xz-drawer-open {')));
ok('A2 v375 的顶栏去模糊与 backface 兜底保留',
  /html\.xz-drawer-open \.tb\{/.test(css) && /\.drawer\{\s*-webkit-backface-visibility:hidden/.test(css));
ok('A3 XZ.face() 三级 fill="currentColor" ＋ 坏头像图回默认人形',
  /<svg viewBox="0 0 40 40"[^>]*fill="currentColor"/.test(core) &&
  /<path fill="currentColor" d="M12 12c2\.21/.test(core) &&
  /XZ\.avaImg = function \(src\)/.test(core) && /data-xz-ava/.test(core) &&
  /addEventListener\('error', function \(e\)[\s\S]{0,500}replaceChild/.test(core));
ok('A4 键盘 pullRootBack 不跟着每帧排（首开或可视区刚顶起才排）',
  /if \(px > 0 && \(was <= 0 \|\| vvRise\)\) pullRootBack\(\)/.test(vp) &&
  /var vvRise = vvOver && !lastVvOver/.test(vp));

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  let p = path.join(SERVE, decodeURIComponent(u.pathname).replace(/^\/+/, ''));
  if (!p.startsWith(SERVE)) { res.writeHead(403); res.end(); return; }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--mute-audio', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=390,844', 'about:blank'], { stdio: 'ignore' });
  let ws;
  const errs = [];
  try {
    let devPort = 0;
    for (let i = 0; i < 90 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    if (!devPort) throw new Error('no devtools port');
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej));
    const list = await getJSON('/json/list');
    ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener('open', r, { once: true }));
    let id = 0; const pend = new Map();
    ws.addEventListener('message', e => {
      const m = JSON.parse(e.data);
      if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.text);
      if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    });
    const send = (method, params = {}) => new Promise((res, rej) => {
      const n = ++id;
      pend.set(n, m => m.error ? rej(new Error(method + ': ' + JSON.stringify(m.error))) : res(m.result));
      ws.send(JSON.stringify({ id: n, method, params }));
    });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
      return r && r.result ? r.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
    await send('Network.setUserAgentOverride', { userAgent: CHROME_UA });
    await send('Page.navigate', { url: BASE + '?_dfa=' + Date.now() });
    for (let i = 0; i < 90; i++) { if (await ev(`!!(window.XZ && XZ.viewport && document.querySelector('.cx-ava'))`)) break; await sleep(150); }
    await ev(`(function(){ ['#boot','.hello','.gate'].forEach(function(s){var e=document.querySelector(s);if(e&&e.parentNode)e.parentNode.removeChild(e);}); return 1; })()`);
    await sleep(250);

    /* ---------- B. 默认人形矢量图 ---------- */
    console.log('\n[B] 网页默认头像矢量图');
    const def = await ev(`(function(){
      var el=document.querySelector('.cx-ava'), svg=el&&el.querySelector('svg'), p=svg&&svg.querySelector('path');
      return {svg:!!svg, fill:svg&&getComputedStyle(svg).fill, pathFill:p&&getComputedStyle(p).fill,
        color:el&&getComputedStyle(el).color, w:p&&p.getBoundingClientRect().width,
        faceFill:document.createElement('div')&&XZ.face().indexOf('fill="currentColor"')>=0};
    })()`);
    ok('B1 默认头像SVG真的画出来（fill 不是透明、path 有尺寸）',
      def.svg && def.fill === 'rgb(36, 36, 36)' && def.pathFill === 'rgb(36, 36, 36)' && def.w > 10, def);

    /* ---------- C. 坏头像图回默认人形；正常图不被误换 ---------- */
    console.log('\n[C] 坏头像图不空白');
    await ev(`(function(){
      var c=XZ.contact(XZ.contactId()); window.__oldAva=c.avatar||'';
      XZ.setContact(XZ.contactId(),{avatar:'data:image/png;base64,AA=='});
      return 1;
    })()`);
    await sleep(250);
    const bad = await ev(`(function(){
      var el=document.querySelector('.cx-ava');
      return {svg:!!el.querySelector('svg'), img:!!el.querySelector('img'),
        path:!!(el.querySelector('svg')&&el.querySelector('svg').querySelector('path'))};
    })()`);
    ok('C1 坏 data:image 触发 error → 自动换回默认人形矢量', bad.svg && !bad.img && bad.path, bad);

    await ev(`(function(){ XZ.setContact(XZ.contactId(),{avatar:window.__oldAva}); return 1; })()`);
    await sleep(200);
    const restored = await ev(`(function(){ var el=document.querySelector('.cx-ava'); return {svg:!!el.querySelector('svg'), img:!!el.querySelector('img')}; })()`);
    ok('C2 恢复无头像档后仍是默认人形', restored.svg && !restored.img, restored);

    /* ---------- D. 抽屉开合遮罩淡入淡出（不再整屏一帧跳） ---------- */
    console.log('\n[D] 抽屉开合遮罩');
    await ev(`(function(){ XZ.openDrawer(); return 1; })()`);
    /* 无头时钟不一定按帧推进动画，按 currentTime 定到 45ms／180ms 量关键帧，
       测的是同一套 CSS 动画定义，不受无头时钟抖动影响。 */
    const ovOpen = await ev(`(function(){
      var ov=document.querySelector('.drawer-ov'), cs=getComputedStyle(ov);
      var a=ov.getAnimations({subtree:true}).filter(function(x){return x.animationName==='ovin'})[0];
      if(a) a.currentTime=45;
      var ps=getComputedStyle(ov,'::before');
      return {ovBg:cs.backgroundColor, ovAnim:cs.animationName, ovOp:cs.opacity,
        beforeBg:ps.backgroundColor, beforeAnim:ps.animationName,
        beforeOp:+ps.opacity, guard:document.documentElement.classList.contains('xz-drawer-open')};
    })()`);
    ok('D1 打开时 .drawer-ov 本身不铺遮罩、不挂 opacity 动画；::before 做 ovin 淡入',
      ovOpen.ovBg === 'rgba(0, 0, 0, 0)' && ovOpen.ovAnim === 'none' && ovOpen.ovOp === '1' &&
      ovOpen.beforeAnim === 'ovin' && ovOpen.beforeOp > 0.05 && ovOpen.beforeOp < 0.95 && ovOpen.guard, ovOpen);
    const ovSettled = await ev(`(function(){
      var ov=document.querySelector('.drawer-ov');
      ov.getAnimations({subtree:true}).filter(function(x){return x.animationName==='ovin'})
        .forEach(function(a){a.currentTime=200});
      var ps=getComputedStyle(ov,'::before');
      return {beforeOp:+ps.opacity, beforeBg:ps.backgroundColor};
    })()`);
    ok('D2 开到位后遮罩淡到 1 且底色是 --scrim', ovSettled.beforeOp > 0.95 && ovSettled.beforeBg !== 'rgba(0, 0, 0, 0)', ovSettled);

    await ev(`(function(){
      var ov=document.querySelector('.drawer-ov'); ov.classList.add('closing');
      return 1;
    })()`);
    const ovClose = await ev(`(function(){
      var ov=document.querySelector('.drawer-ov');
      ov.getAnimations({subtree:true}).filter(function(x){return x.animationName==='ovout'})
        .forEach(function(a){a.currentTime=90});
      var ps=getComputedStyle(ov,'::before');
      return {beforeAnim:ps.animationName, beforeOp:+ps.opacity, drawerAnim:getComputedStyle(ov.querySelector('.drawer')).animationName};
    })()`);
    ok('D3 关闭时 ::before 做 ovout 淡出（先淡再摘节点，不一帧跳亮）',
      ovClose.beforeAnim === 'ovout' && ovClose.beforeOp > 0.05 && ovClose.beforeOp < 0.95 && ovClose.drawerAnim === 'drout', ovClose);
    await ev(`XZ.closeDrawer(); 1`);
    await sleep(80);

    /* ---------- E. 键盘：Chrome 仍 0 次重合成，且不多排 pullRootBack ---------- */
    console.log('\n[E] Chrome 键盘跟手');
    await ev(`(function(){
      window.__kicks=0; window.__scrolls=0;
      new MutationObserver(function(){if(document.body.style.opacity==='0.999')window.__kicks++;})
        .observe(document.body,{attributes:true,attributeFilter:['style']});
      var orig=window.scrollTo.bind(window);
      window.scrollTo=function(){window.__scrolls++;return orig.apply(window,arguments)};
      var vv=window.visualViewport; window.__vvH=vv.height; window.__vvTop=0;
      Object.defineProperty(vv,'height',{configurable:true,get:function(){return window.__vvH-window.__kbPx}});
      Object.defineProperty(vv,'offsetTop',{configurable:true,get:function(){return window.__vvTop}});
      window.__kbPx=0;
      document.querySelector('#cxInput').focus();
      return 1;
    })()`);
    for (const px of [80, 140, 200, 260, 320, 388]) {
      await ev(`window.__kbPx=${px}; window.visualViewport.dispatchEvent(new Event('resize')); 1`);
      await sleep(35);
    }
    await sleep(250);
    const kbState = await ev(`({kicks:window.__kicks, scrolls:window.__scrolls, kb:XZ.viewport.keyboard(),
      css:getComputedStyle(document.documentElement).getPropertyValue('--xzk-kb').trim()})`);
    ok('E1 Chrome 点键盘 0 次 body 透明度重合成，让位仍算对',
      kbState.kicks === 0 && kbState.kb === 388 && kbState.css === '388px', kbState);
    ok('E2 键盘动画多拍里 pullRootBack 不每拍排（vvTop=0 时 0 次 scrollTo）', kbState.scrolls === 0, kbState);
    await ev(`window.__vvTop=40; window.visualViewport.dispatchEvent(new Event('resize')); 1`);
    let rise = 0;
    for (let i = 0; i < 10; i++) { rise = await ev(`window.__scrolls`); if (rise >= 1) break; await sleep(40); }
    ok('E3 反向对照：可视区真被顶起时仍立刻拉回', rise >= 1, { scrolls: rise });
    ok('E4 全程零异常', errs.length === 0, errs.slice(0, 3));
  } catch (e) {
    fail++;
    console.log('  ✗ 探针异常 → ' + (e && e.message || e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail ? 1 : 0);
  }
})();
