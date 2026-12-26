/* ===========================================================
   _smoke_fun_extra.cjs — 商场与外卖趣味性玩法（2026-12-24）
   跑法：node tools/_smoke_fun_extra.cjs（自起随机口 + 无头 Chrome）

   四项玩法：拆礼物仪式（_smoke_gift_wrap 另量）、一起点·双人拼单、
   随单悄悄话、常驻心愿册。本量具量后三项的正向链路与源码反向对照。
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-fun-extra-' + Date.now());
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

const VIEW = fs.readFileSync(path.join(ROOT, 'js', 'view-chuanxun.js'), 'utf8');
const CORE = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
const GIFTP = fs.readFileSync(path.join(ROOT, 'js', 'gift-panel.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');

console.log('\n[A] 源码 · 三档 / 悄悄话 / 心愿册');
ok('一起点三档与双车', /data-wmto="both"/.test(VIEW) && /wm\.myCarts/.test(VIEW) && /wmSideSegHTML/.test(VIEW));
ok('随单悄悄话落账与送达浮出', /id="wmWhisper"/.test(VIEW) && /wm-whisper-seal/.test(VIEW) &&
  /class="wm-whisper"/.test(VIEW) && /whisper: whisper/.test(VIEW));
ok('心愿册进 load 白名单且有增/删/实现 API', /'giftNow', 'wishList'/.test(CORE) &&
  /XZ\.wishListAdd = function/.test(CORE) && /XZ\.wishListDel = function/.test(CORE) &&
  /XZ\.wishListFulfill = function/.test(CORE) && /XZ\.wishListFulfill\(cid\)/.test(CORE));
ok('商场有心愿册入口与详情添加钮', /data-act="gf-wishlist"/.test(GIFTP) &&
  /data-act="gf-wishadd"/.test(GIFTP) && /function openWishList/.test(GIFTP));
ok('CSS v517/518/519 三段都在', /v517 · 拆礼物仪式/.test(CSS) && /v518 · 一起点/.test(CSS) &&
  /v519 · 常驻心愿册/.test(CSS));
const strippedView = VIEW.replace(/data-wmto="both"/g, '');
ok('反向对照：抹掉三档后判据红', strippedView !== VIEW && !/data-wmto="both"/.test(strippedView));
const strippedCore = CORE.replace("'giftNow', 'wishList'", "'giftNow'");
ok('反向对照：抹掉心愿册白名单后判据红', strippedCore !== CORE && !/'giftNow', 'wishList'/.test(strippedCore));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.json': 'application/json', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = http.createServer((req, rep) => {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    let rel = decodeURIComponent(u.pathname);
    if (rel === '/' || rel === '/index.html') rel = '/index.html';
    const file = path.join(ROOT, rel.replace(/^\/+/, ''));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      rep.writeHead(404); rep.end('not found'); return;
    }
    rep.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store' });
    rep.end(fs.readFileSync(file));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const BASE = 'http://127.0.0.1:' + server.address().port + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore', env: Object.assign({}, process.env,
      { http_proxy: '', https_proxy: '', HTTP_PROXY: '', HTTPS_PROXY: '' }) });
  let ws;
  try {
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && t.url.indexOf('about:blank') >= 0) ||
                 (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + port);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    const errors = [];
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      return r.result && r.result.result && r.result.result.value;
    };
    const until = async (expr, ms) => {
      for (let i = 0; i < Math.ceil(ms / 100); i++) { if (await ev(expr)) return true; await sleep(100); }
      return false;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    const token = String(Date.now());
    await send('Page.navigate', { url: BASE + '?_fe=' + token + '#/home' });
    if (!await until(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && !!document.querySelector('#chatList')`, 12000)) {
      throw new Error('页面没挂起来');
    }
    await sleep(250);
    await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();
      document.querySelectorAll('.toast-stack,.hello,.confirm').forEach(function(e){e.remove()});return true})()`);

    console.log('\n[B] 一起点 · 两栏加菜与结算');
    await ev(`document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]').click()`);
    if (!await until(`(function(){var p=document.querySelector('#takeoutPanel');return p&&!p.hidden;})()`, 6000)) {
      throw new Error('外卖面板没打开');
    }
    await ev(`document.querySelector('#takeoutPanel .wm-seg-to [data-wmto="both"]').click()`);
    await sleep(150);
    const side = await ev(`(function(){var p=document.querySelector('#takeoutPanel');
      return {segN:p.querySelectorAll('.wm-seg-to [data-wmto]').length,
        bothOn:!!p.querySelector('.wm-seg-to [data-wmto="both"].on'),
        sideN:p.querySelectorAll('.wm-side [data-wmsidepick]').length};})()`);
    ok('三档切到「一起点」出给谁挑胶囊', side && side.segN === 3 && side.bothOn && side.sideN === 2,
      JSON.stringify(side));
    /* 给 TA 加第一道，切给自己加第二道 */
    await ev(`document.querySelector('#takeoutPanel .wm-menu [data-wminc]').click()`);
    await sleep(120);
    await ev(`document.querySelector('#takeoutPanel [data-wmsidepick="me"]').click()`);
    await sleep(120);
    await ev(`document.querySelectorAll('#takeoutPanel .wm-menu [data-wminc]')[1].click()`);
    await sleep(120);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-check"]').click()`);
    if (!await until(`!!document.querySelector('#takeoutPanel .wm-seat')`, 6000)) {
      throw new Error('结算页没分两栏');
    }
    const chk = await ev(`(function(){var p=document.querySelector('#takeoutPanel');
      return {seats:[].map.call(p.querySelectorAll('.wm-seat b'),function(b){return b.textContent}),
        rows:p.querySelectorAll('.wm-row').length,
        whisper:!!p.querySelector('#wmWhisper'),note:!!p.querySelector('#wmNote')};})()`);
    ok('结算页分「给 TA 的」「我自己的」两栏且备注/悄悄话都在', chk &&
      chk.seats.length === 2 && chk.rows === 2 && chk.whisper && chk.note, JSON.stringify(chk));

    console.log('\n[C] 随单悄悄话 · 封口与送达浮出');
    await ev(`(function(){var n=document.querySelector('#takeoutPanel #wmNote'),
      w=document.querySelector('#takeoutPanel #wmWhisper');
      n.value='少辣';n.dispatchEvent(new Event('input',{bubbles:true}));
      w.value='到家记得热一下';w.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-place"]').click()`);
    if (!await until(`document.querySelectorAll('.msg.takeout .wm-card').length>=1`, 6000)) {
      throw new Error('小票没落进聊天');
    }
    const placed = await ev(`(function(){var c=document.querySelector('.msg.takeout .wm-card');
      return {seats:c.querySelectorAll('.wm-seat').length,
        seal:!!c.querySelector('.wm-whisper-seal'),
        open:!!c.querySelector('.wm-whisper'),
        note:c.querySelector('.wm-note')?c.querySelector('.wm-note').textContent:'',
        who:c.querySelector('.wm-by')?c.querySelector('.wm-by').textContent:''};})()`);
    ok('未送达只留封口，备注不带悄悄话，两栏与「一起点的」在', placed &&
      placed.seats === 2 && placed.seal && !placed.open && placed.note.indexOf('少辣') >= 0 &&
      placed.note.indexOf('到家记得热一下') < 0 && placed.who.indexOf('一起点') >= 0, JSON.stringify(placed));
    await ev(`(function(){var cid=XZ.contactId(),ms=(XZ.chat(cid).msgs||[]);
      ms.forEach(function(m){if(m.kind==='takeout'&&m.takeout&&m.takeout.whisper){
        m.takeout.status='arrived';m.takeout.arrivedAt=Date.now();m.takeout.stepAt=[0,0,Date.now()-1000];}});
      XZ.touch();return true})()`);
    if (!await until(`!!document.querySelector('.msg.takeout .wm-whisper')`, 6000)) {
      throw new Error('送达后悄悄话没浮出');
    }
    const arrived = await ev(`(function(){var c=document.querySelector('.msg.takeout .wm-card');
      return {seal:!!c.querySelector('.wm-whisper-seal'),
        text:c.querySelector('.wm-whisper')?c.querySelector('.wm-whisper').textContent:''};})()`);
    ok('送达后悄悄话浮出、封口退场', arrived && !arrived.seal &&
      arrived.text.indexOf('到家记得热一下') >= 0, JSON.stringify(arrived));

    console.log('\n[D] 常驻心愿册 · 添加、查看、撤销与 TA 实现');
    await ev(`document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="gift"]').click()`);
    if (!await until(`(function(){var p=document.querySelector('#giftPanel');return p&&!p.hidden;})()`, 6000)) {
      throw new Error('商场面板没打开');
    }
    await ev(`document.querySelector('#giftPanel [data-act="gf-wishlist"]').click()`);
    await sleep(150);
    const empty = await ev(`(function(){var p=document.querySelector('#giftPanel');
      return {title:(p.querySelector('.stk-t')||{}).textContent||'',empty:!!p.querySelector('.gf-wempty')};})()`);
    ok('心愿册空态可打开', empty && empty.title === '心愿册' && empty.empty, JSON.stringify(empty));
    await ev(`document.querySelector('#giftPanel [data-act="gf-wlback"]').click()`);
    await sleep(150);
    await ev(`document.querySelector('#giftPanel .gift-item').click()`);
    if (!await until(`!!document.querySelector('#giftPanel [data-act="gf-wishadd"]')`, 6000)) {
      throw new Error('详情里没出「放进心愿册」');
    }
    const added = await ev(`(function(){var b=document.querySelector('#giftPanel [data-act="gf-wishadd"]');
      b.click();return Math.random();})()`);
    await sleep(200);
    const inList = await ev(`(function(){var cid=XZ.contactId(),arr=XZ.wishListOf(cid);
      return {n:arr.length,name:arr[0]&&arr[0].name,
        btn:(document.querySelector('#giftPanel [data-act="gf-wishadd"]')||{}).textContent||''};})()`);
    ok('详情页添加后进册且按钮变「已在心愿册里」', inList && inList.n === 1 && inList.btn.indexOf('已在心愿册') >= 0,
      JSON.stringify(inList));
    /* 详情里重画过，返回钮是 gf-back（不是心愿册层的 gf-wlback） */
    await ev(`document.querySelector('#giftPanel [data-act="gf-back"]').click()`);
    await sleep(120);
    await ev(`document.querySelector('#giftPanel [data-act="gf-wishlist"]').click()`);
    await sleep(150);
    const listed = await ev(`(function(){var p=document.querySelector('#giftPanel');
      return {rows:p.querySelectorAll('.gf-wrow').length,del:!!p.querySelector('[data-wldel]')};})()`);
    ok('心愿册列得出那件且可撤', listed && listed.rows === 1 && listed.del, JSON.stringify(listed));
    await ev(`document.querySelector('#giftPanel [data-wldel]').click()`);
    await sleep(150);
    ok('撤下后回到空态', await ev(`XZ.wishListOf(XZ.contactId()).length===0 && !!document.querySelector('#giftPanel .gf-wempty')`));

    /* 再添一件，让 TA 从册子里悄悄买下 */
    await ev(`document.querySelector('#giftPanel [data-act="gf-wlback"]').click()`);
    await sleep(120);
    await ev(`document.querySelector('#giftPanel .gift-item').click()`);
    await sleep(150);
    await ev(`document.querySelector('#giftPanel [data-act="gf-wishadd"]').click()`);
    await sleep(150);
    /* 2026-12-26：心愿册实现的礼物也按 wrapPct 掷包装，量具把概率钉 100 才稳拿带纸包的断言 */
    await ev(`(function(){window.__wWrapPct=XZ.giftAutoCfg().wrapPct;
      XZ.giftAutoCfg().wrapPct=100; XZ.save(); return true;})()`);
    const fulfill = await ev(`(function(){var cid=XZ.contactId(),r=XZ.wishListFulfill(cid);
      var arr=XZ.wishListOf(cid);
      return {r:r,done:arr.filter(function(e){return e.doneAt}).length};})()`);
    ok('TA 从心愿册划掉一件并落单', fulfill && fulfill.done === 1 && fulfill.r && fulfill.r.name,
      JSON.stringify(fulfill));
    await sleep(3800);
    const giftCard = await ev(`(function(){var ms=(XZ.chat(XZ.contactId()).msgs||[]);
      var hit=ms.filter(function(m){return m.kind==='gift'&&m.gift&&m.gift.wish==='你上次提过的那个';})[0];
      var row=(XZ.giftsOf(XZ.contactId())||[]).filter(function(e){return e&&e.wrap;})[0];
      return {found:!!hit,wrap:!!(hit&&hit.gift.wrap),
        style:!!(hit&&hit.gift.wrapStyle), rowWrap:!!row,
        inDom:[].some.call(document.querySelectorAll('.gift-card'),function(c){
          return c.textContent.indexOf('你上次提过的那个')>=0;})};})()`);
    ok('实现后聊天落带纸包的真礼物卡（含随机 wrapStyle 且礼物册留档）',
      giftCard && giftCard.found && giftCard.wrap && giftCard.style && giftCard.rowWrap && giftCard.inDom,
      JSON.stringify(giftCard));
    await ev(`(function(){if(window.__wWrapPct!==undefined){XZ.giftAutoCfg().wrapPct=window.__wWrapPct;
      XZ.save(); delete window.__wWrapPct;} return true;})()`);
    ok('控制台无异常', errors.length === 0, errors.join(' | ').slice(0, 160));
  } catch (e) {
    fail++; console.log('  FAIL  运行异常 :: ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
  process.exitCode = fail ? 1 : 0;
})();
