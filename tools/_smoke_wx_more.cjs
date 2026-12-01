/* ===========================================================
   _smoke_wx_more.cjs — 天气格「更多」入口（2026-12-01）
   用户口径：「天气功能里 ui 无法点击查看全部然后切换，只能向右滑动，
   这样用户会不知道还有这些天气」。
   修法照礼物屋分类条（.gf-more）那套：横滚右端 sticky 钉一枚虚线
   「更多 7」，点开四列铺满全 11 档；选一档自动收起并把选中格滚进视野；
   打开面板时当前档不在首屏也先滚进视野。

   量这些：
   0. 折叠态：#wxMore 在、文字「更多 7」、aria-expanded=false；
      grid 仍 nowrap 横滚；子项＝11 格 .wx-cell ＋ 它自己＝12。
   1. sticky 可见：更多钮右缘贴 grid 右缘、左缘在视野内（不被滚出去）。
   2. 点「更多」→ is-expanded；aria-expanded=true、文字「收起」；
      computed flex-wrap=wrap；横向无溢出；更多钮与格子同宽（3×4 铺满）。
   3. 展开态选「晴天」→ 天气落盘、自动收起、文字回「更多 7」。
   4. 收起后选中的 clear 格滚进视野（left≥grid 左、right≤grid 右）。
   5. 再点「更多」展开、再点「收起」收回（来回 toggle 都通）。
   6. 折叠态点首屏格「下雨」照常切档，不受更多钮影响。
   7. 关掉重开：当前档 clear 不在首屏四格，打开后被滚进视野。
   8. 全程零 console 异常。
   SHOT=1 时出 _shots/_wx_more_{fold,open}.png。

   用法：NODE_PATH=…node_modules node tools/_smoke_wx_more.cjs
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8849, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-wxmore-' + Date.now());
const SHOT = !!process.env.SHOT;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function chk(name, ok, got) {
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); }
}

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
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
    /* 开屏与招呼层先退场，别挡后面的几何读数。
       ⚠ hide() 受 minMs 约束不是立刻退：实测约 3 秒才 .boot--out，等够再点招呼层。 */
    await ev('(function(){if(window.XZ&&XZ.splash&&XZ.splash.hide)XZ.splash.hide();return true})()');
    await sleep(3600);
    await ev('(function(){var x=document.querySelector(".hello-x");if(x)x.click();return true})()');
    await sleep(400);

    const readGrid = `(function(){
      var g=document.getElementById('wxGrid'); if(!g) return null;
      var more=document.getElementById('wxMore'); if(!more) return null;
      var gr=g.getBoundingClientRect(), mr=more.getBoundingClientRect();
      var cs=getComputedStyle(g);
      return {
        cells: g.querySelectorAll('.wx-cell').length,
        wxBtns: g.querySelectorAll('button[data-wx]').length,
        moreText: more.textContent,
        aria: more.getAttribute('aria-expanded'),
        wrap: cs.flexWrap, ovx: cs.overflowX,
        expanded: g.classList.contains('is-expanded'),
        sticky: getComputedStyle(more).position,
        moreRight: Math.round(mr.right), moreLeft: Math.round(mr.left),
        gridRight: Math.round(gr.right), gridLeft: Math.round(gr.left),
        overX: g.scrollWidth - g.clientWidth,
        moreW: Math.round(mr.width)
      };
    })()`;
    const cellVisible = (k) => `(function(){
      var b=document.querySelector('#wxGrid button[data-wx="${k}"]'); var g=document.getElementById('wxGrid');
      if(!b||!g) return null;
      var br=b.getBoundingClientRect(), gr=g.getBoundingClientRect();
      return {left: Math.round(br.left), right: Math.round(br.right), gl: Math.round(gr.left), grR: Math.round(gr.right)};
    })()`;

    /* —— 打开天气面板 —— */
    await ev('XZ.openWeather(); true');
    await sleep(400);
    let s = await ev(readGrid);
    chk('面板开着，更多钮在', !!s && s.cells === 11, s);

    /* 0. 折叠态基础 */
    chk('折叠：11 格天气 + 更多钮 = 12 个子项', s.cells === 11 && s.wxBtns === 11, s);
    chk('折叠：文字「更多 7」', s.moreText === '更多 7', s.moreText);
    chk('折叠：aria-expanded=false', s.aria === 'false', s.aria);
    chk('折叠：grid 仍 nowrap 横滚', s.wrap === 'nowrap' && s.overX > 0, { wrap: s.wrap, overX: s.overX });
    chk('折叠：更多钮是 sticky', s.sticky === 'sticky', s.sticky);

    /* 1. sticky 右缘可见 */
    chk('更多钮右缘贴 grid 右缘（永远看得见）', Math.abs(s.moreRight - s.gridRight) <= 8, s);
    chk('更多钮整枚在视野内', s.moreLeft > s.gridLeft - 2 && s.moreRight <= s.gridRight + 2, s);
    await shot('_wx_more_fold.png');

    /* 2. 展开 */
    await ev('document.getElementById("wxMore").click(); true');
    await sleep(250);
    s = await ev(readGrid);
    chk('展开：is-expanded 挂上', s.expanded === true, s);
    chk('展开：aria-expanded=true', s.aria === 'true', s.aria);
    chk('展开：文字「收起」', s.moreText === '收起', s.moreText);
    chk('展开：flex-wrap 换行', s.wrap === 'wrap', s.wrap);
    chk('展开：横向无溢出（11 格＋它自己正好 3×4）', s.overX <= 0, s.overX);
    chk('展开：更多钮与格子同宽', s.moreW >= 60, s.moreW);
    await shot('_wx_more_open.png');
    const docX0 = await ev('document.documentElement.scrollLeft + document.body.scrollLeft');
    chk('展开时整页没被横向滚', docX0 === 0, docX0);

    /* 3. 展开态选「晴天」→ 自动收起 */
    await ev('document.querySelector(\'#wxGrid button[data-wx="clear"]\').click(); true');
    await sleep(250);
    s = await ev(readGrid);
    const wxNow = await ev('XZ.season.weather()');
    chk('晴天落档', wxNow === 'clear', wxNow);
    chk('选档后自动收起', s.expanded === false && s.moreText === '更多 7' && s.aria === 'false', s);

    /* 4. 收起后选中的 clear 格滚进视野 */
    const c = await ev(cellVisible('clear'));
    chk('clear 格滚进视野（右缘≤grid 右、左缘≥grid 左）',
      c && c.left >= c.gl - 1 && c.right <= c.grR + 1, c);
    const docX1 = await ev('document.documentElement.scrollLeft + document.body.scrollLeft');
    chk('滚格进视野没把整页拖横（scrollIntoView 之戒）', docX1 === 0, docX1);

    /* 5. 来回 toggle */
    await ev('document.getElementById("wxMore").click(); true');
    await sleep(200);
    let s2 = await ev(readGrid);
    chk('再点「更多」展开', s2.expanded === true, s2);
    await ev('document.getElementById("wxMore").click(); true');
    await sleep(200);
    s2 = await ev(readGrid);
    chk('再点「收起」收回', s2.expanded === false && s2.moreText === '更多 7', s2);

    /* 6. 折叠态点首屏格照常切档 */
    await ev('document.querySelector(\'#wxGrid button[data-wx="rain"]\').click(); true');
    await sleep(250);
    chk('折叠态点「下雨」照常切档', (await ev('XZ.season.weather()')) === 'rain', await ev('XZ.season.weather()'));

    /* 7. 关掉重开：当前档 rain 不在首屏四格（rain 是第 2 格，在首屏；
       换成 clear 再重开才有「滚进视野」可量） */
    await ev('XZ.season.setWeather("clear"); true');
    await ev('XZ.closeSheet(); true');
    await sleep(300);
    await ev('XZ.openWeather(); true');
    await sleep(400);
    const c2 = await ev(cellVisible('clear'));
    chk('重开面板：当前档 clear 被滚进视野',
      c2 && c2.left >= c2.gl - 1 && c2.right <= c2.grR + 1, c2);
    const docX2 = await ev('document.documentElement.scrollLeft + document.body.scrollLeft');
    chk('重开滚档也没把整页拖横', docX2 === 0, docX2);

    /* 8. 异常 */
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
