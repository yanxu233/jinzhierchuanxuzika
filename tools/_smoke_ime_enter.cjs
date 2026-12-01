/* ===========================================================
   _smoke_ime_enter.cjs — 组词时按回车不许「误发送/误跳转」
   跑法：node tools/_smoke_ime_enter.cjs（自起 8813）

   2026-11-29 同类排查第二层：安卓输入法选候选字那一下会派 Enter，
   个别 WebView 还报成 keyCode 229。聊天输入／今日留言／聊天搜索
   三处原来只认 e.key==='Enter' 就直接发/跳，半句话会被提前寄出去。
   本量具派合成 keydown（isComposing、keyCode 229）逐处验：
     · 组词中的回车：什么都不发生
     · 229 的回车：什么都不发生
     · 真回车：照旧发送/跳转（正向对照）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8813, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ime-enter-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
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
      if (m.method === 'Runtime.exceptionThrown') errs.push(JSON.stringify(m.params).slice(0, 180));
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || JSON.stringify(r.result.exceptionDetails).slice(0, 300));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    await sleep(2200);
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');
      try{XZ.confirmClose&&XZ.confirmClose();}catch(e){}
      document.querySelectorAll('.hello,.flakes').forEach(function(h){h.remove();});
      return 1;})()`);
    await sleep(900);

    /* 合成 keydown：把 isComposing/keyCode 直接钉在事件对象上（Chrome 的 KeyboardEventInit
       不总能带这两个字段），量的是 app 的判据而不是浏览器的事件构造器。 */
    await ev(`window.__imeKey = function(sel, mode){
      var el = document.querySelector(sel);
      if (!el) return 'MISS';
      var e = new KeyboardEvent('keydown', {key:'Enter', bubbles:true, cancelable:true});
      Object.defineProperty(e, 'isComposing', {get:function(){return mode==='composing';}});
      Object.defineProperty(e, 'keyCode', {get:function(){return mode==='229'?229:13;}});
      el.dispatchEvent(e);
      return e.defaultPrevented ? 'prevented' : 'pass';
    }; 1`);

    console.log('\n[1] 聊天输入');
    await ev(`(function(){var i=document.querySelector('#cxInput'); i.focus(); i.value='半句话'; return 1;})()`);
    const c0 = await ev('XZ.chat().msgs.length');
    let r = await ev(`window.__imeKey('#cxInput','composing')`);
    let c1 = await ev('XZ.chat().msgs.length');
    ok('组词中的回车不发送', c1 === c0, 'before=' + c0 + ' after=' + c1 + ' event=' + r);
    r = await ev(`window.__imeKey('#cxInput','229')`);
    let c2 = await ev('XZ.chat().msgs.length');
    ok('keyCode 229 的回车不发送', c2 === c0, 'after=' + c2 + ' event=' + r);
    r = await ev(`window.__imeKey('#cxInput','plain')`);
    let c3 = await ev('XZ.chat().msgs.length');
    ok('真回车照旧发一条', c3 === c0 + 1, 'after=' + c3 + ' event=' + r);

    console.log('\n[2] 今日留言');
    await ev(`(function(){ XZ.go('profile'); return 1; })()`);
    await sleep(900);
    await ev(`(function(){ XZ.openDailyMsg(XZ.contactId()); return 1; })()`);
    await sleep(700);
    const hasDm = await ev(`!!document.querySelector('#dmText')`);
    if (!hasDm) {
      console.log('  SKIP  今日留言：面板没开出来');
    } else {
      await ev(`(function(){var i=document.querySelector('#dmText'); i.focus(); i.value='回半句'; return 1;})()`);
      const m0 = await ev(`document.querySelectorAll('#dmThread .dm-row.me').length`);
      await ev(`window.__imeKey('#dmText','composing')`);
      const m1 = await ev(`document.querySelectorAll('#dmThread .dm-row.me').length`);
      ok('组词中的回车不回话', m1 === m0, 'before=' + m0 + ' after=' + m1);
      await ev(`window.__imeKey('#dmText','229')`);
      const m2 = await ev(`document.querySelectorAll('#dmThread .dm-row.me').length`);
      ok('keyCode 229 的回车不回话', m2 === m0, 'after=' + m2);
      await ev(`window.__imeKey('#dmText','plain')`);
      const m3 = await ev(`document.querySelectorAll('#dmThread .dm-row.me').length`);
      ok('真回车照旧回一句', m3 === m0 + 1, 'after=' + m3);
    }

    console.log('\n[3] 聊天搜索');
    await ev(`(function(){ try{XZ.closeSheet();}catch(e){} XZ.openChatSearch(XZ.contactId()); return 1; })()`);
    await sleep(700);
    const hasCs = await ev(`!!document.querySelector('#csQ')`);
    if (!hasCs) {
      console.log('  SKIP  聊天搜索：面板没开出来');
    } else {
      /* 取刚发那句里的两个字做关键词，保证有命中 */
      await ev(`(function(){var i=document.querySelector('#csQ'); i.focus(); i.value='半句';
        i.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`);
      await sleep(350);
      await ev(`window.__imeKey('#csQ','composing')`);
      ok('组词中的回车不跳走', await ev(`!!document.querySelector('#csQ')`));
      await ev(`window.__imeKey('#csQ','229')`);
      ok('keyCode 229 的回车不跳走', await ev(`!!document.querySelector('#csQ')`));
      await ev(`window.__imeKey('#csQ','plain')`);
      await sleep(200);
      ok('真回车照旧跳到命中', await ev(`!document.querySelector('#csQ')`));
    }

    console.log('\n[4] 控制台');
    ok('全程无 JS 异常', errs.length === 0, errs.slice(0, 2).join(' | '));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.log('异常：' + (e && e.message));
    process.exitCode = 1;
  } finally { try { if (ws) ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} }
})();
