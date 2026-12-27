/* _smoke_ui_unify.cjs — UI 统一收口（2026-12-24 v523）
   用户：「做，但是 iOS 可能会卡，也可以用户取消透明玻璃。」
   判据：
     静态：v523 段存在；确认框玻璃只在 data-glass=1 下命中（--sheet-glass + --glass-blur-1 + 无模糊兜底）；
           商场分类选中纸白（--paper）、未选半透浅片（--card-2）；占卜 .dv-start 与电台 .rd-btn.main 吃 --ink-fill；
           字卡库分类 7 枚胶囊不挂逐枚 backdrop-filter。
     运行：玻璃开时确认框半透＋模糊；关掉玻璃后确认框回 --sheet-bg 实底、无模糊；
           商场分类选中比未选实且有影；占卜开始抽牌/电台播放墨底纸字；字卡库分类无逐枚 blur、外层抽屉仍有玻璃；
           零异常。
   跑法：node tools/_smoke_ui_unify.cjs（源码；XZ_SERVE=dist 跑 dist） */
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PROFILE = path.join(os.tmpdir(), 'xz-uiunify-' + Date.now());
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } };
const src = p => fs.readFileSync(path.join(SERVE, p), 'utf8');
const srcRoot = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
function alphaOf(c) {
  c = String(c || '').trim();
  if (c.indexOf('rgba(') === 0) { const p = c.slice(5, -1).split(','); return p.length >= 4 ? parseFloat(p[3]) : 1; }
  if (c.indexOf('rgb(') === 0) return 1;
  if (c.indexOf('color(') === 0) { const i = c.indexOf('/'); if (i < 0) return 1; const a = parseFloat(c.slice(i + 1, -1)); return isFinite(a) ? a : 1; }
  return 0;
}
function rgbOf(c) {
  const m = String(c || '').match(/[\d.]+/g);
  if (!m || m.length < 3) return null;
  return [parseFloat(m[0]), parseFloat(m[1]), parseFloat(m[2])];
}

(async () => {
  console.log('\n[1] 源码口径');
  const mv = srcRoot('css/muse-views.css');
  const v523 = mv.slice(mv.indexOf('v523 · UI 统一收口'));
  ok('CSS 有 v523 段', v523.length > 800);
  ok('确认框玻璃只在 data-glass=1 命中（--sheet-glass + --glass-blur-1 + 无模糊兜底）',
    /html\[data-glass="1"\] \.confirm-box\{[\s\S]*?var\(--sheet-glass\)[\s\S]*?var\(--glass-blur-1\)/.test(v523) &&
    /@supports not \(\(backdrop-filter: blur\(1px\)\) or \(-webkit-backdrop-filter: blur\(1px\)\)\)\{[\s\S]*?html\[data-glass="1"\] \.confirm-box\{[\s\S]*?var\(--sheet-bg\)/.test(v523));
  ok('商场分类：未选 --card-2、选中 --paper + --shadow-1',
    /\.gift-cats button\{[\s\S]*?background-color: var\(--card-2\)/.test(v523) &&
    /\.gift-cats button\.on\{[\s\S]*?background-color: var\(--paper\)[\s\S]*?var\(--shadow-1\)/.test(v523));
  ok('主按钮统一：.dv-start 与 .rd-btn.main 吃 --ink-fill',
    /\.dv-start,[\s\S]*?\.rd-page \.rd-ctrl \.rd-btn\.main\{[\s\S]*?background-color: var\(--ink-fill\)/.test(v523));
  ok('字卡库分类去逐枚模糊（backdrop-filter:none）',
    /html\[data-glass="1"\] \.view\.lib \.lib-body \.lib-cats button\{[\s\S]*?-webkit-backdrop-filter: none;[\s\S]*?backdrop-filter: none;/.test(v523));

  if (process.env.XZ_STATIC_ONLY === '1') {
    console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail ? 1 : 0);
  }

  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p === '/') p = '/index.html';
    const fp = path.join(SERVE, p);
    if (!fp.startsWith(SERVE) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const URL = 'http://127.0.0.1:' + server.address().port + '/index.html';
  let dp = 0;
  const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', URL + '#/home'], { stdio: 'ignore' });
  let ws;
  try {
    await sleep(400);
    for (let i = 0; i < 120 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!dp) await sleep(150); }
    let page = null; for (let i = 0; i < 60 && !page; i++) { try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page'); } catch (e) {} if (!page) await sleep(250); }
    if (!page) throw new Error('no target');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') { const d = m.params && m.params.exceptionDetails; errs.push((d && d.exception && d.exception.description) || (d && d.text) || 'err'); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails)); return r.result && r.result.result ? r.result.result.value : undefined; };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: URL + '#/home' });
    for (let i = 0; i < 120; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('.view')`).catch(() => false)) break; await sleep(150); }
    await sleep(1400);
    const clean = `(function(){document.querySelectorAll('.hello').forEach(function(e){e.remove()});try{var b=document.getElementById('boot');if(b)b.classList.add('boot--out');}catch(e){}try{var c=document.querySelector('.confirm');if(c){var no=c.querySelector('[data-r="0"]');if(no)no.click();else c.remove();}}catch(e){}try{var u=document.querySelector('.xz-upd-panel');if(u)u.parentNode.removeChild(u);}catch(e){}return 1;})()`;
    await ev(clean); await sleep(200); await ev(clean);

    console.log('\n[2] 确认框玻璃与关玻璃回落');
    await ev(`XZ.confirm({ title:'确认框', body:'玻璃测试', okText:'好', cancelText:'取消' }); 1`);
    await sleep(350);
    const cfOn = await ev(`(function(){var e=document.querySelector('.confirm-box');if(!e)return null;var s=getComputedStyle(e);return {bg:s.backgroundColor,bf:s.backdropFilter||s.webkitBackdropFilter||'',r:s.borderTopLeftRadius};})()`);
    ok('玻璃开：确认框半透（alpha 0.5~0.95）＋模糊＋圆角', !!cfOn && alphaOf(cfOn.bg) >= 0.5 && alphaOf(cfOn.bg) <= 0.95 && /blur/.test(cfOn.bf) && cfOn.r === '18px', cfOn);
    await ev(`(function(){try{XZ.confirmClose();}catch(e){}var c=document.querySelector('.confirm');if(c)c.remove();return 1;})()`);
    await ev(`XZ.glassSet({ on:false }); 1`); await sleep(350);
    await ev(`XZ.confirm({ title:'确认框', body:'玻璃关', okText:'好', cancelText:'取消' }); 1`);
    await sleep(350);
    const cfOff = await ev(`(function(){var e=document.querySelector('.confirm-box');if(!e)return null;var s=getComputedStyle(e);return {bg:s.backgroundColor,bf:s.backdropFilter||s.webkitBackdropFilter||'',glass:document.documentElement.getAttribute('data-glass')};})()`);
    ok('玻璃关：确认框回 --sheet-bg 实底、无模糊', !!cfOff && cfOff.glass === '0' && alphaOf(cfOff.bg) >= 0.95 && !/blur/.test(cfOff.bf), cfOff);
    await ev(`(function(){try{XZ.confirmClose();}catch(e){}var c=document.querySelector('.confirm');if(c)c.remove();return 1;})()`);
    await ev(`XZ.glassSet({ on:true, pct:72 }); 1`); await sleep(300);

    console.log('\n[3] 商场分类选中态');
    await ev(`(function(){var b=document.querySelector('[data-act="gift"]');if(b)b.click();return 1;})()`);
    await sleep(500);
    const gc = await ev(`(function(){var box=document.querySelector('#giftPanel .gift-cats');if(!box)return null;
      var on=box.querySelector('button.on');var off=Array.prototype.filter.call(box.querySelectorAll('button'),function(b){return !b.classList.contains('on')&&!b.classList.contains('gf-more');})[0];
      if(!on||!off)return null;
      var a=getComputedStyle(on),b=getComputedStyle(off);
      return {onBg:a.backgroundColor,onA:0,onSh:a.boxShadow,offBg:b.backgroundColor,offSh:b.boxShadow};})()`);
    if (gc) { gc.onA = alphaOf(gc.onBg); gc.offA = alphaOf(gc.offBg); }
    ok('商场分类：选中更实（纸白）且有浮影，未选半透浅片',
      !!gc && gc.onA >= 0.9 && gc.onA > gc.offA && gc.onSh !== 'none' && gc.offA <= 0.7, gc);
    await ev(`(function(){var b=document.querySelector('#giftPanel [data-act="gf-close"]');if(b)b.click();return 1;})()`);
    await sleep(250);

    console.log('\n[4] 主按钮统一（占卜 / 电台）');
    await ev(`XZ.go('divine'); 1`); await sleep(900); await ev(clean);
    const dv = await ev(`(function(){var b=document.querySelector('#dvStart');if(!b)return null;var s=getComputedStyle(b);return {bg:s.backgroundColor,fg:s.color};})()`);
    const dark = o => { const bg = rgbOf(o && o.bg), fg = rgbOf(o && o.fg); return !!bg && !!fg && bg[0] < 90 && bg[1] < 90 && bg[2] < 90 && fg[0] > 170; };
    ok('占卜「开始抽牌」墨底纸字（不再是淡冰蓝）', dark(dv), dv);
    await ev(`XZ.go('radio'); 1`); await sleep(900); await ev(clean);
    /* v551（2026-12-27 电台重排）：播放钮换成 64px 墨底圆钮 .rd-play，仍吃 --ink-fill。 */
    const rd = await ev(`(function(){var b=document.querySelector('.rd-ctrl .rd-play')||document.querySelector('.rd-ctrl .rd-btn.main');if(!b)return null;var s=getComputedStyle(b);return {bg:s.backgroundColor,fg:s.color};})()`);
    ok('电台「播放」墨底纸字（64px 圆钮 .rd-play 仍吃 --ink-fill）', dark(rd), rd);

    console.log('\n[5] 字卡库分类去逐枚模糊');
    await ev(`XZ.go('cards'); 1`); await sleep(1000); await ev(clean);
    /* 三层版 v552（2026-12-27）：分类页签收进页头成文字页签（更不挂逐枚 blur），
       外层玻璃主面换成列表纸面 .lib-blist（抽屉带不再是浮空玻璃面）。 */
    const lib = await ev(`(function(){var c=document.querySelector('#libCats button:not(.on)');var d=document.querySelector('.lib-blist');if(!c||!d)return null;
      function bf(e){var s=getComputedStyle(e);return s.backdropFilter||s.webkitBackdropFilter||'none';}
      return {cat:bf(c),dw:bf(d),catA:0,bg:getComputedStyle(c).backgroundColor};})()`);
    if (lib) lib.catA = alphaOf(lib.bg);
    ok('分类页签不挂逐枚 blur，外层列表纸面仍玻璃', !!lib && lib.cat === 'none' && /blur/.test(lib.dw) && lib.catA <= 0.7, lib);

    console.log('\n[6] 零异常');
    ok('全程无运行时异常', errs.length === 0, errs.slice(0, 3));
  } catch (e) {
    fail++; console.log('  FAIL  运行异常 ' + (e && e.stack || e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    server.close();
  }
  console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
