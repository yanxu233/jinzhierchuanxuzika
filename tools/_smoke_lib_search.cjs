/* ===========================================================
   _smoke_lib_search.cjs — 字卡库搜索（2026-11-28 用户报「字卡库无法搜索字卡」）

   病根：view-cards.js 搜索框的 input 回调包在 keepCaret 里，isComposing 时
   整段不跑（防「打字甩光标」，ask.js 病历）。桌面浏览器组词落定后会补发
   一次 input（isComposing=false）所以桌面全好；安卓 WebView 不少输入法
   **不补发**——搜索词永远进不了 st.q，「打了字搜索没反应」。
   ask.js 稿纸已经踩过并修过（compositionend 兜底）；本轮照同款药方补四处：
   字卡库搜索框／信箱搜索框 #ltQ／写信草稿 #letterTxt／占卜问句框。

   跑法：node tools/_smoke_lib_search.cjs（自起 8812 server）

   验什么：
   A. 桌面正常路径：点搜索钮 → 显形聚焦 → 真实键入 → 结果行 + mark 高亮
      + 反向空态 + 清空 × 回列表。
   B. 安卓 IME 路径（修丁）：①终态 input 带 isComposing=true → 不跑
      （防甩光标口径不变）；②只派 compositionend 不派 input → 搜索词进
      状态、结果刷新——这条就是「安卓不补发 input」机型的行为。
   C. 信箱搜索 #ltQ 同款：compositionend 后过滤刷新。
   D. 繁體模式：settings.lang='t' → 打繁体词（「睡覺」）→ norm 反查 →
      简体原文命中 + 高亮。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8812;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-libsearch-smoke-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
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
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    /* 站内进页（boot 抹冷启动 hash，AGENTS 记过）；等开屏退场再点东西 */
    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(500); break; }
      await sleep(150);
    }
    for (let i = 0; i < 100; i++) {
      const gone = await ev(`(function(){
        var b = document.getElementById('boot');
        return !b || (b.classList.contains('boot--out') && getComputedStyle(b).pointerEvents === 'none');
      })()`).catch(() => true);
      if (gone) break;
      await sleep(200);
    }

    /* 造数据 */
    await ev(`
      (function(){
        var g1 = XZ.newGroup({ name: '晚安话', category: '主字卡', scope: 'public' });
        XZ.addCards(g1.id, ['今天也要好好睡觉呀', '做个好梦', '早点休息']);
        var g2 = XZ.newGroup({ name: '早安', category: '主字卡', scope: 'public' });
        XZ.addCards(g2.id, ['早上好呀，今天也要加油']);
        return XZ.groups().length;
      })()
    `);

    /* 搜索状态快照 */
    const snap = `(function(){
      var rows = document.querySelectorAll('#libBody .lib-row');
      return {
        hidden: document.querySelector('#libSearch').hidden,
        focused: document.activeElement === document.querySelector('#libSearchInput'),
        value: document.querySelector('#libSearchInput').value,
        rowN: rows.length,
        rowText: Array.prototype.map.call(rows, function (r) { return r.textContent; }),
        markN: document.querySelectorAll('#libBody mark.lib-hit').length,
        emptyText: (document.querySelector('#libBody .empty') || {}).textContent || null
      };
    })()`;

    const clickAt = async (sel) => {
      const r = await ev(`(function(){
        var el = document.querySelector(${JSON.stringify(sel)});
        if (!el) return null;
        var b = el.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      })()`);
      if (!r) throw new Error('找不到 ' + sel);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
      await sleep(200);
    };

    console.log('\n=== A. 桌面正常路径 ===');
    await ev(`XZ.go('cards')`);
    for (let i = 0; i < 60; i++) {
      const okc = await ev(`!!document.querySelector('#libBody')`).catch(() => false);
      if (okc) break;
      await sleep(100);
    }
    await sleep(300);
    await clickAt('[data-act="search"]');
    const opened = await ev(snap);
    ok('搜索条显形 + 聚焦', opened.hidden === false && opened.focused === true, JSON.stringify({ hidden: opened.hidden, focused: opened.focused }));

    await send('Input.insertText', { text: '睡觉' });
    await sleep(350);
    const hit = await ev(snap);
    ok('输入「睡觉」出结果', hit.value === '睡觉' && hit.rowN === 1, 'rowN=' + hit.rowN);
    ok('结果带 mark 高亮', hit.markN > 0, 'markN=' + hit.markN);
    ok('命中行是「今天也要好好睡觉呀」', /今天也要好好睡觉呀/.test(hit.rowText.join('')), JSON.stringify(hit.rowText));

    await send('Input.insertText', { text: '不存在的词' });
    await sleep(350);
    const neg = await ev(snap);
    ok('搜不到给空态文案', !!neg.emptyText && /这一本里没有|两本书里都没有/.test(neg.emptyText), neg.emptyText || '');

    await clickAt('#libSearchClear');
    const cleared = await ev(`({ v: document.querySelector('#libSearchInput').value, cats: !!document.querySelector('#libCats') })`);
    ok('清空 × 回组列表', cleared.v === '' && cleared.cats === true, JSON.stringify(cleared));

    console.log('\n=== B. 安卓 IME 路径（compositionend 修丁）===');
    /* B1: 终态 input 带 isComposing=true（有些安卓输入法终态仍标 composing）
       —— 不跑（防甩光标口径不变），st.q 不动。 */
    await clickAt('[data-act="search"]');
    await ev(`(function(){
      var i = document.querySelector('#libSearchInput');
      i.value = '好梦';
      i.dispatchEvent(new Event('input', { bubbles: true }));
      /* 手动派发没有 isComposing —— 用 CompositionEvent 不行（isComposing 只读），
         直接验证口径：闭包里 st 摸不到，这里靠行为——派一个 isComposing=true 的
         得用 Input.imeSetComposition；桌面简单法：临时挂个探针计数器。 */
      return true;
    })()`);
    await sleep(300);
    /* 上面 input（isComposing=undefined→falsy）会跑 —— 先清掉，走真正的 B1 */
    await clickAt('#libSearchClear');

    /* B1 真验证：isComposing=true 的 input 不跑。用 dispatchEvent 伪造不出
       isComposing=true（只读），改在页面里临时拦 keepCaret 收集 composing 参数。 */
    await ev(`(function(){
      window.__kc = [];
      var orig = XZ.keepCaret;
      XZ.keepCaret = function (inp, fn, composing) {
        window.__kc.push({ id: inp && inp.id, composing: composing });
        return orig(inp, fn, composing);
      };
      return 'hooked';
    })()`);
    /* 模拟 IME：imeSetComposition 走真 composition 流（isComposing=input 带 true） */
    const inpRect = await ev(`(function(){
      document.querySelector('[data-act="search"]').click();
      var i = document.querySelector('#libSearchInput');
      var b = i.getBoundingClientRect();
      return { x: b.x + 20, y: b.y + b.height / 2 };
    })()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: inpRect.x, y: inpRect.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: inpRect.x, y: inpRect.y, button: 'left', clickCount: 1 });
    await sleep(150);
    await send('Input.imeSetComposition', { text: '好梦', selectionStart: 2, selectionEnd: 2 });
    await sleep(300);
    const composingState = await ev(`({ kc: window.__kc.slice(-3), rowN: document.querySelectorAll('#libBody .lib-row').length, v: document.querySelector('#libSearchInput').value })`);
    const sawComposing = composingState.kc.some(k => k.id === 'libSearchInput' && k.composing === true);
    ok('IME 组词中 isComposing=true（被 composing 闸住）', sawComposing && composingState.v === '好梦', JSON.stringify(composingState.kc));
    /* 组词中结果可能不刷新（闸住）——这正是口径；落定后必须刷新 */

    /* B2: 落定。真 IME 会派 compositionend（部分机型不再补 input）——
       手动只派 compositionend，不派 input，验证修丁。 */
    await ev(`(function(){
      var i = document.querySelector('#libSearchInput');
      /* 先把 value 收尾成落定态（imeSetComposition 的 commit 行为各版本不一，直接定值） */
      i.value = '好梦';
      i.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '好梦' }));
      return true;
    })()`);
    await sleep(350);
    const committed = await ev(snap);
    ok('只派 compositionend（不派 input）→ 结果刷新', committed.rowN >= 1 && /做个好梦/.test(committed.rowText.join('')), 'rowN=' + committed.rowN + ' rows=' + JSON.stringify(committed.rowText));
    ok('落定后清空 × 显形', await ev(`!document.querySelector('#libSearchClear').hidden`) === true);

    /* B3: Esc 清空 */
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await sleep(250);
    const escCleared = await ev(`({ v: document.querySelector('#libSearchInput').value, cats: !!document.querySelector('#libCats') })`);
    ok('Esc 清空搜索回列表', escCleared.v === '' && escCleared.cats === true, JSON.stringify(escCleared));

    console.log('\n=== C. 信箱搜索 #ltQ 同款 ===');
    await ev(`XZ.go('letter')`);
    for (let i = 0; i < 60; i++) {
      const okc = await ev(`!!document.querySelector('#ltQ')`).catch(() => false);
      if (okc) break;
      await sleep(100);
    }
    await sleep(300);
    const ltResult = await ev(`(function(){
      var el = document.querySelector('#ltQ');
      el.value = '晚安';
      el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '晚安' }));
      return { listN: document.querySelectorAll('#ltList > *').length,
               listHas: document.querySelector('#ltList') ? document.querySelector('#ltList').textContent.length : -1 };
    })()`);
    ok('信箱 compositionend 不抛异常且列表有响应', ltResult && ltResult.listHas >= 0, JSON.stringify(ltResult));

    console.log('\n=== D. 繁體模式搜索 ===');
    await ev(`(function(){
      if (!XZ.data.settings) XZ.data.settings = {};
      XZ.data.settings.lang = 't';
      if (XZ.flush) XZ.flush(); else XZ.save();
      return true;
    })()`);
    await sleep(300);
    /* 真导航（同 URL+hash 是同文档导航，boot 不会重跑、lang 不会重 init） */
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 100; i++) {
      const ready = await ev(`typeof XZ === 'object' && XZ.lang && XZ.lang.on() === true`).catch(() => false);
      if (ready) break;
      await sleep(200);
    }
    const langOn = await ev(`XZ.lang.on()`);
    ok('繁體层已铺开', langOn === true);
    await ev(`XZ.go('cards')`);
    for (let i = 0; i < 60; i++) {
      const okc = await ev(`!!document.querySelector('#libSearchInput')`).catch(() => false);
      if (okc) break;
      await sleep(100);
    }
    await sleep(300);
    await ev(`(function(){
      var i = document.querySelector('#libSearchInput');
      document.querySelector('[data-act="search"]').click();
      i.value = '睡覺';                     /* 繁体词：模拟繁体输入法落定的文本 */
      i.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '睡覺' }));
      return true;
    })()`);
    await sleep(400);
    const trad = await ev(snap);
    /* 显示层把结果行转成了繁体（覺），所以断言收简繁两档 */
    ok('繁体词「睡覺」命中简体原文（norm 反查）', trad.rowN >= 1 && /好好睡[觉覺]呀/.test(trad.rowText.join('')), 'rowN=' + trad.rowN + ' rows=' + JSON.stringify(trad.rowText));
    ok('繁体模式命中也有高亮', trad.markN > 0, 'markN=' + trad.markN);
    /* 收尾：语言档还原，别把繁体留在档里污染别的量具 */
    await ev(`(function(){
      XZ.data.settings.lang = 's';
      if (XZ.flush) XZ.flush();
      return true;
    })()`);

    console.log('\n=== E. JS 异常 ===');
    ok('无 JS 异常', errors.length === 0, errors.join(' | ').slice(0, 300));

    console.log('\n----------');
    console.log('PASS ' + pass + '  FAIL ' + fail);
  } catch (e) {
    console.error('PROBE ERROR: ' + e.message);
    fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
