/* ===========================================================
   _probe_dots_vs_usercss.cjs — 复现：上传气泡 css 后「正在输入」三点消失
   让 TA 起 typing，再把几类典型模板 css 依次灌进两条真实管道
   （XZ.CustomLook / XZ.bubCssApply），逐个量 .msg-bubble.dots i：
   尺寸/背景/透明度/动画名/display/最顶元素是谁。
   只探针，不做断言门。
   用法：node tools/_probe_dots_vs_usercss.cjs（自起 8877）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = 'http://127.0.0.1:8877/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-dots-probe-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

let PORT = 0;
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

/* 候选：网上聊天模板里常见的几类写法 */
const CASES = [
  ['baseline 无用户css', ''],
  ['A1 keyframes blink 撞名（光标闪烁版）',
    '@keyframes blink{0%,49%{opacity:0}50%,100%{opacity:1}}'],
  ['A2 keyframes blink 撞名（只画 background 版）',
    '@keyframes blink{0%,100%{opacity:1}50%{background:transparent}}'],
  ['B1 .bubble i 隐藏图标',
    '.bubble i{display:none}'],
  ['B2 .msg-bubble * 全隐子元素',
    '.msg-bubble *{display:none}'],
  ['C1 :root 里重定义 --accent 淡色',
    ':root{--accent:#f2f2f2}'],
  ['C2 .bubble 上重定义 --accent 淡色',
    '.bubble{--accent:#eeeeee}'],
  ['D1 气泡盖层（::before inset:0 白底贴纸位）',
    '.bubble{position:relative}.bubble::before{content:"";position:absolute;inset:0;background:#fff;border-radius:inherit}'],
  ['D2 ::after 盖层带贴纸',
    '.bubble{position:relative}.bubble::after{content:"";position:absolute;inset:0;background:#fff url("data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2240%22 height=%2240%22%3E%3Ccircle cx=%2220%22 cy=%2220%22 r=%2216%22 fill=%22%23dbeafe%22/%3E%3C/svg%3E") no-repeat right top/40px;border-radius:inherit;z-index:2}'],
  ['E1 整套模板（.friend/.me/.bubble + 撞名 blink）',
    '.chat{font-size:14px}.friend .bubble{background:#fff;border-radius:14px;padding:10px 14px;position:relative}.me .bubble{background:#d6f0ff;border-radius:14px;padding:10px 14px}@keyframes blink{0%,100%{opacity:0}50%{opacity:1}}'],
];

(async () => {
  const rootDir = path.join(__dirname, '..');
  let server = null;
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(rootDir, p);
    if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(8877, '127.0.0.1', r));

  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    const tok = 'dp' + Date.now();
    await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) { await sleep(300); break; }
      await sleep(150);
    }
    await ev(`localStorage.clear()`);
    await ev(`XZ.switchContact(XZ.contacts()[0].id); var s=XZ.behaviorOf(XZ.contacts()[0].id); s.replyMin=600; s.replyMax=600; s.rnOn=false; s.pokeProb=0; XZ.touch();`);
    await sleep(300);
    /* 撤掉开屏层（#boot/.confirm/.hello-card），别让 elementFromPoint 打在覆盖层上 */
    for (const sel of ['#boot', '.confirm', '.hello-card']) {
      await ev(`(function(){ var n=document.querySelector(${JSON.stringify(sel)}); if(n){ var b=n.querySelector('button,[data-act],.ok')||n; b.click(); } })()`).catch(() => {});
      await sleep(150);
    }
    /* 武装 typing：没有在途回合就起一轮，最多等 3s 直到三点节点现身 */
    const arm = async () => {
      for (let i = 0; i < 15; i++) {
        const has = await ev(`!!document.querySelector('#chatList .msg-bubble.dots')`).catch(() => false);
        if (has) return true;
        await ev(`if(!XZ.cxPending()) XZ.cxReply();`).catch(() => {});
        await sleep(200);
      }
      return false;
    };
    if (!await arm()) throw new Error('三点没起来');

    const measure = `JSON.stringify((function(){
      var d = document.querySelector('.msg-bubble.dots');
      if(!d) return {none:true};
      var r = d.getBoundingClientRect();
      var i0 = d.querySelector('i');
      var ci = i0 ? getComputedStyle(i0) : null;
      var cx = r.left + r.width/2, cy = r.top + r.height/2;
      var top = document.elementFromPoint(cx, cy);
      return {
        bw: Math.round(r.width), bh: Math.round(r.height),
        dot: ci ? { w: i0.offsetWidth, h: i0.offsetHeight, bg: ci.backgroundColor,
                    op: ci.opacity, disp: ci.display, vis: ci.visibility,
                    anim: ci.animationName, dur: ci.animationDuration } : null,
        topIsDot: !!(top && i0 && (top === i0 || i0.contains(top) || (top.nodeType===3))),
        topDesc: top ? (top.className && String(top.className) || top.tagName) : null,
        styles: Array.prototype.map.call(document.querySelectorAll('style'), function(t){
          return { id: t.id, len: (t.textContent||'').length };
        })
      };
    })())`;

    for (const [name, css] of CASES) {
      // 两条管道都试；每例前先撤用户 css、确认三点在场
      for (const pipe of ['customlook', 'bubcss']) {
        const clearJs = pipe === 'customlook'
          ? `(function(){ var L=XZ.data.settings.look.custom; L.on=false; L.css=''; XZ.CustomLook.apply(); })()`
          : `(function(){ var d=XZ.decoOf(XZ.contactId()); d.bub.at=-1; XZ.bubCssApply(XZ.contactId()); XZ.touch(); })()`;
        await ev(clearJs);
        await sleep(120);
        if (!await arm()) { console.log('\n== ' + name + '  [' + pipe + '] ==\n   三点没起来，跳过'); continue; }
        await sleep(120);
        if (css) {
          const setJs = pipe === 'customlook'
            ? `(function(){ var L=XZ.data.settings.look.custom; L.on=true; L.scope='chat'; L.css=${JSON.stringify(css)}; XZ.CustomLook.apply(); })()`
            : `(function(){ var d=XZ.decoOf(XZ.contactId()); d.bub.pool.push({ name:'probe', css:${JSON.stringify(css)} }); d.bub.at=d.bub.pool.length-1; XZ.bubCssApply(XZ.contactId()); XZ.touch(); })()`;
          await ev(setJs);
          await sleep(180);
          if (!await arm()) { console.log('\n== ' + name + '  [' + pipe + '] ==\n   三点被整没了（节点消失）'); continue; }
        }
        const out = JSON.parse(await ev(measure));
        console.log('\n== ' + name + '  [' + pipe + '] ==');
        console.log('   ' + JSON.stringify(out.dot ? { bw: out.bw, bh: out.bh, dot: out.dot, topIsDot: out.topIsDot, topDesc: out.topDesc } : out));
      }
    }
    // 截一张 D2 盖层版的图对照用户截图
    console.log('\ndone');
  } catch (e) {
    console.error(e && e.stack || String(e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server && server.close(); } catch (e) {}
  }
})();
