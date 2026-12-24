/* ===========================================================
   _smoke_watch_tabs.cjs — 监视页页签条：不吸顶盖内容 · 二级分段收成紧凑胶囊（2026-12-24 v523 改判）
   用户：「监视功能里的页面UI设计的很奇怪，而且滑动顶部栏盖在上面很丑」。
   病根是 .wv-tabs 整站唯一还 sticky 的整页页签：滑下去就钉在滚动口顶、半透底让正文透出来，
   而二级段条 .pg-bar 的 z-index 8 又压过它（7），滑到顶上「概览/节奏」直接叠在页签上；
   二级段条本身又是一枚满宽胶囊，和主页签条叠出 30px 缝。
   现在守这四件事：
     ① 静态：v523 段把 .wv-tabs.wv-tabs 改成 position:static（去掉吸顶用的模糊/阴影），
        .wv-page 里的 .pg-bar 也一律 static；段条 .pg-tabs 收成 fit-content 小胶囊；
        ≤339 宽外框圆角 18px。
     ② 430：7 枚页签同一行；主页签条与「概览/节奏」段条不重叠、间距 ≤16px 且段条是紧凑小胶囊
        （宽度明显小于整行）；滚 200px 后页签条与段条随内容滚走，不再钉在顶上盖住正文；
        顶部条位（滚动区顶 +20px）命中的不是页签/段条。
     ③ 360 / 320：7 枚都同一行、都在屏内、整页不横溢；320 外框圆角 18px。
     ④ 权限页（宝宝 · 权限）：#wvpSegs 段条同样是紧凑小胶囊且不吸顶。
     ⑤ 夜间：页签胶囊底仍是可见半透底、选中仍有浮起胶囊；零控制台异常。
   用法：node tools/_smoke_watch_tabs.cjs（自起 8958；XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8958;
const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-wtab-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

let PORT = 0;
const getJSON = (p) => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
    let s = ''; r.on('data', d => s += d);
    r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej);
});

/* ---------- 静态判据 ---------- */
(function staticChecks() {
  console.log('[0] 静态：v523 面板与段条收口规则在');
  const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'muse-views.css'), 'utf8');
  const v523 = css.lastIndexOf('v523 · 监视页：页签条不再吸顶');
  const seg = v523 >= 0 ? css.slice(v523) : '';
  ok('v523 监视页收口段存在', v523 > 0, 'at ' + v523);
  ok('主页签条不再吸顶（position:static＋去模糊）', /\.wv-tabs\.wv-tabs\{[^}]*position:static[^}]*backdrop-filter:none/.test(seg));
  ok('主页签条胶囊底回 --card-2、去掉吸顶阴影', /\.wv-tabs\.wv-tabs\{[^}]*background:var\(--card-2\)[^}]*box-shadow:none/.test(seg));
  ok('监视页段条 .pg-bar 不再 sticky', /\.wv-page \.pg-bar\{[^}]*position:static/.test(seg));
  ok('段条收成 fit-content 小胶囊', /\.wv-page \.pg-tabs\{[^}]*width:max-content[^}]*border-radius:999px/.test(seg));
  ok('≤339 宽外框圆角 18px', /@media \(max-width:339px\)\{[^}]*\.wv-tabs\.wv-tabs\{[^}]*border-radius:18px/.test(seg));
})();

(async () => {
  let server = null, reuse = false;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: PORT_SRV, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    reuse = probe.indexOf('序字卡') >= 0 && probe.indexOf('app.js') >= 0;
  } catch (e) { reuse = false; }
  if (!reuse) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(ROOT_DIR, p);
      if (!fp.startsWith(ROOT_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(PORT_SRV, '127.0.0.1', r));
  }
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const dismiss = () => ev(`(function(){document.querySelectorAll('.hello,#boot,.confirm,.ov').forEach(function(n){n.remove()});return 1})()`);

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    const tok = 'wt' + Date.now();
    await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    await ev(`(function(){try{localStorage.setItem('xz-watch-intro','1')}catch(e){};XZ.data.contacts=[{id:'c0',name:'宝宝'}];XZ.touch();XZ.flush();return 1})()`);
    await sleep(200);
    await ev(`XZ.go('watch')`);
    await sleep(900);
    await dismiss();
    await sleep(250);

    const read = () => ev(`(function(){
      var t=document.querySelector('.wv-tabs'), pg=document.querySelector('.wv-page'), vb=document.querySelector('.vbody');
      var subEl=document.querySelector('.pg-bar[data-xzseg="watch-monitor"]'); var sub=subEl?subEl.querySelector('.pg-tabs'):null;
      if(!t||!pg) return {none:true};
      var cs=getComputedStyle(t), r=t.getBoundingClientRect(), vr=vb?vb.getBoundingClientRect():null;
      var sr=sub?sub.getBoundingClientRect():null, scs=sub?getComputedStyle(sub):null, sbs=subEl?getComputedStyle(subEl):null;
      var bg=cs.backgroundColor, alpha=1;
      var m=/rgba?\\(([^)]+)\\)/.exec(bg);
      if(m){var parts=(m[1]||'').split(',').map(function(x){return parseFloat(x)});alpha=parts.length>3?parts[3]:1;}
      else {var cm=/color\\([^)]*\\/\\s*([\\d.]+)\\)/.exec(bg);if(cm)alpha=parseFloat(cm[1]);else if(bg==='transparent'||/\\(\\s*0\\s*\\)$/.test(bg))alpha=0;}
      var ks=[].slice.call(t.children);
      var ts=ks.map(function(k){return k.getBoundingClientRect().top});
      var rows=(Math.max.apply(null,ts)-Math.min.apply(null,ts))>8?2:1;
      var sel=t.querySelector('button.on');
      var topEl=null;
      if(vr){ var e=document.elementFromPoint(Math.round(vr.left+vr.width/2), Math.round(vr.top+20)); topEl=e?e.className||e.tagName:''; }
      return { bg:bg, alpha:alpha, filter:cs.backdropFilter||cs.webkitBackdropFilter||'', pos:cs.position,
        top:Math.round(r.top), bottom:Math.round(r.bottom), h:Math.round(r.height), w:Math.round(r.width),
        radius:cs.borderTopLeftRadius, vtop:vr?Math.round(vr.top):null, scroll:vb?vb.scrollTop:0,
        rows:rows, n:ks.length,
        subTop:sr?Math.round(sr.top):null, subBottom:sr?Math.round(sr.bottom):null, subW:sr?Math.round(sr.width):null,
        subH:sr?Math.round(sr.height):null, subPos:sbs?sbs.position:null, subWFull:Math.round(pg.getBoundingClientRect().width),
        topEl:topEl, selBg:sel?getComputedStyle(sel).backgroundColor:'', selW:sel?getComputedStyle(sel).fontWeight:'' };
    })()`);

    console.log('[1] 430：页签不吸顶、二级段条紧凑不叠');
    const s0 = await read();
    ok('页签栏在', !s0.none, JSON.stringify(s0));
    ok('主页签条是 static（不再 sticky）', s0.pos === 'static', s0.pos);
    ok('主页签条不带吸顶模糊', !/blur/.test(s0.filter), s0.filter);
    ok('430 宽：7 枚页签同一行、条高 ≤46', s0.n === 7 && s0.rows === 1 && s0.h <= 46, JSON.stringify({ n: s0.n, rows: s0.rows, h: s0.h }));
    ok('二级段条不再 sticky、不与主页签重叠', s0.subPos === 'static' && s0.subTop >= s0.bottom - 1, JSON.stringify({ sub: s0.subPos, top: s0.subTop, bot: s0.bottom }));
    ok('二级段条贴紧主页签（间距 6~16px，不再 30px）', (s0.subTop - s0.bottom) >= 6 && (s0.subTop - s0.bottom) <= 16, String(s0.subTop - s0.bottom));
    ok('二级段条是紧凑小胶囊（宽度 < 整行 60%）', s0.subW > 60 && s0.subW < s0.subWFull * 0.6, s0.subW + '/' + s0.subWFull);

    await ev(`(function(){ var vb=document.querySelector('.vbody'); vb.scrollTop=99999; return vb.scrollTop; })()`);
    await sleep(300);
    const s1 = await read();
    ok('滚动生效', s1.scroll >= 40, String(s1.scroll));
    ok('滚下去后主页签条随页滚走（不再钉在顶上）', s1.top < s1.vtop - 20 && Math.abs((s0.top - s1.top) - s1.scroll) <= 3, s1.top + '/' + s1.vtop + ' move ' + (s0.top - s1.top));
    ok('滚下去后二级段条也滚走（不压内容）', s1.subTop < s1.vtop - 10 && Math.abs((s0.subTop - s1.subTop) - s1.scroll) <= 3, s1.subTop + '/' + s1.vtop + ' move ' + (s0.subTop - s1.subTop));
    ok('滚动区顶那片不再被页签/段条盖住', !/wv-tabs|pg-bar|pg-tabs|pg-tab/.test(String(s1.topEl || '')), String(s1.topEl));

    console.log('[2] 夜间：胶囊底仍可见半透、选中仍是浮起胶囊');
    await ev(`(function(){ var vb=document.querySelector('.vbody'); vb.scrollTop=0; document.documentElement.setAttribute('data-theme','night'); return 1; })()`);
    await sleep(400);
    const s2 = await read();
    ok('夜间胶囊底仍是半透底（可见、不是透明/死白）', s2.alpha > 0.02 && s2.alpha < 1, s2.bg);
    ok('夜间选中钮仍有浮起胶囊底（与容器不同底）', s2.selBg !== 'rgba(0, 0, 0, 0)' && s2.selBg !== s2.bg, s2.selBg);
    ok('夜间选中钮字重 600', s2.selW === '600', s2.selW);
    await ev(`document.documentElement.removeAttribute('data-theme')`);

    console.log('[3] 360 / 320：7 枚都一行、不横溢；320 外框圆角 18px');
    await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
    await sleep(350);
    const s3 = await read();
    ok('360 宽：7 枚同一行', s3.n === 7 && s3.rows === 1, JSON.stringify({ n: s3.n, rows: s3.rows, h: s3.h }));
    ok('360 宽不横溢', await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1`));
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: true });
    await sleep(350);
    const s4 = await read();
    ok('320 宽：7 枚仍同一行', s4.n === 7 && s4.rows === 1, JSON.stringify({ n: s4.n, rows: s4.rows, h: s4.h }));
    ok('320 宽外框圆角收成 18px', s4.radius === '18px', s4.radius);
    ok('320 宽不横溢', await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1`));

    console.log('[4] 权限页 #wvpSegs：段条也是紧凑小胶囊、不吸顶');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    await ev(`XZ.go('perm?cid=c0')`);
    await sleep(900);
    await dismiss();
    await sleep(250);
    const p0 = await ev(`(function(){
      var b=document.querySelector('#wvpSegs'); if(!b) return null;
      var c=getComputedStyle(b), r=b.getBoundingClientRect();
      var body=document.querySelector('.vbody'), br=body.getBoundingClientRect();
      return {pos:c.position, w:Math.round(r.width), h:Math.round(r.height), top:Math.round(r.top), vtop:Math.round(br.top), n:b.querySelectorAll('.pg-tab').length};
    })()`);
    ok('权限页段条在（3 枚）', !!p0 && p0.n === 3, JSON.stringify(p0));
    ok('权限页段条不 sticky、紧凑小胶囊', !!p0 && p0.pos === 'static' && p0.w > 100 && p0.w < 260 && p0.h >= 34, JSON.stringify(p0));
    await ev(`(function(){ var vb=document.querySelector('.vbody'); vb.scrollTop=200; return 1; })()`);
    await sleep(300);
    const p1 = await ev(`(function(){ var b=document.querySelector('#wvpSegs'); var r=b.getBoundingClientRect(); var vr=document.querySelector('.vbody').getBoundingClientRect(); return {top:Math.round(r.top), vtop:Math.round(vr.top), scroll:Math.round(document.querySelector('.vbody').scrollTop)}; })()`);
    ok('权限页段条随页滚走（不吸顶、位移=滚动量）', p1.scroll >= 100 && Math.abs((p0.top - p1.top) - p1.scroll) <= 3, JSON.stringify(p1) + ' move ' + (p0.top - p1.top));

    console.log('[5] 零异常');
    const realErr = errors.filter(e => !/favicon|net::ERR|Failed to load resource/i.test(e));
    ok('控制台无异常', realErr.length === 0, realErr.join(' | ').slice(0, 240));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error(e && e.stack || String(e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server && server.close(); } catch (e) {}
  }
})();
