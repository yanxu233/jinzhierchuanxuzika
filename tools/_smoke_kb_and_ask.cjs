/* ===========================================================
   _smoke_kb_and_ask.cjs — 红米 K80 APK 两修
   跑法：node tools/_smoke_kb_and_ask.cjs（自起 8803 server）

   A. 问答：稿纸上摆着两行，其中一行因为输入法没派 input 事件而没进内存，
      发出时也必须按屏幕上的字算两项（旧版只数内存，报「至少写 2 个」不让人发）。
   B. 问答：安卓输入法把回车报成 keyCode 13 / key='Unidentified' 也要换行；
      组合输入中的回车是选候选字，不许拆稿纸。
   C. 键盘：只缩 visualViewport（APK 边到边常见）时，--xzk-kb 记下差额、
      .app 与聊天底栏一起抬到键盘上沿；键盘收起后变量归零、壳复原。
      100dvh 已经随键盘缩过时补偿必须归零，不能重复扣出空白；底栏图标排不接管竖滑。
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
const PORT_HTTP = 8803;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-kb-ask-' + Date.now());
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
    /* 2026-12-04：kickRepaint（挪 body 透明度逼 WebView 重合成）收成**只给安卓**——
       iOS 没有那条灰屏病，跟着键盘重合成整页只是掉帧。这里量的是安卓 WebView
       那条兜底，所以 UA 必须是安卓；桌面 UA 下它本来就不该发生（反向见 K）。 */
    await send('Network.setUserAgentOverride', {
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
    });

    const token = String(Date.now());
    await send('Page.navigate', { url: BASE + '?_ka=' + token });
    for (let i = 0; i < 90; i++) {
      if (await ev(`!!window.XZ && !!XZ.Ask && !!XZ.viewport && !!document.querySelector('.view.cx')`)) break;
      await sleep(150);
    }
    await ev(`localStorage.clear()`);

    /* ---------- A. 两行答案，其中一行没派 input 事件 ---------- */
    console.log('\n[A] 稿纸上的两行都算数');
    await ev(`(function(){
      window.__toasts = [];
      var old = XZ.toast;
      XZ.toast = function (s) { window.__toasts.push(String(s)); return old.call(XZ, s); };
      XZ.Ask.open();
      var bd = document.querySelector('.sheet-bd');
      var q = bd.querySelector('#askQ');
      q.value = '今晚吃什么？'; q.dispatchEvent(new Event('input', { bubbles: true }));
      var ins = bd.querySelector('#askRows').querySelectorAll('.ask-row-in');
      ins[0].value = '椰子鸡'; ins[0].dispatchEvent(new Event('input', { bubbles: true }));
      /* 模拟安卓输入法：字落进 DOM 了，input 事件没来（组合输入被打断） */
      ins[1].value = '寿司';
      return ins.length;
    })()`);
    const before = await ev(`document.querySelector('#askOptsSub').textContent`);
    await ev(`(function(){ var g = document.querySelector('#askGo'); g.click(); return true; })()`);
    const sentA = await ev(`(function(){
      var ms = XZ.chat().msgs.filter(function (m) { return m && m.kind === 'ask'; });
      var m = ms[ms.length - 1];
      return { n: ms.length, opts: m && m.ask && m.ask.opts ? m.ask.opts.slice() : [], toasts: window.__toasts.slice() };
    })()`);
    ok('发送前内存只数到一行（复现条件成立）', /已写 1 个/.test(before), before);
    ok('屏幕上两行 → 题卡真的发出去了', sentA.n >= 1, JSON.stringify(sentA));
    ok('发出的题卡带着两项答案', sentA.opts.length === 2 && sentA.opts[0] === '椰子鸡' && sentA.opts[1] === '寿司', JSON.stringify(sentA.opts));
    ok('没有再报「至少写 2 个」', !sentA.toasts.some(t => /至少写/.test(t)), JSON.stringify(sentA.toasts));
    await ev(`XZ.Ask.close(); true`);

    /* ---------- B. 回车换行（安卓 keyCode 口径） ---------- */
    console.log('\n[B] 安卓输入法的回车');
    await ev(`XZ.Ask.open(); (function(){
      var bd = document.querySelector('.sheet-bd');
      var q = bd.querySelector('#askQ');
      q.value = '喝什么？'; q.dispatchEvent(new Event('input', { bubbles: true }));
      var ins = bd.querySelectorAll('.ask-row-in');
      for (var j = 0; j < ins.length; j++) {
        ins[j].value = j === 0 ? '茶' : '';
        ins[j].dispatchEvent(new Event('input', { bubbles: true }));
      }
      return true;
    })()`);
    const enter = await ev(`(function(){
      var ins = document.querySelectorAll('.sheet-bd .ask-row-in');
      /* KeyboardEvent 构造子的 keyCode 在 Chrome 里不认 init 字典，得自己挂 */
      var ke = new KeyboardEvent('keydown', { key: 'Unidentified', bubbles: true });
      Object.defineProperty(ke, 'keyCode', { get: function () { return 13; } });
      ins[0].dispatchEvent(ke);
      var onEnter = document.activeElement === document.querySelectorAll('.sheet-bd .ask-row-in')[1];
      /* 组合输入中按回车＝选候选字，不该换行 */
      var before = document.activeElement;
      document.querySelectorAll('.sheet-bd .ask-row-in')[1].dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, isComposing: true, bubbles: true }));
      return { onEnter: onEnter, composingKept: document.activeElement === before };
    })()`);
    ok('keyCode 13 的回车把光标挪到下一行', enter.onEnter, JSON.stringify(enter));
    ok('组合输入中的回车不拆稿纸', enter.composingKept, JSON.stringify(enter));
    await ev(`XZ.Ask.close(); true`);

    /* ---------- C. 只缩 visualViewport：底栏抬到键盘上沿 ---------- */
    console.log('\n[C] 软键盘与底栏');
    /* 2026-11-26：键盘变化时还要广播 xz:vp ＋ 逼 WebView 重画，
       顺带盯住出题面板别被 48vh 顶出可视区（红米 K80 半截面板）。
       2026-12-26：这条 WebView 兜底改按原生壳能力判，这里临时挂 XZAndroid
       桥模拟 APK；浏览器（无桥）一拍都不该踢，见 _smoke_kb_kick_once B2。 */
    await ev(`(function(){
      window.XZAndroid = { getSafeTop: function () { return 0; } };
      window.__vp = 0; window.__repaints = 0;
      document.addEventListener('xz:vp', function () { window.__vp++; });
      var b = document.body;
      new MutationObserver(function () {
        if (b.style.opacity === '0.999') window.__repaints++;
      }).observe(b, { attributes: true, attributeFilter: ['style'] });
      return true;
    })()`);
    const base = await ev(`(function(){
      var a = document.querySelector('.app').getBoundingClientRect();
      var c = document.querySelector('.composer').getBoundingClientRect();
      return {
        appH: a.height, cb: c.bottom, ih: innerHeight, kb: XZ.viewport.keyboard(),
        probeH: document.querySelector('#xzkVpProbe').getBoundingClientRect().height,
        navTouch: getComputedStyle(document.querySelector('.cx-nav')).touchAction
      };
    })()`);
    ok('开局没有键盘补偿', base.kb === 0, JSON.stringify(base));
    ok('动态视口探针量到当前 100dvh', Math.abs(base.probeH - base.ih) <= 1, JSON.stringify(base));
    ok('底栏图标排不接管竖滑', base.navTouch === 'none', base.navTouch);
    await ev(`(function(){
      var vv = window.visualViewport || null;
      if (!vv) return false;
      window.__vvH = vv.height;
      Object.defineProperty(vv, 'height', { configurable: true, get: function () { return window.__vvH - 320; } });
      document.querySelector('#cxInput').focus();
      vv.dispatchEvent(new Event('resize'));
      return true;
    })()`);
    await sleep(260);
    const kbOn = await ev(`(function(){
      var a = document.querySelector('.app').getBoundingClientRect();
      var c = document.querySelector('.composer').getBoundingClientRect();
      return {
        kb: XZ.viewport.keyboard(),
        css: getComputedStyle(document.documentElement).getPropertyValue('--xzk-kb').trim(),
        attr: document.documentElement.getAttribute('data-kb'),
        appH: a.height, cb: c.bottom, visibleBottom: innerHeight - 320
      };
    })()`);
    ok('可视区缩了 320 → 变量记 320', kbOn.kb === 320 && kbOn.css === '320px' && kbOn.attr === '320', JSON.stringify(kbOn));
    ok('壳跟着矮一截', Math.abs((base.appH - kbOn.appH) - 320) <= 2, JSON.stringify({ before: base.appH, after: kbOn.appH }));
    ok('底栏整排落在键盘上沿以上', kbOn.cb <= kbOn.visibleBottom + 2, JSON.stringify(kbOn));
    /* 两帧 rAF 在无头内核里偶尔晚一拍，透明度复原轮询一小会儿，别读半途的 0.999。
       2026-12-20：重画兜底改成停稳 180ms 后补一次（viewport.js queueKick），
       等「真踢过 + 已复原」两件都成立再收（最多 2s），别按固定毫秒抢读。 */
    const kickOn = await ev(`new Promise(function (res) {
      var n = 0;
      (function poll() {
        if ((window.__repaints >= 1 && document.body.style.opacity === '') || ++n > 40) {
          res({ vp: window.__vp, repaints: window.__repaints, opacity: document.body.style.opacity });
          return;
        }
        setTimeout(poll, 50);
      })();
    })`);
    ok('键盘弹起广播 xz:vp', kickOn.vp >= 1, JSON.stringify(kickOn));
    ok('WebView 被逼重画一次（防灰屏）', kickOn.repaints >= 1, JSON.stringify(kickOn));
    ok('重画那一帧之后透明度复原', kickOn.opacity === '', JSON.stringify(kickOn));
    await ev(`XZ.Ask.open(); true`);
    await sleep(150);
    const panelOn = await ev(`(function(){
      var p = document.querySelector('.ask-panel'), r = p.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, visibleBottom: innerHeight - 320,
        maxH: parseFloat(getComputedStyle(p).maxHeight) };
    })()`);
    ok('键盘开着时出题面板不顶出可视区', panelOn.top >= -2 && panelOn.bottom <= panelOn.visibleBottom + 2, JSON.stringify(panelOn));
    await ev(`XZ.Ask.close(); true`);
    await ev(`(function(){
      var vv = window.visualViewport;
      delete vv.height;
      document.querySelector('#cxInput').blur();
      vv.dispatchEvent(new Event('resize'));
      return true;
    })()`);
    await sleep(260);
    const kbOff = await ev(`(function(){
      var a = document.querySelector('.app').getBoundingClientRect();
      return { kb: XZ.viewport.keyboard(), css: getComputedStyle(document.documentElement).getPropertyValue('--xzk-kb').trim(),
        attr: document.documentElement.getAttribute('data-kb'), appH: a.height };
    })()`);
    ok('键盘收起 → 变量归零、壳复原', kbOff.kb === 0 && kbOff.css === '0px' && !kbOff.attr && Math.abs(kbOff.appH - base.appH) <= 2, JSON.stringify(kbOff));
    const kickOff = await ev(`new Promise(function (res) {
      var n = 0;
      (function poll() {
        if ((window.__repaints > ${kickOn.repaints} && document.body.style.opacity === '') || ++n > 40) {
          res({ vp: window.__vp, repaints: window.__repaints, opacity: document.body.style.opacity });
          return;
        }
        setTimeout(poll, 50);
      })();
    })`);
    ok('键盘收起再广播一次', kickOff.vp > kickOn.vp, JSON.stringify(kickOff));
    ok('收起也重画一次并复原', kickOff.repaints > kickOn.repaints && kickOff.opacity === '', JSON.stringify(kickOff));

    /* ---------- C2. 100dvh 已经随键盘缩过：不许再扣第二次 ---------- */
    console.log('\n[C2] 动态视口已缩过时的反向对照');
    await ev(`(function(){
      var vv = window.visualViewport;
      window.__vvH = innerHeight;
      Object.defineProperty(vv, 'height', { configurable: true, get: function () { return window.__vvH - 320; } });
      /* 模拟浏览器的 100dvh 已经等于 visualViewport.height */
      document.querySelector('#xzkVpProbe').style.height = (window.__vvH - 320) + 'px';
      document.querySelector('#cxInput').focus();
      vv.dispatchEvent(new Event('resize'));
      return true;
    })()`);
    await sleep(260);
    const noDouble = await ev(`(function(){
      return {
        kb: XZ.viewport.keyboard(),
        css: getComputedStyle(document.documentElement).getPropertyValue('--xzk-kb').trim(),
        attr: document.documentElement.getAttribute('data-kb'),
        probeH: document.querySelector('#xzkVpProbe').getBoundingClientRect().height,
        vvH: window.visualViewport.height
      };
    })()`);
    ok('100dvh 已缩过 → 补偿归零，不再多出一条空白', noDouble.kb === 0 && noDouble.css === '0px' && !noDouble.attr, JSON.stringify(noDouble));
    await ev(`(function(){
      document.querySelector('#xzkVpProbe').style.removeProperty('height');
      delete window.visualViewport.height;
      document.querySelector('#cxInput').blur();
      window.visualViewport.dispatchEvent(new Event('resize'));
      return true;
    })()`);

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
