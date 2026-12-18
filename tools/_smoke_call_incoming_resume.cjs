/* ===========================================================
   _smoke_call_incoming_resume.cjs — 开屏接回未接来电，接听/拒绝必须真点得动
   ------------------------------------------------------------
   用户（多机型实报）：「在开屏就接到了联系人的电话，点击接通或拒绝都没有反应」。
   病根：冷启动/刷新时 XZ.callRestoreOrSettle 会把「三分钟内还没接的来电」接回来
   （进程被系统杀掉、原生来电通知还在那一条路），openSession 画的是来电面
   （拒绝／接听），但局部态 `var st = resumed ? 'connected' : …` 只看 resumed
   ⇒ st='connected'，answerIncoming / rejectIncoming 一进门就 `st !== 'incoming'`
   静默 return：铃在响、字写着「来电…」，两枚钮点了全没反应。
   ⚠ 复原这条病只需把那一行改回只看 resumed —— 本量具的静态反向判据就守这一条。

   量：
     A 源码 5 条（新口径在／旧口径不在／两枚钮的 incoming 闸还在／来电分支照挂钟）
     B 运行期 8 条（开屏挂着接回来电／命中链顶端在来电层／真点接听进接通／
       账 outcome=answer／再来一通真点拒绝／层收走＋账 outcome=reject／
       反向：接通过的那一通仍收成小浮标、不弹来电面／零异常）
   跑法：node tools/_smoke_call_incoming_resume.cjs（自起 8925 静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
/* XZ_SERVE=dist 时把运行期那半跑在构建产物上（源码静态判据照看 ROOT）：
   压缩后变量名会变，能复量产物行为的就是这一档。 */
const SERVE = process.env.XZ_SERVE ? path.resolve(ROOT, process.env.XZ_SERVE) : ROOT;
const PORT = 8925;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-callresume-inc-' + Date.now());
const VW = 393, VH = 800;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}
const read = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  fs.readFile(path.join(SERVE, p), (e, b) => {
    if (e) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(b);
  });
});

(async () => {
  console.log('\n[A] 源码口径');
  const vp = read('js/view-chuanxun.js');
  ok('局部态先认 resumeIncoming（接回·未接＝incoming）',
    /var st = resumeIncoming \? 'incoming' : \(resumed \? 'connected'/.test(vp));
  ok('旧口径（只看 resumed 就写 connected）已退场',
    !/var st = resumed \? 'connected' : \(incoming \? 'incoming' : 'calling'\)/.test(vp));
  ok('answerIncoming 仍守着 st === incoming',
    /function answerIncoming\(\) \{\s*if \(st !== 'incoming'\) return;/.test(vp));
  ok('rejectIncoming 仍守着 st === incoming',
    /function rejectIncoming\(\) \{\s*if \(st !== 'incoming'\) return;/.test(vp));
  ok('来电分支照旧重挂响铃/未接的钟（resumeIncoming 走 else if (incoming)）',
    /else if \(incoming\) \{[\s\S]{0,400}ringT = setTimeout\(incomingMiss/.test(vp));

  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--mute-audio', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let devPort = 0;
    for (let i = 0; i < 90 && !devPort; i++) {
      try { devPort = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej));
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(200); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('没有页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') exceptions.push(String((m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (m, p) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) return 'THROW ' + (r.result.exceptionDetails.text || '') + ' ' + JSON.stringify(r.result.exceptionDetails.exception || {}).slice(0, 200);
      return r.result && r.result.result ? r.result.result.value : null;
    };
    const until = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 8000)) { if (await ev(expr)) return true; await sleep(150); }
      return false;
    };
    const realClick = async (sel) => {
      const pt = await ev(`(function(){ var b=document.querySelector(${JSON.stringify(sel)}); if(!b) return null; var rc=b.getBoundingClientRect(); return JSON.stringify({x:rc.left+rc.width/2,y:rc.top+rc.height/2}); })()`);
      if (!pt) return null;
      const p = JSON.parse(pt);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      return p;
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    console.log('\n[B] 运行期（开屏挂着时接回未接来电）');
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?' + Date.now() + '#/home' });
    const ready = await until(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`, 20000);
    ok('页面挂起来', ready);
    /* 等开屏正常退一次，把公告卡点掉，再重放开屏（等价于「刚打开就来了这通」）。 */
    await until(`(function(){var b=document.getElementById('boot'); if(!b) return true; var s=getComputedStyle(b); return b.classList.contains('boot--out')||s.pointerEvents==='none'||+s.opacity===0;})()`, 14000);
    await sleep(900);
    await ev(`(function(){var h=document.querySelector('.hello-ok'); if(h) h.click(); return true;})()`);
    await sleep(250);
    await ev(`(function(){ XZ.callSet({ talkEnable:false, voiceGreetProb:0, incomingEnable:true, resumeOnReload:true }); return true; })()`);
    await ev(`(function(){ XZ.splash.again(); return true; })()`);
    await sleep(500);
    const bootLive = await ev(`(function(){ var b=document.getElementById('boot'); if(!b) return false; var s=getComputedStyle(b); return !b.classList.contains('boot--out') && s.pointerEvents!=='none' && +s.opacity>0.5; })()`);
    ok('开屏此刻正挂着（不是已退场的壳）', bootLive);

    const ring = await ev(`(function(){
      var id = 'smk-inc-' + Date.now();
      XZ.data.calls = XZ.data.calls || [];
      XZ.data.calls.push({ id:id, cid:XZ.contactId(), incoming:true, mode:'voice', startAt:Date.now(), outcome:0, connAt:0 });
      try { XZ.save(); } catch (e) {}
      try { XZ.callRestoreOrSettle(); } catch (e) { return 'ERR:' + e.message; }
      var ov = document.querySelector('.call-ov');
      if (!ov) return 'no-ov';
      return JSON.stringify({ id:id, state:ov.dataset.state, cs:XZ.callState() && XZ.callState().state,
        kind:(ov.querySelector('.call-kind')||{}).textContent,
        line:(ov.querySelector('.call-state')||{}).textContent,
        acts:[].map.call(ov.querySelectorAll('.call-btn .cb-lb'), function(x){ return x.textContent; }) });
    })()`);
    let R = null; try { R = JSON.parse(ring); } catch (e) {}
    ok('开屏未退时接回一通未接来电 → 画来电面', !!(R && R.state === 'incoming'), ring);
    ok('内部态也是 incoming（不再偷偷当成已接通）', !!(R && R.cs === 'incoming'), R && R.cs);
    ok('卷头「语音通话」＋「来电…」＋拒绝/接听两枚钮', !!(R && R.kind === '语音通话' && R.line === '来电…' &&
      R.acts.join('/') === '拒绝/接听'), R && JSON.stringify(R.acts));

    /* 真手指：命中链顶端必须落在来电层里（不是被开屏或别的层盖住）。 */
    const hit = await ev(`(function(){
      var b = document.querySelector('.call-ov [data-act="answer"]');
      if (!b) return JSON.stringify({ missing:true });
      var rc = b.getBoundingClientRect();
      var top = document.elementsFromPoint(rc.left + rc.width/2, rc.top + rc.height/2)[0];
      return JSON.stringify({ inside: !!(top && top.closest && top.closest('.call-ov')), top: top ? top.tagName + '.' + top.className : '' });
    })()`);
    let H = null; try { H = JSON.parse(hit); } catch (e) {}
    ok('接听钮真点命中不被遮挡（顶端落在来电层里）', !!(H && H.inside), hit);

    await realClick('.call-ov [data-act="answer"]');
    const answered = await until(`(function(){ var ov=document.querySelector('.call-ov'); return !!(ov && ov.dataset.state==='connected') && XZ.callState() && XZ.callState().state==='connected'; })()`, 3500);
    ok('真点「接听」→ 接通（不再是点了没反应）', answered, await ev(`JSON.stringify({ov:(document.querySelector('.call-ov')||{}).dataset, cs:XZ.callState()})`));

    /* 收掉这通，看账落的是 answer。 */
    await ev(`(function(){ var b=document.querySelector('.call-ov [data-act="end"]'); if(b) b.click(); return true; })()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    const out1 = await ev(`(function(){ var r=(XZ.data.calls||[]).filter(function(x){return x.id===${JSON.stringify(R && R.id)};})[0]; return r ? r.outcome : 'no-rec'; })()`);
    ok('接通过的那笔账 outcome=answer', out1 === 'answer', out1);

    /* 再来一通未接来电（开屏仍在），这次真点拒绝。 */
    const ring2 = await ev(`(function(){
      var id = 'smk-inc2-' + Date.now();
      XZ.data.calls.push({ id:id, cid:XZ.contactId(), incoming:true, mode:'voice', startAt:Date.now(), outcome:0, connAt:0 });
      try { XZ.save(); } catch (e) {}
      try { XZ.callRestoreOrSettle(); } catch (e) { return 'ERR:' + e.message; }
      var ov = document.querySelector('.call-ov');
      return JSON.stringify({ id:id, state:(ov&&ov.dataset.state)||'no-ov', cs:XZ.callState() && XZ.callState().state });
    })()`);
    let R2 = null; try { R2 = JSON.parse(ring2); } catch (e) {}
    ok('第二通同样开成「来电」', !!(R2 && R2.state === 'incoming' && R2.cs === 'incoming'), ring2);
    await realClick('.call-ov [data-act="reject"]');
    const rejected = await until(`!document.querySelector('.call-ov')`, 3500);
    ok('真点「拒绝」→ 来电层当场收走', rejected);
    const out2 = await ev(`(function(){ var r=(XZ.data.calls||[]).filter(function(x){return x.id===${JSON.stringify(R2 && R2.id)};})[0]; return r ? r.outcome : 'no-rec'; })()`);
    ok('拒绝的那笔账 outcome=reject', out2 === 'reject', out2);

    /* 反向对照：接通过再接回（connAt 在）走的还是「小浮标」那支——
       证明 resumeIncoming 只认「没接通的来电」，没把刷新接回的正常通话改成来电面。 */
    const conn = await ev(`(function(){
      var id = 'smk-conn-' + Date.now();
      var rec = { id:id, cid:XZ.contactId(), incoming:true, mode:'voice', startAt:Date.now()-60000, connAt:Date.now()-45000, outcome:'', lines:[] };
      XZ.data.calls.push(rec);
      try { XZ.save(); } catch (e) {}
      try { XZ.callResumeAttach(rec); } catch (e) { return 'ERR:' + e.message; }
      var ov = document.querySelector('.call-ov');
      var mini = document.querySelector('.call-mini');
      return JSON.stringify({ id:id, ovHidden: !!(ov && ov.hidden), mini: !!mini, state: XZ.callState() && XZ.callState().state });
    })()`);
    let C = null; try { C = JSON.parse(conn); } catch (e) {}
    ok('反向：接通过再接回仍收成小浮标、不弹来电面', !!(C && C.mini && C.ovHidden && C.state === 'connected'), conn);
    await ev(`(function(){ var b=document.querySelector('.call-mini .cm-hang'); if(b) b.click(); return true; })()`);
    await until(`!document.querySelector('.call-mini')`, 3000);

    ok('零页面异常', exceptions.length === 0, exceptions.slice(0, 4).join(' | ') || '无');
  } catch (e) {
    console.log('  BOOT FAIL: ' + (e && e.message || e));
    fail++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n  ----');
  console.log('  PASS ' + pass + ' / FAIL ' + fail);
  if (fail) process.exitCode = 1;
})();
