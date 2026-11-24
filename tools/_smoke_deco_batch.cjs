/* ===========================================================
   _smoke_deco_batch.cjs — 装扮权限「批量上传 / 批量添加」回归（2026-11-20）
   跑法：node tools/_smoke_deco_batch.cjs （自带 http server + Chrome CDP）

   A 入口形制：头像（TA/我）与背景的 file 输入都 multiple；文本池是 textarea（一行一个）。
   B 图片批量：一次选两张真 PNG → TA 头像池 +2，条目是 idb: 钥匙。
   C 镜像批量：「我 的」头像 +2、昵称按行添；背景一次选两张 +2。
   D 文本批量：昵称粘四行（空行/空格/重名/新名）→ 只进去重后的新名、自动 trim；
     超长行不硬塞进池子。
   E 坏图不拖垮整批：一批里夹一张解不开的图，好图照常落库（旧版整批卡死＝本量具的红）。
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
const STAMP = Date.now();
const GOOD1 = path.join(os.tmpdir(), 'xz-batch-good1-' + STAMP + '.png');
const GOOD2 = path.join(os.tmpdir(), 'xz-batch-good2-' + STAMP + '.png');
const BAD = path.join(os.tmpdir(), 'xz-batch-bad-' + STAMP + '.png');
const PNG_OK = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PNG_BAD = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAAAE4+i/AAAALklEQVR42mP8z8AAxwMDDHwPLxr8/x9A44GIS0EAAdqBBI0baDF0v2l8sL/kTeUAAAAASUVORK5CYII=';
const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let server = null, chrome = null, pass = 0, fail = 0;

function cleanup() {
  try { if (chrome) chrome.kill(); } catch (e) {}
  try { if (server) server.kill(); } catch (e) {}
  [GOOD1, GOOD2, BAD].forEach(p => { try { fs.unlinkSync(p); } catch (e) {} });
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
  fs.writeFileSync(GOOD1, Buffer.from(PNG_OK.split(',')[1], 'base64'));
  fs.writeFileSync(GOOD2, Buffer.from(PNG_OK.split(',')[1], 'base64'));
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
    await ev(`document.querySelector('.drawer-item[data-k="deco"]').click()`);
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

    console.log('— E 坏图不拖垮整批 —');
    const beforeBad = await ev(`XZ.decoOf('c0').ava.pool.reduce(function(n,x){return n+(XZ.isIdbKey(x)?1:0)},0)`);
    await setFiles('#dkAvaFile', [BAD, GOOD1]);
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
