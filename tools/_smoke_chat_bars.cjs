/* ===========================================================
   _smoke_chat_bars.cjs — 聊天顶栏 / 底栏可美化（2026-12-02）
   用户：「美化设置里无法美化聊天的顶部栏和底部栏」。
   这一支守本轮三条：
     ① 「美化设置 → 页面」里两栏各有不透明度 + 底色 + 字色（顶栏含名字牌与浮钮，
        底栏含输入胶囊与功能栏）；
     ② 选色立刻落到 --chrome-head-bg/-ink、--chrome-input-bg/-ink，字与图标跟着走；
        留空时回落原样（名字牌 --solid、浮钮/底栏 --chrome-bg、字回主题墨色）；
     ③ 「黑色半透」材质这次也落到名字牌上（原来固定 --solid），深底上的字自动翻浅。
   跑法：node tools/_smoke_chat_bars.cjs   （自起 8850）
   =========================================================== */
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8850;
const URL = 'http://127.0.0.1:' + PORT + '/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-chat-bars-' + Date.now());
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mime = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
let pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); } }

console.log('\n=== 源码口径 ===');
const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
ok('「页面」里有顶栏底色 / 字色两行', /colorRow\('headBg',\s*'ext',\s*'顶栏底色'/.test(app) && /colorRow\('headInk',\s*'ext',\s*'顶栏字色'/.test(app));
ok('「页面」里有底栏底色 / 字色两行', /colorRow\('inputBg',\s*'ext',\s*'底栏底色'/.test(app) && /colorRow\('inputInk',\s*'ext',\s*'底栏字色'/.test(app));
ok('applyLook 写入 --chrome-head-bg / -ink', /--chrome-head-bg/.test(app) && /--chrome-head-ink/.test(app));
ok('applyLook 写入 --chrome-input-bg / -ink', /--chrome-input-bg/.test(app) && /--chrome-input-ink/.test(app));
ok('字色与底色都选上时走对比度闸', /guardInk\(hBg,\s*hInk\)/.test(app) && /guardInk\(iBg,\s*iInk\)/.test(app));
ok('CSS v275 在（追加制最新段）', /v275 · 聊天顶栏\/底栏可自选底色与字色/.test(css));
ok('名字牌默认仍吃 --solid（不回归透礼物图）', /--chrome-head-src:var\(--solid\)/.test(css));
ok('黑色半透档把名字牌也切深', /html\[data-chrome="dark"\]\{--chrome-head-src:rgba\(24,24,26,\.92\)\}/.test(css));
ok('底栏两枚胶囊吃 --chrome-input-bg', /\.cx \.composer-row,\s*\n\s*\.cx \.cx-nav\{\s*\n\s*background:color-mix\(in srgb,var\(--chrome-input-bg/.test(css));
ok('样张迷你页也吃同一套变量', /\.lk-pv-bar\{[\s\S]{0,200}--chrome-head-bg/.test(css) && /\.lk-pv-in\{[\s\S]{0,200}--chrome-input-bg/.test(css));

(async () => {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    fs.readFile(path.join(ROOT, p), (e, d) => {
      if (e) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(d);
    });
  });
  await new Promise(r => srv.listen(PORT, '127.0.0.1', r));
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', URL], { stdio: 'ignore' });
  let errs = [], ws;
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!dp) await sleep(150); }
    const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let page = null;
    for (let i = 0; i < 60 && !page; i++) { try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page' && /index\.html/.test(t.url)); } catch (e) {} if (!page) await sleep(250); }
    if (!page) throw new Error('no target page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error(JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) { errs.push(String(r.result.exceptionDetails.text)); throw new Error('EVAL ERR ' + JSON.stringify(r.result.exceptionDetails)); }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: URL + '#/home' }); await sleep(900);
    await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister()}catch(e){}localStorage.removeItem('xuzika-v1');location.reload();return 1})()`);
    await sleep(1500);
    for (let i = 0; i < 60; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`)) break; await sleep(100); }
    await ev(`if(XZ.splash&&XZ.splash.hide)XZ.splash.hide()`); await sleep(250);
    await ev(`(()=>{var b=document.getElementById('boot');if(b)b.remove();var x=document.querySelector('.hello-ok')||document.querySelector('.hello-x');if(x)x.click();var d=document.querySelector('.hello');if(d)d.remove();return 1})()`);
    await sleep(350);

    const getVar = k => ev(`getComputedStyle(document.documentElement).getPropertyValue('${k}').trim()`);
    const setColor = (ck, v) => ev(`(function(){var i=document.querySelector('.lk-pick[data-ck="${ck}"] input[type=color]');if(!i)return 0;i.value='${v}';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
    const setRange = (rk, v) => ev(`(function(){var i=document.querySelector('.lk-range[data-rk="${rk}"] input');if(!i)return 0;i.value='${v}';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
    const chatStyle = () => ev(`(()=>{function c(s){var e=document.querySelector(s);return e?getComputedStyle(e).color:null}
      function b(s){var e=document.querySelector(s);return e?getComputedStyle(e).backgroundColor:null}
      return {namecard:b('.cx-namecard'),name:c('.cx-namecard .cx-name'),wx:c('.cx-namecard .cx-wxchip'),fab:c('.cx-fab'),
        composer:b('.composer-row'),input:c('.composer-row textarea#cxInput'),cb:c('.composer-row .cb'),send:c('.composer-row .send'),
        nav:b('.cx-nav'),navBtn:c('.cx-nav button')}})()`);

    console.log('\n=== A. 「页面」里的两栏控件 ===');
    await ev(`XZ.openAppearance()`); await sleep(500);
    await ev(`document.querySelector('.sheet-tabs [data-tk="page"]').click()`); await sleep(600);
    const labels = await ev(`(()=>{var p=document.querySelector('.lk-pane[data-p="page"]');return [...p.querySelectorAll('.row')].map(function(r){var k=r.querySelector('.k');return k?k.textContent.trim():''})})()`);
    ok('顶栏不透明度 / 顶栏底色 / 顶栏字色', labels.some(t => t.indexOf('顶栏不透明度') === 0) && labels.some(t => t.indexOf('顶栏底色') === 0) && labels.some(t => t.indexOf('顶栏字色') === 0), labels.slice(0, 8));
    ok('底栏不透明度 / 底栏底色 / 底栏字色', labels.some(t => t.indexOf('底栏不透明度') === 0) && labels.some(t => t.indexOf('底栏底色') === 0) && labels.some(t => t.indexOf('底栏字色') === 0), labels.slice(0, 10));
    ok('四枚色格都在（headBg/headInk/inputBg/inputInk）', (await ev(`['headBg','headInk','inputBg','inputInk'].every(function(k){return !!document.querySelector('.lk-pick[data-ck="'+k+'"]')})`)) === true);

    console.log('\n=== A2. 边看边调「栏位」同一份账 ===');
    await ev(`XZ.closeSheet(); XZ.openLiveLook('chr')`); await sleep(550);
    const dockPicks = await ev(`[...document.querySelectorAll('.xz-live-dock input[type=color]')].map(function(i){return i.dataset.k})`);
    ok('抽屉里有同样四格', ['headBg', 'headInk', 'inputBg', 'inputInk'].every(k => dockPicks.indexOf(k) >= 0), dockPicks);
    await ev(`(function(){var i=document.querySelector('.xz-live-dock input[type=color][data-k="headBg"]');i.value='#123321';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
    await sleep(200);
    ok('抽屉选色落到 --chrome-head-bg', (await getVar('--chrome-head-bg')) === '#123321', await getVar('--chrome-head-bg'));
    await ev(`XZ.closeLiveLook()`); await sleep(250);

    console.log('\n=== B. 选色立刻生效（美化页 → 真聊天） ===');
    await ev(`XZ.openAppearance()`); await sleep(450);
    await ev(`document.querySelector('.sheet-tabs [data-tk="page"]').click()`); await sleep(550);
    await setColor('headBg', '#203040'); await setColor('headInk', '#f0e0c0');
    await setColor('inputBg', '#402030'); await setColor('inputInk', '#ffe0e0');
    await sleep(250);
    ok('四个变量都落上', (await getVar('--chrome-head-bg')) === '#203040' && (await getVar('--chrome-head-ink')) === '#f0e0c0' && (await getVar('--chrome-input-bg')) === '#402030' && (await getVar('--chrome-input-ink')) === '#ffe0e0',
      { hb: await getVar('--chrome-head-bg'), hi: await getVar('--chrome-head-ink'), ib: await getVar('--chrome-input-bg'), ii: await getVar('--chrome-input-ink') });
    await ev(`XZ.closeSheet()`); await sleep(250); await ev(`XZ.go('chuanxun')`); await sleep(800);
    const S1 = await chatStyle();
    ok('名字牌底色＝顶栏底色', /0\.12549|32,\s*48,\s*64/.test(String(S1.namecard)), S1.namecard);
    ok('名字牌字色＝顶栏字色', S1.name === 'rgb(240, 224, 192)', S1.name);
    ok('天气与两枚浮钮同色', S1.wx === 'rgb(240, 224, 192)' && S1.fab === 'rgb(240, 224, 192)', { wx: S1.wx, fab: S1.fab });
    ok('输入胶囊与功能栏底色＝底栏底色', /0\.25098|64,\s*32,\s*48/.test(String(S1.composer)) && /0\.25098|64,\s*32,\s*48/.test(String(S1.nav)), { composer: S1.composer, nav: S1.nav });
    ok('输入文字 / 一排图标 / 发送键＝底栏字色', S1.input === 'rgb(255, 224, 224)' && S1.cb === 'rgb(255, 224, 224)' && S1.send === 'rgb(255, 224, 224)' && S1.navBtn === 'rgb(255, 224, 224)',
      { input: S1.input, cb: S1.cb, send: S1.send, navBtn: S1.navBtn });
    ok('选色之后不透明度滑杆仍能压（40%）', await (async () => {
      await ev(`XZ.openAppearance()`); await sleep(400);
      await ev(`document.querySelector('.sheet-tabs [data-tk="page"]').click()`); await sleep(500);
      await setRange('chrome.head', 40); await sleep(200);
      await ev(`XZ.closeSheet()`); await sleep(200); await ev(`XZ.go('chuanxun')`); await sleep(600);
      const bg = await ev(`getComputedStyle(document.querySelector('.cx-namecard')).backgroundColor`);
      return /\/ 0\.4\)/.test(String(bg));
    })());

    console.log('\n=== C. ↺ 逐格还原 ===');
    await ev(`XZ.openAppearance()`); await sleep(400);
    await ev(`document.querySelector('.sheet-tabs [data-tk="page"]').click()`); await sleep(500);
    await ev(`(function(){var b=document.querySelector('.lk-pick[data-ck="headInk"] .lk-rr');b&&b.click();return 1})()`);
    await sleep(250);
    ok('清字色后变量摘掉、底色留着', (await getVar('--chrome-head-ink')) === '' && (await getVar('--chrome-head-bg')) === '#203040');
    await ev(`XZ.closeSheet()`); await sleep(200); await ev(`XZ.go('chuanxun')`); await sleep(600);
    const S2 = await chatStyle();
    ok('名字回主题墨色（--text-2）', S2.name === 'rgb(85, 85, 85)', S2.name);
    ok('底栏字色仍是选的那一支', S2.input === 'rgb(255, 224, 224)', S2.input);

    console.log('\n=== D. 全清回原样 / 黑色半透落到名字牌 ===');
    await ev(`(()=>{var E=XZ.data.settings.look.ext||{};['headBg','headInk','inputBg','inputInk'].forEach(function(k){delete E[k]});if(E.chrome){delete E.chrome.head;delete E.chrome.input}XZ.save();XZ.applyLook();XZ.chromeMatSet('glass');return 1})()`);
    await sleep(300);
    const S3 = await chatStyle();
    ok('名字牌回到实底白（--solid）', /rgb\(255, 255, 255\)|color\(srgb 1 1 1\)/.test(String(S3.namecard)), S3.namecard);
    ok('底栏回到 --chrome-bg（半透纸）', /0\.658|0\.66/.test(String(S3.composer)), S3.composer);
    ok('名字回 --text-2、底栏图标回 --text', S3.name === 'rgb(85, 85, 85)' && S3.cb === 'rgb(42, 42, 42)', { name: S3.name, cb: S3.cb });
    await ev(`XZ.chromeMatSet('dark')`); await sleep(350);
    const S4 = await chatStyle();
    ok('黑色半透：名字牌也变深（原来只变浮钮）', /0\.094117|24,\s*24,\s*26/.test(String(S4.namecard)), S4.namecard);
    ok('黑色半透：名字与天气翻浅色', S4.name === 'rgb(244, 244, 244)' && /244/.test(String(S4.wx)), { name: S4.name, wx: S4.wx });
    ok('黑色半透：底栏字与图标翻浅色', S4.input === 'rgb(244, 244, 244)' && S4.cb === 'rgb(244, 244, 244)' && S4.navBtn === 'rgb(244, 244, 244)', { input: S4.input, cb: S4.cb, navBtn: S4.navBtn });
    await ev(`XZ.chromeMatSet('glass')`); await sleep(250);

    console.log('\n=== E. 对比度闸 + 按人覆盖 ===');
    await ev(`(()=>{var E=XZ.data.settings.look.ext||{};E.headBg='#888888';E.headInk='#888888';E.inputBg='#333333';E.inputInk='#333333';XZ.save();XZ.applyLook();return 1})()`);
    await sleep(250);
    ok('同色字底被压到读得清的一档', (await getVar('--chrome-head-ink')) === '#111111' && (await getVar('--chrome-input-ink')) === '#ffffff',
      { hi: await getVar('--chrome-head-ink'), ii: await getVar('--chrome-input-ink') });
    await ev(`(()=>{var E=XZ.data.settings.look.ext||{};['headBg','headInk','inputBg','inputInk'].forEach(function(k){delete E[k]});XZ.save();XZ.applyLook();return 1})()`);
    await ev(`XZ.lookSet(XZ.contactId(),'one','ext',{headBg:'#112233'})`); await ev(`XZ.applyLook(XZ.contactId())`);
    ok('「只改这一位」只写这位的覆盖', (await ev(`(XZ.data.settings.lookByCid[XZ.contactId()]||{}).ext.headBg`)) === '#112233');
    ok('全局默认没被这位改掉', (await ev(`((XZ.data.settings.look.ext||{}).headBg)||''`)) === '');
    await ev(`(function(){delete XZ.data.settings.lookByCid[XZ.contactId()];XZ.save();XZ.applyLook();return 1})()`);

    ok('零异常', errs.length === 0, errs);
  } catch (e) {
    fail++; console.log('  FAIL 运行期异常 → ' + (e && e.message));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    chrome.kill(); srv.close();
  }
  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  process.exit(fail ? 1 : 0);
})();
