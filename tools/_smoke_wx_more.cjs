/* ===========================================================
   _smoke_wx_more.cjs — 天气格：十一档全部摊开（2026-12-07 重写）
   用户口径：「侧边栏打开天气功能页面的 UI 还是杂乱」。上一版把十一档收进
   横滑一行，右端 sticky 钉一枚「更多 7」，真机上第 4 格被那枚虚线钮压住一半。
   现在改回 4×3 全摊开：不横滑、不藏、不压。

   这一支量这些（名字保留，因为 AGENTS/回归清单按文件名点将）：
   0. 源码：不再有 #wxMore / wxExpanded；winter.css 的 v140 把 .wx-grid 改回换行。
   1. 面板开着：11 格 / 11 枚 data-wx，没有 #wxMore；
      grid computed flex-wrap=wrap、overflowX 不是 auto/scroll，
      scrollWidth <= clientWidth（横向无溢出）。
   2. 11 格全整枚落在 grid 框内（没有被裁掉、没有压在框外）。
   3. 排成 4/4/3 三行；末行居中（第一格左缘不在 grid 左缘）。
   4. 点「晴天」照常落档、选中态跟着换。
   5. 关掉重开：当前档 afterrain 仍在视野里且亮着。
   6. 320 窄屏：仍无横向溢出，11 格都在框内，格子之间互不重叠。
   7. 全程零 console 异常。

   用法：node tools/_smoke_wx_more.cjs （SHOT=1 出两张图）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
/* 静态判据永远读源码；XZ_SERVE=dist 只换服务目录（与仓里其它量具同一口径）。 */
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PORT = 8849, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-wxgrid-' + Date.now());
const SHOT = !!process.env.SHOT;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function chk(name, ok, got) {
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); }
}

(async () => {
  /* 源码口径：横滑＋「更多」那套已经退场，别让谁又写回来 */
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/winter.css'), 'utf8');
  chk('源码：app.js 里不再有 #wxMore', !/id="wxMore"/.test(appSrc));
  chk('源码：不再有 wxExpanded', !/wxExpanded/.test(appSrc));
  const v140 = cssSrc.slice(cssSrc.indexOf('v140 · 天气面板'));
  chk('源码：v140 把 .wx-grid 改回换行', v140.length > 0 && /\.wx-grid\{[\s\S]*?flex-wrap:wrap/.test(v140));

  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: SERVE, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-proxy-server',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  const consoleErrors = [];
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
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && (t.url === 'about:blank' || t.url.indexOf('http://127.0.0.1:' + PORT) === 0));
    if (!page) throw new Error('没找到自己的那枚页签');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') consoleErrors.push(String(m.params && m.params.exceptionDetails && m.params.exceptionDetails.text || 'exception'));
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') consoleErrors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error(r.error.message);
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text || 'eval error');
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const shot = async (name) => {
      if (!SHOT) return;
      const r = await send('Page.captureScreenshot', { format: 'png' });
      const dir = path.join(ROOT, '_shots');
      try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
      fs.writeFileSync(path.join(dir, name), Buffer.from(r.result.data, 'base64'));
      console.log('  [shot] ' + name);
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: BASE });
    await sleep(1200);
    for (let i = 0; i < 30; i++) {
      if (await ev('!!(window.XZ && document.getElementById("chatList"))')) break;
      await sleep(200);
    }
    /* 开屏与招呼层先退场，别挡后面的几何读数。 */
    await ev('(function(){if(window.XZ&&XZ.splash&&XZ.splash.hide)XZ.splash.hide();return true})()');
    await sleep(3600);
    await ev('(function(){var x=document.querySelector(".hello-x");if(x)x.click();return true})()');
    await sleep(400);

    const readGrid = `(function(){
      var g=document.getElementById('wxGrid'); if(!g) return null;
      var gr=g.getBoundingClientRect();
      var cs=getComputedStyle(g);
      var cells=[].slice.call(g.querySelectorAll('.wx-cell'));
      var boxes=cells.map(function(c){
        var r=c.getBoundingClientRect(), b=c.querySelector('button[data-wx]');
        return {k:b?b.getAttribute('data-wx'):'',l:Math.round(r.left),r:Math.round(r.right),t:Math.round(r.top),b:Math.round(r.bottom)};
      });
      var rows={};boxes.forEach(function(b){rows[b.t]=(rows[b.t]||0)+1;});
      return {
        cells: cells.length,
        wxBtns: g.querySelectorAll('button[data-wx]').length,
        more: !!document.getElementById('wxMore'),
        wrap: cs.flexWrap, ovx: cs.overflowX,
        overX: g.scrollWidth - g.clientWidth,
        gl: Math.round(gr.left), gr: Math.round(gr.right),
        boxes: boxes,
        rowCounts: Object.keys(rows).sort(function(a,b){return a-b;}).map(function(k){return rows[k];})
      };
    })()`;

    /* —— 打开天气面板 —— */
    await ev('XZ.openWeather(); true');
    await sleep(400);
    let s = await ev(readGrid);
    chk('面板开着，11 格天气都在', !!s && s.cells === 11 && s.wxBtns === 11, s && { cells: s.cells, wx: s.wxBtns });
    chk('不再有「更多」按钮', !!s && s.more === false, s && s.more);
    chk('grid 是换行布局（不再横滑）', !!s && s.wrap === 'wrap' && s.ovx !== 'auto' && s.ovx !== 'scroll', s && { wrap: s.wrap, ovx: s.ovx });
    chk('横向无溢出（scrollWidth 不超出 clientWidth）', !!s && s.overX <= 0, s && s.overX);
    chk('11 格都整枚落在 grid 框内', !!s && s.boxes.every(b => b.l >= s.gl - 1 && b.r <= s.gr + 1), s && s.boxes);
    chk('排成 4/4/3 三行', !!s && s.rowCounts.join('/') === '4/4/3', s && s.rowCounts);
    const firstInLastRow = s && s.boxes[s.boxes.length - 3];
    chk('末行居中（第一格左缘离 grid 左缘有一段）', !!firstInLastRow && firstInLastRow.l > s.gl + 4, firstInLastRow && { l: firstInLastRow.l, gl: s.gl });
    await shot('_wx_grid_open.png');

    /* 点「晴天」落档 */
    await ev('document.querySelector(\'#wxGrid button[data-wx="clear"]\').click(); true');
    await sleep(250);
    chk('点「晴天」落档', (await ev('XZ.season.weather()')) === 'clear', await ev('XZ.season.weather()'));
    chk('选中态跟着换', await ev('document.querySelector(\'#wxGrid button[data-wx="clear"]\').classList.contains("on") && document.querySelectorAll(\'#wxGrid button[data-wx].on\').length === 1'));
    chk('aria-pressed 与选中态同步（读屏知道现在哪一档）', await ev(`(function(){
      var bs=[].slice.call(document.querySelectorAll('#wxGrid button[data-wx]'));
      var on=bs.filter(function(b){return b.getAttribute('aria-pressed')==='true'});
      var grid=document.getElementById('wxGrid');
      return bs.length===11 && on.length===1 && on[0].getAttribute('data-wx')==='clear' &&
        grid.getAttribute('role')==='group';
    })()`));

    /* 关掉重开：当前档仍在视野 */
    await ev('XZ.season.setWeather("afterrain"); true');
    await ev('XZ.closeSheet(); true');
    await sleep(300);
    await ev('XZ.openWeather(); true');
    await sleep(400);
    const vis = await ev(`(function(){
      var b=document.querySelector('#wxGrid button[data-wx="afterrain"]');var g=document.getElementById('wxGrid');
      if(!b||!g)return null;var br=b.getBoundingClientRect(),gr=g.getBoundingClientRect();
      return {on:b.classList.contains('on'),inside:br.left>=gr.left-1&&br.right<=gr.right+1,top:br.top>=0&&br.bottom<=innerHeight};
    })()`);
    chk('重开面板：afterrain 亮着且在视野内', !!vis && vis.on === true && vis.inside === true, vis);

    /* 320 窄屏 */
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: 1, mobile: true });
    await sleep(450);
    s = await ev(readGrid);
    chk('320：11 格都还在', !!s && s.cells === 11, s && s.cells);
    chk('320：仍无横向溢出', !!s && s.overX <= 0, s && s.overX);
    chk('320：11 格都在 grid 框内', !!s && s.boxes.every(b => b.l >= s.gl - 1 && b.r <= s.gr + 1), s && s.boxes);
    let overlap = false;
    if (s) {
      for (let i = 0; i < s.boxes.length; i++) for (let j = i + 1; j < s.boxes.length; j++) {
        const a = s.boxes[i], b = s.boxes[j];
        if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) overlap = true;
      }
    }
    chk('320：格子之间互不重叠', !overlap, s && s.boxes);
    chk('320：仍是 4/4/3 三行', !!s && s.rowCounts.join('/') === '4/4/3', s && s.rowCounts);
    await shot('_wx_grid_320.png');

    chk('全程零 console 异常', consoleErrors.length === 0, consoleErrors.slice(0, 4));

    console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('BOOT FAIL: ' + (e && e.message || e));
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    for (let i = 0; i < 8; i++) {
      try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
      try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
    }
  }
})();
