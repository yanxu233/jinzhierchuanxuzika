/* ===========================================================
   _smoke_defect_fixes.cjs — 七处缺陷修复的量具（2026-11-30）
   node tools/_smoke_defect_fixes.cjs   （自己起 8825）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8825, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-defect-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c && !c.__err) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + x : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + x : '') + (c && c.__err ? '  ' + c.__err : '')); } };

(async () => {
  console.log('\n[0] 静态守：媒体缓存淘汰不再 revoke 正在用的地址');
  const mediaSrc = fs.readFileSync(path.join(ROOT, 'js', 'media.js'), 'utf8');
  const evict = mediaSrc.slice(mediaSrc.indexOf('urlCache.size >= URL_CACHE_MAX'), mediaSrc.indexOf('urlCache.set(key, u)'));
  ok('淘汰分支里没有 revokeObjectURL', evict.indexOf('revokeObjectURL') < 0);
  ok('页面卸载时统一收地址', mediaSrc.indexOf("addEventListener('pagehide'") > 0);

  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) { } if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) { } await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) return { __err: r.result.exceptionDetails.text }; return r.result && r.result.result ? r.result.result.value : undefined; };
    const until = async (expr, ms) => { for (let i = 0; i < Math.ceil(ms / 150); i++) { if ((await ev(expr)) === true) return true; await sleep(150); } return false; };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`)) break; await sleep(150); }
    await sleep(4200);
    await ev(`(function(){var h=document.querySelector('.hello');if(h)h.remove();return 1})()`);

    console.log('\n[1] 「只改这一位」时主题控件写全局、读得到');
    await ev(`(function(){XZ.data.settings.look.lookScope='one';XZ.save();XZ.openLiveLook('theme');return 1})()`);
    await until(`!!document.querySelector('#xzLiveDock .xzl-seg[data-k="accent"]')`, 3000);
    await ev(`(function(){document.querySelector('#xzLiveDock .xzl-seg[data-k="accent"] button[data-i="1"]').click();return 1})()`);
    ok('主色写进全局 look', await ev(`XZ.data.settings.look.accent === 1`));
    ok('lookOf(cid) 也读得到', await ev(`XZ.lookOf(XZ.contactId()).accent === 1`));
    await ev(`(function(){var e=document.querySelector('#xzLiveDock input[data-k="sat"]');e.value='150';e.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
    ok('饱和度同样写全局', await ev(`XZ.data.settings.look.sat === 150`));

    console.log('\n[2] 关抽屉时摘掉 resize 监听');
    await ev(`(function(){window.__rm=0;window.__origRm=window.removeEventListener;window.removeEventListener=function(){window.__rm++;return window.__origRm.apply(this,arguments)};return 1})()`);
    ok('抽屉记下了自己的 measure', await ev(`typeof XZ._liveLook._onResize === 'function'`));
    await ev(`XZ.closeLiveLook()`);
    ok('关掉时 removeEventListener 真被调', await ev(`window.__rm > 0`));
    await ev(`window.removeEventListener=window.__origRm;XZ.data.settings.look.lookScope='all';XZ.data.settings.look.accent=null;XZ.data.settings.look.sat=null;XZ.save();return 1`);

    console.log('\n[3] 挂断后 240ms 内立刻重拨不再被吞');
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov')`, 3000);
    await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"]');b.click();XZ.openCall();return 1})()`);
    await sleep(120);
    ok('新的一通已经开出', await ev(`!!document.querySelector('.call-ov')`));
    await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"]');if(b)b.click();return 1})()`);
    await sleep(400);

    console.log('\n[4] 通话背景的晚到 Promise 不再把旧图挂回');
    await ev(`(function(){
      window.__origMediaUrl=XZ.media.url;
      XZ.media.url=function(){return new Promise(function(r){setTimeout(function(){r('data:image/png;base64,STALE')},250)})};
      XZ.data.settings.look.callbg={key:'old-key'};XZ.save();XZ.applyCallPic();
      XZ.data.settings.look.callbg={key:''};XZ.save();XZ.applyCallPic();
      return 1})()`);
    await sleep(450);
    ok('旧图没被晚到的 Promise 挂回来', await ev(`!document.documentElement.style.getPropertyValue('--callbg-img')`));
    await ev(`XZ.media.url=window.__origMediaUrl;return 1`);

    console.log('\n[5] 只含通话背景的导入不再被当成功');
    ok('beautyClean 返回 null', await ev(`XZ.beautyClean({callbg:{key:'x'}}) === null`));
    ok('还有别的组时照旧保留', await ev(`!!XZ.beautyClean({callbg:{key:'x'},bg:{fit:'cover'}})`));

    console.log('\n[6] 切换页签后通话背景预览晚到不抛错');
    await ev(`window.__defErr=[];window.addEventListener('error',function(e){window.__defErr.push(String(e.message))})`);
    await ev(`(function(){XZ.data.settings.look.callbg={key:'preview-key'};XZ.save();XZ.openBeautySettings('page');return 1})()`);
    await sleep(80);
    await ev(`XZ.openBeautySettings('sch')`);
    await sleep(400);
    ok('没有 TypeError', await ev(`window.__defErr.filter(function(s){return /null|undefined/.test(s)}).length === 0`),
      JSON.stringify(await ev(`window.__defErr`)));
    await ev(`XZ.data.settings.look.callbg={key:''};XZ.save();XZ.closeSheet();return 1`);

    console.log('\n[7] 补货横幅点击不再调不存在的方法');
    const boxSrc = fs.readFileSync(path.join(ROOT, 'js', 'box.js'), 'utf8');
    ok('box.js 不再直接调 XZ.openChat', boxSrc.indexOf('XZ.openChat(') < 0);
    ok('改走 XZ.notify.openChat', boxSrc.indexOf('XZ.notify.openChat(c.id)') > 0);

    console.log('\n[8] 外观「页面」的边看边调入口落 chr 段');
    await ev(`XZ.openBeautySettings('page')`);
    await until(`!!document.querySelector('#lkLive[data-live="chr"]')`, 3000);
    ok('入口点名 chr', await ev(`document.querySelector('#lkLive').getAttribute('data-live') === 'chr'`));
    await ev(`document.querySelector('#lkLive').click()`);
    await until(`!!document.querySelector('#xzLiveDock')`, 3000);
    ok('抽屉先摊栏位段', await ev(`(document.querySelector('#xzlSec .on')||{}).dataset.s === 'chr'`));
    await ev(`XZ.closeLiveLook();XZ.closeSheet()`);
    await ev(`XZ.openBeautySettings()`);
    await sleep(200);
    await ev(`(function(){var b=document.querySelector('#lkTabs button[data-t="bg"]');if(b)b.click();return 1})()`);
    ok('老路切到背景页签，入口也跟着改 chr', await ev(`document.querySelector('#lkLive').getAttribute('data-live') === 'chr'`));
    await ev(`XZ.closeSheet()`);

    console.log('\n[9] 天气气泡的天色保留（旧「只冰蓝」规矩已作废）');
    const themes = fs.readFileSync(path.join(ROOT, 'css', 'themes.css'), 'utf8');
    ok('themes.css 写明例外', themes.indexOf('天气主题的气泡按天色') > 0);
    const views = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');
    ok('雨后绿与晴天黄仍在', views.indexOf('--wxb-a:#e9f3e9') > 0 && views.indexOf('--wxb-a:#fff7e4') > 0);
  } catch (e) { fail++; console.log('异常：' + (e && e.stack || e)); }
  finally {
    try { if (ws) ws.close(); } catch (e) { }
    try { chrome.kill(); } catch (e) { }
    try { server.kill(); } catch (e) { }
    await sleep(600);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
    console.log('\n结果：PASS ' + pass + ' / FAIL ' + fail);
    process.exitCode = fail ? 1 : 0;
  }
})();
