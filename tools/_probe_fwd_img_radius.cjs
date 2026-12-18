/* ===========================================================
   _probe_fwd_img_radius.cjs — 转发详情里图片气泡的圆角量具（2026-12-07）
   跑法：node tools/_probe_fwd_img_radius.cjs（复用 8766 dev server；
        XZ_SHOT=1 出截图）

   口径：四种图片形态（相册大图 / 表情包小图 / 图文并发 / 多图网格）
   各来一枚，先量聊天页里 .msg-bubble.pic 与 img 的 computed 圆角，
   再把同一批消息并成转发卡点开详情量同一组值——两边应完全一致；
   任何一边出现 0px（直角）或与对方档不符都算红。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = 'http://127.0.0.1:8766/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-fwd-radius-' + Date.now());
const SHOT = process.env.XZ_SHOT === '1';
const SHOTDIR = path.join(__dirname, '..', '_shots');
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 393, VH = 800;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* 一枚 1×1 红 PNG（合法字节；非方形留白带的效果用 computed objectFit 断言量） */
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = '';
      r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  const rootDir = path.join(__dirname, '..');
  let server = null;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: 8766, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    if (!(probe.indexOf('序字卡') >= 0 && probe.indexOf('view-chuanxun.js') >= 0)) throw new Error('not ours');
    console.log('  (复用 8766 上已有的本项目 dev server)');
  } catch (e) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(rootDir, p);
      if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
        res.writeHead(404); res.end('no'); return;
      }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(8766, '127.0.0.1', r));
    console.log('  (自起 8766 dev server)');
  }

  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, '--no-proxy-server', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        var d0 = m.params && m.params.exceptionDetails;
        var ex = d0 && d0.exception || {};
        errors.push('[' + (d0.url || '') + ' :' + (d0.lineNumber || 0) + ':' + (d0.columnNumber || 0) + '] ' +
          String((d0 && d0.text) || 'exception') + ' :: ' + String(ex.description || ex.value || '').slice(0, 400));
      }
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
    const until = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 6000)) {
        if (await ev(expr)) return true;
        await sleep(180);
      }
      return false;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    const shot = async (name) => {
      if (!SHOT) return;
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(SHOTDIR, name), Buffer.from(r.result.data, 'base64'));
    };
    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break;
        await sleep(150);
      }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break;
        await sleep(250);
      }
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await until(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`, 10000);
    await until(`!!document.querySelector('.hello .hello-x')`, 2500);
    await ev(`(function(){var b=document.querySelector('.hello .hello-x');if(b)b.click();return 1;})()`);
    await sleep(320);

    /* ---- 播种：四种图片形态 + 一张转发卡（快照带同一批） ---- */
    console.log('\n[1] 播种：四种图片形态（双方）+ 转发卡');
    const seed = await ev(`(function(){
      var PNG = ${JSON.stringify(PNG)};
      var cid = XZ.contacts()[0].id;
      XZ.push('ta', '', { kind: 'image', imgKind: 'image', inline: PNG }, cid);
      XZ.push('me', '', { kind: 'image', imgKind: 'sticker', inline: PNG }, cid);
      XZ.push('me', '看看这个', { kind: 'image', imgKind: 'image', text: '看看这个', inline: PNG }, cid);
      XZ.push('ta', '', { kind: 'image', imgKind: 'image', inline: PNG, imgs: [{ k: '', 'in': PNG }, { k: '', 'in': PNG }, { k: '', 'in': PNG }] }, cid);
      var name = XZ.contactName(cid);
      var items = [];
      (XZ.chat(cid).msgs || []).forEach(function (m) {
        if (!m || m.from === 'system' || m.kind === 'fwd') return;
        var it = {
          who: m.from === 'me' ? (XZ.meName(cid) || '我') : name,
          text: m.text || '', kind: m.kind || '', t: m.t || Date.now(),
          m: JSON.parse(JSON.stringify(m))
        };
        it.m.__srcCid = cid; it.src = name;
        items.push(it);
      });
      XZ.push('me', '', { kind: 'fwd', fwd: { items: items, srcs: [name], at: Date.now(), fcid: cid, fname: name } }, cid);
      var fid = '';
      var a = XZ.chat(cid).msgs;
      for (var i = a.length - 1; i >= 0; i--) if (a[i] && a[i].kind === 'fwd') { fid = a[i].id; break; }
      XZ.touch();
      return { cid: cid, fid: fid, n: items.length };
    })()`);
    ok('播种：转发卡带 4 条图片快照', !!(seed && seed.fid && seed.n === 4), JSON.stringify(seed));

    /* ---- 量具本体：label 聚合（photo / sticker / withtxt / grid），chat 与 detail 各量一遍 ---- */
    const MEASURE = `(function(){
      function labelOf(bub) {
        if (bub.querySelector('.pic-grid')) return 'grid';
        if (bub.classList.contains('with-txt')) return 'withtxt';
        if (bub.classList.contains('photo')) return 'photo';
        return 'sticker';
      }
      function collect(root) {
        var out = {};
        root.querySelectorAll('.msg-bubble.pic').forEach(function (bub) {
          var lb = labelOf(bub);
          if (!out[lb]) {
            var bs = getComputedStyle(bub);
            var img = bub.querySelector('img');
            var is = img ? getComputedStyle(img) : null;
            out[lb] = {
              bubR: bs.borderRadius, bubPad: bs.padding,
              imgR: is ? is.borderRadius : '-', imgObj: is ? is.objectFit : '-',
              imgW: is ? is.width : '-', imgH: is ? is.height : '-'
            };
          }
        });
        return out;
      }
      var host = document.querySelector('MEASURE_HOST');
      if (!host) return null;
      return collect(host);
    })()`;

    console.log('\n[2] 聊天页里的图片圆角');
    await ev(`XZ.switchContact(${JSON.stringify(seed.cid)}); XZ.go('chuanxun');`);
    await sleep(450);
    await until(`document.querySelectorAll('#chatList .msg-bubble.pic').length >= 4`, 5000);
    const chatGeo = await ev(MEASURE.replace('MEASURE_HOST', '#chatList'));
    ok('聊天页量到 4 种形态', !!(chatGeo && chatGeo.photo && chatGeo.sticker && chatGeo.withtxt && chatGeo.grid), JSON.stringify(chatGeo));
    await shot('_fwd_img_radius_chat.png');

    console.log('\n[3] 转发详情里的图片圆角');
    await ev(`(function(){var c=document.querySelector('.msg[data-mid="${seed.fid}"] .fwd-card');if(c)c.click();return !!c;})()`);
    await until(`!!document.querySelector('.fwd-detail .msg-bubble.pic')`, 5000);
    await sleep(400);
    const detGeo = await ev(MEASURE.replace('MEASURE_HOST', '.fwd-detail'));
    ok('详情量到图片形态', !!(detGeo && Object.keys(detGeo).length >= 3), JSON.stringify(detGeo));
    await shot('_fwd_img_radius_detail.png');

    console.log('\n[4] 对比：两边圆角应一致，且都不该出现直角');
    const labels = ['photo', 'sticker', 'withtxt', 'grid'];
    labels.forEach(function (lb) {
      if (!chatGeo[lb]) return;
      if (!detGeo[lb]) { ok(lb + ' 在详情里出现', false, '详情缺这一形态'); return; }
      ok(lb + ' 详情里有', true, '');
      ok(lb + ' 气泡圆角一致（chat ' + chatGeo[lb].bubR + ' vs detail ' + detGeo[lb].bubR + '）',
        chatGeo[lb].bubR === detGeo[lb].bubR);
      ok(lb + ' 气泡圆角不是直角', parseFloat(chatGeo[lb].bubR) > 0 && parseFloat(detGeo[lb].bubR) > 0);
      ok(lb + ' 图片圆角一致（chat ' + chatGeo[lb].imgR + ' vs detail ' + detGeo[lb].imgR + '）',
        chatGeo[lb].imgR === detGeo[lb].imgR);
      ok(lb + ' 图片圆角不是直角', chatGeo[lb].imgR === '-' ||
        (parseFloat(chatGeo[lb].imgR) > 0 && parseFloat(detGeo[lb].imgR) > 0));
      console.log('        [' + lb + '] chat: bub=' + chatGeo[lb].bubR + ' pad=' + chatGeo[lb].bubPad +
        ' img=' + chatGeo[lb].imgR + '/' + chatGeo[lb].imgW + '×' + chatGeo[lb].imgH + ' fit=' + chatGeo[lb].imgObj +
        '  |  detail: bub=' + detGeo[lb].bubR + ' pad=' + detGeo[lb].bubPad +
        ' img=' + detGeo[lb].imgR + '/' + detGeo[lb].imgW + '×' + detGeo[lb].imgH + ' fit=' + detGeo[lb].imgObj);
    });

    await ev(`XZ.closeSheet()`);
    await sleep(200);

    console.log('\n  -- 收尾 --');
    ok('零页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('');
    console.log('==== 转发详情图片圆角量具：' + pass + ' 过 / ' + fail + ' 红 ====');
    chrome.kill();
    try { ws.close(); } catch (e) {}
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.error('FATAL', e && e.message);
    try { chrome.kill(); } catch (err) {}
    try { ws.close(); } catch (err) {}
    process.exit(2);
  }
})();
