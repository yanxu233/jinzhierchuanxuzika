/* MiniMax 语音截图：聊天里的小喇叭 + 齿轮设置面板 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8798, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-mmshot-' + Date.now());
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
    await sleep(500);

    /* 造局面：开语音、假 Key、给这一位绑音色，补几条 TA 消息 */
    await ev(`(function(){
      XZ.MiniMax.set({on:true,key:'sk-xxxx',voiceByCid:{}});
      XZ.MiniMax.setVoice(XZ.contactId(),'female-qn-qingse');
      XZ.push('ta','今天天气很好，想和你说一句很长很长的话，你可以慢慢读。',{},XZ.contactId());
      XZ.push('me','好呀，我在听。',{},XZ.contactId());
      XZ.push('ta','那我就说了：我很开心，真的。',{},XZ.contactId());
      XZ.touch(); return 1;
    })()`);
    await sleep(500);
    let s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    if (s.result && s.result.data) { fs.writeFileSync(path.join(OUT, 'minimax-chat.png'), Buffer.from(s.result.data, 'base64')); console.log('聊天小喇叭 →', path.join(OUT, 'minimax-chat.png')); }

    /* 设置面板 */
    await ev(`XZ.MiniMax.openPanel(); 1`); await sleep(400);
    s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    if (s.result && s.result.data) { fs.writeFileSync(path.join(OUT, 'minimax-panel.png'), Buffer.from(s.result.data, 'base64')); console.log('设置面板 →', path.join(OUT, 'minimax-panel.png')); }
  } catch (e) { console.log('异常：' + (e && e.stack || e)); }
  finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
