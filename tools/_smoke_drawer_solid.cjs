/* 序字卡 · 侧边栏去掉虚化 + 入场放缓（2026-12-27；2027-01-02 v579 再改顺滑）
   用户：「打开侧边栏的时候，莫名其妙有虚化效果，而且侧边栏出现的动画感觉非常突兀」；
   后又反馈「打开侧边栏时的动画感觉还是很突兀，不丝滑」。
   病根：① v475 把 .drawer 与内部四张卡换成高透玻璃（--drawer-glass 82% 透明 +
   blur(28px)，卡再各套 blur(20px)），底下聊天页透过抽屉成一片糊；
   ② v553 的 drawerin .32,.72,0,1 初始斜率 2.25：34ms 已走 46%、68ms 走 66%，
   后 70% 时间只挪最后 5%（甩一下再爬）；③ openDrawer 里首帧前 focus() 同步布局 ~27ms，
   点击到动起来空等 ~100ms。v579 换缓起缓收曲线 .32s cubic-bezier(.25,.1,.25,1)、
   translate3d + will-change、遮罩同曲线、焦点晚两帧给。
   守：
     S 静态：v553 段在 v475 之后；抽屉回不透明 --dw-bg、去 backdrop-filter、
       v579 覆盖入场曲线与合成层；四张卡去模糊/去高光；遮罩淡入；
       v375 防闪与 v542 ::before 淡入淡出规则照旧；data-glass=0 仍在；
       app.js 焦点后置（requestAnimationFrame 两帧）。
     R 运行期（430×900 真开抽屉）：
       R1 .drawer 背景不透明（alpha=1）、无 backdrop-filter、无玻璃渐变、新曲线 .32s；
       R2 内部四张卡 no backdrop-filter、background-image none；
       R3 遮罩 ::before 仍是 ovin 淡入、关场 ovout + 抽屉 drout 不变；
       R4 夜间主题 / 玻璃关都仍是实底（alpha=1、无模糊）；
       R5 零页面异常；
       R6 打开当拍不抢焦点，两帧后焦点落到抽屉（不卡首帧）。
       源码与 XZ_ROOT=dist 双跑。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const SRC = path.resolve(__dirname, '..');
const ROOT = path.resolve(process.env.XZ_ROOT || SRC);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-drawer-solid-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra !== undefined ? '  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); }
}
function alphaOf(c) {
  c = String(c || '').trim();
  if (c.indexOf('rgba(') === 0) { const p = c.slice(5, -1).split(','); return p.length >= 4 ? parseFloat(p[3]) : 1; }
  if (c.indexOf('rgb(') === 0) return 1;
  if (c.indexOf('color(') === 0) { const i = c.indexOf('/'); if (i < 0) return 1; let a = parseFloat(c.slice(i + 1, -1)); return isFinite(a) ? a : 1; }
  return NaN;
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });
function getJSON(port, p) {
  return new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, r => {
    let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej));
}

(function staticChecks() {
  const css = fs.readFileSync(path.join(SRC, 'css/muse-views.css'), 'utf8');
  const i475 = css.indexOf('v475 · 现代透明玻璃收口');
  const i553 = css.indexOf('v553 · 侧边栏去掉虚化');
  const v553 = i553 >= 0 ? css.slice(i553) : '';
  ok('S1 v553 段存在且排在 v475 玻璃段之后（靠后覆盖）', i475 > 0 && i553 > i475);
  ok('S2 抽屉回不透明浅灰白纸、去模糊、去玻璃渐变，恢复发丝边/侧影',
    /\.drawer\{[\s\S]{0,260}background-color:var\(--dw-bg\)/.test(v553) &&
    /\.drawer\{[\s\S]{0,260}background-image:none/.test(v553) &&
    /\.drawer\{[\s\S]{0,300}-webkit-backdrop-filter:none;\s*backdrop-filter:none/.test(v553) &&
    /\.drawer\{[\s\S]{0,260}box-shadow:var\(--shadow-side\)/.test(v553));
  ok('S3 入场动画放缓：drawerin .34s cubic-bezier(.32,.72,0,1)（旧的 .22,.8,.3,1 不再压在上面）',
    /\.drawer\{[\s\S]{0,340}animation:drawerin \.34s cubic-bezier\(\.32,\.72,0,1\)/.test(v553) &&
    /animation:drawerin \.34s cubic-bezier\(\.32,\.72,0,1\)/.test(css) &&
    css.indexOf('animation:drawerin .26s cubic-bezier(.22,.8,.3,1)') < i553);
  ok('S4 内部四张卡撤掉第二层模糊与玻璃高光，保留原有圆角/软影',
    /\.drawer-list > \.dw-top,\s*\.drawer-list \.dw-fn,\s*\.drawer \.dw-foot\{[\s\S]{0,220}background-image:none;[\s\S]{0,120}box-shadow:var\(--dw-card-shadow\);[\s\S]{0,140}backdrop-filter:none/.test(v553) &&
    /\.drawer-list \.dw-cbook\{[\s\S]{0,160}background-image:none;[\s\S]{0,120}box-shadow:0 6px 20px rgba\(32,32,32,\.05\);[\s\S]{0,140}backdrop-filter:none/.test(v553));
  ok('S5 遮罩淡入同步 .26s ease；v542 的 ::before 淡入淡出与 v375 防闪规则照旧',
    /\.drawer-ov::before\{animation:ovin \.26s ease both\}/.test(v553) &&
    /\.drawer-ov\{background:transparent;animation:none\}/.test(css) &&
    /\.drawer-ov\.closing::before\{animation:ovout \.18s ease both\}/.test(css) &&
    /html\.xz-drawer-open \.tb\{[\s\S]{0,160}backdrop-filter:none/.test(css) &&
    /\.drawer\{\s*-webkit-backface-visibility:hidden/.test(css));
  ok('S6 玻璃关（data-glass=0）规则仍在（特异度更高，照旧实底）',
    /html\[data-glass="0"\] \.drawer,/.test(css));
  const i579 = css.indexOf('v579 · 侧边栏入场更顺滑');
  const v579 = i579 >= 0 ? css.slice(i579) : '';
  const app = fs.readFileSync(path.join(SRC, 'js/app.js'), 'utf8');
  ok('S7 v579 在 v553 之后覆盖：缓起缓收 .32s、translate3d、遮罩同曲线、will-change，焦点两帧后给',
    i579 > i553 &&
    /\.drawer\{[\s\S]{0,120}animation:drawerin \.32s cubic-bezier\(\.25,\.1,\.25,1\)/.test(v579) &&
    /\.drawer\{[\s\S]{0,160}will-change:transform/.test(v579) &&
    /@keyframes drawerin\{from\{transform:translate3d\(-100%,0,0\)\}to\{transform:translate3d\(0,0,0\)\}\}/.test(v579) &&
    /\.drawer-ov::before\{animation:ovin \.26s cubic-bezier\(\.25,\.1,\.25,1\) both\}/.test(v579) &&
    /requestAnimationFrame\(function \(\) \{\s*requestAnimationFrame\(function \(\) \{[\s\S]{0,220}dwEl\.focus\(\{ preventScroll: true \}\)/.test(app));
})();

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : ext === '.json' ? 'application/json' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' }); fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON(devPort, '/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('没有可连的页面');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errors.push((d && d.exception && d.exception.description) || (d && d.text) || 'err');
      }
    });
    const send = (method, params) => new Promise((res, rej) => {
      const mid = ++id;
      waits.set(mid, m => m.error ? rej(new Error(method + ': ' + JSON.stringify(m.error))) : res(m.result));
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
      return r && r.result ? r.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true, screenWidth: 430, screenHeight: 900 });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?ds=' + Date.now() });
    for (let i = 0; i < 100; i++) { if (await ev(`!!(window.XZ && XZ.openDrawer && XZ.closeDrawer)`)) break; await sleep(150); }
    await ev(`(function(){ ['#boot','.hello','.gate'].forEach(function(s){var e=document.querySelector(s);if(e&&e.parentNode)e.parentNode.removeChild(e);}); return 1; })()`);
    await sleep(250);

    const readDrawer = `(function(){
      var d=document.querySelector('.drawer'), ov=document.querySelector('.drawer-ov');
      if(!d||!ov) return null;
      function cs(el){ var c=getComputedStyle(el); return {bg:c.backgroundColor,bgImg:c.backgroundImage,bf:c.backdropFilter||c.webkitBackdropFilter||'none',
        anim:c.animationName,dur:c.animationDuration,tf:c.animationTimingFunction,sh:c.boxShadow,will:c.willChange}; }
      var kids={}; ['.dw-top','.dw-cbook','.dw-fn','.dw-foot'].forEach(function(s){ var el=d.querySelector(s); if(el) kids[s]=cs(el); });
      var ps=getComputedStyle(ov,'::before');
      return {drawer:cs(d), kids:kids, ov:{bg:cs(ov).bg,anim:cs(ov).anim}, before:{bg:ps.backgroundColor,anim:ps.animationName,dur:ps.animationDuration},
        glass:document.documentElement.getAttribute('data-glass'), theme:document.documentElement.getAttribute('data-theme')||'day'};
    })()`;

    /* ---------- 白天 / 默认玻璃开 ---------- */
    const focusNow = await ev(`(function(){ XZ.openDrawer(); return document.activeElement === document.querySelector('.drawer'); })()`);
    await sleep(40);
    const day = await ev(readDrawer);
    ok('R1 抽屉实底不透明、无 backdrop-filter、无玻璃渐变，v579 新曲线 .32s 与 will-change 生效',
      day && alphaOf(day.drawer.bg) === 1 && day.drawer.bgImg === 'none' &&
      day.drawer.bf === 'none' && day.drawer.anim === 'drawerin' &&
      day.drawer.dur === '0.32s' && /cubic-bezier\(0\.25,\s*0\.1,\s*0\.25,\s*1\)/.test(day.drawer.tf) &&
      /transform/.test(day.drawer.will || ''),
      day && day.drawer);
    ok('R1b 打开当拍不抢焦点（焦点后置不卡首帧）', focusNow === false, focusNow);
    const kidNames = Object.keys(day.kids);
    ok('R2 内部四张卡全部去模糊、去玻璃高光（background-image none）',
      kidNames.length === 4 && kidNames.every(k => day.kids[k].bf === 'none' && day.kids[k].bgImg === 'none'),
      kidNames.map(k => k + ':' + day.kids[k].bf + '/' + day.kids[k].bgImg));
    const focusLater = await ev(`document.activeElement === document.querySelector('.drawer')`);
    ok('R6 两帧后焦点落到抽屉（键盘/读屏可及，不卡入场首帧）', focusLater === true, focusLater);
    const beforeOpen = await ev(`(function(){
      var ov=document.querySelector('.drawer-ov');
      var a=ov.getAnimations({subtree:true}).filter(function(x){return x.animationName==='ovin'})[0];
      if(a) a.currentTime=65;
      var ps=getComputedStyle(ov,'::before');
      return {anim:ps.animationName, op:+ps.opacity, bg:ps.backgroundColor};
    })()`);
    ok('R3 遮罩仍是 ::before ovin 淡入（.26s），中途透明度在 0~1 之间',
      beforeOpen.anim === 'ovin' && beforeOpen.op > 0.02 && beforeOpen.op < 0.98 && alphaOf(beforeOpen.bg) > 0.1, beforeOpen);
    const closeAnim = await ev(`(function(){
      var ov=document.querySelector('.drawer-ov'); ov.classList.add('closing');
      var d=ov.querySelector('.drawer');
      return {drawerAnim:getComputedStyle(d).animationName, beforeAnim:getComputedStyle(ov,'::before').animationName};
    })()`);
    ok('R3b 关闭态仍是抽屉 drout + 遮罩 ovout（未误伤原关场动画）',
      closeAnim.drawerAnim === 'drout' && closeAnim.beforeAnim === 'ovout', closeAnim);
    await ev(`XZ.closeDrawer(); 1`);
    await sleep(60);

    /* ---------- 夜间主题 ---------- */
    await ev(`document.documentElement.setAttribute('data-theme','night'); XZ.openDrawer(); 1`);
    await sleep(40);
    const night = await ev(readDrawer);
    ok('R4 夜间主题下抽屉与四张卡同样是实底、无模糊',
      night && alphaOf(night.drawer.bg) === 1 && night.drawer.bf === 'none' && night.drawer.bgImg === 'none' &&
      Object.keys(night.kids).length === 4 && Object.keys(night.kids).every(k => night.kids[k].bf === 'none' && night.kids[k].bgImg === 'none'),
      night && {bg: night.drawer.bg, bf: night.drawer.bf});
    await ev(`XZ.closeDrawer(); document.documentElement.removeAttribute('data-theme'); 1`);
    await sleep(60);

    /* ---------- 玻璃关 ---------- */
    await ev(`document.documentElement.setAttribute('data-glass','0'); XZ.openDrawer(); 1`);
    await sleep(40);
    const g0 = await ev(readDrawer);
    ok('R4b 玻璃关（data-glass=0）仍是实底、无模糊、无玻璃渐变',
      g0 && alphaOf(g0.drawer.bg) === 1 && g0.drawer.bf === 'none' && g0.drawer.bgImg === 'none' &&
      Object.keys(g0.kids).every(k => g0.kids[k].bf === 'none' && g0.kids[k].bgImg === 'none'),
      g0 && {bg: g0.drawer.bg, bf: g0.drawer.bf});
    await ev(`XZ.closeDrawer(); document.documentElement.setAttribute('data-glass','1'); 1`);
    await sleep(60);

    ok('R5 零页面异常', errors.length === 0, errors.slice(0, 3));
    /* 存一张实拍供对照 */
    try {
      await ev(`XZ.openDrawer(); 1`); await sleep(420);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      if (shot && shot.data) {
        const dir = path.join(SRC, '_shots/drawer_solid'); fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'after_430.png'), Buffer.from(shot.data, 'base64'));
      }
      await ev(`XZ.closeDrawer(); 1`);
    } catch (e) {}
  } catch (e) {
    fail++; console.log('  FAIL 探针异常 → ' + (e && e.stack || e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail ? 1 : 0);
  }
})();
