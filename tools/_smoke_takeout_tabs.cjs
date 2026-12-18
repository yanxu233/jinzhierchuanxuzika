/* ===========================================================
   _smoke_takeout_tabs.cjs — 外卖记录页两枚页签量具（2026-12-01）
   跑法：node tools/_smoke_takeout_tabs.cjs
   自起静态服务 + 无头 Chrome（--no-proxy-server，本机代理会吃 127.0.0.1）。

   量这些：
   1. 联系人主页 → 外卖页签 → 面板里摆出「我点的／TA请的」两枚页签，默认落在「我点的」
   2. 两个数字（wmMine / wmTa）各对账：只数自己那一侧，不随页签变
   3. 「我点的」列表只摊 by!=='ta' 的单；切「TA请的」只摊 by==='ta' 的单
   4. TA 请的那行带「请你」字样；行数、抬头「共 N 单」跟着页签走
   5. 某一侧空着时空态写人话（「还没点过外卖…」/「…还没请过你」）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const SRC_ROOT = path.resolve(__dirname, '..');
const ROOT = process.env.XZ_TK_ROOT ? path.resolve(process.env.XZ_TK_ROOT) : SRC_ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-tk-tabs-' + Date.now());
const VW = Number(process.env.XZ_VW || 430), VH = Number(process.env.XZ_VH || 900);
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

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.json': 'application/json', '.jpg': 'image/jpeg' };
function serve() {
  return new Promise((res) => {
    const s = http.createServer((req, rep) => {
      let rel = decodeURIComponent((req.url || '/').split('?')[0]);
      if (rel === '/' || rel === '/index.html') rel = '/index.html';
      const file = path.join(ROOT, rel.replace(/^\/+/, ''));
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        rep.writeHead(404); rep.end('not found'); return;
      }
      rep.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(rep);
    });
    s.listen(0, '127.0.0.1', () => res({ server: s, port: s.address().port }));
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const web = await serve();
  const BASE = 'http://127.0.0.1:' + web.port + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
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
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP error: ' + r.error);
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    const nav = async (hash) => {
      const tok = String(Date.now());
      await send('Page.navigate', { url: BASE + '?_to=' + tok + (hash || '#/chuanxun') });
      for (let i = 0; i < 100; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`);
        if (ready) { await sleep(300); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来 ' + BASE);
    };
    await nav();
    await ev(`localStorage.clear()`);
    await ev(`(async function(){try{if('serviceWorker' in navigator){var rs=await navigator.serviceWorker.getRegistrations();for(var i=0;i<rs.length;i++)await rs[i].unregister();}}catch(e){}try{if(window.caches){var ks=await caches.keys();for(var j=0;j<ks.length;j++)await caches.delete(ks[j]);}}catch(e){}return 1;})()`);
    await nav();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(260);

    console.log('\n[1] 铺账本：我自己点两单、TA 请一单，进联系人主页切到外卖页签');
    const seeded = await ev(`(function(){
      var shopId = (XZ.takeoutShops()[0] || {}).id || '';
      /* 用「当天正午」往后推：凌晨 0~2 点跑时，Date.now()-2h 会落到前一天，
         记录页按天分组就只剩一单（2026-12-04 审计）。 */
      var base = new Date(); base.setHours(12, 0, 0, 0);
      var now = base.getTime();
      XZ.takeoutAdd(null, { id: 'tk-a', by: 'me', placedAt: now - 3600000, shop: '验收面馆', shopId: shopId,
        items: [{ name: '牛肉面', qty: 1 }], fen: 2800, to: 'ta' });
      XZ.takeoutAdd(null, { id: 'tk-b', by: 'me', placedAt: now - 7200000, shop: '验收粥铺', shopId: shopId,
        items: [{ name: '皮蛋粥', qty: 2 }], fen: 1900, to: 'me' });
      XZ.takeoutAdd(null, { id: 'tk-c', by: 'ta', placedAt: now - 5400000, shop: '验收奶茶', shopId: shopId,
        items: [{ name: '珍珠奶茶', qty: 1 }], fen: 1500, to: 'me' });
      return XZ.takeoutOf(null).length; })()`);
    ok('账本铺了三单', seeded === 3, 'count=' + seeded);
    /* 联系人主页在页面内改 hash 进（冷启动带 hash 会被抹回聊天页，别整页导航） */
    await ev(`location.hash = '#/profile?cid=' + encodeURIComponent(XZ.contactId())`);
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('.pf-tab[data-k="takeout"]')`)) break;
      await sleep(150);
    }
    await ev(`document.querySelector('.pf-tab[data-k="takeout"]').click()`);
    await sleep(250);

    const tabs = await ev(`(function(){
      var p = document.querySelector('#pfPane');
      var ts = Array.prototype.slice.call(p.querySelectorAll('.gb-tab'));
      return { n: ts.length, texts: ts.map(function(t){return t.textContent.trim();}),
        sel: ts.map(function(t){return t.classList.contains('sel');}),
        mine: p.querySelector('#wmMine') ? p.querySelector('#wmMine').textContent : '',
        ta: p.querySelector('#wmTa') ? p.querySelector('#wmTa').textContent : '' }; })()`);
    ok('两枚页签都在', tabs.n === 2, JSON.stringify(tabs.texts));
    ok('文案＝我点的 / TA请的（TA 称谓带过去）',
      tabs.texts[0] === '我点的' && /请的$/.test(tabs.texts[1]), JSON.stringify(tabs.texts));
    ok('默认落在第一枚', tabs.sel[0] === true && tabs.sel[1] === false, JSON.stringify(tabs.sel));
    ok('两个数字各对账（2 / 1）', tabs.mine === '2' && tabs.ta === '1', tabs.mine + '/' + tabs.ta);

    const out = await ev(`(function(){
      var p = document.querySelector('#pfPane');
      return { rows: p.querySelectorAll('#wmList .wm-hord').length,
        cnt: p.querySelector('#wmCount') ? p.querySelector('#wmCount').textContent : '',
        names: Array.prototype.slice.call(p.querySelectorAll('#wmList .wm-hhd b')).map(function(b){return b.textContent;}) }; })()`);
    ok('「我点的」只摊自己那两单', out.rows === 2 && out.cnt === '共 2 单', JSON.stringify(out));
    ok('两单里没有 TA 请的那家', out.names.indexOf('验收奶茶') < 0 && out.names.indexOf('验收面馆') >= 0, JSON.stringify(out.names));

    console.log('\n[2] 切「TA请的」：只摊 TA 请的那一单，数字不动');
    await ev(`(function(){var t=document.querySelectorAll('#pfPane .gb-tab');t[1].click();return 1;})()`);
    await sleep(200);
    const inn = await ev(`(function(){
      var p = document.querySelector('#pfPane');
      var ts = Array.prototype.slice.call(p.querySelectorAll('.gb-tab'));
      return { sel: ts.map(function(t){return t.classList.contains('sel');}),
        rows: p.querySelectorAll('#wmList .wm-hord').length,
        cnt: p.querySelector('#wmCount') ? p.querySelector('#wmCount').textContent : '',
        shop: (p.querySelector('#wmList .wm-hhd b') || {}).textContent || '',
        ft: (p.querySelector('#wmList .wm-hft span') || {}).textContent || '',
        mine: p.querySelector('#wmMine').textContent, ta: p.querySelector('#wmTa').textContent }; })()`);
    ok('页签选中态挪过去', inn.sel[0] === false && inn.sel[1] === true, JSON.stringify(inn.sel));
    ok('列表只剩 TA 请的那单', inn.rows === 1 && inn.cnt === '共 1 单' && inn.shop === '验收奶茶', inn.shop + ' ' + inn.cnt);
    ok('行底带「请你」', inn.ft.indexOf('请你') >= 0, inn.ft);
    ok('数字不随页签变（仍是 2 / 1）', inn.mine === '2' && inn.ta === '1', inn.mine + '/' + inn.ta);

    console.log('\n[3] 空一侧的人话空态');
    await ev(`(function(){XZ.takeoutOf(null).splice(0, XZ.takeoutOf(null).length); XZ.touch(); return 1;})()`);
    await ev(`(function(){var t=document.querySelectorAll('#pfPane .gb-tab');t[1].click();return 1;})()`);
    await sleep(200);
    const emptyTa = await ev(`(function(){var e=document.querySelector('#pfPane #wmList');return e ? e.textContent : '';})()`);
    ok('TA 侧空态写「还没请过你」', /还没请过你/.test(emptyTa), emptyTa.trim().slice(0, 40));
    await ev(`(function(){var t=document.querySelectorAll('#pfPane .gb-tab');t[0].click();return 1;})()`);
    await sleep(200);
    const emptyOut = await ev(`(function(){var e=document.querySelector('#pfPane #wmList');return e ? e.textContent : '';})()`);
    ok('我侧空态写「还没点过外卖」', /还没点过外卖/.test(emptyOut), emptyOut.trim().slice(0, 40));

    console.log('\n[4] 页签跨重画保持：XZ.touch()（= xz:data 重画）不把页签弹回第一枚');
    await ev(`(function(){var t=document.querySelectorAll('#pfPane .gb-tab');t[1].click();return 1;})()`);
    await sleep(150);
    await ev(`XZ.touch()`);
    await sleep(250);
    const keptWm = await ev(`(function(){
      var ts = Array.prototype.slice.call(document.querySelectorAll('#pfPane .gb-tab'));
      return ts.map(function(t){return t.classList.contains('sel');}); })()`);
    ok('外卖页签重画后仍落在「TA请的」', keptWm[0] === false && keptWm[1] === true, JSON.stringify(keptWm));
    /* 礼物柜同款：切过去选「TA送的」，重画后保持 */
    await ev(`document.querySelector('.pf-tab[data-k="gift"]').click()`);
    await sleep(220);
    await ev(`(function(){var t=document.querySelectorAll('#pfPane .gb-tab');t[1].click();return 1;})()`);
    await sleep(150);
    await ev(`XZ.touch()`);
    await sleep(250);
    const keptGb = await ev(`(function(){
      var ts = Array.prototype.slice.call(document.querySelectorAll('#pfPane .gb-tab'));
      return ts.map(function(t){return t.classList.contains('sel');}); })()`);
    ok('礼物页签重画后仍落在「TA送的」', keptGb[0] === false && keptGb[1] === true, JSON.stringify(keptGb));
    /* 回外卖页：页签记在 view 上，跨面板切换也记得 */
    await ev(`document.querySelector('.pf-tab[data-k="takeout"]').click()`);
    await sleep(220);
    const backWm = await ev(`(function(){
      var ts = Array.prototype.slice.call(document.querySelectorAll('#pfPane .gb-tab'));
      return ts.map(function(t){return t.classList.contains('sel');}); })()`);
    ok('外卖页签换面板回来仍记得「TA请的」', backWm[0] === false && backWm[1] === true, JSON.stringify(backWm));

    console.log('\n[5] 账本不封顶：外卖 / 礼物 / 聊天超量后一条都不删');
    const keepTk = await ev(`(function(){
      var shopId = (XZ.takeoutShops()[0] || {}).id || '';
      var before = XZ.takeoutOf(null).length;
      for (var i = 0; i < 210; i++) {
        XZ.takeoutAdd(null, { id: 'tk-bulk-' + i, by: i % 2 ? 'ta' : 'me', placedAt: Date.now() - i * 60000,
          shop: '压测店 ' + i, shopId: shopId, items: [{ name: '一份', qty: 1 }], fen: 100, to: 'me' });
      }
      return { before: before, after: XZ.takeoutOf(null).length }; })()`);
    ok('外卖超 200 条不删旧单', keepTk.after === keepTk.before + 210, keepTk.before + '→' + keepTk.after);
    const keepGf = await ev(`(function(){
      var before = XZ.giftsOf(null).length;
      for (var i = 0; i < 405; i++) XZ.giftAdd(null, i % 2 ? 'in' : 'out', '压测礼物' + i, '🧪', '', 0);
      return { before: before, after: XZ.giftsOf(null).length }; })()`);
    ok('礼物超 400 件不删旧件', keepGf.after === keepGf.before + 405, keepGf.before + '→' + keepGf.after);
    const keepMsg = await ev(`(function(){
      var c = XZ.chat(null);
      var before = c.msgs.length;
      for (var i = 0; i < 610; i++) c.msgs.push({ id: 'm-bulk-' + i, from: 'ta', text: '压测 ' + i, t: Date.now() - i });
      return { before: before, after: c.msgs.length }; })()`);
    ok('聊天超 600 条不砍最旧', keepMsg.after === keepMsg.before + 610, keepMsg.before + '→' + keepMsg.after);

    ok('无运行时异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n结果：PASS ' + pass + ' / FAIL ' + fail);
    web.server.close();
    try { chrome.kill(); } catch (e) {}
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.error('BOOT FAIL:', e && (e.stack || e.message || e));
    try { web.server.close(); } catch (e2) {}
    try { chrome.kill(); } catch (e2) {}
    process.exit(2);
  }
})();
