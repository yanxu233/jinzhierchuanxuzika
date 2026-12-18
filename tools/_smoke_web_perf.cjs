/* 网页首屏按需加载与 GitHub Pages 产物闸门。 */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8766;
const BASE = (process.env.XZ_URL || `http://127.0.0.1:${PORT}/index.html`).split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-web-perf-' + Date.now());
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let pass = 0, fail = 0;

function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

function getJSON(port, p) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: p }, r => {
      let s = '';
      r.on('data', d => { s += d; });
      r.on('end', () => { try { resolve(JSON.parse(s)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

function startServer() {
  const server = http.createServer((req, res) => {
    let rel = decodeURIComponent(req.url.split('?')[0]);
    if (rel === '/') rel = '/index.html';
    const file = path.resolve(ROOT, '.' + rel);
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end('not found'); return;
    }
    const ext = path.extname(file);
    const type = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, '127.0.0.1', () => resolve(server));
  });
}

process.on('exit', () => {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  let server = null;
  try {
    const up = await fetch(BASE).then(r => r.ok).catch(() => false);
    if (!up && !process.env.XZ_URL) server = await startServer();
  } catch (e) { server = await startServer(); }

  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(120);
    }
    let targets = null;
    for (let i = 0; i < 40 && !targets; i++) {
      try { targets = await getJSON(port, '/json/list'); } catch (e) {}
      if (!targets) await sleep(150);
    }
    const page = (targets || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });

    let id = 0;
    const waits = new Map(), errors = [], requests = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value || a.description || '').join(' '));
    });
    const send = (method, params = {}) => new Promise(resolve => {
      const mid = ++id;
      waits.set(mid, resolve);
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
    const ev = async expression => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      return r.result && r.result.result ? r.result.result.value : null;
    };
    const until = async (expression, ms = 10000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        try { if (await ev(expression)) return true; } catch (e) {}
        await sleep(80);
      }
      return false;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true, screenWidth: 430, screenHeight: 900 });
    await send('Page.navigate', { url: BASE + '?webperf=' + Date.now() + '#/home' });
    if (!await until(`window.XZ && document.querySelector('#chatList')`, 15000)) throw new Error('聊天页未启动');
    await ev(`XZ.splash.hide();var b=document.getElementById('boot');if(b)b.remove();true`);

    const initial = await ev(`({
      eager:[...document.scripts].filter(s=>s.src).length,
      eagerOtherView:[...document.scripts].filter(s=>s.src && /\\/view-/.test(s.src) && !/view-chuanxun\\.js/.test(s.src)).length,
      lazyViews:[...document.scripts].filter(s=>s.dataset.lazySrc && /\\/view-[^/]+\\.js/.test(s.dataset.lazySrc)).length,
      lazyCore:[...document.scripts].filter(s=>s.dataset.lazySrc && /\\/(cardio|divine)\\.js/.test(s.dataset.lazySrc)).length,
      resources:performance.getEntriesByType('resource').filter(r=>r.initiatorType==='script').length
    })`);
    /* 判据是「除首页外的 view-* 一个都不在首屏」，不是数 eager 的绝对条数：
       核心模块这几年一路加，eager 从 23 涨到 40+，写死 <=26 会一直假红
       （2026-12-08 加 changelog-head.js 时当场撞上；去掉它也照样 40>26）。 */
    ok('非主页视图已从首屏脚本中拆出', initial.lazyViews >= 8 && initial.eagerOtherView === 0, JSON.stringify(initial));
    ok('导入导出、牌库内核未在首屏下载',
      initial.lazyCore === 2 && !requests.some(u => /\/(cardio|divine)\.js/.test(u)), JSON.stringify(initial));
    ok('简体首屏不下载繁体转换表', !requests.some(u => /\/js\/lang-table\.js/.test(u)));
    ok('简体首屏不下载信箱视图', !requests.some(u => /\/js\/view-letter\.js/.test(u)));
    /* 2026-12-08：公告的「这次改了什么」只读预生成的 1KB 摘要，不再拉整本
       changelog（400KB+）。这条同时守两件事：整本没在首屏请求、摘要确实在。 */
    ok('首屏不下载整本更新记录（公告只取摘要）',
      !requests.some(u => /\/js\/changelog\.js/.test(u)) &&
      requests.some(u => /\/js\/changelog-head\.js/.test(u)),
      requests.filter(u => /changelog/.test(u)).join(','));
    ok('公告摘要已就绪且与当前版本同号',
      (await ev(`!!(window.XZ && XZ.CHANGELOG_HEAD && XZ.CHANGELOG_HEAD.v === XZ.VERSION)`)) === true);

    await ev(`location.hash='#/letter';true`);
    if (!await until(`XZ.view==='letter' && XZ.ViewLetter && document.querySelector('.lt-paper')`)) throw new Error('信箱懒加载失败');
    ok('进入信箱时才取视图脚本', requests.some(u => /\/js\/view-letter\.js/.test(u)));

    await ev(`XZ.lang.set('t');true`);
    if (!await until(`XZ.lang && XZ.lang.on() === true`, 15000)) throw new Error('繁体语言包加载失败');
    ok('选择繁体时才下载转换表', requests.some(u => /\/js\/lang-table\.js/.test(u)));
    ok('繁体模式仍保持存档简体原文', await ev(`XZ.lang.norm('回覆') === '回复'`));

    await ev(`Promise.all([XZ.preloadRoute('cards'),XZ.preloadRoute('divine')])`);
    ok('进入对应页面时才加载的两个内核可用',
      await ev(`!!(XZ.io && XZ.divineCardOf)`) &&
      requests.some(u => /\/js\/cardio\.js/.test(u)) &&
      requests.some(u => /\/js\/divine\.js/.test(u)));

    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    ok('版本资源走缓存优先', /url\.searchParams\.has\('v'\)/.test(sw) && /caches\.match\(cacheKey\(req\)\)/.test(sw));
    const runtime = ['index.html', 'manifest.json', 'sw.js', ...fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js')).map(f => 'js/' + f), ...fs.readdirSync(path.join(ROOT, 'css')).filter(f => f.endsWith('.css')).map(f => 'css/' + f)];
    const rooted = runtime.filter(f => {
      const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
      return /["']\/(?:js|css|assets)\//.test(s);
    });
    ok('运行时没有项目根绝对路径', rooted.length === 0, rooted.join(','));
    ok('全程无控制台异常', errors.length === 0, JSON.stringify(errors));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    if (server) await new Promise(resolve => server.close(resolve));
  }
  console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FAIL', e.stack || e.message); process.exit(1); });
