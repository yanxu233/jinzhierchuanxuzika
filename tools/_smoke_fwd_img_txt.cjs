/* ===========================================================
   _smoke_fwd_img_txt.cjs — 转发/转来提要卡显示图文消息的正文（2026-12-25）
   跑法：node tools/_smoke_fwd_img_txt.cjs（自起随机端口；XZ_ROOT=dist 走产物）

   用户报：「翻出旧对话里其实点开【图片】里还有文字消息，但是卡片里不显示全」
   病根：图文并发（kind:'image' + m.text，可带 m.imgs 多图）的转发快照照抄
         quotePayloadOf 的「[图片]」占位，正文被丢掉；提要卡只读 it.text，
         于是收起卡里只剩「[图片]」，点开详情才看得到正文。
   口径：
     [0] 静态：新增 fwdImagePreviewOf，快照与提要卡共用；引用载荷口径不动。
     [1] 真翻出旧对话：旧图文消息进转发卡 → 收起卡就显示正文 [图片] 与缩略图；
         点开详情正文 / .pic.with-txt 仍在。
     [2] 多图清单（无 media/inline，只有 imgs）：收起卡正文在，缩略图认第一张。
     [3] 老快照（it.text 还是 '[图片]'、无 it.img，只把原消息放在 it.m）：
         收起卡照样从 it.m 补出正文与缩略图；纯图仍显示 [图片]。
     [4] 零页面异常。
   =========================================================== */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(process.env.XZ_ROOT || path.join(__dirname, '..'));
const SRC = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const VW = 430, VH = 920;
const PROFILE = path.join(os.tmpdir(), 'xz-fwd-img-txt-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

function getJSON(port, p) {
  return new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, (r) => {
    let s = ''; r.on('data', (d) => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej));
}

(async () => {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    console.log('\n[0] 静态：图文消息的快照与提要卡补回正文');
    const jsSrc = fs.readFileSync(path.join(SRC, 'js/view-chuanxun.js'), 'utf8');
    ok('新增 fwdImagePreviewOf（正文 + 多图首张）', /function fwdImagePreviewOf\(m, fallbackText\)/.test(jsSrc) && jsSrc.indexOf("cap + ' [图片]'") >= 0);
    ok('fwdSnapshotOf 走 fwdImagePreviewOf 写快照 text', /function fwdSnapshotOf[\s\S]{0,420}fwdImagePreviewOf/.test(jsSrc));
    ok('提要卡渲染也读原消息（旧快照/多图兜底）', /var pv = fwdImagePreviewOf\(it\.m \|\| null, it\.text \|\| ''\)/.test(jsSrc));
    ok('引用载荷口径未动（纯图仍 [图片]）', /if \(k === 'image'\) return \{ text: '\[图片\]'/.test(jsSrc));

    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    if (!devPort) throw new Error('Chrome devtools did not start');
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON(devPort, '/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(200);
    }
    const page = (list || []).find((t) => t.type === 'page');
    if (!page) throw new Error('No page target');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map((a) => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) throw new Error('eval: ' + ((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expression, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 5000)) {
        try { if (await ev(expression)) return true; } catch (e) {}
        await sleep(120);
      }
      return false;
    };
    const clearConfirm = async () => {
      for (let i = 0; i < 12; i++) {
        const n = await ev(`(function(){var c=document.querySelector('.confirm'); if(!c) return false; var b=c.querySelector('[data-r="off"]') || Array.prototype.find.call(c.querySelectorAll('button'), function(x){return /先不用|暂时/.test(x.textContent||'');}); if(b){b.click(); return true;} return false;})()`).catch(() => false);
        if (!n) break;
        await sleep(100);
      }
    };
    const clearHello = async () => {
      for (let i = 0; i < 12; i++) {
        const n = await ev(`(function(){var h=document.querySelector('.hello'); if(!h) return false; var b=h.querySelector('.hello-ok') || h.querySelector('.hello-x'); if(b){b.click(); return true;} return false;})()`).catch(() => false);
        if (!n) break;
        await sleep(120);
      }
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) break;
      await sleep(150);
    }
    await clearConfirm(); await clearHello();
    await sleep(250);

    console.log('\n[1] 运行：翻出旧对话的图文消息，收起卡里正文齐全');
    const prep = await ev(`(function(){
      var c = XZ.contacts()[0];
      if (!c) return null;
      var cid = c.id, now = Date.now();
      XZ.chat(cid).msgs.length = 0;
      var old = XZ.push('me', '这句是附图正文', { kind:'image', imgKind:'image', media:'k-cap',
        inline:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' }, cid);
      old.t = now - 3600000;
      for (var i = 0; i < 3; i++) XZ.push(i % 2 ? 'me' : 'ta', '新的第' + i + '句', null, cid);
      window.__oc = XZ.contacts;
      XZ.contacts = function(){ return window.__oc().slice(0, 1); };
      XZ.watchSet({ on:true, quoteOn:false, leakOn:true, quotePct:0, leakPct:100, leakCoolMin:0, fwdMin:1, fwdMax:1 });
      XZ.watchOnSet(cid, true);
      XZ.switchContact(cid);
      XZ.touch();
      return { cid: cid, oldId: old.id };
    })()`);
    ok('播种：清空会话，留一条 1 小时前的图文消息 + 3 条新话', !!(prep && prep.cid), JSON.stringify(prep));
    await ev(`XZ.go('home')`);
    await sleep(350);
    const lk = await ev(`(function(){
      var m = XZ.watchMaybeLeak(${JSON.stringify(prep && prep.cid)}, true);
      XZ.touch();
      if (!m) return null;
      return { id: m.id, kind: m.kind, leak: !!(m.fwd && m.fwd.leak), text: (m.fwd.items[0] || {}).text || '',
        img: (m.fwd.items[0] || {}).img || '', from: m.from };
    })()`);
    ok('翻出旧对话咔落一张转来卡', !!(lk && lk.kind === 'fwd' && lk.leak && lk.from === 'ta'), JSON.stringify(lk));
    ok('快照 text 带正文（不再是干巴巴 [图片]）', !!(lk && lk.text.indexOf('这句是附图正文') >= 0 && lk.text.indexOf('[图片]') >= 0), JSON.stringify(lk && lk.text));
    await until(`!!document.querySelector('.msg[data-mid="${lk && lk.id}"] .fwd-card')`, 5000);
    const c1 = await ev(`(function(){
      var card = document.querySelector('.msg[data-mid="${lk && lk.id}"] .fwd-card');
      if (!card) return null;
      var tx = card.querySelector('.fwd-prev-tx');
      var th = card.querySelector('.fwd-prev .fwd-thumb');
      return { all: card.textContent.replace(/\\s+/g, ' ').trim(),
        row: tx ? tx.textContent : '', media: th ? th.getAttribute('data-media') : '',
        src: (card.querySelector('.fwd-src') || {}).textContent || '' };
    })()`);
    ok('收起卡显示「TA 翻出的旧对话」', !!(c1 && c1.all.indexOf('TA 翻出的旧对话') >= 0), c1 && c1.all.slice(0, 90));
    ok('收起卡那一行是「正文 [图片]」而不是只剩 [图片]', !!(c1 && c1.row.indexOf('这句是附图正文') >= 0 && c1.row.indexOf('[图片]') >= 0), JSON.stringify(c1 && c1.row));
    ok('收起卡缩略图仍带 media 钥匙', !!(c1 && c1.media === 'k-cap'), JSON.stringify(c1 && c1.media));
    await ev(`(function(){var c=document.querySelector('.msg[data-mid="${lk && lk.id}"] .fwd-card'); if (c) c.click(); return 1;})()`);
    await until(`!!document.querySelector('.fwd-detail')`, 4000);
    const d1 = await ev(`(function(){
      var b = document.querySelector('.fwd-detail .msg-bubble.pic.with-txt');
      var tx = b ? b.querySelector('.pic-txt') : null;
      return { found: !!b, text: tx ? tx.textContent : '', img: !!(b && b.querySelector('img')) };
    })()`);
    ok('点开详情：图文气泡里正文也在（对照）', !!(d1 && d1.found && d1.text.indexOf('这句是附图正文') >= 0 && d1.img), JSON.stringify(d1));
    await ev(`if (XZ.closeSheet) XZ.closeSheet();`);
    await sleep(280);

    console.log('\n[2] 多图清单（只有 imgs）也认出正文与首张缩略图');
    const prep2 = await ev(`(async function(){
      var svg = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#4a90d9"/></svg>');
      var blob = await (await fetch(svg)).blob();
      await XZ.idbSet('k-first', blob);
      var cid = ${JSON.stringify(prep && prep.cid)}, now = Date.now();
      var msgs = XZ.chat(cid).msgs;
      for (var i = 0; i < msgs.length; i++) if (msgs[i] && msgs[i].text === '这句是附图正文') msgs[i].from = 'system';
      var old2 = XZ.push('ta', '两张图配正文', { kind:'image', imgKind:'image',
        imgs:[{ k:'k-first', in:'' }, { k:'k-second', in:'' }] }, cid);
      old2.t = now - 3600000;
      for (var j = 0; j < 3; j++) XZ.push(j % 2 ? 'ta' : 'me', '又新说' + j, null, cid);
      XZ.touch();
      return { id: old2.id };
    })()`);
    ok('播种第二条：1 小时前的多图消息 + 3 条新话', !!(prep2 && prep2.id));
    const lk2 = await ev(`(function(){
      var m = XZ.watchMaybeLeak(${JSON.stringify(prep && prep.cid)}, true);
      XZ.touch();
      if (!m) return null;
      var it = (m.fwd && m.fwd.items && m.fwd.items[0]) || {};
      return { id: m.id, text: it.text || '', img: it.img || '', mText: (it.m && it.m.text) || '' };
    })()`);
    ok('第二张转来卡快照 text 带正文', !!(lk2 && lk2.text.indexOf('两张图配正文') >= 0), JSON.stringify(lk2));
    await until(`!!document.querySelector('.msg[data-mid="${lk2 && lk2.id}"] .fwd-card')`, 5000);
    const c2 = await ev(`(function(){
      var card = document.querySelector('.msg[data-mid="${lk2 && lk2.id}"] .fwd-card');
      if (!card) return null;
      var tx = card.querySelector('.fwd-prev-tx');
      var th = card.querySelector('.fwd-prev .fwd-thumb');
      return { row: tx ? tx.textContent : '', media: th ? th.getAttribute('data-media') : '', all: card.textContent.replace(/\\s+/g, ' ').trim() };
    })()`);
    ok('多图消息收起卡显示正文 [图片]', !!(c2 && c2.row.indexOf('两张图配正文') >= 0 && c2.row.indexOf('[图片]') >= 0), JSON.stringify(c2 && c2.row));
    ok('多图消息缩略图用 imgs 第一张的钥匙', !!(c2 && c2.media === 'k-first'), JSON.stringify(c2 && c2.media));
    ok('卡头仍写转来', !!(c2 && c2.all.indexOf('转来') >= 0), c2 && c2.all.slice(0, 90));

    console.log('\n[3] 老快照兜底：it.text 仍是 [图片]、只把原消息放在 it.m');
    const legacy = await ev(`(async function(){
      var svg = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#c0504d"/></svg>');
      var blob = await (await fetch(svg)).blob();
      await XZ.idbSet('k-old', blob);
      await XZ.idbSet('k-plain', blob);
      var cid = ${JSON.stringify(prep && prep.cid)}, now = Date.now();
      var items = [
        { who: '我', text: '[图片]', kind: 'image', t: now - 2000,
          m: { id: 'leg-a', from: 'me', t: now - 2000, text: '旧档里的附图正文', kind: 'image', imgs: [{ k: 'k-old' }] } },
        { who: 'TA', text: '[图片]', kind: 'image', t: now - 1000,
          m: { id: 'leg-b', from: 'ta', t: now - 1000, text: '', kind: 'image', media: 'k-plain' } }
      ];
      var m = XZ.push('ta', '', { kind: 'fwd', fwd: { own: true, leak: true, at: now, items: items } }, cid);
      XZ.touch();
      return m.id;
    })()`);
    await until(`!!document.querySelector('.msg[data-mid="${legacy}"] .fwd-card')`, 5000);
    const c3 = await ev(`(function(){
      var card = document.querySelector('.msg[data-mid="${legacy}"] .fwd-card');
      if (!card) return null;
      var rows = [].map.call(card.querySelectorAll('.fwd-prev'), function (r) {
        var tx = r.querySelector('.fwd-prev-tx');
        var th = r.querySelector('.fwd-thumb');
        return { text: tx ? tx.textContent : '', media: th ? th.getAttribute('data-media') : '' };
      });
      return { rows: rows, all: card.textContent.replace(/\\s+/g, ' ').trim() };
    })()`);
    ok('老快照两行提要都画出来', !!(c3 && c3.rows && c3.rows.length === 2), JSON.stringify(c3 && c3.rows));
    ok('老快照图文行从 it.m 补回正文', !!(c3 && c3.rows[0] && c3.rows[0].text.indexOf('旧档里的附图正文') >= 0 && c3.rows[0].text.indexOf('[图片]') >= 0), JSON.stringify(c3 && c3.rows && c3.rows[0]));
    ok('老快照图文行缩略图从 imgs[0] 补出', !!(c3 && c3.rows[0] && c3.rows[0].media === 'k-old'), JSON.stringify(c3 && c3.rows && c3.rows[0]));
    ok('纯图老快照仍只写 [图片]，不凭空加字', !!(c3 && c3.rows[1] && c3.rows[1].text === '[图片]'), JSON.stringify(c3 && c3.rows && c3.rows[1]));
    ok('纯图老快照缩略图钥匙照旧', !!(c3 && c3.rows[1] && c3.rows[1].media === 'k-plain'), JSON.stringify(c3 && c3.rows && c3.rows[1]));
    await ev(`(function(){var c=document.querySelector('.msg[data-mid="${legacy}"] .fwd-card'); if (c) c.click(); return 1;})()`);
    await until(`!!document.querySelector('.fwd-detail')`, 4000);
    const d3 = await ev(`(function(){
      var rows = [].map.call(document.querySelectorAll('.fwd-detail .fwd-detail-row'), function (r) {
        var b = r.querySelector('.fwd-detail-body');
        return b ? b.textContent.replace(/\\s+/g, ' ').trim() : '';
      });
      return rows;
    })()`);
    ok('点开老快照详情：图文行正文也在', !!(d3 && d3[0] && d3[0].indexOf('旧档里的附图正文') >= 0), JSON.stringify(d3));
    await ev(`if (XZ.closeSheet) XZ.closeSheet();`);
    await ev(`XZ.contacts = window.__oc; delete window.__oc; XZ.touch();`);
    await sleep(200);

    console.log('\n[4] 零异常');
    ok('控制台无异常', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('SMOKE FAIL', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
})();
