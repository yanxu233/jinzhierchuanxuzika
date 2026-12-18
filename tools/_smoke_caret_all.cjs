/* ===========================================================
   _smoke_caret_all.cjs — 全站输入框「中间插字」体检
   跑法：node tools/_smoke_caret_all.cjs（自起 8809）

   背景（2026-11-29 用户复报聊天输入栏后做的同类排查）：
   安卓 WebView 会在 input 回调**之后**把光标甩到 value 末尾。
   本量具装一台「每次 input 后下一帧甩光标」的模拟 WebView，
   逐页逐框：值设成 abcd、光标放 2、打 X 再打 Y，
   结果必须是 abXYcd（第二字仍落在光标处）。

   覆盖：聊天输入／聊天搜索／红包金额／商场搜索／外卖搜索／
        状态字卡库搜索／日程字卡库搜索／字卡库搜索／信箱搜索／
        占卜问句／牌意图鉴／周边商店搜索／自己调 CSS。
   缺页/缺框记 SKIP 不算红（入口被并行会话拆掉的，不赖这一支）。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8809, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-caret-all-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0, skip = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function skipped(name, why) { skip++; console.log('  SKIP  ' + name + (why ? '  ' + why : '')); }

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
      if (m.method === 'Runtime.exceptionThrown') errs.push(JSON.stringify(m.params).slice(0, 180));
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const typeText = async (t) => { for (const ch of t) { await send('Input.insertText', { text: ch }); await sleep(90); } };
    const click = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      await sleep(120);
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    await sleep(2200);
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');return 1;})()`);
    await sleep(900);
    await ev(`(function(){
      try{ if(XZ.confirmClose) XZ.confirmClose(); }catch(e){}
      document.querySelectorAll('.hello,.flakes').forEach(function(h){h.remove();});
      try{document.getAnimations().forEach(function(a){ if(a.finish) try{a.finish();}catch(e){} });}catch(e){}
      /* 模拟 WebView：任何 input 事件之后，下一帧把光标甩到末尾（在 app 回调之后）。 */
      window.__throws = 0;
      document.addEventListener('input', function(e){
        var el = e.target;
        if (!el || !(el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
        requestAnimationFrame(function(){
          if (document.activeElement !== el) return;
          window.__throws++;
          try { el.setSelectionRange(el.value.length, el.value.length); } catch(e){}
        });
      });
      return 1;
    })()`);

    async function goHome() {
      await ev(`(function(){ try{ if(XZ.closeSheet) XZ.closeSheet(); }catch(e){}
        try{ if(XZ.go) XZ.go('home'); }catch(e){} return 1; })()`);
      await sleep(650);
    }

    async function probe(label, sel, openScript, seed, insert) {
      console.log('\n[' + label + '] ' + sel);
      if (openScript) { await ev(openScript); await sleep(750); }
      const has = await ev(`!!document.querySelector(${JSON.stringify(sel)})`);
      if (!has) { skipped(label + '：找不到 ' + sel); await goHome(); return; }
      const el = JSON.stringify(sel);
      const pre = await ev(`(function(){
        var el=document.querySelector(${el}); var r=el.getBoundingClientRect();
        return {w:+r.width.toFixed(1), h:+r.height.toFixed(1)};
      })()`);
      const info = await ev(`(function(){
        var el=document.querySelector(${el});
        el.focus(); el.value=${JSON.stringify(seed)};
        el.setSelectionRange(2,2);
        window.__throws=0;
        var r=el.getBoundingClientRect();
        var q=function(s){var n=document.querySelector(s);return n?+n.getBoundingClientRect().width.toFixed(1):-1;};
        return {w:+r.width.toFixed(1), h:+r.height.toFixed(1),
          aux:{line1:q('.shop-line1'),rl:q('.shop-resultline'),cnt:q('[data-shop-count]'),
               vw:document.documentElement.clientWidth, app:q('.app')}};
      })()`);
      await sleep(120);
      await typeText(insert[0]);
      await sleep(220);              /* 让 keepCaret 的 120ms 补拍先跑 */
      await typeText(insert[1]);
      await sleep(320);
      const st = await ev(`(function(){
        var el=document.querySelector(${el});
        var q=function(s){var n=document.querySelector(s);return n?+n.getBoundingClientRect().width.toFixed(1):-1;};
        return { v:el.value, ss:el.selectionStart, w:+el.getBoundingClientRect().width.toFixed(1),
          h:+el.getBoundingClientRect().height.toFixed(1), throws:window.__throws,
          aux:{line1:q('.shop-line1'),rl:q('.shop-resultline'),cnt:q('[data-shop-count]'),
               vw:document.documentElement.clientWidth} };
      })()`);
      const want = seed.slice(0, 2) + insert[0] + insert[1] + seed.slice(2);
      ok(label + '：聚焦不改盒子', pre.w === info.w && pre.h === info.h,
        pre.w + 'x' + pre.h + ' → ' + info.w + 'x' + info.h);
      ok(label + '：第二字落在光标处', st.v === want, 'got=' + JSON.stringify(st.v) + ' want=' + JSON.stringify(want));
      /* 聊天输入有字时会露出「↵ / 写长文」两枚工具钮（v288 起固定一行 28px）：
         盒子让出的宽应正好等于工具钮的宽——临时摘掉工具钮，宽必须回到空框那一档。
         其余输入框仍守「聚焦/打字不改盒子」。 */
      if (label === '聊天输入') {
        const w0 = await ev(`(function(){var s=document.createElement('style');s.id='caHideTools';s.textContent='.composer-row .cx-tool{display:none!important}';document.head.appendChild(s);var el=document.querySelector('#cxInput');var w=+el.getBoundingClientRect().width.toFixed(1);s.remove();return w;})()`);
        ok(label + '：有字时让出的宽＝工具钮宽（摘掉工具钮即复原）', Math.abs(w0 - info.w) <= 1, 'w0=' + w0 + ' 空框=' + info.w);
        ok(label + '：有字时固定一行 28px', st.h === 28, 'h=' + st.h);
      } else {
        ok(label + '：聚焦框宽高不变', st.w === info.w && st.h === info.h,
          info.w + 'x' + info.h + ' → ' + st.w + 'x' + st.h + (st.aux && st.aux.line1 > 0 ? ' before=' + JSON.stringify(info.aux) + ' after=' + JSON.stringify(st.aux) : ''));
      }
      ok(label + '：模拟甩光标确实发生', st.throws >= 1, 'throws=' + st.throws);
      await goHome();
    }

    /* --- 聊天输入 --- */
    await probe('聊天输入', '#cxInput', null, 'abcd', ['X', 'Y']);

    /* --- 聊天搜索 --- */
    await probe('聊天搜索', '#csQ', `(function(){ XZ.openChatSearch(XZ.contactId()); return 1; })()`, 'abcd', ['X', 'Y']);

    /* --- 红包金额（只收数字，用数字串） --- */
    await probe('红包金额', '#rpAmt', `(function(){
      var b=document.querySelector('.cx-nav [data-act="rp"]')||document.querySelector('[data-act="rp"]');
      if(b) b.click(); return 1; })()`, '1234', ['5', '6']);

    /* --- 商场搜索 --- */
    await probe('商场搜索', '#gfQ', `(function(){
      var b=document.querySelector('.cx-nav [data-act="gift"]')||document.querySelector('[data-act="gift"]');
      if(b) b.click(); return 1; })()`, 'abcd', ['X', 'Y']);

    /* --- 外卖搜索（先开搜索框） --- */
    await probe('外卖搜索', '#wmQ', `(function(){
      var b=document.querySelector('.cx-nav [data-act="takeout"]')||document.querySelector('[data-act="takeout"]');
      if(b) b.click();
      setTimeout(function(){ var s=document.querySelector('[data-act="wm-search"]'); if(s) s.click(); }, 400);
      return 1; })()`, 'abcd', ['X', 'Y']);

    /* --- 状态字卡库搜索（2026-12-04 起搜索收进放大镜，先点开） --- */
    await probe('状态字卡库搜索', '#stgSearch', `(function(){
      XZ.openCardLib('status');
      var b = document.querySelector('#stgSearchBtn');
      if (b) b.click();
      return 1;
    })()`, 'abcd', ['X', 'Y']);

    /* --- 日程字卡库搜索（同上） --- */
    await probe('日程字卡库搜索', '#dlSearch', `(function(){
      XZ.openDlLib();
      var b = document.querySelector('#dlSearchBtn');
      if (b) b.click();
      return 1;
    })()`, 'abcd', ['X', 'Y']);

    /* --- 字卡库搜索 --- */
    await probe('字卡库搜索', '#libSearchInput', `(function(){ XZ.go('cards');
      setTimeout(function(){ var b=document.querySelector('[data-act="search"]'); if(b) b.click(); }, 350);
      return 1; })()`, 'abcd', ['X', 'Y']);

    /* --- 信箱搜索 --- */
    await probe('信箱搜索', '#ltQ', `(function(){ XZ.go('letter'); return 1; })()`, 'abcd', ['X', 'Y']);

    /* --- 信纸 --- */
    await probe('信纸', '#letterTxt', `(function(){ XZ.go('letter'); return 1; })()`, 'abcd', ['X', 'Y']);

    /* --- 占卜问句 --- */
    await probe('占卜问句', '#dvAsk', `(function(){ XZ.go('divine'); return 1; })()`, 'abcd', ['X', 'Y']);

    /* --- 牌意图鉴搜索 --- */
    await probe('牌意图鉴搜索', '#dvDxQ', `(function(){ XZ.go('divine');
      setTimeout(function(){ var b=document.querySelector('[data-act="dex"]'); if(b) b.click(); }, 350);
      return 1; })()`, 'abcd', ['X', 'Y']);

    /* --- 周边商店搜索（2026-12-01 周边退场，这一段随之撤掉） --- */

    /* --- 自己调 CSS --- */
    await probe('自己调 CSS', '#ucCode', `(function(){ XZ.openBeautySettings('user'); return 1; })()`, 'abcd', ['X', 'Y']);

    console.log('\n[控制台]');
    ok('全程无 JS 异常', errs.length === 0, errs.slice(0, 2).join(' | '));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL / ' + skip + ' SKIP');
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.log('异常：' + (e && e.message));
    process.exitCode = 1;
  } finally { try { if (ws) ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} }
})();
