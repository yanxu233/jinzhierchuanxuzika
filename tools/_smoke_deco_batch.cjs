/* ===========================================================
   _smoke_deco_batch.cjs — 装扮权限「批量上传 / 批量添加」回归（2026-11-20）
   跑法：node tools/_smoke_deco_batch.cjs （自带 http server + Chrome CDP）

   A 入口形制：头像（TA/我）与背景的 file 输入都 multiple；文本池是 textarea（一行一个）。
   B 图片批量：一次选两张不同真 PNG → TA 头像池 +2，条目是 idb: 钥匙；
     B3 同一张图重复传按内容去重不进池；B2 一次选 14 张（>旧上限 12）→ 全进池。
   C 镜像批量：「我 的」头像 +2、昵称按行添；背景一次选两张 +2。
   D 文本批量：昵称四行（空行/空格/重名/新名）去重；超长不进池；D4 一次 15 行全进池。
   E 坏图不拖垮整批：一批里夹一张解不开的图，好图照常落库（旧版整批卡死＝本量具的红）。
   G 气泡方案池：16 套全进池、选中后再新增 at 不漂移。
   H 大池渲染：1000 条只建 60 格 + 「显示更多」，IDB 读取不超一页。
   I 导出带装扮图字节（__decoMedia）；J 死钥匙被清掉、不当成换成功。
   F 无 console 异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8791;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-deco-batch-' + Date.now());
const zlib = require('zlib');
const STAMP = Date.now();
const EXTRA = [];   /* B2 一次选 14 张的临时图，退出时一起清 */
const GOOD1 = path.join(os.tmpdir(), 'xz-batch-good1-' + STAMP + '.png');
const GOOD2 = path.join(os.tmpdir(), 'xz-batch-good2-' + STAMP + '.png');
const GOOD3 = path.join(os.tmpdir(), 'xz-batch-good3-' + STAMP + '.png');
const BAD = path.join(os.tmpdir(), 'xz-batch-bad-' + STAMP + '.png');
const PNG_BAD = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAAAE4+i/AAAALklEQVR42mP8z8AAxwMDDHwPLxr8/x9A44GIS0EAAdqBBI0baDF0v2l8sL/kTeUAAAAASUVORK5CYII=';
/* 内容去重后不能拿同一张图测「批量进池」：现场生成不同 RGB 的 1×1 真 PNG。 */
const CRCT = (function () {
  var t = [];
  for (var n = 0; n < 256; n++) {
    var c = n;
    for (var k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function pngRGB(r, g, b) {
  function chunk(type, data) {
    var len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
    var t = Buffer.from(type, 'ascii');
    var c = 0xffffffff, all = Buffer.concat([t, data]);
    for (var i = 0; i < all.length; i++) c = CRCT[(c ^ all[i]) & 0xff] ^ (c >>> 8);
    var crc = Buffer.alloc(4); crc.writeUInt32BE((c ^ 0xffffffff) >>> 0, 0);
    return Buffer.concat([len, t, data, crc]);
  }
  var ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8; ihdr[9] = 2;   /* 8bit RGB */
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.from([0, r, g, b]))),
    chunk('IEND', Buffer.alloc(0))
  ]);
}
const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let server = null, chrome = null, pass = 0, fail = 0;

function cleanup() {
  try { if (chrome) chrome.kill(); } catch (e) {}
  try { if (server) server.kill(); } catch (e) {}
  [GOOD1, GOOD2, GOOD3, BAD].concat(EXTRA).forEach(p => { try { fs.unlinkSync(p); } catch (e) {} });
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120); } catch (e) {}
  }
}
process.on('exit', cleanup);

function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(port, p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port, path: p }, (r) => {
      let s = '';
      r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  /* 两张同图不同文件名也算两张：decoPoolAdd 给真图各发一把 idb 钥匙。 */
  fs.writeFileSync(GOOD1, pngRGB(255, 255, 255));
  fs.writeFileSync(GOOD2, pngRGB(255, 0, 0));
  fs.writeFileSync(GOOD3, pngRGB(0, 255, 0));
  fs.writeFileSync(BAD, Buffer.from(PNG_BAD.split(',')[1], 'base64'));
  server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  await sleep(700);

  const errors = [];
  chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let port = 0, ws;
  try {
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON(port, '/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && t.url.indexOf('about:blank') >= 0) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + port);

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id;
      waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const waitFor = async (expr, ms) => {
      const end = Date.now() + (ms || 6000);
      while (Date.now() < end) {
        if (await ev(expr)) return true;
        await sleep(120);
      }
      return false;
    };
    async function setFiles(selector, files) {
      const d = await send('DOM.getDocument', { depth: 0 });
      const q = await send('DOM.querySelector', { nodeId: d.result.root.nodeId, selector });
      if (!q.result || !q.result.nodeId) throw new Error('找不到文件输入：' + selector);
      const r = await send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: files });
      if (r.error) throw new Error(JSON.stringify(r.error));
    }
    /* XZ_SHOT=1 时顺手留两张图，肉眼核版式（不参与断言）。 */
    async function capture(name) {
      if (!process.env.XZ_SHOT) return;
      await ev(`(function(){ if (XZ.splash && XZ.splash.hide) XZ.splash.hide();
        var b = document.getElementById('boot'); if (b) b.remove(); return 1; })()`);
      await sleep(400);
      const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
      const dir = path.join(ROOT, '_shots');
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, name + '.png'), Buffer.from(r.result.data, 'base64'));
    }
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const nav = async () => {
      const to = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_to=' + to + '#/home' });
      if (!await waitFor(`typeof XZ === 'object' && !!document.querySelector('#chatList')`, 12000)) throw new Error('页面没挂起来');
      await sleep(250);
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    await ev(`document.querySelector('.cx-fab[data-act="menu"]').click()`);
    await sleep(350);
    /* 2026-11-28 起装扮是「外观」的第四枚页签（抽屉里没有独立的 deco 行了）。 */
    await ev(`document.querySelector('.drawer-item[data-k="appearance"]').click()`);
    await sleep(380);
    await ev(`document.querySelector('.sheet-tabs [data-tk="deco"]').click()`);
    if (!await waitFor(`!!document.querySelector('#dkAvaFile')`, 5000)) throw new Error('装扮面板没开');

    console.log('— A 入口形制 —');
    const shapes = await ev(`(() => ({
      ava: document.querySelector('#dkAvaFile').multiple,
      nick: document.querySelector('#dkNickIn').tagName,
      nickHint: (document.querySelector('#dkNickIn').placeholder || '').indexOf('一行') >= 0
    }))()`);
    ok('A1 TA 头像可多选', shapes.ava === true, JSON.stringify(shapes));
    /* 签名池 2026-11-20 已按用户口径整块撤掉（DECO_ITEMS 里不再有 sign）：
       这里只认昵称那一枚 textarea——量具跟应用同日改口径，别再断言 #dkSignIn。 */
    ok('A2 昵称输入框是一行一个的 textarea', shapes.nick === 'TEXTAREA', JSON.stringify(shapes));
    ok('A3 昵称占位文案说明「一行」', shapes.nickHint === true);
    await capture('deco-batch-ta');

    console.log('— B TA 头像批量 —');
    const beforeAva = await ev(`XZ.decoOf('c0').ava.pool.reduce(function(n,x){return n+(XZ.isIdbKey(x)?1:0)},0)`);
    await setFiles('#dkAvaFile', [GOOD1, GOOD2]);
    const gotAva = await waitFor(`XZ.decoOf('c0').ava.pool.reduce(function(n,x){return n+(XZ.isIdbKey(x)?1:0)},0) >= ${beforeAva + 2}`, 9000);
    ok('B1 一次选两张 → 头像池 +2', gotAva, 'n=' + (await ev(`XZ.decoOf('c0').ava.pool.length`)));

    /* 内容去重（2026-11-28）：同一张图再传一次不该占第二份 IDB 字节。 */
    await setFiles('#dkAvaFile', [GOOD1]);
    await sleep(2000);
    const dupN = await ev(`XZ.decoOf('c0').ava.pool.length`);
    ok('B3 同一张图重复传：按内容去重不进池', dupN === 2, 'n=' + dupN);

    console.log('— B2 超过旧上限 12 张 —');
    /* 2026-11-28 用户口径「不要上限 12 张」：一次选 14 张，旧实现只留 12。 */
    const beforeMany = await ev(`XZ.decoOf('c0').ava.pool.length`);
    for (let i = 0; i < 14; i++) {
      const p = path.join(os.tmpdir(), 'xz-batch-many-' + STAMP + '-' + i + '.png');
      fs.writeFileSync(p, pngRGB((i * 17) % 256, (i * 31) % 256, (i * 47) % 256));
      EXTRA.push(p);
    }
    await setFiles('#dkAvaFile', EXTRA.slice(-14));
    const gotMany = await waitFor(`XZ.decoOf('c0').ava.pool.length >= ${beforeMany + 14}`, 30000);
    ok('B2 一次选 14 张 → 池子 +14（不再被 12 张截断）', gotMany,
      'n=' + (await ev(`XZ.decoOf('c0').ava.pool.length`)));

    console.log('— D 昵称批量（TA 页） —');
    const beforeNick = await ev(`XZ.decoOf('c0').nick.pool.length`);
    await ev(`(() => { const t = document.querySelector('#dkNickIn');
      t.value = '阿福\\n阿福\\n  小满  \\n\\n';
      document.querySelector('#dkNickAdd').click(); return true; })()`);
    const gotNick = await waitFor(`XZ.decoOf('c0').nick.pool.length >= ${beforeNick + 2}`, 6000);
    const nickInfo = await ev(`(() => ({ n: XZ.decoOf('c0').nick.pool.length,
      top: XZ.decoOf('c0').nick.pool.slice(0, 2) }))()`);
    ok('D1 四行（空行/重名/带空格/新名）只添两个', gotNick && nickInfo.n === beforeNick + 2, JSON.stringify(nickInfo));
    ok('D2 昵称自动 trim，重名不重复进池', nickInfo.top.indexOf('小满') >= 0 && nickInfo.top.indexOf('阿福') >= 0 && nickInfo.top.indexOf(' 小满 ') < 0,
      JSON.stringify(nickInfo.top));
    await ev(`(() => { const t = document.querySelector('#dkNickIn');
      t.value = '这个昵称长得离谱已经超过十六个字了根本塞不进去';
      document.querySelector('#dkNickAdd').click(); return true; })()`);
    await sleep(400);
    const afterLong = await ev(`XZ.decoOf('c0').nick.pool.length`);
    ok('D3 反向：超长那行没进池', afterLong === nickInfo.n, 'n=' + afterLong);

    /* 文本池无上限（2026-11-28）：一次添 15 行，旧的 room 截断会只留 12。 */
    const beforeManyNick = await ev(`XZ.decoOf('c0').nick.pool.length`);
    await ev(`(() => { const t = document.querySelector('#dkNickIn');
      t.value = Array.from({length:15}, function(_,i){ return '名字' + (i+10); }).join('\\n');
      document.querySelector('#dkNickAdd').click(); return true; })()`);
    const gotManyNick = await waitFor(`XZ.decoOf('c0').nick.pool.length >= ${beforeManyNick + 15}`, 15000);
    ok('D4 昵称一次添 15 行 → 全进池（>旧上限 12）', gotManyNick,
      'n=' + (await ev(`XZ.decoOf('c0').nick.pool.length`)));

    console.log('— E 坏图不拖垮整批 —');
    const beforeBad = await ev(`XZ.decoOf('c0').ava.pool.reduce(function(n,x){return n+(XZ.isIdbKey(x)?1:0)},0)`);
    await setFiles('#dkAvaFile', [BAD, GOOD3]);
    const gotBad = await waitFor(`XZ.decoOf('c0').ava.pool.reduce(function(n,x){return n+(XZ.isIdbKey(x)?1:0)},0) >= ${beforeBad + 1}`, 9000);
    ok('E1 夹一张坏图，好图照样进池（旧版整批卡死）', gotBad,
      'before=' + beforeBad + ' after=' + (await ev(`XZ.decoOf('c0').ava.pool.length`)));

    console.log('— C 「我 的」头像批量 —');
    await ev(`document.querySelector('.dk-tab[data-tab="me"]').click()`);
    await sleep(250);
    const shapesMe = await ev(`(() => ({ input: !!document.querySelector('#dkMeAvaFile'),
      multi: document.querySelector('#dkMeAvaFile') && document.querySelector('#dkMeAvaFile').multiple,
      nick: document.querySelector('#dkMeNickIn').tagName }))()`);
    ok('C1 「我 的」头像可多选、昵称也是 textarea', shapesMe.input && shapesMe.multi === true && shapesMe.nick === 'TEXTAREA', JSON.stringify(shapesMe));
    await capture('deco-batch-me');
    const beforeMe = await ev(`XZ.decoOf('c0').meAva.pool.length`);
    await setFiles('#dkMeAvaFile', [GOOD1, GOOD2]);
    const gotMe = await waitFor(`XZ.decoOf('c0').meAva.pool.length >= ${beforeMe + 2}`, 9000);
    ok('C2 「我 的」头像池 +2', gotMe, 'n=' + (await ev(`XZ.decoOf('c0').meAva.pool.length`)));
    const beforeMeNick = await ev(`XZ.decoOf('c0').meNick.pool.length`);
    await ev(`(() => { const t = document.querySelector('#dkMeNickIn'); t.value = '宝宝\\n乖乖';
      document.querySelector('#dkMeNickAdd').click(); return true; })()`);
    const gotMeNick = await waitFor(`XZ.decoOf('c0').meNick.pool.length >= ${beforeMeNick + 2}`, 6000);
    ok('C3 「我 的」昵称也按行批量', gotMeNick, 'n=' + (await ev(`XZ.decoOf('c0').meNick.pool.length`)));

    console.log('— C4 背景批量 —');
    await ev(`document.querySelector('.dk-tab[data-tab="bub"]').click()`);
    await sleep(250);
    const bgShape = await ev(`(() => { const f = document.querySelector('#dkBgFile');
      return { input: !!f, multi: f && f.multiple }; })()`);
    ok('C4a 背景输入可多选', bgShape.input && bgShape.multi === true, JSON.stringify(bgShape));
    const beforeBg = await ev(`XZ.decoOf('c0').bg.pool.length`);
    await setFiles('#dkBgFile', [GOOD1, GOOD2]);
    const gotBg = await waitFor(`XZ.decoOf('c0').bg.pool.length >= ${beforeBg + 2}`, 9000);
    ok('C4b 一次选两张 → 背景池 +2', gotBg, 'n=' + (await ev(`XZ.decoOf('c0').bg.pool.length`)));

    console.log('— G 气泡方案池（无上限 + at 不漂移） —');
    /* 还在 bub 页签：先存两套、选中一套，再存 14 套。
       旧实现 at 存下标且新增时不挪，选中的就被悄悄换掉。 */
    for (const spec of [['甲', 'a{color:red}'], ['乙', 'b{color:blue}']]) {
      await ev(`(function(){
        document.querySelector('#dkBubNameIn').value = ${JSON.stringify(spec[0])};
        document.querySelector('#dkBubCssIn').value = ${JSON.stringify(spec[1])};
        document.querySelector('#dkBubCssAdd').click(); return true; })()`);
      await sleep(320);
    }
    ok('G1 先存两套方案', (await ev(`XZ.decoOf('c0').bub.pool.length`)) >= 2,
      'n=' + (await ev(`XZ.decoOf('c0').bub.pool.length`)));
    await ev(`XZ.decoUse('c0','bub',0)`);   /* 后存的「乙」在下标 0 */
    await sleep(320);
    const gSel = await ev(`(() => { var b=XZ.decoOf('c0').bub; return b.pool[b.at] ? b.pool[b.at].css : ''; })()`);
    ok('G2 选中「乙」这套方案', gSel === 'b{color:blue}', gSel);
    for (let i = 0; i < 14; i++) {
      await ev(`(function(){
        document.querySelector('#dkBubNameIn').value = ${JSON.stringify('新' + i)};
        document.querySelector('#dkBubCssIn').value = ${JSON.stringify('x{color:rgb(0,' + i + ',0)}')};
        document.querySelector('#dkBubCssAdd').click(); return true; })()`);
      await sleep(160);
    }
    const gInfo = await ev(`(() => { var b=XZ.decoOf('c0').bub;
      return { n:b.pool.length, at:b.at, css:b.pool[b.at] ? b.pool[b.at].css : '' }; })()`);
    ok('G3 方案池存到 16 套（>旧上限 12）', gInfo.n === 16, JSON.stringify(gInfo));
    ok('G4 再存方案后选中项不漂移', gInfo.css === 'b{color:blue}', JSON.stringify(gInfo));

    console.log('— H 大池渲染（只建一页） —');
    await ev(`document.querySelector('.dk-tab[data-tab="ta"]').click()`);
    await sleep(300);
    await ev(`(function(){ var b = XZ.decoOf('c0').ava;
      b.pool = []; for (var i=0;i<1000;i++) b.pool.push('idb:decoava-fake' + i);
      XZ.touch(); return b.pool.length; })()`);
    await sleep(500);
    const hInfo = await ev(`(() => ({
      cells: document.querySelectorAll('#dkAvaPool .dk-cell').length,
      more: !!document.querySelector('#dkAvaPool .dk-more'),
      refs: document.querySelectorAll('#dkAvaPool img[data-ref]').length
    }))()`);
    ok('H1 大池只建一页格子（≤60）', hInfo.cells <= 60, JSON.stringify(hInfo));
    ok('H2 有「显示更多」按钮', hInfo.more === true, JSON.stringify(hInfo));
    ok('H3 真图读取次数受限（≤60）', hInfo.refs <= 60, JSON.stringify(hInfo));

    console.log('— I 导出带装扮图字节 —');
    /* 放一张真图进池，再覆盖 XZ.download 抓导出文本（不用真落盘）。 */
    const p1b64 = fs.readFileSync(GOOD1).toString('base64');
    await ev(`XZ.decoPoolAdd(XZ.contactId(),'ava','data:image/png;base64,${p1b64}')`);
    await waitFor(`XZ.decoOf(XZ.contactId()).ava.pool.length >= 1`, 8000);
    await ev(`XZ.openExportData()`);
    await sleep(300);
    await ev(`(function(){
      window.__cap = null;
      XZ.download = function(name, text, mime){ window.__cap = {name:name, text:text, mime:mime}; return true; };
      document.querySelector('#exGo').click(); return true; })()`);
    await waitFor(`!!window.__cap`, 15000);
    const exInfo = await ev(`(() => {
      if (!window.__cap) return { ok:false };
      var o = JSON.parse(window.__cap.text);
      var k = o.__decoMedia ? Object.keys(o.__decoMedia) : [];
      return { ok:true, hasMedia:!!o.__decoMedia, keys:k.length,
               first:k.length ? String(o.__decoMedia[k[0]]).slice(0,22) : '',
               lastExportAt:o.lastExportAt||0, local:XZ.data.lastExportAt||0,
               saved:(function(){try{return JSON.parse(localStorage.getItem('xuzika-v1')).lastExportAt||0;}catch(e){return 0;}})() };
    })()`);
    ok('I1 导出包含 __decoMedia 字段', exInfo.ok && exInfo.hasMedia, JSON.stringify(exInfo));
    ok('I2 装扮图字节以 dataURL 随包走', exInfo.first.indexOf('data:image') === 0, JSON.stringify(exInfo));
    ok('I3 导出时刻写进包、写回本机并落盘', exInfo.lastExportAt > 0 &&
      Math.abs(Date.now() - exInfo.lastExportAt) < 120000 && exInfo.local === exInfo.lastExportAt &&
      exInfo.saved === exInfo.lastExportAt, JSON.stringify({t:exInfo.lastExportAt,local:exInfo.local,saved:exInfo.saved}));

    console.log('— J 死钥匙不再让换装空转 —');
    /* 至少两条才进候选（池子<2 不掷），两条都指不着的钥匙该被逐条清掉。 */
    await ev(`(function(){ var b = XZ.decoOf(XZ.contactId()).ava;
      b.on = true;
      b.pool = ['idb:decoava-dead-' + Date.now() + '-a', 'idb:decoava-dead-' + Date.now() + '-b'];
      b.at = ''; b.sig = {}; return 1; })()`);
    const jInfo = await ev(`XZ.decoChange(XZ.contactId(),'ava').then(function(item){
      return { item:item, n:XZ.decoOf(XZ.contactId()).ava.pool.length }; })`);
    ok('J1 掷中死钥匙：清掉该条、不当成换成功', jInfo.item === '' && jInfo.n === 0, JSON.stringify(jInfo));

    console.log('— F 无异常 —');
    ok('F1 console 无报错', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
  } catch (e) {
    fail++;
    console.log('  FAIL  量具自伤 / 启动失败：' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    cleanup();
  }
  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
