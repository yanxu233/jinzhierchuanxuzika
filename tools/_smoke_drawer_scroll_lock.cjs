/* 序字卡 · 侧边栏竖向滚动手势不被侧滑抢走（2026-12-26）
   用户：「为什么在侧边栏滑动页面会莫名其妙往回拉？」
   病根：attachDrawerSwipe 的方向锁先看 mx < -6 就接管横向——竖向滑动起手时手指
   略向左偏（复现：dx=-11、dy=-11，或 dx=-7、dy=-4），抽屉被当侧滑拉走几 px，
   preventDefault 把列表原生滚动掐掉，松手又回弹到 0，看着就是「莫名往回拉」。
   守：
     S 静态：方向锁先判纵向（ay>8 且压过横向即交回列表）；横向要 ≥12px 且
       压过纵向 1.2 倍才接管；旧的「先看 mx>=-6」顺序不再存在。
     R 运行期（430×900 真触摸输入）：抽屉塞 40 位联系人让 .dw-clist 可滚；
       斜向起手（-11,-11）后继续竖向滑 → 抽屉无内联 transform、列表 scrollTop
       真滚起来、松手不回弹不关闭；反向对照：纯左滑仍把抽屉关掉。
       源码与 XZ_ROOT=dist 双跑。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const SRC = path.resolve(__dirname, '..');
const ROOT = path.resolve(process.env.XZ_ROOT || SRC);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-drawer-scroll-lock-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra !== undefined ? '  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });
function getJSON(port, p) {
  return new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, r => {
    let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej));
}

(function staticChecks() {
  const app = fs.readFileSync(path.join(SRC, 'js/app.js'), 'utf8');
  const css = fs.readFileSync(path.join(SRC, 'css/muse-views.css'), 'utf8');
  ok('S1 方向锁先判纵向：竖向压过横向且过 8px 就交回列表滚动',
    /var ax = Math\.abs\(mx\), ay = Math\.abs\(my\);/.test(app) &&
    /if \(ay > 8 && ay > ax\) \{ tracking = false; return; \}/.test(app));
  ok('S2 横向要真占优才接管：≥12px 且横向压过纵向 1.2 倍',
    /if \(ax < 12 \|\| ax < ay \* 1\.2\) return;/.test(app));
  ok('S3 旧的「先看 mx>=-6 就拖」顺序不再存在',
    !/if \(Math\.abs\(my\) > Math\.abs\(mx\) && Math\.abs\(my\) > 8\) \{ tracking = false; return; \}\s*if \(mx >= -6\) return;\s*dragging = true;/.test(app));
  ok('S4 抽屉/列表的滚动与手势口径不动：.drawer touch-action:pan-y、嵌套列表可滚',
    /\.drawer\{background:var\(--bg\);touch-action:pan-y\}/.test(css) &&
    /\.dw-clist\{[\s\S]{0,300}overflow-y:auto/.test(css));
})();

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : ext === '.json' ? 'application/json' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' }); fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON(devPort, '/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('没有可连的页面');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html#/home' });
    for (let i = 0; i < 120; i++) {
      if (await ev(`typeof XZ==='object' && !!document.querySelector('.view.cx')`).catch(() => false)) break;
      await sleep(150);
    }
    await sleep(400);
    await ev(`(function(){
      var st=document.createElement('style');
      st.textContent='.confirm,#boot,.hello,.hello-card,.hello-upd,.toast-stack{display:none!important}';
      document.head.appendChild(st);
      var cs=[]; for(var i=0;i<40;i++) cs.push({id:'c'+i,name:'联系人 '+i,sign:'',avatar:''});
      XZ.data.contacts=cs; XZ.data.activeChat='c0'; XZ.data.chats={}; if(XZ.flush)XZ.flush(); if(XZ.touch)XZ.touch(); return true;})()`);
    await sleep(400);
    await ev(`XZ.openDrawer(); true`); await sleep(450);
    const geo = await ev(`(function(){
      var l=document.querySelector('.dw-clist'), r=l.getBoundingClientRect();
      return {sh:l.scrollHeight, ch:l.clientHeight, top:l.scrollTop,
        x:Math.round(r.left+r.width/2), y:Math.round(r.top+r.height/2)};
    })()`);
    ok('R0 抽屉联系人列表可滚（40 位撑出滚动区）', geo && geo.sh > geo.ch + 200, geo);

    const touch = (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    /* ① 斜向起手（复现病根：dx=-11, dy=-11）后继续竖向滑：修前老代码在第一步就
          以 mx=-11<-6 接管，transform=-11、preventDefault，列表 scrollTop 纹丝不动。 */
    await touch('touchStart', geo.x + 50, geo.y); await sleep(16);
    await touch('touchMove', geo.x + 39, geo.y - 11); await sleep(120);
    const early = await ev(`(function(){var d=document.querySelector('.drawer'), l=document.querySelector('.dw-clist');
      return {t:d.style.transform, top:l.scrollTop};})()`);
    for (let y = geo.y - 30; y >= geo.y - 150; y -= 24) {
      await touch('touchMove', geo.x + 42, y); await sleep(16);
    }
    await sleep(200);
    const mid = await ev(`(function(){var d=document.querySelector('.drawer'), l=document.querySelector('.dw-clist');
      return {t:d.style.transform, top:l.scrollTop};})()`);
    await touch('touchEnd', geo.x + 42, geo.y - 150); await sleep(160);
    const after = await ev(`(function(){var d=document.querySelector('.drawer'), l=document.querySelector('.dw-clist');
      return {t:d.style.transform, top:l.scrollTop, open:!!document.querySelector('.drawer-ov')};})()`);
    ok('R1 斜向起手不把抽屉拉偏（无内联 transform，不抢横向）', early && early.t === '', early);
    ok('R2 继续竖滑：原生列表真滚起来（scrollTop 增长）', mid && mid.top > 40, mid);
    ok('R3 松手：抽屉仍开着、无回弹残留位移', after && after.open && after.t === '' && after.top > 40, after);
    await ev(`XZ.closeDrawer(); true`);
    for (let i = 0; i < 20 && await ev(`!!document.querySelector('.drawer-ov')`); i++) await sleep(80);
    await sleep(120);

    /* ② 反向对照：纯横向左推仍能关闭抽屉 */
    await ev(`XZ.openDrawer(); true`);
    await sleep(450);
    await touch('touchStart', 300, 400); await sleep(16);
    for (let x = 280; x >= 40; x -= 25) { await touch('touchMove', x, 400); await sleep(16); }
    await touch('touchEnd', 40, 400);
    for (let i = 0; i < 20 && await ev(`!!document.querySelector('.drawer-ov')`); i++) await sleep(80);
    ok('R4 反向对照：横向左推仍能关掉抽屉', await ev(`!document.querySelector('.drawer-ov')`));
    ok('R5 零异常', errors.length === 0, errors.slice(0, 2).join(' | '));
  } catch (e) {
    fail++; console.error('  BOOM ' + (e && e.stack || e));
  } finally {
    console.log('\n=== ' + pass + ' PASS / ' + fail + ' FAIL ===');
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    process.exit(fail ? 1 : 0);
  }
})();
