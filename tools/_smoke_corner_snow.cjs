/* ===========================================================
   _smoke_corner_snow.cjs — 批量导入不再缺角 · 回前台/切页后雪景自愈（2026-12-09）
   用户（荣耀 GT90）：
     ① 「日历留言和问一问批量导入全都缺角」——批量导入那块 textarea 的
        `border-radius:999px` 在 266×179 的盒子上被钳成 rx≈133／ry≈89 的胶囊：
        第一行行首被削、底边横线只剩中间一段弧，读作「四个角都没了、字也不全」。
        （「日历留言」那一半是 0.3.599 已修的 `.msg.daily` 裁切；APK 还是 0.3.598，
         所以新包要一起装。）
     ② 「有时候切换其他功能回来下雪会自动停」「长时间挂后台切回来也会停」——
        雪／雨是 infinite CSS 动画，被 html[data-hidden] / .xz-layer-open /
        .xz-turning 三枚状态位按着；死位没人摘就永久停在半帧。

   守这些：
     A 源码：textarea 圆角归零；app.js 有层栈自愈＋resumeWeather＋
        pageshow/focus/resume/pointerdown 与「后台 >15s 就 force」；
        winter.js 有 resume(force) 且走 dropLayer()+ensure()。
     B 运行期：批量导入框圆角 0，首行行首能点中；反向注回 999px 立刻点不到。
     C 运行期：下雪时 flake 动画 running；注入三枚死位＋一条死层条目后
        reconcile/resumeWeather 把类摘干净、天气层重挂、动画回到 running；
        反向对照：真弹层开着时 resume 不动它（正常暂停）。
     D 运行期：模拟后台 hidden→visible 后 data-hidden 摘掉、雪景 running。
   跑法：node tools/_smoke_corner_snow.cjs        （加 XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = path.join(ROOT, process.env.XZ_SERVE === 'dist' ? 'dist' : '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-cornersnow-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

console.log('\n[A] 源码');
const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const winter = fs.readFileSync(path.join(ROOT, 'js/winter.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
/* 静态判据只看声明，不看注释：那条注释里写着「原来是 999px」，直接扫全文会误红。 */
const cssNoCmt = css.replace(/\/\*[\s\S]*?\*\//g, '');
ok('批量导入 textarea 不再用 999px 胶囊圆角', /\.ask-batch-ta\{[^}]*border-radius:0\b/.test(cssNoCmt) && !/\.ask-batch-ta\{[^}]*border-radius:999/.test(cssNoCmt));
ok('app.js 有层栈自愈与 layerCount', /function reconcileLayers\(\)/.test(app) && /XZ\.layerCount = function/.test(app));
ok('resumeWeather 收 data-hidden / xz-turning 并调 season.resume',
  /function resumeWeather\(force\)/.test(app) && /removeAttribute\('data-hidden'\)/.test(app) &&
  /XZ\.season\.resume\(!!force\)/.test(app));
ok('后台超过 15 秒就 force 重挂', /awayFor > 15000/.test(app));
ok('pageshow / focus / resume / pointerdown 都接自愈',
  /addEventListener\('pageshow'/.test(app) && /addEventListener\('focus'/.test(app) &&
  /addEventListener\('resume'/.test(app) && /addEventListener\('pointerdown'/.test(app));
ok('换页 380ms 后自愈一次（晚于 280ms 转场收尾）', /setTimeout\(function \(\) \{ resumeWeather\(false\); \}, 380\)/.test(app));
ok('winter.js 的 resume(force) 走 dropLayer()+ensure()',
  /function resume\(force\)/.test(winter) && /dropLayer\(\);\s*\n\s*ensure\(t\);/.test(winter));
ok('resume 已导出（XZ.season.resume）', /resume: resume,/.test(winter));
ok('正常暂停位仍在（弹层/后台/过渡仍会定帧）',
  /\.xz-layer-open \.atmo \*\{animation-play-state:paused/.test(fs.readFileSync(path.join(ROOT, 'css/winter.css'), 'utf8')));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = decodeURIComponent(u.pathname);
    if (p === '/' || !p) p = '/index.html';
    const fp = path.join(SERVE, p);
    fs.readFile(fp, (e, b) => {
      if (e) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
      res.end(b);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=393,852', 'about:blank'], { stdio: 'ignore' });
  const errs = [];
  let ws;
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) {
      try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!dp) await sleep(150);
    }
    const gj = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: dp, path: p }, (r) => {
        let s = ''; r.on('data', (d) => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    ws = new WebSocket((list || []).find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.text);
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const m = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (m.result && m.result.exceptionDetails) throw new Error('JS ' + JSON.stringify(m.result.exceptionDetails.text));
      return m.result && m.result.result && m.result.result.value;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 2, mobile: true });
    const URLX = 'http://127.0.0.1:' + PORT + '/index.html';
    await send('Page.navigate', { url: URLX + '?_t=' + Date.now() + '#/home' });
    await sleep(1600);
    await ev(`(function(){ var raw=JSON.parse(localStorage.getItem('xuzika-v1')||'{}');
      raw.contacts=[{id:'c0',name:'啥鸟',sign:'',avatar:'',status:''}]; raw.activeChat='c0';
      raw.settings=raw.settings||{}; raw.settings.weather='snow'; raw.settings.season='winter';
      localStorage.setItem('xuzika-v1', JSON.stringify(raw)); return 1; })()`);
    await send('Page.navigate', { url: URLX + '?_t=' + Date.now() + '#/home' });
    await sleep(1800);
    await ev(`(function(){ document.querySelectorAll('.hello,.hello-ov,.ov.hello').forEach(function(e){ e.remove(); });
      try{ XZ.splash&&XZ.splash.hide&&XZ.splash.hide(); }catch(e){} return 1; })()`);
    await sleep(600);

    console.log('\n[B] 批量导入的框');
    await ev(`(function(){ try{ document.querySelectorAll('.hello,.hello-ov,.ov.hello').forEach(function(e){ e.remove(); }); }catch(e){}
      try { XZ.Ask.open(); } catch(e) { return 'ERR '+e.message; } return 1; })()`);
    await sleep(700);
    await ev(`(function(){ document.querySelectorAll('.hello,.hello-ov,.ov.hello').forEach(function(e){ e.remove(); });
      var b=document.querySelector('#askBatchBtn'); if(b) b.click(); return !!b; })()`);
    await sleep(500);
    const taInfo = await ev(`(function(){
      var ta=document.querySelector('#askBatchTa'); if(!ta) return null;
      ta.value=['第一个答案','第二个答案','第三个答案'].join(String.fromCharCode(10));
      var r=ta.getBoundingClientRect(), cs=getComputedStyle(ta);
      return { radius: cs.borderTopLeftRadius, overflow: cs.overflow, x: r.left, y: r.top, w: r.width, h: r.height };
    })()`);
    ok('批量框画出来了', !!taInfo, taInfo);
    if (taInfo) {
      ok('圆角已归零（不再被钳成胶囊）', parseFloat(taInfo.radius) === 0, taInfo.radius);
      const hitBox = await ev(`(function(){
        var ta=document.querySelector('#askBatchTa');
        var r=ta.getBoundingClientRect();
        var e=document.elementFromPoint(Math.round(r.left+14), Math.round(r.top+18));
        return e ? (e.id || e.className || e.tagName) : 'none';
      })()`);
      ok('首行行首在编辑区内（没被裁掉）', /askBatchTa/.test(String(hitBox)), hitBox);
      /* 反向对照：把 999px 注回去，同一行首必须点不到。 */
      await ev(`(function(){ var st=document.createElement('style'); st.id='taBug';
        st.textContent='#askBatchTa{border-radius:999px!important}'; document.head.appendChild(st); return 1; })()`);
      await sleep(150);
      const hitBug = await ev(`(function(){
        var ta=document.querySelector('#askBatchTa');
        var r=ta.getBoundingClientRect();
        var e=document.elementFromPoint(Math.round(r.left+14), Math.round(r.top+18));
        return e ? (e.id || e.className || e.tagName) : 'none';
      })()`);
      ok('反向对照：注回 999px 后首行行首点不到', !/askBatchTa/.test(String(hitBug)), hitBug);
      await ev(`(function(){ var st=document.getElementById('taBug'); if(st) st.remove(); return 1; })()`);
    }
    await ev(`(function(){ try{ XZ.Ask.close(); }catch(e){} return 1; })()`);
    await sleep(300);

    console.log('\n[C] 雪景自愈');
    ok('下雪层与雪花都在', await ev(`!!document.querySelector('.atmo') && document.querySelectorAll('.atmo .flake').length > 0`),
      await ev(`document.querySelectorAll('.atmo .flake').length`));
    ok('雪花动画在跑', await ev(`(function(){ var f=document.querySelector('.atmo .flake'); if(!f) return false;
      var a=(f.getAnimations()||[])[0]; return !!a && a.playState === 'running'; })()`));
    /* 注入三枚死位 + 一条节点已摘的层条目 */
    const injected = await ev(`(function(){
      var d=document.createElement('div'); d.className='dead-layer-probe';
      XZ.pushLayer(function(){}, d);
      d.remove();
      document.documentElement.classList.add('xz-layer-open');
      document.documentElement.classList.add('xz-turning');
      document.documentElement.setAttribute('data-hidden','1');
      return { layers: XZ.layerCount(), cls: document.documentElement.className.indexOf('xz-layer-open') >= 0 };
    })()`);
    ok('死层条目已进栈（前提）', injected.layers === 1 && injected.cls, injected);
    ok('reconcileLayers 剔掉死条目并对齐类', await ev(`(function(){
      var n = XZ.reconcileLayers();
      return n === 0 && !document.documentElement.classList.contains('xz-layer-open');
    })()`));
    const before = await ev(`document.querySelector('.atmo') === null ? 'none' : 1`);
    const resumed = await ev(`(function(){ var before = document.querySelector('.atmo');
      var did = XZ.resumeWeather(true);
      var after = document.querySelector('.atmo');
      return { did: did, rebuilt: before !== after,
        hidden: document.documentElement.hasAttribute('data-hidden'),
        turning: document.documentElement.classList.contains('xz-turning'),
        play: (function(){ var f=document.querySelector('.atmo .flake'); if(!f) return '';
          var a=(f.getAnimations()||[])[0]; return a ? a.playState : ''; })() };
    })()`);
    ok('resumeWeather 摘掉 data-hidden 与残留 xz-turning',
      resumed && !resumed.hidden && !resumed.turning, resumed);
    ok('天气层被重挂，雪花动画回到 running', resumed && resumed.rebuilt && resumed.play === 'running', resumed);
    /* 反向对照：真弹层开着时不许动（正常暂停） */
    await ev(`(function(){ XZ.sheet('探针','<p>层开着</p>',function(){}); return 1; })()`);
    await sleep(350);
    const rev = await ev(`(function(){
      var did = XZ.season.resume(false);
      return { did: did, cls: document.documentElement.classList.contains('xz-layer-open'),
        play: (function(){ var f=document.querySelector('.atmo .flake'); if(!f) return '';
          var a=(f.getAnimations()||[])[0]; return a ? a.playState : ''; })() };
    })()`);
    ok('反向对照：弹层开着时 resume 不动、雪保持暂停',
      rev && rev.did === false && rev.cls && rev.play === 'paused', rev);
    await ev(`XZ.closeSheet()`);
    await sleep(350);
    ok('关层后雪花自己恢复（CSS 位摘掉即接着落）', await ev(`(function(){
      var f=document.querySelector('.atmo .flake'); if(!f) return false;
      var a=(f.getAnimations()||[])[0]; return !!a && a.playState === 'running'; })()`));

    console.log('\n[D] 后台 hidden → visible');
    const vis = await ev(`(function(){
      var hidden = true;
      try {
        Object.defineProperty(document, 'hidden', { configurable: true, get: function(){ return hidden; } });
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: function(){ return hidden ? 'hidden' : 'visible'; } });
      } catch (e) { return 'DEFINE_FAIL'; }
      document.dispatchEvent(new Event('visibilitychange'));
      var off = document.documentElement.hasAttribute('data-hidden');
      hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
      return { hiddenSet: off, hiddenCleared: !document.documentElement.hasAttribute('data-hidden'),
        cls: document.documentElement.className };
    })()`);
    ok('模拟后台：data-hidden 挂上再摘掉', vis && vis.hiddenSet && vis.hiddenCleared, vis);
    await sleep(300);
    ok('回前台后雪花动画 running', await ev(`(function(){
      var f=document.querySelector('.atmo .flake'); if(!f) return false;
      var a=(f.getAnimations()||[])[0]; return !!a && a.playState === 'running'; })()`));

    console.log('\n[D2] 换页只搬家、不重建（雪相位不跳）');
    await ev(`(function(){ window.__atmoBefore = document.querySelector('.atmo'); return !!window.__atmoBefore; })()`);
    await ev(`XZ.go('cards')`);
    await sleep(900);
    await ev(`XZ.go('home')`);
    await sleep(1000);
    ok('换页来回后 .atmo 仍是同一个节点', await ev(`!!window.__atmoBefore && window.__atmoBefore === document.querySelector('.atmo')`));
    ok('换页回来雪花仍在跑', await ev(`(function(){
      var f=document.querySelector('.atmo .flake'); if(!f) return false;
      var a=(f.getAnimations()||[])[0]; return !!a && a.playState === 'running'; })()`));

    console.log('\n[E] 控制台');
    ok('零异常', errs.length === 0, errs.slice(0, 3));
    const sc = await send('Page.captureScreenshot', { format: 'png' });
    if (sc.result && sc.result.data) {
      const dir = path.join(ROOT, '_shots', 'probe');
      try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
      fs.writeFileSync(path.join(dir, 'corner_snow_393.png'), Buffer.from(sc.result.data, 'base64'));
      console.log('  截图：_shots/probe/corner_snow_393.png');
    }
  } catch (e) {
    fail++;
    console.log('  FAIL  异常：' + (e && e.message));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { srv.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL\n');
  process.exit(fail ? 1 : 0);
})();
