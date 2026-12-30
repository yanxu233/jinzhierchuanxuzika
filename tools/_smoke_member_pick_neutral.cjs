/* ===========================================================
   _smoke_member_pick_neutral.cjs — 群编辑器选人：选中态归中性灰白（不再冒蓝）
   跑法：node tools/_smoke_member_pick_neutral.cjs（自起静态服务 + 无头 Chrome）
         加 XZ_SERVE=dist 量 dist（静态断言仍读源码）

   用户口径（2026-12-30）：
     「为什么点击选择联系人后有蓝色，与灰白ui不符」
   病根：.member-pick.on 的行描边与圆点（mp-check）都是 --ice 冰蓝；
         点选联系人后整行挂蓝边、圆点也蓝，跟全站灰白玻璃 UI 不是一路。
   修：选中态归中性灰白（CSS v555）——行去描边铺 --tint 淡灰底，
       圆点实心 --ink-fill 墨灰、内点 --paper 纸白；夜间随 token 自动反转。
   覆盖：
     0. 静态：v555 段存在且在旧蓝规则之后；.member-pick.on 归中性（无 --ice）；
        圆点用 --ink-fill / 内点 --paper；旧蓝规则仍在（反向对照）
     1. 运行期（真实点击行）：点选后 .on 生效，行描边透明、底色 --tint（灰白），
        圆点描边/底色 --ink-fill、内点 --paper；所有色 b-r ≤ 2（无蓝）
     2. 未选中的邻行：仍是灰环（--edge-strong）、圆点透明底，没被误染
     3. 再点一下取消：.on 摘掉、圆点回灰环、计数跟着变
     4. 夜间主题：选中行变深灰底、圆点亮灰、内点深纸色，仍无蓝
     5. 零运行时异常
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = path.join(ROOT, process.env.XZ_SERVE === 'dist' ? 'dist' : '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-mpick-' + Date.now());
const VW = 430, VH = 920;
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
      if (rel === '/') rel = '/index.html';
      const file = path.join(SERVE, rel.replace(/^\/+/, ''));
      if (!file.startsWith(SERVE) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        rep.writeHead(404); rep.end('not found'); return;
      }
      rep.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(rep);
    });
    s.listen(0, '127.0.0.1', () => res({ server: s, port: s.address().port }));
  });
}

/* 解析 computed color：'rgb(r, g, b)' / 'rgba(r, g, b, a)'；'transparent' → a=0 */
function parseRGB(str) {
  const m = String(str || '').match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const p = m[1].split(',').map(s => parseFloat(s));
  return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
}
function neutral(rgb) {
  if (!rgb) return false;
  if (rgb.a === 0) return true;
  return Math.abs(rgb.b - rgb.r) <= 2 && Math.abs(rgb.b - rgb.g) <= 2;
}
function rgbEq(str, r, g, b, a) {
  const c = parseRGB(str);
  if (!c) return false;
  if (Math.abs(c.r - r) > 1 || Math.abs(c.g - g) > 1 || Math.abs(c.b - b) > 1) return false;
  return a == null ? true : Math.abs(c.a - a) <= 0.02;
}

(async () => {
  console.log('=== 群编辑器选人选中态归中性灰白（' + (process.env.XZ_SERVE === 'dist' ? 'dist' : '源码') + '） ===');

  /* ---------- [0] 静态 ---------- */
  console.log('\n[0] 静态：v555 段与中性选中口径');
  const src = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const cssSrc = src('css/muse-views.css');
  const at555 = cssSrc.lastIndexOf('/* ===================== v555 · 群成员选择行选中态归中性灰白');
  const m555 = at555 >= 0 ? cssSrc.slice(at555) : '';
  ok('S1 v555 段存在', at555 >= 0 && m555.length > 100);
  const oldBlue = cssSrc.indexOf('.member-pick.on{border-color:var(--ice)}');
  ok('S2 旧的冰蓝选中规则还在前面（反向对照），v555 排在它之后覆盖',
    oldBlue >= 0 && at555 > oldBlue, oldBlue + ' < ' + at555);
  const rule555 = m555.replace(/\/\*[\s\S]*?\*\//g, '');
  ok('S3 v555 段内不再出现 --ice（选中态不再用蓝）', !/--ice/.test(rule555));
  ok('S4 选中行去描边铺 --tint 淡灰底',
    /\.member-pick\.on\s*\{[\s\S]*?border-color:\s*transparent;[\s\S]*?background:\s*var\(--tint\);/.test(rule555));
  ok('S5 选中圆点实心 --ink-fill、内点 --paper',
    /\.member-pick\.on\s+\.mp-check\s*\{[\s\S]*?border-color:\s*var\(--ink-fill\);[\s\S]*?background:\s*var\(--ink-fill\);/.test(rule555) &&
    /\.member-pick\.on\s+\.mp-check::after\s*\{[\s\S]*?background:\s*var\(--paper\);/.test(rule555));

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
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    const errors = [];
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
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
    await send('Runtime.enable'); await send('Page.enable');
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const tok = String(Date.now());
    await send('Page.navigate', { url: BASE + '?_to=' + tok + '#/home' });
    for (let i = 0; i < 120; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!XZ.data`);
      if (ready) break;
      await sleep(150);
    }
    await sleep(600);
    await ev(`(function(){
      var st = document.createElement('style');
      st.id = 'xz-mpick-test-hide';
      st.textContent = '.hello,#boot,.boot{display:none!important}';
      document.head.appendChild(st);
      try { XZ.splash.hide(); } catch (e) {}
      return 1;
    })()`);
    ok('R0 页面挂起（XZ 就绪）', await ev(`typeof XZ === 'object' && !!XZ.openGroupEditor`));

    /* 打开新建群聊面板：成员行列出当前单聊联系人 */
    await ev(`(function(){
      document.querySelectorAll('.confirm,.night-ask,.toast-stack .toast').forEach(function(e){ try { e.remove(); } catch (x) {} });
      XZ.openGroupEditor(null);
      return 1;
    })()`);
    let rows = 0;
    for (let i = 0; i < 60; i++) {
      rows = await ev(`document.querySelectorAll('#grList .member-pick[data-pick]').length`);
      if (rows > 0) break;
      await sleep(150);
    }
    ok('R1 群编辑器打开且列出联系人行', rows >= 1, 'rows=' + rows);

    /* [1] 点选第一行（等 240ms 让行底/描边的 .14s 过渡走完再看 computed） */
    await ev(`(function(){
      var row = document.querySelector('#grList .member-pick[data-pick]');
      if (row) row.click();
      return 1;
    })()`);
    await sleep(260);
    const picked = await ev(`(function(){
      var row = document.querySelector('#grList .member-pick[data-pick]');
      if (!row) return null;
      var c = getComputedStyle(row);
      var chk = row.querySelector('.mp-check');
      var ck = chk ? getComputedStyle(chk) : null;
      var af = chk ? getComputedStyle(chk, '::after') : null;
      return {
        on: row.classList.contains('on'),
        aria: row.getAttribute('aria-pressed'),
        border: c.borderTopColor,
        bg: c.backgroundColor,
        ckBorder: ck ? ck.borderTopColor : '',
        ckBg: ck ? ck.backgroundColor : '',
        ckAfter: af ? af.backgroundColor : '',
        cnt: (document.querySelector('#grCount') || {}).textContent || ''
      };
    })()`);
    ok('R2 点一行后 .on 生效、aria-pressed=true', !!picked && picked.on && picked.aria === 'true');
    ok('R3 选中行描边透明（无蓝边）', !!picked && (parseRGB(picked.border) || {}).a === 0, picked && picked.border);
    ok('R4 选中行底色是 --tint 淡灰（#f4f4f5，无蓝）',
      !!picked && rgbEq(picked.bg, 244, 244, 245) && neutral(parseRGB(picked.bg)), picked && picked.bg);
    ok('R5 选中圆点描边/底色是 --ink-fill 墨灰（#4c4c4c）',
      !!picked && rgbEq(picked.ckBorder, 76, 76, 76) && rgbEq(picked.ckBg, 76, 76, 76) &&
      neutral(parseRGB(picked.ckBorder)) && neutral(parseRGB(picked.ckBg), picked && (picked.ckBorder + ' / ' + picked.ckBg)));
    ok('R6 圆点内点是 --paper 纸白（#ffffff）',
      !!picked && rgbEq(picked.ckAfter, 255, 255, 255), picked && picked.ckAfter);
    ok('R7 计数跟着勾选走', !!picked && /1 位成员/.test(picked.cnt), picked && picked.cnt);

    /* [2] 未选中的邻行（若只有一行则临时补看另一行） */
    const neighbor = await ev(`(function(){
      var row = document.querySelector('#grList .member-pick[data-pick]');
      var all = document.querySelectorAll('#grList .member-pick[data-pick]');
      var nb = null;
      for (var i = 0; i < all.length; i++) if (!all[i].classList.contains('on')) { nb = all[i]; break; }
      if (!nb) return { none: true, total: all.length };
      var chk = nb.querySelector('.mp-check');
      return {
        none: false, total: all.length,
        on: nb.classList.contains('on'),
        border: getComputedStyle(nb).borderTopColor,
        ckBorder: getComputedStyle(chk).borderTopColor,
        ckBg: getComputedStyle(chk).backgroundColor
      };
    })()`);
    if (neighbor && neighbor.none) {
      console.log('  INFO  只有 1 位联系人，邻行断言改为在第二行补一个临时行测');
      const nb2 = await ev(`(function(){
        var list = document.querySelector('#grList');
        var src = list.querySelector('.member-pick[data-pick]');
        var row = src.cloneNode(true);
        row.classList.remove('on');
        row.setAttribute('aria-pressed', 'false');
        row.setAttribute('data-pick', 'x-test-neighbor');
        list.appendChild(row);
        var chk = row.querySelector('.mp-check');
        var r = {
          border: getComputedStyle(row).borderTopColor,
          ckBorder: getComputedStyle(chk).borderTopColor,
          ckBg: getComputedStyle(chk).backgroundColor
        };
        row.remove();
        return r;
      })()`);
      ok('R8 未选中邻行圆点保持灰环（--edge-strong）、底透明', neutral(parseRGB(nb2.ckBorder)) && (parseRGB(nb2.ckBg) || {}).a === 0,
        nb2 && (nb2.ckBorder + ' / ' + nb2.ckBg));
    } else {
      ok('R8 未选中邻行圆点保持灰环（--edge-strong）、底透明',
        !!neighbor && neutral(parseRGB(neighbor.ckBorder)) && (parseRGB(neighbor.ckBg) || {}).a === 0,
        neighbor && (neighbor.ckBorder + ' / ' + neighbor.ckBg));
    }

    /* [3] 再点一下取消选中 */
    await ev(`(function(){
      var row = document.querySelector('#grList .member-pick[data-pick]');
      if (row) row.click();
      return 1;
    })()`);
    await sleep(260);
    const unpicked = await ev(`(function(){
      var row = document.querySelector('#grList .member-pick[data-pick]');
      var c = getComputedStyle(row);
      var chk = row.querySelector('.mp-check');
      return {
        on: row.classList.contains('on'),
        border: c.borderTopColor,
        bg: c.backgroundColor,
        ckBorder: getComputedStyle(chk).borderTopColor,
        ckBg: getComputedStyle(chk).backgroundColor,
        cnt: (document.querySelector('#grCount') || {}).textContent || ''
      };
    })()`);
    ok('R9 再点一下取消选中：.on 摘掉、圆点回灰环',
      !!unpicked && !unpicked.on && neutral(parseRGB(unpicked.ckBorder)) && (parseRGB(unpicked.ckBg) || {}).a === 0,
      unpicked && (unpicked.ckBorder + ' / ' + unpicked.ckBg));
    ok('R10 取消后计数回到 0 位成员', !!unpicked && /0 位成员/.test(unpicked.cnt), unpicked && unpicked.cnt);

    /* [4] 夜间主题：token 反转后仍中性 */
    await ev(`(function(){
      var row = document.querySelector('#grList .member-pick[data-pick]');
      row.click();
      document.documentElement.setAttribute('data-theme', 'night');
      return 1;
    })()`);
    await sleep(200);
    const night = await ev(`(function(){
      var row = document.querySelector('#grList .member-pick[data-pick]');
      var chk = row.querySelector('.mp-check');
      return {
        on: row.classList.contains('on'),
        bg: getComputedStyle(row).backgroundColor,
        border: getComputedStyle(row).borderTopColor,
        ckBorder: getComputedStyle(chk).borderTopColor,
        ckBg: getComputedStyle(chk).backgroundColor,
        ckAfter: getComputedStyle(chk, '::after').backgroundColor
      };
    })()`);
    ok('R11 夜间选中行是 --tint 深灰（#373737），无蓝',
      !!night && night.on && rgbEq(night.bg, 55, 55, 55) && neutral(parseRGB(night.bg)), night && night.bg);
    ok('R12 夜间圆点亮灰（#d4d4d4）、内点深纸色（#2d2d2d），仍中性',
      !!night && rgbEq(night.ckBg, 212, 212, 212) && rgbEq(night.ckAfter, 45, 45, 45) &&
      neutral(parseRGB(night.ckBg)) && neutral(parseRGB(night.ckAfter)),
      night && (night.ckBg + ' / ' + night.ckAfter));
    ok('R13 夜间选中行描边透明', !!night && (parseRGB(night.border) || {}).a === 0, night && night.border);

    ok('R14 零运行时异常', errors.length === 0, errors.join(' | '));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { web.server.close(); } catch (e) {}
  }

  console.log('\n结果：' + pass + '/' + fail);
  if (fail) process.exitCode = 1;
})().catch((e) => {
  console.error('脚本异常：' + (e && e.stack || e));
  process.exitCode = 2;
});
