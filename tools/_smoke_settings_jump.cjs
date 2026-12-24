/* ===========================================================
   _smoke_settings_jump.cjs — 设置里改数值不再「屏幕上弹」（2026-12-24）
   用户：「在设置里修改数值时，屏幕会莫名其妙上弹」。
   A 源码：
     ① core.js 数字框换血：focus 后 select() 不再把滚动容器/页面拽走
        （选完立刻还原祖先 scrollTop/Left 与 window.scrollX/Y，下一帧与 120ms 再兜）；
     ② watch.js 权限页「翻字卡动画」数字格/开关就地更新，不整页重建
        （保留正在编辑的输入框与键盘，提示行常驻 #wvpCardTip 只切 hidden）；
     ③ viewport.js 键盘开着时把 iOS 被顶上去的 visualViewport.offsetTop 拉回 0
        （pullRootBack 与停稳两拍都做）。
   B 运行期（真 CDP）：
     ① 权限页改 #wvpCardPct / #wvpCardCool / #wvpCardAuto：节点不重建、焦点不掉、
        滚动位置不动、夹值写回、提示行显隐跟着走、空值不动存档；
     ② 反向对照：把 input.select 改成会拽动祖先 scrollTop，验证 focus 后滚动被还原；
     ③ 回复设置路由页改 #stMin：节点/焦点/滚动位置照旧；
     ④ 沙盒：视觉视口被顶上去（offsetTop>0）且键盘开着 → window.scrollTo(0,0) 被调。
   自起静态服务（随机端口），跑法：node tools/_smoke_settings_jump.cjs
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path'), vm = require('vm');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const SRC_DIR = path.join(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-setjump-' + Date.now());
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
  if (p === '/') p = '/index.html';
  const fp = path.join(SRC_DIR, p);
  if (fp.indexOf(SRC_DIR) !== 0) { res.writeHead(403); res.end(); return; }
  fs.readFile(fp, (e, buf) => {
    if (e) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
    res.end(buf);
  });
});
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(port, p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  console.log('=== 设置里改数值不跳（源码） ===');
  const coreSrc = fs.readFileSync(path.join(SRC_DIR, 'js/core.js'), 'utf8');
  const watchSrc = fs.readFileSync(path.join(SRC_DIR, 'js/watch.js'), 'utf8');
  const vpSrc = fs.readFileSync(path.join(SRC_DIR, 'js/viewport.js'), 'utf8');

  ok('A1 core.js 数字框 select 有滚动护栏（记祖先 scrollTop 并还原 + rAF/120ms 兜）',
    /点进来先全选/.test(coreSrc) &&
    /t\.select\(\);[\s\S]{0,220}put\(\);[\s\S]{0,200}requestAnimationFrame\(put\)[\s\S]{0,80}setTimeout\(put, 120\)/.test(coreSrc) &&
    /window\.scrollX/.test(coreSrc) && /window\.scrollTo\(sx, sy\)/.test(coreSrc));
  ok('A2 watch.js 权限页翻字卡动画提示行常驻 #wvpCardTip',
    /id="wvpCardTip"/.test(watchSrc) && /function cardAnimTipSync\(\)/.test(watchSrc));
  ok('A3 watch.js 权限页数字格/开关改完不再整页 paint()，就地同步提示',
    /wvpCardAuto[\s\S]{0,420}cardAnimTipSync\(\)/.test(watchSrc) &&
    /cardSearchPct', 100\][\s\S]{0,900}XZ\.settingSet\(cid, it\[1\], v\);[\s\S]{0,120}cardAnimTipSync\(\)/.test(watchSrc) &&
    !/cardSearchPct', 100\][\s\S]{0,900}XZ\.touch\(\);[\s\S]{0,80}paint\(\);/.test(watchSrc));
  ok('A4 viewport.js pullRootBack 键盘开着时把 visualViewport.offsetTop 拉回 0',
    /vv\.offsetTop \|\| 0\) > 0\.5/.test(vpSrc) && /window\.scrollTo\(0, 0\)/.test(vpSrc));
  ok('A5 viewport.js 停稳两拍补拉根/可视区（scheduleSettle 调 pullRootBack）',
    /ensureVisible\(\);[\s\S]{0,160}pullRootBack\(\);[\s\S]{0,200}ensureVisible\(\);[\s\S]{0,160}pullRootBack\(\);/.test(vpSrc));

  /* ---- D. viewport.js 沙盒：键盘开着 + 视觉视口被顶上去 → scrollTo(0,0) ---- */
  console.log('\n[D] 沙盒：iPhone 视觉视口被顶上去时拉回');
  (function () {
    const state = { dh: 894, vvH: 558, vvTop: 40, inner: 558, width: 390, focused: false, scrolled: 0, raf: [], calls: [] };
    const root = {
      style: { props: {}, setProperty(k, v) { this.props[k] = v; }, removeProperty(k) { delete this.props[k]; } },
      setAttribute() {}, removeAttribute() {}, getBoundingClientRect() { return { height: state.dh }; }
    };
    const input = { tagName: 'INPUT', isContentEditable: false, parentElement: null, getBoundingClientRect() { return { top: 400, bottom: 440 }; } };
    const body = { appendChild() {}, style: {} };
    const vv = {
      get height() { return state.vvH; }, get offsetTop() { return state.vvTop; }, get width() { return state.width; },
      get scale() { return 1; }, addEventListener() {}
    };
    const document = {
      documentElement: root, body,
      createElement() { return { id: '', setAttribute() {}, style: { cssText: '' }, getBoundingClientRect() { return { height: state.dh }; } }; },
      get activeElement() { return state.focused ? input : body; },
      get scrollingElement() { return { get scrollTop() { return state.scrolled; }, set scrollTop(v) { state.scrolled = v; } }; },
      addEventListener() {}, removeEventListener() {}, dispatchEvent() {}
    };
    const window = {
      get innerHeight() { return state.inner; }, get innerWidth() { return state.width; }, visualViewport: vv,
      addEventListener() {}, removeEventListener() {},
      scrollTo(x, y) { state.calls.push([x, y]); }
    };
    const sandbox = {
      window, document, navigator: { userAgent: 'iPhone; CPU iPhone OS 27_2 like Mac OS X' },
      requestAnimationFrame(fn) { state.raf.push(fn); return state.raf.length; }, cancelAnimationFrame() {},
      setTimeout() { return 0; }, clearTimeout() {},
      getComputedStyle() { return { overflowY: 'visible', overflowX: 'visible' }; },
      Event: class Event { constructor(t) { this.type = t; } },
      isFinite, Math, Number, String, Date, Array, Object, Boolean, JSON, Error, RegExp
    };
    function frames(n) { for (let i = 0; i < n; i++) { const q = state.raf; state.raf = []; for (const fn of q) fn(); } }
    vm.runInNewContext(vpSrc, sandbox);
    sandbox.window.XZ.viewport.boot();
    state.focused = true;
    /* 触发 focusin + resize 让 measure 认出键盘（vv 高度比布局矮 → px=336） */
    sandbox.window.XZ.viewport.nativeKb(336); /* 走原生报高那条，稳过 focus 时机 */
    frames(4);
    state.vvTop = 40;
    sandbox.window.XZ.viewport.nativeKb(337);
    frames(6);
    ok('键盘开着 + vv.offsetTop=40 → 调过 window.scrollTo(0,0)',
      state.calls.some(c => c[0] === 0 && c[1] === 0), JSON.stringify(state.calls));
  })();

  await new Promise((res) => { srv.listen(0, '127.0.0.1', res); });
  const PORT = srv.address().port;
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  let ws; const errors = [];
  try {
    let CDP = 0;
    for (let i = 0; i < 80 && !CDP; i++) {
      try { CDP = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!CDP) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 60; i++) { try { list = await getJSON(CDP, '/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`!!document.querySelector('.hello-ok')`)) { await sleep(350); break; } await sleep(150); }
    await ev(`(function(){var b=document.querySelector('.hello-ok'); if(b) b.click();})()`);
    await sleep(1000);

    console.log('\n[B] 权限页「翻字卡动画」数字格：就地更新、不重建 DOM');
    const cid = await ev(`XZ.contactId()`);
    await ev(`(async function(){ XZ.go('perm?cid=' + encodeURIComponent(${JSON.stringify(cid)})); await new Promise(r=>setTimeout(r,700)); })()`);
    await sleep(500);
    const anim = await ev(`(async function(){
      var vb = document.querySelector('#wvpBody');
      var pct = document.querySelector('#wvpCardPct');
      window.__oldPct = pct;
      pct.focus();
      pct.scrollIntoView({ block: 'center' });
      await new Promise(r => setTimeout(r, 60));
      var sc0 = vb.scrollTop;
      var active0 = document.activeElement === pct;
      pct.value = '40';
      pct.dispatchEvent(new Event('input', { bubbles: true }));
      pct.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise(r => setTimeout(r, 80));
      var st1 = XZ.settingsOf(${JSON.stringify(cid)});
      var same1 = document.contains(window.__oldPct) && window.__oldPct.value === '40';
      var focus1 = document.activeElement === window.__oldPct;
      var sc1 = vb.scrollTop;
      var tip1Hidden = document.querySelector('#wvpCardTip').hidden;
      /* 夹值 + 空值 */
      pct.value = '9999'; pct.dispatchEvent(new Event('change', { bubbles: true }));
      var clampV = pct.value, clampSt = XZ.settingsOf(${JSON.stringify(cid)}).cardSearchPct;
      pct.value = ''; pct.dispatchEvent(new Event('change', { bubbles: true }));
      var emptyV = pct.value, emptySt = XZ.settingsOf(${JSON.stringify(cid)}).cardSearchPct;
      /* 概率归零：提示行露出（仍不重建） */
      pct.value = '0'; pct.dispatchEvent(new Event('change', { bubbles: true }));
      var tip0Hidden = document.querySelector('#wvpCardTip').hidden;
      /* 冷却格同样就地 */
      var cool = document.querySelector('#wvpCardCool');
      window.__oldCool = cool;
      cool.value = '30'; cool.dispatchEvent(new Event('change', { bubbles: true }));
      var coolSame = document.contains(window.__oldCool) && XZ.settingsOf(${JSON.stringify(cid)}).cardSearchCoolMin === 30;
      /* 开关关掉：提示行露出、节点仍在 */
      var auto = document.querySelector('#wvpCardAuto');
      window.__oldAuto = auto;
      auto.checked = false; auto.dispatchEvent(new Event('change', { bubbles: true }));
      var autoSame = document.contains(window.__oldAuto) && XZ.settingsOf(${JSON.stringify(cid)}).cardSearchAutoOn === false;
      var tipOffHidden = document.querySelector('#wvpCardTip').hidden;
      return { active0: active0, same1: same1, focus1: focus1, scSame: Math.abs(sc1 - sc0) < 2,
        saved: st1.cardSearchPct, tip1Hidden: tip1Hidden, clampV: clampV, clampSt: clampSt,
        emptyV: emptyV, emptySt: emptySt, tip0Hidden: tip0Hidden, coolSame: coolSame, autoSame: autoSame, tipOffHidden: tipOffHidden };
    })()`);
    ok('B1 输入框仍是同一个节点（未重建 DOM）且焦点不掉',
      anim.same1 === true && anim.focus1 === true, JSON.stringify(anim));
    ok('B2 改值落账 40、滚动位置不动、提示行隐藏（概率>0）',
      anim.saved === 40 && anim.scSame === true && anim.tip1Hidden === true, JSON.stringify(anim));
    ok('B3 越界夹到 100 写回框；空值被全站空框守卫挡住、存档不动',
      anim.clampV === '100' && anim.clampSt === 100 && anim.emptyV === '' && anim.emptySt === 100, JSON.stringify(anim));
    ok('B4 概率调 0 提示行露出；冷却格与开关也原地更新（节点不动）',
      anim.tip0Hidden === false && anim.coolSame === true && anim.autoSame === true && anim.tipOffHidden === false, JSON.stringify(anim));

    console.log('\n[C] 反向对照 + 回复设置数字格');
    const guard = await ev(`(async function(){
      /* 造一个可滚容器包一只 number 框，把 select 换成会拽滚动的坏实现；focus 后护栏应把滚动还原 */
      var box = document.createElement('div');
      box.id = 'jumpProbeBox';
      box.style.cssText = 'position:fixed;left:0;top:100px;width:200px;height:120px;overflow:auto;z-index:9999;background:#fff';
      var inp = document.createElement('input');
      inp.type = 'number'; inp.id = 'jumpProbeIn'; inp.value = '5';
      box.appendChild(inp);
      for (var i = 0; i < 40; i++) {
        var d = document.createElement('div');
        d.style.height = '24px';
        box.appendChild(d);
      }
      document.body.appendChild(box);
      await new Promise(r => setTimeout(r, 250));
      var preNum = inp.__xzNum;
      box.scrollTop = 0;
      var sc0 = box.scrollTop;
      var oldSel = HTMLInputElement.prototype.select;
      HTMLInputElement.prototype.select = function () { this.__bad = 1; box.scrollTop = 400; };
      window.__fc = 0;
      inp.addEventListener('focus', function () { window.__fc++; });
      inp.focus();
      if (!window.__fc) inp.dispatchEvent(new FocusEvent('focus'));
      await new Promise(r => setTimeout(r, 300));
      HTMLInputElement.prototype.select = oldSel;
      var out = { sc0: sc0, sc1: box.scrollTop, tried: !!inp.__bad, num: inp.__xzNum, preNum: preNum, type: inp.type, active: document.activeElement === inp, fc: window.__fc, selHas: String(inp.select).indexOf('__bad') >= 0 };
      box.parentNode && box.parentNode.removeChild(box);
      return out;
    })()`);
    ok('C1 反向对照：select() 把容器从 0 拽到 400 后被护栏还原回 0',
      guard.tried === true && guard.sc0 === 0 && Math.abs(guard.sc1 - guard.sc0) < 2, JSON.stringify(guard));

    await ev(`(async function(){ XZ.go('ta'); await new Promise(r=>setTimeout(r,700)); var k=document.querySelector('.ta-row[data-ta="pace"] .ta-k'); if(k) k.click(); await new Promise(r=>setTimeout(r,200)); })()`);
    const replyEdit = await ev(`(async function(){
      var pan = document.querySelector('.pane-body');
      var inp = document.querySelector('#stMin');
      inp.focus();
      inp.scrollIntoView({ block: 'center' });
      await new Promise(r => setTimeout(r, 50));
      var sc0 = pan.scrollTop;
      window.__oldSt = inp;
      inp.value = '7';
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise(r => setTimeout(r, 60));
      return { same: document.contains(window.__oldSt), focus: document.activeElement === window.__oldSt,
        scSame: Math.abs(pan.scrollTop - sc0) < 2, saved: XZ.behaviorOf(XZ.contactId()).replyMin };
    })()`);
    ok('C2 回复设置改数字：节点/焦点/滚动位置都不动，值照旧落账',
      replyEdit.same === true && replyEdit.focus === true && replyEdit.scSame === true && replyEdit.saved === 7, JSON.stringify(replyEdit));

    console.log('\n[F] 异常');
    ok('F1 全程零未捕获异常', errors.length === 0, errors.slice(0, 2).join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL  量具中断  ' + (e && e.message || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    srv.close();
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n' + pass + ' PASS, ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
