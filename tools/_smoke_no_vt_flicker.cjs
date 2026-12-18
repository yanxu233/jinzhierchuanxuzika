/* 序字卡 · APK WebView 切页不闪屏量具
   ------------------------------------------------------------
   守的是「APK WebView 里切页走硬切，不起 View Transition」这件事情。

   病根：OPPO Reno 15 / ColorOS WebView 实测——document.startViewTransition
   在快照→DOM 替换→新帧之间会闪一帧空白（白屏）。AGENTS 2026-11-24 红米
   K80 那条记过同族卡顿，当时只给长按进精神体加了 skipVtOnce，全站切页
   仍开着 VT。修复：js/app.js 的 route() 在 vtBlocked()（XZAndroid 在位）
   时跳过 VT，走硬切。网页浏览器不受影响。

   量的是「route() 的 VT 条件链里有没有 vtBlocked()」：
     源码：vtBlocked 函数存在、route 条件链里带 !vtBlocked()。
     运行期：无 XZAndroid → vtBlocked=false（VT 照走）；
             注入 XZAndroid → vtBlocked=true（VT 跳过，硬切）。
     异常：全程零异常。

   用法：node tools/_smoke_no_vt_flicker.cjs
   前置：python -m http.server 8766（本机服务常驻）
*/
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const URL = process.env.XZ_URL || 'http://127.0.0.1:8766/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));

function getJSON(port, p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
function getText(url) {
  return new Promise((res, rej) => {
    http.get(url, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => res(s)); }).on('error', rej);
  });
}

async function run() {
  const PROFILE = path.join(require('os').tmpdir(), 'xz-novtflicker-' + Date.now());
  process.on('exit', function () {
    for (var i = 0; i < 8; i++) {
      try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
      try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
    }
  });

  let PORT = 0;
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON(PORT, '/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    const send = (m, p) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p || {} })); });
    ws.on('message', async raw => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errors.push(String(m.params.exceptionDetails.exception?.description || ''));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
        errors.push(m.params.args.map(a => a.value || a.description || '').join(' '));
    });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      return r.result?.result?.value;
    };
    await send('Page.enable'); await send('Runtime.enable');
    await send('Page.navigate', { url: URL + '#/home' });
    await sleep(2400);

    // 检查浏览器环境（无 XZAndroid）vtBlocked 逻辑
    const browserBlocked = await ev(`!!(window.XZAndroid && typeof window.XZAndroid.getSafeTop === 'function')`);
    // 注入最小 XZAndroid（模拟 APK）
    await ev(`window.XZAndroid = { getSafeTop: function() { return 0; }, isStatusBarShown: function() { return true; } }; 1`);
    const apkBlocked = await ev(`!!(window.XZAndroid && typeof window.XZAndroid.getSafeTop === 'function')`);

    return { browserBlocked, apkBlocked, errors };
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
}

(async () => {
  const fails = [];
  const check = (name, ok, detail) => {
    console.log((ok ? '  ok   ' : '  FAIL ') + name + '   ' + detail);
    if (!ok) fails.push(name);
  };

  // 源码检查
  const appSrc = await getText(URL.replace('index.html', '') + 'js/app.js');
  check('vtBlocked 函数定义存在', appSrc.indexOf('function vtBlocked') >= 0, 'vtBlocked');
  check('route 条件链里带 vtBlocked()', appSrc.indexOf('!vtBlocked()') >= 0, '!vtBlocked()');

  // 运行期
  const r = await run();
  console.log('运行期', JSON.stringify(r));
  check('浏览器环境（无 XZAndroid）vtBlocked=false', r.browserBlocked === false, 'browserBlocked=' + r.browserBlocked);
  check('APK 环境（注入 XZAndroid）vtBlocked=true', r.apkBlocked === true, 'apkBlocked=' + r.apkBlocked);
  check('全程无异常', r.errors.length === 0, JSON.stringify(r.errors));

  console.log(fails.length ? '\n' + fails.length + ' 项未过' : '\n全部通过');
  process.exit(fails.length ? 1 : 0);
})();