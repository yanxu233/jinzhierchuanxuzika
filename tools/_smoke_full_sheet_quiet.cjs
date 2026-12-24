/* 序字卡 · 整页弹层都不再闪屏（2026-12-23）
   用户追问：「还有页面有类似问题吗？」
   病根：搜索聊天记录不是唯一——所有走 XZ.sheet(..., { full: true }) 的整页面板
         都吃 .sheet-full 的 shfull 入场（opacity .45 + translateY 26px，260ms），
         半透明那几帧底下页面透出来、WebView 整屏重合成，就是闪屏；另有
         js/ask-ai.js 自己叠的整屏写作层 .ov-full 也挂 sheet-full。
   改法：XZ.sheet 收到 full 时自动按 quiet 处理（.ov-quiet 关掉 ov/sheet/sheet-full
         动画，直接铺满），全部整页面板一次覆盖；AI 全屏写作层 class 补 ov-quiet；
         半屏抽屉保持 shup 从底部升起不变。
   用法：node tools/_smoke_full_sheet_quiet.cjs（自起 8997；XZ_SERVE=dist 跑产物） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PORT = 8997;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-fullquiet-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('  PASS  ' + n); } else { fail++; console.log('  FAIL  ' + n + (e !== undefined ? '  ' + JSON.stringify(e) : '')); } };
const read = r => fs.readFileSync(path.join(ROOT, r), 'utf8');

console.log('\n[A] 源码');
const app = read('js/app.js');
const askai = read('js/ask-ai.js');
const mus = read('css/muse.css');
ok('XZ.sheet 对 full 自动走静默（opts.quiet || opts.full）', /var quiet = !!\(opts\.quiet \|\| opts\.full\);/.test(app));
ok('XZ.sheet 挂 ov-quiet 按 quiet 判', /\(quiet \? ' ov-quiet' : ''\)/.test(app));
ok('AI 全屏写作层 .ov-full 补 ov-quiet', /ov ov-full ov-quiet ai-tx-ov/.test(askai));
ok('CSS .ov.ov-quiet 关掉 ov / sheet / sheet-full 动画', /\.ov\.ov-quiet,\.ov\.ov-quiet \.sheet,\.ov\.ov-quiet \.sheet-full\{animation:none\}/.test(mus));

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

    const snap = sel => ev(`(function(){
      var ov=document.querySelector(${JSON.stringify(sel)}), sh=ov&&ov.querySelector('.sheet');
      if(!ov||!sh) return null;
      var os=getComputedStyle(ov), ss=getComputedStyle(sh);
      return {cls:ov.className, quiet:ov.classList.contains('ov-quiet'), full:ov.classList.contains('ov-full'),
        sheetFull:sh.classList.contains('sheet-full'), ovAnim:os.animationName, shAnim:ss.animationName,
        shOp:ss.opacity, shTr:ss.transform,
        title:(sh.querySelector('.sheet-hd b')||{}).textContent||''};
    })()`);

    console.log('\n[B] 运行期：原先没写 quiet 的整页面板（语言 / 夜间免打扰）也静默铺满');
    await ev(`XZ.openLangPanel(); 1`); await sleep(35);
    const a = await snap('.ov');
    ok('语言面板：ov-full + ov-quiet，动画 none，不闪半透明', !!a && a.full && a.quiet && a.sheetFull && a.title === '语言' &&
      a.ovAnim === 'none' && a.shAnim === 'none' && a.shOp === '1' && a.shTr === 'none', a);
    await ev(`XZ.closeSheet(); 1`); await sleep(120);
    await ev(`XZ.openNightPanel(); 1`); await sleep(35);
    const b = await snap('.ov');
    ok('夜间免打扰面板：同样 ov-full + ov-quiet、无入场动画', !!b && b.full && b.quiet && b.sheetFull &&
      b.ovAnim === 'none' && b.shAnim === 'none' && b.shOp === '1' && b.shTr === 'none', b);
    await ev(`XZ.closeSheet(); 1`); await sleep(120);

    console.log('\n[C] 通用 XZ.sheet：full 自动静默；半屏抽屉保持原入场');
    await ev(`XZ.sheet('整页测试','<p>hi</p>',null,{full:true}); 1`); await sleep(30);
    const c1 = await snap('.ov');
    ok('直接调 XZ.sheet({full:true}) 也带 ov-quiet、动画 none', !!c1 && c1.full && c1.quiet && c1.ovAnim === 'none' && c1.shAnim === 'none', c1);
    await ev(`XZ.closeSheet(); 1`); await sleep(120);
    await ev(`XZ.sheet('半屏测试','<p>hi</p>'); 1`); await sleep(30);
    const c2 = await snap('.ov');
    ok('半屏 sheet 不带 ov-quiet、仍播 shup（未被误关）', !!c2 && !c2.full && !c2.quiet && c2.shAnim === 'shup', c2);
    await ev(`XZ.closeSheet(); 1`); await sleep(120);

    console.log('\n[D] AI 全屏写作层（ask-ai 自己叠的 ov-full）');
    const opened = await ev(`(function(){try{if(XZ.AskAI&&XZ.AskAI.openPanel){return XZ.AskAI.openPanel()!==false;}}catch(e){return false;}return false;})()`);
    if (!opened) {
      ok('AI 出题面板可开（功能开着）', false, 'AskAI.openPanel 未返回 true（跳过运行期，静态已守）');
    } else {
      await sleep(140);
      const base = await snap('.ov');
      ok('AI 出题整页面板也静默', !!base && base.full && base.quiet && base.shAnim === 'none', base);
      const clicked = await ev(`(function(){var b=document.querySelector('.ov [data-aiexp="persona"]');if(!b)return false;b.click();return true;})()`);
      await sleep(50);
      const d = await snap('.ai-tx-ov');
      ok('点「全屏写」：整屏写作层 ov-quiet、无 shfull 动画', !!clicked && !!d && d.quiet && d.full && d.sheetFull &&
        d.ovAnim === 'none' && d.shAnim === 'none' && d.shOp === '1' && d.shTr === 'none', d);
      await ev(`(function(){var b=document.querySelector('.ai-tx-ov .sheet-back');if(b)b.click();return 1;})()`);
      await sleep(80);
    }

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
