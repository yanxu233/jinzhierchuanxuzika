/* 问答面板「回答时间」那两枚单位钮（秒/分钟）到底被谁画了框：
   量选中/未选中、聚焦/未聚焦四种状态下的 background / box-shadow / border / outline，
   并把那一小块裁图下来。
   跑法（bash）：
     export NODE_PATH=C:/Users/Administrator/.workbuddy/binaries/node/workspace/node_modules
     node tools/_ask_unit_probe.cjs
*/
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8801, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ask-unit-' + Date.now());
const OUT = path.join(ROOT, '_shots');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions',
    '--no-first-run', '--no-default-browser-check', '--no-proxy-server',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=620,1240', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /index\.html|127\.0\.0\.1/.test(t.url)) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('没有可用的页面靶子：' + JSON.stringify((list || []).map(t => t.url)));
    console.log('靶子：' + page.url);
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) throw new Error('页面异常：' + JSON.stringify(r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description || r.result.exceptionDetails.text));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 620, height: 1240, deviceScaleFactor: 2, mobile: false });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    await sleep(1900);
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');return 1;})()`);
    await sleep(500);
    await ev(`(function(){ if (window.XZ && XZ.Ask && XZ.Ask.open) XZ.Ask.open(); return 1; })()`);
    await sleep(900);
    console.log('面板开着：' + await ev(`!!document.querySelector('.ask-blk')`));
    await ev(`(function(){var b=document.querySelector('#askDelayMode [data-mode="custom"]'); if(b) b.click(); return 1;})()`);
    await sleep(350);
    const dump = await ev(`(function(){
      function snap(sel){
        var b=document.querySelector(sel); if(!b) return {sel:sel, miss:true};
        var cs=getComputedStyle(b), r=b.getBoundingClientRect();
        return {sel:sel, text:b.textContent.trim(), cls:b.className,
          bg:cs.backgroundColor, bgImage:cs.backgroundImage, shadow:cs.boxShadow,
          border:cs.border, borderBottom:cs.borderBottom, outline:cs.outline,
          color:cs.color, weight:cs.fontWeight, radius:cs.borderRadius,
          box:[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)]};
      }
      return {
        wrap: snap('#askCustUnit'),
        on:   snap('#askCustUnit button.on'),
        off:  snap('#askCustUnit button:not(.on)'),
        randOn: snap('#askRandUnit button.on'),
        num: snap('#askDelayNum')
      };
    })()`);
    console.log(JSON.stringify(dump, null, 2));

    /* 命中规则：谁给选中那枚设了 background / box-shadow */
    const who = await ev(`(function(){
      var b=document.querySelector('#askCustUnit button.on');
      var out=[];
      var sheets=document.styleSheets;
      for(var i=0;i<sheets.length;i++){
        var rules; try{ rules=sheets[i].cssRules; }catch(e){ continue; }
        for(var j=0;j<rules.length;j++){
          var r=rules[j];
          if(!r.selectorText || !r.style) continue;
          var t=r.style.cssText;
          if(!/box-shadow|background/.test(t)) continue;
          var sels=r.selectorText.split(',');
          for(var k=0;k<sels.length;k++){
            var s=sels[k].trim();
            try{ if(b.matches(s)){ out.push(s+'  {  '+t+' }'); break; } }catch(e){}
          }
        }
      }
      return out;
    })()`);
    console.log('命中 background/box-shadow 的规则：');
    (who || []).forEach(w => console.log('  ' + w));

    /* 裁那一块出来 */
    /* 面板内部是滚动容器：先把 04 那块滚进视野，再分一发给 rect（同一发里
       先读 rect 再滚，量到的是滚动前的旧盒）。 */
    await ev(`(function(){var w=document.querySelector('#askCustBox'); if(w) w.scrollIntoView({block:'center'}); return 1;})()`);
    await sleep(450);
    const box = await ev(`(function(){
      var w=document.querySelector('#askCustBox'); if(!w) return null;
      var r=w.getBoundingClientRect();
      return {x:Math.max(0,Math.round(r.left+window.scrollX)-14),
              y:Math.max(0,Math.round(r.top+window.scrollY)-14),
              width:Math.round(r.width)+28, height:Math.round(r.height)+28};
    })()`);
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: Object.assign({ scale: 3 }, box), captureBeyondViewport: true });
    const full = await send('Page.captureScreenshot', { format: 'png' });
    if (full.result && full.result.data) fs.writeFileSync(path.join(OUT, '_ask_panel_now.png'), Buffer.from(full.result.data, 'base64'));
    if (shot.result && shot.result.data) {
      const p = path.join(OUT, '_ask_unit_before.png');
      fs.writeFileSync(p, Buffer.from(shot.result.data, 'base64'));
      console.log('裁图：' + p);
    }
  } catch (e) {
    console.log('异常：' + (e && e.message));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
