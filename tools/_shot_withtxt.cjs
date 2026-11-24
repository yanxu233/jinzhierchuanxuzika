/* 视觉验收：真实聊天流里发一条「文字＋表情包」，截屏看气泡是否完整 */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-shot-withtxt-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp', '.woff2': 'font/woff2' };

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
  const server = await serve();
  const SPORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + SPORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  let PORT = 0;
  for (let i = 0; i < 100 && !PORT; i++) {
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
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  let id = 0; const waits = new Map();
  ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
  const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.error) throw new Error('CDP ' + JSON.stringify(r.error));
    if (r.result && r.result.exceptionDetails) throw new Error('EVAL ' + JSON.stringify(r.result.exceptionDetails).slice(0, 500));
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: false });

  const token = Date.now();
  await send('Page.navigate', { url: BASE + '?_shot=' + token + '#/chat' });
  for (let i = 0; i < 120; i++) {
    const okp = await ev(`typeof XZ === 'object' && !!document.getElementById('chatList') && typeof XZ.push === 'function'`);
    if (okp) break;
    await sleep(150);
  }
  await sleep(500);

  const info = await ev(`(function(){
    localStorage.clear();
    var b = document.getElementById('boot');
    if (b) b.remove();
    if (XZ.splash && XZ.splash.hide) XZ.splash.hide();
    var G = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="500" height="420"><rect width="500" height="420" fill="#f5e6c8"/><text x="60" y="240" font-size="120" fill="#333">喵</text></svg>');
    XZ.data.chats = {};
    var c = XZ.chat('c0');
    c.msgs = [];
    XZ.push('me', '宝宝', { kind:'image', imgKind:'sticker', media:'k1', inline:G });
    XZ.push('ta', '今天路过那家店的时候突然想起你', { kind:'image', imgKind:'sticker', media:'k2', inline:G });
    c.msgs.forEach(function(m){ m.t = Date.now() - 60000; });
    document.dispatchEvent(new CustomEvent('xz:data'));
    return { n: c.msgs.length, hasList: !!document.querySelector('#chatList .msg') };
  })()`);
  console.log('injected', JSON.stringify(info));
  await sleep(900);

  const boxes = await ev(`(function(){
    var out = [];
    document.querySelectorAll('#chatList .msg').forEach(function(row){
      var bub = row.querySelector('.msg-bubble'); if (!bub) return;
      var img = row.querySelector('img');
      var br = bub.getBoundingClientRect();
      out.push({
        bub: {w:+br.width.toFixed(1), h:+br.height.toFixed(1), x:+br.left.toFixed(1)},
        img: img ? (function(){ var r = img.getBoundingClientRect(); return {w:+r.width.toFixed(1), h:+r.height.toFixed(1), rightOver:+(r.right-br.right).toFixed(1), bottomOver:+(r.bottom-br.bottom).toFixed(1)}; })() : null
      });
    });
    return out;
  })()`);
  console.log('boxes', JSON.stringify(boxes, null, 1));

  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const sp = path.join(ROOT, '_shots', '_shot_withtxt.png');
  fs.mkdirSync(path.dirname(sp), { recursive: true });
  fs.writeFileSync(sp, Buffer.from(shot.result.data, 'base64'));
  console.log('shot -> ' + sp);

  ws.close();
  try { chrome.kill(); } catch (e) {}
  server.close();
  process.exit(0);
})().catch(e => { console.error('ERR', e && e.stack || e); process.exit(1); });
