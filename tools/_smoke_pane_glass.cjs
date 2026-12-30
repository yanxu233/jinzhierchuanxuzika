/* _smoke_pane_glass.cjs — v529 路由页透出环境底 · 外卖吸顶条并入玻璃 · 信箱搜索玻璃（2026-12-25）
   用户：「继续做。」（接 v523 UI 统一收口第二轮）
   判据：
     静态：v529 段存在；pane 页 / shop-page / takeout-page 透明；外卖吸顶条玻璃只在 data-glass=1；
           信箱 .lt-q 玻璃只在 data-glass=1。
     运行：appearance/ta/watch/perm/feats/settings 的页面容器铺中性素白画布（v564：
           不再透明、不透出蓝暖环境光与天气层）；
           外卖页透明、分类吸顶条玻璃开时半透＋模糊、关掉玻璃回 --bg 实底无模糊；
           信箱搜索玻璃开时半透＋模糊、关掉回实底无模糊；零异常。
   跑法：node tools/_smoke_pane_glass.cjs（源码；XZ_SERVE=dist 跑 dist） */
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PROFILE = path.join(os.tmpdir(), 'xz-paneglass-' + Date.now());
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } };
const srcRoot = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
function alphaOf(c) {
  c = String(c || '').trim();
  if (c.indexOf('rgba(') === 0) { const p = c.slice(5, -1).split(','); return p.length >= 4 ? parseFloat(p[3]) : 1; }
  if (c.indexOf('rgb(') === 0) return 1;
  if (c.indexOf('color(') === 0) { const i = c.indexOf('/'); if (i < 0) return 1; const a = parseFloat(c.slice(i + 1, -1)); return isFinite(a) ? a : 1; }
  return 0;
}

(async () => {
  console.log('\n[1] 源码口径');
  const mv = srcRoot('css/muse-views.css');
  const v529 = mv.slice(mv.indexOf('v529 · 路由页透出环境底'));
  ok('CSS 有 v529 段', v529.length > 600);
  ok('pane 页 / shop-page / takeout-page 透明（昼/夜）',
    /html body\[data-view\] \.view\.pane-page[\s\S]*?\{background-color:transparent;background-image:none\}/.test(v529) &&
    /\.shop-page,\s*\.takeout-page\{background-color:transparent;background-image:none\}/.test(v529) &&
    /html\[data-theme="night"\] body\[data-view\] \.view\.pane-page/.test(v529));
  ok('外卖吸顶分类/搜索条玻璃只在 data-glass=1；关玻璃仍走原 --bg 实底',
    /html\[data-glass="1"\] #takeoutPanel\.wm-page \.wm-cats,\s*html\[data-glass="1"\] #takeoutPanel\.wm-page \.wm-searchbar\{[\s\S]*?backdrop-filter:var\(--glass-blur-1/.test(v529));
  ok('信箱搜索 .lt-q 玻璃只在 data-glass=1',
    /html\[data-glass="1"\] \.lt-q\{[\s\S]*?backdrop-filter:var\(--glass-blur-1/.test(v529));
  ok('顶栏右侧文字标签与商城吸顶筛选条并入玻璃（只在 data-glass=1）',
    /\.topbar \.tb-acts > span\.tb-txt\{[\s\S]*?height:28px/.test(v529) &&
    /\.topbar \.tb-acts\{min-height:34px\}/.test(v529) &&
    /html\[data-glass="1"\] \.topbar \.tb-acts > span\.tb-txt\{[\s\S]*?backdrop-filter:var\(--glass-blur-1/.test(v529) &&
    /html\[data-glass="1"\] \.shop-panel \.shop-filters\{[\s\S]*?backdrop-filter:var\(--glass-blur-1/.test(v529) &&
    /html\[data-glass="1"\] \.shop-panel \.shop-filters \.shop-search\{[\s\S]*?backdrop-filter:none/.test(v529));
  const v531 = mv.slice(mv.indexOf('v531 · 残留三处小缺陷修补'));
  const v565 = mv.slice(mv.indexOf('/* ===================== v565 · 其余内容路由与整页弹层画布归中性素白'));
  ok('v565：其余八路由藏 .atmo/.flakes + 中性素白画布 + .sheet-full 去蓝暖环境光',
    v565.length > 600 &&
    /body\[data-view="letter"\] \.flakes/.test(v565) &&
    /body\[data-view="radio"\] \.atmo/.test(v565) &&
    /html:not\(\[data-bg="user"\]\) body\[data-view="letter"\] \.view\.lt/.test(v565) &&
    /\.sheet-full\{[\s\S]*?background-color:#f1f2f4/.test(v565) &&
    !/--amb-[ab]/.test(v565.replace(/\/\*[\s\S]*?\*\//g, '')));
  const v564 = mv.slice(mv.indexOf('v564 · 设置页族画布归中性素白'));
  ok('v564：设置族藏 .atmo/.flakes + 中性素白画布（昼/夜）',
    v564.length > 500 &&
    /body\[data-view="settings"\] \.flakes/.test(v564) &&
    /body\[data-view="settings"\] \.atmo/.test(v564) &&
    /html:not\(\[data-bg="user"\]\) body\[data-view="settings"\] \.view\.stpage/.test(v564) &&
    /background-color:#f1f2f4/.test(v564) && /background-color:#141518/.test(v564));
  ok('v531：监视/权限顶栏透明 · 回复设置组别条吸顶玻璃 · .num 单位 11px',
    v531.length > 300 &&
    /\.wv-bar,\s*html\[data-theme="night"\] \.wv-bar\{background:transparent\}/.test(v531) &&
    /html\[data-glass="1"\] body\[data-view="ta"\] \.pc-groups\{[\s\S]*?backdrop-filter:var\(--glass-blur-1/.test(v531) &&
    /\.num > span\{font-size:11px\}/.test(v531));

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
    const clean = `(function(){document.querySelectorAll('.hello').forEach(function(e){e.remove()});try{var b=document.getElementById('boot');if(b)b.classList.add('boot--out');}catch(e){}try{var c=document.querySelector('.confirm');if(c){var no=c.querySelector('[data-r="0"]');if(no)no.click();else c.remove();}}catch(e){}try{var u=document.querySelector('.xz-upd-panel');if(u&&u.parentNode)u.parentNode.removeChild(u);}catch(e){}return 1;})()`;
    await ev(clean); await sleep(200); await ev(clean);

    console.log('\n[2] 设置族画布归中性素白（v564），不再透出环境底');
    for (const rt of ['appearance', 'ta', 'watch', 'perm', 'feats', 'settings']) {
      await ev(`XZ.go(${JSON.stringify(rt)}); 1`); await sleep(950); await ev(clean);
      const bg = await ev(`(function(){var e=document.querySelector('.view.pane-page')||document.querySelector('.view.stpage')||document.querySelector('.view.wv-page');if(!e)return null;var s=getComputedStyle(e);return {bg:s.backgroundColor,a:0,bgImg:s.backgroundImage,cls:e.className.split(' ').slice(0,3).join('.')};})()`);
      if (bg) bg.a = alphaOf(bg.bg);
      ok(rt + ' 画布中性素白（不透明、无蓝暖环境光）',
        !!bg && bg.a === 1 && bg.bg === 'rgb(241, 242, 244)' &&
        !/140,\s*172,\s*201|204,\s*186,\s*162/.test(bg.bgImg || ''), bg);
    }

    console.log('\n[2b] 监视顶栏透明 + 回复设置组别条吸顶玻璃 + 单位字号');
    await ev(`XZ.go('watch'); 1`); await sleep(900); await ev(clean);
    const wb = await ev(`(function(){var e=document.querySelector('.topbar.wv-bar');if(!e)return null;var s=getComputedStyle(e);return {bg:s.backgroundColor,pos:s.position};})()`);
    ok('监视顶栏 .wv-bar 透明（不再是一条 --bg 灰带）', !!wb && alphaOf(wb.bg) === 0, wb);
    await ev(`XZ.go('ta'); 1`); await sleep(900); await ev(clean);
    const pg = await ev(`(function(){var e=document.querySelector('.pc-groups');var u=document.querySelector('.num > span');if(!e)return null;var s=getComputedStyle(e);return {pos:s.position,bg:s.backgroundColor,bf:s.backdropFilter||s.webkitBackdropFilter||'none',unit:u?parseFloat(getComputedStyle(u).fontSize):null};})()`);
    ok('回复设置组别条吸顶玻璃（半透 0.5~0.95＋模糊），.num 单位 ≥11px',
      !!pg && pg.pos === 'sticky' && alphaOf(pg.bg) >= 0.5 && alphaOf(pg.bg) <= 0.95 && /blur/.test(pg.bf) && pg.unit >= 11, pg);

    console.log('\n[3] 外卖：页面透明 + 吸顶条玻璃/关玻璃回落');
    await ev(`XZ.go('takeout'); 1`); await sleep(1000); await ev(clean);
    const tp = await ev(`(function(){var p=document.querySelector('.takeout-page')||document.querySelector('#takeoutPanel');var c=document.querySelector('#takeoutPanel.wm-page .wm-cats');if(!p||!c)return null;
      var ps=getComputedStyle(p),cs=getComputedStyle(c);
      return {pageBg:ps.backgroundColor,catBg:cs.backgroundColor,catBf:cs.backdropFilter||cs.webkitBackdropFilter||'none',catPos:cs.position};})()`);
    ok('外卖页画布中性素白（v565 不透明）· 分类条仍吸顶且玻璃开时半透＋模糊',
      !!tp && alphaOf(tp.pageBg) === 1 && tp.pageBg === 'rgb(241, 242, 244)' && tp.catPos === 'sticky' && /blur/.test(tp.catBf) && alphaOf(tp.catBg) >= 0.05 && alphaOf(tp.catBg) <= 0.7, tp);
    await ev(`XZ.glassSet({ on:false }); 1`); await sleep(350);
    const tpOff = await ev(`(function(){var c=document.querySelector('#takeoutPanel.wm-page .wm-cats');if(!c)return null;var cs=getComputedStyle(c);return {glass:document.documentElement.getAttribute('data-glass'),bg:cs.backgroundColor,bf:cs.backdropFilter||cs.webkitBackdropFilter||'none'};})()`);
    ok('关掉玻璃：分类吸顶条回 --bg 实底、无模糊', !!tpOff && tpOff.glass === '0' && alphaOf(tpOff.bg) >= 0.95 && !/blur/.test(tpOff.bf), tpOff);

    console.log('\n[4] 信箱搜索框玻璃/关玻璃回落');
    await ev(`XZ.glassSet({ on:true, pct:72 }); 1`); await sleep(300);
    await ev(`XZ.go('letter'); 1`); await sleep(1000); await ev(clean);
    const lq = await ev(`(function(){var e=document.querySelector('#ltQ');if(!e)return null;var s=getComputedStyle(e);return {bg:s.backgroundColor,bf:s.backdropFilter||s.webkitBackdropFilter||'none'};})()`);
    ok('玻璃开：信箱搜索半透＋模糊', !!lq && alphaOf(lq.bg) >= 0.3 && alphaOf(lq.bg) <= 0.95 && /blur/.test(lq.bf), lq);
    await ev(`XZ.glassSet({ on:false }); 1`); await sleep(350);
    const lqOff = await ev(`(function(){var e=document.querySelector('#ltQ');if(!e)return null;var s=getComputedStyle(e);return {bg:s.backgroundColor,bf:s.backdropFilter||s.webkitBackdropFilter||'none'};})()`);
    ok('关掉玻璃：信箱搜索回原半透输入底（不回模糊）', !!lqOff && alphaOf(lqOff.bg) >= 0.5 && !/blur/.test(lqOff.bf), lqOff);
    console.log('\n[4b] 商城吸顶筛选条 + 顶栏联系人标签');
    await ev(`XZ.glassSet({ on:true, pct:72 }); 1`); await sleep(250);
    await ev(`XZ.go('shop'); 1`); await sleep(1000); await ev(clean);
    const sOn = await ev(`(function(){var lab=document.querySelector('.topbar .tb-acts > span.tb-txt'),flt=document.querySelector('.shop-filters'),sq=document.querySelector('.shop-filters .shop-search');if(!lab||!flt||!sq)return null;var ls=getComputedStyle(lab),fs=getComputedStyle(flt),ss=getComputedStyle(sq);var bk=document.querySelector('.topbar > .tb');var lr=lab.getBoundingClientRect(),br=bk?bk.getBoundingClientRect():null;return {labBg:ls.backgroundColor,labBf:ls.backdropFilter||ls.webkitBackdropFilter||'none',labR:ls.borderTopLeftRadius,labH:Math.round(lr.height),labCy:Math.round((lr.top+lr.bottom)/2),bkCy:br?Math.round((br.top+br.bottom)/2):null,fltBg:fs.backgroundColor,fltBf:fs.backdropFilter||fs.webkitBackdropFilter||'none',sqBf:ss.backdropFilter||ss.webkitBackdropFilter||'none'};})()`);
    ok('玻璃开：顶栏联系人标签＝28px 玻璃小胶囊（与返回圆钮垂直居中差≤1px），商城吸顶筛选条半透＋模糊、内部搜索不再叠二层 blur',
      !!sOn && sOn.labH === 28 && /999px/.test(sOn.labR) && alphaOf(sOn.labBg) >= 0.15 && alphaOf(sOn.labBg) <= 0.75 && /blur/.test(sOn.labBf) && /blur/.test(sOn.fltBf) && !/blur/.test(sOn.sqBf) && Math.abs(sOn.labCy - sOn.bkCy) <= 1, sOn);
    await ev(`XZ.glassSet({ on:false }); 1`); await sleep(350);
    const sOff = await ev(`(function(){var lab=document.querySelector('.topbar .tb-acts > span.tb-txt'),flt=document.querySelector('.shop-filters');if(!lab||!flt)return null;var ls=getComputedStyle(lab),fs=getComputedStyle(flt);return {labBf:ls.backdropFilter||ls.webkitBackdropFilter||'none',fltBg:fs.backgroundColor,fltBf:fs.backdropFilter||fs.webkitBackdropFilter||'none'};})()`);
    ok('关掉玻璃：顶栏标签与筛选条都不再挂模糊（筛选条回 --bg 实底）', !!sOff && !/blur/.test(sOff.labBf) && !/blur/.test(sOff.fltBf) && alphaOf(sOff.fltBg) >= 0.95, sOff);
    await ev(`XZ.glassSet({ on:true, pct:72 }); 1`); await sleep(250);

    console.log('\n[5] 零异常');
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
