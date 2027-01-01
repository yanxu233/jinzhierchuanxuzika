/* ===========================================================
   _smoke_bub_glass_edge.cjs — 荣耀 200 Pro · Edge 磨砂气泡与后台通知诊断
   （2027-01-01 用户反馈：预览磨砂正常、聊天页变全透明；站内测试弹窗正常、
     切后台没有消息弹窗）

   跑法：node tools/_smoke_bub_glass_edge.cjs（自起静态服务＋自起 Chrome）
   带反向对照：
     A 静态：流畅模式 v470 对自定义气泡 CSS 让路；无自定义时仍照旧摘玻璃。
     B 运行期：聊天页 .msg-bubble 的 backdrop-filter / box-shadow 真生效；
       关掉自定义 CSS 后同一枚气泡被流畅模式摘干净（反向）。
     C 运行期：键盘收起重合成只补视口内气泡、只在自定义 CSS 开着时跑（反向）。
     D 运行期：消息提醒网页端给出「前台横幅 ≠ 后台通知」指引与失败自检行。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-bubglass-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 412, VH = 860;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let PORT = 0, WEB = 0, pass = 0, fail = 0;
let srv = null, chrome = null;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];
  const WINTER = fs.readFileSync(path.join(ROOT, 'css/winter.css'), 'utf8');
  const APP = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const VP = fs.readFileSync(path.join(ROOT, 'js/viewport.js'), 'utf8');
  const v470 = WINTER.slice(WINTER.indexOf('v470 · 流畅模式'));
  const v571 = WINTER.slice(WINTER.indexOf('v571 · 键盘收起后的磨砂重合成'));

  console.log('— A 静态口径 —');
  ok('A1 v470 无自定义 CSS 时仍对 .view.cx * 摘 backdrop-filter',
    /html\[data-flow="on"\]:not\(\[data-user-css="1"\]\):not\(\[data-bub-css="1"\]\) body\[data-view="chuanxun"\] \.view\.cx \*,\s*\n/.test(v470));
  ok('A2 自定义 CSS 开着时 wildcard 排除 .msg-bubble（磨砂与投影不被 !important 抹掉）',
    /html\[data-flow="on"\]\[data-user-css="1"\] body\[data-view="chuanxun"\] \.view\.cx \*:not\(\.msg-bubble\)/.test(v470) &&
    /html\[data-flow="on"\]\[data-bub-css="1"\] body\[data-view="chuanxun"\] \.view\.cx \*:not\(\.msg-bubble\)/.test(v470) &&
    /html\[data-flow="on"\]:not\(\[data-user-css="1"\]\):not\(\[data-bub-css="1"\]\) body\[data-view="chuanxun"\] \.view\.cx \.msg-bubble\{\s*box-shadow:none !important/.test(v470));
  ok('A3 v571 键盘收起重合成只加极轻透明度，不动 body',
    /\.view\.cx \.msg-bubble\.xz-bf-recomp\{\s*opacity:\.999;\s*\}/.test(v571) &&
    !/body\.style\.opacity/.test(v571));
  ok('A4 viewport.js 有重合成入口并只在键盘收起时调',
    /if \(was > 0 && px <= 0\) recompGlass\(\)/.test(VP) &&
    /recompGlass: recompGlass/.test(VP));
  ok('A5 网页版通知卡写明前台横幅 ≠ 后台通知，并有后台失败自检行',
    /站内「通知测试」弹的只是前台横幅/.test(APP) && /id="stBgDiag"/.test(APP) && /XZ\.notifySuppress/.test(APP));

  const MIME = { '.html':'text/html; charset=utf-8', '.js':'application/javascript; charset=utf-8',
    '.css':'text/css; charset=utf-8', '.json':'application/json', '.svg':'image/svg+xml',
    '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.mp3':'audio/mpeg' };
  const staticSrv = http.createServer((req, res) => {
    let rel = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
    if (rel === '/') rel = '/index.html';
    const file = path.join(SERVE, rel.replace(/^\/+/, ''));
    if (!file.startsWith(SERVE)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404).end('not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control':'no-store' });
      res.end(data);
    });
  });
  await new Promise((res) => staticSrv.listen(0, '127.0.0.1', () => { WEB = staticSrv.address().port; res(); }));
  srv = { kill: () => staticSrv.close() };
  const BASE = 'http://127.0.0.1:' + WEB + '/index.html';

  chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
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
    const page = (list || []).find(t => t.type === 'page' && /about:blank|index\.html/.test(t.url));
    if (!page) throw new Error('找不到页面目标 port=' + PORT);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP error: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_to=' + navToken + '#/home' });
      for (let i = 0; i < 100; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`);
        if (ready) { await sleep(220); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    /* 灌几条真消息进 #chatList，让样式判据落在真实气泡上 */
    await ev(`(() => {
      var cid = XZ.contactId();
      XZ.push('ta','磨砂测试一',null,cid);
      XZ.push('me','磨砂测试二',null,cid);
      XZ.push('ta','磨砂测试三',null,cid);
      XZ.touch();
      return true;
    })()`);
    for (let i = 0; i < 40; i++) {
      if (await ev(`document.querySelectorAll('.view.cx .msg-bubble').length >= 3`)) break;
      await sleep(100);
    }

    console.log('— B 运行期：自定义磨砂气泡 vs 流畅模式 —');
    const b0 = await ev(`(() => {
      XZ.flowSet(true);
      var c = XZ.CustomLook.cfg();
      c.on = true;
      c.css = '.msg-bubble{background:rgba(255,255,255,.18);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:inset 0 0 0 1px rgba(255,255,255,.5)}';
      XZ.CustomLook.apply();
      var b = document.querySelector('.view.cx .msg-bubble');
      var cs = getComputedStyle(b);
      return {
        flow: document.documentElement.getAttribute('data-flow'),
        glass: document.documentElement.getAttribute('data-glass'),
        userCss: document.documentElement.getAttribute('data-user-css'),
        bf: cs.backdropFilter || cs.webkitBackdropFilter,
        shadow: cs.boxShadow,
        bg: cs.backgroundColor,
        preview: !!document.querySelector('#xzCustomCSS')
      };
    })()`);
    ok('B1 玻璃＋流畅模式都开＋自定义磨砂 CSS：聊天页气泡真吃用户自己的 blur / 投影 / 半透底',
      b0 && b0.flow === 'on' && b0.glass === '1' && b0.userCss === '1' &&
      /blur\(14px\)/.test(b0.bf || '') && b0.shadow !== 'none' &&
      /rgba\(255, 255, 255, 0\.18\)/.test(b0.bg || ''), JSON.stringify(b0));

    const b1 = await ev(`(() => {
      /* 同一页非气泡玻璃件仍被流畅模式摘糊（自定义让路不扩散到整页） */
      var el = document.querySelector('.view.cx .cx-nav') || document.querySelector('.view.cx .cx-fab');
      var bf = el ? (getComputedStyle(el).backdropFilter || getComputedStyle(el).webkitBackdropFilter) : 'no-el';
      return { found: !!el, bf: bf };
    })()`);
    ok('B2 流畅模式对聊天页其它玻璃件仍然生效（自定义豁免不泛化）',
      b1 && b1.found && b1.bf === 'none', JSON.stringify(b1));

    const b2 = await ev(`(() => {
      /* 反向对照：关掉自定义 CSS 后，同一枚气泡被 v470 摘回 none */
      var c = XZ.CustomLook.cfg(); c.on = false; XZ.CustomLook.apply();
      var b = document.querySelector('.view.cx .msg-bubble');
      var cs = getComputedStyle(b);
      return {
        userCss: document.documentElement.getAttribute('data-user-css'),
        bf: cs.backdropFilter || cs.webkitBackdropFilter,
        shadow: cs.boxShadow
      };
    })()`);
    ok('B3 反向对照：关掉自定义 CSS，v470 照旧把气泡 blur / 投影摘掉',
      b2 && !b2.userCss && b2.bf === 'none' && b2.shadow === 'none', JSON.stringify(b2));

    console.log('— C 运行期：键盘收起后的磨砂重合成 —');
    const c1 = await ev(`(() => {
      var c = XZ.CustomLook.cfg(); c.on = true; XZ.CustomLook.apply();
      var n = XZ.viewport.recompGlass();
      var hit = document.querySelectorAll('.view.cx .msg-bubble.xz-bf-recomp');
      var op = hit.length ? getComputedStyle(hit[0]).opacity : '';
      return { n: n, hit: hit.length, op: op };
    })()`);
    ok('C1 自定义 CSS 开着：键盘收起只补视口内气泡 0.999 重合成',
      c1 && c1.n > 0 && c1.hit === c1.n && c1.op === '0.999', JSON.stringify(c1));

    await sleep(190);   /* 等上一拍 140ms 的重合成自行退场 */
    const c2 = await ev(`(() => {
      var c = XZ.CustomLook.cfg(); c.on = false; XZ.CustomLook.apply();
      var n = XZ.viewport.recompGlass();
      var left = document.querySelectorAll('.view.cx .msg-bubble.xz-bf-recomp').length;
      return { n: n, left: left };
    })()`);
    ok('C2 反向对照：未开自定义 CSS 时重合成空转，不给气泡挂类',
      c2 && c2.n === 0 && c2.left === 0, JSON.stringify(c2));

    console.log('— D 运行期：网页端后台通知诊断 —');
    const d0 = await ev(`(() => {
      XZ.openNotifySettings();
      return new Promise(function (res) {
        setTimeout(function () {
          var bd = document.querySelector('.sheet-bd');
          var g = bd && bd.querySelector('#stBgGuideTx');
          var diag = bd && bd.querySelector('#stBgDiag');
          res({ guide: g ? g.textContent : '', diag: !!diag, hidden: diag ? diag.hidden : null });
        }, 150);
      });
    })()`);
    ok('D0 消息提醒面板有后台诊断行（反向：无失败时隐藏）',
      d0 && d0.diag && d0.hidden === true, JSON.stringify(d0));

    const d1 = await ev(`(() => {
      /* 模拟后台发送失败的记录，诊断行应显示具体原因 */
      XZ.notifySuppress('系统通知发送失败', '已尝试 SW / 页面通道');
      document.dispatchEvent(new Event('visibilitychange'));
      return new Promise(function (res) {
        setTimeout(function () {
          var diag = document.querySelector('.sheet-bd #stBgDiag');
          res({ hidden: diag ? diag.hidden : null, tx: diag ? diag.textContent : '' });
        }, 150);
      });
    })()`);
    ok('D1 最近一次后台发送失败时显出原因',
      d1 && d1.hidden === false && /系统通知发送失败/.test(d1.tx || ''), JSON.stringify(d1));

    ok('Z 无 JS 运行时报错', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL  量具异常 :: ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { if (chrome) chrome.kill(); } catch (e) {}
    try { if (srv) srv.kill(); } catch (e) {}
  }
  console.log('\n=== ' + pass + ' pass / ' + fail + ' fail ===');
  process.exitCode = fail ? 1 : 0;
})();
