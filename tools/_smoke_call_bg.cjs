/* ===========================================================
   _smoke_call_bg.cjs — v172 通话背景上传量具（2026-11-29）
   用户报「美化缺少上传通话背景图片」：通话层本来就有 .call-bg，
   但只蹭全局「聊天的图」，语音档还不显示。现在美化「背景」那一块
   自己传一张，字节进 IDB、settings.look.callbg 只留钥匙，
   语音／视频两档都铺；没传就照旧回落到旧图。

   跑法：node tools/_smoke_call_bg.cjs   （自己起 8813）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8813, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-callbg-' + Date.now());
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'xz-callbg-file-'));
const PNG = path.join(TMP, 'callbg.png');
fs.writeFileSync(PNG, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGM4UWFzosKGAUIBACvOBfFN/kCrAAAAAElFTkSuQmCC', 'base64'));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c && !c.__err) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + x : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + x : '') + (c && c.__err ? '  ' + c.__err : '')); } };

(async () => {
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
    /* ⚠ 必须严格看 true：Runtime.evaluate 抛异常时 ev 返回带 __err 的对象，
       拿真值判断会把「表达式写错」当成「条件已达成」（本轮截图踩过）。 */
    const until = async (expr, ms) => { for (let i = 0; i < Math.ceil(ms / 150); i++) { if ((await ev(expr)) === true) return true; await sleep(150); } return false; };
    const OUT = path.join(ROOT, '_shots');
    fs.mkdirSync(OUT, { recursive: true });
    const shot = async (n) => {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(r.result.data, 'base64'));
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`)) break; await sleep(150); }
    await sleep(4200);
    await ev(`(function(){var h=document.querySelector('.hello');if(h)h.remove();return 1;})()`);

    console.log('\n[0] 出厂没有通话背景变量（老账号照旧）');
    ok('没有 --callbg-img', await ev(`!document.documentElement.style.getPropertyValue('--callbg-img')`));
    ok('没有 data-callbg 标记', await ev(`!document.documentElement.hasAttribute('data-callbg')`));

    console.log('\n[1] 传过的那张真的铺进通话层（语音档也亮）');
    const tiny = await ev(`(function(){return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGM4UWFzosKGAUIBACvOBfFN/kCrAAAAAElFTkSuQmCC'})()`);
    await ev(`XZ.idbSet('callbgtest-a', ${JSON.stringify(tiny)}).then(function(){ XZ.data.settings.look.callbg={key:'callbgtest-a'}; XZ.save(); XZ.applyCallPic(); return 1; })`);
    ok('钥匙换成了能进 CSS 的地址', await until(`!!document.documentElement.style.getPropertyValue('--callbg-img')`, 3000),
      String(await ev(`document.documentElement.style.getPropertyValue('--callbg-img')`)).slice(0, 34));
    ok('html 挂上 data-callbg=user', await ev(`document.documentElement.getAttribute('data-callbg') === 'user'`));
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov')`, 3000);
    ok('语音通话层开出来了', await ev(`document.querySelector('.call-ov').dataset.kind === 'voice'`));
    const bgImg = String(await ev(`getComputedStyle(document.querySelector('.call-bg')).backgroundImage`));
    ok('.call-bg 吃的是新变量（不是旧 --call-pic）', /url\(/.test(bgImg) && /data:image|blob:/.test(bgImg), bgImg.slice(0, 40));
    const op = Number(await ev(`getComputedStyle(document.querySelector('.call-bg')).opacity`));
    /* 2026-12-02：用户自传的那张不再按「屋里的光」磨成雾（v280），语音档 .62 */
    ok('语音档背景亮起来了（出厂是 0，自传档 .62）', op > 0.55 && op < 0.7, op);
    await ev(`document.getAnimations().forEach(function(a){try{a.finish()}catch(e){}});return 1`);
    await sleep(400);
    await shot('_callbg_voice');
    await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"]');if(b)b.click();return 1})()`);
    ok('挂断后整层收走', await until(`!document.querySelector('.call-ov')`, 3000));

    console.log('\n[2] 美化「页面」那一块有上传口');
    await ev(`XZ.openBeautySettings('page')`);
    await until(`!!document.querySelector('#lkCallBgUp')`, 3000);
    ok('通话背景那节在 DOM', await ev(`Array.prototype.some.call(document.querySelectorAll('.lk-pane[data-p="bg"] .lk-sec'),function(e){return /通话背景/.test(e.textContent)})`));
    ok('文件选择口是 image/*', await ev(`document.querySelector('#lkCallBgUp').getAttribute('accept') === 'image/*'`));
    ok('已传的图露出缩略图', await ev(`!document.querySelector('#lkCallBg').hidden && !!document.querySelector('#lkCallBgImg').src`));
    await ev(`(function(){var n=Array.prototype.filter.call(document.querySelectorAll('.lk-pane[data-p="bg"] .lk-sec'),function(e){return /通话背景/.test(e.textContent)})[0];if(n)n.scrollIntoView({block:'center'});return 1})()`);
    /* 冬季雪景层会盖住面板，先把动画收尾再截，别把雪景帧当成 UI 判据（AGENTS 老规矩）。 */
    await ev(`document.getAnimations().forEach(function(a){try{a.finish()}catch(e){}});return 1`);
    await sleep(500);
    await shot('_callbg_appearance');

    console.log('\n[3] 真选一张图 → 钥匙进 settings、字节进 IDB、通话层当场换');
    const doc = await send('DOM.getDocument', { depth: -1 });
    const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#lkCallBgUp' });
    if (!q.result || !q.result.nodeId) throw new Error('#lkCallBgUp 没找到');
    await send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [PNG] });
    const nk = await until(`(function(){var c=XZ.data.settings.look.callbg;return !!(c&&/^img-/.test(c.key||''))})()`, 4000);
    ok('settings.look.callbg.key 落了一把新钥匙', nk, await ev(`JSON.stringify(XZ.data.settings.look.callbg)`));
    const key = await ev(`XZ.data.settings.look.callbg.key`);
    const bytes = await ev(`XZ.idbGet(${JSON.stringify(key)}).then(function(v){return v?String(v).length:0})`);
    ok('字节真的进了本机存储', Number(bytes) > 20, bytes);
    ok('缩略图显示新传的那张', await until(`!!document.querySelector('#lkCallBgImg').src`, 3000));

    console.log('\n[4] 清除 → 变量摘掉、字节销掉、缩略图收起');
    await ev(`document.querySelector('#lkCallBgClr').click()`);
    await sleep(220);
    ok('钥匙清成空', await ev(`!XZ.data.settings.look.callbg.key`));
    ok('--callbg-img 摘掉', await ev(`!document.documentElement.style.getPropertyValue('--callbg-img')`));
    ok('data-callbg 摘掉', await ev(`!document.documentElement.hasAttribute('data-callbg')`));
    ok('缩略图收起', await ev(`document.querySelector('#lkCallBg').hidden`));
    ok('IDB 字节销掉', await ev(`XZ.idbGet(${JSON.stringify(key)}).then(function(v){return !v})`));

    console.log('\n[5] 没传时仍回落到旧的「聊天的图」');
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov')`, 3000);
    await ev(`(function(){var o=document.querySelector('.call-ov');o.style.setProperty('--call-pic','url("data:image/png;base64,AAAA")');return 1})()`);
    const fb = String(await ev(`getComputedStyle(document.querySelector('.call-bg')).backgroundImage`));
    ok('旧 --call-pic 照旧生效', fb.indexOf('AAAA') >= 0, fb.slice(0, 50));
    await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"]');if(b)b.click();return 1})()`);
    ok('第二次挂断也收走', await until(`!document.querySelector('.call-ov')`, 3000));

    console.log('\n[6] 按人覆盖照旧走 lookOf / lookSet');
    await ev(`XZ.idbSet('callbgtest-b', ${JSON.stringify(tiny)}).then(function(){XZ.lookSet(XZ.contactId(),'one','callbg',{key:'callbgtest-b'});return 1})`);
    ok('这位读得到自己的那张', await ev(`XZ.lookOf(XZ.contactId()).callbg.key === 'callbgtest-b'`));
    await ev(`XZ.lookSet(XZ.contactId(),'one','callbg',{key:''})`);
    ok('清掉覆盖后回落全局（无图）', await ev(`!XZ.lookOf(XZ.contactId()).callbg.key`));

    console.log('\n[7] 导出清洗不把本机钥匙带给别的设备');
    ok('beautyClean 丢掉 callbg 整组', await ev(`(function(){var r=XZ.beautyClean({callbg:{key:'callbgtest-c',inline:'x'},bg:{fit:'cover'}});return !!r && r.callbg===undefined})()`));
  } catch (e) { fail++; console.log('异常：' + (e && e.stack || e)); }
  finally {
    try { if (ws) ws.close(); } catch (e) { }
    try { chrome.kill(); } catch (e) { }
    try { server.kill(); } catch (e) { }
    await sleep(600);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) { }
    console.log('\n结果：PASS ' + pass + ' / FAIL ' + fail);
    process.exitCode = fail ? 1 : 0;
  }
})();
