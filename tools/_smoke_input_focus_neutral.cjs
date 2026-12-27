/* ===========================================================
   _smoke_input_focus_neutral.cjs — 点输入框不再冒黑框，聚焦描边走灰白
   跑法：node tools/_smoke_input_focus_neutral.cjs（自起静态服务 + 无头 Chrome）
         加 XZ_SERVE=dist 量 dist（静态断言仍读源码）

   用户口径（2026-12-27）：
     「为什么很多页面点击输入栏之后，外面的框会变成黑色，变得很丑啊，
      以我现在的灰白UI不符。」
   病根：muse.css 的 .input:focus{border-color:var(--text)}（近黑）＋
         .filepick:focus-within、.cd-q:focus 同一条墨黑描边；.input 全站 237 处。
   修：灰白口径的 --edge-strong ＋ 极淡 --accent-soft 光晕（CSS v550）。
   覆盖：
     0. 静态：v550 段存在、三类控件聚焦归 --edge-strong、rp-input 底线同口径、
        muse-views.css 加载在 muse.css 之后、旧黑描边已被后段覆盖
     1. 运行期（真实鼠标点击）：回复设置里点数字输入框 → :focus 生效、描边是
        --edge-strong（不是 --text 近黑）、外圈是 3px --accent-soft 光晕、
        未聚焦的邻框描边保持 --edge-hair
     2. 夜间主题：同一框聚焦后描边仍是 --edge-strong（亮一档的低对比描边），
        不是 --text
     3. rp-input 书写线：聚焦底线变 --edge-strong，不再是 --text-2 深灰
     4. 零运行时异常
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
const PROFILE = path.join(os.tmpdir(), 'xz-input-focus-' + Date.now());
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

(async () => {
  console.log('=== 输入框聚焦灰白描边（' + (process.env.XZ_SERVE === 'dist' ? 'dist' : '源码') + '） ===');

  /* ---------- [0] 静态 ---------- */
  console.log('\n[0] 静态：v550 段与灰白聚焦口径');
  const src = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const cssSrc = src('css/muse-views.css');
  const baseCss = src('css/muse.css');
  const htmlSrc = src('index.html');
  const m550 = cssSrc.slice(cssSrc.lastIndexOf('/* ===================== v550 · 点输入框不再冒黑框'));
  ok('S1 v550 段存在', /v550 · 点输入框不再冒黑框/.test(cssSrc) && m550.length > 100);
  ok('S2 三类输入控件聚焦描边归 --edge-strong ＋ 3px --accent-soft 光晕',
    /\.input:focus,\s*\.filepick:focus-within,\s*\.cd-q:focus\{[\s\S]{0,120}border-color:var\(--edge-strong\);[\s\S]{0,120}box-shadow:0 0 0 3px var\(--accent-soft\)/.test(m550));
  ok('S3 rp-input 聚焦底线归 --edge-strong（不再 --text-2 深灰）',
    /\.rp-input:focus\{border-bottom-color:var\(--edge-strong\)\}/.test(m550));
  const m550Rule = m550.replace(/\/\*[\s\S]*?\*\//g, '');
  ok('S4 v550 段内不再出现 border-color:var(--text) 的旧黑描边',
    !/border-color:\s*var\(--text\)/.test(m550Rule));
  const linkMuse = htmlSrc.search(/<link[^>]+href="css\/muse\.css/);
  const linkViews = htmlSrc.search(/<link[^>]+href="css\/muse-views\.css/);
  ok('S5 旧病根仍在 muse.css（反向对照），muse-views.css 后加载覆盖',
    /\.input:focus\{border-color:var\(--text\)\}/.test(baseCss) &&
    linkMuse >= 0 && linkViews > linkMuse, linkMuse + ' < ' + linkViews);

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
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });

    /* 起页面 → 关掉开屏/公告 → 去回复设置 */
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
      st.id = 'xz-focus-test-hide';
      st.textContent = '.hello,#boot,.boot{display:none!important}';
      document.head.appendChild(st);
      try { XZ.splash.hide(); } catch (e) {}
      location.hash = '#/ta';
      return 1;
    })()`);
    for (let i = 0; i < 80; i++) {
      if (await ev(`!!document.querySelector('.ta-k')`)) break;
      await sleep(150);
    }
    await sleep(350);
    ok('R0 回复设置页就位（.ta-k 行出现）', await ev(`!!document.querySelector('.ta-k')`));

    /* 展开第一组「回话节奏」，露出数字输入框 */
    await ev(`(function(){
      var ks = document.querySelectorAll('.ta-k');
      for (var i = 0; i < ks.length; i++) {
        if ((ks[i].textContent || '').indexOf('回话节奏') >= 0) { ks[i].click(); return 1; }
      }
      return 0;
    })()`);
    await sleep(500);

    /* 用探针元素把当前主题的 --edge-strong / --accent-soft / --text 读成计算值 */
    const tokenProbe = await ev(`(function(){
      var wrap = document.createElement('div');
      wrap.style.cssText = 'position:fixed;left:-999px;top:0;width:10px;height:10px';
      var a = document.createElement('div'), b = document.createElement('div'), c = document.createElement('div');
      a.style.cssText = 'border:1px solid var(--edge-strong)';
      b.style.cssText = 'box-shadow:0 0 0 3px var(--accent-soft)';
      c.style.cssText = 'border:1px solid var(--text)';
      wrap.appendChild(a); wrap.appendChild(b); wrap.appendChild(c);
      document.body.appendChild(wrap);
      var out = {
        edge: getComputedStyle(a).borderTopColor,
        soft: getComputedStyle(b).boxShadow,
        ink: getComputedStyle(c).borderTopColor
      };
      wrap.remove();
      return out;
    })()`);
    ok('R0b 主题令牌可读（--edge-strong 与 --text 不是同一色）',
      tokenProbe && tokenProbe.edge && tokenProbe.ink && tokenProbe.edge !== tokenProbe.ink,
      JSON.stringify(tokenProbe));

    const geo = await ev(`(function(){
      var el = document.querySelector('#stMin');
      if (!el) return null;
      var r = el.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2),
        w: r.width, h: r.height };
    })()`);
    ok('R1 数字输入框可见可点', !!(geo && geo.w > 20 && geo.h > 20), JSON.stringify(geo));

    const station = await ev(`(function(){
      var el = document.querySelector('#stMin');
      var other = document.querySelector('#stMax');
      return { otherBorder: other ? getComputedStyle(other).borderTopColor : '' };
    })()`);

    /* 真实鼠标点一下输入框（触发真正的 :focus / :focus-visible） */
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: geo.x, y: geo.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: geo.x, y: geo.y, button: 'left', clickCount: 1 });
    await sleep(400);

    const focusInfo = await ev(`(function(){
      var el = document.querySelector('#stMin');
      var cs = getComputedStyle(el);
      var other = document.querySelector('#stMax');
      return {
        active: document.activeElement && document.activeElement.id,
        focus: el.matches(':focus'),
        border: cs.borderTopColor,
        shadow: cs.boxShadow,
        otherBorder: other ? getComputedStyle(other).borderTopColor : ''
      };
    })()`);
    ok('R2 真实点击后输入框拿到焦点', focusInfo && focusInfo.active === 'stMin' && focusInfo.focus === true, JSON.stringify(focusInfo));
    ok('R3 聚焦描边是 --edge-strong（不是 --text 近黑）',
      focusInfo && focusInfo.border === tokenProbe.edge && focusInfo.border !== tokenProbe.ink,
      focusInfo && (focusInfo.border + ' vs ink ' + tokenProbe.ink));
    ok('R4 外圈是 3px --accent-soft 光晕（与占卜/提问聚焦同款）',
      focusInfo && focusInfo.shadow === tokenProbe.soft && /3px/.test(focusInfo.shadow),
      focusInfo && focusInfo.shadow);
    ok('R5 未聚焦的邻框保持原发丝描边（不动非聚焦态）',
      focusInfo && focusInfo.otherBorder === station.otherBorder && focusInfo.otherBorder !== tokenProbe.edge,
      focusInfo && focusInfo.otherBorder);

    /* ---------- [2] 夜间主题同口径 ---------- */
    await ev(`(function(){ document.documentElement.setAttribute('data-theme', 'night'); return 1; })()`);
    await sleep(350);
    const nightTok = await ev(`(function(){
      var wrap = document.createElement('div');
      wrap.style.cssText = 'position:fixed;left:-999px;top:0;width:10px;height:10px';
      var a = document.createElement('div'), c = document.createElement('div');
      a.style.cssText = 'border:1px solid var(--edge-strong)';
      c.style.cssText = 'border:1px solid var(--text)';
      wrap.appendChild(a); wrap.appendChild(c); document.body.appendChild(wrap);
      var out = { edge: getComputedStyle(a).borderTopColor, ink: getComputedStyle(c).borderTopColor };
      wrap.remove(); return out;
    })()`);
    const g2 = await ev(`(function(){
      var el = document.querySelector('#stMin'); var r = el.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    })()`);
    await ev(`(function(){ var el=document.querySelector('#stMin'); el.blur(); return 1; })()`);
    await sleep(120);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: g2.x, y: g2.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: g2.x, y: g2.y, button: 'left', clickCount: 1 });
    await sleep(350);
    const nightFocus = await ev(`(function(){
      var el = document.querySelector('#stMin'); var cs = getComputedStyle(el);
      return { focus: el.matches(':focus'), border: cs.borderTopColor, shadow: cs.boxShadow };
    })()`);
    ok('R6 夜间主题聚焦描边仍是 --edge-strong（不是 --text）',
      nightFocus && nightFocus.focus && nightFocus.border === nightTok.edge && nightFocus.border !== nightTok.ink,
      JSON.stringify(nightFocus) + ' tok=' + JSON.stringify(nightTok));
    ok('R7 夜间主题光晕仍在', nightFocus && /3px/.test(nightFocus.shadow || ''), nightFocus && nightFocus.shadow);

    /* ---------- [3] rp-input 书写线聚焦底线 ---------- */
    await ev(`(function(){
      document.documentElement.removeAttribute('data-theme');
      var box = document.createElement('div');
      box.id = 'xz-focus-test-rp';
      box.style.cssText = 'position:fixed;left:20px;top:80px;width:300px;z-index:99999;background:#fff';
      box.innerHTML = '<input id="xzRpProbe" class="rp-input" style="height:40px" value="probe">';
      document.body.appendChild(box);
      var wrap = document.createElement('div');
      wrap.style.cssText = 'position:fixed;left:-999px;top:0;width:10px;height:10px';
      var a = document.createElement('div');
      a.style.cssText = 'border:1px solid var(--edge-strong)';
      wrap.appendChild(a); document.body.appendChild(wrap);
      window.__xzRpEdge = getComputedStyle(a).borderTopColor;
      wrap.remove();
      return 1;
    })()`);
    await sleep(300);
    const rpGeo = await ev(`(function(){
      var el = document.querySelector('#xzRpProbe'); var r = el.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    })()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rpGeo.x, y: rpGeo.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rpGeo.x, y: rpGeo.y, button: 'left', clickCount: 1 });
    await sleep(300);
    const rpInfo = await ev(`(function(){
      var el = document.querySelector('#xzRpProbe'); var cs = getComputedStyle(el);
      return { active: document.activeElement && document.activeElement.id, focus: el.matches(':focus'),
        bottom: cs.borderBottomColor, edge: window.__xzRpEdge };
    })()`);
    ok('R8 rp-input 聚焦后底线归 --edge-strong（不再 --text-2 深灰）',
      rpInfo && rpInfo.active === 'xzRpProbe' && rpInfo.focus && rpInfo.bottom === rpInfo.edge,
      JSON.stringify(rpInfo));

    ok('R9 全程零运行时异常', errors.length === 0, errors.join(' | '));
    await ev(`(function(){ var b=document.getElementById('xz-focus-test-rp'); if(b) b.remove(); return 1; })()`);
  } catch (e) {
    fail++;
    console.log('  FAIL  harness: ' + (e && (e.stack || e.message || e)));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { web.server.close(); } catch (e) {}
  }
  console.log('\n=== 结果：' + pass + ' / ' + (pass + fail) + (fail ? '  （FAIL ' + fail + '）' : '  · 全过') + ' ===');
  process.exit(fail ? 1 : 0);
})();
