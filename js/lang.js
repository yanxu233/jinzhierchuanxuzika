/* 序字卡 · 语言（2026-11-21）：繁體一档，**显示层**转换。
   —— 口径（AGENTS.md「语言」条）：
   · 只做繁體：简→繁是字形转换，不是翻译。英文＝抽全站几千条字符串键的活，
     先留 settings.lang='en' 槽位，面板里不摆死按钮（站里不摆摆设）。
   · 整页都转（2026-11-21 用户定）：屏幕上的字——包括你存的字卡、聊天记录、TA 的话——
     都按繁體显示；输入框 / 可编辑区 / [data-no-conv] 子树一律不碰。
   · 存档一字不动：转换只发生在 DOM 文本与 placeholder/title/aria-label 上；
     导出、导入、搜索的数据永远是简体原文（转换过的字一旦写回存档就永久焊死）。
   · 切档＝settings.lang 存档 + location.reload()：繁→简不可逆（繁体的「乾」回不到
     干/乾/幹/榦），就地重转只会留半转换的字；全站本来就以「刷新持久」为基本盘。
   表在 js/lang-table.js（生成文件，别手改；改 _scratch/gen_lang_table.cjs 重出）。
   · 搜索归一化：繁體模式下查询词先过反查表（繁→简）再匹配简体原文——
     app.js 的 csTermsOf 调 XZ.lang.norm。
   · 复制跟显示走：划选复制到手的是繁體，长按菜单「复制」也必须是繁體（XZ.lang.conv）。
   · 通知（后台系统通知）不是 DOM，notify.js 拼串时显式过 XZ.lang.conv；
     前台横幅是 DOM，观察器自己会盖到。 */
(function () {
  'use strict';
  var T = XZ.LANG_TABLE;
  /* 无表（旧缓存/离线漏文件）＝整个功能不启用，页面照常；面板给一句实话。 */
  if (!T) {
    XZ.openLangPanel = function () { XZ.toast('语言包没加载，刷新一次再试。'); };
    XZ.lang = { get: function () { return 's'; }, set: function () {}, on: function () { return false; },
      conv: function (s) { return s; }, norm: function (s) { return s; } };
    return;
  }

  var CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
  /* 这些子树里的字不许碰：打字的、脚本样式、图标 SVG（里面没有中文），以及逃生口。 */
  var SKIP = 'input,textarea,select,script,style,iframe,svg,math,[contenteditable],[data-no-conv]';
  var ATTRS = ['placeholder', 'title', 'aria-label'];

  var on = false, rev = null, revP = null, revPmax = 0;
  var cache = new Map();
  var mo = null, inited = false;

  function langOf() {
    var s = XZ.data && XZ.data.settings;
    return (s && s.lang) === 't' ? 't' : 's';
  }

  /* 简→繁：词组最长匹配优先，单字兜底。
     词组表只收码点等长的条目 ⇒ 输出与输入**字数不变**，
     搜索高亮 <mark> 的下标、划选范围全靠这一条。 */
  function fold(text) {
    var cps = Array.from(text), out = '', i = 0, n, k, hit;
    while (i < cps.length) {
      hit = null;
      for (n = Math.min(T.pmax, cps.length - i); n >= 2; n--) {
        k = cps.slice(i, i + n).join('');
        if (T.p[k]) { hit = [T.p[k], n]; break; }
      }
      if (hit) { out += hit[0]; i += hit[1]; continue; }
      out += T.c[cps[i]] || cps[i];
      i++;
    }
    return out;
  }

  function conv(text) {
    if (!on || !text || !CJK.test(text)) return text;
    var hit = cache.get(text);
    if (hit !== undefined) return hit;
    var out = fold(text);
    if (cache.size > 4000) cache.clear();
    cache.set(text, out);
    return out;
  }

  /* 繁→简（只给搜索归一化用）：表反着建一次，线扫常驻。 */
  function buildRev() {
    if (rev) return;
    rev = {}; revP = {};
    var k, v;
    for (k in T.c) { v = T.c[k]; if (!rev[v]) rev[v] = k; }
    for (k in T.p) { v = T.p[k]; if (!revP[v]) revP[v] = k; }
    revPmax = 0;
    for (k in revP) { var l = Array.from(k).length; if (l > revPmax) revPmax = l; }
  }

  function norm(text) {
    if (!on || !text) return text;
    buildRev();
    var cps = Array.from(text), out = '', i = 0, n, k, hit;
    while (i < cps.length) {
      hit = null;
      for (n = Math.min(revPmax, cps.length - i); n >= 2; n--) {
        k = cps.slice(i, i + n).join('');
        if (revP[k]) { hit = [revP[k], n]; break; }
      }
      if (hit) { out += hit[0]; i += hit[1]; continue; }
      out += rev[cps[i]] || cps[i];
      i++;
    }
    return out;
  }

  /* ---------- 铺到页面上 ---------- */
  function skipOf(el) { return !!(el && el.closest && el.closest(SKIP)); }

  function convTextNode(n) {
    var s = n.nodeValue, t = conv(s);
    if (t !== s) n.nodeValue = t;
  }

  function convTree(root) {
    if (!root) return;
    if (root.nodeType === 3) { if (!skipOf(root.parentNode)) convTextNode(root); return; }
    if (root.nodeType !== 1) return;
    if (skipOf(root)) return;
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    var n;
    while ((n = tw.nextNode())) { if (!skipOf(n.parentNode)) convTextNode(n); }
  }

  function convAttrs(root) {
    if (!root || root.nodeType !== 1) return;
    var els = [];
    if (root.matches && root.matches('[placeholder],[title],[aria-label]')) els.push(root);
    if (root.querySelectorAll) root.querySelectorAll('[placeholder],[title],[aria-label]').forEach(function (el) { els.push(el); });
    els.forEach(function (el) {
      /* 属性要转，但只认 [data-no-conv]：SKIP 里那些是「里面的**文字**不许碰」，
         placeholder 恰恰长在 input / textarea 自己身上，按 SKIP 跳会把搜索框提示漏掉
         （2026-11-21 量具实抓）。输入框的 value 我们从来不写，不需要防。 */
      if (el.closest && el.closest('[data-no-conv]')) return;
      ATTRS.forEach(function (a) {
        var v = el.getAttribute(a);
        if (!v) return;
        var t = conv(v);
        if (t !== v) el.setAttribute(a, t);
      });
    });
  }

  function observe() {
    if (mo) return;
    /* 自己写回的文字会把 characterData/attributes 再递一轮——conv 是幂等的
       （已转换的繁體再转一遍原样），第二轮 t===s 不再写，自然收口，不另加抑制标。 */
    mo = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i];
        if (m.type === 'characterData') { if (!skipOf(m.target.parentNode)) convTextNode(m.target); }
        else if (m.type === 'attributes') convAttrs(m.target);
        else {
          for (var j = 0; j < m.addedNodes.length; j++) {
            var nd = m.addedNodes[j];
            if (nd.nodeType === 3) { if (!skipOf(nd.parentNode)) convTextNode(nd); }
            else if (nd.nodeType === 1) { convTree(nd); convAttrs(nd); }
          }
        }
      }
    });
    mo.observe(document.body, {
      childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: ATTRS
    });
  }

  function init() {
    if (inited) return;
    inited = true;
    on = langOf() === 't';
    /* <html lang> 跟着走：浏览器挑字形（衬线回退、读屏发音）靠它认繁體。 */
    try { document.documentElement.lang = on ? 'zh-Hant' : 'zh-CN'; } catch (e) {}
    if (!on) return;
    buildRev();
    convTree(document.body);
    convAttrs(document.body);
    observe();
  }

  XZ.lang = {
    get: langOf,
    on: function () { return on; },
    conv: conv,
    norm: norm,
    /* app.js 的 boot() 在 XZ.load() 之后调（load 之前 XZ.data 还不存在——
       lang.js 比 app.js 先加载，脚本一执行就 init 会读不到 settings.lang，
       2026-11-21 量具实抓：切了繁體、刷新后 on() 仍是 false）。 */
    boot: init,
    set: function (v) {
      if (v !== 't' && v !== 's') return;
      if (langOf() === v) return;
      if (!XZ.data.settings) XZ.data.settings = {};
      XZ.data.settings.lang = v;
      XZ.save();
      /* save 是 120ms 尾随防抖，紧跟着 reload 会在落盘前就把文档换掉——
         用 flush 同步写下去再刷新（lang 一旦丢了，刷新回来还是原来的字形）。 */
      if (XZ.flush) XZ.flush();
      location.reload();
    }
  };

  /* ---------- 语言面板（这台设备 → 语言）----------
     整页壳，v80 面板骨架：一张卡装 seg，hint 各一句。 */
  XZ.openLangPanel = function () {
    var cur = XZ.lang.get();
    var chip = function (v, tx) {
      return '<button type="button" data-lang="' + v + '"' + (cur === v ? ' class="on"' : '') + '>' + tx + '</button>';
    };
    XZ.sheet('语言',
      '<div class="pcard"><div class="pcard-hd">界面文字<span>' + (cur === 't' ? '繁體中文' : '简体中文') + '</span></div>' +
      '<div class="seg" id="stLang" style="margin:2px 0 12px">' + chip('s', '简体中文') + chip('t', '繁體中文') + '</div>' +
      '<p class="hint">只换屏幕上的字，存档仍是简体原文；换完会刷新一次页面。</p></div>' +
      '<p class="hint">English 还没做：TA 的回话来自你自己存的字卡，界面换成英文内容仍是中文。</p>',
      function (bd) {
        bd.querySelectorAll('#stLang [data-lang]').forEach(function (b) {
          b.addEventListener('click', function () {
            if (b.dataset.lang === cur) return;
            XZ.lang.set(b.dataset.lang);
          });
        });
      }, { full: true });
  };
})();
