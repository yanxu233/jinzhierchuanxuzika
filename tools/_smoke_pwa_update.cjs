/* 序字卡 · 「加到桌面的网页拉不到新版」量具（2026-12-04）
   用户实报：ios 和安卓，浏览器网页添加到桌面使用的总是拉取最新版失败，
   没有版本更新的提示。真起一枚 Service Worker 复现，不是静态看代码：
   ① 基线：SW 接管后本页 = dist 里的版本，壳缓存里有一代 xz-v*；
   ② 模拟「那次部署只换了 js/version.js，index.html 的 ?v= 与 version.json 都没变」
      （线上 2026-12-04 就是这个混合态）→ check() 必须认出线上新号（js/version.js 兜底）；
   ③ 公告卡开着时 check() 不弹，点「确认进入」之后**自己弹**（挂着的一版，不等 30 分钟）；
   ④ 点「立即刷新」→ 落到刚部署的新版，且壳缓存里那份 js/version.js 也是新字节。
   用法：node tools/_smoke_pwa_update.cjs   （需要先 npm run build，它读 dist/） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'dist');
const TMP = path.join(os.tmpdir(), 'xz-pwa-' + Date.now());
const PORT = 8987, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-pwa-prof-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (x !== undefined ? ' → ' + JSON.stringify(x) : '')); } };

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

function copyTree(src, dst) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const n of fs.readdirSync(src)) copyTree(path.join(src, n), path.join(dst, n));
  } else { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); }
}

(async () => {
  if (!fs.existsSync(SRC)) { console.log('没有 dist/，先 npm run build'); process.exit(1); }
  console.log('[0] 源码口径');
  {
    const uc = fs.readFileSync(path.join(ROOT, 'js/update-check.js'), 'utf8');
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    ok('版号两个来源：version.json ＋ js/version.js 取新的', /fetchJsVer/.test(uc) && /js\/version\.js'/.test(uc) && /isNewer\(bv, av\)/.test(uc));
    ok('js/version.js 按 minify 后的 .VERSION= 认字（不认 XZ.VERSION）', /\\\.VERSION\\s\*=\\s\*/.test(uc) && !/window\.XZ\.VERSION\\s\*=/.test(uc));
    ok('刷新前清壳（xz-v*）', /function purgeShell/.test(uc) && /\^xz-v/.test(uc) && /caches\.delete/.test(uc));
    ok('刷新前用 reload 把本页 JS/CSS 各抓一遍', /function warmFresh/.test(uc) && /cache: 'reload'/.test(uc));
    ok('断网不清壳（reload 前先看 navigator.onLine）', /navigator\.onLine === false/.test(uc));
    ok('弹不出来就挂着，不按次数撒手', /pendingVer/.test(uc) && /function kickPending/.test(uc) && !/BUSY_TRIES/.test(uc));
    ok('sw 把 reload 传下去（绕过 HTTP 缓存）', /request\.cache === 'reload' \? 'reload'/.test(sw));
  }
  copyTree(SRC, TMP);
  const localVer = (fs.readFileSync(path.join(TMP, 'js/version.js'), 'utf8').match(/\.VERSION\s*=\s*['"]([^'"]+)['"]/) || [])[1];
  const stamped = (fs.readFileSync(path.join(TMP, 'index.html'), 'utf8').match(/version\.js\?v=(\d+)/) || [])[1];
  console.log('基线版本 ' + localVer + ' · index ?v=' + stamped);

  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = decodeURIComponent(u.pathname);
    if (p === '/') p = '/index.html';
    const f = path.join(TMP, p);
    if (!f.startsWith(TMP)) { res.writeHead(403); res.end(); return; }
    fs.readFile(f, (e, buf) => {
      if (e) { res.writeHead(404); res.end('404'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'max-age=600' });
      res.end(buf);
    });
  });
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));

  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-proxy-server',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  const exceptions = [];
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params && m.params.exceptionDetails && m.params.exceptionDetails.text);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const waitFor = async (expr, t) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (t || 12000)) { try { if (await ev(expr)) return true; } catch (e) {} await sleep(220); }
      return false;
    };
    await send('Runtime.enable'); await send('Page.enable');

    const dismissHello = async () => {
      for (let i = 0; i < 26; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('.hello-ok');if(b)b.click();return !document.querySelector('.hello')})()`);
        if (gone) return true;
        await sleep(250);
      }
      return false;
    };

    console.log('\n[1] 基线：SW 接管');
    await send('Page.navigate', { url: BASE });
    await sleep(1500);
    await waitFor('!!(window.XZ && XZ.updateCheck)', 12000);
    ok('页面起来了', await ev('!!(window.XZ && XZ.VERSION)'));
    const regd = await waitFor('navigator.serviceWorker.getRegistration().then(function(r){return !!r})', 12000);
    ok('SW 已注册', regd);
    /* 头一次加载不受控；重开一次让壳接管，并把「安装那一代」缓存下来 */
    await dismissHello();
    await send('Page.navigate', { url: BASE });
    await sleep(1800);
    await waitFor('!!(window.XZ && XZ.updateCheck)', 12000);
    const ctrl = await waitFor('!!navigator.serviceWorker.controller', 15000);
    ok('SW 已接管本页（壳缓存生效）', ctrl);
    ok('本页版本 = dist 里的版本', (await ev('XZ.VERSION')) === localVer, await ev('XZ.VERSION'));
    const cachesNow = await ev('caches.keys()');
    ok('壳缓存里有一代 xz-v*', Array.isArray(cachesNow) && cachesNow.some(k => /^xz-v/.test(k)), cachesNow);

    console.log('\n[2] 部署只换了 js/version.js（version.json 故意不换）');
    const NEW = localVer.replace(/\.(\d+)$/, (m, n) => '.' + (+n + 1));
    const vsrc = fs.readFileSync(path.join(TMP, 'js/version.js'), 'utf8');
    fs.writeFileSync(path.join(TMP, 'js/version.js'), vsrc.replace(/(\.VERSION\s*=\s*)(['"])[^'"]+\2/, (m, a, q) => a + q + NEW + q));
    const vjson = JSON.parse(fs.readFileSync(path.join(TMP, 'version.json'), 'utf8'));
    ok('服务端：version.json 仍是旧号（混合部署的现场）', vjson.ver === localVer, vjson);
    const r = await ev('XZ.updateCheck.check()');
    await sleep(1200);
    const st = await ev('XZ.updateCheck.state()');
    ok('check() 回 newer', r === 'newer', r);
    ok('线上号取自 js/version.js（' + NEW + '）', st && st.remote === NEW, st);

    console.log('\n[3] 公告卡开着：先挂住，读完就弹');
    /* 开一张公告卡占住 busy()，再触发一次 */
    await ev(`(function(){
      var old = document.querySelector('.hello');
      if (old) old.parentNode.removeChild(old);
      var d = document.createElement('div'); d.className = 'hello';
      d.innerHTML = '<div class="hello-card"><button class="hello-ok">确认进入</button></div>';
      d.querySelector('.hello-ok').addEventListener('click', function () { d.parentNode && d.parentNode.removeChild(d); });
      document.body.appendChild(d); return 1;
    })()`);
    await ev('localStorage.removeItem("xz-upd-skip")');
    await ev(`XZ.updateCheck.show('${NEW}')`);
    await sleep(1500);
    ok('公告卡开着时没弹', !(await ev(`(function(){var m=document.getElementById('xzUpd');return !!(m&&!m.hidden)})()`)));
    ok('挂起里记着这一版', (await ev('XZ.updateCheck.state().pending')) === NEW, await ev('XZ.updateCheck.state()'));
    await dismissHello();
    const popped = await waitFor(`(function(){var m=document.getElementById('xzUpd');return !!(m&&!m.hidden&&getComputedStyle(m).display!=='none')})()`, 8000);
    ok('点掉公告后自己弹出来（不用等 30 分钟）', popped);

    console.log('\n[4] 立即刷新：壳清掉、真落到新版');
    await ev(`document.querySelector('#xzUpd [data-upd="go"]').click()`);
    const landed = await waitFor(`!!(window.XZ && XZ.VERSION === '${NEW}')`, 22000);
    ok('刷新后本页 = 刚部署的 ' + NEW, landed, await ev('window.XZ && XZ.VERSION'));
    ok('刷新地址带 ?v= 时间戳', /[?&]v=\d+/.test(String(await ev('location.search'))), await ev('location.href'));
    const left = await ev('caches.keys()');
    const cachedVer = await ev(`caches.keys().then(function(ks){
      return Promise.all(ks.map(function(k){
        return caches.open(k).then(function(c){return c.match('js/version.js')}).then(function(r){return r?r.text():''});
      }));
    }).then(function(ts){
      for (var i=0;i<ts.length;i++){ var m=/\\.VERSION\\s*=\\s*['"]([^'"]+)['"]/.exec(ts[i]||''); if(m) return m[1]; }
      return '';
    })`);
    ok('壳缓存里那份 js/version.js 也换成了新版（旧字节不再发）', cachedVer === NEW, { after: left, cachedVer: cachedVer });

    console.log('\n[5] 零异常');
    ok('全程没有未捕获异常', exceptions.length === 0, exceptions.slice(0, 3));
  } catch (e) {
    fail++;
    console.log('  ✗ 量具崩了：' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
