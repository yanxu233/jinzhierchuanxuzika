/* 序字卡 · 聊天壁纸不随键盘缩（2026-12-23）
   用户（iPhone 17 Pro Max · iOS 27.2.1 · Safari 添加到桌面）：
     「聊天功能使用键盘后壁纸会缩小（？壁纸两边有白边」
   病根：「完整」档的壁纸铺在 .cx 上，contain 按 .cx 当前高度缩放；
         独立窗口里键盘一弹，.app/.cx 被压矮，图跟着缩，两边露出大块白边。
   改法：壁纸改铺在 .cx 里那层绝对定位的 .cx-wall 上，高度认 100dvh
         （独立窗口里不跟键盘缩），键盘开着时只是 .cx 把下面截掉，图不缩；
         预览样张 .lk-real 与悬浮小窗 data-float 里仍按所在框高 100% 走。
   用法：node tools/_smoke_cx_wall_kb.cjs（自起 8995；XZ_SERVE=dist 跑产物） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PORT = 8995;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-cxwall-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (e !== undefined ? ' → ' + JSON.stringify(e) : '')); } };
const read = r => fs.readFileSync(path.join(ROOT, r), 'utf8');

/* ---------- A. 源码口径 ---------- */
const mvc = read('css/muse-views.css');
const vcx = read('js/view-chuanxun.js');
console.log('[A] 源码：壁纸独立成 .cx-wall 层、高度认 100dvh');
ok('CSS：.cx 立层（position:relative + isolation:isolate）', /\.cx\{position:relative;isolation:isolate\}/.test(mvc));
ok('CSS：.cx-wall 绝对定位、z-index -1、不吃点击', /\.cx > \.cx-wall\{[\s\S]{0,200}position:absolute;[\s\S]{0,200}height:100%;[\s\S]{0,120}z-index:-1;pointer-events:none/.test(mvc));
ok('CSS：@supports (height:100dvh) 里壁纸层高 100dvh', /@supports \(height:100dvh\)\{\s*\.cx > \.cx-wall\{height:100dvh\}/.test(mvc));
ok('CSS：预览样张与悬浮小窗回落到 100%', /\.lk-real \.cx > \.cx-wall,\s*html\[data-float\] \.cx > \.cx-wall\{height:100%!important\}/.test(mvc));
ok('CSS：用户壁纸规则挂到 .cx > .cx-wall', /html\[data-cx="user"\] \.cx > \.cx-wall\{[\s\S]{0,180}var\(--cx-img,none\)/.test(mvc));
ok('CSS：TA 装修背景挂到 .view.cx.deco-cx > .cx-wall', /\.view\.cx\.deco-cx > \.cx-wall\{[\s\S]{0,180}var\(--cx-img,none\)/.test(mvc));
ok('CSS：四档铺满方式都改挂 .cx > .cx-wall',
  /html\[data-cx-fit="contain"\] \.cx > \.cx-wall\{/.test(mvc) &&
  /html\[data-cx-fit="tile"\] \.cx > \.cx-wall\{/.test(mvc) &&
  /html\[data-cx-fit="stretch"\] \.cx > \.cx-wall\{/.test(mvc) &&
  /html\[data-cx-fit="cover"\] \.cx > \.cx-wall\{/.test(mvc));
ok('JS：聊天页骨架里挂了 .cx-wall 底图层', /'<div class="cx-wall" aria-hidden="true"><\/div>'/.test(vcx));

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: SERVE, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=440,956', 'about:blank'], { stdio: 'ignore' });
  let port = 0;
  for (let i = 0; i < 80 && !port; i++) { try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!port) await sleep(150); }
  const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
  const ver = await getJSON('/json/version');
  const bws = new WebSocket(ver.webSocketDebuggerUrl, { perMessageDeflate: false }); await new Promise(r => bws.once('open', r));
  let id = 0; const waits = new Map();
  bws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
  const send = (m, p) => new Promise(res => { const n = ++id; waits.set(n, res); bws.send(JSON.stringify({ id: n, method: m, params: p || {} })); });
  const tid = (await send('Target.createTarget', { url: BASE })).result.targetId;
  await sleep(1000);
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
    await s('Runtime.enable'); await s('Page.enable'); await s('Network.enable');
    await s('Emulation.setDeviceMetricsOverride', { width: 440, height: 956, deviceScaleFactor: 3, mobile: true, screenWidth: 440, screenHeight: 956 });
    await s('Network.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1' });
    await s('Page.navigate', { url: BASE + '?_cxwall=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`!!(window.XZ && XZ.viewport && document.querySelector('#cxInput'))`)) break; await sleep(150); }
    await ev(`(function(){var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);var g=document.querySelector('.gate');if(g&&g.parentNode)g.parentNode.removeChild(g);return 1})()`);
    await sleep(350);

    console.log('\n[B] 运行期：完整档壁纸挂在 .cx-wall，键盘压矮壳时图不缩');
    const svg1 = "data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%2240%22%20height=%22100%22%3E%3Crect%20width=%2240%22%20height=%22100%22%20fill=%22%23aabbcc%22/%3E%3C/svg%3E";
    await ev(`(function(){
      var r=document.documentElement;
      r.style.setProperty('--cx-img','url("${svg1}")');
      r.setAttribute('data-cx','user');
      r.setAttribute('data-cx-fit','contain');
      r.style.setProperty('--cx-pos-x','50%'); r.style.setProperty('--cx-pos-y','50%');
      return 1;
    })()`);
    await sleep(150);
    const base = await ev(`(function(){
      var wall=document.querySelector('.view.cx > .cx-wall'), cx=document.querySelector('.view.cx'), app=document.querySelector('.app');
      if(!wall||!cx||!app) return null;
      var wr=wall.getBoundingClientRect(), cr=cx.getBoundingClientRect(), ws=getComputedStyle(wall);
      return {w:Math.round(wr.width),h:Math.round(wr.height),top:Math.round(wr.top),left:Math.round(wr.left),
        cxH:Math.round(cr.height),appH:Math.round(app.height),z:ws.zIndex,pe:ws.pointerEvents,
        bg:ws.backgroundImage.slice(0,160),sz:ws.backgroundSize,pos:ws.backgroundPosition};
    })()`);
    ok('壁纸层存在、跟聊天页同宽同高铺满、z-index -1、不吃点击',
      !!base && base.w >= 420 && base.w === (await ev(`Math.round(document.querySelector('.view.cx').getBoundingClientRect().width)`)) &&
      base.h >= 950 && base.top === 0 && base.z === '-1' && base.pe === 'none', base);
    ok('完整档 background-size 仍是 contain,contain', !!base && /^contain, contain$/.test(base.sz), base && base.sz);
    ok('壁纸图挂上 --cx-img（SVG 出现）', !!base && /aabbcc|svg/.test(base.bg), base && base.bg);
    try {
      const shot = await s('Page.captureScreenshot', { format: 'png' });
      if (shot && shot.result && shot.result.data) {
        fs.mkdirSync(path.join(ROOT, '_shots', 'probe'), { recursive: true });
        fs.writeFileSync(path.join(ROOT, '_shots', 'probe', 'cx_wall_kb_probe.png'), Buffer.from(shot.result.data, 'base64'));
      }
    } catch (e) {}

    const shrink = await ev(`(function(){
      var r=document.documentElement, b=document.body;
      r.style.setProperty('--xzk-kb','306px');
      r.style.height='650px'; b.style.height='650px';
      var wall=document.querySelector('.view.cx > .cx-wall'), cx=document.querySelector('.view.cx'), app=document.querySelector('.app');
      var wr=wall.getBoundingClientRect(), cr=cx.getBoundingClientRect(), ar=app.getBoundingClientRect();
      var out={wallH:Math.round(wr.height),wallW:Math.round(wr.width),cxH:Math.round(cr.height),appH:Math.round(ar.height),
        sh:document.documentElement.scrollHeight, sz:getComputedStyle(wall).backgroundSize};
      r.style.height=''; b.style.height='';
      r.style.removeProperty('--xzk-kb');
      return out;
    })()`);
    ok('模拟键盘：壳/.cx 压到 650，壁纸层仍 956 高、宽度不变（不跟键盘缩）',
      shrink.appH === 650 && shrink.cxH === 650 && shrink.wallH >= 950 && shrink.wallW >= 420, shrink);
    ok('键盘压矮时 contain 档不重算、整页也不溢出', /^contain, contain$/.test(shrink.sz) && shrink.sh <= 956, shrink);

    const after = await ev(`(function(){
      var wall=document.querySelector('.view.cx > .cx-wall'), cx=document.querySelector('.view.cx');
      var wr=wall.getBoundingClientRect(), cr=cx.getBoundingClientRect();
      return {wallH:Math.round(wr.height),cxH:Math.round(cr.height),cxW:Math.round(cr.width)};
    })()`);
    ok('收键盘后壳与壁纸层都回到原高', after.cxH >= 950 && after.wallH >= 950 && after.cxW >= 420, after);

    console.log('\n[C] TA 装修背景与无壁纸态');
    const svg2 = "data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%2240%22%20height=%22100%22%3E%3Crect%20width=%2240%22%20height=%22100%22%20fill=%22%23ddeeff%22/%3E%3C/svg%3E";
    const deco = await ev(`(function(){
      var cx=document.querySelector('.view.cx');
      cx.classList.add('deco-cx');
      cx.style.setProperty('--cx-img','url("${svg2}")');
      var bg=getComputedStyle(cx.querySelector('.cx-wall')).backgroundImage;
      return bg.slice(0,160);
    })()`);
    ok('TA 装修背景经 .deco-cx 也铺到 .cx-wall', /ddeeff|svg/.test(deco), deco);
    const plain = await ev(`(function(){
      var r=document.documentElement, cx=document.querySelector('.view.cx');
      cx.classList.remove('deco-cx'); cx.style.removeProperty('--cx-img');
      r.removeAttribute('data-cx'); r.style.removeProperty('--cx-img');
      var wall=cx.querySelector('.cx-wall');
      return {bg:getComputedStyle(wall).backgroundImage, old:getComputedStyle(cx).backgroundImage};
    })()`);
    ok('没壁纸时壁纸层与 .cx 都是 none', plain.bg === 'none' && plain.old === 'none', plain);
    ok('零异常', errs.length === 0, errs);

    console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
    ws.close(); bws.close(); chrome.kill(); server.kill();
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.error('FAIL', e);
    try { ws.close(); bws.close(); chrome.kill(); server.kill(); } catch (_) {}
    process.exit(1);
  }
})();
