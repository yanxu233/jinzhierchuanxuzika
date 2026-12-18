/* ===========================================================
   _smoke_drawer_brand.cjs — 侧边栏顶部字标与版本（2026-12-16）
   跑法：node tools/_smoke_drawer_brand.cjs
   守：
     A 静态：字标是可点按钮（data-k="brand"，楷体字标＋折角字卡小标＋版本胶囊），
       点击切到 XZ.openVersion；版本面板有「检查更新／拉取更新」接线（probe / refresh）。
     B 运行期：抽屉顶字标真点 → 抽屉收、版本更新面板开出；自动问一次线上版号；
       点「检查更新」再问一次；点「拉取更新」调到 updateCheck.refresh 并报正在拉取；
       反向：probe 回 newer 时状态写「线上已有新版 vX」并亮 is-newer；零异常。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.DBR_PORT) || 8837;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-drawer-brand-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra !== undefined ? '  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

(function staticChecks() {
  const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  ok('S1 顶字标是可点 button（data-k="brand"），只留无衬线「序字卡」＋v版本（读 XZ.VERSION），无最左矢量标',
    /<button class="dw-brand" type="button" data-k="brand"/.test(app) &&
    /<b>序字卡<\/b><small>v' \+ XZ\.esc\(ver\)/.test(app) &&
    app.indexOf('dw-brand-mark') < 0 &&
    /var ver = XZ\.VERSION \|\| '0\.1\.0'/.test(app));
  ok('S2 点字标收抽屉并开版本更新面板',
    /var dwBrand = ovl\.querySelector\('\.dw-brand'\)/.test(app) &&
    /XZ\.closeDrawer\(\);[\s\S]{0,120}XZ\.openVersion\(\)/.test(app));
  ok('S3 版本面板里带检查更新／拉取更新：容器、两按钮、probe 与 refresh 接线',
    app.indexOf('id="verUpd"') >= 0 && app.indexOf('id="verUpdSt"') >= 0 &&
    app.indexOf('id="verUpdChk"') >= 0 && app.indexOf('id="verUpdPull"') >= 0 &&
    /XZ\.updateCheck\.probe\(function \(st, v\)/.test(app) &&
    /updPull\.addEventListener\('click'[\s\S]{0,260}XZ\.updateCheck\.refresh\(\)/.test(app));
  ok('S4 CSS：v463 现代两行字标（无衬线粗字＋小号版本行，无矢量小标/胶囊）；版本面板更新卡有样式',
    /v463 · 侧边栏顶部字标重排/.test(css) &&
    /\.dw-brand b\{[\s\S]{0,180}font-family:var\(--f-sans\)/.test(css) &&
    /\.dw-brand small\{[\s\S]{0,280}background:none/.test(css) &&
    !/\.dw-brand-mark/.test(css) &&
    /v447 · 版本更新面板里的检查更新与拉取更新/.test(css) &&
    /\.ver-upd\{/.test(css) && /\.ver-upd-acts\{/.test(css));
})();

let getJSON;
function httpGet(url) {
  return new Promise((res, rej) => {
    http.get(url, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => res(s)); }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
    const ext = path.extname(fp).toLowerCase();
    const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
      '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' }[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
    fs.createReadStream(fp).pipe(res);
  }).listen(PORT, '127.0.0.1');
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) { try { await httpGet(BASE); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /index\.html|127\.0\.0\.1/.test(t.url || '')) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('没有可连的页面');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); let exceptions = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') exceptions.push(JSON.stringify(m.params && m.params.exceptionDetails || {}).slice(0, 200));
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.error) throw new Error('CDP ' + JSON.stringify(r.error));
      const rr = r.result || {};
      if (rr.exceptionDetails) throw new Error('页面异常 ' + JSON.stringify(rr.exceptionDetails.exception || rr.exceptionDetails));
      return rr.result ? rr.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: BASE });

    let ready = false;
    for (let i = 0; i < 100; i++) {
      ready = await ev(`typeof XZ==='object' && !!XZ.openDrawer && !!XZ.openVersion && document.readyState==='complete' && !!document.querySelector('.view')`).catch(() => false);
      if (ready) break;
      await sleep(150);
    }
    if (!ready) throw new Error('页面没起来');
    await sleep(500);
    await ev(`(function(){var ss=['.hello','.hello-ov','.hello-note','.confirm'];ss.forEach(function(s){document.querySelectorAll(s).forEach(function(e){e.remove()});});return 1;})()`);
    await sleep(150);

    console.log('\n[1] 顶字标：真点开版本更新面板');
    await ev(`XZ.openDrawer(); 1`); await sleep(320);
    const brand = await ev(`(function(){
      var b=document.querySelector('.dw-top .dw-quickrow .dw-brand');
      if(!b) return null;
      var bb=b.querySelector('b'), sm=b.querySelector('small'), mk=b.querySelector('svg');
      var cs=b?getComputedStyle(bb):null;
      var r=b.getBoundingClientRect();
      return {tag:b.tagName, k:b.dataset.k, title:b.getAttribute('title'), name:bb?bb.textContent:'',
        ver:sm?sm.textContent:'', svg:!!mk, w:Math.round(r.width), h:Math.round(r.height),
        font:cs?cs.fontFamily:'', fs:cs?cs.fontSize:'', fw:cs?cs.fontWeight:'',
        smBg:sm?getComputedStyle(sm).backgroundColor:'', cur:getComputedStyle(b).cursor};
    })()`);
    ok('顶行最左是 button.dw-brand[data-k="brand"]（序字卡＋版本号，无最左矢量小标）',
      brand && brand.tag === 'BUTTON' && brand.k === 'brand' && brand.name === '序字卡' &&
      brand.ver === 'v' + (await ev('XZ.VERSION')) && !brand.svg && brand.w > 40 && brand.h > 16, brand);
    ok('字标是现代无衬线粗字＋两行 lockup：无衬线 17px/600、版本行无胶囊底、可点指针',
      brand && /-apple-system|PingFang|Noto Sans|YaHei|sans/i.test(brand.font) && brand.fs === '17px' &&
      brand.fw === '600' && brand.smBg === 'rgba(0, 0, 0, 0)' && brand.cur === 'pointer', brand);
    if (process.env.XZ_SHOT) {
      fs.mkdirSync(path.join(ROOT, '_shots/probe'), { recursive: true });
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      if (shot.result && shot.result.data) fs.writeFileSync(path.join(ROOT, '_shots/probe/drawer_brand_430.png'), Buffer.from(shot.result.data, 'base64'));
    }

    await ev(`(function(){
      window.__probes=0; window.__pulls=0;
      XZ.updateCheck.probe=function(cb){ window.__probes++; cb('same', XZ.VERSION); };
      XZ.updateCheck.refresh=function(){ window.__pulls++; };
      return 1;
    })()`);
    await ev(`document.querySelector('.dw-brand').click(); 1`);
    await sleep(700);
    const panel = await ev(`(function(){
      var ov=document.querySelector('.ov'); var hd=ov&&ov.querySelector('.sheet-hd');
      var st=document.querySelector('#verUpdSt'), chk=document.querySelector('#verUpdChk'), pull=document.querySelector('#verUpdPull');
      return {drawer:!!document.querySelector('.drawer-ov'), title:hd?hd.textContent.trim():'',
        card:!!document.querySelector('#verUpd'), st:st?st.textContent:'', chk:chk?chk.textContent:'',
        pull:pull?pull.textContent:'', probes:window.__probes||0};
    })()`);
    ok('真点字标：抽屉收起，打开「版本更新」面板', !panel.drawer && panel.title.indexOf('版本更新') >= 0 && panel.card, panel);
    ok('面板顶部更新卡自动查了一次线上版号（same → 已是最新版本）',
      panel.probes >= 1 && panel.st.indexOf('已是最新版本') >= 0 && panel.chk && panel.pull, panel);

    console.log('\n[2] 检查更新 / 拉取更新');
    const before = await ev('window.__probes');
    await ev(`document.querySelector('#verUpdChk').click(); 1`); await sleep(120);
    ok('点「检查更新」再问一次线上版号', (await ev('window.__probes')) === before + 1);
    await ev(`document.querySelector('#verUpdPull').click(); 1`); await sleep(120);
    const pullSt = await ev(`(function(){return {pulls:window.__pulls||0, st:document.querySelector('#verUpdSt').textContent, hint:document.querySelector('#verUpdHint').textContent};})()`);
    ok('点「拉取更新」调到 updateCheck.refresh 并报正在拉取',
      pullSt.pulls === 1 && pullSt.st.indexOf('正在拉取新版') >= 0 && pullSt.hint.indexOf('别退出') >= 0, pullSt);

    console.log('\n[3] 反向：probe 回 newer');
    await ev(`XZ.closeSheet(); 1`); await sleep(260);
    await ev(`(function(){ XZ.updateCheck.probe=function(cb){ cb('newer','9.9.9'); }; XZ.openVersion(); return 1; })()`);
    await sleep(420);
    const newer = await ev(`(function(){var st=document.querySelector('#verUpdSt');return {st:st?st.textContent:'', hot:!!(st&&st.classList.contains('is-newer')), hint:document.querySelector('#verUpdHint').textContent};})()`);
    ok('newer 态：写「线上已有新版 v9.9.9」并亮 is-newer，提示点拉取更新',
      newer.st.indexOf('线上已有新版 v9.9.9') >= 0 && newer.hot && newer.hint.indexOf('拉取更新') >= 0, newer);

    await ev(`XZ.closeSheet(); 1`); await sleep(160);
    ok('零页面异常', exceptions.length === 0, exceptions.slice(0, 2));
  } catch (e) {
    fail++; console.log('  FAIL 异常：' + (e && e.stack || e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    console.log('\n==== ' + pass + ' ok / ' + fail + ' FAIL ====');
    setTimeout(() => process.exit(fail ? 1 : 0), 200);
  }
})();
