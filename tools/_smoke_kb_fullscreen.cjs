/* ===========================================================
   _smoke_kb_fullscreen.cjs — 浏览器全屏模式的键盘要把底栏顶上去（2026-12-04 红米 K80 Chrome）
   跑法：node tools/_smoke_kb_fullscreen.cjs（自起 8841 server）

   用户（红米 K80 · Chrome · 开了站内「全屏模式」）：
   「底部输入栏和键盘中间没有空隙」——实际是底栏整个被键盘盖住。
   病根：Fullscreen API 全屏时，安卓 Chrome 弹键盘**不缩任何视口**
   （布局与 visualViewport 都不动，真机诊断：焦点在框里、vv=783=inner=783、
   --xzk-kb=0），viewport.js 的 ①②两条差值路径全量到 0。
   修法：VirtualKeyboard API（Chrome 94+）——进全屏把 overlaysContent=true
   （行为中性：全屏里键盘本来就盖着），geometrychange 把真高度报上来，
   measure 里照原生那一路（nkb）原样补进 --xzk-kb；退全屏关掉＋清零。

   这里钉四件事：
     A. 源码：overlaysContent 只随 fullscreenchange 开关（出现一次）、
        measure 的 vkbH 有 fsActive() 守卫、退全屏清零；
     B. 运行期反向对照：**非全屏**时 geometry 报 300 也必须不生效
        （守卫挡住，vv 那条路径的浏览器行为不许被改）；
     C. 全屏：requestFullscreen → overlaysContent 自动 true；geometry
        报 300 → --xzk-kb=300、壳矮 300、底栏落在键盘上沿之上；
        改 380 要跟着涨；
     D. 退全屏：overlaysContent 回 false、补偿清零、壳回满高。
   ⚠ 量具里没有真键盘：navigator.virtualKeyboard 用 addScriptToEvaluateOnNewDocument
     在页面脚本之前塞一只假货（boundingRect 可改、dispatchEvent 同步派发）。
     进全屏需要用户激活：先试 evaluate 直调，被拒就走真点（Input.dispatchMouseEvent）
     点一枚临时按钮。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8841;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-fskb-' + Date.now());

const VW = 320, VH = 711;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\n[A] 源码口径');
  const vp = fs.readFileSync(path.join(ROOT, 'js/viewport.js'), 'utf8');
  ok('overlaysContent 只随 fullscreenchange 开关（只出现一次）', (vp.match(/overlaysContent = on/g) || []).length === 1);
  ok('measure 里 vkbH 有真全屏守卫', /if \(vkbH > 0 && fsActive\(\)\) px = Math\.max\(px, vkbH\);/.test(vp));
  ok('退全屏清零', /if \(!on && vkbH\) vkbH = 0;/.test(vp));
  ok('geometrychange 只在高度真变时 schedule', /if \(h !== vkbH\) \{ vkbH = h; schedule\(\); \}/.test(vp));
  ok('有 virtualKeyboard 特性检测（老内核空转）', /navigator\.virtualKeyboard \|\| null/.test(vp));
  ok('diag.js 报全屏键盘读数', /全屏键盘报/.test(fs.readFileSync(path.join(ROOT, 'js/diag.js'), 'utf8')));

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
      try {
        await new Promise((res, rej) => {
          http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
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
      if (m.method === 'Runtime.exceptionThrown') errors.push(String(m.params?.exceptionDetails?.text || 'exception'));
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
        throw new Error((d.text || 'err') + ' :: ' + (d.exception?.description || '') + ' :: ' + expression.slice(0, 90));
      }
      return r.result?.result?.value;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true, screenWidth: VW, screenHeight: VH });

    /* 假 virtualKeyboard：要在页面脚本跑起来之前就位（viewport.js 开机就读）。 */
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(function(){
        var ls = {};
        var vk = {
          overlaysContent: false,
          boundingRect: { x: 0, y: 0, width: 0, height: 0 },
          show: function(){}, hide: function(){},
          addEventListener: function(n, f){ (ls[n] = ls[n] || []).push(f); },
          removeEventListener: function(n, f){ var a = ls[n] || []; var i = a.indexOf(f); if (i >= 0) a.splice(i, 1); },
          dispatchEvent: function(ev){ (ls[ev.type] || []).slice().forEach(function(f){ f(ev); }); return true; }
        };
        try { Object.defineProperty(navigator, 'virtualKeyboard', { get: function(){ return vk; }, configurable: true }); }
        catch (e) { navigator.virtualKeyboard = vk; }
        window.__vk = vk;
      })();`
    });

    await send('Page.navigate', { url: BASE + '?_fskb=' + Date.now() });
    for (let i = 0; i < 90; i++) {
      if (await ev(`!!window.XZ && !!XZ.viewport && !!document.querySelector('#cxInput') && !!window.__vk`)) break;
      await sleep(150);
    }
    await ev(`localStorage.clear()`);
    await ev(`(function(){var b=document.querySelector('.hello-ok');if(b){b.click();return true;}return false;})()`);
    await sleep(300);

    const GEO = `(function(){
      var app=document.querySelector('.app'), comp=document.querySelector('.cx .composer');
      var r=function(e){if(!e)return null;var b=e.getBoundingClientRect();return [Math.round(b.top),Math.round(b.bottom)];};
      return {
        kb: XZ.viewport.keyboard(),
        attr: document.documentElement.getAttribute('data-kb'),
        varv: (getComputedStyle(document.documentElement).getPropertyValue('--xzk-kb')||'').trim(),
        app: r(app), comp: r(comp), inner: innerHeight,
        ov: __vk.overlaysContent
      };
    })()`;

    /* ---------- B. 反向对照：非全屏时 geometry 再大也不许生效 ---------- */
    console.log('\n[B] 非全屏：geometry 报 300 必须不生效');
    await ev(`document.querySelector('#cxInput').focus()`);
    await sleep(120);
    const b0 = await ev(GEO);
    ok('开局没有补偿、overlaysContent 关着', b0.kb === 0 && b0.attr === null && b0.ov === false, JSON.stringify(b0));
    await ev(`(function(){__vk.boundingRect.height=300;__vk.dispatchEvent({type:'geometrychange'});return 1})()`);
    await sleep(340);
    const b1 = await ev(GEO);
    ok('非全屏 geometry 300 不生效（守卫挡住）', b1.kb === 0 && b1.attr === null, JSON.stringify(b1));
    ok('非全屏 overlaysContent 仍关着（浏览行为没被改）', b1.ov === false);
    await ev(`(function(){__vk.boundingRect.height=0;__vk.dispatchEvent({type:'geometrychange'});return 1})()`);
    await sleep(200);

    /* ---------- C. 全屏：overlaysContent 自动开，geometry 补进壳 ---------- */
    console.log('\n[C] 进全屏：真激活 → overlaysContent=true → geometry 生效');
    await ev(`(function(){var b=document.createElement('button');b.id='fsGo';b.textContent='fs';
      b.style.cssText='position:fixed;left:4px;top:4px;width:60px;height:28px;z-index:99999;border:1px solid #888;background:#fff';
      b.onclick=function(){document.documentElement.requestFullscreen();};document.body.appendChild(b);return 1;})()`);
    /* 先试 evaluate 直调（部分无头允许）；不行就走真点。
       ⚠ requestFullscreen 被拒是 promise rejection，得 catch 掉别污染异常账。 */
    await ev(`(function(){var p=null;try{p=document.documentElement.requestFullscreen();}catch(e){}
      if(p&&p.catch)p.catch(function(){});return 1;})()`);
    await sleep(200);
    let fsOn = await ev(`!!document.fullscreenElement`);
    if (!fsOn) {
      const rect = await ev(`(function(){var b=document.querySelector('#fsGo');var r=b.getBoundingClientRect();
        return [r.left+r.width/2, r.top+r.height/2];})()`);
      for (const type of ['mousePressed', 'mouseReleased']) {
        await send('Input.dispatchMouseEvent', {
          type, x: rect[0], y: rect[1], button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1
        });
        await sleep(60);
      }
      await sleep(300);
      fsOn = await ev(`!!document.fullscreenElement`);
    }
    ok('进全屏了', fsOn === true);
    /* 真点把焦点挪到了 #fsGo 上：measure 只在有输入焦点时补偿，拉回输入框。
       （真机上焦点本来就在输入框里，这步只是量具的舞台动作。） */
    await ev(`document.querySelector('#cxInput').focus()`);
    await sleep(200);
    const c0 = await ev(GEO);
    ok('全屏里 overlaysContent 自动 true', c0.ov === true, JSON.stringify(c0));
    await ev(`(function(){__vk.boundingRect.height=300;__vk.dispatchEvent({type:'geometrychange'});return 1})()`);
    await sleep(340);
    const c1 = await ev(GEO);
    ok('geometry 300 → --xzk-kb 记 300', c1.kb === 300 && c1.varv === '300px' && c1.attr === '300', JSON.stringify(c1));
    ok('壳跟着矮 300', Math.abs((c1.app[1] - c1.app[0]) - (VH - 300)) <= 2, String(c1.app[1] - c1.app[0]));
    ok('底栏落在键盘上沿之上', c1.comp && c1.comp[1] <= c1.inner - 300 + 2, JSON.stringify(c1.comp));
    await ev(`(function(){__vk.boundingRect.height=380;__vk.dispatchEvent({type:'geometrychange'});return 1})()`);
    await sleep(340);
    const c2 = await ev(GEO);
    ok('改 380 → 壳再收一截', c2.kb === 380 && Math.abs((c2.app[1] - c2.app[0]) - (VH - 380)) <= 2, JSON.stringify(c2));
    /* 收起：报 0 要收回 */
    await ev(`(function(){__vk.boundingRect.height=0;__vk.dispatchEvent({type:'geometrychange'});return 1})()`);
    await sleep(340);
    const c3 = await ev(GEO);
    ok('geometry 0 → 补偿收回', c3.kb === 0 && c3.attr === null && Math.abs((c3.app[1] - c3.app[0]) - VH) <= 2, JSON.stringify(c3));

    /* ---------- D. 退全屏：overlaysContent 关＋残留清零 ---------- */
    console.log('\n[D] 退全屏：回 false、残留清零');
    await ev(`(function(){var p=document.exitFullscreen();if(p&&p.catch)p.catch(function(){});return 1;})()`);
    await sleep(400);
    const d1 = await ev(GEO);
    ok('退全屏 overlaysContent 回 false', d1.ov === false, JSON.stringify(d1));
    await ev(`(function(){__vk.boundingRect.height=420;__vk.dispatchEvent({type:'geometrychange'});return 1})()`);
    await sleep(340);
    const d2 = await ev(GEO);
    ok('退全屏后 geometry 420 也不生效', d2.kb === 0 && d2.attr === null, JSON.stringify(d2));

    const errs = errors.filter(e => !/favicon|Failed to load resource/i.test(e));
    ok('零异常', errs.length === 0, errs.slice(0, 3).join(' | '));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }

  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('smoke failed: ' + (e && e.message || e)); process.exit(2); });
