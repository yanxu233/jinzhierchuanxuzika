/* ===========================================================
   _smoke_stk_bubble.cjs — 表情包/图文气泡回到气泡色 · 图文正文跟气泡字号（2026-12-02）
   跑法：node tools/_smoke_stk_bubble.cjs（自起 8803；CDP，需 Chrome）

   背景：用户（荣耀 GT90，APK 与网页同现）——
     ① 「聊天时对方的表情包不会带气泡颜色，连带着文字和表情包一起发也不会出现气泡颜色」；
     ② 「我方发文字带表情包时文字会自动放大」。
   先量（_scratch/probe_sticker_bg.cjs，430×900 真 CDP）：
     · .msg-bubble.pic 底色写死 --paper（白纸），不吃 --msg-in-bg；
     · .msg-bubble.stk 撞上面板按钮 .stk（--card-2 底 / 1px 边 / 7px 4px 内距 / nowrap 省略号）；
     · .pic-txt 写死 14px，用户把 --chat-f 调小后正文反而更大。

   口径：
     [1] 源码：v283 段四条都在（pic 吃 --msg-in-bg、出向另写一条更高权重、
         stk 撤回气泡底/角/内距/折行、pic-txt 吃 --chat-f）。
     [2] 运行期：自定义蓝气泡 + --chat-f:12px 后——
         入向纯表情包 / 入向图文 / 文字表情气泡的底色 == 入向文字气泡（逐值同）；
         出向图文底色 == 出向文字气泡；
         图文正文 computed font-size == 12px == 气泡正文；
         文字表情气泡没有面板那套边/内距/省略号，圆角跟气泡走；
         纯照片气泡仍留白纸底（反向对照，别把大照片四周涂成气泡色）。
     [3] 面板里的 .stk 按钮不受牵连（仍是 10px 圆角、有边、--card-2 底）。
     [4] 零页面异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_STATIC = 8803;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-stk-bubble-' + Date.now());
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

  /* ---- [1] 源码口径 ---- */
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const v283 = css.slice(css.indexOf('v283 · 表情包/图文气泡回到气泡色'));
  ok('[1] v283 段在', v283.length > 0);
  ok('[1] 图片/表情包气泡吃 --msg-in-bg（不再写 --paper）',
    /\.msg-bubble\.pic:not\(\.photo\),\s*\.msg-bubble\.pic\.with-txt\{\s*background:color-mix\(in srgb,var\(--msg-in-bg/.test(v283));
  ok('[1] 出向另有更高权重的一条（.msg.msg-out …）',
    /\.msg\.msg-out \.msg-bubble\.pic:not\(\.photo\),\s*\.msg\.msg-out \.msg-bubble\.pic\.with-txt\{/.test(v283));
  ok('[1] 文字表情气泡恢复气泡底/内距/折行（border:0 / white-space:pre-wrap）',
    /\.msg-bubble\.stk\{[^}]*border:0[^}]*padding:var\(--chat-bubble-pad[^}]*white-space:pre-wrap/.test(v283));
  ok('[1] 图文正文跟 --chat-f（不再写死 14px）',
    /\.msg-bubble\.pic\.with-txt \.pic-txt\{[^}]*font-size:calc\(var\(--chat-f/.test(v283));
  ok('[1] 霜玻璃档也对齐透明度（snow 段两条）',
    /html\[data-skin="snow"\] \.msg-bubble\.pic:not\(\.photo\)/.test(v283) &&
    /html\[data-skin="snow"\] \.msg\.msg-out \.msg-bubble\.pic:not\(\.photo\)/.test(v283));
  /* 反向：.pic 的老 --paper 那句仍在（纯照片档还要它） */
  ok('[1] .msg-bubble.pic 的基础 --paper 底没被删掉（照片档仍留白纸框）',
    /\.msg-bubble\.pic\{padding:5px;background:var\(--paper\)/.test(css));

  /* ---- 起服务 ---- */
  let server = null;
  const dev = await getText(PORT_STATIC, '/index.html');
  if (dev.indexOf('序字卡') >= 0 && dev.indexOf('view-chuanxun.js') >= 0) {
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

    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT_STATIC + '/index.html?' + Date.now() + '#/chuanxun' });
    const ready = await until(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`, 20000);
    if (!ready) throw new Error('页面没挂起来');
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('.hello-ok')`)) { await ev(`document.querySelector('.hello-ok').click()`); break; }
      await sleep(200);
    }
    await sleep(500);

    /* ---- 种局面：入表情包(image sticker) / 入图文 / 出图文 / 入文字表情(stk) / 出文字表情 / 入普通文字 / 出普通文字 / 入纯照片 ---- */
    await ev(`(function(){
      var cid = XZ.contactId();
      var c = XZ.chat(cid);
      c.msgs.length = 0;
      var dataUrl = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60" fill="#dde"/></svg>');
      XZ.push('ta', '', { kind:'image', imgKind:'sticker', media:'x-test-1', inline: dataUrl }, cid);
      XZ.push('ta', '带字的表情包', { kind:'image', imgKind:'sticker', media:'x-test-2', inline: dataUrl }, cid);
      XZ.push('me', '我发字和表情包', { kind:'image', imgKind:'sticker', media:'x-test-3', inline: dataUrl }, cid);
      XZ.push('ta', '( ˘ ω ˘ )', { kind:'sticker', sticker:'( ˘ ω ˘ )' }, cid);
      XZ.push('me', '我发文字表情', { kind:'sticker', sticker:'我发文字表情' }, cid);
      XZ.push('ta', '普通一句文字', null, cid);
      XZ.push('me', '我普通一句', null, cid);
      XZ.push('ta', '', { kind:'image', imgKind:'image', media:'x-test-4', inline: dataUrl }, cid);
      XZ.touch();
      return c.msgs.length;
    })()`);
    await sleep(900);

    /* 自定义主题（蓝气泡）＋把气泡字号调小到 12：验「底色/字号跟不跟」 */
    await ev(`(function(){
      var r = document.documentElement.style;
      r.setProperty('--msg-in-bg', 'rgba(216,236,250,.95)');
      r.setProperty('--msg-out-bg', 'rgba(206,230,246,.95)');
      r.setProperty('--chat-f', '12px');
      if (XZ.touch) XZ.touch();
    })()`);
    await sleep(500);

    const read = await ev(`(function(){
      var rows = [];
      document.querySelectorAll('#chatList .msg').forEach(function(row){
        var b = row.querySelector('.msg-bubble');
        if (!b) return;
        var st = getComputedStyle(b);
        var txt = b.querySelector('.pic-txt');
        var img = b.querySelector('img');
        rows.push({
          side: row.classList.contains('msg-out') ? 'out' : 'in',
          cls: b.className,
          bg: st.backgroundColor,
          borderTop: st.borderTopWidth,
          borderStyle: st.borderTopStyle,
          radius: st.borderTopLeftRadius,
          pad: st.paddingTop + ' ' + st.paddingLeft,
          cursor: st.cursor,
          whiteSpace: st.whiteSpace,
          overflow: st.overflow,
          textOverflow: st.textOverflow,
          font: st.fontSize,
          txtFont: txt ? getComputedStyle(txt).fontSize : null,
          txtColor: txt ? getComputedStyle(txt).color : null,
          bubbleColor: st.color,
          isPhoto: b.classList.contains('photo') && !b.classList.contains('with-txt'),
          hasImg: !!img
        });
      });
      /* 面板里的一枚 .stk 按钮（反向：别被我们改到） */
      var panelBtn = null;
      var old = document.querySelector('#stkPanel');
      if (old) {
        var btn = document.createElement('button');
        btn.className = 'stk';
        btn.textContent = '测';
        old.appendChild(btn);
        var ps = getComputedStyle(btn);
        panelBtn = { radius: ps.borderTopLeftRadius, border: ps.borderTopWidth, bg: ps.backgroundColor, cursor: ps.cursor, ws: ps.whiteSpace };
        btn.remove();
      }
      var doc = getComputedStyle(document.documentElement);
      return { rows: rows, panelBtn: panelBtn, chatF: doc.getPropertyValue('--chat-f').trim(), paper: doc.getPropertyValue('--paper').trim() };
    })()`);

    const rows = read.rows || [];
    function find(pred) { return rows.filter(pred)[0]; }
    const inText = find(r => r.side === 'in' && r.cls === 'msg-bubble');
    const outText = find(r => r.side === 'out' && r.cls === 'msg-bubble');
    const inStk = find(r => r.cls.indexOf('msg-bubble stk') === 0);
    const outStk = find(r => r.side === 'out' && r.cls.indexOf('msg-bubble stk') === 0);
    const inSticker = find(r => r.side === 'in' && r.cls === 'msg-bubble pic' && r.hasImg);
    const inWithTxt = find(r => r.side === 'in' && r.cls.indexOf('msg-bubble pic with-txt') === 0);
    const outWithTxt = find(r => r.side === 'out' && r.cls.indexOf('msg-bubble pic with-txt') === 0);
    const photo = find(r => r.isPhoto);

    ok('[0] 局面齐了', !!inText && !!outText && !!inStk && !!outStk && !!inSticker && !!inWithTxt && !!outWithTxt && !!photo,
      rows.map(r => r.side + ':' + r.cls).join(' | '));

    /* ---- [2] 底色对齐 ---- */
    ok('[2] 入向表情包气泡有气泡色（== 入向文字气泡）', inSticker && inText && inSticker.bg === inText.bg, inSticker && inSticker.bg);
    ok('[2] 入向图文气泡有气泡色（== 入向文字气泡）', inWithTxt && inText && inWithTxt.bg === inText.bg, inWithTxt && inWithTxt.bg);
    ok('[2] 出向图文气泡有气泡色（== 出向文字气泡）', outWithTxt && outText && outWithTxt.bg === outText.bg, outWithTxt && outWithTxt.bg);
    ok('[2] 文字表情气泡有气泡色（== 入向文字气泡）', inStk && inText && inStk.bg === inText.bg, inStk && inStk.bg);
    ok('[2] 出向文字表情气泡 == 出向文字气泡', outStk && outText && outStk.bg === outText.bg, outStk && outStk.bg);
    ok('[2] 底色确实不是白纸', inSticker && inSticker.bg !== 'rgba(255, 255, 255, 0.96)', inSticker && inSticker.bg);

    /* ---- [2b] 图文正文跟字号 ---- */
    ok('[2b] 入向图文正文字号 == 气泡正文（12px）', inWithTxt && inWithTxt.txtFont === '12px', inWithTxt && inWithTxt.txtFont);
    ok('[2b] 出向图文正文字号 == 气泡正文（12px）', outWithTxt && outWithTxt.txtFont === '12px', outWithTxt && outWithTxt.txtFont);
    ok('[2b] 图文正文不再是写死的 14px', inWithTxt && inWithTxt.txtFont !== '14px', inWithTxt && inWithTxt.txtFont);
    ok('[2b] 图文正文字色跟气泡墨色', inWithTxt && inWithTxt.txtColor === inWithTxt.bubbleColor, inWithTxt && (inWithTxt.txtColor + ' / ' + inWithTxt.bubbleColor));

    /* ---- [2c] 文字表情气泡不再是面板按钮形 ---- */
    ok('[2c] 文字表情气泡没有 1px 边', inStk && inStk.borderStyle === 'none', inStk && (inStk.borderStyle + ' ' + inStk.borderTop));
    ok('[2c] 文字表情气泡圆角跟气泡 （18px）', inStk && parseFloat(inStk.radius) >= 16, inStk && inStk.radius);
    ok('[2c] 文字表情气泡内距跟气泡 （11px 14px）', inStk && inStk.pad === '11px 14px', inStk && inStk.pad);
    ok('[2c] 文字表情气泡不是手型、能折行', inStk && inStk.cursor === 'default' && inStk.whiteSpace === 'pre-wrap' && inStk.overflow === 'visible',
      inStk && (inStk.cursor + ' / ' + inStk.whiteSpace + ' / ' + inStk.overflow));

    /* ---- [2d] 纯照片仍留纸底（反向；2026-12-20 纸面恢复不透实色：吃 --paper） ---- */
    const _rgba2 = s => { const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(s || '').trim()); if (h) { const q = h[1].length === 3 ? h[1].replace(/./g, c => c + c) : h[1]; return { r: parseInt(q.slice(0,2),16), g: parseInt(q.slice(2,4),16), b: parseInt(q.slice(4,6),16), a: 1 }; } const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/.exec(String(s || '')); return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null; };
    const _ph = photo && _rgba2(photo.bg), _pp = _rgba2(read.paper);
    ok('[2d] 纯照片气泡吃纸底（--paper，不透）', !!_ph && !!_pp && _ph.r === _pp.r && _ph.g === _pp.g && _ph.b === _pp.b && Math.abs(_ph.a - _pp.a) < 0.03 && _ph.a >= 0.99,
      JSON.stringify({ photoBg: photo && photo.bg, paper: read.paper }));

    /* ---- [3] 面板按钮不受牵连 ---- */
    ok('[3] 面板 .stk 按钮仍是玻璃小卡圆角 + 有边 + 手型', read.panelBtn &&
      read.panelBtn.radius === '13px' && parseFloat(read.panelBtn.border) > 0 && read.panelBtn.cursor === 'pointer',
      read.panelBtn && JSON.stringify(read.panelBtn));

    /* ---- [4] 零异常 ---- */
    ok('[4] 零页面异常', errors.length === 0, errors.slice(0, 3).join(' ; '));

    console.log('\n  ' + pass + ' pass / ' + fail + ' fail');
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server && server.close(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
