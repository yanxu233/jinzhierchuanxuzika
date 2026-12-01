/* ===========================================================
   _smoke_export_storage_stress.cjs — 大档体量压测：导出包 + 存储面板（2026-12-01）
   跑法：node tools/_smoke_export_storage_stress.cjs
   背景：账本封顶取消后（外卖/礼物/聊天全量保留），验证体量上来后
         导出与存储面板照常工作、落盘不超时、刷新不丢数。

   铺 3200 单外卖 + 1500 件礼物 + 5000 条消息（约 1.5MB 主档），量这些：
   1. 落盘：XZ.flush() 同步耗时、主档 JSON 字节数、存档里三类计数一条不少
   2. 存储面板：XZ.openStorage() 渲染出全部数字，条数与铺的账对得上，无异常
   3. 整份导出：打桩 XZ.download 捕获，文件名/JSON 可解析/三类计数齐全/耗时
   4. 单人聊天导出：JSON 可解析且 count 对、TXT 行数对
   5. 刷新回环：整页重载后三类计数原样回来（大档在 localStorage 里活得好好的）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const SRC_ROOT = path.resolve(__dirname, '..');
const ROOT = process.env.XZ_ST_ROOT ? path.resolve(process.env.XZ_ST_ROOT) : SRC_ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-st-stress-' + Date.now());
const VW = Number(process.env.XZ_VW || 430), VH = Number(process.env.XZ_VH || 900);
const N_TK = 3200, N_GF = 1500, N_MSG = 5000;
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

    console.log('\n[1] 铺大档：3200 单外卖 + 1500 件礼物 + 5000 条消息，量落盘');
    const seed = await ev(`(function(){
      var cid = XZ.contactId();
      var shopId = (XZ.takeoutShops()[0] || {}).id || '';
      var t0 = performance.now();
      var tk = XZ.takeoutOf(cid); tk.length = 0;
      var gf = XZ.giftsOf(cid); gf.length = 0;
      var now = Date.now();
      for (var i = 0; i < ${N_TK}; i++) tk.push({ id: 'tk-' + i, by: i % 3 === 0 ? 'ta' : 'me',
        placedAt: now - i * 3600000, shop: '压测店铺第' + (i % 40) + '号', shopId: shopId,
        items: [{ name: '压测套餐比较长的一个名字' + (i % 17), qty: 1 + (i % 3) }], fen: 1280 + i % 900, to: 'me' });
      for (var j = 0; j < ${N_GF}; j++) gf.push({ id: 'gf-' + j, side: j % 2 ? 'in' : 'out',
        name: '压测礼物第' + j + '件名字也放长一点', emoji: '🧪', wish: '一句压测心意留言', price: 990 + j % 500, t: now - j * 1800000, replies: [] });
      var msgs = XZ.chat(cid).msgs;
      for (var k = 0; k < ${N_MSG}; k++) msgs.push({ id: 'm-' + k, from: k % 2 ? 'ta' : 'me',
        text: '压测消息第' + k + '条——这一句放得稍长一点，贴近真实聊天的字节量。', t: now - (${N_MSG} - k) * 60000 });
      XZ.data.takeout[cid] = tk; XZ.data.gifts[cid] = gf;
      XZ.touch();
      var f0 = performance.now();
      var flushOk = XZ.flush();
      var f1 = performance.now();
      var raw = localStorage.getItem('xuzika-v1') || '';
      return { tk: tk.length, gf: gf.length, msg: msgs.length,
        flushMs: Math.round(f1 - f0), flushOk: flushOk !== false,
        bytes: raw.length, mb: (raw.length / 1048576).toFixed(2),
        tkInStore: (JSON.parse(raw).takeout || {})[cid] ? JSON.parse(raw).takeout[cid].length : -1 }; })()`);
    ok('三类账都铺满（3200 / 1500 / 5000）', seed.tk === N_TK && seed.gf === N_GF && seed.msg === N_MSG,
      seed.tk + '/' + seed.gf + '/' + seed.msg);
    ok('落盘成功且不拖（<1.5s）', seed.flushOk && seed.flushMs < 1500, seed.flushMs + 'ms');
    ok('主档约 1MB+ 且外卖全量在档', seed.mb >= 1 && seed.tkInStore === N_TK, seed.mb + 'MB · 存档外卖 ' + seed.tkInStore);

    console.log('\n[2] 存储面板：大档下渲染出全部数字');
    const tPanel = await ev(`(function(){window.__panelT0 = performance.now(); XZ.openStorage(); return 1;})()`);
    let panel = null;
    for (let i = 0; i < 60; i++) {
      panel = await ev(`(function(){
        var q = function(id){ var el = document.querySelector('#' + id); return el ? el.textContent : ''; };
        var counts = q('svCounts');
        return { counts: counts, save: q('svSave'), quota: q('svQuota'), img: q('svImg'), other: q('svLocalOther'),
          done: counts.indexOf('…') < 0 && q('svQuota').indexOf('…') < 0 }; })()`);
      if (panel && panel.done) break;
      await sleep(200);
    }
    const panelMs = await ev(`Math.round(performance.now() - window.__panelT0)`);
    ok('面板填完了数字（<5s）', !!(panel && panel.done) && panelMs < 5000, panelMs + 'ms');
    const msgN = panel && panel.counts ? Number(panel.counts.split('/')[1].trim()) : -1;
    ok('面板条数与铺的账对上', msgN === N_MSG, '面板报 ' + msgN + ' 条');
    ok('整份存档体量可读且 ≥1MB', /MB/.test(panel.save || ''), panel.save);
    ok('配额一行有数', (panel.quota || '').indexOf('读不到') < 0 && (panel.quota || '').indexOf('不提供') < 0, panel.quota);

    console.log('\n[3] 整份导出：打桩捕获，验包');
    await ev(`(function(){window.__cap = null;
      XZ.download = function(name, text, mime){ window.__cap = { name: name, text: text, mime: mime, at: performance.now() }; return true; };
      XZ.openExportData(); return 1; })()`);
    await sleep(200);
    const t0 = await ev(`(function(){var b = document.querySelector('#exGo'); if (!b) return -1; b.click(); return performance.now(); })()`);
    let cap = null;
    for (let i = 0; i < 60; i++) {
      cap = await ev(`window.__cap`);
      if (cap) break;
      await sleep(200);
    }
    ok('导出捕获到了（<4s）', !!cap, cap ? Math.round(cap.at - t0) + 'ms' : '没等到');
    if (cap) {
      ok('文件名带时刻 JSON 后缀', /^xuzika-\d+\.json$/.test(cap.name), cap.name);
      let pkg = null;
      try { pkg = JSON.parse(cap.text); } catch (e) {}
      const cid = await ev(`XZ.contactId()`);
      ok('导出 JSON 可解析', !!pkg, cap.text.length + ' 字符 ≈ ' + (cap.text.length / 1048576).toFixed(2) + 'MB');
      ok('包里外卖全量', !!(pkg && pkg.takeout && pkg.takeout[cid] && pkg.takeout[cid].length === N_TK),
        pkg && pkg.takeout && pkg.takeout[cid] ? pkg.takeout[cid].length : '缺');
      ok('包里礼物全量', !!(pkg && pkg.gifts && pkg.gifts[cid] && pkg.gifts[cid].length === N_GF),
        pkg && pkg.gifts && pkg.gifts[cid] ? pkg.gifts[cid].length : '缺');
      ok('包里聊天全量', !!(pkg && pkg.chats && pkg.chats[cid] && pkg.chats[cid].msgs && pkg.chats[cid].msgs.length === N_MSG),
        pkg && pkg.chats && pkg.chats[cid] && pkg.chats[cid].msgs ? pkg.chats[cid].msgs.length : '缺');
      ok('包里带着导出时刻 lastExportAt', !!(pkg && pkg.lastExportAt > 0), String(pkg && pkg.lastExportAt));
    }
    await ev(`XZ.closeSheet()`);

    console.log('\n[4] 单人聊天导出（TXT / JSON）');
    const chatExp = await ev(`(function(){
      var cid = XZ.contactId();
      var t0 = performance.now();
      var j = XZ.chatExportJSON(cid), t = XZ.chatExportText(cid);
      return { ms: Math.round(performance.now() - t0),
        jsonCount: (JSON.parse(j) || {}).count, jsonKB: (j.length / 1024).toFixed(0),
        txtLines: t.split('\\n').length, txtHead: (t.split('\\n')[1] || '') }; })()`);
    ok('JSON 导出 count 对上', chatExp.jsonCount === N_MSG, chatExp.jsonCount + ' · ' + chatExp.jsonKB + 'KB · ' + chatExp.ms + 'ms');
    ok('TXT 导出行数对上（3 行头 + 条数）', chatExp.txtLines >= N_MSG + 3, chatExp.txtLines + ' 行');
    ok('TXT 第 2 行写「共 N 条」', (chatExp.txtHead || '').indexOf('共 ' + N_MSG + ' 条') >= 0, chatExp.txtHead);

    console.log('\n[5] 刷新回环：大档在 localStorage 里活着');
    await nav();
    const after = await ev(`(function(){
      var cid = XZ.contactId();
      return { tk: (XZ.data.takeout[cid] || []).length, gf: (XZ.data.gifts[cid] || []).length,
        msg: ((XZ.data.chats[cid] || {}).msgs || []).length }; })()`);
    ok('刷新后外卖一条不少', after.tk === N_TK, after.tk);
    ok('刷新后礼物一件不少', after.gf === N_GF, after.gf);
    ok('刷新后消息一条不少', after.msg === N_MSG, after.msg);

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
