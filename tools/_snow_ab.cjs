/* ===========================================================
   _snow_ab.cjs — 雪要不要去蓝：四张对照（白天/夜里 × 现在/银灰雪）
   跑法：node tools/_snow_ab.cjs
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8797;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-snowab-' + Date.now());
const OUT = path.join(ROOT, '_shots', 'snow_ab');
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'], { stdio: 'ignore' });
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
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const nav = async (hash) => {
      const tok = String(Date.now()) + Math.random();
      await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/' + hash });
      for (let i = 0; i < 80; i++) { const ok = await ev(`location.search.indexOf(${JSON.stringify(tok)})>=0 && typeof XZ==='object' && !!document.querySelector('.view')`); if (ok) { await sleep(400); break; } await sleep(150); }
      await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');return 1;})()`);
      await sleep(800);
    };

    await nav('home');
    await ev(`localStorage.clear()`);

    const VARIANTS = [
      { key: 'A_blue', css: '' },
      { key: 'B_silver', css: 'html{--ice:#b7bcc0;--ice-soft:rgba(183,188,192,.16)}' }
    ];
    const MODES = [
      { key: 'day', set: 'XZ.data.settings.theme="glass";XZ.applyTheme();' },
      { key: 'night', set: 'XZ.data.settings.theme="night";XZ.applyTheme();' }
    ];
    for (const mode of MODES) {
      for (const v of VARIANTS) {
        await nav('home');
        await ev(`(function(){${mode.set} return 1;})()`);
        await sleep(400);
        await ev(`(function(){${mode.set} return 1;})()`);
        await sleep(900);
        await ev(`(function(){${mode.set} ${v.css ? 'var st=document.createElement("style");st.textContent=' + JSON.stringify(v.css) + ';document.head.appendChild(st);' : ''} return 1;})()`);
        await sleep(900);
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        if (shot.result && shot.result.data) fs.writeFileSync(path.join(OUT, mode.key + '_' + v.key + '.png'), Buffer.from(shot.result.data, 'base64'));
        console.log('拍到 ' + mode.key + '_' + v.key);
      }
    }
  } catch (e) { console.log('异常：' + (e && e.message)); }
  finally { try { if (ws) ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} }
})();
