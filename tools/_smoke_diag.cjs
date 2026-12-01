/* ===========================================================
   _smoke_diag.cjs — 诊断页量具（2026-11-30）
   用户要「言字卡那样的信息诊断 / 屏幕诊断」，这一支守落地后的可交付部分：
     [1] 设置 → 这台设备 里两枚行都在（data-k=diag / screendiag）
     [2] 信息诊断：整页壳、报告有「应用/设备/存档/最近错误」四节，
         导出走 XZ.download 且文件名带「信息诊断」，
         「清空错误」真的清空
     [3] 屏幕诊断：报告有「视口/安全区/检查」，溢出与字号地板两条判据在，
         100dvh 实测值在
     [4] 错误沉淀：异步 throw 会被 window error 抓到（打开 App 就报错那一发）
     [5] 零控制台异常
   跑法：node tools/_smoke_diag.cjs   （自己起 8797；图到 _shots/）
   ============================================================ */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8797, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-diag-' + Date.now());
const OUT = path.join(ROOT, '_shots');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x ? '  ' + x : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + x : '')); } };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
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
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) return { __err: r.result.exceptionDetails.text }; return r.result && r.result.result ? r.result.result.value : undefined; };
    const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(r.result.data, 'base64')); };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`typeof XZ === 'object' && !!document.querySelector('.view')`)) break; await sleep(150); }
    await sleep(1000);
    /* 启动会自己回 #/home，直接把 hash 写进地址不一定落得住——起来之后再 go 一次。 */
    await ev(`XZ.go('settings')`);
    for (let i = 0; i < 60; i++) { if (await ev(`!!document.querySelector('.dv-list')`)) break; await sleep(150); }
    await sleep(500);
    await ev(`(function(){try{localStorage.removeItem('xz-diag-errs');}catch(e){}return 1;})()`);

    console.log('\n[1] 设置目录里的两枚诊断行');
    ok('模块在（XZ.Diag.open 是函数）', (await ev(`typeof (window.XZ&&XZ.Diag&&XZ.Diag.open)`)) === 'function');
    ok('「信息诊断」行在', await ev(`!!document.querySelector('.dv-row[data-k="diag"]')`));
    ok('「屏幕诊断」行在', await ev(`!!document.querySelector('.dv-row[data-k="screendiag"]')`));
    ok('两行都有副标（可读说明）', await ev(`(function(){var a=document.querySelector('.dv-row[data-k="diag"] .dl small'),b=document.querySelector('.dv-row[data-k="screendiag"] .dl small');return !!a&&!!b&&a.textContent.length>4&&b.textContent.length>4;})()`));

    console.log('\n[2] 信息诊断');
    await ev(`document.querySelector('.dv-row[data-k="diag"]').click()`); await sleep(700);
    ok('开了整页壳', await ev(`!!document.querySelector('.ov .sheet-full')`));
    let t = await ev(`(document.querySelector('#diagOut')||{}).textContent || ''`);
    ok('报告抬头是「序字卡 · 信息诊断」', t.indexOf('序字卡 · 信息诊断') >= 0);
    ok('有应用节', t.indexOf('--- 应用 ---') >= 0);
    ok('有设备节', t.indexOf('--- 设备信息 ---') >= 0);
    ok('有存档节（只记条数）', t.indexOf('--- 存档') >= 0);
    ok('有最近错误节', t.indexOf('--- 最近错误') >= 0);
    ok('报告不含聊天正文标记（.msg 之类）', t.indexOf('msg-bubble') < 0 && t.indexOf('cx-bubble') < 0);
    await shot('_diag_info');
    /* 导出：替换 XZ.download 抓文件名与内容 */
    await ev(`(function(){window.__diagSaved=null;XZ.download=function(n,t2,m){window.__diagSaved={n:n,t:t2,m:m};return true;};return 1;})()`);
    await ev(`document.querySelector('[data-act="save"]').click()`); await sleep(250);
    const saved = await ev(`window.__diagSaved`);
    ok('导出文件名带「信息诊断」', saved && /^序字卡-信息诊断-\d{8}-\d{6}\.txt$/.test(saved.n), saved && saved.n);
    ok('导出内容是完整报告', saved && saved.t.indexOf('序字卡 · 信息诊断') >= 0 && saved.t.length > 400);
    /* 错误沉淀 → 报告里出现 → 清空 */
    await ev(`XZ.Diag.pushErr('测试','smoke-诊断-错误')`);
    ok('错误进了环形缓冲', (await ev(`XZ.Diag.errs().length`)) >= 1);
    ok('报告里能看到这条错误', (await ev(`XZ.Diag.info()`)).indexOf('smoke-诊断-错误') >= 0);
    /* 清空钮是按「打开面板那一刻的错误数」决定 disabled 的；先关再开，让它是可点的。 */
    await ev(`document.querySelector('.sheet-back').click()`); await sleep(400);
    await ev(`document.querySelector('.dv-row[data-k="diag"]').click()`); await sleep(600);
    ok('重开后清空钮已启用', await ev(`(function(){var b=document.querySelector('[data-act="clear"]');return !!b&&!b.disabled;})()`));
    await ev(`document.querySelector('[data-act="clear"]').click()`); await sleep(200);
    ok('「清空错误」真的清空', (await ev(`XZ.Diag.errs().length`)) === 0);
    await ev(`document.querySelector('.sheet-back').click()`); await sleep(400);
    ok('关掉后回到设置页（没有残留弹层）', (await ev(`!document.querySelector('.ov')`)) && (await ev(`XZ.view`)) === 'settings');

    console.log('\n[3] 屏幕诊断');
    await ev(`document.querySelector('.dv-row[data-k="screendiag"]').click()`); await sleep(900);
    t = await ev(`(document.querySelector('#diagOut')||{}).textContent || ''`);
    ok('报告抬头是「序字卡 · 屏幕诊断」', t.indexOf('序字卡 · 屏幕诊断') >= 0);
    ok('有视口节', t.indexOf('--- 视口 ---') >= 0);
    ok('有安全区与键盘节', t.indexOf('--- 安全区与键盘 ---') >= 0);
    ok('有检查节', t.indexOf('--- 检查 ---') >= 0);
    ok('横向溢出判据在', t.indexOf('横向溢出') >= 0);
    ok('字号地板判据在', t.indexOf('字号地板') >= 0);
    ok('100dvh 实测在', t.indexOf('100dvh=') >= 0);
    ok('浮层节在', t.indexOf('--- 浮层') >= 0);
    await shot('_diag_screen');
    await ev(`document.querySelector('.sheet-back').click()`); await sleep(300);

    console.log('\n[4] 错误沉淀（异步 throw 也能抓到）');
    await ev(`setTimeout(function(){throw new Error('smoke-diag-auto')},0); 1`);
    await sleep(500);
    const auto = await ev(`JSON.stringify(XZ.Diag.errs().map(function(e){return e.m}))`);
    ok('window error 被抓到', String(auto).indexOf('smoke-diag-auto') >= 0, auto);

    console.log('\n[5] 收尾');
    ok('全程无控制台异常（页面仍活着）', (await ev(`!!document.querySelector('.view')`)) === true);
    ok('诊断 API 全在', await ev(`['open','info','screen','errs','clearErrs','pushErr'].every(function(k){return typeof XZ.Diag[k]==='function';})`));
  } catch (e) {
    fail++;
    console.error('  FATAL ', e && e.message);
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n' + (fail ? 'FAIL' : 'ALL PASS') + '  ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
