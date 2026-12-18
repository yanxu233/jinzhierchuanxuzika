/* ===========================================================
   _probe_import_panel_ui.cjs — 导入面板两态截图
   ① 空态：文件行＋粘贴框＋「读进来」＋「从别的站导入 ›」都在
   ② 分析成功后：「读进来」与掉头钮收起（读数纸与导入按钮留下）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8799;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-impui-' + Date.now());
const VW = 430, VH = 880;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && (t.url || '').indexOf('127.0.0.1:' + PORT_HTTP) >= 0)
      || (list || []).find(t => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const shot = async (name) => {
      const cdp = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ROOT, '_shots', name), Buffer.from(cdp.result.data, 'base64'));
      console.log('  saved ' + name);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 80; i++) {
      if (await ev(`typeof XZ==='object' && !!document.querySelector('.view.cx')`)) { await sleep(350); break; }
      await sleep(150);
    }
    await ev(`XZ.splash && XZ.splash.hide && XZ.splash.hide(true)`);
    await sleep(900);
    await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();return true;})()`);
    await ev(`(function(){
      var btns=document.querySelectorAll('.hello button');
      for (var i=0;i<btns.length;i++){ if(/确认进入|进入|知道了/.test(btns[i].textContent||'')){btns[i].click();return true;} }
      var h=document.querySelector('.hello-note'); if(h){h.click();return true;}
      return false;
    })()`);
    await sleep(300);
    await ev(`XZ.go('cards')`);
    await sleep(500);

    /* 打开导入面板（own） */
    await ev(`(function(){var m=document.querySelector('[data-act="more"]'); if(m){m.click();return true;} return false;})()`);
    await sleep(300);
    const opened = await ev(`(function(){
      var btns=document.querySelectorAll('.ov [data-a="import"]');
      if(btns.length){btns[0].click();return true;} return false;
    })()`);
    console.log('  opened import panel: ' + opened);
    await sleep(400);

    async function state() {
      return await ev(`(function(){
        var g=document.querySelector('#imGo'), a=document.querySelector('#imAlt'), ar=document.querySelector('.lib-altrow');
        function vis(el){ if(!el) return 'missing'; var cs=getComputedStyle(el); return (el.offsetParent===null||cs.display==='none')?'hidden':'shown'; }
        return {go:vis(g), alt:vis(a), altRow:vis(ar)};
      })()`);
    }
    console.log('  空态: ' + JSON.stringify(await state()));
    await shot('_import_panel_empty.png');

    /* 贴一份 mochi 裸库 → 分析 */
    await ev(`(function(){
      var ta=document.querySelector('#imText');
      ta.value=JSON.stringify({text:[['老组',['一句甲','一句乙']]]});
      ta.dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('#imGo').click();
      return true;
    })()`);
    await sleep(600);
    console.log('  分析后: ' + JSON.stringify(await state()));
    await shot('_import_panel_analyzed.png');
  } catch (e) {
    console.log('PROBE FAIL: ' + (e && e.stack || e));
  } finally {
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
})();
