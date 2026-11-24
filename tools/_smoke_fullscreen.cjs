/* ===========================================================
   _smoke_fullscreen.cjs — 抽屉「全屏模式」的量具
   跑法：node tools/_smoke_fullscreen.cjs
   量五件事：
   1. 抽屉里确实有这一项，初始关；
   2. 点一下：开关状态 / html.xz-fs / localStorage 一起变；
   3. 宽视口下 .app 从 430px 设备壳变成铺满窗口（CSS 真生效）；
   4. 反向对照一：再点一下恢复窄壳，证明量具量得到回退；
   5. 反向对照二：把 toggle 换成空函数，点条目不再有任何变化，
      证明「抽屉没接线」这种回退抓得住。
   另：刷新后开关还在；原生全屏被授予时，Esc 退出会同步关掉开关。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-fs-smoke-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 1000, VH = 800;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let PORT = 0, pass = 0, fail = 0, skip = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function skipped(name, why) { skip++; console.log('  SKIP  ' + name + '  ' + why); }
function near(a, b, tol) { return Math.abs(Number(a) - Number(b)) <= (tol || 2); }

function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = '';
      r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });

    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id;
      waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_fs=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) { await sleep(250); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };
    const openDrawer = async () => {
      await ev('XZ.openDrawer()');
      for (let i = 0; i < 40; i++) {
        if (await ev(`!!document.querySelector('[data-k="fullscreen"]')`)) return;
        await sleep(100);
      }
      throw new Error('抽屉里没有全屏模式这一项');
    };
    const badge = () => ev(`document.querySelector('[data-k="fullscreen"] .fs-state').textContent`);
    const pressed = () => ev(`document.querySelector('[data-k="fullscreen"]').getAttribute('aria-pressed')`);
    const clickFS = () => ev(`document.querySelector('[data-k="fullscreen"]').click()`);
    const geo = () => ev(`(function(){var a=document.getElementById('app'),r=a.getBoundingClientRect(),c=getComputedStyle(a);
      return {w:Math.round(r.width),h:Math.round(r.height),l:Math.round(r.left),t:Math.round(r.top),radius:c.borderRadius,shadow:c.boxShadow};})()`);

    await nav();
    await ev(`localStorage.removeItem('xz-fullscreen')`);
    await nav();
    await openDrawer();

    console.log('\n[1] 抽屉里这一项存在，初始关');
    ok('全屏模式条目存在', await ev(`!!document.querySelector('[data-k="fullscreen"]')`));
    ok('初始徽标「关」', await badge() === '关', 'got=' + await badge());
    ok('初始 aria-pressed=false', await pressed() === 'false');
    ok('初始 XZ.fullscreenOn()=false', await ev(`XZ.fullscreenOn()`) === false);

    console.log('\n[2] 点一下：状态 / 类名 / 本机记忆一起走');
    await clickFS();
    await sleep(120);
    ok('XZ.fullscreenOn()=true', await ev(`XZ.fullscreenOn()`) === true);
    ok('html 挂上 xz-fs', await ev(`document.documentElement.classList.contains('xz-fs')`) === true);
    ok('徽标翻到「开」', await badge() === '开', 'got=' + await badge());
    ok('aria-pressed=true', await pressed() === 'true');
    ok('localStorage.xz-fullscreen=1', await ev(`localStorage.getItem('xz-fullscreen')`) === '1');

    console.log('\n[3] CSS 真铺满（宽视口的设备壳被拆掉）');
    let g = await geo();
    ok('宽度铺满视口', near(g.w, VW), 'w=' + g.w + ' expect=' + VW);
    ok('高度铺满视口', near(g.h, VH), 'h=' + g.h + ' expect=' + VH);
    ok('左边贴边', near(g.l, 0), 'left=' + g.l);
    ok('顶部贴边（没有桌面留白）', near(g.t, 0), 'top=' + g.t);
    ok('圆角归零', g.radius === '0px', 'radius=' + g.radius);
    ok('投影拆掉', g.shadow === 'none', 'shadow=' + g.shadow);

    console.log('\n[4] 反向对照：再点一下恢复窄壳');
    await clickFS();
    await sleep(120);
    ok('类名撤掉', await ev(`!document.documentElement.classList.contains('xz-fs')`));
    ok('徽标回到「关」', await badge() === '关');
    ok('本机记忆=0', await ev(`localStorage.getItem('xz-fullscreen')`) === '0');
    g = await geo();
    ok('宽度回到 430 设备壳', near(g.w, 430), 'w=' + g.w);
    ok('左侧回到居中位置', near(g.l, (VW - 430) / 2), 'left=' + g.l);
    ok('顶部回到 18px 留白', near(g.t, 18), 'top=' + g.t);

    console.log('\n[5] 反向对照：复刻「抽屉没接线」');
    await ev(`window.__fsOrig = XZ.toggleFullscreen; window.__fsCalls = 0;
      XZ.toggleFullscreen = function(){ window.__fsCalls++; };`);
    try {
      await clickFS();
      await sleep(120);
      ok('点击确实落到这一项', await ev(`window.__fsCalls`) >= 1, 'calls=' + await ev(`window.__fsCalls`));
      ok('空实现下徽标不变（量具抓得到没接线）', await badge() === '关');
      ok('空实现下不挂类名', await ev(`!document.documentElement.classList.contains('xz-fs')`));
    } finally {
      await ev(`XZ.toggleFullscreen = window.__fsOrig; delete window.__fsOrig;`);
    }
    await clickFS();
    await sleep(120);
    ok('接线恢复后重新生效', await ev(`XZ.fullscreenOn()`) === true && await badge() === '开');

    console.log('\n[6] 刷新后开关还在');
    await nav();
    await openDrawer();
    ok('刷新后仍是开', await ev(`XZ.fullscreenOn()`) === true);
    ok('刷新后徽标仍是「开」', await badge() === '开', 'got=' + await badge());
    g = await geo();
    ok('刷新后仍是铺满', near(g.w, VW), 'w=' + g.w);

    console.log('\n[7] 原生全屏被收走时同步开关（无头不一定授予）');
    await clickFS();  /* 先关掉，免得带着开态做真实点击 */
    await sleep(120);
    const rect = await ev(`(function(){var r=document.querySelector('[data-k="fullscreen"]').getBoundingClientRect();
      return {x:Math.round(r.left+r.width/2), y:Math.round(r.top+r.height/2)};})()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
    await sleep(500);
    const nativeOn = await ev(`!!(document.fullscreenElement || document.webkitFullscreenElement)`);
    if (!nativeOn) {
      skipped('Esc 同步', '无头 Chrome 未授予原生全屏；CSS 兜底路径已覆盖');
      await ev(`XZ.setFullscreen(false)`);
    } else {
      ok('真实点击确实进了原生全屏', true);
      await ev(`document.exitFullscreen()`);
      await sleep(400);
      ok('原生退出后开关同步关', await ev(`XZ.fullscreenOn()`) === false);
      ok('原生退出后徽标同步关', await badge() === '关');
      ok('原生退出后记忆=0', await ev(`localStorage.getItem('xz-fullscreen')`) === '0');
    }

    console.log('\n结果：PASS ' + pass + '  FAIL ' + fail + '  SKIP ' + skip);
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error('\n量具异常：' + (e && e.stack || e));
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
})();
