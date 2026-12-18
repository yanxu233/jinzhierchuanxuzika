/* ===========================================================
   _smoke_ui_followup.cjs — 通话「试一通」／边看边调补齐／文案去重／字体债（2026-11-29）
   node tools/_smoke_ui_followup.cjs   （自己起 8821）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8821, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-uifollow-' + Date.now());
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'xz-uifollow-file-'));
const PNG = path.join(TMP, 'wall.png');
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
    const until = async (expr, ms) => { for (let i = 0; i < Math.ceil(ms / 150); i++) { if ((await ev(expr)) === true) return true; await sleep(150); } return false; };
    const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.mkdirSync(path.join(ROOT, '_shots'), { recursive: true }); fs.writeFileSync(path.join(ROOT, '_shots', n + '.png'), Buffer.from(r.result.data, 'base64')); };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`)) break; await sleep(150); }
    await sleep(4200);
    await ev(`(function(){var h=document.querySelector('.hello');if(h)h.remove();return 1;})()`);

    console.log('\n[1] 通话设置「试一通」按当前设置走一遍');
    await ev(`XZ.openCallSettings()`);
    await until(`!!document.querySelector('#ckTryBtn')`, 3000);
    ok('试一通那张小样在 DOM', await ev(`!!document.querySelector('#ckTryScreen .cs-try-face') && !!document.querySelector('#ckPv .pv-off')`));
    await ev(`document.querySelector('#ckTryBtn').scrollIntoView({block:'center'})`);
    await shot('_ui_followup_calltry');
    await ev(`(function(){var b=document.querySelector('#ckTryBtn');b.scrollIntoView({block:'center'});b.click();return 1})()`);
    await sleep(1000);
    ok('第一步：正在呼叫', String(await ev(`document.querySelector('#ckTryScreen .cs-try-line').textContent`)).indexOf('接通') > -1);
    await sleep(900);
    ok('第二步：通话中按增频档写字', (function (s) { return /每 \d+~\d+ 秒/.test(s) || /各挑各的|话痨|不紧不慢|安静/.test(s); })(String(await ev(`document.querySelector('#ckTryScreen .cs-try-line').textContent`))));
    await sleep(950);
    ok('走完回到初始', String(await ev(`document.querySelector('#ckTryBtn').textContent`)) === '走一遍');
    ok('只画不拨号（没有真通话层）', await ev(`!document.querySelector('.call-ov')`));
    await ev(`XZ.closeSheet()`);

    console.log('\n[2] 边看边调抽屉补齐时间戳/头像/占位/壁纸');
    await ev(`XZ.openLiveLook('bub')`);
    await until(`!!document.querySelector('#xzLiveDock')`, 3000);
    ok('时间戳与头像形状在气泡段', await ev(`
      !!document.querySelector('#xzLiveDock .xzl-seg[data-k="tstyle"]') &&
      !!document.querySelector('#xzLiveDock .xzl-seg[data-k="avShape"]')`));
    await ev(`(function(){var b=document.querySelector('#xzLiveDock .xzl-seg[data-k="tstyle"] button[data-v="pill"]');b.click();return 1})()`);
    ok('时间戳选题写回 look.ext', await ev(`XZ.lookOf(XZ.contactId()).ext.tstyle === 'pill'`));
    ok('真聊天页当场变（data-tstyle）', await ev(`document.documentElement.getAttribute('data-tstyle') === 'pill'`));
    await ev(`(function(){document.querySelector('#xzLiveDock .xzl-seg[data-k="avShape"] button[data-v="square"]').click();return 1})()`);
    ok('头像形状当场变', await ev(`document.documentElement.getAttribute('data-avshape') === 'square'`));
    await ev(`(function(){document.querySelector('#xzLiveDock .xzl-sec [data-s="chr"]').click();return 1})()`);
    ok('正在输入/占位色与壁纸口在栏位段', await ev(`
      !!document.querySelector('#xzLiveDock input[type=color][data-k="typingInk"]') &&
      !!document.querySelector('#xzLiveDock input[type=color][data-k="phInk"]') &&
      !!document.querySelector('#xzLiveDock input[type=file][data-k="bgUp"]') &&
      !!document.querySelector('#xzLiveDock [data-k="bgClr"]')`));
    await ev(`(function(){document.querySelector('#xzLiveDock .xzl-seg[data-k="sendHide"] button[data-v="hide"]').click();return 1})()`);
    ok('发送键隐藏当场生效', await ev(`document.documentElement.getAttribute('data-send-hide') === '1'`));

    console.log('\n[3] 抽屉里换壁纸＝真聊天页换图');
    const doc = await send('DOM.getDocument', { depth: -1 });
    const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#xzLiveDock input[type=file][data-k="bgUp"]' });
    if (!q.result || !q.result.nodeId) throw new Error('壁纸文件口没找到');
    await send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [PNG] });
    ok('钥匙写进 look.bg.gallery', await until(`(function(){var g=XZ.lookOf(XZ.contactId()).bg||{};return !!(g.gallery&&/^img-/.test(g.gallery[0]||''))})()`, 4000));
    ok('真聊天页挂上 --cx-img', await until(`!!document.documentElement.style.getPropertyValue('--cx-img')`, 3000));
    await ev(`document.querySelector('#xzLiveDock [data-k="bgClr"]').click()`);
    await sleep(150);
    ok('清除壁纸＝图库空、变量摘掉', await ev(`(function(){var g=XZ.lookOf(XZ.contactId()).bg||{};return !(g.gallery&&g.gallery.length) && !document.documentElement.style.getPropertyValue('--cx-img')})()`));
    await shot('_ui_followup_dock');
    await ev(`XZ.closeLiveLook()`);

    console.log('\n[4] 重复文案收成一处');
    await ev(`XZ.openBeautySettings('page')`);
    await until(`!!document.querySelector('#lkCallBgUp')`, 3000);
    ok('发送与输入那节只说一次「随材质」', await ev(`
      (function(){var n=Array.prototype.filter.call(document.querySelectorAll('.lk-pane[data-p="page"] .lk-sec'),function(e){return /发送与输入/.test(e.textContent)})[0];
      var rows=Array.prototype.filter.call(document.querySelectorAll('.lk-pane[data-p="page"] .row .k small'),function(e){return /随材质/.test(e.textContent)});
      return !!n && /随材质/.test(n.textContent) && rows.length===0})()`));
    await ev(`XZ.openBeautySettings('sch')`);
    await sleep(220);
    ok('「自己调样式」行不再重复解释', await ev(`
      (function(){var r=Array.prototype.filter.call(document.querySelectorAll('.lk-pane[data-p="sch"] .row'),function(e){return /自己调样式/.test(e.textContent)})[0];
      return !!r && !r.querySelector('small')})()`));

    console.log('\n[5] 中文短标签不再吃宋体 Heavy');
    /* ⚠ 不能拿 /serif/ 直接测 font-family：`sans-serif` 里也带 serif 四个字母。 */
    ok('.box-title 无衬线 500', await ev(`
      (function(){var d=document.createElement('div');d.className='box-title';d.textContent='标题';document.body.appendChild(d);
      var s=getComputedStyle(d),f=s.fontFamily.replace(/sans-serif/g,'').toLowerCase();
      var r=s.fontWeight==='500' && f.indexOf('serif')<0;d.remove();return r})()`));
    ok('.glyph-title 无衬线 500', await ev(`
      (function(){var d=document.createElement('div');d.className='glyph-title';d.textContent='标题';document.body.appendChild(d);
      var s=getComputedStyle(d),f=s.fontFamily.replace(/sans-serif/g,'').toLowerCase();
      var r=s.fontWeight==='500' && f.indexOf('serif')<0;d.remove();return r})()`));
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
