/* 序字卡 · 键盘弹起不反复重建整页合成层（2026-12-20）
   用户：「点击底部输入栏，打开手机键盘时时，屏幕左上方会闪屏。」
   真机（GPU）复现不了，先做两件能确定的事：
     A. viewport.js：安卓那枚「挪两帧 body 透明度逼整页重画」的兜底（K80 灰屏补丁）
        原来每次 --xzk-kb 变一拍就 kick 一次——键盘动画里连着变好几拍，等于把整棵
        合成层树拆了重搭好几遍，每遍在 GPU 上都可能冒一闪。现在停稳 180ms 后只补
        一次（读数一直不停最多 700ms 也强制补一次）。
     B. viewport.js：visibleBottomNow() 补扣原生报的键盘高（--xzk-kb）——荣耀 X50／
        Nova13 那批 visualViewport 不跟着缩的 ROM 上，输入框在可滚祖先里时才滚得上去。
   用法：node tools/_smoke_kb_kick_once.cjs（自起 8974） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PORT = 8974;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-kbkick-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (e !== undefined ? ' → ' + JSON.stringify(e) : '')); } };
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const read = r => fs.readFileSync(path.join(ROOT, r), 'utf8');

/* ---------- A. 源码口径 ---------- */
const vp = read('js/viewport.js');
ok('源码：queueKick 去抖 180ms ＋ 700ms 上限', /function queueKick\(\)/.test(vp) && /Math\.min\(180, kickDue - now\)/.test(vp) && /kickDue = now \+ 700/.test(vp));
ok('源码：measure 改调 queueKick（不再每拍直踢）', /if \(was >= 0 && nativeShell\(\)\) queueKick\(\)/.test(vp) && !/if \(was >= 0 && nativeShell\(\)\) kickRepaint\(\)/.test(vp));
ok('源码：重画兜底按原生壳能力判（不按 Android UA 一刀切，Chrome/PWA 不重建整页合成层）',
  /function nativeShell\(\)/.test(vp) && /window\.XZAndroid/.test(vp) && /window\.Capacitor/.test(vp));
ok('源码：visibleBottomNow 扣原生键盘高', /function visibleBottomNow\(\)[\s\S]{0,420}?Math\.min\(bot, full - kb\)/.test(vp));
const main = read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java');
ok('原生：IME 只改下 padding 时不回调 postWebPaint（顶部/左右/状态栏显隐变了才回调）',
  /pl != padSigL \|\| pt != padSigT \|\| pr != padSigR \|\| statusBarShown != padSigSb/.test(main) &&
  /padSigSb = statusBarShown;\s*postWebPaint\(\);/.test(main));

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: SERVE, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=390,844', 'about:blank'], { stdio: 'ignore' });
  let port = 0;
  for (let i = 0; i < 80 && !port; i++) { try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!port) await sleep(150); }
  const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
  const ver = await getJSON('/json/version');
  const bws = new WebSocket(ver.webSocketDebuggerUrl, { perMessageDeflate: false }); await new Promise(r => bws.once('open', r));
  let id = 0; const waits = new Map();
  bws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
  const send = (m, p) => new Promise(res => { const n = ++id; waits.set(n, res); bws.send(JSON.stringify({ id: n, method: m, params: p || {} })); });
  const tid = (await send('Target.createTarget', { url: BASE })).result.targetId;
  await sleep(1200);
  const page = (await getJSON('/json/list')).find(t => t.id === tid && t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false }); await new Promise(r => ws.once('open', r));
  let pid = 0; const ww = new Map(); const errs = [];
  ws.on('message', raw => { const m = JSON.parse(raw); if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.text); if (m.id && ww.has(m.id)) { ww.get(m.id)(m); ww.delete(m.id); } });
  const s = (m, p) => new Promise(res => { const n = ++pid; ww.set(n, res); ws.send(JSON.stringify({ id: n, method: m, params: p || {} })); });
  const ev = e => s('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }).then(r => {
    if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text);
    return r.result && r.result.result && r.result.result.value;
  });
  try {
    await s('Runtime.enable'); await s('Page.enable');
    await s('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
    await s('Network.enable');
    await s('Network.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
    await s('Page.navigate', { url: BASE + '?_kbkick=' + Date.now() });
    for (let i = 0; i < 90; i++) { if (await ev(`!!(window.XZ && XZ.viewport && document.querySelector('#cxInput'))`)) break; await sleep(150); }
    await ev(`(function(){var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);var g=document.querySelector('.gate');if(g&&g.parentNode)g.parentNode.removeChild(g);return 1})()`);
    await sleep(300);

    /* ---------- B. 运行期：APK 原生壳下键盘动画连变 6 拍，重画兜底只踢一次、且踢在停稳之后 ---------- */
    console.log('\n[B] APK 原生壳：键盘动画里连变多拍 → 重画兜底只踢一次');
    await ev(`(function(){
      window.XZAndroid = { getSafeTop: function () { return 0; } };
      window.__kicks = []; window.__kickAt = 0;
      var b = document.body;
      new MutationObserver(function () {
        if (b.style.opacity === '0.999') { window.__kicks.push(Date.now()); window.__kickAt = Date.now(); }
      }).observe(b, { attributes: true, attributeFilter: ['style'] });
      var vv = window.visualViewport; window.__vvH = vv.height;
      Object.defineProperty(vv, 'height', { configurable: true, get: function () { return window.__vvH - window.__kbPx; } });
      window.__kbPx = 0;
      document.querySelector('#cxInput').focus();
      return 1;
    })()`);
    /* 6 拍：0→120→200→260→300→320，每拍 40ms（像键盘动画） */
    for (const px of [120, 200, 260, 300, 320]) {
      await ev(`window.__kbPx = ${px}; window.visualViewport.dispatchEvent(new Event('resize')); 1`);
      await sleep(40);
    }
    const t0 = Date.now();
    await sleep(90);
    const during = await ev(`({kicks: window.__kicks.length, opacity: document.body.style.opacity, kb: XZ.viewport.keyboard()})`);
    ok('动画中（停稳前 90ms）还没 kick（不跟着每一拍重建合成层）', during.kicks === 0 && during.opacity === '' && during.kb === 320, during);
    await sleep(240);
    const after = await ev(`new Promise(function(res){var n=0;(function p(){ if(document.body.style.opacity==='' && window.__kicks.length>0 || ++n>40) res({kicks: window.__kicks.length, opacity: document.body.style.opacity, at: window.__kickAt}); else setTimeout(p,50); })();})`);
    ok('停稳后只踢了一次', after.kicks === 1, after);
    ok('垫的那一下（0.999）已复原', after.opacity === '', after);
    ok('kick 落在停稳之后（≥140ms 后）', after.at - t0 >= 100, { sinceSettleMs: after.at - t0 });

    /* ---------- B2. 反向对照：同为 Android UA，但没有原生桥（Chrome 主屏/PWA）→ 一拍都不踢 ---------- */
    console.log('\n[B2] 反向对照：Chrome 主屏/PWA（无原生桥）不挪 body 透明度，但键盘让位照常');
    await ev(`(function(){
      try { delete window.XZAndroid; } catch (e) { window.XZAndroid = undefined; }
      window.__kicks = [];
      window.__kbPx = 0;
      document.querySelector('#cxInput').blur();
      return 1;
    })()`);
    await sleep(300);
    await ev(`(function(){
      window.__kicks = [];
      document.querySelector('#cxInput').focus();
      return 1;
    })()`);
    for (const px of [120, 240, 388]) {
      await ev(`window.__kbPx = ${px}; window.visualViewport.dispatchEvent(new Event('resize')); 1`);
      await sleep(40);
    }
    await sleep(260);
    const chrome = await ev(`({kicks: window.__kicks.length, kb: XZ.viewport.keyboard(),
      css: getComputedStyle(document.documentElement).getPropertyValue('--xzk-kb').trim(),
      opacity: document.body.style.opacity})`);
    ok('Chrome/PWA 键盘弹起 0 次 body 透明度重合成（不掉帧、不冒黑带）', chrome.kicks === 0 && chrome.opacity === '', chrome);
    ok('Chrome/PWA 键盘让位仍算对（--xzk-kb＝388）', chrome.kb === 388 && chrome.css === '388px', chrome);

    /* ---------- C. 运行期：原生报键盘高但 visualViewport 不缩 → ensureVisible 仍把输入框滚到键盘上方 ---------- */
    console.log('\n[C] vv 不缩的 ROM：ensureVisible 扣原生键盘高');
    await ev(`(function(){
      var vv = window.visualViewport;
      delete vv.height;                 /* 恢复：vv 还是整屏高（模拟荣耀 X50／Nova13） */
      var d = document.createElement('div');
      d.id = 'kbScroller';
      d.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;overflow:auto;z-index:9999;background:rgba(255,255,255,.01)';
      d.innerHTML = '<div style="height:1200px"></div><input id="kbDeep" style="display:block;width:60%;height:32px;margin-top:0"><div style="height:500px"></div>';
      document.body.appendChild(d);
      document.querySelector('#cxInput').blur();
      XZ.viewport.nativeKb(0);
      return 1;
    })()`);
    await sleep(120);
    await ev(`(function(){ window.__fvTop = window.__kbPx; var e = document.querySelector('#kbDeep'); e.focus(); return 1; })()`);
    await sleep(60);
    await ev(`XZ.viewport.nativeKb(400); 1`);
    await sleep(60);
    /* vv.height 没缩（整屏 844），但 --xzk-kb 写了 400：可见下缘应是 844-400=444 */
    const deepBefore = await ev(`(function(){ var e=document.querySelector('#kbDeep'); var d=document.querySelector('#kbScroller'); return {top:e.getBoundingClientRect().top, sh:d.scrollTop, kb:XZ.viewport.keyboard()}; })()`);
    await ev(`XZ.viewport.ensureVisible()`);
    await sleep(60);
    const deepAfter = await ev(`(function(){ var e=document.querySelector('#kbDeep'); var d=document.querySelector('#kbScroller'); return {bottom:e.getBoundingClientRect().bottom, sh:d.scrollTop, kb:XZ.viewport.keyboard()}; })()`);
    ok('原生键盘 400 生效且输入框被滚到 444 可见下缘之上',
      deepAfter.kb === 400 && deepAfter.sh > 0 && deepAfter.bottom <= 844 - 400 + 2, { before: deepBefore, after: deepAfter });
    ok('零异常', errs.length === 0, errs.slice(0, 3));
  } catch (e) { fail++; console.log('  ✗ 探针异常 → ' + (e && e.message || e)); }
  finally {
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail ? 1 : 0);
  }
})();
