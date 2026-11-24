/* 前台横幅（桌面前台弹窗）＋ 操作回执 toast ＋ 后台系统通知。

   口径照言字卡 js/deskpop.js 那一套，别再长出第二套：
   ① 横幅**只**给「TA 来消息 / 来信 / 问答到点」这一族。操作回执（加好了、导出好了、
      开关已开启……）走 toast —— 它们以前也画成横条，长得跟新消息一样，人在
      字卡库里加一句话，顶上就冒一条「像 TA 说了什么」的弹窗，这就是「莫名其妙」。
   ② 「正看着这条消息」才不弹：同一页 **并且** 同一会话（o.cid）都成立才算。
      只判页面是半套判据：在 A 的聊天页里 B 的回话该弹、点一下切过去；
      而信箱寄给**当前这一位**的信已经在聊天里落了一行系统话，不该再压一条横幅。
   ③ 同 uid 原地更新（连发几句只占一行）、最多两行（设置可切 1 行）、
      6 秒自动收起、点击直达、右滑/拖拽关闭。
   ④ 全屏层（整页 sheet / 抽屉 / 确认框）在位时让路 —— 横幅压不住那一面。
   ⑤ 走进某会话 / 打开信箱读信 → 属于它的那条横幅当场收起。 */
(function () {
  'use strict';
  var XZ = window.XZ;
  var stack = null, toastStack = null;
  var items = [];          /* 可见横幅：[{ el, uid, action, timer, suppressClick, suppressTimer, drag }]，最新在前 */
  var dragging = null;
  var lastBody = '', lastAt = 0;
  var lastToast = '', lastToastAt = 0;

  /* ---------------- 设置口径 ---------------- */
  function S() { return (XZ.data && XZ.data.settings) || {}; }
  /* 缺键口径：deskPop 缺键＝开（加开关前就是无条件弹，别把老档静音）；
                 bgNotify 缺键＝关（后台通知要权限，默认不打扰）。 */
  function fgOn() { var s = XZ.data && XZ.data.settings; return !s || s.deskPop !== false; }
  function bgOn() { var s = XZ.data && XZ.data.settings; return !!(s && s.bgNotify === true); }
  var SRCS = ['chat', 'letter', 'ask'];
  function srcOn(kind, src) {
    if (!src || SRCS.indexOf(src) < 0) return true;   /* 无来源标记的老调用照常弹 */
    var m = S()[kind === 'bg' ? 'bgNotifySrc' : 'deskPopSrc'];
    if (!m || typeof m !== 'object') return true;      /* 缺键 = 全开 */
    return m[src] !== false;
  }
  function perMsgOn() { return S().bgNotifyNoDedup === true; }
  /* 原生 APK 里通知能力由 Capacitor LocalNotifications 提供（不靠 Web Notification API，
     Android WebView 那套本来就不可用）。普通浏览器照旧走 Notification。 */
  function supported() { return (XZ.native && XZ.native.available) || 'Notification' in window; }
  function maxRows() { return S().deskPopRows === 1 ? 1 : 2; }
  function closeBtnOn() { return S().deskPopClose === true; }

  /* ---------------- 预览文本清洗（言字卡 _deskPopCleanText 同口径） ----------------
     dataURL → [图片]（否则一行 base64 能把整条横幅撑成乱码）；
     语音 key（`名|||时长`）→ 名字；超长截 40 字。 */
  function clean(t) {
    var s = String(t == null ? '' : t);
    if (/^data:[a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+;base64,/i.test(s)) return '[图片]';
    s = s.replace(/data:[a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi, '[附件]');
    if (s.indexOf('|||') >= 0) s = s.split('|||')[0].replace(/\.[^.]+$/, '').trim() || '[语音]';
    if (s.length > 40) s = s.slice(0, 40) + '…';
    return s;
  }

  /* ---------------- 媒体缩略图 ----------------
     图与表情包的字节不进通知正文（dataURL 会被 clean 抹成 [图片]，一行 base64
     也能把横幅撑爆），只把 IndexedDB 钥匙带过来（o.med＝bubbleMedia / mediaReply
     的产物，o.med.extra = { kind:'image', imgKind, media }），横幅里异步换地址画一枚小图。
     语音没有可画的画面，仍旧只显示文字。 */
  function thumbKeyOf(o) {
    var ex = o && o.med && o.med.extra;
    if (!ex || ex.kind !== 'image') return '';
    return ex.media || (ex.imgs && ex.imgs[0] && ex.imgs[0].k) || '';
  }

  /* 媒体占位正文（[表情包]/[图片]）：横幅已经画出缩略图时它们就是废字——
     「已看见图，还在写『[表情包]』」（2026-11-20 用户报）。 */
  var MED_PH = /\[(?:表情包|图片|附件)\]/g;

  /* 来源小签：只在「正文不自己交代出处」的来源上挂。
     聊天是这两处的主语（挂一枚「聊天」纯属白占字）；信箱的正文是信件首行、
     问答的正文是答案，不挂签会被读成 TA 随口说的话。 */
  var SRC_TAG = { letter: '信箱', ask: '问答' };
  function srcTag(src) { return SRC_TAG[src] || ''; }

  /* ---------------- 让路 ----------------
     整页 sheet / 抽屉 / 站内确认框在位时，横幅压不住那一面。
     半屏 sheet 也一并让路（言字卡 _deskPopLayerBusy 同口径）：宁可晚一拍，
     也别让一条横条骑在人正在填的表单上。 */
  function layerBusy() {
    if (typeof document.querySelector !== 'function') return false;
    return !!(document.querySelector('.drawer-ov') || document.querySelector('.ov') || document.querySelector('.confirm'));
  }

  /* ---------------- 「正看着这条消息」 ----------------
     页级 ＋ 会话级双判据。cid 可以从 uid（'chat:c0'）里退出来，
     老调用没带 cid 的也不至于漏判。 */
  function cidOf(o) {
    var cid = o.cid || '';
    if (!cid && o.uid && String(o.uid).indexOf('chat:') === 0) cid = String(o.uid).slice(5);
    return cid;
  }
  function watching(o) {
    var cid = cidOf(o);
    if (!cid) return false;
    return XZ.view === 'chuanxun' && typeof XZ.contactId === 'function' && XZ.contactId() === cid;
  }

  function ensureStack() {
    if (stack && stack.parentNode) return stack;
    stack = document.createElement('div');
    stack.className = 'fg-stack';
    (document.getElementById('app') || document.body).appendChild(stack);
    return stack;
  }

  /* ---------------- 收一条 ---------------- */
  function recOf(el) {
    for (var i = 0; i < items.length; i++) if (items[i].el === el) return items[i];
    return null;
  }
  function dismiss(rec, quick) {
    var i = items.indexOf(rec);
    if (i < 0) return;
    items.splice(i, 1);
    clearTimeout(rec.timer);
    if (rec.suppressTimer) clearTimeout(rec.suppressTimer);
    rec.action = null;
    rec.drag = null;
    if (dragging === rec) dragging = null;
    var el = rec.el;
    if (quick) { if (el.parentNode) el.parentNode.removeChild(el); return; }
    el.classList.remove('in');
    el.classList.add('out');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
  }
  /* 走进某个会话＝这个会话的消息已经看得见了，属于它的横幅当场收起。 */
  function dismissChat(cid) {
    var uid = 'chat:' + cid;
    items.slice().forEach(function (r) { if (r.uid === uid) dismiss(r, true); });
  }
  /* 进了信箱页 / 点开某封信：信箱那几条横幅都收掉。 */
  function dismissSrc(src) {
    items.slice().forEach(function (r) { if (r.src === src) dismiss(r, true); });
  }
  function hideAll() { items.slice().forEach(function (r) { dismiss(r, true); }); }

  /* ---------------- 填一条 ---------------- */
  function fill(rec, o) {
    var face = rec.el.querySelector('.fg-av');
    try {
      /* avatarHTML：调用点自己给了头像就照用（信箱的收信人可能不是此刻开着的那位，
         按 cid 取会画成别人的脸）；没给才按会话回落。 */
      face.innerHTML = o.avatarHTML || (XZ.faceHTML ? XZ.faceHTML(cidOf(o)) : '');
    } catch (e) { face.innerHTML = ''; }
    var tag = rec.el.querySelector('.fg-tag');
    var tn = srcTag(o.src);
    tag.textContent = tn;
    tag.hidden = !tn;
    rec.el.querySelector('.fg-nm').textContent = o.title || (XZ.contactName && XZ.contactName(cidOf(o))) || '序字卡';
    var full = clean(o.body);
    var key = thumbKeyOf(o);
    /* 有缩略图就不摆占位正文（见 MED_PH）；正文里夹着真话（「晚安 [图片]」）
       只摘占位、留真话，摘空了整行收起。 */
    var rest = key ? full.replace(MED_PH, ' ').replace(/\s+/g, ' ').trim() : full;
    var tx = rec.el.querySelector('.fg-tx');
    rec.txFull = full;
    rec.txRest = rest;
    tx.textContent = rest;
    tx.hidden = !rest;
    fillThumb(rec, key);
  }

  /* 缩略图槽：同 uid 原地更新时可能从图换成纯字（或换一张），所以按 key 增删；
     thumbSeq 防止慢一拍取到的旧地址盖在新图上面。
     换图时先摘旧地址（旧图不能挂着冒充这一条），取不到地址就整枚撤掉——
     留一枚空 img 会画成破图/空白方块，比没有图更糟。 */
  function fillThumb(rec, key) {
    var im = rec.el.querySelector('.fg-thumb');
    function drop() {
      if (im && im.parentNode) im.parentNode.removeChild(im);
      rec.thumbKey = '';
      /* 图没画成（钥匙取不到地址）就把占位正文放回来——只剩头像和名字
         比「[表情包]」更空，至少让人知道来的是图。 */
      if (rec.txFull && !rec.txRest) {
        var tx = rec.el.querySelector('.fg-tx');
        if (tx) { tx.textContent = rec.txFull; tx.hidden = false; }
      }
    }
    if (!key) {
      rec.thumbSeq = (rec.thumbSeq || 0) + 1;
      drop();
      return;
    }
    if (!im) {
      im = document.createElement('img');
      im.className = 'fg-thumb';
      im.alt = '';
      rec.el.insertBefore(im, rec.el.querySelector('.fg-x'));
    }
    rec.thumbSeq = (rec.thumbSeq || 0) + 1;
    var seq = rec.thumbSeq;
    if (rec.thumbKey !== key) im.removeAttribute('src');
    rec.thumbKey = key;
    var job = (XZ.media && XZ.media.url) ? XZ.media.url(key) : Promise.resolve('');
    Promise.resolve(job).then(function (u) {
      if (rec.thumbSeq !== seq || !im.parentNode) return;
      if (!u) { drop(); return; }
      im.src = u;
    }, function () {
      if (rec.thumbSeq === seq) drop();
    });
  }

  /* opts: { uid, cid, title, body, src, action, views, avatarHTML, med }
     uid  = 来源标识（如 'chat:c0'）：相同 uid 原地更新所在行；
     views = 数组，当前所在页在其中时不弹；
     src   = 'chat' | 'letter' | 'ask'，设置里那一排勾选才管得住它；
     med   = 媒体载荷（bubbleMedia / mediaReply 的产物），带图时横幅补一枚缩略图。 */
  function fg(o) {
    o = o || {};
    if (document.hidden) return null;
    var text = clean(o.body);
    if (!text) return null;
    if (!fgOn()) return null;
    if (o.src && !srcOn('desk', o.src)) return null;
    if (watching(o)) return null;
    var v = (document.body && document.body.dataset.view) || XZ.view || '';
    if (o.views && o.views.indexOf(v) >= 0) return null;
    if (layerBusy()) return null;

    var now = Date.now();
    if (!o.uid && text === lastBody && now - lastAt < 5000) return null;
    lastBody = text; lastAt = now;

    var uid = o.uid || '';
    var box = ensureStack();
    var rec = uid ? items.filter(function (r) { return r.uid === uid; })[0] : null;

    if (rec) {
      /* 同一来源连发：原地换字、重置 6 秒，不新增一行、也不挤掉别行的位置 */
      rec.src = o.src || rec.src;
      fill(rec, o);
      rec.el.style.transform = '';
      rec.el.style.opacity = '';
    } else {
      while (items.length >= maxRows()) dismiss(items[items.length - 1], true);
      rec = { el: document.createElement('div'), uid: uid, src: o.src || '', action: null,
        timer: null, suppressClick: false, suppressTimer: null, drag: null };
      rec.el.className = 'fg';
      rec.el.innerHTML =
        '<span class="fg-av"></span>' +
        '<div class="fg-main"><div class="fg-hd"><span class="fg-tag" hidden></span><b class="fg-nm"></b></div>' +
        '<p class="fg-tx"></p></div>' +
        (closeBtnOn() ? '<button type="button" class="fg-x" aria-label="关闭">×</button>' : '');
      fill(rec, o);
      box.insertBefore(rec.el, box.firstChild);
      items.unshift(rec);
      requestAnimationFrame(function () { rec.el.classList.add('in'); });
    }

    rec.action = (typeof o.action === 'function') ? o.action : null;
    clearTimeout(rec.timer);
    rec.timer = setTimeout(function () { dismiss(rec); }, 6000);
    return rec.el;
  }

  /* ---------------- 右滑 / 拖拽关闭（言字卡同参数：>30px 或 >0.6px/ms 判关） ---------------- */
  function dragStart(x, y, el) {
    var rec = recOf(el);
    if (!rec) return;
    rec.drag = { x: x, y: y, moved: false, speed: 0, lastX: x, lastT: Date.now() };
    rec.el.style.transition = 'none';
    dragging = rec;
  }
  function dragMove(x, y) {
    var rec = dragging;
    if (!rec) return false;
    var el = rec.el, d = rec.drag;
    if (!el.parentNode || !d) { dragging = null; return false; }
    var dx = x - d.x, dy = y - d.y, now = Date.now();
    if (now - d.lastT >= 60) {
      d.speed = (x - d.lastX) / (now - d.lastT);
      d.lastX = x; d.lastT = now;
    }
    if (Math.abs(dx) > 4 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      el.style.transform = 'translateX(' + dx + 'px) scale(' + Math.max(0.92, 1 - Math.abs(dx) / 500) + ')';
      el.style.opacity = String(Math.max(0, 1 - Math.abs(dx) / 140));
      d.moved = true;
      return true;
    }
    return false;
  }
  function dragEnd(x) {
    var rec = dragging;
    if (!rec) return;
    dragging = null;
    var d = rec.drag;
    rec.drag = null;
    if (!d) return;
    var el = rec.el, dx = x - d.x;
    if (!d.moved || !el.parentNode) return;
    rec.suppressClick = true;
    clearTimeout(rec.suppressTimer);
    rec.suppressTimer = setTimeout(function () { rec.suppressClick = false; }, 350);
    if (Math.abs(dx) > 30 || Math.abs(d.speed) > 0.6) {
      rec.suppressClick = false;
      clearTimeout(rec.suppressTimer);
      el.style.transition = 'transform .18s ease, opacity .18s ease';
      el.style.transform = 'translateX(' + (dx >= 0 ? 160 : -160) + 'px)';
      el.style.opacity = '0';
      setTimeout(function () { dismiss(rec, true); }, 180);
    } else {
      el.style.transition = 'transform .25s cubic-bezier(.25,.8,.35,1), opacity .25s ease';
      el.style.transform = ''; el.style.opacity = '';
      setTimeout(function () { el.style.transition = ''; }, 260);
    }
  }
  /* touchmove 只在真按住横幅时挂：常驻的非 passive touchmove 会让 Chrome 把滚动
     交回主线程，全站每一跳滑动都得等主线程空下来（言字卡 deskpop 注释同一条）。 */
  function onTouchMove(e) {
    if (!dragging) return;
    var t = e.touches && e.touches[0];
    if (t && dragMove(t.clientX, t.clientY)) { try { e.preventDefault(); } catch (err) {} }
  }
  function bindMove() { window.addEventListener('touchmove', onTouchMove, { passive: false }); }
  function unbindMove() { window.removeEventListener('touchmove', onTouchMove); }

  (function () {
    var wrap = ensureStack();
    wrap.addEventListener('click', function (e) {
      var el = e.target.closest ? e.target.closest('.fg') : null;
      if (!el) return;
      var rec = recOf(el);
      if (!rec) return;
      if (e.target.closest('.fg-x')) { dismiss(rec, true); return; }
      if (rec.suppressClick) { rec.suppressClick = false; return; }
      var action = rec.action;
      dismiss(rec, true);
      if (action) { try { action(); } catch (err) {} }
    });
    wrap.addEventListener('touchstart', function (e) {
      var t = e.touches && e.touches[0];
      var el = e.target.closest ? e.target.closest('.fg') : null;
      if (t && el) { dragStart(t.clientX, t.clientY, el); if (dragging) bindMove(); }
    }, { passive: true });
    function endTouch(e) {
      unbindMove();
      var c = e.changedTouches && e.changedTouches[0];
      dragEnd(c ? c.clientX : 0);
    }
    window.addEventListener('touchend', endTouch);
    window.addEventListener('touchcancel', endTouch);
    wrap.addEventListener('mousedown', function (e) {
      var el = e.target.closest ? e.target.closest('.fg') : null;
      if (el) dragStart(e.clientX, e.clientY, el);
    });
    window.addEventListener('mousemove', function (e) { if (dragging) dragMove(e.clientX, e.clientY); });
    window.addEventListener('mouseup', function (e) { if (dragging) dragEnd(e.clientX); });
  })();

  /* ---------------- 操作回执 toast ----------------
     不进 .fg-stack：不占「最多两行」的位、不可点、不挡手，也就不会被当成一条消息。
     同文案 1.2 秒内重复按一次算（连点两下「加一句」不该叠出两条）。 */
  function ensureToast() {
    if (toastStack && toastStack.parentNode) return toastStack;
    toastStack = document.createElement('div');
    toastStack.className = 'toast-stack';
    (document.getElementById('app') || document.body).appendChild(toastStack);
    return toastStack;
  }
  function toast(msg, opts) {
    opts = opts || {};
    var t = clean(msg);
    if (!t) return null;
    var now = Date.now();
    if (t === lastToast && now - lastToastAt < 1200) return null;
    lastToast = t; lastToastAt = now;
    var box = ensureToast();
    var el = document.createElement('div');
    el.className = 'toast';
    el.textContent = t;
    box.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('in'); });
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(function () {
      el.classList.remove('in');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
    }, opts.ms || 2200);
    return el;
  }

  /* ---------------- 后台系统通知 ---------------- */
  function bg(o) {
    /* 原生通道：APK 里直接交给系统通知，不要求 document.hidden——通知本来就能在
       任意时刻弹，测试钮也不用先切后台才按得动。 cid 带着，点头条直达那一位。 */
    if (XZ.native && XZ.native.available) {
      if (XZ.native.permCache() !== 'granted') return false;
      XZ.native.notify({
        title: o.title || '序字卡',
        body: o.body,
        cid: cidOf(o),
        src: o.src
      });
      return true;
    }
    if (!document.hidden) return false;
    if (!supported() || Notification.permission !== 'granted') return false;
    var tag = o.tag || 'xuzika';
    if (perMsgOn()) tag = tag + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    function show(image) {
      if (!document.hidden) return false;
      try {
        /* 繁體模式（2026-11-21）：后台通知不是 DOM，观察器盖不到——拼串时显式过显示层转换
           （XZ.lang.conv 在简体档原样返回）。前台横幅是 DOM，由 lang.js 的观察器自己接。 */
        var disp = function (s) { return (XZ.lang && XZ.lang.conv) ? XZ.lang.conv(s) : s; };
        var opts = { body: disp(clean(o.body)), icon: 'icon.svg', tag: tag, badge: 'icon.svg' };
        if (image) opts.image = image;
        var n = new Notification(disp(o.title || '序字卡'), opts);
        n.onclick = function () {
          try { window.focus(); } catch (e) {}
          try { if (o.action) o.action(); } catch (e) {}
          n.close();
        };
        setTimeout(function () { try { n.close(); } catch (e) {} }, 12000);
        return true;
      } catch (e) { return false; }
    }
    /* 带图的通知要先把 IndexedDB 钥匙换成地址（异步），地址取不到就退回纯文字。
       这里**必须**用 idbGet（默认把图片 Blob 转回 data:），不能用 media.url 换出的
       blob: ——系统通知的 image 由浏览器进程去取，页面里造的 blob 地址在那边取不到，
       表现就是后台通知永远没有图。 */
    var key = thumbKeyOf(o);
    if (key && XZ.idbGet) {
      Promise.resolve(XZ.idbGet(key)).then(function (v) {
        show(typeof v === 'string' ? v : '');
      }, function () { show(''); });
      return true;
    }
    return show('');
  }

  XZ.toast = toast;
  XZ.notify = {
    fg: fg,
    bg: bg,
    toast: toast,
    fgOn: fgOn,
    bgOn: bgOn,
    srcOn: srcOn,
    hide: hideAll,
    dismissChat: dismissChat,
    dismissSrc: dismissSrc,
    /* 一条消息该走哪条通道，由这里统一判：
       'fg' 前台弹了 / 'bg' 后台弹了 / 'none' 后台没权限 / 'dup' 去重 /
       'off' 开关关着 / 'in-view' 正看着这条（会话级判据，见文件头 ②）。 */
    send: function (o) {
      o = o || {};
      if (document.hidden) {
        if (!bgOn()) return 'off';
        if (!srcOn('bg', o.src)) return 'off';
        if (bg(o)) return 'bg';
        return 'none';
      }
      if (watching(o)) return 'in-view';
      if (!fgOn()) return 'off';
      if (!srcOn('desk', o.src)) return 'off';
      return fg(o) ? 'fg' : 'dup';
    },
    ask: function () {
      if (XZ.native && XZ.native.available) return XZ.native.ask();
      if (!supported()) return Promise.resolve('unsupported');
      if (Notification.permission === 'granted') return Promise.resolve('granted');
      try { return Notification.requestPermission(); } catch (e) { return Promise.resolve('denied'); }
    },
    /* 聊天类横幅点头条的统一落点（2026-11-19）：
       先切到**那一位**再切页。旧口径只 XZ.go('chuanxun')——人已经在聊天页时
       hash 不变、路由当场 return，于是「通知说 B 来消息，点进去还停在 A」，
       正是用户报的「浏览器说有新消息、聊天里没收到」。后台系统通知点头条同走这里。
       信箱那条 action 例外（它要直达某一封，见 core.js），不接这一口。 */
    openChat: function (cid) {
      if (cid && XZ.switchContact) XZ.switchContact(cid);
      if (XZ.go) XZ.go('chuanxun');
    },
    perm: function () {
      if (XZ.native && XZ.native.available) return XZ.native.permCache();
      if (!supported()) return 'unsupported';
      return Notification.permission;
    },
    /* 通知测试：前台弹一条横幅（这条**必须**走横幅，否则测不出东西）；
       后台没权限/没开就把原因说清楚，别让人干按没反应。 */
    test: function () {
      /* 原生这一支不必先切后台：直接弹一条系统通知，前台也看得见（通知栏）。 */
      if (XZ.native && XZ.native.available) {
        if (!bgOn()) return 'bg-off';
        if (XZ.native.permCache() !== 'granted') return 'bg-noperm';
        XZ.native.notify({ title: '通知测试', body: '系统通知能弹出来，就长这样。', src: 'chat' });
        return 'bg';
      }
      if (document.hidden) {
        if (!bgOn()) return 'bg-off';
        if (!supported() || Notification.permission !== 'granted') return 'bg-noperm';
        return bg({ title: '通知测试', body: '后台通知能弹出来，就长这样。', tag: 'xuzika-test' }) ? 'bg' : 'bg-fail';
      }
      if (!fgOn()) return 'fg-off';
      var el = fg({ title: '通知测试', body: '前台横幅能弹出来，就长这样。', uid: 'test' });
      return el ? 'fg' : 'fg-dup';
    }
  };

  /* 页级老口径保留：给「当前就在这一页看」的调用点用（信箱页不弹信箱横幅）。
     会话级判据并进 fg / send，两者不会互相漏。 */
  XZ.notifyFor = function (view, o) {
    o = o || {};
    if (document.hidden) {
      if (!XZ.notify.bgOn()) return 'off';
      if (!XZ.notify.srcOn('bg', o.src)) return 'off';
      if (XZ.notify.bg(o)) return 'bg';
      return 'none';
    }
    if (watching(o)) return 'in-view';
    /* 页级老口径删掉（2026-11-19）：原来这里 `if (XZ.view === view) return 'in-view'`，
       只要人在聊天页就吞掉全部消息——包括别的会话来的。它把 watching() 的
       「同页 + 同会话」双判据覆盖成了「只看页」，正是「通知没弹」的根源。
       同页不同会话照弹（点头条走 openChat 切过去），同页同会话 watching 已拦。 */
    if (!XZ.notify.fgOn()) return 'off';
    if (!XZ.notify.srcOn('desk', o.src)) return 'off';
    return fg(o) ? 'fg' : 'dup';
  };
})();
