/* ===========================================================
   _smoke_app_height_dvh.cjs — 老内核没有 dvh 时，壳高不许塌成 auto
   ------------------------------------------------------------
   用户（真我 GT Neo 闪速版 · APK 与网页同现）：
     ① 聊天页只画上半屏，下面半屏是空的（图一）；
     ② 从侧边栏进设置，页面滑不动，下面几行永远看不到（图二）。

   病根：`.app{height:100vh;height:calc(100dvh - var(--xzk-kb,0px))}`。
   冷门但致命的一条 CSS 语义——**声明里带 var() 时，解析期不做校验**：
      · 不带 var：`height:calc(100qqq - 0px)` 解析期就无效 → 丢弃 → 退回上一条 100vh；
      · 带 var：解析期先存着，**计算期**替换完才发现 `dvh` 这个单位不认识
        → 整条声明作废成 unset → height 回 initial（auto），**不会**退回 100vh。
   于是 `.app` 变成「按内容撑高」：
      · 聊天页内容矮 → 只占上半屏；
      · 设置页内容比屏高 → .vbody 没有溢出量（clientHeight=scrollHeight）、
        body 又是 overflow:hidden → 整页滑不动。
   （同一句在桌面 Chrome 上量不出来：它认识 dvh。）

   守：
     A. 源码：每一处「dvh ＋ var()」都必须落在 @supports (height:100dvh) 里；
        基段/桌面档/xz-fs 档/面板上限/外卖面板/.gate 六处都在。
     B. 老内核模拟（把 @supports 条件与所有 100dvh 换成不认识的 100qqq）：
        聊天页壳高＝视口高、底栏贴底；设置页 .vbody 有溢出且滚得动；
        面板 max-height 仍是 px（上限没丢）。
     C. 反向对照（把 @supports 外壳拆掉，复原改前的写法）：
        聊天页壳高塌到内容高、设置页 clientHeight==scrollHeight 滚不动
        —— 复刻用户那两张图，证明这套判据真的量得出这个病。
   ============================================================ */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8978;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-apph-' + Date.now());
const VW = 360, VH = 800;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '');
}
/* 扫一遍 CSS：凡是「一条声明里既有 100dvh 又有 var(」的，都必须被
   @supports (height:100dvh){ … } 包住。用花括号深度判归属。 */
function unguardedDvh(css) {
  const text = stripComments(css);
  const bad = [];
  let depth = 0, guards = [];      /* 每层是不是 @supports (height:100dvh) 的外壳 */
  let declStart = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '{') {
      const head = text.slice(declStart, i);
      guards.push(/@supports\s*\(\s*height\s*:\s*100dvh\s*\)\s*$/.test(head));
      depth++;
      declStart = i + 1;
    } else if (ch === '}') {
      const decl = text.slice(declStart, i);
      if (/100dvh/.test(decl) && /var\(/.test(decl) && !guards.some(Boolean)) bad.push(decl.trim().slice(0, 80));
      guards.pop();
      depth--;
      declStart = i + 1;
    }
  }
  return bad;
}
function poison(css) {
  return css
    .replace(/@supports\s*\(\s*height\s*:\s*100dvh\s*\)/g, '@supports (height:100qqq)')
    .replace(/100dvh/g, '100qqq');
}
/* 反向对照：把 @supports 外壳拆掉（内容留在原地），复原改前的写法 */
function unwrapGuards(css) {
  const open = '@supports (height:100dvh){';
  let out = css;
  for (let guard = 0; guard < 40; guard++) {
    const i = out.indexOf(open);
    if (i < 0) break;
    let d = 0, j = i + open.length - 1;
    for (; j < out.length; j++) {
      if (out[j] === '{') d++;
      else if (out[j] === '}') { d--; if (d === 0) break; }
    }
    out = out.slice(0, i) + out.slice(i + open.length, j) + out.slice(j + 1);
  }
  return out;
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  const muse = fs.readFileSync(path.join(ROOT, 'css/muse.css'), 'utf8');
  const views = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');

  console.log('\n=== A. 源码：dvh 不许裸奔（带 var() 时算不准就成 auto） ===');
  const badM = unguardedDvh(muse), badV = unguardedDvh(views);
  ok('muse.css 没有裸的 dvh＋var()', badM.length === 0, badM.join(' | '));
  ok('muse-views.css 没有裸的 dvh＋var()', badV.length === 0, badV.join(' | '));
  ok('基段 .app 先给 100vh', /\.app\{[^}]*height:100vh;[^}]*\}/.test(stripComments(muse)));
  ok('基段 .app 的 dvh 在 @supports 里',
    /@supports \(height:100dvh\)\{\s*\.app\{height:min\(calc\(100dvh - var\(--xzk-kb,0px\)\),100%\)\}/.test(stripComments(muse)));
  ok('桌面档 .app 的 dvh 在 @supports 里',
    /@supports \(height:100dvh\)\{\s*\.app\{height:min\(calc\(100dvh - 36px - var\(--xzk-kb,0px\)\),100%\)\}/.test(stripComments(muse)));
  ok('xz-fs 档的 dvh 在 @supports 里',
    /@supports \(height:100dvh\)\{\s*html\.xz-fs \.app\{height:min\(calc\(100dvh - var\(--xzk-kb,0px\)\),100%\)\}/.test(stripComments(muse)));
  ok('面板上限先给 100vh 兜底', /max-height:min\(var\(--cx-panel-h,48vh\),calc\(100vh - var\(--xzk-kb,0px\) - 150px\)\)/.test(stripComments(views)));
  ok('.gate 先给 100vh 兜底并钳进包含块',
    /\.gate\{\s*height:min\(calc\(100vh - var\(--xzk-kb,0px\)\),100%\);/.test(stripComments(views)) &&
    /\.gate\{height:min\(calc\(100dvh - var\(--xzk-kb,0px\)\),100%\)\}/.test(stripComments(views)));

  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    await sleep(600);
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) { }
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) { }
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 120; i++) {
      if (await ev(`typeof XZ==='object' && !!document.querySelector('.view.cx')`)) { await sleep(350); break; }
      await sleep(150);
    }
    await ev(`(function(){['boot','hello'].forEach(function(k){var e=document.getElementById(k);if(e)e.remove();});
      document.querySelectorAll('.gate,.confirm,.care-rest').forEach(function(e){e.remove()});return true;})()`);

    /* 把四张样式表按原顺序重注入（可改装），再关掉 <link> */
    const inject = async (transform) => {
      await ev(`(function(){
        if(!window.__xzCssOrig){
          var ls=[].slice.call(document.querySelectorAll('link[rel="stylesheet"]'));
          window.__xzCssOrig=ls.map(function(l){return {href:l.href, ok:!!l.sheet};});
          window.__xzCssLinks=ls;
        }
        return true;})()`);
      const sheets = await ev(`Promise.all(window.__xzCssLinks.map(function(l){
        return fetch(l.href).then(function(r){return r.text();}).catch(function(){return '';});}))`);
      const css = sheets.map(transform);
      await ev(`(function(){
        [].forEach.call(document.querySelectorAll('style[data-xz-emu]'),function(e){e.remove();});
        window.__xzCssLinks.forEach(function(l){l.disabled=true;});
        var host=document.head;
        window.__xzCssEmu=${JSON.stringify(css)}.map(function(t){
          var s=document.createElement('style');s.setAttribute('data-xz-emu','1');s.textContent=t;host.appendChild(s);return true;});
        return true;})()`);
      await sleep(350);
    };
    const measure = () => `(function(){
      function rc(sel){var el=document.querySelector(sel);if(!el)return null;var r=el.getBoundingClientRect();
        return {t:Math.round(r.top),b:Math.round(r.bottom),h:Math.round(r.height)};}
      var app=document.querySelector('.app'), bd=document.querySelector('.vbody');
      var before=bd?bd.scrollTop:0; if(bd){bd.scrollTop=9999;}
      var after=bd?bd.scrollTop:0; if(bd){bd.scrollTop=before;}
      var probe=document.createElement('div'); probe.className='stk-panel'; probe.style.display='none';
      document.body.appendChild(probe);
      var pmh=getComputedStyle(probe).maxHeight; probe.remove();
      return {appH:Math.round(app.getBoundingClientRect().height), appCss:getComputedStyle(app).height,
        inner:window.innerHeight, composer:rc('.cx .composer'),
        bdCH:bd?bd.clientHeight:null, bdSH:bd?bd.scrollHeight:null, canScroll:after>before+2,
        panelMax:pmh};
    })()`;

    console.log('\n=== B. 老内核模拟（当前 CSS）：壳高必须还是整屏 ===');
    await inject(poison);
    const chatB = await ev(measure());
    ok('聊天页壳高＝视口高', !!chatB && Math.abs(chatB.appH - chatB.inner) <= 2,
      chatB && (chatB.appH + ' vs ' + chatB.inner));
    ok('聊天页壳高不是 auto', !!chatB && /px$/.test(chatB.appCss), chatB && chatB.appCss);
    ok('底栏贴在壳底（距底 10px 上下）', !!chatB && Math.abs((chatB.appH - chatB.composer.b) - 10) <= 3,
      chatB && (chatB.appH - chatB.composer.b));
    ok('面板上限仍在（不是 none）', !!chatB && /px$/.test(chatB.panelMax), chatB && chatB.panelMax);
    await ev(`XZ.go('settings')`);
    await sleep(500);
    const setB = await ev(measure());
    ok('设置页壳高＝视口高', !!setB && Math.abs(setB.appH - setB.inner) <= 2, setB && (setB.appH + ' vs ' + setB.inner));
    ok('设置页正文有溢出量（要滚）', !!setB && setB.bdSH > setB.bdCH + 40, setB && (setB.bdCH + ' / ' + setB.bdSH));
    ok('设置页滚得动', !!setB && setB.canScroll === true);

    console.log('\n=== C. 反向对照（拆掉 @supports 守卫＝改前的写法）：必须复刻那两张图 ===');
    await ev(`XZ.go('home')`);
    await sleep(400);
    await inject(poison);
    await ev(`(function(){
      [].forEach.call(document.querySelectorAll('style[data-xz-emu]'),function(e){e.remove();});
      window.__xzCssLinks.forEach(function(l){l.disabled=true;});
      return true;})()`);
    await inject((css) => poison(unwrapGuards(css)));
    const chatC = await ev(measure());
    ok('聊天页壳高塌成内容高（< 六成视口）', !!chatC && chatC.appH < chatC.inner * 0.6,
      chatC && (chatC.appH + ' / ' + chatC.inner));
    /* getComputedStyle 的 height 拿到的是 used 值（auto 也会给出 px），
       所以这里比「修好与没修好两组壳高差」——同一个视口、同一页，差就是病。 */
    ok('壳高与修好后相差 > 400px（auto 的后果）', !!chatC && !!chatB && (chatB.appH - chatC.appH) > 400,
      chatC && chatB && (chatC.appH + ' → ' + chatB.appH));
    ok('面板上限丢了（none）', !!chatC && chatC.panelMax === 'none', chatC && chatC.panelMax);
    await ev(`XZ.go('settings')`);
    await sleep(500);
    const setC = await ev(measure());
    ok('设置页没有溢出量（正文撑到满）', !!setC && Math.abs(setC.bdSH - setC.bdCH) <= 1, setC && (setC.bdCH + ' / ' + setC.bdSH));
    ok('设置页滚不动', !!setC && setC.canScroll === false);
    ok('设置页壳比屏还高（内容撑的）', !!setC && setC.appH > setC.inner, setC && (setC.appH + ' / ' + setC.inner));

    console.log('\n=== D. 异常 ===');
    ok('零 JS 异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { ws && ws.close(); } catch (e) { }
    try { chrome.kill(); } catch (e) { }
    try { server.kill(); } catch (e) { }
  }
  console.log('\n== ' + pass + ' 过 / ' + fail + ' 红 ==');
  process.exit(fail ? 1 : 0);
})();
