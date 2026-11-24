/* ===========================================================
   _ab_compare.cjs — 改前 / 改后 并排对照图
   跑法：node tools/_ab_compare.cjs
   做法：同一页截两次——
     · before：临时注入一张样式表，把这一轮改掉的数值**改回旧值**
     · after ：现状
        然后用 Python(PIL) 拼成一张左右对照图，落在 _shots/ab/。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8786, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ab-' + Date.now());
const OUT = path.join(ROOT, '_shots', 'ab');
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* 改回旧值的样式表：只回退这一轮动过的地方，其余照现状 */
const OLD_CSS = `
:root{--title-size:22px !important;--radius-paper:18px !important;--pane-pad:20px 20px 16px !important;--page-pad:18px !important;--chat-f:14.5px !important;--chat-lh:1.62 !important;--chat-bubble-pad:10px 14px !important;--chat-note-f:10px !important;--chat-sys-f:11px !important;}
html{--f-sans:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif !important;}
.lt-paper,.gp-hero,.bx-hero,.dl-card,.lt-title{box-shadow:var(--shadow-2) !important;}
.lib-list::before,.gp-chap::before,.bx-shop::before,.bx-zone::before{background:var(--tint) !important;}
.seg button.on,.lib-tab.on,.stk-books button.on,.pk-chip.on,.lib-catpick button.on,.cd-chips button.on,.gift-cats button.on,.pf-span.sel,.ds-day.sel{box-shadow:var(--shadow-1),inset 0 0 0 1px var(--ice) !important;}
`;

const PAGES = [
  { r: 'cards', name: '字卡库' },
  { r: 'letter', name: '写信' }
];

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
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const shots = [];
    for (const p of PAGES) {
      for (const mode of ['before', 'after']) {
        const tok = String(Date.now()) + Math.random();
        await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/' + p.r });
        for (let i = 0; i < 80; i++) { const ok = await ev(`location.search.indexOf(${JSON.stringify(tok)})>=0 && typeof XZ==='object' && !!document.querySelector('.view')`); if (ok) { await sleep(400); break; } await sleep(150); }
        await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');return 1;})()`);
        await sleep(600);
        if (mode === 'before') {
          await ev(`(function(){var st=document.createElement('style');st.textContent=${JSON.stringify(OLD_CSS)};document.head.appendChild(st);return 1;})()`);
          await sleep(500);
        }
        const s = await send('Page.captureScreenshot', { format: 'png' });
        const file = path.join(OUT, p.name + '_' + mode + '.png');
        fs.writeFileSync(file, Buffer.from(s.result.data, 'base64'));
        shots.push({ page: p.name, mode, file });
        console.log('拍到 ' + p.name + ' ' + mode);
      }
    }
    fs.writeFileSync(path.join(OUT, 'shots.json'), JSON.stringify(shots, null, 2));
  } catch (e) { console.log('异常：' + (e && e.message)); }
  finally { try { if (ws) ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} }
})();
