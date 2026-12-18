/* ===========================================================
   _smoke_cx_caret.cjs — 聊天输入栏：中间插字落在光标处
   跑法：node tools/_smoke_cx_caret.cjs（自起 8807）

   2026-11-29 用户报（APK）：「输入栏还是没法自由插入文字，输入总是被强制
   显示到最末」。桌面量不出病：v158 之后两态宽度恒定为 0。可安卓 WebView 的
   输入法会在 input 回调**之后**把光标甩到 value 末尾（v142/v158 那套病历）。

   本量具装一台「每次 input 之后下一帧把光标甩到末尾」的模拟 WebView，验：
   A. 打字时聚焦输入框宽高一个数都不变（v158 的根）。
   B. 点输入框本体不再二次 focus()，光标停在点的位置（本次修的推手）。
   C. 点输入行留白仍能把键盘请出来（老功能不许退）。
   D. 模拟 WebView 在场：字中间插两个字，第二字仍落在光标处；
      反向对照——把 keepCaret 换回「不补拍」的旧行为，第二字必须跑到末尾。
   E. 中文组词提交后落点也对，光标停在词后。
   F. 「发送」亮起状态照旧（input 回调没被组词闸吃掉）。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8807, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-cx-caret-' + Date.now());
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
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const click = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      await sleep(120);
    };
    const typeText = async (t) => { for (const ch of t) { await send('Input.insertText', { text: ch }); await sleep(90); } };
    const read = () => ev(`(function(){
      var i=document.querySelector('#cxInput'); var r=i.getBoundingClientRect();
      /* 2026-12-04：有字才露的工具钮（「↵」/「写长文」）会占走输入框的宽，
         量具原来拿「两态等宽」判，撞上这个口径必红。这里把那一组量的宽一并带出去，
         判据改成「输入框 + 工具钮 = 原来那条宽」（见 [1]）。 */
      var tw = 0, cb = document.querySelectorAll('.composer-row .cx-tool');
      for (var k = 0; k < cb.length; k++) {
        var br = cb[k].getBoundingClientRect();
        if (br.width > 0) tw += br.width + 6;   /* 6px＝.composer-row 的 gap */
      }
      var row = document.querySelector('.composer-row');
      return { v:i.value, ss:i.selectionStart, se:i.selectionEnd,
        w:+r.width.toFixed(1), h:+r.height.toFixed(1), l:Math.round(r.left), t:Math.round(r.top),
        tools:Math.round(tw * 10) / 10,
        rowH:+row.getBoundingClientRect().height.toFixed(1),
        focus:document.activeElement===i,
        hasText:!!document.querySelector('.composer-row.has-text'),
        sendOn:!!document.querySelector('#cxSend.on') };
    })()`);

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    await sleep(2200);
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');return 1;})()`);
    await sleep(900);
    await ev(`(function(){
      try{ if(XZ.confirmClose) XZ.confirmClose(); }catch(e){}
      document.querySelectorAll('.hello,.flakes').forEach(function(h){h.remove();});
      try{document.getAnimations().forEach(function(a){ if(a.finish) try{a.finish();}catch(e){} });}catch(e){}
      return 1;
    })()`);

    /* 夜里 23 点后开机会弹「要不要开免打扰」的 .confirm，整块盖住底栏——
       点击全落在它上面（2026-11-29 23:xx 实抓 elementFromPoint=DIV.confirm）。
       本量具不测它，点「先不用」清掉再跑点击段。 */
    const clearConfirm = () => ev(`(function(){
      var c=document.querySelector('.confirm'); if(!c) return 0;
      var b=c.querySelector('[data-r="off"]') || c.querySelector('.pbtn, button');
      if(b) b.click(); else c.remove();
      return 1;
    })()`);
    await clearConfirm();

    console.log('\n[0] 聊天输入栏在位');
    ok('#cxInput 找得到', await ev(`!!document.querySelector('#cxInput')`));

    /* 模拟 WebView：每次 input 事件的下一帧把光标甩到 value 末尾。
       监听器注册在 app 之后（同相位后跑），所以它排在 app 回调之后。
       window.__throwCaret 控制开关，反向对照与组词段要关/开。 */
    await ev(`(function(){
      window.__throwCaret = true; window.__throws = 0;
      var inp = document.querySelector('#cxInput');
      inp.addEventListener('input', function(){
        if (!window.__throwCaret) return;
        requestAnimationFrame(function(){
          if (document.activeElement !== inp) return;
          window.__throws++;
          try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch(e){}
        });
      });
      var orig = inp.focus;
      window.__focusCalls = 0; window.__focusStacks = [];
      inp.focus = function(){ window.__focusCalls++;
        try { window.__focusStacks.push((new Error()).stack.split(String.fromCharCode(10)).slice(2,5).join(' | ')); } catch(e){}
        return orig.apply(inp, arguments); };
      window.__restoreCaret = XZ.keepCaret;
      return 1;
    })()`);

    console.log('\n[1] 打字：底栏不跳、输入框钉死一行高（2026-12-03 定稿口径）');
    await ev(`(function(){var i=document.querySelector('#cxInput'); i.focus(); i.value=''; i.setSelectionRange(0,0); return 1;})()`);
    let r0 = await read();
    await typeText('abcd');
    let r1 = await read();
    /* 老口径是「聚焦框两态宽高完全相等」（v158）。2026-12-03 起两件事变了：
       ① 有字才露「↵／写长文」两枚工具钮（占走输入框的宽，这是有意的）；
       ② 输入框固定一行高 28px（框内滚，永不长高）。
       所以这里守三条：底栏本身高度不变、输入框就是 28、宽度只让给那组工具钮。 */
    ok('输入行高度不变（底栏不跳）', r0.rowH === r1.rowH, 'before=' + r0.rowH + ' after=' + r1.rowH);
    ok('输入框钉在一行高 28px', r1.h === 28, 'h=' + r1.h);
    ok('宽度只让给有字才露的工具钮', Math.abs((r1.w + r1.tools) - r0.w) <= 1,
      'before=' + r0.w + ' after=' + r1.w + ' tools=' + r1.tools);
    ok('发送键亮起（input 回调在跑）', r1.hasText && r1.sendOn, 'hasText=' + r1.hasText + ' sendOn=' + r1.sendOn);
    /* 长文也不许把框撑高（「换行把页面拉长」的病根）：三行字仍钉在 28。 */
    const longBox = await ev(`(function(){
      var i=document.querySelector('#cxInput');
      i.value='第一行\\n第二行\\n第三行';
      i.dispatchEvent(new Event('input',{bubbles:true}));
      var r=i.getBoundingClientRect();
      return { h:+r.height.toFixed(1), sh:i.scrollHeight };
    })()`);
    ok('三行字仍钉在 28（框内滚，不长高）', longBox && longBox.h === 28, JSON.stringify(longBox));

    console.log('\n[2] 点输入框本体：不再二次 focus()，光标停在点的位置');
    await ev(`(function(){var i=document.querySelector('#cxInput'); i.value='Hello world'; i.setSelectionRange(11,11); return 1;})()`);
    await ev(`document.querySelector('#cxInput').focus(); 1`);
    await sleep(80);
    await ev(`window.__focusCalls=0; 1`);
    await clearConfirm();
    let rr = await read();
    await click(rr.l + 52, rr.t + 16);
    let r2 = await read();
    ok('点击后光标不在末尾（3~9）', r2.ss >= 3 && r2.ss <= 9, 'ss=' + r2.ss + ' v=' + JSON.stringify(r2.v));
    const fc = await ev('window.__focusCalls');
    ok('行 click 不再调 input.focus()', fc === 0, 'calls=' + fc + ' ' + JSON.stringify(await ev('window.__focusStacks')));

    console.log('\n[3] 点输入行留白仍能聚焦（老功能）');
    await ev(`(function(){var i=document.querySelector('#cxInput'); i.blur(); window.__focusCalls=0; return 1;})()`);
    await sleep(120);
    await clearConfirm();
    const rowBox = await ev(`(function(){var r=document.querySelector('.composer-row').getBoundingClientRect();
      return {l:Math.round(r.left),t:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height)};})()`);
    await click(rowBox.l + Math.round(rowBox.w / 2), rowBox.t + 2);
    let r3 = await read();
    ok('点留白后输入框聚焦', r3.focus === true);
    ok('点留白仍走 focus()', (await ev('window.__focusCalls')) >= 1, 'calls=' + (await ev('window.__focusCalls')));

    console.log('\n[4] 模拟 WebView 甩光标：中间插两个字');
    await ev(`(function(){var i=document.querySelector('#cxInput'); window.__throwCaret=true; i.focus();
      i.value='abcd'; i.setSelectionRange(2,2); return 1;})()`);
    await sleep(120);
    await typeText('X');
    await sleep(200);            /* 让 keepCaret 的 120ms 补拍先跑 */
    await typeText('Y');
    await sleep(320);
    let r4 = await read();
    ok('第二字仍落在光标处（abXYcd）', r4.v === 'abXYcd', JSON.stringify(r4));
    ok('模拟甩光标确实发生过', (await ev('window.__throws')) >= 1, 'throws=' + (await ev('window.__throws')));
    ok('收尾光标停在 Y 后面（4）', r4.ss === 4, 'ss=' + r4.ss);

    console.log('\n[5] 反向对照：keepCaret 换回「不补拍」，第二字必须跑到末尾');
    await ev(`(function(){ XZ.keepCaret = function(inp, fn){ if (fn) fn(); }; return 1; })()`);
    await ev(`(function(){var i=document.querySelector('#cxInput'); window.__throwCaret=true; i.focus();
      i.value='abcd'; i.setSelectionRange(2,2); return 1;})()`);
    await sleep(120);
    await typeText('X');
    await sleep(200);
    await typeText('Y');
    await sleep(320);
    let r5 = await read();
    ok('没有补拍时第二字被甩到末尾（abXcdY）', r5.v === 'abXcdY', JSON.stringify(r5));
    await ev(`(function(){ XZ.keepCaret = window.__restoreCaret; return 1; })()`);

    console.log('\n[6] 中文组词：提交后落点与光标都对');
    await ev(`(function(){var i=document.querySelector('#cxInput'); window.__throwCaret=true; i.focus();
      i.value='abcd'; i.setSelectionRange(2,2); return 1;})()`);
    await sleep(150);
    await send('Input.imeSetComposition', { text: 'hao', selectionStart: 3, selectionEnd: 3 });
    await sleep(180);
    await send('Input.insertText', { text: '好' });
    await sleep(360);
    let r6 = await read();
    ok('组词落在光标处（ab好cd）', r6.v === 'ab好cd', JSON.stringify(r6));
    ok('组词后光标停在词后（3）', r6.ss === 3, 'ss=' + r6.ss);

    console.log('\n[7] 无 JS 异常');
    ok('没有未捕获异常', errs.length === 0, errs.slice(0, 2).join(' '));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.log('异常：' + (e && e.message));
    process.exitCode = 1;
  } finally { try { if (ws) ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} }
})();
