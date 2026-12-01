/* ===========================================================
   _smoke_kb_blank_guard.cjs — 红米 K80 APK 第四报：整页能滑进空白
   跑法：node tools/_smoke_kb_blank_guard.cjs（自起 8807 server）

   病根：APK 边到边下键盘只缩 visualViewport、不缩布局视口——html/body
   还是整屏高，--xzk-kb 只把 .app 收短，根滚动层多出「键盘高」一段可滑
   范围；手指在顶栏／输入栏上一滑，整页被推上去、露出 .app 底下的空白画布。

   A. 开局无键盘：根滚动层不设防（守卫必须关着，往根上滚就真能滚——反向对照）。
   B. 只缩 visualViewport（桌面同一套手法模拟 K80）：变量记 320、data-kb 挂上、
      html overflow hidden；① 顶栏上真触摸拖拽被 touchmove 闸拦下（panBlocked++）；
      ② 真可滚的列表里同一套拖拽不拦（panBlocked 不动，内部 scrollTop 照滚）；
      ③ 程序性平移（WebView 聚焦自作主张那条）被 scroll 归零拉回 0。
   C. 键盘收起：变量摘掉、overflow 还原、根滚动层重新能滚（反向对照）。
   D. 全程无控制台异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8807;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-kb-blank-' + Date.now());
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
    await send('Page.navigate', { url: BASE + '?_kbg=' + token });
    for (let i = 0; i < 90; i++) {
      if (await ev(`!!window.XZ && !!XZ.viewport && !!document.querySelector('.view.cx')`)) break;
      await sleep(150);
    }
    await ev(`localStorage.clear()`);
    /* 量具手法：往 body 塞一段高垫，让根滚动层「有得滚」——就是 K80 上
       布局视口不缩、根多出一段可滑范围的等价条件。全程留着，C 节收。 */
    await ev(`(function(){
      var p = document.createElement('div');
      p.id = 'xzTallPad';
      p.style.cssText = 'height:1200px';
      document.body.appendChild(p);
      return true;
    })()`);
    const touch = (type, x, y) => send('Input.dispatchTouchEvent', {
      type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }]
    });
    const drag = async (x0, y0, x1, y1) => {
      await touch('touchStart', x0, y0);
      for (let i = 1; i <= 6; i++) {
        await touch('touchMove', Math.round(x0 + (x1 - x0) * i / 6), Math.round(y0 + (y1 - y0) * i / 6));
        await sleep(16);
      }
      await touch('touchEnd', x1, y1);
    };

    /* ---------- A. 开局：守卫必须关着，根滚动层真能滚（反向对照） ---------- */
    console.log('\n[A] 开局无键盘');
    const base = await ev(`(function(){
      var se = document.scrollingElement;
      se.scrollTop = 150;
      return {
        kb: XZ.viewport.keyboard(), attr: document.documentElement.getAttribute('data-kb'),
        ov: getComputedStyle(document.documentElement).overflowY, top: se.scrollTop,
        blocked: XZ.viewport.panBlocked()
      };
    })()`);
    ok('开局没有键盘补偿', base.kb === 0 && base.attr === null, JSON.stringify(base));
    ok('守卫关着：根滚动层往哪滚就停哪（反向对照）', base.ov !== 'hidden' && base.top === 150, JSON.stringify(base));
    ok('触摸闸一次都没拦', base.blocked === 0, String(base.blocked));

    /* ---------- B. 只缩 visualViewport：三道闸一起接上 ---------- */
    console.log('\n[B] 键盘开着（只缩 visualViewport）');
    await ev(`(function(){
      var vv = window.visualViewport || null;
      if (!vv) return false;
      window.__vvH = vv.height;
      Object.defineProperty(vv, 'height', { configurable: true, get: function () { return window.__vvH - 320; } });
      document.querySelector('#cxInput').focus();
      vv.dispatchEvent(new Event('resize'));
      return true;
    })()`);
    await sleep(300);
    const kbOn = await ev(`(function(){
      var a = document.querySelector('.app').getBoundingClientRect();
      return {
        kb: XZ.viewport.keyboard(), attr: document.documentElement.getAttribute('data-kb'),
        ov: getComputedStyle(document.documentElement).overflowY, appH: a.height
      };
    })()`);
    ok('可视区缩 320 → 变量记 320、data-kb 挂上', kbOn.kb === 320 && kbOn.attr === '320', JSON.stringify(kbOn));
    ok('根滚动层上锁：html overflow hidden', kbOn.ov === 'hidden', kbOn.ov);
    ok('壳跟着矮一截', Math.abs(kbOn.appH - (VH - 320)) <= 2, String(kbOn.appH));

    console.log('\n[B1] 顶栏上真触摸拖拽 → touchmove 闸拦下');
    const b0 = await ev(`XZ.viewport.panBlocked()`);
    await drag(215, 40, 215, 300);
    await sleep(120);
    const b1 = await ev(`(function(){
      return { blocked: XZ.viewport.panBlocked(), top: document.scrollingElement.scrollTop };
    })()`);
    ok('顶栏拖拽被拦（panBlocked 增加）', b1.blocked > b0, JSON.stringify({ before: b0, after: b1 }));
    ok('根 scrollTop 停在 0，空白没露出来', b1.top === 0, String(b1.top));

    console.log('\n[B2] 真可滚的盒子里同一套拖拽 → 不拦');
    await ev(`(function(){
      var pad = document.createElement('div');
      pad.id = 'xzScrollPad';
      pad.style.cssText = 'position:fixed;left:12px;top:420px;width:120px;height:120px;overflow:auto;z-index:99999';
      pad.innerHTML = '<div style="height:600px">可滚</div>';
      document.body.appendChild(pad);
      return true;
    })()`);
    const b2a = await ev(`XZ.viewport.panBlocked()`);
    await drag(70, 480, 70, 430);
    await sleep(120);
    const b2 = await ev(`(function(){
      var pad = document.getElementById('xzScrollPad');
      return { blocked: XZ.viewport.panBlocked(), padTop: pad.scrollTop };
    })()`);
    ok('可滚盒子里不拦（panBlocked 不动）', b2.blocked === b2a, JSON.stringify({ before: b2a, after: b2 }));
    ok('内部滚动照常工作', b2.padTop >= 10, String(b2.padTop));
    await ev(`(function(){ var p = document.getElementById('xzScrollPad'); if (p) p.remove(); return true; })()`);

    console.log('\n[B3] 程序性平移被 scroll 归零拉回');
    await ev(`document.scrollingElement.scrollTop = 220; true`);
    await sleep(220);
    const b3 = await ev(`document.scrollingElement.scrollTop`);
    ok('根 scrollTop 被拉回 0', b3 === 0, String(b3));

    /* ---------- C. 键盘收起：守卫撤走，根滚动层复原 ---------- */
    console.log('\n[C] 键盘收起');
    await ev(`(function(){
      var vv = window.visualViewport;
      delete window.visualViewport.height;
      document.querySelector('#cxInput').blur();
      vv.dispatchEvent(new Event('resize'));
      return true;
    })()`);
    await sleep(320);
    const off = await ev(`(function(){
      var se = document.scrollingElement;
      se.scrollTop = 150;
      return {
        kb: XZ.viewport.keyboard(), attr: document.documentElement.getAttribute('data-kb'),
        ov: getComputedStyle(document.documentElement).overflowY, top: se.scrollTop
      };
    })()`);
    ok('变量摘掉、data-kb 摘掉', off.kb === 0 && off.attr === null, JSON.stringify(off));
    ok('根滚动层解锁：overflow 还原', off.ov !== 'hidden', off.ov);
    ok('守卫撤走：根又能滚（反向对照）', off.top === 150, String(off.top));
    await ev(`(function(){ var p = document.getElementById('xzTallPad'); if (p) p.remove(); return true; })()`);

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
