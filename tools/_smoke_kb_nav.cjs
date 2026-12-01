/* ===========================================================
   _smoke_kb_nav.cjs — 键盘弹起时收起聊天底栏第二行（v129，2026-11-27）
   跑法：node tools/_smoke_kb_nav.cjs（自起 8806 server）

   用户报：手机端点输入栏弹键盘，五枚功能钮那一行（.cx-nav）杵在键盘正上方
   占 ~60px、挡住键盘。口径：打字时它让位；键盘一收它自己回来；
   点第二行开表情包等面板时，输入栏先收键盘，那一行正好当面板切换栏。

   A. 开局第二行在。
   B. 模拟只缩 visualViewport（APK 常见）：data-kb 挂上、第二行 display:none。
   C. 程序点表情包钮开面板：输入框 blur、data-kb 归零、第二行回来、面板开着。
   D. 再点一次收面板：第二行仍在。
   E. 再弹一次键盘：第二行又收起；收键盘后回来。
   F. 全程无控制台异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8806;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-kb-nav-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
const navState = `(function(){
  /* ⚠ 2026-11-28 起 DOM 里还有一行收纳态的 #cxNavPop（同吃 .cx-nav 类，
     且排在常驻行前面）：这里量的是**常驻**第二行，选择器必须排除 pop，
     否则拿到的是那行常年隐藏的弹出行（恒 none，判据全红且查不出真因）。 */
  var n = document.querySelector('.cx-nav:not(.cx-nav-pop)');
  var p = document.querySelector('#stkPanel');
  return {
    kb: XZ.viewport.keyboard(),
    attr: document.documentElement.getAttribute('data-kb'),
    navDisplay: getComputedStyle(n).display,
    composerH: Math.round(document.querySelector('.composer').getBoundingClientRect().height),
    stkOpen: !!(p && !p.hidden),
    navOn: !!document.querySelector('.cx-sticker[data-act="sticker"].on'),
    focused: document.activeElement && document.activeElement.id === 'cxInput',
    fo: window.__fo || 0,
    active: document.activeElement ? document.activeElement.tagName + '#' + (document.activeElement.id || '') : 'none'
  };
})()`;
/* 只缩 visualViewport（真机 APK 边到边常见）：键盘占掉 320px。 */
const vvDown = `(function(){
  var vv = window.visualViewport;
  if (!vv) return false;
  if (!window.__vvH0) window.__vvH0 = vv.height;
  Object.defineProperty(vv, 'height', { configurable: true, get: function () { return window.__vvH0 - 320; } });
  document.querySelector('#cxInput').focus();
  vv.dispatchEvent(new Event('resize'));
  return true;
})()`;
const vvUp = `(function(){
  var vv = window.visualViewport;
  delete vv.height;
  document.querySelector('#cxInput').blur();
  vv.dispatchEvent(new Event('resize'));
  return true;
})()`;

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => {
        http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
      }); break; } catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params?.exceptionDetails?.text) || 'exception'));
      if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + (d.exception?.description || d.exception?.value || '') + ' :: ' + expression.slice(0, 100));
      }
      return r.result?.result?.value;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true, screenWidth: VW, screenHeight: VH });

    const token = String(Date.now());
    await send('Page.navigate', { url: BASE + '?_kn=' + token });
    for (let i = 0; i < 90; i++) {
      if (await ev(`!!window.XZ && !!XZ.viewport && !!document.querySelector('.view.cx')`)) break;
      await sleep(150);
    }
    await ev(`localStorage.clear()`);

    /* 2026-11-28 起第二行功能钮**出厂收起**（用户口径）。本节先守住这条：
       出厂态下弹/收键盘都不该把它弄回来；随后按「常驻显示」('0') 钉回，
       再走原来的「键盘让位 / 收键盘复原」那套判据。 */
    console.log('\n[A0] 出厂收起态：键盘进出都不该把它请回来');
    const a0 = await ev(navState);
    ok('出厂第二行是收起的', a0.navDisplay === 'none', a0.navDisplay);
    await ev(vvDown); await sleep(260);
    const a0b = await ev(navState);
    ok('键盘弹起仍是收起', a0b.navDisplay === 'none', a0b.navDisplay);
    await ev(vvUp); await sleep(260);
    const a0c = await ev(navState);
    ok('键盘收起也没冒出来', a0c.navDisplay === 'none', a0c.navDisplay);
    await ev(`(function(){try{localStorage.setItem('xuzika-cx-nav-hide','0')}catch(e){}return true})()`);
    {
      const t2 = String(Date.now()) + 'b';
      await send('Page.navigate', { url: BASE + '?_kn=' + t2 });
      for (let i = 0; i < 90; i++) {
        if (await ev(`!!window.XZ && !!XZ.viewport && !!document.querySelector('.view.cx')`)) break;
        await sleep(150);
      }
    }
    const pin = await ev(`(function(){return {raw:localStorage.getItem('xuzika-cx-nav-hide'),
      hidden:(window.XZ&&XZ.cxNavHidden)?XZ.cxNavHidden():null,
      disp:document.querySelector('.cx-nav:not(.cx-nav-pop)')?getComputedStyle(document.querySelector('.cx-nav:not(.cx-nav-pop)')).display:'no-nav',
      href:location.href}})()`);
    if (pin.disp === 'none')
      throw new Error('常驻态没钉住，下面这套判据量不了 :: ' + JSON.stringify(pin));

    console.log('\n[A] 开局：没弹键盘，第二行在');
    const a = await ev(navState);
    ok('开局无键盘补偿', a.kb === 0 && a.attr === null, JSON.stringify(a));
    ok('第二行可见', a.navDisplay !== 'none', a.navDisplay);
    const composerFull = a.composerH;

    console.log('\n[B] 键盘弹起：第二行让位');
    ok('visualViewport 可模拟', await ev(vvDown));
    await sleep(260);
    const b = await ev(navState);
    ok('data-kb 挂上、补偿 320', b.kb === 320 && b.attr === '320', JSON.stringify(b));
    ok('第二行收起（display:none）', b.navDisplay === 'none', b.navDisplay);
    ok('底栏矮了一截', b.composerH < composerFull - 40, JSON.stringify({ before: composerFull, after: b.composerH }));

    console.log('\n[C] 收键盘 → 第二行回来；点表情包面板开');
    await ev(vvUp); await sleep(260);
    const c0 = await ev(navState);
    ok('键盘收起 → data-kb 归零', c0.kb === 0 && c0.attr === null, JSON.stringify(c0));
    ok('第二行回来了', c0.navDisplay !== 'none', c0.navDisplay);
    ok('底栏恢复原高', Math.abs(c0.composerH - composerFull) <= 2, JSON.stringify({ full: composerFull, now: c0.composerH }));
    await ev(`document.querySelector('.cx-sticker[data-act="sticker"]').click(); true`);
    await sleep(120);
    const c = await ev(navState);
    ok('表情包面板开着且那枚钮点亮', c.stkOpen && c.navOn, JSON.stringify(c));
    ok('开面板不影响第二行可见', c.navDisplay !== 'none', c.navDisplay);

    console.log('\n[D] 再点一次收面板：第二行仍在');
    await ev(`document.querySelector('.cx-sticker[data-act="sticker"]').click(); true`);
    await sleep(120);
    const d = await ev(navState);
    ok('面板收起', !d.stkOpen && !d.navOn, JSON.stringify(d));
    ok('第二行仍可见', d.navDisplay !== 'none', d.navDisplay);

    console.log('\n[E] 再弹一次键盘 → 再收：可反复');
    await ev(vvDown); await sleep(260);
    const e1 = await ev(navState);
    ok('第二次键盘弹起仍收起', e1.kb === 320 && e1.navDisplay === 'none', JSON.stringify(e1));
    await ev(vvUp); await sleep(260);
    const e2 = await ev(navState);
    ok('键盘收起后复原', e2.kb === 0 && e2.navDisplay !== 'none', JSON.stringify(e2));

    ok('全程无控制台异常', errors.length === 0, JSON.stringify(errors.slice(0, 4)));
    console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
  } catch (e) {
    console.error('量具本身出错：' + (e && e.stack || e));
    fail++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
