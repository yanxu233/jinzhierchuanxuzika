/* ===========================================================
   _skeleton_audit.cjs — 每页的「骨架序列」：开头那几块是什么、怎么排
   跑法：node tools/_skeleton_audit.cjs
   量什么：每页 .view 的前几层子元素（标签＋类＋角色＋尺寸），
         让人一眼看出「这一页是怎么起手的」。
         翻页像不像同一个 App，看这张表就知道。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8788, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-skel-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ROUTES = ['home', 'cards', 'letter', 'divine', 'profile', 'glyph', 'box'];

(async () => {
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
    const nav = async (hash) => {
      const tok = String(Date.now()) + Math.random();
      await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/home' });
      for (let i = 0; i < 80; i++) { const ok = await ev(`location.search.indexOf(${JSON.stringify(tok)})>=0 && typeof XZ==='object' && !!document.querySelector('.view.cx')`); if (ok) { await sleep(400); break; } await sleep(150); }
      await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');return 1;})()`);
      if (hash !== 'home') {
        await ev(hash === 'profile' ? `XZ.openProfile('c0')` : `XZ.go(${JSON.stringify(hash)})`);
        for (let i = 0; i < 80; i++) {
          if (await ev(`XZ.view === ${JSON.stringify(hash)} && !!document.querySelector('.view')`)) break;
          await sleep(100);
        }
      }
      await sleep(600);
    };
    await nav('home'); await ev('localStorage.clear()');

    const PROBE = `(function(){
      var view=document.querySelector('.view');
      if(!view) return [];
      function cls(el){ var c=el.className; if(c&&c.baseVal!==undefined) c=c.baseVal; return String(c||'').trim().split(/\\s+/).slice(0,2).join('.'); }
      function role(el){
        var t=el.tagName.toLowerCase(), c=cls(el);
        if(t==='header') return '页头';
        if(/\\.mt$|time/.test(c)) return '时刻';
        if(el.scrollHeight>el.clientHeight+2) return '滚动区';
        return '块';
      }
      var out=[];
      function walk(el, depth){
        for(var i=0;i<el.children.length;i++){
          var ch=el.children[i];
          var r=ch.getBoundingClientRect();
          if(r.width<4||r.height<4) continue;
          var cs=getComputedStyle(ch);
          if(cs.display==='none' || +cs.opacity < .05) continue;
          out.push({d:depth, sel:ch.tagName.toLowerCase()+(cls(ch)?('.'+cls(ch)):''), role:role(ch),
            h:Math.round(r.height), w:Math.round(r.width),
            pad:cs.padding, radius:cs.borderTopLeftRadius, bg:cs.backgroundColor==='rgba(0, 0, 0, 0)'?'透明':'有底',
            txt:(ch.textContent||'').trim().replace(/\\s+/g,' ').slice(0,14)});
          if(depth<1) walk(ch, depth+1);
        }
      }
      walk(view, 0);
      return out;
    })()`;

    for (const r of ROUTES) {
      await nav(r);
      const rows = await ev(PROBE);
      console.log('\n════════ ' + r + ' ════════');
      for (const row of (rows || [])) {
        if (row.d > 1) continue;
        console.log('  ' + '  '.repeat(row.d) + (row.role === '块' ? '· ' : '◆ ') + row.sel.padEnd(26) +
          ' h' + String(row.h).padStart(4) + ' w' + String(row.w).padStart(4) +
          ' r' + String(row.radius).padEnd(8) + ' pad=' + String(row.pad).padEnd(24) + ' ' + row.bg + '  «' + row.txt + '»');
      }
    }
  } catch (e) { console.log('异常：' + (e && e.message)); }
  finally { try { if (ws) ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} }
})();
