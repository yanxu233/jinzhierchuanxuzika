/* ===========================================================
   _smoke_ask_caret.cjs — 问答出题卷：打字时不许动聚焦输入格的盒子
   跑法：node tools/_smoke_ask_caret.cjs（自起 8805）

   2026-11-27 用户报「问答的输入栏里输入文字无法插入文字，输入总是被强制
   显示在最末」。量出来的病根：打第一下字，行尾删除 × / 题目清空 × 从
   display:none 变回来，flex 行里**正在输入的 input 当场缩窄**
   （稿纸行 303→279、题目行 340→308）。真机 WebView 的输入法把
   「聚焦元素尺寸突变」当成一次打断，在事件回调**之后**才把光标丢到
   value 末尾——所以古早那种同步 setSelectionRange 补不回来。

   本量具装两层判据：
   A. 打字全程，聚焦 input 的宽高一个数都不许变（病根本身）。
   B. 装一台「盒子一变就在下一帧把光标甩到末尾」的模拟 WebView，
      在字中间插字必须落在光标处（aXbc / heZllo / 甲丙乙），组词同款。
   C. 反向对照：把 v136 那条 CSS 顶回 display:none，A 必须当场变红
      ——证明这条断言抓得住回归，不是假绿。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8805, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ask-caret-' + Date.now());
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
    let id = 0; const waits = new Map();
    const errs = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errs.push(JSON.stringify(m.params).slice(0, 200));
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    await sleep(2200);
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');return 1;})()`);
    await sleep(400);
    await ev(`localStorage.clear()`);
    await ev(`XZ.Ask.open(); 1`);
    await sleep(700);

    console.log('\n[0] 面板在位');
    ok('出题卷开着（三行稿纸）', await ev(`!!document.querySelector('#askRows .ask-row-in[data-i="2"]')`));

    /* 模拟 WebView：聚焦 input 的盒子（宽/高）一变，就在下一帧把光标丢到末尾。
       ⚠ 换到另一个 input 时只重记基准，不算「盒子变了」——不然量具自己会造假。 */
    await ev(`(function(){
      window.__resets = 0; window.__drift = 0;
      var last = null, lastEl = null;
      function watch(){
        var el = document.activeElement;
        if (el && (el.classList && el.classList.contains('ask-row-in') || el.id === 'askQ')) {
          var r = el.getBoundingClientRect();
          var cur = r.width.toFixed(2) + 'x' + r.height.toFixed(2);
          if (lastEl !== el) { lastEl = el; last = cur; }
          else if (last !== null && cur !== last) {
            last = cur; window.__drift++;
            var box = el;
            requestAnimationFrame(function () {
              if (document.activeElement !== box) return;
              window.__resets++;
              try { box.setSelectionRange(box.value.length, box.value.length); } catch (e) {}
            });
          }
        } else { last = null; lastEl = null; }
        requestAnimationFrame(watch);
      }
      requestAnimationFrame(watch);
      return 1;
    })()`);

    async function typeText(t) {
      for (const ch of t) { await send('Input.insertText', { text: ch }); await sleep(80); }
    }
    const read = (sel) => ev(`(function(){var i=document.querySelector('${sel}'); return JSON.stringify({v:i.value,s:i.selectionStart,e:i.selectionEnd});})()`);

    console.log('\n[1] 稿纸第一行：第一下字（× 露面的那一刻）不许缩框');
    await ev(`(function(){var i=document.querySelector('#askRows .ask-row-in[data-i="0"]'); i.focus(); i.value=''; i.setSelectionRange(0,0); return 1;})()`);
    const w0 = await ev(`+document.querySelector('#askRows .ask-row-in[data-i="0"]').getBoundingClientRect().width.toFixed(1)`);
    await typeText('abc');
    const w1 = await ev(`+document.querySelector('#askRows .ask-row-in[data-i="0"]').getBoundingClientRect().width.toFixed(1)`);
    ok('打字时聚焦 input 的宽度不变', w0 === w1, 'before=' + w0 + ' after=' + w1);
    ok('第一行落了 abc', JSON.parse(await read('#askRows .ask-row-in[data-i="0"]')).v === 'abc');

    console.log('\n[2] 字中间插字（模拟 WebView 也在场）');
    await ev(`(function(){var i=document.querySelector('#askRows .ask-row-in[data-i="0"]'); i.focus(); i.setSelectionRange(1,1); return 1;})()`);
    await typeText('X');
    await sleep(250);
    const a = JSON.parse(await read('#askRows .ask-row-in[data-i="0"]') || '{}');
    ok('答案行：插在光标处（aXbc）', a.v === 'aXbc', JSON.stringify(a));

    console.log('\n[3] 题目框同一条');
    await ev(`(function(){var i=document.querySelector('#askQ'); i.focus(); i.value=''; i.setSelectionRange(0,0); return 1;})()`);
    const qw0 = await ev(`+document.querySelector('#askQ').getBoundingClientRect().width.toFixed(1)`);
    await typeText('hello');
    const qw1 = await ev(`+document.querySelector('#askQ').getBoundingClientRect().width.toFixed(1)`);
    ok('题目框：打字时宽度不变（清空 × 露面不挤它）', qw0 === qw1, 'before=' + qw0 + ' after=' + qw1);
    await ev(`(function(){var i=document.querySelector('#askQ'); i.focus(); i.setSelectionRange(2,2); return 1;})()`);
    await typeText('Z');
    await sleep(250);
    const q = JSON.parse(await read('#askQ') || '{}');
    ok('题目框：插在光标处（heZllo）', q.v === 'heZllo', JSON.stringify(q));

    console.log('\n[4] 中文组词：提交后光标不跳');
    await ev(`(function(){var i=document.querySelector('#askRows .ask-row-in[data-i="1"]'); i.focus(); i.value='abcd'; i.setSelectionRange(1,1); return 1;})()`);
    await sleep(150);
    await send('Input.imeSetComposition', { text: 'xi', selectionStart: 2, selectionEnd: 2 });
    await sleep(150);
    await send('Input.insertText', { text: '西' });
    await sleep(300);
    const c = JSON.parse(await read('#askRows .ask-row-in[data-i="1"]') || '{}');
    ok('组词提交落在光标处（a西bcd）', c.v === 'a西bcd', JSON.stringify(c));
    ok('整个过程模拟的 WebView 一次都没被触发缩框', (await ev('window.__drift')) === 0, 'drift=' + await ev('window.__drift'));

    console.log('\n[5] 反向对照：把 v136 那条 CSS 顶回 display:none，第一条断言必须变红');
    await ev(`(function(){
      var st = document.createElement('style');
      st.textContent = '.ask-q .ask-x[hidden],.ask-row .ask-x[hidden]{display:none!important}';
      document.head.appendChild(st);
      return 1;
    })()`);
    await ev(`XZ.Ask.open(); 1`);
    await sleep(500);
    await ev(`(function(){var x=document.querySelector('#askOX'); if(x) x.click(); return 1;})()`);
    await sleep(200);
    const rw0 = await ev(`+document.querySelector('#askRows .ask-row-in[data-i="0"]').getBoundingClientRect().width.toFixed(1)`);
    await ev(`(function(){var i=document.querySelector('#askRows .ask-row-in[data-i="0"]'); i.focus(); i.value=''; i.setSelectionRange(0,0); return 1;})()`);
    await typeText('ab');
    await sleep(250);
    const rw1 = await ev(`+document.querySelector('#askRows .ask-row-in[data-i="0"]').getBoundingClientRect().width.toFixed(1)`);
    ok('旧 CSS 下宽度确实会被 × 挤窄（断言抓得住回归）', rw0 !== rw1, 'before=' + rw0 + ' after=' + rw1);

    console.log('\n[6] 控制台');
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
