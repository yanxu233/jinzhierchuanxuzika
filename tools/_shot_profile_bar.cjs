/* 联系人主页顶栏截图（2026-11-20 夜）：确认那排玩卡钮整块撤掉后，
   顶栏只剩左 × / 右日历两枚，中轴不留空壳。跑法：node tools/_shot_profile_bar.cjs */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8799, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-pfbar-' + Date.now());
const OUT = path.join(ROOT, '_shots');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 80; i++) { const ok = await ev(`!!document.querySelector('.view.cx')`).catch(() => false); if (ok) break; await sleep(150); }
    for (let i = 0; i < 80; i++) { const gone = await ev(`(function(){var b=document.getElementById('boot');return !b || b.classList.contains('hide') || getComputedStyle(b).opacity==='0' || b.style.display==='none';})()`).catch(() => false); if (gone) break; await sleep(150); }
    await sleep(400);
    /* 深夜那一问会盖住页面：先关掉（跟 _smoke_spirit 同一个坑） */
    await ev(`(function(){var b=document.querySelector('.confirm [data-r="off"]');if(b)b.click();return 1;})()`);
    await sleep(200);
    /* 冷启动一律回聊天页（boot 抹 hash），站内切过去 */
    await ev(`location.hash='#/profile?cid=c0'; 1`); await sleep(600);
    for (let i = 0; i < 60; i++) { const ok = await ev(`!!document.querySelector('.view.pfpage')`).catch(() => false); if (ok) break; await sleep(120); }
    await sleep(500);
    const bar = await ev(`(function(){
      var b = document.querySelector('.pf-bar');
      return { baracts: !!document.querySelector('.pf-baracts'),
        tbN: b ? b.querySelectorAll('.tb').length : -1,
        title: (b && b.querySelector('.tb-title')) ? b.querySelector('.tb-title').textContent : '' };
    })()`);
    console.log('顶栏状态：' + JSON.stringify(bar));
    const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    if (s.result && s.result.data) {
      const out = path.join(OUT, '_pf_bar.png');
      fs.writeFileSync(out, Buffer.from(s.result.data, 'base64'));
      console.log('截图 →', out);
    }
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    await sleep(300);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
