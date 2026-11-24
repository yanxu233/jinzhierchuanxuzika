/* 顶栏抽屉入口量具（2026-11-20）
   守一条口径：只有聊天页左上那枚 .cx-fab[data-act="menu"] 能开侧边栏；
   其余整页（字卡库/写信/抽字符/经期/精神体/占卜/联系人/周边/柜子/一起听）
   顶栏都不许再摆这枚钮，也不留它的监听。
   用法：node tools/_smoke_topbar_menu.cjs */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

let PORT = 0;
const URL_BASE = 'http://127.0.0.1:8766/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-topbar-' + Date.now());
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
let okN = 0, failN = 0;
function pass(cond, name) { if (cond) { okN++; console.log('  ok  ' + name); } else { failN++; console.log('  FAIL ' + name); } }

(async () => {
  const rootDir = path.join(__dirname, '..');
  let server = null, reuse = false;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: 8766, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    reuse = probe.indexOf('序字卡') >= 0 && probe.indexOf('spirit.js') >= 0;
  } catch (e) { reuse = false; }
  if (!reuse) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(rootDir, p);
      if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    const srvPort = 8766;
    await new Promise(r => server.listen(srvPort, '127.0.0.1', r));
  } else { console.log('  (复用 8766 上已有的本项目 dev server)'); }

  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    const tok = 'tb' + Date.now() + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: URL_BASE + '?_ms=' + tok });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) break;
      await sleep(150);
    }
    await sleep(500);

    console.log('\n[1] 聊天页：唯一入口仍在左上');
    pass(await ev(`document.querySelectorAll('button[data-act="menu"]').length`) === 1, '全页只有一枚菜单钮');
    pass(await ev(`!!document.querySelector('.cx-fab[data-act="menu"]')`), '它是聊天页左上那枚圆钮');
    pass(await ev(`(function(){var b=document.querySelector('.cx-fab[data-act="menu"]');var r=b.getBoundingClientRect();return r.left<80 && r.top<120})()`), '位置在左上');
    await ev(`document.querySelector('.cx-fab[data-act="menu"]').click(); 1`);
    await sleep(250);
    pass(await ev(`!!document.querySelector('.drawer-ov .drawer')`), '点它照旧开侧边栏');
    await ev(`document.querySelector('.drawer-ov').click(); 1`);
    await sleep(250);

    console.log('\n[2] 其余整页：一律不摆');
    const routes = ['cards', 'glyph', 'letter', 'period', 'spirit?cid=c0', 'divine', 'profile?cid=c0', 'box', 'cabinet', 'player', 'box/log'];
    for (const r of routes) {
      await ev(`location.hash = '#/${r}'; 1`);
      await sleep(450);
      const n = await ev(`document.querySelectorAll('button[data-act="menu"]').length`).catch(() => -1);
      const mounted = await ev(`!!document.querySelector('#app .view')`).catch(() => false);
      pass(n === 0 && mounted, '#/' + r + ' 无菜单钮且页面正常（钮数 ' + n + '）');
    }

    console.log('\n[3] 运行期');
    pass(errs.length === 0, '无 JS 异常' + (errs.length ? '：' + errs.slice(0, 2).join(' | ') : ''));
    console.log('\n合计 ' + okN + ' ok / ' + failN + ' fail');
    ws.close();
  } catch (e) {
    failN++; console.error('量具自身出错：' + (e && e.stack || e));
  } finally {
    try { chrome.kill(); } catch (e) {}
    if (server) { try { server.close(); } catch (e) {} }
    await sleep(300);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(failN ? 1 : 0);
})();
