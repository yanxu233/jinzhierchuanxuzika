/* ===========================================================
   _smoke_mail_back.cjs — 信纸左上角那枚「返回」回哪一页（2026-12-05）
   用户报：「联系人强制打开信件，在信件左上角点返回是返回信箱，而不是正常
   返回聊天页面」。

   病根：聊天里那行「点开看」与来信横幅都先 `location.hash='#/letter'`
   （跳进信箱），再把信摊开；信纸那一层的手点返回只收层（sheetOut），
   于是露出底下被跳进来的信箱页，而不是起跳的聊天页。

   本支量的四件事：
     ① 聊天页自动「当面摊开」→ 返回 → 仍回聊天页（原本就对，钉住别退化）；
     ② 聊天里点「点开看」→ 摊开 → 返回 → 回聊天页（本轮修的）；
     ③ 来信横幅点开 → 摊开 → 返回 → 回聊天页（本轮修的）；
     ④ 反向对照：信箱列表里点开一封 → 返回 → **仍留在信箱**（不许被带跑）。
   静态 6 条只在源码树上跑（构建产物是压缩的，比对的是运行期行为）。

   跑法：node tools/_smoke_mail_back.cjs
         XZ_SERVE=dist node tools/_smoke_mail_back.cjs（量构建产物，需先 npm run build）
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
const PROFILE = path.join(os.tmpdir(), 'xz-mail-back-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  /* ---------- A. 静态（只在源码树上跑） ---------- */
  if (SERVE === ROOT) {
    const app = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
    const core = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
    const letter = fs.readFileSync(path.join(ROOT, 'js', 'view-letter.js'), 'utf8');
    const chat = fs.readFileSync(path.join(ROOT, 'js', 'view-chuanxun.js'), 'utf8');
    ok('XZ.sheet 把 opts.backTo 记在层上', /ov\._backTo\s*=\s*opts\.backTo/.test(app));
    ok('sheetOut 认 _backTo 并把 hash 送回去', /var backTo = node && node\._backTo/.test(app) &&
      /if \(backTo\) \{ try \{ location\.hash = backTo/.test(app));
    ok('clickSheet 没把 backTo 顺路带走（程序关不动路由）',
      !/_backTo/.test(app.slice(app.indexOf('XZ.closeSheet = function'), app.indexOf('XZ.closeSheet = function') + 700)));
    ok('openLetterSheet 把 backTo 交给信纸那一层', /backTo:\s*opts\.backTo \|\| ''/.test(core));
    ok('写信页的 openLetter 收 backTo 并传下去', /function openLetter\(id, backTo\)/.test(letter) &&
      /backTo:\s*backTo \|\| ''/.test(letter) && /openLetter\(pid, pback\)/.test(letter));
    ok('聊天里那行「点开看」/ 来信横幅都记下起跳页',
      /XZ\.pendingLetterBack = location\.hash \|\| '#\/home'/.test(chat) &&
      /XZ\.pendingLetterBack = \(typeof location !== 'undefined' && location\.hash\) \|\| '#\/home'/.test(core));
  }

  /* ---------- B. 运行期 ---------- */
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    fs.readFile(path.join(SERVE, p), (e, d) => {
      if (e) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(d);
    });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const URL = 'http://127.0.0.1:' + PORT + '/index.html';

  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, URL], { stdio: 'ignore' });

  let ws, errs = [];
  try {
    let dp = 0;
    for (let i = 0; i < 100 && !dp; i++) {
      try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!dp) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: dp, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej));
    let page = null;
    for (let i = 0; i < 60 && !page; i++) {
      try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page' && /index\.html/.test(t.url)); } catch (e) {}
      if (!page) await sleep(250);
    }
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errs.push(String(m.params && m.params.exceptionDetails && m.params.exceptionDetails.text));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params = {}) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        throw new Error('EVAL ' + JSON.stringify(r.result.exceptionDetails).slice(0, 240) + ' ← ' + String(expr).slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 4000)) { if (await ev('!!(' + expr + ')')) return true; await sleep(70); }
      return false;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    /* 冷启 → 清档 → 落回聊天页（与别的量具同一口径） */
    await send('Page.navigate', { url: URL + '#/home' });
    await sleep(900);
    await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister()}catch(e){}localStorage.clear();location.reload();return 1})()`);
    await sleep(1600);
    const ready = await until(`typeof XZ==='object' && !!document.querySelector('.view.cx') && !!XZ.openLetterSheet && !!XZ.mailDeliver`, 9000);
    ok('聊天页起来了（XZ.openLetterSheet / mailDeliver 都在）', ready);
    await ev(`(()=>{var b=document.getElementById('boot');if(b)b.remove();
      document.querySelectorAll('.hello').forEach(function(h){h.remove()});return 1})()`);
    await sleep(300);

    /* 一位联系人 + 一个会话 */
    await ev(`(function(){
      XZ.data.contacts=[{id:'c0',name:'阿甲',sign:'',avatar:''}];
      XZ.data.activeChat='c0';
      XZ.data.chats={c0:{id:'c0',msgs:[{id:'m1',from:'ta',text:'在的',t:Date.now()-60000}]}};
      XZ.flush(); XZ.touch(); return true;
    })()`);
    await sleep(300);

    const sweep = async () => ev(`(function(){document.querySelectorAll('.hello').forEach(function(h){h.remove()});
      document.querySelectorAll('.fg-stack .fg').forEach(function(f){f.remove()});return 1})()`);

    /* ① 自动当面摊开 → 返回 → 聊天页（原有行为，钉住） */
    await sweep();
    await ev(`(function(){
      XZ.behaviorOf('c0').letterMode='page';
      XZ.data.letters=[{id:'AUTOL',from:'ta',kind:'proactive',cid:'c0',text:'自动摊开这封。',t:Date.now(),read:false}];
      XZ.flush(); XZ.touch();
      var c=XZ.mailCfg('c0'); c.pushOn=true; c.pushPct=100;
      XZ.maybePushLetter('c0',0); return true;
    })()`);
    ok('① 当面摊开：信纸挂上来了', await until(`document.querySelector('.sheet .letter-full')`, 4000));
    ok('① 当面摊开这一层没有 backTo（人就站在聊天页）', await ev(`!document.querySelector('.ov')._backTo`));
    await ev(`document.querySelector('.sheet-back').click()`);
    await sleep(600);
    const r1 = await ev(`({hash:location.hash, sheet:!!document.querySelector('.sheet'), cx:!!document.querySelector('.view.cx')})`);
    ok('① 点返回回到聊天页', r1.cx && !r1.sheet, JSON.stringify(r1));

    /* ② 聊天里点「点开看」→ 摊开 → 返回 → 聊天页 */
    await sweep();
    await ev(`(function(){
      XZ.behaviorOf('c0').letterMode='chat';
      XZ.data.letters=[{id:'ROW L'.replace(' ',''),from:'ta',kind:'proactive',cid:'c0',text:'列表里点开这封。',t:Date.now(),read:false}];
      XZ.data.chats.c0.msgs.push({id:'m9',from:'system',text:'阿甲 给你寄来一封信 · 点开看',letter:'ROWL',t:Date.now()});
      XZ.flush(); XZ.touch(); return true;
    })()`);
    ok('② 聊天里那行来信在', await until(`document.querySelector('.msg.sys-letter[data-letter="ROWL"]')`, 4000));
    await ev(`document.querySelector('.msg.sys-letter[data-letter="ROWL"]').click()`);
    ok('② 跳到信箱并把信摊开', await until(`location.hash==='#/letter' && !!document.querySelector('.sheet .letter-full')`, 4000));
    ok('② 这一层记着起跳页是聊天页', await ev(`(function(){
      var ov=document.querySelector('.ov'); return !!ov && (ov._backTo==='' || ov._backTo==='#/home');
    })()`));
    await ev(`document.querySelector('.sheet-back').click()`);
    await sleep(700);
    const r2 = await ev(`({hash:location.hash, sheet:!!document.querySelector('.sheet'), cx:!!document.querySelector('.view.cx'), lt:!!document.querySelector('.view.lt')})`);
    ok('② 点返回回到聊天页（不是留在信箱）', r2.cx && !r2.lt && !r2.sheet, JSON.stringify(r2));
    ok('② 落点是聊天页根 hash', r2.hash === '#/home' || r2.hash === '', JSON.stringify(r2));
    ok('② 读完这封已标已读', await ev(`(function(){var l=XZ.letterById('ROWL');return !!l && l.read===true})()`));

    /* ③ 来信横幅点开 → 返回 → 聊天页 */
    await sweep();
    await ev(`(function(){
      XZ.behaviorOf('c0').letterMode='page';
      XZ.mailDeliver('横幅这条路的信。','proactive',{cid:'c0'}); return true;
    })()`);
    ok('③ 横幅挂上来了', await until(`document.querySelectorAll('.fg-stack .fg').length>0`, 4000));
    const bid = await ev(`(function(){
      var fs=[].slice.call(document.querySelectorAll('.fg-stack .fg'));
      var el=fs.filter(function(x){return /阿甲/.test(x.textContent||'')})[0]||fs[0];
      if(!el) return '';
      el.click(); return 'ok';
    })()`);
    ok('③ 真点横幅', bid === 'ok');
    ok('③ 跳到信箱并把信摊开', await until(`location.hash==='#/letter' && !!document.querySelector('.sheet .letter-full')`, 4000));
    await ev(`document.querySelector('.sheet-back').click()`);
    await sleep(700);
    const r3 = await ev(`({hash:location.hash, sheet:!!document.querySelector('.sheet'), cx:!!document.querySelector('.view.cx'), lt:!!document.querySelector('.view.lt')})`);
    ok('③ 点返回回到聊天页', r3.cx && !r3.lt && !r3.sheet, JSON.stringify(r3));

    /* ④ 反向对照：信箱列表里点开 → 返回 → 仍留在信箱 */
    await ev(`(function(){
      XZ.data.letters=[{id:'INBOX1',from:'ta',kind:'proactive',cid:'c0',text:'列表里这封。',t:Date.now(),read:false}];
      XZ.flush(); XZ.touch(); XZ.go('letter'); return true;
    })()`);
    ok('④ 进了信箱页', await until(`location.hash==='#/letter' && !!document.querySelector('.mail-row[data-id="INBOX1"]')`, 5000));
    await ev(`document.querySelector('.mail-row[data-id="INBOX1"]').click()`);
    ok('④ 列表点开摊出信纸', await until(`!!document.querySelector('.sheet .letter-full')`, 4000));
    ok('④ 这一层没有 backTo（不是跳过来看的）', await ev(`!document.querySelector('.ov')._backTo`));
    await ev(`document.querySelector('.sheet-back').click()`);
    await sleep(600);
    const r4 = await ev(`({hash:location.hash, sheet:!!document.querySelector('.sheet'), lt:!!document.querySelector('.view.lt')})`);
    ok('④ 点返回仍留在信箱', r4.lt && !r4.sheet && r4.hash === '#/letter', JSON.stringify(r4));

    ok('全程无控制台异常', errs.length === 0, errs.join(' | ').slice(0, 220));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { srv.close(); } catch (e) {}
  }

  console.log('\n' + (fail ? 'FAIL' : 'PASS') + '：' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('量具炸了：', e); process.exit(1); });
