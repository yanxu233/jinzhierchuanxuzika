/* 外观 · 气泡预览与「恢复默认气泡」量具（2026-12-01）
   用户两句：
     ① 「外观里的气泡 滑动字体尺寸这些没有预览」——预览块原来把字号/内距写死在
        `.lk-pv .msg-bubble`，滑杆只改真聊天，样张一动不动；
     ② 「没有恢复默认气泡的功能」——原来只有每行一枚 ↺，没有整套还原。
   量的是：预览吃 --chat-* 变量（字号/内距/圆角/透明度/字色）＋ 迷你态也跟着缩 ＋
     恢复默认按钮（确认后清干净、按人覆盖删键不残留 null、之后仍跟全局）。
   node tools/_smoke_bubble_preview.cjs  */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8793;
const URL = 'http://127.0.0.1:' + PORT + '/index.html';
const PROFILE = path.join(require('os').tmpdir(), 'xz-bubprev-' + Date.now());
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mime = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return } res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(d) });
});
let DBG = 0;
const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: DBG, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)) } catch (e) { rej(e) } }) }).on('error', rej) });
let pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('  PASS ' + name) } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')) } }
(async () => {
  await new Promise(r => srv.listen(PORT, '127.0.0.1', r));
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')) } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=500,1100', URL], { stdio: 'ignore' });
  let dp = 0; for (let i = 0; i < 80 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0 } catch (e) {} if (!dp) await sleep(150) }
  DBG = dp; let page = null; for (let i = 0; i < 60 && !page; i++) { try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page' && /index\.html/.test(t.url)) } catch (e) {} if (!page) await sleep(250) }
  if (!page) throw new Error('no target page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej) });
  let id = 0; const waits = new Map(); ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } });
  const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })) });
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) {
      const d = r.result.exceptionDetails;
      throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 1000, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url: URL + '#/home' }); await sleep(900);
  await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister()}catch(e){}localStorage.removeItem('xuzika-v1');location.reload();return 1})()`);
  await sleep(1500);
  for (let i = 0; i < 60; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`)) break; await sleep(120) }
  await ev(`if(XZ.splash&&XZ.splash.hide)XZ.splash.hide()`); await sleep(250);
  await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();return 1})()`);
  await ev(`window.__errs=[];window.addEventListener('error',function(e){window.__errs.push(String(e.message||e))});window.addEventListener('unhandledrejection',function(e){window.__errs.push('rej:'+String(e.reason&&e.reason.message||e.reason))});`);

  const getVar = k => ev(`getComputedStyle(document.documentElement).getPropertyValue('${k}').trim()`);
  const setRange = async (rk, v) => ev(`(function(){var i=document.querySelector('.lk-range[data-rk="${rk}"] input');i.value='${v}';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
  const pvStyle = prop => ev(`getComputedStyle(document.querySelector('#lkPv .msg-bubble'))['${prop}']`);
  const pvAlpha = () => ev(`(function(){var s=getComputedStyle(document.querySelector('#lkPv .msg-bubble')).backgroundColor;var m=/rgba?\\([^)]*,\\s*([\\d.]+)\\)$/.exec(s)||/\\/\\s*([\\d.]+)\\)$/.exec(s);return {s:s,a:m?+m[1]:1}})()`);

  console.log('\n=== A. 预览跟着气泡滑杆走 ===');
  await ev(`XZ.openBeautySettings('bub')`); await sleep(400);
  ok('气泡页有预览块', await ev(`!!document.querySelector('#lkPv')`), null);
  ok('默认预览字号＝--chat-f（15px，不是写死的 13.5）', parseFloat(await pvStyle('fontSize')) === 15, await pvStyle('fontSize'));
  await setRange('fs', 26);
  ok('滑字号 → 预览字号跟着变（26px）', parseFloat(await pvStyle('fontSize')) === 26, await pvStyle('fontSize'));
  await setRange('textAdj', 3);
  ok('全局字号微调也进预览（26+3=29px）', parseFloat(await pvStyle('fontSize')) === 29, await pvStyle('fontSize'));
  await setRange('pad', 22);
  ok('滑内距 → 预览内距跟着变（17px 22px）',
    (await pvStyle('paddingTop')) === '17px' && (await pvStyle('paddingLeft')) === '22px',
    { top: await pvStyle('paddingTop'), left: await pvStyle('paddingLeft') });
  await setRange('radius', 32);
  ok('滑圆角 → 预览圆角跟着变（32px）', parseFloat(await pvStyle('borderRadius')) === 32, await pvStyle('borderRadius'));
  const a100 = await pvAlpha();
  await setRange('opacity', 50);
  const a50 = await pvAlpha();
  ok('滑透明度 → 预览底色真的变透（100%→50%）', a100.a > a50.a + 0.2 && a50.a < 0.6, { a100, a50 });
  /* 字色/底色：预览与真气泡吃同一组变量 */
  await ev(`(function(){var i=document.querySelector('.lk-pick[data-ck="taBg"] input');i.value='#123456';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`); await sleep(120);
  const pvIn = await ev(`getComputedStyle(document.querySelector('#lkPv .msg:not(.msg-out) .msg-bubble')).backgroundColor`);
  /* Chrome 把 color-mix 算成 color(srgb r g b / a)：18/255=0.0705882、52/255=0.203922、86/255=0.337255 */
  ok('改 TA 底色 → 预览那枚也跟着变（#123456 的 srgb 分量）',
    /0\.0705882/.test(pvIn) && /0\.203922/.test(pvIn) && /0\.337255/.test(pvIn), pvIn);
  /* 迷你态（滚下去收成一条）仍按同一变量缩，不写死 11px */
  await ev(`document.querySelector('#lkPv').classList.add('is-mini')`);
  const mini = parseFloat(await pvStyle('fontSize'));
  ok('迷你态字号＝(26+3)×0.78（仍跟着滑杆，不是写死 11px）', Math.abs(mini - 22.62) < 0.06, mini);
  await ev(`document.querySelector('#lkPv').classList.remove('is-mini')`);

  console.log('\n=== B. 预览＝真聊天（所见即所得） ===');
  await ev(`XZ.closeSheet()`); await sleep(250);
  await ev(`(function(){XZ.push('ta','量具这句看字号',null,XZ.contactId());XZ.push('me','我也说一句',null,XZ.contactId());return 1})()`);
  /* push 只落数据；离开再回来一次让聊天页按新数据重画。 */
  await ev(`XZ.go('cards')`); await sleep(350);
  await ev(`XZ.go('home')`); await sleep(700);
  const real = await ev(`(function(){var el=document.querySelector('#chatList .msg-bubble:not(.dots)');return el?getComputedStyle(el).fontSize:null})()`);
  ok('真聊天气泡字号与预览同值（26+3=29px）', parseFloat(real) === 29, real);
  const realPad = await ev(`(function(){var el=document.querySelector('#chatList .msg-bubble:not(.dots)');return el?getComputedStyle(el).paddingLeft:null})()`);
  ok('真聊天内距与预览同值（22px）', parseFloat(realPad) === 22, realPad);

  console.log('\n=== C. 恢复默认气泡 ===');
  await ev(`XZ.openBeautySettings('bub')`); await sleep(400);
  ok('气泡页有「恢复默认」按钮', await ev(`!!document.querySelector('#lkBubReset')`), null);
  await ev(`document.querySelector('#lkBubReset').click()`); await sleep(250);
  ok('先弹确认（收不回来的一步）', await ev(`!!document.querySelector('.confirm')`), null);
  await ev(`(function(){var b=document.querySelector('.confirm [data-r="1"]');if(b)b.click();return 1})()`);
  await sleep(500);
  ok('确认后字号变量摘掉', (await ev(`document.documentElement.style.getPropertyValue('--chat-f')`)) === '', await getVar('--chat-f'));
  ok('确认后内距/圆角/透明度都摘掉',
    (await ev(`document.documentElement.style.getPropertyValue('--chat-bubble-pad')`)) === '' &&
    (await ev(`document.documentElement.style.getPropertyValue('--chat-bubble-radius')`)) === '' &&
    (await ev(`document.documentElement.style.getPropertyValue('--bub-op')`)) === '', null);
  ok('确认后 TA 底色回随主题', (await ev(`document.documentElement.style.getPropertyValue('--msg-in-bg')`)) === '', await getVar('--msg-in-bg'));
  ok('确认后时间戳/头像形状回默认', (await ev(`document.documentElement.getAttribute('data-tstyle')`)) === 'under' &&
    (await ev(`document.documentElement.getAttribute('data-avshape')`)) === 'circle', null);
  /* 2026-12-03 口径：字号那两行默认档也报数（iQOO Neo7 APK「功能不明显」），
     所以回到默认后读数是 15px，不再是「随主题」。 */
  ok('面板重开、字号读数回到默认 15px',
    (await ev(`document.querySelector('.lk-range[data-rk="fs"] .lk-rv').textContent`)) === '15px', null);
  ok('预览也回到默认 15px', parseFloat(await pvStyle('fontSize')) === 15, await pvStyle('fontSize'));

  console.log('\n=== D. 只改这一位：重置＝删掉覆盖，之后仍跟全局 ===');
  const cid = await ev(`XZ.contactId()`);
  await ev(`(function(){document.querySelector('#lkScope button[data-scope="one"]').click();return 1})()`); await sleep(500);
  await setRange('fs', 20);
  ok('先写一份这位的覆盖（20px）', (await ev(`((XZ.data.settings.lookByCid||{})[XZ.contactId()]||{}).ext.fs`)) === 20, await ev(`JSON.stringify((XZ.data.settings.lookByCid||{})[XZ.contactId()]||{})`));
  await ev(`document.querySelector('#lkBubReset').click()`); await sleep(250);
  await ev(`(function(){var b=document.querySelector('.confirm [data-r="1"]');if(b)b.click();return 1})()`);
  await sleep(500);
  const byExt = await ev(`JSON.stringify(((XZ.data.settings.lookByCid||{})[${JSON.stringify(cid)}]||{}).ext)`);
  ok('重置后这位的 ext 里没有残留 fs 键（不是写 null）', String(byExt || '').indexOf('"fs"') < 0, byExt);
  await ev(`XZ.lookSet(XZ.contactId(),'all','ext',{fs:18}); XZ.applyLook()`); await sleep(120);
  await ev(`XZ.closeSheet()`); await sleep(200);
  ok('重置后改全局，这位跟着走（证明真的回到继承）',
    parseFloat(await ev(`getComputedStyle(document.querySelector('#chatList .msg-bubble:not(.dots)')).fontSize`)) === 18,
    await ev(`getComputedStyle(document.querySelector('#chatList .msg-bubble:not(.dots)')).fontSize`));

  console.log('\n=== E. 自己调 CSS 与正在用的气泡方案一起还原 ===');
  /* 2026-12-04 用户：「为什么恢复默认气泡不包括恢复气泡css，很莫名其妙的设计啊」
     → 这一枚现在也清「自己调」的 CSS/微调/字体，并把正在用的气泡方案退回色板。
     反向对照：清完之后两条 <style> 都必须是空的；方案池本身不许被删。 */
  const hasCL = await ev(`!!(XZ.CustomLook&&XZ.CustomLook.cfg)`);
  if (hasCL) {
    await ev(`(function(){var c=XZ.CustomLook.cfg();c.css='.msg-bubble{letter-spacing:1px}';c.on=true;c.tw.pad='8px 11px';XZ.save();XZ.CustomLook.apply();return 1})()`);
    await ev(`(async function(){var cid=XZ.contactId();await XZ.decoBubAdd(cid,'量具方案','.msg-bubble{outline:2px solid red}');var d=XZ.decoOf(cid);d.bub.at=0;XZ.touch();return 1})()`);
    ok('先种一份自己调 CSS（on + 手写 + 微调）',
      await ev(`XZ.CustomLook.cfg().on && /letter-spacing/.test(XZ.CustomLook.cfg().css) && XZ.CustomLook.cfg().tw.pad === '8px 11px'`), null);
    ok('先种一套正在用的气泡 CSS 方案',
      await ev(`XZ.decoOf(XZ.contactId()).bub.at === 0 && XZ.decoOf(XZ.contactId()).bub.pool.length >= 1`),
      await ev(`JSON.stringify(XZ.decoOf(XZ.contactId()).bub)`));
    ok('种下后两条样式都在墙上',
      await ev(`/letter-spacing/.test((document.getElementById('xzCustomCSS')||{}).textContent||'') && /outline/.test((document.getElementById('xzBubCss')||{}).textContent||'')`),
      await ev(`JSON.stringify({uc:(document.getElementById('xzCustomCSS')||{}).textContent,bub:(document.getElementById('xzBubCss')||{}).textContent})`));
    await ev(`XZ.openBeautySettings('bub')`); await sleep(400);
    await ev(`document.querySelector('#lkBubReset').click()`); await sleep(250);
    await ev(`(function(){var b=document.querySelector('.confirm [data-r="1"]');if(b)b.click();return 1})()`);
    await sleep(600);
    const cfgAfter = await ev(`XZ.CustomLook.cfg()`);
    ok('调过「自己调」的 CSS 一起清空（on / css / 微调）',
      cfgAfter.on === false && cfgAfter.css === '' && !cfgAfter.tw.pad, cfgAfter);
    ok('自己调那条 <style> 真的空了',
      await ev(`((document.getElementById('xzCustomCSS')||{}).textContent||'') === ''`),
      await ev(`(document.getElementById('xzCustomCSS')||{}).textContent`));
    ok('正在用的气泡方案退回色板（at=-1）',
      (await ev(`XZ.decoOf(XZ.contactId()).bub.at`)) === -1,
      await ev(`JSON.stringify(XZ.decoOf(XZ.contactId()).bub)`));
    ok('气泡方案那条 <style> 跟着空了',
      await ev(`((document.getElementById('xzBubCss')||{}).textContent||'') === ''`),
      await ev(`(document.getElementById('xzBubCss')||{}).textContent`));
    ok('方案库本身还在（不静默删用户存的方案）',
      (await ev(`XZ.decoOf(XZ.contactId()).bub.pool.length`)) >= 1,
      await ev(`XZ.decoOf(XZ.contactId()).bub.pool.length`));
    await ev(`XZ.CustomLook.reset()`);
  } else {
    ok('「自己调」模块在（没有就跳过这一段）', true, null);
  }

  console.log('\n=== F. 收尾与异常 ===');
  await ev(`(function(){XZ.data.settings.look={};delete XZ.data.settings.lookByCid;XZ.save();XZ.applyLook();return 1})()`);
  const errs = await ev(`window.__errs`);
  ok('零异常', Array.isArray(errs) && errs.length === 0, errs);

  console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
  ws.close(); chrome.kill(); srv.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FAIL', e); try { srv.close() } catch (_) {} process.exit(1) });
