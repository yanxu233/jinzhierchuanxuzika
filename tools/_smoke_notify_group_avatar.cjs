/* ===========================================================
   _smoke_notify_group_avatar.cjs — 群聊通知头像（2×2 拼格）真浏览器量具
   跑法：node tools/_smoke_notify_group_avatar.cjs  （自带静态服 + Chrome CDP）

   量两件：① 群没传群头像时，通知载荷带的是现场合成的 128×128 PNG，
             不是空头像、也不是默认人形；② 拼格真能被浏览器解码出来。
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8767;
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-gava-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(n, c, e) { if (c) { pass++; console.log('  PASS  ' + n + (e ? '  ' + e : '')); } else { fail++; console.log('  FAIL  ' + n + (e ? '  ' + e : '')); } }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
  const f = path.join(ROOT, rel === '/' ? 'index.html' : rel);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  let chrome = null;
  try {
    chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0',
      '--user-data-dir=' + PROFILE, 'about:blank'], { stdio: 'ignore' });
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port, path: p }, (r) => {
        let s = ''; r.on('data', (d) => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40 && !list; i++) { try { list = await getJSON('/json/list'); } catch (e) { await sleep(200); } }
    const page = list.find((t) => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(String((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_g=' + Date.now() + '#/home' });
    for (let i = 0; i < 100; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!XZ.data && !!XZ.notify && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(300); break; }
      await sleep(100);
    }
    ok('页面起得来', await ev(`!!XZ.notify && !!XZ.data`));

    /* 声音/震动三档：APK 味儿（stub XZ.native）才露出，点一下落 settings。 */
    await ev(`(function(){
      window.__nativeStub = { available:true, permCache:function(){return 'granted';},
        notify:function(){}, ask:function(){return Promise.resolve('granted');},
        keepAvailable:false };
      window.__oldNative = XZ.native;
      XZ.native = window.__nativeStub;
      XZ.openNotifySettings();
      return true;
    })()`);
    await sleep(250);
    ok('APK 里露出声音/震动三档', await ev(`document.querySelectorAll('#stNotifyMode button').length === 3`));
    await ev(`(function(){
      var b = document.querySelector('#stNotifyMode button[data-mode="silent"]');
      b.click(); return true;
    })()`);
    ok('点静音写进 settings', await ev(`XZ.data.settings.notifyMode === 'silent'`));
    ok('选中态跟着切过去', await ev(`document.querySelector('#stNotifyMode button[data-mode="silent"]').classList.contains('on')`));
    await ev(`(function(){ XZ.closeSheet(); return true; })()`);

    await ev(`(function(){
      var cv = document.createElement('canvas'); cv.width = cv.height = 8;
      var cx = cv.getContext('2d');
      cx.fillStyle = '#e05c5c'; cx.fillRect(0,0,8,8); var red = cv.toDataURL('image/png');
      cx.fillStyle = '#5c8ce0'; cx.fillRect(0,0,8,8); var blue = cv.toDataURL('image/png');
      XZ.data.contacts[0].avatar = red;
      if (!XZ.data.contacts[1]) XZ.data.contacts.push({ id:'c1', name:'乙', avatar:blue });
      else XZ.data.contacts[1].avatar = blue;
      XZ.data.contacts.push({ id:'gT', kind:'group', name:'测试群', members:[{id:'c0',name:'甲'},{id:'c1',name:'乙'}] });
      window.__cap = [];
      var old = XZ.native;
      XZ.native = { available:true, permCache:function(){return 'granted';}, notify:function(o){ window.__cap.push(o); } };
      window.__oldNative = old;
      XZ.notify.bg({ title:'测试群', body:'群消息', cid:'gT', src:'chat' });
      return true;
    })()`);
    await sleep(500);
    const shot = await ev(`(function(){
      var p = window.__cap && window.__cap[0];
      if (!p || !p.avatar) return null;
      return new Promise(function(res){
        var im = new Image();
        im.onload = function(){ res({ len:p.avatar.length, w:im.naturalWidth, h:im.naturalHeight,
          head:p.avatar.slice(0,22), title:p.title }); };
        im.onerror = function(){ res(null); };
        im.src = p.avatar;
      });
    })()`);
    ok('群通知拿到了头像载荷', !!shot, JSON.stringify(shot));
    ok('群头像是 PNG dataURL', !!(shot && shot.head === 'data:image/png;base64,'));
    ok('群头像真能解码成 128×128 位图', !!(shot && shot.w === 128 && shot.h === 128), shot && shot.w + 'x' + shot.h);
    ok('群通知标题仍是群名（带【聊天】前缀）', !!(shot && shot.title === '【聊天】测试群'), shot && shot.title);
    ok('控制台无异常', errs.length === 0, errs.join(' | ').slice(0, 200));
  } finally {
    try { if (chrome) chrome.kill(); } catch (e) {}
    server.close();
    for (let i = 0; i < 8; i++) {
      try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) { await sleep(150); }
    }
  }
  console.log('\n' + (fail ? 'FAIL ' + fail + ' / ' : 'ALL PASS ') + pass);
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error(e); try { server.close(); } catch (x) {} process.exitCode = 1; });
