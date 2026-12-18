/* 序字卡 · 公告卡「检查更新」一行 量具（2026-12-04）
   参考言字卡开屏 #ageGateUpdate 给公告卡补的行：进卡问一次线上 version.json，
   四态文案，newer 态点按拉新版重开（XZ.updateCheck.refresh）。
   判据：
     A 静态接线：boot.js 有 #helloUpdCheck + chkQuery；update-check.js 暴露 probe/refresh
     B same 态：真开页面等公告卡，probe 回执后行亮起、文案带「线上也是这一版」
     C fail 态：CDP Fetch 拦截 version.json 回 404 → 点按 → 「网络不稳」
     D newer 态：拦截回 v9.9.9 → 点按 → 「线上已有新版 v9.9.9」＋行加 is-newer
     E 拉新版闭环：newer 态再点 → 文案「正在拉取新版」→ 整页导航带 ?v= 时间戳
   反向对照：B/C/D 三态互为反向（判据读的是真实回执不是写死文案）；
   D 的 v9.9.9 若 wiring 没接或判据错必红。
   ⚠ update-check.js 的后台 check 也在拉 version.json（4.2s 后）：公告卡开着时
     busy() 拦住弹窗，量具照常；拦截器的 mode 是全局的，后台那次也会被改写——
     无妨，它只把弹窗往后推，不碰公告卡这一行。
   用法：node tools/_smoke_hello_updcheck.cjs */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8836, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-hellochk-' + Date.now());
const OUT = path.join(ROOT, '_shots');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  /* 静态接线（A 段） */
  const bootSrc = fs.readFileSync(path.join(ROOT, 'js/boot.js'), 'utf8');
  const updSrc = fs.readFileSync(path.join(ROOT, 'js/update-check.js'), 'utf8');
  ok('A1 boot.js 有 #helloUpdCheck 容器', bootSrc.includes('id="helloUpdCheck"'));
  ok('A2 boot.js 有 chkQuery 接线且认 probe 回执', bootSrc.includes('chkQuery') && bootSrc.includes('XZ.updateCheck.probe'));
  ok('A3 update-check.js 暴露 probe', /probe:\s*function/.test(updSrc));
  ok('A4 update-check.js 暴露 refresh（同一只手）', /refresh:\s*refresh\b/.test(updSrc));

  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
    let ws;
    try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; }
      catch (e) { await sleep(150); }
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
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /index\.html|127\.0\.0\.1/.test(t.url || '')) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('没有可连的页面');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); let exceptions = 0;
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') exceptions++;
      if (m.method === 'Fetch.requestPaused') onFetchPaused(m.params);
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.error) throw new Error('CDP ' + JSON.stringify(r.error));
      const rr = r.result || {};
      if (rr.exceptionDetails) throw new Error('页面异常 ' + JSON.stringify(rr.exceptionDetails.exception || rr.exceptionDetails));
      return rr.result ? rr.result.value : undefined;
    };
    const shot = async (name) => {
      const s = await send('Page.captureScreenshot', { format: 'png' });
      if (s.result && s.result.data) fs.writeFileSync(path.join(OUT, name), Buffer.from(s.result.data, 'base64'));
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: false });

    /* version.json 桩：__stubMode 决定回什么
       same → 原样 0.3.486；fail → 断网；newer → 9.9.9
       ⚠ 别走 CDP Fetch 拦截（三坑当场踩全）：
         ① urlPattern '*version.json*' 一个事件都拦不到，只能 '*' 全拦再分流；
         ② 没有 interceptionStage 这个字段（旧写法静默不生效）；
         ③ sw.js 注册后页面 fetch 走 SW 通道，页面 target 连 setBypassServiceWorker
            都压不住，version.json 那一发在拦截里根本不出现——探针实测 0 paused。
       改在 document-start 用 addScriptToEvaluateOnNewDocument 把 fetch 桩掉：
       只认 URL 带 version.json 的，其余透传真 fetch，判据完全确定。 */
    const realVer = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8'));
    /* 桩认两个版号来源：version.json 与 js/version.js（2026-12-04 起检测会两边都问、
       取较新的那个）。同一个 __stubMode 一起切：
         same  → 两边都给真实号；
         fail  → 两边都 reject（这才是真断网）；
         newer → json 给 9.9.9、js 给真实号（取新的，仍 9.9.9）。
       ⚠ 两处都要桩住：只桩 json 时 js/version.js 会照实回答，fail 态永远测不出来。
       same 分支的报文用 JSON.stringify(JSON.stringify(...)) 一次成字面量嵌进去，
       不做手工转义（上一版转义套娃当场写坏）。 */
    const STUB = [
      "window.__stubMode='same';",
      "(function(){var rf=window.fetch;",
      "var SAME=" + JSON.stringify(JSON.stringify(realVer)) + ";",
      "var NEWER=" + JSON.stringify(JSON.stringify({ ver: '9.9.9', date: realVer.date || '2026-12-04' })) + ";",
      "var JSJS='(function(){var E=window.XZ=window.XZ||{};E.VERSION=" + JSON.stringify(String(realVer.ver || '')) + ";})();';",
      "window.fetch=function(input,init){",
      "var u=String(typeof input==='string'?input:(input&&input.url)||'');",
      "var m=window.__stubMode||'same';",
      "var isJson=/version\\.json/.test(u), isJs=/js\\/version\\.js/.test(u);",
      "if(isJson||isJs){",
      "if(m==='fail')return Promise.reject(new TypeError('stub: network fail'));",
      "if(isJs)return Promise.resolve(new Response(JSJS,{status:200,headers:{'Content-Type':'text/javascript'}}));",
      "var b=m==='newer'?NEWER:SAME;",
      "return Promise.resolve(new Response(b,{status:200,headers:{'Content-Type':'application/json'}}));}",
      "return rf.call(window,input,init);};})()"
    ].join('\n');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });

    await send('Page.navigate', { url: BASE });

    /* 等公告卡（开屏 4.5s 自退＋门按 webdriver 放行） */
    let hello = false;
    for (let i = 0; i < 120 && !hello; i++) {
      try { hello = await ev("!!document.querySelector('.hello')"); } catch (e) { await sleep(300); continue; }
      if (!hello) await sleep(250);
    }
    ok('B0 公告卡出现', hello);
    if (!hello) throw new Error('公告卡没出现，后面没法量');

    /* 等 probe 回执（行从 hidden 变亮） */
    const btnText = async () => {
      try { return await ev("(function(){var b=document.querySelector('.hello-chk');var w=document.getElementById('helloUpdCheck');if(!b||!w)return '';return w.hidden?'(hidden)':b.textContent;})()"); }
      catch (e) { return ''; }
    };
    let t = '';
    for (let i = 0; i < 60 && !t; i++) { t = await btnText(); if (!t) await sleep(300); }
    ok('B1 same 态：行亮起且文案自报家门', /检查更新：/.test(t) && /线上也是这一版/.test(t), t);
    ok('B2 same 态不带新版话术（反向：判据读真实回执）', !/线上已有新版/.test(t) && !/网络不稳/.test(t), t);
    await shot('hello_updcheck_same.png');

    /* C fail 态：桩切断网再点一次 */
    await ev("window.__stubMode='fail'");
    const realClick = async (sel) => {
      const r = await ev("(function(){var b=document.querySelector('" + sel + "');if(!b)return null;b.scrollIntoView({block:'center'});var rc=b.getBoundingClientRect();return {x:rc.x+rc.width/2,y:rc.y+rc.height/2};})()");
      if (!r) throw new Error('找不到 ' + sel);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    };
    await realClick('.hello-chk');
    t = '';
    for (let i = 0; i < 60 && !(/网络不稳/.test(t)); i++) { t = await btnText(); if (!/网络不稳/.test(t)) await sleep(300); }
    ok('C1 fail 态：网络没答上要说实话', /网络不稳/.test(t) && /再试/.test(t), t);

    /* D newer 态：桩切 9.9.9 再点 */
    await ev("window.__stubMode='newer'");
    await realClick('.hello-chk');
    t = '';
    for (let i = 0; i < 60 && !(/线上已有新版/.test(t)); i++) { t = await btnText(); if (!/线上已有新版/.test(t)) await sleep(300); }
    ok('D1 newer 态：报出线上版号与本页版号', /线上已有新版 v9\.9\.9/.test(t) && /这一页是 v/.test(t), t);
    const isHot = await ev("(function(){var w=document.getElementById('helloUpdCheck');return !!(w&&w.classList.contains('is-newer'));})()");
    ok('D2 newer 态行加 is-newer（样式加重一档）', isHot);
    await shot('hello_updcheck_newer.png');

    /* E 拉新版闭环：再点 → 文案改「正在拉取」→ 整页导航带 ?v= */
    await realClick('.hello-chk');
    let pulling = '';
    for (let i = 0; i < 20 && !pulling; i++) { pulling = await btnText(); if (!/正在拉取新版/.test(pulling)) { pulling = ''; await sleep(200); } }
    ok('E1 点击后先说「正在拉取新版」', /正在拉取新版/.test(pulling), pulling);
    let navOk = false;
    for (let i = 0; i < 80 && !navOk; i++) {
      try { navOk = /\?v=\d+/.test(await ev('location.href')); } catch (e) { /* 导航中 evaluate 可能失败 */ }
      if (!navOk) await sleep(300);
    }
    ok('E2 整页重开且带 ?v= 时间戳（refresh 那只手）', navOk);

    ok('Z 全程零页面异常', exceptions === 0, exceptions);
  } catch (e) {
    fail++;
    console.log('  ✗ 量具中断 → ' + (e && e.message || e));
  } finally {
    try { if (ws) ws.close(); } catch (e2) {}
    try { chrome.kill(); } catch (e2) {}
    try { server.kill(); } catch (e2) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e2) {}
  }
  console.log('  —— ' + pass + ' 通过 / ' + fail + ' 失败 ——');
  process.exit(fail ? 1 : 0);
})();
