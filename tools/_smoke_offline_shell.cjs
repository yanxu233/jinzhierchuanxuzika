/* 离线壳专项：首次装壳后断网、升级装壳后断网各重载一次。
   自起可控静态服务器，只在响应里抬高 ?v= / VER，不改仓库文件。 */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-offline-shell-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const verMatch = swSrc.match(/const\s+VER\s*=\s*'xz-v(\d+)'/);
if (!verMatch) throw new Error('读不到 sw.js 版本');
let assetVer = Number(verMatch[1]);
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };

function startServer(port) {
  const server = http.createServer((req, res) => {
    let rel;
    try {
      const p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      rel = p === '/' ? 'index.html' : p.replace(/^\/+/, '');
    } catch (e) { res.writeHead(400); res.end(); return; }
    const full = path.resolve(ROOT, rel);
    if (full !== ROOT && !full.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
    fs.readFile(full, (err, buf) => {
      if (err) { res.writeHead(404); res.end(); return; }
      let body = buf;
      if (rel === 'index.html') body = Buffer.from(buf.toString('utf8').replace(/\?v=\d+/g, '?v=' + assetVer));
      else if (rel === 'sw.js') body = Buffer.from(buf.toString('utf8').replace(/const\s+VER\s*=\s*'xz-v\d+'/, "const VER = 'xz-v" + assetVer + "'"));
      res.writeHead(200, { 'Content-Type': MIME[path.extname(rel)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(body);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port || 0, '127.0.0.1', () => resolve(server));
  });
}

function stopServer(server) {
  return new Promise(resolve => {
    server.close(() => resolve());
    if (server.closeAllConnections) server.closeAllConnections();
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  let server = await startServer();
  const PORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });
  const errors = [];
  let ws;

  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails || {};
        errors.push((d.text || 'exception') + ' :: ' + ((d.exception && d.exception.description) || ''));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });

    const waitApp = async label => {
      for (let i = 0; i < 80; i++) {
        const v = await ev(`({hasXZ:typeof XZ!=='undefined',view:document.body.dataset.view,stage:!!document.querySelector('#stage .view')})`).catch(() => null);
        if (v && v.hasXZ && v.view === 'chuanxun' && v.stage) return v;
        await sleep(150);
      }
      throw new Error(label + ' 超时');
    };
    const waitCache = async ver => {
      for (let i = 0; i < 80; i++) {
        if (await ev(`caches.keys().then(ks=>ks.indexOf(${JSON.stringify(ver)})>=0)`).catch(() => false)) return true;
        await sleep(150);
      }
      return false;
    };

    await send('Page.navigate', { url: BASE });
    await waitApp('首次在线');
    await ev(`navigator.serviceWorker.ready`);
    await waitCache('xz-v' + assetVer);
    await new Promise(r => setTimeout(r, 300));
    const firstCache = await ev(`(async()=>{const ks=await caches.keys();const c=await caches.open(ks[0]);const rs=await c.keys();return {keys:ks,core:rs.some(r=>r.url.endsWith('/js/core.js')),versioned:rs.filter(r=>r.url.includes('?v=')).length};})()`);
    ok('首次安装已缓存裸 SHELL 路径', firstCache.core === true && firstCache.versioned === 0, JSON.stringify(firstCache));

    await stopServer(server); server = null;
    await send('Page.reload', { ignoreCache: true });
    const firstOffline = await waitApp('首次离线重载');
    ok('首次装壳后断网仍能打开聊天页', firstOffline.hasXZ && firstOffline.view === 'chuanxun', JSON.stringify(firstOffline));

    assetVer++;
    server = await startServer(PORT);
    await send('Page.navigate', { url: BASE + '?upgrade=' + Date.now() });
    await waitApp('升级在线');
    await ev(`navigator.serviceWorker.getRegistration().then(r=>r&&r.update())`);
    const newVer = 'xz-v' + assetVer;
    ok('升级版 SHELL 已安装', await waitCache(newVer), newVer);
    await new Promise(r => setTimeout(r, 300));
    await stopServer(server); server = null;
    await send('Page.reload', { ignoreCache: true });
    const upgradeOffline = await waitApp('升级后离线重载');
    ok('升级装壳后断网仍能打开聊天页', upgradeOffline.hasXZ && upgradeOffline.view === 'chuanxun', JSON.stringify(upgradeOffline));
    ok('全程无脚本异常', errors.length === 0, JSON.stringify(errors.slice(0, 3)));

    console.log('\n==== _smoke_offline_shell : ' + pass + ' PASS / ' + fail + ' FAIL ====');
  } catch (e) {
    fail++;
    console.log('  FAIL  量具异常：' + (e && e.message ? e.message : e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { if (server) server.close(); } catch (e) {}
    setTimeout(() => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }, 300);
    process.exitCode = fail ? 1 : 0;
  }
})();
