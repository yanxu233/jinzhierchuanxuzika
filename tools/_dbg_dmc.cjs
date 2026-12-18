/* 诊断：留言卡外那层白框是谁画的（2026-12-04） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8796, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-dbg-dmc-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-first-run',
    '--no-default-browser-check', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /127\.0\.0\.1:8796/.test(t.url || '')) || (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const m = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (m.result && m.result.exceptionDetails) throw new Error('JS ' + JSON.stringify(m.result.exceptionDetails.text));
      return m.result && m.result.result && m.result.result.value;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    await sleep(1700);
    await ev(`(function(){ var raw=JSON.parse(localStorage.getItem('xuzika-v1')||'{}');
      raw.contacts=[{id:'c0',name:'宝宝',sign:'',avatar:'',status:''}]; raw.activeChat='c0';
      raw.dailyByCid={}; raw.dailyLogByCid={}; raw.anniv={}; raw.annivSaidByCid={};
      localStorage.setItem('xuzika-v1', JSON.stringify(raw)); return 1; })()`);
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    await sleep(1600);
    await ev(`(function(){ var h=document.querySelector('.hello'); if(h) h.remove();
      try{ XZ.splash&&XZ.splash.hide&&XZ.splash.hide(); }catch(e){}
      var g = XZ.newGroup({ name: '卡验收', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['flag立得响亮，运动这件事却被你忘得一干二净。']);
      try { XZ.settingsOf('c0').multiCard = { on: false }; } catch(e) {}
      return 1; })()`);
    await ev(`(function(){ try{ XZ.splash&&XZ.splash.hide&&XZ.splash.hide(); }catch(e){} return 1; })()`);
    await sleep(1000);
    await ev(`(function(){ var b=document.getElementById('boot'); if (b && b.parentNode) b.parentNode.removeChild(b); return 1; })()`);
    await ev(`XZ.dailyCardTick()`);
    await ev(`(function(){ var sc=document.querySelector('#chatScroll'); if (sc) sc.scrollTop = sc.scrollHeight; return 1; })()`);
    await sleep(500);
    const chain = await ev(`(function(){
      var el = document.querySelector('.msg.dmc-msg');
      if (!el) return 'NO .msg.dmc-msg';
      var out = [];
      for (var n = el; n && n !== document.documentElement; n = n.parentElement) {
        var cs = getComputedStyle(n);
        out.push(n.tagName.toLowerCase() + '.' + String(n.className || '').replace(/\\s+/g, '.') +
          ' | bg=' + cs.backgroundColor + ' r=' + cs.borderRadius +
          ' pad=' + cs.padding + ' box=' + cs.boxSizing +
          ' shadow=' + cs.boxShadow.slice(0, 40));
      }
      return out.join('\\n') + '\\n--- before ---\\n' + (function(){
        var cs2 = getComputedStyle(el, '::before');
        var cs3 = getComputedStyle(el, '::after');
        return 'before content=' + cs2.content + ' bg=' + cs2.backgroundColor + ' pos=' + cs2.position +
               ' | after content=' + cs3.content + ' bg=' + cs3.backgroundColor;
      })();
    })()`);
    console.log(chain);
    const css = await ev(`(function(){
      var el = document.querySelector('.dmc-card');
      var cs = getComputedStyle(el);
      return 'dmc-card bg=' + cs.backgroundColor + ' r=' + cs.borderRadius + ' shadow=' + cs.boxShadow;
    })()`);
    console.log(css);
    const hit = await ev(`(function(){
      function d(x,y){
        var e = document.elementFromPoint(x,y);
        if (!e) return x+','+y+' = none';
        var cs = getComputedStyle(e);
        return x+','+y+' = ' + e.tagName.toLowerCase() + '.' + String(e.className||'').replace(/\\s+/g,'.') +
               ' bg=' + cs.backgroundColor + ' pos=' + cs.position;
      }
      var r = document.querySelector('.dmc-card').getBoundingClientRect();
      return [d(215, Math.round(r.top)-6), d(215, Math.round(r.bottom)+6),
              d(20, Math.round((r.top+r.bottom)/2)), d(410, Math.round((r.top+r.bottom)/2)),
              d(215, Math.round(r.bottom)+40)].join('\\n') +
             '\\ncard rect=' + JSON.stringify({t:Math.round(r.top),b:Math.round(r.bottom),l:Math.round(r.left),w:Math.round(r.width)});
    })()`);
    console.log(hit);
    const img = await ev(`(function(){
      var el = document.querySelector('.msg.dmc-msg');
      var cs = getComputedStyle(el);
      return 'bgimg=' + cs.backgroundImage.slice(0,80) + ' | filter=' + cs.filter +
             ' | backdrop=' + cs.backdropFilter + ' | mask=' + (cs.webkitMaskImage||cs.maskImage).slice(0,60) +
             ' | border=' + cs.borderTopWidth + ' ' + cs.borderTopColor +
             ' | w=' + Math.round(el.getBoundingClientRect().width) + ' h=' + Math.round(el.getBoundingClientRect().height);
    })()`);
    console.log(img);
    const stack = await ev(`(function(){
      var r = document.querySelector('.dmc-card').getBoundingClientRect();
      var y = Math.round(r.bottom) + 20;
      var els = document.elementsFromPoint(215, y) || [];
      return 'y=' + y + '\\n' + els.slice(0, 12).map(function(e){
        var cs = getComputedStyle(e);
        return e.tagName.toLowerCase() + '.' + String(e.className||'').replace(/\\s+/g,'.') +
               ' bg=' + cs.backgroundColor + ' bgimg=' + cs.backgroundImage.slice(0,24) +
               ' br=' + cs.borderRadius + ' pos=' + cs.position + ' z=' + cs.zIndex;
      }).join('\\n');
    })()`);
    console.log(stack);
    /* 标色定位：把 .msg.dmc-msg 涂黄，看截图里那块灰是不是它 */
    await ev(`(function(){ var st=document.createElement('style'); st.id='dbgmark';
      st.textContent='.msg.dmc-msg{background:#ffe400 !important}'; document.head.appendChild(st); return 1; })()`);
    await sleep(200);
    let sc1 = await send('Page.captureScreenshot', { format: 'png' });
    if (sc1.result && sc1.result.data) {
      fs.writeFileSync(path.join(ROOT, '_shots', '_dbg_mark1.png'), Buffer.from(sc1.result.data, 'base64'));
      console.log('标记图1：_shots/_dbg_mark1.png');
    }
    await ev(`(function(){ var st=document.getElementById('dbgmark'); if(st) st.textContent='.chat-list{background:#00e0ff !important}'; return 1; })()`);
    await sleep(200);
    let sc2 = await send('Page.captureScreenshot', { format: 'png' });
    if (sc2.result && sc2.result.data) {
      fs.writeFileSync(path.join(ROOT, '_shots', '_dbg_mark2.png'), Buffer.from(sc2.result.data, 'base64'));
      console.log('标记图2：_shots/_dbg_mark2.png');
    }
  } catch (e) { console.log('异常：' + (e && e.message)); }
  finally { try { if (ws) ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }
})();
