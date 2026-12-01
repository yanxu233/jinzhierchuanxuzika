/* ===========================================================
   _probe_screen_fit_preview.cjs — v169 屏幕适配实时预览量具（2026-11-29）
   用户报「在设置里打开【屏幕适配】没有实时预览」：从设置进这一页时背后没有
   聊天页可看，滑杆改完只能凭数字猜。现在面板顶上有一张缩略示意屏，
   顶栏位置／隐藏顶栏／面板高度三处都跟着滑杆当场变。
   这支守：预览在 DOM 里、三处联动真生效、滑杆仍走原来的落账口。
   跑法：node tools/_probe_screen_fit_preview.cjs   （自己起 8811；图到 _shots/probe/）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8811, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-sfprev-' + Date.now());
const OUT = path.join(ROOT, '_shots', 'probe');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c && !c.__err) { pass++; console.log('  PASS  ' + n + (x ? '  ' + x : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + x : '') + (c && c.__err ? '  ' + c.__err : '')); } };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) { } if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) { } await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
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
    /* 开屏窗外那层会把地址带回首页，等它走完再进设置，别量到半途的页面。 */
    await sleep(4200);
    await ev(`(function(){var h=document.querySelector('.hello');if(h)h.remove();return 1;})()`);
    await ev(`location.hash = '#/settings'`);
    for (let i = 0; i < 60; i++) { if ((await ev(`XZ.view`)) === 'settings') break; await sleep(150); }

    console.log('\n[1] 从设置目录进屏幕适配，预览就在面板里');
    await ev(`document.querySelector('.dv-row[data-k="screen"]').click()`); await sleep(350);
    ok('面板已开', await ev(`!!document.querySelector('#sfTop') && !!document.querySelector('#sfPan')`));
    ok('缩略预览卡在 DOM', await ev(`!!document.querySelector('.sf-preview-card #sfPreview .sfp-screen')`));
    ok('预览有顶栏／气泡／面板／输入行', await ev(`
      (function(){var p=document.querySelector('#sfPreview');
        return !!(p.querySelector('.sfp-hero') && p.querySelector('.sfp-bub') && p.querySelector('.sfp-pan') && p.querySelector('.sfp-input'));})()`));
    ok('预览只是画着（pointer-events:none）', await ev(`getComputedStyle(document.querySelector('.sfp-hero')).pointerEvents === 'none'`));
    ok('预览不铺新色相（示意屏吃 --bg）', await ev(`!!getComputedStyle(document.querySelector('.sfp-screen')).backgroundColor`));

    console.log('\n[2] 顶栏滑杆 → 预览顶栏当场挪');
    const beforeY = await ev(`getComputedStyle(document.querySelector('.sfp-hero')).transform`);
    await ev(`(function(){var e=document.querySelector('#sfTop');e.value='120';e.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
    const afterY = await ev(`getComputedStyle(document.querySelector('.sfp-hero')).transform`);
    ok('顶栏位置写进预览变量', (await ev(`document.querySelector('#sfPreview').style.getPropertyValue('--sfp-top')`)) === '27.3px',
      await ev(`document.querySelector('#sfPreview').style.getPropertyValue('--sfp-top')`));
    ok('预览顶栏真的下移了', beforeY !== afterY && String(afterY).indexOf('27.3') > -1, beforeY + ' → ' + afterY);
    ok('滑杆仍走原落账口（真值也变了）', (await ev(`XZ.cxTopShift()`)) === 120, await ev(`XZ.cxTopShift()`));
    await ev(`(function(){var e=document.querySelector('#sfTop');e.value='0';e.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);

    console.log('\n[3] 隐藏顶栏 → 预览收起并留 ⌄');
    await ev(`(function(){var e=document.querySelector('#sfHide');e.checked=true;e.dispatchEvent(new Event('change',{bubbles:true}));return 1;})()`);
    ok('预览挂上收起态', await ev(`document.querySelector('#sfPreview').classList.contains('sfp--nohero')`));
    ok('⌄ 浮标露出来', await ev(`getComputedStyle(document.querySelector('.sfp-reveal')).display !== 'none'`));
    await ev(`(function(){var e=document.querySelector('#sfHide');e.checked=false;e.dispatchEvent(new Event('change',{bubbles:true}));return 1;})()`);
    ok('再开回来 ⌄ 收起', await ev(`!document.querySelector('#sfPreview').classList.contains('sfp--nohero')`));

    console.log('\n[4] 面板高度滑杆 → 预览底栏当场长高');
    const h0 = await ev(`Math.round(document.querySelector('.sfp-pan').getBoundingClientRect().height)`);
    await ev(`(function(){var e=document.querySelector('#sfPan');e.value='75';e.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
    const h1 = await ev(`Math.round(document.querySelector('.sfp-pan').getBoundingClientRect().height)`);
    ok('预览面板变量跟到 75%', (await ev(`document.querySelector('#sfPreview').style.getPropertyValue('--sfp-pan')`)) === '75%');
    ok('预览面板真的长高了', h1 > h0 + 30, h0 + ' → ' + h1);
    ok('面板高度仍走原落账口', (await ev(`XZ.cxPanelH()`)) === 75, await ev(`XZ.cxPanelH()`));
    await ev(`(function(){var e=document.querySelector('#sfPan');e.value='48';e.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
    await shot('sf_preview');

    console.log('\n[5] 回到默认不留脏账');
    await ev(`document.querySelector('#sfTopReset').click()`); await sleep(120);
    await ev(`document.querySelector('#sfPanReset').click()`); await sleep(120);
    ok('顶栏回默认', (await ev(`XZ.cxTopShift()`)) === 0, await ev(`XZ.cxTopShift()`));
    ok('面板回默认', (await ev(`XZ.cxPanelH()`)) === 48, await ev(`XZ.cxPanelH()`));
    ok('预览也跟着回默认', (await ev(`document.querySelector('#sfPreview').style.getPropertyValue('--sfp-top')`)) === '0px');
  } catch (e) { fail++; console.log('异常：' + (e && e.stack || e)); }
  finally {
    try { if (ws) ws.close(); } catch (e) { }
    try { chrome.kill(); } catch (e) { }
    try { server.kill(); } catch (e) { }
    await sleep(600);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
    console.log('\n结果：PASS ' + pass + ' / FAIL ' + fail);
    process.exitCode = fail ? 1 : 0;
  }
})();
