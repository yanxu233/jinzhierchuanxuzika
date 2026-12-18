/* 聊天美化 v2 量具（2026-11-21，照 mochi 补齐）：
   取色器 + 对比度兜底 / 五条滑杆 / 时间戳七档 / 头像形状 / 栏位与发送键 /
   按人覆盖 / 方案保存·预览·还原·应用·改名·删除·导出导入·自动备份 / 刷新持久。
   node tools/_smoke_beauty_ext.cjs  */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..'), OUT = __dirname;
const PORT = 8792;
const URL = 'http://127.0.0.1:' + PORT + '/index.html';
const PROFILE = path.join(require('os').tmpdir(), 'xz-beauty-ext-' + Date.now());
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
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.error) throw new Error(JSON.stringify(r.error)); if (r.result && r.result.exceptionDetails) throw new Error('EVAL ERR ' + JSON.stringify(r.result.exceptionDetails)); return r.result && r.result.result ? r.result.result.value : undefined };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 1000, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url: URL + '#/home' }); await sleep(900);
  /* 2026-12-04：开局原来还会 `localStorage.removeItem('xuzika-v1')` 再 reload。
     那等于**背着应用**把主档删掉、却留着 xuzika-v1-meta 与 IDB 正本——真实刷新不会出现这种
     残缺状态，而归档那套「空镜像 → 认领 IDB」正好会整份认领、把内存里没落盘的改动洗掉，
     F「刷新持久」因此恒红（与本轮之前记的既有红同一条）。profile 本来就是新的，不必清档；
     只留 SW 反注册（防旧壳缓存）。想从干净的装扮档起跑，在 F 前面用 API 清 look 就行。 */
  await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister()}catch(e){}return 1})()`);
  await sleep(1400);
  for (let i = 0; i < 50; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`)) break; await sleep(100) }
  await ev(`if(XZ.splash&&XZ.splash.hide)XZ.splash.hide()`); await sleep(300);
  await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();return 1})()`);

  const getVar = k => ev(`getComputedStyle(document.documentElement).getPropertyValue('${k}').trim()`);
  const setRange = async (rk, v) => ev(`(function(){var i=document.querySelector('.lk-range[data-rk="${rk}"] input');i.value='${v}';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
  const setColor = async (ck, v) => ev(`(function(){var i=document.querySelector('.lk-pick[data-ck="${ck}"] input');i.value='${v}';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
  const clickSeg = async (sk, v) => ev(`(function(){document.querySelector('.lk-seg[data-sk="${sk}"] button[data-v="${v}"]').click();return 1})()`);

  console.log('\n=== A. 颜色与对比度 ===');
  await ev(`XZ.openBeautySettings()`); await sleep(350);
  /* 先切到「改全部」，后面按人那节再切回这一位 */
  await ev(`(function(){document.querySelector('#lkScope button[data-scope="all"]').click();return 1})()`); await sleep(350);
  await setColor('taBg', '#123456'); await setColor('taInk', '#ffffff');
  ok('自选底色落到 --msg-in-bg', (await getVar('--msg-in-bg')) === '#123456', await getVar('--msg-in-bg'));
  ok('自选字色落到 --msg-in-ink（对比够，不纠正）', (await getVar('--msg-in-ink')) === '#ffffff', await getVar('--msg-in-ink'));
  await setColor('taInk', '#123457');
  ok('对比度 <2.2 时自动把字色压到黑/白', (await ev(`XZ.lookGuard`)) === 'ta' && (await getVar('--msg-in-ink')) === '#ffffff',
    { guard: await ev(`XZ.lookGuard`), ink: await getVar('--msg-in-ink') });
  /* 点色板＝预设接管，自选色让位 */
  await ev(`(function(){var box=document.querySelector('.lk-sw[data-lk="ta"]');box.querySelectorAll('button')[2].click();return 1})()`); await sleep(150);
  const custAfter = await ev(`JSON.stringify(XZ.lookOf(XZ.contactId()).cust || {})`);
  ok('点色板后自选色让位（cust 清空）', /"taBg":null/.test(custAfter), custAfter);

  console.log('\n=== B. 五条滑杆 ===');
  await setRange('fs', 21); ok('字号 → --chat-f', (await getVar('--chat-f')) === '21px', await getVar('--chat-f'));
  await setRange('pad', 20); ok('内距 → --chat-bubble-pad（上下×0.78）', (await getVar('--chat-bubble-pad')) === '16px 20px', await getVar('--chat-bubble-pad'));
  await setRange('radius', 30); ok('圆角 → --chat-bubble-radius', (await getVar('--chat-bubble-radius')) === '30px', await getVar('--chat-bubble-radius'));
  await setRange('opacity', 55); ok('透明度 → --bub-op', (await getVar('--bub-op')) === '55%', await getVar('--bub-op'));
  await setRange('textAdj', 3); ok('全局字号微调 → --chat-text-adj', (await getVar('--chat-text-adj')) === '3px', await getVar('--chat-text-adj'));
  const rv = await ev(`document.querySelector('.lk-range[data-rk="fs"] .lk-rv').textContent`);
  ok('滑杆右侧读数跟着变', rv === '21px', rv);
  await ev(`(function(){document.querySelector('.lk-range[data-rk="fs"] .lk-rr').click();return 1})()`); await sleep(100);
  ok('「随」把字号清回随主题', (await ev(`document.documentElement.style.getPropertyValue('--chat-f')`)) === '', await getVar('--chat-f'));

  console.log('\n=== C. 时间戳七档 / 头像 / 页 ===');
  for (const t of ['under', 'under-av', 'pill', 'float', 'center', 'divider', 'hidden']) {
    await clickSeg('tstyle', t);
    const now = await ev(`document.documentElement.getAttribute('data-tstyle')`);
    ok('时间样式 → ' + t, now === t, now);
  }
  await clickSeg('tstyle', 'pill');
  await setColor('tink', '#445566');
  ok('时间颜色 → --mt-ink', (await getVar('--mt-ink')) === '#445566', await getVar('--mt-ink'));
  await setRange('tdx', -20);
  ok('左右微调 → --mt-dx', (await getVar('--mt-dx')) === '-20px', await getVar('--mt-dx'));
  await clickSeg('avShape', 'square');
  ok('头像方形 → data-avshape', (await ev(`document.documentElement.getAttribute('data-avshape')`)) === 'square', null);
  await ev(`(function(){document.querySelector('#lkTabs button[data-t="page"]').click();return 1})()`); await sleep(120);
  await setRange('chrome.head', 40);
  ok('顶栏不透明度 → --chrome-head-op', (await getVar('--chrome-head-op')) === '40%', await getVar('--chrome-head-op'));
  await setRange('chrome.input', 30);
  ok('输入栏不透明度 → --chrome-input-op', (await getVar('--chrome-input-op')) === '30%', await getVar('--chrome-input-op'));
  await setColor('sendBg', '#335577');
  ok('发送键底色 → --send-bg', (await getVar('--send-bg')) === '#335577', await getVar('--send-bg'));
  await clickSeg('sendHide', 'hide');
  ok('隐藏发送键 → data-send-hide', (await ev(`document.documentElement.getAttribute('data-send-hide')`)) === '1', null);
  await clickSeg('phHide', 'hide');
  ok('隐藏占位文字 → data-ph-hide', (await ev(`document.documentElement.getAttribute('data-ph-hide')`)) === '1', null);

  console.log('\n=== D. 按联系人覆盖 ===');
  await ev(`(function(){document.querySelector('#lkTabs button[data-t="bub"]').click();return 1})()`); await sleep(100);
  await ev(`(function(){document.querySelector('#lkScope button[data-scope="one"]').click();return 1})()`); await sleep(350);
  await setColor('meBg', '#ffeedd');
  const cid = await ev(`XZ.contactId()`);
  const by = await ev(`JSON.stringify((XZ.data.settings.lookByCid||{})[XZ.contactId()]||{})`);
  ok('「只改这一位」写进 lookByCid', /"meBg":"#ffeedd"/.test(by), by);
  const other = await ev(`JSON.stringify(XZ.lookOf('c1').cust || {})`);
  ok('别位不吃这位的覆盖（反向对照）', other.indexOf('#ffeedd') < 0, other);
  ok('这位的 lookOf 合到自选色', (await ev(`JSON.stringify(XZ.lookOf('${cid}').cust||{})`)).indexOf('#ffeedd') >= 0, null);
  /* 切人回来仍按这位走：清掉再看 */
  await ev(`delete XZ.data.settings.lookByCid['${cid}']; XZ.save(); XZ.applyLook();`);

  console.log('\n=== E. 方案：保存 / 预览 / 还原 / 应用 / 改名 / 删除 ===');
  await ev(`(function(){document.querySelector('#lkTabs button[data-t="sch"]').click();return 1})()`); await sleep(120);
  await ev(`(function(){document.querySelector('#lkSchName').value='雾蓝夜';document.querySelector('#lkSchSave').click();return 1})()`); await sleep(150);
  ok('方案进库', (await ev(`XZ.beautySchemes().length`)) === 1 && (await ev(`XZ.beautySchemes()[0].name`)) === '雾蓝夜', await ev(`JSON.stringify(XZ.beautySchemes())`));
  const snap = await ev(`JSON.stringify(XZ.beautySnapshot(XZ.contactId()))`);
  ok('快照含 ext 与 cust 两组', /"ext"/.test(snap) && /"cust"/.test(snap), snap.slice(0, 120));
  /* 预览：先改掉底色，再预览方案，颜色应回到方案里的值；还原后回到改掉的值 */
  const before = await getVar('--msg-in-bg');
  await ev(`(function(){document.querySelector('.lk-sch [data-sch="prev"]').click();return 1})()`); await sleep(150);
  ok('预览后浮动条出现', !(await ev(`document.querySelector('#lkPrevBar').hidden`)), null);
  await ev(`(function(){document.querySelector('#lkPrevBar [data-pb="back"]').click();return 1})()`); await sleep(150);
  ok('还原后回到预览前', (await getVar('--msg-in-bg')) === before, { now: await getVar('--msg-in-bg'), before });
  await ev(`(function(){document.querySelector('.lk-sch [data-sch="use"]').click();return 1})()`); await sleep(150);
  ok('应用方案＝留下（浮动条收起）', await ev(`document.querySelector('#lkPrevBar').hidden`), null);
  /* 改名 */
  await ev(`(function(){document.querySelector('.lk-sch [data-sch="ren"]').click();return 1})()`); await sleep(120);
  await ev(`(function(){var i=document.querySelector('.lk-sch-rn');i.value='雾蓝夜 2';i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return 1})()`); await sleep(150);
  ok('改名落库', (await ev(`XZ.beautySchemes()[0].name`)) === '雾蓝夜 2', await ev(`XZ.beautySchemes()[0].name`));
  /* 导出 / 导入（文本路径） */
  const exported = await ev(`(function(){var s=XZ.beautySchemes()[0];return JSON.stringify({__kind__:'xz-chat-beauty',v:1,name:s.name,data:s.data})})()`);
  await ev(`XZ.beautySchemes().length = 0; XZ.save();`);
  await ev(`(function(){document.querySelector('#lkImpIn').value=${JSON.stringify(exported)};document.querySelector('#lkImpGo').click();return 1})()`); await sleep(200);
  ok('导入后：自动备份 + 应用到外观', (await ev(`XZ.beautySchemes().some(function(s){return s.name.indexOf('导入前备份')===0})`)) === true, await ev(`JSON.stringify(XZ.beautySchemes().map(function(s){return s.name}))`));
  ok('脏 JSON 被拒（反向对照）', await (async () => {
    const n0 = await ev(`XZ.beautySchemes().length`);
    await ev(`(function(){document.querySelector('#lkImpIn').value='{oops';document.querySelector('#lkImpGo').click();return 1})()`); await sleep(120);
    return (await ev(`XZ.beautySchemes().length`)) === n0;
  })(), null);
  /* 删除 */
  await ev(`XZ.beautySchemes().splice(0, XZ.beautySchemes().length); XZ.save(); XZ.closeSheet(); XZ.openBeautySettings();`); await sleep(300);
  await ev(`(function(){document.querySelector('#lkTabs button[data-t="sch"]').click();return 1})()`); await sleep(100);
  await ev(`(function(){document.querySelector('#lkSchName').value='甲';document.querySelector('#lkSchSave').click();return 1})()`); await sleep(120);
  const n1 = await ev(`XZ.beautySchemes().length`);
  await ev(`(function(){document.querySelector('.lk-sch [data-sch="del"]').click();return 1})()`); await sleep(200);
  await ev(`(function(){var b=document.querySelector('.confirm [data-r="1"]');if(b)b.click();return 1})()`);
  await sleep(200);
  ok('删除方案（先确认再删）', (await ev(`XZ.beautySchemes().length`)) < n1, { n1, now: await ev(`XZ.beautySchemes().length`) });

  console.log('\n=== F. 刷新持久 ===');
  await ev(`delete (XZ.data.settings.lookByCid||{})[XZ.contactId()]; XZ.data.settings.look.ext = {fs:19,tstyle:'pill',avShape:'square'}; XZ.save(); XZ.flush();`);
  /* 读回主档（真刷新走的就是这一份）：这里守「写下去的是这份、读回来还是这份」。 */
  await ev(`XZ.load(); XZ.applyLook();`);
  ok('ext 刷新后还在', (await ev(`JSON.stringify(XZ.lookOf(XZ.contactId()).ext)`)).indexOf('"fs":19') >= 0, await ev(`JSON.stringify(XZ.lookOf(XZ.contactId()).ext)`));
  ok('时间样式跟着回来', (await ev(`document.documentElement.getAttribute('data-tstyle')`)) === 'pill', null);
  ok('头像形状跟着回来', (await ev(`document.documentElement.getAttribute('data-avshape')`)) === 'square', null);

  console.log('\n=== G. 默认档不变（反向对照） ===');
  await ev(`(function(){XZ.data.settings.look={};delete XZ.data.settings.lookByCid;XZ.save();XZ.applyLook();return 1})()`); await sleep(120);
  ok('清空后字号变量摘掉', (await ev(`document.documentElement.style.getPropertyValue('--chat-f')`)) === '', await getVar('--chat-f'));
  ok('清空后时间样式回默认 under', (await ev(`document.documentElement.getAttribute('data-tstyle')`)) === 'under', null);
  ok('清空后头像回圆形', (await ev(`document.documentElement.getAttribute('data-avshape')`)) === 'circle', null);

  console.log('\n=== H. 壁纸图库（点选 / 删除 / 铺满） ===');
  await ev(`(function(){
    var svg='data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="#ccd"/></svg>');
    return Promise.all([XZ.idbSet('bgtest-a',svg),XZ.idbSet('bgtest-b',svg)]);
  })()`);
  await ev(`XZ.lookSet(XZ.contactId(),'all','bg',{gallery:['bgtest-a','bgtest-b'],active:0,fit:'cover',posX:40,posY:60,size:100}); XZ.applyLook();`);
  await ev(`XZ.closeSheet(); XZ.openBeautySettings()`); await sleep(300);
  await ev(`(function(){document.querySelector('#lkTabs button[data-t="bg"]').click();return 1})()`); await sleep(250);
  ok('图库格子按数组画出来', (await ev(`document.querySelectorAll('#lkGal .lk-gal-i').length`)) === 2, await ev(`document.querySelectorAll('#lkGal .lk-gal-i').length`));
  await ev(`(function(){document.querySelectorAll('#lkGal .lk-gal-i')[1].click();return 1})()`); await sleep(200);
  ok('点第二张＝active 指过去', (await ev(`XZ.lookOf(XZ.contactId()).bg.active`)) === 1, await ev(`XZ.lookOf(XZ.contactId()).bg.active`));
  await sleep(400);
  ok('壁纸挂到 --cx-img 且 data-cx=user', (await ev(`document.documentElement.getAttribute('data-cx')`)) === 'user' && /(data:image|blob:)/.test(String(await ev(`getComputedStyle(document.documentElement).getPropertyValue('--cx-img')`))),
    { cx: await ev(`document.documentElement.getAttribute('data-cx')`) });
  await ev(`(function(){document.querySelectorAll('#lkGal .lk-gal-x')[0].click();return 1})()`); await sleep(200);
  ok('删掉第一张后只剩一张、active 收敛', (await ev(`XZ.lookOf(XZ.contactId()).bg.gallery.length`)) === 1 && (await ev(`XZ.lookOf(XZ.contactId()).bg.active`)) === 0,
    await ev(`JSON.stringify(XZ.lookOf(XZ.contactId()).bg)`));
  await ev(`(function(){document.querySelector('.lk-seg[data-sk="fit"] button[data-v="contain"]').click();return 1})()`); await sleep(150);
  ok('铺满方式 → data-cx-fit', (await ev(`document.documentElement.getAttribute('data-cx-fit')`)) === 'contain', null);
  await setRange('posX', 70);
  ok('水平位置 → --cx-pos-x', (await getVar('--cx-pos-x')) === '70%', await getVar('--cx-pos-x'));
  /* 收尾：清掉测试壁纸与两张假图 */
  await ev(`(function(){try{XZ.idbDel('bgtest-a')}catch(e){};try{XZ.idbDel('bgtest-b')}catch(e){};XZ.data.settings.look.bg={};XZ.save();XZ.applyLook();return 1})()`);

  console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
  ws.close(); chrome.kill(); srv.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FAIL', e); try { srv.close() } catch (_) {} process.exit(1) });
