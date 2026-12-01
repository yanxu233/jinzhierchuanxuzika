/* 探针：截外卖／商场半屏面板的抬头（2026-12-01）。
   跑法：node tools/_probe_hd_shot.cjs（自起 8821）
   出图：_shots/_hd_takeout_before.png / _hd_shop_before.png */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8821, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-hd-' + Date.now());
const TAG = process.argv[2] || 'before';
const NIGHT = process.argv[3] === 'night';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /index\.html|about:blank/.test(t.url));
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (evData) => { const m = JSON.parse(evData.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.error) return 'CDPERR:' + JSON.stringify(r.error);
      if (r.result && r.result.exceptionDetails) return 'ERR:' + JSON.stringify(r.result.exceptionDetails.text);
      return r.result && r.result.result ? r.result.result.value : null;
    };
    const shot = async (sel, out) => {
      await ev(`(function(){Array.prototype.forEach.call(document.querySelectorAll('.hello,.hello-x'),function(e){e.style.display='none'});return 1})()`);
      const box = await ev(`(function(){var e=document.querySelector('${sel}');if(!e)return null;var r=e.getBoundingClientRect();return JSON.stringify({x:r.x,y:r.y,w:r.width,h:Math.min(r.height,320)})})()`);
      if (!box || String(box).startsWith('ERR')) { console.log('no box for ' + sel + ' -> ' + box); return; }
      const b = JSON.parse(box);
      const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: Math.max(0, b.y - 16), width: 430, height: b.h + 40, scale: 3 } });
      fs.writeFileSync(path.join(ROOT, '_shots', out), Buffer.from(r.result.data, 'base64'));
      console.log('saved ' + out + '  ' + JSON.stringify(b));
    };
    const auditPanel = async (sel) => {
      const out = await ev(`(function(){
        var p=document.querySelector('${sel}'); if(!p) return 'no panel';
        var bad=[], n=0;
        Array.prototype.forEach.call(p.querySelectorAll('button'),function(b){
          var cs=getComputedStyle(b);
          if(cs.display==='none'||cs.visibility==='hidden')return;
          var r=b.getBoundingClientRect(); if(r.width<1||r.height<1)return; n++;
          var bg=cs.backgroundColor, br=parseFloat(cs.borderRadius)||0, bw=parseFloat(cs.borderTopWidth)||0;
          /* 系统默认按钮判据：圆角 0 ＋ 有边框 ＋ 灰底（#f0f0f0 一带），或 appearance 仍是原生 button */
          var native=(br<1 && bw>1)||(bg==='rgb(240, 240, 240)'||bg==='rgb(239, 239, 239)');
          if(native) bad.push((b.className||'(no cls)')+'|'+String(b.textContent||'').trim().slice(0,10)+'|bg='+bg+'|bd='+bw+'|r='+br);
        });
        return 'n='+n+' | '+(bad.length? bad.join(' ;; ') : 'clean');
      })()`);
      console.log('[audit ' + sel + '] ' + out);
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 60; i++) {
      const ready = await ev(`!!(window.XZ && XZ.data && document.querySelector('[data-act="takeout"]'))`);
      if (ready === true) break; await sleep(200);
    }
    await sleep(500);
    await ev(`(function(){var c=document.querySelector('.confirm');if(c){var b=c.querySelectorAll('.confirm-acts button');if(b.length)b[b.length-1].click()}try{XZ.splash.hide()}catch(e){}try{XZ.nightSetMode('auto');if(${NIGHT ? 'true' : 'false'}){document.documentElement.setAttribute('data-theme','night');document.documentElement.setAttribute('data-night','1')}}catch(e){}return 1})()`);
    await sleep(300);
    await ev(`(function(){var b=document.getElementById('boot');if(b)b.style.display='none';Array.prototype.forEach.call(document.querySelectorAll('.hello,.hello-x,.hello-wrap'),function(e){e.style.display='none'});var g=document.querySelector('.boot-guide');if(g)g.style.display='none';return (document.elementFromPoint(215,180)||{}).className||'none'})()`);
    await sleep(150);

    /* 外卖 */
    await ev(`(function(){document.querySelector('[data-act="takeout"]').click();return 1})()`);
    await sleep(700);
    await shot('#takeoutPanel', '_hd_takeout_' + TAG + '.png');
    await auditPanel('#takeoutPanel');
    const tInfo = await ev(`(function(){
      var p=document.querySelector('#takeoutPanel'), b=p.querySelector('[data-act="wm-full"]');
      if(!b)return 'no btn';
      var cs=getComputedStyle(b), r=b.getBoundingClientRect();
      return JSON.stringify({cls:b.className,txt:b.textContent,w:Math.round(r.width),h:Math.round(r.height),
        bg:cs.backgroundColor,bd:cs.borderTopWidth+' '+cs.borderTopColor,fs:cs.fontSize,color:cs.color,radius:cs.borderRadius});
    })()`);
    console.log('[takeout] ' + tInfo);
    await ev(`(function(){try{XZ.closeTakeout&&XZ.closeTakeout()}catch(e){}var p=document.querySelector('#takeoutPanel');if(p)p.hidden=true;return 1})()`);
    await sleep(300);

    /* 商场 */
    await ev(`(function(){document.querySelector('[data-act="gift"]').click();return 1})()`);
    await sleep(700);
    await shot('#giftPanel', '_hd_shop_' + TAG + '.png');
    await auditPanel('#giftPanel');
    const gInfo = await ev(`(function(){
      var p=document.querySelector('#giftPanel'), b=p.querySelector('[data-act="gf-page"]');
      if(!b)return 'no btn';
      var cs=getComputedStyle(b), r=b.getBoundingClientRect();
      return JSON.stringify({cls:b.className,txt:b.textContent,w:Math.round(r.width),h:Math.round(r.height),
        bg:cs.backgroundColor,bd:cs.borderTopWidth+' '+cs.borderTopColor,fs:cs.fontSize,color:cs.color,radius:cs.borderRadius});
    })()`);
    console.log('[shop] ' + gInfo);
    const hd = await ev(`(function(){
      var p=document.querySelector('#giftPanel'), h=p.querySelector('.stk-hd');
      return h ? h.outerHTML.slice(0,400) : 'no hd';
    })()`);
    console.log('[shop hd html] ' + hd);
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    for (let i = 0; i < 8; i++) { try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e2) {} } }
  }
  process.exit(0);
})().catch(e => { console.error('量具自身报错：', e); process.exit(2); });
