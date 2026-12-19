/* 电台页现状截图：默认/展开更多/收藏模式/播放中/320/夜间。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..'); const PORT = 8793;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-shot-radio-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp); const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' }); fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-first-run',
    '--no-default-browser-check', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
    let list = null; for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) throw new Error('JS ' + (r.result.exceptionDetails.exception || {}).description); return r.result && r.result.result ? r.result.result.value : undefined; };
    const waitFor = async (expr, ms) => { const end = Date.now() + (ms || 6000); while (Date.now() < end) { if (await ev(expr).catch(() => false)) return true; await sleep(120); } return false; };
    const clearOv = async () => { for (let i = 0; i < 40; i++) { const had = await ev(`(function(){
      var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);
      document.querySelectorAll('[class^="xz-upd"]').forEach(function(n){if(n.parentNode)n.parentNode.removeChild(n);});
      var c=document.querySelector('.confirm');if(c&&c.parentNode)c.parentNode.removeChild(c);
      var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);
      try{XZ.splash&&XZ.splash.hide&&XZ.splash.hide();}catch(e){}
      return !!h;})()`).catch(() => false); if (had) { await sleep(600); return; } await sleep(100); } };
    const shot = async name => {
      await clearOv(); await sleep(300);
      const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      if (s.result && s.result.data) { fs.writeFileSync(path.join(ROOT, '_shots', name), Buffer.from(s.result.data, 'base64')); console.log('出图 ' + name); }
      else console.log('截图失败 ' + name);
    };
    if (!fs.existsSync(path.join(ROOT, '_shots'))) fs.mkdirSync(path.join(ROOT, '_shots'));
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    const tok = 'shr' + Date.now();
    await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/home' });
    await waitFor(`location.search.indexOf('${tok}')>=0 && !!document.querySelector('.view.cx')`, 12000); await sleep(400); await clearOv();
    await ev(`XZ.go('radio');1`); await waitFor(`!!document.querySelector('.view.rd-page')`, 8000); await sleep(300); await clearOv();
    await shot('radio_now_idle.png');
    /* 滚动到顶部之外，看下半页 */
    await ev(`window.scrollTo(0, 700);1`); await sleep(200);
    await shot('radio_now_mid.png');
    await ev(`window.scrollTo(0, 0);1`); await sleep(150);
    /* 展开更多设置 */
    await ev(`document.querySelector('#rdMore').click();1`); await sleep(200);
    await shot('radio_now_more.png');
    await ev(`document.querySelector('#rdMore').click();1`); await sleep(100);
    /* 播放中 */
    await ev(`document.querySelector('#rdPlay').click();1`); await sleep(1200);
    await shot('radio_now_playing.png');
    await ev(`document.querySelector('#rdPlay').click();1`); await sleep(100);
    /* 320 窄屏 */
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: true }); await sleep(250);
    await shot('radio_now_320.png');
    /* 夜间 */
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true }); await sleep(200);
    await ev(`document.documentElement.setAttribute('data-theme','night');1`); await sleep(250);
    await shot('radio_now_night.png');
  } catch (e) { console.error('FATAL', e.stack || e); }
  finally { try { if (ws) ws.close(); } catch (e) {} try { chrome.kill('SIGKILL'); } catch (e) {} try { server.close(); } catch (e) {} try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }
})();
