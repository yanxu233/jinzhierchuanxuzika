/* ===========================================================
   _probe_fwd_avatar_align.cjs — 转发详情的头像对齐量具（2026-12-07）
   跑法：node tools/_probe_fwd_avatar_align.cjs（复用 8766 dev server，
        没有就自起一个；CDP，需 Chrome；XZ_SHOT=1 出截图）

   背景用户报「转发记录里用户的消息 UI 飞了」：新版抽字符是裸 span
   系统行，被 data-card 的 width:100% 顶到最左。本量具把各类消息
   塞进一张转发卡点开详情，逐行量几何：
     · 我这侧：头像贴右缘、正文贴头像（不是飞到最左）
     · TA 侧：头像贴左缘、正文贴头像
     · 头像与正文同排、不重叠
     · 真卡片（红包）仍 data-card 吃整行宽；裸 span 字符行不打 data-card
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
const PROFILE = path.join(os.tmpdir(), 'xz-fwd-align-' + Date.now());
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
        var d0 = m.params && m.params.exceptionDetails; errors.push(String((d0 && d0.text) || 'exception') + ' :: ' + String((d0 && d0.exception && d0.exception.description) || '').slice(0, 300));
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

    /* ---- 播种：普通文字（双方）、抽字符（双方）、长文本、红包卡，并成一张转发卡 ---- */
    console.log('\n[1] 播种：6 条消息并成 1 张转发卡');
    const seed = await ev(`(function(){
      var cid = XZ.contacts()[0].id;
      var gid = '';
      (XZ.GLYPHS || []).some(function (c) { return (c.list || []).some(function (g) { if (g.w) { gid = g.w; return true; } return false; }); });
      XZ.push('ta', '把外套穿上', null, cid);
      XZ.push('me', '今天风大', null, cid);
      XZ.push('me', '', { kind: 'glyph', glyph: { id: gid } }, cid);
      XZ.push('ta', '', { kind: 'glyph', glyph: { id: gid } }, cid);
      XZ.push('me', '这是一条比较长的消息，用来检查多行正文下我这侧的头像与文本对齐是否依然贴边、不重叠', null, cid);
      XZ.push('ta', '心意', { kind: 'rp', rp: { fen: 520, wish: '心意', status: 'received', ts: Date.now(), cover: 0 } }, cid);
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
    ok('播种：转发卡带 6 条快照', !!(seed && seed.fid && seed.n === 6), JSON.stringify(seed));

    await ev(`XZ.switchContact(${JSON.stringify(seed.cid)}); XZ.go('chuanxun');`);
    await sleep(400);
    await ev(`(function(){var c=document.querySelector('.msg[data-mid="${seed.fid}"] .fwd-card');if(c)c.click();return !!c;})()`);
    await until(`!!document.querySelector('.fwd-detail .fwd-detail-row')`, 5000);
    await sleep(350);

    console.log('\n[2] 标记位：裸 span 字符行不打 data-card，真卡片照旧');
    ok('我的抽字符行没有 data-card（回归）', await ev(`(function(){var rows=document.querySelectorAll('.fwd-detail .fwd-detail-row[data-from="me"]');for(var i=0;i<rows.length;i++){var b=rows[i].querySelector('[data-fwd-native]');if(b&&b.querySelector('span')&&!b.querySelector('.glyph-card'))return !rows[i].hasAttribute('data-card');}return false;})()`));
    ok('TA 的抽字符行没有 data-card', await ev(`(function(){var rows=document.querySelectorAll('.fwd-detail .fwd-detail-row[data-from="ta"]');for(var i=0;i<rows.length;i++){var b=rows[i].querySelector('[data-fwd-native]');if(b&&b.querySelector('span')&&!b.querySelector('.glyph-card'))return !rows[i].hasAttribute('data-card');}return false;})()`));
    ok('红包行仍有 data-card（真卡片吃整行宽）', await ev(`(function(){var rows=document.querySelectorAll('.fwd-detail .fwd-detail-row[data-card="1"]');return rows.length===1 && !!rows[0].querySelector('.rp-card');})()`));

    console.log('\n[3] 几何：头像贴缘、正文贴头像、不重叠');
    const geo = await ev(`(function(){
      var page = document.querySelector('.fwd-detail');
      var pr = page.getBoundingClientRect();
      var out = { padL: pr.left + 14, padR: pr.right - 14, rows: [] };
      var rows = document.querySelectorAll('.fwd-detail .fwd-detail-row');
      rows.forEach(function (r) {
        var av = r.querySelector('.mav'), body = r.querySelector('.fwd-detail-body');
        if (!av || !body) return;
        var a = av.getBoundingClientRect(), b = body.getBoundingClientRect();
        var rng = document.createRange(); rng.selectNodeContents(body);
        var t = rng.getBoundingClientRect();
        var label = '';
        var nb = body.querySelector('[data-fwd-native]') || body;
        if (nb.querySelector('.rp-card')) label = 'rp';
        else if (nb.querySelector('.glyph-card')) label = 'glyphCard';
        else if (nb.querySelector('span') && !nb.querySelector('.msg-bubble')) label = 'glyphSpan';
        else label = 'text';
        /* 抽字符的系统行（2026-12-09 起 body 整行宽）：量胶囊本身，不量整块 body。
           .msg.sys 是横跨整行的 flex，文字 range 会铺满 body，看不出居中没有。 */
        var sp = (label === 'glyphSpan') ? nb.querySelector('span') : null;
        var s = sp ? sp.getBoundingClientRect() : null;
        out.rows.push({
          mine: r.getAttribute('data-from') === 'me', label: label,
          avL: +a.left.toFixed(1), avR: +a.right.toFixed(1), avT: +a.top.toFixed(1), avB: +a.bottom.toFixed(1),
          bodyL: +b.left.toFixed(1), bodyR: +b.right.toFixed(1), bodyT: +b.top.toFixed(1),
          txtL: +t.left.toFixed(1), txtR: +t.right.toFixed(1), txtT: +t.top.toFixed(1),
          sxL: s ? +s.left.toFixed(1) : 0, sxR: s ? +s.right.toFixed(1) : 0, sw: s ? +s.width.toFixed(1) : 0
        });
      });
      return out;
    })()`);
    ok('量到 6 行', !!(geo && geo.rows.length === 6), JSON.stringify(geo && geo.rows.map(r => (r.mine ? 'me' : 'ta') + ':' + r.label)));

    const near = (x, y, tol) => Math.abs(x - y) <= (tol || 2);
    (geo.rows || []).forEach(function (r, i) {
      const tag = '#' + i + ' ' + (r.mine ? '我' : 'TA') + ' ' + r.label;
      if (r.mine) {
        ok(tag + ' 头像贴右缘', near(r.avR, geo.padR), 'avR=' + r.avR + ' padR=' + geo.padR);
        ok(tag + ' 头像在右半边（不在最左）', r.avL > geo.padL + 200, 'avL=' + r.avL);
        if (r.label === 'glyphSpan') {
          /* 2026-12-09：系统行按整行宽居中，胶囊自己收在中间（单行） */
          ok(tag + ' 系统行胶囊居中', near((r.sxL + r.sxR) / 2, (r.bodyL + r.bodyR) / 2, 2),
            'spanC=' + ((r.sxL + r.sxR) / 2).toFixed(1) + ' bodyC=' + ((r.bodyL + r.bodyR) / 2).toFixed(1));
          ok(tag + ' 胶囊单行（没被折成两行）', r.sw > 0 && r.sw < (r.bodyR - r.bodyL) - 10,
            'sw=' + r.sw + ' bodyW=' + (r.bodyR - r.bodyL).toFixed(1));
        } else if (r.label === 'text') {
          ok(tag + ' 正文贴右缘', near(r.txtR, geo.padR - 47, 4), 'txtR=' + r.txtR + ' 期望≈' + (geo.padR - 47));
        }
        ok(tag + ' 正文不与头像重叠', r.bodyR <= r.avL + 1, 'bodyR=' + r.bodyR + ' avL=' + r.avL);
      } else {
        ok(tag + ' 头像贴左缘', near(r.avL, geo.padL), 'avL=' + r.avL + ' padL=' + geo.padL);
        if (r.label === 'glyphSpan') {
          ok(tag + ' 系统行胶囊居中', near((r.sxL + r.sxR) / 2, (r.bodyL + r.bodyR) / 2, 2),
            'spanC=' + ((r.sxL + r.sxR) / 2).toFixed(1) + ' bodyC=' + ((r.bodyL + r.bodyR) / 2).toFixed(1));
          ok(tag + ' 胶囊单行（没被折成两行）', r.sw > 0 && r.sw < (r.bodyR - r.bodyL) - 10,
            'sw=' + r.sw + ' bodyW=' + (r.bodyR - r.bodyL).toFixed(1));
        } else {
          ok(tag + ' 正文贴头像右侧', near(r.txtL, geo.padL + 47, 4) || r.label === 'rp', 'txtL=' + r.txtL);
        }
        ok(tag + ' 正文不与头像重叠', r.bodyL >= r.avR - 1, 'bodyL=' + r.bodyL + ' avR=' + r.avR);
      }
      ok(tag + ' 头像与正文同排（顶端差≤6px）', Math.abs(r.avT - r.bodyT) <= 6, 'avT=' + r.avT + ' bodyT=' + r.bodyT);
    });

    await shot('_fwd_align_detail.png');
    await ev(`XZ.closeSheet()`);
    await sleep(200);

    console.log('\n  -- 收尾 --');
    ok('零页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('');
    console.log('==== 转发详情头像对齐量具：' + pass + ' 过 / ' + fail + ' 红 ====');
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
