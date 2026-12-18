/* ===========================================================
   _smoke_ime_mid.cjs — 中文在句子中间插字：字落在光标处（2026-12-03，iQOO Neo7）
   用户：「输入文字的时候想在文字间添加新的字会跳到后面去，输入数字则不会」。
   数字走 beforeinput/insertText，BI_FIX 会在落字前把光标摆回去；中文走组词，
   组词那条链原先有三处会漏：
     ① compositionend 先到、value 下一拍才变 → base 被丢掉，追加段留在末尾；
     ② 点中间后 250ms 内马上组词：last 还记在点之前的末尾，selStable 的中间
        那一下被 250ms 门挡住 → 组词从末尾起笔；
     ③ 「上一串值」只认 last，last 一空就空手回去。
   本量具钉住这三条，并反向钉「正当的句尾输入一个字都不许搬」。
   跑法：node tools/_smoke_ime_mid.cjs （自起 8861）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8861, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ime-mid-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c && !(c && c.__err)) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + x : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + x : '') + (c && c.__err ? '  ' + c.__err : '')); } };

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  const errs = [];
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); }
    }
    await sleep(400);
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const pages = (list || []).filter(t => t.type === 'page');
    const page = pages.find(t => /^about:blank/.test(t.url)) || pages[pages.length - 1];
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (raw) => {
      const m = JSON.parse(typeof raw === 'string' ? raw : raw.data);
      if (m.method === 'Runtime.exceptionThrown') errs.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) return { __err: r.result.exceptionDetails.text }; return r.result && r.result.result ? r.result.result.value : undefined; };
    const until = async (expr, ms) => { for (let i = 0; i < Math.ceil(ms / 120); i++) { if ((await ev(expr)) === true) return true; await sleep(120); } return false; };

    console.log('\n[0] 源码口径');
    const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
    ok('composeStartPos（新的那份在中间就以它为准）在', /function composeStartPos\(/.test(core));
    ok('compositionend 先到时留 pend 给 fixAppend', /pend = \{ el: el, v: b\.v, s: b\.s, e: b\.e, at: Date\.now\(\) \}/.test(core));
    ok('fixAppend 认 last / selStable / pend 三份候选', /if \(last && last\.el === el\) cands\.push\(last\)/.test(core) && /cands\.push\(selStable\)/.test(core) && /cands\.push\(pend\)/.test(core));
    ok('last 快照带时刻 at', /last = \{ el: el, v: el\.value, s: el\.selectionStart, e: el\.selectionEnd, at: Date\.now\(\) \}/.test(core));

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE + '?_ms=' + Date.now() + '#/chuanxun' });
    ok('聊天页输入栏在位', await until(`typeof XZ==='object' && !!document.querySelector('#cxInput')`, 7000));
    await ev(`(function(){document.querySelectorAll('#boot,.hello').forEach(function(n){n.remove()});return true})()`);
    await sleep(400);

    const setup = `(function(){var i=document.querySelector('#cxInput');i.focus();i.value='abcd';i.setSelectionRange(2,2);return true})()`;
    const read = () => ev(`(function(){var i=document.querySelector('#cxInput');return {v:i.value,s:i.selectionStart,e:i.selectionEnd}})()`);
    /* 一组「组词从中间起笔、字却被平台追加到末尾」的合成时序。
       mode: normal＝组词事件齐全；endFirst＝先 compositionend 后改 value */
    const compose = (mode, mid) => ev(`(function(){
      var i=document.querySelector('#cxInput');
      var old=i.value, news=old+'好';
      i.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,cancelable:true,data:''}));
      ${mode === 'endFirst'
        ? `i.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,cancelable:true,data:'好'}));
           i.value=news; i.setSelectionRange(news.length,news.length);
           i.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:'好'}));`
        : `i.value=news; i.setSelectionRange(news.length,news.length);
           i.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertCompositionText',data:'好',isComposing:true}));
           i.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,cancelable:true,data:'好'}));
           i.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:'好'}));`}
      return true;
    })()`);

    console.log('\n[1] 组词提交追到末尾：搬回组词起点');
    await ev(setup); await sleep(400);
    await compose('normal'); await sleep(350);
    let r = await read();
    ok('字落回中间（ab好cd）', r.v === 'ab好cd' && r.s === 3, JSON.stringify(r));

    console.log('\n[2] compositionend 先到、value 后改（部分输入法）：也搬回中间');
    await ev(setup); await sleep(400);
    await compose('endFirst'); await sleep(350);
    r = await read();
    ok('字落回中间（ab好cd）', r.v === 'ab好cd' && r.s === 3, JSON.stringify(r));

    console.log('\n[3] 点中间后 250ms 内马上打中文：last 记在末尾也不许进末尾');
    await ev(setup); await sleep(500);
    await ev(`(function(){
      var i=document.querySelector('#cxInput');
      i.setSelectionRange(4,4);       /* last 记成末尾（点之前的位置） */
      ['pointerdown','pointerup'].forEach(function(n){ i.dispatchEvent(new PointerEvent(n,{bubbles:true,cancelable:true,pointerType:'touch',pointerId:1,clientX:10,clientY:10})); });
      i.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
      i.setSelectionRange(2,2);       /* 平台随后把光标摆到中间 */
      return true;
    })()`);
    await sleep(80);
    await ev(`(function(){var i=document.querySelector('#cxInput');i.setSelectionRange(4,4);return true})()`);  /* 这一拍又甩到末尾 */
    await compose('normal'); await sleep(350);
    r = await read();
    ok('组词仍从中间起笔（ab好cd）', r.v === 'ab好cd' && r.s === 3, JSON.stringify(r));

    console.log('\n[4] 反向：正当的句尾组词一个字都不许搬');
    await ev(`(function(){var i=document.querySelector('#cxInput');i.value='abcd';i.setSelectionRange(4,4);return true})()`);
    await sleep(400);
    await ev(`(function(){
      var i=document.querySelector('#cxInput');
      var news=i.value+'好';
      i.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,cancelable:true,data:''}));
      i.value=news; i.setSelectionRange(news.length,news.length);
      i.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertCompositionText',data:'好',isComposing:true}));
      i.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,cancelable:true,data:'好'}));
      i.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:'好'}));
      return true;
    })()`);
    await sleep(350);
    r = await read();
    ok('句尾组词留在句尾（abcd好 / 5）', r.v === 'abcd好' && r.s === 5, JSON.stringify(r));

    console.log('\n[5] 反向：先在中间点一下就又点到末尾（新的那份在末尾）→ 停在末尾');
    await ev(setup); await sleep(500);
    await ev(`(function(){
      var i=document.querySelector('#cxInput');
      i.setSelectionRange(2,2);
      ['pointerdown','pointerup'].forEach(function(n){ i.dispatchEvent(new PointerEvent(n,{bubbles:true,cancelable:true,pointerType:'touch',pointerId:1})) });
      i.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
      i.setSelectionRange(4,4);
      ['pointerdown','pointerup'].forEach(function(n){ i.dispatchEvent(new PointerEvent(n,{bubbles:true,cancelable:true,pointerType:'touch',pointerId:1})) });
      i.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
      return true;
    })()`);
    await sleep(120);
    await compose('normal'); await sleep(350);
    r = await read();
    ok('人真的点在末尾：字留在末尾（abcd好 / 5）', r.v === 'abcd好' && r.s === 5, JSON.stringify(r));

    console.log('\n[6] 反向：数字在中间直接插（非组词）原样不动');
    await ev(setup); await sleep(400);
    await ev(`(function(){
      var i=document.querySelector('#cxInput');
      var news='ab7cd';
      i.value=news; i.setSelectionRange(3,3);
      i.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:'7'}));
      return true;
    })()`);
    await sleep(300);
    r = await read();
    ok('中间插数字仍是 ab7cd / 3', r.v === 'ab7cd' && r.s === 3, JSON.stringify(r));

    console.log('\n[7] 零异常');
    ok('无运行时异常', errs.length === 0, errs.slice(0, 2).join(' | '));
  } catch (e) {
    fail++; console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n' + '='.repeat(52));
  console.log(`结果：${pass} PASS / ${fail} FAIL`);
  console.log('='.repeat(52) + '\n');
  process.exitCode = fail ? 1 : 0;
})();
