/* ===========================================================
   _smoke_dist_assets.cjs — 部署产物：资源戳 ＋ 字卡库真机路径（自起 8827）
   ------------------------------------------------------------
   真因（2026-12-04 荣耀 50 · Edge「字卡库无法显示」）：
     `?v=` 只跟产品号走，而 deploy.yml 每次 push 都重出 dist。补推一次没抬号
     的提交 ⇒ js 内容变了、URL 没变 ⇒ 设备上 Service Worker 按路径 cache-first
     （cacheKey 摘掉 v）把旧 core.js 喂给新 view-cards.js ⇒
     「这一页没打开：t.drawerCfg is not a function」（minify 后 XZ 叫 t）。
   两道闸：
     · tools/build-dist.cjs 的 stampDistAssets：dist 的 index.html / sw.js
       盖一枚**每次构建都不同**的秒级时间戳（比产品号大、单调递增）；
     · sw.js 安装期预缓存改 cache:'reload'：不吃 GitHub Pages 十分钟的
       HTTP 缓存，装进壳的就是这一次部署的字节。
   ⚠ 别把这两条退回「?v= 跟产品号走」+「c.add(裸 URL)」：那正是本 bug 的来路。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const PORT = 8827;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-dist-assets-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;

function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

function build() {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'build-dist.cjs')], { cwd: ROOT, encoding: 'utf8' });
  const out = String(r.stdout || '') + String(r.stderr || '');
  const m = out.match(/资源戳 v=(\d+)/);
  if (!m) throw new Error('构建没报出资源戳：' + out.slice(-400));
  return { stamp: m[1], out };
}

(async () => {
  /* ---------- 静态：两道闸都在源码里 ---------- */
  const stampSrc = fs.readFileSync(path.join(ROOT, 'tools', 'asset-stamp.cjs'), 'utf8');
  const buildSrc = fs.readFileSync(path.join(ROOT, 'tools', 'build-dist.cjs'), 'utf8');
  const apkBuildSrc = fs.readFileSync(path.join(ROOT, 'android-app', 'tools', 'sync-dist.mjs'), 'utf8');
  const syncWebSrc = fs.readFileSync(path.join(ROOT, 'android-app', 'sync-web.mjs'), 'utf8');
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'shell-manifest.json'), 'utf8'));
  const srcHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  ok('asset-stamp.cjs 有 stampDistAssets（唯一实现）', /function\s+stampDistAssets\s*\(/.test(stampSrc));
  ok('戳是秒级时间戳（单调递增的前提）', /Math\.floor\(\s*now\s*\/\s*1000\s*\)/.test(stampSrc));
  ok('index.html 全量核对没漏盖', /没盖到戳/.test(stampSrc) && /replace\(\/\\\?v=\\d\+\/g/.test(stampSrc));
  ok('sw.js 的 VER 也被盖同一枚戳', /xz-v/.test(stampSrc) && /assertDistVersion/.test(stampSrc));
  ok('网页构建调共用实现', /require\('\.\/asset-stamp\.cjs'\)/.test(buildSrc) && /stampDistAssets\(OUT\)/.test(buildSrc));
  ok('APK 构建也调共用实现（不许再各写一套）',
    /asset-stamp\.cjs/.test(apkBuildSrc) && /stampDistAssets\(dist\)/.test(apkBuildSrc));
  ok('搬进 APK 前有 ?v=/VER 自洽闸门', /assertDistVersion\('sync-web'/.test(syncWebSrc));
  /* 2026-12-06：预缓存那段改成先取 key（const key = cacheKey(u)）再 new Request(key, …)，
     两形等价；判据两种都认，别让一次等价改写变成假红。 */
  const precacheReload = /const\s+key\s*=\s*cacheKey\(u\)/.test(swSrc)
    ? /new\s+Request\(\s*key\s*,\s*\{\s*cache\s*:\s*['"]reload['"]\s*\}\s*\)/.test(swSrc)
    : /new\s+Request\(\s*cacheKey\(u\)\s*,\s*\{\s*cache\s*:\s*['"]reload['"]\s*\}\s*\)/.test(swSrc);
  ok('安装期预缓存走 cache:reload', precacheReload);
  ok('VER 仍是 xz-v<数字>（reqV > myV 的数值判据）', /const\s+VER\s*=\s*'xz-v\d+';/.test(swSrc));
  const srcV = [...srcHtml.matchAll(/\?v=(\d+)/g)].map(m => m[1]);
  ok('源码 index.html 的 ?v= 仍等于清单 assetVersion', srcV.length > 0 && srcV.every(v => v === String(manifest.assetVersion)),
    'v=' + manifest.assetVersion);

  /* ---------- 构建：每次一枚新戳 ---------- */
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const first = build();
  await sleep(1100);
  const second = build();
  ok('构建报出资源戳', /^\d{9,}$/.test(second.stamp), 'v=' + second.stamp);
  ok('戳比产品资源号大（旧壳 reqV>myV 会回源）', Number(second.stamp) > Number(manifest.assetVersion),
    second.stamp + ' > ' + manifest.assetVersion);
  ok('连着两次构建戳不同（同一天补推也不会复用 URL）', first.stamp !== second.stamp,
    first.stamp + ' → ' + second.stamp);

  const distHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
  const distSw = fs.readFileSync(path.join(DIST, 'sw.js'), 'utf8');
  const distV = [...distHtml.matchAll(/\?v=(\d+)/g)].map(m => m[1]);
  ok('dist/index.html 里的 ?v= 全部同号', distV.length > 0 && distV.every(v => v === second.stamp),
    distV.length + ' 处');
  ok('dist 的戳与源码资源号不同（真盖过）', second.stamp !== String(manifest.assetVersion));
  const swVer = (distSw.match(/const\s+VER\s*=\s*'xz-v(\d+)'/) || [])[1];
  ok('dist/sw.js 的 VER 与 index.html 同号', swVer === second.stamp, 'xz-v' + swVer);
  /* 素材原片目录只作源码仓留档：整棵拷进产物会白占 APK（2026-12-08）。 */
  const srcDirShipped = fs.existsSync(path.join(DIST, 'assets', 'winter', '_src'));
  ok('素材原片目录 _src 不进部署产物', !srcDirShipped,
    srcDirShipped ? 'dist/assets/winter/_src 还在' : '');

  /* ---------- 运行期：压缩产物上真开一次字卡库 ---------- */
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: DIST, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; }
      catch (e) { await sleep(150); }
    }
    await sleep(400);
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej));
    let list = [];
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list.length) break; } catch (e) {} await sleep(200); }
    const page = list.find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map(), errors = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text + ' :: ' + expr.slice(0, 120));
      return r.result.result.value;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: BASE + '?_dist_assets=' + Date.now() });
    for (let i = 0; i < 80; i++) {
      if (await ev(`typeof XZ==='object'&&!!document.querySelector('.view.cx')`).catch(() => false)) break;
      await sleep(150);
    }
    await ev(`XZ.splash.hide()`);
    await ev(`(function(){var x=document.querySelector('.hello-x');if(x)x.click();var b=document.querySelector('#boot');if(b)b.remove();})()`);
    ok('压缩产物里 XZ.drawerCfg 是函数', await ev(`typeof XZ.drawerCfg==='function'`));
    ok('页面引的 core.js 带本次资源戳', await ev(`performance.getEntriesByType('resource').some(function(e){return /\\/js\\/core\\.js\\?v=${second.stamp}$/.test(e.name)})`));

    await ev(`XZ.go('cards')`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('.view.lib')`).catch(() => false)) break;
      await sleep(120);
    }
    ok('字卡库在压缩产物上正常打开', await ev(`!!document.querySelector('.view.lib')`));
    ok('没有「这一页没打开」', await ev(`!/这一页没打开/.test(document.body.textContent)`),
      String(await ev(`(document.querySelector('.vbody .empty')||{}).textContent||''`)).slice(0, 60));
    ok('三本书的页签都在', (await ev(`document.querySelectorAll('.lib-tab').length`)) >= 3);

    /* 反向对照：把新 API 拿掉（＝设备上那份旧 core.js），页面就该说出用户截图那句。
       证明这条判据真能抓「新模块 + 旧内核」这一族，不是摆设。 */
    await ev(`XZ.go('home')`);
    await sleep(600);
    await ev(`(function(){try{delete XZ.drawerCfg}catch(e){}})()`);
    await ev(`XZ.go('cards')`);
    await sleep(1500);
    const broke = await ev(`(document.querySelector('.vbody .empty')||{}).textContent||''`);
    ok('删掉 API 后同一路径真的会报错（判据有效）', /这一页没打开/.test(broke) && /drawerCfg/.test(broke), broke.slice(0, 60));
    ok('全程无脚本异常', errors.length === 0, JSON.stringify(errors.slice(0, 2)));

    console.log('\n==== _smoke_dist_assets : ' + pass + ' PASS / ' + fail + ' FAIL ====');
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    setTimeout(() => { try { server.kill(); } catch (e) {} try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }, 400);
  }
  if (fail) process.exitCode = 1;
})().catch(e => { console.error('FATAL', e); process.exitCode = 1; });
