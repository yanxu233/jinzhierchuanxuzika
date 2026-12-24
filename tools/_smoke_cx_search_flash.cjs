/* 序字卡 · 点开「搜索聊天记录」不再闪屏（2026-12-23）
   用户：「为什么点开搜索聊天记录功能时会闪屏？」
   病根：搜索面板走 XZ.sheet(..., { full: true })，整页层 .sheet-full 默认播
         shfull 入场动画（opacity .45 + translateY(26px) → 原位，260ms）；
         半透明那几帧底下聊天页透出来、整屏重合成，读作闪屏。
         与「批量写」同一条病——那时用 quiet: true 静默铺满解决。
   改法：openChatSearch 的 sheet 选项补 quiet: true（.ov.ov-quiet 把
         .ov / .sheet / .sheet-full 的 animation 全关，直接铺满）。
   用法：node tools/_smoke_cx_search_flash.cjs（自起 8996；XZ_SERVE=dist 跑产物） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PORT = 8996;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-cxsearch-flash-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('  PASS  ' + n); } else { fail++; console.log('  FAIL  ' + n + (e !== undefined ? '  ' + JSON.stringify(e) : '')); } };
const read = r => fs.readFileSync(path.join(ROOT, r), 'utf8');

console.log('\n[A] 源码');
const app = read('js/app.js');
const mus = read('css/muse.css');
const start = app.indexOf('XZ.openChatSearch = function');
const end = app.indexOf('/* ===================== 设置', start);
const searchSrc = start >= 0 ? app.slice(start, end > start ? end : start + 12000) : '';
ok('openChatSearch 存在', start >= 0 && !!searchSrc);
ok('搜索面板整页层带 quiet: true（不播 shfull 入场）',
  /\{\s*full:\s*true,\s*quiet:\s*true,\s*onClose:/.test(searchSrc));
ok('CSS 的 .ov.ov-quiet 把 ov / sheet / sheet-full 动画都关掉',
  /\.ov\.ov-quiet,\.ov\.ov-quiet \.sheet,\.ov\.ov-quiet \.sheet-full\{animation:none\}/.test(mus));

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: SERVE, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  let bws = null, ws = null;
  try {
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) { try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!port) await sleep(150); }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; } catch (e) { await sleep(150); } }
    const ver = await getJSON('/json/version');
    bws = new WebSocket(ver.webSocketDebuggerUrl, { perMessageDeflate: false }); await new Promise(r => bws.once('open', r));
    let id = 0; const waits = new Map();
    bws.on('message', raw => { const m = JSON.parse(raw.toString()); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
    const send = (m, p) => new Promise(res => { const n = ++id; waits.set(n, res); bws.send(JSON.stringify({ id: n, method: m, params: p || {} })); });
    const tid = (await send('Target.createTarget', { url: BASE })).result.targetId;
    await sleep(1000);
    const page = (await getJSON('/json/list')).find(t => t.id === tid && t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false }); await new Promise(r => ws.once('open', r));
    let pid = 0; const ww = new Map(); const errs = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw.toString());
      if (m.method === 'Runtime.exceptionThrown') errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.id && ww.has(m.id)) { ww.get(m.id)(m); ww.delete(m.id); }
    });
    const s = (m, p) => new Promise(res => { const n = ++pid; ww.set(n, res); ws.send(JSON.stringify({ id: n, method: m, params: p || {} })); });
    const ev = e => s('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }).then(r => {
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text);
      return r.result && r.result.result && r.result.result.value;
    });
    await s('Runtime.enable'); await s('Page.enable');
    await s('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    await s('Page.navigate', { url: BASE + '?_ms=' + Date.now() + '#/home' });
    for (let i = 0; i < 80; i++) { if (await ev(`!!(window.XZ && XZ.viewport && document.querySelector('#cxInput'))`).catch(() => false)) break; await sleep(150); }
    await sleep(400);
    await ev(`(function(){try{XZ.splash&&XZ.splash.hide();}catch(e){} var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);var c=document.querySelector('.confirm');if(c){var x=c.querySelector('.pbtn,button');if(x)x.click();else c.remove();} document.querySelectorAll('.hello').forEach(function(h){if(h.parentNode)h.parentNode.removeChild(h);});var g=document.querySelector('.gate');if(g&&g.parentNode)g.parentNode.removeChild(g);return 1;})()`);
    await sleep(250);

    const snap = () => ev(`(function(){
      var ov=document.querySelector('.ov'), sh=document.querySelector('.ov .sheet');
      if(!ov||!sh) return null;
      var os=getComputedStyle(ov), ss=getComputedStyle(sh);
      return {
        quiet:ov.classList.contains('ov-quiet'), full:ov.classList.contains('ov-full'),
        ovAnim:os.animationName, shAnim:ss.animationName,
        shOp:ss.opacity, shTr:ss.transform,
        title:(sh.querySelector('.sheet-hd b')||{}).textContent||'',
        q:!!document.querySelector('#csQ'), qVal:(document.querySelector('#csQ')||{}).value||''
      };
    })()`);

    console.log('\n[B] 运行期：抽屉顶部搜索钮 → 面板直接铺满、无入场动画');
    await ev(`XZ.openDrawer(); 1`); await sleep(350);
    await ev(`document.querySelector('.dw-qbtn[data-k="search"]').click(); 1`);
    await sleep(35);
    const a = await snap();
    ok('面板开出：整页层 + ov-quiet', !!a && a.full && a.quiet && a.title === '搜索聊天记录' && a.q, a);
    ok('刚开出 35ms 也已是铺满态（opacity 1 / 无位移），不闪半透明', !!a && a.shOp === '1' && a.shTr === 'none', a);
    ok('ov 与 .sheet 的入场动画都是 none', !!a && a.ovAnim === 'none' && a.shAnim === 'none', a);

    console.log('\n[C] 反向对照：摘掉 ov-quiet，CSS 原本确实会播 shfull');
    const rev = await ev(`(function(){
      var ov=document.querySelector('.ov'), sh=document.querySelector('.ov .sheet');
      if(!ov||!sh) return null;
      ov.classList.remove('ov-quiet');
      return {shAnim:getComputedStyle(sh).animationName};
    })()`);
    ok('摘掉 quiet 后 .sheet 动画回到 shfull（证明静默是改动的效果）', !!rev && rev.shAnim === 'shfull', rev);

    console.log('\n[D] 直接打开（带关键词 / 从聊天页回搜索）同样静默');
    await ev(`XZ.closeSheet(); 1`); await sleep(150);
    await ev(`XZ.openChatSearch(XZ.contactId(), '你好'); 1`);
    await sleep(40);
    const b = await snap();
    ok('直接调 openChatSearch 也走整页静默、关键词带回', !!b && b.full && b.quiet && b.title === '搜索聊天记录' &&
      b.ovAnim === 'none' && b.shAnim === 'none' && b.shOp === '1' && b.shTr === 'none' &&
      b.q && b.qVal === '你好', b);

    console.log('\n[E] 异常');
    ok('全程零 JS 异常', errs.length === 0, errs.slice(0, 2));

    console.log('\n合计 ' + pass + ' 过 / ' + fail + ' 红');
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具出错：' + (e && e.stack || e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { bws && bws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    await sleep(300);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
