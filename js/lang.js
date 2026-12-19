/* 序字卡 · 语言（2026-11-21；2026-12-07 加英文外壳档）：**显示层**转换。
   —— 口径（AGENTS.md「语言」条）：
   · 繁體：简→繁是字形转换，不是翻译，整页都转（含你存的字卡、聊天、TA 的话）。
   · 英文：**只翻壳**（底栏/抽屉、设置目录、页面标题、常用按钮、语言面板、字卡库页头），
     整串匹配词表在 js/lang-en.js；内容（字卡、聊天、TA 的话）不碰，没翻到的串照旧显示中文。
     —— 用户 2026-12-07 口径：「切换语言我还想做英文」，先做外壳，正文另批。
   · 输入框 / 可编辑区 / [data-no-conv] 子树一律不碰；英文档另外跳过 .msg（聊天内容）。
   · 存档一字不动：转换只发生在 DOM 文本与 placeholder/title/aria-label 上；
     导出、导入、搜索的数据永远是简体原文（转换过的字一旦写回存档就永久焊死）。
   · 切档（2026-12-03 修）：简→繁**就地转**，不刷新——点完当场换字；
     繁→简仍要 reload：繁体的「乾」回不到干/乾/幹/榦，就地重转只会留半转换的字。
     刷新/关页会掐掉还没写完的异步正本（大档没有镜像，settings.lang 会退回旧值）——
     所以繁→简要等 XZ.flushWait()（正本落进 IDB）再 reload；简→繁就地转，先 flush 不等。
     **涉及英文档的切换一律 reload**（2026-12-07）：英文是翻译层，翻过去的字没法就地倒回来
     （简→英也一样——整册词表铺一遍不如重铺页面干净）。
   表在 js/lang-table.js（生成文件，别手改；改 _scratch/gen_lang_table.cjs 重出）。
   英文外壳词表在 js/lang-en.js（手写，随界面文案改）。
   · 搜索归一化：繁體模式下查询词先过反查表（繁→简）再匹配简体原文——
     app.js 的 csTermsOf 调 XZ.lang.norm。
   · 复制跟显示走：划选复制到手的是繁體，长按菜单「复制」也必须是繁體（XZ.lang.conv）。
   · 通知（后台系统通知）不是 DOM，notify.js 拼串时显式过 XZ.lang.conv；
     前台横幅是 DOM，观察器自己会盖到。 */
(function () {
  'use strict';
  var T = XZ.LANG_TABLE || null;
  var tableLoad = null;
  /* 简体档不下载 277KB 转换表；切到繁體或刷新后发现已选繁體时再按需取。
     文件仍在 SW SHELL 里，离线切档与 GitHub Pages 部署都能拿到。 */
  function ensureTable(cb, onErr) {
    if (T) { cb(); return; }
    if (tableLoad) { tableLoad.then(cb, onErr); return; }
    tableLoad = new Promise(function (resolve, reject) {
      var tag = document.querySelector('script[data-lazy-src^="js/lang-table.js"]');
      var s = document.createElement('script');
      s.src = tag ? tag.getAttribute('data-lazy-src') : 'js/lang-table.js';
      s.async = true;
      s.onload = function () {
        if (XZ.LANG_TABLE) resolve();
        else reject(new Error('语言包没加载'));
      };
      s.onerror = function () { reject(new Error('语言包没加载')); };
      document.head.appendChild(s);
    });
    tableLoad.then(function () { T = XZ.LANG_TABLE; cb(); }, onErr);
  }

  /* 英文外壳词典（2026-12-07）：只在 lang==='en' 时按需取，简体/繁體档不下载。
     文件与 lang-table 同一套懒加载口径：index.html 里那枚 data-lazy-src 带着 ?v=，
     SW SHELL 里也登着，离线切档照拿得到。 */
  var EN = null, enLoad = null;
  function ensureEn(cb, onErr) {
    if (EN) { cb(); return; }
    if (enLoad) { enLoad.then(cb, onErr); return; }
    enLoad = new Promise(function (resolve, reject) {
      var tag = document.querySelector('script[data-lazy-src^="js/lang-en.js"]');
      var s = document.createElement('script');
      s.src = tag ? tag.getAttribute('data-lazy-src') : 'js/lang-en.js';
      s.async = true;
      s.onload = function () {
        if (XZ.LANG_EN) resolve();
        else reject(new Error('英文词典没加载'));
      };
      s.onerror = function () { reject(new Error('英文词典没加载')); };
      document.head.appendChild(s);
    });
    enLoad.then(function () {
      EN = { m: XZ.LANG_EN || {}, pat: XZ.LANG_EN_PAT || [] };
      cb();
    }, onErr);
  }

  var CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
  /* 这些子树里的字不许碰：打字的、脚本样式、图标 SVG（里面没有中文），以及逃生口。 */
  var SKIP = 'input,textarea,select,script,style,iframe,svg,math,[contenteditable],[data-no-conv]';
  var ATTRS = ['placeholder', 'title', 'aria-label'];

  var on = false, rev = null, revP = null, revPmax = 0;
  var cache = new Map();
  /* 英文档（2026-12-07）：enOn 与 on 互斥——一次只有一档在跑。 */
  var enOn = false;
  var ecache = new Map();
  var mo = null, inited = false;

  function langOf() {
    var s = XZ.data && XZ.data.settings;
    var v = s && s.lang;
    return v === 't' ? 't' : (v === 'en' ? 'en' : 's');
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

  /* 简中壳文案 → 英文（2026-12-07）：**整串**匹配，不做子串替换。
     壳是短标签（「设置」「导出数据」），内容是句子（聊天、字卡）——
     整串比对等于给内容留了一道闸：一句「我把设置调好了」不会变成「我把Settings调好了」。
     前后空白原样留着（缩进/内联空格不被吞）。
     带数字的壳（「3 张 · 5 组」）走 XZ.LANG_EN_PAT 的整串正则。 */
  function enConv(text) {
    if (!enOn || !text || !CJK.test(text)) return text;
    var hit = ecache.get(text);
    if (hit !== undefined) return hit;
    var out = text;
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
    var core = m[2];
    var tr = EN && EN.m[core];
    if (tr === undefined && EN) {
      for (var i = 0; i < EN.pat.length; i++) {
        if (EN.pat[i][0].test(core)) { tr = core.replace(EN.pat[i][0], EN.pat[i][1]); break; }
      }
    }
    if (tr !== undefined) out = m[1] + tr + m[3];
    if (ecache.size > 4000) ecache.clear();
    ecache.set(text, out);
    return out;
  }

  function conv(text) {
    if (enOn) return enConv(text);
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

  function match(text, q) {
    if (!q) return true;
    var hay = String(text || ''), needle = String(q);
    if (on) { hay = norm(hay); needle = norm(needle); }
    return hay.toLowerCase().indexOf(needle.toLowerCase()) >= 0;
  }

  /* ---------- 铺到页面上 ---------- */
  function skipOf(el) { return !!(el && el.closest && el.closest(SKIP)); }
  /* 观察器早退（2026-11-26）：[data-no-conv] 是语言逃生口，[data-ta-skip] 是
     换称呼时不许动的原文/名字。沿父链摸这两枚标记比整棵 TreeWalker 便宜得多；
     文字节点从 parentNode 起走。 */
  function skipConv(n) {
    if (!n) return false;
    for (var p = n.nodeType === 3 ? n.parentNode : n; p; p = p.parentNode) {
      if (p.nodeType === 1 && p.hasAttribute &&
          (p.hasAttribute('data-no-conv') || p.hasAttribute('data-ta-skip'))) return true;
    }
    return false;
  }

  /* 英文档的内容闸（2026-12-07）：聊天流是**你与 TA 的话**，一条都不许翻。
     繁體那条是字形转换、整页都转；英文这条是翻译，翻进内容就成了篡改存档的显示。
     整串匹配本来已经挡住绝大多数句子，这里再钉一层——一句「设置」的聊天也不会被翻。
     2026-12-08 扩到字卡库的**卡片与分组**：工具栏那批短词（排序/默认/名称/张数）
     进了词表，而一张卡片的正文可能正好是「名称」这种词——不在这里拦住，
     用户自己存的字就会被显示成英文。`.lib-brow .nm`（组名＋置顶/可问小签）、
     `.lib-brow .pv`（组内预览句）、`.lib-xd-tx`（查重那行原文）都是内容。
     ⚠ 别整片跳 `.lib-blist`：组行右端那枚「N 张」是界面读数，要跟着翻。 */
  var EN_SKIP = '.msg,.msg-bubble,.lib-card,.lib-img,.lib-voice,.lib-xd-tx,.lib-brow .nm,.lib-brow .pv';
  function enSkip(n) {
    if (!n) return false;
    var p = n.nodeType === 3 ? n.parentNode : n;
    return !!(p && p.closest && p.closest(EN_SKIP));
  }

  function convTextNode(n) {
    if (skipConv(n)) return;
    if (enOn && enSkip(n)) return;
    var s = n.nodeValue, t = conv(s);
    if (t !== s) n.nodeValue = t;
  }

  function convTree(root) {
    if (!root) return;
    if (root.nodeType === 3) { if (!skipOf(root.parentNode)) convTextNode(root); return; }
    if (root.nodeType !== 1) return;
    if (skipOf(root) || skipConv(root)) return;
    if (enOn && enSkip(root)) return;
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
      if (skipConv(el)) return;
      if (enOn && enSkip(el)) return;
      ATTRS.forEach(function (a) {
        var v = el.getAttribute(a);
        if (!v) return;
        var t = conv(v);
        if (t !== v) el.setAttribute(a, t);
      });
    });
  }

  var OBS_OPTS = {
    childList: true, subtree: true, characterData: true,
    attributes: true, attributeFilter: ATTRS
  };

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
    mo.observe(document.body, OBS_OPTS);
    /* core.js 的整页重画闸门：批量换 innerHTML 时两枚观察器一起摘、一起接，
       免得繁體／英文档白扫两遍树。core 先于本文件加载，量具不带这个 API 时照旧自跑。 */
    if (XZ.registerDomObserver) XZ.registerDomObserver(function () { if (mo) mo.disconnect(); }, function () { if (mo && (on || enOn)) mo.observe(document.body, OBS_OPTS); });
  }

  /* 就地开启繁體：init 与「面板里点繁體」共用这一段。 */
  function applyOn() {
    inited = true;
    on = true;
    enOn = false;
    /* <html lang> 不再切 zh-Hant（2026-12-19，iQOO Neo7 实报「所有标点都跑到中间」）：
       安卓系统的 Noto Sans CJK TC / vivo Sans 见到 zh-Hant 会按繁体中文（ZHT）的
       locl 字形把 ，。？！ 画在字框正中；正文已经是繁体字，lang 留 zh-CN 才会照
       简体字形把标点落在左下角（与用户要的图二一致，同一字体里的繁体字照常显示）。 */
    try { document.documentElement.lang = 'zh-CN'; } catch (e) {}
    buildRev();
    convTree(document.body);
    convAttrs(document.body);
    observe();
  }

  /* 英文外壳档（2026-12-07）：铺一遍整棵树，只换词表里有的整串。
     与 applyOn 同一副骨架；区别是它不建反查表（搜索归一化只服务繁體）。 */
  function applyEn() {
    if (inited) return;
    inited = true;
    on = false;
    enOn = true;
    /* 英文档只在 UI 壳上翻词；页里仍会显示中文内容（字卡/聊天/没翻到的串），
       `lang` 同样保持 zh-CN（2026-12-19 同标点居中修复：lang=en 在安卓上会落到
       日/繁字体字形，标点又居中）。英文排版规则改认 `data-lang="en"`。 */
    try {
      document.documentElement.lang = 'zh-CN';
      document.documentElement.setAttribute('data-lang', 'en');
    } catch (e) {}
    convTree(document.body);
    convAttrs(document.body);
    observe();
  }

  /* 面板上的 chip 与右上角当前值（简／繁／英三档）。 */
  var LANG_NAME = { s: '简体中文', t: '繁體中文', en: 'English' };
  function paintLangPanel() {
    var seg = document.getElementById('stLang');
    if (!seg) return;
    var cur = langOf();
    seg.querySelectorAll('[data-lang]').forEach(function (b) {
      if (b.classList) b.classList.toggle('on', b.dataset.lang === cur);
    });
    var card = seg.closest ? seg.closest('.pcard') : null;
    var hd = card ? card.querySelector('.pcard-hd span') : null;
    if (hd) hd.textContent = LANG_NAME[cur] || LANG_NAME.s;
  }

  function init() {
    if (inited) return;
    var l = langOf();
    if (l === 'en') { ensureEn(applyEn, function () { XZ.toast('英文词典没加载，刷新一次再试。'); }); return; }
    inited = true;
    on = l === 't';
    if (!on) {
      try { document.documentElement.lang = 'zh-CN'; } catch (e) {}
      return;
    }
    applyOn();
  }

  function boot() {
    if (inited) return;
    var l = langOf();
    if (l === 'en') { ensureEn(applyEn, function () { XZ.toast('英文词典没加载，刷新一次再试。'); }); return; }
    if (l !== 't') { init(); return; }
    ensureTable(init, function () { XZ.toast('语言包没加载，刷新一次再试。'); });
  }
  /* inPlace：简→繁就地转，不刷新；其余（繁→简、进出英文档）一律 reload（不可逆）。 */
  function commitLang(v, inPlace) {
    if (!XZ.data.settings) XZ.data.settings = {};
    XZ.data.settings.lang = v;
    if (inPlace) {
      /* 就地转：先把这一拍同步落下（IDB 写入异步，页面会继续开着，不用等）。 */
      XZ.save();
      if (XZ.flush) XZ.flush();
      applyOn();
      paintLangPanel();
      return;
    }
    /* 繁→简：大档没有镜像，紧跟着 reload 会掐掉异步正本，刷新回来 lang 还是旧的。
       flushWait 等正本真写进 IDB 再换文档；老 core 没这枚 API 就退回 flush。 */
    var reload = function () { location.reload(); };
    if (XZ.flushWait) { try { XZ.flushWait().then(reload, reload); return; } catch (e) {} }
    XZ.save();
    if (XZ.flush) XZ.flush();
    reload();
  }
  XZ.lang = {
    get: langOf,
    on: function () { return on; },
    /* 英文外壳档开着没有（量具与少数地方要分开判，别拿 on() 当三档用）。 */
    en: function () { return enOn; },
    conv: conv,
    norm: norm,
    match: match,
    /* app.js 的 boot() 在 XZ.load() 之后调；简体不取表，繁體/英文先取各自的包再铺页面。 */
    boot: boot,
    set: function (v) {
      if (v !== 't' && v !== 's' && v !== 'en') return;
      if (langOf() === v) return;
      /* 只有「简→繁」能就地转；英文档进出与繁→简都 reload——
         英文是翻译层，翻过去的字没法就地倒回来（简→英同样重铺一遍最干净）。 */
      if (v === 't' && langOf() === 's') {
        ensureTable(function () { commitLang(v, true); }, function () { XZ.toast('语言包没加载，刷新一次再试。'); });
      } else {
        commitLang(v, false);
      }
    }
  };

  /* ---------- 语言面板（这台设备 → 语言）----------
     整页壳，v80 面板骨架：一张卡装 seg，hint 各一句。
     2026-12-07 用户口径：「切换语言我还想做英文」——第三枚 chip 进来，
     英文只翻壳（词表在 js/lang-en.js），正文仍是中文，hint 里写明。 */
  XZ.openLangPanel = function () {
    var cur = XZ.lang.get();
    var chip = function (v, tx) {
      return '<button type="button" data-lang="' + v + '"' + (cur === v ? ' class="on"' : '') + '>' + tx + '</button>';
    };
    XZ.sheet('语言',
      '<div class="pcard"><div class="pcard-hd">界面文字<span>' + (LANG_NAME[cur] || LANG_NAME.s) + '</span></div>' +
      '<div class="seg" id="stLang" style="margin:2px 0 12px">' +
      chip('s', '简体中文') + chip('t', '繁體中文') + chip('en', 'English') + '</div>' +
      '<p class="hint">只换屏幕上的字，存档仍是简体原文；切繁體是当场换字，切回简体或换到 English 会刷新一次页面。</p></div>' +
      '<p class="hint">English 只翻界面：底栏、设置目录、页面标题与常用按钮。字卡、聊天、TA 的话仍是你自己的中文，没翻到的字照原样显示。</p>',
      function (bd) {
        bd.querySelectorAll('#stLang [data-lang]').forEach(function (b) {
          b.addEventListener('click', function () {
            /* 以**当下**的真值判重（就地切完 cur 已经过期，写死会让再点回简体失效）。 */
            if (b.dataset.lang === XZ.lang.get()) return;
            XZ.lang.set(b.dataset.lang);
          });
        });
      }, { full: true });
  };
})();
