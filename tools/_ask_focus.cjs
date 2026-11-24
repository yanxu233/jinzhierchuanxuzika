/* 问答面板里那枚「秒」按钮的聚焦框：从哪来的、什么色 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8792, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ask-focus-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=760,1240', 'about:blank'], { stdio: 'ignore' });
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
    await send('Emulation.setDeviceMetricsOverride', { width: 760, height: 1240, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    await sleep(1800);
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');return 1;})()`);
    await sleep(600);
    /* 开问答面板 → 切「自定义」→ 点那枚「秒」 */
    await ev(`(function(){ if (window.XZ && XZ.Ask && XZ.Ask.open) XZ.Ask.open(); return 1; })()`);
    await sleep(900);
    const opened = await ev(`!!document.querySelector('.ask-blk')`);
    console.log('问答面板开着：' + opened);
    await ev(`(function(){var b=document.querySelector('#askDelayMode [data-mode="custom"]'); if(b) b.click(); return 1;})()`);
    await sleep(400);
    await ev(`(function(){var b=document.querySelector('#askCustUnit [data-unit="s"]'); if(b) b.click(); return 1;})()`);
    await sleep(400);
    const info = await ev(`(function(){
      var b=document.querySelector('#askCustUnit [data-unit="s"]');
      if(!b) return 'no button';
      b.focus();
      var cs=getComputedStyle(b);
      return {cls:b.className, text:b.textContent,
        outline:cs.outline, outlineColor:cs.outlineColor, outlineWidth:cs.outlineWidth, outlineStyle:cs.outlineStyle, outlineOffset:cs.outlineOffset,
        border:cs.border, boxShadow:cs.boxShadow, background:cs.backgroundColor, color:cs.color,
        matchesFocusVisible: b.matches(':focus-visible')};
    })()`);
    console.log(JSON.stringify(info, null, 2));
    /* 谁给它画的那圈冰蓝？把命中的规则揪出来 */
    const who = await ev(`(function(){
      var b=document.querySelector('#askCustUnit [data-unit="s"]');
      var out=[];
      var sheets=document.styleSheets;
      for(var i=0;i<sheets.length;i++){
        var rules; try{ rules=sheets[i].cssRules; }catch(e){ continue; }
        for(var j=0;j<rules.length;j++){
          var r=rules[j];
          if(!r.selectorText || !r.style) continue;
          if(!/box-shadow/.test(r.style.cssText)) continue;
          var sels=r.selectorText.split(',');
          for(var k=0;k<sels.length;k++){
            var s=sels[k].trim();
            try{ if(b.matches(s)) { out.push(s + '  {  ' + r.style.cssText + ' }'); break; } }catch(e){}
          }
        }
      }
      return out;
    })()`);
    console.log('命中规则：');
    (who || []).forEach(function (w) { console.log('  ' + w); });
    /* 截图：聚焦态与不聚焦态各一张 */
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    if (shot.result && shot.result.data) fs.writeFileSync(path.join(ROOT, '_shots', 'final_states', 'ask-focus.png'), Buffer.from(shot.result.data, 'base64'));
    await ev(`(function(){var b=document.querySelector('#askCustUnit [data-unit="s"]'); if(b) b.blur(); return 1;})()`);
    await sleep(300);
    const shot2 = await send('Page.captureScreenshot', { format: 'png' });
    if (shot2.result && shot2.result.data) fs.writeFileSync(path.join(ROOT, '_shots', 'final_states', 'ask-blur.png'), Buffer.from(shot2.result.data, 'base64'));
  } catch (e) { console.log('异常：' + (e && e.message)); }
  finally { try { if (ws) ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} }
})();
