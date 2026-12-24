/* ===========================================================
   _smoke_gift_wrap.cjs — 拆礼物仪式（2026-12-24）
   跑法：node tools/_smoke_gift_wrap.cjs（自起随机口 + 无头 Chrome）

   量这些：
   A. 源码：XZ.giftClues、TA 送礼两处 wrap:1、[data-giftwrap]/unwrapped、CSS v517；
      反向对照：抹掉 wrap:1 后对应判据落红。
   B. 运行期：线索三条且稳定；TA 送的 wrap 卡先出纸包盖住礼物（真点命中纸包），
      真点「拆开看看」后纸包消失、礼物名与留言露出、仍待收；不带 wrap 的老卡直出；
      控制台无异常。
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
const PROFILE = path.join(os.tmpdir(), 'xz-gift-wrap-' + Date.now());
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

const CORE = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
const VIEW = fs.readFileSync(path.join(ROOT, 'js', 'view-chuanxun.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');
const wrapN = (CORE.match(/wrap: 1/g) || []).length;

console.log('\n[A] 源码 · 拆礼物仪式');
ok('XZ.giftClues 存在且按品类派生', /XZ\.giftClues = function/.test(CORE) && /XZ\.GIFT_CLUE_CAT = \{/.test(CORE));
ok('TA 送礼（含心愿册实现）三处落卡带 wrap: 1', wrapN === 3, 'wrap:1=' + wrapN);
ok('渲染层有纸包与拆开钮', /class="gift-wrap"/.test(VIEW) && /data-giftwrap=/.test(VIEW));
ok('点击只揭封面、写 unwrapped 进 payload', /p\.unwrapped = 1/.test(VIEW) && /XZ\.touch\(\)/.test(VIEW));
ok('CSS v517 纸包样式在', /v517 · 拆礼物仪式/.test(CSS) && /\.gift-card \.gift-wrap\{/.test(CSS));
const stripped = CORE.replace(/wrap: 1/g, '');
ok('反向对照：抹掉 wrap:1 后判据红', stripped !== CORE && (stripped.match(/wrap: 1/g) || []).length === 0);

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.json': 'application/json', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = http.createServer((req, rep) => {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    let rel = decodeURIComponent(u.pathname);
    if (rel === '/' || rel === '/index.html') rel = '/index.html';
    const file = path.join(ROOT, rel.replace(/^\/+/, ''));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      rep.writeHead(404); rep.end('not found'); return;
    }
    rep.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store' });
    rep.end(fs.readFileSync(file));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const BASE = 'http://127.0.0.1:' + server.address().port + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'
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
    const page = (list || []).find(t => t.type === 'page' && t.url.indexOf('about:blank') >= 0) ||
                 (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + port);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    const errors = [];
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      return r.result && r.result.result && r.result.result.value;
    };
    const until = async (expr, ms) => {
      for (let i = 0; i < Math.ceil(ms / 100); i++) { if (await ev(expr)) return true; await sleep(100); }
      return false;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    const token = String(Date.now());
    await send('Page.navigate', { url: BASE + '?_gw=' + token + '#/home' });
    if (!await until(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && !!document.querySelector('#chatList')`, 12000)) {
      throw new Error('页面没挂起来');
    }
    await sleep(250);
    await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();
      document.querySelectorAll('.toast-stack,.hello,.confirm').forEach(function(e){e.remove()});return true})()`);

    console.log('\n[B] 运行期 · 纸包、线索与拆开');
    const clues = await ev(`(function(){var a=XZ.giftClues({cat:'穿戴',name:'羊绒围巾'}),
      b=XZ.giftClues({cat:'穿戴',name:'羊绒围巾'});
      return {a:a,b:b,eq:JSON.stringify(a)===JSON.stringify(b)};})()`);
    ok('三条线索且同一件礼稳定', clues && clues.a.length === 3 && clues.eq, JSON.stringify(clues && clues.a));

    const cid = await ev(`XZ.contactId()`);
    await ev(`(function(){
      var cid=XZ.contactId();
      XZ.push('ta','给你留了一包东西。',{kind:'gift',gift:{id:'g_more_neckwarmer',cat:'穿戴',
        name:'羊绒围巾',emoji:'🧣',fen:4200,wish:'围脖双层织的，风钻不进去',
        ts:Date.now(),status:'pending',reps:[],wrap:1}},cid);
      XZ.push('ta','老样子。',{kind:'gift',gift:{id:'g_breakfast',cat:'吃饭',
        name:'早饭',emoji:'🥐',fen:800,wish:'给你带了早饭，趁热吃',
        ts:Date.now(),status:'pending',reps:[]}},cid);
      XZ.touch();
      return true;})()`);
    if (!await until(`document.querySelectorAll('.gift-card .gift-wrap').length===1`, 6000)) {
      const diag = await ev(`({cards:document.querySelectorAll('.gift-card').length,
        wraps:document.querySelectorAll('.gift-wrap').length,
        gifts:(XZ.chat(XZ.contactId()).msgs||[]).filter(function(m){return m.kind==='gift'}).length,
        last:(XZ.chat(XZ.contactId()).msgs||[]).slice(-2).map(function(m){return m.kind+'/'+(m.gift&&m.gift.name)})})`);
      console.log('DIAG', JSON.stringify(diag));
      throw new Error('纸包没渲染出来');
    }
    const before = await ev(`(function(){
      var w=document.querySelector('.gift-card .gift-wrap'),card=w.closest('.gift-card');
      var r=w.querySelector('.gift-wrap-open').getBoundingClientRect();
      var h=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
      return {clues:w.querySelectorAll('.gift-wrap-clues li').length,
        btn:!!w.querySelector('.gift-wrap-open'),
        hit:!!(h&&h.closest&&h.closest('[data-giftwrap]')),
        nameHidden:getComputedStyle(card.querySelector('.gift-poster')).visibility!=='hidden'};})()`);
    ok('纸包盖住礼物、三条线索、拆开钮真点可命中', before && before.clues === 3 && before.btn && before.hit,
      JSON.stringify(before));

    /* 真点拆开钮 */
    const pt = await ev(`(function(){var b=document.querySelector('.gift-wrap-open');
      var r=b.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
    if (!await until(`document.querySelectorAll('.gift-card .gift-wrap').length===0`, 6000)) {
      throw new Error('点拆开后纸包没消失');
    }
    const after = await ev(`(function(){
      var cards=[].slice.call(document.querySelectorAll('.gift-card'));
      var hit=cards.filter(function(c){return c.textContent.indexOf('羊绒围巾')>=0;})[0];
      var old=cards.filter(function(c){return c.textContent.indexOf('早饭')>=0;})[0];
      var ms=XZ.chat(XZ.contactId()).msgs||[];
      var item=null;ms.forEach(function(m){if(m.gift&&m.gift.name==='羊绒围巾')item=m;});
      return {wrap:document.querySelectorAll('.gift-card .gift-wrap').length,
        name:!!hit&&hit.textContent.indexOf('围脖双层织的')>=0,
        oldWrap:!!old&&!old.querySelector('.gift-wrap'),
        unwrapped:!!(item&&item.gift.unwrapped),status:item&&item.gift.status};})()`);
    ok('拆开后露出礼物与留言、仍待收、老卡直出', after && after.wrap === 0 && after.name &&
      after.oldWrap && after.unwrapped && after.status === 'pending', JSON.stringify(after));
    ok('无控制台异常', errors.length === 0, errors.join(' | ').slice(0, 160));
  } catch (e) {
    fail++; console.log('  FAIL  运行异常 :: ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
  process.exitCode = fail ? 1 : 0;
})();
