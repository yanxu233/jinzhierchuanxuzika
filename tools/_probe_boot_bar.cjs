/* ===========================================================
   _probe_boot_bar.cjs — 开屏寄语下方那枚「小白条」是什么（2026-12-01）
   跑法：node tools/_probe_boot_bar.cjs   （需 8766 已起 http.server）
   只读不改：把 .boot 壳里所有零件的盒子、以及寄语下方一条竖线上
   每个采样点的 elementsFromPoint 打出来，另截一张整帧开屏。
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-bootbar-' + Date.now());
const OUT = path.join(__dirname, '..', '_shots');
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let PORT = 0;
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE });
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('.boot') && !!document.querySelector('.boot-note')`)) break;
      await sleep(150);
    }
    await sleep(2600); /* 寄语逐字浮完 */

    console.log('== .boot 壳内全部零件的盒子 ==');
    console.log(JSON.stringify(await ev(`(function(){
      var out=[];
      [].forEach.call(document.querySelectorAll('.boot, .boot *'),function(e){
        var r=e.getBoundingClientRect();
        out.push({cls:e.className&&String(e.className)||e.tagName, x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)});
      });
      var note=document.querySelector('.boot-note');
      var cs=getComputedStyle(note,'::after');
      out.push({pseudo:'boot-note::after', content:cs.content, w:cs.width, h:cs.height, bg:cs.backgroundColor});
      return out;
    })()`), null, 1));

    console.log('\n== 中轴 x=215，y 从 620 到 890 每隔 10 采样 elementsFromPoint ==');
    console.log(JSON.stringify(await ev(`(function(){
      var rows=[];
      for(var y=620;y<=890;y+=10){
        var st=document.elementsFromPoint(215,y).slice(0,3).map(function(e){
          return (e.tagName||'?')+'.'+(String(e.className||'').split(' ').join('.')||'-');
        }).join(' < ');
        rows.push(y+': '+st);
      }
      return rows;
    })()`), null, 1));

    const r = await send('Page.captureScreenshot', { format: 'png' });
    if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, '_boot_bar.png'), Buffer.from(r.result.data, 'base64'));
    console.log('\n截图 _shots/_boot_bar.png');
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
})().catch(e => { console.error('BOOT FAIL:', e && e.message || e); process.exit(1); });
