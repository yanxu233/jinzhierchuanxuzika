/* 量具：抽屉「其他功能」那排图标的实际墨迹框（2026-11-30）
   背景：用户圈了信箱→搜索这七枚，「圈起来的矢量图视觉上大小不一样，很突兀」。
   病因不是 CSS 字号（一律 22px / viewBox 24 / stroke 1.5），而是**每枚图自己画多大**：
   日历（period）画到 16.8×17.4，统计（stats）只有 15.2×11.2 且只有三根细棍，
   定位针（pin）11.2 宽——同一行里最大最小差三成，读起来就是「有的胖有的瘦」。
   这支量具只做两件事，不改源文件：
     ① 逐枚量 svg 内容的 getBBox()（用户单位）＋折算到 22px 的实际尺寸＋几何均值；
     ② 把图标列裁一张 4x 放大图（判据图，肉眼看粗细），存 _shots/probe/dw_icons_4x.png
   用法：node tools/_probe_drawer_icons.cjs   （SHOT=0 可只打数不出图）
   注意：本机 http_proxy 会吃掉 127.0.0.1，Chrome 必须 --no-proxy-server。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8813, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-dwic-' + Date.now());
const OUT = path.join(ROOT, '_shots', 'probe');
const SHOT = process.env.SHOT !== '0';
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
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.error) { console.log('CDP ERROR', JSON.stringify(r.error)); return null; }
      const inner = r.result || {};
      if (inner.exceptionDetails) { console.log('JS EXC', JSON.stringify(inner.exceptionDetails.exception && inner.exceptionDetails.exception.description || inner.exceptionDetails.text)); return null; }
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
    /* 开屏的公告卡（.hello）会横着盖住中间几行，出图前先掐掉：点 × 再兜底摘掉壳。 */
    await ev('(function(){var x=document.querySelector(".hello-x");if(x)x.click();var h=document.querySelector(".hello");if(h&&h.parentNode)h.parentNode.removeChild(h);if(XZ.splash&&XZ.splash.hide){try{XZ.splash.hide()}catch(e){}}return 1})()');
    await ev('document.querySelectorAll(".confirm").forEach(function(e){e.remove()})');
    await ev('XZ.openDrawer()');
    await sleep(800);
    await ev('document.querySelectorAll(".confirm").forEach(function(e){e.remove()})');
    await sleep(200);

    const rows = await ev(`(function(){
      var out=[];
      document.querySelectorAll('.drawer-list .drawer-item').forEach(function(r){
        var k=r.getAttribute('data-k'), di=r.querySelector('.di'), svg=di&&di.querySelector('svg');
        if(!svg) return;
        var bb; try{ bb=svg.getBBox(); }catch(e){ return; }
        var cs=getComputedStyle(svg);
        var w=parseFloat(cs.width)||22, h=parseFloat(cs.height)||22;
        var bw=di.getBoundingClientRect().width, bh=di.getBoundingClientRect().height;
        var px=w/24; /* 1 用户单位 = 多少 px */
        var inkW=bb.width*px, inkH=bb.height*px;
        out.push({k:k, name:(r.querySelector('.dl')||{}).textContent||'',
          ux:+bb.x.toFixed(2), uy:+bb.y.toFixed(2), uw:+bb.width.toFixed(2), uh:+bb.height.toFixed(2),
          inkW:+inkW.toFixed(1), inkH:+inkH.toFixed(1),
          gm:+Math.sqrt(inkW*inkH).toFixed(1),
          long:+Math.max(inkW,inkH).toFixed(1),
          stroke:cs.strokeWidth, box:Math.round(bw)+'x'+Math.round(bh),
          cx:+(bb.x+bb.width/2).toFixed(2), cy:+(bb.y+bb.height/2).toFixed(2)});
      });
      return out;
    })()`);
    if (!rows) { console.log('没量到行，抽屉可能没开'); }
    else {
      console.log('k'.padEnd(10) + 'user w×h'.padEnd(14) + 'ink w×h(px)'.padEnd(16) + 'gm'.padEnd(7) + 'long'.padEnd(7) + 'center'.padEnd(12) + 'stroke');
      let minG = 99, maxG = 0;
      rows.forEach(r => {
        minG = Math.min(minG, r.gm); maxG = Math.max(maxG, r.gm);
        console.log(String(r.k).padEnd(10) + (r.uw + '×' + r.uh).padEnd(14) + (r.inkW + '×' + r.inkH).padEnd(16) + String(r.gm).padEnd(7) + String(r.long).padEnd(7) + (r.cx + ',' + r.cy).padEnd(12) + r.stroke);
      });
      console.log('几何均值差：' + minG + '~' + maxG + ' → 极差 ' + (maxG / minG).toFixed(2) + '×');
    }

    if (SHOT) {
      const col = await ev(`(function(){
        var r=document.querySelector('.drawer-list .drawer-item'), d=document.querySelector('.drawer-item .di');
        var a=r.getBoundingClientRect(), b=d.getBoundingClientRect();
        var last=[].slice.call(document.querySelectorAll('.drawer-list .drawer-item')).pop().getBoundingClientRect();
        return {x:Math.round(b.left-6), y:Math.round(a.top-4), w:Math.round(b.width+12), h:Math.round(last.bottom-a.top+8)};
      })()`);
      const s = await send('Page.captureScreenshot', { format: 'png', clip: { x: col.x, y: col.y, width: col.w, height: col.h, scale: 4 } });
      if (s.result && s.result.data) {
        const f = path.join(OUT, 'dw_icons_4x.png');
        fs.writeFileSync(f, Buffer.from(s.result.data, 'base64'));
        console.log('出图：' + f + '  (' + col.w + '×' + col.h + ' @4x)');
      }
      /* 整抽屉一张（跟用户截图同一视角，肉眼比对用） */
      const full = await ev(`(function(){var d=document.querySelector('.drawer').getBoundingClientRect();return {x:Math.round(d.left),y:Math.round(d.top),w:Math.round(d.width),h:Math.round(d.height)};})()`);
      const s2 = await send('Page.captureScreenshot', { format: 'png', clip: { x: full.x, y: full.y, width: full.w, height: full.h, scale: 1.6 } });
      if (s2.result && s2.result.data) {
        const f2 = path.join(OUT, 'dw_full.png');
        fs.writeFileSync(f2, Buffer.from(s2.result.data, 'base64'));
        console.log('出图：' + f2);
      }
      /* 逐枚单拍（TILES=1）：每枚按 .di 方框裁一张 9x 图，给「改前/改后」并排拼图用。 */
      if (process.env.TILES === '1') {
        const list = await ev(`[].slice.call(document.querySelectorAll('.drawer-list .drawer-item')).map(function(r){var d=r.querySelector('.di').getBoundingClientRect();return {k:r.getAttribute('data-k'),x:Math.round(d.left),y:Math.round(d.top),w:Math.round(d.width),h:Math.round(d.height)};})`);
        for (const t of list) {
          const st = await send('Page.captureScreenshot', { format: 'png', clip: { x: t.x, y: t.y, width: t.w, height: t.h, scale: 9 } });
          if (st.result && st.result.data) fs.writeFileSync(path.join(OUT, 'tile_' + t.k + '.png'), Buffer.from(st.result.data, 'base64'));
        }
        console.log('单拍：' + list.map(t => t.k).join(','));
      }
    }
  } catch (e) { console.log('异常：' + (e && e.stack || e)); }
  finally {
    try { if (ws) ws.close(); } catch (e) { }
    try { chrome.kill(); } catch (e) { }
    try { server.kill(); } catch (e) { }
    await sleep(600);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
  }
})();
