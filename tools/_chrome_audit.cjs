/* ===========================================================
   _chrome_audit.cjs — 各页「外框」体检：顶栏 / 容器 / 卡片 / 圆角 / 影
   跑法：node tools/_chrome_audit.cjs
   量什么：每页把「渲染出一块面」的元素的 radius / shadow / padding /
         背景 / 边线 聚一下，看九页的外框是不是同一套。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8795;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-chrome-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
/* ⚠ 抽字卡整页 2026-11-19 退场，这册里没有 xinxun。 */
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
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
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
      await sleep(700);
    };
    await nav('home'); await ev('localStorage.clear()');

    /* 探针：页头、页身、第一块面、标题字 */
    const PROBE = `(function(){
      function cls(el){ if(!el) return ''; var c=el.className; if(c&&c.baseVal!==undefined) c=c.baseVal; return String(c||'').trim().split(/\\s+/).slice(0,3).join('.'); }
      function box(el){ if(!el) return null; var r=el.getBoundingClientRect(); return {w:Math.round(r.width),h:Math.round(r.height)}; }
      function desc(el){ if(!el) return null; var cs=getComputedStyle(el);
        return {sel:el.tagName.toLowerCase()+(cls(el)?('.'+cls(el)):''), box:box(el),
          bg:cs.backgroundColor, bgImg:cs.backgroundImage.indexOf('gradient')>=0?'gradient':(cs.backgroundImage==='none'?'none':'image'),
          radius:cs.borderTopLeftRadius, shadow:cs.boxShadow.indexOf('none')>=0?'none':'shadow',
          pad:cs.padding, border:cs.borderTopWidth+' '+cs.borderTopColor, gap:cs.gap, font:cs.fontSize+'/'+cs.lineHeight};
      }
      var view=document.querySelector('.view');
      var bar=document.querySelector('header.topbar,.topbar,.cx-hero,.pf-top,.xl-bar,.lb-bar');
      var body=document.querySelector('.vbody,.view-body,.pf-body,.dv-stage,.gp-scroll,.bx-scroll');
      /* 所有渲染出面的元素（面积 > 2000px²） */
      var faces=[];
      document.querySelectorAll('.view *').forEach(function(el){
        var cs=getComputedStyle(el);
        var solid = cs.backgroundColor!=='rgba(0, 0, 0, 0)' || cs.backgroundImage!=='none';
        if(!solid || +cs.opacity < .05) return;
        var r=el.getBoundingClientRect(); if(r.width*r.height<2600) return;
        faces.push({sel:el.tagName.toLowerCase()+(cls(el)?('.'+cls(el)):''), radius:cs.borderTopLeftRadius,
          shadow:cs.boxShadow.indexOf('none')>=0?'none':cs.boxShadow.replace(/rgba?\\([^)]*\\)/g,'#').slice(0,42),
          pad:cs.padding, bg:cs.backgroundColor});
      });
      /* 标题类文字的字号 */
      var heads=[];
      document.querySelectorAll('.view h1,.view h2,.view h3,.view .topbar,.view .sec-t,.view .hd,.view b,.view .title').forEach(function(el){
        var cs=getComputedStyle(el); if(!el.textContent.trim()) return;
        heads.push({sel:el.tagName.toLowerCase()+(cls(el)?('.'+cls(el)):''), size:cs.fontSize, weight:cs.fontWeight, ls:cs.letterSpacing, ff:cs.fontFamily.slice(0,28)});
      });
      return {view:desc(view), bar:desc(bar), body:desc(body), faces:faces.slice(0,26), heads:heads.slice(0,14)};
    })()`;

    for (const r of ROUTES) {
      await nav(r);
      const d = await ev(PROBE);
      console.log('\n════════ ' + r + ' ════════');
      console.log('  页身 .view   ' + JSON.stringify(d.view));
      console.log('  页头         ' + JSON.stringify(d.bar));
      console.log('  内容容器     ' + JSON.stringify(d.body));
      console.log('  ── 面 ──');
      const seen = new Set();
      for (const f of d.faces) {
        const k = f.radius + '|' + f.shadow + '|' + f.bg;
        if (seen.has(k)) continue; seen.add(k);
        console.log('    ' + f.sel.padEnd(30) + ' r=' + f.radius.padEnd(8) + ' pad=' + String(f.pad).padEnd(26) + ' bg=' + f.bg);
        if (seen.size > 9) break;
      }
      console.log('  ── 标题 ──');
      for (const h of d.heads) console.log('    ' + h.sel.padEnd(28) + h.size + ' w' + h.weight + ' ls' + h.ls + ' ' + h.ff);
    }
  } catch (e) { console.log('异常：' + (e && e.message)); }
  finally { try { if (ws) ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} }
})();
