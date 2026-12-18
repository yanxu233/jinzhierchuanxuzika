/* 序字卡 · 小窗里不许再冒「桌面前台弹窗」（2026-12-04）
   用户：APK 的悬浮小框里出现一条「那刻夏 / 拨打电话」的白卡（＝站内前台横幅 .fg）。

   病根（先量）：浮窗页 index.html?float=1&cid=… 不跑路由，XZ.view 是 undefined；
   而 view-chuanxun/core 里的调用点全是 `if (XZ.view === 'chuanxun') notifyFor(…) else send(…)`
   → 一律落到 send；send 的 pageHidden() 回落 document.hidden，而小窗这枚 WebView
   正被看着（false）→ 当成「人在前台」→ fg() 在小窗里画横幅，压住聊天。
   修法：notify.js 里给浮窗页一条独立口径（floatMode / floatVerdict）——
   小窗画得出来的是 in-view，画不出来的也不压横幅；fg() 在浮窗页直接返回 null。

   用量：node tools/_smoke_float_deskpop.cjs（自起 8961） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8961;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-deskpop-smoke-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (e !== undefined ? ' → ' + JSON.stringify(e) : '')); } };

/* ---------- 静态口径（源码） ---------- */
function staticChecks() {
  const src = fs.readFileSync(path.join(ROOT, 'js/notify.js'), 'utf8');
  ok('静态：浮窗页有一条独立判据 floatMode()', /function\s+floatMode\s*\(/.test(src) && /XZ\.floatPage/.test(src));
  ok('静态：fg() 开头就为浮窗页让路', /function\s+fg\s*\(o\)\s*\{[\s\S]{0,400}?if\s*\(floatMode\(\)\)\s*return\s+null/.test(src));
  const sendBlock = (src.match(/send:\s*function\s*\(o\)\s*\{[\s\S]*?\n    \},/) || [''])[0];
  ok('静态：notify.send 先问浮窗页口径', /floatVerdict\(o\)/.test(sendBlock));
  const forBlock = (src.match(/XZ\.notifyFor\s*=\s*function\s*\(view,\s*o\)\s*\{[\s\S]*?\n  \};/) || [''])[0];
  ok('静态：notifyFor 同一口径', /floatVerdict\(o\)/.test(forBlock));
  ok('静态：浮窗页的「正看着」按 XZ.floatCid 判（不靠 XZ.view）',
    /function\s+watching[\s\S]{0,500}?floatMode\(\)\s*\)\s*return\s+cid\s*===\s*floatCidOf\(\)/.test(src));
}

(async () => {
  staticChecks();
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=360,700', 'about:blank'], { stdio: 'ignore' });
  let port = 0;
  for (let i = 0; i < 80 && !port; i++) { try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!port) await sleep(150); }
  const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
  const ver = await getJSON('/json/version');
  const bws = new WebSocket(ver.webSocketDebuggerUrl, { perMessageDeflate: false }); await new Promise(r => bws.once('open', r));
  let id = 0; const waits = new Map();
  bws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
  const send = (m, p) => new Promise(res => { const n = ++id; waits.set(n, res); bws.send(JSON.stringify({ id: n, method: m, params: p || {} })); });
  const tid = (await send('Target.createTarget', { url: BASE })).result.targetId;
  await sleep(1400);
  const page = (await getJSON('/json/list')).find(t => t.id === tid && t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false }); await new Promise(r => ws.once('open', r));
  let pid = 0; const ww = new Map(); const errs = [];
  ws.on('message', raw => {
    const m = JSON.parse(raw);
    if (m.id && ww.has(m.id)) { ww.get(m.id)(m); ww.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') errs.push(String((m.params.exceptionDetails && m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || '').slice(0, 160));
  });
  const s = (m, p) => new Promise(res => { const n = ++pid; ww.set(n, res); ws.send(JSON.stringify({ id: n, method: m, params: p || {} })); });
  const ev = e => s('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }).then(r => {
    const r0 = r.result || {};
    if (r0.exceptionDetails) throw new Error('页面异常: ' + JSON.stringify(r0.exceptionDetails).slice(0, 200));
    return r0.result && r0.result.value;
  });
  const countFg = () => ev(`(function(){return {fg:document.querySelectorAll('.fg').length, kids:(document.querySelector('.fg-stack')||{children:[]}).children.length}})()`);
  try {
    await s('Runtime.enable');

    /* ================= 一、浮窗页：一条横幅都不许画 ================= */
    await s('Page.navigate', { url: BASE + '?float=1&cid=c0' });
    await sleep(1400);
    for (let i = 0; i < 60; i++) { if (await ev('!!(window.XZ&&XZ.ViewChuanxun&&XZ.notify)')) break; await sleep(250); }
    await sleep(700);
    const fp = await ev(`(function(){return {float:!!XZ.floatPage(),fid:XZ.floatCid,view:XZ.view,hidden:document.hidden,
      cid:XZ.contactId(),fg:document.querySelectorAll('.fg').length}})()`);
    ok('浮窗页开场：标记在、cid 在、还没横幅', fp.float && fp.fid === 'c0' && fp.fg === 0, fp);

    /* [1] 这一位自己的消息：小窗里已经画出来了 → in-view，不压横幅 */
    const a1 = await ev(`(function(){var r=XZ.notify.send({cid:'c0',body:'拨打电话',src:'chat',uid:'chat:c0'});
      return {r:r,fg:document.querySelectorAll('.fg').length};})()`);
    ok('同一位的消息：判 in-view 且不画横幅', a1.r === 'in-view' && a1.fg === 0, a1);

    /* [2] 同一条从 notifyFor 进来（聊天页调用点改走这一口也不会漏） */
    const a2 = await ev(`(function(){var r=XZ.notifyFor('chuanxun',{cid:'c0',body:'拨打电话',src:'chat',uid:'chat:c0'});
      return {r:r,fg:document.querySelectorAll('.fg').length};})()`);
    ok('同一位的消息走 notifyFor 也不画横幅', a2.r === 'in-view' && a2.fg === 0, a2);

    /* [3] 别人的消息：小窗画不出来，也不许在这枚窗里压横幅（主页面那一份自己判） */
    const a3 = await ev(`(function(){var r1=XZ.notify.send({cid:'cX',body:'别人的一句',src:'chat',uid:'chat:cX'});
      var r2=XZ.notifyFor('chuanxun',{cid:'cX',body:'别人的一句',src:'chat',uid:'chat:cX'});
      return {r1:r1,r2:r2,fg:document.querySelectorAll('.fg').length};})()`);
    ok('别人的消息：不是 fg、横幅数仍 0', a3.r1 !== 'fg' && a3.r2 !== 'fg' && a3.fg === 0, a3);

    /* [4] 直呼 XZ.notify.fg()（信箱等别的来源、或者将来谁直接调）：浮窗页返回 null */
    const a4 = await ev(`(function(){var el=XZ.notify.fg({cid:'c0',body:'直接画一条',uid:'chat:c0'});
      return {null:el===null,fg:document.querySelectorAll('.fg').length};})()`);
    ok('浮窗页直呼 fg()：返回 null，不落 DOM', a4.null && a4.fg === 0, a4);

    /* [5] 真回话链：发一句、等 TA 回话落地——整条链路（view-chuanxun 的 notify）也不许冒横幅。
       先种一组字卡：fresh profile 里没有可取的词，planReply 会空转（同 _smoke_float_page）。 */
    await ev(`(function(){var g=XZ.newGroup({name:'浮窗回话',category:'主字卡'});XZ.addCards(g.id,['在呢','嗯','听着']);
      XZ.data.settings.replyMin=1;XZ.data.settings.replyMax=1;XZ.data.settings.rnProb=0;return 1})()`);
    await ev(`(function(){var i=document.querySelector('#cxInput');i.value='在吗';i.dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('#cxSend').click();return true})()`);
    let replied = false;
    for (let i = 0; i < 60; i++) {
      const last = await ev(`(function(){var m=XZ.chat().msgs;var x=m[m.length-1]||{};return {from:x.from,n:m.length}})()`);
      if (last && last.from === 'ta' && last.n >= 2) { replied = true; break; }
      await sleep(300);
    }
    const a5 = await countFg();
    ok('真回话链落地后：小窗里仍 0 条横幅', replied && a5.fg === 0 && a5.kids === 0, { replied: replied, a5: a5 });

    /* [6] TA 主动说的一句（XZ.notifyTa 那一口）同样不压横幅 */
    const a6 = await ev(`(function(){XZ.notifyTa(XZ.contactId(),{from:'ta',text:'我先说一句'});return document.querySelectorAll('.fg').length})()`);
    ok('TA 主动说一句：不画横幅', a6 === 0, { fg: a6 });

    /* [7] 浮窗页没有系统通知桥——别指望它；但确认这条路径没抛错 */
    const a7 = await ev(`(function(){try{return {bg:XZ.notify.bg({cid:'c0',body:'x',src:'chat'}),fg:document.querySelectorAll('.fg').length};}catch(e){return {err:String(e)}}})()`);
    ok('浮窗页 bg() 不抛错、不画横幅', !a7.err && a7.fg === 0, a7);

    /* ================= 二、普通页面：桌面前台弹窗照旧（反向对照） ================= */
    await s('Page.navigate', { url: BASE + '#/' });
    await sleep(2200);
    for (let i = 0; i < 60; i++) { if (await ev(`typeof XZ==='object' && !!XZ.data && !!XZ.notify`)) break; await sleep(250); }
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');
      try{XZ.notify.hide();}catch(e){}return 1})()`);
    await sleep(500);
    const main = await ev(`(function(){return {float:!!(XZ.floatPage&&XZ.floatPage()),view:XZ.view,cid:XZ.contactId&&XZ.contactId()}})()`);
    ok('主页面不是浮窗页', main.float === false, main);
    const b1 = await ev(`(function(){var r=XZ.notify.send({cid:'cX',body:'别人的一句',src:'chat',uid:'chat:cX'});
      return {r:r,fg:document.querySelectorAll('.fg').length};})()`);
    ok('主页面：别人的消息照旧弹前台横幅（反向）', b1.r === 'fg' && b1.fg >= 1, b1);
    await ev(`(function(){try{XZ.notify.hide();}catch(e){}return 1})()`);
    await sleep(250);
    const b2 = await ev(`(function(){var r=XZ.notify.send({cid:XZ.contactId(),body:'正在看的这一句',src:'chat',uid:'chat:'+XZ.contactId()});
      return {r:r,fg:document.querySelectorAll('.fg').length};})()`);
    ok('主页面：正看着的这一位仍判 in-view（反向）', b2.r === 'in-view' && b2.fg === 0, b2);
    const b3 = await ev(`(function(){var el=XZ.notify.fg({cid:'cX',body:'直接画一条'});return {ok:!!el,fg:document.querySelectorAll('.fg').length};})()`);
    ok('主页面：直呼 fg() 照画（反向）', b3.ok && b3.fg >= 1, b3);

    ok('零页面异常', errs.length === 0, errs.slice(0, 3));
  } finally {
    try { await send('Target.closeTarget', { targetId: tid }); } catch (e) {}
    console.log('\n小窗里的桌面前台弹窗：' + pass + ' PASS / ' + fail + ' FAIL');
    try { chrome.kill(); server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    try { ws.close(); bws.close(); } catch (e) {}
    process.exit(fail ? 1 : 0);
  }
})().catch(e => { console.error(e); process.exit(1); });
