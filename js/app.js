/* 路由、弹层、抽屉、设置。 */
(function () {
  'use strict';
  var XZ = window.XZ;
  var app = document.getElementById('app');
  var stage = document.getElementById('stage');

  /* ---------- Esc 关最上层 ＋ 焦点归还（2026-11-19 高级感批）----------
     以前只有站内确认框认 Esc：抽屉、整页弹层、底栏那块面板都不认——
     键盘用户按了没反应，Tab 还留在背后的页面上跑，焦点也回不到
     开它的那枚按钮上（高级感里最刺眼的一种「不专业」）。
     这里记一个**层栈**：开一层压一层，Esc 永远关最上面那一层
     （弹层压在抽屉上面时先关弹层）；关掉时把焦点还给开它的那枚按钮。
     ⚠ 站内确认框自己带 Esc 监听（焦点落在「确定」上），
       那一层不归这个栈管：全局处理器碰见确认框就让路，别跟它抢。 */
  var layerStack = [];
  function pushLayer(close, node) { layerStack.push({ close: close, node: node || null }); }
  function dropLayer(close) {
    for (var i = layerStack.length - 1; i >= 0; i--) {
      if (layerStack[i].close === close) { layerStack.splice(i, 1); return; }
    }
  }
  function topLayer() { return layerStack.length ? layerStack[layerStack.length - 1] : null; }
  /* 层栈对模块开放（2026-11-20）：抠图去背这类**自建 overlay 叠在 sheet 之上**的
     工具层（XZ.confirm 同一条路）也要归栈管——Esc 关最上层、Tab 焦点陷阱才兜得住。
     close 回调必须幂等（连按两次 Esc／手点＋Esc 并发不炸）。 */
  XZ.pushLayer = pushLayer;
  XZ.dropLayer = dropLayer;
  /* 焦点还给开它的那枚按钮——它要是已经不在页面里了就作罢。 */
  function restoreFocus(node) {
    var p = node && node._prevFocus;
    if (!p || p === document.body || !p.isConnected) return;
    try { p.focus({ preventScroll: true }); } catch (e) {}
  }
  /* 焦点陷阱：层开着时 Tab 在**层里**转，不许跑到背后的页面上。
     以前只是把焦点挪进层里（进来了一次），Tab 一下又跑到背后去了——
     键盘用户看着弹层，焦点却在下层的输入框上闪。 */
  function layerFocusables(root) {
    var sel = 'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),' +
      'select:not([disabled]),[tabindex]:not([tabindex="-1"])';
    var all = root.querySelectorAll(sel), out = [];
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.getAttribute('aria-hidden') === 'true') continue;
      if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') continue;
      out.push(el);
    }
    return out;
  }
  function trapTab(e) {
    var top = topLayer();
    if (!top || !top.node) return;
    var list = layerFocusables(top.node);
    if (!list.length) { e.preventDefault(); return; }
    var i = list.indexOf(document.activeElement);
    if (i < 0) { e.preventDefault(); list[0].focus(); return; }
    if (!e.shiftKey && i === list.length - 1) { e.preventDefault(); list[0].focus(); }
    else if (e.shiftKey && i === 0) { e.preventDefault(); list[list.length - 1].focus(); }
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Tab') { trapTab(e); return; }
    if (e.key !== 'Escape' && e.key !== 'Esc') return;
    if (confirmEl) return;               /* 确认框自己管 Esc */
    var top = topLayer();
    if (!top) return;
    e.preventDefault();
    e.stopPropagation();
    top.close();
  }, true);

  /* ---------- 自选文件（.filepick）的装配 ----------
     原生 <input type=file> 的按钮长什么样归浏览器管，各平台都不一样，所以视觉
     全交给 .filepick 那套零件（css/muse.css），input 只是藏起来的桩子。
     这里只补两件它自己做不到的事：换完文件把文件名写进 .fp-name；空的就说回
     那枚占位字（占位字从**初始文案**取，不另存一份，免得两处对不上）。 */
  XZ.filePick = function (root) {
    if (!root || !root.querySelectorAll) return;
    var list = root.querySelectorAll('input[type=file]');
    for (var i = 0; i < list.length; i++) (function (input) {
      if (input.__fpBound) return;
      input.__fpBound = 1;
      var box = input.parentNode;
      if (!box || !box.classList || !box.classList.contains('filepick')) return;
      var name = box.querySelector('.fp-name');
      var empty = name ? name.textContent : '';
      input.addEventListener('change', function () {
        var f = input.files && input.files[0];
        if (name) name.textContent = f ? f.name : empty;
        box.classList.toggle('has', !!f);
      });
    })(list[i]);
  };

  /* ---------- 弹层 ----------
     默认是从底部升起的抽屉（按内容撑高，上面留一截给页面看）。
     第四枚 opts.full 给整页弹层：设置这种纯表单的层铺满，不再露半屏聊天。
     第五枚 opts.foot 给**常驻底栏**：主操作（发送／提交）放在滚动区之外，
     内容长出滚动条时也不跟着滚走，任何一屏都够得着（问答面板用）。 */
  var ov = null;
  XZ.sheet = function (title, body, onReady, opts) {
    XZ.closeSheet();
    opts = opts || {};
    ov = document.createElement('div');
    ov.className = 'ov' + (opts.full ? ' ov-full' : '');
    ov.innerHTML = '<div class="sheet' + (opts.full ? ' sheet-full' : '') +
      '"><div class="sheet-hd">' +
      '<button class="sheet-back" type="button" aria-label="返回">' + XZ.icon.back + '</button>' +
      '<b></b>' +
      '</div><div class="sheet-bd"></div>' +
      (opts.foot ? '<div class="sheet-ft"></div>' : '') + '</div>';
    ov.querySelector('b').textContent = title || '';
    ov.querySelector('.sheet-bd').innerHTML = body || '';
    if (opts.foot) ov.querySelector('.sheet-ft').innerHTML = opts.foot;
    XZ.filePick(ov.querySelector('.sheet-bd'));
    app.appendChild(ov);
    ov._onClose = opts.onClose || null;
    /* 焦点进层：开层后焦点落在层上（不是留在背后的页面）——
       键盘用户 Tab 才是在层里跑；关掉时焦点还给开它的那枚按钮。
       容器自身不画焦点环（outline:none 在下面那条）：整块面板描一圈蓝框很怪。 */
    ov._prevFocus = document.activeElement;
    var sheetEl = ov.querySelector('.sheet');
    try {
      sheetEl.setAttribute('tabindex', '-1');
      sheetEl.focus({ preventScroll: true });
    } catch (e) {}
    pushLayer(sheetOut, sheetEl);
    /* 手点的两个关闭口走反向动画；程序关（closeSheet）照旧当场摘 */
    ov.querySelector('.sheet-back').addEventListener('click', sheetOut);
    ov.addEventListener('click', function (e) { if (e.target === ov) sheetOut(); });
    if (onReady) onReady(ov.querySelector('.sheet-bd'));
    return ov;
  };
  /* ---------- 关闭也要有动画 ----------
     开有 ovin/shup，关就补 ovout/shdn——以前手点关闭都是 removeChild 硬切，
     开得越美关得越显廉价。规矩：只有**手点的关闭口**（返回键／点遮罩）走
     反向动画（sheetOut/drawerOut），190~200ms 后摘节点；
     **XZ.closeSheet / XZ.closeDrawer 这两个程序口保持当场摘**——量具与各页
     直接调它们之后马上查 DOM，契约不能变（route 切页也走这里）。
     减少动画系统开着＝当场摘，跟全站那条 reduce 规则同一个口径。 */
  function rmMotion() {
    return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function flyOut(el, ms) {
    if (!el || !el.parentNode) return;
    if (rmMotion()) { el.parentNode.removeChild(el); return; }
    el.classList.add('closing');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, ms);
  }
  function sheetOut() {
    var node = ov;
    if (node && node.parentNode) flyOut(node, 190);
    var cb = node && node._onClose;
    ov = null;
    dropLayer(sheetOut);
    restoreFocus(node);
    if (typeof cb === 'function') cb();
  }
  XZ.closeSheet = function () {
    /* 出题面板 2026-11-20 晚改成就地面板后不再走 .ov，但程序口与量具
       仍按「关弹层」调用 XZ.closeSheet——这里顺带把 #askPanel 收掉。 */
    if (XZ.Ask && XZ.Ask.close) XZ.Ask.close();
    var node = ov;
    if (node && node.parentNode) node.parentNode.removeChild(node);
    var cb = node && node._onClose;
    ov = null;
    dropLayer(sheetOut);
    restoreFocus(node);
    if (typeof cb === 'function') cb();
  };

  /* ---------- 站内确认框 ----------
     原生 confirm()/alert() 是系统弹窗：在质感里像从别的软件跳出来。
     这里换成站内零件——同一副面板、同一套按钮，视觉不断。 */
  var confirmEl = null, confirmDone = null;
  /* 切页时把确认框当「再想想」收掉（2026-11-19）：
     浏览器后退、后台通知 openChat 等都会改 hash → route，确认框原先不在清理之列，
     于是新页上面悬着上一页的确认框，点确定还会执行上一页的动作。
     done(false) 顺带摘层栈与 keydown，不留残。 */
  XZ.confirmClose = function () { if (confirmDone) confirmDone(false); };
  XZ.confirm = function (opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      if (confirmEl && confirmEl.parentNode) confirmEl.parentNode.removeChild(confirmEl);
      var box = document.createElement('div');
      box.className = 'confirm';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.innerHTML =
        '<div class="confirm-box">' +
        '<h3></h3><p></p>' +
        '<div class="confirm-acts">' +
        '<button class="pbtn ghost" type="button" data-r="0"></button>' +
        '<button class="pbtn" type="button" data-r="1"></button>' +
        '</div></div>';
      box.querySelector('h3').textContent = opts.title || '确 认';
      box.querySelector('p').textContent = opts.body || '';
      var cancel = box.querySelector('[data-r="0"]');
      var ok = box.querySelector('[data-r="1"]');
      cancel.textContent = opts.cancelText || '再 想 想';
      ok.textContent = opts.okText || '好';
      /* 危险档也只用中性，但**比旁边的取消钮重一档**（2026-11-19 晚用户直派：
         「把所有按钮蓝色的地方取消」——控件一律不带色）。
         口径：淡灰底 ＋ 深灰细描边 ＋ 墨字，不靠颜色压人。 */
      if (opts.danger) {
        ok.style.background = 'var(--tint)';
        ok.style.color = 'var(--text)';
        ok.style.boxShadow = 'inset 0 0 0 1px var(--text-3)';
      }

      function done(v) {
        if (confirmEl && confirmEl.parentNode) confirmEl.parentNode.removeChild(confirmEl);
        confirmEl = null;
        confirmDone = null;
        document.removeEventListener('keydown', onKey);
        dropLayer(closer);
        resolve(v);
      }
      confirmDone = done;
      function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); done(false); } }
      /* Esc 由它自己管（焦点在「确定」上），但 Tab 也归层栈管——
         确认框开着的时候 Tab 不该跑到背后的页面上。 */
      var closer = function () { done(false); };
      cancel.addEventListener('click', function () { done(false); });
      ok.addEventListener('click', function () { done(true); });
      box.addEventListener('click', function (e) { if (e.target === box) done(false); });
      document.addEventListener('keydown', onKey);

      confirmEl = box;
      (document.getElementById('app') || document.body).appendChild(box);
      pushLayer(closer, box);
      setTimeout(function () { try { ok.focus(); } catch (e) {} }, 30);
    });
  };

  /* ---------- 忙碌态 ----------
     所有异步动作共用一个入口：给按钮上 .btn-busy 就转圈，
     给面板上 .sheet-busy 就压一层。页面只管加状态，不各自画 loading。 */
  XZ.busy = function (el, on) {
    if (!el) return;
    var isBtn = el.tagName === 'BUTTON' || el.tagName === 'A';
    var cls = isBtn ? 'btn-busy' : 'sheet-busy';
    if (on === false) {
      el.classList.remove(cls);
      el.removeAttribute('aria-busy');
      return;
    }
    if (el.classList.contains(cls)) return;
    el.classList.add(cls);
    el.setAttribute('aria-busy', 'true');
  };
  XZ.withBusy = function (el, work, okMsg, failMsg) {
    XZ.busy(el, true);
    return Promise.resolve()
      .then(work)
      .then(function (r) {
        XZ.busy(el, false);
        if (okMsg) XZ.toast(okMsg);
        return r;
      })
      .catch(function (e) {
        XZ.busy(el, false);
        XZ.toast(failMsg || (e && e.message) || '出了点问题');
        throw e;
      });
  };

  /* ===================== 全屏模式 =====================
     照 mochi 的口径做一只「开关」：开关状态存本机，刷新后还在；
     支援时借 Fullscreen API 藏掉浏览器栏，不支援/被拦时用 html.xz-fs
     让 .app 自己铺满窗口——所以点一下总有看得见的变化。
     系统把全屏收走（Esc / 切后台）时，可见状态场合同步关掉开关，
     切后台导致的退出保留意图，回前台后等一次真实点击再申请。 */
  var FS_KEY = 'xz-fullscreen';
  var FS_OPTS = { navigationUI: 'hide' };
  var fsNativeRequested = false, fsNativeEntered = false, fsRetryArmed = false, fsWasHidden = false;

  function fsPref() {
    try { return localStorage.getItem(FS_KEY) === '1'; } catch (e) { return false; }
  }
  function fsSave(on) {
    try { localStorage.setItem(FS_KEY, on ? '1' : '0'); } catch (e) {}
  }
  function fsOn() { return document.documentElement.classList.contains('xz-fs'); }
  function fsNative() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }
  function fsPaint() {
    if (!DRAWER) return;
    var b = DRAWER.querySelector('[data-k="fullscreen"]');
    if (!b) return;
    var on = fsOn();
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    var badge = b.querySelector('.fs-state');
    if (badge) badge.textContent = on ? '开' : '关';
    var small = b.querySelector('small');
    if (small) small.textContent = on ? '铺满屏幕 · 当前开' : '铺满屏幕 · 当前关';
  }
  function fsRequest() {
    if (fsNative() || fsNativeRequested) return;
    var d = document.documentElement, p = null;
    try {
      if (d.requestFullscreen) {
        try { p = d.requestFullscreen(FS_OPTS); } catch (e) { p = d.requestFullscreen(); }
      } else if (d.webkitRequestFullscreen) p = d.webkitRequestFullscreen();
    } catch (e) { p = null; }
    if (!p) return;
    fsNativeRequested = true;
    fsNativeEntered = false;
    if (p.then) p.then(function () {}, function () { fsNativeRequested = false; });
    /* 老内核的 webkit 请求不回 promise：1.5s 后按事实复核，别把闸永久挂着。 */
    setTimeout(function () { if (!fsNative()) fsNativeRequested = false; }, 1500);
  }
  function fsExitNative() {
    fsNativeRequested = false;
    fsNativeEntered = false;
    if (!fsNative()) return;
    try {
      var ex = document.exitFullscreen || document.webkitExitFullscreen || document.webkitCancelFullScreen;
      if (ex) {
        var p = ex.call(document);
        if (p && p.catch) p.catch(function () {});
      }
    } catch (e) {}
  }
  function fsDisarm() {
    if (!fsRetryArmed) return;
    fsRetryArmed = false;
    document.removeEventListener('pointerdown', fsRetry, true);
    document.removeEventListener('click', fsRetry, true);
  }
  function fsRetry(e) {
    if (!e.isTrusted) return;
    /* 这一下就是「关全屏」本身：让开关自己的流程走，别抢先又申请一次。 */
    if (e.target && e.target.closest && e.target.closest('[data-k="fullscreen"]')) return;
    fsDisarm();
    if (fsOn() && !fsNative()) fsRequest();
  }
  function fsArm() {
    if (fsRetryArmed) return;
    fsRetryArmed = true;
    document.addEventListener('pointerdown', fsRetry, true);
    document.addEventListener('click', fsRetry, true);
  }
  function fsSet(on, opts) {
    opts = opts || {};
    document.documentElement.classList.toggle('xz-fs', on);
    fsSave(on);
    if (on) {
      if (opts.noNative) fsArm(); else fsRequest();
    } else {
      fsDisarm();
      if (opts.syncNative !== false) fsExitNative();
    }
    fsPaint();
  }
  XZ.fullscreenOn = fsOn;
  XZ.setFullscreen = fsSet;
  XZ.toggleFullscreen = function () { fsSet(!fsOn()); return fsOn(); };
  function fsChange() {
    if (fsNative()) {
      fsNativeRequested = false;
      fsNativeEntered = true;
      fsPaint();
      return;
    }
    /* 真进过原生全屏、现在被收走：前台按 Esc/手势＝用户要退出，
       切后台＝系统行为，保留开关等回前台重入。 */
    if (fsNativeEntered) {
      fsNativeEntered = false;
      if (document.hidden || fsWasHidden) { fsArm(); return; }
      fsSet(false, { syncNative: false });
      return;
    }
    if (!fsNativeRequested) return;
    fsNativeRequested = false;
    if (document.hidden || fsWasHidden) { fsArm(); return; }
    fsSet(false, { syncNative: false });
  }
  document.addEventListener('fullscreenchange', fsChange);
  document.addEventListener('webkitfullscreenchange', fsChange);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { fsWasHidden = true; return; }
    var was = fsWasHidden;
    fsWasHidden = false;
    if (was && fsOn() && !fsNative()) { fsRequest(); fsArm(); }
  });
  if (fsPref()) fsSet(true, { noNative: true });

  /* ---------- 路由 ----------
     主页就是聊天页（#/home）。#/chuanxun 留着当老入口，
     指向同一页，不至于从通知点进来落空。 */
  var VIEWS = {
    home: 'ViewChuanxun',
    chuanxun: 'ViewChuanxun',
    letter: 'ViewLetter',
    /* 占卜独占一页：#/divine —— 塔罗 / 雷诺曼。
       ⚠ 抽字卡整页（#/xinxun）2026-11-19 退场：抽字卡只住在聊天页里
       那枚 #cdPanel 就地抽屉（view-profile 的 paneCards）。
       整页代码挪去了 _retired/js/view-xinxun-page.js，要接回随时能拿。 */
    divine: 'ViewDivine',
    /* 抽字符（QQ 幸运字符口径）：图案＋英文词＋寓意，我和 TA 一起集邮 */
    glyph: 'ViewGlyph',
    /* 抽周边（#/box 独立整页）：双向周边池，我拆 TA 的、TA 拆我的（js/box.js） */
    box: 'ViewBox',
    /* 抽周边 · 记录（#/box/log）：独立一整页，只读往盒那本册 */
    'box/log': 'ViewBoxLog',
    /* 柜子（#/cabinet，2026-11-19）：谷子柜／娃柜，只从 #/box 头卡进 */
    cabinet: 'ViewCabinet',
    /* 一起听：一张播放器页（内核 js/player.js，2026-11-18） */
    player: 'ViewPlayer',
    cards: 'ViewCards',
    /* 联系人主页：点头像进去的那一整页（#/profile?cid=c0） */
    profile: 'ViewProfile',
    /* 虚拟精神体（#/spirit?cid=c0）：只从聊天页长按顶栏头像进来，退出回聊天页。
       神态/显现/小动作全走 XZ.Spirit 现场随机，跟状态卡无关。 */
    spirit: 'ViewSpirit',
    /* 经期记录（#/period）：「我的」身体账，全局一本，记日子＋推算下次。 */
    period: 'ViewPeriod'
  };
  var cleanup = null, cur = '';
  var curFull = '';   /* 当前这一页的完整 hash 体（含 ?cid=/?scope=），给「‹」原样带回去 */
  /* 上一页：XZ.from 记页名（raw 口径，聊天页写 'home'），XZ.fromHash 记完整
     hash 体（含查询串）。只给顶栏「‹」（XZ.back）读——页面别自己记，
     也别写死上一页是谁。 */
  XZ.from = '';
  XZ.fromHash = '';

  /* 每页各自的滚动位置（切页时记下，回来时还原） */
  var scrollMem = {};

  function route() {
    var full = location.hash.replace(/^#\/?/, '') || 'home';
    var raw = full.split('?')[0];
    var qs = full.split('?')[1] || '';
    /* 老链接：#/xinxun?deck=tarot|lenormand 以前是牌桌里的牌种切换，
       现在占卜单独成页，挪过去；#/xinxun 本身不再认牌种。
       ⚠ 2026-11-19：抽字卡**整页**也退场了（它只住在聊天页的 #cdPanel 抽屉里），
       所以 #/xinxun 一律回聊天页——不留一个「半退场」的整页入口。 */
    if (raw === 'xinxun') {
      if (/(^|&)deck=(tarot|lenormand)(&|$)/.test(qs)) {
        location.replace('#/divine?' + qs);
      } else {
        location.replace('#/home');
      }
      return;
    }
    if (raw === 'chuanxun') raw = 'home';
    if (!VIEWS[raw]) raw = 'home';
    /* 「这一跳硬切」的一次性旗子：长按头像进精神体时置上（view-chuanxun），
       长按收尾与整页快照挤在同一帧会卡 Android WebView 主线程（2026-11-24
       红米 K80 实报）。在这里先读后摘——就算这一跳被判成原地不动，旗子也
       不会留到下一次切页去误伤。别的切页照旧走 View Transitions。 */
    var skipVt = !!XZ.skipVtOnce;
    XZ.skipVtOnce = false;
    if (raw === cur) return;
    /* 这一跳之前在哪一页（'' ＝ 冷启动/刷新）：页面「‹」的落点归它管，
       见下面的 XZ.back。别在页面里写死上一页是谁（2026-11-21 精神体页的错法）。 */
    var prevRaw = cur;
    var prevFull = curFull;
    var firstMount = cur === '';
    cur = raw;
    function apply() {
      if (cleanup) { try { cleanup(); } catch (e) {} }
      cleanup = null;
      /* 记住上一页滚到哪儿（2026-11-19 精修）：进字卡库分组、翻信箱再出来，
         别又从头开始看。聊天页不管——它自己贴底（见下面那段注释）。 */
      var prevSc = stage.querySelector('.vbody');
      if (prevSc && XZ.view && XZ.view !== 'chuanxun') scrollMem[XZ.view] = prevSc.scrollTop;
      /* 天气层在聊天页内时先收回 .app，别让 stage.innerHTML 把它一起拆掉。 */
      if (XZ.season && XZ.season.rehome) XZ.season.rehome(true);
      stage.innerHTML = '';
      /* 「从哪儿来」先记下：跟 XZ.view 同一刻定，页面 mount 里就能读到。
         fromHash 连查询串一起留着——回联系人页要带 ?cid=、回字卡库要带 ?scope=。 */
      XZ.from = prevRaw;
      XZ.fromHash = prevFull;
      curFull = full;
      /* 聊天页在内部一律叫 chuanxun：通知的「当前就在这一页看就不弹」
         认的是这个名字。 */
      XZ.view = raw === 'home' ? 'chuanxun' : raw;
      document.body.dataset.view = XZ.view;
      /* 切页时弹层当场摘：页面过渡自己接管视觉，别两套动画打架。 */
      XZ.closeSheet();
      XZ.closeDrawer();
      if (XZ.confirmClose) XZ.confirmClose();
      var V = XZ[VIEWS[raw]];
      try {
        cleanup = V && V.mount ? V.mount(stage) : null;
        if (XZ.season && XZ.season.rehome) XZ.season.rehome();
      } catch (e) {
        stage.innerHTML = '<div class="view"><div class="vbody"><div class="empty" style="margin:24px">这一页没打开：' +
          XZ.esc(e && e.message) + '</div></div></div>';
        if (window.console) console.error(e);
      }
      var sc = stage.querySelector('.vbody');
      /* 聊天页自己会贴底（mount 末尾的 bottom() + ResizeObserver）。
         这里若也把 scrollTop 清零，紧随其后的 scroll 事件会被 onScroll
         当成「人在翻历史」→ follow 跟随态被关掉：之后 TA 来消息不再贴底，
         首屏补底那一帧没赶上时更是直接停在顶部。聊天页的滚动位置不归这里管。
         别的页：回到自己上次的那个位置（第一次进来是 0）。 */
      if (sc && XZ.view !== 'chuanxun') {
        var y = scrollMem[raw] || 0;
        sc.scrollTop = y;
        /* 内容有的是异步补的（图片、列表），下一帧再按一次，别停在半路。 */
        if (y) requestAnimationFrame(function () { if (sc.isConnected) sc.scrollTop = y; });
      }
    }
    /* 页面切换过渡（View Transitions API，渐进增强）：
       旧页淡出、新页带一点上升淡入（vtout/vtin，muse.css 末尾）。
       开屏这一次不挂（boot 自己有一套冰晶退场）；不支持的浏览器、
       减少动画开着＝照旧硬切，行为零变化。
       过渡前挂 html.xz-vt 摘玻璃：快照截 backdrop-filter 采样不到背景层，
       顶栏圆钮等玻璃件在部分机型上渲成黑块；模糊也拖慢快照生成。
       计数 vtSeq 防连点：新过渡先挂类、旧过渡后结束，类不许被旧的提前摘走。 */
    if (!firstMount && !skipVt && document.startViewTransition && !rmMotion()) {
      try {
        var vtSeq = (route._vtSeq = (route._vtSeq || 0) + 1);
        document.documentElement.classList.add('xz-vt');
        var vt = document.startViewTransition(apply);
        vt.finished.finally(function () {
          if (route._vtSeq === vtSeq) document.documentElement.classList.remove('xz-vt');
        });
        return;
      } catch (e) { document.documentElement.classList.remove('xz-vt'); }
    }
    apply();
  }
  XZ.go = function (name) { location.hash = '#/' + name; };
  /* 全站每一页顶栏那枚「‹」的唯一落点算法（2026-11-21）：
     能回**上一页**就回上一页；没有上一页（刷新、深链、通知冷启）才落这一页的
     兜底页名。⚠ 别在页面的点击监听里写死 `#/xxx`——入口一改（撤一枚钮、
     多一条进路），写死的那句就退错一层：精神体页 2026-11-21 就是退到了联系人页、
     展柜从抽屉进却退到周边页、信箱从联系人页「回信」进来却退到聊天页，
     同一个病三处。fallback 只表示「不知道从哪儿来时去哪儿」，不是「上一页是谁」。 */
  XZ.back = function (fallback) {
    var prev = XZ.fromHash || XZ.from || '';
    if (prev && prev.split('?')[0] !== cur) { location.hash = '#/' + prev; return; }
    location.hash = '#/' + (fallback || 'home');
  };
  window.addEventListener('hashchange', route);

  /* ===================== 抽屉（切功能页）=====================
     从左边滑出来的一列入口：回复设置 / 聊天美化 / 字卡库 / 信箱 /
     占卜 / 导出数据 / 导入数据。
     底下一句今日一句 —— 首页让位给聊天了，这句话挪到这儿。 */
  var DRAWER = null;

  var DI = {
    contacts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8.4" r="3.6"/><path d="M5.4 19.4c.7-3.2 3.3-5 6.6-5s5.9 1.8 6.6 5"/></svg>',
    /* 权限中心：一枚盾形里两道滑杆——「谁在动、由你调」，不画锁头（锁头像系统权限，吓人）。 */
    perm: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.2 19 6v5.4c0 4.2-2.8 7.3-7 9.4-4.2-2.1-7-5.2-7-9.4V6z"/><path d="M9.2 9.4h5.6M9.2 13h5.6"/></svg>',
    reply: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h10M18 7h2M4 12h4M12 12h8M4 17h8M16 17h4"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="14" cy="17" r="2"/></svg>',
    sound: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6.5 9H3.5v6h3L11 19V5Z"/><path d="M15 9.4a3.6 3.6 0 0 1 0 5.2"/><path d="M17.6 6.8a7 7 0 0 1 0 10.4"/></svg>',
    /* 静音模式两态：响着＝上面那枚 sound 原样；静音＝喇叭加一道叉。
       开关放在侧边栏「其他功能」首行，图标只换这两枚，别另画第三副笔画。 */
    muteOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6.5 9H3.5v6h3L11 19V5Z"/><path d="m15.2 9.5 5.2 5M20.4 9.5l-5.2 5"/></svg>',
    beauty: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5c.9 3.2 1.8 4.1 5 5-3.2.9-4.1 1.8-5 5-.9-3.2-1.8-4.1-5-5 3.2-.9 4.1-1.8 5-5Z"/><path d="M18.5 14.5c.5 1.9 1 2.4 2.9 2.9-1.9.5-2.4 1-2.9 2.9-.5-1.9-1-2.4-2.9-2.9 1.9-.5 2.4-1 2.9-2.9Z"/></svg>',
    /* 主题与主色：一枚调色盘（外圈＋三粒颜料点）。跟夜间那枚月牙分得开：
       月牙是开口的夜，这一枚是闭合的盘。 */
    theme: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.4a8.6 8.6 0 1 0 0 17.2c1.3 0 2.1-.8 2.1-1.9 0-.5-.2-.9-.5-1.3-.3-.4-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6h1.7c2.3 0 3.9-1.6 3.9-3.9 0-4.1-3.8-7.4-8.4-7.4Z"/><circle cx="8.2" cy="9.2" r=".9" fill="currentColor" stroke="none"/><circle cx="12" cy="7.2" r=".9" fill="currentColor" stroke="none"/><circle cx="15.8" cy="9.2" r=".9" fill="currentColor" stroke="none"/></svg>',
    /* 天气（2026-11-21）：底栏那枚钮的三种形——云＋雨、雪花、停（一朵云）。
       跟「雪」开关那枚雪花同一副笔画，见 XZ.openSiteTheme 里那段。 */
    weather: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M7.2 15.4a3.7 3.7 0 0 1 .5-7.3 4.9 4.9 0 0 1 9.3 1.4 3.4 3.4 0 0 1-.4 5.9Z"/><path d="M8.4 18.3 7.8 20M12.2 18.3l-.6 1.7M16 18.3l-.6 1.7"/></svg>',
    weatherSnow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9"/><path d="M12 6.6 10.2 4.8M12 6.6l1.8-1.8M12 17.4l-1.8 1.8M12 17.4l1.8 1.8"/><path d="M8.2 8.9 6.4 8.3M8.2 8.9 7.6 7.1M15.8 15.1l1.8.6M15.8 15.1l.6 1.8M8.2 15.1l-1.8.6M8.2 15.1l-.6 1.8M15.8 8.9l1.8-.6M15.8 8.9l.6-1.8"/></svg>',
    weatherClear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M7.2 15.4a3.7 3.7 0 0 1 .5-7.3 4.9 4.9 0 0 1 9.3 1.4 3.4 3.4 0 0 1-.4 5.9Z"/></svg>',
    /* 雨夹雪：云下一滴雨 ＋ 一枚小雪花（三笔）。 */
    weatherSleet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M7.2 14.1a3.4 3.4 0 0 1 .4-6.8 4.6 4.6 0 0 1 8.7 1.3 3.2 3.2 0 0 1-.4 5.5Z"/><path d="M9 17.2v2.2M7.9 17.9l2.2 1.2M10.1 17.9l-2.2 1.2"/><path d="M15.4 17.2l-.5 2.2"/></svg>',
    /* 薄雾：四道长短不一的横气。 */
    weatherFog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7.6h9M8.4 11h11.6M4 14.4h10M9.6 17.8h10.4"/></svg>',
    /* 雪光：四芒星 ＋ 四道短光。 */
    weatherGlow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4.6l1.5 4.9 4.9 1.5-4.9 1.5L12 17.4l-1.5-4.9L5.6 11l4.9-1.5Z"/><path d="M12 2.6v1.2M12 18.2v1.2M4.4 11H3.2M20.8 11h-1.2"/></svg>',
    fullscreen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V5.6C4 4.7 4.7 4 5.6 4H9M15 4h3.4c.9 0 1.6.7 1.6 1.6V9M20 15v3.4c0 .9-.7 1.6-1.6 1.6H15M9 20H5.6C4.7 20 4 19.3 4 18.4V15"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.4"/><path d="M12 3.6a8.4 8.4 0 0 0 0 16.8Z" fill="currentColor" stroke="none"/></svg>',
    cards: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.6" y="5.4" width="16.8" height="13.2" rx="2.2"/><path d="M7.4 9.4h6M7.4 12.6h9M7.4 15.4h5"/></svg>',
    status: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.4"/><path d="M8.6 13.4c.8 1.5 2 2.2 3.4 2.2s2.6-.7 3.4-2.2"/><path d="M9.2 9.4h.01M14.8 9.4h.01"/></svg>',
    pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-5.6-6.3-5.6-10.2a5.6 5.6 0 0 1 11.2 0C17.6 14.7 12 21 12 21Z"/><circle cx="12" cy="10.6" r="2.1"/></svg>',
    mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.2" y="5.6" width="17.6" height="12.8" rx="2"/><path d="m4.4 7.4 7.6 5.2 7.6-5.2"/></svg>',
    /* 占卜：一张立着的牌，牌面正中一枚四角星（塔罗／雷诺曼共用这一张）。
       旧版月牙＋小星在 16px 下糊成一撇，重画时刻意把牌做成整枚图标的主形，
       星也放大到能在 16px 认出来。 */
    divine: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="3.2" width="12" height="17.6" rx="2.2"/><path d="M12 8.4l.8 2.4 2.4.8-2.4.8-.8 2.4-.8-2.4-2.4-.8 2.4-.8Z"/></svg>',
    /* 抽字符：一枚写着一个「字」的字牌（2026-11-20 重画，去掉角上那粒糊掉的小星）。
       抽屉顶栏那枚钮用 XZ.icon.glyph。 */
    glyph: XZ.icon.glyph,
    /* 周边：一只带盖的方盒（盖沿＋盒身＋中缝），角上一粒四角星＝隐藏款记号。
       2026-11-20 夜起抽屉顶栏第二枚（右）走它；与「拆一枚」的语义同一枚图标。 */
    box: XZ.icon.box,
    /* 展柜（2026-11-21 重画，用户口径「顶栏除了搜索其他三枚都要重新设计」）：
       一口带搁板的柜子，板上摆两件——上一格一枚四角菱星，下一格一枚圆件。
       旧版三根全宽横线＋浮着的小方小圆，22px 下读作「列表/筛选」，完全不像柜子；
       上一轮画整口立柜被否过是「跟旁边那枚字牌钮竖长方框分不开」——现在柜里摆了
       东西、搁板只一道，跟光牌分得开（三版候选 4x 渲过比过：
       _scratch/xz_topbar_icons.cjs → topbar_candidates.png，那几张是判据）。
       抽屉顶栏第一枚（左）走它，点开 #/cabinet。 */
    cab: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="4.2" y="3.6" width="15.6" height="16.8" rx="2.4"/><path d="M4.2 12.6h15.6"/><path d="M12 7.4l1.6 2.2-1.6 2.2-1.6-2.2Z"/><circle cx="12" cy="17" r="1.7"/></svg>',
    export: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15.4V4.6M8.2 8.4 12 4.6l3.8 3.8"/><path d="M4.6 14.6v3.8a1.6 1.6 0 0 0 1.6 1.6h11.6a1.6 1.6 0 0 0 1.6-1.6v-3.8"/></svg>',
    import: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4.6v10.8M8.2 11.6 12 15.4l3.8-3.8"/><path d="M4.6 14.6v3.8a1.6 1.6 0 0 0 1.6 1.6h11.6a1.6 1.6 0 0 0 1.6-1.6v-3.8"/></svg>',
    notify: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8.4a6 6 0 0 0-12 0c0 6-2.4 7.2-2.4 7.2h16.8S18 14.4 18 8.4Z"/><path d="M10 19a2.2 2.2 0 0 0 4 0"/></svg>',
    /* 夜间免打扰（2026-11-21 重画，用户：「重新设计矢量图，现在这个太丑」）：月牙＋一枚四角菱星。
       旧版月牙＋整幅斜杠在 22px 下两笔打架，糊成一团（五版候选 4x 渲过比过：
       _scratch/xz_dnd_icons.cjs → dnd_icons_day/night.png，十字星／z／圆加横都不如这枚）。
       星收在月牙空心里，跟占卜牌面那枚四角星、聊天美化那枚四芒同一族星语；
       别跟底栏那枚闭圆半月（夜间模式）混用：那枚是闭合圆、这枚是开口月牙，剪影分得开。

       2026-11-21 晚二改（用户截图：「这枚感觉很模糊不清晰，跟旁边的矢量图不一样」）：
       病根在**那枚星是描边的**——星半径才 2，描边 1.55 把星心填满、圆头又磨掉四个尖，
       22px 下就是一粒带毛边的墨点，还贴着月牙上尖，右上角糊成一团（放大 6 倍看得最清）。
       星改实心后（半径 1.9、腰 k=.3、中心 (18.4,5.4)）用户仍否：「比之前还丑，线条很突兀」——
       那四个尖是细的，在满行圆头图标里扎出来。**星整个撤掉**，只剩月牙；
       同时整枚缩到 0.88（外径 16.5px → 14.5px），跟旁边几枚（全屏/静音/提醒 都是 15~16）
       同一视觉大小——之前那枚是满格 18 格，比谁都大一号，看着就「重」。
       缩放用 `<g transform>`：笔画跟着缩到 1.36px，正好比别枚细一点，也就没那么扎眼。
       判据图：_scratch/_dnd_ctx_view.png（四版并排＋同一行上下文）、_shots/_dnd_after.png。
       ⚠ 别再往里加星／加点／加斜杠。 */
    dnd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(12 12.1) scale(.88) translate(-12 -12.1)"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></g></svg>',
    storage: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="6.4" rx="7.2" ry="2.8"/><path d="M4.8 6.4v5.2c0 1.5 3.2 2.8 7.2 2.8s7.2-1.3 7.2-2.8V6.4"/><path d="M4.8 11.6V17c0 1.5 3.2 2.8 7.2 2.8s7.2-1.3 7.2-2.8v-5.4"/></svg>',
    /* 搜索聊天记录（2026-11-20）：抽屉右上角那一枚放大镜。 */
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.8" cy="10.8" r="6.2"/><path d="m15.4 15.4 4.4 4.4"/></svg>',
    /* 搜索面板里「按日期翻聊天」那枚月历（2026-11-20）：一页纸的日历，
       与联系人页那枚「翻日期」不是同一件事（那边翻的是主页的面板）。 */
    calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.6" y="5" width="16.8" height="15" rx="2.2"/><path d="M8 2.8v4M16 2.8v4M3.6 10h16.8"/></svg>',
    /* 版本更新：一枚带折角的标签 */
    version: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.8 7.4A2.4 2.4 0 0 1 7.2 5h6.9l4.9 4.9v7.7a2.4 2.4 0 0 1-2.4 2.4H7.2a2.4 2.4 0 0 1-2.4-2.4Z"/><path d="M14.1 5v4.8h4.9"/><path d="M8.4 13.4h6.8M8.4 16.2h4.6"/></svg>',
    music: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="17.4" r="2.6"/><circle cx="17" cy="15.4" r="2.6"/><path d="M9.6 17.4V6.8l9.9-2v10.6"/></svg>',
    /* 装扮权限：一件平铺的小衣服（TA 和我换头像/昵称/气泡/背景）。
       旧衣架的钩子与尖三角在 16px 下像个箭头，换成对称衣身＋一道圆领，
       整枚轮廓撑满又留白，跟抽屉里其他图标同一副笔画。 */
    deco: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.2 4.2h5.6l4.4 2.4 2.1 3.8-3.2 1.7-1.3-2v9.2a1.4 1.4 0 0 1-1.4 1.4H8.6a1.4 1.4 0 0 1-1.4-1.4V10.1L5.9 12.1 2.7 10.4l2.1-3.8Z"/><path d="M9.2 4.2c.3 1.9 1.4 2.8 2.8 2.8s2.5-.9 2.8-2.8"/></svg>',
    /* 经期记录：一页日历，格子里一枚小圆点＝记下的那一天。
       走灰阶线条，不用粉色（全站只冰蓝一支色相的红线不破）。 */
    period: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.6" y="5.2" width="16.8" height="15" rx="2.2"/><path d="M8 2.8v4M16 2.8v4M3.6 10h16.8"/><circle cx="9" cy="14.6" r="1.5" fill="currentColor" stroke="none"/><path d="M13 14.6h3.4"/></svg>',
    /* 屏幕适配：三根滑杆——顶栏位置与底栏面板高度都在这台设备上调。
       入口 2026-11-20 夜搬进「这台设备」目录（底栏齿轮钮），跟声音/存储同一册。 */
    screen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7.5h8M16 7.5h4M4 12h4M12 12h8M4 16.5h10M18 16.5h2"/><circle cx="14" cy="7.5" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="16" cy="16.5" r="2"/></svg>',
    /* 开屏图片（2026-11-24）：一枚相框里一座山一轮太阳＝「放一张照片进去」。
       跟屏幕适配那排滑杆、聊天美化那枚裙形都分得开。 */
    pic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.4" y="4.8" width="17.2" height="14.4" rx="2.2"/><circle cx="8.6" cy="9.4" r="1.5"/><path d="m4.4 17.6 4.9-4.9 3.3 3.3 2.7-2.7 4.3 4.3"/></svg>',
    /* 语言（2026-11-21）：一枚经纬地球——「换一整套字」的通用符。
       站里没有第二枚是「圆＋横线＋一道经弧」的，跟屏幕适配那排滑杆分得开。 */
    lang: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.4"/><path d="M3.8 12h16.4"/><path d="M12 3.6c2.2 2.3 3.4 5.2 3.4 8.4s-1.2 6.1-3.4 8.4c-2.2-2.3-3.4-5.2-3.4-8.4s1.2-6.1 3.4-8.4Z"/></svg>',
    /* 聊天统计／通话记录（2026-11-20，言字卡同源）：三根柱＋底线；听筒＋两道记录线。
       path 照言字卡入口的图标画法，笔画口径跟抽屉里其他图标同一副（1.5 细线）。 */
    stats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.4 19.6h15.2"/><path d="M7.4 19.6v-5.4M12 19.6V8.4M16.6 19.6v-8"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h3.4l1.5 3.9-2 1.3a11 11 0 0 0 5.9 5.9l1.3-2L19 14.6V18a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2z"/><path d="M14.5 4.5h6M14.5 8h4.5"/></svg>'
  };

  /* 抽屉分两组：其他功能 / 这一位。
     按人打开抽屉时的念头分——想用个功能、调当前这位；「调这台手机」全归底栏那枚齿轮。
     「这台设备」整组（声音／屏幕／安装／存储／版本／存档进出）2026-11-20 搬进底栏那枚齿轮钮开的
     `XZ.openDevicePanel()`——抽屉里不再重复摆一行；屏幕适配 2026-11-20 夜也跟过去，
     抽屉里原来那一格「设置」同日撤掉（用户口径：两条入口指向同一页＝多设计一个）。
     ⚠ 「就地开关／设备口」不进组：夜间、全屏、静音、夜间免打扰、天气、消息提醒、这台设备
        压成**抽屉最底下那一排图标钮**（.dw-tool）。静音 2026-11-20 晚、夜间免打扰
        2026-11-21 先后按用户口径从「其他功能」搬下来——人已搬到顶栏，底栏宽裕，
        七枚 32px 并排（7×32＋6×5＝254）离 340 上限还远，窄屏 84% 也放得下。
        接口照旧：data-k / aria-pressed / .fs-state / small 都留着（量具照钩），
        只是眼睛看见的是矢量图，状态靠图标钮自己「亮起来」（CSS v49/v68 段）。 */
  /* 静音副标给读屏与量具用（视觉上 small 收起）；放在 TOOLS 之前初始化，
     免得 hoist 后拿到 undefined。 */
  var MUTE_SUB = '消息、铃声与按钮音都不响 · 当前关';
  var TOOLS = [
    { k: 'night', ic: DI.moon, name: '夜间模式', sub: '夜里看 · 当前关' },
    { k: 'fullscreen', ic: DI.fullscreen, name: '全屏模式', sub: '铺满屏幕 · 当前关' },
    { k: 'mute', ic: DI.sound, name: '静音模式', sub: MUTE_SUB, toggle: true },
    /* 夜间免打扰（2026-11-21 用户口径：「把夜间免打扰模式的按钮也放在侧边栏的底部」）：
       从「其他功能」首行搬进底栏，排在静音后面（都是「夜里别来扰」那一族）。
       点一下＝「现在开启/关闭」就地切（XZ.toggleNightDnd，静音同款，不收抽屉）；
       它比静音多一层「每晚怎么开」的三档（问一问／自动开／不用了）——那一层
       收在整页面板里，**长按这枚钮**（500ms，桌面右键同款，虚拟精神体长按头像
       同一套手势语）才进，列表里不再摆第二行。 */
    { k: 'dnd', ic: DI.dnd, name: '夜间免打扰', sub: '夜里 23:00–07:00 · TA 不来扰 · 没开', toggle: true },
    /* 天气（2026-11-21 用户口径：「把那个按钮放在侧边栏的底部」）：
       雨 / 雪 / 小雪就地换，点开是一整页面板（XZ.openWeather），
       预览小窗 ＋ 四格，选哪一档当场换。节奏走稳走静，见 winter.js 文件头。 */
    { k: 'weather', ic: DI.weather, name: '天气', sub: '雨 · 雪 · 小雪 · 当前下雪', toggle: true },
    { k: 'notify', ic: DI.notify, name: '消息提醒', sub: '保活、前台弹窗、后台通知' },
    /* 这台设备（2026-11-20 晚用户口径）：圈起来那枚齿轮原先开「回复设置」——
       「打开的按钮应该更合适放这台设备」。齿轮改开设备页；回复设置回到侧边栏
       「这一位」当一行（TA 怎么回话是人的事，不是这台机器的事）。
       齿轮与抽周边页右上角那枚共用 XZ.icon.gear，别另画一个。 */
    { k: 'device', ic: XZ.icon.gear, name: '这台设备', sub: '音效、安装、存储、版本与存档' }
  ];
  var GROUPS = [
    { name: '其他功能', items: [
      /* 静音模式 2026-11-20 晚、夜间免打扰 2026-11-21 先后按用户口径从这一组
         搬到底栏图标排（免打扰那枚长按开三档面板，见 TOOLS 里那条注）：
         「其他功能」首行现在是字卡库。 */
      { k: 'cards', ic: DI.cards, name: '字卡库', sub: 'TA 说话的底气' },
      { k: 'letter', ic: DI.mail, name: '信箱', sub: '写信 · 等 TA 来信' },
      { k: 'divine', ic: DI.divine, name: '占卜', sub: '塔罗与雷诺曼' },
      /* 一起听（2026-11-20 晚用户口径）：从联系人主页「音乐」页签搬回侧边栏，
         跟字卡库/信箱/占卜并排；点开仍是 #/player 那一整页。 */
      { k: 'player', ic: DI.music, name: '一起听', sub: '翻歌单 · 放一首' },
      /* 经期记录（2026-11-20）：「我的」身体账，全局一本、不按联系人分；
         点开 #/period 整页，记日子与推算下一次。 */
      { k: 'period', ic: DI.period, name: '经期记录', sub: '记下日子 · 推算下次' },
      /* 抽字符／抽盲盒不进抽屉（2026-11-19 用户口径）：这两个入口只摆在
         联系人页的快捷入口排里（view-profile.js 的 pf-tabs）——账本来就按人各一本，
         从「这一位」的点进去才顺。 */
      /* 日程／状态两册并成一册（2026-11-20 晚用户口径：机制一样，合成一个入口，
         页内切 tag）。存档仍是 data.dlLib 与 data.misc.status 两套，互不迁移；
         页内「用途」tag 走 openCardLib 换页，两册各自的 openDlLib／openMiscLib 原样保留。 */
      { k: 'cardlib', ic: DI.pin, name: '日程与状态字卡库', sub: 'TA 在哪 · 此刻在干嘛' },
      /* 聊天统计（2026-11-20，言字卡同源）：说了多少、哪句说得最多、哪几个钟头
         最热闹——整页 sheet，页签在概览／时段／字卡／通话／听歌／时光线之间切。 */
      { k: 'stats', ic: DI.stats, name: '聊天统计', sub: '说了多少 · 哪句说得最多' },
      /* 通话记录（2026-11-20，言字卡同源）：每一通语音／视频留一条——结果、时长、
         这一通 TA 说过的话。通话本体在聊天页顶栏那枚话筒（view-chuanxun.js）。 */
      { k: 'calllog', ic: DI.phone, name: '通话记录', sub: '每一通的结果与时长' }
    ]},
    { name: '这一位', items: [
      /* 联系人行 2026-11-20 用户圈图撤掉：顶栏那枚「头像＋名字＋›」（.who）本来就进
         同一个联系人面板（showPane('contacts')），列表这行是重复的，留着反而多一处。
         DI.contacts 与点击分支留着不删（防御性，别处万一还按 data-k 钩），只是这里不再摆一行。 */
      /* 回复设置 2026-11-20 晚十四改：按用户口径从这一组删掉（「最底下我不是已经有了吗」）——
         它现在住在底栏齿轮开的「这台设备」目录里（k:'ta'），抽屉里不再多摆一行。 */
      { k: 'beauty', ic: DI.beauty, name: '聊天美化', sub: '气泡、背景、字色' },
      /* 横幅美化（2026-11-21）：桌面前台弹窗那一条横幅自己的颜色与形状。
         跟「聊天美化」是两页——那个改的是聊天页气泡（还带「这一位」），
         这个只改通知横幅，跟哪一位联系人都无关。 */
      { k: 'fgbeauty', ic: DI.beauty, name: '横幅美化', sub: '前台弹窗的颜色与形状' },
      /* 主题与主色（2026-11-21）：外观、雪、主色、饱和度——整站一套，不属于哪一位联系人。 */
      { k: 'sitetheme', ic: DI.theme, name: '主题与主色', sub: '外观、雪、主色、饱和度' },
      /* 装扮权限（2026-11-19）：TA 的头像/昵称/气泡/背景，逐项授权「允许 TA 自己换」。
         原先做成联系人页第七枚快捷入口，同日按用户口径搬进抽屉（顶部栏最左那枚打开的这一页）。 */
      { k: 'deco', ic: DI.deco, name: '装扮权限', sub: 'TA 和我的头像、昵称、气泡' }
    ]}
    /* 「设置」那一格 2026-11-20 夜撤掉（用户口径：「把侧边栏的屏幕适配也放到底部的设置里」）。
       屏幕适配本来只管这台手机屏上的位置（顶栏贴多高、底栏面板能长多高），
       跟声音／存储／版本一样是「这台机器上的事」——收进底栏齿轮钮开的
       `XZ.openDevicePanel()` 那一册，抽屉里不再单开一格、也不在两处摆同一个入口。 */
  ];

  /* ---------- 安装到桌面（2026-11-19；2026-11-22 入口撤，用户口径「把添加到主屏幕的按钮删掉」）----------
     原来在「这台设备」册里摆一枚入口行：攒着 beforeinstallprompt、等用户亲手点才弹安装框。
     入口行删掉之后（浏览器菜单 →「添加到主屏幕」本来就装得到），只留这一手：
     拦住 Chrome/Edge 自发的安装横幅——「不自动弹、不打断聊天」的口径跟入口在不在没关系。 */
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); });

  /* 一行入口的壳。开关仍带 data-k / aria-pressed / .fs-state / small
     —— 全屏那套量具靠这些下钩，收纳只改排布，不拆接口。 */
  function dwItem(m, toggle) {
    return '<button class="drawer-item" type="button" data-k="' + m.k + '"' +
      /* 静音钮本身不出触点音：开的那一下也不该先「嗒」一声再静下来。 */
      (m.k === 'mute' ? ' data-tap-silent' : '') +
      (toggle ? ' aria-pressed="false"' : '') + '>' +
      '<span class="di">' + m.ic + '</span>' +
      '<span class="dl">' + XZ.esc(m.name) + '<small>' + XZ.esc(m.sub) + '</small></span>' +
      (toggle ? '<span class="fs-state">关</span>' : '') +
      '</button>';
  }

  /* 底栏那排图标钮的壳（2026-11-20 五枚 → 2026-11-21 七枚：
     夜间／全屏／静音／夜间免打扰／天气／消息提醒／这台设备）。
     toggle=true 的几枚（夜间／全屏／静音／免打扰／天气）带 aria-pressed ＋ .fs-state；
     .fs-state 与 small 在 CSS 里只对读屏可见（视觉上靠图标钮「亮起来」说状态），
     但节点必须留着：fsPaint / nightPaint / mutePaint / dndPaint / weatherPaint 与量具都按它们回显。 */
  function dwTool(m, toggle) {
    return '<button class="dw-tool" type="button" data-k="' + m.k + '"' +
      /* 静音钮自己不出触点音：开的那一下不该先「嗒」一声再静下来。 */
      (m.k === 'mute' ? ' data-tap-silent' : '') +
      ' title="' + XZ.esc(m.name) + '" aria-label="' + XZ.esc(m.name) + '"' +
      (toggle ? ' aria-pressed="false"' : '') + '>' +
      m.ic +
      '<small>' + XZ.esc(m.sub) + '</small>' +
      (toggle ? '<span class="fs-state">关</span>' : '') +
      '</button>';
  }

  XZ.openDrawer = function (pane) {
    XZ.closeDrawer();
    var ovl = document.createElement('div');
    ovl.className = 'drawer-ov';
    ovl.innerHTML =
      '<aside class="drawer" role="dialog" aria-label="功能">' +
      '<div class="dw-pane" data-pane="menu">' +
      /* 顶上那枚「回复设置」大卡 2026-11-20 按用户口径撤掉——
         它现在只住在底栏那枚齿轮钮里（同一页，别在抽屉顶上再摆一张）。 */
      /* 右上角一枚放大镜：搜索**当前这一位**的聊天记录（2026-11-20 用户圈图）。
         只在这一面（功能列表）有；换到联系人那一面时跟着藏起来。 */
      /* 放大镜左边一枚字牌钮（2026-11-20 晚用户口径：抽字符从联系人页挪到侧边栏）：
         跟放大镜同一套范围——在谁的聊天页打开，看的就是谁那本集邮册
         （账本来就按人各存一本，glyph.js 的 glyphRoot(cid)）。 */
      /* 顶栏左边＝这一位（头像＋名字＋›，点开换一位）。2026-11-20 用户圈图口径：
         从底栏搬到顶栏；底栏只留那四枚矢量图钮，名字在抽屉里仍只写这一处。 */
      /* 顶栏右边四枚钮（2026-11-20 夜用户圈图定序）：展柜 · 周边 · 抽字符 · 搜索。
         用户原话「圈起来的地方左边放【抽周边】里的【展柜】功能，右边放【抽周边】功能，
         但要改名为【周边】」——展柜原本藏在周边页右上角那枚「柜子」里，这一步提到抽屉级；
         周边（原抽周边）同理从联系人页顶栏搬到这儿。两枚都不再在别处摆第二个入口
         （用户口径：两条入口指向同一页＝多设计一个）。 */
      '<div class="dw-topbar">' +
      '<button class="who" type="button" data-act="contacts" aria-label="切换联系人">' +
      '<span class="ava">' + XZ.faceHTML() + '</span>' +
      '<span class="wtxt"><b class="nm">' + XZ.esc(XZ.contactName()) + '</b></span>' +
      '<span class="go" aria-hidden="true">›</span>' +
      '</button>' +
      '<div class="dw-top-acts">' +
      '<button class="dw-ic dw-cab" type="button" data-act="cabinet" aria-label="展柜" title="展柜 · 摆出来的周边">' +
      DI.cab + '</button>' +
      '<button class="dw-ic dw-box" type="button" data-act="box" aria-label="周边" title="周边 · 拆一枚">' +
      DI.box + '</button>' +
      '<button class="dw-ic dw-glyph" type="button" data-act="glyph" aria-label="抽字符" title="抽字符 · 我抽 TA 抽">' +
      DI.glyph + '</button>' +
      '<button class="dw-ic dw-search" type="button" data-act="search" aria-label="搜索聊天记录" title="搜索聊天记录">' +
      DI.search + '</button>' +
      '</div>' +
      '</div>' +
      '<nav class="drawer-list">' +
      GROUPS.filter(function (g) {
        /* 精简入口＝只收起「其他功能」那一格，设置与联系人照常进。 */
        return !XZ.permOn('lean') || g.name !== '其他功能';
      }).map(function (g) {
        /* 群不认「一位人」的行（2026-11-21）：装扮权限是给某一位换装授权的，
           群里没有单独的 TA；行就地收起，别摆一枚点了没反应的。 */
        var items = g.items.filter(function (m) {
          return !(XZ.isGroup() && m.k === 'deco');
        });
        if (!items.length) return '';
        return '<div class="dw-grp"><div class="dw-gt">' + XZ.esc(g.name) + '</div>' +
          items.map(function (m) { return dwItem(m, !!m.toggle); }).join('') +
          '</div>';
      }).join('') +
      '</nav>' +
      /* 抽屉底栏（2026-11-20 用户截图圈定 → 同日晚再改；2026-11-21 免打扰、天气也进来）：
         这一位已搬到顶栏，这里只留一排矢量图钮——夜间／全屏／静音／免打扰／天气／消息提醒／这台设备，
         居中一排。版本号那行字按用户口径删掉，要看版本走齿轮钮里的「版本更新」或开屏落款。 */
      '<div class="dw-foot">' +
      '<div class="dw-tools">' +
      TOOLS.map(function (m) { return dwTool(m, m.k !== 'notify' && m.k !== 'device'); }).join('') +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="dw-pane" data-pane="contacts" hidden>' +
      '<div class="dw-chd">' +
      '<button class="dw-back" type="button" data-act="back" aria-label="回到功能">' + XZ.icon.back + '</button>' +
      '<b>联系人</b>' +
      '<button class="dw-add" type="button" data-act="add">＋ 新的</button>' +
      '</div>' +
      '<div class="dw-clist" id="dwClist"></div>' +
      '</div>' +
      /* 底下一句「今日一句」+ 条数整块撤掉了（2026-11-18 用户截图圈的）：
         那句挡着抽屉，话挪进点头像的名片里；条数在字卡库页本来就有。 */
      '</aside>';
    app.appendChild(ovl);
    DRAWER = ovl;
    /* 焦点进层 ＋ Esc 关抽屉（层栈那一支）＋ 关掉后焦点还给开它的那枚按钮 */
    ovl._prevFocus = document.activeElement;
    var dwEl = null;
    try {
      dwEl = ovl.querySelector('.drawer');
      dwEl.setAttribute('tabindex', '-1');
      dwEl.focus({ preventScroll: true });
    } catch (e) {}
    pushLayer(drawerOut, dwEl);
    /* 展柜钮上的「新」标（2026-11-20 夜）：柜子里有他没看过的东西才亮一枚冰蓝点。
       原先这标挂在周边页右上角那枚「柜子」上，入口搬进抽屉就连着搬过来。 */
    try {
      var cabBtn = ovl.querySelector('[data-act="cabinet"]');
      if (cabBtn && XZ.cabNewCount && XZ.cabNewCount(XZ.contactId()) > 0) cabBtn.classList.add('is-new');
    } catch (e) {}
    fsPaint();
    nightPaint();
    mutePaint();
    dndPaint();
    weatherPaint();
    /* 顶上那枚权限卡的「20/22」计数跟着卡一起撤了（2026-11-20）：现在开着几项
       在回复设置面板的汇总行里看，抽屉不再重复报一遍。 */

    var menuPane = ovl.querySelector('[data-pane="menu"]');
    var clPane = ovl.querySelector('[data-pane="contacts"]');
    var clist = ovl.querySelector('#dwClist');

    function showPane(which) {
      var contacts = which === 'contacts';
      menuPane.hidden = contacts;
      clPane.hidden = !contacts;
      if (contacts) paintContacts();
    }

    /* 联系人列表：头像 + 名字 + 最后一句 + 当前标记；尾巴一枚「改」。
       群（2026-11-21）混排在这里：头像走 faceHTML 自动出成员拼格，
       没说过话时副行报成员数；「改」那枚点开的是群编辑器（改群名/拉人踢人）。 */
    function paintContacts() {
      var list = XZ.contacts();
      var cur = XZ.contactId();
      clist.innerHTML = list.map(function (c) {
        var isG = c.kind === 'group';
        var msgs = XZ.chat(c.id).msgs;
        var last = msgs.length ? msgs[msgs.length - 1] : null;
        var sub = last
          ? (last.kind === 'voice' ? '语音' : last.kind === 'image' ? '图片' : last.kind === 'poke' ? '拍一拍'
            : (last.kind === 'gift' && last.gift && last.gift.name) ? ('礼物 · ' + last.gift.name)
            : (last.kind === 'takeout' && last.takeout && last.takeout.shop) ? ('外卖 · ' + last.takeout.shop)
            : (last.kind === 'box' && last.box && last.box.name) ? ('周边 · ' + last.box.name)
            : last.kind === 'ask' ? ('问答 · ' + (last.text || ''))
            : last.text || '')
          : (isG ? (XZ.membersOf(c.id).length + ' 位成员 · 还没说过话') : '还没说过话');
        return '<div class="c-row' + (c.id === cur ? ' on' : '') + '">' +
          '<button class="c-main" type="button" data-cid="' + XZ.esc(c.id) + '">' +
          '<span class="c-ava">' + XZ.faceHTML(c.id) + '</span>' +
          '<span class="c-txt"><b class="c-nm">' + XZ.esc(c.name) + '</b>' +
          '<small class="c-sub">' + XZ.esc(sub) + '</small></span>' +
          '<span class="c-now">' + (c.id === cur ? '当前' : '') + '</span>' +
          '</button>' +
          '<button class="c-edit" type="button" data-edit="' + XZ.esc(c.id) + '" aria-label="改这位" title="改这位">' + XZ.icon.dots + '</button>' +
          '</div>';
      }).join('');
      clist.querySelectorAll('.c-main').forEach(function (b) {
        b.addEventListener('click', function () {
          XZ.switchContact(b.dataset.cid);
          drawerOut();
        });
      });
      clist.querySelectorAll('.c-edit').forEach(function (b) {
        b.addEventListener('click', function () {
          /* 群行点「改」＝群编辑器（2026-11-21）；联系人行照旧开「这一位」。 */
          if (XZ.isGroup(b.dataset.edit)) XZ.openGroupEditor(b.dataset.edit);
          else XZ.openContactEditor(b.dataset.edit);
        });
      });
    }

    ovl.addEventListener('click', function (e) { if (e.target === ovl) drawerOut(); });
    ovl.querySelector('.who').addEventListener('click', function () { showPane('contacts'); });
    ovl.querySelector('[data-act="back"]').addEventListener('click', function () { showPane('menu'); });
    /* ＋新的（2026-11-21 群聊配套）：先摊一枚选择行——加联系人还是拉个群。
       言字卡会话列表同一道口；两支各开各的编辑面板，旧的直接开联系人编辑器的路保留在行里。 */
    ovl.querySelector('[data-act="add"]').addEventListener('click', function () { XZ.openChatAdd(); });
    /* 搜索聊天记录（2026-11-20）：范围在**点放大镜这一刻**定下来——
       在谁的聊天页（抽屉里刚换过人也算）就只搜那一本（XZ.contactId）。
       抽屉先收（程序口，当场摘），再铺整页搜索面板。 */
    ovl.querySelector('[data-act="search"]').addEventListener('click', function () {
      var cid = XZ.contactId();
      XZ.closeDrawer();
      XZ.openChatSearch(cid);
    });
    /* 抽字符（2026-11-20 晚）：跟放大镜同一套范围口径——在谁的聊天页打开就是谁的册子。
       整页读的是 XZ.contactId()，所以只要先收抽屉再跳 #/glyph 就够，不用另传 cid。 */
    ovl.querySelector('[data-act="glyph"]').addEventListener('click', function () {
      XZ.closeDrawer();
      XZ.go('glyph');
    });
    /* 展柜（2026-11-20 夜）：整页 #/cabinet，看的是当前这一位的柜子，
       跟 #/box 一样读 XZ.contactId()，不另传 cid——不用先切人。 */
    ovl.querySelector('[data-act="cabinet"]').addEventListener('click', function () {
      XZ.closeDrawer();
      XZ.go('cabinet');
    });
    /* 周边（2026-11-20 夜改名，原「抽周边」）：整页 #/box，同上按当前这一位读账。 */
    ovl.querySelector('[data-act="box"]').addEventListener('click', function () {
      XZ.closeDrawer();
      XZ.go('box');
    });
    /* 底栏那排图标钮（2026-11-20 五枚 → 2026-11-21 六枚）：夜间／全屏／静音／夜间免打扰
       就地切，消息提醒开整页，这台设备开「声音／安装／存储／版本／存档」那一页
       （2026-11-20 晚改的：原先这枚齿轮开回复设置）。
       它们不是 .drawer-item（那是列表行），单独接一条线——data-k 与列表入口同一套口径，
       fsPaint/nightPaint/mutePaint/dndPaint 与量具照旧按 [data-k] 找。
       免打扰的长按（2026-11-21）：按住 500ms 开整页面板（「每晚怎么开」三档那层，
       桌面右键同款——长按消息菜单 500ms、长按头像开精神体的同一族手势）；
       长按出过面板后，跟手的那一下 click 要吞掉（不然面板底下还会切一次开关）；
       触屏长按顺带会冒 contextmenu 的浏览器也由 lpFired 挡住，不双开。 */
    ovl.querySelectorAll('.dw-tool').forEach(function (b) {
      var lpT = 0, lpFired = false, lpMouse = false;
      var stopLP = function () { if (lpT) { clearTimeout(lpT); lpT = 0; } };
      if (b.dataset.k === 'dnd') {
        /* 长按已满 500ms：等松手再开面板（2026-11-22 红米 K80 APK 实测同源病——
           手指还按着时 closeDrawer 会把这枚钮连抽屉一起拆走，WebView 的触摸流
           断在死节点上，之后整页点什么都没反应）。pointerup 在 window 捕获层接
           （松手指哪儿都算这一按收尾）；pointercancel＝系统把手势抢走，不进，
           也不吞下一次点击。跟手那一下 click 由 lpFired 吞掉（面板落地前的
           最后一件 DOM 拆除发生在 pointerup 里，click 多半派不到钮上，留着兜底）。 */
        var armNightPanel = function () {
          var up = function () {
            window.removeEventListener('pointerup', up, true);
            window.removeEventListener('pointercancel', cancel, true);
            XZ.closeDrawer();
            XZ.openNightPanel();
          };
          var cancel = function () {
            window.removeEventListener('pointerup', up, true);
            window.removeEventListener('pointercancel', cancel, true);
            lpFired = false;
          };
          window.addEventListener('pointerup', up, true);
          window.addEventListener('pointercancel', cancel, true);
        };
        b.addEventListener('pointerdown', function (e) {
          lpMouse = e.pointerType === 'mouse';
          lpFired = false;
          stopLP();
          lpT = setTimeout(function () {
            lpT = 0; lpFired = true;
            armNightPanel();
          }, 500);
        });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (t) {
          b.addEventListener(t, stopLP);
        });
        b.addEventListener('contextmenu', function (e) {
          e.preventDefault();   /* 触屏长按冒的原生菜单一律挡（顶栏 hero 同款） */
          if (!lpMouse || lpFired) return;   /* 触屏走「松手再开」那条路；桌面右键就地开 */
          stopLP();
          XZ.closeDrawer();
          XZ.openNightPanel();
        });
      }
      b.addEventListener('click', function () {
        var k = b.dataset.k;
        if (k === 'night') { XZ.toggleNight(); return; }
        if (k === 'fullscreen') { XZ.toggleFullscreen(); return; }
        if (k === 'mute') { XZ.toggleMute(); return; }
        if (k === 'dnd') {
          if (lpFired) { lpFired = false; return; }   /* 长按后跟来的那一下 click：吞 */
          XZ.toggleNightDnd();
          return;
        }
        if (k === 'weather') { XZ.closeDrawer(); XZ.openWeather(); return; }
        XZ.closeDrawer();
        if (k === 'notify') XZ.openNotifySettings();
        else if (k === 'device') XZ.openDevicePanel();
      });
    });
    ovl.querySelectorAll('.drawer-item').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.dataset.k;
        if (k === 'contacts') { showPane('contacts'); return; }
        if (k === 'fullscreen') { XZ.toggleFullscreen(); return; }
        if (k === 'night') { XZ.toggleNight(); return; }
        XZ.closeDrawer();
        /* 声音／安装／存储／版本／导出／导入 六口 2026-11-20 晚整组搬进
           `XZ.openDevicePanel()`（底栏齿轮钮），这里不再有它们的行。 */
        if (k === 'perm') XZ.openTaPanel();
        else if (k === 'beauty') XZ.openBeautySettings();
        else if (k === 'fgbeauty') XZ.openFgBeauty();
        else if (k === 'sitetheme') XZ.openSiteTheme();
        else if (k === 'cards') XZ.go('cards');
        else if (k === 'letter') XZ.go('letter');
        else if (k === 'divine') XZ.go('divine');
        else if (k === 'player') XZ.go('player');
        else if (k === 'period') XZ.go('period');
        /* glyph／box／cabinet 都不在列表行里：2026-11-20 夜起三枚都在抽屉顶栏
           （data-act="glyph" / "box" / "cabinet"），列表不再摆第二行。 */
        else if (k === 'cardlib') XZ.openCardLib();
        else if (k === 'deco') XZ.openDecoPanel();
        /* screen 2026-11-20 夜搬进「这台设备」（底栏齿轮钮）：抽屉里已无这一行，
           分叉跟着删掉——同一个入口不在两处各留一条路。 */
        else if (k === 'stats') XZ.openChatStats();
        else if (k === 'calllog') XZ.openCallLog();
      });
    });
    if (pane === 'contacts') showPane('contacts');
  };

  /* ---------- 这台设备（2026-11-20 晚）----------
     用户圈了抽屉底栏那枚齿轮：「打开的按钮应该更合适放这台设备」。
     于是齿轮改开这一页——声音、屏幕、装到桌面、存储、版本、存档进出都是「这台机器」上的事，
     收成一册；回复设置（TA 怎么回话）也在这册里，各归各位。
     每行与抽屉行同构（.drawer-item，量具照旧按 [data-k] 找），点了各自开原来的那一层，
     一个功能都没丢、一份实现都没抄第二遍。
     ⚠ 这一册是「这台机器」的唯一入口：凡是只管本机、不随存档走的东西（屏幕适配、
       存储、版本、存档进出），都摆这里；抽屉里不再另开一格重复摆。 */
  function dvRow(m) {
    return '<button class="drawer-item dv-row" type="button" data-k="' + m.k + '">' +
      '<span class="di">' + m.ic + '</span>' +
      '<span class="dl">' + XZ.esc(m.name) + '<small>' + XZ.esc(m.sub) + '</small></span>' +
      '<span class="dv-go" aria-hidden="true">›</span>' +
      '</button>';
  }
  XZ.openDevicePanel = function () {
    var rows = [
      /* 回复设置（2026-11-20 晚十四改）：用户口径「最底下我不是已经有了吗，你莫名其妙多设计一个」——
         抽屉里那行删掉，改从这枚齿轮进来：它跟音效、存储一样，都是"这一台机器上的设置"那一册里的一页。 */
      { k: 'ta', ic: DI.gear || XZ.icon.gear, name: '回复设置', sub: 'TA 做什么你说了算 · 开关概率一起管' },
      { k: 'sound', ic: DI.sound, name: '音效设置', sub: '消息音、铃声、按钮音' },
      /* 通话设置（2026-11-20，言字卡 callSettings 同源）：打给 TA 的规矩一本账——
         四种结局的概率、响铃与自动挂断、接通问候、TA 会不会打来。 */
      { k: 'callset', ic: DI.phone, name: '通话设置', sub: '接不接、打多久 · 问候与来电' },
      /* MiniMax 语音（2026-11-20 夜，照言字卡）：Key/模型/接口这一台设备一份，
         音色按人在「回复设置 → 朗读音色」里绑。两处入口、同一份 data.minimax。 */
      { k: 'minimax', ic: DI.sound, name: 'MiniMax 语音', sub: '把 TA 的话念出来 · Key、模型与音色' },
      /* 屏幕适配（2026-11-20 夜，从抽屉「设置」那一格搬来）：用户口径「把侧边栏的屏幕适配也放到底部的设置里」——
         顶栏贴多高、底栏面板能长多高，本来就是这台手机屏上的事，跟声音/存储一样收进这一册。
         入口没变（仍是 XZ.openScreenFit 那一整页），抽屉里那一格同日撤掉，不在两处摆同一个入口。 */
      { k: 'screen', ic: DI.screen, name: '屏幕适配', sub: '顶栏位置 · 底栏面板高度' },
      /* 开屏图片（2026-11-24 十五改）：开屏窗外原来是内置的一张霜枝景，用户要求
         「图片取消，设置为用户自己上传图片」——照片换成他自己传的那张，字节存本机 IDB、
         引用记 settings.bootPic。跟屏幕适配同一册：都是「这台机器上看什么」的事。 */
      { k: 'bootpic', ic: DI.pic, name: '开屏图片', sub: '开屏窗外那张照片 · 你传的' },
      /* 语言（2026-11-21）：界面文字简体/繁體。跟屏幕适配同一册——都是「这台机器上看字的习惯」；
         真值在 settings.lang（随存档走，整包导出导入带着），不是本机偏好。
         面板与显示层转换在 js/lang.js，切档存档后刷新一次（只做单向字形转换）。 */
      { k: 'lang', ic: DI.lang, name: '语言', sub: '界面文字 · 简体 / 繁體' },
      /* 安装到桌面那一行 2026-11-22 按用户口径撤掉（浏览器菜单 →「添加到主屏幕」本来就装得到）。 */
      { k: 'storage', ic: DI.storage, name: '查看存储', sub: '这台机器占了多少地方' },
      /* 版本号与更新记录（2026-11-19）：发版只改 js/version.js，这里只取。 */
      { k: 'version', ic: DI.version, name: '版本更新', sub: 'v' + (XZ.VERSION || '0.1.0') + ' · ' + (XZ.VERSION_STAGE || '开发测试中') },
      { k: 'export', ic: DI.export, name: '导出数据', sub: '存一份在手上' },
      { k: 'import', ic: DI.import, name: '导入数据', sub: '把存档读回来' }
    ].filter(function (r) {
      /* 群没有单独的「TA」（2026-11-21）：回复设置与通话设置两行就地收起；
         音效/屏幕/存储/版本这些设备行照常，不按会话类型分。 */
      return !(XZ.isGroup() && (r.k === 'ta' || r.k === 'callset'));
    });
    XZ.sheet('这台设备',
      '<p class="hint">声音、屏幕、存储、版本、存档——都只在这台机器上。</p>' +
      '<div class="dv-list" id="dvList">' + rows.map(dvRow).join('') + '</div>',
      function (bd) {
        bd.querySelectorAll('.dv-row').forEach(function (b) {
          b.addEventListener('click', function () {
            var k = b.dataset.k;
            /* 其余各口各开自己那一层（XZ.sheet 会先把这一层关掉）。 */
            if (k === 'ta') XZ.openTaPanel();
            else if (k === 'sound') XZ.openSoundSettings();
            else if (k === 'callset') XZ.openCallSettings();
            else if (k === 'minimax') { if (XZ.MiniMax) XZ.MiniMax.openPanel(); else XZ.toast('语音模块还没加载。'); }
            else if (k === 'screen') XZ.openScreenFit();
            else if (k === 'bootpic') XZ.openBootPic();
            else if (k === 'lang') XZ.openLangPanel();
            else if (k === 'storage') XZ.openStorage();
            else if (k === 'version') XZ.openVersion();
            else if (k === 'export') XZ.openExportData();
            else if (k === 'import') XZ.openImportData();
          });
        });
      });
  };

  /* ---------- 通话设置（2026-11-20，言字卡 callSettings 同源；2026-11-21 按人各一本）----------
     打给 TA 的规矩一本账：全局一本（settings.call），「单独设置」过的联系人自己一本
     （data.callSettingsBy[cid]——打开那一刻以全局当前值播种，删掉键＝跟随全局，言字卡同口径）。
     读写只走 XZ.callCfg(cid) / XZ.callSet(patch, cid) / XZ.callOwn / XZ.callOwnSet（core.js），
     面板不直翻 settings.call。概率一格填 0~100；四档全 0＝运行时回退 60/15/15/10。
     刷新不断话（resumeOnReload）是全站一份的行为开关，只在「全局」那页摆出来。 */
  XZ.openCallSettings = function () {
    var scope = '';   /* ''＝全局；否则这一位联系人的 id */
    function whoName(cid) {
      var cs = (XZ.data.contacts || []).filter(function (x) { return x && x.id === cid; })[0];
      return cs ? cs.name : '联系人';
    }
    function numRow(c, key, label, sub, unit) {
      return '<div class="row"><span class="k">' + label + '<small>' + sub + '</small></span>' +
        '<div class="num"><input class="input" id="ck_' + key + '" type="number" step="any" value="' + c[key] + '">' +
        (unit ? '<span>' + unit + '</span>' : '') + '</div></div>';
    }
    function pairRow(c, keyLo, keyHi, label, sub, unit) {
      return '<div class="row"><span class="k">' + label + '<small>' + sub + '</small></span>' +
        '<div class="num"><input class="input" id="ck_' + keyLo + '" type="number" step="any" value="' + c[keyLo] + '">' +
        '<span>~</span><input class="input" id="ck_' + keyHi + '" type="number" step="any" value="' + c[keyHi] + '">' +
        (unit ? '<span>' + unit + '</span>' : '') + '</div></div>';
    }
    function swRow(key, label, sub, on) {
      return '<div class="row"><span class="k">' + label + '<small>' + sub + '</small></span>' +
        '<input type="checkbox" class="sw" id="ck_' + key + '"' + (on ? ' checked' : '') + '></div>';
    }
    function body() {
      var own = scope ? XZ.callOwn(scope) : false;
      var c = XZ.callCfg(scope || undefined);   /* 这一位视角的合并视图 */
      /* v80 面板骨架（2026-11-21）：五节五张卡，卡内不画线；节题改盖章式卡头 */
      var html =
        '<div class="pcard"><div class="pcard-hd">谁的账<span>全局一本 · 单独设置过的自己一本</span></div>' +
        '<div class="seg" id="ckScope" style="margin:2px 0 12px">' +
        '<button type="button" data-scope=""' + (!scope ? ' class="on"' : '') + '>全局</button>' +
        (XZ.data.contacts || []).filter(function (x) { return x && x.id; }).map(function (x) {
          return '<button type="button" data-scope="' + x.id + '"' + (scope === x.id ? ' class="on"' : '') + '>' +
            XZ.esc(x.name) + (XZ.callOwn(x.id) ? ' ·' : '') + '</button>';
        }).join('') +
        '</div>';
      if (scope) {
        html += own
          ? '<p class="hint">「' + XZ.esc(whoName(scope)) + '」自己的一本账——改这里不动别人；关掉下面的「单独设置」就回到跟随全局。</p>'
          : '<p class="hint">「' + XZ.esc(whoName(scope)) + '」现在跟随全局；开「单独设置」会把全局当前值抄成这一位自己的账。</p>';
      }
      html += '</div>' +
        '<div class="pcard"><div class="pcard-hd">打得通吗<span>我打过去，四种结局各占多少</span></div>' +
        numRow(c, 'answerProb', '接通', '多数时候都接', '%') +
        numRow(c, 'rejectProb', '拒绝', 'TA 故意不接', '%') +
        numRow(c, 'missProb', '未接', '响完没人接', '%') +
        numRow(c, 'busyProb', '忙线', 'TA 正跟别人通话', '%') +
        '<p class="hint">四档全填 0 ＝ 按默认 60 / 15 / 15 / 10 掷。</p></div>' +
        '<div class="pcard"><div class="pcard-hd">呼叫与通话<span>响多久、说多久</span></div>' +
        pairRow(c, 'ringMin', 'ringMax', '响铃时长', '响多少秒后掷结局', '秒') +
        swRow('autoHang', '自动挂断', '接通后说到点就挂（出厂关）', !c.noAutoHangup) +
        pairRow(c, 'callMinLen', 'callMaxLen', '通话时长', '自动挂断开着时生效', '分钟') +
        '</div>' +
        '<div class="pcard"><div class="pcard-hd">接通问候<span>接通那一下 TA 先说的</span></div>' +
        swRow('voiceGreetEnable', '接通问候', '掷中就从 TA 的语音字卡里挑几句', c.voiceGreetEnable) +
        numRow(c, 'voiceGreetProb', '问候几率', '掷中才来这一串', '%') +
        pairRow(c, 'voiceGreetMin', 'voiceGreetMax', '一次几句', '语音池空了改说文本', '条') +
        '</div>' +
        '<div class="pcard"><div class="pcard-hd">TA 来电<span>TA 也会打过来</span></div>' +
        swRow('incomingEnable', '允许来电', '到点 TA 打来，接听 / 拒绝 / 超时未接', c.incomingEnable) +
        pairRow(c, 'incomingMin', 'incomingMax', '来电间隔', '隔多久来一通', '分钟') +
        pairRow(c, 'incomingRingMin', 'incomingRingMax', '响铃时长', '响多久算未接', '秒') +
        '</div>' +
        /* 视频来电几率那行随视频通话退场（incomingVideoProb 字段留档不用） */
        '<div class="pcard"><div class="pcard-hd">小框偶尔说一句<span>视频通话收成小框后，TA 才隔一阵小概率说一句</span></div>' +
        swRow('callSpeak', '接通自动播报', 'TA 在电话里说的话自动念出来（MiniMax，要绑音色）；本通开关在动作排「声音」', c.callSpeak) +
        swRow('talkEnable', '小框掷签', '视频通话收成小框后小概率说一句（全屏不自发发消息，语音小框也不说）', c.talkEnable) +
        pairRow(c, 'talkMin', 'talkMax', '掷签间隔', '隔多少秒掷一次（中了 45% 才说）', '秒') +
        '</div>';
      if (scope) {
        html +=
          '<div class="pcard"><div class="pcard-hd">单独设置<span>只管「' + XZ.esc(whoName(scope)) + '」这一位</span></div>' +
          '<div class="row"><span class="k">单独设置这一位<small>开＝把全局当前值抄成自己的账；关＝删掉这本，跟随全局</small></span>' +
          '<input type="checkbox" class="sw" id="ckOwnSwitch"' + (own ? ' checked' : '') + '></div></div>';
      } else {
        html +=
          '<div class="pcard"><div class="pcard-hd">维护<span>言字卡同款 · 全站一份</span></div>' +
          swRow('resumeOnReload', '刷新不断话', '刷新页面这一通不断，接回来接着算；关掉＝刷新记「异常结束」', c.resumeOnReload) +
          '<div class="row"><span class="k">恢复出厂<small>整本账回到默认值</small></span>' +
          '<button type="button" class="pbtn ghost" id="ckReset">恢复出厂</button></div></div>';
      }
      return html;
    }
    /* 改动写进哪一本：这一位有自己的账＝写他的；否则写全局（他跟着全局走） */
    function patchTarget() {
      return (scope && XZ.callOwn(scope)) ? scope : undefined;
    }
    XZ.sheet('通话设置', '', function (bd) {
      function paint() {
        bd.innerHTML = body();
        bind(bd);
      }
      function bind(bd) {
        bd.querySelectorAll('#ckScope button').forEach(function (b) {
          b.addEventListener('click', function () { scope = b.dataset.scope || ''; paint(bd); });
        });
        var ownSw = bd.querySelector('#ckOwnSwitch');
        if (ownSw) ownSw.addEventListener('change', function () {
          XZ.callOwnSet(scope, this.checked);
          paint(bd);   /* 开＝账本变成自己的（框里回合并视图）；关＝回到跟随全局 */
        });
        bd.querySelectorAll('input[type="number"]').forEach(function (inp) {
          inp.addEventListener('change', function () {
            var k = inp.id.slice(3);
            var v = parseFloat(inp.value);
            if (!isFinite(v)) { paint(bd); return; }
            var patch = {}; patch[k] = v;
            XZ.callSet(patch, patchTarget());
            paint(bd);   /* 改完按规整后的真值整面重画：越界被夹回、min>max 被拉平 */
          });
        });
        var ah = bd.querySelector('#ck_autoHang');
        if (ah) ah.addEventListener('change', function () {
          XZ.callSet({ noAutoHangup: !this.checked }, patchTarget());
        });
        ['#ck_voiceGreetEnable', '#ck_incomingEnable', '#ck_talkEnable', '#ck_callSpeak'].forEach(function (sel) {
          var el = bd.querySelector(sel);
          if (el) el.addEventListener('change', function () {
            var patch = {}; patch[this.id.slice(3)] = this.checked;
            XZ.callSet(patch, patchTarget());
          });
        });
        var rr = bd.querySelector('#ck_resumeOnReload');
        if (rr) rr.addEventListener('change', function () {
          XZ.callSet({ resumeOnReload: this.checked });   /* 全站一份，只写全局 */
        });
        var rs = bd.querySelector('#ckReset');
        if (rs) rs.addEventListener('click', function () {
          XZ.callReset();
          paint(bd);
          XZ.toast('通话设置回到出厂');
        });
      }
      paint(bd);
    }, { full: true });
  };
  /* ---------- 夜间模式 ----------
     抽屉里直接切一枚，不用钻进「聊天美化 → 外观」。
     夜里那套不是「黑」而是深墨蓝：换主题要整套跟着换（底、雾、纸、雪）。 */
  function nightOn() {
    return ((XZ.data && XZ.data.settings && XZ.data.settings.theme) || 'glass') === 'night';
  }
  function nightPaint() {
    if (!DRAWER) return;
    var b = DRAWER.querySelector('[data-k="night"]');
    if (!b) return;
    var on = nightOn();
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    var badge = b.querySelector('.fs-state');
    if (badge) badge.textContent = on ? '开' : '关';
    var small = b.querySelector('small');
    if (small) small.textContent = on ? '夜里看 · 当前开' : '夜里看 · 当前关';
  }
  XZ.toggleNight = function () {
    XZ.data.settings.theme = nightOn() ? 'glass' : 'night';
    XZ.save();
    XZ.applyTheme();
    nightPaint();
  };

  /* ---------- 天气（2026-11-21）----------
     底栏那枚钮只做两件事：显示当前天气、点开换一档（XZ.openWeather）。
     状态回写跟夜间/静音同一套：aria-pressed ＋ 隐藏的「开/关」 ＋ 副标；
     图标换成当前那一档（云雨／雪花／空云），别让人看着雨图标以为在下雨。 */
  var WX_NAME = { none: '停', rain: '下雨', sleet: '雨夹雪', snow: '下雪', flake: '小雪', fog: '薄雾', glow: '雪光' };
  var WX_ICON = { none: DI.weatherClear, rain: DI.weather, sleet: DI.weatherSleet, snow: DI.weatherSnow, flake: DI.weatherSnow, fog: DI.weatherFog, glow: DI.weatherGlow };
  function weatherPaint() {
    var t = (XZ.season && XZ.season.weather) ? XZ.season.weather() : 'none';
    var on = t !== 'none';
    var rows = document.querySelectorAll('[data-k="weather"]');
    for (var i = 0; i < rows.length; i++) {
      var b = rows[i];
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      var badge = b.querySelector('.fs-state');
      if (badge) badge.textContent = on ? '开' : '关';
      var small = b.querySelector('small');
      if (small) small.textContent = '天气 · 当前' + (WX_NAME[t] || '停');
      var label = '天气 · ' + (WX_NAME[t] || '停') + '，点开换';
      b.setAttribute('aria-label', label);
      b.setAttribute('title', label);
      var svg = b.querySelector('svg');
      if (svg) svg.outerHTML = WX_ICON[t] || DI.weather;
    }
  }
  document.addEventListener('xz:weather', weatherPaint);

  /* ---------- 静音模式（2026-11-20）----------
     开关 2026-11-20 晚从「其他功能」首行搬到底栏图标排，点了就地切、不收抽屉；
     状态三处回显：aria-pressed（读屏与量具）、隐藏的「开/关」字、喇叭图标的有声/带叉两态。
     图标在列表行里包过 .di、在底栏钮里是直接挂的 svg，这里只换 svg 自身，
     别把 <small>/<span> 那些读屏节点一起 innerHTML 掉。
     总闸在 XZ.sound，这里只管界面——别在 UI 里改写 settings.sounds 那几档 on。 */
  function mutePaint() {
    var on = XZ.sound.muted();
    var rows = document.querySelectorAll('[data-k="mute"]');
    for (var i = 0; i < rows.length; i++) {
      var b = rows[i];
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      var badge = b.querySelector('.fs-state');
      if (badge) badge.textContent = on ? '开' : '关';
      var small = b.querySelector('small');
      if (small) small.textContent = on ? MUTE_SUB.replace('当前关', '当前开') : MUTE_SUB;
      var svg = b.querySelector('svg');
      if (svg) svg.outerHTML = on ? DI.muteOff : DI.sound;
      var label = on ? '取消静音模式' : '切换为静音模式';
      b.setAttribute('aria-label', label);
      b.setAttribute('title', label);
    }
  }
  document.addEventListener('xz:mute', mutePaint);
  XZ.toggleMute = function () {
    var on = XZ.sound.toggleMuted();
    mutePaint();
    XZ.toast(on ? '静音了：消息、铃声和按钮都不响。' : '声音回来了。');
    return on;
  };

  /* ---------- 夜间免打扰（2026-11-20，言字卡 night 同口径；2026-11-21 搬进底栏） ----------
     状态与判据都在 core.js（XZ.nightCfg / nightSetMode / nightSetNow / nightOn /
     nightStatusText…），这里只管四件 UI 事：
     ① 底栏那枚钮的状态回写（dndPaint：aria-pressed ＋ 隐藏的「开/关」字 ＋ 副标状态句，
        读屏与量具都按它取数；开着不染色相，亮起走 CSS v68 那套中性底＋发丝环）；
     ② 点一下就地开关（XZ.toggleNightDnd ＝ nightSetNow 翻一面，静音同款，不收抽屉）；
     ③ 整页面板（「现在开启」开关 ＋ 三档 seg ＋ 状态行 ＋ 两段说明）——比静音多一层
        「每晚怎么开」，长按底栏那枚钮才进（见底栏点击那段），列表里没有第二行；
     ④ 到点的钟（XZ.nightTick，30 秒一拍）：到点自动开／早上自动解／「每晚问我」
        弹一问（借 .confirm 的壳，三枚按钮：开启／别再问我／先不用）。
     拦的六口闸在 core.js 的 asTick／mailTick(主动支)／dlTick 与 glyph.js 的
     glyphTick、box.js 的 boxTick／boxUrgeTick——都只认 XZ.nightOn()，别在页面再抄判据。 */
  function dndPaint() {
    var on = XZ.nightCfg().on === true;
    var st = XZ.nightStatusText();
    var rows = document.querySelectorAll('[data-k="dnd"]');
    for (var i = 0; i < rows.length; i++) {
      var b = rows[i];
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      var badge = b.querySelector('.fs-state');
      if (badge) badge.textContent = on ? '开' : '关';
      var small = b.querySelector('small');
      if (small) small.textContent = '夜里 ' + XZ.NIGHT_WINDOW_TEXT + ' · ' + st;
      var label = (on ? '关闭' : '开启') + '夜间免打扰';
      b.setAttribute('aria-label', label);
      b.setAttribute('title', label + ' · 长按设每晚');
    }
  }
  XZ.nightPaintUI = dndPaint;
  /* 底栏点一下＝「现在开启/关闭」翻一面（面板里那枚手动开关同一口）：
     白天开也存住，夜里 23:00 起才生效；关掉记夜键，今晚不再弹问；
     mode 在「不用了」时开它＝core 里自己回到「每晚问我」。 */
  XZ.toggleNightDnd = function () {
    var on = XZ.nightCfg().on !== true;
    XZ.nightSetNow(on);
    dndPaint();
    XZ.toast(on ? '夜间免打扰已开启' : '夜间免打扰已关闭');
    return on;
  };

  XZ.openNightPanel = function () {
    var chip = function (v, tx) {
      return '<button type="button" data-mode="' + v + '"' +
        (XZ.nightCfg().mode === v ? ' class="on"' : '') + '>' + tx + '</button>';
    };
    XZ.sheet('夜间免打扰',
      '<p class="hint">夜里 23:00 到早上 7:00，TA 主动的事都让过去：不主动开口、不主动来信、' +
      '不抽字符、不拆盲盒、不来催上架；你发一句话他照回。</p>' +
      '<div class="pcard"><div class="pcard-hd">现在开启</div>' +
      '<div class="row"><span class="k">手动开一晚<small>白天打开也会保持，今晚 23:00 起生效；关掉后回到下面三档自己决定</small></span>' +
      '<input type="checkbox" class="sw" id="stNightNow"' + (XZ.nightCfg().on ? ' checked' : '') + '></div>' +
      '<div class="row"><span class="k">当前状态<small id="stNightState">' + XZ.esc(XZ.nightStatusText()) + '</small></span></div></div>' +
      '<div class="pcard"><div class="pcard-hd">以后每晚<span>时间窗固定 · 23:00–07:00</span></div>' +
      '<div class="row"><span class="k">到点怎么办<small>每晚问我＝23:00 弹一问（问到凌晨 1 点）；到点自动开＝不问直接开；不用了＝不拦也不再问</small></span>' +
      '<div class="seg" id="stNightMode">' +
      chip('ask', '每晚问我') + chip('auto', '到点自动开') + chip('off', '不用了') +
      '</div></div></div>' +
      '<p class="hint">跟静音不是一回事：静音管「响不响」，这档管「来不来扰」；被让过去的那几句不会在早上补回来。</p>',
      function (bd) {
        var stEl = bd.querySelector('#stNightState');
        var nowEl = bd.querySelector('#stNightNow');
        var paint = function () {
          stEl.textContent = XZ.nightStatusText();
          nowEl.checked = !!XZ.nightCfg().on;
          bd.querySelectorAll('#stNightMode [data-mode]').forEach(function (b) {
            b.classList.toggle('on', b.dataset.mode === XZ.nightCfg().mode);
          });
          dndPaint();
        };
        nowEl.addEventListener('change', function () {
          XZ.nightSetNow(nowEl.checked);
          paint();
          XZ.toast(nowEl.checked ? '夜间免打扰已开启' : '夜间免打扰已关闭');
        });
        bd.querySelectorAll('#stNightMode [data-mode]').forEach(function (b) {
          b.addEventListener('click', function () {
            if (XZ.nightCfg().mode === b.dataset.mode) return;
            XZ.nightSetMode(b.dataset.mode);
            paint();
            XZ.toast(b.dataset.mode === 'off' ? '好，不拦也不再问'
              : (b.dataset.mode === 'auto' ? '到点自动开启，不再问' : '每晚问一次'));
          });
        });
      }, { full: true });
  };

  /* 夜里那一问（mode=ask 时 23:00 点到）。借 .confirm 的壳（同一副面板同一套字），
     比确认框多一枚中钮「别再问我」＝当场把档拨到「不用了」。
     屏上已压着别的确认框就不弹（这一晚的问过标记已经记下，不补问）。 */
  function nightAskModal() {
    if (confirmEl && confirmEl.parentNode) return;
    var box = document.createElement('div');
    box.className = 'confirm';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.innerHTML =
      '<div class="confirm-box">' +
      '<h3>夜里免打扰</h3><p></p>' +
      '<div class="confirm-acts">' +
      /* 三枚按钮并排比确认框的两枚挤，标签不带全角空距、不换行（430 宽下「别再问我」刚好一行） */
      '<button class="pbtn ghost" type="button" data-r="off" style="white-space:nowrap">先不用</button>' +
      '<button class="pbtn ghost" type="button" data-r="never" style="white-space:nowrap">别再问我</button>' +
      '<button class="pbtn" type="button" data-r="on" style="white-space:nowrap">开启</button>' +
      '</div></div>';
    box.querySelector('p').textContent =
      '现在夜里 23 点了。要不要开启夜间免打扰——到早上 7 点之前，TA 不会主动开口、来信、' +
      '抽字符、拆盲盒；早上 7 点自动解除。';
    function done() {
      if (box && box.parentNode) box.parentNode.removeChild(box);
      document.removeEventListener('keydown', onKey);
      dropLayer(closer);
    }
    function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); done(); } }
    var closer = function () { done(); };
    box.querySelector('[data-r="on"]').addEventListener('click', function () {
      XZ.nightTurnOn('auto');
      dndPaint();
      XZ.toast('已开启 · 早上 7 点自动解除');
      done();
    });
    box.querySelector('[data-r="off"]').addEventListener('click', function () {
      XZ.toast('好，今晚不打扰。');
      done();
    });
    box.querySelector('[data-r="never"]').addEventListener('click', function () {
      XZ.nightSetMode('off');
      dndPaint();
      done();
    });
    box.addEventListener('click', function (e) { if (e.target === box) done(); });
    document.addEventListener('keydown', onKey);
    (document.getElementById('app') || document.body).appendChild(box);
    pushLayer(closer, box);
    try { box.querySelector('[data-r="on"]').focus({ preventScroll: true }); } catch (e) {}
  }

  /* 到点的钟（30 秒一拍，boot 接线；now 参数给量具喂假钟用）：
     出窗＝到点开的那档自动解（手动开的不动，出窗本来就不生效）；
     在窗里＝auto 直接开 / ask 只在 23:00–01:00 弹一问（一晚一次，问过就记夜键）。 */
  XZ.nightTick = function (now) {
    var s = XZ.nightCfg();
    var d = now ? new Date(now) : new Date();
    if (!XZ.nightWindow(d)) {
      if (s.on && s.by !== 'manual') { s.on = false; s.by = ''; XZ.save(); dndPaint(); }
      return;
    }
    if (s.on || s.mode === 'off') return;
    if (s.mode === 'auto') { XZ.nightTurnOn('auto'); dndPaint(); return; }
    if (!XZ.nightAskWindow(d)) return;
    var key = XZ.nightNightKey(d);
    if (s.askedDay === key) return;
    /* 弹问只在人看得见的时候弹：真钟那一拍（30 秒钟不带 now）页面隐藏就退——
       不消耗这一晚的一问，回前台再问；喂假钟的调用（量具/程序）是刻意为之，不躲。 */
    if (document.hidden && !now) return;
    s.askedDay = key;
    XZ.save();
    nightAskModal();
  };

  XZ.closeDrawer = function () {
    var node = DRAWER;
    if (node && node.parentNode) node.parentNode.removeChild(node);
    DRAWER = null;
    dropLayer(drawerOut);
    restoreFocus(node);
  };
  /* 手点的关闭口（抽屉 ✕／点遮罩／联系人页点联系人的那一下）走反向动画 */
  function drawerOut() {
    var node = DRAWER;
    if (node && node.parentNode) flyOut(node, 200);
    DRAWER = null;
    dropLayer(drawerOut);
    restoreFocus(node);
  }

  /* ---------- 搜索聊天记录（2026-11-20） ----------
    入口＝抽屉右上角那枚放大镜。用户口径：**在哪个联系人的聊天页，就搜哪一本**
    （cid 在点放大镜那一刻定下，面板顶上写清楚搜的是谁）。
    点一条结果回聊天页落到那条消息上——定位与高亮在 view-chuanxun 的
    XZ.cxFocusMsg（120 条渲染窗口之外的老消息会先把窗口往前扩）。
    搜的是「看得见的正文」：说的话、图的附言、红包与礼物的留言、问答题目、
    占卜牌名、信件指针；系统回执也算聊天记录。 */
  function csKindOf(m) {
    var k = m.kind || '';
    if (m.letter) return '信';
    if (k === 'image') return m.imgKind === 'sticker' ? '表情包' : '图片';
    if (k === 'voice') return '语音';
    if (k === 'sticker') return '表情';
    if (k === 'rp') return '红包';
    if (k === 'gift') return '礼物';
    if (k === 'takeout') return '外卖';
    if (k === 'ask') return '问答';
    if (k === 'divine') return '占卜';
    if (k === 'plinv') return '一起听';
    if (k === 'glyph') return '字符';
    if (k === 'box') return '周边';
    if (k === 'poke') return '拍一拍';
    if (k === 'revoke') return '撤回';
    return '';
  }
  function csBodyOf(m) {
    var body = XZ.liveTextOf(m) || '';
    var k = m.kind || '';
    if (!body) {
      if (k === 'rp') body = (m.rp && m.rp.wish) || '';
      else if (k === 'gift') body = [(m.gift && m.gift.name) || '', (m.gift && m.gift.wish) || ''].join(' ');
      else if (k === 'takeout') body = m.takeout
        ? [m.takeout.shop || '',
           (m.takeout.items || []).map(function (x) { return x.name || ''; }).join(' '),
           m.takeout.note || ''].join(' ')
        : '';
      else if (k === 'ask') body = (m.ask && Array.isArray(m.ask.opts)) ? m.ask.opts.join(' ') : '';
      else if (k === 'divine') body = m.divine ? [m.divine.name || '', m.divine.mean || ''].join(' ') : '';
      else if (k === 'box') body = (m.box && m.box.name) || '';
      else if (k === 'plinv') body = (m.plinv && m.plinv.name) || '';
      else if (k === 'revoke') body = '撤回了一条消息';
    }
    return String(body || '').trim();
  }
  /* 搜索词按空格拆（全角空格也算），默认「每一段都要命中」 */
  function csTermsOf(q) {
    var list = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    /* 繁體模式（2026-11-21）：屏上是繁体、存档是简体原文——查询词先过反查表归一成简体，
       否则繁体用户打繁体词一条都搜不出来。csMark 在简体原文上标，下标对得齐（转换等长）。 */
    if (XZ.lang && XZ.lang.on()) list = list.map(function (t) { return XZ.lang.norm(t); });
    return list;
  }
  function csMatches(text, terms) {
    var hay = String(text || '').toLowerCase();
    for (var i = 0; i < terms.length; i++) if (hay.indexOf(terms[i]) < 0) return false;
    return true;
  }
  function csMark(text, terms) {
    if (!terms || !terms.length) return XZ.esc(text);
    var pat = terms.slice().sort(function (a, b) { return b.length - a.length; })
      .map(function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|');
    if (!pat) return XZ.esc(text);
    var re = new RegExp('(' + pat + ')', 'gi');
    var out = '', at = 0, m;
    while ((m = re.exec(text))) {
      out += XZ.esc(text.slice(at, m.index)) +
        '<mark class="cs-hit">' + XZ.esc(m[0]) + '</mark>';
      at = m.index + m[0].length;
      if (!m[0].length) re.lastIndex++;
    }
    return out + XZ.esc(text.slice(at));
  }
  function csExcerpt(text, terms) {
    var low = text.toLowerCase(), first = -1, len = 0;
    (terms || []).forEach(function (t) {
      var i = low.indexOf(t);
      if (i >= 0 && (first < 0 || i < first)) { first = i; len = t.length; }
    });
    if (first < 0) return text.length > 90 ? text.slice(0, 90) + '…' : text;
    var from = Math.max(0, first - 20);
    var to = Math.min(text.length, first + len + 60);
    return (from > 0 ? '…' : '') + text.slice(from, to) + (to < text.length ? '…' : '');
  }
  /* 聊天月历用的日子钥匙（本地时区）：拼字符串、不碰 UTC，
     'YYYY-MM-DD' 在整份代码里只当键用（不参与 Date 解析，免掉时区坑）。 */
  function csDayKey(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function csDateOf(k) {
    var p = String(k).split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }
  /* 搜索面板的分天小标题：今天／昨天带前缀，其余只写日期＋星期 */
  function csDayText(k) {
    var now = new Date();
    var d = csDateOf(k);
    var today = csDayKey(now.getTime());
    var y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    var label = XZ.chatDayLabel(d.getTime());
    if (d.getFullYear() !== now.getFullYear()) label = d.getFullYear() + ' 年 ' + label;
    if (k === today) return '今天 · ' + label;
    if (k === csDayKey(y.getTime())) return '昨天 · ' + label;
    return label;
  }
  /* 最近搜过的词：只记这台设备（localStorage），按联系人各一本，最多 8 个。
     不随整档导出跑（它说的是「我在这一台上搜过什么」）。 */
  var CS_RECENT_KEY = 'xuzika-cs-recent';
  function csRecentOf(cid) {
    try {
      var o = JSON.parse(localStorage.getItem(CS_RECENT_KEY) || '{}');
      var a = o && typeof o === 'object' ? o[cid] : null;
      return Array.isArray(a) ? a.filter(function (w) { return typeof w === 'string' && w; }).slice(0, 8) : [];
    } catch (e) { return []; }
  }
  function csRecentAdd(cid, word) {
    word = String(word || '').trim().slice(0, 24);
    if (!word) return;
    try {
      var o = JSON.parse(localStorage.getItem(CS_RECENT_KEY) || '{}');
      if (!o || typeof o !== 'object') o = {};
      var a = Array.isArray(o[cid]) ? o[cid] : [];
      a = a.filter(function (w) { return w !== word; });
      a.unshift(word);
      o[cid] = a.slice(0, 8);
      localStorage.setItem(CS_RECENT_KEY, JSON.stringify(o));
    } catch (e) {}
  }
  function csRecentDel(cid, word) {
    try {
      var o = JSON.parse(localStorage.getItem(CS_RECENT_KEY) || '{}');
      if (!o || typeof o !== 'object' || !Array.isArray(o[cid])) return;
      var a = o[cid].filter(function (w) { return w !== word; });
      if (a.length) o[cid] = a;
      else delete o[cid];
      localStorage.setItem(CS_RECENT_KEY, JSON.stringify(o));
    } catch (e) {}
  }
  /* 长按结果的小菜单图标（与聊天页长按菜单同一套 1.5 细线） */
  var CS_ICON = {
    photo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.6" y="5" width="16.8" height="14" rx="2"/><circle cx="8.6" cy="10" r="1.4"/><path d="m5.6 17 4.6-4.6 3.4 3.4 2.2-2.2 2.6 2.6"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="10" height="10" rx="1.6"/><path d="M5.6 15H5a1.4 1.4 0 0 1-1.4-1.4V5.6A1.4 1.4 0 0 1 5 4.2h8a1.4 1.4 0 0 1 1.4 1.4V6.6"/></svg>',
    quote: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.6 6.8H6.2a1.8 1.8 0 0 0-1.8 1.8v3.2a1.8 1.8 0 0 0 1.8 1.8h2.2v2c0 1.1-.9 2-2 2"/><path d="M19.6 6.8h-3.4a1.8 1.8 0 0 0-1.8 1.8v3.2a1.8 1.8 0 0 0 1.8 1.8h2.2v2c0 1.1-.9 2-2 2"/></svg>'
  };
  function csCopyable(m) {
    var k = (m && m.kind) || '';
    if (k === 'voice' || k === 'poke' || k === 'revoke' || k === 'plinv') return false;
    if (k === 'image' && !m.text) return false;
    return !!csBodyOf(m);
  }
  function csCopy(text) {
    var ok = function () { XZ.toast('已复制'); };
    var no = function () { XZ.toast('这台浏览器不让网页复制。'); };
    function legacy() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;left:-999px;top:0;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        var r = document.execCommand('copy');
        document.body.removeChild(ta);
        return r;
      } catch (e) { return false; }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok, function () { if (legacy()) ok(); else no(); });
    } else if (legacy()) ok(); else no();
  }
  XZ.openChatSearch = function (cid, startQ) {
    cid = cid || XZ.contactId();
    var who = XZ.contactName(cid);
    /* 结果按**时间**新→旧排（不信数组顺序：导入/老档可能有乱序） */
    var all = XZ.chat(cid).msgs.slice().sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
    var LIMIT = 120;
    var offData = null, closeHook = null;
    /* 结果筛选的「类」只列这一本里真有的（没发过语音就别摆语音 chip） */
    var kindList = [];
    (function () {
      var seen = {}, order = ['图片', '表情包', '表情', '语音', '红包', '礼物', '外卖', '问答', '占卜', '一起听', '字符', '周边', '拍一拍', '信', '撤回'];
      XZ.chat(cid).msgs.forEach(function (m) {
        var t = csKindOf(m);
        if (t && !seen[t]) { seen[t] = 1; kindList.push(t); }
      });
      kindList.sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); });
    })();
    function chipHTML(row, v, label, on) {
      return '<button class="cs-fchip' + (on ? ' on' : '') + '" type="button" data-frow="' + row +
        '" data-v="' + XZ.esc(v) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + XZ.esc(label) + '</button>';
    }
    var whoChips = chipHTML('who', '', '全部', true) + chipHTML('who', 'me', '我', false) +
      chipHTML('who', 'ta', 'TA', false) + chipHTML('who', 'system', '系统', false);
    var kindChips = chipHTML('kind', '', '全部', true) +
      kindList.map(function (t) { return chipHTML('kind', t, t, false); }).join('');
    XZ.sheet('搜索聊天记录',
      '<p class="cs-scope" data-ta-skip>在与「' + XZ.esc(who) + '」的聊天里搜 · 共 ' + all.length + ' 条</p>' +
      '<div class="cs-find">' +
      '<div class="cs-field">' + DI.search +
      '<input class="cs-q" id="csQ" type="search" placeholder="搜一句话里的字…" autocomplete="off" enterkeyhint="search" aria-label="搜索聊天记录">' +
      '<button class="cs-x" type="button" id="csX" aria-label="清空" title="清空" hidden>×</button>' +
      '</div>' +
      '<button class="cs-calbtn" type="button" id="csCal" aria-label="按日期翻聊天记录" title="按日期翻聊天记录" aria-pressed="false">' +
      DI.calendar + '</button>' +
      '</div>' +
      '<div class="cs-filters" id="csFilters">' +
      '<div class="cs-frow"><span class="cs-fl">谁</span><div class="cs-fchips">' + whoChips + '</div></div>' +
      (kindList.length ? '<div class="cs-frow"><span class="cs-fl">类</span><div class="cs-fchips">' + kindChips + '</div></div>' : '') +
      '</div>' +
      '<div class="cs-list" id="csList"></div>',
      function (bd) {
        var inp = bd.querySelector('#csQ');
        var clr = bd.querySelector('#csX');
        var calBtn = bd.querySelector('#csCal');
        var filtersEl = bd.querySelector('#csFilters');
        var list = bd.querySelector('#csList');
        var q = '', hits = [], hitIds = [];
        var limit = LIMIT;
        var whoF = '', kindF = '';
        var collapsed = {};
        var recents = csRecentOf(cid);
        /* 按日期翻聊天（2026-11-20 用户补的要求）：搜索面板里的第二副视图。
           ⚠ 跟联系人页那枚「翻日期」不是一件事——那边翻的是主页的面板，
             这里只在**这一本聊天**里按天跳。有消息的日子可点，点一天就落到
             那天第一条（cxFocusMsg 会把它居中并亮一下）。
           有关键词时只点亮**有命中**的日子（每天一枚小计数）；「看全部日子」可切回全量。 */
        var calOpen = false, calAll = false, calY = 0, calM = 0, calMap = {};
        /* 长按结果的小菜单（复制 / 引用）与它的按压计时 */
        var csMenu = null, csMenuDoc = null, csMenuKey = null;
        var pressTimer = null, pressX = 0, pressY = 0, pressRow = null, suppressClick = false;

        function backToChat() {
          XZ.closeSheet();
          if (XZ.contactId() !== cid) XZ.switchContact(cid);
          if (XZ.view !== 'chuanxun') XZ.go('home');
        }
        /* nav＝这一手搜索的命中清单（view-chuanxun 拿它画「上一条/下一条」小条） */
        function go(mid, nav) {
          backToChat();
          /* 等这一帧把面板摘干净再滚：面板盖着时量出来的位置不是最终布局 */
          setTimeout(function () {
            if (XZ.cxFocusMsg) XZ.cxFocusMsg(mid, nav || null);
            else XZ.pendingCxFocus = { mid: mid, nav: nav || null };
          }, 40);
        }
        function quoteHit(mid) {
          backToChat();
          setTimeout(function () {
            if (XZ.cxQuote) {
              if (XZ.cxQuote(mid)) XZ.toast('已引用，写一句就发出去');
            } else XZ.pendingCxQuote = mid;
          }, 40);
        }
        function closeMenu() {
          if (csMenu && csMenu.parentNode) csMenu.parentNode.removeChild(csMenu);
          csMenu = null;
          if (csMenuDoc) { document.removeEventListener('pointerdown', csMenuDoc, true); csMenuDoc = null; }
          if (csMenuKey) { document.removeEventListener('keydown', csMenuKey, true); csMenuKey = null; }
        }
        function openMenu(mid, x, y) {
          closeMenu();
          var m = null;
          XZ.chat(cid).msgs.forEach(function (mm) { if (mm.id === mid) m = mm; });
          if (!m) return;
          var menu = document.createElement('div');
          menu.className = 'msg-menu cs-menu';
          menu.innerHTML = (csCopyable(m)
            ? '<button class="mm-i" type="button" data-cs-act="copy">' + CS_ICON.copy + '复制</button>' : '') +
            '<button class="mm-i" type="button" data-cs-act="quote">' + CS_ICON.quote + '引用</button>';
          document.body.appendChild(menu);
          csMenu = menu;
          var r = menu.getBoundingClientRect();
          menu.style.left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8)) + 'px';
          menu.style.top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) + 'px';
          menu.addEventListener('click', function (e) {
            var b = e.target && e.target.closest ? e.target.closest('[data-cs-act]') : null;
            if (!b) return;
            var act = b.getAttribute('data-cs-act');
            closeMenu();
            if (act === 'copy') csCopy(XZ.lang.conv(csBodyOf(m)));
            else if (act === 'quote') quoteHit(m.id);
          });
          /* 外面按一下 / Esc＝收（与聊天页长按菜单同一套） */
          csMenuDoc = function (e) { if (csMenu && !csMenu.contains(e.target)) closeMenu(); };
          document.addEventListener('pointerdown', csMenuDoc, true);
          csMenuKey = function (e) { if (e.key === 'Escape') closeMenu(); };
          document.addEventListener('keydown', csMenuKey, true);
        }
        function clearPress() {
          if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
          pressRow = null;
        }

        /* 一个月一页的月历：周一起算，有内容的日子是可点的格子。
           关键词在时只点亮**有命中**的日子（角上一枚小计数），点一天跳到那天
           第一条命中；「看全部日子」切回全量聊天记录。
           第一天取那天的**第一条**（明天/未来没内容/没命中的格子置灰、点不动）。 */
        function paintCal() {
          var msgs = XZ.chat(cid).msgs;
          var terms = csTermsOf(q);
          var inHit = terms.length > 0 && !calAll;
          var map = {}, keys = [];
          var allMap = {}, allKeys = [];
          for (var i = 0; i < msgs.length; i++) {
            var mm = msgs[i];
            if (!mm || !mm.t) continue;
            var mk = csDayKey(mm.t);
            if (!allMap[mk]) { allMap[mk] = { first: mm.id, count: 0 }; allKeys.push(mk); }
            allMap[mk].count++;
            if (inHit) {
              if (whoF && mm.from !== whoF) continue;
              var mtag = csKindOf(mm);
              if (kindF && mtag !== kindF) continue;
              if (!csMatches(csBodyOf(mm) + ' ' + mtag, terms)) continue;
            }
            if (!map[mk]) { map[mk] = { first: mm.id, count: 0 }; keys.push(mk); }
            map[mk].count++;
          }
          calMap = map;
          keys.sort();                     /* 日子钥匙可按字典序排（YYYY-MM-DD） */
          allKeys.sort();
          /* 有关键词没命中时：月份锚到最近一条消息，格子全灰，靠「看全部日子」回全量 */
          var anchor = keys.length ? keys[keys.length - 1]
            : (allKeys.length ? allKeys[allKeys.length - 1] : '');
          if (!calY) {
            var base = anchor ? csDateOf(anchor) : new Date();
            calY = base.getFullYear(); calM = base.getMonth();
          }
          var boundKeys = keys.length ? keys : (inHit ? [] : allKeys);
          var lo = 0, hi = 0, hasBound = boundKeys.length > 0;
          if (hasBound) {
            var minK = boundKeys[0], maxK = boundKeys[boundKeys.length - 1];
            lo = (+minK.slice(0, 4)) * 12 + (+minK.slice(5, 7) - 1);
            hi = (+maxK.slice(0, 4)) * 12 + (+maxK.slice(5, 7) - 1);
            var cur = calY * 12 + calM;
            if (cur < lo) cur = lo;
            if (cur > hi) cur = hi;
            calY = Math.floor(cur / 12); calM = cur % 12;
          }
          var lead = (new Date(calY, calM, 1).getDay() + 6) % 7;   /* 周一打头 */
          var days = new Date(calY, calM + 1, 0).getDate();
          var todayK = csDayKey(Date.now());
          var cells = '', monthDays = 0;
          for (var p = 0; p < lead; p++) cells += '<span class="cs-cday pad"></span>';
          for (var d = 1; d <= days; d++) {
            var key = calY + '-' + ('0' + (calM + 1)).slice(-2) + '-' + ('0' + d).slice(-2);
            var hit = map[key];
            if (hit) monthDays++;
            cells += '<button class="cs-cday' + (hit ? ' has' : '') + (key === todayK ? ' today' : '') +
              '" type="button" data-day="' + XZ.esc(key) + '"' + (hit ? '' : ' disabled') + '>' + d +
              (hit && inHit ? '<i class="cs-cday-n">' + hit.count + '</i>' : '') + '</button>';
          }
          var tip;
          if (!allKeys.length) tip = '这一本还没有聊天记录。';
          else if (inHit && !keys.length) tip = '没有搜到「' + XZ.esc(q) + '」的日子。';
          else if (inHit) tip = '本月 ' + monthDays + ' 天有命中 · 点一天跳到那天第一条命中。';
          else tip = '本月 ' + monthDays + ' 天有记录 · 点一天跳到那天第一条。';
          list.innerHTML =
            '<div class="cs-cal">' +
            '<div class="cs-cal-hd">' +
            '<button class="cs-cal-nav" type="button" data-cal="prev" aria-label="上个月"' +
            (!hasBound || (calY * 12 + calM) <= lo ? ' disabled' : '') + '>' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m14.5 6.5-5 5.5 5 5.5"/></svg></button>' +
            '<b class="cs-cal-m">' + calY + ' 年 ' + (calM + 1) + ' 月</b>' +
            '<button class="cs-cal-nav" type="button" data-cal="next" aria-label="下个月"' +
            (!hasBound || (calY * 12 + calM) >= hi ? ' disabled' : '') + '>' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m9.5 6.5 5 5.5-5 5.5"/></svg></button>' +
            '</div>' +
            '<div class="cs-cal-wk">' +
            ['一', '二', '三', '四', '五', '六', '日'].map(function (w) { return '<span>' + w + '</span>'; }).join('') +
            '</div>' +
            '<div class="cs-cal-grid">' + cells + '</div>' +
            '<div class="cs-cal-tip"><span>' + tip + '</span>' +
            (terms.length && allKeys.length
              ? '<button class="cs-calall" type="button" data-calall="1">' + (calAll ? '只看命中' : '看全部日子') + '</button>'
              : '') +
            '</div>' +
            '</div>';
        }

        function recentHTML() {
          if (!recents.length) return '';
          return '<div class="cs-recent"><div class="cs-recent-h">最近搜过</div>' +
            '<div class="cs-recent-l">' + recents.map(function (w) {
              var esc = XZ.esc(w);
              return '<span class="cs-recent-i">' +
                '<button class="cs-recent-c" type="button" data-word="' + esc + '">' + esc + '</button>' +
                '<button class="cs-recent-x" type="button" data-delword="' + esc + '" aria-label="删掉这条搜索记录" title="删掉">×</button>' +
                '</span>';
            }).join('') + '</div></div>';
        }
        /* 图片结果的一枚缩略图（2026-11-20 用户点第 4 件）：
           图钥匙与聊天页同一条管线（裸 key → XZ.media.url）；inline 兜底直接当 src。
           取不到就留一枚线稿占位，不挂破图图标；多图在角上叠「N」。 */
        function thumbHTML(m) {
          var k = m.media || '';
          var inl = m.inline || '';
          var n = 1;
          if (Array.isArray(m.imgs) && m.imgs.length) {
            n = m.imgs.length;
            if (!k && !inl) { k = m.imgs[0].k || ''; inl = m.imgs[0].in || ''; }
          }
          var cls = 'cs-thumb' + (m.imgKind === 'sticker' ? ' sticker' : '') + (!k && !inl ? ' miss' : '');
          var fallback = '<span class="cs-thumb-no" aria-hidden="true">' + CS_ICON.photo + '</span>';
          var badge = n > 1 ? '<i class="cs-thumb-n">' + n + '</i>' : '';
          if (!k && !inl) return '<span class="' + cls + '">' + fallback + badge + '</span>';
          return '<span class="' + cls + '">' +
            (inl
              ? '<img class="cs-thumb-img" src="' + XZ.esc(inl) + '" alt="">'
              : '<img class="cs-thumb-img" data-k="' + XZ.esc(k) + '" alt="">') +
            fallback + badge + '</span>';
        }
        function hydrateThumbs() {
          list.querySelectorAll('img.cs-thumb-img[data-k]').forEach(function (img) {
            if (img.__xzHydrated) return;
            img.__xzHydrated = 1;
            img.loading = 'lazy';
            img.decoding = 'async';
            img.addEventListener('error', function () { img.removeAttribute('src'); }, { once: true });
            var k = img.getAttribute('data-k');
            if (!k) return;
            XZ.media.url(k).then(function (u) {
              if (!u || !img.isConnected) return;
              img.setAttribute('src', u);
            }).catch(function () {});
          });
          /* inline 兜底图：一有 src 就等它解，解不开退回占位 */
          list.querySelectorAll('img.cs-thumb-img[src]').forEach(function (img) {
            if (img.__xzWired) return;
            img.__xzWired = 1;
            img.addEventListener('error', function () { img.removeAttribute('src'); }, { once: true });
          });
        }
        function rowHTML(h, terms) {
          var m = h.m;
          var whoTxt = m.from === 'me' ? '我' : (m.from === 'system' ? '系统' : who);
          /* data-ta-skip：结果里是聊天原文与名字，换称呼一个字都不许动（§3 正文口径）；
             data-i：它在命中清单里的下标（跳过去之后「上一条/下一条」要用）。 */
          var head = '<span class="cs-hd"><b class="cs-who">' + XZ.esc(whoTxt) + '</b>' +
            '<span class="cs-time">' + XZ.esc(XZ.hm(m.t)) + '</span>' +
            (h.tag ? '<span class="cs-kind">' + XZ.esc(h.tag) + '</span>' : '') +
            '</span>';
          var txt = '<span class="cs-txt">' + (h.body
            ? csMark(csExcerpt(h.body, terms), terms)
            : '<i class="cs-idle">（没有文字）</i>') + '</span>';
          var open = '<button class="cs-row' + (m.kind === 'image' ? ' has-thumb' : '') +
            '" type="button" data-ta-skip data-mid="' + XZ.esc(m.id) + '" data-i="' + h.idx + '">';
          if (m.kind === 'image') {
            return open + thumbHTML(m) + '<span class="cs-rmain">' + head + txt + '</span></button>';
          }
          return open + head + txt + '</button>';
        }

        function paint() {
          if (filtersEl) filtersEl.hidden = calOpen;
          if (calOpen) { paintCal(); return; }
          var terms = csTermsOf(q);
          hits = []; hitIds = [];
          var total = 0;
          if (terms.length) {
            for (var i = 0; i < all.length; i++) {
              var m = all[i];
              if (whoF && m.from !== whoF) continue;
              var body = csBodyOf(m);
              var tag = csKindOf(m);
              if (kindF && tag !== kindF) continue;
              if (!csMatches(body + ' ' + tag, terms)) continue;
              hitIds.push(m.id);
              total++;
              if (hits.length < limit) {
                hits.push({ m: m, body: body, tag: tag, day: csDayKey(m.t), idx: hitIds.length - 1 });
              }
            }
          }
          if (!terms.length) {
            list.innerHTML = '<div class="cs-none">打几个字，搜这一本里的聊天记录。<br>' +
              '说的话、图的附言、留言和题目都能搜到。</div>' + recentHTML();
            return;
          }
          if (!hits.length) {
            list.innerHTML = '<div class="cs-none">没有找到「' + XZ.esc(q) + '」。<br>换个词试试，或者只打一个字。</div>';
            return;
          }
          /* 按天分节：结果本来是新→旧，同一天自然连在一块；节标题点一下收起/展开 */
          var groups = [];
          hits.forEach(function (h) {
            var g = groups[groups.length - 1];
            if (!g || g.k !== h.day) { g = { k: h.day, items: [] }; groups.push(g); }
            g.items.push(h);
          });
          list.innerHTML = '<div class="cs-count">找到 ' + total + ' 条</div>' +
            groups.map(function (g) {
              var open = !collapsed[g.k];
              return '<button class="cs-dh" type="button" data-day="' + XZ.esc(g.k) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
                '<span class="cs-dh-t">' + XZ.esc(csDayText(g.k)) + '</span>' +
                '<span class="cs-dh-n">' + g.items.length + ' 条</span>' +
                '<span class="cs-dh-i" aria-hidden="true">' + (open ? '▾' : '▸') + '</span>' +
                '</button>' +
                (open ? g.items.map(function (h) { return rowHTML(h, terms); }).join('') : '');
            }).join('') +
            (total > hits.length
              ? '<button class="cs-more" type="button" data-more="1">继续看更早的命中 · 还有 ' +
                (total - hits.length) + ' 条</button>'
              : '');
          hydrateThumbs();
        }

        /* 面板开着时 TA 可能又说了话：跟着这一本的账重画，别让结果停在开面板那一秒 */
        function refresh() {
          all = XZ.chat(cid).msgs.slice().sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
          paint();
        }
        document.addEventListener('xz:data', refresh);
        offData = function () { document.removeEventListener('xz:data', refresh); };
        /* 关面板时把「搜过的词」记下（长按菜单/按压计时一并收干净） */
        closeHook = function () {
          closeMenu();
          clearPress();
          if (q) csRecentAdd(cid, q);
        };

        inp.addEventListener('input', function () {
          q = inp.value.trim();
          clr.hidden = !inp.value;
          limit = LIMIT;
          calAll = false;
          /* 一开始打字就回到搜索结果：月历是「按日期翻」的另一副视图，不叠着看 */
          if (calOpen) { calOpen = false; calBtn.setAttribute('aria-pressed', 'false'); }
          paint();
        });
        clr.addEventListener('click', function () {
          inp.value = ''; q = ''; clr.hidden = true;
          limit = LIMIT;
          calAll = false;
          if (calOpen) { calOpen = false; calBtn.setAttribute('aria-pressed', 'false'); }
          paint(); inp.focus();
        });
        inp.addEventListener('keydown', function (e) {
          if (calOpen || e.key !== 'Enter' || !hits.length) return;
          e.preventDefault();
          go(hits[0].m.id, { ids: hitIds.slice(), i: hits[0].idx, q: q });
        });
        if (filtersEl) filtersEl.addEventListener('click', function (e) {
          var b = e.target && e.target.closest ? e.target.closest('.cs-fchip') : null;
          if (!b) return;
          var row = b.getAttribute('data-frow');
          var v = b.getAttribute('data-v') || '';
          if (row === 'who') whoF = v; else kindF = v;
          limit = LIMIT;
          b.parentNode.querySelectorAll('.cs-fchip').forEach(function (x) {
            x.classList.toggle('on', x === b);
            x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
          });
          paint();
        });
        list.addEventListener('click', function (e) {
          /* 继续看更早的命中 / 月历切「全部日子」 */
          var more = e.target && e.target.closest ? e.target.closest('[data-more]') : null;
          if (more) { limit += LIMIT; paint(); return; }
          var allBtn = e.target && e.target.closest ? e.target.closest('[data-calall]') : null;
          if (allBtn) { calAll = !calAll; paintCal(); return; }
          /* 月历：翻月 ／ 点一天跳过去 */
          var nav = e.target && e.target.closest ? e.target.closest('[data-cal]') : null;
          if (nav) {
            var step = nav.getAttribute('data-cal') === 'prev' ? -1 : 1;
            var mm = calM + step, yy = calY;
            if (mm < 0) { mm = 11; yy--; }
            else if (mm > 11) { mm = 0; yy++; }
            calY = yy; calM = mm; paintCal();
            return;
          }
          var day = e.target && e.target.closest ? e.target.closest('.cs-cday.has') : null;
          if (day) {
            var hit = calMap[day.getAttribute('data-day')];
            if (hit && hit.first) go(hit.first, null);
            return;
          }
          /* 结果的分天标题：收起 / 展开那一天 */
          var dh = e.target && e.target.closest ? e.target.closest('.cs-dh') : null;
          if (dh) {
            var dk = dh.getAttribute('data-day');
            collapsed[dk] = !collapsed[dk];
            paint();
            return;
          }
          /* 空态里的「最近搜过」：点文字填回搜索框；点尾部的 × 删掉这个词（本机） */
          var del = e.target && e.target.closest ? e.target.closest('[data-delword]') : null;
          if (del) {
            csRecentDel(cid, del.getAttribute('data-delword'));
            recents = csRecentOf(cid);
            paint();
            return;
          }
          var rec = e.target && e.target.closest ? e.target.closest('[data-word]') : null;
          if (rec) {
            inp.value = rec.getAttribute('data-word');
            inp.dispatchEvent(new Event('input', { bubbles: true }));
            return;
          }
          var row = e.target && e.target.closest ? e.target.closest('.cs-row[data-mid]') : null;
          if (row) {
            var idx = parseInt(row.getAttribute('data-i') || '0', 10);
            if (!(idx >= 0 && idx < hitIds.length)) idx = 0;
            go(row.getAttribute('data-mid'), { ids: hitIds.slice(), i: idx, q: q });
          }
        });
        /* 长按结果（500ms，桌面右键同款）＝复制 / 引用；长按出过菜单的那一下 click 吞掉 */
        list.addEventListener('pointerdown', function (e) {
          if (e.button && e.button !== 0) return;
          var row = e.target && e.target.closest ? e.target.closest('.cs-row[data-mid]') : null;
          if (!row) return;
          clearPress();
          suppressClick = false;
          pressX = e.clientX; pressY = e.clientY; pressRow = row;
          pressTimer = setTimeout(function () {
            pressTimer = null;
            var r = pressRow; pressRow = null;
            if (!r || !r.isConnected) return;
            suppressClick = true;
            openMenu(r.getAttribute('data-mid'), pressX, pressY);
          }, 500);
        }, true);
        list.addEventListener('pointermove', function (e) {
          if (!pressTimer) return;
          if (Math.abs(e.clientX - pressX) > 8 || Math.abs(e.clientY - pressY) > 8) clearPress();
        }, true);
        list.addEventListener('pointerup', clearPress, true);
        list.addEventListener('pointercancel', function () {
          clearPress();
          suppressClick = false;
        }, true);
        list.addEventListener('click', function (e) {
          if (!suppressClick) return;
          suppressClick = false;
          e.preventDefault();
          e.stopPropagation();
        }, true);
        list.addEventListener('contextmenu', function (e) {
          var row = e.target && e.target.closest ? e.target.closest('.cs-row[data-mid]') : null;
          if (!row) return;
          e.preventDefault();
          clearPress();
          openMenu(row.getAttribute('data-mid'), e.clientX, e.clientY);
        });
        calBtn.addEventListener('click', function () {
          calOpen = !calOpen;
          calBtn.setAttribute('aria-pressed', calOpen ? 'true' : 'false');
          if (calOpen) { try { inp.blur(); } catch (e) {} }
          paint();
        });
        /* 从聊天页命中条点「回搜索」进来时带着上一手的关键词 */
        if (startQ) {
          inp.value = String(startQ);
          q = inp.value.trim();
          clr.hidden = !inp.value;
        }
        paint();
        /* 面板铺好再把焦点放进搜索框（手机上直接弹键盘，不用再点一下） */
        setTimeout(function () { try { inp.focus({ preventScroll: true }); } catch (e) {} }, 60);
      }, { full: true, onClose: function () {
        if (offData) { offData(); offData = null; }
        if (closeHook) { closeHook(); closeHook = null; }
      } });
  };

  /* ===================== 设置 ===================== */
  var THEMES = [
    { k: 'glass', n: '透光' },
    { k: 'night', n: '夜色' }
  ];

  /* ---------- 聊天页外观 ----------
     色板只给「成对」的预设：浅底配深字、深底配浅字，字一定落在够清楚的那一档。
     不让人自由取色 —— 自由取色十次有八次取出一对读不清的。
     序号 0 是「随主题」：不写内联变量，退回 themes.css 里那一对。
     ⚠ 2026-11-19：预设里的**字色**一律中性灰（原来也带一点冷蓝）；
        底色是用户自己挑的（冰蓝/苔绿/藕粉那些）就留着，那是他们的选择。 */
  var LOOK = {
    me: [
      { n: '随主题', bg: null, text: null },
      { n: '冰蓝', bg: '#dde9f1', text: '#292929' },
      { n: '米', bg: '#f2e7d5', text: '#3a3223' },
      { n: '苔绿', bg: '#dcecdb', text: '#22352a' },
      { n: '藕粉', bg: '#f7dfe2', text: '#3b2529' },
      { n: '素白', bg: '#ffffff', text: '#222222' },
      { n: '墨', bg: '#303030', text: '#ebebeb' }
    ],
    ta: [
      { n: '随主题', bg: null, text: null },
      { n: '素白', bg: '#ffffff', text: '#222222' },
      { n: '米', bg: '#faf5ec', text: '#332e25' },
      { n: '浅灰', bg: '#efefef', text: '#2b2b2b' },
      { n: '冰蓝', bg: '#eaf1f6', text: '#282828' },
      { n: '苔绿', bg: '#e7f0e7', text: '#22352a' },
      { n: '墨', bg: '#2e2e2e', text: '#ebebeb' }
    ],
    radius: [
      { n: '随主题', v: null },
      { n: '方', v: '7px' },
      { n: '小', v: '12px' },
      { n: '中', v: '18px' },
      { n: '圆', v: '24px' }
    ],
    /* 引用样式（2026-11-19）：引你话时那一小块长什么样。
       0＝引号（最轻·默认），1 发丝 / 2 浅底 / 3 边线 / 4 素字。
       ⚠ 顺序即 settings.look.qstyle 的下标，也是 html[data-qstyle] 的值，别重排。 */
    qstyle: [
      { n: '引号' },
      { n: '发丝' },
      { n: '浅底' },
      { n: '边线' },
      { n: '素字' }
    ],
    /* 压暗分两套：白天加白纱，夜里加黑纱。同一档位在两种主题下都成立。 */
    veil: [
      { n: '随主题', a: null },
      { n: '清', a: .22 },
      { n: '常', a: .42 },
      { n: '暗', a: .66 }
    ],
    /* 前台横幅（2026-11-21）：独立一页调，跟联系人无关。
       底色与字色成对给（浅底配深字、深底配浅字），不开放自由取色——
       横幅只有一行正文，读不清就是纯坏。0 号「随主题」不写内联变量，
       落回 themes.css 那一档。 */
    fgSkin: [
      { n: '随主题', bg: null, text: null, text2: null, tagBg: null, x: null },
      { n: '素白', bg: '#ffffff', text: '#242424', text2: '#515151', tagBg: '#e9e9e9', x: '#9a9a9a' },
      { n: '暖白', bg: '#faf7f1', text: '#332e25', text2: '#5c5347', tagBg: '#efe7da', x: '#a39a8b' },
      { n: '浅灰', bg: '#efefef', text: '#2b2b2b', text2: '#555555', tagBg: '#e0e0e0', x: '#9c9c9c' },
      { n: '冰蓝', bg: '#eaf1f6', text: '#282828', text2: '#4f5b64', tagBg: '#dbe7ee', x: '#93a4af' },
      { n: '苔绿', bg: '#e7f0e7', text: '#22352a', text2: '#4a5c4f', tagBg: '#d8e6d8', x: '#8fa294' },
      { n: '墨', bg: '#1e1e1e', text: '#ebebeb', text2: 'rgba(235,235,235,.78)', tagBg: 'rgba(255,255,255,.14)', x: 'rgba(255,255,255,.55)' }
    ],
    /* 横幅的阴影与字号：档位少而稳，不让人一格一格试。 */
    fgShadow: [
      { n: '随主题', v: null },
      { n: '无', v: 'none' },
      { n: '浅', v: '0 4px 14px rgba(20,20,20,.10)' },
      { n: '深', v: '0 16px 38px rgba(20,20,20,.22)' }
    ],
    fgFs: [
      { n: '随主题', v: null },
      { n: '小', v: '11px' },
      { n: '中', v: '12px' },
      { n: '大', v: '13.5px' }
    ],
    /* 全站主色（2026-11-21）：默认只染三处——选中态（--accent-soft）、
       强调线与标签（--accent-2）、按钮底与开关轨道（--btn-fill / --sw-on）。
       正文、纸面、抽屉这些大面积仍是中性，不跟着变；用户把「主色落点」
       调到中/重时，applyLook 再把 --tint 与部分大面带过去。
       浅色一档要压得住白纸（≥4.5:1），夜里那档要亮得起来；
       开关轨道夜里单独给一档中间调，白钮芯才咬得住。 */
    accent: [
      { n: '随主题' },
      { n: '雾蓝', bg: '#3f6b86', text: '#fff',
        light: { a: '#3f6b86', a2: '#3f6b86', soft: 'rgba(63,107,134,.12)', sw: '#3f6b86' },
        night: { a: '#a9c6d8', a2: '#a9c6d8', soft: 'rgba(169,198,216,.18)', sw: '#5f7d92' } },
      { n: '苔绿', bg: '#416b4d', text: '#fff',
        light: { a: '#416b4d', a2: '#416b4d', soft: 'rgba(65,107,77,.12)', sw: '#416b4d' },
        night: { a: '#aecbb5', a2: '#aecbb5', soft: 'rgba(174,203,181,.18)', sw: '#5f7d64' } },
      { n: '藕粉', bg: '#8a5560', text: '#fff',
        light: { a: '#8a5560', a2: '#8a5560', soft: 'rgba(138,85,96,.12)', sw: '#8a5560' },
        night: { a: '#d8b5bb', a2: '#d8b5bb', soft: 'rgba(216,181,187,.18)', sw: '#8a6167' } },
      { n: '茶金', bg: '#7a6238', text: '#fff',
        light: { a: '#7a6238', a2: '#7a6238', soft: 'rgba(122,98,56,.12)', sw: '#7a6238' },
        night: { a: '#d3bd93', a2: '#d3bd93', soft: 'rgba(211,189,147,.18)', sw: '#877049' } },
      { n: '莓红', bg: '#8c4b4b', text: '#fff',
        light: { a: '#8c4b4b', a2: '#8c4b4b', soft: 'rgba(140,75,75,.12)', sw: '#8c4b4b' },
        night: { a: '#ddaaaa', a2: '#ddaaaa', soft: 'rgba(221,170,170,.18)', sw: '#8c5b5b' } },
      { n: '靛青', bg: '#46617a', text: '#fff',
        light: { a: '#46617a', a2: '#46617a', soft: 'rgba(70,97,122,.12)', sw: '#46617a' },
        night: { a: '#b3c7d8', a2: '#b3c7d8', soft: 'rgba(179,199,216,.18)', sw: '#63788a' } },
      { n: '墨紫', bg: '#6a5a78', text: '#fff',
        light: { a: '#6a5a78', a2: '#6a5a78', soft: 'rgba(106,90,120,.12)', sw: '#6a5a78' },
        night: { a: '#cbbcd8', a2: '#cbbcd8', soft: 'rgba(203,188,216,.18)', sw: '#8a7a98' } },
      { n: '松墨', bg: '#3d5b49', text: '#fff',
        light: { a: '#3d5b49', a2: '#3d5b49', soft: 'rgba(61,91,73,.12)', sw: '#3d5b49' },
        night: { a: '#b7cdbf', a2: '#b7cdbf', soft: 'rgba(183,205,191,.18)', sw: '#5c7a68' } },
      { n: '琥珀', bg: '#8a6a33', text: '#fff',
        light: { a: '#8a6a33', a2: '#8a6a33', soft: 'rgba(138,106,51,.12)', sw: '#8a6a33' },
        night: { a: '#dbc48e', a2: '#dbc48e', soft: 'rgba(219,196,142,.18)', sw: '#9c8049' } },
      { n: '砖红', bg: '#8a4f45', text: '#fff',
        light: { a: '#8a4f45', a2: '#8a4f45', soft: 'rgba(138,79,69,.12)', sw: '#8a4f45' },
        night: { a: '#ddb2a9', a2: '#ddb2a9', soft: 'rgba(221,178,169,.18)', sw: '#9c665c' } },
      { n: '石墨', bg: '#5c5c5c', text: '#fff',
        light: { a: '#5c5c5c', a2: '#5c5c5c', soft: 'rgba(92,92,92,.12)', sw: '#5c5c5c' },
        night: { a: '#cfcfcf', a2: '#cfcfcf', soft: 'rgba(207,207,207,.18)', sw: '#7a7a7a' } }
    ]
  };
  /* 横幅圆角沿用气泡那四档，档位只维护一份。 */
  LOOK.fgRadius = LOOK.radius;
  /* 挂出去给装扮权限用（2026-11-19）：TA 换气泡只从这份色板里挑（索引存
     data.deco[cid].bub），core 的 decoChange 与聊天页的 applyDeco 都按索引读。
     ⚠ 顺序锁死＝settings.look 的下标（上面那行注释的同一句话）。 */
  XZ.LOOK = LOOK;

  /* 序号 → 预设。越界、脏值一律当「随主题」，别让一条坏数据把页面弄黑。 */
  function lookAt(list, i) {
    if (i === null || i === undefined || i === '') return list[0];
    var o = list[i];
    return (o && typeof o === 'object') ? o : list[0];
  }

  var LOOK_VARS = ['--msg-out-bg', '--msg-out-ink', '--msg-in-bg', '--msg-in-ink', '--chat-bubble-radius', '--veil'];

  /* ---------- 自定义主色（2026-11-21）----------
     用户取的色不直接照搬：先按前景/底色的对比度往黑或白推，
     压到能落在字与细线上的那一档；再派生透明底与开关轨道。
     夜里提亮一档，白天压深一档；开关轨道夜里单独压到中间调，
     白钮芯才咬得住。 */
  function hx2rgb(s) {
    s = String(s || '').replace('#', '');
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    if (!/^[0-9a-f]{6}$/i.test(s)) return null;
    var n = parseInt(s, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function rgbCss(c) { return 'rgb(' + c.r + ',' + c.g + ',' + c.b + ')'; }
  function cssRgb(s) {
    var m = /^rgba?\((\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(String(s || ''));
    return m ? { r: +m[1], g: +m[2], b: +m[3] } : null;
  }
  function rgbLum(c) {
    function f(v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }
    return .2126 * f(c.r) + .7152 * f(c.g) + .0722 * f(c.b);
  }
  function contrastOn(a, b) {
    var l1 = rgbLum(a), l2 = rgbLum(b);
    return (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05);
  }
  function mixTo(c, t, k) {
    return {
      r: Math.round(c.r + (t.r - c.r) * k),
      g: Math.round(c.g + (t.g - c.g) * k),
      b: Math.round(c.b + (t.b - c.b) * k)
    };
  }
  function reach(c, bg, ratio) {
    var to = rgbLum(bg) > .5 ? { r: 0, g: 0, b: 0 } : { r: 255, g: 255, b: 255 };
    var out = c;
    for (var i = 0; i < 24 && contrastOn(out, bg) < ratio; i++) out = mixTo(out, to, .08);
    return out;
  }
  function accentCustom(hex, night, paperRgb) {
    var c = hx2rgb(hex);
    if (!c) return null;
    /* 有整站配色时按用户自己的纸面算对比度；没有就按出厂纸面。 */
    var bg = paperRgb || (night ? { r: 45, g: 45, b: 45 } : { r: 255, g: 255, b: 255 });
    var a = reach(c, bg, 4.5);
    return {
      a: rgbCss(a),
      a2: rgbCss(a),
      soft: 'rgba(' + a.r + ',' + a.g + ',' + a.b + ',' + (night ? .18 : .12) + ')',
      /* 轨道：夜里从提亮后的那一档往深里压一点，压到中间调，白钮芯才看得见。 */
      sw: night ? rgbCss(mixTo(a, bg, .25)) : rgbCss(a)
    };
  }
  /* 默认基线（2026-11-21）：保存的那一枚可以是预设（preset）或自选色（custom）。
     优先级：当下选的预设 ＞ 当下自选色 ＞ 默认基线 ＞ 随主题。 */
  function accentDefaultOf(L, night, paperRgb) {
    var d = L && L.accentDefault;
    if (!d || typeof d !== 'object') return null;
    if (typeof d.custom === 'string') return accentCustom(d.custom, night, paperRgb);
    if (d.preset !== null && d.preset !== undefined) {
      var o = LOOK.accent[+d.preset];
      if (!o) return null;
      if (paperRgb && o.bg) return accentCustom(o.bg, night, paperRgb);
      return o[night ? 'night' : 'light'] || null;
    }
    return null;
  }

  /* ---------- 整站成套配色（2026-11-21 补全）----------
     用户口径：「主题与主色里只有明暗和几粒色点，一点也不自由」。
     这里给一份完整的成套配色：每套同时带昼／夜两版底色、纸面与字色，
     切外观时自动换对应那一版；点「原生」＝退回出厂那套。
     自由取色改的也是这套结构（只改当前外观那一版），不和气泡/横幅打架。 */
  var SITE_PRESETS = [
    { k: 'native', n: '原生',
      light: null, night: null },
    { k: 'paper', n: '米纸',
      light: { bg: '#f3ede2', paper: '#fffbf3', text: '#332d22' },
      night: { bg: '#2a2620', paper: '#342f28', text: '#f1e9dc' } },
    { k: 'celadon', n: '青瓷',
      light: { bg: '#edf2f0', paper: '#ffffff', text: '#25312d' },
      night: { bg: '#242c29', paper: '#2d3632', text: '#e9f0ec' } },
    { k: 'rose', n: '藕粉',
      light: { bg: '#f7eef0', paper: '#fffbfc', text: '#3a2a2e' },
      night: { bg: '#2e2528', paper: '#383034', text: '#f2e8ea' } },
    { k: 'sage', n: '苔绿',
      light: { bg: '#eef3ec', paper: '#fffffb', text: '#29342b' },
      night: { bg: '#232b25', paper: '#2c352e', text: '#eaf1eb' } },
    { k: 'mist', n: '雾蓝',
      light: { bg: '#eef2f6', paper: '#ffffff', text: '#26313a' },
      night: { bg: '#232a31', paper: '#2b333b', text: '#e9eff5' } },
    { k: 'sand', n: '暖沙',
      light: { bg: '#f4efe8', paper: '#fffcf6', text: '#332c24' },
      night: { bg: '#29231e', paper: '#332c26', text: '#f3e9dc' } },
    { k: 'stone', n: '墨石',
      light: { bg: '#ededed', paper: '#ffffff', text: '#242424' },
      night: { bg: '#232323', paper: '#2b2b2b', text: '#ececec' } }
  ];
  /* 出厂配色（自由取色的起点）；跟 themes.css 的昼／夜值一致。 */
  var SITE_DEFAULT = {
    light: { bg: '#f1f2f2', paper: '#ffffff', text: '#242424' },
    night: { bg: '#262626', paper: '#2d2d2d', text: '#ececec' }
  };
  var SITE_VARS = [
    '--bg', '--bg-2', '--card', '--card-2', '--askc-bg', '--paper', '--paper-2',
    '--solid', '--sheet-bg', '--drawer-bg', '--text', '--text-2', '--text-3',
    '--text-4', '--tint', '--field-bg', '--sw-off', '--goods-plate',
    '--chrome-bg', '--chrome-line', '--chrome-fg', '--chrome-fg-2',
    '--chrome-chip', '--seal-ink', '--call-veil'
  ];
  function rgbaCss(c, a) { return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')'; }
  function siteSanitize(s) {
    if (!s || typeof s !== 'object') return null;
    var out = { preset: typeof s.preset === 'string' ? s.preset : '', light: null, night: null };
    ['light', 'night'].forEach(function (m) {
      var v = s[m];
      if (!v || typeof v !== 'object') return;
      if (!hx2rgb(v.bg) || !hx2rgb(v.paper) || !hx2rgb(v.text)) return;
      out[m] = { bg: v.bg, paper: v.paper, text: v.text };
    });
    return (out.light && out.night) ? out : null;
  }
  function sitePresetOf(k) {
    for (var i = 0; i < SITE_PRESETS.length; i++) {
      if (SITE_PRESETS[i].k === k) return SITE_PRESETS[i];
    }
    return SITE_PRESETS[0];
  }
  function siteCopy(v) {
    return v ? { bg: v.bg, paper: v.paper, text: v.text } : null;
  }
  /* ---------- 界面饱和度（2026-11-21）----------
     用户口径：「页面颜色应该设计为用户可以自由调整饱和度」「侧边栏里缺调颜色」。
     只调整套界面配色的 HSL 饱和度，不碰图片、聊天记录与分镜；
     0＝全灰、100＝原样、300＝最浓。落盘在 settings.look.sat。 */
  function satOf(L) {
    var n = L && L.sat;
    if (typeof n !== 'number' || !isFinite(n)) return 100;
    return Math.max(0, Math.min(300, Math.round(n)));
  }
  function rgb2hsl(c) {
    var r = c.r / 255, g = c.g / 255, b = c.b / 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var h = 0, s = 0, l = (max + min) / 2, d = max - min;
    if (d) {
      s = l > .5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return { h: h, s: s, l: l };
  }
  function hsl2rgb(h, s, l) {
    function f(p, q, t) {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    }
    var r, g, b;
    if (!s) r = g = b = l;
    else {
      var q = l < .5 ? l * (1 + s) : l + s - l * s;
      var p = 2 * l - q;
      r = f(p, q, h + 1 / 3); g = f(p, q, h); b = f(p, q, h - 1 / 3);
    }
    return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(b * 255) };
  }
  function rgbHex(c) {
    function h(v) { return ('0' + Math.max(0, Math.min(255, v)).toString(16)).slice(-2); }
    return '#' + h(c.r) + h(c.g) + h(c.b);
  }
  function satRgb(c, f) {
    var h = rgb2hsl(c);
    h.s = Math.max(0, Math.min(1, h.s * f));
    return hsl2rgb(h.h, h.s, h.l);
  }
  /* 把任意 hex / rgb / rgba 字符串按倍率改饱和度；保留透明度。
     不透明色统一回 hex（--bg 要被 syncThemeColor / iOS 状态栏按 hex 读）。 */
  function satCssColor(str, f) {
    var c = parseColor(str);
    if (!c) return null;
    var m = /rgba?\([^)]*,\s*([\d.]+)\s*\)\s*$/i.exec(String(str));
    var a = m ? +m[1] : 1;
    var o = satRgb(c, f);
    if (a < 1) return 'rgba(' + o.r + ',' + o.g + ',' + o.b + ',' + a + ')';
    return rgbHex(o);
  }
  /* 原生主题（没选成套配色）用的底座：按主题/季节/天气缓存一份，
     先把我们自己写进去的内联值摘掉再读，避免把「已经减过饱和」的值再减一次。 */
  var SAT_BASE = {}, SAT_BASE_KEY = '';
  function satThemeKey(night) {
    return [
      night ? 'n' : 'l',
      (XZ.data && XZ.data.settings && XZ.data.settings.theme) || '',
      document.documentElement.getAttribute('data-season') || '',
      document.documentElement.getAttribute('data-weather') || ''
    ].join('|');
  }
  function readThemeBase() {
    var root = document.documentElement, saved = {}, base = {};
    SITE_VARS.forEach(function (k) {
      saved[k] = root.style.getPropertyValue(k);
      root.style.removeProperty(k);
    });
    SITE_VARS.forEach(function (k) {
      base[k] = getComputedStyle(root).getPropertyValue(k).trim();
    });
    SITE_VARS.forEach(function (k) {
      if (saved[k]) root.style.setProperty(k, saved[k]);
    });
    return base;
  }
  function applyNativeSat(L, night) {
    var root = document.documentElement;
    var f = satOf(L) / 100;
    if (f === 1) return;
    var key = satThemeKey(night);
    if (SAT_BASE_KEY !== key) {
      SAT_BASE = readThemeBase();
      SAT_BASE_KEY = key;
    }
    SITE_VARS.forEach(function (k) {
      var v = SAT_BASE[k];
      if (!v) return;
      var nv = satCssColor(v, f);
      if (nv) root.style.setProperty(k, nv);
    });
  }

  /* 把一套底色/纸面/字色展开成整站令牌。字色先按纸面压到 4.5:1，
     三档次级字色也逐档兜住，避免用户取到读不清的一对。 */
  function applySitePalette(L, night) {
    var root = document.documentElement;
    var s = siteSanitize(L && L.site);
    var v = s ? s[night ? 'night' : 'light'] : null;
    var out = {};
    var paperRgb = null;
    var bg = null, paper = null;
    var f = satOf(L) / 100;
    if (v) {
      bg = hx2rgb(v.bg); paper = hx2rgb(v.paper);
      var inkBase = hx2rgb(v.text);
      /* 成套配色也吃同一根饱和度滑杆：先把三个基色改饱和，再派生整套令牌。 */
      if (f !== 1) {
        bg = satRgb(bg, f);
        paper = satRgb(paper, f);
        inkBase = satRgb(inkBase, f);
      }
      paperRgb = paper;
      var ink = reach(inkBase, paper, 4.6);
      var dark = rgbLum(bg) < .38;
      var t2 = reach(mixTo(ink, paper, .20), paper, 4.5);
      var t3 = reach(mixTo(ink, paper, .34), paper, 4.5);
      var t4 = reach(mixTo(ink, paper, .42), paper, 4.5);
      var black = { r: 0, g: 0, b: 0 };
      out['--bg'] = f !== 1 ? rgbHex(bg) : v.bg;   /* 保留 hex：syncThemeColor 与 iOS 状态栏都按 hex 读 */
      out['--bg-2'] = rgbCss(mixTo(bg, black, .07));
      out['--paper'] = rgbCss(paper);
      out['--paper-2'] = rgbCss(mixTo(paper, black, .05));
      out['--solid'] = rgbCss(paper);
      out['--text'] = rgbCss(ink);
      out['--text-2'] = rgbCss(t2);
      out['--text-3'] = rgbCss(t3);
      out['--text-4'] = rgbCss(t4);
      out['--tint'] = rgbCss(mixTo(paper, ink, dark ? .14 : .10));
      out['--card'] = dark ? 'rgba(255,255,255,.075)' : rgbaCss(paper, .74);
      out['--card-2'] = dark ? 'rgba(255,255,255,.05)' : rgbaCss(paper, .54);
      out['--askc-bg'] = rgbaCss(paper, dark ? .72 : .68);
      out['--sheet-bg'] = rgbaCss(paper, .97);
      out['--drawer-bg'] = rgbCss(paper);
      out['--field-bg'] = dark ? 'rgba(255,255,255,.08)' : rgbCss(paper);
      out['--sw-off'] = dark ? 'rgba(255,255,255,.14)' : rgbCss(mixTo(paper, ink, .13));
      out['--goods-plate'] = rgbCss(paper);
      out['--chrome-bg'] = rgbaCss(paper, .66);
      out['--chrome-line'] = dark ? 'rgba(255,255,255,.13)' : 'rgba(255,255,255,.58)';
      out['--chrome-fg'] = rgbCss(ink);
      out['--chrome-fg-2'] = rgbaCss(ink, .62);
      out['--chrome-chip'] = dark ? 'rgba(255,255,255,.10)' : 'rgba(0,0,0,.06)';
      out['--seal-ink'] = rgbCss(mixTo(ink, paper, .35));
      out['--call-veil'] = rgbaCss(bg, dark ? .92 : .88);
    }
    SITE_VARS.forEach(function (k) {
      if (out[k]) root.style.setProperty(k, out[k]);
      else root.style.removeProperty(k);
    });
    /* 没选成套配色：直接在原生主题的令牌上改饱和；选了配色：上面已经算完。 */
    if (!v) applyNativeSat(L, night);
    return v ? { bg: bg, paper: paperRgb } : null;
  }

  /* 颜色解析与对比度（2026-11-21 聊天美化 v2）：只认 hex 与 rgb(a)，
     认不出来就返回 null（交给 CSS 原样走，不猜）。 */
  function parseColor(s) {
    if (typeof s !== 'string') return null;
    var v = s.trim();
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
    if (m) {
      var h = m[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
    }
    m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(v);
    if (m) return { r: +m[1], g: +m[2], b: +m[3] };
    return null;
  }
  function colorLum(c) {
    function ch(x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }
    return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
  }
  function contrastOf(a, b) {
    var l1 = colorLum(a), l2 = colorLum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  /* 对比度兜底（mochi 同口径）：字与底都认得出颜色、对比又低于 2.2 时，
     把字色压到黑/白里更远的那一枚；返回 null＝不用改。 */
  function guardInk(bg, ink) {
    var b = parseColor(bg), i = parseColor(ink);
    if (!b || !i) return null;
    if (contrastOf(b, i) >= 2.2) return null;
    var dark = contrastOf(b, { r: 17, g: 17, b: 17 });
    var light = contrastOf(b, { r: 255, g: 255, b: 255 });
    return dark >= light ? '#111111' : '#ffffff';
  }
  /* 这次兜底动过哪一侧（面板那边读它给一句说明；不落盘、不参与判定）。 */
  XZ.lookGuard = null;

  XZ.applyLook = function (cid) {
    var cidNow = cid || (XZ.contactId ? XZ.contactId() : '');
    var L = (XZ.lookOf && XZ.lookOf(cidNow)) || (XZ.data && XZ.data.settings && XZ.data.settings.look) || {};
    var E = (L.ext && typeof L.ext === 'object') ? L.ext : {};
    var CU = (L.cust && typeof L.cust === 'object') ? L.cust : {};
    var root = document.documentElement;
    var put = function (k, v) {
      if (v === null || v === undefined || v === '') root.style.removeProperty(k);
      else root.style.setProperty(k, v);
    };
    var night = ((XZ.data && XZ.data.settings && XZ.data.settings.theme) || 'glass') === 'night';
    /* 整站成套配色先落一层底（底色/纸面/字色/卡片…），气泡与主色随后覆盖；
       没有选成套配色时这一步会把上一次写下的令牌全部摘掉，回落 themes.css。 */
    var site = applySitePalette(L, night);
    var reach = (L.accentReach === 'mid' || L.accentReach === 'full') ? L.accentReach : '';
    /* 颜色：自选色 ＞ 色板 ＞ 随主题（null 交给主题变量）。 */
    var me = lookAt(LOOK.me, L.me);
    var ta = lookAt(LOOK.ta, L.ta);
    var meBg = CU.meBg || me.bg, meInk = CU.meInk || me.text;
    var taBg = CU.taBg || ta.bg, taInk = CU.taInk || ta.text;
    var guard = null;
    var gMe = guardInk(meBg, meInk), gTa = guardInk(taBg, taInk);
    if (gMe) { meInk = gMe; guard = 'me'; }
    if (gTa) { taInk = gTa; guard = guard ? 'both' : 'ta'; }
    XZ.lookGuard = guard;
    put('--msg-out-bg', meBg); put('--msg-out-ink', meInk);
    put('--msg-in-bg', taBg); put('--msg-in-ink', taInk);
    /* 透明度走 color-mix（v75 的基础规则吃 --bub-op），不在这里拆 rgba——
       主题默认那几档本来就是 rgba 字符串，JS 拆不动。 */
    put('--bub-op', (typeof E.opacity === 'number' && isFinite(E.opacity) && E.opacity < 100)
      ? Math.max(0, E.opacity) + '%' : null);
    /* 雪天霜玻璃的「半透系数」（2026-11-21 用户：「现在的气泡无法调整透明度」）：
       主题默认那层霜把气泡压到 84%，但用户一动透明度滑杆，就必须让位给滑杆——
       k=1 时 color-mix 只剩 --bub-op，滑到 100% 就是完全不透。 */
    put('--snow-bub-k', (typeof E.opacity === 'number' && isFinite(E.opacity)) ? '1' : null);
    /* 尺寸：滑杆 ＞ 色板 ＞ 随主题。 */
    put('--chat-f', (typeof E.fs === 'number' && isFinite(E.fs)) ? E.fs + 'px' : null);
    put('--chat-text-adj', (typeof E.textAdj === 'number' && isFinite(E.textAdj) && E.textAdj)
      ? E.textAdj + 'px' : null);
    put('--chat-bubble-pad', (typeof E.pad === 'number' && isFinite(E.pad))
      ? Math.round(E.pad * 0.78) + 'px ' + Math.round(E.pad) + 'px' : null);
    put('--chat-bubble-radius', (typeof E.radius === 'number' && isFinite(E.radius))
      ? E.radius + 'px' : lookAt(LOOK.radius, L.radius).v);
    /* 时间戳：档位走属性，颜色与微调走变量。 */
    var TS = ['under', 'under-av', 'pill', 'float', 'center', 'divider', 'hidden'];
    var ts = TS.indexOf(E.tstyle) >= 0 ? E.tstyle : 'under';
    root.setAttribute('data-tstyle', ts);
    put('--mt-ink', E.tink || null);
    put('--mt-dx', (typeof E.tdx === 'number' && isFinite(E.tdx) && E.tdx) ? E.tdx + 'px' : null);
    put('--mt-dy', (typeof E.tdy === 'number' && isFinite(E.tdy) && E.tdy) ? E.tdy + 'px' : null);
    /* 头像形状、发送键显隐、占位文字显隐：属性切换（CSS v75 收）。 */
    root.setAttribute('data-avshape', E.avShape === 'square' ? 'square' : 'circle');
    root.setAttribute('data-send-hide', E.sendHide ? '1' : '0');
    root.setAttribute('data-ph-hide', E.phHide ? '1' : '0');
    put('--send-bg', E.sendBg || null); put('--send-ink', E.sendInk || null);
    put('--typing-ink', E.typingInk || null);
    put('--chat-ph-ink', E.phInk || null);
    /* 顶栏 / 输入栏不透明度：0–100 的百分比，v75 用 color-mix 压到栏底色上。 */
    var CH = (E.chrome && typeof E.chrome === 'object') ? E.chrome : {};
    put('--chrome-head-op', (typeof CH.head === 'number' && isFinite(CH.head) && CH.head < 100)
      ? Math.max(0, CH.head) + '%' : null);
    put('--chrome-input-op', (typeof CH.input === 'number' && isFinite(CH.input) && CH.input < 100)
      ? Math.max(0, CH.input) + '%' : null);
    /* 壁纸铺满方式与位置/缩放：图库那张图由 core 的 applyChatPic 挂上去。 */
    var BG = (L.bg && typeof L.bg === 'object') ? L.bg : {};
    var fit = ['cover', 'contain', 'tile', 'stretch'].indexOf(BG.fit) >= 0 ? BG.fit : 'cover';
    root.setAttribute('data-cx-fit', fit);
    put('--cx-pos-x', (typeof BG.posX === 'number' ? BG.posX : 50) + '%');
    put('--cx-pos-y', (typeof BG.posY === 'number' ? BG.posY : 50) + '%');
    put('--cx-zoom', (typeof BG.size === 'number' && isFinite(BG.size) ? BG.size : 100) + '%');
    if (XZ.applyChatPic) XZ.applyChatPic();
    /* 引用样式走属性（不是变量）：一整组规则靠它切换，脏值退回 0＝引号。
       +null=0、+undefined=NaN，交给下面的边界检查兜住。 */
    var qs = +L.qstyle;
    if (!(qs >= 0 && qs < LOOK.qstyle.length)) qs = 0;
    root.setAttribute('data-qstyle', String(qs));

    var veil = lookAt(LOOK.veil, L.veil);
    put('--veil', veil.a === null
      ? null
      : 'rgba(' + (night ? '12,16,22' : '252,254,255') + ',' + veil.a + ')');

    /* 前台横幅：底色与字色成对写，圆角/阴影/字号各一枚。
       null 一律 removeProperty，落回 themes.css／winter.css 里那一档。 */
    var fg = lookAt(LOOK.fgSkin, L.fgSkin);
    put('--fg-bg', fg.bg); put('--fg-text', fg.text); put('--fg-text-2', fg.text2);
    put('--fg-tag-bg', fg.tagBg); put('--fg-x', fg.x);
    put('--fg-radius', lookAt(LOOK.radius, L.fgRadius).v);
    put('--fg-shadow', lookAt(LOOK.fgShadow, L.fgShadow).v);
    put('--fg-fs', lookAt(LOOK.fgFs, L.fgFs).v);

    /* 全站主色：两档（昼／夜）各自一组，切主题时 applyTheme 会重放这里。
       0 号没有 light/night，一律 removeProperty，回到主题里那支中性色；
       优先级：当下预设 ＞ 当下自选色 ＞ 存下来的默认基线 ＞ 随主题。
       选了成套配色时，主色按那套纸面重新压对比度，别让深底上的深色读不清。 */
    var presetObj = lookAt(LOOK.accent, L.accent);
    var ac = presetObj[night ? 'night' : 'light'];
    if (site && presetObj.bg) ac = accentCustom(presetObj.bg, night, site.paper);
    if (!ac && L.accentCustom) ac = accentCustom(L.accentCustom, night, site ? site.paper : null);
    if (!ac) ac = accentDefaultOf(L, night, site ? site.paper : null);
    put('--accent', ac ? ac.a : null);
    put('--accent-2', ac ? ac.a2 : null);
    put('--accent-soft', ac ? ac.soft : null);
    put('--sw-on', ac ? ac.sw : null);
    put('--btn-fill', ac ? ac.soft : null);
    if (ac) {
      var acRgb = cssRgb(ac.a);
      if (acRgb) {
        put('--on-accent', rgbLum(acRgb) > .55 ? '#121a20' : '#ffffff');
        /* 主色落点：中/重两档才动选中底与按钮底（--tint）；
           轻档保持原来的「只点小面积」，纸面和正文仍是中性。 */
        if (reach) {
          var basePaper = (site && site.paper) || (night ? { r: 45, g: 45, b: 45 } : { r: 255, g: 255, b: 255 });
          var baseBg = (site && site.bg) || (night ? { r: 38, g: 38, b: 38 } : { r: 241, g: 242, b: 242 });
          put('--tint', rgbCss(mixTo(basePaper, acRgb, reach === 'full' ? .24 : .12)));
          if (reach === 'full') {
            put('--bg-2', rgbCss(mixTo(baseBg, acRgb, .10)));
            put('--paper-2', rgbCss(mixTo(basePaper, acRgb, .08)));
          }
        }
      }
    } else {
      put('--on-accent', null);
    }
  };

  /* ---------- APK 屏幕适配桥（2026-11-22）----------
     Android WebView 里 env(safe-area-inset-top) 恒为 0，全屏沉浸时顶栏
     会从物理顶边 20px 起跑，被挖孔/刘海/临时滑出的状态栏压住。
     原生层把真实顶部高度经 window.XZAndroid 交进来，这里写进
     --xzk-safe-top：聊天页两枚圆钮、内页页眉与返回键、抽屉列表
     全都吃这一个变量，一处改全站生效（用户报「多处都有遮挡」）。
     显示系统状态栏时归零——那时 WebView 从状态栏下方排版，
     网页再让一次位就隔出一整条空白。
     浏览器 / PWA 没有这个对象，整段什么都不做，env() 照旧。 */
  XZ.apk = {
    on: function () {
      return !!(window.XZAndroid && typeof window.XZAndroid.getSafeTop === 'function');
    },
    paint: function () {
      var root = document.documentElement;
      if (!XZ.apk.on()) {
        root.style.removeProperty('--xzk-safe-top');
        root.removeAttribute('data-apk-sb');
        return;
      }
      var shown = false;
      try { shown = !!window.XZAndroid.isStatusBarShown(); } catch (e) {}
      var px = 0;
      if (!shown) {
        try { px = Math.max(0, parseInt(window.XZAndroid.getSafeTop(), 10) || 0); } catch (e) {}
      }
      root.style.setProperty('--xzk-safe-top', px + 'px');
      root.setAttribute('data-apk-sb', shown ? '1' : '0');
      XZ.apk.tint();
    },
    /* 状态栏颜色跟主题（只在显示状态栏时有用）：沿用 --bg 的 hex，
       跟 theme-color / iOS 那条同一口径，夜里不该还亮着白。 */
    tint: function () {
      if (!XZ.apk.on() || document.documentElement.getAttribute('data-apk-sb') !== '1') return;
      var bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
      if (/^#[\da-f]{6}$/i.test(bg)) {
        try { window.XZAndroid.setStatusBarColor(bg); } catch (e) {}
      }
    },
    /* 原生接口理论上在页面脚本执行前就挂好；这里轮询几拍兜底。 */
    boot: function (tries) {
      if (XZ.apk.on()) { XZ.apk.paint(); return; }
      if (tries > 0) setTimeout(function () { XZ.apk.boot(tries - 1); }, 100);
    }
  };
  if (/Android/i.test(navigator.userAgent)) XZ.apk.boot(30);

  /* 浏览器栏 / PWA 状态栏颜色跟着主题＋季节走：读当前生效的 --bg
     （冬/夜/常温各自在 CSS 里定档，计算值永远是「现在这一套」），
     别在 HTML 里写死一色——切夜里地址栏还亮着白就穿帮了。 */
  XZ.syncThemeColor = function () {
    var m = document.querySelector('meta[name="theme-color"]');
    if (!m) return;
    var bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    if (bg) m.setAttribute('content', bg);
    /* iOS 装到桌面后状态栏那一条也得跟着换字色：浅底黑字(default)、深底白字(black-translucent)。
       ⚠ 判断看实际 --bg 亮度而不是主题名——冬天那层也会压深底色。 */
    var sb = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (sb && bg) {
      var hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(bg);
      if (hex) {
        var lum = parseInt(hex[1], 16) * .299 + parseInt(hex[2], 16) * .587 + parseInt(hex[3], 16) * .114;
        sb.setAttribute('content', lum < 128 ? 'black-translucent' : 'default');
      }
    }
    if (XZ.apk) XZ.apk.tint(); /* APK 显示状态栏时，那一条也跟主题换色 */
  };

  /* ---------- 顶栏底栏的材质（2026-11-20，照用户参考图补） ----------
     聊天页那三件（两枚浮钮 / 名字胶囊）与底栏两枚胶囊共用一组 CSS 令牌
     --chrome-*（themes.css 定义、muse-views.css 末尾 v50 分三档）。
     这里只管「哪一档」这个属性，组件一条 CSS 都不改：
       glass 毛玻璃·浅（出厂，参考图那种霜白半透）
       dark  毛玻璃·深（黑色半透明）
       solid 实底（改版前那套，一个字都不透）
     ⚠ 脏值一律回落 glass：老档没有这个键，读出来是 undefined，不能当 dark。 */
  var CHROME_MATS = ['glass', 'dark', 'solid'];
  XZ.chromeMat = function () {
    var v = XZ.data && XZ.data.settings && XZ.data.settings.chrome;
    return CHROME_MATS.indexOf(v) >= 0 ? v : 'glass';
  };
  XZ.chromeApply = function () {
    document.documentElement.setAttribute('data-chrome', XZ.chromeMat());
  };
  XZ.chromeMatSet = function (v) {
    if (CHROME_MATS.indexOf(v) < 0) v = 'glass';
    XZ.data.settings.chrome = v;
    XZ.save();
    XZ.chromeApply();
  };

  /* ---------- 页面主题（2026-11-21）----------
     用户口径：「我想要可以切换根据页面主题。可以切换不同的顶部栏和底部栏的 UI 美化。
     你就先按目前的这种雪的主题做一个默认雪主题，但是也保留原先的默认主题。
     用户可以自由切换。」
     两档（真值 settings.skin，随 settings 整格存档，不进 load 白名单）：
       snow  ＝ 出厂：霜林背景 ＋ 霜玻璃气泡 ＋ 顶/底栏霜白（css/winter.css 末尾那段）
       plain ＝ 原来那张中性灰页
     它跟「天气」正交：天气管下不下雪（data-season/data-weather），主题管这一页长什么样
     （data-skin）。CSS 只看 html[data-skin="snow"]，切档就是改这一枚属性，不重画任何页面。 */
  XZ.skinOf = function () {
    var s = XZ.data && XZ.data.settings;
    return (s && s.skin === 'plain') ? 'plain' : 'snow';
  };
  XZ.skinApply = function () {
    document.documentElement.setAttribute('data-skin', XZ.skinOf());
  };
  XZ.skinSet = function (v) {
    var s = XZ.data && XZ.data.settings;
    if (!s) return;
    s.skin = (v === 'plain') ? 'plain' : 'snow';
    if (XZ.save) XZ.save();
    XZ.skinApply();
    try { document.dispatchEvent(new CustomEvent('xz:skin')); } catch (e) {}
  };

  XZ.applyTheme = function () {
    var t = (XZ.data && XZ.data.settings && XZ.data.settings.theme) || 'glass';
    document.documentElement.setAttribute('data-theme', t);
    /* 页面主题（雪 / 原样）：开机第一帧就要挂上，别等面板打开才上色 */
    XZ.skinApply();
    /* 材质是独立的一档（跟外观正交：夜里也能用毛玻璃浅档），换主题时补一遍防止漏挂 */
    if (XZ.chromeApply) XZ.chromeApply();
    /* 换外观要换一套雪：浅底少而大，深底多而小 */
    if (XZ.season) XZ.season.apply();
    /* 气泡与压暗是用户自己挑的，换主题不该把它抹掉；
       但压暗的白纱/黑纱要跟着主题换，所以换完主题重放一遍。 */
    if (XZ.applyLook) XZ.applyLook();
    /* 季节层先落位（--bg 可能被冬天那档覆盖），再读颜色同步浏览器栏 */
    if (XZ.syncThemeColor) XZ.syncThemeColor();
  };

  /* ---------- 回复设置（2026-11-19 二并一；2026-11-20 按用户口径由「TA 的行为」改名）----------
     联系人行为权限中心＋回复设置合并成一个面板：以前「开关归权限中心、
     概率归回复设置」，同一个行为要跑两处，同一枚开关两边各摆一次
     （已读不回/写信/主动开口……同一个 key 两处读写），「细调」跳转
     就是给这个拆分打的补丁。现在每个行为一行：名称＋状态摘要＋开关；
     点行展开参数（手风琴，同时只开一个）。
     数据层一字不动：PERMS / permOn / permSet 照旧，判定点照旧；
     控件 id 沿用旧回复设置（stRnOn / stMail* / mc* ……），量具照钩。
     关掉开关只收行为，参数原样留着，切回来还是你那一档
     （预设只切开关不动参数，同一条规矩）。
     顺手修的旧账：旧面板聊天「引用概率」与信箱「回信引用来信」共用
     id stQuote，改聊天那格会把 quoteLetterPct 一起写掉、信箱那格存不进
     ——现在聊天留 stQuote（quoteProb），信箱改名 stMailQuote（quoteLetterPct）。 */
  var PERM_MAIL_ON = ['asChat', 'mailWrite', 'mailPush', 'dailyReply'];
  function permPreset(k) {
    var map = {};
    XZ.PERMS.forEach(function (m) {
      map[m.id] = k === 'chat' ? (m.id === 'lean')
        : k === 'mail' ? (PERM_MAIL_ON.indexOf(m.id) >= 0)
          : (m.def !== false);
    });
    return map;
  }
  var PERM_PRESETS = [
    { k: 'chat', n: '只要聊天', sub: '只留聊天和表情包，其他全关' },
    { k: 'mail', n: '聊天 + 信', sub: '再留写信、摊信和每日留言' },
    { k: 'all', n: '恢复出厂', sub: '全部按出厂打开' }
  ];
  /* 分组（2026-11-20 用户口径「应该按聊天、信箱分类」）：
     聊天＝回话的样子＋聊天里的主动行为（开口/红包）；信箱＝写信/摊信/提醒/留言；
     其余主动行为（装扮/日程/字符/周边/一起听）与界面项各占一组。 */
  var TA_GROUPS = [
    { n: '聊天' },
    { n: '信箱' },
    { n: 'TA 主动做的事' },
    { n: '界面与其他' }
  ];
  /* 拼接符号白名单的中文名：跟 XZ.JOIN_SYMS 一一对位（下标即 data-i）。 */
  var SYM_LABEL = ['空格', '，', '。', '！', '？', '……', '——', '换行'];

  /* 提醒的出现形式（2026-11-19）：抽周边页「催我上架」与写信页「来信提醒」
     共用同一副四选；页面齿轮与本面板读写同一份 settings（urgeMode / letterMode），
     两处入口不各存一份。2026-11-19 晚起这副四选集中在「回复设置」的「出现形式」
     一组里，每个形式下面带一张预览（XZ.noticePreviewHTML）——选哪档当场看长什么样。 */
  var NOTICE_OPTS = [
    { v: 'off', n: '关', d: '不出提醒，其他照常' },
    { v: 'page', n: '页内提示', d: '只在功能页顶部出一条提示' },
    { v: 'chat', n: '聊天里说', d: 'TA 在这本聊天里留一句话' },
    { v: 'both', n: '两者都要', d: '聊天一句 ＋ 页内一条' }
  ];
  function noticeModeOf(key) {
    var v = taS()[key];
    return v === 'off' || v === 'page' || v === 'chat' || v === 'both' ? v : 'page';
  }
  function noticeLabel(key) {
    var v = noticeModeOf(key);
    return ({ off: '关', page: '页内', chat: '聊天', both: '两者' })[v];
  }
  /* 预览的小零件（模块级，模式中心那几页也复用）：一行小注 + 一枚系统行 mock。
     mock 照抄真渲染的句子与形，别让预览撒谎（改文案要连真渲染一起改）。 */
  function pvCap(t) { return '<div class="pv-cap">' + XZ.esc(XZ.ta(t)) + '</div>'; }
  function pvSys(t, link) {
    return '<div class="pv-chat"><span class="pv-sys' + (link ? ' link' : '') + '">' +
      XZ.esc(XZ.ta(t)) + '</span></div>';
  }
  /* 出现形式的预览（2026-11-19 晚）：把每一档「实际长什么样」摊一小张给用户看。
     预览照抄真渲染的那句话、那个形——聊天档抄 XZ.push('system',…) 的原句，
     页内档直接复用 .bx-urge / .lt-urge 本体的骨头（连文案都是 paintUrge 的原句），
     不另编一套。mock 里的按钮只是画着（CSS pointer-events:none），点了没反应。
     key＝'urgeMode' | 'letterMode'，mode＝四选之一的值。 */
  XZ.noticePreviewHTML = function (key, mode) {
    function urgeBar() {
      return '<div class="pv-page"><div class="bx-urge pv-urge"><p>' +
        XZ.esc(XZ.ta('TA 说架上有点空，想看你再摆几枚')) + '</p>' +
        '<button type="button" class="go" tabindex="-1">去上架</button>' +
        '<button type="button" tabindex="-1">知道了</button></div></div>';
    }
    function letterBar() {
      return '<div class="pv-page"><div class="lt-urge pv-urge"><p>' +
        XZ.esc(XZ.ta('TA 寄来一封信，还躺在信箱里。')) + '</p>' +
        '<button type="button" class="go" tabindex="-1">去读</button>' +
        '<button type="button" tabindex="-1">知道了</button></div></div>';
    }
    if (mode === 'off') {
      return '<div class="pv-off">' + XZ.esc(XZ.ta(key === 'urgeMode'
        ? '关掉后不出提醒，TA 也不再催你补货；想摆的时候随时去抽周边页。'
        : '关掉后不出提醒；信本身照常落进信箱，想读的时候去信箱翻。')) + '</div>';
    }
    if (key === 'urgeMode') {
      var chat = pvSys('来看了眼你的周边架，说架上有点空，想看你再摆几枚');
      var bar = urgeBar();
      if (mode === 'chat') return pvCap('聊天里会多一行旁白') + chat;
      if (mode === 'page') return pvCap('抽周边页顶部会出一条') + bar;
      return pvCap('聊天里会多一行旁白') + chat + pvCap('抽周边页顶部会出一条') + bar;
    }
    var who = (XZ.contactName && XZ.contactName()) || 'TA';
    var lchat = pvSys(who + ' 给你寄来一封信 · 点开看', true);
    var lbar = letterBar();
    if (mode === 'chat') return pvCap('聊天里会多一行（点开直达那一封）') + lchat;
    if (mode === 'page') return pvCap('写信页顶部会出一条') + lbar;
    return pvCap('聊天里会多一行（点开直达那一封）') + lchat + pvCap('写信页顶部会出一条') + lbar;
  };
  /* 分钟数的说法：满 60 折小时，别写「120~240 分钟」。 */
  function gapSay(min, max) {
    if (max < 60) return min + '~' + max + ' 分钟';
    if (min >= 60) return (min / 60) + '~' + (max / 60) + ' 小时';
    return min + ' 分钟~' + (max / 60) + ' 小时';
  }
  /* TA 拆周边节奏的预览：门铃句照 taBell 的口径画一枚，再补一句这一档的间隔。 */
  function gapPreviewHTML() {
    var c = XZ.boxGapCfg();
    return pvCap('到点聊天里会多一行门铃') +
      pvSys('TA 从你的周边架拆走一枚「××」，从自己的余额付了 6 元') +
      '<div class="pv-off">按「' + XZ.esc(c.n) + '」这一档，TA 大约隔 ' + gapSay(c.min, c.max) +
      '来一次；架上有货才拆，没东西可拆就只换钟不落卡。</div>';
  }
  /* 表情包三档的预览：插入档画附件条、直发档画一枚我侧的表情包气泡、自动档一句话。 */
  function stkPreviewHTML(v) {
    if (v === 'insert') {
      return pvCap('输入栏上方会多一条附件条，可连点攒几张') +
        '<div class="pv-composer"><span class="pv-atch">已插 1 张 · 可连点</span>' +
        '<span class="pv-in">输入栏里的字…</span><span class="pv-send">发送</span></div>';
    }
    if (v === 'direct') {
      return pvCap('点一张，当场单独发出；输入栏里的字原样留着') +
        '<div class="pv-chat"><span class="pv-bub"><i class="pv-img"></i></span></div>';
    }
    return '<div class="pv-off">跟着情况走：输入栏有字＝插进附件条跟文字一起发；' +
      '输入栏空着＝点一张当场单独发出。</div>';
  }
  /* 问答「隔多久答」的预览：说法跟出题卷里那行 tip 同一口径，只报现值不编画面。 */
  function askPreviewHTML(v) {
    var p = (XZ.askPref && XZ.askPref()) || { mode: 'random', num: 5, unit: 's', min: 8, max: 20, rUnit: 's' };
    function unit(u) { return u === 'm' ? '分钟' : '秒'; }
    if (v === 'custom') {
      return '<div class="pv-off">出题发出去之后，TA 隔 ' + p.num + ' ' + unit(p.unit) +
        '答你；到点答案落进这本聊天，关掉页面也不丢（到点兑现制）。</div>';
    }
    return '<div class="pv-off">出题发出去之后，TA 在 ' + p.min + '~' + p.max + ' ' + unit(p.rUnit) +
      ' 里随抽一个时间答你；到点答案落进这本聊天，关掉页面也不丢（到点兑现制）。</div>';
  }
  /* 模式中心（2026-11-19 晚，用户口径）：凡「可以换个形式／节奏」的设置，
     全部收进「回复设置」顶上「模式」那枚页签——每件一枚 tag、各自一页：
     问题句标题＋纵向选项卡＋预览，‹ › 照问卷翻页。设置本体与判定点都不挪，
     这里只是又一副开关面（与页面齿轮同一份 settings）。 */
  var _MODE_PAGES = null;
  function modePages() {
    if (_MODE_PAGES) return _MODE_PAGES;
    _MODE_PAGES = [
      { id: 'urge', tag: '催我上架', q: '「催我上架」具体以什么形式出现？',
        opts: NOTICE_OPTS,
        get: function () { return noticeModeOf('urgeMode'); },
        set: function (v) { taS().urgeMode = v; if (v === 'off') taS().urgeAt = 0; XZ.touch(); },
        preview: function (m) { return XZ.noticePreviewHTML('urgeMode', m); } },
      { id: 'mailNotice', tag: '来信提醒', q: 'TA 寄来信或回你信时，用哪种方式提醒你？',
        opts: NOTICE_OPTS,
        get: function () { return noticeModeOf('letterMode'); },
        set: function (v) { taS().letterMode = v; XZ.touch(); },
        preview: function (m) { return XZ.noticePreviewHTML('letterMode', m); } },
      { id: 'boxGap', tag: 'TA 拆周边的节奏', q: 'TA 来拆你的周边，隔多久来一次？',
        opts: Object.keys(XZ.BOX_GAP_PRESETS).map(function (k) {
          var p = XZ.BOX_GAP_PRESETS[k];
          return { v: k, n: p.n, d: '隔 ' + gapSay(p.min, p.max) + '来一次；架上有货才拆' };
        }),
        get: function () { return XZ.boxGapCfg().k; },
        set: function (v) { XZ.boxSetGap(v); },
        preview: function () { return gapPreviewHTML(); } },
      { id: 'stkSend', tag: '表情包怎么发', q: '点表情包面板里的图，怎么发出去？',
        opts: [
          { v: 'auto', n: '自动', d: '输入栏有字就插进去随文字一起发；空着就当场单独发出（默认）' },
          { v: 'insert', n: '插入', d: '总是先放进输入栏上方的附件条，可连点攒几张，点「发送」跟文字一起走' },
          { v: 'direct', n: '直发', d: '总是当场单独发出；输入栏里的字原样留着' }
        ],
        get: function () { return XZ.stkSendMode ? XZ.stkSendMode() : 'auto'; },
        set: function (v) { if (XZ.stkSendModeSet) XZ.stkSendModeSet(v); },
        preview: function (m) { return stkPreviewHTML(m); } },
      { id: 'askDelay', tag: '问答隔多久答', q: '出题发出去之后，TA 隔多久答你？',
        opts: [
          { v: 'random', n: '随机', d: '在一个区间里随抽一个时间答——不用每次都掐一样的点' },
          { v: 'custom', n: '固定', d: '每次都隔固定的时长答你；区间两头和固定值在出题卷里调' }
        ],
        get: function () { return XZ.askPref ? XZ.askPref().mode : 'random'; },
        set: function (v) { if (XZ.askPrefMode) XZ.askPrefMode(v); },
        preview: function (m) { return askPreviewHTML(m); } }
    ];
    return _MODE_PAGES;
  }
  function noticeSegHTML(id, key) {
    var cur = noticeModeOf(key);
    return '<div class="seg notice-opts" id="' + id + '">' + NOTICE_OPTS.map(function (o) {
      return '<button type="button" data-v="' + o.v + '"' + (cur === o.v ? ' class="on"' : '') + '>' +
        o.n + '<i>' + o.d + '</i></button>';
    }).join('') + '</div>';
  }

  function taS() { return XZ.data.settings; }
  function taD(v, d) { return v == null ? d : v; }
  /* 存的都是 cfg() 规整后的整份（multiCard/asChat/mail/dailyMsg）：
     输入框里的数与判定时算的数必须同一份，否则面板写着 10、实际按 5 抽。 */
  function taSaveMc(patch) {
    var c = XZ.multiCfg();
    if (patch) Object.keys(patch).forEach(function (k) { c[k] = patch[k]; });
    XZ.data.settings.multiCard = { on: c.on, pct: c.pct, min: c.min, max: c.max, rand: c.rand, syms: c.syms };
    XZ.save();
  }
  function taSaveAs(patch) {
    var c = XZ.asCfg();
    if (patch) Object.keys(patch).forEach(function (k) { c[k] = patch[k]; });
    XZ.data.settings.asChat = c;
    XZ.save();
  }
  function taSaveMail(patch) {
    var c = XZ.mailCfg();
    if (patch) Object.keys(patch).forEach(function (k) { c[k] = patch[k]; });
    XZ.data.settings.mail = c;
    XZ.save();
  }
  function taSaveDm(patch) {
    var c = XZ.dailyCfg();
    if (patch) Object.keys(patch).forEach(function (k) { c[k] = patch[k]; });
    XZ.data.settings.dailyMsg = c;
    XZ.save();
  }

  /* 行为注册表。g＝组下标；swId＝行尾开关的输入框 id（旧 id 沿用，量具照钩）；
     perm＝权限 id（有就带 data-perm，走 permOn/permSet——跟旧权限中心同一把尺）；
     sum＝状态摘要（实时算）；sumId＝摘要挂旧 id（mcSum/mailSum/dmSum，旧量具读它）；
     body＝展开后的参数区；desc＝没有参数的行给一句短说明。 */
  var TA_ROWS = [
    /* ---- 回话的样子 ---- */
    { g: 0, id: 'pace', name: '回话节奏',
      sum: function () { var s = taS(); return '等 ' + s.replyMin + '~' + s.replyMax + ' 秒 · 最多 ' + s.bubbles + ' 条'; },
      body: function () {
        return '<div class="row"><span class="k">等待时长<small>一问一答之间的等待（秒）</small></span>' +
          '<div class="num"><input class="input" id="stMin" type="number" min="1" max="600" value="' + taS().replyMin + '">' +
          '<span>~</span><input class="input" id="stMax" type="number" min="1" max="600" value="' + taS().replyMax + '"></div></div>' +
          '<div class="row"><span class="k">一次最多几条</span>' +
          '<div class="num"><input class="input" id="stBub" type="number" min="1" max="5" value="' + taS().bubbles + '"></div></div>';
      } },
    { g: 0, id: 'cont', name: '点名字让 TA 接着说', swId: 'csName',
      swGet: function () { return taS().csTriggerName !== false; },
      /* ⚠ 必须 XZ.touch()（不是 save）：聊天页那枚昵称的可点态（cursor / title / .cs-on）
         全挂在 paintHero 上，靠 xz:data 重画。只落盘不派事件＝面板关掉了，
         聊天页名字还亮着手型、按下去没反应（2026-11-19 量具 [6] 逮到的）。 */
      swSet: function (v) { taS().csTriggerName = !!v; XZ.touch(); },
      sum: function () { var s = taS(); return (s.csTriggerName === false ? '关 · ' : '') + (s.csNormal ? '按正常回复时间' : '立即快速回一条'); },
      body: function () {
        return '<div class="row"><span class="k">按正常回复时间<small>关着＝点名字后立即快速回一条；打开后按等待时长与条数回</small></span>' +
          '<input type="checkbox" class="sw" id="csNormal"' + (taS().csNormal ? ' checked' : '') + '></div>';
      } },
    { g: 0, id: 'rn', name: '已读不回', swId: 'stRnOn', perm: 'rnOn',
      swGet: function () { return XZ.permOn('rnOn'); },
      swSet: function (v) { XZ.permSet('rnOn', v); },
      sum: function () { var s = taS(); return taD(s.rnProb, 20) + '%' + (s.rnTipOn !== false ? ' · 连续时换说明语' : ''); },
      body: function () {
        var s = taS();
        return '<div class="row"><span class="k">概率<small>每轮回话前掷一次；0＝从不</small></span>' +
          '<div class="num"><input class="input" id="stRnProb" type="number" min="0" max="100" value="' + taD(s.rnProb, 20) + '"><span>%</span></div></div>' +
          '<div class="row"><span class="k">连续时换说明语<small>连着第 2 次不回起，有概率换成一句小注（消息被阻挡 · 需要静心等待这类）</small></span>' +
          '<input type="checkbox" class="sw" id="stRnTipOn"' + (s.rnTipOn !== false ? ' checked' : '') + '></div>' +
          '<div class="row"><span class="k">换说明语概率<small>0＝一直写「对方已读不回」</small></span>' +
          '<div class="num"><input class="input" id="stRnTipProb" type="number" min="0" max="100" value="' + taD(s.rnTipProb, 35) + '"><span>%</span></div></div>';
      } },
    { g: 0, id: 'stray', name: '话没说出口', swId: 'stStrayOn', perm: 'strayOn',
      swGet: function () { return XZ.permOn('strayOn'); },
      swSet: function (v) { XZ.permSet('strayOn', v); },
      sum: function () { return taD(taS().strayProb, 5) + '%'; },
      body: function () {
        return '<div class="row"><span class="k">概率<small>先于已读不回掷；0＝从不</small></span>' +
          '<div class="num"><input class="input" id="stStrayProb" type="number" min="0" max="100" value="' + taD(taS().strayProb, 5) + '"><span>%</span></div></div>';
      } },
    { g: 0, id: 'mc', name: '多字卡拼句', swId: 'mcOn', perm: 'multiCard', sumId: 'mcSum',
      swGet: function () { return XZ.multiCfg().on; },
      swSet: function (v) { taSaveMc({ on: !!v }); },
      sum: function () { var c = XZ.multiCfg(); return (c.on ? '' : '关 · ') + c.pct + '% · ' + c.min + '~' + c.max + ' 张' + (c.rand ? ' · 随机标点' : ' · 固定空格'); },
      body: function () {
        var c = XZ.multiCfg();
        return '<div class="row"><span class="k">概率<small>TA 一条回话先掷这一枚；没掷中就还是一张卡</small></span>' +
          '<div class="num"><input class="input" id="mcPct" type="number" min="0" max="100" value="' + c.pct + '"><span>%</span></div></div>' +
          '<div class="row"><span class="k">最少张数</span>' +
          '<div class="num"><input class="input" id="mcMin" type="number" min="2" max="10" value="' + c.min + '"></div></div>' +
          '<div class="row"><span class="k">最多张数</span>' +
          '<div class="num"><input class="input" id="mcMax" type="number" min="2" max="10" value="' + c.max + '"></div></div>' +
          '<div class="row"><span class="k">拼接随机标点<small>开着每两张中间随机抽一枚符号；关着固定空格</small></span>' +
          '<input type="checkbox" class="sw" id="mcRand"' + (c.rand ? ' checked' : '') + '></div>' +
          '<div class="lk-row mc-sym"><span class="k">拼接符号<small id="mcSymTip"></small></span>' +
          '<div class="sym-pick" id="mcSyms">' +
          XZ.JOIN_SYMS.map(function (sym, i) {
            return '<button type="button" data-i="' + i + '"' +
              (c.syms.indexOf(sym) >= 0 ? ' class="on"' : '') + '>' + SYM_LABEL[i] + '</button>';
          }).join('') +
          '</div></div>';
      } },
    { g: 0, id: 'poke', name: '拍一拍代替回话', perm: 'poke',
      swGet: function () { return XZ.permOn('poke'); },
      swSet: function (v) { XZ.permSet('poke', v); },
      sum: function () { return taD(taS().pokeProb, 10) + '%'; },
      body: function () {
        return '<div class="row"><span class="k">概率<small>这一轮不写字、改成拍你一下的概率；0＝从不</small></span>' +
          '<div class="num"><input class="input" id="stPoke" type="number" min="0" max="100" value="' + taD(taS().pokeProb, 10) + '"><span>%</span></div></div>';
      } },
    { g: 0, id: 'media', name: '整条换成图或语音', perm: 'mediaWhole',
      swGet: function () { return XZ.permOn('mediaWhole'); },
      swSet: function (v) { XZ.permSet('mediaWhole', v); },
      sum: function () { var s = taS(); return '表情包 ' + taD(s.stickerProb, 10) + ' · 图 ' + taD(s.imageProb, 5) + ' · 语音 ' + taD(s.voiceProb, 5) + ' · emoji ' + taD(s.emojiProb, 8); },
      body: function () {
        var s = taS();
        return '<div class="row"><span class="k">表情包概率<small>整条换成表情包图（字卡库「表情包」类抽一张）；0＝从不</small></span>' +
          '<div class="num"><input class="input" id="stSticker" type="number" min="0" max="100" value="' + taD(s.stickerProb, 10) + '"><span>%</span></div></div>' +
          '<div class="row"><span class="k">图片概率<small>整条换成图片（「图片」类抽一张，大图）；0＝从不</small></span>' +
          '<div class="num"><input class="input" id="stImage" type="number" min="0" max="100" value="' + taD(s.imageProb, 5) + '"><span>%</span></div></div>' +
          '<div class="row"><span class="k">语音概率<small>整条换成语音条（「语音」类抽一条）；0＝从不</small></span>' +
          '<div class="num"><input class="input" id="stVoice" type="number" min="0" max="100" value="' + taD(s.voiceProb, 5) + '"><span>%</span></div></div>' +
          '<div class="row"><span class="k">emoji 概率<small>整条换成一张 emoji 卡；0＝从不</small></span>' +
          '<div class="num"><input class="input" id="stEmoji" type="number" min="0" max="100" value="' + taD(s.emojiProb, 8) + '"><span>%</span></div></div>' +
          '<div class="row"><span class="k">表情包／图片附带文字<small>文字气泡里顺带几张图，同一条气泡发送；先掷图片概率、没中再掷表情包概率，一条只带一种</small></span>' +
          '<input type="checkbox" class="sw" id="stTsOn"' + (s.tsOn == null || s.tsOn ? ' checked' : '') + '></div>' +
          '<div class="row"><span class="k">同一气泡带几张<small>附带图的最少～最多张数（1~10）；池子短就按池子给</small></span>' +
          '<div class="num"><input class="input" id="stTsMin" type="number" min="1" max="10" value="' + taD(s.tsMin, 1) + '"><span>~</span>' +
          '<input class="input" id="stTsMax" type="number" min="1" max="10" value="' + taD(s.tsMax, 3) + '"><span>张</span></div></div>';
      } },
    { g: 0, id: 'kao', name: '正文后附颜文字', perm: 'kaomoji',
      swGet: function () { return XZ.permOn('kaomoji'); },
      swSet: function (v) { XZ.permSet('kaomoji', v); },
      sum: function () { return taD(taS().kaomojiProb, 5) + '%'; },
      body: function () {
        return '<div class="row"><span class="k">概率<small>说完一句再附一张颜文字卡（不抢正文）；0＝从不</small></span>' +
          '<div class="num"><input class="input" id="stKao" type="number" min="0" max="100" value="' + taD(taS().kaomojiProb, 5) + '"><span>%</span></div></div>';
      } },
    { g: 0, id: 'quote', name: '引用你的话', perm: 'quote',
      swGet: function () { return XZ.permOn('quote'); },
      swSet: function (v) { XZ.permSet('quote', v); },
      sum: function () { return taD(taS().quoteProb, 30) + '%'; },
      body: function () {
        return '<div class="row"><span class="k">概率<small>回话带上你最近一条话的引用块；0＝从不</small></span>' +
          '<div class="num"><input class="input" id="stQuote" type="number" min="0" max="100" value="' + taD(taS().quoteProb, 30) + '"><span>%</span></div></div>';
      } },
    { g: 0, id: 'recall', name: '撤回又补发', perm: 'recall',
      swGet: function () { return XZ.permOn('recall'); },
      swSet: function (v) { XZ.permSet('recall', v); },
      sum: function () { var s = taS(); return taD(s.rcProb, 25) + '% · 补发 ' + taD(s.rcRefix, 35) + '%'; },
      body: function () {
        return '<div class="row"><span class="k">撤回概率<small>一批回话落地后，把最后一条原地撤回的概率；0＝从不</small></span>' +
          '<div class="num"><input class="input" id="stRc" type="number" min="0" max="100" value="' + taD(taS().rcProb, 25) + '"><span>%</span></div></div>' +
          '<div class="row"><span class="k">撤回后补发概率<small>撤了以后再补一句的概率；0＝撤了就不补</small></span>' +
          '<div class="num"><input class="input" id="stRcFix" type="number" min="0" max="100" value="' + taD(taS().rcRefix, 35) + '"><span>%</span></div></div>';
      } },
    { g: 0, id: 'fav', name: '自动收进表情架子', perm: 'stkFav',
      swGet: function () { return XZ.permOn('stkFav'); },
      swSet: function (v) { XZ.permSet('stkFav', v); },
      sum: function () { return taD(taS().stkLikePct, 6) + '%'; },
      body: function () {
        return '<div class="row"><span class="k">收进【喜欢】<small>TA 发出、或你从面板发出表情包 / 颜文字 / emoji 时记进「喜欢」的概率；0＝从不。【想收到】在面板里点一下让 TA 抽，不走概率</small></span>' +
          '<div class="num"><input class="input" id="stFavLike" type="number" min="0" max="100" value="' + taD(taS().stkLikePct, 6) + '"><span>%</span></div></div>';
      } },

    /* 主动开口＝聊天里的主动行为，归「聊天」组（2026-11-20 按聊天／信箱分类）。 */
    { g: 0, id: 'as', name: '主动开口', swId: 'stAsOn', perm: 'asChat',
      swGet: function () { return XZ.asCfg().on; },
      swSet: function (v) { taSaveAs({ on: !!v }); },
      sum: function () { var c = XZ.asCfg(); return (c.on ? '' : '关 · ') + c.pct + '% · 隔 ' + c.minMin + '~' + c.maxMin + ' 分 · ' + c.minN + '~' + c.maxN + ' 条'; },
      body: function () {
        var c = XZ.asCfg();
        return '<div class="row"><span class="k">概率<small>每次钟响掷一次；0＝从不</small></span>' +
          '<div class="num"><input class="input" id="stAsPct" type="number" min="0" max="100" value="' + c.pct + '"><span>%</span></div></div>' +
          '<div class="row"><span class="k">隔多久开口一次<small>两次钟之间的随机区间（分钟）；钟响不等于一定说</small></span>' +
          '<div class="num"><input class="input" id="stAsMin" type="number" min="1" max="1440" value="' + c.minMin + '">' +
          '<span>~</span><input class="input" id="stAsMax" type="number" min="1" max="1440" value="' + c.maxMin + '"><span>分</span></div></div>' +
          '<div class="row"><span class="k">一次说几条<small>开口那一次说的条数区间</small></span>' +
          '<div class="num"><input class="input" id="stAsNMin" type="number" min="1" max="5" value="' + c.minN + '">' +
          '<span>~</span><input class="input" id="stAsNMax" type="number" min="1" max="5" value="' + c.maxN + '"><span>条</span></div></div>';
      } },
    { g: 0, id: 'rpAuto', name: 'TA 自动发红包', perm: 'rpAuto',
      swGet: function () { return XZ.permOn('rpAuto'); },
      swSet: function (v) { XZ.permSet('rpAuto', v); },
      sum: function () { var a = XZ.rpAutoCfg(); return (XZ.permOn('rpAuto') ? '' : '关 · ') + taD(a.pct, 4) + '% · 一天最多 ' + (a.daily || '不限') + ' 枚'; },
      body: function () {
        var a = XZ.rpAutoCfg();
        return '<div class="row"><span class="k">概率<small>回完一批话掷一次；0＝从不</small></span>' +
          '<div class="num"><input class="input" id="stRpPct" type="number" min="0" max="100" value="' + taD(a.pct, 4) + '"><span>%</span></div></div>' +
          '<div class="row"><span class="k">一天最多几枚<small>发够就收手；0＝不限。钱从 TA 的余额里扣，不够也照发</small></span>' +
          '<div class="num"><input class="input" id="stRpDaily" type="number" min="0" max="99" value="' + taD(a.daily, 5) + '"><span>枚</span></div></div>';
      } },
    /* ---- 信箱（2026-11-20 按聊天／信箱分类）----
       写信行的参数照言字卡《信箱设置》分四节摆：信件内容 / TA 主动写信 / TA 回你的信 / 信里夹的图。 */
    { g: 1, id: 'mailNotice', name: '来信提醒',
      sum: function () { return '提醒' + noticeLabel('letterMode'); },
      body: function () {
        return '<p class="hint">TA 寄来信或回你信时，用哪种方式告诉你；与写信页右上齿轮、顶上「模式」页签是同一份设置。</p>' +
          noticeSegHTML('taMailNotice', 'letterMode') +
          '<div class="pv-slot" id="taMailNoticePv">' + XZ.noticePreviewHTML('letterMode', noticeModeOf('letterMode')) + '</div>';
      } },
    { g: 1, id: 'mail', name: '写信', swId: 'stMailOn', perm: 'mailWrite', sumId: 'mailSum',
      swGet: function () { return XZ.mailCfg().on; },
      swSet: function (v) { taSaveMail({ on: !!v }); },
      body: function () {
        var c = XZ.mailCfg();
        return '<p class="hint">来信提醒的形式在上一行「来信提醒」里选（同一份设置）。</p>' +
          '<div class="ta-sub">信件内容</div>' +
          '<div class="row"><span class="k">一封信几张卡<small>一张＝一句；一封信是一整页话，不是一两句（出厂 10~25，最多 999）</small></span>' +
          '<div class="num"><input class="input" id="stMailCardMin" type="number" min="1" max="999" value="' + c.minCards + '">' +
          '<span>~</span><input class="input" id="stMailCardMax" type="number" min="1" max="999" value="' + c.maxCards + '"><span>张</span></div></div>' +
          '<div class="row"><span class="k">信内拼接随机标点<small>关着＝卡与卡固定空格相连</small></span>' +
          '<input type="checkbox" class="sw" id="stMailPunct"' + (c.punct ? ' checked' : '') + '></div>' +
          '<div class="row"><span class="k">信里也用颜文字<small>关掉＝组信只取主字卡</small></span>' +
          '<input type="checkbox" class="sw" id="stMailKao"' + (c.useKaomoji ? ' checked' : '') + '></div>' +
          '<div class="row"><span class="k">信里也用 emoji<small>同上，另一类小表情</small></span>' +
          '<input type="checkbox" class="sw" id="stMailEmoji"' + (c.useEmoji ? ' checked' : '') + '></div>' +
          '<div class="ta-sub">TA 主动写信</div>' +
          '<div class="row"><span class="k">每天最多几封<small>只数他自己写的；回信不算。0＝不写</small></span>' +
          '<div class="num"><input class="input" id="stMailDaily" type="number" min="0" max="20" value="' + c.daily + '"><span>封</span></div></div>' +
          '<div class="row"><span class="k">到点掷概率<small>每次钟响掷一次；没中就等下一次钟</small></span>' +
          '<div class="num"><input class="input" id="stMailPct" type="number" min="0" max="100" value="' + c.pct + '"><span>%</span></div></div>' +
          '<div class="row"><span class="k">隔多久排一次钟<small>两次钟之间的随机区间（分钟）</small></span>' +
          '<div class="num"><input class="input" id="stMailGapMin" type="number" min="1" max="1440" value="' + c.minMin + '">' +
          '<span>~</span><input class="input" id="stMailGapMax" type="number" min="1" max="1440" value="' + c.maxMin + '"><span>分</span></div></div>' +
          '<div class="ta-sub">TA 回你的信</div>' +
          '<div class="row"><span class="k">我寄出后回信概率<small>100＝每封都回；0＝从不</small></span>' +
          '<div class="num"><input class="input" id="stMailReplyPct" type="number" min="0" max="100" value="' + c.replyPct + '"><span>%</span></div></div>' +
          '<div class="row"><span class="k">回信等多久<small>寄出到回信之间的随机区间（秒）</small></span>' +
          '<div class="num"><input class="input" id="stMailReplyMin" type="number" min="1" max="3600" value="' + c.replyMin + '">' +
          '<span>~</span><input class="input" id="stMailReplyMax" type="number" min="1" max="3600" value="' + c.replyMax + '"><span>秒</span></div></div>' +
          '<div class="row"><span class="k">回信引用来信<small>回信有概率把你信里的话抬进正文（0＝从不）</small></span>' +
          '<div class="num"><input class="input" id="stMailQuote" type="number" min="0" max="100" value="' + taD(taS().quoteLetterPct, 25) + '"><span>%</span></div></div>' +
          '<div class="row"><span class="k">回信提及聊天<small>回信有概率提你在聊天里说过的话（0＝从不）</small></span>' +
          '<div class="num"><input class="input" id="stMention" type="number" min="0" max="100" value="' + taD(taS().mentionChatPct, 30) + '"><span>%</span></div></div>' +
          '<div class="ta-sub">信里夹的图</div>' +
          '<div class="row"><span class="k">信里夹表情包<small>字卡库「表情包」那一类真图</small></span>' +
          '<input type="checkbox" class="sw" id="stMailImgStk"' + (c.attachSticker ? ' checked' : '') + '></div>' +
          '<div class="row"><span class="k">信里夹图片<small>字卡库「图片」那一类真图</small></span>' +
          '<input type="checkbox" class="sw" id="stMailImgPic"' + (c.attachImage ? ' checked' : '') + '></div>' +
          '<div class="row"><span class="k">一封信夹几张图<small>下限 0＝有时不夹；上下都 0＝一封不夹</small></span>' +
          '<div class="num"><input class="input" id="stMailImgMin" type="number" min="0" max="9" value="' + c.minImages + '">' +
          '<span>~</span><input class="input" id="stMailImgMax" type="number" min="0" max="9" value="' + c.maxImages + '"><span>张</span></div></div>' +
          '<p class="hint" id="mailStat"></p>' +
          '<div class="row"><span class="k">现在就试一封<small>不走概率与每日额度，直接落一封看样子（机制不变）</small></span>' +
          '<button class="pbtn ghost" id="stMailTest" type="button">试一封</button></div>';
      } },
    { g: 1, id: 'push', name: '当面摊开信', swId: 'stMailPush', perm: 'mailPush',
      swGet: function () { return XZ.mailCfg().pushOn; },
      swSet: function (v) { XZ.permSet('mailPush', v); },
      sum: function () { return XZ.mailCfg().pushPct + '%'; },
      body: function () {
        return '<div class="row"><span class="k">摊开概率<small>进到这一位的聊天页时掷一次；掷中就当场摊开最新那封未读信。0＝从不当面摊开（信还是照常落到信箱）</small></span>' +
          '<div class="num"><input class="input" id="stMailPushPct" type="number" min="0" max="100" value="' + XZ.mailCfg().pushPct + '"><span>%</span></div></div>';
      } },
    { g: 1, id: 'dm', name: '回每日留言', swId: 'stDmOn', perm: 'dailyReply', sumId: 'dmSum',
      swGet: function () { return XZ.permOn('dailyReply'); },
      swSet: function (v) { XZ.permSet('dailyReply', v); },
      body: function () {
        var c = XZ.dailyCfg();
        return '<div class="row"><span class="k">回复概率<small>每次留言掷一次；没掷中这条就不回（一天一回，不补掷）。0＝从不</small></span>' +
          '<div class="num"><input class="input" id="stDmPct" type="number" min="0" max="100" value="' + c.pct + '"><span>%</span></div></div>' +
          '<div class="row"><span class="k">回等多久<small>掷中后到回话之间的随机区间（秒）</small></span>' +
          '<div class="num"><input class="input" id="stDmMin" type="number" min="1" max="3600" value="' + c.minSec + '">' +
          '<span>~</span><input class="input" id="stDmMax" type="number" min="1" max="3600" value="' + c.maxSec + '"><span>秒</span></div></div>';
      } },
    /* ---- TA 主动做的事（聊天与信箱之外的主动行为）---- */
    { g: 2, id: 'deco', name: 'TA 自己换装扮', perm: 'deco',
      swGet: function () { return XZ.permOn('deco'); },
      swSet: function (v) { XZ.permSet('deco', v); },
      sum: function () { var c = XZ.decoCfg(); return (c.on ? '' : '关 · ') + c.pct + '% · 隔 ' + gapSay(c.minMin, c.maxMin); },
      body: function () {
        var c = XZ.decoCfg();
        return '<div class="row"><span class="k">概率<small>每次钟响掷一次；0＝从不</small></span>' +
          '<div class="num"><input class="input" id="taDecoPct" type="number" min="0" max="100" value="' + c.pct + '"><span>%</span></div></div>' +
          '<div class="row"><span class="k">隔多久换一次<small>两次钟之间的随机区间（分钟）；池子少于两样的项自己跳过</small></span>' +
          '<div class="num"><input class="input" id="taDecoMin" type="number" min="1" max="1440" value="' + c.minMin + '">' +
          '<span>~</span><input class="input" id="taDecoMax" type="number" min="1" max="1440" value="' + c.maxMin + '"><span>分</span></div></div>' +
          '<p class="hint">换哪几样、各从哪个池子换，去抽屉「装扮权限」那页管。</p>';
      } },
    { g: 2, id: 'dlAuto', name: '日程自动更新', perm: 'dlAuto',
      swGet: function () { return XZ.permOn('dlAuto'); },
      swSet: function (v) { XZ.permSet('dlAuto', v); },
      sum: function () { return (XZ.permOn('dlAuto') ? '' : '关 · ') + '隔 2~6 小时换一条 · ' + (XZ.DL_PUSH_PCT || 40) + '% 播到聊天'; } },
    { g: 2, id: 'glyph', name: 'TA 抽到字符', perm: 'glyph',
      swGet: function () { return XZ.permOn('glyph'); },
      swSet: function (v) { XZ.permSet('glyph', v); },
      sum: function () {
        var g = XZ.glyphRoot && XZ.glyphRoot(XZ.contactId());
        if (!g) return '';
        return (XZ.permOn('glyph') ? '' : '关 · ') + '今天还能抽 ' + (g.taLeft == null ? XZ.GLYPH_TA_DAILY : g.taLeft) + ' 枚 · 隔 2~5 小时';
      } },
    { g: 2, id: 'box', name: 'TA 来抽你的周边', perm: 'box',
      swGet: function () { return XZ.permOn('box'); },
      swSet: function (v) { XZ.permSet('box', v); },
      sum: function () {
        var c = XZ.boxGapCfg();
        return c.n + ' · 隔 ' + c.min + '~' + c.max + ' 分钟来一次 · 提醒' + noticeLabel('urgeMode');
      },
      body: function () {
        var c = XZ.boxGapCfg();
        return '<p class="hint">来的节奏在这里换；拆到货后那句「催你上架」以什么形式出现，照下面选（与抽周边页右上齿轮、顶上「模式」页签同一份设置）。</p>' +
          '<div class="row stack"><span class="k">来的节奏<small>换档当场把排得太远的那次钟收进新范围</small></span>' +
          '<div class="seg" id="stBoxGap">' +
          ['fast', 'norm', 'slow'].map(function (k) {
            var p = XZ.BOX_GAP_PRESETS[k];
            return '<button type="button" data-v="' + k + '"' + (c.k === k ? ' class="on"' : '') + '>' +
              p.n + '<i>' + p.min + '~' + p.max + ' 分</i></button>';
          }).join('') + '</div></div>' +
          '<div class="row"><span class="k">催我上架的出现形式<small>拆完之后怎么提醒你来补货</small></span></div>' +
          noticeSegHTML('taBoxNotice', 'urgeMode') +
          '<div class="pv-slot" id="taBoxNoticePv">' + XZ.noticePreviewHTML('urgeMode', noticeModeOf('urgeMode')) + '</div>';
      } },
    { g: 2, id: 'player', name: '一起听里 TA 搭话', perm: 'player',
      swGet: function () { return XZ.permOn('player'); },
      swSet: function (v) { XZ.permSet('player', v); },
      sum: function () {
        var c = XZ.plCfg();
        return (XZ.permOn('player') ? '' : '关 · ') + '邀请 ' + c.reqProb + '% · 摘词 ' + c.lyricProb + '% · 搭话 ' + c.taSayProb + '%';
      } },

    /* ---- 界面与其他 ----
       「出现形式」不再单独立节（2026-11-19 晚用户口径）：凡「以什么形式/节奏出现」
       可选的，全部收进顶上「模式」那枚页签（modePages 注册表），每件一枚 tag 一页带预览。 */
    /* ---- 界面与其他 ----
       「出现形式」不再单独立节（2026-11-19 晚用户口径）：凡「以什么形式/节奏出现」
       可选的，收进顶上「模式」那枚页签（modePages 注册表）；
       2026-11-20 起写信行与周边行里也各摆着本行的提醒四选（同一份设置，两处入口）。 */
    { g: 3, id: 'lean', name: '精简入口（只留聊天）', perm: 'lean', desc: '收起扩展按钮，只留聊天',
      swGet: function () { return XZ.permOn('lean'); },
      swSet: function (v) { XZ.permSet('lean', v); } },
    { g: 3, id: 'msgdel', name: '长按删除消息', swId: 'stMsgDel',
      swGet: function () { return !!taS().msgDelete; },
      swSet: function (v) { taS().msgDelete = !!v; XZ.save(); },
      desc: '打开后，长按一条消息会多出「删除」' },
    /* MiniMax 朗读音色（2026-11-20 夜）：按人一份的 voice_id。Key/模型那半在齿轮里。 */
    { g: 3, id: 'mmvoice', name: '朗读音色',
      sum: function () { return XZ.MiniMax ? 'MiniMax · ' + XZ.MiniMax.voiceLabel(XZ.contactId()) : 'MiniMax 语音未加载'; },
      body: function () { return XZ.MiniMax ? XZ.MiniMax.voiceRowHTML() : '<p class="hint">MiniMax 语音模块未加载。</p>'; } },
    { g: 3, id: 'clear', name: '清空这一本的聊天', desc: '收不回来', clear: true }
  ];

  XZ.openTaPanel = function () {
    function taRowHTML(r) {
      var sum = '';
      if (r.sumId) sum = '<small class="ta-sum" id="' + r.sumId + '"></small>';
      else if (r.sum) sum = '<small class="ta-sum"></small>';
      else if (r.desc) sum = '<small class="ta-sum">' + XZ.esc(r.desc) + '</small>';
      var sw = '';
      if (r.swId || r.perm) {
        sw = '<input type="checkbox" class="sw ta-sw" id="' + (r.swId || 'taSw-' + r.id) + '" data-ta="' + r.id + '"' +
          (r.perm ? ' data-perm="' + r.perm + '"' : '') + (r.swGet() ? ' checked' : '') + '>';
      }
      var clearBtn = r.clear ? '<button class="pbtn ghost" id="stClearChat" type="button">清空</button>' : '';
      var go = r.body ? '<span class="ta-go">›</span>' : '';
      return '<div class="ta-row' + (r.body ? ' ta-has' : '') + (r.clear ? ' ta-clear' : '') + '" data-ta="' + r.id + '">' +
        '<div class="ta-k"><b>' + XZ.esc(r.name) + '</b>' + sum + '</div>' + go + sw + clearBtn +
        (r.body ? '<div class="ta-body" hidden>' + r.body() + '</div>' : '') +
        '</div>';
    }
    XZ.sheet('回复设置',
      '<div class="pc-lead">管的是 TA 会自己做什么、回话带什么花样，按「聊天／信箱」分了组。关掉任何一项，<b>都不影响你发消息、TA 正常回你</b>；' +
      '点行展开概率、等待这些细调，换形式、换节奏的去顶上「模式」那枚页签。</div>' +
      /* 两枚页签（2026-11-19 晚，用户口径）：「行为」＝原来的手风琴清单；
         「模式」＝独立一页，把全部可换形式/节奏的设置收拢，每件一枚 tag、各自一页带预览。 */
      '<div class="pc-tabs" id="pcTabs">' +
        '<button type="button" data-ptab="acts" class="on">行为</button>' +
        '<button type="button" data-ptab="modes">模式</button>' +
      '</div>' +
      '<div class="pc-view" data-pv="acts">' +
        '<div class="pc-sum" id="pcSum"></div>' +
        '<div class="pc-presets">' + PERM_PRESETS.map(function (p) {
          return '<button type="button" class="pc-preset" data-preset="' + p.k + '">' +
            '<b>' + p.n + '</b><small>' + XZ.esc(p.sub) + '</small></button>';
        }).join('') + '</div>' +
        TA_GROUPS.map(function (g, gi) {
          return '<section class="pc-grp"><div class="pc-gt">' + XZ.esc(g.n) + '</div>' +
            TA_ROWS.filter(function (r) { return r.g === gi; }).map(taRowHTML).join('') +
            '</section>';
        }).join('') +
        '<p class="pc-foot">关掉随时能回来，字卡和记录一条不丢；调过的数值不会因为关开关被重置。</p>' +
      '</div>' +
      '<div class="pc-view" data-pv="modes" hidden>' +
        '<div class="mc-tags" id="mcTags"></div>' +
        '<div id="mcBody"></div>' +
      '</div>',
      function (bd) {
        var rowMap = {};
        TA_ROWS.forEach(function (r) { rowMap[r.id] = r; });
        /* ---- 模式页签（2026-11-19 晚）：行为｜模式两枚页签切换两块视图。
           模式视图按 modePages() 注册表现画：tag 行 ＋ 当前页
           （问题句标题＋纵向选项卡＋预览＋‹ › 翻页，照言字卡那副问卷）。
           选项点了当场 set——与页面齿轮同一份 settings；行为页的行摘要走 paint() 跟着变。 */
        var modeIdx = 0;
        function paintModes() {
          var pages = modePages();
          var tags = bd.querySelector('#mcTags');
          if (!tags || !tags.isConnected) return;
          tags.innerHTML = pages.map(function (p, i) {
            return '<button type="button" data-mc="' + i + '"' + (i === modeIdx ? ' class="on"' : '') + '>' +
              XZ.esc(p.tag) + '</button>';
          }).join('');
          var p = pages[modeIdx];
          var cur = p.get();
          bd.querySelector('#mcBody').innerHTML =
            '<div class="mc-q"><b>' + XZ.esc(p.q) + '</b><span class="mc-pg">' +
              '<button type="button" data-mc-prev aria-label="上一件">‹</button>' +
              (modeIdx + 1) + ' / ' + pages.length +
              '<button type="button" data-mc-next aria-label="下一件">›</button></span></div>' +
            '<div class="mc-opts">' + p.opts.map(function (o) {
              return '<button type="button" class="mc-opt' + (cur === o.v ? ' on' : '') + '" data-v="' + XZ.esc(o.v) + '">' +
                '<b>' + XZ.esc(o.n) + '</b><small>' + XZ.esc(o.d) + '</small></button>';
            }).join('') + '</div>' +
            '<div class="pv-slot">' + p.preview(cur) + '</div>';
          tags.querySelectorAll('[data-mc]').forEach(function (b) {
            b.addEventListener('click', function () {
              modeIdx = +b.getAttribute('data-mc');
              paintModes();
            });
          });
          var body = bd.querySelector('#mcBody');
          body.querySelector('[data-mc-prev]').addEventListener('click', function () {
            modeIdx = (modeIdx - 1 + pages.length) % pages.length;
            paintModes();
          });
          body.querySelector('[data-mc-next]').addEventListener('click', function () {
            modeIdx = (modeIdx + 1) % pages.length;
            paintModes();
          });
          body.querySelectorAll('.mc-opt').forEach(function (b) {
            b.addEventListener('click', function () {
              p.set(b.dataset.v);
              paintModes();
              paint();
              var hit = p.opts.filter(function (o) { return o.v === b.dataset.v; })[0];
              XZ.toast('「' + p.tag + '」已设为：' + (hit ? hit.n : ''));
            });
          });
        }
        bd.querySelector('#pcTabs').addEventListener('click', function (e) {
          var b = e.target.closest ? e.target.closest('button[data-ptab]') : null;
          if (!b) return;
          bd.querySelectorAll('#pcTabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
          bd.querySelectorAll('.pc-view').forEach(function (v) {
            v.hidden = v.getAttribute('data-pv') !== b.dataset.ptab;
          });
          if (b.dataset.ptab === 'modes') paintModes();
          else paint(); /* 切回行为页：模式页签里改过的设置（提醒形式/节奏）把行里的 seg 跟着对齐 */
        });
        /* 手风琴：点行名展开参数区，同时只开一个；再点一下收起。开关不进参数区。 */
        bd.querySelectorAll('.ta-row.ta-has .ta-k').forEach(function (k) {
          k.addEventListener('click', function () {
            var row = k.parentNode;
            var body = row.querySelector('.ta-body');
            if (!body) return;
            var wasOpen = !body.hidden;
            bd.querySelectorAll('.ta-body').forEach(function (b) { b.hidden = true; });
            bd.querySelectorAll('.ta-row.open').forEach(function (x) { x.classList.remove('open'); });
            if (!wasOpen) { body.hidden = false; row.classList.add('open'); }
          });
        });
        /* MiniMax 朗读音色（2026-11-20 夜）：音色按人存 data.minimax.voiceByCid；
           输入框的 change 绑在模块里，与面板里的那一枚同一份账。 */
        if (XZ.MiniMax && XZ.MiniMax.wireVoiceRow) XZ.MiniMax.wireVoiceRow(bd);
        /* 行尾开关：即点即存（permSet / taSave* / 直写），摘要与关态当场重画。 */
        bd.querySelectorAll('input.ta-sw').forEach(function (inp) {
          inp.addEventListener('change', function () {
            var r = rowMap[inp.getAttribute('data-ta')];
            if (!r || !r.swSet) return;
            r.swSet(inp.checked);
            paint();
          });
        });
        bd.querySelectorAll('.pc-preset').forEach(function (b) {
          b.addEventListener('click', function () {
            var k = b.dataset.preset;
            XZ.permSetMany(permPreset(k));
            /* 三枚预设都管不到「点名字让 TA 接着说」——它没有 perm id（不占 PERMS 那位），
               但三枚预设的语义都含着它：只要聊天／聊天＋信都是聊天玩法，恢复出厂更是
               「全部按出厂打开」。不补这一行，关掉它再点恢复出厂，名字还是不可点
               （2026-11-19 用户报的「点了没反应」里就有一条是这个形状）。 */
            if (taS().csTriggerName === false) { taS().csTriggerName = true; XZ.touch(); }
            if (k === 'all' && taS().csNormal) { taS().csNormal = false; XZ.touch(); }
            paint();
            XZ.toast('已切到「' + b.querySelector('b').textContent + '」');
          });
        });
        bd.querySelector('#stClearChat').addEventListener('click', function () {
          XZ.closeSheet();
          XZ.confirm({
            title: '清空聊天',
            body: '这一本的聊天记录都会没，收不回来。',
            okText: '清空', danger: true
          }).then(function (yes) {
            if (!yes) return;
            XZ.chat().msgs = [];
            XZ.touch();
          });
        });
        /* 回话节奏：等待 1~600、条数 1~5、回信提及 0~100。 */
        ['stMin', 'stMax', 'stBub', 'stMention'].forEach(function (id) {
          bd.querySelector('#' + id).addEventListener('change', function () {
            var hi = id === 'stBub' ? 5 : id === 'stMention' ? 100 : 600;
            var lo = id === 'stMention' ? 0 : 1;
            var v = Math.max(lo, Math.min(hi, +this.value || 0));
            this.value = v;
            if (id === 'stMin') taS().replyMin = v;
            if (id === 'stMax') taS().replyMax = Math.max(v, +bd.querySelector('#stMin').value || 1);
            if (id === 'stBub') taS().bubbles = v;
            if (id === 'stMention') taS().mentionChatPct = v;
            XZ.save();
            paint();
          });
        });
        /* 已读不回 / 话没说出口的开关是行尾那枚（stRnOn / stStrayOn，走 permSet）；
           这里只接参数与「换说明语」这枚正文开关。 */
        var CHAT_PCT = {
          stSticker: 'stickerProb', stImage: 'imageProb', stVoice: 'voiceProb',
          stEmoji: 'emojiProb', stKao: 'kaomojiProb',
          stFavLike: 'stkLikePct',
          stQuote: 'quoteProb', stRc: 'rcProb', stRcFix: 'rcRefix',
          stRnProb: 'rnProb', stRnTipProb: 'rnTipProb', stStrayProb: 'strayProb'
        };
        Object.keys(CHAT_PCT).forEach(function (id) {
          var el = bd.querySelector('#' + id);
          if (!el) return;
          el.addEventListener('change', function () {
            var v = Math.max(0, Math.min(100, Math.round(+this.value || 0)));
            this.value = v;
            taS()[CHAT_PCT[id]] = v;
            XZ.save();
            paint();
          });
        });
        var CHAT_SW = { stRnTipOn: 'rnTipOn', stTsOn: 'tsOn' };
        Object.keys(CHAT_SW).forEach(function (id) {
          var el = bd.querySelector('#' + id);
          if (!el) return;
          el.addEventListener('change', function () {
            taS()[CHAT_SW[id]] = this.checked;
            XZ.save();
          });
        });
        var TS_RANGE = { stTsMin: 'tsMin', stTsMax: 'tsMax' };
        Object.keys(TS_RANGE).forEach(function (id) {
          var el = bd.querySelector('#' + id);
          if (!el) return;
          el.addEventListener('change', function () {
            var v = Math.max(1, Math.min(10, Math.round(+this.value || 1)));
            this.value = v;
            taS()[TS_RANGE[id]] = v;
            XZ.save();
          });
        });
        /* 让对方继续说的第二枚：开关本体是行尾 csName，这里只接 csNormal。 */
        bd.querySelector('#csNormal').addEventListener('change', function () {
          taS().csNormal = this.checked;
          XZ.save();
          paint();
        });
        /* TA 来抽周边的节奏三档（2026-11-19）：换档即存，boxSetGap 顺带收钟。 */
        var gapSeg = bd.querySelector('#stBoxGap');
        if (gapSeg) gapSeg.addEventListener('click', function (e) {
          var b = e.target.closest ? e.target.closest('button') : null;
          if (!b || !b.dataset.v) return;
          var c = XZ.boxSetGap(b.dataset.v);
          gapSeg.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
          paint();
          XZ.toast('TA 下次来得「' + c.n + '」些：隔 ' + c.min + '~' + c.max + ' 分钟。');
        });
        /* 提醒形式四选：写的就是页面齿轮同一份 settings（urgeMode / letterMode），
           这里改完，抽周边页与写信页下次重画就跟着变；行里的预览当场跟着换。 */
        [['taBoxNotice', 'urgeMode'], ['taMailNotice', 'letterMode']].forEach(function (p) {
          var seg = bd.querySelector('#' + p[0]);
          if (!seg) return;
          seg.addEventListener('click', function (e) {
            var b = e.target.closest ? e.target.closest('button') : null;
            if (!b || !b.dataset.v) return;
            taS()[p[1]] = b.dataset.v;
            /* 与抽周边页齿轮同一口径：关掉时把待亮的提示一起作废，
               免得哪天再开回页内档，先弹一条上次剩下的旧提醒。 */
            if (p[1] === 'urgeMode' && b.dataset.v === 'off') taS().urgeAt = 0;
            XZ.touch();
            seg.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
            var pv = bd.querySelector('#' + p[0] + 'Pv');
            if (pv) pv.innerHTML = XZ.noticePreviewHTML(p[1], b.dataset.v);
            paint();
            var hit = NOTICE_OPTS.filter(function (o) { return o.v === b.dataset.v; })[0];
            XZ.toast('提醒形式已设为：' + (hit ? hit.n : ''));
          });
        });
        /* 主动开口参数（开关本体是行尾 stAsOn，走 taSaveAs）。 */
        bd.querySelector('#stAsPct').addEventListener('change', function () {
          var v = Math.max(0, Math.min(100, Math.round(+this.value || 0)));
          this.value = v;
          taSaveAs({ pct: v });
          paint();
        });
        var AS_RANGE = { stAsMin: ['minMin', 1, 1440], stAsMax: ['maxMin', 1, 1440], stAsNMin: ['minN', 1, 5], stAsNMax: ['maxN', 1, 5] };
        Object.keys(AS_RANGE).forEach(function (id) {
          bd.querySelector('#' + id).addEventListener('change', function () {
            var r = AS_RANGE[id];
            var v = Math.max(r[1], Math.min(r[2], Math.round(+this.value || r[1])));
            this.value = v;
            var p = {};
            p[r[0]] = v;
            taSaveAs(p);
            paint();
          });
        });
        /* TA 自动发红包的参数（开关本体是行尾那枚 rpAuto，走 permSet）。数值与聊天页
           红包面板「红包 · 设置」背面同一份 settings.rpAuto——rpAutoCfg 返回的就是
           原对象，改完 save 即落盘；daily 0＝不限（rpAutoTry 的口径，别写成「不发」）。 */
        var RP_NUM = { stRpPct: { k: 'pct', lo: 0, hi: 100 }, stRpDaily: { k: 'daily', lo: 0, hi: 99 } };
        Object.keys(RP_NUM).forEach(function (id) {
          var el = bd.querySelector('#' + id);
          if (!el) return;
          el.addEventListener('change', function () {
            var o = RP_NUM[id];
            var v = Math.max(o.lo, Math.min(o.hi, Math.round(+this.value || 0)));
            this.value = v;
            XZ.rpAutoCfg()[o.k] = v;
            XZ.save();
            paint();
          });
        });
        /* TA 换装扮的参数（开关本体是行尾那枚 deco，走 permSet）。与「装扮权限」面板
           同一份 settings.deco——decoCfg() 每次把规整结果写回 settings.deco，
           改返回对象再 save 即落盘。 */
        var DECO_NUM = {
          taDecoPct: { k: 'pct', lo: 0, hi: 100 },
          taDecoMin: { k: 'minMin', lo: 1, hi: 1440, pair: 'taDecoMax', pk: 'maxMin', isMin: true },
          taDecoMax: { k: 'maxMin', lo: 1, hi: 1440, pair: 'taDecoMin', pk: 'minMin' }
        };
        Object.keys(DECO_NUM).forEach(function (id) {
          var el = bd.querySelector('#' + id);
          if (!el) return;
          el.addEventListener('change', function () {
            var o = DECO_NUM[id];
            var v = Math.max(o.lo, Math.min(o.hi, Math.round(+this.value || 0)));
            this.value = v;
            var c = XZ.decoCfg();
            c[o.k] = v;
            if (o.pair) {
              var other = bd.querySelector('#' + o.pair);
              var ov = other ? Math.max(o.lo, Math.min(o.hi, Math.round(+other.value || 0))) : 0;
              if ((o.isMin && v > ov) || (!o.isMin && v < ov)) {
                c[o.pk] = v;
                if (other) other.value = v;
              }
            }
            XZ.save();
            paint();
          });
        });
        /* ---- 写信 ----
           开关本体是行尾 stMailOn（permSet mailWrite，写回 settings.mail.on）；
           这里接全部参数，存的是 XZ.mailCfg() 规整后的整份。 */
        var paintMail = function () {
          var c = XZ.mailCfg();
          var sum = bd.querySelector('#mailSum');
          if (sum) sum.textContent = (c.on ? '' : '关 · ') + '每天 ' + c.daily + ' 封 · 掷 ' + c.pct + '%' +
            ' · 一封 ' + c.minCards + '~' + c.maxCards + ' 张' +
            (c.pushOn ? ' · 摊信 ' + c.pushPct + '%' : '') + ' · 回信 ' + c.replyPct + '%' +
            ' · 提醒' + noticeLabel('letterMode');
          var st = bd.querySelector('#mailStat');
          if (!st) return;
          var today = XZ.mailTodayCount();
          var bits = [XZ.contactName() + ' 今天已收 ' + today + ' 封'];
          if (!c.on) bits.push('主动写信关着，只回你的信');
          else if (c.daily <= 0) bits.push('每天 0 封＝TA 不会主动写');
          else if (today >= c.daily) bits.push('这一位今天的额度用完了，明天早上再排');
          else {
            var at = (XZ.data.mailAt || {})[XZ.contactId()] || 0;
            if (!at) bits.push('还没排期，下一次点检排上');
            else if (at > Date.now()) bits.push('下一封约 ' + XZ.leftText(at - Date.now()) + '后');
            else bits.push('下一封随时会到，下一次点检就掷');
          }
          var ra = XZ.data.mailReplyAt;
          if (ra && ra > Date.now()) bits.push('回信约 ' + XZ.leftText(ra - Date.now()) + '后到');
          st.textContent = bits.join(' · ') + '。';
        };
        var MAIL_NUM = {
          stMailDaily: { k: 'daily', lo: 0, hi: 20 },
          stMailPct: { k: 'pct', lo: 0, hi: 100 },
          stMailGapMin: { k: 'minMin', lo: 1, hi: 1440, pair: 'stMailGapMax', pk: 'maxMin', isMin: true },
          stMailGapMax: { k: 'maxMin', lo: 1, hi: 1440, pair: 'stMailGapMin', pk: 'minMin' },
          stMailCardMin: { k: 'minCards', lo: 1, hi: 999, pair: 'stMailCardMax', pk: 'maxCards', isMin: true },
          stMailCardMax: { k: 'maxCards', lo: 1, hi: 999, pair: 'stMailCardMin', pk: 'minCards' },
          stMailImgMin: { k: 'minImages', lo: 0, hi: 9, pair: 'stMailImgMax', pk: 'maxImages', isMin: true },
          stMailImgMax: { k: 'maxImages', lo: 0, hi: 9, pair: 'stMailImgMin', pk: 'minImages' },
          stMailPushPct: { k: 'pushPct', lo: 0, hi: 100 },
          stMailReplyPct: { k: 'replyPct', lo: 0, hi: 100 },
          stMailReplyMin: { k: 'replyMin', lo: 1, hi: 3600, pair: 'stMailReplyMax', pk: 'replyMax', isMin: true },
          stMailReplyMax: { k: 'replyMax', lo: 1, hi: 3600, pair: 'stMailReplyMin', pk: 'replyMin' },
          /* stMention 不在这张表：它写在 settings 根上（回信提及聊天），不是 mail cfg 的格，
             通用列表那道已经接了——再绑一道会被规整进 settings.mail，两处打架。 */
          stMailQuote: { k: 'quoteLetterPct', lo: 0, hi: 100 }
        };
        Object.keys(MAIL_NUM).forEach(function (id) {
          var el = bd.querySelector('#' + id);
          if (!el) return;
          el.addEventListener('change', function () {
            var o = MAIL_NUM[id];
            var v = Math.max(o.lo, Math.min(o.hi, Math.round(+this.value || 0)));
            this.value = v;
            var patch = {};
            patch[o.k] = v;
            if (o.pair) {
              var other = bd.querySelector('#' + o.pair);
              var ov = other ? Math.max(o.lo, Math.min(o.hi, Math.round(+other.value || 0))) : 0;
              if ((o.isMin && v > ov) || (!o.isMin && v < ov)) {
                patch[o.pk] = v;
                if (other) other.value = v;
              }
            }
            taSaveMail(patch);
            paint();
          });
        });
        [['stMailKao', 'useKaomoji'], ['stMailEmoji', 'useEmoji'], ['stMailPunct', 'punct'],
          ['stMailImgStk', 'attachSticker'], ['stMailImgPic', 'attachImage']].forEach(function (pair) {
          var el = bd.querySelector('#' + pair[0]);
          if (!el) return;
          el.addEventListener('change', function () {
            var patch = {};
            patch[pair[1]] = !!this.checked;
            taSaveMail(patch);
          });
        });
        bd.querySelector('#stMailTest').addEventListener('click', function () {
          var l = XZ.mailTest('proactive');
          if (!l) {
            XZ.toast('这一位的字卡库里没有能用的字卡，先加几张。');
            return;
          }
          XZ.toast('去信箱翻翻（这封不占今天的额度）');
          paintMail();
        });
        /* ---- 回每日留言 ----
           开关本体是行尾 stDmOn（permSet dailyReply，写回 settings.dailyMsg.on）。 */
        var paintDm = function () {
          var c = XZ.dailyCfg();
          var sum = bd.querySelector('#dmSum');
          if (sum) sum.textContent = (c.on ? '' : '关 · ') + '掷 ' + c.pct + '% · ' + c.minSec + '~' + c.maxSec + ' 秒';
        };
        var DM_NUM = {
          stDmPct: { k: 'pct', lo: 0, hi: 100 },
          stDmMin: { k: 'minSec', lo: 1, hi: 3600, pair: 'stDmMax', pk: 'maxSec', isMin: true },
          stDmMax: { k: 'maxSec', lo: 1, hi: 3600, pair: 'stDmMin', pk: 'minSec' }
        };
        Object.keys(DM_NUM).forEach(function (id) {
          var el = bd.querySelector('#' + id);
          if (!el) return;
          el.addEventListener('change', function () {
            var o = DM_NUM[id];
            var v = Math.max(o.lo, Math.min(o.hi, Math.round(+this.value || 0)));
            this.value = v;
            var patch = {};
            patch[o.k] = v;
            if (o.pair) {
              var other = bd.querySelector('#' + o.pair);
              var ov = other ? Math.max(o.lo, Math.min(o.hi, Math.round(+other.value || 0))) : 0;
              if ((o.isMin && v > ov) || (!o.isMin && v < ov)) {
                patch[o.pk] = v;
                if (other) other.value = v;
              }
            }
            taSaveDm(patch);
            paint();
          });
        });
        /* ---- 多字卡拼句 ----
           开关本体是行尾 mcOn（permSet multiCard，写回 settings.multiCard.on）；
           存的是 XZ.multiCfg() 规整后的整份（taSaveMc）。 */
        var paintMcTip = function () {
          var tip = bd.querySelector('#mcSymTip');
          if (tip) tip.textContent = XZ.multiCfg().rand
            ? '随机标点从选中的符号里抽，每两张之间各抽一次'
            : '随机标点关着，固定用空格；打开上一枚就按这里选的抽';
        };
        bd.querySelector('#mcRand').addEventListener('change', function () {
          taSaveMc({ rand: this.checked });
          paint();
          paintMcTip();
        });
        bd.querySelector('#mcPct').addEventListener('change', function () {
          var v = Math.max(0, Math.min(100, Math.round(+this.value || 0)));
          this.value = v;
          taSaveMc({ pct: v });
          paint();
        });
        bd.querySelector('#mcMin').addEventListener('change', function () {
          var v = Math.max(2, Math.min(10, Math.round(+this.value || 2)));
          var c = XZ.multiCfg();
          this.value = v;
          if (v > c.max) { c.max = v; bd.querySelector('#mcMax').value = v; }
          taSaveMc({ min: v, max: c.max });
          paint();
        });
        bd.querySelector('#mcMax').addEventListener('change', function () {
          var v = Math.max(2, Math.min(10, Math.round(+this.value || 2)));
          var c = XZ.multiCfg();
          this.value = v;
          if (v < c.min) { c.min = v; bd.querySelector('#mcMin').value = v; }
          taSaveMc({ min: c.min, max: v });
          paint();
        });
        bd.querySelectorAll('#mcSyms button').forEach(function (b) {
          b.addEventListener('click', function () {
            var sym = XZ.JOIN_SYMS[+b.getAttribute('data-i')];
            var cur = XZ.multiCfg().syms.slice();
            var at = cur.indexOf(sym);
            if (at >= 0) {
              if (cur.length <= 1) return;
              cur.splice(at, 1);
            } else cur.push(sym);
            cur.sort(function (x, y) { return XZ.JOIN_SYMS.indexOf(x) - XZ.JOIN_SYMS.indexOf(y); });
            taSaveMc({ syms: cur });
            var box = bd.querySelector('#mcSyms');
            box.querySelectorAll('button').forEach(function (x) {
              x.classList.toggle('on', cur.indexOf(XZ.JOIN_SYMS[+x.getAttribute('data-i')]) >= 0);
            });
            paintMcTip();
            paint();
          });
        });
        /* 行为页里的两副提醒四选与周边节奏 seg：与「模式」页签读写同一份设置，
           模式页签里改了之后（mc-opt 点了会调 paint），这里把 .on 与预览跟现值对齐。 */
        function paintSegs() {
          [['taBoxNotice', 'urgeMode'], ['taMailNotice', 'letterMode']].forEach(function (p) {
            var seg = bd.querySelector('#' + p[0]);
            if (!seg) return;
            var cur = noticeModeOf(p[1]);
            seg.querySelectorAll('button').forEach(function (x) {
              x.classList.toggle('on', x.dataset.v === cur);
            });
            var pv = bd.querySelector('#' + p[0] + 'Pv');
            if (pv) pv.innerHTML = XZ.noticePreviewHTML(p[1], cur);
          });
          var gapSeg = bd.querySelector('#stBoxGap');
          if (gapSeg) {
            var k = XZ.boxGapCfg().k;
            gapSeg.querySelectorAll('button').forEach(function (x) {
              x.classList.toggle('on', x.dataset.v === k);
            });
          }
        }
        /* 汇总行＋每一行的摘要与关态。面板开着时计时在走，每 5 秒重画一遍
           「下一封约几分钟后」；面板关掉（节点脱离文档）就自己停。 */
        function paint() {
          var sum = XZ.permSummary();
          var acts = sum.list.filter(function (m) { return m.group !== 'entry'; });
          var names = acts.slice(0, 4).map(function (m) { return m.name.replace(/^TA\s*/, ''); });
          bd.querySelector('#pcSum').innerHTML =
            '<span>现在开着 <b>' + sum.on + '</b> / ' + sum.total + ' 项</span>' +
            '<small>' + (names.length
              ? 'TA 现在会：' + XZ.esc(names.join('、')) + (acts.length > names.length ? ' 等 ' + acts.length + ' 项' : '')
              : 'TA 只回话，不主动做任何扩展行为') + '</small>';
          TA_ROWS.forEach(function (r) {
            var row = bd.querySelector('.ta-row[data-ta="' + r.id + '"]');
            if (!row) return;
            var on = r.swGet ? r.swGet() : true;
            row.classList.toggle('off', on === false);
            var inp = row.querySelector('.ta-sw');
            if (inp && inp.checked !== !!on) inp.checked = !!on;
            if (r.sum) {
              var el = row.querySelector('.ta-sum');
              if (el) el.textContent = r.sum();
            }
          });
          paintSegs();
          paintMail();
          paintDm();
          paintMcTip();
          bd.querySelectorAll('.pc-preset').forEach(function (b) {
            var map = permPreset(b.dataset.preset);
            var same = XZ.PERMS.every(function (m) { return XZ.permOn(m.id) === !!map[m.id]; });
            b.classList.toggle('on', same);
          });
        }
        var mailT = setInterval(function () {
          if (!bd.isConnected) { clearInterval(mailT); return; }
          paintMail();
        }, 5000);
        paint();
      },
      /* 抽屉功能面板一律整页（2026-11-18 用户报「没全屏、都半屏、风格不统一」）：
         跟聊天美化/读信同一副 .sheet-full 壳。 */
      { full: true });
  };
  /* 旧名留壳：抽屉、_shots 的截图脚本与一批量具仍钩这两个名字，
     打开的就是上面这一个面板（权限中心＋回复设置已经并成「回复设置」）。 */
  XZ.openPermCenter = function () { XZ.openTaPanel(); };
  XZ.openReplySettings = function () { XZ.openTaPanel(); };

  /* ---------- 消息提醒（设备级，抽屉「这台设备」）----------
     照言字卡「新消息提醒」那套分层：后台保活 / 系统通知（切后台）/ 桌面前台弹窗。
     每节都带自己的测试钮——开关点了要有回音，不然用户不知道到底生没生效。
     设备级设置，不是「这一位」的偏好（2026-11-18 从回复设置搬来）。 */
  var NOTIF_SRC = [
    { k: 'chat', n: '聊天' },
    { k: 'letter', n: '信箱' },
    { k: 'ask', n: '问答' }
  ];
  function srcRowHTML(kind, map) {
    var m = map || {};
    return '<div class="lk-row"><span class="k">弹窗哪些来源<small>只给勾上的类型弹；三类默认全勾</small></span>' +
      '<div class="sym-pick" id="' + kind + '">' +
      NOTIF_SRC.map(function (x) {
        return '<button type="button" data-src="' + x.k + '"' + (m[x.k] !== false ? ' class="on"' : '') + '>' + x.n + '</button>';
      }).join('') +
      '</div></div>';
  }
  XZ.openNotifySettings = function () {
    var s = XZ.data.settings;
    var nativeNotify = !!(XZ.native && XZ.native.available);
    function permTipText(p) {
      return p === 'granted' ? '已允许'
        : p === 'denied' ? (nativeNotify
            ? '被拒绝（去系统设置 → 应用 → 序字卡 → 通知里允许）'
            : '被拒绝（去浏览器地址栏左侧图标 → 网站设置里改）')
        : p === 'unsupported' ? '这台设备不支持' : '还没申请';
    }
    var perm = XZ.notify.perm();
    var permText = permTipText(perm);
    var keep = XZ.keep.state();

    XZ.sheet('消息提醒',
      '<p class="hint">这一页管的是这台机器怎么提醒你，跟当前是哪一位无关。</p>' +

      /* ---- 后台保活 ---- */
      '<div class="pcard"><div class="pcard-hd">后台保活</div>' +
      '<div class="row"><span class="k">开启后台保活<small id="stKeepTip">切后台时持续播放一段近无声音频，防止页面被冻结，让 TA 的回话照常到达</small></span>' +
      '<input type="checkbox" class="sw" id="stKeep"' + (s.keepAlive === false ? '' : ' checked') + '></div>' +
      '<div class="row"><span class="k">保活状态<small id="stKeepState">正在读</small></span>' +
      '<button class="pbtn ghost" id="stKeepTest" type="button">试试</button></div></div>' +

      /* ---- 系统通知（切后台）---- */
      '<div class="pcard"><div class="pcard-hd">系统通知（切后台）</div>' +
      '<div class="row"><span class="k">开启系统通知<small id="stBgNotifyTip">' + (s.bgNotify ? '已开 · 通知权限：' : '关 · 通知权限：') + permText + '</small></span>' +
      '<input type="checkbox" class="sw" id="stBgNotify"' + (s.bgNotify ? ' checked' : '') + '></div>' +
      srcRowHTML('stBgSrc', s.bgNotifySrc) +
      '<div class="row"><span class="k">每条消息单独通知<small>关闭时同一来源连发多条只弹最后一条，免得糊一屏</small></span>' +
      '<input type="checkbox" class="sw" id="stBgNoDedup"' + (s.bgNotifyNoDedup ? ' checked' : '') + '></div>' +
      '<div class="row"><span class="k">通知测试<small>先切到别的窗口/标签，再按这里，看系统通知弹不弹</small></span>' +
      '<button class="pbtn ghost" id="stBgTest" type="button">测一下</button></div></div>' +

      /* ---- 桌面前台弹窗 ---- */
      '<div class="pcard"><div class="pcard-hd">桌面前台弹窗</div>' +
      '<div class="row"><span class="k">显示横幅<small>页面开着时收到新消息/来信，顶部弹出横幅，点一下直达</small></span>' +
      '<input type="checkbox" class="sw" id="stDeskPop"' + (s.deskPop === false ? '' : ' checked') + '></div>' +
      srcRowHTML('stDeskSrc', s.deskPopSrc) +
      '<div class="row"><span class="k">弹窗行数<small>同时最多几条横幅</small></span>' +
      '<div class="seg" id="stDeskRows">' +
      '<button type="button" data-rows="1"' + (s.deskPopRows === 1 ? ' class="on"' : '') + '>1 行</button>' +
      '<button type="button" data-rows="2"' + (s.deskPopRows === 1 ? '' : ' class="on"') + '>2 行并行</button>' +
      '</div></div>' +
      '<div class="row"><span class="k">显示 × 关闭钮<small>横幅最右那枚 ×；不画也能点掉横幅</small></span>' +
      '<input type="checkbox" class="sw" id="stDeskClose"' + (s.deskPopClose ? ' checked' : '') + '></div>' +
      /* 外观是独立一页（2026-11-21）：这里只留一条去美化的路，不把色板塞进通知设置。 */
      '<div class="row"><span class="k">横幅外观<small>底色与字色、圆角、阴影、字号</small></span>' +
      '<button class="pbtn ghost" id="stDeskBeauty" type="button">去 美 化</button></div>' +
      '<div class="row"><span class="k">横幅测试<small>当场弹一条，长这样</small></span>' +
      '<button class="pbtn ghost" id="stDeskTest" type="button">弹一条</button></div></div>',

      function (bd) {
        var S = XZ.data.settings;
        var permTip = bd.querySelector('#stBgNotifyTip');
        var keepState = bd.querySelector('#stKeepState');
        /* 原生 APK 里保活靠前台 Service（通知栏常驻），不是静音音频——小字别再说错。 */
        if (nativeNotify && XZ.native.keepAvailable) {
          var keepTip = bd.querySelector('#stKeepTip');
          if (keepTip) keepTip.textContent = '系统前台服务常驻，通知栏会一直有「序字卡正在后台运行」那一条，进程不易被回收';
        }
        var paintPerm = function () {
          var p = XZ.notify.perm();
          permTip.textContent = (S.bgNotify ? '已开 · 通知权限：' : '关 · 通知权限：') + permTipText(p);
        };
        /* 保活状态要说人话：2026-11-18 起保活**只在后台播**——前台歇着是正常的，
           不是「没生效」；真没生效的只有「人已在后台而音频还没起来」那一种。 */
        var paintKeep = function () {
          var st = XZ.keep.state();
          if (!st.on) { keepState.textContent = '关着'; return; }
          /* 原生 APK：前台 Service 是「真在跑」，跟桌面那套静音音频是两回事 */
          if (st.nativeKeep) {
            keepState.textContent = st.service
              ? '系统保活中（通知栏有常驻那一条）'
              : '已开 · 服务还没起来，点「试试」重开一次';
            return;
          }
          keepState.textContent = st.audio ? '正在保活（静音音频在播）'
            : document.hidden ? '已开，但音频还没起来——回页面点一下再切出去'
            : '已开 · 前台歇着，切到别的窗口才开始播';
        };
        paintKeep();

        bd.querySelector('#stKeep').addEventListener('change', function () {
          XZ.keep.set(this.checked);
          paintKeep();
          XZ.toast(this.checked ? '已开启后台保活' : '已关闭后台保活，切后台可能收不到回话');
        });
        /* 「试试」＝真的重开一次静音音频，把 state 的实话念出来。 */
        bd.querySelector('#stKeepTest').addEventListener('click', function () {
          if (S.keepAlive === false) { XZ.toast('先把上面那枚开关打开再试'); return; }
          XZ.keep.on();
          paintKeep();
          var st = XZ.keep.state();
          if (st.nativeKeep) {
            XZ.toast(st.service ? '前台服务在跑，进程会被系统留着'
              : '服务还没起来，再点一次试试（首次要允许通知）');
            return;
          }
          XZ.toast(st.audio ? '静音音频在播了，切后台应该收得到回话'
            : document.hidden ? '音频还没起来：回页面点一下（浏览器要求先有一次手势）'
            : '前台不播（省电）——切到别的窗口那一刻它自己会播起来');
        });

        bd.querySelector('#stBgNotify').addEventListener('change', function () {
          var cb = this;
          if (!cb.checked) {
            S.bgNotify = false; XZ.save(); paintPerm();
            XZ.toast('已关闭浏览器后台通知');
            return;
          }
          XZ.notify.ask().then(function (r) {
            if (r === 'granted') {
              S.bgNotify = true; XZ.save(); paintPerm();
              XZ.toast(nativeNotify ? '已开启系统通知' : '已开启浏览器后台通知');
            } else {
              cb.checked = false; S.bgNotify = false; XZ.save(); paintPerm();
              var msg = r === 'denied'
                ? (nativeNotify
                    ? '通知权限被拒绝了，去系统设置 → 应用 → 序字卡 → 通知里允许后再开'
                    : '通知权限被拒绝了，去浏览器地址栏左侧图标 → 网站设置里允许后再开')
                : r === 'unsupported' ? '这台设备不支持系统通知，前台弹窗不受影响'
                : '没拿到通知权限，后台通知先关着';
              XZ.toast(msg);
            }
          });
        });
        bd.querySelector('#stBgTest').addEventListener('click', function () {
          var r = XZ.notify.test();
          var msg = r === 'bg' ? '系统通知发出去了'
            : r === 'bg-off' ? '后台通知开关还关着，先打开上面那枚'
            : r === 'bg-noperm' ? '没有通知权限，先在浏览器设置里允许'
            : r === 'bg-fail' ? '系统通知没发出去，这台浏览器可能不支持'
            : '切到别的窗口再试，前台只会弹横幅';
          XZ.notify.fg({ title: '通知测试', body: msg });
        });

        bd.querySelector('#stDeskPop').addEventListener('change', function () {
          S.deskPop = this.checked; XZ.save();
          XZ.toast(this.checked ? '已开启桌面前台弹窗' : '已关闭桌面前台弹窗');
        });
        bd.querySelector('#stBgNoDedup').addEventListener('change', function () {
          S.bgNotifyNoDedup = this.checked; XZ.save();
        });
        bd.querySelector('#stDeskClose').addEventListener('change', function () {
          S.deskPopClose = this.checked; XZ.save();
        });
        /* 去「横幅美化」那一页：关掉这册再开，不叠两层整页。 */
        bd.querySelector('#stDeskBeauty').addEventListener('click', function () {
          XZ.closeSheet();
          XZ.openFgBeauty();
        });
        /* 行数：单选分段，写 1 或 2。 */
        bd.querySelectorAll('#stDeskRows button').forEach(function (b) {
          b.addEventListener('click', function () {
            var n = +b.getAttribute('data-rows');
            S.deskPopRows = n; XZ.save();
            bd.querySelectorAll('#stDeskRows button').forEach(function (x) {
              x.classList.toggle('on', x === b);
            });
          });
        });
        /* 来源多选：两套各管各的（前台一套、后台一套），点一下翻一次并落盘。 */
        [['#stBgSrc', 'bgNotifySrc'], ['#stDeskSrc', 'deskPopSrc']].forEach(function (pair) {
          var box = bd.querySelector(pair[0]);
          if (!box) return;
          box.querySelectorAll('button').forEach(function (b) {
            b.addEventListener('click', function () {
              var src = b.getAttribute('data-src');
              var m = S[pair[1]] || (S[pair[1]] = { chat: true, letter: true, ask: true });
              m[src] = b.classList.contains('on') ? false : true;
              b.classList.toggle('on', m[src]);
              /* 至少留一个：全关等于静音，容易让人以为坏了。 */
              if (!m.chat && !m.letter && !m.ask) {
                m[src] = true; b.classList.add('on');
                XZ.toast('三类都关掉就什么都不提醒了');
              }
              XZ.save();
            });
          });
        });
        bd.querySelector('#stDeskTest').addEventListener('click', function () {
          var r = XZ.notify.test();
          if (r === 'fg' || r === 'fg-dup') return;   // 横幅本身就是回音
          XZ.notify.fg({ title: '横幅没弹', body: r === 'fg-off' ? '前台弹窗开关还关着' : '刚弹过一条一样的，等几秒再试' });
        });
      }, { full: true });
  };

  /* ---------- 音效设置 ----------
     三块：消息音效 / 通话铃声 / 按钮触点音。
     每档一个开关、一排内置音色、一枚本地上传、一枚试听；上传过的段留着，
     选中内置只是把 use 翻成 preset，文件还在，随时「用上传的」切回来。
     所有读写走 XZ.sound.*，面板不碰 data.settings.sounds。 */
  XZ.openSoundSettings = function () {
    var GROUPS = [
      { sec: '消息音效', sub: '对方回话 / 自己发话时响一声', keys: ['partnerMsg', 'myMsg'] },
      { sec: '通话铃声', sub: '呼叫时循环响，接通或挂断停', keys: ['callRing', 'callRingVideo'] },
      { sec: '按钮音效', sub: '触摸按钮时响一声', keys: ['tap'] }
    ];
    var LABEL = {
      partnerMsg: { n: 'TA 发来消息', d: '对方回话、通话里说话时响' },
      myMsg: { n: '我发出消息', d: '自己发出去时响' },
      callRing: { n: '语音通话铃声', d: '语音呼叫时的循环铃' },
      callRingVideo: { n: '视频通话铃声', d: '视频呼叫时的循环铃' },
      tap: { n: '点按按钮', d: '触摸按钮时那一下轻响' }
    };

    function toneChips(key) {
      var cfg = XZ.sound.cfg(key);
      var useCustom = cfg.use === 'custom' && !!cfg.custom;
      var chips = XZ.sound.tones(key).map(function (t) {
        return '<button type="button" data-key="' + key + '" data-tone="' + t.k + '"' +
          (!useCustom && cfg.preset === t.k ? ' class="on"' : '') +
          ' data-tap-silent aria-pressed="' + (!useCustom && cfg.preset === t.k ? 'true' : 'false') + '">' + t.n + '</button>';
      }).join('');
      var up = cfg.custom
        ? '<button type="button" class="pbtn ghost snd-use data-tap-silent" data-key="' + key + '"' +
          (useCustom ? ' disabled' : '') + '>用上传的</button>' +
          '<button type="button" class="pbtn ghost snd-clr data-tap-silent" data-key="' + key + '">移除</button>'
        : '';
      var fileName = cfg.custom
        ? '<small class="snd-file" data-file="' + key + '">上传的「' + XZ.esc(cfg.custom) + '」' +
          (XZ.sound.hasCustomBytes(key) ? '' : '（没读出来，试听会响内置）') + '</small>'
        : '';
      return chips + up +
        '<button type="button" class="pbtn ghost snd-up data-tap-silent" data-key="' + key + '">本地上传</button>' +
        '<button type="button" class="pbtn ghost snd-try data-tap-silent" data-key="' + key + '">试听</button>' +
        fileName;
    }

    function block(key) {
      var cfg = XZ.sound.cfg(key);
      var lb = LABEL[key];
      var vol = key === 'tap'
        ? '<div class="row"><span class="k">按钮音音量<small>0＝静音</small></span>' +
          '<div class="num"><input class="input" id="sndTapVol" type="range" min="0" max="100" value="' + cfg.vol + '">' +
          '<span id="sndTapVolVal">' + cfg.vol + '%</span></div></div>'
        : '';
      return '<div class="snd-card" data-card="' + key + '">' +
        '<div class="row"><span class="k">' + lb.n + '<small>' + lb.d + '</small></span>' +
        '<input type="checkbox" class="sw snd-on" data-key="' + key + '"' + (cfg.on ? ' checked' : '') + '></div>' +
        '<div class="snd-tones" data-tones="' + key + '">' + toneChips(key) + '</div>' +
        vol + '</div>';
    }

    /* v80 面板骨架（2026-11-21）：节＝一张 .pcard 卡，行住进卡里、卡内不画线；
       页头 hint 砍到一句，「跟着存档导出」挪去设备册那行副标的心智里，不占屏。 */
    var body = '<p class="hint">内置音色即时合成，也可以传一段自己的音频（≤500KB）。</p>';
    GROUPS.forEach(function (g) {
      body += '<div class="pcard"><div class="pcard-hd">' + g.sec + '<span>' + g.sub + '</span></div>';
      g.keys.forEach(function (k) { body += block(k); });
      body += '</div>';
    });
    body += '<p class="hint">首次要点一下页面，浏览器才允许出声。</p>';

    XZ.sheet('音效设置', body, function (bd) {
      /* 隐藏的文件选择框：点哪一枚「本地上传」就把 key 记在这儿 */
      var file = document.createElement('input');
      file.type = 'file';
      file.accept = 'audio/*,.mp3,.wav,.ogg,.m4a';
      file.style.display = 'none';
      var pendingKey = '';
      bd.appendChild(file);

      file.addEventListener('change', function () {
        var f = file.files && file.files[0];
        file.value = '';
        if (!f || !pendingKey) return;
        if (f.size > 512 * 1024) {
          XZ.toast('这段音频太大了，选 500KB 以内的短音');
          return;
        }
        XZ.sound.upload(pendingKey, f).then(function (ok) {
          if (!ok) { XZ.toast('这段音频没能存进这台设备'); return; }
          repaint();
          XZ.sound.play(pendingKey);
          XZ.toast('已换上本地音频');
        });
      });

      bd.addEventListener('change', function (e) {
        var t = e.target;
        if (t.classList.contains('snd-on')) {
          XZ.sound.setCfg(t.dataset.key, { on: t.checked });
          if (t.checked) XZ.sound.play(t.dataset.key);   /* 打开即试听一声 */
          repaint();
        } else if (t.id === 'sndTapVol') {
          XZ.sound.setCfg('tap', { vol: Math.max(0, Math.min(100, Math.round(+t.value || 0))) });
          var v = bd.querySelector('#sndTapVolVal');
          if (v) v.textContent = XZ.sound.cfg('tap').vol + '%';
        }
      });

      /* 拖动音量杆时只改内存、不落盘（range 的 input 一秒几十发，别每发都同步写） */
      bd.addEventListener('input', function (e) {
        if (e.target.id !== 'sndTapVol') return;
        XZ.sound.cfg('tap').vol = Math.max(0, Math.min(100, Math.round(+e.target.value || 0)));
        var v = bd.querySelector('#sndTapVolVal');
        if (v) v.textContent = XZ.sound.cfg('tap').vol + '%';
      });

      bd.addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (!b || !bd.contains(b)) return;
        var key = b.dataset.key;
        if (b.dataset.tone) {
          XZ.sound.setCfg(key, { preset: b.dataset.tone, use: 'preset' });
          if (!XZ.sound.cfg(key).on) XZ.sound.setCfg(key, { on: true });
          repaint();
          XZ.sound.play(key);
          return;
        }
        if (b.classList.contains('snd-up')) { pendingKey = key; file.click(); return; }
        if (b.classList.contains('snd-use')) {
          XZ.sound.setCfg(key, { use: 'custom' });
          if (!XZ.sound.cfg(key).on) XZ.sound.setCfg(key, { on: true });
          repaint();
          XZ.sound.play(key);
          return;
        }
        if (b.classList.contains('snd-clr')) {
          XZ.sound.clearCustom(key);
          repaint();
          return;
        }
        if (b.classList.contains('snd-try')) {
          XZ.sound.play(key);
          return;
        }
      });

      /* 整块重画（音色选中态 / 上传按钮的显隐），开关与音量杆的值不回写
         ——用户手上正拖着的东西不该被顶回去。 */
      function repaint() {
        GROUPS.forEach(function (g) {
          g.keys.forEach(function (key) {
            var host = bd.querySelector('[data-tones="' + key + '"]');
            if (host) {
              var keep = bd.querySelector('[data-card="' + key + '"] .snd-on').checked;
              var vol = key === 'tap' ? bd.querySelector('#sndTapVol').value : null;
              host.outerHTML = '<div class="snd-tones" data-tones="' + key + '">' + toneChips(key) + '</div>';
              var on = bd.querySelector('[data-card="' + key + '"] .snd-on');
              if (on) on.checked = keep;
              if (key === 'tap') {
                var vinput = bd.querySelector('#sndTapVol');
                var vtext = bd.querySelector('#sndTapVolVal');
                if (vinput) vinput.value = vol;
                if (vtext) vtext.textContent = vol + '%';
              }
            }
          });
        });
      }
    }, { full: true });
  };

  /* ---------- 字卡库面板的本机视图记忆 ----------
     状态字卡库与日程字卡库记住上次打开的那一层（来源／归属／分类／分组）。
     只存本机 localStorage（跟表情包发送档同一课：本机偏好不进 data、不随整档导出）；
     读出来先做合法性校验，脏值一律回落到出厂层。 */
  function libViewGet(key) {
    try {
      var o = JSON.parse(localStorage.getItem(key) || 'null');
      return (o && typeof o === 'object' && !Array.isArray(o)) ? o : null;
    } catch (e) { return null; }
  }
  function libViewSet(key, obj) {
    try { localStorage.setItem(key, JSON.stringify(obj)); } catch (e) {}
  }
  /* 搜卡：命中段包 <mark>，其余照 XZ.esc 转义。 */
  function libHi(text, q) {
    var src = String(text == null ? '' : text);
    var ql = String(q || '').toLowerCase();
    if (!ql) return XZ.esc(src);
    var low = src.toLowerCase(), at = 0, out = '';
    while (at < src.length) {
      var i = low.indexOf(ql, at);
      if (i < 0) { out += XZ.esc(src.slice(at)); break; }
      out += XZ.esc(src.slice(at, i)) + '<mark class="lib-hit">' + XZ.esc(src.slice(i, i + ql.length)) + '</mark>';
      at = i + ql.length;
    }
    return out;
  }
  /* 点搜索结果后，回到那一组把命中的那句闪一下。 */
  function libFlash(root, text) {
    var els = root.querySelectorAll('.pf-lib-row .t, .dl-chip-t');
    for (var i = 0; i < els.length; i++) {
      if (els[i].textContent !== text) continue;
      var host = els[i].closest ? els[i].closest('.pf-lib-row, .dl-chip') : null;
      if (!host) continue;
      host.classList.add('lib-flash');
      try { host.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      catch (e) { try { host.scrollIntoView(); } catch (e2) {} }
      setTimeout(function () { host.classList.remove('lib-flash'); }, 2200);
      return true;
    }
    return false;
  }

  /* ---------- 联系人主页：点头像进去的那一整页 ----------
     聊天页顶栏那枚头像点开＝这一位的一整页（#/profile）：
     大头像（角上一枚改的笔）、名字、此刻、一排快捷入口、改这一位、两张卡。
     排法照参考图来，版式在 css/muse-views.css 的 .pfpage 一段（零件仍旧只画一次）。
     换人、设称呼仍在抽屉的联系人面板里——这一页只负责看这一位、也只改这一位。 */
  XZ.openProfile = function (cid) {
    var c = XZ.contact(cid || XZ.contactId());
    if (!c) return;
    /* 群没有主页（2026-11-21）：日程/动态/信件/存款/礼物五枚页签都是「一位人」的账，
       点群头像进的是群编辑器（改群名/拉人踢人）。 */
    if (c.kind === 'group') { XZ.openGroupEditor(c.id); return; }
    location.hash = '#/profile?cid=' + encodeURIComponent(c.id);
  };

  /* ---------- 两册并一册的入口（2026-11-20 晚） ----------
     抽屉只留一行「日程与状态字卡库」，页内顶部一枚「用途」tag 切两册。
     两页各自仍是原来的整页面板（openDlLib／openMiscLib），存档与抽取一字未动：
     日程走 data.dlLib，状态走 data.misc.status。 */
  XZ.openCardLib = function (tab, back) {
    if (tab === 'status') XZ.openMiscLib('status', back);
    else XZ.openDlLib(back);
  };

  /* ---------- 状态字卡库（2026-11-20 晚起从「用途」tag 切进来） ----------
     跟字卡库那两本书硬隔开：这里的卡不会被 TA 抽去回话。
     2026-11-20 用户口径（跟日程字卡库同一句）：要有 mochi 那样
     「系统预设 / 我的添加」的来源 tag，也要「公用 / 专属」的归属 tag。
     所以这一页跟 openDlLib 同一副骨架：来源、归属两排 seg，正文按来源分两本——
     · 系统预设：只读，逐句配开关（关掉不参与「换一个」），另有一枚总闸；
     · 我的添加：公用 / 专属各一本，组内仍用分组 chips，可增删改。
     「换一个」仍走 XZ.miscPool：预设里没关掉的 ＋ 这一位抽得到的我的组。 */
  XZ.openMiscLib = function (kind, back) {
    kind = kind || 'status';
    var LABEL = '状态';
    var VIEW_KEY = 'xuzika-stglib-view';
    var saved = libViewGet(VIEW_KEY) || {};
    var st = {
      src: saved.src === 'mine' ? 'mine' : 'sys',
      book: saved.book === 'own' ? 'own' : 'pub'
    };
    if (st.src === 'sys') st.book = 'pub';
    var gids = (saved.gids && typeof saved.gids === 'object' && !Array.isArray(saved.gids)) ? saved.gids : {};
    var gid = '';
    var q = '';
    function vkey() { return st.src === 'sys' ? 'sys' : st.book; }
    function pickGid() {
      var v = gids[vkey()];
      gid = typeof v === 'string' ? v : '';
    }
    function saveView() {
      libViewSet(VIEW_KEY, { src: st.src, book: st.book, gids: gids });
    }
    pickGid();

    XZ.sheet('状态字卡库',
      '<p class="hint">这些' + LABEL + '只给联系人主页上的「此刻」抽着用，不会发给 TA，也不会被 TA 抽去回话。' +
      '系统预设是公用的、只能逐句关掉；自己加的可以收在公用或专属。</p>' +
      '<div class="dl-tagrow"><span class="dl-taglab">用途</span><div class="seg" id="libUse">' +
      '<button type="button" data-u="dl">日程</button>' +
      '<button type="button" data-u="st" class="on">状态</button></div></div>' +
      '<div class="dl-tagrow"><span class="dl-taglab">来源</span><div class="seg" id="stgSrc"></div></div>' +
      '<div class="dl-tagrow"><span class="dl-taglab">归属</span><div class="seg" id="stgBooks"></div></div>' +
      '<div class="lib-searchbox"><input class="input" id="stgSearch" type="text" ' +
      'placeholder="搜这一册的状态（系统预设／我的添加）" aria-label="搜状态字卡"></div>' +
      '<p class="dl-warn" id="stgWarn" hidden></p>' +
      '<div id="stgPane"></div>' +
      '<div id="stgResults" class="dl-results" hidden></div>' +
      '<div class="row"><span class="k">现在这一位的此刻<small>换个状态，或点开联系人主页抽一句</small></span>' +
      '<button class="pbtn ghost" id="pfLibRoll" type="button">换 一 个</button></div>',
      function (bd) {
        var pane = bd.querySelector('#stgPane');
        var resultsEl = bd.querySelector('#stgResults');
        var warnEl = bd.querySelector('#stgWarn');
        var searchEl = bd.querySelector('#stgSearch');

        /* 顶部「用途」tag：切到日程册换一个整页面板（两册存档各归各的）。 */
        bd.querySelectorAll('#libUse [data-u]').forEach(function (b) {
          b.addEventListener('click', function () {
            if (b.getAttribute('data-u') === 'dl') XZ.openDlLib(back);
          });
        });

        function bindTabs(host, attr, act) {
          host.querySelectorAll('[' + attr + ']').forEach(function (b) {
            b.addEventListener('click', function () { act(b.getAttribute(attr)); });
          });
        }

        function paintSrc() {
          var el = bd.querySelector('#stgSrc');
          var p = XZ.miscPreset(kind);
          var use = p.use !== false;
          var sysN = 0;
          XZ.miscPresetGroups(kind).forEach(function (g) {
            sysN += use ? g.cards.length - g.off.length : 0;
          });
          var mineN = 0;
          var cidNow = XZ.contactId();
          XZ.miscGroups(kind).forEach(function (g) {
            if (g.scope === 'own' && g.contactId !== cidNow) return;
            mineN += g.cards.length;
          });
          el.innerHTML =
            '<button type="button" data-s="sys"' + (st.src === 'sys' ? ' class="on"' : '') + '>系统预设<i>' + sysN + '</i></button>' +
            '<button type="button" data-s="mine"' + (st.src === 'mine' ? ' class="on"' : '') + '>我的添加<i>' + mineN + '</i></button>';
          bindTabs(el, 'data-s', function (v) {
            if (v === st.src) return;
            st.src = v;
            st.book = v === 'sys' ? 'pub' : st.book;
            pickGid();
            paint();
          });
        }

        function paintBooks() {
          var el = bd.querySelector('#stgBooks');
          var pubN = 0, ownN = 0;
          var cidNow = XZ.contactId();
          XZ.miscGroupsOf(kind, 'public').forEach(function (g) { pubN += g.cards.length; });
          XZ.miscGroupsOf(kind, 'own').forEach(function (g) {
            if (g.contactId === cidNow) ownN += g.cards.length;
          });
          el.innerHTML =
            '<button type="button" data-b="pub"' + (st.book === 'pub' ? ' class="on"' : '') + '>公用<i>' + pubN + '</i></button>' +
            '<button type="button" data-b="own"' + (st.book === 'own' ? ' class="on"' : '') + '>专属<i>' + ownN + '</i></button>';
          bindTabs(el, 'data-b', function (v) {
            if (v === 'pub' && st.src === 'sys') return;
            if (v === 'own') st.src = 'mine';
            if (v === st.book && st.src === 'mine') return;
            st.book = v;
            pickGid();
            paint();
          });
        }

        /* 系统预设：卡片本体来自 SEED_MISC，这里只有开关，没有删改。 */
        function paintSys() {
          var gs = XZ.miscPresetGroups(kind);
          var pg = null;
          gs.forEach(function (g) { if (g.id === gid) pg = g; });
          if (!pg) pg = gs[0] || null;
          var total = 0;
          gs.forEach(function (g) { total += g.cards.length; });
          if (!pg) {
            gid = '';
            delete gids.sys;
            pane.innerHTML = '<p class="dm-empty">出厂没有预设状态卡。</p>';
            return;
          }
          gid = pg.id;
          gids.sys = gid;
          var use = pg.use !== false;
          var onN = pg.cards.length - pg.off.length;
          var allOff = pg.cards.length > 0 && pg.off.length >= pg.cards.length;
          pane.innerHTML =
            '<div class="dm-sec">系 统 预 设 <small>公用 · ' + total + ' 句</small></div>' +
            '<div class="row stg-userow"><span class="k">使用系统预设字卡' +
            '<small>关掉后预设这些句子都不参与「换一个」，单句的开关会留着</small></span>' +
            '<label class="stg-sw"><input type="checkbox" class="sw" id="stgPresetUse"' + (use ? ' checked' : '') + ' aria-label="使用系统预设字卡"></label></div>' +
            '<div class="stg-groups" id="stgGroups">' +
            gs.map(function (g) {
              var n = use ? g.cards.length - g.off.length : 0;
              return '<button type="button" class="pk-chip' + (g.id === pg.id ? ' on' : '') + '" data-g="' + XZ.esc(g.id) + '">' +
                XZ.esc(g.name) + '<i>' + n + '</i></button>';
            }).join('') + '</div>' +
            '<div class="stg-head"><div class="stg-name-ro">' + XZ.esc(pg.name) + '</div>' +
            '<div class="lib-gmeta"><span>' + onN + ' / ' + pg.cards.length + ' 句</span><span class="sp"></span>' +
            '<button class="set" type="button" id="stgGrpAll">' + (allOff ? '本组全开' : '本组全关') + '</button>' +
            '<span>系统预设 · 只读</span></div></div>' +
            '<div class="pf-lib dl-syslist' + (use ? '' : ' is-off') + '" id="pfLibList">' +
            pg.cards.map(function (s, i) {
              var on = pg.off.indexOf(s) < 0;
              return '<div class="pf-lib-row stg-pr' + (on ? '' : ' off') + '">' +
                '<span class="t">' + XZ.esc(s) + '</span>' +
                '<input type="checkbox" class="sw" data-pi="' + i + '"' + (on ? ' checked' : '') +
                ' aria-label="这一句参与抽取"></div>';
            }).join('') + '</div>' +
            '<p class="hint">系统预设是公用的，不能删改；不想要的句子把右边的开关关掉就行。</p>';

          pane.querySelectorAll('#stgGroups [data-g]').forEach(function (b) {
            b.addEventListener('click', function () {
              gid = b.dataset.g;
              gids.sys = gid;
              paint();
            });
          });
          pane.querySelector('#stgGrpAll').addEventListener('click', function () {
            XZ.miscPresetGroupSet(kind, pg.id, allOff);
            paint();
          });
          pane.querySelector('#stgPresetUse').addEventListener('change', function () {
            XZ.miscPresetSet(kind, this.checked);
            paint();
          });
          pane.querySelectorAll('input[data-pi]').forEach(function (inp) {
            inp.addEventListener('change', function () {
              var i = Number(inp.dataset.pi);
              XZ.miscPresetCardSet(kind, pg.id, pg.cards[i], inp.checked);
              paint();
            });
          });
        }

        /* 我的添加：公用 / 专属各一本，组内增删改照旧。 */
        function paintMine() {
          var book = st.book === 'own' ? 'own' : 'public';
          var cidNow = XZ.contactId();
          var gs = XZ.miscGroupsOf(kind, book).filter(function (g) {
            return book !== 'own' || g.contactId === cidNow;
          });
          var g = null;
          gs.forEach(function (x) { if (x.id === gid) g = x; });
          if (!g) gid = gs.length ? gs[0].id : '';
          g = null;
          gs.forEach(function (x) { if (x.id === gid) g = x; });
          if (gid) gids[st.book] = gid;
          else delete gids[st.book];

          var html = '<div class="dm-sec">我 的 添 加 <small>' + (book === 'own' ? '专属 · 只给「' + XZ.esc(XZ.contactName()) + '」' : '公用 · 所有联系人都抽得到') + '</small></div>' +
            '<div class="stg-groups" id="stgGroups">' +
            gs.map(function (x) {
              return '<button type="button" class="pk-chip' + (x.id === gid ? ' on' : '') + '" data-g="' + XZ.esc(x.id) + '">' +
                XZ.esc(x.name) + '<i>' + x.cards.length + '</i></button>';
            }).join('') +
            '<button type="button" class="pk-chip stg-new" id="stgNew" title="新建一组">＋ 新组</button></div>';
          if (g) {
            html += '<div class="stg-head">' +
              '<input class="lib-name" id="stgName" value="' + XZ.esc(g.name) + '" maxlength="24" aria-label="组名">' +
              '<div class="lib-gmeta"><span>' + g.cards.length + ' 句</span><span class="sp"></span>' +
              '<button class="set" type="button" id="stgDel">删掉这一组</button></div></div>';
          }
          html += '<div class="pf-lib" id="pfLibList"></div>';
          if (!g) {
            html += '<p class="dm-empty">这本还没有分组。点上面的「＋ 新组」建一组，或直接在下面添一句——会自动收进「常用」。</p>';
          }
          html += '<label class="field"><span id="stgAddLabel">' + (g ? '加到「' + XZ.esc(g.name) + '」（一行一句）' : '加几句（一行一句）') + '</span>' +
            '<textarea class="input" id="pfLibNew" rows="3" placeholder="比如：在发呆、有点困、心情不错"></textarea></label>' +
            '<button class="pbtn wide" id="pfLibAdd" type="button">加 上 去</button>';
          pane.innerHTML = html;

          pane.querySelectorAll('#stgGroups [data-g]').forEach(function (b) {
            b.addEventListener('click', function () {
              gid = b.dataset.g;
              gids[st.book] = gid;
              editing = -1;
              paint();
            });
          });
          pane.querySelector('#stgNew').addEventListener('click', function () {
            var x = XZ.miscNewGroup(kind, '新分组', book);
            gid = x.id;
            gids[st.book] = gid;
            editing = -1;
            paint();
            var n = pane.querySelector('#stgName');
            if (n) { n.focus(); n.select(); }
          });
          if (g) {
            var nameEl = pane.querySelector('#stgName');
            nameEl.addEventListener('change', function () {
              XZ.miscSetGroup(kind, g.id, { name: nameEl.value });
              paint();
            });
            nameEl.addEventListener('keydown', function (e) {
              if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); nameEl.blur(); }
            });
            pane.querySelector('#stgDel').addEventListener('click', function () {
              var cur = XZ.miscGroup(kind, g.id) || g;
              XZ.confirm({
                title: '删掉这一组',
                body: '「' + cur.name + '」这一组连同里面 ' + cur.cards.length + ' 句一起没了。',
                okText: '删 掉', danger: true
              }).then(function (yes) {
                if (!yes) return;
                XZ.miscDelGroup(kind, cur.id);
                gid = '';
                editing = -1;
                paint();
              });
            });
          }

          var arr = g ? g.cards : [];
          var listEl = pane.querySelector('#pfLibList');
          listEl.innerHTML = g
            ? (arr.length
              ? arr.map(function (s, i) {
                return '<div class="pf-lib-row' + (i === editing ? ' editing' : '') + '" data-i="' + i + '">' +
                  (i === editing
                    ? '<input class="pf-lib-input" id="pfLibEditIn" value="' + XZ.esc(s) + '" maxlength="40">' +
                      '<button class="ok" type="button" data-act="ok" aria-label="存下" title="存下">✓</button>' +
                      '<button class="d" type="button" data-act="cancel" aria-label="取消" title="取消">' + XZ.icon.close + '</button>'
                    : '<span class="t">' + XZ.esc(s) + '</span>' +
                      '<button class="e" type="button" data-act="edit" aria-label="改" title="改">' + XZ.icon.dots + '</button>' +
                      '<button class="d" type="button" data-act="del" aria-label="删" title="删">' + XZ.icon.close + '</button>') +
                  '</div>';
              }).join('')
              : '<div class="empty">这一组还没有' + LABEL + '卡，下面写几句。</div>')
            : '';

          listEl.querySelectorAll('[data-act="del"]').forEach(function (b) {
            b.addEventListener('click', function () {
              var i = Number(b.parentNode.dataset.i);
              var target = g ? XZ.miscGroup(kind, g.id) : null;
              if (!target) return;
              XZ.confirm({
                title: '删掉这一句', body: '「' + target.cards[i] + '」从这一组去掉，名片上就不会再抽到。',
                okText: '删 掉', danger: true
              }).then(function (yes) { if (yes && XZ.miscDelAt(kind, target.id, i)) paint(); });
            });
          });
          listEl.querySelectorAll('[data-act="edit"]').forEach(function (b) {
            b.addEventListener('click', function () {
              editing = Number(b.parentNode.dataset.i);
              paint();
              var inp = pane.querySelector('#pfLibEditIn');
              if (inp) { inp.focus(); inp.select(); }
            });
          });
          var cancel = listEl.querySelector('[data-act="cancel"]');
          if (cancel) cancel.addEventListener('click', function () { editing = -1; paint(); });
          var ok = listEl.querySelector('[data-act="ok"]');
          if (ok) ok.addEventListener('click', function () {
            var inp = listEl.querySelector('#pfLibEditIn');
            var v = inp ? inp.value.trim() : '';
            var target = g ? XZ.miscGroup(kind, g.id) : null;
            if (v && target) XZ.miscSetAt(kind, target.id, editing, v);
            editing = -1;
            paint();
          });
          var ein = listEl.querySelector('#pfLibEditIn');
          if (ein) ein.addEventListener('keydown', function (e) {
            var target = g ? XZ.miscGroup(kind, g.id) : null;
            if (e.key === 'Enter' && !e.isComposing) {
              e.preventDefault();
              if (target) XZ.miscSetAt(kind, target.id, editing, ein.value.trim());
              editing = -1; paint();
            } else if (e.key === 'Escape') { e.preventDefault(); editing = -1; paint(); }
          });

          pane.querySelector('#pfLibAdd').addEventListener('click', function () {
            var v = pane.querySelector('#pfLibNew').value.trim();
            if (!v) { XZ.toast('先写一句，再点加上去。'); return; }
            if (!gid) gid = XZ.miscNewGroup(kind, '常用', book).id;
            var n = XZ.miscAdd(kind, v, gid);
            paint();
            XZ.toast(n ? '加了 ' + n + ' 句。' : '这一组里已经有这一句了。');
          });
        }

        var editing = -1;

        /* 空池提示：池子＝预设没关的 ＋ 这一位抽得到的我的组。
           池子空时把原因说清楚，并给两枚能点的动作。 */
        function paintWarn() {
          var el = warnEl;
          var pool = XZ.miscPool(kind, XZ.contactId());
          if (pool.length || q) { el.hidden = true; el.innerHTML = ''; return; }
          var p = XZ.miscPreset(kind);
          var allOff = true;
          XZ.miscPresetGroups(kind).forEach(function (g) {
            if (!g.cards.length || g.off.length < g.cards.length) allOff = false;
          });
          var why = p.use === false ? '系统预设总闸关着'
            : (allOff ? '系统预设的句子全关掉了' : '系统预设没有可用的句子');
          el.innerHTML = '<span class="dl-warn-tx">现在抽不出状态：' + XZ.esc(why) +
            '，公用和专属两本里也还没有卡。</span>' +
            '<span class="dl-warn-acts">' +
            '<button type="button" data-w="add">去添一句</button>' +
            '<button type="button" data-w="preset">把预设打开</button></span>';
          el.hidden = false;
          el.querySelector('[data-w="add"]').addEventListener('click', function () {
            st.src = 'mine';
            editing = -1;
            pickGid();
            paint();
            var ta = pane.querySelector('#pfLibNew');
            if (ta) {
              ta.focus();
              try { ta.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {}
            }
          });
          el.querySelector('[data-w="preset"]').addEventListener('click', function () {
            XZ.miscPresetSet(kind, true);
            XZ.miscPresetGroups(kind).forEach(function (g) {
              XZ.miscPresetGroupSet(kind, g.id, true);
            });
            paint();
          });
        }

        function showPane() {
          pane.hidden = false;
          resultsEl.hidden = true;
        }

        /* 搜卡：在当前来源里搜（系统预设按组、我的添加按当前书）。 */
        function searchRows() {
          var ql = q.toLowerCase();
          var out = [];
          if (st.src === 'sys') {
            var p = XZ.miscPreset(kind);
            XZ.miscPresetGroups(kind).forEach(function (g) {
              var off = g.off || [];
              g.cards.forEach(function (s) {
                if (s.toLowerCase().indexOf(ql) < 0) return;
                out.push({ text: s, src: 'sys', gid: g.id,
                  tag: '系统 · ' + g.name + ((p.use === false || off.indexOf(s) >= 0) ? ' · 已关' : '') });
              });
            });
          } else {
            var cidNow = XZ.contactId();
            var book = st.book === 'own' ? 'own' : 'public';
            XZ.miscGroupsOf(kind, book).forEach(function (g) {
              if (book === 'own' && g.contactId !== cidNow) return;
              g.cards.forEach(function (s) {
                if (s.toLowerCase().indexOf(ql) < 0) return;
                out.push({ text: s, src: 'mine', book: book, gid: g.id,
                  tag: (book === 'own' ? '专属' : '公用') + ' · ' + g.name });
              });
            });
          }
          return out;
        }

        function renderSearch() {
          pane.hidden = true;
          warnEl.hidden = true;
          resultsEl.hidden = false;
          var list = searchRows();
          if (!list.length) {
            resultsEl.innerHTML = '<p class="dm-empty">没有找到「' + XZ.esc(q) + '」。</p>';
            return;
          }
          resultsEl.innerHTML = '<div class="dm-sec">搜 到 <small>' + list.length + ' 句</small></div>' +
            '<div class="pf-lib">' + list.map(function (r, i) {
              return '<button type="button" class="dl-srow" data-i="' + i + '">' +
                '<span class="t">' + libHi(r.text, q) + '</span>' +
                '<span class="dl-stag">' + XZ.esc(r.tag) + '</span></button>';
            }).join('') + '</div>';
          resultsEl.querySelectorAll('.dl-srow').forEach(function (b) {
            b.addEventListener('click', function () {
              var r = list[Number(b.dataset.i)];
              if (!r) return;
              q = '';
              searchEl.value = '';
              if (r.src === 'sys') {
                st.src = 'sys';
                st.book = 'pub';
                gid = r.gid;
              } else {
                st.src = 'mine';
                st.book = r.book;
                gid = r.gid;
              }
              editing = -1;
              paint();
              libFlash(bd, r.text);
            });
          });
        }

        function paint() {
          paintSrc();
          paintBooks();
          if (q) { renderSearch(); saveView(); return; }
          showPane();
          if (st.src === 'sys') { editing = -1; paintSys(); } else paintMine();
          paintWarn();
          saveView();
        }

        bd.querySelector('#pfLibRoll').addEventListener('click', function () {
          var pool = XZ.miscPool(kind, XZ.contactId());
          if (!pool.length) {
            XZ.toast('现在抽不出状态：系统预设关掉了，自己的两本书里也没有卡。');
            return;
          }
          var t = XZ.rollStatus(XZ.contactId());
          XZ.toast(t ? '此刻：' + t : '现在抽不出状态。');
        });
        searchEl.addEventListener('input', function () {
          q = String(this.value || '').trim();
          if (q) renderSearch(); else paint();
        });
        paint();
      },
      back ? { onClose: back, full: true } : { full: true }
    );
  };

  /* ---------- 日程字卡库（2026-11-18；2026-11-20 按 mochi 寻踪字卡库重排） ----------
     用户口径：要有 mochi 那样的「系统预设 / 我的添加」tag 分类，
     也要「公用 / 专属」tag 分类。所以面板分三层：
       分类：在哪里 / 在做什么 / 想对你说（三类各抽一条拼成日程）
       来源：系统预设（只读、公用） / 我的添加（自己添的，可分组）
       归属：公用 / 专属（只对「我的添加」生效；系统预设固定公用）
     自添卡按「书 × 三类 × 分组」收在 data.dlLib；系统预设一直走 XZ.DL_DEF，
     与自添卡合并抽取、按原文去重。跟两本大书硬隔开：不进 XZ.pool，TA 回话抽不到。
     ⚠ 面板里的「日常」一律写「日程」（2026-11-18 用户口径：「写错了，是日程不是日常」）。
     联系人页日程面板里那枚「给日常字卡添几句」同日删掉，入口只剩这里。 */
  XZ.openDlLib = function (back) {
    var cid = XZ.contactId();
    var VIEW_KEY = 'xuzika-dllib-view';
    var saved = libViewGet(VIEW_KEY) || {};
    var KINDS = [['place', '在哪里'], ['action', '在做什么'], ['msg', '想对你说']];
    var st = {
      kind: KINDS.some(function (x) { return x[0] === saved.kind; }) ? saved.kind : 'place',
      src: saved.src === 'mine' ? 'mine' : 'sys',
      book: saved.book === 'own' ? 'own' : 'pub'
    };
    if (st.src === 'sys') st.book = 'pub';
    var gids = (saved.gids && typeof saved.gids === 'object' && !Array.isArray(saved.gids)) ? saved.gids : {};
    var gid = '';
    var q = '';
    var PH = {
      place: '一行一条，如：在被窝里',
      action: '一行一条，如：在抄喜欢的句子',
      msg: '一行一条，如：没什么事，就是想你'
    };
    function kindName(k) {
      var out = k;
      KINDS.forEach(function (x) { if (x[0] === k) out = x[1]; });
      return out;
    }
    function bookWord(b) { return b === 'pub' ? '公用' : '专属'; }
    function vkey() { return st.book + '|' + st.kind; }
    function pickGid() {
      var v = gids[vkey()];
      gid = typeof v === 'string' ? v : '';
    }
    function saveView() {
      libViewSet(VIEW_KEY, { kind: st.kind, src: st.src, book: st.book, gids: gids });
    }
    function syncGid() {
      if (st.src !== 'mine') return;
      var gs = XZ.dlGroups(st.book, st.kind, cid);
      var hit = false;
      gs.forEach(function (g) { if (g.id === gid) hit = true; });
      if (!hit) gid = gs.length ? gs[0].id : '';
      if (gid) gids[vkey()] = gid;
      else delete gids[vkey()];
    }
    pickGid();

    XZ.sheet('日程字卡库',
      '<p class="hint">这些字卡只给「' + XZ.esc(XZ.contactName(cid)) + '」的日程抽着用——' +
      '在哪里、在做什么、想对你说各抽一条，拼成一条日程。' +
      '系统预设是公用的；自己添的可以收在公用或专属。不会进聊天回话的池子。</p>' +
      '<div class="dl-tagrow"><span class="dl-taglab">用途</span><div class="seg" id="libUse">' +
      '<button type="button" data-u="dl" class="on">日程</button>' +
      '<button type="button" data-u="st">状态</button></div></div>' +
      '<div class="dl-tagrow"><span class="dl-taglab">分类</span><div class="seg" id="dlKinds"></div></div>' +
      '<div class="dl-tagrow"><span class="dl-taglab">来源</span><div class="seg" id="dlSrc"></div></div>' +
      '<div class="dl-tagrow"><span class="dl-taglab">归属</span><div class="seg" id="dlBooks"></div></div>' +
      '<div class="lib-searchbox"><input class="input" id="dlSearch" type="text" ' +
      'placeholder="搜这一类的字（系统预设／我的添加）" aria-label="搜日程字卡"></div>' +
      '<p class="dl-warn" id="dlWarn" hidden></p>' +
      '<div id="dlPane"></div>' +
      '<div id="dlResults" class="dl-results" hidden></div>' +
      '<div class="row"><span class="k">现在这一位的日程<small>当场换一条，旧的落进日程记录</small></span>' +
      '<button class="pbtn ghost" id="dlbRoll" type="button">换 一 条</button></div>',
      function (bd) {
        var pane = bd.querySelector('#dlPane');
        var resultsEl = bd.querySelector('#dlResults');
        var warnEl = bd.querySelector('#dlWarn');
        var searchEl = bd.querySelector('#dlSearch');
        var editing = -1;

        /* 顶部「用途」tag：切到状态册换一个整页面板（两册存档各归各的）。 */
        bd.querySelectorAll('#libUse [data-u]').forEach(function (b) {
          b.addEventListener('click', function () {
            if (b.getAttribute('data-u') === 'st') XZ.openMiscLib('status', back);
          });
        });

        function bindTabs(host, attr, act) {
          host.querySelectorAll('[' + attr + ']').forEach(function (b) {
            b.addEventListener('click', function () { act(b.getAttribute(attr)); });
          });
        }

        function paintKinds() {
          var el = bd.querySelector('#dlKinds');
          el.innerHTML = KINDS.map(function (p) {
            var n = XZ.dlPoolOf(p[0], cid).length;
            return '<button type="button" data-k="' + p[0] + '"' + (st.kind === p[0] ? ' class="on"' : '') + '>' +
              p[1] + '<i>' + n + '</i></button>';
          }).join('');
          bindTabs(el, 'data-k', function (v) {
            if (v === st.kind) return;
            st.kind = v;
            pickGid();
            editing = -1;
            paint();
          });
        }

        function paintSrc() {
          var el = bd.querySelector('#dlSrc');
          var p = XZ.dlPreset();
          var list = XZ.DL_DEF[st.kind] || [];
          var sysN = p.use === false ? 0 : list.length - (p.off[st.kind] || []).length;
          var mineN = XZ.dlCards('pub', st.kind, cid).length + XZ.dlCards('own', st.kind, cid).length;
          el.innerHTML =
            '<button type="button" data-s="sys"' + (st.src === 'sys' ? ' class="on"' : '') + '>系统预设<i>' + sysN + '</i></button>' +
            '<button type="button" data-s="mine"' + (st.src === 'mine' ? ' class="on"' : '') + '>我的添加<i>' + mineN + '</i></button>';
          bindTabs(el, 'data-s', function (v) {
            if (v === st.src) return;
            st.src = v;
            st.book = v === 'sys' ? 'pub' : 'own';
            pickGid();
            editing = -1;
            paint();
          });
        }

        function paintBooks() {
          var el = bd.querySelector('#dlBooks');
          el.innerHTML =
            '<button type="button" data-b="pub"' + (st.book === 'pub' ? ' class="on"' : '') + '>公用</button>' +
            '<button type="button" data-b="own"' + (st.book === 'own' ? ' class="on"' : '') + '>专属</button>';
          bindTabs(el, 'data-b', function (v) {
            if (v === 'pub' && st.src === 'sys') return;
            if (v === 'own') st.src = 'mine';
            if (v === st.book && st.src === 'mine') return;
            st.book = v;
            pickGid();
            editing = -1;
            paint();
          });
        }

        function paintSys() {
          var list = XZ.DL_DEF[st.kind] || [];
          var p = XZ.dlPreset();
          var use = p.use !== false;
          var off = p.off[st.kind] || [];
          var onN = list.length - off.length;
          var allOff = list.length > 0 && off.length >= list.length;
          pane.innerHTML =
            '<div class="dm-sec">系 统 预 设 <small>公用 · ' + list.length + ' 句</small></div>' +
            '<div class="row stg-userow"><span class="k">使用系统预设字卡' +
            '<small>关掉后预设这些句子都不参与日程抽取，单句的开关会留着</small></span>' +
            '<label class="stg-sw"><input type="checkbox" class="sw" id="dlPresetUse"' + (use ? ' checked' : '') +
            ' aria-label="使用系统预设字卡"></label></div>' +
            '<div class="stg-head"><div class="stg-name-ro">' + kindName(st.kind) + '</div>' +
            '<div class="lib-gmeta"><span>' + onN + ' / ' + list.length + ' 句</span><span class="sp"></span>' +
            '<button class="set" type="button" id="dlKindAll">' + (allOff ? '本类全开' : '本类全关') + '</button>' +
            '<span>系统预设 · 只读</span></div></div>' +
            '<div class="pf-lib dl-syslist' + (use ? '' : ' is-off') + '">' +
            list.map(function (s, i) {
              var on = off.indexOf(s) < 0;
              return '<div class="pf-lib-row stg-pr' + (on ? '' : ' off') + '">' +
                '<span class="t">' + XZ.esc(s) + '</span>' +
                '<input type="checkbox" class="sw" data-pi="' + i + '"' + (on ? ' checked' : '') +
                ' aria-label="这一句参与抽取"></div>';
            }).join('') +
            '</div>' +
            '<p class="hint">系统预设是公用的，不能删改；不想让哪一句参与抽取，把右边的开关关掉就行。要添自己的话，把「来源」切到「我的添加」。</p>';

          pane.querySelector('#dlKindAll').addEventListener('click', function () {
            XZ.dlPresetKindSet(st.kind, allOff);
            paint();
          });
          pane.querySelector('#dlPresetUse').addEventListener('change', function () {
            XZ.dlPresetSet(this.checked);
            paint();
          });
          pane.querySelectorAll('input[data-pi]').forEach(function (inp) {
            inp.addEventListener('change', function () {
              var i = Number(inp.dataset.pi);
              XZ.dlPresetCardSet(st.kind, list[i], inp.checked);
              paint();
            });
          });
        }

        function paintMine() {
          syncGid();
          var gs = XZ.dlGroups(st.book, st.kind, cid);
          var g = null;
          gs.forEach(function (x) { if (x.id === gid) g = x; });
          if (editing >= 0 && (!g || editing >= g.cards.length)) editing = -1;
          var html = '<div class="dm-sec">我 的 添 加 <small>' + bookWord(st.book) + ' · ' +
            (st.book === 'pub' ? '所有联系人都抽得到' : '只给「' + XZ.esc(XZ.contactName(cid)) + '」') + '</small></div>' +
            '<div class="stg-groups" id="dlGroups">' +
            gs.map(function (x) {
              return '<button type="button" class="pk-chip' + (x.id === gid ? ' on' : '') + '" data-g="' + XZ.esc(x.id) + '">' +
                XZ.esc(x.name) + '<i>' + x.cards.length + '</i></button>';
            }).join('') +
            '<button type="button" class="pk-chip stg-new" id="dlNewGrp" title="新建一组">＋ 新组</button></div>';
          if (g) {
            html += '<div class="stg-head" id="dlGroupHead">' +
              '<input class="lib-name" id="dlGroupName" value="' + XZ.esc(g.name) + '" maxlength="24" aria-label="分组名">' +
              '<div class="lib-gmeta"><span>' + g.cards.length + ' 句</span><span class="sp"></span>' +
              '<button class="set" type="button" id="dlGroupDel">删掉这一组</button></div></div>' +
              '<div class="dl-chiplist">' +
              (g.cards.length
                ? g.cards.map(function (s, i) {
                  if (i === editing) {
                    return '<span class="dl-chip editing">' +
                      '<input class="dl-chip-in" id="dlChipIn" value="' + XZ.esc(s) + '" maxlength="60" aria-label="改这一句">' +
                      '<button class="dl-chip-ok" type="button" data-act="ok" aria-label="存下">✓</button>' +
                      '<button class="dl-chip-del" type="button" data-act="cancel" aria-label="取消">×</button></span>';
                  }
                  return '<span class="dl-chip">' +
                    '<button class="dl-chip-t" type="button" data-edit="' + i + '" title="点一下改这一句">' + XZ.esc(s) + '</button>' +
                    '<button class="dl-chip-del" type="button" data-i="' + i + '" aria-label="删掉">×</button></span>';
                }).join('')
                : '<p class="dm-empty">这一组还没有字卡，下面添几句。</p>') +
              '</div>';
          } else {
            html += '<p class="dm-empty">这个分类下还没有分组。点上面的「＋ 新组」建一组，或直接在下面添一句——会自动收进「常用」。</p>';
          }
          html += '<label class="field"><span>' + (g ? '加到「' + XZ.esc(g.name) + '」（一行一条）' : '添几句（一行一条）') + '</span>' +
            '<textarea class="input" id="dlNew" rows="3" placeholder="' + PH[st.kind] + '"></textarea></label>' +
            '<button class="pbtn wide" id="dlbAdd" type="button">添 上 去</button>';
          pane.innerHTML = html;

          function saveEdit() {
            var input = pane.querySelector('#dlChipIn');
            var v = input ? input.value.trim() : '';
            if (!v) { XZ.toast('先写一句再存。'); return; }
            if (g) XZ.dlSetAt(st.book, st.kind, g.id, editing, v, cid);
            editing = -1;
            paint();
          }

          pane.querySelectorAll('#dlGroups [data-g]').forEach(function (b) {
            b.addEventListener('click', function () {
              gid = b.dataset.g;
              gids[vkey()] = gid;
              editing = -1;
              paint();
            });
          });
          pane.querySelector('#dlNewGrp').addEventListener('click', function () {
            var x = XZ.dlNewGroup(st.book, st.kind, '新分组', cid);
            gid = x.id;
            gids[vkey()] = gid;
            editing = -1;
            paint();
            var n = pane.querySelector('#dlGroupName');
            if (n) { n.focus(); n.select(); }
          });
          if (g) {
            var nameEl = pane.querySelector('#dlGroupName');
            nameEl.addEventListener('change', function () {
              XZ.dlSetGroup(st.book, st.kind, g.id, { name: nameEl.value }, cid);
              paint();
            });
            nameEl.addEventListener('keydown', function (e) {
              if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); nameEl.blur(); }
            });
            pane.querySelector('#dlGroupDel').addEventListener('click', function () {
              XZ.confirm({
                title: '删掉这一组',
                body: '「' + g.name + '」这一组连同里面 ' + g.cards.length + ' 句一起没了。',
                okText: '删 掉', danger: true
              }).then(function (yes) {
                if (!yes) return;
                XZ.dlDelGroup(st.book, st.kind, g.id, cid);
                gid = '';
                delete gids[vkey()];
                editing = -1;
                paint();
              });
            });
            pane.querySelectorAll('[data-edit]').forEach(function (b) {
              b.addEventListener('click', function () {
                editing = Number(b.dataset.edit);
                paint();
                var inp = pane.querySelector('#dlChipIn');
                if (inp) { inp.focus(); inp.select(); }
              });
            });
            pane.querySelectorAll('.dl-chip-del[data-i]').forEach(function (b) {
              b.addEventListener('click', function () {
                XZ.dlDelAt(st.book, st.kind, g.id, Number(b.dataset.i), cid);
                editing = -1;
                paint();
              });
            });
            var okB = pane.querySelector('[data-act="ok"]');
            if (okB) okB.addEventListener('click', saveEdit);
            var cancelB = pane.querySelector('[data-act="cancel"]');
            if (cancelB) cancelB.addEventListener('click', function () { editing = -1; paint(); });
            var ein = pane.querySelector('#dlChipIn');
            if (ein) ein.addEventListener('keydown', function (e) {
              if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); saveEdit(); }
              else if (e.key === 'Escape') { e.preventDefault(); editing = -1; paint(); }
            });
          }
          pane.querySelector('#dlbAdd').addEventListener('click', function () {
            var ta = pane.querySelector('#dlNew');
            var n = XZ.dlAddTo(st.book, st.kind, gid, ta.value, cid);
            if (!n) {
              XZ.toast('没有添上新的（重复、空行，或系统预设里已经有这一句）。');
              return;
            }
            if (!gid) {
              gid = XZ.dlGroups(st.book, st.kind, cid)[0].id;
              gids[vkey()] = gid;
            }
            editing = -1;
            XZ.toast('添上了 ' + n + ' 条。');
            paint();
          });
        }

        /* 空池提示：三类各抽一条才拼得成日程，哪一类空了都明说，并给两枚动作。 */
        function paintWarn() {
          var el = warnEl;
          var miss = XZ.dlMissing(cid);
          if (!miss.length || q) { el.hidden = true; el.innerHTML = ''; return; }
          var p = XZ.dlPreset();
          var names = miss.map(kindName);
          var who = miss.length === 3 ? '三类都' : names.join('、') + (miss.length === 2 ? '这两类' : '这一类');
          var why = p.use === false ? '系统预设总闸关着'
            : (miss.length === 1 ? '系统预设这一类全关了' : '系统预设这几类全关了');
          el.innerHTML = '<span class="dl-warn-tx">现在抽不出日程：' + XZ.esc(who) +
            '没有可抽的卡——' + XZ.esc(why) + '，公用和专属两本里也没有。</span>' +
            '<span class="dl-warn-acts">' +
            '<button type="button" data-w="add">去添一句</button>' +
            '<button type="button" data-w="preset">把预设打开</button></span>';
          el.hidden = false;
          el.querySelector('[data-w="add"]').addEventListener('click', function () {
            if (miss.indexOf(st.kind) < 0) st.kind = miss[0];
            st.src = 'mine';
            st.book = 'own';
            pickGid();
            editing = -1;
            paint();
            var ta = pane.querySelector('#dlNew');
            if (ta) {
              ta.focus();
              try { ta.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {}
            }
          });
          el.querySelector('[data-w="preset"]').addEventListener('click', function () {
            XZ.dlPresetSet(true);
            miss.forEach(function (k) { XZ.dlPresetKindSet(k, true); });
            paint();
          });
        }

        function showPane() {
          pane.hidden = false;
          resultsEl.hidden = true;
        }

        /* 搜卡：当前来源 ＋ 当前这一类（系统预设按整类、我的添加按当前书）。 */
        function searchRows() {
          var ql = q.toLowerCase();
          var out = [];
          if (st.src === 'sys') {
            var p = XZ.dlPreset();
            var off = p.off[st.kind] || [];
            (XZ.DL_DEF[st.kind] || []).forEach(function (s) {
              if (s.toLowerCase().indexOf(ql) < 0) return;
              out.push({ text: s, src: 'sys', book: 'pub',
                tag: '系统' + ((p.use === false || off.indexOf(s) >= 0) ? ' · 已关' : '') });
            });
          } else {
            XZ.dlGroups(st.book, st.kind, cid).forEach(function (g) {
              g.cards.forEach(function (s) {
                if (s.toLowerCase().indexOf(ql) < 0) return;
                out.push({ text: s, src: 'mine', book: st.book, gid: g.id,
                  tag: (st.book === 'pub' ? '公用' : '专属') + ' · ' + g.name });
              });
            });
          }
          return out;
        }

        function renderSearch() {
          pane.hidden = true;
          warnEl.hidden = true;
          resultsEl.hidden = false;
          var list = searchRows();
          if (!list.length) {
            resultsEl.innerHTML = '<p class="dm-empty">没有找到「' + XZ.esc(q) + '」。</p>';
            return;
          }
          resultsEl.innerHTML = '<div class="dm-sec">搜 到 <small>' + list.length + ' 句</small></div>' +
            '<div class="pf-lib">' + list.map(function (r, i) {
              return '<button type="button" class="dl-srow" data-i="' + i + '">' +
                '<span class="t">' + libHi(r.text, q) + '</span>' +
                '<span class="dl-stag">' + XZ.esc(r.tag) + '</span></button>';
            }).join('') + '</div>';
          resultsEl.querySelectorAll('.dl-srow').forEach(function (b) {
            b.addEventListener('click', function () {
              var r = list[Number(b.dataset.i)];
              if (!r) return;
              q = '';
              searchEl.value = '';
              if (r.src === 'sys') {
                st.src = 'sys';
                st.book = 'pub';
              } else {
                st.src = 'mine';
                st.book = r.book;
                gid = r.gid;
              }
              editing = -1;
              paint();
              libFlash(bd, r.text);
            });
          });
        }

        function paint() {
          paintKinds();
          paintSrc();
          paintBooks();
          if (q) { renderSearch(); saveView(); return; }
          showPane();
          if (st.src === 'sys') paintSys(); else paintMine();
          paintWarn();
          saveView();
        }

        bd.querySelector('#dlbRoll').addEventListener('click', function () {
          var miss = XZ.dlMissing(cid);
          if (miss.length) {
            XZ.toast('现在抽不出日程：' + miss.map(kindName).join('、') + '还没有可抽的卡。');
            return;
          }
          XZ.dlRefresh(cid, false);
          XZ.toast('换了一条日程。');
        });
        searchEl.addEventListener('input', function () {
          q = String(this.value || '').trim();
          if (q) renderSearch(); else paint();
        });
        paint();
      },
      back ? { onClose: back, full: true } : { full: true }
    );
  };

  /* ---------- 装扮权限（2026-11-19 三改，抽屉「这一位」组的整页面板） ----------
     总闸（概率/间隔）＋六项装饰池，顶部三枚页签（dk-tabs）分家：
     「TA 的」＝头像/昵称；「我 的」＝TA 给我换头像/昵称（mochi 同款互动，meAva/meNick，
     池子与授权跟 TA 那半完全对称，镜像落在 contacts[i].me）；
     「气泡 · 背景」＝色板 + 自定义 CSS 方案池（bub.pool {n,css}，TA 随机切）+ 背景池。
     判定全在 core（XZ.decoTick/decoChange）。页签状态存 root.dataset.dkTab——
     面板开着时 xz:data 来了就地重画，别把人切回第一页。
     池子里的真图只存本机（idb: 钥匙），面板里走 XZ.media.url 取回缩略图。 */
  function paneDeco(root, cid) {
    var taW = XZ.taWordOf(cid);
    var tab = root.dataset.dkTab || 'ta';
    function permBox(id, on, verb) {
      return '<label class="dk-perm"><input type="checkbox" class="sw" id="' + id + '"' +
        (on ? ' checked' : '') + '><span>允许' + XZ.esc(taW) + (verb || '自己换') + '</span></label>';
    }
    function sec(t) { return '<div class="dm-sec">' + t + '</div>'; }
    /* 缩略图格子：idb: 钥匙异步取回；内联（本机存不下时退回的）当场给 src。 */
    function thumbCell(v, sel, i) {
      var img = XZ.isIdbKey(v)
        ? '<img alt="" data-ref="' + XZ.esc(v.slice(XZ.IDB_PREFIX.length)) + '">'
        : '<img alt="" src="' + XZ.esc(v) + '">';
      return '<span class="dk-cell dk-thumb' + (sel ? ' sel' : '') + '">' +
        '<button class="dk-use" type="button" data-i="' + i + '" aria-label="现在就用这张">' + img + '</button>' +
        '<button class="dk-x" type="button" data-i="' + i + '" aria-label="从池子里删掉">×</button></span>';
    }
    function textCell(v, sel, i) {
      return '<span class="dk-cell' + (sel ? ' sel' : '') + '">' +
        '<button class="dk-use" type="button" data-i="' + i + '">' + XZ.esc(v) + '</button>' +
        '<button class="dk-x" type="button" data-i="' + i + '" aria-label="删掉">×</button></span>';
    }
    /* 方案格：bub.at 存下标，选中判断跟字符串池不同构；title 里带原文好核对。 */
    function schemeCell(s, sel, i) {
      return '<span class="dk-cell' + (sel ? ' sel' : '') + '">' +
        '<button class="dk-use" type="button" data-i="' + i + '" title="' + XZ.esc(s.css) + '">' + XZ.esc(s.n) + '</button>' +
        '<button class="dk-x" type="button" data-i="' + i + '" aria-label="删掉">×</button></span>';
    }
    function schemePool(bub) {
      return bub.pool.length
        ? bub.pool.map(function (s, i) { return schemeCell(s, i === bub.at, i); }).join('')
        : '<p class="dm-empty">还没有方案。写一段 CSS 存进来，' + taW + '就能随机换着用。</p>';
    }
    function poolBox(id, item, empty, cellFn) {
      var b = XZ.decoOf(cid)[item];
      var html = b.pool.length
        ? b.pool.map(function (v, i) { return cellFn(v, v === b.at, i); }).join('')
        : '<p class="dm-empty">' + empty + '</p>';
      return '<div class="dk-pool" id="' + id + 'Pool">' + html + '</div>';
    }

    function paint() {
      var d = XZ.decoOf(cid);
      var cfg = XZ.decoCfg();
      var c = XZ.contact(cid);
      var mine = XZ.meOf ? XZ.meOf(cid) : { name: '', avatar: '' };
      var L = XZ.LOOK || { ta: [], radius: [] };
      root.innerHTML =
        '<div class="dk-hero">' +
        '<div class="row"><span class="k">' + XZ.esc(taW) + '会自己换装扮<small>隔一阵掷一次；中了从你授权的那几项里挑一样换，聊天里会留一行</small></span>' +
        '<input type="checkbox" class="sw" id="dkOn"' + (cfg.on ? ' checked' : '') + '></div>' +
        '<div class="row"><span class="k">换装概率<small>每次钟响掷一次；0＝从不</small></span>' +
        '<div class="num"><input class="input" id="dkPct" type="number" min="0" max="100" value="' + cfg.pct + '"><span>%</span></div></div>' +
        '<div class="row"><span class="k">换装间隔<small>两次钟之间的随机区间（分钟）</small></span>' +
        '<div class="num"><input class="input" id="dkMin" type="number" min="1" max="1440" value="' + cfg.minMin + '">' +
        '<span>~</span><input class="input" id="dkMax" type="number" min="1" max="1440" value="' + cfg.maxMin + '"><span>分</span></div></div>' +
        '<div class="dk-testrow"><button class="pbtn ghost" id="dkTest" type="button">现在让' + XZ.esc(taW) + '换一样</button>' +
        '<small class="hint">跳过概率当场换；哪一项都得先有两个选择、并开了权限</small></div>' +
        '</div>' +

        '<div class="dk-tabs" role="tablist" aria-label="装扮分类">' +
        [['ta', 'TA 的'], ['me', '我 的'], ['bub', '气泡 · 背景']].map(function (t) {
          return '<button class="dk-tab' + (tab === t[0] ? ' on' : '') + '" type="button" data-tab="' + t[0] + '" role="tab" aria-selected="' + (tab === t[0]) + '">' + t[1] + '</button>';
        }).join('') + '</div>' +

        (tab === 'ta' ?
        sec('头 像') +
        '<div class="dk-item">' +
        '<div class="dk-head"><span class="dk-cur" id="dkAvaCur"></span>' + permBox('dkAvaOn', d.ava.on) + '</div>' +
        poolBox('dkAva', 'ava', '池子还空着。传至少两张，' + taW + '才有得换。', thumbCell) +
        '<div class="dk-addrow">' +
        '<input type="file" id="dkAvaFile" accept="image/*" multiple hidden>' +
        '<button class="pbtn ghost" id="dkAvaAdd" type="button">＋ 传头像（可多选）</button>' +
        '<small class="hint">压到 240px 存本机；一次可以选多张；点缩略图＝现在就用这张</small>' +
        '</div></div>' +

        sec('昵 称') +
        '<div class="dk-item">' +
        '<div class="dk-head"><span class="dk-cur" id="dkNickCur"></span>' + permBox('dkNickOn', d.nick.on) + '</div>' +
        poolBox('dkNick', 'nick', '想让他叫的名字，先写进来一两个。', textCell) +
        '<div class="dk-addrow dk-batchrow">' +
        '<textarea class="input dk-batch" id="dkNickIn" rows="3" placeholder="一行一个昵称，想添几个就写几行…"></textarea>' +
        '<button class="pbtn ghost" id="dkNickAdd" type="button">批量添加</button>' +
        '<small class="hint">一行一个；空行、重名自动跳过，超过 16 字的那行不添。Ctrl/⌘ + Enter 也能添</small></div>' +
        '</div>' : '') +

        (tab === 'me' ?
        /* mochi 同款互动（2026-11-19）：TA 给「我」换头像/昵称——授权 + 池子 + 掷签，
           与 TA 那半对称；想自己动手仍走联系人编辑或点池子里的格子。 */
        sec('我 · 头 像') +
        '<div class="dk-item">' +
        '<div class="dk-head"><span class="dk-cur" id="dkMeAvaCur"></span>' + permBox('dkMeAvaOn', d.meAva.on, '给我换') + '</div>' +
        poolBox('dkMeAva', 'meAva', '想让他给你用的头像，先传两张进来。', thumbCell) +
        '<div class="dk-addrow">' +
        '<input type="file" id="dkMeAvaFile" accept="image/*" multiple hidden>' +
        '<button class="pbtn ghost" id="dkMeAvaAdd" type="button">＋ 传头像（可多选）</button>' +
        '<small class="hint">压到 240px 存本机；一次可以选多张；点缩略图＝现在就用这张</small>' +
        '</div></div>' +

        sec('我 · 昵 称') +
        '<div class="dk-item">' +
        '<div class="dk-head"><span class="dk-cur" id="dkMeNickCur"></span>' + permBox('dkMeNickOn', d.meNick.on, '给我换') + '</div>' +
        poolBox('dkMeNick', 'meNick', '想让他叫你的名字，先写进来两个。', textCell) +
        '<div class="dk-addrow dk-batchrow">' +
        '<textarea class="input dk-batch" id="dkMeNickIn" rows="3" placeholder="一行一个昵称，想添几个就写几行…"></textarea>' +
        '<button class="pbtn ghost" id="dkMeNickAdd" type="button">批量添加</button>' +
        '<small class="hint">一行一个；空行、重名自动跳过，超过 16 字的那行不添。Ctrl/⌘ + Enter 也能添</small></div>' +
        '</div>' : '') +

        (tab === 'bub' ?
        sec('气 泡') +
        '<div class="dk-item">' +
        '<div class="dk-head"><span class="dk-cur" id="dkBubCur"></span>' + permBox('dkBubOn', d.bub.on) + '</div>' +
        '<div class="dk-sub">颜色</div>' +
        '<div class="dk-pool" id="dkBubTa">' + (L.ta || []).map(function (o, i) {
          return '<button class="dk-chip' + (d.bub.ta === i ? ' sel' : '') + '" type="button" data-ta="' + i + '">' +
            '<i style="background:' + (o.bg ? XZ.esc(o.bg) : 'transparent') + '"></i>' + XZ.esc(o.n) + '</button>';
        }).join('') + '</div>' +
        '<div class="dk-sub">圆角</div>' +
        '<div class="dk-pool" id="dkBubRad">' + (L.radius || []).map(function (o, i) {
          return '<button class="dk-chip' + (d.bub.radius === i ? ' sel' : '') + '" type="button" data-rad="' + i + '">' + XZ.esc(o.n) + '</button>';
        }).join('') + '</div>' +
        '<div class="dk-sub">自定义 CSS 方案</div>' +
        '<div class="dk-pool" id="dkBubCssPool">' + schemePool(d.bub) + '</div>' +
        '<div class="dk-addrow dk-css">' +
        '<input class="input" id="dkBubNameIn" maxlength="12" placeholder="方案名（可空）">' +
        '<textarea class="input" id="dkBubCssIn" rows="4" placeholder=".msg-bubble{border-radius:18px;border:1px solid #d9c8b4}&#10;.msg.msg-out .msg-bubble{background:#f7e9d8}"></textarea>' +
        '<button class="pbtn ghost" id="dkBubCssAdd" type="button">存 一 套</button>' +
        '<small class="hint">写普通 CSS 就行，保存时自动包进 .cx 只染这本聊天的气泡；点方案名＝现在就用这套；开了上面的允许，' + taW + '就在方案间随机切</small>' +
        '</div>' +
        '<small class="hint">色板 0 号「随主题」＝跟「聊天美化」那一套走；方案在用时盖过色板</small>' +
        '</div>' +

        sec('背 景') +
        '<div class="dk-item">' +
        '<div class="dk-head"><span class="dk-cur" id="dkBgCur"></span>' + permBox('dkBgOn', d.bg.on) + '</div>' +
        poolBox('dkBg', 'bg', '还一张都没有。挑几张照片备着，' + taW + '想换的时候才换得动。', thumbCell) +
        '<div class="dk-addrow">' +
        '<input type="file" id="dkBgFile" accept="image/*" multiple hidden>' +
        '<button class="pbtn ghost" id="dkBgAdd" type="button">＋ 传背景（可多选）</button>' +
        (d.bg.at ? '<button class="pbtn ghost" id="dkBgOff" type="button">不再用这一张</button>' : '') +
        '<small class="hint">一次可以选多张；只染这一位的聊天页；空着＝用「聊天美化」里那张</small>' +
        '</div></div>' : '');

      /* 当前值一行（页签藏着的那半没有这些节点，先问有没有再写） */
      var el;
      el = root.querySelector('#dkAvaCur');
      if (el) el.innerHTML = '现在用着：' +
        (c.avatar ? '<img class="dk-curava" src="' + XZ.esc(c.avatar) + '" alt="">' : XZ.face());
      el = root.querySelector('#dkNickCur');
      if (el) el.textContent = '现在叫「' + (c.name || '联系人') + '」';
      el = root.querySelector('#dkBgCur');
      if (el) el.textContent = d.bg.at ? taW + '挑了池子里的一张' : '用「聊天美化」里那张';
      el = root.querySelector('#dkMeAvaCur');
      if (el) el.innerHTML = '现在用着：' +
        (mine.avatar ? '<img class="dk-curava" src="' + XZ.esc(mine.avatar) + '" alt="">' : XZ.face());
      el = root.querySelector('#dkMeNickCur');
      if (el) el.textContent = mine.name ? '现在叫「' + mine.name + '」' : '现在还叫「我」';
      el = root.querySelector('#dkBubCur');
      if (el) el.textContent = (d.bub.at >= 0 && d.bub.pool[d.bub.at])
        ? '现在用方案「' + d.bub.pool[d.bub.at].n + '」' : '用色板那套';

      /* 真图缩略图取回（XZ.media.url 带 objectURL 缓存） */
      root.querySelectorAll('.dk-pool img[data-ref]').forEach(function (img) {
        /* 懒加载（2026-11-19，与聊天页同一批口径）：属性在 src 之前挂才生效。 */
        img.loading = 'lazy';
        img.decoding = 'async';
        var key = img.getAttribute('data-ref');
        if (key) XZ.media.url(key).then(function (u) { if (u) img.src = u; }).catch(function () {});
      });
      bind();
    }

    function bind() {
      var q = function (s) { return root.querySelector(s); };
      /* 总闸 */
      q('#dkOn').addEventListener('change', function (e) {
        XZ.data.settings.deco.on = e.target.checked;
        XZ.save();
        XZ.toast(e.target.checked ? taW + '会自己换装扮了' : '收回了：' + taW + '不再自己换');
      });
      function numBind(sel, key, lo, hi) {
        var el = q(sel);
        if (!el) return;
        el.addEventListener('change', function (e) {
          var v = Number(e.target.value);
          var s = XZ.data.settings.deco;
          s[key] = isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : lo;
          XZ.decoCfg();   /* 规整（maxMin ≥ minMin 等），存规整后的那一份 */
          XZ.save();
        });
      }
      numBind('#dkPct', 'pct', 0, 100);
      numBind('#dkMin', 'minMin', 1, 1440);
      numBind('#dkMax', 'maxMin', 1, 1440);
      /* 现在换一样（mailTest 同口径：跳过概率与额度，看的是机制通不通） */
      q('#dkTest').addEventListener('click', function () {
        XZ.decoChange(cid).then(function (item) {
          XZ.toast(item
            ? ({ ava: taW + '换了一枚头像', nick: taW + '换了昵称',
                bub: taW + '给气泡换了个样子', bg: taW + '换了张背景',
                meAva: taW + '给你换了一枚头像', meNick: taW + '改了你的昵称' })[item]
            : '还没得换：给一项至少两个选择，并开上权限');
          if (!item) return;
        });
      });
      /* 逐项授权 */
      var PERM = { dkAvaOn: 'ava', dkNickOn: 'nick', dkBubOn: 'bub', dkBgOn: 'bg',
        dkMeAvaOn: 'meAva', dkMeNickOn: 'meNick' };
      Object.keys(PERM).forEach(function (id) {
        var el = q('#' + id);
        if (el) el.addEventListener('change', function (e) {
          XZ.decoOf(cid)[PERM[id]].on = e.target.checked;
          XZ.save();
        });
      });
      /* 池子：点格用、× 删（成功那一下 xz:data 会替我们重画，别双画）。 */
      function poolBind(id, item) {
        var box = q('#' + id + 'Pool');
        if (!box) return;
        box.addEventListener('click', function (ev) {
          var use = ev.target.closest ? ev.target.closest('.dk-use') : null;
          var del = !use && ev.target.closest ? ev.target.closest('.dk-x') : null;
          if (!use && !del) return;
          var i = Number((use || del).dataset.i);
          if (del) {
            XZ.decoPoolDel(cid, item, i);
            paint();
          } else {
            /* 方案在用时再点它＝退回色板那套（decoUse i<0 的口径）。 */
            var useIdx = (item === 'bub' && XZ.decoOf(cid).bub.at === i) ? -1 : i;
            XZ.decoUse(cid, item, useIdx).then(function (ok) {
              if (!ok) { XZ.toast('这张图找不着了，删掉再传一张吧。'); paint(); }
            });
          }
        });
      }
      poolBind('dkAva', 'ava');
      poolBind('dkNick', 'nick');
      poolBind('dkBg', 'bg');
      poolBind('dkMeAva', 'meAva');
      poolBind('dkMeNick', 'meNick');
      poolBind('dkBubCss', 'bub');
      /* 文本批量添加（2026-11-20）：一行一个，空行/重名/超长跳过；按行串行写入，
         最后报一笔总账。textarea 里的 Enter 还是换行，Ctrl/⌘+Enter 也能添。 */
      function addBind(id, item, maxLen, label) {
        var inp = q('#' + id + 'In');
        var btn = q('#' + id + 'Add');
        if (!inp || !btn) return;
        function add() {
          var b = XZ.decoOf(cid)[item];
          var seen = {}, vals = [], dropped = 0;
          String(inp.value || '').split(/\r\n|\r|\n/).forEach(function (line) {
            var v = line.trim();
            if (!v) return;
            if (v.length > maxLen || b.pool.indexOf(v) >= 0 || seen[v]) { dropped++; return; }
            seen[v] = 1;
            vals.push(v);
          });
          var room = Math.max(0, XZ.DECO_MAX - b.pool.length);
          if (vals.length > room) { dropped += vals.length - room; vals = vals.slice(0, room); }
          if (!vals.length) {
            XZ.toast(inp.value.trim() ? '没有新的可添：空行、重名或超过 ' + maxLen + ' 字的跳过了。' : '一行写一个' + label + '再添。');
            return;
          }
          var ok = 0, chain = Promise.resolve();
          vals.forEach(function (v) {
            chain = chain.then(function () {
              return XZ.decoPoolAdd(cid, item, v).then(function (ref) { if (ref) ok++; });
            });
          });
          chain.then(function () {
            XZ.toast('添了 ' + ok + ' 个' + label + (dropped ? '，跳过 ' + dropped + ' 行' : ''));
            paint();
          });
        }
        btn.addEventListener('click', add);
        inp.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); }
        });
      }
      addBind('dkNick', 'nick', 16, '昵称');
      addBind('dkMeNick', 'meNick', 16, '昵称');
      /* 图片批量上传（2026-11-20 修）：头像/我的头像走 240px 档，背景走「铺多大」档。
         旧写法并行压图、等所有回调到齐才落库：一批里只要有一张解不开（HEIC、坏文件、
         浏览器不支持的编码），那张的回调永远不来 ⇒ 整批一张都不进池，看着就是「传不上去」。
         现在一张一张串行处理，每张独立成败（readImage/readImageScaled 都带 onErr），
         坏图跳过并计数，好图照常落库，最后报一笔总账。 */
      function batchBind(fileSel, addSel, item, label, scaled) {
        var fileEl = q(fileSel), addEl = q(addSel);
        if (!fileEl || !addEl) return;
        addEl.addEventListener('click', function () { fileEl.click(); });
        fileEl.addEventListener('change', function () {
          var fs = Array.prototype.slice.call(this.files || []);
          if (!fs.length) return;
          var ok = 0, fail = 0, chain = Promise.resolve();
          fs.forEach(function (f) {
            chain = chain.then(function () {
              return new Promise(function (done) {
                function got(url) {
                  if (!url) { fail++; done(); return; }
                  XZ.decoPoolAdd(cid, item, url).then(function (ref) {
                    ref ? ok++ : fail++;
                    done();
                  }, function () { fail++; done(); });
                }
                function bad() { fail++; done(); }
                try {
                  if (scaled) XZ.readImageScaled(f, XZ.picPx('chuanxun'), got, bad);
                  else XZ.readImage(f, got, bad);
                } catch (e) { bad(); }
              });
            });
          });
          chain.then(function () {
            XZ.toast(ok ? '添了 ' + ok + ' 张' + label + (fail ? '，' + fail + ' 张没读出来/存不下' : '')
              : '这些图都读不出来或存不下，换几张试试。');
            paint();
          });
          this.value = '';   /* 同一批想再选时能重新触发 change */
        });
      }
      batchBind('#dkAvaFile', '#dkAvaAdd', 'ava', '头像', false);
      batchBind('#dkMeAvaFile', '#dkMeAvaAdd', 'meAva', '头像', false);
      /* 气泡 CSS 方案入池（文本不落本机；名字留空 decoBubAdd 自己编号）。 */
      var cssAdd = q('#dkBubCssAdd');
      if (cssAdd) cssAdd.addEventListener('click', function () {
        var cssEl = q('#dkBubCssIn');
        var css = cssEl ? cssEl.value.trim() : '';
        if (!css) { XZ.toast('先把 CSS 写进来。'); return; }
        XZ.decoBubAdd(cid, q('#dkBubNameIn').value, css).then(function () {
          XZ.toast('方案存好了，点方案名马上就能用');
          paint();
        });
      });
      /* 背景：与头像同一支批量上传（按「铺多大」给像素，picPx 的 chuanxun 档 §3）。 */
      batchBind('#dkBgFile', '#dkBgAdd', 'bg', '背景', true);
      var bgOff = q('#dkBgOff');
      if (bgOff) bgOff.addEventListener('click', function () {
        XZ.decoUse(cid, 'bg', -1).then(function () {
          XZ.toast('换回「聊天美化」里那张了。');
          paint();
        });
      });
      /* 气泡颜色/圆角：我来定（方案在用时它盖过色板；掷签是 TA 的权限那一半）。 */
      var bubTa = q('#dkBubTa');
      if (bubTa) bubTa.addEventListener('click', function (ev) {
        var b = ev.target.closest ? ev.target.closest('.dk-chip') : null;
        if (!b) return;
        XZ.decoOf(cid).bub.ta = Number(b.dataset.ta) || 0;
        XZ.touch();
      });
      var bubRad = q('#dkBubRad');
      if (bubRad) bubRad.addEventListener('click', function (ev) {
        var b = ev.target.closest ? ev.target.closest('.dk-chip') : null;
        if (!b) return;
        XZ.decoOf(cid).bub.radius = Number(b.dataset.rad) || 0;
        XZ.touch();
      });
      /* 页签：状态存 root.dataset.dkTab（xz:data 重画走 paneDeco 重入时读它），
         闭包里的 tab 同步改——paint() 只认闭包这份。 */
      root.querySelectorAll('.dk-tab').forEach(function (b) {
        b.addEventListener('click', function () {
          tab = b.dataset.tab;
          root.dataset.dkTab = tab;
          paint();
        });
      });
    }

    paint();
  }
  XZ.openDecoPanel = function (back) {
    var cid = XZ.contactId();
    var onData = null;
    XZ.sheet('装扮权限', '<div id="dkWrap"></div>', function (bd) {
      var host = bd.querySelector('#dkWrap');
      paneDeco(host, cid);
      onData = function () { if (document.body.contains(host)) paneDeco(host, cid); };
      document.addEventListener('xz:data', onData);
    }, {
      full: true,
      onClose: function () {
        if (onData) document.removeEventListener('xz:data', onData);
        if (typeof back === 'function') back();
      }
    });
  };

  /* ---------- 联系人：改昵称 / 换头像 / 新增 / 删除 ----------
     cid 不给＝新建一位。聊天页头像、抽屉里的联系人列表都从这儿进。
     这一页里有两格人：「TA」和「我」——用户 2026-11-17 要求，
     能换 TA 的地方也要能换自己：头像与昵称都按**这本聊天**各存一份。 */
  XZ.openContactEditor = function (cid, back) {
    /* 群不走「这一位」编辑器（2026-11-21）：称呼/头像上传/我那半都是单聊的格。
       程序口有人传了群 cid（量具、旧入口）就改道群编辑器，同一副壳。 */
    if (cid && XZ.isGroup(cid)) { XZ.openGroupEditor(cid, back); return; }
    var isNew = !cid;
    var c = isNew
      ? { id: '', name: '', avatar: '', gender: '', me: { name: '', avatar: '' } }
      : XZ.contact(cid);
    /* 称呼（2026-11-18，照言字卡）：'he' | 'she' | ''。空串＝不设置＝全站中性「TA」。
       脏值当没设过——面板上「不设置」那一枚就是它的落点。 */
    var gender = (c.gender === 'he' || c.gender === 'she') ? c.gender : '';
    /* 「我」在这一本聊天里的那一份。内核那两个读入口还没进 core.js 时也别炸：
       先给一份空的，面板照样能开（存进去的值等内核补上就回来了）。 */
    var mine = isNew ? { name: '', avatar: '' }
      : (XZ.meOf ? XZ.meOf(c.id) : { name: '', avatar: '' });
    var body =
      '<div class="cd-top">' +
      '<button class="cd-ava" id="cdAva" type="button" aria-label="换 TA 的头像">' +
      (c.avatar ? '<img src="' + XZ.esc(c.avatar) + '" alt="">' : XZ.face()) +
      '</button>' +
      '<div class="cd-pick">' +
      '<input type="file" id="cdFile" accept="image/*" hidden>' +
      '<button class="pbtn ghost" id="cdPick" type="button">' + (c.avatar ? '换 一 张 头 像' : '上 传 头 像') + '</button>' +
      '<small class="hint">压到 240px，只存本机</small>' +
      '</div></div>' +
      '<label class="field"><span>昵称</span><input class="input" id="cdName" maxlength="16" value="' + XZ.esc(c.name) + '" placeholder="联系人"></label>' +
      /* 称呼：三枚单选。跟「拼接符号」那排胶囊同一形制，但语义是单选——
         选中哪一枚，全站写「TA」的地方就换成哪一枚；选「不设置」回到中性 TA。 */
      '<div class="field"><span>称呼</span>' +
      '<div class="ta-gender" id="cdGender" role="group" aria-label="这位联系人的称呼">' +
      [{ v: 'he', n: '他' }, { v: 'she', n: '她' }, { v: '', n: '不设置（TA）' }].map(function (o) {
        var on = o.v === gender;
        return '<button type="button" data-ta-gender="' + o.v + '"' +
          (on ? ' class="on"' : '') + ' aria-pressed="' + (on ? 'true' : 'false') + '">' + o.n + '</button>';
      }).join('') +
      '</div>' +
      /* 这句本身就是**解释口径**的（「站内写 TA 的地方」），不能被称呼改掉——
         挂 data-ta-skip，taPaint 一个字都不碰它。 */
      '<small class="hint" data-ta-skip>设了他／她，站内写「TA」的地方跟着换；不设置就还是中性的 TA</small>' +
      '</div>' +

      '<div class="lk-sec">我 · 在这本聊天里</div>' +
      '<div class="cd-top">' +
      '<button class="cd-ava me" id="cdMeAva" type="button" aria-label="换我的头像">' +
      (mine.avatar ? '<img src="' + XZ.esc(mine.avatar) + '" alt="">' : XZ.face()) +
      '</button>' +
      '<div class="cd-pick">' +
      '<input type="file" id="cdMeFile" accept="image/*" hidden>' +
      '<button class="pbtn ghost" id="cdMePick" type="button">' + (mine.avatar ? '换 我 的 头 像' : '上 传 我 的 头 像') + '</button>' +
      '<small class="hint">只改这本聊天里的你</small>' +
      '</div></div>' +
      '<label class="field"><span>我的昵称（留空就用「你」）</span><input class="input" id="cdMeName" maxlength="16" value="' + XZ.esc(mine.name) + '" placeholder="我"></label>' +

      '<button class="pbtn wide" id="cdSave" type="button">' + (isNew ? '添 加' : '存 下') + '</button>' +
      (isNew ? '' : '<div class="row" style="margin-top:12px"><span class="k">删除这位<small>他这本聊天一起没，专属字卡转成公用</small></span>' +
        '<button class="pbtn ghost" id="cdDel" type="button">删 除</button></div>');

    XZ.sheet(isNew ? '新 的 联 系 人' : '这 一 位', body, function (bd) {
      /* 一枚头像 + 「换头像」按钮，两处（TA / 我）共用这一支：
         点圆头像或点按钮都是选图，选完当场换预览，存的时候才落盘。 */
      function bindAvatar(avaSel, fileSel, pickSel, val) {
        var avaEl = bd.querySelector(avaSel);
        var fileEl = bd.querySelector(fileSel);
        function openPick() { fileEl.click(); }
        avaEl.addEventListener('click', openPick);
        bd.querySelector(pickSel).addEventListener('click', openPick);
        fileEl.addEventListener('change', function () {
          var f = fileEl.files && fileEl.files[0];
          if (!f) return;
          XZ.readImage(f, function (url) {
            val.v = url;
            avaEl.innerHTML = '<img src="' + url + '" alt="">';
          });
        });
      }

      var ava = { v: c.avatar || '' };
      var meAva = { v: mine.avatar || '' };
      bindAvatar('#cdAva', '#cdFile', '#cdPick', ava);
      bindAvatar('#cdMeAva', '#cdMeFile', '#cdMePick', meAva);

      /* 称呼三枚：单选。只在存的时候落一笔，点一枚不会立刻改全站——
         用户可能点错又点回去，中途换字反而晃眼。 */
      var gPick = { v: gender };
      bd.querySelectorAll('#cdGender [data-ta-gender]').forEach(function (b) {
        b.addEventListener('click', function () {
          gPick.v = b.dataset.taGender || '';
          bd.querySelectorAll('#cdGender [data-ta-gender]').forEach(function (x) {
            var on = (x.dataset.taGender || '') === gPick.v;
            x.classList.toggle('on', on);
            x.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
        });
      });

      bd.querySelector('#cdSave').addEventListener('click', function () {
        var patch = {
          name: bd.querySelector('#cdName').value.trim() || '联系人',
          avatar: ava.v,
          gender: gPick.v,
          me: { name: bd.querySelector('#cdMeName').value.trim(), avatar: meAva.v }
        };
        if (isNew) {
          var made = XZ.addContact(patch);
          XZ.switchContact(made.id);
        } else {
          XZ.setContact(c.id, patch);
        }
        after();
      });

      var after = function () {
        XZ.closeSheet();
        if (typeof back === 'function') { back(); return; }
        if (XZ.view === 'chuanxun') XZ.openDrawer('contacts');
      };

      var del = bd.querySelector('#cdDel');
      if (del) del.addEventListener('click', function () {
        if (XZ.contacts().length <= 1) {
          XZ.toast('总得留一位联系人。');
          return;
        }
        XZ.confirm({
          title: '删掉这一位',
          body: '「' + (c.name || '联系人') + '」这本聊天会一起没，绑给他的专属字卡会转成公用。',
          okText: '删 除', danger: true
        }).then(function (yes) {
          if (!yes) return;
          XZ.delContact(c.id);
          after();
        });
      });
    });
  };

  /* ---------- 加联系人 / 拉群的选择行（2026-11-21，言字卡会话列表同一道口）----------
     抽屉联系人面板「＋新的」那枚现在先摊这两个选择，各开各的编辑面板；
     旧路（程序直调 openContactEditor(null)）不受影响。 */
  XZ.openChatAdd = function () {
    XZ.sheet('新 的 会 话',
      '<div class="add-choices">' +
      '<button class="pbtn wide" id="acSingle" type="button">添 加 联 系 人</button>' +
      '<button class="pbtn wide" id="acGroup" type="button">创 建 群 聊</button>' +
      '<small class="hint">联系人是一对一；群聊把几位联系人拉进同一本聊天，谁在场谁说话。</small>' +
      '</div>',
      function (bd) {
        bd.querySelector('#acSingle').addEventListener('click', function () {
          XZ.closeSheet();
          XZ.openContactEditor(null);
        });
        bd.querySelector('#acGroup').addEventListener('click', function () {
          XZ.closeSheet();
          XZ.openGroupEditor(null);
        });
      });
  };

  /* ---------- 群聊：建群 / 改群名 / 拉人踢人 / 删群（2026-11-21）----------
     cid 不给＝新建一个群。入口：抽屉「＋新的 → 创建群聊」、聊天页点群头像、抽屉群行那枚「改」。
     成员名单 [{id, name}] 整份重存（normMembers 落形）；「拉进/移出」的系统行在这里
     按前后差集现拼。名单里 id 已不在联系人里的条目（那位被删了）单独摆在
     「已不在联系人里」那一节——快照还在（历史署名念得出），要么留着要么手动摘掉，
     不许存档的时候悄悄吞掉。 */
  XZ.openGroupEditor = function (cid, back) {
    var isNew = !cid;
    var c = isNew ? { id: '', name: '', members: [] } : XZ.contact(cid);
    /* 勾选态：活成员按 id 记；已被删的成员条目（快照）默认保留，只能显式摘。 */
    var picked = {};
    var deadKeep = {};
    var dead = [];
    var liveNow = XZ.contacts();
    (c.members || []).forEach(function (mm) {
      if (!mm || !mm.id) return;
      var alive = liveNow.some(function (x) { return x.id === mm.id; });
      if (alive) picked[mm.id] = true;
      else { dead.push({ id: mm.id, name: mm.name }); deadKeep[mm.id] = true; }
    });

    function memberRows() {
      var singles = liveNow.filter(function (x) { return x && x.kind !== 'group'; });
      var out = singles.map(function (x) {
        var on = !!picked[x.id];
        return '<div class="member-pick' + (on ? ' on' : '') + '" data-pick="' + XZ.esc(x.id) +
          '" role="button" tabindex="0" aria-pressed="' + (on ? 'true' : 'false') + '">' +
          '<span class="mp-ava">' + XZ.faceHTML(x.id) + '</span>' +
          '<span class="mp-nm">' + XZ.esc(x.name) + '</span>' +
          '<span class="mp-check" aria-hidden="true"></span>' +
          '</div>';
      }).join('');
      if (!out) out = '<p class="hint">还没有联系人。先回「＋新的」添加联系人，再来拉群。</p>';
      if (dead.length) {
        out += '<div class="mp-dead-hint">已不在联系人里</div>' + dead.map(function (mm) {
          return '<div class="member-pick dead' + (deadKeep[mm.id] ? ' on' : '') + '" data-dead="' + XZ.esc(mm.id) + '">' +
            '<span class="mp-ava">' + XZ.face() + '</span>' +
            '<span class="mp-nm">' + XZ.esc(mm.name || '已删除的成员') + '</span>' +
            '<span class="mp-check" aria-hidden="true"></span>' +
            '</div>';
        }).join('');
      }
      return out;
    }
    function countSay() {
      var n = Object.keys(picked).filter(function (k) { return picked[k]; }).length +
        dead.filter(function (mm) { return deadKeep[mm.id]; }).length;
      return n + ' 位成员';
    }

    var body =
      '<label class="field"><span>群名称</span><input class="input" id="grName" maxlength="16" value="' +
      XZ.esc(c.name) + '" placeholder="群名称"></label>' +
      '<div class="lk-sec"><span>群成员</span><small class="hint" id="grCount" style="margin:0"></small></div>' +
      '<div class="member-list" id="grList">' + memberRows() + '</div>' +
      '<button class="pbtn wide" id="grSave" type="button">' + (isNew ? '建 群' : '存 下') + '</button>' +
      (isNew ? '' : '<div class="row" style="margin-top:12px"><span class="k">删除这个群<small>群里的聊天一起没，成员的聊天不受影响</small></span>' +
        '<button class="pbtn ghost" id="grDel" type="button">删 除</button></div>');

    XZ.sheet(isNew ? '创 建 群 聊' : '这 个 群', body, function (bd) {
      var cnt = bd.querySelector('#grCount');
      function repaintCount() { if (cnt) cnt.textContent = countSay(); }
      repaintCount();
      /* 勾选/取消：只改 picked 与样式，存的时候才落盘——与称呼三枚同一口径。 */
      bd.querySelectorAll('#grList .member-pick[data-pick]').forEach(function (row) {
        row.addEventListener('click', function () {
          var id = row.dataset.pick;
          picked[id] = !picked[id];
          row.classList.toggle('on', !!picked[id]);
          row.setAttribute('aria-pressed', picked[id] ? 'true' : 'false');
          repaintCount();
        });
      });
      /* 已删成员的快照条目：点一下＝摘掉（留档快照就没了，历史署名会落「已退出的成员」）。 */
      bd.querySelectorAll('#grList .member-pick[data-dead]').forEach(function (row) {
        row.addEventListener('click', function () {
          var id = row.dataset.dead;
          deadKeep[id] = !deadKeep[id];
          row.classList.toggle('on', !!deadKeep[id]);
          repaintCount();
        });
      });

      var after = function () {
        XZ.closeSheet();
        if (typeof back === 'function') { back(); return; }
        if (XZ.view === 'chuanxun') XZ.openDrawer('contacts');
      };

      bd.querySelector('#grSave').addEventListener('click', function () {
        var name = bd.querySelector('#grName').value.trim();
        if (!name) { XZ.toast('先给群起个名字'); return; }
        var members = [];
        var taken = {};
        liveNow.forEach(function (x) {
          if (x && x.kind !== 'group' && picked[x.id]) {
            members.push({ id: x.id, name: x.name });
            taken[x.id] = 1;
          }
        });
        dead.forEach(function (mm) {
          if (deadKeep[mm.id]) members.push({ id: mm.id, name: mm.name });
        });
        if (!members.length) { XZ.toast('至少勾选一位成员'); return; }
        if (isNew) {
          var made = XZ.addContact({ name: name, kind: 'group', members: members });
          XZ.switchContact(made.id);
        } else {
          /* 成员差集 → 系统行（言字卡口径：进群/离群都在群里说一声，账上看得见） */
          var before = {};
          (c.members || []).forEach(function (mm) { if (mm) before[mm.id] = mm.name; });
          var joined = members.filter(function (mm) { return !before[mm.id]; });
          var left = (c.members || []).filter(function (mm) {
            return mm && !members.some(function (x) { return x.id === mm.id; });
          });
          joined.forEach(function (mm) {
            XZ.push('system', '你把「' + (mm.name || XZ.memberName(c.id, mm.id)) + '」拉进了群聊', null, c.id);
          });
          left.forEach(function (mm) {
            XZ.push('system', '「' + (mm.name || XZ.memberName(c.id, mm.id)) + '」离开了群聊', null, c.id);
          });
          XZ.setContact(c.id, { name: name, members: members });
          if (joined.length || left.length) XZ.touch();
        }
        after();
      });

      var del = bd.querySelector('#grDel');
      if (del) del.addEventListener('click', function () {
        /* 与「这一位」的删除同一道闸：册里只剩这一条时删不掉（delContact 会空手回），
           别让人点了没反应。 */
        if (XZ.contacts().length <= 1) {
          XZ.toast('总得留一位联系人。');
          return;
        }
        XZ.confirm({
          title: '删掉这个群',
          body: '「' + (c.name || '群聊') + '」这本聊天会一起没，各位成员的单聊不受影响。',
          okText: '删 除', danger: true
        }).then(function (yes) {
          if (!yes) return;
          XZ.delContact(c.id);
          after();
        });
      });
    });
  };

  /* ---------- 聊天美化 ----------
     这一页只管「聊天页长什么样」：气泡、字色、圆角、背景、压暗。
     上半截是活预览（真 .msg/.msg-bubble，跟着同一套变量变），下半截才是控件 ——
     改一格立刻能在上面看见，不用退回聊天页再点进来对一遍。 */
  function swatches(kind, cur, list) {
    list = list || LOOK[kind];
    var sel = (cur === null || cur === undefined) ? 0 : cur;
    var dots = kind === 'me' || kind === 'ta' || kind === 'fgSkin';
    return '<div class="lk-sw' + (dots ? '' : ' lk-tx') + '" data-lk="' + kind + '">' +
      list.map(function (o, i) {
        var cls = 'lk-b' + (i === sel ? ' on' : '') + (o.bg ? '' : ' lk-with');
        if (!dots) {
          return '<button type="button" class="' + cls + '" data-i="' + i + '" title="' + o.n + '">' + o.n + '</button>';
        }
        /* 色点只给颜色，不写字：七个小字挤成一排，看着像七个标签，不像色板。
           「随主题」那格例外——它没有颜色，得有一个字说明。
           有了默认基线时，0 号那格改写「默」：点它回到存下来的那一枚。 */
        if (!o.bg) return '<button type="button" class="' + cls + '" data-i="' + i + '" title="' + o.n + '">' +
          (o.n === '随主题' ? '随' : o.n) + '</button>';
        return '<button type="button" class="' + cls + '" data-i="' + i + '" title="' + o.n +
          '" style="--sw:' + o.bg + ';color:' + o.text + '"><span class="lk-sr">' + o.n + '</span></button>';
      }).join('') + '</div>';
  }

  /* ---------- 聊天美化 v2（2026-11-21）----------
     这一页只管「聊天页长什么样」：气泡、字色、尺寸、透明度、时间戳、头像形状、
     栏位、发送键、壁纸、方案；每一格都能选「改全部 / 只改这一位」。
     上半截是活预览（真 .msg/.msg-bubble，跟着同一套变量变），改一格立刻能看见。
     控件全部写 settings.look（全局）或 settings.lookByCid[cid]（按人），
     读回时由 core 的 XZ.lookOf 合并；applyLook 负责落到 CSS 变量与 html 属性。 */
  XZ.openBeautySettings = function () {
    var cid = XZ.contactId();
    var L = XZ.lookOf(cid);
    var scope = (XZ.data.settings.look && XZ.data.settings.look.lookScope === 'one') ? 'one' : 'all';
    var E = (L.ext && typeof L.ext === 'object') ? L.ext : {};
    var CU = (L.cust && typeof L.cust === 'object') ? L.cust : {};
    var BG = (L.bg && typeof L.bg === 'object') ? L.bg : {};
    var face = XZ.faceHTML ? XZ.faceHTML() : '';
    var TABS = [
      { k: 'bub', n: '气泡' },
      { k: 'page', n: '页' },
      { k: 'bg', n: '背景' },
      { k: 'sch', n: '方案' },
      { k: 'user', n: '自己调' },
      { k: 'one', n: '这一位' }
    ];
    var cur = XZ.data.settings.lookTab;
    if (cur === 'site') cur = 'page';
    if (!TABS.some(function (t) { return t.k === cur; })) cur = 'bub';

    /* 写一格：'' / null 一律当「随主题」（写 null，读侧回落）。 */
    function write(group, patch) {
      XZ.lookSet(cid, scope, group, patch);
      XZ.applyLook(cid);
    }
    /* 滑杆一行：value 为 null 时显示「随主题」，滑块停在出厂值上。 */
    function rangeRow(key, group, label, hint, min, max, step, val, dflt, unit) {
      var nu = (val === null || val === undefined || val === '');
      var shown = nu ? dflt : val;
      return '<div class="row lk-row"><span class="k">' + label + '<small>' + hint + '</small></span>' +
        '<div class="lk-range" data-rk="' + key + '" data-rg="' + group + '">' +
        '<input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + shown +
        '" data-unit="' + (unit || '') + '" data-dflt="' + dflt + '" aria-label="' + label + '">' +
        '<code class="lk-rv">' + (nu ? '随主题' : shown + (unit || '')) + '</code>' +
        '<button type="button" class="lk-rr" data-rr="1">随</button>' +
        '</div></div>';
    }
    /* 取色一行：原生 input[type=color]（复用「自定义主色」那套 .ac-pick 的形），
       点色点开取色器；「随」＝清掉回主题/色板。 */
    function colorRow(key, group, label, hint, val, dflt) {
      return '<div class="row lk-row"><span class="k">' + label + '<small>' + hint + '</small></span>' +
        '<div class="ac-pick lk-pick" data-ck="' + key + '" data-cg="' + group + '">' +
        '<button type="button" class="ac-dot' + (val ? ' on' : '') + '" aria-label="' + label +
        '" style="--sw:' + (val || 'var(--card-2)') + '"></button>' +
        '<input type="color" tabindex="-1" aria-label="' + label + '" value="' + (val || dflt || '#e9e9e9') + '">' +
        '<code class="ac-hex">' + (val ? String(val).toUpperCase() : '随主题') + '</code>' +
        '<button type="button" class="lk-rr" data-cr="1">随</button>' +
        '</div></div>';
    }
    function segRow(key, group, label, hint, list, curVal, dflt) {
      var v = (curVal === null || curVal === undefined || curVal === '') ? dflt : curVal;
      return '<div class="row lk-row"><span class="k">' + label + '<small>' + hint + '</small></span>' +
        '<div class="seg lk-seg" data-sk="' + key + '" data-sg="' + group + '">' +
        list.map(function (o) {
          return '<button type="button" data-v="' + o[0] + '"' + (String(o[0]) === String(v) ? ' class="on"' : '') + '>' + o[1] + '</button>';
        }).join('') + '</div></div>';
    }
    var TSTYLES = [['under', '气泡下方'], ['under-av', '头像下方'], ['pill', '时间胶囊'],
      ['float', '悬浮'], ['center', '上方居中'], ['divider', '分隔线'], ['hidden', '隐藏']];
    var FITS = [['cover', '铺满'], ['contain', '完整'], ['tile', '平铺'], ['stretch', '拉伸']];

    /* 方案卡：缩略摘要 + 四枚动作（预览/应用/改名/删除）。 */
    function schCard(s, i) {
      var d = s.data || {};
      var bits = [];
      var cu = d.cust || {};
      if (cu.meBg || cu.taBg) bits.push('自定义色');
      if (d.ext && (d.ext.fs || d.ext.radius || d.ext.opacity)) bits.push('尺寸');
      if (d.ext && d.ext.tstyle && d.ext.tstyle !== 'under') bits.push('时间样式');
      if (d.bg && d.bg.gallery && d.bg.gallery.length) bits.push('壁纸 ×' + d.bg.gallery.length);
      return '<div class="lk-sch" data-si="' + i + '">' +
        '<div class="lk-sch-hd"><b class="lk-sch-nm">' + XZ.esc(s.name || '未命名') + '</b>' +
        '<small>' + (s.time ? new Date(s.time).toLocaleDateString() : '') + '</small></div>' +
        '<p class="lk-sch-sum">' + (bits.length ? bits.join(' · ') : '出厂外观') + '</p>' +
        '<div class="lk-sch-acts">' +
        '<button class="pbtn ghost" type="button" data-sch="prev" data-si="' + i + '">预览</button>' +
        '<button class="pbtn ghost" type="button" data-sch="use" data-si="' + i + '">应用</button>' +
        '<button class="pbtn ghost" type="button" data-sch="ren" data-si="' + i + '">改名</button>' +
        '<button class="pbtn ghost" type="button" data-sch="del" data-si="' + i + '">删除</button>' +
        '</div></div>';
    }

    XZ.sheet('聊天美化',
      /* 范围开关：改全部 / 只改这一位（写全局还是写这位的覆盖）。 */
      '<div class="lk-scope" id="lkScope">' +
      '<button type="button" data-scope="all"' + (scope === 'all' ? ' class="on"' : '') + '>改全部</button>' +
      '<button type="button" data-scope="one"' + (scope === 'one' ? ' class="on"' : '') + '>只改这一位</button>' +
      '<small>' + (scope === 'one' ? '正在改「' + XZ.esc(XZ.contactName(cid) || '这一位') + '」' : '正在改全部联系人') + '</small>' +
      '</div>' +

      '<div class="lk-tabs" id="lkTabs">' +
      TABS.map(function (t) {
        return '<button type="button" data-t="' + t.k + '"' + (t.k === cur ? ' class="on"' : '') + '>' + t.n + '</button>';
      }).join('') + '</div>' +

      '<div class="lk-pv" id="lkPv">' +
      '<div class="msg"><span class="mav">' + face + '</span>' +
      '<div class="mwrap"><div class="msg-bubble"><div class="msg-quote">' +
      (XZ.meName ? XZ.meName() : '我') + '：路上小心</div>今晚有雾，别走河边。</div></div></div>' +
      '<div class="msg msg-out"><div class="mwrap"><div class="msg-bubble"><div class="msg-quote">' +
      (XZ.contactName ? XZ.contactName(cid) : 'TA') + '：到了说一声</div>绕远路了，慢十分钟。</div></div>' +
      '<span class="mav me">' + (XZ.meHTML ? XZ.meHTML() : XZ.face()) + '</span></div>' +
      '</div>' +

      '<div class="lk-panes">' +

      /* ---- 气泡：颜色 / 尺寸 / 透明度 / 时间戳 / 头像 ---- */
      '<div class="lk-pane" data-p="bub"' + (cur === 'bub' ? '' : ' hidden') + '>' +
      '<div class="lk-sec">颜色<small class="lk-sec-note">色板 + 任意取色；字色太接近底色会自动压到读得清的一档</small></div>' +
      '<div class="row lk-row"><span class="k">我的气泡<small>你说的话，底色和字色成对换</small></span>' +
      swatches('me', L.me) + '</div>' +
      colorRow('meBg', 'cust', '我的气泡 · 自定义底色', '色板到不了的颜色自己取', CU.meBg, '#e9e9e9') +
      colorRow('meInk', 'cust', '我的气泡 · 自定义字色', '配你选的底色用，太接近时自动纠正', CU.meInk, '#272727') +
      '<div class="row lk-row"><span class="k">TA 的气泡<small>对面说的话</small></span>' +
      swatches('ta', L.ta) + '</div>' +
      colorRow('taBg', 'cust', 'TA 的气泡 · 自定义底色', '色板到不了的颜色自己取', CU.taBg, '#ffffff') +
      colorRow('taInk', 'cust', 'TA 的气泡 · 自定义字色', '配你选的底色用，太接近时自动纠正', CU.taInk, '#242424') +
      (XZ.lookGuard ? '<p class="hint" id="lkGuard">刚才的底色与字色太接近，字色已自动压到' +
        (XZ.lookGuard === 'ta' ? ' TA' : (XZ.lookGuard === 'me' ? ' 我' : '两侧')) + '读得清的一档。</p>' : '') +

      '<div class="lk-sec">尺寸<small class="lk-sec-note">滑杆优先；自己调里写死的 CSS 会盖过这里</small></div>' +
      rangeRow('fs', 'ext', '字号', '只改气泡正文，11–30', 11, 30, 1, E.fs, 15, 'px') +
      rangeRow('pad', 'ext', '内距', '左右内距 6–24，上下自动按比例', 6, 24, 1, E.pad, 14, 'px') +
      rangeRow('radius', 'ext', '圆角', '0–40，方到圆', 0, 40, 1, E.radius, 18, 'px') +
      '<div class="row lk-row"><span class="k">引用样式<small>引你话时那一小块长什么样，随气泡字色变</small></span>' +
      swatches('qstyle', L.qstyle) + '</div>' +
      rangeRow('opacity', 'ext', '气泡透明度', '100%＝完全不透', 0, 100, 1, E.opacity, 100, '%') +
      rangeRow('textAdj', 'ext', '全局字号微调', '在这个站所有聊天字号上再加减几像素', 0, 12, 1, E.textAdj, 0, 'px') +

      '<div class="lk-sec">时间戳<small class="lk-sec-note">七档位置 + 颜色 + 微调</small></div>' +
      segRow('tstyle', 'ext', '位置', '默认「气泡下方」', TSTYLES, E.tstyle, 'under') +
      colorRow('tink', 'ext', '时间颜色', '空着＝随主题的浅灰', E.tink, '#8a8a8a') +
      rangeRow('tdx', 'ext', '左右微调', '−40…40', -40, 40, 1, E.tdx, 0, 'px') +
      rangeRow('tdy', 'ext', '上下微调', '−40…40', -40, 40, 1, E.tdy, 0, 'px') +

      '<div class="lk-sec">头像<small class="lk-sec-note">只改聊天页消息旁那一枚</small></div>' +
      segRow('avShape', 'ext', '形状', '圆或方', [['circle', '圆形'], ['square', '方形']], E.avShape, 'circle') +
      '</div>' +

      /* ---- 页：栏位 / 发送 / 输入 ---- */
      '<div class="lk-pane" data-p="page"' + (cur === 'page' ? '' : ' hidden') + '>' +
      '<div class="lk-sec">顶栏与输入栏<small class="lk-sec-note">只压栏的底色，字和图标不跟着淡</small></div>' +
      rangeRow('chrome.head', 'ext', '顶栏不透明度', '两枚浮钮与名牌的底', 0, 100, 1, E.chrome && E.chrome.head, 100, '%') +
      rangeRow('chrome.input', 'ext', '输入栏不透明度', '两枚胶囊的底', 0, 100, 1, E.chrome && E.chrome.input, 100, '%') +
      '<div class="row"><span class="k">页面主题<small>雪天＝霜林＋霜玻璃气泡；原样＝原来那张灰页</small></span>' +
      '<div class="seg" id="lkSkin">' +
      [['snow', '雪天'], ['plain', '原样']].map(function (o) {
        return '<button type="button" data-v="' + o[0] + '"' + (XZ.skinOf() === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>';
      }).join('') + '</div></div>' +
      '<div class="row"><span class="k">顶栏底栏材质<small>毛玻璃 / 黑色半透 / 实底</small></span>' +
      '<div class="seg" id="stChrome">' +
      [['glass', '毛玻璃'], ['dark', '黑色半透'], ['solid', '实底']].map(function (o) {
        return '<button type="button" data-v="' + o[0] + '"' + (XZ.chromeMat() === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>';
      }).join('') + '</div></div>' +

      '<div class="lk-sec">发送与输入<small class="lk-sec-note">发送键、正在输入、占位文字</small></div>' +
      colorRow('sendBg', 'ext', '发送键底色', '空着＝随材质', E.sendBg, '#e5e5e5') +
      colorRow('sendInk', 'ext', '发送键图标色', '空着＝随材质', E.sendInk, '#242424') +
      segRow('sendHide', 'ext', '发送键', '隐藏后回车仍可发', [['show', '显示'], ['hide', '隐藏']], E.sendHide ? 'hide' : 'show', 'show') +
      colorRow('typingInk', 'ext', '正在输入色', '等 TA 挑话时那三点', E.typingInk, '#3f6b86') +
      colorRow('phInk', 'ext', '占位文字色', '「写一句」那几个字', E.phInk, '#8a8a8a') +
      segRow('phHide', 'ext', '占位文字', '隐藏后输入框仍是空的，只是不提示', [['show', '显示'], ['hide', '隐藏']], E.phHide ? 'hide' : 'show', 'show') +

      '<div class="lk-sec">外观<small class="lk-sec-note">跟整站走的那几件</small></div>' +
      '<div class="row"><span class="k">主题与主色<small>外观（透光/夜色）＋天气＋主色</small></span>' +
      '<button class="pbtn ghost" data-a="sitetheme" type="button">去 调 整</button></div>' +
      '<div class="row"><span class="k">翻历史淡出顶栏<small>往上翻历史时头像和名字淡下去让位</small></span>' +
      '<input type="checkbox" class="sw" id="lkHeroFade"' + (XZ.data.settings.heroFade === true ? ' checked' : '') + '></div>' +
      '</div>' +

      /* ---- 背景：图库 / 铺满 / 位置缩放 ---- */
      '<div class="lk-pane" data-p="bg"' + (cur === 'bg' ? '' : ' hidden') + '>' +
      '<div class="lk-sec">聊天壁纸<small class="lk-sec-note">最多 12 张；点哪张用哪张，删除不退不可</small></div>' +
      '<div class="lk-gal" id="lkGal"></div>' +
      '<div class="row"><span class="k">添加图片<small>可一次选好几张</small></span>' +
      '<label class="pbtn ghost lk-up">选 图<input type="file" id="lkGalUp" accept="image/*" multiple hidden></label>' +
      '</div>' +
      '<p class="hint" id="lkGalEmpty">图库里还没有图；没有图时用「聊天的图」那张旧的单图兜底。</p>' +
      segRow('fit', 'bg', '铺满方式', '缩放只在完整/平铺/拉伸档生效', FITS, BG.fit, 'cover') +
      rangeRow('posX', 'bg', '水平位置', '0–100%', 0, 100, 1, BG.posX, 50, '%') +
      rangeRow('posY', 'bg', '垂直位置', '0–100%', 0, 100, 1, BG.posY, 50, '%') +
      rangeRow('size', 'bg', '缩放', '完整/平铺/拉伸档生效，100–300%', 100, 300, 5, BG.size, 100, '%') +
      '</div>' +

      /* ---- 方案：保存 / 预览 / 应用 / 改名 / 删除 / 导出 / 导入 ---- */
      '<div class="lk-pane" data-p="sch"' + (cur === 'sch' ? '' : ' hidden') + '>' +
      '<div class="lk-sec">保存当前<small class="lk-sec-note">把现在这套外观存成一个方案，随时换回来</small></div>' +
      '<div class="row"><span class="k">方案名<small>最多 20 字</small></span>' +
      '<input class="input lk-sch-in" id="lkSchName" maxlength="20" placeholder="例如：雾蓝夜" autocomplete="off"></div>' +
      '<div class="row"><span class="k"></span>' +
      '<button class="pbtn ghost" id="lkSchSave" type="button">存 成 方 案</button></div>' +
      '<div class="lk-sec">我的方案<small class="lk-sec-note">预览会先套上看，随时还原</small></div>' +
      '<div class="lk-sch-list" id="lkSchList"></div>' +
      '<p class="hint" id="lkSchEmpty">还没有存过方案。</p>' +
      '<div class="lk-sec">导出 / 导入<small class="lk-sec-note">换设备、给朋友抄一套外观</small></div>' +
      '<div class="row"><span class="k">导出当前<small>下载 .json 或复制一段文本</small></span>' +
      '<div class="lk-scope"><button class="pbtn ghost" id="lkSchFile" type="button">下 载</button>' +
      '<button class="pbtn ghost" id="lkSchCopy" type="button">复 制</button></div></div>' +
      '<div class="row"><span class="k">导入方案<small>贴一段或选一个 .json；导入前会自动备份当前外观</small></span></div>' +
      '<textarea class="lk-code" id="lkImpIn" spellcheck="false" placeholder="把导出的 JSON 贴在这里"></textarea>' +
      '<div class="row"><span class="k"></span>' +
      '<div class="lk-scope"><label class="pbtn ghost lk-up">选文件<input type="file" id="lkImpFile" accept=".json,application/json" hidden></label>' +
      '<button class="pbtn ghost" id="lkImpGo" type="button">导 入</button></div></div>' +
      '</div>' +

      /* ---- 自己调（原样保留：上传 CSS 文件 / 手写 / 上传字体 / 格子微调）---- */
      (function () {
        if (!XZ.CustomLook) return '';
        var UC = XZ.CustomLook;
        var c = UC.cfg();
        var T = UC.TUNE;
        var hasCustom = !!(c.css.trim() || c.fontKey ||
          Object.keys(T).some(function (k) { return c.tw[k]; }));
        var tuneRow = function (k, label, hint) {
          var cur = c.tw[k] || '';
          return '<div class="row lk-row"><span class="k">' + label + '<small>' + hint + '</small></span>' +
            '<div class="lk-sw lk-tx" data-uc-tune="' + k + '">' +
            T[k].map(function (o, i) {
              return '<button type="button" class="lk-b' + (o.v === cur ? ' on' : '') + '" data-i="' + i +
                '" title="' + o.n + '">' + o.n + '</button>';
            }).join('') + '</div></div>';
        };
        var fontLabel = c.fontKey ? (c.fontName || '已上传字体') : '还没有字体';
        return '<div class="lk-pane" data-p="user"' + (cur === 'user' ? '' : ' hidden') + '>' +
          '<div class="lk-sec">用格子调<small class="lk-sec-note">不用写代码，点一格就变</small></div>' +
          tuneRow('pad', '气泡内距', '字挨得多紧') +
          tuneRow('fs', '气泡字号', '只改气泡正文') +
          tuneRow('lh', '行高', '一行与一行之间') +
          tuneRow('sh', '气泡阴影', '浮起来的深浅') +
          tuneRow('bd', '气泡描边', '给气泡一道边') +
          '<div class="lk-sec">写 CSS<small class="lk-sec-note">会包进聊天页，不影响信箱和字卡库</small></div>' +
          '<div class="uc-codewrap">' +
          '<textarea class="lk-code" id="ucCode" spellcheck="false" placeholder=".msg-bubble{border-radius:18px;border:1px solid #d9c8b4}&#10;.msg.msg-out .msg-bubble{background:#f7e9d8}"' +
          ' aria-label="自定义 CSS">' + XZ.esc(c.css) + '</textarea>' +
          '<div class="uc-codeft"><span class="hint" id="ucCount">' + c.css.length + ' / ' + UC.MAX_CSS + ' 字</span>' +
          '<button class="pbtn ghost" id="ucCssUp" type="button">传 .css 文件</button>' +
          '<button class="pbtn ghost" id="ucCssClear" type="button">清空</button>' +
          /* 真的 input 留在 DOM 里（隐藏）：点按钮开它；量具与无障碍都按 input 找。 */
          '<input type="file" id="ucCssFile" accept=".css,text/css" hidden>' +
          '</div>' +
          '</div>' +
          '<p class="hint">直接贴选择器就行（.msg-bubble、.msg.msg-out .msg-bubble、.mav…）。写的时候上面预览立刻跟着变；' +
          '停笔片刻自动存，不用逐字存。@import 会被剥掉，别指望外链样式。</p>' +
          '<div class="lk-sec">字体<small class="lk-sec-note">传一份上去，气泡正文就用它</small></div>' +
          '<div class="row"><span class="k">当前字体<small>' + XZ.esc(fontLabel) + '</small></span>' +
          '<button class="pbtn ghost" id="ucFontUp" type="button">' + (c.fontKey ? '换 一 份' : '选 一 份') + '</button></div>' +
          (c.fontKey ? '<div class="row"><span class="k">字体用在气泡上<small>关掉＝留着字体但不用</small></span>' +
            '<input type="checkbox" class="sw" id="ucFontOn"' + (c.fontOn ? ' checked' : '') + '></div>' +
            '<div class="row"><span class="k">移除字体<small>字节也从本机删掉</small></span>' +
            '<button class="pbtn ghost" id="ucFontDel" type="button">移 除</button></div>' : '') +
          '<div class="row lk-row" id="ucUseRow"' + (hasCustom ? '' : ' hidden') + '>' +
          '<span class="k">用这套<small>关掉先退回色板，写的东西都留着，随时开回来</small></span>' +
          '<input type="checkbox" class="sw" id="ucOn"' + (c.on ? ' checked' : '') + '></div>' +
          '<div class="row"><span class="k">全部还原<small>开关、微调、CSS、字体，一次回到出厂</small></span>' +
          '<button class="pbtn ghost" id="ucReset" type="button">还 原</button></div>' +
          '</div>';
      })() +

      /* ---- 这一位 ---- */
      '<div class="lk-pane" data-p="one"' + (cur === 'one' ? '' : ' hidden') + '>' +
      '<div class="row"><span class="k">这一位<small>TA 的昵称头像，和在这本聊天里的你</small></span>' +
      '<button class="pbtn ghost" data-a="contact" type="button">编辑</button></div>' +
      '</div>' +
      '</div>' +

      '<p class="hint" style="margin-top:12px">气泡只改聊天页；外观和季节是整站的。数据只在本机，没有账号，也不上传。</p>' +

      /* 方案预览的浮动条：套上看效果，随时还原或留下。 */
      '<div class="lk-prevbar" id="lkPrevBar" hidden>' +
      '<span class="lk-prevt">正在预览方案</span>' +
      '<button class="pbtn ghost" type="button" data-pb="back">还 原</button>' +
      '<button class="pbtn" type="button" data-pb="keep">用这套</button>' +
      '</div>',

      function (bd) {
        /* tag：只切 pane、不重画面板。存 lookTab，下次进来停在同一块。 */
        var tabs = bd.querySelector('#lkTabs');
        tabs.addEventListener('click', function (e) {
          var b2 = e.target.closest ? e.target.closest('button') : null;
          if (!b2 || !tabs.contains(b2)) return;
          var t = b2.getAttribute('data-t');
          if (!TABS.some(function (x) { return x.k === t; })) return;
          XZ.data.settings.lookTab = t;
          XZ.save();
          tabs.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b2); });
          bd.querySelectorAll('.lk-pane').forEach(function (p) { p.hidden = p.getAttribute('data-p') !== t; });
          bd.scrollTop = 0;
        });

        /* 范围：换一组范围就重开面板（标签、提示与写入目标一起换）。 */
        bd.querySelector('#lkScope').addEventListener('click', function (e) {
          var b2 = e.target.closest ? e.target.closest('button[data-scope]') : null;
          if (!b2) return;
          XZ.data.settings.look.lookScope = b2.getAttribute('data-scope');
          XZ.save();
          XZ.closeSheet();
          XZ.openBeautySettings();
        });

        /* 色板：点一格改一格，立刻应用 + 存盘。写进当前范围（全局或这位）。
           点「我的/TA 的气泡」色板＝色板接管，这对自选色让位（同主色那边的
           「预设接管，自选色让位」口径）。 */
        bd.querySelectorAll('.lk-sw').forEach(function (box) {
          if (!box.dataset.lk) return;
          box.addEventListener('click', function (e) {
            var b2 = e.target.closest('button');
            if (!b2 || !box.contains(b2)) return;
            var kind = box.dataset.lk;
            var i = +b2.dataset.i;
            box.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
            b2.classList.add('on');
            write(kind, i === 0 ? null : i);
            if (kind === 'me' || kind === 'ta') {
              var patch = {};
              patch[kind + 'Bg'] = null;
              patch[kind + 'Ink'] = null;
              write('cust', patch);
            }
          });
        });

        /* 滑杆：拖动即写即生效；「随」清回随主题并复位滑块。 */
        bd.querySelectorAll('.lk-range').forEach(function (box) {
          var key = box.dataset.rk, group = box.dataset.rg;
          var inp = box.querySelector('input');
          var out = box.querySelector('.lk-rv');
          var reset = box.querySelector('.lk-rr');
          function setLabel(v) {
            var unit = inp.getAttribute('data-unit') || '';
            out.textContent = v + unit;
          }
          inp.addEventListener('input', function () {
            var v = +inp.value;
            var patch = {};
            patch[key] = v;
            write(group, patch);
            setLabel(v);
          });
          if (reset) reset.addEventListener('click', function () {
            var patch = {};
            patch[key] = null;
            write(group, patch);
            inp.value = inp.getAttribute('data-dflt') || inp.defaultValue;
            out.textContent = '随主题';
          });
        });

        /* 取色：点色点开原生取色器；改完即写；「随」清回主题/色板。 */
        bd.querySelectorAll('.lk-pick').forEach(function (box) {
          var key = box.dataset.ck, group = box.dataset.cg;
          var dot = box.querySelector('.ac-dot');
          var inp = box.querySelector('input[type=color]');
          var hex = box.querySelector('.ac-hex');
          var reset = box.querySelector('.lk-rr');
          dot.addEventListener('click', function () { try { inp.click(); } catch (e) {} });
          inp.addEventListener('input', function () {
            var v = inp.value;
            var patch = {};
            patch[key] = v;
            write(group, patch);
            hex.textContent = v.toUpperCase();
            dot.style.setProperty('--sw', v);
            dot.classList.add('on');
          });
          if (reset) reset.addEventListener('click', function () {
            var patch = {};
            patch[key] = null;
            write(group, patch);
            hex.textContent = '随主题';
            dot.style.setProperty('--sw', 'var(--card-2)');
            dot.classList.remove('on');
          });
        });

        /* 档位（时间样式 / 头像形状 / 发送键显隐 / 壁纸铺满）：点一格即写。 */
        bd.querySelectorAll('.lk-seg').forEach(function (box) {
          var key = box.dataset.sk, group = box.dataset.sg;
          box.addEventListener('click', function (e) {
            var b2 = e.target.closest ? e.target.closest('button[data-v]') : null;
            if (!b2) return;
            box.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
            b2.classList.add('on');
            var v = b2.getAttribute('data-v');
            var patch = {};
            if (key === 'sendHide') patch.sendHide = v === 'hide';
            else if (key === 'phHide') patch.phHide = v === 'hide';
            else patch[key] = v;
            write(group, patch);
          });
        });

        /* 顶栏底栏材质 / 翻历史淡出 / 主题跳转 / 这一位：原样。 */
        bd.querySelectorAll('#lkSkin button').forEach(function (b2) {
          b2.addEventListener('click', function () {
            bd.querySelectorAll('#lkSkin button').forEach(function (x) { x.classList.remove('on'); });
            b2.classList.add('on');
            XZ.skinSet(b2.dataset.v);
          });
        });
        bd.querySelectorAll('#stChrome button').forEach(function (b2) {
          b2.addEventListener('click', function () {
            bd.querySelectorAll('#stChrome button').forEach(function (x) { x.classList.remove('on'); });
            b2.classList.add('on');
            XZ.chromeMatSet(b2.dataset.v);
          });
        });
        var heroFadeEl = bd.querySelector('#lkHeroFade');
        if (heroFadeEl) heroFadeEl.addEventListener('change', function () {
          XZ.data.settings.heroFade = this.checked;
          XZ.save();
          try { document.dispatchEvent(new Event('xz:data')); } catch (e) {}
        });
        var siteBtn = bd.querySelector('[data-a="sitetheme"]');
        if (siteBtn) siteBtn.addEventListener('click', function () {
          XZ.closeSheet();
          XZ.openSiteTheme();
        });
        var contactBtn = bd.querySelector('[data-a="contact"]');
        if (contactBtn) contactBtn.addEventListener('click', function () {
          XZ.closeSheet();
          XZ.openContactEditor(XZ.contactId(), function () { XZ.openBeautySettings(); });
        });

        /* ---- 壁纸图库 ---- */
        var gal = bd.querySelector('#lkGal');
        var galEmpty = bd.querySelector('#lkGalEmpty');
        function bgNow() { return XZ.lookOf(cid).bg || {}; }
        function paintGal() {
          var G = bgNow();
          var list = Array.isArray(G.gallery) ? G.gallery : [];
          gal.innerHTML = list.map(function (k, i) {
            return '<button type="button" class="lk-gal-i' + (i === (G.active | 0) ? ' on' : '') + '" data-gi="' + i + '" aria-label="用这张壁纸">' +
              '<img data-gk="' + XZ.esc(k) + '" alt="">' +
              '<span class="lk-gal-x" data-gdel="' + i + '" aria-label="删掉这张">×</span></button>';
          }).join('');
          galEmpty.hidden = list.length > 0;
          gal.querySelectorAll('img[data-gk]').forEach(function (img) {
            var k = img.getAttribute('data-gk');
            if (XZ.media && XZ.media.url) XZ.media.url(k).then(function (u) { if (u) img.src = u; }).catch(function () {});
          });
        }
        paintGal();
        gal.addEventListener('click', function (e) {
          var del = e.target.closest ? e.target.closest('[data-gdel]') : null;
          if (del) {
            e.stopPropagation();
            var G = bgNow();
            var list = (G.gallery || []).slice();
            var i = +del.getAttribute('data-gdel');
            if (!(i >= 0 && i < list.length)) return;
            list.splice(i, 1);
            var active = G.active | 0;
            if (active >= list.length) active = Math.max(0, list.length - 1);
            write('bg', { gallery: list, active: active });
            paintGal();
            return;
          }
          var it = e.target.closest ? e.target.closest('[data-gi]') : null;
          if (!it) return;
          write('bg', { active: +it.getAttribute('data-gi') });
          paintGal();
        });
        bd.querySelector('#lkGalUp').addEventListener('change', function () {
          var files = Array.prototype.slice.call(this.files || []);
          if (!files.length) return;
          var px = XZ.picPx ? XZ.picPx('chuanxun') : 1200;
          var G = bgNow();
          var list = (G.gallery || []).slice();
          var added = 0;
          function next(i) {
            if (i >= files.length) {
              if (added) {
                write('bg', { gallery: list, active: G.active || 0 });
                paintGal();
                XZ.toast('加了 ' + added + ' 张壁纸');
              }
              return;
            }
            XZ.readImageScaled(files[i], px, function (url) {
              XZ.media.putData(url).then(function (r) {
                if (r && r.key) { list.push(r.key); added++; }
                next(i + 1);
              }).catch(function () { next(i + 1); });
            }, function () { next(i + 1); });
          }
          next(0);
        });

        /* ---- 方案库 ---- */
        function schList() { return XZ.beautySchemes(); }
        function paintSch() {
          var list = schList();
          var box = bd.querySelector('#lkSchList');
          box.innerHTML = list.map(schCard).join('');
          bd.querySelector('#lkSchEmpty').hidden = list.length > 0;
        }
        paintSch();
        bd.querySelector('#lkSchSave').addEventListener('click', function () {
          var name = (bd.querySelector('#lkSchName').value || '').trim().slice(0, 20);
          if (!name) { XZ.toast('先给方案起个名'); return; }
          var list = schList();
          list.unshift({ id: 's' + Date.now().toString(36), name: name, time: Date.now(), data: XZ.beautySnapshot(cid) });
          XZ.save();
          bd.querySelector('#lkSchName').value = '';
          paintSch();
          XZ.toast('存好了');
        });
        var prevSnap = null;
        function showBar(on, label) {
          var bar = bd.querySelector('#lkPrevBar');
          bar.hidden = !on;
          if (on && label) bar.querySelector('.lk-prevt').textContent = label;
        }
        bd.querySelector('#lkSchList').addEventListener('click', function (e) {
          var b2 = e.target.closest ? e.target.closest('button[data-sch]') : null;
          if (!b2) return;
          var i = +b2.getAttribute('data-si');
          var s = schList()[i];
          if (!s) return;
          var act = b2.getAttribute('data-sch');
          if (act === 'prev') {
            if (!prevSnap) prevSnap = XZ.beautySnapshot(cid);
            XZ.beautyApply(cid, scope, s.data || {});
            XZ.applyLook(cid);
            showBar(true, '正在预览「' + (s.name || '方案') + '」');
          } else if (act === 'use') {
            XZ.beautyApply(cid, scope, s.data || {});
            XZ.applyLook(cid);
            prevSnap = null;
            showBar(false);
            XZ.toast('用上了');
          } else if (act === 'del') {
            XZ.confirm({
              title: '删掉这个方案',
              body: '方案「' + (s.name || '未命名') + '」从库里去掉，外观本身不动。',
              okText: '删 除', danger: true
            }).then(function (yes) {
              if (!yes) return;
              schList().splice(i, 1);
              XZ.save();
              paintSch();
            });
          } else if (act === 'ren') {
            var card = bd.querySelector('.lk-sch[data-si="' + i + '"]');
            var nm = card.querySelector('.lk-sch-nm');
            if (card.querySelector('input')) return;
            var inp = document.createElement('input');
            inp.className = 'input lk-sch-rn';
            inp.maxLength = 20;
            inp.value = s.name || '';
            nm.replaceWith(inp);
            inp.focus();
            inp.select();
            var done = function () {
              var v = (inp.value || '').trim().slice(0, 20);
              if (v) { s.name = v; XZ.save(); }
              paintSch();
            };
            inp.addEventListener('keydown', function (ev2) {
              if (ev2.key === 'Enter') { ev2.preventDefault(); done(); }
              if (ev2.key === 'Escape') { paintSch(); }
            });
            inp.addEventListener('blur', done);
          }
        });
        bd.querySelector('#lkPrevBar').addEventListener('click', function (e) {
          var b2 = e.target.closest ? e.target.closest('button[data-pb]') : null;
          if (!b2) return;
          if (b2.getAttribute('data-pb') === 'back') {
            if (prevSnap) XZ.beautyApply(cid, scope, prevSnap);
            XZ.applyLook(cid);
            prevSnap = null;
            showBar(false);
          } else {
            prevSnap = null;
            showBar(false);
            XZ.toast('用上了');
          }
        });
        function schemeFile(s) {
          return JSON.stringify({
            __kind__: 'xz-chat-beauty', v: 1, name: s.name || '', time: Date.now(), data: s.data || {}
          }, null, 2);
        }
        bd.querySelector('#lkSchFile').addEventListener('click', function () {
          var s = { name: '当前设置', data: XZ.beautySnapshot(cid) };
          var blob = new Blob([schemeFile(s)], { type: 'application/json' });
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = '序字卡聊天美化-' + new Date().toISOString().slice(0, 10) + '.json';
          document.body.appendChild(a);
          a.click();
          setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
        });
        bd.querySelector('#lkSchCopy').addEventListener('click', function () {
          var s = { name: '当前设置', data: XZ.beautySnapshot(cid) };
          var txt = schemeFile(s);
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(txt).then(function () { XZ.toast('复制好了'); }, function () { XZ.toast('复制失败，试试下载'); });
          } else XZ.toast('这台设备不给复制，试试下载');
        });
        function backupBeforeImport() {
          var list = schList();
          list.unshift({
            id: 'b' + Date.now().toString(36),
            name: '导入前备份 · ' + new Date().toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
            time: Date.now(),
            data: XZ.beautySnapshot(cid)
          });
          var keep = 0;
          for (var i = list.length - 1; i >= 0; i--) {
            if (list[i].name && list[i].name.indexOf('导入前备份') === 0) {
              keep++;
              if (keep > 5) list.splice(i, 1);
            }
          }
        }
        function doImport(txt) {
          var parsed = null;
          try { parsed = JSON.parse(String(txt || '')); } catch (e) { parsed = null; }
          if (!parsed) { XZ.toast('这段不是方案 JSON'); return; }
          if (parsed.__kind__ && parsed.__kind__ !== 'xz-chat-beauty') { XZ.toast('不是序字卡的方案文件'); return; }
          var data = parsed.data || parsed;
          var clean = XZ.beautyClean(data);
          if (!clean) { XZ.toast('没认出任何可用的外观项'); return; }
          backupBeforeImport();
          XZ.beautyApply(cid, scope, clean);
          XZ.applyLook(cid);
          XZ.save();
          paintSch();
          XZ.toast('导入了');
        }
        bd.querySelector('#lkImpGo').addEventListener('click', function () {
          doImport(bd.querySelector('#lkImpIn').value);
        });
        bd.querySelector('#lkImpFile').addEventListener('change', function () {
          var f = (this.files || [])[0];
          if (!f) return;
          var r = new FileReader();
          r.onload = function () { doImport(r.result); };
          r.onerror = function () { XZ.toast('文件读不出来'); };
          r.readAsText(f);
        });

        /* ---- 自己调的监听：原样保留 ---- */
        if (XZ.CustomLook) {
          var UC = XZ.CustomLook;
          var ucPane = bd.querySelector('.lk-pane[data-p="user"]');
          if (ucPane) {
            var ucOn = ucPane.querySelector('#ucOn');
            function ucApply() { UC.apply(); }
            ucPane.querySelectorAll('[data-uc-tune]').forEach(function (box) {
              box.addEventListener('click', function (e) {
                var b2 = e.target.closest('button');
                if (!b2 || !box.contains(b2)) return;
                var k = box.dataset.ucTune;
                var o = UC.TUNE[k][+b2.dataset.i];
                if (!o) return;
                box.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
                b2.classList.add('on');
                var c = UC.cfg(); c.tw[k] = o.v;
                if (!c.on) {
                  c.on = true;
                  if (ucOn) { ucOn.checked = true; }
                  var ur = ucPane.querySelector('#ucUseRow');
                  if (ur) ur.hidden = false;
                }
                XZ.save();
                ucApply();
              });
            });
            var code = ucPane.querySelector('#ucCode');
            var cnt = ucPane.querySelector('#ucCount');
            if (code) {
              /* 手打/粘贴：当场写进配置并上墙（旧版是停笔 160ms 才上墙，
                 量具与用户都是「一贴就该看见」；上墙本身只是重建一条 <style>，很轻）。 */
              code.addEventListener('input', function () {
                var raw = code.value;
                if (cnt) cnt.textContent = raw.length + ' / ' + UC.MAX_CSS + ' 字';
                var c = UC.cfg();
                c.css = raw;
                if (!c.on && raw.trim()) {
                  c.on = true;
                  if (ucOn) ucOn.checked = true;
                  var ur = ucPane.querySelector('#ucUseRow');
                  if (ur) ur.hidden = false;
                }
                XZ.save();
                ucApply();
              });
            }
            if (ucOn) ucOn.addEventListener('change', function () {
              UC.cfg().on = this.checked;
              XZ.save();
              ucApply();
            });
            var cssUp = ucPane.querySelector('#ucCssUp');
            var cssFile = ucPane.querySelector('#ucCssFile');
            var cssClear = ucPane.querySelector('#ucCssClear');
            function takeCssFile(file) {
              if (!file) return;
              var r = new FileReader();
              r.onload = function () {
                var c = UC.cfg();
                c.css = UC.cleanCss ? UC.cleanCss(r.result) : String(r.result || '');
                c.on = true;
                XZ.save();
                if (code) code.value = c.css;
                if (cnt) cnt.textContent = c.css.length + ' / ' + UC.MAX_CSS + ' 字';
                if (ucOn) ucOn.checked = true;
                ucApply();
              };
              r.readAsText(file);
            }
            if (cssUp) cssUp.addEventListener('click', function () {
              if (cssFile) cssFile.click();
            });
            if (cssFile) cssFile.addEventListener('change', function () {
              takeCssFile((cssFile.files || [])[0]);
            });
            if (cssClear) cssClear.addEventListener('click', function () {
              var c = UC.cfg();
              c.css = '';
              XZ.save();
              if (code) code.value = '';
              if (cnt) cnt.textContent = '0 / ' + UC.MAX_CSS + ' 字';
              ucApply();
            });
            var fontUp = ucPane.querySelector('#ucFontUp');
            var fontDel = ucPane.querySelector('#ucFontDel');
            var fontOn = ucPane.querySelector('#ucFontOn');
            if (fontUp) fontUp.addEventListener('click', function () {
              var f = document.createElement('input');
              f.type = 'file';
              f.accept = '.woff2,.woff,.ttf,.otf';
              f.addEventListener('change', function () {
                var file = (f.files || [])[0];
                if (!file) return;
                UC.uploadFont(file).then(function (ok) {
                  if (!ok) { XZ.toast('这个字体传不上去'); return; }
                  XZ.closeSheet();
                  XZ.openBeautySettings();
                });
              });
              f.click();
            });
            if (fontDel) fontDel.addEventListener('click', function () {
              UC.clearFont();
              XZ.closeSheet();
              XZ.openBeautySettings();
            });
            if (fontOn) fontOn.addEventListener('change', function () {
              UC.cfg().fontOn = this.checked;
              XZ.save();
              ucApply();
            });
            var ucReset = ucPane.querySelector('#ucReset');
            if (ucReset) ucReset.addEventListener('click', function () {
              (XZ.confirm ? XZ.confirm({
                title: '全部还原',
                body: '自己调的样式、字体全清掉，回到出厂的样子。这一步收不回来。',
                okText: '还原', danger: true
              }) : Promise.resolve(true)).then(function (yes) {
                if (!yes) return;
                UC.reset();
                XZ.data.settings.lookTab = 'user'; XZ.save();
                XZ.closeSheet(); XZ.openBeautySettings();
              });
            });
          }
        }
      }, { full: true });
  };

  /* ---------- 横幅美化（2026-11-21）----------
     桌面前台弹窗那一条横幅自己的外观。跟「聊天美化」分开：
     那边改的是聊天页气泡（还分「这一位」），横幅是整站一条通知，
     不属于任何一个联系人，所以单独一页。
     控件全是成对/档位预设，点一格即写 settings.look.fg* → applyLook
     把令牌写到 root，上面那条真 .fg 预览跟真弹窗共用同一套变量。 */
  XZ.openFgBeauty = function () {
    var L = XZ.data.settings.look;
    if (!L || typeof L !== 'object') L = XZ.data.settings.look = {};
    var face = XZ.faceHTML ? XZ.faceHTML() : '';
    XZ.sheet('横幅美化',
      '<p class="hint">只管页面开着时顶上那一条前台弹窗，跟聊天页和哪一位联系人都无关；' +
      '不动的地方默认跟着站点主题走。</p>' +

      '<div class="fg-pv" id="fgPv"><div class="fg in">' +
      '<span class="fg-av">' + face + '</span>' +
      '<div class="fg-main"><div class="fg-hd"><span class="fg-tag">信箱</span>' +
      '<b class="fg-nm">' + XZ.esc(XZ.contactName()) + '</b></div>' +
      '<p class="fg-tx">你点小心思无处遁形…就算你现在很慌，也依然是安全的。</p></div>' +
      '</div></div>' +

      '<div class="row lk-row"><span class="k">底色与字色<small>成对预设：浅底配深字、深底配浅字，不给你配出读不清的一对</small></span>' +
      swatches('fgSkin', L.fgSkin) + '</div>' +
      '<div class="row lk-row"><span class="k">圆角<small>横幅四个角有多方，沿用气泡那四档</small></span>' +
      swatches('fgRadius', L.fgRadius) + '</div>' +
      '<div class="row lk-row"><span class="k">阴影<small>浮在内容上的深浅；要贴平就选「无」</small></span>' +
      swatches('fgShadow', L.fgShadow) + '</div>' +
      '<div class="row lk-row"><span class="k">字号<small>只改横幅的标题与正文，不动聊天页</small></span>' +
      swatches('fgFs', L.fgFs) + '</div>' +

      '<div class="row"><span class="k">站点主题与主色<small>外观、雪、主色——全站那套，横幅不跟着换色</small></span>' +
      '<button class="pbtn ghost" data-a="sitetheme" type="button">去 调 整</button></div>' +
      '<div class="row"><span class="k">全部回到主题<small>颜色、圆角、阴影、字号一次还原</small></span>' +
      '<button class="pbtn ghost" id="fgReset" type="button">还 原</button></div>' +
      '<p class="hint">改完不用保存：点一格就写进去，下一条横幅按新样子弹。</p>',
      function (bd) {
        /* 色板与档位同一口：写 look[data-lk]，0 号存 null＝回主题。 */
        bd.querySelectorAll('.lk-sw').forEach(function (box) {
          box.addEventListener('click', function (e) {
            var b = e.target.closest ? e.target.closest('button') : null;
            if (!b || !box.contains(b)) return;
            var kind = box.dataset.lk;
            var i = +b.dataset.i;
            box.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
            b.classList.add('on');
            XZ.data.settings.look[kind] = i === 0 ? null : i;
            XZ.save();
            XZ.applyLook();
          });
        });
        var rs = bd.querySelector('#fgReset');
        if (rs) rs.addEventListener('click', function () {
          ['fgSkin', 'fgRadius', 'fgShadow', 'fgFs'].forEach(function (k) {
            XZ.data.settings.look[k] = null;
          });
          XZ.save(); XZ.applyLook();
          XZ.closeSheet(); XZ.openFgBeauty();
          XZ.toast('横幅回到主题的样子了');
        });
        var sg = bd.querySelector('[data-a="sitetheme"]');
        if (sg) sg.addEventListener('click', function () {
          XZ.closeSheet(); XZ.openSiteTheme();
        });
      }, { full: true });
  };

  /* ---------- 天气（2026-11-21）----------
     用户口径：「把那个按钮放在侧边栏的底部」＋「下雨天、下雪天、小雪可以自己切换」
     ＋「节奏保持稳定、安静」，后来又点名要雨夹雪、薄雾与夜里的雪光。
     七格一页：停 / 下雨 / 雨夹雪 / 下雪 / 小雪 / 薄雾 / 雪光。
     雨与薄雾只落天气不换底色；雪、小雪、雨夹雪、雪光带冬天那套底色
     （winter.js 的 setWeather 里定）。预览小窗跟外面同一套形状与节奏，
     选哪一档当场换、当场看见。 */
  XZ.openWeather = function () {
    var cur = XZ.season ? XZ.season.weather() : 'none';
    var OPTS = [
      { k: 'none', n: '停', s: '安安静静' },
      { k: 'rain', n: '下雨', s: '细雨慢落' },
      { k: 'sleet', n: '雨夹雪', s: '雨里带几片' },
      { k: 'snow', n: '下雪', s: '密密地飘' },
      { k: 'flake', n: '小雪', s: '几片雪花' },
      { k: 'fog', n: '薄雾', s: '几乎不动' },
      { k: 'glow', n: '雪光', s: '夜里最亮' }
    ];
    XZ.sheet('天气',
      '<p class="hint">落在这台设备上的一层天气：节奏是稳的，不快、不密，不打断聊天。</p>' +
      '<div class="wx-pv" id="wxPv" aria-hidden="true"></div>' +
      '<div class="wx-grid" id="wxGrid">' +
      OPTS.map(function (o) {
        return '<button type="button" data-wx="' + o.k + '"' + (o.k === cur ? ' class="on"' : '') + '>' +
          '<b>' + o.n + '</b><small>' + o.s + '</small></button>';
      }).join('') +
      '</div>',
      function (bd) {
        var pv = bd.querySelector('#wxPv');
        var grid = bd.querySelector('#wxGrid');
        function paint(t) {
          if (pv) {
            pv.setAttribute('data-wx', t);
            pv.innerHTML = (XZ.season && XZ.season.preview) ? XZ.season.preview(t) : '';
          }
          grid.querySelectorAll('button').forEach(function (b) {
            b.classList.toggle('on', b.getAttribute('data-wx') === t);
          });
        }
        paint(cur);
        grid.addEventListener('click', function (e) {
          var b = e.target.closest ? e.target.closest('button') : null;
          if (!b || !grid.contains(b)) return;
          var t = b.getAttribute('data-wx');
          if (XZ.season) XZ.season.setWeather(t);
          paint(t);
          XZ.toast(t === 'none' ? '天气停了。' : '天气换成' + (WX_NAME[t] || '') + '了。');
        });
      });
  };

  /* ---------- 主题与主色（2026-11-21）----------
     全站一套：外观（透光/夜色）、雪、成套配色、主色。原先外观与雪挤在
     「聊天美化 → 整站」里，主色根本没有入口——那两样跟哪一位联系人都无关，
     所以搬出来单独一页；聊天美化那边只留一条跳转。
     主色默认只染三处：选中态（--accent-soft）、强调线与标签（--accent-2）、
     按钮底与开关轨道（--btn-fill / --sw-on）；「主色落点」调中/重时才把
     --tint 与部分大面一起带过去。成套配色另管底色/纸面/字色。 */
  XZ.openSiteTheme = function () {
    var L = XZ.data.settings.look;
    if (!L || typeof L !== 'object') L = XZ.data.settings.look = {};
    var sat = satOf(L);
    var winter = !!(XZ.season && XZ.season.on());
    var nightNow = function () {
      return ((XZ.data.settings.theme) || 'glass') === 'night';
    };
    var modeNow = function () { return nightNow() ? 'night' : 'light'; };
    var siteNow = function () { return siteSanitize(L.site); };
    var colorsNow = function () {
      var s = siteNow();
      return s ? s[modeNow()] : SITE_DEFAULT[modeNow()];
    };
    var C = colorsNow();
    var customHex = (typeof L.accentCustom === 'string' && hx2rgb(L.accentCustom)) ? L.accentCustom : '';
    /* 默认基线：存的是预设号或自选色；有它时 0 号色点的名字从「随主题」
       改成「默认」——点它就是回到存下来的那一枚，而不是回到中性。 */
    var dft = (L.accentDefault && typeof L.accentDefault === 'object') ? L.accentDefault : null;
    var dftName = '';
    if (dft) {
      if (typeof dft.custom === 'string' && hx2rgb(dft.custom)) dftName = dft.custom.toUpperCase();
      else if (dft.preset !== null && dft.preset !== undefined && LOOK.accent[+dft.preset]) dftName = LOOK.accent[+dft.preset].n;
    }
    var reach = (L.accentReach === 'mid' || L.accentReach === 'full') ? L.accentReach : '';
    function palHTML() {
      var m = modeNow();
      var s = siteNow();
      var pk = s ? s.preset : 'native';
      return SITE_PRESETS.map(function (p) {
        var v = p.k === 'native' ? { bg: SITE_DEFAULT[m].bg, paper: SITE_DEFAULT[m].paper } : p[m];
        return '<button type="button" class="pal-b' + (p.k === pk ? ' on' : '') + '" data-k="' + p.k + '">' +
          '<span class="pal-chip" style="--pc-bg:' + v.bg + ';--pc-paper:' + v.paper + '"></span>' +
          '<span>' + p.n + '</span></button>';
      }).join('');
    }
    function accentHTML() {
      var ann = nightNow() ? 'night' : 'light';
      /* 自选色在用时不要再让 0 号（随主题/默认）亮着，否则两枚同时选中。 */
      var sel = customHex ? -1
        : (L.accent === null || L.accent === undefined || L.accent === '') ? 0 : (+L.accent || 0);
      return LOOK.accent.map(function (o, i) {
        if (!i) {
          return '<button type="button" class="ac-b plain' + (sel === 0 ? ' on' : '') + '" data-i="0">' +
            '<i>' + (dftName ? '默' : '随') + '</i><span>' + (dftName ? '默认' : '随主题') + '</span></button>';
        }
        var v = o[ann] || { a: o.bg };
        return '<button type="button" class="ac-b' + (sel === i ? ' on' : '') + '" data-i="' + i + '">' +
          '<i style="--sw:' + (v.a || o.bg) + '"></i><span>' + o.n + '</span></button>';
      }).join('');
    }
    function freeRow(key, name, sub) {
      return '<div class="row"><span class="k">' + name + '<small>' + sub + '</small></span>' +
        '<div class="ac-pick">' +
        '<button type="button" class="ac-dot" id="palDot-' + key + '" style="--sw:' + C[key] + '" aria-label="' + name + '">' +
        '<span class="lk-sr">' + name + '</span></button>' +
        '<input type="color" id="pal-' + key + '" tabindex="-1" aria-label="' + name + '" value="' + C[key] + '">' +
        '<code class="ac-hex" id="palHex-' + key + '">' + C[key].toUpperCase() + '</code>' +
        '</div></div>';
    }
    XZ.sheet('主题与主色',
      '<p class="hint">整站一套：明暗、纸色、主色都能自己定；只换界面，不碰聊天记录。下面的配色会跟着外观自动换成昼/夜对应的一版。</p>' +

      /* 实样预览：主色只染小面积，光看色块看不出落点，这里把四样并排摆出来。 */
      '<div class="ac-pv"><div class="ac-pv-row">' +
      '<button class="pbtn" type="button" tabindex="-1">按 钮</button>' +
      '<input type="checkbox" class="sw" checked tabindex="-1" aria-hidden="true">' +
      '<span class="ac-pv-line">强调线</span>' +
      '<span class="ac-pv-sel">选中</span>' +
      '</div></div>' +

      '<div class="row"><span class="k">外观<small>透光＝浅底；夜色那套适合晚上看</small></span>' +
      '<div class="seg" id="stTheme">' +
      THEMES.map(function (t) {
        return '<button type="button" data-v="' + t.k + '"' + ((XZ.data.settings.theme || 'glass') === t.k ? ' class="on"' : '') + '>' + t.n + '</button>';
      }).join('') + '</div></div>' +

      /* 饱和度（2026-11-21）：整套界面配色的浓淡，只动底/纸/字，
         不碰图片与聊天记录。0＝全灰，100＝原样，300＝最浓。 */
      '<div class="row"><span class="k">饱和度<small>整套界面配色的浓淡；0＝全灰，100＝原样，300＝最浓</small></span>' +
      '<div class="sat-row"><input type="range" id="stSat" min="0" max="300" step="10" value="' + sat + '" aria-label="界面饱和度">' +
      '<output id="stSatV" for="stSat">' + sat + '%</output></div></div>' +

      /* 雪：整页面板盖住雪层，开关左边挂小窗预览，点一下当场看见。
         雨、小雪与「停」在侧边栏底部那枚天气钮里换（XZ.openWeather）——
         这里只留一枚「雪开/雪停」的快捷开关。 */
      '<div class="row"><span class="k">雪<small>窗外那场，落在玻璃后面；雨和小雪在侧边栏底部的天气钮里换</small></span>' +
      '<span class="lk-snowwin' + (winter ? ' on' : '') + '" id="lkSnowWin" aria-hidden="true"></span>' +
      '<button class="snowbtn' + (winter ? ' on' : '') + '" id="stSnow" type="button" aria-pressed="' + (winter ? 'true' : 'false') + '" aria-label="下雪 / 停雪">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9"/>' +
      '<path d="M12 6.6 10.2 4.8M12 6.6l1.8-1.8M12 17.4l-1.8 1.8M12 17.4l1.8 1.8"/>' +
      '<path d="M8.2 8.9 6.4 8.3M8.2 8.9 7.6 7.1M15.8 15.1l1.8.6M15.8 15.1l.6 1.8M8.2 15.1l-1.8.6M8.2 15.1l-.6 1.8M15.8 8.9l1.8-.6M15.8 8.9l.6-1.8"/>' +
      '</svg></button></div>' +

      '<div class="lk-sec">整站配色</div>' +
      '<div class="row lk-row"><span class="k">成套配色<small>一次换底色、纸面与字色；点「原生」回到出厂那套</small></span>' +
      '<div class="pal-grid" id="stPalette">' + palHTML() + '</div></div>' +

      '<div class="pal-free" id="stFree">' +
      freeRow('bg', '底色', '整页后面那层；深浅变了，边线与阴影会自动跟') +
      freeRow('paper', '纸面', '卡片、面板、稿纸的底') +
      freeRow('text', '文字', '正文的墨色；太淡会自动压到读得清的一档') +
      '</div>' +
      '<div class="row"><span class="k">自由取色<small>只改当前外观这一版；切到夜色会换另一版，互不覆盖</small></span>' +
      '<button class="pbtn ghost" id="stPaletteReset" type="button">回到原生</button></div>' +

      '<div class="lk-sec">主色</div>' +
      '<div class="row lk-row"><span class="k">主色<small>标签、强调线与按钮跟着走；浅底深底各配一档</small></span>' +
      '<div class="ac-grid" id="stAccent">' + accentHTML() + '</div></div>' +

      /* 自定义取色（2026-11-21）：色板到不了的颜色自己取；
         取完先按对比度压到读得清的档，预览条当场跟着变。 */
      '<div class="row lk-row"><span class="k">自定义主色<small>自己取一个色；太浅或太深会自动压到读得清的档</small></span>' +
      '<div class="ac-pick">' +
      '<button type="button" class="ac-dot' + (customHex ? ' on' : '') + '" id="acCustomBtn" aria-label="自定义取色"' +
      ' style="--sw:' + (customHex || 'var(--card-2)') + '"><span class="lk-sr">自定义取色</span></button>' +
      '<input type="color" id="acCustom" tabindex="-1" aria-label="自定义主色" value="' + (customHex || '#3f6b86') + '">' +
      '<code class="ac-hex" id="acHex">' + (customHex ? customHex.toUpperCase() : '未选') + '</code>' +
      '</div></div>' +

      /* 主色落点（2026-11-21 用户：主色只落小面积＝阉割）：
         轻＝只点小面积；中＝选中底/按钮底也带上；重＝连大面底色一起偏过去。 */
      '<div class="row"><span class="k">主色落点<small>轻＝只点小面积；中＝选中底和按钮底也带上；重＝连大面底色一起偏过去</small></span>' +
      '<div class="seg" id="stReach">' +
      [['', '轻'], ['mid', '中'], ['full', '重']].map(function (o) {
        return '<button type="button" data-v="' + o[0] + '"' + (reach === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>';
      }).join('') + '</div></div>' +

      /* 默认基线（2026-11-21）：把当下这枚（预设或自选色）存成默认。
         存完「还原」回它而不是回中性；不想要了可以清除。 */
      '<div class="row"><span class="k">默认主色<small>' +
      (dftName ? '已存：' + XZ.esc(dftName) + '；点「还原」回到它' : '还没存；选好主色后点右边存成默认') +
      '</small></span>' +
      '<div class="ac-acts">' +
      '<button class="pbtn ghost" id="acSaveDefault" type="button">保存为默认</button>' +
      (dftName ? '<button class="pbtn ghost" id="acClearDefault" type="button">清 除</button>' : '') +
      '</div></div>' +

      '<div class="row"><span class="k">' + (dftName ? '主色回到默认' : '主色回到随主题') +
      '<small>' + (dftName ? '外观和雪不动，主色回到已存的默认' : '外观和雪不动，只把主色退回中性') + '</small></span>' +
      '<button class="pbtn ghost" id="stAccentReset" type="button">还 原</button></div>' +
      '<p class="hint">整套配色与主色都会记在本机；换机器时随整档导出走。</p>',

      function (bd) {
        var acT = null;
        function lazySave() {
          if (acT) clearTimeout(acT);
          acT = setTimeout(function () { acT = null; XZ.save(); }, 300);
        }
        function flushSave() {
          if (acT) { clearTimeout(acT); acT = null; }
          XZ.save();
        }
        /* 换外观后，把配色小样、三个取色器与主色色点换成对应昼/夜那一版。
           饱和度滑杆大于/小于 100 时，色点和色值显示「实际生效」的那一档；
           取色器里仍存基准色，避免一取色就把滑杆的倍率又乘一遍。 */
        function sync() {
          var m = modeNow();
          var s = siteNow();
          var pk = s ? s.preset : 'native';
          var f = satOf(L) / 100;
          var eff = function (hex) { return f === 1 ? hex : (satCssColor(hex, f) || hex); };
          bd.querySelectorAll('#stPalette .pal-b').forEach(function (b) {
            b.classList.toggle('on', b.dataset.k === pk);
            var p = sitePresetOf(b.dataset.k);
            var v = p.k === 'native'
              ? { bg: SITE_DEFAULT[m].bg, paper: SITE_DEFAULT[m].paper }
              : p[m];
            var chip = b.querySelector('.pal-chip');
            if (chip) {
              chip.style.setProperty('--pc-bg', eff(v.bg));
              chip.style.setProperty('--pc-paper', eff(v.paper));
            }
          });
          var c = s ? s[m] : SITE_DEFAULT[m];
          ['bg', 'paper', 'text'].forEach(function (k) {
            var inp = bd.querySelector('#pal-' + k);
            var dot = bd.querySelector('#palDot-' + k);
            var hex = bd.querySelector('#palHex-' + k);
            if (inp) inp.value = c[k];
            if (dot) dot.style.setProperty('--sw', eff(c[k]));
            if (hex) hex.textContent = String(eff(c[k])).toUpperCase();
          });
          bd.querySelectorAll('#stAccent .ac-b[data-i]').forEach(function (b) {
            var i = +b.dataset.i;
            if (!i) return;
            var o = LOOK.accent[i];
            if (!o) return;
            var vv = o[m] || { a: o.bg };
            var circle = b.querySelector('i');
            if (circle) circle.style.setProperty('--sw', vv.a || o.bg);
          });
        }

        bd.querySelectorAll('#stTheme button').forEach(function (b) {
          b.addEventListener('click', function () {
            bd.querySelectorAll('#stTheme button').forEach(function (x) { x.classList.remove('on'); });
            b.classList.add('on');
            XZ.data.settings.theme = b.dataset.v;
            XZ.save();
            XZ.applyTheme();
            sync();
          });
        });

        /* 饱和度：拖动即改，松手落盘；只走 applyLook，不动图片与聊天记录。 */
        var stSat = bd.querySelector('#stSat'), stSatV = bd.querySelector('#stSatV');
        if (stSat) {
          stSat.addEventListener('input', function () {
            var v = Math.max(0, Math.min(300, +stSat.value || 0));
            L.sat = v;
            if (stSatV) stSatV.textContent = v + '%';
            XZ.applyLook();
            if (XZ.syncThemeColor) XZ.syncThemeColor();
            sync();
            lazySave();
          });
          stSat.addEventListener('change', flushSave);
        }

        /* 成套配色：点哪套写哪套（昼/夜两版一起进档案），原生＝清空。 */
        bd.querySelectorAll('#stPalette .pal-b').forEach(function (b) {
          b.addEventListener('click', function () {
            var p = sitePresetOf(b.dataset.k);
            if (p.k === 'native') L.site = null;
            else L.site = { preset: p.k, light: siteCopy(p.light), night: siteCopy(p.night) };
            XZ.save();
            XZ.applyLook();
            XZ.syncThemeColor();
            sync();
          });
        });

        /* 自由取色：三个取色器只改当前外观那一版；另一版留着不动。 */
        function ensureSite() {
          var s = siteSanitize(L.site);
          if (s) return s;
          s = { preset: '', light: siteCopy(SITE_DEFAULT.light), night: siteCopy(SITE_DEFAULT.night) };
          L.site = s;
          return s;
        }
        ['bg', 'paper', 'text'].forEach(function (key) {
          var inp = bd.querySelector('#pal-' + key);
          var dot = bd.querySelector('#palDot-' + key);
          var hex = bd.querySelector('#palHex-' + key);
          if (!inp || !dot) return;
          dot.addEventListener('click', function () { inp.click(); });
          inp.addEventListener('input', function () {
            var v = String(this.value || '');
            if (!hx2rgb(v)) return;
            var s = ensureSite();
            s[modeNow()][key] = v;
            s.preset = '';
            L.site = s;
            dot.style.setProperty('--sw', v);
            if (hex) hex.textContent = v.toUpperCase();
            bd.querySelectorAll('#stPalette .pal-b').forEach(function (x) { x.classList.remove('on'); });
            XZ.applyLook();
            XZ.syncThemeColor();
            lazySave();
          });
          inp.addEventListener('change', flushSave);
        });
        var pr = bd.querySelector('#stPaletteReset');
        if (pr) pr.addEventListener('click', function () {
          L.site = null;
          XZ.save();
          XZ.applyLook();
          XZ.syncThemeColor();
          sync();
          XZ.toast('整站配色回到出厂了');
        });

        var snowBtn = bd.querySelector('#stSnow');
        var snowWin = bd.querySelector('#lkSnowWin');
        function paintSnowWin(on) {
          if (!snowWin) return;
          snowWin.classList.toggle('on', on);
          snowWin.innerHTML = (on && XZ.season && XZ.season.preview) ? XZ.season.preview() : '';
        }
        paintSnowWin(winter);
        if (snowBtn) {
          snowBtn.addEventListener('click', function () {
            var now = !(XZ.season && XZ.season.on());
            if (XZ.season) XZ.season.set(now);
            snowBtn.classList.toggle('on', now);
            snowBtn.setAttribute('aria-pressed', now ? 'true' : 'false');
            paintSnowWin(now);
            if (XZ.syncThemeColor) XZ.syncThemeColor();
            XZ.toast(now ? '雪下起来了' : '雪停了');
          });
        }

        /* 主色：点色点＝预设接管，自选色让位；0 号存 null＝回主题。 */
        bd.querySelectorAll('#stAccent .ac-b').forEach(function (b) {
          b.addEventListener('click', function () {
            var i = +b.dataset.i;
            L.accent = i === 0 ? null : i;
            L.accentCustom = '';
            XZ.save();
            XZ.applyLook();
            bd.querySelectorAll('#stAccent .ac-b').forEach(function (x) { x.classList.remove('on'); });
            b.classList.add('on');
            var d0 = bd.querySelector('#acCustomBtn'); if (d0) d0.classList.remove('on');
            var h0 = bd.querySelector('#acHex'); if (h0) h0.textContent = '未选';
          });
        });
        /* 自定义取色：input 拖色时即时上屏，落盘 300ms 尾随防抖。 */
        var colorEl = bd.querySelector('#acCustom');
        var dotEl = bd.querySelector('#acCustomBtn');
        var hexEl = bd.querySelector('#acHex');
        if (dotEl && colorEl) {
          dotEl.addEventListener('click', function () { colorEl.click(); });
          colorEl.addEventListener('input', function () {
            var v = String(this.value || '');
            if (!hx2rgb(v)) return;
            L.accent = null;      /* 自选接管，预设让位 */
            L.accentCustom = v;
            XZ.applyLook();
            if (hexEl) hexEl.textContent = v.toUpperCase();
            if (dotEl) { dotEl.style.setProperty('--sw', v); dotEl.classList.add('on'); }
            bd.querySelectorAll('#stAccent .ac-b').forEach(function (x) { x.classList.remove('on'); });
            lazySave();
          });
          colorEl.addEventListener('change', flushSave);
        }
        /* 主色落点：轻=原样；中/重把 --tint 与部分大面带过去。
           还没选主色时先给一支雾蓝——没有主色时「落点」无从谈起。 */
        bd.querySelectorAll('#stReach button').forEach(function (b) {
          b.addEventListener('click', function () {
            var v = b.dataset.v || '';
            var hasAccent = (L.accent !== null && L.accent !== undefined && L.accent !== '') ||
              (typeof L.accentCustom === 'string' && hx2rgb(L.accentCustom)) || !!L.accentDefault;
            bd.querySelectorAll('#stReach button').forEach(function (x) { x.classList.remove('on'); });
            b.classList.add('on');
            L.accentReach = v || null;
            if (v && !hasAccent) {
              L.accent = 1;
              L.accentCustom = '';
              bd.querySelectorAll('#stAccent .ac-b').forEach(function (x) {
                x.classList.toggle('on', x.dataset.i === '1');
              });
              var dd = bd.querySelector('#acCustomBtn'); if (dd) dd.classList.remove('on');
              var hh = bd.querySelector('#acHex'); if (hh) hh.textContent = '未选';
              XZ.toast('先给你选了雾蓝；想换再点上面的色点');
            }
            XZ.save();
            XZ.applyLook();
            XZ.syncThemeColor();
          });
        });
        /* 存默认：把当下这枚（自选色优先、其次预设）记成基线。
           存完仍是同一个颜色，只是「还原」从此回到它。 */
        var sd = bd.querySelector('#acSaveDefault');
        if (sd) sd.addEventListener('click', function () {
          var lk = XZ.data.settings.look;
          if (typeof lk.accentCustom === 'string' && hx2rgb(lk.accentCustom)) {
            lk.accentDefault = { custom: lk.accentCustom };
          } else if (lk.accent !== null && lk.accent !== undefined && lk.accent !== '') {
            lk.accentDefault = { preset: +lk.accent };
          } else {
            XZ.toast('先选一个主色或取个色，再存默认');
            return;
          }
          XZ.save();
          XZ.closeSheet(); XZ.openSiteTheme();
          XZ.toast('已存为默认主色');
        });
        /* 清除默认：只摘基线，当下这枚颜色不动；再点「还原」才回中性。 */
        var cd = bd.querySelector('#acClearDefault');
        if (cd) cd.addEventListener('click', function () {
          XZ.data.settings.look.accentDefault = null;
          XZ.save(); XZ.applyLook();
          XZ.closeSheet(); XZ.openSiteTheme();
          XZ.toast('默认主色清掉了');
        });
        var ar = bd.querySelector('#stAccentReset');
        if (ar) ar.addEventListener('click', function () {
          var hasD = !!XZ.data.settings.look.accentDefault;
          XZ.data.settings.look.accent = null;
          XZ.data.settings.look.accentCustom = '';
          XZ.save(); XZ.applyLook();
          XZ.closeSheet(); XZ.openSiteTheme();
          XZ.toast(hasD ? '主色回到默认了' : '主色回到中性了');
        });
      }, { full: true });
  };

  /* ---------- 屏幕适配（2026-11-20）----------
     用户口径：顶栏位置和底栏面板高度都该能各机各调，两项一起收进
     「这台设备 → 屏幕适配」（底栏齿轮钮开的 `XZ.openDevicePanel()` 那一册；
     2026-11-20 夜前它单开在抽屉「设置」一格，用户要求「也放到底部的设置里」后并过去）。
     两样都是本机偏好（localStorage，不进 data、
     不随整档导出）：顶栏走 view-chuanxun 的 XZ.cxTopShift*，
     面板高度走 XZ.cxPanel*（六块面板共用的 --cx-panel-h）。
     面板里的滑杆改完当场落账；聊天页里另有现场入口：长按顶栏圆钮进顶栏调整态，
     长按底栏（输入行／功能钮那排都行）进面板高度调整态（屏底「面板高度」滑杆，
     没开面板时自动摊表情包当预览；2026-11-21 起把手不再跟着开面板现身）。 */
  XZ.openScreenFit = function () {
    var top = XZ.cxTopShift ? XZ.cxTopShift() : 0;
    var pan = XZ.cxPanelH ? XZ.cxPanelH() : 48;
    var topRead = function (v) { return v ? (v > 0 ? '+' : '') + v + 'px' : '默认'; };
    var panRead = function (v) { return v + '% · 约 ' + Math.round((window.innerHeight || 0) * v / 100) + 'px'; };
    /* 「显示系统状态栏」只在 APK 里出现：浏览器/PWA 自己有浏览器栏，摆了也没用。 */
    var apkOn = !!(XZ.apk && XZ.apk.on());
    var sbShown = false;
    if (apkOn) { try { sbShown = !!window.XZAndroid.isStatusBarShown(); } catch (e) {} }
    XZ.sheet('屏幕适配',
      '<p class="hint">贴得太顶或面板太矮时在这调；只记在这台设备上，不随存档走。</p>' +

      '<div class="pcard"><div class="pcard-hd">顶栏<span>' + topRead(top) + '</span></div>' +
      '<div class="row"><span class="k">顶栏上下位置<small>整条顶栏一起挪，名字头像不脱队</small></span>' +
      '<div class="sf-ctl"><input type="range" id="sfTop" min="-40" max="160" step="1" value="' + top + '" aria-label="顶栏上下位置">' +
      '<span class="sf-val" id="sfTopVal">' + topRead(top) + '</span></div></div>' +
      '<div class="row"><span class="k">隐藏顶栏<small>藏起来后顶部留一枚很小的 ⌄，点它请回来</small></span>' +
      '<input type="checkbox" class="sw" id="sfHide"' + (XZ.cxHeroHide && XZ.cxHeroHide() ? ' checked' : '') + '></div>' +
      (apkOn ? '<div class="row"><span class="k">显示系统状态栏<small>开着露出手机状态栏；关掉保持全屏，顶栏自动避开刘海和挖孔</small></span>' +
      '<input type="checkbox" class="sw" id="sfStatusBar"' + (sbShown ? ' checked' : '') + '></div>' : '') +
      '<div class="sf-act"><button class="pbtn ghost" id="sfTopReset" type="button">回到默认</button>' +
      '<button class="pbtn ghost" id="sfTopGo" type="button">去聊天页调</button></div>' +
      '<p class="hint">聊天页里长按顶栏任一圆钮，也能直接拖着调。</p></div>' +

      '<div class="pcard"><div class="pcard-hd">底栏面板<span>' + panRead(pan) + '</span></div>' +
      '<div class="row"><span class="k">面板高度<small>表情包、礼物、外卖、红包、字卡抽屉、问答共用同一个上限</small></span>' +
      '<div class="sf-ctl"><input type="range" id="sfPan" min="' + (XZ.cxPanelMin || 24) + '" max="' + (XZ.cxPanelMax || 80) + '" step="1" value="' + pan + '" aria-label="底栏面板高度">' +
      '<span class="sf-val" id="sfPanVal">' + panRead(pan) + '</span></div></div>' +
      '<div class="sf-act"><button class="pbtn ghost" id="sfPanReset" type="button">回到默认</button></div>' +
      '<p class="hint">关掉这页后，在聊天页长按底栏（输入行或功能钮那一排都行）半秒，屏底会浮出「面板高度」滑杆，拖着调、点「好了」收工。</p></div>',

      function (bd) {
        var topEl = bd.querySelector('#sfTop');
        var topOut = bd.querySelector('#sfTopVal');
        if (topEl) topEl.addEventListener('input', function () {
          var v = XZ.cxTopShiftSet(this.value);
          if (topOut) topOut.textContent = topRead(v);
        });
        var topReset = bd.querySelector('#sfTopReset');
        if (topReset) topReset.addEventListener('click', function () {
          var v = XZ.cxTopShiftSet(0);
          if (topEl) topEl.value = v;
          if (topOut) topOut.textContent = topRead(v);
        });
        var hideEl = bd.querySelector('#sfHide');
        if (hideEl) hideEl.addEventListener('change', function () {
          if (XZ.cxHeroHideSet) XZ.cxHeroHideSet(this.checked);
        });
        var sbEl = bd.querySelector('#sfStatusBar');
        if (sbEl) sbEl.addEventListener('change', function () {
          try { window.XZAndroid.setStatusBarShown(this.checked); } catch (e) {}
          if (XZ.apk) XZ.apk.paint(); /* 显示状态栏时把安全区归零，别让顶栏空出两截 */
        });
        var topGo = bd.querySelector('#sfTopGo');
        if (topGo) topGo.addEventListener('click', function () {
          XZ.closeSheet();
          if (XZ.view === 'chuanxun') { if (XZ.cxTopAdjust) XZ.cxTopAdjust(); return; }
          XZ.pendingTopAdj = true;
          location.hash = '#/home';
        });

        var panEl = bd.querySelector('#sfPan');
        var panOut = bd.querySelector('#sfPanVal');
        if (panEl) panEl.addEventListener('input', function () {
          var v = XZ.cxPanelSet(this.value);
          if (panOut) panOut.textContent = panRead(v);
        });
        var panReset = bd.querySelector('#sfPanReset');
        if (panReset) panReset.addEventListener('click', function () {
          var v = XZ.cxPanelSet(XZ.cxPanelDef || 48);
          if (panEl) panEl.value = v;
          if (panOut) panOut.textContent = panRead(v);
        });
      }, { full: true });
  };

  /* ---------- 开屏图片（2026-11-24 十五改）----------
     用户口径：「开屏动画的图片取消，设置为用户自己上传图片」。开屏窗外那张霜枝景
     是内置的（js/boot.js 的 BG_DAY/BG_NIGHT），现在整段退场，窗外只认这张面板里传的图。
     三件事：① 传一张（压到铺满窗的尺寸 → 本机 IDB → settings.bootPic 记 'idb:key'）；
     ② 不要了（清引用＋删字节，开屏回到天光与雪）；③ 看一眼（XZ.splash.again 重放）。
     ⚠ 照片不进 data（localStorage 只有 5MB，一张照片就能吃干整份存档），
        settings 里只留一把钥匙；换机后钥匙指向的字节不在，boot.js 读不到就退天光。
     ⚠ 换图时旧字节要删，别让「查看存储」里堆一串没人认的 bootbg-*；
        删除后 XZ.media.forget 把地址缓存也撤掉（同 dvimg: 的口径）。 */
  XZ.openBootPic = function () {
    var PREFIX = 'idb:';
    function curKey() {
      var ref = (XZ.data && XZ.data.settings) ? (XZ.data.settings.bootPic || '') : '';
      return (typeof ref === 'string' && ref.indexOf(PREFIX) === 0 && ref.length > PREFIX.length)
        ? ref.slice(PREFIX.length) : '';
    }
    function body(has) {
      return '<p class="hint">开屏那扇窗，窗外放你的一张照片。照片只存在这台机器上，不跟着存档走。</p>' +
        '<div class="pcard"><div class="pcard-hd">窗外<span>' + (has ? '你传的照片' : '还没放照片') + '</span></div>' +
        '<div class="bpic-prev" id="bpPrev"><span class="bpic-none">' +
        (has ? '正在取这张照片…' : '没放照片<br><small>开屏只有天光和雪</small>') + '</span></div>' +
        '<div class="bpic-act">' +
        '<input type="file" id="bpFile" accept="image/*" hidden>' +
        '<button class="pbtn ghost" id="bpPick" type="button">' + (has ? '换一张' : '选一张照片') + '</button>' +
        (has ? '<button class="pbtn ghost" id="bpClear" type="button">不要了</button>' : '') +
        '<button class="pbtn ghost" id="bpLook" type="button">看一眼开屏</button>' +
        '</div>' +
        '<p class="hint">横着拍的照片最合适；传上来会压到屏幕上够用的尺寸，不占太多地方。</p>' +
        '</div>';
    }
    XZ.sheet('开屏图片', '', function (bd) {
      function dropBytes(k) {
        if (!k) return;
        if (XZ.media && XZ.media.forget) { try { XZ.media.forget(k); } catch (e) {} }
        if (XZ.idbDel) XZ.idbDel(k).catch(function () {});
      }
      function bind(has) {
        var fileEl = bd.querySelector('#bpFile');
        var pickEl = bd.querySelector('#bpPick');
        if (pickEl) pickEl.addEventListener('click', function () { fileEl.click(); });
        fileEl.addEventListener('change', function () {
          var f = this.files && this.files[0];
          this.value = '';                       /* 同一张想再选时还能触发 change */
          if (!f) return;
          XZ.readImageScaled(f, XZ.picPx('bg'), function (url) {
            var nk = (XZ.media && XZ.media.keyOf) ? XZ.media.keyOf('bootbg')
                                                  : ('bootbg-' + Date.now().toString(36));
            XZ.idbSet(nk, url).then(function () {
              var old = curKey();
              XZ.data.settings.bootPic = PREFIX + nk;
              XZ.save();
              if (old && old !== nk) dropBytes(old);
              XZ.toast('换好了，下次开屏就是这张');
              paint();
            }, function () {
              XZ.toast('这张图存不进本机，换一张试试。');
            });
          }, function () {
            XZ.toast('这张图打不开，换一张试试。');
          });
        });
        var clearEl = bd.querySelector('#bpClear');
        if (clearEl) clearEl.addEventListener('click', function () {
          var old = curKey();
          XZ.data.settings.bootPic = '';
          XZ.save();
          dropBytes(old);
          XZ.toast('撤掉了，开屏回到天光');
          paint();
        });
        var lookEl = bd.querySelector('#bpLook');
        if (lookEl) lookEl.addEventListener('click', function () {
          if (!XZ.splash || !XZ.splash.again) { XZ.toast('开屏这会儿不在。'); return; }
          XZ.closeSheet();
          XZ.splash.again();                   /* 等够时长自己退场，不用管 */
        });
      }
      function paint() {
        var k = curKey();
        bd.innerHTML = body(!!k);
        bind(!!k);
        if (!k) return;
        var box = bd.querySelector('#bpPrev');
        if (!box) return;
        XZ.media.url(k).then(function (u) {
          if (!u) throw new Error('empty');
          var im = new Image();
          im.alt = '';
          im.onload = function () { if (box) { box.innerHTML = ''; box.appendChild(im); } };
          im.onerror = function () {
            if (box) box.innerHTML = '<span class="bpic-none">这张照片找不着了<br><small>重新传一张就好</small></span>';
          };
          im.src = u;
        }).catch(function () {
          if (box) box.innerHTML = '<span class="bpic-none">这张照片找不着了<br><small>重新传一张就好</small></span>';
        });
      }
      paint();
    }, { full: true });
  };

  /* ---------- 版本更新 ----------
     版本号与更新记录只认 js/version.js 那一份；这里只负责排版。
     新的一版写进 CHANGELOG 最前面。
     ⚠ 排版按「天」分组，不按「版」平铺：一天常发好几版，一版一条会把同一天
       的日期重复十几遍（2026-11-20 那天就是 20 多版）。日期当小标题只写一次，
       版本挂在这天下面往下排；日期认不出的旧条目各自成一组，不并进别人那天。 */
  XZ.openVersion = function () {
    var V = XZ.VERSION || '0.1.0';
    var D = XZ.VERSION_DATE || '';
    var S = XZ.VERSION_STAGE || '开发测试中';
    var days = [], byDay = {};
    (XZ.CHANGELOG || []).forEach(function (e) {
      var d = e.d || '未注日期';
      if (!byDay[d]) { byDay[d] = { d: d, key: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '0000-00-00', list: [] }; days.push(byDay[d]); }
      byDay[d].list.push(e);
    });
    /* 天按日期倒序排：记录数组里偶尔会夹一条日期写到一半的（并行发版常见），
       不排序就会出现「11-20 → 11-21 → 11-20」这种回头路。日期写不出的沉到底。 */
    days.sort(function (a, b) { return a.key < b.key ? 1 : a.key > b.key ? -1 : 0; });
    var log = days.map(function (day) {
      var entries = day.list.map(function (e) {
        return '<div class="ver-entry">' +
          '<div class="ver-v">v' + XZ.esc(e.v || '') +
          (e.name ? '<b class="ver-name">' + XZ.esc(e.name) + '</b>' : '') + '</div>' +
          '<ul class="ver-items">' +
          (e.items || []).map(function (t) { return '<li>' + XZ.esc(t) + '</li>'; }).join('') +
          '</ul></div>';
      }).join('');
      return '<section class="ver-day">' +
        '<div class="ver-day-hd"><time>' + XZ.esc(day.d) + '</time>' +
        (day.list.length > 1 ? '<span class="ver-day-n">' + day.list.length + ' 版</span>' : '') +
        '</div>' + entries + '</section>';
    }).join('');
    XZ.sheet('版本更新',
      '<div class="ver-hd">' +
      '<div class="ver-no">v' + XZ.esc(V) + '</div>' +
      '<span class="ver-tag">' + XZ.esc(S) + '</span>' +
      (D ? '<p class="ver-meta">构建日期 ' + XZ.esc(D) + '</p>' : '') +
      '</div>' +
      '<div class="sec-hd">更新记录</div>' +
      (log || '<p class="hint">还没有更新记录。</p>') +
      '<p class="hint">这个站没有账号，数据只存在这台机器上。</p>',
      null, { full: true });
  };

  /* ---------- 查看存储（设备级）----------
     照言字卡那套：先说「占了多少」，再说「能腾出来的」，最后给浏览器配额。
     能腾的部分是真能砍的——孤儿媒体（IndexedDB 里没有 data 引用、也不是自定义音效的字节）。
     ⚠ sound: 前缀的 key 不能算孤儿：自定义音效只靠 settings.sounds.*.custom 标记活着，
        data 里没有 idb: 引用。按引用算会把它当成垃圾删掉（用户上传的铃声就没了）。 */
  function fmtBytes(n) {
    if (!n && n !== 0) return '读不到';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }
  /* 本机 localStorage 实账：原来只数 xuzika-v1，漏掉 xuzika-pics（内联图大头）、
     草稿、搜索记录、界面偏好。UTF-16 口径（每字符 2 字节），与配额口径略有出入。 */
  function localStats() {
    var out = { save: 0, pics: 0, other: 0, otherN: 0, total: 0, ok: false };
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k == null) continue;
        var n = (localStorage.getItem(k) || '').length * 2;
        out.total += n;
        if (k === 'xuzika-v1') out.save = n;
        else if (XZ.PICS_KEY && k === XZ.PICS_KEY) out.pics = n;
        else { out.other += n; out.otherN++; }
      }
      out.ok = true;
    } catch (e) {}
    return out;
  }

  XZ.openStorage = function () {
    XZ.sheet('查看存储',
      '<p class="hint">数字是浏览器报的，可能略有出入。</p>' +
      '<div class="pcard"><div class="pcard-hd">各处占了多少<span id="svCounts">…</span></div>' +
      '<div class="row"><span class="k">整份存档<small>字卡、聊天、信件、设置</small></span>' +
      '<span class="v" id="svSave">…</span></div>' +
      '<div class="row"><span class="k">本机其他字节<small id="svLocalTip">内联图、草稿、偏好等</small></span>' +
      '<span class="v" id="svLocalOther">…</span></div>' +
      '<div class="row"><span class="k">图片<small>聊天里发过的</small></span>' +
      '<span class="v" id="svImg">…</span></div>' +
      '<div class="row"><span class="k">语音<small>录下来发过的</small></span>' +
      '<span class="v" id="svAudio">…</span></div>' +
      '<div class="row"><span class="k">其他<small>头像、字卡配图、自定义音效</small></span>' +
      '<span class="v" id="svOther">…</span></div></div>' +
      '<div class="pcard"><div class="pcard-hd">能腾出来的</div>' +
      '<div class="row"><span class="k">孤儿媒体<small id="svOrphanTip">正在核对引用</small></span>' +
      '<button class="pbtn ghost" id="svClean" type="button" disabled>清理</button></div></div>' +
      '<div class="pcard"><div class="pcard-hd">浏览器配额</div>' +
      '<div class="row"><span class="k">已用 / 可用<small>整个站点在这个浏览器里的用量</small></span>' +
      '<span class="v" id="svQuota">…</span></div>' +
      '<p class="hint">图片与语音不进导出的 JSON；「导出数据 → 全部清空」会把本机字节一起清掉。</p></div>',
      function (bd) {
        var put = function (id, text) { var el = bd.querySelector('#' + id); if (el) el.textContent = text; };
        var orphan = null;

        var paintOrphan = function (r) {
          orphan = r;
          var tip = bd.querySelector('#svOrphanTip');
          var btn = bd.querySelector('#svClean');
          if (!tip || !btn) return;
          if (r.items > 0) {
            tip.textContent = r.items + ' 项没用了（消息/字卡已经删掉，字节还留着）· ' + fmtBytes(r.bytes);
            btn.disabled = false;
          } else {
            tip.textContent = '没有可腾的——已经干净了';
            btn.disabled = true;
          }
        };

        /* 就地刷新：清理完不再 closeSheet + openStorage（那会把面板闪掉重开，
           还会让正在看的数字白闪一遍）。一次扫描结果同时喂统计和孤儿判定。 */
        var refresh = function () {
          var ls = localStats();
          if (ls.ok) {
            put('svSave', fmtBytes(ls.save));
            put('svLocalOther', fmtBytes(ls.pics + ls.other));
            var localTip = bd.querySelector('#svLocalTip');
            if (localTip) {
              if (ls.pics && ls.other) localTip.textContent = '内联图 ' + fmtBytes(ls.pics) + '，其余 ' + ls.otherN + ' 项';
              else if (ls.pics) localTip.textContent = '内联图（不进整份存档）';
              else if (ls.other) localTip.textContent = '草稿、搜索记录、界面偏好等 ' + ls.otherN + ' 项';
              else localTip.textContent = '没有别的本机字节';
            }
          } else {
            put('svSave', '读不到'); put('svLocalOther', '读不到');
          }

          var chats = XZ.data.chats || {};
          var msgN = 0;
          Object.keys(chats).forEach(function (id) { msgN += (chats[id].msgs || []).length; });
          put('svCounts', XZ.cardCount() + ' / ' + msgN + ' / ' + (XZ.data.letters || []).length);

          if (XZ.idbScan && XZ.idbOrphans) {
            XZ.idbScan().then(function (scan) {
              put('svImg', fmtBytes(scan.image) + ' · ' + scan.imageN + ' 张');
              put('svAudio', fmtBytes(scan.audio) + ' · ' + scan.audioN + ' 段');
              put('svOther', fmtBytes(scan.other) + ' · ' + scan.otherN + ' 项');
              return XZ.idbOrphans(scan);   // 复用这次扫描，不再开第二遍游标
            }).then(function (r) {
              paintOrphan(r);
            }).catch(function () {
              put('svImg', '读不到'); put('svAudio', '读不到'); put('svOther', '读不到');
              var tip = bd.querySelector('#svOrphanTip');
              if (tip) tip.textContent = '核对不了引用，先不清';
              var btn = bd.querySelector('#svClean');
              if (btn) btn.disabled = true;
            });
          } else {
            put('svImg', '这台不支持'); put('svAudio', '这台不支持'); put('svOther', '这台不支持');
            var tip0 = bd.querySelector('#svOrphanTip');
            if (tip0) tip0.textContent = '这台不支持核对';
          }

          if (navigator.storage && navigator.storage.estimate) {
            navigator.storage.estimate().then(function (q) {
              put('svQuota', q.usage != null ? fmtBytes(q.usage) + ' / ' + (q.quota != null ? fmtBytes(q.quota) : '不限') : '读不到');
            }).catch(function () { put('svQuota', '读不到'); });
          } else {
            put('svQuota', '这台浏览器不提供');
          }
        };

        var clean = bd.querySelector('#svClean');
        if (clean) clean.addEventListener('click', function () {
          if (!orphan || !orphan.items || !XZ.idbDelMany) return;
          var job = orphan, byKey = {};
          job.list.forEach(function (o) { byKey[o.key] = o.bytes; });
          XZ.confirm({
            title: '清理孤儿媒体',
            body: '删掉 ' + job.items + ' 项已经没在用的图片/语音字节。聊天和字卡里的内容不受影响。',
            okText: '清 理', danger: true
          }).then(function (yes) {
            if (!yes) return;
            clean.disabled = true;
            XZ.idbDelMany(job.keys).then(function (res) {
              var freed = 0;
              res.ok.forEach(function (k) { freed += byKey[k] || 0; });
              var msg = '腾出 ' + fmtBytes(freed) + '，已清 ' + res.ok.length + ' 项';
              if (res.fail.length) msg += '；' + res.fail.length + ' 项没删掉，面板已更新';
              XZ.toast(msg);
            }).catch(function () {
              XZ.toast('清理没成功，再试一次');
            }).then(function () {
              orphan = null;
              refresh();   // 就地重算，失败的仍在列表里可再清
            });
          });
        });

        refresh();
      }, { full: true });
  };

  /* ---------- 导出 / 导入整份数据 ---------- */
  XZ.openExportData = function () {
    /* 只导一位的聊天：先列人，点谁就摊开格式（TXT 给人读 / JSON 给程序读）。
       与整份导出分开摆——整份是搬机器用的，这一份是「我只要和这个人的对话」。 */
    var cs = XZ.contacts();
    var chatRows = cs.map(function (c) {
      var n = (((XZ.data.chats || {})[c.id] || {}).msgs || []).length;
      return '<div class="ex-chat-row"><span class="ex-chat-name">' + XZ.esc(c.name || 'TA') +
        '<small>' + n + ' 条对话</small></span>' +
        '<button class="pbtn ghost" type="button" data-chat-txt="' + XZ.esc(c.id) + '">TXT</button>' +
        '<button class="pbtn ghost" type="button" data-chat-json="' + XZ.esc(c.id) + '">JSON</button></div>';
    }).join('');
    XZ.sheet('导出数据',
      '<div class="pcard"><div class="pcard-hd">整份存档</div>' +
      '<button class="pbtn wide" id="exGo" type="button">导 出 整 份 存 档</button>' +
      '<p class="hint">字卡库、聊天记录、信件、设置一起打包；文件只在你点导出时落到本机。</p></div>' +
      '<div class="pcard"><div class="pcard-hd">只导某一位的聊天<span>TXT 给人读 · JSON 留原样</span></div>' +
      '<div class="ex-chat-list">' + (chatRows || '<p class="hint">还没有联系人。</p>') + '</div></div>' +
      '<div class="pcard"><div class="pcard-hd">字卡与清理</div>' +
      '<div class="row"><span class="k">只导字卡<small>导成言字卡或 mochi 认得的格式</small></span>' +
      '<button class="pbtn ghost" id="exCards" type="button">去字卡库</button></div>' +
      '<div class="row"><span class="k">全部清空<small>本机的字卡、聊天、信件都会没</small></span>' +
      '<button class="pbtn ghost" id="exWipe" type="button">清空</button></div></div>',
      function (bd) {
        bd.querySelector('#exGo').addEventListener('click', function () {
          var blob = new Blob([JSON.stringify(XZ.data, null, 2)], { type: 'application/json' });
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'xuzika-' + Date.now() + '.json';
          document.body.appendChild(a);
          a.click();
          setTimeout(function () { URL.revokeObjectURL(a.href); a.parentNode.removeChild(a); }, 400);
          XZ.closeSheet();
          XZ.toast('一份 JSON 存档已经落到本机。');
        });
        /* 按人导出：文件名带名字，日期用当天，免得导几份分不清是谁的。 */
        function exportChat(cid, fmt) {
          var name = (XZ.contactName(cid) || 'TA').replace(/[\\/:*?"<>|]/g, '_');
          var day = new Date().toISOString().slice(0, 10);
          if (fmt === 'txt') {
            XZ.download('序字卡-' + name + '-聊天-' + day + '.txt', XZ.chatExportText(cid), 'text/plain');
          } else {
            XZ.download('序字卡-' + name + '-聊天-' + day + '.json', XZ.chatExportJSON(cid), 'application/json');
          }
          XZ.toast('和「' + XZ.contactName(cid) + '」的聊天已导出（' + fmt.toUpperCase() + '）。');
        }
        bd.querySelectorAll('[data-chat-txt]').forEach(function (b) {
          b.addEventListener('click', function () { exportChat(b.getAttribute('data-chat-txt'), 'txt'); });
        });
        bd.querySelectorAll('[data-chat-json]').forEach(function (b) {
          b.addEventListener('click', function () { exportChat(b.getAttribute('data-chat-json'), 'json'); });
        });
        bd.querySelector('#exCards').addEventListener('click', function () {
          XZ.closeSheet();
          XZ.go('cards');
        });
        bd.querySelector('#exWipe').addEventListener('click', function () {
          XZ.closeSheet();
          XZ.confirm({
            title: '全部清空',
            body: '字卡、聊天、信件、牌册都会没。这一步收不回来。',
            okText: '清空', danger: true
          }).then(function (yes) {
            if (!yes) return;
            /* 本机字节也要清：以前只删 localStorage 两只键，IDB 里几十 MB 的图片、
               语音、相册原图全留着——「全部清空」名不副实，还占着配额。
               先清 IDB 再删主档，都落定才刷新（清失败也别让主档单独删掉）。 */
            var wipe = XZ.idbClear ? XZ.idbClear() : Promise.resolve();
            Promise.resolve(wipe).catch(function () {}).then(function () {
              try { localStorage.removeItem('xuzika-v1'); } catch (e) {}
              if (XZ.PICS_KEY) { try { localStorage.removeItem(XZ.PICS_KEY); } catch (e) {} }
              location.reload();
            });
          });
        });
      }, { full: true });
  };

  XZ.openImportData = function () {
    XZ.sheet('导入数据',
      '<div class="pcard"><div class="pcard-hd">从本机读一份</div>' +
      '<label class="field"><span>选一份序字卡导出的 JSON</span>' +
      '<div class="filepick"><input type="file" id="imFile" accept="application/json,.json">' +
      '<span class="fp-btn">选择文件</span>' +
      '<span class="fp-name">未选择文件</span></div></label>' +
      '<button class="pbtn wide" id="imGo" type="button">读 进 来</button>' +
      '<p class="hint">读进来会覆盖这台机器上现有的存档。</p></div>' +
      '<div class="pcard"><div class="pcard-hd">只导字卡</div>' +
      '<div class="row"><span class="k">言字卡 / mochi / TXT 都认<small>在字卡库里导</small></span>' +
      '<button class="pbtn ghost" id="imCards" type="button">去字卡库</button></div></div>',
      function (bd) {
        var file = bd.querySelector('#imFile');
        file.addEventListener('change', function () {
          var f = this.files && this.files[0];
          if (!f) return;
          var btn = bd.querySelector('#imGo');
          var fr = new FileReader();
          XZ.busy(btn, true);
          fr.onload = function () {
            try {
              var raw = JSON.parse(fr.result);
              if (!raw || typeof raw !== 'object') throw new Error('不是存档');
              localStorage.setItem('xuzika-v1', JSON.stringify(raw));
              /* pics 另住一只键（core.js 拆的）：导入的档自带一份 pics 躺在主档里，
                 本机旧键先摘掉，load 那一刻新档的那份才会盖上来（随后自动迁进新键）。 */
              if (XZ.PICS_KEY) { try { localStorage.removeItem(XZ.PICS_KEY); } catch (e) {} }
              XZ.busy(btn, false);
              location.reload();
            } catch (e) {
              XZ.busy(btn, false);
              XZ.toast(e.message || '这个文件不是序字卡的存档');
            }
          };
          fr.onerror = function () {
            XZ.busy(btn, false);
            XZ.toast('文件打不开，再试一次');
          };
          fr.readAsText(f);
        });
        bd.querySelector('#imCards').addEventListener('click', function () {
          XZ.closeSheet();
          XZ.go('cards');
        });
      }, { full: true });
  };

  /* 老入口留着：从哪儿都能把设置叫出来 */
  XZ.openSettings = function () { XZ.openBeautySettings(); };

  /* ---------- 聊天统计 ＋ 通话记录（2026-11-20，言字卡 stats·calllog 同源）----------
     两页都是抽屉进来的整页 sheet（.sheet-full），账在读档侧现算：
     统计吃 chats[].msgs（消息只有 m.t 一枚钟，分桶全靠它），
     通话吃 data.calls（core.js 的 XZ.callOpen / callEnd 落账，boot 里 callSettleAll 收尾）。
     范围 chips ＋ 页签记本机 localStorage（跟日程库 xuzika-dllib-view 同一族，不进 data）。
     样式在 muse-views.css 末尾 v67 段（.st-* 统计、.cl-* 通话记录）。 */

  /* 消息怎么归进统计那几行：system 行不计类型（言字卡同口径）；
     撤回／引用是「话的形态」各占一行；红包／礼物／占卜这类卡各自一行。 */
  var ST_TYPES = [
    { k: 'text', n: '文字' },
    { k: 'image', n: '表情包 / 图片' },
    { k: 'voice', n: '语音' },
    { k: 'ask', n: '问答' },
    { k: 'rp', n: '红包' },
    { k: 'gift', n: '礼物 · 周边' },
    { k: 'takeout', n: '外卖' },
    { k: 'divine', n: '占卜 · 日程' },
    { k: 'plinv', n: '一起听' },
    { k: 'quote', n: '引用' },
    { k: 'recall', n: '撤回' }
  ];
  function stClassify(m) {
    if (!m) return 'text';
    if (m.kind === 'revoke') return 'recall';
    if (m.quote) return 'quote';
    if (m.kind === 'image') return 'image';
    if (m.kind === 'voice') return 'voice';
    if (m.kind === 'ask') return 'ask';
    if (m.kind === 'rp') return 'rp';
    if (m.kind === 'gift' || m.kind === 'box') return 'gift';
    if (m.kind === 'takeout') return 'takeout';
    if (m.kind === 'divine' || m.kind === 'dl') return 'divine';
    if (m.kind === 'plinv') return 'plinv';
    return 'text';
  }
  function stDayKey(d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  /* 连续聊天天数：只按「有消息的日子」算最长一段（言字卡 _statsStreak 同口径） */
  function stStreak(days) {
    var nos = Object.keys(days).map(function (k) {
      var p = k.split('-');
      return Math.round(new Date(+p[0], +p[1] - 1, +p[2]).getTime() / 86400000);
    }).sort(function (a, b) { return a - b; });
    var uniq = nos.filter(function (v, i) { return !i || v !== nos[i - 1]; });
    var best = 0, run = 0;
    for (var i = 0; i < uniq.length; i++) {
      run = (i && uniq[i] === uniq[i - 1] + 1) ? run + 1 : 1;
      if (run > best) best = run;
    }
    return best;
  }
  /* 一段消息的账：条数、两边、类型、小时、天 */
  function stAgg(msgs) {
    var today = new Date();
    var total = 0, mine = 0, ta = 0, sys = 0;
    var types = {}, days = {}, hours = new Array(24).fill(0);
    var first = 0, last = 0, day7 = [];
    ST_TYPES.forEach(function (t) { types[t.k] = 0; });
    for (var i = 6; i >= 0; i--) {
      var x = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      day7.push({ k: stDayKey(x), label: (x.getMonth() + 1) + '/' + x.getDate(), n: 0 });
    }
    (msgs || []).forEach(function (m) {
      if (!m) return;
      total++;
      if (m.from === 'system') sys++;
      else if (m.from === 'me') mine++;
      else ta++;
      if (m.from !== 'system') types[stClassify(m)]++;
      if (!m.t) return;
      var d = new Date(m.t);
      var key = stDayKey(d);
      days[key] = (days[key] || 0) + 1;
      hours[d.getHours()]++;
      if (!first || m.t < first) first = m.t;
      if (m.t > last) last = m.t;
      for (var j = 0; j < day7.length; j++) if (day7[j].k === key) { day7[j].n++; break; }
    });
    var n = Object.keys(days).length;
    return { total: total, mine: mine, ta: ta, sys: sys, types: types, hours: hours, day7: day7,
      dayCount: n, avg: n ? total / n : 0, first: first, last: last, streak: stStreak(days) };
  }
  function stNum(n) { return String(Math.max(0, Math.round(Number(n) || 0))); }
  function stClock(ts) {
    var d = new Date(ts || 0);
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  function stWhen(ts) {
    if (!ts) return '—';
    var d = new Date(ts), y = d.getFullYear();
    var md = (d.getMonth() + 1) + '.' + d.getDate() + ' ' + stClock(ts);
    return y === new Date().getFullYear() ? md : y + '.' + md;
  }
  function stDur(ms) { return XZ.durText(Math.round((ms || 0) / 1000)); }
  function clWhen(ts) {
    var d = new Date(ts || Date.now());
    return ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) + ' ' + stClock(ts);
  }
  function stTile(b, s) { return '<div class="st-tile"><b>' + b + '</b><span>' + s + '</span></div>'; }
  function stLine(k, v) { return '<div><span>' + k + '</span><b>' + v + '</b></div>'; }

  var ST_TABS = [
    { k: 'overview', n: '概览' },
    { k: 'hours', n: '时段' },
    { k: 'cards', n: '字卡' },
    { k: 'calls', n: '通话' },
    { k: 'listen', n: '听歌' },
    { k: 'timeline', n: '时光线' }
  ];
  XZ.openChatStats = function () {
    var view = { scope: 'all', tab: 'overview', side: 'ta' };
    try {
      var v = JSON.parse(localStorage.getItem('xuzika-stats-view') || 'null');
      if (v && typeof v === 'object') {
        if (typeof v.scope === 'string') view.scope = v.scope;
        if (typeof v.tab === 'string') view.tab = v.tab;
        if (v.side === 'me') view.side = 'me';
      }
    } catch (e) {}
    function keep() { try { localStorage.setItem('xuzika-stats-view', JSON.stringify(view)); } catch (e) {} }

    XZ.sheet('聊天统计',
      '<div class="seg st-scope" id="stScope"></div>' +
      '<div class="st-grid" id="stTiles"></div>' +
      '<div class="seg st-tabs" id="stTabs"></div>' +
      '<div id="stPanel"></div>',
      function (bd) {
        var scopeEl = bd.querySelector('#stScope');
        var tilesEl = bd.querySelector('#stTiles');
        var tabsEl = bd.querySelector('#stTabs');
        var panelEl = bd.querySelector('#stPanel');

        function msgsOf(scope) {
          if (scope !== 'all') {
            var ch = XZ.data.chats[scope];
            return (ch && Array.isArray(ch.msgs)) ? ch.msgs : [];
          }
          var out = [];
          XZ.contacts().forEach(function (c) {
            var ch = XZ.data.chats[c.id];
            if (ch && Array.isArray(ch.msgs)) out = out.concat(ch.msgs);
          });
          return out;
        }
        function nameOf(scope) {
          var c = XZ.contacts().filter(function (x) { return x && x.id === scope; })[0];
          return c ? c.name : '';
        }
        /* 横向条：一行一种消息 */
        function stBar(label, n, total, max) {
          var w = n ? Math.max(2, Math.round(n / max * 100)) : 0;
          var pct = total ? Math.round(n / total * 100) : 0;
          return '<div class="st-hbar"><span class="st-hlab">' + label + '</span>' +
            '<div class="st-htrack"><i style="width:' + w + '%"></i></div>' +
            '<b>' + stNum(n) + '<em>' + pct + '%</em></b></div>';
        }
        function stOverviewHTML(A) {
          var nm = nameOf(view.scope);
          /* 空态短路（2026-11-21 减法）：没聊过就只给一句，三张 0 大卡＋十条 0% bar 不再渲染 */
          if (!A.total) {
            return '<div class="st-sec"><p class="st-acc">还没有聊天记录，去聊聊天吧</p></div>';
          }
          var days = Math.max(0, Math.floor((Date.now() - A.first) / 86400000));
          var acc = nm
            ? '从第一条消息（' + stWhen(A.first) + '）起的 ' + days + ' 天里，「' + XZ.esc(nm) + '」被你收进心里了'
            : '从第一条消息（' + stWhen(A.first) + '）起的 ' + days + ' 天里，这几位一直陪在你身边';
          var max = 1;
          ST_TYPES.forEach(function (t) { if (A.types[t.k] > max) max = A.types[t.k]; });
          var bars = ST_TYPES.map(function (t) { return stBar(t.n, A.types[t.k], A.total, max); }).join('');
          /* 一卡一事（2026-11-21 减法）：原来是张卡塞下陪伴句＋两节＋脚注，拆成两张 */
          return '<div class="st-sec">' +
            '<p class="st-acc">' + acc + '</p>' +
            '<p class="st-lab">说得多少</p>' +
            '<div class="st-lines">' +
            stLine('我发送', stNum(A.mine) + ' 条') +
            stLine('TA 发送', stNum(A.ta) + ' 条') +
            stLine('系统消息', stNum(A.sys) + ' 条') +
            stLine('平均每天', A.avg.toFixed(1) + ' 条') +
            stLine('最早互动', stWhen(A.first)) +
            stLine('最近互动', stWhen(A.last)) +
            '</div></div>' +
            '<div class="st-sec">' +
            '<p class="st-lab">说是哪种消息</p>' +
            '<div class="st-hbars">' + bars + '</div>' +
            '<p class="st-note">共 ' + stNum(A.total) + ' 条消息：含 ' + stNum(A.types.image) + ' 张表情包/图片、' +
            stNum(A.types.quote) + ' 次引用、' + stNum(A.types.recall) + ' 条撤回、' + stNum(A.types.voice) + ' 条语音。</p>' +
            '</div>';
        }
        /* 竖向柱：一列一个钟头／一天。labels＝每列底下的字（不给就只画柱）；
           axis＝柱与说明句之间那一行坐标（0/6/12/18/24），传了就先画轴再画说明句 */
        function stHistHTML(cnt, peakTip, labels, axis) {
          var max = 1;
          cnt.forEach(function (v) { if (v > max) max = v; });
          var peak = -1;
          cnt.forEach(function (v, i) { if (v > 0 && (peak < 0 || v > cnt[peak])) peak = i; });
          var cols = cnt.map(function (v, i) {
            var h = v ? Math.max(4, Math.round(v / max * 100)) : 0;
            return '<div class="st-col' + (i === peak ? ' hot' : '') + '" title="' +
              (peakTip ? peakTip(v, i) : '') + '"><i style="height:' + h + '%"></i>' +
              (labels ? '<span>' + labels[i] + '</span>' : '') + '</div>';
          }).join('');
          return '<div class="st-hist' + (labels ? ' has-x' : '') + '">' + cols + '</div>' +
            (axis || '') +
            (peak >= 0 && peakTip ? '<p class="st-note">' + peakTip(cnt[peak], peak) + '</p>' : '');
        }
        function stHoursHTML(A) {
          if (!A.total) return '<div class="empty">还没有聊天记录，聊过之后这里才有钟点</div>';
          return '<div class="st-sec">' +
            '<p class="st-lab">一天里哪几个钟头说得最多</p>' +
            stHistHTML(A.hours, function (v, i) { return i + ' 点 · ' + v + ' 条'; }, null,
              '<div class="st-hist-x"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>') +
            '<p class="st-lab">近 7 天每天条数</p>' +
            stHistHTML(A.day7.map(function (x) { return x.n; }),
              function (v, i) { return A.day7[i].label + ' · ' + v + ' 条'; },
              A.day7.map(function (x) { return x.label; })) +
            '</div>';
        }
        /* 字卡榜：TA 的／我的，各自最常说出口的句子（撤过的卡按活着的正文数） */
        function stRankHTML() {
          var who = view.side === 'me' ? 'me' : 'ta';
          var freq = {};
          msgsOf(view.scope).forEach(function (m) {
            if (!m || m.from !== who) return;
            if (m.kind && m.kind !== 'daily') return;   /* 只数文字（今日留言也算一句） */
            var t = String((XZ.liveTextOf ? XZ.liveTextOf(m) : m.text) || '').trim();
            if (!t) return;
            freq[t] = (freq[t] || 0) + 1;
          });
          var rows = Object.keys(freq).sort(function (a, b) { return freq[b] - freq[a]; }).slice(0, 50);
          if (!rows.length) return '<div class="empty">' + (who === 'me' ? '我还没有说过话' : 'TA 还没有说过话') + '</div>';
          var kinds = Object.keys(freq).length;
          return '<div class="st-rank">' + rows.map(function (t, i) {
            return '<div class="st-rrow"><span class="st-rn">' + (i + 1) + '</span><p>' + XZ.esc(t) + '</p><b>' + freq[t] + '</b></div>';
          }).join('') + '</div>' +
            (kinds > rows.length ? '<p class="st-note">仅显示前 ' + rows.length + ' 句，共 ' + kinds + ' 句</p>' : '');
        }
        /* 通话那一格（与记录页同一本账，只报总账不给明细） */
        function stCallsHTML(scope) {
          var all = XZ.calls().filter(function (r) { return r && (scope === 'all' || r.cid === scope); });
          if (!all.length) return '<div class="empty">' + (scope === 'all' ? '还没有通话记录' : '这位还没有通话记录') + '</div>';
          var cnt = { answer: 0, reject: 0, busy: 0, miss: 0, cancel: 0, drop: 0 }, durMs = 0, vid = 0;
          all.forEach(function (r) {
            if (cnt[r.outcome] !== undefined) cnt[r.outcome]++;
            if (r.mode === 'video') vid++;
            durMs += r.durationMs || 0;
          });
          var voi = all.length - vid;
          return '<div class="st-grid">' +
            stTile(stNum(all.length), '总通话') + stTile(stNum(cnt.answer), '已接通') + stTile(stDur(durMs), '累计时长') +
            '</div>' +
            '<p class="st-note">未接通 ' + (all.length - cnt.answer) + ' 通。共 ' + all.length + ' 通：接通 ' + cnt.answer +
            '、被拒 ' + cnt.reject + '、忙线 ' + cnt.busy + '、未接 ' + cnt.miss + '、已取消 ' + cnt.cancel +
            (cnt.drop ? '、异常结束 ' + cnt.drop : '') + '。其中视频 ' + vid + ' 通、语音 ' + voi + ' 通。</p>' +
            '<p class="st-note">每一通说了什么，去侧边栏「通话记录」看。</p>';
        }
        function stListenHTML() {
          var s = XZ.plStats ? XZ.plStats() : { plays: 0, tracks: 0, favs: 0, firstAt: 0 };
          if (!s.plays && !s.tracks) return '<div class="empty">还没有一起听过歌</div>';
          return '<div class="st-grid">' +
            stTile(stNum(s.plays), '总播放次数') + stTile(stNum(s.tracks), '曲库里的歌') + stTile(stNum(s.favs), '收藏的歌') +
            '</div>' +
            '<p class="st-note">播放次数按每首歌自己的账加总：切歌、重放都算一次。听歌的账整个应用合在一起算，不分是哪一位' +
            (s.firstAt ? ' · 第一次一起听在 ' + stWhen(s.firstAt) : '') + '。</p>';
        }
        /* 时光线：月度趋势 ＋ 一串「第一次」。账按当前范围取，第一次一起听是全局的，只在「全部」里列。 */
        function stTrendHTML(msgs) {
          var byM = {};
          msgs.forEach(function (m) {
            if (!m || !m.t) return;
            var d = new Date(m.t);
            var k = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2);
            byM[k] = (byM[k] || 0) + 1;
          });
          var cells = Object.keys(byM).sort().map(function (k) {
            return { k: k, n: byM[k], label: k.slice(2, 4) + '.' + (+k.slice(5, 7)) };
          });
          if (cells.length < 2) return '<p class="st-note">记录还在第一个月里 · 本月 ' + (cells.length ? cells[0].n : 0) + ' 句</p>';
          var max = 1;
          cells.forEach(function (c) { if (c.n > max) max = c.n; });
          var pts = cells.map(function (c, i) {
            return (i / (cells.length - 1) * 300).toFixed(1) + ',' + (56 - c.n / max * 46).toFixed(1);
          });
          var cur = cells[cells.length - 1];
          return '<svg class="st-trend" viewBox="0 0 300 64" aria-hidden="true"><polyline points="' + pts.join(' ') + '"/><circle cx="296" cy="' + (56 - cur.n / max * 46).toFixed(1) + '" r="3"/></svg>' +
            '<div class="st-trend-x"><span>' + cells[0].label + '</span><span>本月 ' + cur.n + ' 句</span></div>';
        }
        function stTimelineHTML(msgs) {
          var A = stAgg(msgs);
          var items = [];
          var push = function (ts, lab, sub) { if (ts) items.push({ ts: ts, lab: lab, sub: sub || '' }); };
          if (A.first) push(A.first, '第一次对话', '一切从这里开始');
          var firstCall = 0;
          XZ.calls().forEach(function (r) {
            if (!r || (view.scope !== 'all' && r.cid !== view.scope)) return;
            if (r.startAt && (!firstCall || r.startAt < firstCall)) firstCall = r.startAt;
          });
          if (firstCall) push(firstCall, '第一次通话', '');
          var firstIn = 0, firstOut = 0;
          XZ.letters().forEach(function (l) {
            if (!l || !l.t) return;
            if (view.scope !== 'all' && XZ.letterCid(l) !== view.scope) return;
            if (l.from === 'me') { if (!firstOut || l.t < firstOut) firstOut = l.t; }
            else { if (!firstIn || l.t < firstIn) firstIn = l.t; }
          });
          if (firstIn) push(firstIn, '收到第一封来信', '');
          if (firstOut) push(firstOut, '寄出第一封信', '');
          if (view.scope === 'all' && XZ.plStats) {
            var p = XZ.plStats();
            if (p.firstAt) push(p.firstAt, '第一次一起听', '');
          }
          items.sort(function (a, b) { return a.ts - b.ts; });
          var fmt = function (ts) { var d = new Date(ts); return d.getFullYear() + '.' + (d.getMonth() + 1) + '.' + d.getDate(); };
          var days = A.first ? Math.floor((Date.now() - A.first) / 86400000) + 1 : 0;
          var mile = [100, 500, 1000, 2000, 5000].filter(function (n) { return A.total >= n; });
          return '<div class="st-sec">' + stTrendHTML(msgs) +
            '<div class="st-tl-head">相伴第 <b>' + days + '</b> 天 · 说过 <b>' + stNum(A.total) + '</b> 句' +
            (mile.length ? ' · 已跨过 ' + mile.join('/') + ' 句' : '') + '</div>' +
            (items.length
              ? '<div class="st-tl">' + items.map(function (it) {
                return '<div class="st-tli"><span class="st-tldot"></span><div><div class="st-tldate">' + fmt(it.ts) +
                  '</div><div class="st-tllab">' + it.lab + '</div>' +
                  (it.sub ? '<div class="st-tlsub">' + XZ.esc(it.sub) + '</div>' : '') + '</div></div>';
              }).join('') + '</div>'
              : '<div class="empty">时间线会随着你们的记录慢慢长出来</div>') + '</div>';
        }

        function paint() {
          keep();
          var msgs = msgsOf(view.scope);
          var A = stAgg(msgs);
          scopeEl.innerHTML =
            '<button type="button" data-s="all"' + (view.scope === 'all' ? ' class="on"' : '') + '>全部</button>' +
            XZ.contacts().map(function (c) {
              return '<button type="button" data-s="' + XZ.esc(c.id) + '"' + (view.scope === c.id ? ' class="on"' : '') + '>' + XZ.esc(c.name) + '</button>';
            }).join('');
          /* 听歌页签不占顶上三格（那一格自己带 tiles）；空态时三格 0 也不渲染（2026-11-21 减法） */
          tilesEl.innerHTML = (view.tab !== 'listen' && A.total) ?
            stTile(stNum(A.total), '消息条数') + stTile(stNum(A.dayCount), '聊天天数') + stTile(stNum(A.streak), '连续天数') : '';
          tabsEl.innerHTML = ST_TABS.map(function (t) {
            return '<button type="button" data-t="' + t.k + '"' + (view.tab === t.k ? ' class="on"' : '') + '>' + t.n + '</button>';
          }).join('');
          if (view.tab === 'overview') panelEl.innerHTML = stOverviewHTML(A);
          else if (view.tab === 'hours') panelEl.innerHTML = stHoursHTML(A);
          else if (view.tab === 'cards') panelEl.innerHTML =
            '<div class="seg st-side" id="stSide">' +
            '<button type="button" data-side="ta"' + (view.side !== 'me' ? ' class="on"' : '') + '>TA 的</button>' +
            '<button type="button" data-side="me"' + (view.side === 'me' ? ' class="on"' : '') + '>我的</button>' +
            '</div><div id="stRank"></div>';
          else if (view.tab === 'calls') panelEl.innerHTML = stCallsHTML(view.scope);
          else if (view.tab === 'listen') panelEl.innerHTML = stListenHTML();
          else panelEl.innerHTML = stTimelineHTML(msgs);
          var rankEl = panelEl.querySelector('#stRank');
          if (rankEl) rankEl.innerHTML = stRankHTML();
        }
        scopeEl.addEventListener('click', function (e) {
          var b = e.target.closest('[data-s]'); if (!b) return;
          if (b.dataset.s === view.scope) return;
          view.scope = b.dataset.s; paint();
        });
        tabsEl.addEventListener('click', function (e) {
          var b = e.target.closest('[data-t]'); if (!b) return;
          if (b.dataset.t === view.tab) return;
          view.tab = b.dataset.t; paint();
        });
        panelEl.addEventListener('click', function (e) {
          var b = e.target.closest('[data-side]'); if (!b) return;
          if (b.dataset.side === view.side) return;
          view.side = b.dataset.side;
          var rankEl = panelEl.querySelector('#stRank');
          if (rankEl) rankEl.innerHTML = stRankHTML();
          panelEl.querySelectorAll('#stSide [data-side]').forEach(function (x) {
            x.classList.toggle('on', x.dataset.side === view.side);
          });
          keep();
        });
        paint();
      }, { full: true });
  };

  /* ---------- 通话记录（2026-11-20，言字卡 calllog 同源）----------
     每一通一条卡：头＝头像＋名字＋语音/视频＋时间＋结局＋时长（点开收拢），
     体＝这一通 TA 说过的话（开拨落账在 view-chuanxun 的 startCall）。
     最新一通默认摊开；先列 30 通，往下「继续看更早的」。 */
  var CL_PAGE = 30;
  var clOpen = {};
  XZ.openCallLog = function () {
    var view = { tab: 'all', limit: CL_PAGE };
    try {
      var v = JSON.parse(localStorage.getItem('xuzika-calllog-view') || 'null');
      if (v && (v.tab === 'voice' || v.tab === 'video' || v.tab === 'all')) view.tab = v.tab;
    } catch (e) {}
    XZ.sheet('通话记录',
      '<div class="seg" id="clSeg"></div>' +
      '<div id="clList"></div>',
      function (bd) {
        var segEl = bd.querySelector('#clSeg');
        var listEl = bd.querySelector('#clList');

        function paint() {
          try { localStorage.setItem('xuzika-calllog-view', JSON.stringify(view)); } catch (e) {}
          var all = XZ.calls().slice().reverse();   /* 新→旧 */
          var recs = view.tab === 'all' ? all : all.filter(function (r) {
            return r && (r.mode === 'video') === (view.tab === 'video');
          });
          segEl.innerHTML = [['all', '全部'], ['voice', '语音'], ['video', '视频']].map(function (p) {
            var n = p[0] === 'all' ? all.length : all.filter(function (r) {
              return r && (r.mode === 'video') === (p[0] === 'video');
            }).length;
            return '<button type="button" data-t="' + p[0] + '"' + (view.tab === p[0] ? ' class="on"' : '') + '>' +
              p[1] + (n ? '<i>' + n + '</i>' : '') + '</button>';
          }).join('');
          if (!recs.length) {
            listEl.innerHTML = '<div class="empty">' +
              (all.length ? '这一档还没有通话记录 · 换个筛选看看' : '还没有通话记录 · 打通一次，这一页就记下来了') + '</div>';
            return;
          }
          if (!Object.keys(clOpen).length) clOpen[recs[0].id] = true;   /* 最新一通默认摊开 */
          var shown = recs.slice(0, view.limit);
          listEl.innerHTML = shown.map(clRowHTML).join('') +
            (recs.length > shown.length
              ? '<button type="button" class="st-more" id="clMore">继续看更早的 · 还有 ' + (recs.length - shown.length) + ' 通</button>'
              : '');
          var more = listEl.querySelector('#clMore');
          if (more) more.addEventListener('click', function () { view.limit += CL_PAGE; paint(); });
        }
        segEl.addEventListener('click', function (e) {
          var b = e.target.closest('[data-t]'); if (!b) return;
          if (b.dataset.t === view.tab) return;
          view.tab = b.dataset.t; view.limit = CL_PAGE; paint();
        });
        listEl.addEventListener('click', function (e) {
          var h = e.target.closest('[data-cl-fold]'); if (!h) return;
          var id = h.dataset.clFold;
          clOpen[id] = !clOpen[id];
          var rec = h.closest('.cl-rec');
          if (rec) rec.classList.toggle('is-open', !!clOpen[id]);
          h.setAttribute('aria-expanded', clOpen[id] ? 'true' : 'false');
        });
        paint();
      }, { full: true });
  };
  function clRowHTML(rec) {
    var c = XZ.contacts().filter(function (x) { return x && x.id === rec.cid; })[0];
    var nm = c ? c.name : '已删除的联系人';
    var mode = rec.mode === 'video' ? '视频通话' : '语音通话';
    var out = rec.outcome ? (XZ.CALL_OUT[rec.outcome] || '') : '通话中';
    var bad = rec.outcome && rec.outcome !== 'answer';
    var dur = rec.durationMs > 0 ? stDur(rec.durationMs) : '';
    var lines = (rec.lines || []).map(function (l) {
      return '<div class="cl-line"><span class="cl-who">TA</span><p>' + XZ.esc(l.text || '') + '</p><time>' +
        (l.t ? stClock(l.t) : '') + '</time></div>';
    }).join('');
    var body = lines || '<div class="cl-line sys"><span class="cl-who">·</span><p>这一通没有留下内容</p></div>';
    var open = clOpen[rec.id] ? ' is-open' : '';
    return '<article class="cl-rec' + open + '" data-cl="' + XZ.esc(String(rec.id)) + '">' +
      '<button class="cl-hd" type="button" data-cl-fold="' + XZ.esc(String(rec.id)) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
      '<span class="cl-ava">' + XZ.faceHTML(rec.cid) + '</span>' +
      '<span class="cl-mn"><b>' + XZ.esc(nm) + '</b><i>' + mode + '</i></span>' +
      '<span class="cl-sub">' + clWhen(rec.startAt) +
      (out ? ' · <em' + (bad ? ' class="bad"' : '') + '>' + out + '</em>' : '') +
      (dur ? ' · ' + dur : '') + '</span>' +
      '<span class="cl-go" aria-hidden="true">›</span>' +
      '</button>' +
      '<div class="cl-bd">' + body + '</div>' +
      '</article>';
  }

  /* ---------- 启动 ---------- */
  function boot() {
    XZ.load();
    /* 语言（2026-11-21）：显示层转换（lang.js）必须在 load 之后起——
       脚本一执行就 init 时 XZ.data 还不存在，settings.lang 读不到。
       起在挂视图之前：观察器先在场，后落进来的每一块才都盖得到。 */
    if (XZ.lang && XZ.lang.boot) { try { XZ.lang.boot(); } catch (e) {} }
    /* 回话补钟（2026-11-19）：聊天回话是纯 setTimeout，刷新/重开＝在途那一轮没了。
       load 里把落档的 cxReplyAt 接回来，这里补掷——过点当场掷、没到点等差值。
       必须在 route() 之前：补的那一轮不依赖页面挂着。 */
    if (XZ.cxReplay) { try { XZ.cxReplay(); } catch (e) {} }
    /* 刷新不断话（2026-11-21，言字卡 callRestoreOrSettle 同口径）：能接回就接回
       ——计时接着走，但收在浮标小卡里、页面直接落聊天页（不是全屏弹通话页；
       2026-11-21 用户口径），接不回的当场收口成 drop／miss／cancel——
       别让记录永远停在「通话中」。老缓存没有接回那口时退回纯收尾。 */
    if (XZ.callRestoreOrSettle) { try { XZ.callRestoreOrSettle(); } catch (e) {} }
    else if (XZ.callSettleAll) { try { XZ.callSettleAll(); } catch (e) {} }
    /* 关页/切走前的兜底（2026-11-18）：save 是 120ms 尾随防抖——发完最后一句话
       120ms 内把标签关掉/刷新，那一条就丢了。pagehide 连刷新、前进后退一起接住
       （beforeunload 在移动端不可靠），把还没落盘的当场写下去。
       ⚠ 只在真挂着防抖时写：无条件 persist 会把别人刚写进 localStorage 的档盖掉
       （量具注档就是这么被吃掉的）。 */
    window.addEventListener('pagehide', function () {
      try { if (XZ.savePending()) XZ.flush(); } catch (e) {}
    });
    /* 后台保活：存档加载完再按意图开工（本模块若自己绑 DOMContentLoaded 会抢在 load 之前）。
       默认开，切后台让回复链继续走、后台通知弹得出来；用户关了就不碰音频。 */
    if (XZ.keepArm) { try { XZ.keepArm(); } catch (e) {} }
    XZ.applyTheme();
    /* 「自己调」的样式补上：IDB 字体异步读回，先上 CSS 再补字体（XZ.CustomLook.boot 内部处理）。 */
    if (XZ.CustomLook && XZ.CustomLook.boot) XZ.CustomLook.boot();
    /* 权限中心的精简入口：抽屉每次打开现画，聊天页那几枚钮靠 html 上的属性收起。 */
    if (XZ.permApply) XZ.permApply();
    XZ.applyBg();
    if (XZ.applyChatPic) XZ.applyChatPic();
    if (XZ.season) XZ.season.apply();
    /* 今日一句：主页让位给聊天了，这句话放进抽屉里。
       还是每天一句，只是换了个地方。 */
    var today = new Date().toDateString();
    if (!XZ.data.daily || XZ.data.daily.d !== today) {
      XZ.data.daily = { d: today, text: XZ.pick('main') || '' };
      XZ.save();
    }
    /* 冷启动一律落回聊天页（2026-11-20）：
       以前启动只照着 location.hash 渲染，而浏览器刷新、以及「继续上次会话」重开，
       都会把上次那一页的 hash（#/cards、#/profile?cid=c0…）原样带回来 ——
       于是每次打开都停在「上次关闭的那一页」，进不了聊天。
       启动这一刻先把 hash 抹平：replaceState 不触发 hashchange，
       下面这发 route() 读到的就是空 hash ⇒ 直接落 home，中间不会闪一下旧页。
       站内跳转照旧写 hash（前进/后退不受影响），只是「重新进来」从聊天开始。
       ⚠ 只在首帧做一次，别挂到 hashchange 上，否则站内切页会被拽回聊天。 */
    if (location.hash && location.hash !== '#/home') {
      try {
        history.replaceState(null, '', location.pathname + location.search);
      } catch (e) { location.hash = ''; }
    }
    route();
    /* 信箱那口钟（照言字卡 mailbox.js 的 30 秒一检）：TA 主动写信、我寄出后的回信
       都靠它到点落库。刷新后第一次也走这里——没有排期就只排期、当场不投，
       所以不会「一进站先收到一封信」。回信另有一发准点 setTimeout（在写信页），
       这一只 30 秒的钟是兜底：关掉页面再回来，那封在路上的信照样会到。 */
    XZ.mailTick();
    /* 今日留言那只小钟（回信语义）：我留言后掷中的那条回复，到点照递——
       离开期间到点也补上（不过宽限，mailTick 回信那一支同口径）。 */
    XZ.dailyTick();
    /* 日常到点自动更新（寻踪）：boot 先跑一遍，此后跟下面那只 30 秒钟一起走——
       隐藏时也照跑（日常更新是「到点兑现」制，比对时间戳）。 **/
    XZ.dlTick();
    /* 外卖到点结算（2026-11-22）：离开期间送达的单要当场补上状态与 TA 那句回执，
       不靠页面在不在看。此后跟下面那只 30 秒钟一起走。 */
    if (XZ.takeoutSettleAll) XZ.takeoutSettleAll();
    /* TA 主动开口的钟（2026-11-19，言字卡「主动发送」同口径）：boot 先排期一遍
       （没排过＝只排期不投，一进站不会先来一句），此后 30 秒一拍；隐藏那一拍让位，
       回前台后过点的按宽限口径处理（超 3 分钟只重排不补发）。 */
    XZ.asTick();
    /* TA 抽字符（2026-11-19）：boot 先排期一遍（没排过＝只排期不抽，
       一进站不会先来一张卡），此后 30 秒一拍；「到点兑现」制、过点只抽一枚再重排
       （离开一整天回来不补一串）。隐藏时也照跑——跟 dlTick 同一族，
     TA 的字不等人在不在看。 */
      XZ.glyphTick();
      /* TA 来铺子拆盲盒（2026-11-19，glyphTick 同一族「到点兑现」制）：
         boot 先排期一遍（没排过＝只排期不拆，一进站不会先来一张卡），
         隐藏时也照跑——TA 来收周边不等人在不在看。 */
       XZ.boxTick();
       /* 催上架（2026-11-19）：跟 boxTick 同一族，架空时按概率提醒补货。 */
       XZ.boxUrgeTick();
       /* 柜子（2026-11-19）：TA 到点把拆到的周边摆进柜子，偶尔压纸条。
          boxTick 同族「到点兑现」制：首拍只排期，过点只摆一件再重排。 */
       XZ.cabTick();
       /* TA 自己逛店买周边（2026-11-20 夜，用户口径「正常人自己本来就会买」）：
          首拍只排期（30~90 分钟后才去），此后过点买一件再重排；夜里不去、钱不够不去。 */
       XZ.shopTick();
       /* 店里补货（2026-11-21 查资料回填）：现货售罄→补货是谷子店的标准节奏——
          隔一阵从补货池上「本期限定」，没赶上等下一轮；TA 也会赶限定。 */
       XZ.storeRestockTick();
       /* 网购与定制的钟＋订单结算（2026-11-21 四渠道）：TA 到点网上下单／找店家订做，
          到货/做好 TA 自己拆——谷子卡落聊天；我那侧的单子到点只标「可拆」，
          「拆包裹／取成品」等我亲手点。 */
       XZ.buyTick();
      /* 装扮权限的钟（2026-11-19）：boot 先排期一遍（没排过＝只排期不换，
         一进站不会先换一样），此后 30 秒一拍；隐藏那一拍让位（跟 asTick 同一族），
         回前台后过点的按宽限口径处理（超 3 分钟只重排不换）。 */
      XZ.decoTick();
      /* 夜间免打扰的钟（2026-11-20）：到点自动开／早上自动解／「每晚问我」弹一问。
         放在下面那一排主动钟**前面**——夜里要先把这个档挂上，再轮到它们过闸。
         弹问自己带 document.hidden 守卫，隐藏那一拍调它也安全。 */
      XZ.nightTick();
     /* 页面在后台／锁屏时这一拍整拍让位（言字卡 _mbTickVisible 同口径，2026-11-18 补）：
        信与回信都是「到点兑现」制（比对时间戳），回前台 30 秒内下一拍照常补齐；
        锁屏烧电不花在它身上。回信那一支例外——它是「你寄出那封的答复」，
       离开期间到点也照递（mailTick 里不过宽限），所以隐藏时只跑回信这一半。
       今日留言的回复也是回信语义，隐藏时同样照递。 */
    setInterval(function () {
      XZ.nightTick();
      if (document.hidden) {
        if (XZ.data.mailReplyAt && Date.now() >= XZ.data.mailReplyAt) XZ.mailTick({ replyOnly: true });
         XZ.dailyTick();
         XZ.dlTick();
         if (XZ.takeoutSettleAll) XZ.takeoutSettleAll();
         XZ.glyphTick();
         XZ.boxTick();
         XZ.boxUrgeTick();
         XZ.cabTick();
         XZ.shopTick();
         XZ.storeRestockTick();
         XZ.buyTick();
         if (XZ.callTick) { try { XZ.callTick(); } catch (e) {} }
         return;
       }
       XZ.mailTick();
       XZ.dailyTick();
       XZ.dlTick();
       if (XZ.takeoutSettleAll) XZ.takeoutSettleAll();
       XZ.asTick();
       XZ.glyphTick();
       XZ.boxTick();
       XZ.boxUrgeTick();
       XZ.cabTick();
       XZ.shopTick();
       XZ.storeRestockTick();
       XZ.buyTick();
      /* 装扮那一拍跟 asTick 同族：隐藏让位，回前台过点的按宽限处理。 */
      XZ.decoTick();
      /* TA 来电的钟（2026-11-20，言字卡 maybeTriggerIncomingCall 同口径）：
         到点且没在通话中＝全屏来电。机制在 view-chuanxun.js（XZ.callTick），
         老缓存没这一口时静默跳过；隐藏那一拍也照走——后台那通靠系统通知。 */
      if (XZ.callTick) { try { XZ.callTick(); } catch (e) {} }
    }, 30000);
    /* 称呼口径（2026-11-18）：页面文案里写死的「TA／他」由 core.js 的 XZ.taPaint 换。
       换人／改称呼时，屏上那批旧节点并不会整页重画 —— 这里按「称呼变了没」补一发整壳重画；
       没变就一个字都不碰（这条挂在 xz:data 上，热路径不做无用的 DOM 遍历）。 */
    var taWord = XZ.taWord();
    XZ.taPaint();
    document.addEventListener('xz:data', function () {
      var w = XZ.taWord();
      if (w === taWord) return;
      taWord = w;
      XZ.taPaint();
    });
    /* 开屏退场：首页已经挂好，冰晶也长完了，就把壳撤掉。
       开屏自己会等够时长（js/boot.js），这里只管「可以退了」。 */
    if (XZ.splash && XZ.splash.hide) XZ.splash.hide();
    /* 存档体检：把误写进 cards 的 base64 换成本机钥匙（或摘掉），
       否则每次 save 的 JSON.stringify 都会被那几条大串拖住。失败不拦启动。 */
    if (XZ.io && XZ.io.scrub) XZ.io.scrub().catch(function () {});
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
