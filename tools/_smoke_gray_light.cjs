/* 全站灰阶统一到抽屉选中行的浅灰（#f4f4f5）量具（2026-12-18）
   用户：「整个网站用的灰色还是太灰了，没有用我圈起来的地方的这种灰色」。
   判据：① 日间 --tint / --msg-out-bg = #f4f4f5（抽屉选中行同款）、--bg-2 #f1f1f2、--sw-off #e8e8ea；
        ② 选中钮/芯片、气泡、开关轨道、设置类页画布都跟着这一档，不再有 #f2f3f2 灰画布；
        ③ 夜间不被带白；④ app.js 成套配色派生同口径。
   跑法：node tools/_smoke_gray_light.cjs （自起随机端口） */
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PROFILE = path.join(os.tmpdir(), 'xz-graylight-' + Date.now());
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } };
const src = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

(async () => {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p === '/') p = '/index.html';
    fs.readFile(path.join(ROOT, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(d); });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const URL = 'http://127.0.0.1:' + PORT + '/index.html';
  let dp = 0;
  const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', URL], { stdio: 'ignore' });
  let ws;
  try {
    console.log('\n[1] 源码口径');
    const th = src('css/themes.css'), wi = src('css/winter.css'), mv = src('css/muse-views.css'), ap = src('js/app.js');
    ok('themes.css 日间灰阶：--tint/--msg-out-bg #f4f4f5、--bg-2 #f1f1f2、--sw-off #e8e8ea',
      /--tint:#f4f4f5/.test(th) && /--msg-out-bg:#f4f4f5/.test(th) && /--bg-2:#f1f1f2/.test(th) && /--sw-off:#e8e8ea/.test(th));
    ok('winter.css 同口径（冬季默认档）',
      /--tint:#f4f4f5/.test(wi) && /--msg-out-bg:#f4f4f5/.test(wi) && /--bg-2:#f1f1f2/.test(wi) && /--sw-off:#e8e8ea/.test(wi));
    ok('设置类页画布不再写死 #f2f3f2，改吃 --bg', !/view\.pane-page\{background:#f2f3f2\}/.test(mv));
    ok('app.js 成套配色派生：tint .05 / bg-2 .02 / sw-off .10',
      /out\['--tint'\] = rgbCss\(mixTo\(paper, ink, dark \? \.14 : \.05\)\)/.test(ap) &&
      /out\['--bg-2'\] = rgbCss\(mixTo\(bg, black, dark \? \.07 : \.02\)\)/.test(ap) &&
      /out\['--sw-off'\] = dark \? 'rgba\(255,255,255,\.14\)' : rgbCss\(mixTo\(paper, ink, \.10\)\)/.test(ap));

    for (let i = 0; i < 100 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!dp) await sleep(150); }
    let page = null; for (let i = 0; i < 60 && !page; i++) { try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page'); } catch (e) {} if (!page) await sleep(250); }
    if (!page) throw new Error('no target');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails)); return r.result && r.result.result ? r.result.result.value : undefined; };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: URL + '#/home' });
    for (let i = 0; i < 120; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`)) break; await sleep(150); }
    await sleep(700);
    await ev(`(function(){document.querySelectorAll('.hello,.hello-ov,.confirm,.gate').forEach(function(e){e.remove()}); return 1})()`);
    const v = k => ev(`getComputedStyle(document.documentElement).getPropertyValue('${k}').trim()`);
    const hex2rgb = h => { const m = /^#([0-9a-f]{6})$/i.exec(String(h || '').trim()); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };

    console.log('\n[2] 日间令牌真落到页面');
    const tint = await v('--tint'), bg2 = await v('--bg-2'), mob = await v('--msg-out-bg'), swo = await v('--sw-off');
    ok('--tint = #f4f4f5', /^#f4f4f5$/i.test(tint), tint);
    ok('--msg-out-bg = #f4f4f5', /^#f4f4f5$/i.test(mob), mob);
    ok('--bg-2 = #f1f1f2', /^#f1f1f2$/i.test(bg2), bg2);
    ok('--sw-off = #e8e8ea', /^#e8e8ea$/i.test(swo), swo);

    console.log('\n[3] 抽屉选中行（参考灰）与全站选中钮同款');
    await ev(`XZ.openDrawer()`); await sleep(500);
    const rowBg = await ev(`(function(){var e=document.querySelector('.drawer-list .dw-cbook .c-row.on');return e?getComputedStyle(e).backgroundColor:null})()`);
    ok('抽屉当前联系人行 = rgb(244,244,245)', rowBg === 'rgb(244, 244, 245)', rowBg);
    await ev(`XZ.closeDrawer()`); await sleep(300);
    await ev(`XZ.go('appearance')`); await sleep(800);
    const apBg = await ev(`(function(){var e=document.querySelector('.view.pane-page');return e?getComputedStyle(e).backgroundColor:null})()`);
    ok('外观页画布透明（环境底透出），不再写死 #f2f3f2 / 实灰', apBg === 'rgba(0, 0, 0, 0)' || apBg === 'transparent', apBg);
    const chip = await ev(`(function(){var e=document.querySelector('.ap-guide-ico,#paneBd .lk-live-btn');return e?getComputedStyle(e).backgroundColor:null})()`);
    ok('选中/图标底块 = rgb(244,244,245)（同抽屉行）', chip === 'rgb(244, 244, 245)', chip);
    const sw = await ev(`(function(){var e=document.querySelector('.sw:not(:checked)');if(!e){e=document.createElement('input');e.type='checkbox';e.className='sw';document.body.appendChild(e);var c=getComputedStyle(e).backgroundColor;e.remove();return c}return getComputedStyle(e).backgroundColor})()`);
    ok('开关轨道 = rgb(232,232,234)（浅灰，不是 #dde1e1）', sw === 'rgb(232, 232, 234)', sw);

    console.log('\n[4] 我的气泡跟着变浅');
    await ev(`(function(){var st=document.createElement('style');st.textContent='.atmo,.flakes{display:none!important}';document.head.appendChild(st);var cid=XZ.contactId();XZ.data.chats=XZ.data.chats||{};XZ.data.chats[cid]={msgs:[]};XZ.push('me','测试一句',{});XZ.push('ta','回你一句',{});XZ.touch();return 1})()`);
    await sleep(500);
    const bub = await ev(`(function(){var e=document.querySelector('.msg.msg-out .msg-bubble');return e?getComputedStyle(e).backgroundColor:null})()`);
    const nums = String(bub).match(/[0-9.]+/g) || [];
    let lum = 0;
    if (/^color\(srgb/.test(String(bub)) && nums.length >= 3) lum = (parseFloat(nums[0]) * 255 + parseFloat(nums[1]) * 255 + parseFloat(nums[2]) * 255) / 3;
    else if (nums.length >= 3) lum = (+nums[0] + +nums[1] + +nums[2]) / 3;
    ok('我的气泡实测区域亮度 ≥ 238（浅灰 #f4f4f5 一档）', lum >= 238, String(bub) + ' lum=' + lum.toFixed(1));

    console.log('\n[5] 夜间不被带白');
    await ev(`XZ.data.settings.theme='night'; XZ.save(); XZ.applyTheme();`); await sleep(400);
    const nTint = await v('--tint'), nMob = await v('--msg-out-bg');
    ok('夜间 --tint 仍深（非 #f4f4f5）', !/^#f4f4f5$/i.test(nTint) && hex2rgb(nTint) && hex2rgb(nTint)[0] < 100, nTint);
    ok('夜间 --msg-out-bg 仍深', !/^#f4f4f5$/i.test(nMob) && hex2rgb(nMob) && hex2rgb(nMob)[0] < 100, nMob);
    await ev(`XZ.data.settings.theme='glass'; XZ.save(); XZ.applyTheme();`); await sleep(200);

    console.log('\n[6] 零异常');
    const err = await ev(`window.__xzErr||null`);
    ok('无运行时异常', !err, err);

    console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
  } catch (e) {
    console.error('ERR', e && e.stack || e); fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { srv.close(); } catch (e) {}
    setTimeout(() => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }, 400);
  }
  process.exit(fail ? 1 : 0);
})();
