/* ===========================================================
   _smoke_num_input.cjs — 全站数字输入框换血：type=number → text+inputmode
   跑法：node tools/_smoke_num_input.cjs（自起 8876）

   2026-12-03 用户报（iQOO Neo 7 APK + 手机浏览器都有）：时间类数字框
   输 15 显示 51、输 1440 显示 0441，「弹出去又是 15」。桌面 CDP 探针
   _scratch/probe_num_reverse.cjs 复现：input[type=number] 的选区 API
   整个是废的（selectionStart 恒 null、setSelectionRange 抛
   InvalidStateError），IME/文本插入路径拿不到插入点，新字一律落在
   开头——**值真的倒序**（改前：insertText 输 15 → value "51"、
   输 1440 → value "0441"；改后："15"/"1440"）。unity-webview #1132
   红米同款。修法＝core.js 换血段：落到 DOM 的 number 一律改
   type=text + inputmode=decimal，钳制本来就在各 change 回调里。

   判据：
   A. 首屏后 document 里一只 input[type=number] 都不剩。
   B. 动态插入 number → 下一拍变 text+inputmode（observer 活着）。
   C. 反向对照①：detached 的 number 不被转换（证明转换发生在入树那刻，
      不是 number 天生变 text）；②：text/search 输入框不被误伤。
   D. 行为：askDelayNum 真打字 15 → "15" 且选区在末尾（改前是 "51"）。
   E. 业务没断：出题卷自定义 3 分钟照旧钳制落 pref。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8876, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-num-input-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  ok('[静态] core.js 有换血段（scanRoot + observer + inputmode）',
    coreSrc.indexOf('数字输入框换血') >= 0 &&
    /input\[type="number"\]/.test(coreSrc) &&
    coreSrc.indexOf("setAttribute('inputmode'") >= 0);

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
    /* 别连到 Chrome 自己的扩展页（audio.html 也是 type=page，随机排在前面＝假红「XZ is not defined」） */
    const __pages = (list || []).filter(t => t.type === 'page' && String(t.url || '').indexOf('chrome-extension://') !== 0);
    const page = __pages[__pages.length - 1] || (list || []).find(t => t.type === 'page');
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
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    await sleep(2200);
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');return 1;})()`);
    await sleep(400);

    console.log('\n[A] 首屏');
    ok('全站没有一只 input[type=number] 剩下',
      (await ev(`document.querySelectorAll('input[type="number"]').length`)) === 0,
      'left=' + await ev(`document.querySelectorAll('input[type="number"]').length`));

    console.log('\n[B] 动态插入（observer 主力）');
    await ev(`(function(){
      var i = document.createElement('input');
      i.type = 'number'; i.id = 'numProbeDyn'; i.value = '7';
      document.body.appendChild(i);
      var d = document.createElement('input');
      d.type = 'text'; d.id = 'numProbeTxt';
      document.body.appendChild(d);
      return 1;
    })()`);
    await sleep(250);
    ok('插入的 number 下一拍变成 text',
      (await ev(`(document.getElementById('numProbeDyn')||{}).type`)) === 'text');
    ok('inputmode 补上了 decimal（数字键盘照旧）',
      (await ev(`(document.getElementById('numProbeDyn')||{}).getAttribute('inputmode')`)) === 'decimal');
    ok('原 value 不丢', (await ev(`(document.getElementById('numProbeDyn')||{}).value`)) === '7');

    console.log('\n[C] 反向对照');
    ok('detached 的 number 不被转换（转换只发生在入树那一刻，不是天生的）',
      (await ev(`(function(){var i=document.createElement('input');i.type='number';return i.type;})()`)) === 'number');
    ok('text 输入框不被误伤',
      (await ev(`(document.getElementById('numProbeTxt')||{}).type`)) === 'text' &&
      !(await ev(`(document.getElementById('numProbeTxt')||{}).getAttribute('inputmode')`)));
    ok('search 输入框不被误伤',
      (await ev(`(function(){
        var s=document.createElement('input'); s.type='search'; s.id='numProbeS';
        document.body.appendChild(s); return s.type;
      })()`)) === 'search');

    console.log('\n[D] 行为：出题卷数字格真打字（改前 insertText 输 15 落 "51"）');
    await ev(`XZ.Ask.open(); 1`);
    await sleep(600);
    await ev(`(function(){
      var seg = document.getElementById('askDelayMode');
      var btns = seg.querySelectorAll('button');
      if (btns[1]) btns[1].click();
      return 1;
    })()`);
    await sleep(300);
    ok('#askDelayNum 已换血（type=text）',
      (await ev(`(document.getElementById('askDelayNum')||{}).type`)) === 'text');
    await ev(`(function(){var i=document.getElementById('askDelayNum'); i.focus(); i.value=''; return 1;})()`);
    for (const ch of ['1', '5']) { await send('Input.insertText', { text: ch }); await sleep(90); }
    await sleep(250);
    const d = JSON.parse(await ev(`(function(){var i=document.getElementById('askDelayNum');
      return JSON.stringify({v:i.value,s:i.selectionStart,e:i.selectionEnd});})()`));
    ok('输 15 落 "15"（不再倒序）', d.v === '15', JSON.stringify(d));
    ok('选区 API 可用且停在末尾（改前恒 null）', d.s === 2 && d.e === 2, 's=' + d.s + ' e=' + d.e);
    await ev(`(function(){var i=document.getElementById('askDelayNum'); i.focus(); i.value=''; return 1;})()`);
    for (const ch of ['1', '4', '4', '0']) { await send('Input.insertText', { text: ch }); await sleep(70); }
    await sleep(250);
    ok('输 1440 落 "1440"',
      (await ev(`document.getElementById('askDelayNum').value`)) === '1440');

    console.log('\n[E] 业务没断：自定义 3 分钟照旧钳制落 pref');
    const prefRaw = await ev(`(function(){
      XZ.Ask.open();
      var bd = document.querySelector('.sheet-bd');
      bd.querySelector('#askDelayMode [data-mode="custom"]').click();
      bd.querySelector('#askCustUnit [data-unit="m"]').click();
      var n = bd.querySelector('#askDelayNum');
      n.value = '3';
      n.dispatchEvent(new Event('change', { bubbles: true }));
      var q = bd.querySelector('#askQ');
      q.value = '换血后照旧';
      q.dispatchEvent(new Event('input', { bubbles: true }));
      window.__setOpts = function (arr) {
        var re = bd.querySelector('#askRows');
        while (re.querySelectorAll('.ask-row-in').length < arr.length) bd.querySelector('#askAddRow').click();
        var ins = re.querySelectorAll('.ask-row-in');
        for (var i = 0; i < arr.length; i++) {
          ins[i].value = arr[i];
          ins[i].dispatchEvent(new Event('input', { bubbles: true }));
        }
      };
      __setOpts(['记得', '忘了']);
      document.querySelector('#askGo').click();
      var ms = XZ.chat().msgs;
      var m = ms[ms.length - 1];
      return JSON.stringify({ pref: XZ.askPref(), sent: !!(m && m.t) });
    })()`);
    const prefOut = JSON.parse(prefRaw || '{}');
    ok('3 分钟落 pref（num=3, unit=m）',
      prefOut.pref && prefOut.pref.num === 3 && prefOut.pref.unit === 'm', prefRaw);
    ok('题发出去了', prefOut.sent === true, prefRaw);

    console.log('\n[F] 控制台');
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
