/* 实际渲染用的字：CDP CSS.getPlatformFontsForNode
   查每个角色（标题/正文/仿宋/等宽）最后落到哪个真实字体。
   重点：Windows 上「Songti SC / FangSong」多半没有，会掉到 SimSun，
   而 SimSun 没有真粗体——浏览器只能合成，合成出来的粗体发虚，就是「不高级」的来源。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8787, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-font-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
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
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('DOM.enable'); await send('CSS.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/cards' });
    await sleep(2000);
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');return 1;})()`);
    await sleep(800);

    const targets = await ev(`(function(){
      var out=[];
      function add(sel,role){
        var el=document.querySelector(sel); if(!el) return;
        out.push({sel:sel, role:role, text:(el.textContent||'').trim().slice(0,10)});
      }
      add('.tb-title','顶栏标题(衬线 15 w600)');
      add('.lib-book','页标题(衬线 22 w600)');
      add('.lib-book small','页副标(sans)');
      add('.lib-row .tx','列表正文(sans 13.5)');
      add('.hint','小字说明(sans 10.5)');
      add('.lib-stamp','等宽小戳');
      return out;
    })()`);

    const doc = await send('DOM.getDocument', { depth: -1 });
    for (const t of targets) {
      const node = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: t.sel });
      if (!node.result || !node.result.nodeId) { console.log(t.role + ' → 找不到'); continue; }
      const fonts = await send('CSS.getPlatformFontsForNode', { nodeId: node.result.nodeId });
      const list = (fonts.result && fonts.result.fonts) || [];
      const names = list.map(f => f.familyName + (f.glyphCount ? '(' + f.glyphCount + ')' : '')).join(' ＋ ') || '（无字形）';
      console.log(t.role.padEnd(30) + t.sel.padEnd(22) + '→ ' + names);
    }
  } catch (e) { console.log('异常：' + (e && e.message)); }
  finally { try { if (ws) ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} }
})();
