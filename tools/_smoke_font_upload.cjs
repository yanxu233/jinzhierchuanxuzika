/* ===========================================================
   _smoke_font_upload.cjs — 字号 / 字体上传 / 气泡 CSS 上传（2026-12-03）
   ------------------------------------------------------------
   用户（iQOO Neo7 · APK）：
     「莫名其妙默认字体非常大，在美化设置里调整也没有任何反应」
     「美化设置里关于调整字体大小的功能不明显，而且没有上传字体 css 和字体文件的功能」
     「气泡也没有上传文件的功能」
     「应用气泡后字体会莫名其妙变大」

   先量（_scratch/xz_fontsize_probe.cjs，360×800 真 CDP）：
     · 气泡页滑杆本身是好的：11→11px、30→30px；
     · 但只要「自己调」里点过「气泡字号」一档，它写出的
       `html.xz-uc .cx .msg-bubble{font-size:19px}` 特异性高过 --chat-f，
       气泡页滑杆从此永远拖不动（读数变了、字不动）——用户说的「没反应」；
     · 气泡方案 CSS 里写死 font-size 时同理（那是用户自己的 CSS，保留）。

   本量具守新口径（自起 8981，360×800）：
     [1] 源码：custom-look 的微调不再吐 font-size；老档 tw.fs 迁到 look.ext.fs；
         气泡页第一屏就是字号 + 字体；两只上传入口；装扮权限气泡也有一枚传文件；
         APK 有 fontFix（探针 + getTextZoom/setWebTextZoom）。
     [2] 运行期：老档 tw.fs=19px → 迁移成 ext.fs=19、气泡 19px；
         拖滑杆 11 → 气泡真的 11px（不再被盖住）；
         字体文件上传 → fontKey/名字/「移除」行都在；
         字体 CSS 上传 → 追加进 custom.css 且打开 on；
         「跟随系统字体」写本机键；
         fontFix 的倍率反算（100 的 zoom、140 的探针 → 71）。
     [3] 320 宽：气泡页字号/字体两行与两枚上传钮不越右缘、页面不横滚。
     [4] 零异常。
   =========================================================== */
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8981;
const URL = 'http://127.0.0.1:' + PORT + '/index.html';
const PROFILE = path.join(require('os').tmpdir(), 'xz-fontup-' + Date.now());
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mime = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return } res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(d) });
});
let DBG = 0, pass = 0, fail = 0;
const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: DBG, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)) } catch (e) { rej(e) } }) }).on('error', rej) });
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n) } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? ' → ' + JSON.stringify(x) : '')) } };
process.on('exit', () => { for (let i = 0; i < 8; i++) { try { fs.rmSync(PROFILE, { recursive: true, force: true }); break } catch (e) {} } });

(async () => {
  console.log('\n=== A. 源码口径 ===');
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const clSrc = fs.readFileSync(path.join(ROOT, 'js/custom-look.js'), 'utf8');
  const mact = fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java'), 'utf8');
  const floatSrc = fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app/XzChatFloat.java'), 'utf8');
  ok('A1 微调不再把 fs 写成 font-size（TUNE_CSS_SKIP）', /TUNE_CSS_SKIP\s*=\s*\{\s*fs:\s*1\s*\}/.test(clSrc) && /if \(TUNE_CSS_SKIP\[k\]\) return;/.test(clSrc));
  ok('A2 老档 tw.fs 在 boot 里迁进 look.ext.fs', /c\.tw\.fs/.test(clSrc) && /L\.ext\.fs\s*=\s*Math\.round/.test(clSrc));
  ok('A3 「自己调」不再有气泡字号那一行', !/tuneRow\('fs'/.test(appSrc) && /气泡字号不在这里/.test(appSrc));
  /* 2026-12-07 三改：一张「字号与字体」拆成「字号」「字体」两张卡（字号滑杆与上传字体
     是两件事）。这里钉的仍是「字号在最前、且在颜色之前」。 */
  ok('A4 气泡页第一屏就是「字号」', appSrc.indexOf('>字号<') >= 0 && appSrc.indexOf('>字号<') < appSrc.indexOf("rangeRow('fs'") && appSrc.indexOf("rangeRow('fs'") < appSrc.indexOf("bubbleBlock('me'"));
  /* 2026-12-16：字体上传从气泡页搬到独立的「字体」页（全站一份，不按联系人分）。 */
  ok('A4b 字体独立成页（data-p="font" 在气泡页前，lkFontUp 只在字体页里）',
    appSrc.indexOf('<div class="lk-pane" data-p="font"') >= 0 &&
    appSrc.indexOf('<div class="lk-pane" data-p="font"') < appSrc.indexOf('id="lkFontUp"') &&
    appSrc.indexOf('id="lkFontUp"') < appSrc.indexOf('<div class="lk-pane" data-p="bub"') &&
    !/data-p="bub"[\s\S]*?id="lkFontUp"/.test(appSrc));
  ok('A5 两枚上传入口（字体文件 / 字体 CSS）', /id="lkFontUp"/.test(appSrc) && /id="lkFontCssUp"/.test(appSrc) && /id="lkFontFile"/.test(appSrc) && /id="lkFontCssFile"/.test(appSrc));
  ok('A6 「跟随系统字体」开关', /id="lkFollowSys"/.test(appSrc) && /xz-follow-sysfont/.test(appSrc));
  ok('A7 装扮权限气泡有「传 .css 文件」', /id="dkBubCssUp"/.test(appSrc) && /id="dkBubCssFile"/.test(appSrc));
  ok('A8 APK 有 fontFix（探针 + 桥）', /fontFix:\s*function/.test(appSrc) && /xzFsProbe/.test(appSrc) && /getTextZoom/.test(appSrc) && /setWebTextZoom/.test(appSrc));
  ok('A9 原生桥有 getTextZoom / setWebTextZoom', /public int getTextZoom\(\)/.test(mact) && /public void setWebTextZoom\(/.test(mact));
  ok('A10 浮窗 WebView 跟着用同一个 textZoom', /XzApp\.textZoomPct/.test(floatSrc));

  await new Promise(r => srv.listen(PORT, '127.0.0.1', r));
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')) } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=500,1100', URL], { stdio: 'ignore' });
  let dp = 0; for (let i = 0; i < 80 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0 } catch (e) {} if (!dp) await sleep(150) }
  DBG = dp; let page = null; for (let i = 0; i < 60 && !page; i++) { try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page' && /index\.html/.test(t.url)) } catch (e) {} if (!page) await sleep(250) }
  if (!page) throw new Error('no target page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej) });
  let id = 0; const waits = new Map();
  ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } });
  const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })) });
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) {
      const d = r.result.exceptionDetails;
      throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 3, mobile: true });
  await send('Page.navigate', { url: URL + '#/home' }); await sleep(900);
  await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister()}catch(e){}localStorage.clear();try{indexedDB.deleteDatabase('xuzika-archive')}catch(e){}location.reload();return 1})()`);
  await sleep(1700);
  for (let i = 0; i < 60; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`)) break; await sleep(120) }
  await ev(`if(XZ.splash&&XZ.splash.hide)XZ.splash.hide()`); await sleep(250);
  await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();return 1})()`);
  await ev(`window.__errs=[];window.addEventListener('error',function(e){window.__errs.push(String(e.message||e))});window.addEventListener('unhandledrejection',function(e){window.__errs.push('rej:'+String(e.reason&&e.reason.message||e.reason))});`);

  const bubFont = () => ev(`(function(){var b=document.querySelector('#chatList .msg-bubble:not(.dots):not(.pic):not(.stk)');return b?getComputedStyle(b).fontSize:null})()`);
  const setRange = (rk, v) => ev(`(function(){var i=document.querySelector('.lk-range[data-rk="${rk}"] input');if(!i)return 'no';i.value='${v}';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);

  await ev(`(function(){XZ.push('ta','量具这一句',null,XZ.contactId());return 1})()`);
  await ev(`XZ.go('cards')`); await sleep(300); await ev(`XZ.go('home')`); await sleep(700);

  console.log('\n=== B. 老档 tw.fs 迁移 + 滑杆真的能改字 ===');
  ok('B0 出厂气泡 15px', (await bubFont()) === '15px', await bubFont());
  await ev(`XZ.openBeautySettings('bub')`); await sleep(420);
  const fsRow0 = await ev(`(function(){var box=document.querySelector('.lk-range[data-rk="fs"]');
    var r=box.closest('.lk-row'), v=box.querySelector('.lk-rv');
    return {txt:v.textContent, def:r.classList.contains('is-def'), vis:getComputedStyle(v).visibility}})()`);
  ok('B0b 字号行默认档也报数（15px、可见）', fsRow0 && fsRow0.txt === '15px' && fsRow0.def === false && fsRow0.vis === 'visible', fsRow0);
  await ev(`XZ.closeSheet&&XZ.closeSheet()`); await sleep(260);
  await ev(`(function(){var c=XZ.CustomLook.cfg();c.tw.fs='19px';c.on=true;var L=XZ.data.settings.look;if(L.ext)delete L.ext.fs;XZ.save();XZ.CustomLook.apply();return 1})()`);
  await sleep(200);
  ok('B1 反向：tw.fs 不再自己写 CSS（气泡仍 15px，等迁移）', (await bubFont()) === '15px', await bubFont());
  await ev(`XZ.CustomLook.boot()`); await sleep(300);
  const mig = await ev(`(function(){var L=XZ.data.settings.look;return {fs:(L.ext||{}).fs, tw:(XZ.CustomLook.cfg().tw||{}).fs}})()`);
  ok('B2 boot 把 tw.fs=19px 搬进 look.ext.fs', mig && mig.fs === 19 && mig.tw === '', mig);
  ok('B3 迁移后气泡仍是 19px（没跳）', (await bubFont()) === '19px', await bubFont());
  await ev(`XZ.openBeautySettings('bub')`); await sleep(420);
  ok('B4 气泡页字号读数 19px', (await ev(`document.querySelector('.lk-range[data-rk="fs"] .lk-rv').textContent`)) === '19px');
  await setRange('fs', 11); await sleep(220);
  ok('B5 拖到 11 → 聊天页真的 11px（不再被写死字号盖住）', (await bubFont()) === '11px', await bubFont());
  await setRange('fs', 15); await sleep(150);
  ok('B6 build() 不再吐 font-size（fs 档已跳过）', !/font-size/.test(String(await ev(`(function(){var c=XZ.CustomLook.cfg();c.tw.fs='17px';var b=XZ.CustomLook.build().main;c.tw.fs='';return b})()`))));

  console.log('\n=== C. 字体上传：独立「字体」页，气泡页不再塞它 ===');
  const first = await ev(`(function(){var pane=document.querySelector('.lk-pane[data-p="bub"]');
    var secs=[].map.call(pane.querySelectorAll('.lk-sec'),function(s){return s.firstChild&&s.firstChild.nodeValue||''});
    var up=document.querySelector('#lkFontUp'), up2=document.querySelector('#lkFontCssUp'), fl=document.querySelector('#lkFollowSys');
    var rows=[].map.call(pane.querySelectorAll('.lk-range'),function(x){return x.dataset.rk});
    return {secs:secs.slice(0,3), rows:rows.slice(0,3), up:!!up, up2:!!up2, follow:!!fl,
      upInBub: !!pane.querySelector('#lkFontUp'), fsTop: up?Math.round(up.getBoundingClientRect().top):0};})()`);
  ok('C1 第一块就是「字号」', first && first.secs[0] === '字号', first && first.secs);
  ok('C1b 气泡页里不再有字体上传（已独立成页）', first && first.upInBub === false, first);
  ok('C2 前两根滑杆是 fs / textAdj', first && first.rows[0] === 'fs' && first.rows[1] === 'textAdj', first && first.rows);
  ok('C3 两枚上传钮 + 跟随系统开关都在 DOM 里', first && first.up && first.up2 && first.follow, first);
  /* 打开独立字体页：直接在可视区（不再被预览挡到屏下） */
  await ev(`XZ.closeSheet&&XZ.closeSheet()`); await sleep(160);
  await ev(`XZ.openBeautySettings('font')`); await sleep(480);
  const fontPage = await ev(`(function(){var pane=document.querySelector('.lk-pane[data-p="font"]');
    var up=document.querySelector('#lkFontUp'), up2=document.querySelector('#lkFontCssUp');
    var card=pane?pane.querySelector('.lk-card[data-card="font"]'):null;
    var r=up?up.getBoundingClientRect():null;
    return {pane:!!pane, up:!!up, up2:!!up2, inPane:!!(pane&&pane.querySelector('#lkFontUp')),
      top:r?Math.round(r.top):-1, vis:!!up&&r.top>=0&&r.bottom<=innerHeight,
      scopeShown:!!document.querySelector('#lkScope')&&!document.querySelector('#lkScope').hidden,
      card:!!card, sum:card?(card.querySelector('[data-sum="font"]')||{}).textContent:null,
      hasBubFont:!!document.querySelector('.lk-pane[data-p="bub"] #lkFontUp')};})()`);
  ok('C4 独立字体页：两枚上传钮在页内、第一屏可见、不按联系人分（无范围条）',
    fontPage && fontPage.inPane && fontPage.up && fontPage.up2 && fontPage.vis &&
    fontPage.scopeShown === false && fontPage.hasBubFont === false, fontPage);
  ok('C5 独立字体页里是一张「字体」卡，摘要「主题自带」',
    fontPage && fontPage.card && fontPage.sum === '主题自带', fontPage);

  console.log('\n=== D. 上传字体文件 ===');
  const upFont = await ev(`(function(){
    var inp=document.querySelector('#lkFontFile');
    var dt=new DataTransfer();
    dt.items.add(new File([new Uint8Array([0,1,2,3,4,5])],'量具字体.ttf',{type:'font/ttf'}));
    inp.files=dt.files; inp.dispatchEvent(new Event('change',{bubbles:true}));
    return 1;})()`);
  await sleep(900);
  const fontState = await ev(`(function(){var c=XZ.CustomLook.cfg();return {key:!!c.fontKey,name:c.fontName,on:c.on,fontOn:c.fontOn}})()`);
  ok('D1 字体字节进档（fontKey + 名字）', fontState && fontState.key && fontState.name === '量具字体.ttf', fontState);
  ok('D2 传完自动开「用这套」', fontState && fontState.on === true, fontState);
  const hasRemove = await ev(`!!document.querySelector('#lkFontDel')`);
  ok('D3 面板重开后露出「移除字体」', hasRemove === true, hasRemove);

  console.log('\n=== E. 上传字体 CSS ===');
  const cssTxt = '.msg-bubble{letter-spacing:.2px}\\n@font-face{font-family:InkX;src:url(data:font/woff2;base64,AA)}';
  await ev(`(function(){
    var inp=document.querySelector('#lkFontCssFile');
    var dt=new DataTransfer();
    dt.items.add(new File([${JSON.stringify(cssTxt)}],'字体.css',{type:'text/css'}));
    inp.files=dt.files; inp.dispatchEvent(new Event('change',{bubbles:true}));
    return 1;})()`);
  await sleep(900);
  const cssState = await ev(`(function(){var c=XZ.CustomLook.cfg();return {css:c.css,on:c.on,built:/letter-spacing/.test(XZ.CustomLook.build().main),ff:/@font-face/.test(XZ.CustomLook.build().main)}})()`);
  ok('E1 CSS 追加进 custom.css', cssState && /letter-spacing/.test(cssState.css), cssState && cssState.css);
  ok('E2 上墙后 letter-spacing 在作用域里', cssState && cssState.built === true, cssState);
  ok('E3 @font-face 没被作用域包坏', cssState && cssState.ff === true, cssState);

  console.log('\n=== F. 跟随系统字体（开关 + 倍率反算） ===');
  await ev(`(function(){var f=document.querySelector('#lkFollowSys');f.checked=true;f.dispatchEvent(new Event('change',{bubbles:true}));return 1})()`);
  await sleep(120);
  ok('F1 打开后本机键=1', (await ev(`localStorage.getItem('xz-follow-sysfont')`)) === '1');
  await ev(`(function(){var f=document.querySelector('#lkFollowSys');f.checked=false;f.dispatchEvent(new Event('change',{bubbles:true}));return 1})()`);
  await sleep(120);
  ok('F2 关掉后本机键=0', (await ev(`localStorage.getItem('xz-follow-sysfont')`)) === '0');
  const fixCall = await ev(`(function(){
    if(!XZ.apk.fontFix) return {no:true};
    var got=null, zoom=100;
    window.XZAndroid={ getSafeTop:function(){return 0}, isStatusBarShown:function(){return true},
      getTextZoom:function(){return zoom}, setWebTextZoom:function(v){got=v;},
      getFontScale:function(){return 1.4} };
    localStorage.setItem('xz-follow-sysfont','0');
    XZ.apk.fontFix();
    var el=document.querySelector('#xzFsProbe');
    if(el) el.getBoundingClientRect=function(){return {height:140}};
    XZ.apk._fsTries=2; XZ.apk.fontFix();
    return {got:got, probe:!!el, z0:XZ.apk._fsZ0};
  })()`);
  ok('F3 倍率 1.4 → textZoom 100 反算成 71', fixCall && fixCall.got === 71, fixCall);
  ok('F4 探针建出来了（100px 隐形字）', fixCall && fixCall.probe === true, fixCall);
  await ev(`(function(){delete window.XZAndroid;return 1})()`);

  console.log('\n=== G. 装扮权限 → 气泡：传 .css 文件 ===');
  await ev(`(function(){document.querySelector('.cx-fab[data-act="menu"]').click();return 1})()`); await sleep(350);
  await ev(`(function(){var b=document.querySelector('.drawer-item[data-k="appearance"]');if(b)b.click();return !!b})()`); await sleep(400);
  await ev(`(function(){var b=document.querySelector('.sheet-tabs [data-tk="deco"]');if(b)b.click();return 1})()`); await sleep(450);
  await ev(`(function(){var b=document.querySelector('.dk-tab[data-tab="bub"]');if(b)b.click();return 1})()`); await sleep(260);
  const upBtnThere = await ev(`!!document.querySelector('#dkBubCssUp') && !!document.querySelector('#dkBubCssFile')`);
  ok('G1 气泡 CSS 方案那一行有「传 .css 文件」', upBtnThere === true, upBtnThere);
  await ev(`(function(){
    var inp=document.querySelector('#dkBubCssFile');
    var dt=new DataTransfer();
    dt.items.add(new File(['.msg-bubble{border:1px dashed #c00}'],'气泡.css',{type:'text/css'}));
    inp.files=dt.files; inp.dispatchEvent(new Event('change',{bubbles:true}));
    return 1;})()`);
  await sleep(400);
  ok('G2 文件读进框（不自动入池）', (await ev(`document.querySelector('#dkBubCssIn').value`)) === '.msg-bubble{border:1px dashed #c00}');
  ok('G3 反向：没点「存一套」时方案池没多', (await ev(`XZ.decoOf(XZ.contactId()).bub.pool.length`)) === 0);

  console.log('\n=== H. 320 宽不越界 ===');
  await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 3, mobile: true });
  await sleep(400);
  await ev(`XZ.closeSheet&&XZ.closeSheet()`); await sleep(200);
  await ev(`XZ.openBeautySettings('font')`); await sleep(500);
  const fit = await ev(`(function(){var w=document.documentElement.clientWidth;
    var a=document.querySelector('#lkFontUp').getBoundingClientRect();
    var b=document.querySelector('#lkFontCssUp').getBoundingClientRect();
    var r=document.querySelector('.lk-range[data-rk="fs"] input').getBoundingClientRect();
    return {w:w, aR:Math.round(a.right), bR:Math.round(b.right), rR:Math.round(r.right), aTop:Math.round(a.top),
      sw:document.documentElement.scrollWidth};})()`);
  ok('H1 两枚上传钮不越右缘（独立字体页里真的摆在屏内）', fit && fit.aR <= fit.w && fit.bR <= fit.w && fit.aTop >= 0, fit);
  ok('H3 页面不横滚', fit && fit.sw <= fit.w, fit);
  await ev(`XZ.closeSheet&&XZ.closeSheet()`); await sleep(140);
  await ev(`XZ.openBeautySettings('bub')`); await sleep(400);
  const fitBub = await ev(`(function(){var w=document.documentElement.clientWidth;
    var r=document.querySelector('.lk-range[data-rk="fs"] input').getBoundingClientRect();
    return {w:w, rR:Math.round(r.right), sw:document.documentElement.scrollWidth};})()`);
  ok('H2 字号滑杆不越右缘', fitBub && fitBub.rR <= fitBub.w, fitBub);

  console.log('\n=== J. 「应用气泡后字变大」：方案 CSS 写死 font-size 也不再改字号 ===');
  await ev(`XZ.closeSheet&&XZ.closeSheet()`); await sleep(220);
  await ev(`XZ.go('home')`); await sleep(700);
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 3, mobile: true });
  await sleep(300);
  const chatFont = () => ev(`(function(){var b=document.querySelector('#chatList .msg-bubble:not(.dots):not(.pic):not(.stk)');return b?getComputedStyle(b).fontSize:null})()`);
  /* 只看样子的方案（与面板里的示例同形）→ 字号不动 */
  await ev(`(function(){var cid=XZ.contactId();
    return XZ.decoBubAdd(cid,'量具·只染颜色','.msg-bubble{border-radius:18px;border:1px solid #d9c8b4}\\n.msg.msg-out .msg-bubble{background:#f7e9d8}')})()`);
  await sleep(260);
  await ev(`(function(){var cid=XZ.contactId();XZ.decoUse(cid,'bub',0);XZ.bubCssApply(cid);return 1})()`); await sleep(320);
  ok('J1 只有颜色的气泡方案 → 字号不动（15px）', (await chatFont()) === '15px', await chatFont());
  /* 方案里写死 font-size（用户从别处抄来的样式常见）→ 仍只认滑杆 */
  await ev(`(function(){var cid=XZ.contactId();
    return XZ.decoBubAdd(cid,'量具·写死字号','.msg-bubble{font-size:18px}')})()`);
  await sleep(260);
  await ev(`(function(){var cid=XZ.contactId();XZ.decoUse(cid,'bub',0);XZ.bubCssApply(cid);return 1})()`); await sleep(320);
  ok('J2 方案 CSS 写死 font-size:18px → 聊天页仍 15px（v312 守护）', (await chatFont()) === '15px', await chatFont());
  /* 滑杆才是真源：拖动仍然落得下去 */
  await ev(`XZ.openBeautySettings('bub')`); await sleep(420);
  await setRange('fs', 20); await sleep(220);
  ok('J3 守护之后滑杆照常生效（20px）', (await chatFont()) === '20px', await chatFont());
  await setRange('fs', 15); await sleep(200);
  /* 特殊气泡不能被压平：字卡 17px / 大字卡 32px / 占卜 16px。
     量之前先把方案摘掉——方案 CSS 只染 .cx .msg-bubble，不摘会连合成样张一起染。 */
  await ev(`(function(){var cid=XZ.contactId();XZ.decoUse(cid,'bub',-1);XZ.bubCssApply(cid);return 1})()`); await sleep(260);
  const special = await ev(`(function(){var box=document.createElement('div');box.className='cx';box.style.position='absolute';box.style.left='-9999px';
    box.innerHTML='<div class="msg"><div class="mwrap"><div class="msg-bubble stk">字卡</div>'+
      '<div class="msg-bubble stk thing">😀</div><div class="msg-bubble divine"><b>签</b></div></div></div>';
    document.body.appendChild(box);
    var out=[].map.call(box.querySelectorAll('.msg-bubble'),function(e){return getComputedStyle(e).fontSize});
    out.push(getComputedStyle(box.querySelector('.divine b')).fontSize);
    box.remove();return out})()`);
  ok('J4 字卡/大字卡 17·32px、占卜正文 16px 都还在（不被压成 15px）',
    !!special && special[0] === '17px' && special[1] === '32px' && special[3] === '16px', special);
  /* 装扮页小样与迷你预览不能被守护规则撑大 */
  const small = await ev(`(function(){var box=document.createElement('div');box.className='cx dk-wxsw-cx';
    box.style.cssText='position:absolute;left:-9999px;--chat-f:10px;--chat-text-adj:6px';
    box.innerHTML='<span class="msg-bubble">雪</span>';document.body.appendChild(box);
    var a=getComputedStyle(box.querySelector('.msg-bubble')).fontSize;box.remove();
    var pv=document.createElement('div');pv.className='lk-pv is-mini';pv.style.position='absolute';pv.style.left='-9999px';
    pv.innerHTML='<div class="msg-bubble">x</div>';document.body.appendChild(pv);
    var b=getComputedStyle(pv.querySelector('.msg-bubble')).fontSize;pv.remove();
    return {chip:a, mini:b}})()`);
  ok('J5 装扮页小样仍是 10px（不吃字号微调）', small && small.chip === '10px', small);
  ok('J6 迷你预览仍是 15×.78≈11.7px（换成 px 比）',
    !!small && Math.abs(parseFloat(small.mini) - 15 * 0.78) < 0.2, small);

  const errs = await ev(`window.__errs||[]`);
  ok('I 零异常', !errs || errs.length === 0, errs && errs.slice(0, 4));

  ws.close(); chrome.kill(); srv.close();
  console.log('\n' + pass + ' 过 / ' + fail + ' 红');
  setTimeout(() => process.exit(fail ? 1 : 0), 240);
})().catch(e => { console.error('SMOKE ERROR', e); process.exit(1) });
