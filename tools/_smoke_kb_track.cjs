/* 键盘补偿跟手：iOS 只在动画收尾报一次 resize 时，壳也要跟着键盘走（2026-12-02）
   用户（iPhone 17 · iOS 26.2 · Safari）：「聊天点开键盘时屏幕会剧烈弹跳，
   顶端会瞬间向下弹出大面积白色，然后又迅速拉回」。
   录屏逐帧量到：250ms 的键盘动画期间 visualViewport 不按帧报 resize，
   --xzk-kb 一拍跳 300px，.app 的高度跟着跳——所以看起来在弹。
   改法：聚焦期间补一枚 60ms 的钟（js/viewport.js），壳高再给 0.14s 过渡（CSS v273）。
   量具用一个假 visualViewport：**不派任何事件**，只改 height，
   看壳有没有在 300ms 内自己跟上；失焦之后改 height 必须不再动（钟真的停了）。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8864, CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-kbtrack2-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function chk(name, ok, got) { if (ok) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); } }
const read = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, b) => { if (e) { res.writeHead(404); res.end('nf'); return; } res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b); });
});

/* ---- 源码口径 ---- */
const vp = read('js/viewport.js');
const css = read('css/muse-views.css');
chk('源码：逐帧跟手（rAF），停稳后自己收钟（没焦点 10 帧／焦点还在 120 帧）',
  /requestAnimationFrame\(trackTick\)/.test(vp) && /kbIdle >= \(still \? 120 : 10\)/.test(vp));
chk('源码：旧的 60ms setInterval 已撤', !/setInterval\(pollTick, 60\)/.test(vp));
chk('源码：focusin 起钟', /addEventListener\('focusin'[\s\S]{0,220}startTrack\(\)/.test(vp));
chk('源码：pointerdown/touchstart/mousedown 三路都先起钟', /\['pointerdown', 'touchstart', 'mousedown'\]\.forEach/.test(vp) && /nearEditable\(e\.target\)\) startTrack\(\)/.test(vp));
chk('源码：切后台停钟、回前台焦点还在就续上', /document\.hidden\) stopTrack\(\)[\s\S]{0,120}startTrack\(\)/.test(vp));
chk('源码：壳高不再挂 .14s 过渡（逐帧已经是连续的，过渡只会滞后）',
  !/\.app\{transition:height/.test(css) && /过渡已撤/.test(css));
chk('源码：整页重画兜底只留给 APK 原生 WebView（Chrome/PWA/iOS 不跟着键盘重合成整页）',
  /if \(was >= 0 && nativeShell\(\)\) queueKick\(\)/.test(vp) &&
  /function nativeShell\(\)/.test(vp) && /window\.XZAndroid/.test(vp) && /window\.Capacitor/.test(vp));
chk('源码：重画兜底改成停稳后补一次（不再每变一拍就 kick 一次，防键盘动画里反复重建合成层）',
  /function queueKick\(\)/.test(vp) && /kickDue = now \+ 700/.test(vp) && !/if \(was >= 0 && nativeShell\(\)\) kickRepaint\(\)/.test(vp));
chk('源码：停稳后的补滚只排一组（不按每拍排三枚定时器）',
  /function scheduleSettle\(\)/.test(vp) && /if \(px > 0 && px !== was\) \{[\s\S]{0,420}scheduleSettle\(\);/.test(vp) &&
  !/setTimeout\(function \(\) \{ if \(XZ\.caretAfterLayout\) XZ\.caretAfterLayout\(\); \}, 620\)/.test(vp));

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let devPort = 0;
    for (let i = 0; i < 90 && !devPort; i++) { try { devPort = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
    let list = null; for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    ws = new WebSocket((list || []).find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (m, p) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p || {} })); });
    const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true })).result.result.value;
    const waitFor = async (expr, t) => { const t0 = Date.now(); while (Date.now() - t0 < (t || 14000)) { try { if (await ev(expr)) return true; } catch (e) {} await sleep(200); } return false; };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 402, height: 874, deviceScaleFactor: 3, mobile: true });
    /* 假 visualViewport：改 height 不派任何事件，模拟 iOS「动画期间不报 resize」 */
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(function(){var f={height:874,width:402,offsetTop:0,offsetLeft:0,scale:1,pageTop:0,pageLeft:0,
        addEventListener:function(){},removeEventListener:function(){},dispatchEvent:function(){return true}};
        try{Object.defineProperty(window,'visualViewport',{get:function(){return f},configurable:true});}catch(e){window.visualViewport=f}
        window.__fv=f;})();`
    });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?kb=' + Date.now() + '#/home' });
    const ok = await waitFor(`!!(window.XZ && XZ.viewport && document.querySelector('#cxInput'))`);
    chk('页面就绪（聊天输入框在）', ok);
    await ev(`(function(){if(XZ.splash)XZ.splash.hide();var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);
      /* 23 点后本地钟会弹「夜里免打扰」确认框盖住整页，把点输入框那一下吃掉（同 _smoke_redpacket）：关掉并摘掉。 */
      if(window.XZ&&XZ.nightSetMode)XZ.nightSetMode('off');var c=document.querySelector('.confirm');if(c&&c.parentNode)c.parentNode.removeChild(c);return 1})()`);
    await sleep(250);
    chk('起点：没有键盘补偿', await ev(`XZ.viewport.keyboard()===0 && !document.documentElement.hasAttribute('data-kb')`), await ev(`XZ.viewport.keyboard()`));
    /* 真点一下输入框（pointerdown 起钟 + 聚焦），模拟「手指按进去」这一拍 */
    const tap = async (sel) => {
      const p = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
      if (!p) return false;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(250); return true;
    };
    chk('真点输入框', await tap('#cxInput'));
    chk('焦点在输入框', await ev(`document.activeElement && document.activeElement.id==='cxInput'`), await ev(`document.activeElement&&(document.activeElement.id||document.activeElement.tagName)`));
    /* 只改 height，不派事件 */
    await ev(`window.__fv.height=520; 1`);
    await sleep(300);
    const kb = await ev(`XZ.viewport.keyboard()`);
    chk('无 resize 事件也能跟上（≈354）', Math.abs(kb - 354) <= 2, kb);
    chk('data-kb 与 --xzk-kb 同步写入', await ev(`document.documentElement.getAttribute('data-kb')==='354' && getComputedStyle(document.documentElement).getPropertyValue('--xzk-kb').trim()==='354px'`), await ev(`document.documentElement.getAttribute('data-kb')`));
    const appH = await ev(`Math.round(document.querySelector('.app').getBoundingClientRect().height)`);
    chk('壳高收到可见高（≈520，过渡期间容差 ±12）', Math.abs(appH - 520) <= 12, appH);
    chk('lastFocus 记到了这一拍读数', await ev(`(function(){var l=XZ.viewport.lastFocus();return !!l&&l.vvH===520&&l.pix===354})()`), await ev(`JSON.stringify(XZ.viewport.lastFocus())`));
    /* 键盘收起（同样不派事件） */
    await ev(`window.__fv.height=874; 1`);
    await sleep(300);
    chk('收起也跟着回到 0', await ev(`XZ.viewport.keyboard()===0 && !document.documentElement.hasAttribute('data-kb')`), await ev(`XZ.viewport.keyboard()`));
    /* 失焦 → 超时收钟：再改 height 不许动 */
    await ev(`document.activeElement && document.activeElement.blur(); 1`);
    await sleep(1600);
    await ev(`window.__fv.height=400; 1`);
    await sleep(350);
    chk('失焦后钟真的停了（改 height 不再补偿）', await ev(`XZ.viewport.keyboard()===0 && !document.documentElement.hasAttribute('data-kb')`), await ev(`XZ.viewport.keyboard()`));
    /* 再点一次能重新起钟 */
    await tap('#cxInput');
    await sleep(200);
    chk('再聚焦重新跟手（≈474）', Math.abs(await ev(`XZ.viewport.keyboard()`) - 474) <= 2, await ev(`XZ.viewport.keyboard()`));
    chk('零异常', exceptions.length === 0, exceptions);
  } finally {
    try { ws && ws.close(); } catch (e) {}
    chrome.kill(); server.close();
    console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail ? 1 : 0);
  }
})();
