/* ===========================================================
   _smoke_dmc_clip.cjs — 留言卡不再被「通用纸卡」裁成椭圆（2026-12-08）
   用户（iPhone 15 Safari 主屏 / vivo S20 Chrome，另称其他机型也有）：
   「留言变成卡片，显示不全，卡片四个角没有了」——附图上正文每行开头缺字、
   卡片上下被切成一个大椭圆。

   病根不是机型，是**类名撞车**（Chromium 同样复现）：
     外层 `class="msg daily"` 同时命中
       · `.daily{overflow:hidden;padding:20px 22px 22px}`（旧首页「今日一句」的纸卡）
       · `.daily p{font-size:16.5;line-height:2}`（特异性压过 `.dmc-a`）
     再叠 `.msg.daily` 自己的 `border-radius:999px` ⇒ overflow 把这个 290×N 的
     盒子裁成 rx=145 / ry=N/2 的椭圆：四个角没了、每行开头被削、正文还被放大一档。

   守这些：
     ① 源码：外层用独立命名空间 `.dmc-msg`，CSS 里 `overflow:visible / border-radius:0`；
        旧 `.daily` 四条规则带 `:not(.msg)` 防撞闸；`.dmc-card` 自己的 6px 纸角没动。
     ② 运行期（393×852）：`.dmc-msg` 不裁切、圆角 0；卡居中、纸角 6px；
        正文第一行的行首可被点中（裁切时点不到）；
     ③ 反向对照：把 `overflow:hidden;border-radius:999px` 注回去，行首立刻点不到
        ——证明上面的判据不是恒绿。
   跑法：node tools/_smoke_dmc_clip.cjs        （加 XZ_SERVE=dist 量产物）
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
const PROFILE = path.join(os.tmpdir(), 'xz-dmcclip-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

console.log('\n[0] 源码');
const chat = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
ok('聊天留言卡外层是 .msg.dmc-msg', /class="msg dmc-msg" data-mid=/.test(chat));
ok('不再有 class="msg daily" 的消息外层', !/class="msg daily"/.test(chat));
ok('CSS 的留言卡重置挂在 .msg.dmc-msg', /\.msg\.dmc-msg\{/.test(css));
ok('重置里显式不裁切（overflow:visible）', /\.msg\.dmc-msg\{[^}]*overflow:visible/.test(css));
ok('重置里不再用 999px 圆角（border-radius:0）', /\.msg\.dmc-msg\{[^}]*border-radius:0/.test(css));
ok('CSS 里没有 .msg.daily 这个旧选择器', !/\.msg\.daily\b/.test(css));
ok('旧 .daily 四条规则都有 :not(.msg) 防撞闸',
  (css.match(/\.daily:not\(\.msg\)/g) || []).length >= 4);
ok('纸卡圆角改走玻璃 token', /\.dmc-card\{[^}]*border-radius:var\(--radius-paper\)/.test(css));
ok('正文仍走 .dmc-a 的 14px / 1.85（不被通用 p 规则改档）',
  /\.dmc-a\{[^}]*font-size:14px[^}]*line-height:1\.85/.test(css));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = decodeURIComponent(u.pathname);
    if (p === '/' || !p) p = '/index.html';
    const fp = path.join(SERVE, p);
    fs.readFile(fp, (e, b) => {
      if (e) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
      res.end(b);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=393,852', 'about:blank'], { stdio: 'ignore' });
  const errs = [];
  let ws;
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) {
      try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!dp) await sleep(150);
    }
    const gj = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: dp, path: p }, (r) => {
        let s = ''; r.on('data', (d) => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    ws = new WebSocket((list || []).find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.text);
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const m = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (m.result && m.result.exceptionDetails) throw new Error('JS ' + JSON.stringify(m.result.exceptionDetails.text));
      return m.result && m.result.result && m.result.result.value;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 2, mobile: true });
    const URLX = 'http://127.0.0.1:' + PORT + '/index.html';
    await send('Page.navigate', { url: URLX + '?_t=' + Date.now() + '#/home' });
    await sleep(1600);
    /* 种一位联系人：清掉今天/往日的留言账，避免别的档期把卡叠出来。 */
    await ev(`(function(){ var raw=JSON.parse(localStorage.getItem('xuzika-v1')||'{}');
      raw.contacts=[{id:'c0',name:'啥鸟',sign:'',avatar:'',status:''}]; raw.activeChat='c0';
      raw.dailyByCid={}; raw.dailyLogByCid={}; raw.anniv={}; raw.annivSaidByCid={};
      localStorage.setItem('xuzika-v1', JSON.stringify(raw)); return 1; })()`);
    await send('Page.navigate', { url: URLX + '?_t=' + Date.now() + '#/home' });
    await sleep(1600);
    await ev(`(function(){ try{ XZ.splash&&XZ.splash.hide&&XZ.splash.hide(); }catch(e){}
      var g = XZ.newGroup({ name: '长句', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['晚安都听我的我不会毁掉你，我只会毁掉自己。姐姐又在忙什么别瞎操心了，我自己能处理，入秋了你要注意保暖，最近早晚出门记得多带件外套。女神我视奸你好累啊，你长的好漂亮也好有趣啊，女神你知道屏幕后面有人在默默的频繁地注视着你吗、女神喜欢你的人好多啊，但请不要把我的心意跟别人的搞混可以吗？']);
      try { XZ.settingsOf('c0').multiCard = { on: false }; } catch(e) {}
      return 1; })()`);
    await sleep(500);
    await ev(`(function(){ var b=document.getElementById('boot'); if (b && b.parentNode) b.parentNode.removeChild(b);
      var h=document.querySelector('.hello'); if(h) h.remove(); return 1; })()`);
    await sleep(500);
    await ev(`XZ.dailyCardTick()`);
    await sleep(700);
    /* ⚠ 首启会弹「公告」整页层（.hello），盖在聊天页上会把 elementFromPoint
       全部换成 hello-*，那是量具假红——量之前先把它收掉。 */
    await ev(`(function(){ document.querySelectorAll('.hello,.hello-ov,.ov.hello').forEach(function(e){ e.remove(); }); return 1; })()`);
    await sleep(300);
    await ev(`(function(){ var sc=document.querySelector('#chatScroll')||document.querySelector('.chat-scroll');
      if (sc) sc.scrollTop = sc.scrollHeight; return 1; })()`);
    await sleep(400);

    console.log('\n[1] 运行期（393×852）');
    ok('卡片画出来了（.dmc-card 一张、.dmc-msg 一枚）',
      await ev(`document.querySelectorAll('.dmc-card').length === 1 && document.querySelectorAll('.msg.dmc-msg').length === 1`));
    const geo = await ev(`(function(){
      var card = document.querySelector('.dmc-card');
      var w = card.parentElement, msg = w.parentElement;
      var cs = getComputedStyle(w), cc = getComputedStyle(card);
      var r = card.getBoundingClientRect();
      return { wrapOverflow: cs.overflow, wrapRadius: cs.borderTopLeftRadius,
        cardRadius: cc.borderTopLeftRadius, cardLeft: r.left, cardTop: r.top,
        cardW: r.width, cardH: r.height, vw: innerWidth,
        aFont: getComputedStyle(card.querySelector('.dmc-a')).fontSize,
        aLh: getComputedStyle(card.querySelector('.dmc-a')).lineHeight,
        wrapLeft: w.getBoundingClientRect().left, wrapW: w.getBoundingClientRect().width };
    })()`);
    ok('外层不裁切（overflow visible）', geo.wrapOverflow === 'visible', geo.wrapOverflow);
    ok('外层圆角为 0（不再有 999px 椭圆）', parseFloat(geo.wrapRadius) === 0, geo.wrapRadius);
    ok('纸卡用玻璃圆角（16px）', parseFloat(geo.cardRadius) === 16, geo.cardRadius);
    ok('纸卡居中（与视口中线差 < 2px）',
      Math.abs((geo.cardLeft + geo.cardW / 2) - geo.vw / 2) < 2,
      Math.round(geo.cardLeft + geo.cardW / 2) + ' vs ' + geo.vw / 2);
    ok('正文没被通用纸卡规则放大（14px / 25.9px）',
      Math.abs(parseFloat(geo.aFont) - 14) < 0.1 && Math.abs(parseFloat(geo.aLh) - 25.9) < 0.3,
      geo.aFont + ' / ' + geo.aLh);
    /* 行首命中：裁切时这个点落在椭圆外，点到的是壁纸/聊天列表，不是这张卡。
       ⚠ 先把滚动条放到最上：留言卡可能有 1600px 高，滚到底时首行在视口外，
         elementFromPoint 只会回 null（那是量具的假红，不是产品问题）。 */
    await ev(`(function(){ document.querySelectorAll('.hello,.hello-ov,.ov.hello').forEach(function(e){ e.remove(); });
      var sc=document.querySelector('#chatScroll')||document.querySelector('.chat-scroll');
      if (sc) sc.scrollTop = 0; return 1; })()`);
    await sleep(300);
    const hit = await ev(`(function(){
      var card = document.querySelector('.dmc-card');
      var a = card.querySelector('.dmc-a');
      var cr = card.getBoundingClientRect(), ar = a.getBoundingClientRect();
      var y = Math.round(ar.top + Math.min(6, ar.height / 2));
      var pts = [
        { n: '正文首行行首', x: Math.round(cr.left + 14), y: y },
        { n: '卡片左上角内侧', x: Math.round(cr.left + 10), y: Math.round(cr.top + 10) },
        { n: '卡片右上角内侧', x: Math.round(cr.right - 10), y: Math.round(cr.top + 10) }
      ];
      return pts.map(function(p){
        var e = (p.x >= 0 && p.y >= 0 && p.x < innerWidth && p.y < innerHeight)
          ? document.elementFromPoint(p.x, p.y) : null;
        var inCard = !!(e && e.closest && e.closest('.dmc-card'));
        return p.n + '=' + (inCard ? 'card' : (e ? (e.className || e.tagName) : 'none')) +
          '@' + p.x + ',' + p.y;
      });
    })()`);
    ok('正文首行行首可点中（没被削字）', /正文首行行首=card/.test(hit), hit);
    ok('卡片上沿两角内侧都在卡里', /左上角内侧=card/.test(hit) && /右上角内侧=card/.test(hit), hit);

    /* 反向对照：把当年那组「裁切 + 999px 圆角」注回去，行首必须点不到。 */
    await ev(`(function(){ var st=document.createElement('style'); st.id='dmcBug';
      st.textContent='.msg.dmc-msg{overflow:hidden!important;border-radius:999px!important}';
      document.head.appendChild(st); return 1; })()`);
    await sleep(120);
    const hit2 = await ev(`(function(){
      var card = document.querySelector('.dmc-card');
      var a = card.querySelector('.dmc-a');
      var cr = card.getBoundingClientRect(), ar = a.getBoundingClientRect();
      var e = document.elementFromPoint(Math.round(cr.left + 14), Math.round(ar.top + 6));
      return !!(e && e.closest && e.closest('.dmc-card')) ? 'card' : 'clipped';
    })()`);
    ok('反向对照：注回裁切后行首立刻点不到', hit2 === 'clipped', hit2);
    await ev(`(function(){ var st=document.getElementById('dmcBug'); if(st) st.remove(); return 1; })()`);
    await sleep(120);

    /* 拍一张：给页面铺深底，椭圆裁切一眼能看出来（只影响这张截图，不改产品）。 */
    await ev(`(function(){ var st=document.createElement('style'); st.id='dmcShot';
      st.textContent='.cx{background:#5b6470!important}'; document.head.appendChild(st); return 1; })()`);
    await sleep(200);
    const sc = await send('Page.captureScreenshot', { format: 'png' });
    if (sc.result && sc.result.data) {
      const dir = path.join(ROOT, '_shots', 'probe');
      try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
      fs.writeFileSync(path.join(dir, 'dmc_clip_393.png'), Buffer.from(sc.result.data, 'base64'));
      console.log('  截图：_shots/probe/dmc_clip_393.png');
    }

    console.log('\n[2] 控制台');
    ok('零异常', errs.length === 0, errs.slice(0, 3));
  } catch (e) {
    fail++;
    console.log('  FAIL  异常：' + (e && e.message));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { srv.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL\n');
  process.exit(fail ? 1 : 0);
})();
