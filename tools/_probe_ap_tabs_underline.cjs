/* ===========================================================
   _probe_ap_tabs_underline.cjs — 外观页签条回归量具（2026-12-01）
   用户圈图：「页面」选中页签浮一块白方砖、墨线消失。
   根因：页签条挂着多余的 seg 类，v135/v166 的 `.seg button.on`
   （纸白底＋shadow-1 浮起＋border-color:transparent）按文件顺序
   盖掉 v106 `.sheet-tabs button.on` 的下划线选中态。
   修法：两处页签条（XZ.sheet 切页签 ＋ ViewAppearance）摘掉 seg。
   判据：#apTabs 选中钮 background 为 none/透明、box-shadow 为 none、
         有 2px 墨线；容器无圆角胶囊底。截图 _shots/probe/。
   跑法：node tools/_probe_ap_tabs_underline.cjs
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8877, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-aptab-' + Date.now());
const OUT = path.join(ROOT, '_shots', 'probe');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x ? '  ' + x : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + x : '')); } };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) { } if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) { } await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && (t.url || '').indexOf('about:blank') === 0) || (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) return { __err: r.result.exceptionDetails.text }; return r.result && r.result.result ? r.result.result.value : undefined; };
    const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(r.result.data, 'base64')); };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`)) break; await sleep(150); }
    await sleep(4200);
    await ev(`(function(){var h=document.querySelector('.hello');if(h)h.remove();return 1;})()`);
    await ev(`location.hash = '#/appearance'`);
    for (let i = 0; i < 60; i++) { if ((await ev(`XZ.view`)) === 'appearance') break; await sleep(150); }
    await sleep(400);

    console.log('\n[1] 页签条骨架');
    ok('外观页页签条不带 seg 类', await ev(`!document.querySelector('#apTabs').classList.contains('seg')`));
    ok('页签条带 sheet-tabs', await ev(`document.querySelector('#apTabs').classList.contains('sheet-tabs')`));

    console.log('\n[2] 选中态是下划线不是白胶囊（2026-12-04 v335：圆角短墨线，切换有过渡）');
    const st = await ev(`(function(){
      var b = document.querySelector('#apTabs button.on');
      if (!b) return null;
      var cs = getComputedStyle(b);
      var af = getComputedStyle(b, '::after');
      return { bg: cs.backgroundColor, bsh: cs.boxShadow, bbw: cs.borderBottomWidth, bbc: cs.borderBottomColor,
               radius: cs.borderRadius, cls: b.className,
               afH: af.height, afW: af.width, afBg: af.backgroundColor, afR: af.borderRadius, afOp: af.opacity };
    })()`);
    ok('选中钮存在', !!st && !!st.cls, st && st.cls);
    ok('选中钮无白底', !!st && (st.bg === 'rgba(0, 0, 0, 0)'), st && st.bg);
    ok('选中钮无浮起影', !!st && st.bsh === 'none', st && st.bsh);
    ok('旧 2px 直角黑线退场（占位透明，不再通黑压线）',
      !!st && st.bbw === '2px' && st.bbc === 'rgba(0, 0, 0, 0)', st && (st.bbw + ' ' + st.bbc));
    /* 2026-12-04 二改（用户圈图「还是黑线啊，没有任何区别」）：v337 首版 ::after 是
       left:0;right:0 全宽——静止时跟旧直线没差别，旧判据没钉宽度混过去了。
       现在补：必须是 ≤24px 的定宽短墨线。 */
    const afWpx = st ? parseFloat(st.afW) : NaN;
    ok('选中线是 ::after 圆角短墨线（2.5px、圆角、实色、≤24px 短线）',
      !!st && st.afH === '2.5px' && st.afBg !== 'rgba(0, 0, 0, 0)' && st.afR === '2px' && st.afOp === '1'
        && isFinite(afWpx) && afWpx <= 24,
      st && (st.afH + ' ' + st.afW + ' ' + st.afBg + ' ' + st.afR + ' op=' + st.afOp));
    const bar = await ev(`(function(){
      var el = document.querySelector('#apTabs');
      var cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, radius: cs.borderRadius, bw: cs.borderBottomWidth };
    })()`);
    ok('页签条容器透明、非胶囊', !!bar && bar.bg === 'rgba(0, 0, 0, 0)' && bar.radius === '0px', bar && JSON.stringify(bar));

    console.log('\n[3] 切到「页面」页签复测');
    await ev(`document.querySelector('#apTabs [data-tk="page"]').click()`); await sleep(450);
    const st2 = await ev(`(function(){
      var b = document.querySelector('#apTabs button.on');
      var cs = getComputedStyle(b);
      var af = getComputedStyle(b, '::after');
      return { bg: cs.backgroundColor, bsh: cs.boxShadow, tk: b.getAttribute('data-tk'),
               afH: af.height, afW: af.width, afOp: af.opacity };
    })()`);
    ok('页面页签选中无白底', !!st2 && st2.bg === 'rgba(0, 0, 0, 0)', st2 && st2.bg);
    ok('页面页签选中无浮起影', !!st2 && st2.bsh === 'none', st2 && st2.bsh);
    ok('页面页签选中线跟过去（::after 短线亮着、≤24px）',
      !!st2 && st2.afH === '2.5px' && st2.afOp === '1' && isFinite(parseFloat(st2.afW)) && parseFloat(st2.afW) <= 24,
      st2 && (st2.afH + ' ' + st2.afW + ' op=' + st2.afOp));
    await shot('ap_tabs_underline');

    console.log('\n' + pass + ' pass, ' + fail + ' fail');
  } finally {
    try { if (ws) ws.close(); } catch (e) { }
    try { chrome.kill(); } catch (e) { }
    try { server.kill(); } catch (e) { }
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
  }
  process.exit(fail ? 1 : 0);
})();
