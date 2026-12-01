/* 量具：抽屉图标「视觉大小」旧/新对照（2026-11-30）
   背景：用户圈了「其他功能」七枚：「圈起来的矢量图视觉上大小不一样，很突兀」。
   修法（js/app.js 的 DI 里，见 pin 那段总注）＝按墨迹几何均值 13.9 归一 ＋ 内容中心拉回 (12,12)
   ＋ 描边反着除（线宽仍 1.5 用户单位）。这支量具把抽屉里九枚 svg 克隆到白板上：
     左＝把 <g transform> 拆掉（改前的画法）  右＝现在的画法
   各出 22px（真行尺寸）与 3x 两档，肉眼比对用。
   用法：node tools/_probe_drawer_icons_ab.cjs
   出图：_shots/probe/dw_icons_ab.png / dw_icons_ab.html */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8814, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-dwiab-' + Date.now());
const OUT = path.join(ROOT, '_shots', 'probe');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-proxy-server',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 100; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 100 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) { }
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) { } await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /index\.html/.test(t.url || '')) || (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (m2) => { const m = JSON.parse(m2.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.error) { console.log('CDP ERROR', JSON.stringify(r.error)); return null; }
      const inner = r.result || {};
      if (inner.exceptionDetails) { console.log('JS EXC', (inner.exceptionDetails.exception && inner.exceptionDetails.exception.description) || inner.exceptionDetails.text); return null; }
      return inner.result ? inner.result.value : null;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: false });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() });
    let ready = false;
    for (let i = 0; i < 90 && !ready; i++) {
      await sleep(400);
      ready = !!(await ev('typeof XZ!=="undefined" && !!XZ.openDrawer && (!document.getElementById("boot") || document.getElementById("boot").offsetParent===null || getComputedStyle(document.getElementById("boot")).opacity==="0")'));
    }
    console.log('boot ready:', ready);
    await sleep(600);
    await ev('(function(){var x=document.querySelector(".hello-x");if(x)x.click();var h=document.querySelector(".hello");if(h&&h.parentNode)h.parentNode.removeChild(h);if(XZ.splash&&XZ.splash.hide){try{XZ.splash.hide()}catch(e){}}return 1})()');
    await ev('XZ.openDrawer()');
    await sleep(900);
    await ev('document.querySelectorAll(".confirm").forEach(function(e){e.remove()})');

    const data = await ev(`(function(){
      var out={old:[], now:[]};
      [].slice.call(document.querySelectorAll('.drawer-list .drawer-item')).forEach(function(r){
        var k=r.getAttribute('data-k'), svg=r.querySelector('.di svg');
        if(!svg) return;
        var dl=r.querySelector('.dl');
        var nm=dl?(dl.childNodes[0]&&dl.childNodes[0].textContent||'').trim():'';
        var sub=dl&&dl.querySelector('small')?(dl.querySelector('small').textContent||'').trim():'';
        var now=svg.cloneNode(true);
        var old=svg.cloneNode(true);
        var g=old.querySelector('g');
        if(g && g.getAttribute('transform')){ old.innerHTML = g.innerHTML; old.setAttribute('stroke-width','1.5'); }
        out.old.push({k:k,nm:nm,sub:sub,html:old.outerHTML});
        out.now.push({k:k,nm:nm,sub:sub,html:now.outerHTML});
      });
      return out;
    })()`);
    if (!data) throw new Error('没克隆到图标');

    const rowsHtml = (arr) => arr.map(r =>
      '<div class="row"><div class="cell">' + r.html + '</div><div class="dl"><b>' + r.nm + '</b><small>' + r.sub + '</small></div></div>'
    ).join('');
    const zoomHtml = (arr) => arr.map(r =>
      '<div class="zrow"><div class="lb">' + r.k + '</div><div class="zcell">' + r.html + '</div></div>'
    ).join('');

    const board = `<!doctype html><meta charset="utf-8"><style>
      *{box-sizing:border-box}
      body{margin:0;background:#eef0f2;font-family:system-ui,-apple-system,"Microsoft YaHei",sans-serif;color:#1b1d1f}
      .wrap{display:flex;gap:20px;padding:18px;align-items:flex-start}
      .col{width:340px;background:#fff;border-radius:16px;padding:10px 8px 14px;box-shadow:0 2px 12px rgba(0,0,0,.07)}
      .cap{font:600 11px/1 system-ui;letter-spacing:.08em;color:#8a8f94;padding:8px 12px 10px}
      .row{display:flex;align-items:center;gap:14px;padding:9px 12px;border-radius:12px}
      .cell{width:32px;height:32px;flex:0 0 32px;display:grid;place-items:center;color:#3c4043}
      .cell svg{width:22px;height:22px;stroke:currentColor;fill:none;stroke-linecap:round;stroke-linejoin:round}
      .dl{min-width:0}
      .dl b{display:block;font:400 16px/1.35 system-ui;color:#1b1d1f}
      .dl small{display:block;font:400 11.5px/1.45 system-ui;color:#9aa0a6;margin-top:3px}
      .zcol{background:#fff;border-radius:16px;padding:10px 14px 16px;box-shadow:0 2px 12px rgba(0,0,0,.07)}
      .zrow{display:flex;align-items:center;gap:8px;margin-bottom:10px}
      .lb{width:56px;flex:0 0 56px;font:400 10px/1.2 ui-monospace,monospace;color:#9aa0a6}
      .zcell{width:66px;height:66px;display:grid;place-items:center;color:#3c4043}
      .zcell svg{width:66px;height:66px;stroke:currentColor;fill:none;stroke-linecap:round;stroke-linejoin:round}
    </style>
    <div class="wrap">
      <div class="col"><div class="cap">改前 · 22px</div>${rowsHtml(data.old)}</div>
      <div class="col"><div class="cap">改后 · 22px</div>${rowsHtml(data.now)}</div>
    </div>
    <div class="wrap">
      <div class="zcol"><div class="cap">改前 · 3x</div>${zoomHtml(data.old)}</div>
      <div class="zcol"><div class="cap">改后 · 3x</div>${zoomHtml(data.now)}</div>
    </div>`;
    fs.writeFileSync(path.join(OUT, 'dw_icons_ab.html'), board, 'utf8');

    await ev('(function(){var d=document.createElement("iframe");d.id="__abf";d.style.cssText="position:fixed;left:0;top:0;width:1100px;height:1600px;border:0;z-index:2147483647;background:#eef0f2";document.body.appendChild(d);return 1})()');
    await sleep(200);
    await ev('document.getElementById("__abf").srcdoc = ' + JSON.stringify(board));
    await sleep(900);
    const shot = await send('Page.captureScreenshot', {
      format: 'png', captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: 760, height: 1180, scale: 1 }
    });
    if (shot.result && shot.result.data) {
      const f = path.join(OUT, 'dw_icons_ab.png');
      fs.writeFileSync(f, Buffer.from(shot.result.data, 'base64'));
      console.log('出图：' + f);
    } else console.log('截图失败', JSON.stringify(shot).slice(0, 300));
  } catch (e) { console.log('异常：' + (e && e.stack || e)); }
  finally {
    try { if (ws) ws.close(); } catch (e) { }
    try { chrome.kill(); } catch (e) { }
    try { server.kill(); } catch (e) { }
    await sleep(600);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
  }
})();
