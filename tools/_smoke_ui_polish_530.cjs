/* _smoke_ui_polish_530.cjs — 全站深度巡检六项修复量具（2026-12-25）
   守：
   ① 320~429 外卖独立页菜单单列，菜名与描述不再一字一行；420+ 仍两列。
   ② 聊天滚动区顶部不再渐隐/虚化（v545 撤掉 v530 的 mask 遮罩，名字牌无 backdrop-filter）。
   ③ 320 宽记录与统计 6 枚页签一行，不折成双行胶囊。
   ④ 统计页今天刚聊过写「起的 1 天里」，不再出现「0 天里」；跨 2 个自然日写 3 天。
   ⑤ 面板小字 ≥11px、一起解压难度钮 / 天气 ♪ / 装扮权限页签热区 ≥32/24px。
   ⑥ 版本更新长列表：.ver-day 不再逐卡 backdrop-filter，只留 .ver-upd 一层；全面板模糊层 ≤2。
   跑法：node tools/_smoke_ui_polish_530.cjs（自起静态服务；源码口径） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const OUT = path.join(ROOT, '_shots', 'smoke_ui_polish_530');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-polish530-' + Date.now());
const MIME = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

(function staticChecks() {
  console.log('[0] 静态：CSS v530 / JS 统计天数');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const v530 = css.slice(css.lastIndexOf('v530 · 全站深度巡检六项修复'));
  ok('v530 段存在', v530.length > 1500, v530.length);
  ok('① ≤429 外卖菜单单列', /@media \(max-width:429px\)\{[\s\S]*?#takeoutPanel\.wm-page \.wm-menu\{grid-template-columns:minmax\(0,1fr\)\}/.test(v530));
  ok('② 聊天滚动区顶部不再有 mask 渐隐（v545 撤掉遮罩）',
    !/\.stage > \.view\.cx:not\(\.vstage\) > \.cx-hero:not\(\.cx-hero--hide\) ~ \.chat-scroll\{[\s\S]*?mask-image:linear-gradient\(to bottom,/.test(v530) &&
    /v545 · 撤掉聊天顶栏虚化/.test(css) && /-webkit-mask-image:none;mask-image:none/.test(css));
  ok('②b 名字牌 backdrop-filter 归零（不再挂模糊）',
    /\.cx-namecard\{[\s\S]*?-webkit-backdrop-filter:none;backdrop-filter:none;/.test(css) &&
    !/\.cx-namecard\{[^}]*-webkit-backdrop-filter:var\(--chrome-blur\)/.test(css));
  ok('③ ≤359 统计页签 nowrap 单行', /@media \(max-width:359px\)\{[\s\S]*?#stTabs\{flex-wrap:nowrap/.test(v530) && /#stTabs > button\{[\s\S]*?padding:6px 1px;font-size:11\.5px/.test(v530));
  ok('④ 统计陪伴天数按自然日含头尾、至少 1 天', /var days = Math\.max\(1, Math\.round\(\(nowDay\.getTime\(\) - firstDay\.getTime\(\)\) \/ 86400000\) \+ 1\);/.test(app) && !/Math\.max\(0, Math\.floor\(\(Date\.now\(\) - A\.first\)/.test(app));
  ok('⑤ 面板小字/热区补齐规则在', /\.calm-sec\{font-size:11px\}/.test(v530) && /\.calm-diffrow \.seg button\{min-width:44px;min-height:32px/.test(v530) &&
    /\.wx-pane-weather \.wx-grid \.wx-hear\{[\s\S]*?width:24px;height:24px/.test(v530) && /\.rwx-kv span\{font-size:11px\}/.test(v530) &&
    /\.snd-acts > button\.pbtn\.ghost\{height:30px;padding:0 11px;font-size:11px\}/.test(v530) &&
    /\.sheet-full #dkWrap \.pg-tabs \.pg-tab\{[\s\S]*?min-height:32px;padding:6px 12px/.test(v530));
  ok('⑥ 版本更新 .ver-day 去逐卡模糊、保留 .ver-upd', /html\[data-glass="1"\] \.sheet-full \.ver-wrap \.ver-day\.pcard\{[\s\S]*?-webkit-backdrop-filter:none;[\s\S]*?backdrop-filter:none;/.test(v530));
})();

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p === '/') p = '/index.html';
    const fp = path.join(SERVE, p);
    if (!fp.startsWith(SERVE) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const URL = 'http://127.0.0.1:' + server.address().port + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws, dp = 0;
  const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
  try {
    for (let i = 0; i < 100 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!dp) await sleep(150); }
    let page = null; for (let i = 0; i < 60 && !page; i++) { try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page'); } catch (e) {} if (!page) await sleep(250); }
    if (!page) throw new Error('no page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); let errs = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') { const d = m.params && m.params.exceptionDetails; errs.push(((d && d.exception && d.exception.description) || (d && d.text) || 'err').split('\n')[0]); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) { const d = r.result.exceptionDetails; throw new Error((d.exception && d.exception.description) || d.text || 'eval'); } return r.result && r.result.result ? r.result.result.value : undefined; };
    const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); if (r.result && r.result.data) fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.result.data, 'base64')); };
    const W = async w => { await send('Emulation.setDeviceMetricsOverride', { width: w, height: w === 430 ? 920 : 780, deviceScaleFactor: 2, mobile: true }); await sleep(260); };
    const killOv = () => ev(`(function(){document.querySelectorAll('#boot,.hello,.hello-ov,.gate,.confirm,.ov').forEach(function(e){e.remove()});try{XZ.closeLiveLook&&XZ.closeLiveLook();}catch(e){}return 1})()`);
    await send('Runtime.enable'); await send('Page.enable');
    await W(430);
    await send('Page.navigate', { url: URL + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 120; i++) { if (await ev(`typeof XZ==='object' && !!document.querySelector('#chatList')`).catch(() => false)) break; await sleep(150); }
    await sleep(2200);
    await killOv();
    await ev(`(function(){try{XZ.splash&&XZ.splash.hide&&XZ.splash.hide();localStorage.setItem('xuzika-boot-skip','1');localStorage.setItem('xz-watch-intro','1');XZ.season&&XZ.season.setWeather&&XZ.season.setWeather('none');}catch(e){}return 1})()`);
    await sleep(300);

    const seedChat = async n => {
      await ev(`(function(){try{var cid=XZ.contactId();var m=[];for(var i=0;i<${n};i++){m.push({id:'sm'+i,from:i%2?'me':'ta',text:'第 '+i+' 条消息：用来检查长对话滚动时顶部浮层会不会压住正文。',t:Date.now()-((18-i)*60000),kind:''});}XZ.data.chats=XZ.data.chats||{};XZ.data.chats[cid]={msgs:m};XZ.touch();return cid;}catch(e){return 'ERR '+e.message}})()`);
      await sleep(500);
    };
    const go = async route => {
      await ev(`(function(){try{XZ.closeSheet&&XZ.closeSheet();XZ.closeDrawer&&XZ.closeDrawer();}catch(e){};document.querySelectorAll('.ov,.confirm,.hello').forEach(function(e){e.remove()});return 1})()`);
      await ev(`XZ.go(${JSON.stringify(route)})`);
      await sleep(950);
      await ev(`(function(){document.querySelectorAll('.ov,.confirm,.hello').forEach(function(e){e.remove()});return 1})()`);
      await sleep(180);
    };

    console.log('\n[1] 外卖独立页：320 单列、420+ 两列');
    await seedChat(2);
    await go('takeout');
    await ev(`(function(){try{XZ.closeDrawer&&XZ.closeDrawer();}catch(e){}return 1})()`);
    await W(430);
    for (let i = 0; i < 30; i++) { if (await ev(`!!document.querySelector('#takeoutPanel .wm-item')`).catch(() => false)) break; await sleep(150); }
    const g430 = await ev(`(function(){var m=document.querySelector('#takeoutPanel .wm-menu');var cs=getComputedStyle(m);var it=m.querySelector('.wm-item');return {cols:cs.gridTemplateColumns.split(' ').filter(Boolean).length,card:Math.round(it.getBoundingClientRect().width)};})()`);
    ok('430 仍两列', g430.cols === 2, g430);
    for (const w of [320, 360, 419]) {
      await W(w); await sleep(320);
      const g = await ev(`(function(){var m=document.querySelector('#takeoutPanel .wm-menu');var cs=getComputedStyle(m);var it=m.querySelector('.wm-item');var b=it.querySelector('.wm-main b'),sm=it.querySelector('.wm-main small');var br=b.getBoundingClientRect(),sr=sm.getBoundingClientRect();return {iw:window.innerWidth,mq:matchMedia('(max-width:429px)').matches,cols:cs.gridTemplateColumns.split(' ').filter(Boolean).length,card:Math.round(it.getBoundingClientRect().width),main:Math.round(it.querySelector('.wm-main').getBoundingClientRect().width),smW:Math.round(sr.width),smClip:sm.scrollHeight>sm.clientHeight+1,bClip:b.scrollWidth>b.clientWidth+1,itH:Math.round(it.getBoundingClientRect().height)};})()`);
      ok(w + ' 宽菜单单列且描述区足够宽（不一字一行）', g.cols === 1 && g.card >= 240 && g.smW >= 120 && !g.smClip && !g.bClip, g);
      await shot('takeout_' + w);
    }
    await W(430);
    const g420 = await ev(`(function(){var m=document.querySelector('#takeoutPanel .wm-menu');return getComputedStyle(m).gridTemplateColumns.split(' ').filter(Boolean).length;})()`);
    ok('420 宽回到两列', g420 === 2, { cols: g420 });

    console.log('\n[2] 聊天顶部渐隐遮罩');
    await go('home');
    await W(430);
    await sleep(350);
    const mask430 = await ev(`(function(){var sc=document.querySelector('#chatScroll');var cs=getComputedStyle(sc);var mi=cs.maskImage||cs.webkitMaskImage||'none';var nc=getComputedStyle(document.querySelector('.cx-namecard'));return {mi:mi,ncbf:nc.backdropFilter||nc.webkitBackdropFilter||'none'};})()`);
    ok('430 真聊天页滚动区无 mask 渐隐', mask430.mi === 'none' || !/linear-gradient/.test(mask430.mi), mask430);
    ok('430 名字牌无 backdrop-filter 模糊', mask430.ncbf === 'none', mask430);
    await ev(`(function(){var sc=document.querySelector('#chatScroll');sc.scrollTop=sc.scrollHeight;return 1})()`);
    await sleep(250);
    await killOv(); await shot('chat_bottom_430');
    const guard = await ev(`(function(){var h=document.querySelector('.cx-hero');if(!h)return null;h.classList.add('cx-hero--hide');var sc=document.querySelector('#chatScroll');var a=(getComputedStyle(sc).maskImage||getComputedStyle(sc).webkitMaskImage||'none');h.classList.remove('cx-hero--hide');var b=(getComputedStyle(sc).maskImage||getComputedStyle(sc).webkitMaskImage||'none');return {hidden:a,back:b};})()`);
    ok('顶栏隐藏/显示都无 mask 渐隐', guard && guard.hidden === 'none' && guard.back === 'none', guard);
    await W(320);
    await ev(`(function(){var sc=document.querySelector('#chatScroll');sc.scrollTop=sc.scrollHeight;return 1})()`);
    await sleep(250); await killOv(); await shot('chat_bottom_320');
    const mask320 = await ev(`(function(){var sc=document.querySelector('#chatScroll');return getComputedStyle(sc).maskImage||getComputedStyle(sc).webkitMaskImage||'';})()`);
    ok('320 同样无 mask 渐隐', mask320 === 'none' || !/linear-gradient/.test(mask320), { mi: mask320 });
    await W(430);

    console.log('\n[3] 320 统计页签一行');
    await go('records');
    for (let i = 0; i < 25; i++) { if (await ev(`document.querySelectorAll('#stTabs button').length===6`).catch(() => false)) break; await sleep(150); }
    await W(320); await sleep(250);
    const tabs320 = await ev(`(function(){var s=document.querySelector('#stTabs');var bs=[].slice.call(s.querySelectorAll('button'));var tops=bs.map(function(b){return Math.round(b.getBoundingClientRect().top)});var r=s.getBoundingClientRect();return {n:bs.length,sameRow:Math.max.apply(null,tops)-Math.min.apply(null,tops)<=1,h:Math.round(r.height),w:Math.round(r.width),over:s.scrollWidth-s.clientWidth,labels:bs.map(function(b){return b.textContent.trim()})};})()`);
    ok('320 六枚页签同一行、胶囊不增高', tabs320.n === 6 && tabs320.sameRow && tabs320.h <= 42 && tabs320.over <= 1, tabs320);
    await killOv(); await shot('records_320');
    await W(430);

    console.log('\n[4] 统计陪伴天数文案');
    const accToday = await ev(`(function(){var e=document.querySelector('.st-acc');return e?e.textContent:'';})()`);
    ok('今天刚聊过写「起的 1 天里」', /起的 1 天里/.test(accToday) && !/0 天里/.test(accToday), accToday);
    /* 把第一条消息挪到两个自然日前：含头尾＝3 天 */
    await ev(`(function(){try{var cid=XZ.contactId();var ms=XZ.data.chats[cid].msgs;ms[0].t=Date.now()-2*86400000;XZ.touch();}catch(e){}return 1})()`);
    await sleep(300);
    await go('home'); await sleep(300); await go('records');
    await sleep(300);
    const accOld = await ev(`(function(){var e=document.querySelector('.st-acc');return e?e.textContent:'';})()`);
    ok('跨 2 个自然日写「起的 3 天里」', /起的 3 天里/.test(accOld), accOld);

    console.log('\n[5] 面板小字与热区');
    const panelTiny = `(function(){
      var ov=document.querySelector('.ov'); if(!ov) return ['no-ov'];
      var out=[];
      [].forEach.call(ov.querySelectorAll('*'),function(e){
        if(e.closest('[hidden]')) return;
        var cs=getComputedStyle(e); if(cs.display==='none'||cs.visibility==='hidden'||parseFloat(cs.opacity)===0) return;
        var r=e.getBoundingClientRect(); if(r.width<1||r.height<1) return;
        var has=false; for(var i=0;i<e.childNodes.length;i++){if(e.childNodes[i].nodeType===3&&e.childNodes[i].textContent.trim())has=true;}
        if(!has) return;
        if(e.matches && e.matches('.num > span')) return;
        var fs=parseFloat(cs.fontSize)||0;
        if(fs>=10.95) return;
        if(/mono/i.test(cs.fontFamily)&&fs>=9.5) return;
        out.push(((e.className||e.tagName)+'').slice(0,24)+' '+fs+' "'+(e.textContent||'').trim().slice(0,14)+'"');
      });
      return out;
    })()`;
    const openPanel = async expr => {
      await go('home');
      await ev(`(function(){${expr};return 1})()`);
      await sleep(620);
    };
    for (const [name, expr] of [
      ['一起解压', `XZ.openCalmSheet()`],
      ['天气', `XZ.openWeather()`],
      ['真实天气', `XZ.openRealWeather()`],
      ['音效设置', `XZ.openSoundSettings()`],
      ['我的小册', `XZ.openMeBubble()`],
      ['装扮权限', `XZ.openDecoPanel()`]
    ]) {
      await openPanel(expr);
      const tiny = await ev(panelTiny);
      ok(name + ' 面板无 <11px 可见小字', Array.isArray(tiny) && tiny.length === 0, tiny && tiny.slice(0, 5));
      if (name === '一起解压') {
        const h = await ev(`(function(){var b=document.querySelector('.ov .calm-diffrow .seg button');return b?Math.round(b.getBoundingClientRect().height):0})()`);
        ok('一起解压难度钮热区 ≥32 高', h >= 32, { h });
      }
      if (name === '天气') {
        await ev(`(function(){var b=document.querySelector('#wxGrid button[data-wx="rain"]');if(b)b.click();return 1})()`);
        await sleep(420);
        const hear = await ev(`(function(){var b=document.querySelector('#wxGrid .wx-cell > button[data-wx].on + .wx-hear');if(!b)return null;var r=b.getBoundingClientRect();var after=getComputedStyle(b,'::after');return {w:Math.round(r.width),h:Math.round(r.height),after:after.content};})()`);
        ok('天气 ♪ 小钮 ≥24 且带外扩热区', hear && hear.w >= 24 && hear.h >= 24 && hear.after && hear.after !== 'none', hear);
        await W(320); await sleep(280);
        const tiny320 = await ev(panelTiny);
        const hear320 = await ev(`(function(){var b=document.querySelector('#wxGrid .wx-cell > button[data-wx].on + .wx-hear');if(!b)return null;var r=b.getBoundingClientRect();return {w:Math.round(r.width),h:Math.round(r.height),d:getComputedStyle(b).display};})()`);
        ok('320 天气面板同样无小字、当前档 ♪ 仍可点（20px+外扩）', Array.isArray(tiny320) && tiny320.length === 0 && hear320 && hear320.w >= 20 && hear320.h >= 20 && hear320.d !== 'none', { tiny: tiny320, hear: hear320 });
        await W(430); await sleep(240);
      }
      if (name === '装扮权限') {
        const tabs = await ev(`(function(){return [].slice.call(document.querySelectorAll('#dkWrap .pg-tabs .pg-tab')).map(function(b){var r=b.getBoundingClientRect();return {t:b.textContent.trim(),w:Math.round(r.width),h:Math.round(r.height)}})})()`);
        ok('装扮权限二级页签热区 ≥32x32', tabs.length >= 2 && tabs.every(t => t.w >= 32 && t.h >= 32), tabs);
      }
    }
    /* 监视 夜间「收起的范围」＋ 提醒「不限」 */
    await ev(`(function(){try{XZ.closeSheet&&XZ.closeSheet();}catch(e){}return 1})()`);
    await go('watch');
    await ev(`(function(){var b=document.querySelector('[data-wtab="night"]');if(b)b.click();return 1})()`);
    await sleep(420);
    const wvn = await ev(`(function(){var b=document.querySelector('.wv-scopes > b');return b?{fs:parseFloat(getComputedStyle(b).fontSize),t:b.textContent.trim()}:null})()`);
    ok('监视夜间「收起的范围」≥11px', wvn && wvn.fs >= 11, wvn);
    await ev(`(function(){var b=document.querySelector('[data-wtab="remind"]');if(b)b.click();return 1})()`);
    await sleep(420);
    const wvr = await ev(`(function(){var s=document.querySelector('.wv-rem-unlim span');return s?{fs:parseFloat(getComputedStyle(s).fontSize),t:s.textContent.trim()}:null})()`);
    ok('监视提醒「不限」≥11px', wvr && wvr.fs >= 11, wvr);
    /* 联系人主页 · 存款标签 */
    await go('profile?cid=' + await ev(`XZ.contactId()`));
    await ev(`(function(){var bs=[].slice.call(document.querySelectorAll('.pf-tab'));var b=bs.filter(function(x){return /存款/.test(x.textContent)})[0];if(b)b.click();return 1})()`);
    await sleep(520);
    const bank = await ev(`(function(){var b=document.querySelector('.bank-l');return b?{fs:parseFloat(getComputedStyle(b).fontSize),t:b.textContent.trim()}:null})()`);
    ok('存款标签 ≥11px', bank && bank.fs >= 11, bank);

    console.log('\n[6] 版本更新面板：逐卡去模糊');
    await go('home');
    await ev(`XZ.openVersion()`);
    for (let i = 0; i < 30; i++) { if (await ev(`!!document.querySelector('.ov .ver-day')`).catch(() => false)) break; await sleep(150); }
    await sleep(400);
    const vb = await ev(`(function(){
      var ov=document.querySelector('.ov');
      var all=[].slice.call(ov.querySelectorAll('*')).filter(function(e){
        var cs=getComputedStyle(e);var bf=cs.backdropFilter||cs.webkitBackdropFilter||'none';return bf&&bf!=='none';
      });
      var days=[].slice.call(ov.querySelectorAll('.ver-day'));
      var dayBlur=days.filter(function(e){var cs=getComputedStyle(e);var bf=cs.backdropFilter||cs.webkitBackdropFilter;return bf&&bf!=='none'});
      var upd=ov.querySelector('.ver-upd');
      var ubf=upd?getComputedStyle(upd).backdropFilter||getComputedStyle(upd).webkitBackdropFilter:'none';
      return {all:all.length,days:days.length,dayBlur:dayBlur.length,updBlur:ubf};
    })()`);
    ok('版本列表有多个日期卡（样本足够）', vb.days >= 5, { days: vb.days });
    ok('.ver-day 全部无 backdrop-filter', vb.dayBlur === 0, { dayBlur: vb.dayBlur });
    ok('整面板模糊层 ≤2（只 .ver-upd 留一层）', vb.all <= 2, { all: vb.all });
    ok('.ver-upd 仍保留原玻璃模糊', /blur/.test(vb.updBlur), { updBlur: vb.updBlur });
    await killOv(); await shot('version_430');

    ok('全程无控制台异常', errs.length === 0, [...new Set(errs)].slice(0, 4));
    console.log('\n=== _smoke_ui_polish_530 : ' + pass + ' PASS / ' + fail + ' FAIL ===');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error('FATAL', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
