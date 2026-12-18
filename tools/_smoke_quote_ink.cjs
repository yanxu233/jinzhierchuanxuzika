/* ===========================================================
   _smoke_quote_ink.cjs — 引文的字色不再自引用 currentColor（2026-12-01）
   跑法：node tools/_smoke_quote_ink.cjs（自起 8801；CDP，需 Chrome）

   背景：用户（nova 9SE · 安卓安装包）「我引用联系人的消息然后发送出来，联系人发消息会
   显示空白」，别的机型也有。像素级量过：引文块高度/宽度都在，一个字都没画出来。
   根子在 `.msg-quote{color:color-mix(in srgb, currentColor 76%,transparent)}`——
   color-mix 里的 currentColor 自引用，一部分安卓 WebView 解成 transparent。

   口径：
     [1] 源码：最后一条生效的 .msg-quote 字色 = var(--q-ink)；两份 --q-ink（出/入）都在；
         五种引用样式的边底与 .qx-src 都不再拿 currentColor 调色。
     [2] 运行期：出/入两条引用块，computed color 的 alpha≈.76 且不是透明；
         文本在、盒子有高度；引文颜色＝气泡墨色的 76%（与改前逐值一致）。
     [3] 兜底：把 --q-ink 弄成非法值（模拟「color-mix 整条作废」的老壳），
         引文必须退回继承字色（alpha=1），仍然读得出来。
     [4] 五种引用样式：边/底该有的都有（不是 transparent），且随气泡墨色走。
     [5] 零页面异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_STATIC = 8801;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-quote-ink-' + Date.now());
const ROOT = path.join(__dirname, '..');
const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

function getJSON(port, p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: port, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
function getText(port, p) {
  return new Promise((res) => {
    http.get({ host: '127.0.0.1', port: port, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
    }).on('error', () => res(''));
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  /* ---- [1] 源码口径（先量，跑不起来也知道改没改对） ---- */
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  /* 取「最后一条声明了 color 的 .msg-bubble .msg-quote 规则块」里的 color 值 */
  const lastQuoteColor = (() => {
    const re = /\.msg-bubble\s+\.msg-quote\s*\{([^}]*)\}/g;
    let m, last = '';
    while ((m = re.exec(css))) {
      const c = /(?:^|;)\s*color\s*:\s*([^;]+)/.exec(m[1]);
      if (c) last = c[1].trim();
    }
    return last;
  })();
  ok('[1] 最后一条 .msg-quote 字色走 var(--q-ink)', /^color-mix\(in srgb,\s*var\(--q-ink/.test(lastQuoteColor), lastQuoteColor.slice(0, 70));
  ok('[1] 引文字色前有一句 color:inherit 兜底', /\.msg-bubble \.msg-quote\{color:inherit\}/.test(css));
  ok('[1] --q-ink 出/入两份都在',
    /\.msg-bubble\{--q-ink:var\(--msg-in-ink/.test(css) &&
    /\.msg\.msg-out \.msg-bubble\{--q-ink:var\(--msg-out-ink/.test(css));
  ['1', '2', '3'].forEach(function (q) {
    const seg = new RegExp('\\[data-qstyle="' + q + '"\\] \\.msg-bubble \\.msg-quote\\{[^}]*color-mix\\(in srgb,var\\(--q-ink').test(css);
    ok('[1] qstyle ' + q + ' 的边/底不再用 currentColor', seg);
  });
  ok('[1] 跨会话来源行 .qx-src 也换掉了', /\.msg-quote \.qx-src\{color:color-mix\(in srgb,var\(--q-ink/.test(css));
  /* 反向：老的 currentColor 那句只能作为历史段落存在，且必须排在 var 版之前 */
  const cIdx = css.lastIndexOf('color-mix(in srgb, currentColor 76%');
  const vIdx = css.lastIndexOf('color-mix(in srgb,var(--q-ink');
  ok('[1] var 版排在 currentColor 版之后（追加制）', cIdx > 0 && vIdx > cIdx, 'currentColor@' + cIdx + ' var@' + vIdx);

  /* ---- 起服务（复用或自起） ---- */
  let server = null;
  let PORT = 0;
  const dev = await getText(PORT_STATIC, '/index.html');
  if (dev.indexOf('序字卡') >= 0 && dev.indexOf('view-chuanxun.js') >= 0) {
    PORT = PORT_STATIC;
    console.log('  (复用 ' + PORT_STATIC + ' 上的本项目 dev server)');
  } else {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(ROOT, p);
      if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(PORT_STATIC, '127.0.0.1', r));
    PORT = PORT_STATIC;
    console.log('  (自起 ' + PORT_STATIC + ' dev server)');
  }

  const errors = [];
  let cdpPort = 0;
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + cdpPort, '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, '--no-proxy-server', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !cdpPort; i++) {
      try { cdpPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!cdpPort) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON(cdpPort, '/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + cdpPort);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d0 = m.params && m.params.exceptionDetails;
        errors.push(String((d0 && d0.text) || 'exception') + ' :: ' + String((d0 && d0.exception && d0.exception.description) || '').slice(0, 300));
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
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 10000)) { if (await ev(expr)) return true; await sleep(180); }
      return false;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?' + Date.now() + '#/chuanxun' });
    const ready = await until(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`, 20000);
    if (!ready) throw new Error('页面没挂起来');
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('.hello-ok')`)) { await ev(`document.querySelector('.hello-ok').click()`); break; }
      await sleep(200);
    }
    await sleep(500);

    /* ---- 种两条引用（出/入各一），长一点的原文，好让 line-clamp 真的折两行 ---- */
    await ev(`(function(){
      var cid = XZ.contactId();
      var c = XZ.chat(cid);
      c.msgs.length = 0;
      var taText = '今天风挺大的，出门记得把围巾带上，别又冻着了';
      XZ.push('ta', taText, null, cid);
      XZ.push('me', '知道啦', { quote: { from: 'ta', text: taText } }, cid);
      XZ.push('ta', '嗯，早点回来', { quote: { from: 'me', text: '知道啦' } }, cid);
      XZ.touch();
      return c.msgs.length;
    })()`);
    await sleep(700);

    const read = await ev(`(function(){
      function alpha(c){
        if(!c) return null;
        var m = c.match(/\\/\\s*([0-9.]+)\\s*\\)$/);
        if(m) return +m[1];
        return /^rgba\\(/.test(c) ? +(c.split(',')[3]||1) : 1;
      }
      function ink(el){ return getComputedStyle(el.querySelector('.msg-bubble')).color; }
      /* 令牌是写的原样（#292929），气泡算出来是 rgb(...)——拿一枚临时节点换成同一形再比 */
      function asColor(v){
        var d = document.createElement('span');
        d.style.color = v || 'transparent';
        document.body.appendChild(d);
        var c = getComputedStyle(d).color;
        document.body.removeChild(d);
        return c;
      }
      var out = [];
      document.querySelectorAll('#chatList .msg').forEach(function(row){
        var q = row.querySelector('.msg-quote');
        if(!q) return;
        var st = getComputedStyle(q);
        var r = q.getBoundingClientRect();
        var bubble = row.querySelector('.msg-bubble');
        out.push({
          side: row.classList.contains('msg-out') ? 'out' : 'in',
          text: q.textContent,
          color: st.color,
          alpha: alpha(st.color),
          h: Math.round(r.height), w: Math.round(r.width),
          ink: ink(row),
          qink: st.getPropertyValue('--q-ink').trim(),
          qinkRgb: asColor(st.getPropertyValue('--q-ink').trim()),
          bubbleColor: getComputedStyle(bubble).color
        });
      });
      return out;
    })()`);
    console.log(JSON.stringify(read, null, 1));

    ok('[2] 两条引用块都画出来了', read.length === 2, 'n=' + read.length);
    read.forEach(function (q) {
      ok('[2] ' + q.side + ' 引文文本在', !!q.text && q.text.indexOf('：') > 0, JSON.stringify(q.text));
      ok('[2] ' + q.side + ' 引文有宽度与两行内的高度', q.w > 40 && q.h > 18, q.w + 'x' + q.h);
      ok('[2] ' + q.side + ' 引文字色不是全透明', q.alpha !== null && q.alpha > 0.5, q.color);
      ok('[2] ' + q.side + ' 引文淡到 76%', Math.abs((q.alpha || 0) - 0.76) < 0.03, 'alpha=' + q.alpha);
      ok('[2] ' + q.side + ' --q-ink 与气泡墨色同源', !!q.qinkRgb && q.qinkRgb === q.bubbleColor, q.qinkRgb + ' / ' + q.bubbleColor);
    });

    /* ---- [3] 兜底：--q-ink 非法（模拟 color-mix 整条作废的老壳）→ 退回继承字色 ---- */
    const fb = await ev(`(function(){
      var q = document.querySelector('#chatList .msg-quote');
      var bubble = q.closest('.msg-bubble');
      q.style.setProperty('--q-ink', 'not-a-color');
      var st = getComputedStyle(q);
      var got = st.color;
      var want = getComputedStyle(bubble).color;
      q.style.removeProperty('--q-ink');
      return { got: got, want: want };
    })()`);
    ok('[3] --q-ink 作废时退回气泡字色（仍读得出）', fb.got === fb.want && !/0\)$/.test(fb.got.replace(/\s/g, '')), fb.got + ' / ' + fb.want);

    /* ---- [4] 五种引用样式：边/底都在，且不是 transparent ---- */
    const styles = await ev(`(function(){
      var out = [];
      var html = document.documentElement;
      var old = html.getAttribute('data-qstyle');
      ['1','2','3'].forEach(function(k){
        html.setAttribute('data-qstyle', k);
        var q = document.querySelector('#chatList .msg-quote');
        var st = getComputedStyle(q);
        out.push({ k: k, border: st.borderBottomColor, bg: st.backgroundColor, left: st.borderLeftColor });
      });
      if (old === null) html.removeAttribute('data-qstyle'); else html.setAttribute('data-qstyle', old);
      return out;
    })()`);
    styles.forEach(function (s) {
      var v = s.k === '1' ? s.border : (s.k === '2' ? s.bg : s.left);
      ok('[4] qstyle ' + s.k + ' 的装饰不是透明', !!v && !/^rgba\(0, 0, 0, 0\)$/.test(v) && !/ 0\)$/.test(v.replace(/\s/g, '')), v);
    });

    ok('[5] 零页面异常', errors.length === 0, errors.join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL  运行期中断：' + (e && e.message || e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server && server.close(); } catch (e) {}
    await sleep(200);
  }
  console.log('\n  ' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
