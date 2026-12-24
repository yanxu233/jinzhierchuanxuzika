/* 键盘弹起那一帧不冒假 --xzk-kb（2026-12-23 · iOS 27.2.1 主屏 PWA，言字卡／序字卡／yanio 同一病根）
   病根：resizes-content 内核弹键盘时把 100dvh 与 visualViewport 一起缩；
   旧实现缓存着静止时的 100dvh（894），先拿它减当前可视区（478）算出假补偿 416，
   等 resize 清缓存又归零 —— .app 高度一高一低，肉眼就是「页面上拉抽搐一下」。
   本量具用同一帧序列跑两条实现：新实现全程 0；复刻旧缓存的反向对照必须冒出 416，
   证明量具真的在咬这段逻辑，不是空转。node tools/_smoke_kb_dvh_live.cjs */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'js', 'viewport.js'), 'utf8');
let pass = 0, fail = 0;
function chk(name, ok, got) {
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); }
}

function makeEnv(legacyCache) {
  const state = {
    dh: 894, vvH: 894, vvTop: 0, inner: 894, width: 390,
    focused: false, kbAttr: null, cssKb: '', raf: [],
    vvListeners: {}, winListeners: {}, docListeners: {}
  };
  const root = {
    style: {
      props: {},
      setProperty(k, v) { this.props[k] = v; if (k === '--xzk-kb') state.cssKb = v; },
      removeProperty(k) { delete this.props[k]; if (k === '--xzk-kb') state.cssKb = ''; }
    },
    setAttribute(k, v) { if (k === 'data-kb') state.kbAttr = v; },
    removeAttribute(k) { if (k === 'data-kb') state.kbAttr = null; },
    getBoundingClientRect() { return { height: state.dh }; }
  };
  const input = {
    tagName: 'INPUT', isContentEditable: false, parentElement: null,
    getBoundingClientRect() { return { top: 0, bottom: 0 }; }
  };
  const body = { appendChild() {}, style: {} };
  const vv = {
    get height() { return state.vvH; },
    get offsetTop() { return state.vvTop; },
    get width() { return state.width; },
    addEventListener(t, fn) { (state.vvListeners[t] = state.vvListeners[t] || []).push(fn); }
  };
  const document = {
    documentElement: root, body,
    createElement() { return { id: '', setAttribute() {}, style: { cssText: '' }, getBoundingClientRect() { return { height: state.dh }; } }; },
    get activeElement() { return state.focused ? input : body; },
    get scrollingElement() { return { scrollTop: 0 }; },
    addEventListener(t, fn) { (state.docListeners[t] = state.docListeners[t] || []).push(fn); },
    removeEventListener() {},
    dispatchEvent() {}
  };
  const window = {
    get innerHeight() { return state.inner; },
    get innerWidth() { return state.width; },
    visualViewport: vv,
    addEventListener(t, fn) { (state.winListeners[t] = state.winListeners[t] || []).push(fn); },
    removeEventListener() {}
  };
  function fire(map, type) { for (const fn of map[type] || []) fn(); }
  function frames(n) { for (let i = 0; i < n; i++) { const q = state.raf; state.raf = []; for (const fn of q) fn(); } }
  const sandbox = {
    window, document, navigator: { userAgent: 'iPhone; CPU iPhone OS 27_2 like Mac OS X' },
    requestAnimationFrame(fn) { state.raf.push(fn); return state.raf.length; },
    cancelAnimationFrame() {},
    setTimeout() { return 0; }, clearTimeout() {},
    getComputedStyle() { return { overflowY: 'visible', overflowX: 'visible' }; },
    Event: class Event { constructor(t) { this.type = t; } },
    isFinite, Math, Number, String, Date, Array, Object, Boolean, JSON, Error, RegExp
  };
  let src = SRC;
  if (legacyCache) {
    // 反向对照：复刻旧 layoutCache（静止时记下 894，resize 才失效）
    src = src.replace(/function dynamicHeight\(\)\s*\{[\s\S]*?\n  \}/,
      'function dynamicHeight() {\n    if (cache.h > 0) return cache.h;\n    var h = probe.getBoundingClientRect().height;\n    cache.h = h > 0 ? h : (window.innerHeight || 0);\n    return cache.h;\n  }');
    if (src === SRC || !/cache\.h/.test(src)) throw new Error('反向对照注入失败：dynamicHeight 形态已变');
    sandbox.cache = { h: 0 };
  }
  vm.runInNewContext(src, sandbox);
  const XZ = window.XZ;
  XZ.viewport.boot();
  return {
    state, XZ, frames,
    focus() { state.focused = true; fire(state.winListeners, 'focusin'); frames(3); },
    blur() { state.focused = false; fire(state.winListeners, 'focusout'); frames(3); },
    resize() { fire(state.vvListeners, 'resize'); fire(state.winListeners, 'resize'); frames(3); }
  };
}

console.log('\n=== A. 新实现：resizes-content 全程现读 100dvh ===');
{
  const e = makeEnv(false);
  chk('起点无键盘补偿', e.XZ.viewport.keyboard() === 0, e.XZ.viewport.keyboard());
  e.focus();
  chk('刚聚焦、浏览器尚未缩视口 → 仍为 0', e.XZ.viewport.keyboard() === 0, e.XZ.viewport.keyboard());
  // 键盘动画中途：布局口（100dvh）与可视口同时缩到 478，iOS 不按帧派 vv.resize，靠 rAF 跟手
  e.state.dh = 478; e.state.vvH = 478; e.state.inner = 478;
  e.frames(3);
  chk('浏览器已自让位 → --xzk-kb 恒 0（不冒假 416px）', e.XZ.viewport.keyboard() === 0 && e.state.cssKb === '' && e.state.kbAttr === null,
    { kb: e.XZ.viewport.keyboard(), css: e.state.cssKb, attr: e.state.kbAttr });
  chk('焦点期确实量到了读数（rAF 跟手非空转）',
    !!e.XZ.viewport.lastFocus() && e.XZ.viewport.lastFocus().vvH === 478, e.XZ.viewport.lastFocus());
  // 收起
  e.state.dh = 894; e.state.vvH = 894; e.state.inner = 894;
  e.blur(); e.resize();
  chk('收起后仍为 0、无残留', e.XZ.viewport.keyboard() === 0 && e.state.cssKb === '', e.state.cssKb);
  // resizes-visual：布局口不动、只缩可视口 → 必须补上差额 416
  e.focus();
  e.state.vvH = 478; e.state.inner = 894;
  e.frames(3);
  chk('resizes-visual 只缩可视口 → 补 416px', e.XZ.viewport.keyboard() === 416 && e.state.cssKb === '416px',
    { kb: e.XZ.viewport.keyboard(), css: e.state.cssKb });
}

console.log('\n=== B. 反向对照：复刻旧 layoutCache，必须复现假峰值 ===');
{
  const e = makeEnv(true);
  e.focus();
  e.state.dh = 478; e.state.vvH = 478; e.state.inner = 478;
  e.frames(3);
  chk('旧缓存口径在 resizes-content 下会算出假 416px（证明本量具非空转）',
    e.XZ.viewport.keyboard() === 416, { kb: e.XZ.viewport.keyboard(), css: e.state.cssKb });
}

console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
process.exitCode = fail ? 1 : 0;
