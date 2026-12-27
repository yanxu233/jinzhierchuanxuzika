/* _smoke_glass_site.cjs — 全站透明玻璃 + 美化里可调/可关 + 顶栏按钮不透消息（2026-12-23）
   用户：「聊天页面的卡片和消息要是透明玻璃的效果全站都是透明玻璃的效果。
          但是也需要可以在美化里自由设置透明度和关闭这个透明玻璃效果。
          聊天的顶部栏的按钮，是看起来是透明玻璃效果，但是不要可以透出聊天消息。」
   判据：
     静态：core 玻璃默认 on/72 + glassCfg/glassSet；applyLook 写 data-glass/--glass-pct/--glass-bub-pct；
           CSS v491 有纸面卡/气泡/聊天卡玻璃与兜底；美化首页/主题页有玻璃开关与滑杆；顶栏浮钮实底＋高光、无 backdrop。
     运行：默认 data-glass=1、72%，气泡/提问卡/红包卡/稿纸半透带模糊；浮钮底色 alpha=1 且无 backdrop；
           首页滑杆 72→40→100；关掉后 data-glass=0、气泡与稿纸回到实色/无模糊；主题页两格同账；零异常。
   跑法：node tools/_smoke_glass_site.cjs（源码；XZ_SERVE=dist 跑 dist） */
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PROFILE = path.join(os.tmpdir(), 'xz-glass-site-' + Date.now());
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } };
const src = p => fs.readFileSync(path.join(SERVE, p), 'utf8');
const srcRoot = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
/* 解析 computed backgroundColor 的 alpha（Chrome 可能是 rgb()/rgba()/color(srgb r g b / a)） */
function alphaOf(c) {
  c = String(c || '').trim();
  let m = /^rgba?\(([^)]+)\)$/i.exec(c);
  if (m) { const p = m[1].split(/[,\s/]+/).filter(Boolean); return p.length >= 4 ? parseFloat(p[3]) : 1; }
  m = /^color\([^)]*\/\s*([\d.]+%?)\)$/i.exec(c);
  if (m) { let a = parseFloat(m[1]); if (/%$/.test(m[1])) a /= 100; return isFinite(a) ? a : 1; }
  m = /^color\([^)]+\)$/i.exec(c);
  if (m) return 1;
  return NaN;
}

(async () => {
  console.log('\n[1] 源码口径');
  const coreSrc = srcRoot('js/core.js'), appSrc = srcRoot('js/app.js'), mv = srcRoot('css/muse-views.css');
  ok('core 默认玻璃：look.glass = { on:true, pct:72 }', /glass:\s*\{\s*on:\s*true,\s*pct:\s*72\s*\}/.test(coreSrc));
  ok('core 有 XZ.glassCfg / XZ.glassSet（on/pct 夹 0~100）', /XZ\.glassCfg\s*=\s*function/.test(coreSrc) && /XZ\.glassSet\s*=\s*function/.test(coreSrc) && /Math\.max\(0,\s*Math\.min\(100,\s*Math\.round\(patch\.pct\)\)\)/.test(coreSrc));
  ok('applyLook 写 data-glass / --glass-pct / --glass-bub-pct', /root\.setAttribute\('data-glass'/.test(appSrc) && /put\('--glass-pct'/.test(appSrc) && /put\('--glass-bub-pct'/.test(appSrc) && /GLC\.pct \* bubOpNow \/ 100/.test(appSrc));
  ok('美化首页有透明玻璃快捷卡（开关＋滑杆）', /id="apGlassCard"/.test(appSrc) && /id="apGlassOn"/.test(appSrc) && /id="apGlassPct"/.test(appSrc) && /wireApGlass/.test(appSrc));
  ok('主题页也有同一份两格', /id="stGlassOn"/.test(appSrc) && /id="stGlassPct"/.test(appSrc) && /XZ\.glassSet\(\{ on: stGlassOn\.checked \}\)/.test(appSrc));
  const v491 = mv.slice(mv.indexOf('v491 · 全站透明玻璃'));
  ok('CSS v491：纸面卡与消息玻璃（html[data-glass="1"] + --glass-pct/--glass-bub-pct + backdrop blur）',
    v491.length > 500 && /html\[data-glass="1"\]\s+:is\(/.test(v491) && /--glass-pct/.test(v491) && /--glass-bub-pct/.test(v491) && /backdrop-filter:\s*var\(--glass-blur/.test(v491));
  ok('CSS v491：聊天卡片（askc/rp-card/calmc/divine/takeout）同族玻璃', /\.msg \.msg-bubble\.askc/.test(v491) && /\.rp-card/.test(v491) && /\.msg \.msg-bubble\.calmc/.test(v491) && /\.wm-card/.test(v491));
  ok('CSS v491：顶栏圆钮实底＋高光、不挂 backdrop（不透消息）',
    /html \.cx \.cx-hero \.cx-fab\{[\s\S]*?background-color:\s*var\(--chrome-head-bg,\s*var\(--solid\)\)/.test(v491) &&
    /html \.cx \.cx-hero \.cx-fab\{[\s\S]*?-webkit-backdrop-filter:\s*none;\s*backdrop-filter:\s*none/.test(v491) &&
    /linear-gradient\(145deg,\s*rgba\(255,255,255,\.94\)/.test(v491));
  ok('CSS v491：不支持模糊时兜底 92~94% 近实底', /@supports not \(\(backdrop-filter: blur\(1px\)\)/.test(v491) && /var\(--paper\) 94%/.test(v491) && /--msg-in-bg[\s\S]{0,80}92%/.test(v491));
  ok('CSS v491：关闭玻璃（data-glass=0）整段回实底、去模糊（含原 snow 霜玻璃）', /html\[data-glass="0"\] #app \.msg-bubble/.test(v491) && /html\[data-glass="0"\] \.drawer/.test(v491) && /html\[data-glass="0"\] #app \.msg \.msg-bubble\.askc/.test(v491));
  const v497 = mv.slice(mv.indexOf('v497 · 聊天页其余浮件'));
  ok('CSS v497：通话菜单/展开收起/顶栏浮标/小游戏计分条同族实底、无 backdrop',
    v497.length > 300 &&
    /html \.cx-callopt,\s*html \.cvs-expand,\s*html \.cvs-fold,\s*html \.cx-hero-reveal/.test(v497) &&
    /html \.cx-bub-hud,\s*html \.pt-hud,\s*html \.inv-hud\{[\s\S]*?-webkit-backdrop-filter:\s*none;\s*backdrop-filter:\s*none/.test(v497) &&
    /html\[data-theme="night"\] \.cx-callopt/.test(v497) &&
    /html\[data-chrome="dark"\] \.cx-callopt/.test(v497));
  const v496 = mv.slice(mv.indexOf('v496 · 聊天页'));
  ok('CSS v496：「正在翻看」小标跟顶栏圆钮同款实底＋高光、不挂 backdrop、不可长按选字',
    v496.length > 300 &&
    /html \.cx \.cx-watch\{[\s\S]*?background-color:\s*var\(--chrome-head-bg,\s*var\(--solid\)\)/.test(v496) &&
    /html \.cx \.cx-watch\{[\s\S]*?-webkit-backdrop-filter:\s*none;\s*backdrop-filter:\s*none/.test(v496) &&
    /html \.cx \.cx-watch\{[\s\S]*?-webkit-user-select:\s*none;\s*user-select:\s*none/.test(v496) &&
    /html\[data-chrome="dark"\] \.cx \.cx-watch/.test(v496));
  const v498 = mv.slice(mv.indexOf('v498 · 聊天页玻璃收口'));
  ok('CSS v498：系统一行/日期/转发卡/礼盒卡/正在输入同族玻璃（玻璃开时统一，关掉回原样）',
    v498.length > 600 &&
    /html\[data-glass="1"\] #app \.msg\.sys span,\s*html\[data-glass="1"\] #app \.chat-day span/.test(v498) &&
    /html\[data-glass="1"\] #app \.fwd-card,\s*html\[data-glass="1"\] #app \.giftbox-card/.test(v498) &&
    /html\[data-glass="1"\] #app \.msg-bubble\.dots\{/.test(v498) &&
    /--glass-pct, 72%/.test(v498) && /--glass-bub-pct, 72%/.test(v498) &&
    /backdrop-filter:\s*var\(--glass-blur-2/.test(v498) &&
    /html\[data-theme="night"\]\[data-glass="1"\] #app \.msg\.sys span/.test(v498) &&
    /@supports not \(\(backdrop-filter: blur\(1px\)\)/.test(v498));
  const v502 = mv.slice(mv.indexOf('v502 · 全站玻璃再收口'));
  ok('CSS v502：设置卡/商城/外卖/电台/记录卡同族玻璃（pcard、商品卡、菜单卡、手账、页签条、记录卡等）',
    v502.length > 1200 &&
    /\.pcard, \.ap-guide, \.lib-dwbar/.test(v502) &&
    /\.shop-panel \.shop-item/.test(v502) && /#takeoutPanel\.wm-page \.wm-item/.test(v502) &&
    /\.sp-papers, \.pf-tabs/.test(v502) && /\.rd-hero, \.rd-chan, \.rd-host-edit/.test(v502) &&
    /\.dvhist-item, \.dk-item/.test(v502) && /\.st-tile, \.st-sec, \.st-rank, \.cl-rec/.test(v502) &&
    /\.pd-hero, \.pd-cal, \.pd-set, \.pd-nudge/.test(v502) &&
    /--shop-soft, var\(--paper-2\)\) 30%/.test(v502) &&
    /html\[data-theme="night"\]\[data-glass="1"\] :is\(/.test(v502) &&
    /@supports not \(\(backdrop-filter: blur\(1px\)\)/.test(v502));
  ok('CSS v526：商城商品卡/外卖菜单卡不再逐枚 backdrop-filter（保留半透纸面与高光）',
    /v526 · 表情格同族去逐枚模糊：商城商品卡 \/ 外卖菜单卡/.test(mv) &&
    /html\[data-glass="1"\] \.shop-panel \.shop-item,\s*\nhtml\[data-glass="1"\] #takeoutPanel\.wm-page \.wm-item:not\(:active\)\{[^}]*backdrop-filter: none/.test(mv));
  const v514 = mv.slice(mv.indexOf('v514 · 更新公告 / 版本更新'));
  ok('CSS v514：更新公告/版本更新玻璃收口（滚动提示渐隐＋提示胶囊、分类胶囊/展开钮、检查更新卡、展开全部与 ghost 钮都吃 glass 令牌）',
    v514.length > 1000 &&
    /html\[data-glass="1"\] \.hello-scrollhint\{[\s\S]*?color-mix\(in srgb, var\(--paper\) 72%, transparent\)/.test(v514) &&
    /\.hello-scrollhint span\{[\s\S]*?var\(--paper\) 84%/.test(v514) &&
    !/\.hello-scrollhint span\{[^}]*backdrop-filter/.test(v514) &&
    /html\[data-glass="1"\] \.hello-upd-cat,\s*html\[data-glass="1"\] \.hello-upd-fold\{[\s\S]*?var\(--paper\) 54%/.test(v514) &&
    /html\[data-glass="1"\] \.hello-upd-cat\.on\{[\s\S]*?var\(--paper\) 88%/.test(v514) &&
    /html\[data-glass="1"\] \.ver-upd\{[\s\S]*?--glass-pct, 72%/.test(v514) &&
    /html\[data-glass="1"\] \.ver-upd\{[\s\S]*?backdrop-filter/.test(v514) &&
    /html\[data-glass="1"\] \.sheet-full \.ver-wrap \.ver-all\{[\s\S]*?var\(--paper\) 52%/.test(v514) &&
    /html\[data-glass="1"\] \.ver-upd \.pbtn\.ghost\{/.test(v514) &&
    /html\[data-theme="night"\]\[data-glass="1"\] \.hello-upd-cat/.test(v514) &&
    /@supports not \(\(backdrop-filter: blur\(1px\)\)/.test(v514));

  if (process.env.XZ_STATIC_ONLY === '1') {
    console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail ? 1 : 0);
  }

  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p === '/') p = '/index.html';
    fs.readFile(path.join(SERVE, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(d); });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const URL = 'http://127.0.0.1:' + PORT + '/index.html';
  let dp = 0;
  const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', URL + '#/home'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 100 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!dp) await sleep(150); }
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
    for (let i = 0; i < 120; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`).catch(() => false)) break; await sleep(150); }
    await sleep(500);
    await ev(`(function(){try{XZ.splash&&XZ.splash.hide&&XZ.splash.hide()}catch(e){};document.querySelectorAll('#boot,.hello,.hello-ov,.gate,.confirm').forEach(function(e){e.remove()});return 1})()`);
    await sleep(250);

    console.log('\n[2] 默认：全站透明玻璃开着 (72%)');
    await ev(`(function(){
      var cid=XZ.contactId();
      XZ.data.chats=XZ.data.chats||{}; if(!XZ.data.chats[cid]) XZ.data.chats[cid]={msgs:[]};
      XZ.data.chats[cid].msgs=[];
      XZ.push('ta','今晚有雾，别走河边。');
      XZ.push('me','绕远路了，慢十分钟。');
      XZ.push('me','周末想去哪儿？',{kind:'ask',ask:{by:'me',type:'choice',text:'周末想去哪儿？',opts:['山里走走','城里逛展','在家躺着'],status:'waiting',dueAt:Date.now()+600000}});
      XZ.push('ta','买杯热奶茶',{kind:'rp',rp:{fen:520,wish:'买杯热奶茶，路上慢点',status:'pending',ts:Date.now(),cover:0}});
      XZ.push('system','你更换了聊天背景');
      XZ.push('ta','',{kind:'fwd',fwd:{items:[{text:'第一句',who:'我'}],srcs:[XZ.contactName(cid)],fcid:cid,fname:XZ.contactName(cid),at:Date.now()}});
      XZ.push('me','一盒',{kind:'giftbox',giftbox:{items:[{id:'g1',name:'杯',emoji:'🎁',fen:100,qty:1}],fen:100,wish:'一盒',ts:Date.now(),status:'pending',reps:[]}});
      XZ.touch();
      return 1;
    })()`);
    await sleep(550);
    await ev(`(function(){
      var l=document.querySelector('#chatList'); if(!l) return 0;
      var old=document.getElementById('xzDotsProbe'); if(old) old.remove();
      var d=document.createElement('div'); d.className='msg msg-in'; d.id='xzDotsProbe';
      d.innerHTML='<span class="mav"></span><div class="mwrap"><div class="msg-bubble dots"><i></i><i></i><i></i></div></div>';
      l.appendChild(d); return 1;
    })()`);
    const st = await ev(`(function(){
      var r=getComputedStyle(document.documentElement);
      var bub=document.querySelector('#chatList .msg-in .msg-bubble:not(.askc)');
      var ask=document.querySelector('#chatList .msg-bubble.askc');
      var rp=document.querySelector('#chatList .rp-card');
      var fab=document.querySelector('.cx-fab[data-act="menu"]');
      var sys=document.querySelector('#chatList .msg.sys span');
      var day=document.querySelector('#chatList .chat-day span');
      var fwd=document.querySelector('#chatList .fwd-card');
      var gb=document.querySelector('#chatList .giftbox-card');
      var dot=document.querySelector('#xzDotsProbe .msg-bubble.dots');
      function box(e){if(!e)return null;var s=getComputedStyle(e);return {bg:s.backgroundColor,bf:s.backdropFilter||s.webkitBackdropFilter||'',bi:s.backgroundImage||''};}
      return {glass:document.documentElement.getAttribute('data-glass'),g:r.getPropertyValue('--glass-pct').trim(),gb:r.getPropertyValue('--glass-bub-pct').trim(),
        bub:box(bub),ask:box(ask),rp:box(rp),fab:box(fab),sys:box(sys),day:box(day),fwd:box(fwd),giftbox:box(gb),dot:box(dot)};
    })()`);
    ok('data-glass=1 / --glass-pct=72% / --glass-bub-pct=72%', st.glass === '1' && st.g === '72%' && st.gb === '72%', { glass: st.glass, g: st.g, gb: st.gb });
    const bubA = alphaOf(st.bub && st.bub.bg), askA = alphaOf(st.ask && st.ask.bg), rpA = alphaOf(st.rp && st.rp.bg);
    ok('聊天气泡半透玻璃 + 背景模糊', !!st.bub && bubA > 0.3 && bubA < 0.9 && /blur/.test(st.bub.bf), { bg: st.bub && st.bub.bg, a: bubA, bf: st.bub && st.bub.bf });
    ok('提问卡半透玻璃 + 背景模糊', !!st.ask && askA > 0.3 && askA < 0.95 && /blur/.test(st.ask.bf), { bg: st.ask && st.ask.bg, a: askA });
    ok('红包卡半透玻璃 + 背景模糊', !!st.rp && rpA > 0.3 && rpA < 0.95 && /blur/.test(st.rp.bf), { bg: st.rp && st.rp.bg, a: rpA });
    const sysA = alphaOf(st.sys && st.sys.bg), dayA = alphaOf(st.day && st.day.bg), fwdA = alphaOf(st.fwd && st.fwd.bg), gbA = alphaOf(st.giftbox && st.giftbox.bg), dotA = alphaOf(st.dot && st.dot.bg);
    ok('系统一行（.msg.sys span）半透玻璃 + 背景模糊 + 高光', !!st.sys && sysA > 0.3 && sysA < 0.95 && /blur/.test(st.sys.bf) && /linear-gradient/.test(st.sys.bi), { bg: st.sys && st.sys.bg, a: sysA, bf: st.sys && st.sys.bf });
    ok('日期胶囊（.chat-day span）同族玻璃 + 背景模糊', !!st.day && dayA > 0.3 && dayA < 0.95 && /blur/.test(st.day.bf) && /linear-gradient/.test(st.day.bi), { bg: st.day && st.day.bg, a: dayA, bf: st.day && st.day.bf });
    ok('转发卡半透玻璃 + 背景模糊', !!st.fwd && fwdA > 0.3 && fwdA < 0.95 && /blur/.test(st.fwd.bf), { bg: st.fwd && st.fwd.bg, a: fwdA });
    ok('礼盒卡半透玻璃 + 背景模糊', !!st.giftbox && gbA > 0.3 && gbA < 0.95 && /blur/.test(st.giftbox.bf), { bg: st.giftbox && st.giftbox.bg, a: gbA });
    ok('正在输入气泡也吃气泡玻璃（不再被排除在外）', !!st.dot && dotA > 0.3 && dotA < 0.9 && /blur/.test(st.dot.bf), { bg: st.dot && st.dot.bg, a: dotA });
    ok('顶栏圆钮：看起来玻璃（斜高光渐变）但实底不透', !!st.fab && alphaOf(st.fab.bg) === 1 && /linear-gradient/.test(st.fab.bi) && !/blur/.test(st.fab.bf), st.fab);
    await ev(`(function(){var cid=XZ.contactId();XZ.watchStartNow(cid);XZ.touch();return 1})()`); await sleep(500);
    const wl = await ev(`(function(){var w=document.querySelector('#cxWatch');if(!w||w.hidden)return null;var s=getComputedStyle(w);return {bg:s.backgroundColor,bf:s.backdropFilter||s.webkitBackdropFilter||'',bi:s.backgroundImage||'',us:s.userSelect||s.webkitUserSelect||''};})()`);
    ok('「正在翻看」小标：实底不透＋斜高光、不挂 backdrop、不可选字', !!wl && alphaOf(wl.bg) === 1 && /linear-gradient/.test(wl.bi) && !/blur/.test(wl.bf) && wl.us === 'none', wl);
    await ev(`(function(){var b=document.querySelector('.cx-fab[data-act="call"]');if(b)b.click();return !!b})()`); await sleep(320);
    const co = await ev(`(function(){var e=document.querySelector('.cx-callopt');if(!e)return null;var s=getComputedStyle(e);return {bg:s.backgroundColor,bf:s.backdropFilter||s.webkitBackdropFilter||'',bi:s.backgroundImage||''};})()`);
    ok('通话菜单圆钮：同族实底＋斜高光、不挂 backdrop', !!co && alphaOf(co.bg) === 1 && /linear-gradient/.test(co.bi) && !/blur/.test(co.bf), co);
    await ev(`(function(){var b=document.querySelector('.cx-fab[data-act="call"]');if(b)b.click();return 1})()`); await sleep(200);
    const meA = await ev(`(function(){var b=[].slice.call(document.querySelectorAll('#chatList .msg-out .msg-bubble')).filter(function(e){return !e.classList.contains('dots')})[0];return b?getComputedStyle(b).backgroundColor:null})()`);
    ok('我方气泡也半透玻璃', alphaOf(meA) > 0.3 && alphaOf(meA) < 0.9, { bg: meA, a: alphaOf(meA) });

    console.log('\n[3] 全站纸面卡也玻璃（信箱稿纸）');
    await ev(`XZ.go('letter')`); await sleep(700);
    const lt = await ev(`(function(){var e=document.querySelector('.lt-scroll > .lt-paper')||document.querySelector('.lt-paper');if(!e)return null;var s=getComputedStyle(e);return {bg:s.backgroundColor,bf:s.backdropFilter||s.webkitBackdropFilter||''};})()`);
    ok('稿纸半透玻璃 + 背景模糊', !!lt && alphaOf(lt.bg) > 0.3 && alphaOf(lt.bg) < 0.98 && /blur/.test(lt.bf), lt);

    console.log('\n[3b] 其余页面卡片也玻璃（设置/商城/外卖/精神体/主页/经期/电台）');
    const glassAt = async (sel) => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var s=getComputedStyle(e);return {bg:s.backgroundColor,bf:s.backdropFilter||s.webkitBackdropFilter||'',bi:s.backgroundImage||''};})()`);
    const isGlass = (x) => !!x && alphaOf(x.bg) > 0.3 && alphaOf(x.bg) < 0.95 && /blur/.test(x.bf) && /linear-gradient/.test(x.bi);
    await ev(`XZ.go('appearance')`); await sleep(850);
    const gPc = await glassAt('#apGlassCard'), gPanes = await glassAt('.lk-panes.pcard');
    ok('美化设置：透明玻璃卡与页内卡 pcard 都半透＋模糊', isGlass(gPc) && isGlass(gPanes), { gPc, gPanes });
    await ev(`XZ.go('shop')`); await sleep(950);
    const gSc = await glassAt('.shop-context'), gSi = await glassAt('.shop-panel .shop-item');
    const isFlatGlass = (x) => !!x && alphaOf(x.bg) > 0.3 && alphaOf(x.bg) < 0.95 && /linear-gradient/.test(x.bi) && !/blur/.test(x.bf || '');
    ok('商城：收件人卡半透＋模糊；商品卡半透＋高光但不逐枚模糊（v526）', isGlass(gSc) && isFlatGlass(gSi), { gSc, gSi });
    const shopBlurN = await ev(`[].filter.call(document.querySelectorAll('.stage *'),function(e){var s=getComputedStyle(e);var bf=s.backdropFilter||s.webkitBackdropFilter||'';return bf&&bf!=='none';}).length`);
    ok('商城整页模糊层数受控（70+ 枚商品卡不再各建一层）', shopBlurN > 0 && shopBlurN < 15, shopBlurN);
    await ev(`XZ.go('takeout')`); await sleep(950);
    const gTc = await glassAt('.takeout-context'), gWi = await glassAt('#takeoutPanel.wm-page .wm-item');
    ok('外卖：收件人卡半透＋模糊；菜单卡半透＋高光但不逐枚模糊（v526）', isGlass(gTc) && isFlatGlass(gWi), { gTc, gWi });
    await ev(`XZ.go('spirit')`); await sleep(850);
    const gSp = await glassAt('.sp-papers');
    ok('精神体：手账纸卡半透＋模糊', isGlass(gSp), gSp);
    await ev(`XZ.go('profile')`); await sleep(850);
    const gPt = await glassAt('.pf-tabs');
    ok('联系人主页：页签条半透＋模糊', isGlass(gPt), gPt);
    const ptOn = await glassAt('.pf-tab.on'), ptOff = await glassAt('.pf-tab:not(.on)');
    ok('联系人主页：页签本身不叠玻璃（选中 --tint 墨字、未选透明，不再六枚白药丸套在胶囊里）',
      !!ptOn && !!ptOff && alphaOf(ptOff.bg) === 0 && !/blur/.test(ptOff.bf || '') &&
      alphaOf(ptOn.bg) === 1 && !/blur/.test(ptOn.bf || '') && !/linear-gradient/.test(ptOn.bi || ''), { ptOn, ptOff });
    await ev(`XZ.go('period')`); await sleep(850);
    const gPh = await glassAt('.pd-hero'), gPc2 = await glassAt('.pd-cal');
    ok('经期：状态卡与月历卡半透＋模糊', isGlass(gPh) && isGlass(gPc2), { gPh, gPc2 });
    await ev(`XZ.go('radio')`); await sleep(850);
    /* v551（2026-12-27 电台重排）：玻璃只在整条换台胶囊上（六枚页签素排，v512 同一教训），
       所以「频道卡」量 .rd-chans；主播放卡 .rd-hero 照旧。 */
    const gRh = await glassAt('.rd-hero'), gRc = await glassAt('.rd-chans');
    const chanPlain = await ev(`(function(){var b=document.querySelector('.rd-chan:not(.on)');if(!b)return null;var s=getComputedStyle(b);
      return s.backgroundColor==='rgba(0, 0, 0, 0)' && (s.backdropFilter||s.webkitBackdropFilter||'none')==='none' && s.backgroundImage==='none';})()`);
    ok('电台：主播放卡与换台条半透＋模糊（六枚频道钮本身透明、不各铺一层玻璃）', isGlass(gRh) && isGlass(gRc) && chanPlain === true, { gRh, gRc, chanPlain });

    console.log('\n[3c] 天气气泡也吃玻璃（雪天 + 随天气；2026-12-24 修）');
    await ev(`XZ.go('home')`); await sleep(700);
    const wxBackup = await ev(`(function(){
      var cid=XZ.contactId();
      var w=XZ.decoOf(cid).bub.wx, wth=XZ.weather.weather();
      XZ.decoOf(cid).bub.wx='auto'; XZ.weather.setWeather('snow'); if(XZ.touch)XZ.touch();
      return {w:w, wth:wth};
    })()`);
    await sleep(500);
    const wxG = await ev(`(function(){
      var cx=document.querySelector('.view.cx');
      var b=document.querySelector('#chatList .msg-in .msg-bubble:not(.askc)');
      var s=b?getComputedStyle(b):null;
      return {attr:cx&&cx.getAttribute('data-wx-bub'), bg:s&&s.backgroundColor,
        bf:s&&(s.backdropFilter||s.webkitBackdropFilter||''), bi:s&&s.backgroundImage||''};
    })()`);
    const wxA = alphaOf(wxG.bg);
    ok('雪天天气气泡：保留天气底色＋纹理，透明度回到玻璃浓度（约 0.72）＋模糊',
      wxG.attr==='auto' && wxA>0.3 && wxA<0.9 && /blur/.test(wxG.bf||'') && /snow\.png/.test(wxG.bi||''),
      {attr:wxG.attr, bg:wxG.bg, a:wxA, bf:wxG.bf});
    ok('雪天气泡不再是 96% 实底（玻璃覆盖生效）', wxA < 0.9, String(wxA));
    await ev(`(function(){
      var cid=XZ.contactId();
      XZ.decoOf(cid).bub.wx=${JSON.stringify(wxBackup && wxBackup.w || 'off')};
      try{XZ.weather.setWeather(${JSON.stringify(wxBackup && wxBackup.wth || 'none')});}catch(e){}
      if(XZ.touch)XZ.touch(); return 1;
    })()`);
    await sleep(300);

    console.log('\n[3d] 更新公告 / 版本更新：不再有实白块，全部吃玻璃');
    await ev(`(function(){ if (XZ && XZ.splash && XZ.splash.hello) XZ.splash.hello(); return 1; })()`);
    await sleep(850);
    const hg = await ev(`(function(){
      var box=function(e){if(!e)return null;var s=getComputedStyle(e);return {bg:s.backgroundColor,bf:s.backdropFilter||s.webkitBackdropFilter||'',bi:s.backgroundImage||''};};
      var cats=[].slice.call(document.querySelectorAll('.hello-upd-cat'));
      var catOff=[].slice.call(cats).filter(function(e){return !e.classList.contains('on');})[0];
      return {card:box(document.querySelector('.hello-card')), hint:box(document.querySelector('.hello-scrollhint')),
        pill:box(document.querySelector('.hello-scrollhint span')), catOff:box(catOff),
        catOn:box(document.querySelector('.hello-upd-cat.on')), fold:box(document.querySelector('.hello-upd-fold'))};
    })()`);
    ok('开屏公告卡半透玻璃＋背景模糊', isGlass(hg.card), hg.card);
    ok('公告底部滚动提示：渐隐改成半透纸色（不再实白），提示文字是一枚玻璃小胶囊（卡内不叠第二层模糊）',
      !!hg.hint && /color\(srgb|rgba?\(/.test(hg.hint.bi || '') && !/rgb\(255, 255, 255\)/.test(hg.hint.bi || '') &&
      !!hg.pill && alphaOf(hg.pill.bg) > 0.3 && alphaOf(hg.pill.bg) < 0.95 && !/blur/.test(hg.pill.bf || '') && /linear-gradient/.test(hg.pill.bi),
      { hint: hg.hint, pill: hg.pill });
    ok('公告分类胶囊：未选／选中都是半透玻璃片（选中更实），展开钮同族',
      !!hg.catOff && alphaOf(hg.catOff.bg) > 0.2 && alphaOf(hg.catOff.bg) < 0.95 && /linear-gradient/.test(hg.catOff.bi) &&
      !!hg.catOn && alphaOf(hg.catOn.bg) > alphaOf(hg.catOff.bg) && alphaOf(hg.catOn.bg) <= 1 && /linear-gradient/.test(hg.catOn.bi) &&
      !!hg.fold && alphaOf(hg.fold.bg) > 0.2 && alphaOf(hg.fold.bg) < 0.95 && /linear-gradient/.test(hg.fold.bi),
      { catOff: hg.catOff, catOn: hg.catOn, fold: hg.fold });
    await ev(`(function(){ var b=document.querySelector('.hello-ver'); if (b) b.click(); return 1; })()`);
    await sleep(1100);
    const vg = await ev(`(function(){
      var box=function(e){if(!e)return null;var s=getComputedStyle(e);return {bg:s.backgroundColor,bf:s.backdropFilter||s.webkitBackdropFilter||'',bi:s.backgroundImage||''};};
      return {upd:box(document.querySelector('.ver-upd')), day:box(document.querySelector('.ver-day')),
        all:box(document.querySelector('.ver-all')), gh:box(document.querySelector('.ver-upd .pbtn.ghost'))};
    })()`);
    ok('版本更新：顶上检查/拉取卡是玻璃；日期长列表卡按 v530 去逐卡模糊、仍半透＋斜高光',
      isGlass(vg.upd) && !!vg.day && alphaOf(vg.day.bg) >= 0.7 && alphaOf(vg.day.bg) <= 0.95 && /linear-gradient/.test(vg.day.bi) && !/blur/.test(vg.day.bf), vg);
    ok('版本更新：展开全部与检查更新（ghost）按钮吃玻璃小片',
      !!vg.all && alphaOf(vg.all.bg) > 0.2 && alphaOf(vg.all.bg) < 0.95 && /linear-gradient/.test(vg.all.bi) &&
      !!vg.gh && alphaOf(vg.gh.bg) > 0.2 && alphaOf(vg.gh.bg) < 0.95 && /linear-gradient/.test(vg.gh.bi),
      { all: vg.all, gh: vg.gh });
    await ev(`(function(){ try{XZ.closeSheet&&XZ.closeSheet();}catch(e){} document.querySelectorAll('.hello').forEach(function(e){e.remove()}); return 1; })()`);
    await sleep(350);
    await ev(`(function(){ XZ.glassSet({on:false}); if (XZ.splash && XZ.splash.hello) XZ.splash.hello(); return 1; })()`);
    await sleep(750);
    const offH = await ev(`(function(){
      var box=function(e){if(!e)return null;var s=getComputedStyle(e);return {bg:s.backgroundColor,bf:s.backdropFilter||s.webkitBackdropFilter||''};};
      return {card:box(document.querySelector('.hello-card')), pill:box(document.querySelector('.hello-scrollhint span'))};
    })()`);
    ok('关掉透明玻璃：公告卡回实底、提示胶囊不挂模糊（原样式原样回来）',
      !!offH.card && alphaOf(offH.card.bg) === 1 && !/blur/.test(offH.card.bf || '') &&
      (!offH.pill || (!/blur/.test(offH.pill.bf || '') && alphaOf(offH.pill.bg) === 0)), offH);
    await ev(`(function(){ document.querySelectorAll('.hello').forEach(function(e){e.remove()}); XZ.glassSet({on:true,pct:72}); return 1; })()`);
    await sleep(350);

    console.log('\n[4] 美化首页：透明玻璃快捷卡可调');
    await ev(`XZ.go('appearance')`); await sleep(850);
    const card = await ev(`(function(){var c=document.querySelector('#apGlassCard'),o=document.querySelector('#apGlassOn'),p=document.querySelector('#apGlassPct');return {has:!!c,on:o?o.checked:null,pct:p?p.value:null};})()`);
    ok('美化首页有透明玻璃卡，默认勾上、72%', card && card.has && card.on === true && card.pct === '72', card);
    await ev(`(function(){var p=document.querySelector('#apGlassPct');p.value='40';p.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`); await sleep(250);
    const at40 = await ev(`(function(){var r=getComputedStyle(document.documentElement);return {g:r.getPropertyValue('--glass-pct').trim(),gb:r.getPropertyValue('--glass-bub-pct').trim(),read:(document.querySelector('#apGlassPctV')||{}).textContent};})()`);
    ok('滑杆拖到 40 → --glass-pct 40% / 气泡 40% / 读数 40%', at40.g === '40%' && at40.gb === '40%' && at40.read === '40%', at40);
    await ev(`(function(){var p=document.querySelector('#apGlassPct');p.value='100';p.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`); await sleep(250);
    const at100 = await ev(`(function(){var r=getComputedStyle(document.documentElement);return {g:r.getPropertyValue('--glass-pct').trim(),gb:r.getPropertyValue('--glass-bub-pct').trim()};})()`);
    ok('滑杆拖到 100 → --glass-pct 100% / 气泡 100%', at100.g === '100%' && at100.gb === '100%', at100);
    await ev(`(function(){var o=document.querySelector('#apGlassOn');o.checked=false;o.dispatchEvent(new Event('change',{bubbles:true}));return 1})()`); await sleep(300);
    const off = await ev(`(function(){var r=getComputedStyle(document.documentElement);return {glass:document.documentElement.getAttribute('data-glass'),g:r.getPropertyValue('--glass-pct').trim(),gb:r.getPropertyValue('--glass-bub-pct').trim()};})()`);
    ok('取消勾选 → data-glass=0、变量摘掉', off.glass === '0' && off.g === '' && off.gb === '', off);
    await ev(`XZ.go('home')`); await sleep(750);
    await ev(`(function(){
      var l=document.querySelector('#chatList'); if(!l) return 0;
      var old=document.getElementById('xzDotsProbe'); if(old) old.remove();
      var d=document.createElement('div'); d.className='msg msg-in'; d.id='xzDotsProbe';
      d.innerHTML='<span class="mav"></span><div class="mwrap"><div class="msg-bubble dots"><i></i><i></i><i></i></div></div>';
      l.appendChild(d); return 1;
    })()`);
    const offHome = await ev(`(function(){
      var r=getComputedStyle(document.documentElement);
      var bub=document.querySelector('#chatList .msg-in .msg-bubble:not(.askc)');
      var out=[].slice.call(document.querySelectorAll('#chatList .msg-out .msg-bubble')).filter(function(e){return !e.classList.contains('dots')})[0];
      var ask=document.querySelector('#chatList .msg-bubble.askc');
      var sys=document.querySelector('#chatList .msg.sys span');
      var fwd=document.querySelector('#chatList .fwd-card');
      var gb=document.querySelector('#chatList .giftbox-card');
      var dot=document.querySelector('#xzDotsProbe .msg-bubble.dots');
      function box(e){if(!e)return null;var s=getComputedStyle(e);return {bg:s.backgroundColor,bf:s.backdropFilter||s.webkitBackdropFilter||'',bi:s.backgroundImage||''};}
      return {glass:document.documentElement.getAttribute('data-glass'),bub:box(bub),out:box(out),ask:box(ask),sys:box(sys),fwd:box(fwd),giftbox:box(gb),dot:box(dot)};
    })()`);
    ok('关掉后回聊天：气泡/卡片不再挂玻璃模糊；我方气泡回实色', offHome.glass === '0' && alphaOf(offHome.out && offHome.out.bg) === 1 && !/blur/.test((offHome.out && offHome.out.bf) || '') && !/blur/.test((offHome.bub && offHome.bub.bf) || '') && !/blur/.test((offHome.ask && offHome.ask.bf) || ''), offHome);
    ok('关掉后系统一行/转发卡/礼盒卡/正在输入都回原样（系统一行无模糊、两张卡实白、打字点无模糊）',
      !!offHome.sys && !/blur/.test(offHome.sys.bf || '') &&
      !!offHome.fwd && alphaOf(offHome.fwd.bg) === 1 && !/blur/.test(offHome.fwd.bf || '') &&
      !!offHome.giftbox && alphaOf(offHome.giftbox.bg) === 1 && !/blur/.test(offHome.giftbox.bf || '') &&
      !!offHome.dot && !/blur/.test(offHome.dot.bf || ''),
      offHome);
    await ev(`XZ.go('letter')`); await sleep(650);
    const offLt = await ev(`(function(){var e=document.querySelector('.lt-scroll > .lt-paper')||document.querySelector('.lt-paper');if(!e)return null;var s=getComputedStyle(e);return {bg:s.backgroundColor,bf:s.backdropFilter||s.webkitBackdropFilter||''};})()`);
    ok('关掉后稿纸回到不透实色、无模糊', !!offLt && alphaOf(offLt.bg) === 1 && !/blur/.test(offLt.bf), offLt);

    console.log('\n[5] 主题页同一份账（重新打开 / 改回）');
    await ev(`XZ.openSiteTheme()`); await sleep(500);
    const th = await ev(`(function(){var c=document.querySelector('#stGlassCard'),o=document.querySelector('#stGlassOn'),p=document.querySelector('#stGlassPct');return {has:!!c,on:o?o.checked:null,pct:p?p.value:null};})()`);
    ok('主题页有透明玻璃卡（回显关闭态）', th && th.has && th.on === false && th.pct === '100', th);
    await ev(`(function(){var o=document.querySelector('#stGlassOn');o.checked=true;o.dispatchEvent(new Event('change',{bubbles:true}));var p=document.querySelector('#stGlassPct');p.value='55';p.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`); await sleep(300);
    const th2 = await ev(`(function(){var r=getComputedStyle(document.documentElement);return {glass:document.documentElement.getAttribute('data-glass'),g:r.getPropertyValue('--glass-pct').trim(),saved:XZ.glassCfg()};})()`);
    ok('主题页改回开 + 55% → 落账并上屏', th2.glass === '1' && th2.g === '55%' && th2.saved && th2.saved.on === true && th2.saved.pct === 55, th2);

    console.log('\n[6] 零异常');
    ok('全程无运行时异常', errs.length === 0, errs.slice(0, 3));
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
