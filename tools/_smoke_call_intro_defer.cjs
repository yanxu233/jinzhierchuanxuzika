/* ===========================================================
   _smoke_call_intro_defer.cjs — 开屏没退完时不进来电（2026-12-04）
   ------------------------------------------------------------
   用户（iPhone 15 Pro Max · iOS 26.6.1 · Edge 加到主屏）：
     「如果打开网站的时候恰好来电就会卡死，挂断接听都点不动」。
   病根：来电层 .call-ov 原 z-index 96，压在开屏（120）与公告卡（110）之下：
   铃声响着、按钮却在那一层后面；开屏念寄语（sayHold）没完时 boot 还不退，
   能一直压着。改法两层：
     ① view-chuanxun.js 的 triggerIncoming 先过 introBusy：boot 没退／内测门
        还挂着＝把 callAt 往后挪 20 秒，等下一拍心跳（不重摇几小时的间隔）；
     ② .call-ov / .call-pick 抬到 140（高于公告卡 110 与开屏 120，仍低于内测门 150）。
   守：源码 3 项 + 运行期 6 项 + 零异常。
   跑法：node tools/_smoke_call_intro_defer.cjs（自起 8915 静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8915;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-callintro-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const read = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, b) => { if (e) { res.writeHead(404); res.end('nf'); return; } res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(b); });
});

(async () => {
  console.log('\n[A] 源码');
  const vp = read('js/view-chuanxun.js');
  const css = read('css/muse-views.css');
  ok('triggerIncoming 先过 introBusy', /if \(introBusy\(\)\) \{[\s\S]{0,220}callAt = Date\.now\(\) \+ 20000/.test(vp));
  ok('introBusy 认开屏未退与内测门', /function introBusy\(\)[\s\S]{0,320}boot--out[\s\S]{0,220}XZ\.gate/.test(vp));
  ok('来电层抬到 140（高于开屏 120／公告卡 110）', /\.call-ov\{[\s\S]{0,80}z-index:140/.test(css) && /\.call-pick\{[\s\S]{0,60}z-index:140/.test(css));

  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--mute-audio', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=390,844', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let devPort = 0;
    for (let i = 0; i < 90 && !devPort; i++) { try { devPort = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
    let list = null; for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(200); }
    ws = new WebSocket((list || []).find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text || 'exception');
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (m, p) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p || {} })); });
    const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.result && r.result.exceptionDetails) return 'THROW ' + (r.result.exceptionDetails.text || '') + ' ' + JSON.stringify(r.result.exceptionDetails.exception || {}).slice(0, 200); return r.result && r.result.result ? r.result.result.value : null; };
    const waitFor = async (expr, t) => { const t0 = Date.now(); while (Date.now() - t0 < (t || 15000)) { try { if (await ev(expr)) return true; } catch (e) {} await sleep(150); } return false; };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?ci=' + Date.now() + '#/home' });
    const ready = await waitFor(`!!(window.XZ && XZ.data && XZ.contacts && XZ.contacts().length && XZ.callTick && document.querySelector('#cxInput'))`);
    ok('页面就绪（联系人／callTick 都在）', ready);
    await sleep(400);

    console.log('\n[B] 运行期');
    /* 开屏还在（boot 节点在、没有 boot--out）→ 到点的来电不进来 */
    const bootOn = await ev(`(function(){var b=document.getElementById('boot');return !!b && !b.classList.contains('boot--out')})()`);
    ok('前置：开屏节点还在（未退场）', bootOn);
    await ev(`(function(){XZ.data.callAt=Date.now()-500;XZ.callCfg();XZ.callTick();return 1})()`);
    const deferred = await ev(`({ov:!!document.querySelector('.call-ov'), at:Number(XZ.data.callAt||0)-Date.now()})`);
    ok('开屏没退：这通不进来（没有 .call-ov）', !deferred.ov, JSON.stringify(deferred));
    ok('开屏没退：账往后挪了约 20 秒', deferred.at > 15000 && deferred.at <= 21000, deferred.at);
    ok('零铃声节点（没被铃声带起来）', await ev(`!document.querySelector('.call-ov')`));

    /* 开屏退场 + 门放行 → 同样的到点来电照常进 */
    await ev(`(function(){var b=document.getElementById('boot');if(b){b.classList.add('boot--out');}try{XZ.gate.open()}catch(e){}return 1})()`);
    await ev(`(function(){XZ.data.callAt=Date.now()-500;XZ.callCfg();XZ.callTick();return 1})()`);
    await sleep(500);
    ok('开屏退了：来电照常进来（.call-ov 在）', await ev(`!!document.querySelector('.call-ov')`));
    const z = await ev(`(function(){var o=document.querySelector('.call-ov');return o?parseInt(getComputedStyle(o).zIndex,10):0})()`);
    ok('来电层层高 140（高于公告卡 110／开屏 120）', z === 140, z);
    const hit = await ev(`(function(){
      var b=document.querySelector('.call-ov .call-end'); if(!b) return 'no-btn';
      var r=b.getBoundingClientRect(); if(!r.width) return 'zero';
      var el=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2);
      return el && (el===b || b.contains(el)) ? 'ok' : (el ? (el.className||el.tagName) : 'null');
    })()`);
    ok('挂断键真的在最上层（elementFromPoint 命中它）', hit === 'ok', hit);
    ok('零未捕获异常', exceptions.length === 0, exceptions.slice(0, 3));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail ? 1 : 0);
  }
})();
