/* ===========================================================
   _smoke_caret_tap.cjs — 打字后点句中不许被抢回句尾 + 联想直落兜底
   跑法：node tools/_smoke_caret_tap.cjs（自起 8811）

   背景（2026-12-01 用户第四报「还是无法自由输入文字」，出题面板）：
   前三轮修的都是「组词提交后被甩句尾」，这轮量具钉两条新病根——
   A. keepCaret 的 120ms 补拍自伤：打完一个字马上点句中（值没变！），
      补拍把光标抢回句尾，于是「怎么插都在最末」。
   B. 很多中文输入法点联想条落词不走组词事件（直接 commitText），
      平台若把光标甩到末尾，composition 兜底全程不在场——
      现在由 core.js 的 fixAppend 搬回点的位置。

   判据：
   1. 打字后 120ms 内点句中：光标停在点的地方，不许被抢回句尾；
      接着打字要落在点的位置。
   2. 模拟联想直落（非组词 input + 选区已在末尾）：字搬回点的位置。
   3. 正当句尾直落：一个字都不许被搬走，光标留末尾。
   4. 组词提交（正当句尾）：不误伤，落句尾。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8811, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-caret-tap-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errs = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errs.push(JSON.stringify(m.params).slice(0, 200));
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const typeText = async (t) => { for (const ch of t) { await send('Input.insertText', { text: ch }); await sleep(80); } };
    /* 真点击：出 pointer 事件（补拍守卫认的就是它）＋浏览器自己摆光标 */
    const clickAt = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      await sleep(140);
    };
    const rectOf = (sel) => ev(`(function(){var r=document.querySelector('${sel}').getBoundingClientRect();return {l:r.left,t:r.top,w:r.width,h:r.height};})()`);

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    await sleep(2200);
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');return 1;})()`);
    await sleep(600);
    await ev(`XZ.Ask.open(); 1`);
    await sleep(700);
    ok('出题卷开着', await ev(`!!document.querySelector('#askQ')`));

    const Q = '#askQ';
    const read = () => ev(`(function(){var i=document.querySelector('${Q}'); return JSON.stringify({v:i.value,s:i.selectionStart,e:i.selectionEnd});})()`);

    console.log('\n[1] 打完字马上点句中：不许被 120ms 补拍抢回句尾');
    await ev(`(function(){var i=document.querySelector('${Q}'); i.focus(); i.value=''; i.setSelectionRange(0,0); return 1;})()`);
    await typeText('abcd');                       /* 结束时光标在句尾 4 */
    const r1 = await rectOf(Q);
    await clickAt(Math.round(r1.l + 8), Math.round(r1.t + r1.h / 2));  /* 打完 30ms 内点最左 */
    await sleep(360);                             /* 越过 120ms 补拍 */
    const a1 = JSON.parse(await read() || '{}');
    ok('点句中后光标不被抢回句尾', a1.s < a1.v.length, JSON.stringify(a1));
    await typeText('新');                          /* 接着打，要落在点的位置 */
    await sleep(300);
    const b1 = JSON.parse(await read() || '{}');
    ok('接着打的字落在点的位置（新在中间不在末尾）', b1.v.indexOf('新') < b1.v.length - 1 && b1.v.indexOf('新') > 0,
      JSON.stringify(b1));

    console.log('\n[2] 联想直落（非组词 input + 选区已被甩到末尾）：字搬回点的位置');
    /* 这里用合成 tap 记账（真点击的命中在 headless 里受「程序改值后首点不挪」
       的怪癖影响，不合计量用；监听器不认 isTrusted，记账路径一模一样） */
    await ev(`(function(){var i=document.querySelector('${Q}'); i.focus(); i.value='abcd'; i.setSelectionRange(4,4); return 1;})()`);
    await sleep(300);
    const s0 = await ev(`(function(){
      var i=document.querySelector('${Q}');
      i.setSelectionRange(1,1);
      i.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
      i.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));
      i.dispatchEvent(new MouseEvent('click',{bubbles:true}));
      return i.selectionStart;
    })()`);
    await sleep(320);                             /* 快照放稳（>250ms） */
    ok('tap 把光标摆在 1', s0 === 1, 's0=' + s0);
    /* 模拟：平台甩光标到末尾 + 联想词「新」直落（不走组词，只派一个普通 input） */
    await ev(`(function(){var i=document.querySelector('${Q}'); i.value='abcd新'; i.setSelectionRange(5,5); i.dispatchEvent(new InputEvent('input',{bubbles:true})); return 1;})()`);
    await sleep(280);
    const a2 = JSON.parse(await read() || '{}');
    const want2 = 'abcd'.slice(0, s0) + '新' + 'abcd'.slice(s0);
    ok('直落的字搬回点的位置', a2.v === want2, 'got=' + JSON.stringify(a2.v) + ' want=' + JSON.stringify(want2) + ' (点了 ' + s0 + ')');
    ok('搬回后光标停在刚落的字后面', a2.s === s0 + 1, 's=' + a2.s + ' want=' + (s0 + 1));

    console.log('\n[3] 正当句尾直落：一个字都不许被搬走');
    await ev(`(function(){var i=document.querySelector('${Q}'); i.focus(); i.value='abcd'; i.setSelectionRange(4,4); return 1;})()`);
    await sleep(300);
    await ev(`(function(){var i=document.querySelector('${Q}');
      i.setSelectionRange(4,4);
      i.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
      i.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));
      i.dispatchEvent(new MouseEvent('click',{bubbles:true}));
      return 1;})()`);
    await sleep(320);
    await ev(`(function(){var i=document.querySelector('${Q}'); i.value='abcd新'; i.setSelectionRange(5,5); i.dispatchEvent(new InputEvent('input',{bubbles:true})); return 1;})()`);
    await sleep(280);
    const a3 = JSON.parse(await read() || '{}');
    ok('句尾直落原样不动', a3.v === 'abcd新', JSON.stringify(a3));
    ok('光标留在末尾', a3.s === 5, 's=' + a3.s);

    console.log('\n[4] 正当句尾组词：兜底不误伤');
    await ev(`(function(){var i=document.querySelector('${Q}'); i.focus(); i.value='abcd'; i.setSelectionRange(4,4); return 1;})()`);
    await sleep(200);
    await send('Input.imeSetComposition', { text: 'xin', selectionStart: 7, selectionEnd: 7 });
    await sleep(150);
    await send('Input.insertText', { text: '新' });
    await sleep(320);
    const a4 = JSON.parse(await read() || '{}');
    ok('组词句尾照常落（abcd新）', a4.v === 'abcd新', JSON.stringify(a4));

    console.log('\n[5] 控制台');
    ok('全程无 JS 异常', errs.length === 0, errs.slice(0, 2).join(' | '));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    await sleep(400);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
