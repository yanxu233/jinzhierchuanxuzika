/* ===========================================================
   _smoke_ui_blue_sweep.cjs — 灰白收口：其余状态位/控件上的冰蓝一并归中性
   跑法：node tools/_smoke_ui_blue_sweep.cjs（自起静态服务 + 无头 Chrome）
         加 XZ_SERVE=dist 量 dist（静态断言仍读源码）

   用户看完建群选人蓝色后问（2026-12-30）：「还有类似的问题吗」
   全站 grep --ice / --ice-soft 逐条过，v555 收掉 .member-pick.on 后仍在
   「状态位／控件」上的冰蓝落进 CSS v556：
     ① 抽屉当前页 .drawer-item[aria-current="page"] / .dw-topbar .dw-ic[aria-current="page"]
        背景 --ice-soft → --dw-sel（与当前联系人行、底栏选中钮同一档浅灰）
     ② 暗号门 .gate-in:focus 底线 --ice → --edge-strong
     ③ 开屏图片预览 .bpic-prev 的 --ice 渐变 → --card-2
     ④ .gf-nowtag .gf-nowdot / .wm-nowtag .wm-nowdot / .cxcs-status i 蓝点 → --text-3 墨灰
     ⑤ .dv-page .dv-stage .dv-acts .pbtn:not(.ghost) 冰色渐变 → --paper + --shadow-1
   保留：雪霜天气、开屏冰晶、字符/盲盒闪光卡的冰蓝光。
   覆盖：
     S 静态：v556 段在末尾且不含 --ice；五组中性覆盖规则齐全；旧蓝规则仍在前面（反向对照）
     R 运行期（430×920）：
       R1 切 #/cards 开抽屉：当前页行在、底色 --dw-sel（#f4f4f5）中性、无蓝边
       R2 探针 DOM：gate-in 聚焦底线中性、bpic-prev 无冰色渐变、三个蓝点改墨灰、
          dv-acts 主按钮纸白无渐变
       R3 夜间主题：抽屉当前页底色 rgba(255,255,255,.16) 仍中性（白 alpha）
       R4 零运行时异常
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
const PROFILE = path.join(os.tmpdir(), 'xz-bluesweep-' + Date.now());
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

function parseRGB(str) {
  const m = String(str || '').match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const p = m[1].split(',').map(s => parseFloat(s));
  return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
}
function neutral(rgb) {
  return !!rgb && (rgb.a === 0 || (Math.abs(rgb.b - rgb.r) <= 2 && Math.abs(rgb.b - rgb.g) <= 2));
}
function neutralAny(cssColorOrShadow) {
  /* boxShadow 可能是 "rgba(32, 32, 32, 0.05) 0px 0px 0px 4px" 之类，挑出第一段颜色 */
  const m = String(cssColorOrShadow || '').match(/rgba?\([^)]+\)/);
  return m ? neutral(parseRGB(m[0])) : true;
}

(async () => {
  console.log('=== 灰白收口：其余状态位冰蓝（' + (process.env.XZ_SERVE === 'dist' ? 'dist' : '源码') + '） ===');

  /* ---------- [0] 静态 ---------- */
  console.log('\n[0] 静态：v556 段与五组中性覆盖');
  const src = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const cssSrc = src('css/muse-views.css');
  const at556 = cssSrc.lastIndexOf('/* ===================== v556 · 灰白收口');
  const m556 = at556 >= 0 ? cssSrc.slice(at556) : '';
  ok('S1 v556 段存在', at556 >= 0 && m556.length > 200);
  const rule556 = m556.replace(/\/\*[\s\S]*?\*\//g, '');
  ok('S2 v556 段内不再出现 --ice / --ice-soft', !/--ice(-soft)?\b/.test(rule556));
  ok('S3 抽屉当前页归 --dw-sel（含悬停）',
    /\.drawer-item\[aria-current="page"\],\s*\.dw-topbar \.dw-ic\[aria-current="page"\]\s*\{[\s\S]*?background:\s*var\(--dw-sel\);/.test(rule556) &&
    /\.drawer-item\[aria-current="page"\]:hover,\s*\.dw-topbar \.dw-ic\[aria-current="page"\]:hover\s*\{[\s\S]*?background:\s*var\(--dw-sel\);/.test(rule556));
  ok('S4 暗号门聚焦底线 --edge-strong、预览框底 --card-2',
    /\.gate-in:focus\s*\{[\s\S]*?border-bottom-color:\s*var\(--edge-strong\);/.test(rule556) &&
    /\.bpic-prev\s*\{[\s\S]*?background:\s*var\(--card-2\);/.test(rule556));
  ok('S5 三处蓝点改 --text-3 墨灰、状态点灰晕',
    /\.gf-nowtag \.gf-nowdot,\s*\.wm-nowtag \.wm-nowdot\s*\{[\s\S]*?background:\s*var\(--text-3\);/.test(rule556) &&
    /\.cxcs-status i\s*\{[\s\S]*?background:\s*var\(--text-3\);[\s\S]*?box-shadow:\s*0 0 0 4px var\(--accent-soft\);/.test(rule556));
  ok('S6 占卜结果主按钮改纸白＋--shadow-1',
    /\.dv-page \.dv-stage \.dv-acts \.pbtn:not\(\.ghost\)\s*\{[\s\S]*?background:\s*var\(--paper\);[\s\S]*?box-shadow:\s*var\(--shadow-1\);/.test(rule556));
  const oldIce = cssSrc.indexOf('.drawer-item[aria-current="page"],\n.dw-topbar .dw-ic[aria-current="page"]{\n  background:var(--ice-soft);');
  ok('S7 旧冰蓝规则仍在前面（反向对照），v556 排在它之后覆盖',
    oldIce >= 0 && at556 > oldIce, oldIce + ' < ' + at556);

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
      st.id = 'xz-bluesweep-test-hide';
      st.textContent = '.hello,#boot,.boot{display:none!important}';
      document.head.appendChild(st);
      try { XZ.splash.hide(); } catch (e) {}
      document.querySelectorAll('.confirm,.night-ask,.toast-stack .toast').forEach(function(e){ try { e.remove(); } catch (x) {} });
      return 1;
    })()`);

    /* [1] 抽屉当前页：切 #/cards 再开抽屉 */
    await ev(`location.hash = '#/cards'; 1`);
    await sleep(500);
    await ev(`try { XZ.openDrawer(); } catch (e) {} 1`);
    await sleep(500);
    const cur = await ev(`(function(){
      var row = document.querySelector('.drawer-list .drawer-item[aria-current="page"]');
      if (!row) return { none: true, view: XZ.view, rows: document.querySelectorAll('.drawer-list .drawer-item').length };
      var c = getComputedStyle(row);
      return { none: false, k: row.getAttribute('data-k'), bg: c.backgroundColor, border: c.borderTopColor, shadow: c.boxShadow };
    })()`);
    ok('R1 抽屉当前页行存在（#/cards → data-k=cards）',
      !!cur && !cur.none && cur.k === 'cards', JSON.stringify(cur));
    ok('R2 当前页行底色是 --dw-sel 中性浅灰（#f4f4f5），不是冰蓝',
      !!cur && !cur.none && parseRGB(cur.bg) && Math.abs(parseRGB(cur.bg).r - 244) <= 1 &&
      Math.abs(parseRGB(cur.bg).b - 245) <= 1 && neutral(parseRGB(cur.bg)), cur && cur.bg);
    ok('R3 当前页行无蓝边/蓝环', !!cur && !cur.none && neutral(parseRGB(cur.border)) && neutralAny(cur.shadow),
      cur && (cur.border + ' / ' + String(cur.shadow).slice(0, 50)));
    await ev(`try { XZ.closeDrawer(); } catch (e) {} 1`);

    /* [2] 临时探针 DOM：gate / bpic / 圆点 / 状态点 / 占卜按钮 */
    await ev(`(function(){
      var old = document.getElementById('xz-bs-probe'); if (old) old.remove();
      var d = document.createElement('div');
      d.id = 'xz-bs-probe';
      d.style.cssText = 'position:fixed;left:-9999px;top:0;width:360px';
      d.innerHTML =
        '<div class="bpic-prev"></div>' +
        '<button class="gf-nowtag"><span class="gf-nowdot"></span></button>' +
        '<button class="wm-nowtag"><span class="wm-nowdot"></span></button>' +
        '<div class="cxcs-status"><i></i></div>' +
        '<div class="dv-page" data-dv-stage="result"><div class="dv-stage"><div class="dv-acts">' +
          '<button class="pbtn">记进聊天</button><button class="pbtn ghost">去聊天看</button>' +
        '</div></div></div>' +
        '<input class="gate-in" id="xz-bs-gate" value="123456">';
      document.body.appendChild(d);
      var g = d.querySelector('#xz-bs-gate');
      g.focus();
      return document.activeElement === g;
    })()`).then((focused) => ok('R4 探针门框拿到焦点', focused === true));
    await sleep(120);
    const pr = await ev(`(function(){
      var p = document.getElementById('xz-bs-probe');
      var bpic = getComputedStyle(p.querySelector('.bpic-prev'));
      var gate = getComputedStyle(p.querySelector('.gate-in'));
      var gd = getComputedStyle(p.querySelector('.gf-nowdot'));
      var wd = getComputedStyle(p.querySelector('.wm-nowdot'));
      var ci = getComputedStyle(p.querySelector('.cxcs-status i'));
      var btn = getComputedStyle(p.querySelector('.dv-acts .pbtn:not(.ghost)'));
      return {
        bpicBg: bpic.backgroundColor, bpicImg: bpic.backgroundImage,
        gateBottom: gate.borderBottomColor,
        gd: gd.backgroundColor, wd: wd.backgroundColor,
        ciBg: ci.backgroundColor, ciShadow: ci.boxShadow,
        btnBg: btn.backgroundColor, btnImg: btn.backgroundImage, btnShadow: btn.boxShadow
      };
    })()`);
    ok('R5 预览框底色改中性 --card-2、无冰色渐变',
      parseRGB(pr.bpicBg) && neutral(parseRGB(pr.bpicBg)) && pr.bpicImg === 'none',
      pr.bpicBg + ' / ' + String(pr.bpicImg).slice(0, 40));
    ok('R6 暗号门聚焦底线中性（--edge-strong），不是冰蓝',
      parseRGB(pr.gateBottom) && neutral(parseRGB(pr.gateBottom)) && parseRGB(pr.gateBottom).a > 0,
      pr.gateBottom);
    ok('R7 商场/外卖小圆点改墨灰中性',
      parseRGB(pr.gd) && neutral(parseRGB(pr.gd)) && parseRGB(pr.wd) && neutral(parseRGB(pr.wd)),
      pr.gd + ' / ' + pr.wd);
    ok('R8 卡内搜索状态点墨灰＋灰晕（无蓝）',
      parseRGB(pr.ciBg) && neutral(parseRGB(pr.ciBg)) && neutralAny(pr.ciShadow),
      pr.ciBg + ' / ' + String(pr.ciShadow).slice(0, 50));
    ok('R9 占卜结果主按钮纸白无渐变（与 ghost 仍靠影/底分）',
      pr.btnImg === 'none' && parseRGB(pr.btnBg) && neutral(parseRGB(pr.btnBg)) &&
      Math.abs(parseRGB(pr.btnBg).r - 255) <= 1 && neutralAny(pr.btnShadow),
      pr.btnBg + ' / ' + String(pr.btnImg).slice(0, 30));

    /* [3] 夜间：抽屉当前页底 --dw-sel 夜间值（白 16% 叠在深卡上）仍中性 */
    await ev(`(function(){
      document.documentElement.setAttribute('data-theme', 'night');
      location.hash = '#/cards';
      try { XZ.openDrawer(); } catch (e) {}
      return 1;
    })()`);
    await sleep(500);
    const night = await ev(`(function(){
      var row = document.querySelector('.drawer-list .drawer-item[aria-current="page"]');
      if (!row) return { none: true };
      var c = getComputedStyle(row);
      return { none: false, bg: c.backgroundColor, border: c.borderTopColor, shadow: c.boxShadow };
    })()`);
    ok('R10 夜间当前页底色中性（--dw-sel 夜的白色 alpha），无蓝',
      !!night && !night.none && parseRGB(night.bg) && neutral(parseRGB(night.bg)) && parseRGB(night.bg).a > 0,
      JSON.stringify(night));
    ok('R11 夜间当前页仍无蓝边/蓝环',
      !!night && !night.none && neutral(parseRGB(night.border)) && neutralAny(night.shadow),
      night && (night.border + ' / ' + String(night.shadow).slice(0, 50)));

    ok('R12 零运行时异常', errors.length === 0, errors.join(' | '));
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
