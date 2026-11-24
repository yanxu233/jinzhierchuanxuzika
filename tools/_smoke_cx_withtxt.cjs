/* ===========================================================
   _smoke_cx_withtxt.cjs — 图文同一条（.msg-bubble.pic.with-txt）气泡必须包住图
   跑法：node tools/_smoke_cx_withtxt.cjs（自起临时静态 server + Chrome，不占 8766）

   2026-11-20 用户截图报「同时发表情包和文字，框显示不全」：气泡的
   max-width:min(76%,340px) 是**百分比**，而 .msg-bubble 是 .mwrap（flex column +
   align-items:flex-start）的交叉轴子项、宽度算 fit-content，.mwrap 的宽又
   由这块气泡撑出来 ⇒ 循环。浏览器按「先估父宽 134、再 76% 回压子项 101.8」
   收场，110 的表情包右侧捅出气泡 20.2px，看着像框被裁了一角。
   修法：上限换视口档 min(340px,76vw)，窄屏交给 .mwrap 的 calc(100% - 48px)。

   这一支守的就是「不许再退回百分比」——不查源码字面量（负向哨兵抓不住
   回退），直接量浏览器算出来的盒子：
     1. 表情包+短文字：气泡宽 = 图 110 + 内边距 24，图不越界。
     2. 表情包+长文字：气泡被文字撑开但不超过 340，图仍 110、不越界。
     3. 图片档(photo)+短文字：图撑满气泡内容宽，不越界。
     4. 两图网格+短文字：第二张图也不越界。
     5. 我方（.msg.msg-out）同款不越界。
     6. 纯文字气泡不受影响（宽仍按文字收缩）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-withtxt-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp', '.woff2': 'font/woff2' };

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

function serve() {
  return new Promise((res) => {
    const s = http.createServer((req, rsp) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const f = path.join(ROOT, p);
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end('no'); return; }
      rsp.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(f).pipe(rsp);
    });
    s.listen(0, '127.0.0.1', () => res(s));
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = await serve();
  const SPORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + SPORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'], { stdio: 'ignore' });
  let PORT = 0;
  for (let i = 0; i < 120 && !PORT; i++) {
    try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
    if (!PORT) await sleep(120);
  }
  const getJSON = (p) => new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p, headers: { 'Connection': 'close' } }, (r) => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
  let list = null;
  for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(200); }
  const page = (list || []).find(t => t.type === 'page' && (t.url || '').indexOf('127.0.0.1:' + SPORT) === 0) || (list || []).find(t => t.type === 'page');
  if (!page) throw new Error('找不到页面目标');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  let id = 0; const waits = new Map();
  ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
  const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.error) throw new Error('CDP ' + JSON.stringify(r.error));
    if (r.result && r.result.exceptionDetails) throw new Error('EVAL ' + String(r.result.exceptionDetails.text || '') + ' :: ' + expr.slice(0, 90));
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

  const token = String(Date.now()) + Math.random().toString(36).slice(2);
  await send('Page.navigate', { url: BASE + '?_wt=' + token + '#/chat' });
  let up = false;
  for (let i = 0; i < 120; i++) {
    up = await ev(`typeof XZ === 'object' && !!document.getElementById('chatList') && !!document.getElementById('chatScroll')`);
    if (up) break;
    await sleep(150);
  }
  if (!up) throw new Error('聊天页没挂起来');
  await sleep(400);

  const res = await ev(`(function(){
    var L = document.getElementById('chatList');
    L.innerHTML = '';
    var G = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="500" height="420"><rect width="500" height="420" fill="#efe3c6"/><text x="60" y="240" font-size="120">喵</text></svg>');
    function mk(html){ var w=document.createElement('div'); w.innerHTML=html; var n=w.firstChild; L.appendChild(n); return n; }
    function box(el){ var r=el.getBoundingClientRect(); return {x:+r.left.toFixed(1),w:+r.width.toFixed(1),h:+r.height.toFixed(1),right:+r.right.toFixed(1),bottom:+r.bottom.toFixed(1)}; }

    var cases = [
      {name:'A', html:'<div class="msg msg-in"><div class="mav"></div><div class="mwrap"><div class="msg-bubble pic with-txt"><span class="pic-txt">宝宝</span><img src="'+G+'"></div><div class="mt">19:52</div></div></div>'},
      {name:'B', html:'<div class="msg msg-in"><div class="mav"></div><div class="mwrap"><div class="msg-bubble pic with-txt"><span class="pic-txt">今天路过那家店的时候突然想起你，就买了一块蛋糕带回来，你晚上有空吗</span><img src="'+G+'"></div><div class="mt">19:52</div></div></div>'},
      {name:'C', html:'<div class="msg msg-in"><div class="mav"></div><div class="mwrap"><div class="msg-bubble pic photo with-txt"><span class="pic-txt">宝宝</span><img src="'+G+'"></div><div class="mt">19:52</div></div></div>'},
      {name:'D', html:'<div class="msg msg-in"><div class="mav"></div><div class="mwrap"><div class="msg-bubble pic with-txt"><span class="pic-txt">宝宝</span><span class="pic-grid"><img src="'+G+'"><img src="'+G+'"></span></div><div class="mt">19:52</div></div></div>'},
      {name:'E', html:'<div class="msg msg-out"><div class="mwrap"><div class="msg-bubble pic with-txt"><span class="pic-txt">宝宝</span><img src="'+G+'"></div><div class="mt">19:52</div></div><div class="mav me"></div></div>'},
      {name:'F', html:'<div class="msg msg-in"><div class="mav"></div><div class="mwrap"><div class="msg-bubble">宝宝</div><div class="mt">19:52</div></div></div>'}
    ];
    cases.forEach(function(c){ mk(c.html); });

    return new Promise(function(done){
      setTimeout(function(){
        var rows = [].slice.call(L.children).filter(function(n){ return n.querySelector; });
        var out = [];
        rows.forEach(function(row, i){
          var bub = row.querySelector('.msg-bubble'); if (!bub) return;
          var imgs = [].slice.call(row.querySelectorAll('img'));
          var br = box(bub), ww = box(row.querySelector('.mwrap'));
          var maxRightOver = 0, maxBottomOver = 0;
          imgs.forEach(function(im){
            var r = im.getBoundingClientRect();
            maxRightOver = Math.max(maxRightOver, +(r.right - br.right).toFixed(1));
            maxBottomOver = Math.max(maxBottomOver, +(r.bottom - br.bottom).toFixed(1));
          });
          var first = imgs[0] ? box(imgs[0]) : null;
          out.push({
            name: (cases[i] || {}).name || i,
            bubW: br.w, bubH: br.h, wrapW: ww.w,
            imgW: first ? first.w : null, imgH: first ? first.h : null,
            nImg: imgs.length,
            overR: maxRightOver, overB: maxBottomOver
          });
        });
        done(out);
      }, 800);
    });
  })()`);

  const by = {};
  (res || []).forEach(r => { by[r.name] = r; });
  console.log('\n[A] 表情包 + 短文字');
  ok('气泡被内容撑开（宽 ≈ 110 图 + 24 内边距）', by.A && Math.abs(by.A.bubW - 134) < 1.5, 'bub=' + (by.A && by.A.bubW));
  ok('图没捅出气泡右侧', by.A && by.A.overR <= 0, 'overR=' + (by.A && by.A.overR));
  ok('图没捅出气泡下侧', by.A && by.A.overB <= 0, 'overB=' + (by.A && by.A.overB));

  console.log('\n[B] 表情包 + 长文字');
  ok('气泡被文字撑开但不超过 340', by.B && by.B.bubW > 200 && by.B.bubW <= 341, 'bub=' + (by.B && by.B.bubW));
  ok('图仍是 110 方框（不比单发大一圈）', by.B && Math.abs(by.B.imgW - 110) < 1.5, 'img=' + (by.B && by.B.imgW));
  ok('图没捅出气泡', by.B && by.B.overR <= 0 && by.B.overB <= 0, 'overR=' + (by.B && by.B.overR));

  console.log('\n[C] 图片档(photo) + 短文字');
  ok('大图撑满气泡内容宽', by.C && by.C.imgW > 200, 'img=' + (by.C && by.C.imgW));
  ok('图没捅出气泡', by.C && by.C.overR <= 0 && by.C.overB <= 0, 'overR=' + (by.C && by.C.overR));

  console.log('\n[D] 两图网格 + 短文字');
  ok('两张图都在气泡内', by.D && by.D.overR <= 0 && by.D.overB <= 0, 'overR=' + (by.D && by.D.overR));
  ok('气泡宽 = 两格 224 + 内边距 24', by.D && Math.abs(by.D.bubW - 248) < 1.5, 'bub=' + (by.D && by.D.bubW));

  console.log('\n[E] 我方（.msg.msg-out）同款');
  ok('图没捅出气泡右侧', by.E && by.E.overR <= 0, 'overR=' + (by.E && by.E.overR));

  console.log('\n[F] 纯文字气泡不受影响');
  ok('仍按文字收缩（≈58）', by.F && by.F.bubW < 70, 'bub=' + (by.F && by.F.bubW));

  console.log('\n────────────────────────────────────────');
  console.log('通过 ' + pass + ' / 失败 ' + fail);
  ws.close();
  try { chrome.kill(); } catch (e) {}
  server.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ERR', e && e.stack || e); process.exit(1); });
