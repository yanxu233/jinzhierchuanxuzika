/* ===========================================================
   _smoke_persist_idle.cjs — 存档落盘不再压在手感那一拍（2026-12-08）
   用户：「优化安卓和 ios 使用流畅度还能怎么优化」→ 选了「存档落盘不卡手」。

   病根：XZ.save() 的 120ms 尾随钟直接调 persist()，而 persist 里那一下
   JSON.stringify 是整棵数据的同步活——2 万条消息 ~300ms。发完消息、气泡
   正入场的那一拍主线程被它按住，读作「打字/发送偶尔一顿」。

   这一支守六件事：
     ① 源码：save 的尾随钟走 schedulePersist（空闲/帧后再落），不再直接 persist；
     ② 源码：flush / flushWait 仍是**同步** persist，一个字节都不许延后；
     ③ 源码：savePending 把「排着的那一拍」也算上（pagehide 才不会漏写）；
     ④ 源码：requestIdleCallback 缺失时先过一帧，另有 1.2s 兜底钟
        （后台标签里 rIC 根本不跑）；
     ⑤ 运行期：灌一份大档 → save() 本身不卡、110ms 内 rev 没动、没有长任务；
        随后自己落完、savePending 回 false；
     ⑥ 运行期：真派 pagehide 会当场同步写下去（不靠那只看不见的空闲钟）；
        连发一串 save 只落一次。
   跑法：node tools/_smoke_persist_idle.cjs          （源码）
         XZ_SERVE=dist node tools/_smoke_persist_idle.cjs   （量产物）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = path.join(ROOT, process.env.XZ_SERVE === 'dist' ? 'dist' : '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-persist-idle-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

/* ---------- ① 静态（永远读源码） ---------- */
console.log('\n[0] 源码');
const coreSrc = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
const saveFn = (coreSrc.match(/XZ\.save = function \(\) \{[\s\S]*?\n  \};/) || [''])[0];
const flushFn = (coreSrc.match(/XZ\.flush = function \(\) \{[\s\S]*?\n  \};/) || [''])[0];
const flushWaitFn = (coreSrc.match(/XZ\.flushWait = function \(\) \{[\s\S]*?\n  \};/) || [''])[0];
ok('save 的尾随钟走 schedulePersist（不再直接 persist）',
  /schedulePersist\(\);/.test(saveFn) && !/\bpersist\(\);/.test(saveFn));
ok('大档把尾随钟拉到 320ms（小档仍 120ms）',
  /persistSlow > 60 \? 320 : 120/.test(saveFn));
ok('flush 仍同步落盘', /return persist\(\);/.test(flushFn));
ok('flushWait 仍同步落盘', /var ok = persist\(\);/.test(flushWaitFn));
ok('savePending 把空闲那一拍也算上',
  /XZ\.savePending = function \(\) \{ return !!saveT \|\| idlePending; \}/.test(coreSrc));
ok('dropSaveT 会作废排着的空闲那一拍',
  /function dropSaveT\(\)[\s\S]{0,260}cancelIdlePersist\(\)/.test(coreSrc));
ok('没有 requestIdleCallback 时先过一帧再落宏任务',
  /function schedulePersist\(\)[\s\S]{0,1200}requestAnimationFrame[\s\S]{0,200}setTimeout\(run, 0\)/.test(coreSrc));
ok('另有 1.2s 兜底钟（后台标签里 rIC 不跑）',
  /fallbackT = setTimeout\(run, 1200\)/.test(coreSrc));

/* ---------- ② 运行期 ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg', '.webm': 'video/webm' };
let srv = null;

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = decodeURIComponent(u.pathname);
    if (p === '/' || !p) p = '/index.html';
    const fp = path.join(SERVE, p);
    fs.readFile(fp, (e, b) => {
      if (e) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
      res.end(b);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  const errs = [];
  let ws;
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) {
      try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!dp) await sleep(150);
    }
    const gj = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: dp, path: p }, (r) => {
        let s = ''; r.on('data', (d) => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const pg = (list || []).find((t) => t.type === 'page');
    ws = new WebSocket(pg.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.text);
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (x) => {
      const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error('EVAL ERR ' + JSON.stringify(r.result.exceptionDetails));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const end = Date.now() + (ms || 8000);
      while (Date.now() < end) { try { if (await ev(expr)) return true; } catch (e) {} await sleep(80); }
      return false;
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`typeof XZ === 'object'`)) break; await sleep(150); }
    if (!await until(`window.XZ && XZ.data && document.querySelector('#chatList')`, 15000)) throw new Error('聊天页没起来');
    await ev(`(function(){
      document.querySelectorAll('.hello').forEach(function(h){h.remove()});
      var nb=document.querySelector('.confirm [data-r="never"]'); if(nb) nb.click();
      document.querySelectorAll('.confirm').forEach(function(c){c.remove()});
      try{ XZ.splash && XZ.splash.hide(true); }catch(e){}
      var b=document.getElementById('boot'); if(b) b.remove();
      return 1})()`);

    console.log('\n[1] 灌一份大档（12 位 × 700 条，够让整份序列化有分量）');
    const seeded = await ev(`(function(){
      var d = XZ.data; d.chats = d.chats || {};
      for (var i = 0; i < 12; i++) {
        var cid = 'perfidle' + i;
        var box = d.chats[cid] = d.chats[cid] || { msgs: [] };
        box.msgs = [];
        for (var j = 0; j < 700; j++) {
          box.msgs.push({ id: 'pi' + i + '_' + j, from: (j % 3) ? 'me' : 'ta',
            text: '第' + j + '条：今天也辛苦了，早点睡，明天再说。', t: Date.now() - j * 1000 });
        }
      }
      return { chats: Object.keys(d.chats).length, msgs: 12 * 700 };
    })()`);
    ok('大档灌进去了', !!seeded && seeded.msgs === 8400, seeded);

    /* 先同步落一次：把 lastPersistRaw 与 persistSlow 建立起来，也让基线干净 */
    const flush0 = await ev(`(function(){
      var t0 = performance.now(); var ok = XZ.flush(); var dt = performance.now() - t0;
      return { ok: ok, dt: Math.round(dt), rev: XZ.data.rev || 0 };
    })()`);
    console.log('  （整份落一次：' + JSON.stringify(flush0) + '）');

    await ev(`(function(){
      window.__lt = [];
      try { new PerformanceObserver(function(l){ l.getEntries().forEach(function(e){ window.__lt.push(Math.round(e.duration)); }); })
        .observe({ entryTypes: ['longtask'] }); } catch (e) {}
      return 1})()`);

    console.log('\n[2] 发一条（XZ.save）之后：110ms 内不落盘、不卡主线程');
    const r = await ev(`(function(){
      var rev0 = XZ.data.rev || 0;
      var t0 = performance.now();
      XZ.save();
      var dt = performance.now() - t0;
      return { rev0: rev0, callMs: Math.round(dt * 10) / 10 };
    })()`);
    ok('XZ.save() 本身不干活（<10ms）', r && r.callMs < 10, r);
    await sleep(110);
    const mid = await ev(`({ rev: XZ.data.rev || 0, pending: !!XZ.savePending(), lt: (window.__lt || []).slice() })`);
    ok('110ms 时还没有落盘（让过了手感那一拍）', mid.rev === r.rev0, mid);
    ok('110ms 内没有长任务（>50ms）', !mid.lt.some((d) => d > 50), mid.lt);
    ok('这期间 savePending 为真（pagehide 不会漏写）', mid.pending === true, mid);

    const settled = await until(`(XZ.data.rev || 0) > ${r.rev0} && !XZ.savePending()`, 6000);
    const after = await ev(`({ rev: XZ.data.rev || 0, pending: !!XZ.savePending() })`);
    ok('随后自己落完了（rev 涨了、不再 pending）', settled && after.rev === r.rev0 + 1 && after.pending === false, after);

    console.log('\n[3] 真派 pagehide：当场同步写下去');
    const ph = await ev(`(function(){
      XZ.save();
      var pendingBefore = !!XZ.savePending();
      var rev0 = XZ.data.rev || 0;
      try { window.dispatchEvent(new Event('pagehide')); } catch (e) {}
      return { pendingBefore: pendingBefore, rev0: rev0, rev1: XZ.data.rev || 0, pendingAfter: !!XZ.savePending() };
    })()`);
    ok('挂着防抖时 pagehide 会当场写（rev 立即 +1）',
      ph && ph.pendingBefore === true && ph.rev1 === ph.rev0 + 1 && ph.pendingAfter === false, ph);

    console.log('\n[4] 连发一串 save 只落一次');
    const burst = await ev(`(function(){
      var rev0 = XZ.data.rev || 0;
      for (var i = 0; i < 12; i++) XZ.save();
      return { rev0: rev0, pending: !!XZ.savePending() };
    })()`);
    await sleep(110);
    const burstMid = await ev(`XZ.data.rev || 0`);
    ok('连发期间 110ms 内一次也没落', burstMid === burst.rev0, { rev0: burst.rev0, mid: burstMid });
    const burstEnd = await until(`(XZ.data.rev || 0) > ${burst.rev0} && !XZ.savePending()`, 6000);
    const burstAfter = await ev(`XZ.data.rev || 0`);
    ok('最后只落了一次（rev 恰好 +1）', burstEnd && burstAfter === burst.rev0 + 1, { rev: burstAfter, from: burst.rev0 });

    ok('全程没有页面异常', errs.length === 0, errs.slice(0, 3));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    if (srv) await new Promise((r) => srv.close(r));
  }
  console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAIL', e.stack || e.message); process.exit(1); });
