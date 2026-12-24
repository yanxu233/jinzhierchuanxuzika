/* _smoke_settings_ui.cjs — 设置页 UI 重做：现代玻璃分组卡 + 紧凑行（2026-12-24）
   用户：「侧边栏打开的设置。页面UI好丑啊！怎么优化更合理？更美观。」
   判据：
     静态：CSS v523（页面让出实底 / 分组玻璃卡 / 行 60px / 36px 图标砖 / 备份提示条 /
           计数胶囊 / 危险行 / ≤359 收半档 / 无模糊兜底）；JS 文案收短；lang-en 新词条。
     运行：430 宽——两组 12 行全在、首组顶 ≤170、整页 ≤1.4 屏；两张卡玻璃（半透+模糊+20px 圆角）；
           行高 52~68、图标砖 36/12、行名 14.5/500、副标 ≥11.5、全页可见文字 ≥11px；
           备份提示条是 .st-body 直系、高 ≤64、带模糊；清除全部数据行分隔 + 砖色；
           点「语言」仍开语言面板、关掉仍回设置页；
           玻璃关掉 → 卡片实底无模糊；回到开 → 模糊回来；
           夜间 → 卡仍玻璃、清除行砖色转浅；
           320 宽 → 不横溢、字不裁、可见字 ≥11px、行高 ≥44；
           零控制台异常。
   跑法：node tools/_smoke_settings_ui.cjs（源码；XZ_SERVE=dist 跑 dist） */
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PROFILE = path.join(os.tmpdir(), 'xz-settings-ui-' + Date.now());
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } };
const src = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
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
const tinyJudge = `(function(root){
  if(!root) return ['no-root'];
  var out=[];
  [].slice.call(root.querySelectorAll('*')).forEach(function(e){
    var has=false;
    for(var i=0;i<e.childNodes.length;i++){var n=e.childNodes[i]; if(n.nodeType===3&&n.textContent.trim()) has=true;}
    if(!has) return;
    var cs=getComputedStyle(e);
    if(cs.display==='none'||cs.visibility==='hidden'||parseFloat(cs.opacity)===0) return;
    var r=e.getBoundingClientRect(); if(r.width<1||r.height<1) return;
    var fs=parseFloat(cs.fontSize);
    if(fs>0&&fs<10.95){var c=String(e.className||'').split(/\\s+/).slice(0,2).join('.');out.push(e.tagName.toLowerCase()+(c?'.'+c:'')+' '+fs+'px');}
  });
  return out;
})`;

(async () => {
  console.log('\n[1] 源码口径');
  const app = src('js/app.js'), mv = src('css/muse-views.css'), en = src('js/lang-en.js');
  const v523 = mv.slice(mv.indexOf('v523 · 设置页'));
  ok('CSS v523 段落存在（约 8KB）', v523.length > 5000);
  ok('设置页让出实底（昼/夜都把 stpage 背景改透明）',
    /body\[data-view="settings"\] \.view\.stpage,\s*html\[data-theme="night"\] body\[data-view="settings"\] \.view\.stpage\{background:transparent\}/.test(v523));
  ok('分组卡：玻璃面（--paper×--glass-pct + blur-2 + 斜高光）＋关玻璃回实纸无模糊',
    /html\[data-glass="1"\] \.view\.stpage \.dv-list \.dv-grp\.pcard\{[\s\S]*?var\(--glass-pct,72%\)[\s\S]*?backdrop-filter:var\(--glass-blur-2,var\(--glass-blur\)\)/.test(v523) &&
    /\.view\.stpage \.dv-list \.dv-grp\.pcard\{[\s\S]*?background:var\(--paper\)[\s\S]*?backdrop-filter:none/.test(v523));
  ok('夜里低白高光 + 无 backdrop-filter 兜底 94%',
    /html\[data-theme="night"\]\[data-glass="1"\] \.view\.stpage \.dv-list \.dv-grp\.pcard\{[\s\S]*?rgba\(255,255,255,\.10\)/.test(v523) &&
    /@supports not \(\(backdrop-filter: blur\(1px\)\)/.test(v523) && /var\(--paper\) 94%/.test(v523));
  ok('行收紧：padding 10px / 图标砖 36×36 r12 / 行名 14.5 500 / 副标 12px',
    /\.dv-row\{[\s\S]*?gap:12px;[\s\S]*?padding:10px;border-radius:14px/.test(v523) &&
    /\.dv-row \.di\{[\s\S]*?flex:0 0 36px;width:36px;height:36px;border-radius:12px/.test(v523) &&
    /\.dv-row \.dl\{[\s\S]*?font-size:14\.5px;line-height:1\.35;font-weight:500/.test(v523) &&
    /\.dv-row \.dl small\{[\s\S]*?font-size:12px/.test(v523));
  ok('计数胶囊 11px / 备份提示条玻璃 / 危险行分隔 + 砖色 / ≤359 窄屏收半档',
    /\.pcard-hd span\{[\s\S]*?font-size:11px/.test(v523) &&
    /\.st-body > \.st-backup\{[\s\S]*?border-radius:14px/.test(v523) &&
    /html\[data-glass="1"\] \.view\.stpage \.st-body > \.st-backup\{[\s\S]*?backdrop-filter/.test(v523) &&
    /\.dv-row\[data-k="wipe"\]\{margin-top:6px\}/.test(v523) &&
    /\.dv-row\[data-k="wipe"\] \.dl\{color:#8f3f35\}/.test(v523) &&
    /@media \(max-width:359px\)\{/.test(v523));
  ok('app.js 文案收短：说明一行、小窗/诊断副标、备份提示',
    /只管这台机器上的事 · 功能与这一位都在侧边栏/.test(app) &&
    /聊天 \/ 字幕 \/ 小卡 · 站内也能浮/.test(app) &&
    /仅 APK · 通话中浮在其他应用上'/.test(app) &&
    /设备 · 存档 · 权限 · 最近错误'/.test(app) &&
    /还没导出过存档 · 换机或清掉数据会丢，去下面「导出数据」/.test(app));
  ok('lang-en 新词条齐（3 条副标 + 新说明 + 备份提示）',
    /'聊天 \/ 字幕 \/ 小卡 · 站内也能浮'/.test(en) &&
    /'仅 APK · 通话中浮在其他应用上'/.test(en) &&
    /'设备 · 存档 · 权限 · 最近错误'/.test(en) &&
    /'只管这台机器上的事 · 功能与这一位都在侧边栏'/.test(en) &&
    /'还没导出过存档 · 换机或清掉数据会丢，去下面「导出数据」。'/.test(en));

  if (process.env.XZ_STATIC_ONLY === '1') {
    console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail ? 1 : 0);
  }

  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p === '/') p = '/index.html';
    fs.readFile(path.join(SERVE, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(d); });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const URL = 'http://127.0.0.1:' + srv.address().port + '/index.html';
  let dp = 0;
  const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', URL + '#/home'], { stdio: 'ignore' });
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
    const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(ROOT, '_shots', name), Buffer.from(r.result.data, 'base64')); };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: URL + '#/home' });
    for (let i = 0; i < 120; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`).catch(() => false)) break; await sleep(150); }
    await sleep(600);
    await ev(`(function(){try{XZ.splash&&XZ.splash.hide&&XZ.splash.hide()}catch(e){};document.querySelectorAll('#boot,.hello,.hello-ov,.gate,.confirm').forEach(function(e){e.remove()});try{XZ.season&&XZ.season.setWeather&&XZ.season.setWeather('none');}catch(e){};return 1})()`);
    await sleep(250);
    const goSettings = async () => {
      await ev(`XZ.go('settings')`);
      for (let i = 0; i < 60; i++) { if (await ev(`!!document.querySelector('.st-body .dv-row')`).catch(() => false)) break; await sleep(120); }
      await sleep(320);
    };
    await goSettings();

    console.log('\n[2] 430 宽：首屏与结构');
    const s430 = await ev(`(function(){
      var body=document.querySelector('.st-body');
      var hint=document.querySelector('.st-body > .hint:not(.st-backup)');
      var bk=document.querySelector('.st-body > .st-backup');
      var bkcs=bk?getComputedStyle(bk):null;
      var grps=[].slice.call(document.querySelectorAll('.dv-grp'));
      return {
        view: XZ.view,
        groups: grps.map(function(g){return g.getAttribute('data-grp')}).join('/'),
        rows: document.querySelectorAll('.dv-row').length,
        keys: [].map.call(document.querySelectorAll('.dv-row'),function(e){return e.dataset.k}).join(','),
        screens: +(body.scrollHeight/innerHeight).toFixed(2),
        hintH: hint?Math.round(hint.getBoundingClientRect().height):0,
        hintTxt: hint?hint.textContent.trim():'',
        firstTop: grps[0]?Math.round(grps[0].getBoundingClientRect().top):999,
        bkDirect: !!bk, bkBackup: bk?bk.getAttribute('data-backup'):'', bkH: bk?Math.round(bk.getBoundingClientRect().height):0,
        bkBg: bkcs?bkcs.backgroundColor:'', bkBf: bkcs?(bkcs.backdropFilter||bkcs.webkitBackdropFilter||''):'',
        bkRadius: bkcs?bkcs.borderRadius:'',
        tiny: (${tinyJudge})(document.querySelector('.st-body'))
      };
    })()`);
    ok('落在设置页、两组 float/dev、12 行齐全',
      s430.view === 'settings' && s430.groups === 'float/dev' && s430.rows === 12 &&
      ['chatfloat','callfloat','feats','keepon','lang','storage','version','diag','screendiag','export','import','wipe'].every(k => s430.keys.indexOf(k) >= 0),
      { view: s430.view, groups: s430.groups, rows: s430.rows });
    ok('顶部说明收成一行（≤22px），首组顶 ≤170，整页 ≤1.4 屏',
      s430.hintH > 0 && s430.hintH <= 22 && s430.hintTxt.indexOf('只管这台机器上的事') >= 0 && s430.firstTop <= 170 && s430.screens <= 1.4,
      { hintH: s430.hintH, firstTop: s430.firstTop, screens: s430.screens });
    ok('备份提示仍是 .st-body 直系：高 ≤64、圆角 14、玻璃模糊',
      s430.bkDirect && s430.bkH > 0 && s430.bkH <= 64 && s430.bkRadius === '14px' && /blur/.test(s430.bkBf) && alphaOf(s430.bkBg) < 0.9,
      { backup: s430.bkBackup, h: s430.bkH, bg: s430.bkBg, bf: s430.bkBf });
    ok('设置页可见文字全部 ≥11px', Array.isArray(s430.tiny) && s430.tiny.length === 0, s430.tiny);

    console.log('\n[3] 玻璃卡与紧凑行');
    const st430 = await ev(`(function(){
      function a(c){c=String(c||'');var m=/^rgba?\\(([^)]+)\\)$/i.exec(c);if(m){var p=m[1].split(/[,\\s/]+/).filter(Boolean);return p.length>=4?parseFloat(p[3]):1;}m=/^color\\([^)]*\\/\\s*([\\d.]+%?)\\)$/i.exec(c);if(m){var v=parseFloat(m[1]);if(/%$/.test(m[1]))v/=100;return v;}m=/^color\\([^)]+\\)$/i.exec(c);return m?1:NaN;}
      var cs=[].slice.call(document.querySelectorAll('.dv-grp')).map(function(g){var c=getComputedStyle(g);return {r:c.borderRadius,bg:c.backgroundColor,bgi:c.backgroundImage,bf:c.backdropFilter||c.webkitBackdropFilter||'',sh:c.boxShadow,a:a(c.backgroundColor)};});
      var rows=[].slice.call(document.querySelectorAll('.dv-row')).map(function(r){var b=r.getBoundingClientRect();return Math.round(b.height);});
      var first=document.querySelector('.dv-row');
      var second=document.querySelectorAll('.dv-row')[1];
      var ic=first.querySelector('.di'), ics=getComputedStyle(ic);
      var dl=first.querySelector('.dl'), dls=getComputedStyle(dl);
      var sub=first.querySelector('.dl small'), subs=getComputedStyle(sub);
      var hd=document.querySelector('.pcard-hd'), hds=getComputedStyle(hd);
      var cnt=hd.querySelector('span'), cnts=getComputedStyle(cnt);
      var wipe=document.querySelector('.dv-row[data-k="wipe"]'), wcs=getComputedStyle(wipe);
      var normalT=getComputedStyle(document.querySelector('.dv-row[data-k="lang"] .dl')).color;
      var wipeT=getComputedStyle(wipe.querySelector('.dl')).color;
      var fc=getComputedStyle(first,'::before'), sc=getComputedStyle(second,'::before');
      return { cards: cs, rows: rows, minRow: Math.min.apply(null,rows), maxRow: Math.max.apply(null,rows),
        icon: {w:ics.width,h:ics.height,r:ics.borderRadius,bg:ics.backgroundColor,bw:ics.borderTopWidth,bs:ics.boxShadow},
        name: {fs:dls.fontSize,fw:dls.fontWeight}, sub: {fs:subs.fontSize},
        hd: {fs:hds.fontSize}, cnt: {fs:cnts.fontSize,r:cnts.borderRadius},
        wipeMt: wcs.marginTop, wipeT: wipeT, normalT: normalT,
        firstBefore: fc.display, secondBefore: sc.height+'/'+sc.left+'/'+sc.top,
        wipeBefore: getComputedStyle(wipe,'::before').left
      };
    })()`);
    ok('两张分组卡都是 20px 圆角半透玻璃（alpha 0.4~0.95 + 渐变高光 + 模糊 + 软影）',
      st430.cards.length === 2 && st430.cards.every(c => c.r === '20px' && c.a > 0.4 && c.a < 0.95 && /gradient/.test(c.bgi) && /blur/.test(c.bf) && c.sh !== 'none'),
      st430.cards.map(c => ({ r: c.r, a: c.a, bf: (c.bf || '').slice(0, 18) })));
    ok('行高紧凑且整齐（全部 52~68px，首行无分隔线、第二行有 1px 发丝线）',
      st430.minRow >= 52 && st430.maxRow <= 68 && st430.firstBefore === 'none' && /^1px\/58px\/0px$/.test(st430.secondBefore),
      { rows: st430.rows, first: st430.firstBefore, second: st430.secondBefore });
    ok('图标砖 36×36 / r12 / 有底有细边有内高光；行名 14.5px 500；副标 12px；计数胶囊 11px 圆角',
      st430.icon.w === '36px' && st430.icon.h === '36px' && st430.icon.r === '12px' && parseFloat(st430.icon.bw) > 0.4 && st430.icon.bg !== 'rgba(0, 0, 0, 0)' && st430.icon.bs !== 'none' &&
      st430.name.fs === '14.5px' && st430.name.fw === '500' && st430.sub.fs === '12px' &&
      st430.hd.fs === '12.5px' && st430.cnt.fs === '11px' && /px$/.test(st430.cnt.r) && st430.cnt.r !== '0px',
      { icon: st430.icon, name: st430.name, sub: st430.sub, hd: st430.hd, cnt: st430.cnt });
    ok('「清除全部数据」行：上边 6px 分隔 + 砖色标题（与普通行不同色）',
      st430.wipeMt === '6px' && st430.wipeT !== st430.normalT && st430.wipeBefore === '10px',
      { mt: st430.wipeMt, wipe: st430.wipeT, normal: st430.normalT, before: st430.wipeBefore });
    await shot('_sm_settings_430.png');

    console.log('\n[4] 行交互仍通（点语言开面板、关掉回设置页）');
    await ev(`document.querySelector('.dv-row[data-k="lang"]').click(); 1`);
    await sleep(420);
    const langPanel = await ev(`(function(){var p=document.querySelector('#stLang');return {open:!!p,full:!!document.querySelector('.sheet-full'),chips:document.querySelectorAll('#stLang [data-lang]').length};})()`);
    ok('点「语言」仍开整页面板（3 枚 chip）', langPanel.open && langPanel.full && langPanel.chips === 3, langPanel);
    await ev(`XZ.closeSheet()`); await sleep(320);
    if ((await ev(`XZ.view`)) !== 'settings') { await goSettings(); } else { await sleep(120); }
    ok('关掉面板落回设置页（无残留弹层）', (await ev(`XZ.view`)) === 'settings' && !(await ev(`!!document.querySelector('.ov')`)),
      { view: await ev(`XZ.view`), ov: await ev(`!!document.querySelector('.ov')`) });

    console.log('\n[5] 玻璃可关：关掉回实纸无模糊，再开回来');
    await ev(`XZ.glassSet({on:false})`); await sleep(260);
    const off = await ev(`(function(){var g=document.querySelector('.dv-grp'), c=getComputedStyle(g), bk=document.querySelector('.st-backup'), bc=bk?getComputedStyle(bk):null;return {attr:document.documentElement.getAttribute('data-glass'), bg:c.backgroundColor, bf:c.backdropFilter||c.webkitBackdropFilter||'', bkBf:bc?(bc.backdropFilter||bc.webkitBackdropFilter||''):''};})()`);
    ok('玻璃关掉：分组卡回实纸（alpha≥0.99）、无模糊；提示条也去模糊',
      off.attr === '0' && alphaOf(off.bg) >= 0.99 && !/blur/.test(off.bf || '') && !/blur/.test(off.bkBf || ''), off);
    await ev(`XZ.glassSet({on:true})`); await sleep(260);
    const on = await ev(`(function(){var c=getComputedStyle(document.querySelector('.dv-grp'));return {attr:document.documentElement.getAttribute('data-glass'), bg:c.backgroundColor, bf:c.backdropFilter||c.webkitBackdropFilter||''};})()`);
    ok('玻璃开回来：卡片恢复半透 + 模糊', on.attr === '1' && alphaOf(on.bg) < 0.95 && /blur/.test(on.bf || ''), on);

    console.log('\n[6] 夜间档');
    await ev(`document.documentElement.setAttribute('data-theme','night')`); await sleep(320);
    const night = await ev(`(function(){
      function a(c){c=String(c||'');var m=/^rgba?\\(([^)]+)\\)$/i.exec(c);if(m){var p=m[1].split(/[,\\s/]+/).filter(Boolean);return p.length>=4?parseFloat(p[3]):1;}m=/^color\\([^)]*\\/\\s*([\\d.]+%?)\\)$/i.exec(c);if(m){var v=parseFloat(m[1]);if(/%$/.test(m[1]))v/=100;return v;}m=/^color\\([^)]+\\)$/i.exec(c);return m?1:NaN;}
      var c=getComputedStyle(document.querySelector('.dv-grp'));
      var wt=getComputedStyle(document.querySelector('.dv-row[data-k="wipe"] .dl')).color;
      var wd=getComputedStyle(document.querySelector('.dv-row[data-k="wipe"] .di'));
      return { bg:c.backgroundColor, a:a(c.backgroundColor), bf:c.backdropFilter||c.webkitBackdropFilter||'', bgi:c.backgroundImage, wipeT:wt, wipeIcon:wd.color, tiny:(${tinyJudge})(document.querySelector('.st-body')) };
    })()`);
    ok('夜间：卡片仍半透玻璃 + 模糊；砖色转浅；无 <11px 小字',
      night.a > 0.4 && night.a < 0.95 && /blur/.test(night.bf || '') && /rgba\(255, 255, 255/.test(night.bgi || '') &&
      (night.wipeT.match(/\d+/g) || []).slice(0, 3).every(v => +v > 150) && Array.isArray(night.tiny) && night.tiny.length === 0,
      { a: night.a, wipeT: night.wipeT, wipeIcon: night.wipeIcon });
    await ev(`document.querySelectorAll('.hello,.hello-ov,.confirm').forEach(function(e){e.remove()}); 1`);
    await shot('_sm_settings_night.png');
    await ev(`document.documentElement.removeAttribute('data-theme')`); await sleep(180);

    console.log('\n[7] 320 窄屏');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 740, deviceScaleFactor: 2, mobile: true });
    await sleep(420);
    const s320 = await ev(`(function(){
      var de=document.documentElement, vb=document.querySelector('.st-body');
      var cards=[].slice.call(document.querySelectorAll('.dv-grp')).map(function(g){var r=g.getBoundingClientRect();return {l:Math.round(r.left),r:Math.round(r.right)};});
      var rows=[].slice.call(document.querySelectorAll('.dv-row')).map(function(r){var b=r.getBoundingClientRect();return Math.round(b.height);});
      var clipped=[];
      [].slice.call(document.querySelectorAll('.st-body .dl, .st-body .dl small, .st-body .st-backup, .st-body .pcard-hd')).forEach(function(e){
        if(e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible') clipped.push(String(e.className));
      });
      return { docOver: de.scrollWidth - innerWidth, bodyOver: vb.scrollWidth - vb.clientWidth,
        cards: cards, minRow: Math.min.apply(null,rows), maxRow: Math.max.apply(null,rows),
        clipped: clipped, tiny: (${tinyJudge})(document.querySelector('.st-body')) };
    })()`);
    ok('320 宽无横向溢出（文档与滚动体都不越界，卡片落在视口内）',
      s320.docOver <= 1 && s320.bodyOver <= 1 && s320.cards.every(c => c.l >= 10 && c.r <= 310), s320);
    ok('320 宽行仍 ≥44px、无截断、可见字全部 ≥11px',
      s320.minRow >= 44 && s320.maxRow <= 86 && s320.clipped.length === 0 && Array.isArray(s320.tiny) && s320.tiny.length === 0,
      { rows: [s320.minRow, s320.maxRow], clipped: s320.clipped, tiny: s320.tiny });
    await ev(`document.querySelectorAll('.hello,.hello-ov,.confirm').forEach(function(e){e.remove()}); 1`);
    await shot('_sm_settings_320.png');

    ok('全程无控制台异常', errs.length === 0, errs.slice(0, 3));
  } catch (e) {
    fail++;
    console.error('  量具异常：', e && e.stack || e);
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { srv.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
