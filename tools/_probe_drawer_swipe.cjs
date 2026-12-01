/* ===========================================================
   _probe_drawer_swipe.cjs — 抽屉侧滑探针（2026-11-26）
   跑法：NODE_PATH=<ws 所在目录> node tools/_probe_drawer_swipe.cjs（自起 8805）
   用移动端触摸事件真滑一次，看当前 attachDrawerSwipe 是否接管；
   同时插桩 window.XZBack.setCanBack，看抽屉打开时原生返回是否知道有层可撤。
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..', process.env.XZ_WWW || '');
const PORT = 8805;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-dw-swipe-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const VW = 430, VH = 900;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && /index\.html/.test(t.url)) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });

    const token = String(Date.now());
    await send('Page.navigate', { url: BASE + '?_p=' + token + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(token)})>=0 && typeof XZ==='object' && !!document.querySelector('.view.cx')`);
      if (ready) { await ev(`(function(){var b=document.querySelector('#boot');if(b)b.remove();return true;})()`); await sleep(350); break; }
      await sleep(150);
    }

    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.__xzCanBack=null;
        window.XZBack={setCanBack:function(v){window.__xzCanBack=!!v;}};
        window.__evlog=[];
        document.addEventListener('pointerdown',function(e){window.__evlog.push('pd:'+e.pointerType);},true);
        document.addEventListener('pointermove',function(e){if(window.__evlog.filter(function(s){return s==='pm';}).length<3)window.__evlog.push('pm');},true);
        document.addEventListener('pointercancel',function(e){window.__evlog.push('pc');},true);
        document.addEventListener('touchstart',function(){window.__evlog.push('ts');},true);
        document.addEventListener('touchmove',function(){window.__evlog.push('tm');},true);`
    });
    await send('Page.navigate', { url: BASE + '?_p=' + token + 'b#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`typeof XZ==='object' && !!document.querySelector('.view.cx')`);
      if (ready) { await ev(`(function(){var b=document.querySelector('#boot');if(b)b.remove();return true;})()`); await sleep(350); break; }
      await sleep(150);
    }

    console.log('\nA. 抽屉打开时原生返回状态');
    await ev(`XZ.openDrawer(); true`);
    await sleep(350);
    ok('A1 抽屉真开着', await ev(`!!document.querySelector('.drawer-ov .drawer')`));
    ok('A2 原生获知有层可撤', (await ev(`window.__xzCanBack`)) === true, 'got ' + await ev(`String(window.__xzCanBack)`));
    ok('A3 __xzBack 能撤抽屉', await ev(`window.__xzBack() === true`));
    await sleep(300);
    ok('A3b 反向动画后节点真摘掉', await ev(`!document.querySelector('.drawer-ov')`));

    console.log('\nB. 真触摸左推（从抽屉中部起手）');
    await ev(`window.__evlog=[]; XZ.openDrawer(); true`);
    await sleep(350);
    const touch = (type, x, y) => send('Input.dispatchTouchEvent', {
      type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }]
    });
    await touch('touchStart', 300, 400);
    for (let x = 290; x >= 40; x -= 25) { await touch('touchMove', x, 400); await sleep(16); }
    await touch('touchEnd', 40, 400);
    await sleep(350);
    const log = await ev(`JSON.stringify(window.__evlog)`);
    console.log('  事件序列: ' + log);
    ok('B1 触摸事件确实到了页面', /ts/.test(log) && /tm/.test(log));
    ok('B2 左推把抽屉关了', await ev(`!document.querySelector('.drawer-ov')`), 'log=' + log);

    console.log('\nC. 真触摸从最左边缘起手');
    await ev(`window.__evlog=[]; XZ.openDrawer(); true`);
    await sleep(350);
    await touch('touchStart', 4, 400);
    for (let x = 4; x >= -200; x -= 25) { await touch('touchMove', x, 400); await sleep(16); }
    await touch('touchEnd', -200, 400);
    await sleep(350);
    console.log('  事件序列: ' + await ev(`JSON.stringify(window.__evlog)`));
    ok('C1 边缘左推也能关', await ev(`!document.querySelector('.drawer-ov')`));

    console.log('\nD. 小幅左推应回弹，不误关');
    await ev(`XZ.openDrawer(); true`);
    await sleep(350);
    await touch('touchStart', 300, 400);
    for (let x = 290; x >= 270; x -= 10) { await touch('touchMove', x, 400); await sleep(16); }
    await touch('touchEnd', 270, 400);
    await sleep(350);
    ok('D1 小幅推开着', await ev(`!!document.querySelector('.drawer-ov .drawer')`));
    ok('D2 回弹后没留内联位移', await ev(`!document.querySelector('.drawer').style.transform`));
    await ev(`XZ.closeDrawer(); true`);
    await sleep(250);

    console.log('\nE. 竖向滑动让回列表，不误关');
    await ev(`XZ.openDrawer(); true`);
    await sleep(350);
    await touch('touchStart', 300, 500);
    for (let y = 480; y >= 260; y -= 25) { await touch('touchMove', 300, y); await sleep(16); }
    await touch('touchEnd', 300, 260);
    await sleep(350);
    ok('E1 竖滑抽屉仍开着', await ev(`!!document.querySelector('.drawer-ov .drawer')`));
    await ev(`XZ.closeDrawer(); true`);
    await sleep(250);

    console.log('\nF. 桌面鼠标拖拽仍可关（Pointer 路径）');
    await ev(`XZ.openDrawer(); true`);
    await sleep(350);
    const mouse = (type, x, y, button) => send('Input.dispatchMouseEvent', {
      type, x, y, button: button || 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1
    });
    await mouse('mousePressed', 300, 400);
    for (let x = 290; x >= 40; x -= 25) { await mouse('mouseMoved', x, 400); await sleep(16); }
    await mouse('mouseReleased', 40, 400);
    await sleep(350);
    ok('F1 鼠标左推也能关', await ev(`!document.querySelector('.drawer-ov')`));

  } catch (e) {
    fail++; console.error('  BOOM ' + (e && e.stack || e));
  } finally {
    console.log('\n=== ' + pass + ' PASS / ' + fail + ' FAIL ===');
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    process.exit(fail ? 1 : 0);
  }
})();
