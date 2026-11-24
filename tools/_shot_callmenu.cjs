/* 顶栏通话菜单截图（2026-11-21）：点右上角那枚话筒，两行「语音通话 / 视频通话」
   是不是就排在它正下方（用户圈的那一格）。日/夜各一张，另打菜单矩形与两行文案。
   跑法：node tools/_shot_callmenu.cjs */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8798, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-callmenu-' + Date.now());
const OUT = path.join(ROOT, '_shots');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=393,800', 'about:blank'], { stdio: 'ignore' });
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
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 800, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 80; i++) { const ok = await ev(`!!document.querySelector('.view.cx')`).catch(() => false); if (ok) break; await sleep(150); }
    for (let i = 0; i < 80; i++) { const gone = await ev(`(function(){var b=document.getElementById('boot');return !b || b.classList.contains('hide') || getComputedStyle(b).opacity==='0' || b.style.display==='none';})()`).catch(() => false); if (gone) break; await sleep(150); }
    await sleep(400);
    /* 公告卡与深夜那一问都先关掉，别抢画面（跟 _shot_profile_bar 同一个坑） */
    await ev(`(function(){var b=document.querySelector('.confirm [data-r="off"]');if(b)b.click();return 1;})()`);
    await ev(`(function(){var x=document.querySelector('.hello .hello-x');if(x)x.click();return 1;})()`);
    await sleep(600);

    const shot = async (name) => {
      const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      if (s.result && s.result.data) {
        const out = path.join(OUT, name);
        fs.writeFileSync(out, Buffer.from(s.result.data, 'base64'));
        console.log('截图 →', out);
      }
    };

    /* 日：摊开菜单 */
    await ev(`document.querySelector('[data-act="call"]').click()`);
    await sleep(400);
    const info = await ev(`(function(){
      var b = document.querySelector('[data-act="call"]').getBoundingClientRect();
      var m = document.querySelector('#cxCallMenu').getBoundingClientRect();
      var lb = [].map.call(document.querySelectorAll('#cxCallMenu .mm-i'), function(x){return x.textContent.trim();});
      return { btn:[Math.round(b.left),Math.round(b.top),Math.round(b.width),Math.round(b.height)],
               menu:[Math.round(m.left),Math.round(m.top),Math.round(m.width),Math.round(m.height)],
               gap:Math.round(m.top - b.bottom), rightDelta:Math.round(m.right - b.right), rows:lb,
               open:!document.querySelector('#cxCallMenu').hidden };
    })()`);
    console.log('菜单状态：' + JSON.stringify(info));
    await shot('_callmenu_day.png');

    /* 夜：同一枚菜单 */
    await ev(`XZ.data.settings.theme='night'; XZ.applyTheme(); 1`);
    await sleep(500);
    await shot('_callmenu_night.png');
    await ev(`XZ.data.settings.theme='glass'; XZ.applyTheme(); 1`);
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    await sleep(300);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
