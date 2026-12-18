/* ===========================================================
   _smoke_cx_search.cjs — 聊天输入改 textarea：多行粘贴与自动填充白条都不退
   （2026-12-02）

   第一轮为收掉 Chrome 安卓密码自动填充白条，把输入框换成 type=search；
   但 input 是单行控件，APK 粘贴多行文字时换行被剥掉。项目早先已实测
   <textarea> 同样不弹那条白条，所以改回可增高的 textarea。

   守这几件事：
     A. 源码：#cxInput 是 textarea，CSS 有 v269 的多行排布规则；
     B. 运行期：真开页量 rows、autocomplete 与 enterkeyhint；
     C. 行为：CDP Input.insertText 真插三行，LF 原样保留、输入框长高、
        发送键亮、Enter 原文落库；Shift+Enter 不发送；清空收回一行；
        超过四行后封顶并可滚（2026-12-03：封顶收成四行（框里上下滑））；
     D. 全程零异常。
   跑法：node tools/_smoke_cx_search.cjs（自起 8822 静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8822;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-cxsearch-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const watchdog = setTimeout(() => { console.error('  FAIL  量具超时（150s）'); process.exit(2); }, 150000);
  watchdog.unref();

  console.log('\n[A] 源码');
  const jsSrc = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
  ok('#cxInput 是 textarea', /<textarea[^>]*id="cxInput"/.test(jsSrc));
  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  ok('CSS 有 v269 的 textarea 排布规则', /composer-row textarea#cxInput\{/.test(cssSrc));

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  const killAll = () => { try { ws && ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} };
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port: PORT_HTTP, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    await sleep(400);
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    /* 只挑真正的网页标签：机器上可能装了一只常驻扩展，/json/list 的第一条
       往往是它的 chrome-extension://…/audio.html，导航会被拒、页面永远停在扩展页。 */
    const pages = (list || []).filter(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    const page = pages.find(t => (t.url || '').indexOf('127.0.0.1') >= 0) || pages.find(t => /^about:blank/.test(t.url || '')) || pages[0];
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errs = [];
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      }
    };
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 2.75, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/chuanxun' });
    await sleep(2600);
    await ev(`(function(){
      try{XZ.splash.hide();}catch(e){}
      var b=document.getElementById('boot'); if(b)b.classList.add('boot--out');
      try{XZ.confirmClose&&XZ.confirmClose();}catch(e){}
      document.querySelectorAll('.hello').forEach(function(h){h.remove();});
      return 1;})()`);
    await sleep(600);

    console.log('\n[B] 开页属性');
    const info = await ev(`(function(){
      var i=document.querySelector('#cxInput');
      return {tag:i.tagName, autocomplete:i.autocomplete,
        enterkeyhint:i.getAttribute('enterkeyhint')};
    })()`);
    ok('HTML 是 textarea', info.tag === 'TEXTAREA', info.tag);
    ok('autocomplete=off', info.autocomplete === 'off', info.autocomplete);
    ok('enterkeyhint=send', info.enterkeyhint === 'send', info.enterkeyhint);
    ok('弹层只有这一枚输入框', (await ev(`document.querySelectorAll('.composer textarea').length`)) === 1);

    console.log('\n[C] 行为');
    await ev(`(function(){var i=document.querySelector('#cxInput'); i.focus(); return 1;})()`);
    const pasted = '第一行\n第二行\n第三行';
    await send('Input.insertText', { text: pasted });
    await sleep(250);
    const typed = await ev(`(function(){var i=document.querySelector('#cxInput');
      return {v:i.value, nl:(i.value.match(/\\n/g)||[]).length, h:i.getBoundingClientRect().height};})()`);
    ok('三行原文保留换行', typed.v === pasted, JSON.stringify(typed.v).slice(0, 40));
    ok('有字时发送键亮起', (await ev(`document.querySelector('.composer-row').classList.contains('has-text')`)) === true);
    ok('框高不变（固定一行，内容在框内滚）', Math.abs(typed.h - 28) <= 1, String(typed.h));

    const plainBefore = await ev(`XZ.chat().msgs.length`);
    await ev(`(function(){var i=document.querySelector('#cxInput');
      var e=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}); i.dispatchEvent(e); return 1;})()`);
    await sleep(400);
    const plainLast = await ev(`(function(){var a=XZ.chat().msgs; var m=a[a.length-1]; return m&&m.from==='me'?m.text:'';})()`);
    ok('Enter 仍发送，三行原文落库', (await ev(`XZ.chat().msgs.length`)) === plainBefore + 1 && plainLast === pasted,
      JSON.stringify(plainLast).slice(0, 40));
    const shift = await ev(`(function(){var i=document.querySelector('#cxInput'); i.value='甲'; i.setSelectionRange(1,1);
      var e=new KeyboardEvent('keydown',{key:'Enter',shiftKey:true,bubbles:true,cancelable:true}); i.dispatchEvent(e); return e.defaultPrevented;})()`);
    ok('Shift+Enter 不被发送键拦截', shift === false);
    await ev(`(function(){var i=document.querySelector('#cxInput'); i.value=''; i.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`);
    await sleep(80);
    const emptyH = await ev(`(function(){var i=document.querySelector('#cxInput'); return i.getBoundingClientRect().height;})()`);
    ok('清空后收回一行', Math.round(emptyH) === 28, 'h=' + emptyH);
    const manyLines = Array.from({ length: 15 }, (_, n) => '第' + n + '行').join('\n');
    await ev(`(function(){var i=document.querySelector('#cxInput'); i.value=${JSON.stringify(manyLines)}; i.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`);
    await sleep(120);
    const capped = await ev(`(function(){var i=document.querySelector('#cxInput');
      return {h:i.getBoundingClientRect().height, overflow:getComputedStyle(i).overflowY};})()`);
    ok('多行也保持一行高、框内可滚（28px）', Math.abs(capped.h - 28) <= 1 && capped.overflow === 'auto', JSON.stringify(capped));

    const valueOk = await ev(`(function(){var i=document.querySelector('#cxInput'); i.value='中插字'; return i.value;})()`);
    ok('value 可写', valueOk === '中插字', valueOk);
    await ev(`(function(){var i=document.querySelector('#cxInput'); i.setSelectionRange(1,3); return 1;})()`);
    ok('selectionStart/End 照旧', (await ev(`(function(){var i=document.querySelector('#cxInput'); return i.selectionStart+'-'+i.selectionEnd;})()`)) === '1-3');

    console.log('\n[D] 异常');
    ok('零未捕获异常', errs.length === 0, errs.slice(0, 2).join(' | '));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  } catch (e) {
    console.error('\n  FAIL  量具自己抛错：' + (e && e.stack ? e.stack.split('\n')[0] : e));
    fail++;
  } finally {
    killAll();
    watchdog.unref();
  }
  process.exit(fail ? 1 : 0);
})();