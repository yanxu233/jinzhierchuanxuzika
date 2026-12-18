/* ===========================================================
   _smoke_ios_dots_gap.cjs — iPhone 两报（2026-12-03）
   ------------------------------------------------------------
   用户（iPhone 15 Pro Max · iOS 26.6.1 · Edge 加到主屏）：
     ① 「对方头像旁边的『正在输入』三个点不跳动，是静止的」；
     ② 「底部输入框和系统键盘之间有很大空隙」。

   ① 病根：css/muse.css 里那条全局闸
        @media (prefers-reduced-motion:reduce){ *,*::before,*::after{
          animation-duration:.001ms !important } }
      在系统「减少动态效果」开着时把 blink 也一起冻住（三点每 0.001ms 走一轮，
      肉眼就是不动）。修法：只把 .msg-bubble.dots i 的时长放回 1.2s（v304）。
   ② 病根：`.cx .composer` 的下边距是 calc(10px + env(safe-area-inset-bottom))；
      键盘弹起后 home 指示条那 34px 早被键盘盖住，底栏却还在替它让位。
      修法：data-kb／data-ime 在位时收回安全区，只留 10px 设计留白（v304）。

   守这几件事（源码 6 项 + 运行期 10 项 + 零异常）：
     A. 源码：全局闸还在（前提条件）、三点放行带 !important、「装饰层」没被一并放回、
        底栏仍走 env()、三处键盘让位规则都在。
     B. 运行期（模拟 reduced-motion）：三点 1.2s、两拍 opacity 不同；
        反向对照（把时长按回 .001ms）必须量出静止。
     C. 运行期（安全区替身 44px）：不挂 data-kb 时 44px、挂上 10px、摘下回 44px、
        data-ime 同样收到 10px、长文面板底内距同步收。
     D. 零未捕获异常。

   跑法：node tools/_smoke_ios_dots_gap.cjs（自起 8957 静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8957;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-iosdots-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  /* ---------- A. 源码 ---------- */
  console.log('\n[A] 源码');
  const museCss = fs.readFileSync(path.join(ROOT, 'css/muse.css'), 'utf8');
  const viewsCss = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
  const vCss = strip(viewsCss);
  ok('全局「不演」闸还在（本轮只豁免，不拆闸）',
    /\*,\*::?before,\*::?after\{[^}]*animation-duration:\.001ms\s*!important/.test(strip(museCss)));
  ok('三点放行：v304 里给 .msg-bubble.dots i 写回 1.2s !important',
    /html \.msg-bubble\.dots i\{animation-duration:1\.2s!important\}/.test(vCss));
  ok('放行只针对聊天里那一枚点（没把 .stk-wdots 一起放回）',
    !/\.stk-wdots i\{animation-duration:1\.2s/.test(vCss) && !/\.askc-dots i\{animation-duration/.test(vCss));
  ok('底栏下边距仍走 env()（没有把手机底部的呼吸位一起删掉）',
    /\.cx \.composer\{[^}]*margin:0 16px calc\(10px \+ env\(safe-area-inset-bottom,0px\)\)/.test(vCss));
  ok('键盘开着时底栏收回安全区（composer／selbar／bigpad 三条都在）',
    /html\[data-kb\] \.cx \.composer,\s*html\[data-ime\] \.cx \.composer\{margin-bottom:10px\}/.test(vCss) &&
    /html\[data-kb\] \.cx-selbar,\s*html\[data-ime\] \.cx-selbar\{margin-bottom:10px\}/.test(vCss) &&
    /html\[data-kb\] \.cx-bigpad,\s*html\[data-ime\] \.cx-bigpad\{padding-bottom:10px\}/.test(vCss));

  /* ---------- 起服务与浏览器 ---------- */
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,932', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  const killAll = () => {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  };
  const errors = [];
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => {
        http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
      }); break; } catch (e) { await sleep(150); }
    }
    await sleep(300);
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
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url));
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String(m.params?.exceptionDetails?.exception?.description || m.params?.exceptionDetails?.text || 'exception'));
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
        throw new Error((d.text || 'err') + ' :: ' + (d.exception?.description || d.exception?.value || '') + ' :: ' + expression.slice(0, 90));
      }
      return r.result?.result?.value;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', {
      width: 430, height: 932, deviceScaleFactor: 1, mobile: true, screenWidth: 430, screenHeight: 932
    });

    /* ---------- B. 系统「减少动态效果」开着时，三点得跳 ---------- */
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await send('Page.navigate', { url: BASE + '?_dotsgap=' + Date.now() });
    let booted = false;
    for (let i = 0; i < 90; i++) {
      if (await ev(`!!window.XZ && !!document.querySelector('.view.cx') && !!document.querySelector('.composer')`)) { booted = true; break; }
      await sleep(150);
    }
    ok('聊天页起来了（底栏在位）', booted);
    await sleep(500);

    console.log('\n[B] reduced-motion 下的「正在输入」三点');
    const dots0 = await ev(`(function(){
      var d = document.createElement('div');
      d.id = '__dots';
      d.className = 'msg msg-in';
      d.innerHTML = '<span class="mav"></span><div class="mwrap"><div class="msg-bubble dots"><i></i><i></i><i></i></div></div>';
      document.body.appendChild(d);
      var cs = getComputedStyle(d.querySelector('i'));
      return { dur: cs.animationDuration, name: cs.animationName, state: cs.animationPlayState };
    })()`);
    ok('ring：xzblink 还在（没被整条摘掉；2026-12-04 blink 改名防模板撞名）', dots0.name === 'xzblink' && dots0.state === 'running', JSON.stringify(dots0));
    ok('ring：时长已放回 1.2s（不再是 0.001ms）', parseFloat(dots0.dur) > 0.5, dots0.dur);
    await sleep(320);
    const op1 = await ev(`[].map.call(document.querySelectorAll('#__dots i'), function(n){ return +getComputedStyle(n).opacity; })`);
    await sleep(320);
    const op2 = await ev(`[].map.call(document.querySelectorAll('#__dots i'), function(n){ return +getComputedStyle(n).opacity; })`);
    const moved = op1.some((v, i) => Math.abs(v - op2[i]) > 0.02);
    ok('ring：两拍透明度在变（真的在跳）', moved, JSON.stringify(op1) + ' -> ' + JSON.stringify(op2));

    /* 反向对照：把时长按回 0.001ms，判据必须量出「静止」 */
    const rev = await ev(`(function(){
      var ns = document.querySelectorAll('#__dots i');
      [].forEach.call(ns, function(n){ n.style.setProperty('animation-duration','.001ms','important'); });
      return getComputedStyle(ns[0]).animationDuration;
    })()`);
    await sleep(200);
    const ro1 = await ev(`[].map.call(document.querySelectorAll('#__dots i'), function(n){ return +getComputedStyle(n).opacity; })`);
    await sleep(220);
    const ro2 = await ev(`[].map.call(document.querySelectorAll('#__dots i'), function(n){ return +getComputedStyle(n).opacity; })`);
    ok('反向对照：按回 .001ms 立刻冻住（判据有效）',
      parseFloat(rev) < 0.01 && !ro1.some((v, i) => Math.abs(v - ro2[i]) > 0.02), rev + ' ' + JSON.stringify(ro1) + '->' + JSON.stringify(ro2));
    await ev(`document.getElementById('__dots').remove(); true`);

    /* ---------- C. 键盘开着时底部安全区让位 ---------- */
    console.log('\n[C] 键盘弹起时底栏不再多让 34px');
    const gap = await ev(`(function(){
      var root = document.documentElement;
      /* Chrome 无头版 env()=0：用一条同权重等价规则当 iPhone 的 10+34 替身 */
      var st = document.createElement('style');
      st.textContent = '.cx .composer{margin:0 16px 44px}';
      document.head.appendChild(st);
      var c = document.querySelector('.composer');
      var read = function(){ return Math.round(parseFloat(getComputedStyle(c).marginBottom)); };
      var out = { none: read() };
      root.style.setProperty('--xzk-kb', '452px');
      root.setAttribute('data-kb', '452');
      out.kb = read();
      out.gapKb = Math.round(document.querySelector('.app').getBoundingClientRect().bottom - c.getBoundingClientRect().bottom);
      root.removeAttribute('data-kb');
      root.removeAttribute('data-ime');
      root.style.removeProperty('--xzk-kb');
      out.back = read();
      root.setAttribute('data-ime', '1');
      out.ime = read();
      root.removeAttribute('data-ime');
      st.remove();
      return out;
    })()`);
    ok('没键盘时仍是 44px（10 留白＋34 安全区，手机底部呼吸位没动）', gap.none === 44, String(gap.none));
    ok('data-kb 在位 → 收到 10px', gap.kb === 10, String(gap.kb));
    ok('底栏下缘距 .app 底边只剩 10px（原来 44px 的空带没了）', gap.gapKb === 10, String(gap.gapKb));
    ok('键盘收起 → 回到 44px', gap.back === 44, String(gap.back));
    ok('adjustResize 型（只有 data-ime）同样收到 10px', gap.ime === 10, String(gap.ime));

    const big = await ev(`(function(){
      var root = document.documentElement;
      var b = document.createElement('div');
      b.className = 'cx-bigpad';
      document.querySelector('.view.cx').appendChild(b);
      var st = document.createElement('style');
      st.textContent = '.cx-bigpad{padding:10px 14px 44px}';
      document.head.appendChild(st);
      var read = function(){ return Math.round(parseFloat(getComputedStyle(b).paddingBottom)); };
      var o = { none: read() };
      root.setAttribute('data-kb', '452');
      o.kb = read();
      root.removeAttribute('data-kb');
      b.remove(); st.remove();
      return o;
    })()`);
    ok('长文面板底内距也跟着收（44 → 10）', big.none === 44 && big.kb === 10, JSON.stringify(big));

    /* ---------- D. 异常 ---------- */
    console.log('\n[D] 异常');
    ok('零未捕获异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    killAll();
  }

  console.log('\n' + pass + '/' + fail + '  (pass/fail)');
  if (fail) process.exitCode = 1;
})().catch((e) => { console.error('量具崩了：', e && e.stack || e); process.exitCode = 1; });
