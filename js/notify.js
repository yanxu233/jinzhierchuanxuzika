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
  /* 只有这两类受「弹窗哪些来源」那排勾管；提问（src:'ask'）没有这层设计，
     不在名单里 → srcOn 恒放行（2026-12-01 撤掉那枚勾）。 */
  var SRCS = ['chat', 'letter'];
  function srcOn(kind, src) {
    if (!src || SRCS.indexOf(src) < 0) return true;   /* 无来源标记的老调用照常弹 */
    var m = S()[kind === 'bg' ? 'bgNotifySrc' : 'deskPopSrc'];
    if (!m || typeof m !== 'object') return true;      /* 缺键 = 全开 */
    return m[src] !== false;
  }
  function perMsgOn() { return S().bgNotifyNoDedup === true; }
  /* APK 以 Activity 生命周期为准；普通网页仍看 document.hidden。
     系统悬浮聊天窗在部分 ROM 上会让 WebView 一直以为自己在“可见”状态，
     后台消息因此被 watching() 当成正在看而吞掉（2026-12-02 真机复现）。 */
  function pageHidden() {
    if (XZ.native && typeof XZ.native.isForeground === 'function' && XZ.native.available) {
      return !XZ.native.isForeground();
    }
    return document.hidden;
  }
  /* 原生 APK 里通知能力由 Capacitor LocalNotifications 提供（不靠 Web Notification API，
     Android WebView 那套本来就不可用）。普通浏览器照旧走 Notification。 */
  function supported() { return (XZ.native && XZ.native.available) || 'Notification' in window; }
  /* 网页端权限四态（2026-12-20，网页 / APK 分开设计）：APK 读原生缓存，浏览器读 Notification.permission。
     设置页的「后台通知」卡和申请链共用这一把尺，别再各处自拼。 */
  function webPermState() {
    try {
      if (typeof Notification === 'undefined' || !('Notification' in window)) return 'unsupported';
      var p = Notification.permission;
      if (p === 'granted') return 'granted';
      if (p === 'denied') return 'denied';
      return 'default';
    } catch (e) { return 'unsupported'; }
  }
  function permState() {
    if (XZ.native && XZ.native.available) {
      var p = XZ.native.permCache ? XZ.native.permCache() : 'default';
      return p === 'granted' ? 'granted' : p === 'denied' ? 'denied' : (p === 'unsupported' ? 'unsupported' : 'default');
    }
    return webPermState();
  }
  /* 通知被点以后的直达地址（2026-12-20）：浏览器通知走 Service Worker 冷启动时
     只能靠 URL 带路，路由那边接 ?cid= / ?open= 两个参数。 */
  function targetUrlOf(o) {
    var base = '';
    try { base = location.origin + location.pathname; } catch (e) { base = ''; }
    var letter = o && o.letter ? String(o.letter) : '';
    if (letter) return base + '#/letter?open=' + encodeURIComponent(letter);
    var cid = cidOf(o);
    if (cid && (o.src === 'chat' || !o.src)) return base + '#/home?cid=' + encodeURIComponent(cid);
    if (o && o.src === 'letter') return base + '#/letter';
    return base + '#/home';
  }
  function notifDataOf(o) {
    return {
      xz: 1,
      cid: cidOf(o) || '',
      src: (o && o.src) || '',
      letter: (o && o.letter) || '',
      url: targetUrlOf(o)
    };
  }
  /* 取 Service Worker 注册：手机 Chrome / 主屏 PWA 不允许页面里直接 new Notification，
     只能经 registration.showNotification 弹（桌面两条都能走，优先 SW 便于点通知回话）。
     拿不到（未注册 / 隐私模式 / 老浏览器 / APK）就回 null，由调用方退回页面 Notification。 */
  function swRegReady() {
    return new Promise(function (resolve) {
      if (XZ.native && XZ.native.available) { resolve(null); return; }
      if (typeof navigator === 'undefined' || !navigator.serviceWorker) { resolve(null); return; }
      var settled = false;
      function fin(reg) { if (settled) return; settled = true; resolve(reg || null); }
      try {
        var sw = navigator.serviceWorker;
        var p = typeof sw.getRegistration === 'function' ? sw.getRegistration() : null;
        if (p && typeof p.then === 'function') {
          p.then(function (r) {
            if (r) { fin(r); return; }
            if (sw.ready && typeof sw.ready.then === 'function') sw.ready.then(fin, function () { fin(null); });
            else fin(null);
          }, function () {
            if (sw.ready && typeof sw.ready.then === 'function') sw.ready.then(fin, function () { fin(null); });
            else fin(null);
          });
        } else if (sw.ready && typeof sw.ready.then === 'function') {
          sw.ready.then(fin, function () { fin(null); });
        } else fin(null);
      } catch (e) { fin(null); }
      setTimeout(function () { fin(null); }, 2500);
    });
  }
  /* SW showNotification 的降级阶梯：个别手机浏览器不认 image 或 dataURL 头像，
     剥一层再试，实在不行才退回页面 Notification。 */
  function swShow(reg, title, opts) {
    var tries = [opts];
    if (opts.image) {
      tries.push({ body: opts.body, icon: opts.icon, tag: opts.tag, badge: opts.badge, data: opts.data });
    }
    tries.push({ body: opts.body, tag: opts.tag, data: opts.data });
    function step(i) {
      if (i >= tries.length) return Promise.reject(new Error('sw-show-failed'));
      return Promise.resolve().then(function () { return reg.showNotification(title, tries[i]); })
        .catch(function () { return step(i + 1); });
    }
    return step(0);
  }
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
  var SRC_TAG = { letter: '信箱', ask: '提问' };
  function srcTag(src) { return SRC_TAG[src] || ''; }

  /* 后台系统通知标题前的类型前缀（2027-01-02 用户：「后台通知弹窗前缀没有
     【聊天】还是【信息】或其他的前缀区分」）：系统通知不在 DOM 里，没有
     前台横幅那枚来源小签，标题只写联系人名字时聊天 / 信箱 / 提问 / 问卷
     在通知栏与弹窗里长得一模一样。按 o.src 给标题加【聊天】等前缀；
     标题自己已经带【…】开头的不重复叠。 */
  var BG_PREFIX = { chat: '聊天', letter: '信箱', ask: '提问', survey: '问卷' };
  function bgTitleOf(o, disp) {
    var base = (o && o.title) || '序字卡';
    var pf = BG_PREFIX[String((o && o.src) || '')] || '';
    base = disp ? disp(base) : base;
    if (!pf || /^【[^】]*】/.test(base)) return base;
    return '【' + (disp ? disp(pf) : pf) + '】' + base;
  }

  /* ---------------- 通知头像／大图取数 ----------------
     原生系统通知由系统进程画，Web Notification 的 icon 也只认真图 URL，
     两者都读不到页面里的 HTML 片段与 blob: 地址——统一交 dataURL。
     ⚠ 默认人形预栅格成 PNG 常量（生成脚本 _scratch/gen_notify_face.cjs，
       照 js/core.js 的 XZ.face() 画）：运行时拿 SVG 转图片要等 Image.onload，
       纯文字通知就被拖成异步了（量具按同步断言）。只有群聊 2×2 拼格
       必须现场合成，那一支才走异步。 */
  var FACE_PNG = 'data:image/png;base64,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';

  function avatarDataOf(o, cid) {
    var m = /data:image\/[a-z0-9.+-]+[;,][^"'<>\s]+/i.exec(String((o && o.avatarHTML) || ''));
    if (m) return m[0];
    if (!cid || !XZ.contact) return '';
    var c = XZ.contact(cid);
    if (c && typeof c.avatar === 'string' && /^data:image\//i.test(c.avatar)) return c.avatar;
    /* 群聊没上传群头像时回空，交给 groupFaceOf 画 2×2；别拿默认人形冒充群头像。 */
    if (XZ.isGroup && XZ.isGroup(cid)) return '';
    return FACE_PNG;
  }
  /* 成员头像拼成一枚 128×128 的群头像（空位铺白底，缺图落默认人形）。
     这一步只在群且没传群头像时发生；其余通知都是同步发出的。 */
  function groupFaceOf(cid) {
    if (!XZ.membersOf || !document.createElement || typeof Image === 'undefined') return Promise.resolve(FACE_PNG);
    var ms = XZ.membersOf(cid).slice(0, 4);
    if (!ms.length) return Promise.resolve(FACE_PNG);
    var list = XZ.contacts ? XZ.contacts() : [];
    var urls = ms.map(function (mm) {
      var c = null;
      for (var i = 0; i < list.length; i++) if (list[i].id === mm.id) { c = list[i]; break; }
      return (c && typeof c.avatar === 'string' && /^data:image\//i.test(c.avatar)) ? c.avatar : FACE_PNG;
    });
    return new Promise(function (res) {
      try {
        var cv = document.createElement('canvas');
        cv.width = cv.height = 128;
        var cx = cv.getContext('2d');
        cx.fillStyle = '#fff';
        cx.fillRect(0, 0, 128, 128);
        var cols = urls.length <= 1 ? 1 : 2, rows = Math.ceil(urls.length / cols);
        var cw = 128 / cols, ch = 128 / rows, left = urls.length, done = false;
        function finish() {
          if (done) return;
          done = true;
          try { res(cv.toDataURL('image/png')); } catch (e) { res(FACE_PNG); }
        }
        urls.forEach(function (u, i) {
          var im = new Image();
          im.onload = function () {
            cx.drawImage(im, (i % cols) * cw, Math.floor(i / cols) * ch, cw, ch);
            if (--left === 0) finish();
          };
          im.onerror = function () { if (--left === 0) finish(); };
          im.src = u;
        });
      } catch (e) { res(FACE_PNG); }
    });
  }
  function imageDataOf(key) {
    if (!key || !XZ.idbGet) return Promise.resolve('');
    return Promise.resolve(XZ.idbGet(key)).then(function (v) {
      return (typeof v === 'string' && /^data:image\//i.test(v)) ? v : '';
    }, function () { return ''; });
  }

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
  /* 浮窗页（index.html?float=1…）：APK 系统小窗里那第二个 WebView。
     它本身就是「小窗」，不是站内整页——document.hidden 恒为 false（窗正被看着），
     可它只有 280~420dp 宽，在这里画「桌面前台弹窗」等于用横幅盖住聊天。
     2026-12-04 用户截图：小窗里冒出一条「那刻夏 / 拨打电话」的白卡。 */
  function floatMode() { return !!(XZ.floatPage && XZ.floatPage()); }
  /* 小窗的「正看着」是另一回事：它只画 ?cid= 那一位（core 的 XZ.floatCid）。
     浮窗页没有 XZ.view（不跑路由），所以这里不能拿 XZ.view 判，否则同一位的
     消息也会被当成「没在看的别人」→ 走 fg() → 横幅压在小窗上。 */
  function floatCidOf() {
    var c = (XZ.floatCid || '');
    if (!c && typeof XZ.contactId === 'function') c = XZ.contactId() || '';
    return c;
  }
  function watching(o) {
    var cid = cidOf(o);
    if (!cid) return false;
    if (floatMode()) return cid === floatCidOf();
    return XZ.view === 'chuanxun' && typeof XZ.contactId === 'function' && XZ.contactId() === cid;
  }
  /* 浮窗页里的原生通知桥（2026-12-24）：浮窗页没有 Capacitor 桥，只挂了 XZFloatNative；
     收成圆形小球时，浮窗页还在后台跑自己的回话钟，必须能把通知交给同一个 XzNotifier。 */
  function floatBridgeNotify() {
    try {
      return !!(typeof window !== 'undefined' && window.XZFloatNative
        && typeof window.XZFloatNative.notify === 'function');
    } catch (e) { return false; }
  }
  function floatCollapsedNow() {
    try {
      return !!(typeof window !== 'undefined' && window.XZFloatNative
        && typeof window.XZFloatNative.collapsed === 'function'
        && window.XZFloatNative.collapsed());
    } catch (e) { return false; }
  }
  /* 浮窗页里「这一条该不该弹」——答案与小窗是同一件事：
     小窗自己画得出来的（同一位会话）就是 in-view；画不出来的（别人、信件、提问）
     在这么小的窗里也不该压横幅，一律 none（主页面那一份照旧走自己的判断）。
     ⚠ 收成圆形小球时（2026-12-24，用户：「有桌面悬浮小框为圆形时，无法触发后台通知弹窗」）：
     浮窗页里的聊天树留着、回话钟照样走，可内容已经看不见了——不能按 in-view / none
     吞掉，照常按后台通知开关与来源筛选走 bg()（bg 走 XZFloatNative.notify）。
     返回 '' 表示「不是浮窗页，照旧往下走」。 */
  function floatVerdict(o) {
    if (!floatMode()) return '';
    if (floatCollapsedNow()) {
      if (!bgOn()) return 'off';
      if (!srcOn('bg', o.src)) return 'off';
      return bg(o) ? 'bg' : 'none';
    }
    return watching(o) ? 'in-view' : 'none';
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
  /* 走进某个会话＝这个会话的消息已经看得见了，属于它的横幅当场收起；
     同一会话留在系统通知栏里的旧通知也一起收掉（yanio 同口径）。 */
  function dismissChat(cid) {
    var uid = 'chat:' + cid;
    items.slice().forEach(function (r) { if (r.uid === uid) dismiss(r, true); });
    killConvSystemNotify('chat', cid || '', Date.now());
  }
  /* 进了信箱页 / 点开某封信：信箱那几条横幅与系统通知都收掉。 */
  function dismissSrc(src) {
    items.slice().forEach(function (r) { if (r.src === src) dismiss(r, true); });
    if (src === 'letter') killConvSystemNotify('letter', '', Date.now());
  }
  /* 收掉对应会话的系统通知（页面内横幅之外，也清通知栏） */
  function killConvSystemNotify(route, cid, before) {
    route = String(route || '');
    cid = String(cid || '');
    if (!route) return;
    /* conv 里无 cid 的聊天记录 key 以 'default' 记 */
    if (route === 'chat' && !cid) {
      convClear('chat', '', before);
      convClear('chat', 'default', before);
    } else {
      convClear(route, cid, before);
    }
    /* APK：把这一位挂着的原生通知一并撤掉（2026-12-31；以前只清浏览器 SW 通知）。 */
    try {
      if (route === 'chat' && cid && XZ.native && XZ.native.notifyClear) XZ.native.notifyClear(cid);
    } catch (eN0) {}
    try { syncSummaryNotify(0); } catch (eS0) {}
    try {
      if (typeof navigator === 'undefined' || !navigator.serviceWorker
        || typeof navigator.serviceWorker.getRegistration !== 'function') return;
      swPost({
        type: 'xz:notify-clear',
        route: route,
        cid: cid,
        before: Math.max(0, Math.floor(Number(before) || 0))
      });
    } catch (e) {}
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
    var job = (XZ.media && XZ.media.src) ? XZ.media.src(key) : Promise.resolve('');
    Promise.resolve(job).then(function (u) {
      if (rec.thumbSeq !== seq || !im.parentNode) return;
      if (!u) { drop(); return; }
      im.src = u;
    }, function () {
      if (rec.thumbSeq === seq) drop();
    });
  }

  /* opts: { uid, cid, title, body, src, action, views, avatarHTML, med, force }
     uid  = 来源标识（如 'chat:c0'）：相同 uid 原地更新所在行；
     views = 数组，当前所在页在其中时不弹；
     src   = 'chat' | 'letter'（提问走 send 但不进这排勾）；
     med   = 媒体载荷（bubbleMedia / mediaReply 的产物），带图时横幅补一枚缩略图；
     force = 无视「面板开着先让路」。只给消息提醒页的「测一下」用：那个钮本来就长在
             整页面板里，不让路的话按下去永远什么都不发生（2026-12-02 iPhone 反馈）。
             .fg-stack 是 z-index 80，压得住 .ov 的 70；别把这条开给普通消息。 */
  function fg(o) {
    o = o || {};
    /* 浮窗页一律不画横幅（2026-12-04）：小窗就是这一页，横幅压上去就是
       「小窗里显示桌面前台弹窗」。message 已经在小窗聊天里露出来了。 */
    if (floatMode()) return null;
    if (document.hidden) return null;
    var text = clean(o.body);
    if (!text) return null;
    if (!fgOn()) return null;
    if (o.src && !srcOn('desk', o.src)) return null;
    if (watching(o)) return null;
    var v = (document.body && document.body.dataset.view) || XZ.view || '';
    if (o.views && o.views.indexOf(v) >= 0) return null;
    if (!o.force && layerBusy()) return null;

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
    var kill = function () {
      el.classList.remove('in');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
    };
    /* 可选一枚动作钮（2026-12-03）：字卡库的「撤销」走这里。
       没有动作时保持原来那条纯文字、不可点的回执。 */
    if (opts.action && opts.action.label) {
      el.classList.add('has-act');
      var tx = document.createElement('span');
      tx.className = 'toast-tx';
      tx.textContent = t;
      var act = document.createElement('button');
      act.type = 'button';
      act.className = 'toast-act';
      act.textContent = opts.action.label;
      act.addEventListener('click', function () {
        kill();
        try { if (typeof opts.action.fn === 'function') opts.action.fn(); } catch (e) {}
      });
      el.appendChild(tx);
      el.appendChild(act);
    } else {
      el.textContent = t;
    }
    box.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('in'); });
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(kill, opts.ms || 2200);
    return el;
  }

  /* ---------------- 会话合并计数 / 多标签去重 / 已读收通知 ----------------
     2026-12-24：对齐 yanio 口径——
     · 同一会话（聊天按联系人 / 信箱）短时间连发只留一条固定 tag 通知，正文带「共 N 条新消息」；
     · 多标签页 / 多窗口用 Web Locks + getNotifications 去重，同一时间戳只由一处弹出；
     · 进会话 / 读信（dismissChat / dismissSrc / openChat / openLetter）把对应系统通知从通知栏收掉；
     · 用户手动划掉通知（notificationclose）后重置该会话计数。 */
  var notifyConvs = Object.create(null);
  var NOTIFY_MERGE_MS = 10 * 60 * 1000;
  var lastNotifySuppress = null;
  var summaryTimer = null;
  function notifySuppress(reason, detail) {
    lastNotifySuppress = { at: Date.now(), reason: String(reason || ''), detail: String(detail || '') };
  }
  function convInfoOf(o, baseTag) {
    var src = String((o && o.src) || '');
    var cid = String((o && o.cid) || '');
    var base = String(baseTag || 'xuzika');
    if (src === 'letter') return { key: 'letter', route: 'letter', cid: '', tag: base + '|letter' };
    if (!src || src === 'chat') return {
      key: 'chat|' + (cid || 'default'), route: 'chat', cid: cid || 'default', tag: base + '|chat|' + (cid || 'default')
    };
    return null;
  }
  function convPeek(conv, now) {
    if (!conv) return 0;
    var rec = notifyConvs[conv.key];
    if (!rec) return 0;
    if (now - rec.lastAt > NOTIFY_MERGE_MS) { delete notifyConvs[conv.key]; return 0; }
    return Math.max(0, Number(rec.count) || 0);
  }
  function convCommit(conv, at, now, count) {
    if (!conv) return;
    notifyConvs[conv.key] = {
      key: conv.key, route: conv.route, cid: conv.cid, tag: conv.tag,
      count: Math.max(1, Number(count) || 1), at: at, lastAt: now
    };
    syncSummaryNotify(200);
  }
  function convClear(route, cid, before) {
    var cap = Math.max(0, Math.floor(Number(before) || 0));
    Object.keys(notifyConvs).forEach(function (k) {
      var r = notifyConvs[k];
      if (!r) return;
      if (route && r.route !== route) return;
      if (cid && r.cid !== cid) return;
      if (cap > 0 && Number(r.at) > cap) return;
      delete notifyConvs[k];
    });
  }
  function swPost(msg) {
    try {
      if (typeof navigator === 'undefined' || !navigator.serviceWorker) return;
      var send = function (reg) {
        try { if (reg && reg.active && reg.active.postMessage) reg.active.postMessage(msg); } catch (e) {}
      };
      if (navigator.serviceWorker.controller) send(navigator.serviceWorker);
      swRegReady().then(function (reg) { if (reg) send(reg); }, function () {});
    } catch (e) {}
  }
  function swClearConv(route, cid, before) {
    convClear(route, cid, before);
    try { syncSummaryNotify(0); } catch (eS1) {}
    swPost({
      type: 'xz:notify-clear',
      route: String(route || ''),
      cid: String(cid || ''),
      before: Math.max(0, Math.floor(Number(before) || 0))
    });
  }
  function withNotifyLock(task) {
    try {
      if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
        return navigator.locks.request('xz-notify-dispatch', function () {
          return Promise.resolve().then(task);
        });
      }
    } catch (e) {}
    return Promise.resolve().then(task);
  }
  function syncSummaryNotify(delay) {
    if (summaryTimer) clearTimeout(summaryTimer);
    summaryTimer = setTimeout(runSummary, delay == null ? 200 : delay);
  }
  function runSummary() {
    summaryTimer = null;
    try {
      if (!document.hidden) return;
      if (!bgOn() || webPermState() !== 'granted' || !supported()) return;
      if (typeof navigator === 'undefined' || !navigator.serviceWorker
        || typeof navigator.serviceWorker.getRegistration !== 'function') return;
      swRegReady().then(function (reg) {
        if (!reg || typeof reg.getNotifications !== 'function' || typeof reg.showNotification !== 'function') return;
        Promise.resolve(reg.getNotifications()).then(function (list) {
          var active = [], old = [];
          (list || []).forEach(function (n) {
            if (!n) return;
            if (n.tag === 'xz-conv-summary') { old.push(n); return; }
            var nd = (n.data && typeof n.data === 'object') ? n.data : {};
            if (!nd.conv) return;
            var at = Number(nd.at) || 0;
            if (at && Date.now() - at > NOTIFY_MERGE_MS) return;
            var key = String(nd.route || '') + '|' + String(nd.cid || 'default');
            if (active.indexOf(key) < 0) active.push(key);
          });
          old.forEach(function (n) { try { n.close(); } catch (e) {} });
          if (active.length < 2) return;
          var opts = {
            body: '还有 ' + active.length + ' 个会话有新消息',
            tag: 'xz-conv-summary', icon: 'icon.svg', badge: 'icon.svg', silent: true,
            data: { xz: 1, summary: 1, route: 'home', url: (location.origin + location.pathname + '#/home') }
          };
          try { reg.showNotification('序字卡 · 多个会话有新消息', opts); } catch (e) {}
        }, function () {});
      }, function () {});
    } catch (e) {}
  }
  function hiddenBgTrace() { return lastNotifySuppress; }
  /* 无参＝读最近一次后台抑制原因（设置页自检）；带参＝写一条，供诊断与量具复现。 */
  XZ.notifySuppress = function (reason, detail) {
    if (arguments.length) notifySuppress(reason, detail);
    return hiddenBgTrace();
  };

  /* ---------------- 后台系统通知 ---------------- */
  function bg(o) {
    /* 原生通道：APK 里直接交给系统通知，不要求 document.hidden——通知本来就能在
       任意时刻弹，测试钮也不用先切后台才按得动。 cid 带着，点头条直达那一位。
       头像与缩略图的字节要异步取，但这里照旧同步返回 true（send() 靠它判 'bg'），
       取到后再交给原生桥画；老包没有那枚桥方法时原生桥自己回落到纯文字通知。
       2026-12-24：浮窗页（?float=1，收成小球时）没有 Capacitor 桥，走 XZFloatNative.notify
       交给同一个 XzNotifier——载荷与设置口径一字不差。 */
    var natMode = '';
    if (XZ.native && XZ.native.available) natMode = 'cap';
    else if (floatBridgeNotify()) natMode = 'float';
    if (natMode) {
      if (natMode === 'cap' && XZ.native.permCache() !== 'granted') return false;
      if (natMode === 'float') {
        try { if (window.XZFloatNative.canNotify && !window.XZFloatNative.canNotify()) return false; } catch (e) {}
      }
      var dispNative = function (s) { return (XZ.lang && XZ.lang.conv) ? XZ.lang.conv(s) : s; };
      var cid = cidOf(o);
      var key = thumbKeyOf(o);
      var text = dispNative(o.body);
      /* 有缩略图就别再写「[图片]」占位（跟前台横幅同一口径），摘空了仍留原文。 */
      if (key) {
        var rest = text.replace(MED_PH, ' ').replace(/\s+/g, ' ').trim();
        if (rest) text = rest;
      }
      function deliver(av, img) {
        /* 这一位单独设过就用他的；否则跟随全局那档（2026-11-28）。
           APK 侧按 cid+档建独立渠道，不同人的声音互不干扰。 */
        var ct = cid && XZ.contact ? XZ.contact(cid) : null;
        var pm = ct && ct.notifyMode ? ct.notifyMode
          : ((S().notifyMode === 'vibrate' || S().notifyMode === 'silent') ? S().notifyMode : 'all');
        var payload = {
          title: bgTitleOf(o, dispNative),
          body: text,
          cid: cid,
          src: o.src,
          /* 信件正文不在聊天里（letterMode 默认 page 连指针行都没有）：
             把这一封的 id 交给原生，点通知直达那封信，别只把人扔进聊天。 */
          letter: o.letter || '',
          avatar: av,
          image: img,
          mode: pm,
          ringtone: ct && ct.notifyRingtone ? ct.notifyRingtone : '',
          /* 锁屏隐私档（2026-11-28）：只在 APK 系统通知里生效；浏览器那条路
             摸不到锁屏，设了也是空转，不让设置页为它多一层平台判断。 */
          lock: S().notifyLock === 'name' || S().notifyLock === 'hidden' ? S().notifyLock : 'full',
          /* 通知动作「小窗」要按当前主题画原生头（2026-12-31）。 */
          night: !!(XZ.data && XZ.data.settings && XZ.data.settings.theme === 'night'),
          /* 点通知打开方式 / 气泡通知开关（2027-01-01）。 */
          open: (S().notifyOpenMode === 'float') ? 'float' : 'app',
          bubble: S().notifyBubble === true
        };
        if (natMode === 'cap') XZ.native.notify(payload);
        else { try { window.XZFloatNative.notify(JSON.stringify(payload)); } catch (e) {} }
      }
      var avatar = avatarDataOf(o, cid);
      if (!avatar && cid && XZ.isGroup && XZ.isGroup(cid)) {
        /* 群拼格要现场画，只有这一支异步 */
        Promise.all([groupFaceOf(cid), imageDataOf(key)]).then(function (pair) { deliver(pair[0], pair[1]); });
      } else if (key) {
        Promise.resolve(imageDataOf(key)).then(function (img) { deliver(avatar, img); });
      } else {
        /* 单聊（自传头像／默认人形）＋无图：同步交出去 */
        deliver(avatar, '');
      }
      return true;
    }
    if (!document.hidden) return false;
    if (!supported() || webPermState() !== 'granted') return false;
    var baseTag = o.tag || 'xuzika';
    var conv = convInfoOf(o, baseTag);
    var now = Date.now();
    var at = Number(o.at) || now;
    var addCount = Math.max(1, Math.floor(Number(o.count) || 1));
    var total = conv ? convPeek(conv, now) + addCount : 0;
    var prevLocal = total ? total - addCount : 0;
    var tag = conv ? conv.tag : baseTag;
    if (perMsgOn()) tag = (conv ? conv.tag : baseTag) + '-' + now + '-' + Math.random().toString(36).slice(2, 6);
    /* 繁體模式（2026-11-21）：后台通知不是 DOM，观察器盖不到——拼串时显式过显示层转换
       （XZ.lang.conv 在简体档原样返回）。前台横幅是 DOM，由 lang.js 的观察器自己接。 */
    var disp = function (s) { return (XZ.lang && XZ.lang.conv) ? XZ.lang.conv(s) : s; };
    var title = bgTitleOf(o, disp);
    var body = disp(clean(o.body));
    var data = notifDataOf(o);
    data.at = at;
    if (conv) {
      data.route = conv.route;
      data.conv = 1;
      data.count = total;
      if (!data.cid && conv.cid && conv.cid !== 'default') data.cid = conv.cid;
    }
    /* 页面内 Notification 兜底（桌面浏览器 / 没有 SW 的环境）：点通知照旧聚焦并直达。 */
    function showViaPage(opts) {
      try {
        var n = new Notification(title, opts);
        n.onclick = function () {
          try { window.focus(); } catch (e) {}
          try {
            if (data.letter && XZ.notify.openLetter) XZ.notify.openLetter(data.letter);
            else if (o.action) o.action();
            else if (data.cid && XZ.notify.openChat) XZ.notify.openChat(data.cid);
          } catch (e) {}
          try { n.close(); } catch (e) {}
        };
        setTimeout(function () { try { n.close(); } catch (e) {} }, 12000);
        return true;
      } catch (e) { return false; }
    }
    function show(image, avatar) {
      if (!document.hidden) return false;
      var finish = function (ok, finalTotal) {
        if (ok && conv) convCommit(conv, at, now, Math.max(1, Number(finalTotal) || total));
        else if (!ok) notifySuppress('系统通知发送失败', '已尝试 SW / 页面通道');
        return !!ok;
      };
      /* icon 走同一枚联系人头像（dataURL），不再固定画应用图标；badge 留给状态栏那枚单色图。 */
      var opts = {
        body: (total > 1 ? ('共 ' + total + ' 条新消息 · ' + body) : body),
        icon: avatar || 'icon.svg', tag: tag, badge: 'icon.svg', data: data
      };
      if (image) opts.image = image;
      var page = function () { return finish(showViaPage(opts), total); };
      /* 手机浏览器（Chrome Android / 主屏 PWA）的页面 Notification 构造器会直接抛错，
         必须先走 Service Worker 的 showNotification；桌面浏览器也优先走它，点通知能回到页面。 */
      if (typeof navigator !== 'undefined' && navigator.serviceWorker
        && typeof navigator.serviceWorker.getRegistration === 'function') {
        swRegReady().then(function (reg) {
          if (!reg || typeof reg.showNotification !== 'function') { page(); return; }
          var run = function () {
            var doShow = function (swPrev, dup) {
              /* 另一个标签页 / 窗口已经为同一条消息发过通知：直接跳过 */
              if (dup) { notifySuppress('多标签去重', '同一条通知已由其它窗口发送'); return; }
              var useTotal = conv ? ((Number(swPrev) || 0) + addCount) : 0;
              var payload = {};
              for (var k in opts) if (Object.prototype.hasOwnProperty.call(opts, k)) payload[k] = opts[k];
              if (useTotal > 1) payload.body = '共 ' + useTotal + ' 条新消息 · ' + body;
              try { payload.data = Object.assign({}, opts.data, { count: useTotal || opts.data.count }); } catch (e) {}
              swShow(reg, title, payload).then(function () { finish(true, useTotal); }, function () { page(); });
            };
            if (!conv || typeof reg.getNotifications !== 'function') { doShow(0, false); return; }
            var race = Promise.race([
              Promise.resolve(reg.getNotifications()).catch(function () { return null; }),
              new Promise(function (res) { setTimeout(function () { res(null); }, 180); })
            ]);
            race.then(function (list) {
              if (!list) { doShow(prevLocal, false); return; }
              var swPrev = 0, dup = false, found = false;
              for (var i = 0; i < list.length; i++) {
                var n = list[i];
                var nd = (n && n.data && typeof n.data === 'object') ? n.data : {};
                if (String(nd.route || '') !== conv.route) continue;
                if (conv.route === 'chat' && String(nd.cid || 'default') !== conv.cid) continue;
                if (Number(nd.at) === at) { dup = true; break; }
                if (Number(nd.at) && now - Number(nd.at) > NOTIFY_MERGE_MS) continue;
                found = true;
                var c = Number(nd.count) || 0;
                if (c > swPrev) swPrev = c;
              }
              /* 通知栏里已经没有该会话旧通知（用户划掉过）＝本地计数归零，别接着叠加 */
              if (!found) convClear(conv.route, conv.cid === 'default' ? '' : conv.cid, 0);
              doShow(swPrev, dup);
            }, function () { doShow(prevLocal, false); });
          };
          withNotifyLock(run).catch(function () { page(); });
        }, function () { page(); });
        return true;
      }
      return page();
    }
    /* 带图的通知要先把 IndexedDB 钥匙换成地址（异步），地址取不到就退回纯文字。
       这里**必须**用 idbGet（默认把图片 Blob 转回 data:），不能用 media.url 换出的
       blob: ——系统通知的 image 由浏览器进程去取，页面里造的 blob 地址在那边取不到，
       表现就是后台通知永远没有图。 */
    var key = thumbKeyOf(o);
    var avatar = avatarDataOf(o, cidOf(o));
    if (!avatar && cidOf(o) && XZ.isGroup && XZ.isGroup(cidOf(o))) {
      Promise.all([groupFaceOf(cidOf(o)), imageDataOf(key)]).then(function (pair) { show(pair[1], pair[0]); });
      return true;
    }
    if (key && XZ.idbGet) {
      Promise.resolve(imageDataOf(key)).then(function (img) { show(img, avatar); });
      return true;
    }
    return show('', avatar);
  }

  XZ.toast = toast;
  XZ.notify = {
    fg: fg,
    bg: bg,
    /* TA 来电在 APK 里走系统来电通知；浏览器或老包回落普通后台通知。 */
    incoming: function (o) {
      o = o || {};
      if (XZ.native && XZ.native.callAvailable && XZ.native.permCache() === 'granted') {
        var cid = o.cid || '';
        var ct = cid && XZ.contact ? XZ.contact(cid) : null;
        var mode = ct && ct.notifyMode ? ct.notifyMode
          : ((S().notifyMode === 'vibrate' || S().notifyMode === 'silent') ? S().notifyMode : 'all');
        var lock = S().notifyLock === 'name' || S().notifyLock === 'hidden' ? S().notifyLock : 'full';
        var title = lock === 'hidden' ? '序字卡来电' : (o.title || 'TA 来电了');
        var body = lock === 'full' ? (o.body || (o.video ? '视频通话' : '语音来电')) : '收到一通来电';
        return XZ.native.callNotify({
          title: title, body: body, cid: cid,
          avatar: lock === 'hidden' ? '' : avatarDataOf(o, cid),
          mode: mode, lock: lock, video: !!o.video,
          ringtone: ct && ct.notifyRingtone ? ct.notifyRingtone : ''
        });
      }
      return bg(o);
    },
    toast: toast,
    fgOn: fgOn,
    bgOn: bgOn,
    srcOn: srcOn,
    hide: hideAll,
    dismissChat: dismissChat,
    dismissSrc: dismissSrc,
    clearConv: function (route, cid, before) {
      killConvSystemNotify(route, cid == null ? '' : cid, before == null ? Date.now() : before);
    },
    /* 一条消息该走哪条通道，由这里统一判：
       'fg' 前台弹了 / 'bg' 后台弹了 / 'none' 后台没权限 / 'dup' 去重 /
       'off' 开关关着 / 'in-view' 正看着这条（会话级判据，见文件头 ②）。 */
    send: function (o) {
      o = o || {};
      /* 桌面小组件固定给谁就刷谁：前台来信也要更新，不能只等切后台。 */
      if (XZ.apkWidgetSync) {
        try { XZ.apkWidgetSync({ cid: o.cid, last: (o.body && o.body.slice(0, 80)) || '', unread: XZ.chatUnread ? XZ.chatUnread(o.cid) : 1 }); } catch (err) {}
      }
      /* 常驻保活通知控制条：来消息时顺手把「这一位 + 最近一句」推给原生（2026-12-31）。 */
      if (XZ.apkKeepBarSync && (!o.src || o.src === 'chat' || o.src === 'ask')) {
        try { XZ.apkKeepBarSync({ cid: o.cid, name: o.title, last: o.body }); } catch (err) {}
      }
      /* 浮窗页：这一条不是「后台通知」也不是「前台横幅」——小窗自己就是那块屏
         （2026-12-04，见 floatVerdict）。 */
      var fv = floatVerdict(o);
      if (fv) return fv;
      if (pageHidden()) {
        /* 聊天小窗（2026-11-28）：APK 里人不在 app 时，把这条挂到系统浮层上；
           浏览器/apkFloatSync 内部都各自兜住，这条不改变 send 的任何返回值。 */
        var floatShown = false;
        if (XZ.apkFloatSync) { try { floatShown = XZ.apkFloatSync(o) !== false; } catch (err) {} }
        /* 小窗已经把这句摆出来了：系统通知让路（2026-12-04 用户：「apk 悬浮小框里
           会显示桌面前台弹窗，不该显示」）。只让聊天类消息让路——信件等别的来源
           照旧；小窗关着、没权限、或人在站内浮窗页时不抑制。
           2026-12-04 二轮：用户正在小窗里操作时，apkFloatSync 会拒绝切人并返回 false
           （那条消息没显示出来），这里就不能压——让它照常走系统通知。
           2026-12-05：收成小球时也不能压——小球只有角标、读不到内容，系统通知
           必须照弹。这里再认一次原生真状态（ballNow），不只靠 apkFloatLive：
           收球那一刻主 WebView 常被冻住，镜像回写可能根本没到。 */
        var ballNow = false;
        try {
          if (XZ.native && XZ.native.chatFloatCollapsed) ballNow = !!XZ.native.chatFloatCollapsed();
          else if (XZ.apkFloatCollapsed) ballNow = !!XZ.apkFloatCollapsed();
        } catch (err) {
          /* 原生桥读不到时回落到 JS 镜像（收球那一刻原生回写过 XZ.apkFloatCollapsed），
             宁可多弹一条通知，也别把小球态的消息全压掉。 */
          try { if (XZ.apkFloatCollapsed) ballNow = !!XZ.apkFloatCollapsed(); } catch (err2) {}
        }
        if (floatShown && !ballNow && (o.src === 'chat' || !o.src) && XZ.apkFloatLive && XZ.apkFloatLive()) return 'float';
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
      var p0 = webPermState();
      if (p0 === 'granted') return Promise.resolve('granted');
      if (p0 === 'denied') return Promise.resolve('denied');
      /* 手机浏览器授权回调有时不落地：同时听回调 / Promise / 权限位轮询，最多等 12 秒。 */
      return new Promise(function (resolve) {
        var done = false, iv = null, to = null;
        function fin(v) {
          if (done) return;
          done = true;
          if (iv) clearInterval(iv);
          if (to) clearTimeout(to);
          var p = (v === 'granted' || v === 'denied') ? v : webPermState();
          resolve(p === 'granted' ? 'granted' : p === 'denied' ? 'denied' : (p === 'unsupported' ? 'unsupported' : 'default'));
        }
        try {
          var ret = Notification.requestPermission(function (r) { fin(r); });
          if (ret && typeof ret.then === 'function') ret.then(function (r) { fin(r); }, function () { fin(webPermState()); });
        } catch (e) { fin(webPermState()); return; }
        iv = setInterval(function () {
          var p = webPermState();
          if (p === 'granted' || p === 'denied') fin(p);
        }, 400);
        to = setTimeout(function () { fin(webPermState()); }, 12000);
      });
    },
    /* 聊天类横幅点头条的统一落点（2026-11-19）：
       先切到**那一位**再切页。旧口径只 XZ.go('chuanxun')——人已经在聊天页时
       hash 不变、路由当场 return，于是「通知说 B 来消息，点进去还停在 A」，
       正是用户报的「浏览器说有新消息、聊天里没收到」。后台系统通知点头条同走这里。
       信箱那条 action 例外（它要直达某一封，见 core.js），不接这一口。 */
    openChat: function (cid) {
      if (cid && XZ.switchContact) XZ.switchContact(cid);
      /* 点通知进来了＝这条会话已看见：清掉计数与同会话通知栏残留 */
      if (cid) killConvSystemNotify('chat', cid, Date.now());
      if (XZ.go) XZ.go('chuanxun');
    },
    /* 信件通知的落点（2026-12-14）：正文住在信箱，聊天里不一定有一行指针
       （letterMode 默认 page），所以点通知不能照 openChat 走。
       已经在信箱页时直接摊开这一封（XZ.openLetterById 由 view-letter 挂着）；
       不在就记下待开的那封，路由过去由那页自己接住（与点横幅同一条口径）。 */
    openLetter: function (id) {
      id = String(id == null ? '' : id);
      if (!id) return false;
      killConvSystemNotify('letter', '', Date.now());
      if (XZ.openLetterById) {
        try { XZ.openLetterById(id); return true; } catch (e) {}
      }
      XZ.pendingLetter = id;
      XZ.pendingLetterBack = (typeof location !== 'undefined' && location.hash) || '#/chuanxun';
      if (XZ.go) XZ.go('letter');
      return true;
    },
    /* 小框回话（2026-11-28）：APK 通知栏 / 悬浮小窗经 XzBridge 送到这里。
       真正发消息在 core 的 XZ.quickSay / XZ.quickPoke——这里只做存在兜底，
       浏览器里没人调（原生桥整份空转），留着也不影响老路径。 */
    quickSay: function (cid, text, opId) {
      if (!XZ.quickSay) return false;
      return XZ.quickSay(cid, text, opId);
    },
    quickSayQuote: function (cid, payload, opId) {
      if (!XZ.quickSayQuote) return false;
      return XZ.quickSayQuote(cid, payload, opId);
    },
    quickPoke: function (cid, opId) {
      if (!XZ.quickPoke) return false;
      return XZ.quickPoke(cid, opId);
    },
    /* 小框里的图 / 语音（2026-11-28）：原生把压缩后的 dataURL 送进来。 */
    quickImage: function (cid, dataUrl, opId) {
      if (!XZ.quickImage) return false;
      return XZ.quickImage(cid, dataUrl, opId);
    },
    quickVoice: function (cid, payload, opId) {
      if (!XZ.quickVoice) return false;
      return XZ.quickVoice(cid, payload, opId);
    },
    /* 小窗表情条：原生交的是本机 media 钥匙，不是字节。 */
    quickSticker: function (cid, key, opId) {
      if (!XZ.quickSticker) return false;
      return XZ.quickSticker(cid, key, opId);
    },
    perm: function () {
      if (XZ.native && XZ.native.available) return XZ.native.permCache();
      if (!supported()) return 'unsupported';
      return webPermState();
    },
    /* 网页端权限四态（granted / default / denied / unsupported）：设置页那张「后台通知」卡用。 */
    permState: permState,
    /* 网页端「发一条系统通知」测试（2026-12-20）：与后台消息同一条 SW 通道，
       但不受 document.hidden 限制——在设置页里点一下就能看见通知长什么样。 */
    testBg: function (o) {
      o = o || {};
      if (XZ.native && XZ.native.available) return Promise.resolve('unsupported');
      if (!supported() || webPermState() !== 'granted') return Promise.resolve('noperm');
      var title = bgTitleOf({ title: o.title || '通知测试', src: o.src },
        function (s) { return (XZ.lang && XZ.lang.conv) ? XZ.lang.conv(s) : s; });
      var body = (XZ.lang && XZ.lang.conv) ? XZ.lang.conv(o.body || '后台通知能弹出来，就长这样。') : (o.body || '后台通知能弹出来，就长这样。');
      var opts = {
        body: body, icon: o.icon || 'icon.svg', badge: 'icon.svg',
        tag: o.tag || ('xuzika-test-' + Date.now()), data: notifDataOf(o)
      };
      function pageTry() {
        try { new Notification(title, opts); lastNotifySuppress = null; return 'ok'; } catch (e) { return 'fail'; }
      }
      if (typeof navigator !== 'undefined' && navigator.serviceWorker
        && typeof navigator.serviceWorker.getRegistration === 'function') {
        return swRegReady().then(function (reg) {
          if (!reg || typeof reg.showNotification !== 'function') return pageTry();
          return swShow(reg, title, opts).then(function () { lastNotifySuppress = null; return 'ok'; }, function () { return pageTry(); });
        }, pageTry);
      }
      return Promise.resolve(pageTry());
    },
    /* 通知测试：前台弹一条横幅（这条**必须**走横幅，否则测不出东西）；
       后台没权限/没开就把原因说清楚，别让人干按没反应。 */
    test: function () {
      /* 原生这一支不必先切后台：直接弹一条系统通知，前台也看得见（通知栏）。 */
      if (XZ.native && XZ.native.available) {
        if (!bgOn()) return 'bg-off';
        if (XZ.native.permCache() !== 'granted') return 'bg-noperm';
        XZ.native.notify({
          title: bgTitleOf({ title: '通知测试', src: 'chat' },
            function (s) { return (XZ.lang && XZ.lang.conv) ? XZ.lang.conv(s) : s; }),
          body: '系统通知能弹出来，就长这样。', src: 'chat'
        });
        return 'bg';
      }
      if (pageHidden()) {
        if (!bgOn()) return 'bg-off';
        if (!supported() || Notification.permission !== 'granted') return 'bg-noperm';
        return bg({ title: '通知测试', body: '后台通知能弹出来，就长这样。', src: 'chat', tag: 'xuzika-test' }) ? 'bg' : 'bg-fail';
      }
      if (!fgOn()) return 'fg-off';
      /* force：测一下这个钮就长在消息提醒整页面板里，面板本身算「整页层」——
         不绕过去，fg 一进门就让路，按下去看着就是没反应（2026-12-02 iPhone 12 反馈）。 */
      var el = fg({ title: '通知测试', body: '前台横幅能弹出来，就长这样。', uid: 'test', force: true });
      return el ? 'fg' : 'fg-dup';
    }
  };

  /* Service Worker 通知被点（2026-12-20）：活着的页面由 SW 经 postMessage 送回这一拍，
     直达对应会话或信件；页面没开时 SW 自己 openWindow 带 ?cid= / ?open= 的地址，路由接住。 */
  (function () {
    try {
      if (typeof navigator === 'undefined' || !navigator.serviceWorker
        || typeof navigator.serviceWorker.addEventListener !== 'function') return;
      navigator.serviceWorker.addEventListener('message', function (ev) {
        var d = ev && ev.data;
        if (!d) return;
        /* 用户手动划掉 / 关闭了系统通知：清掉这个会话的本地计数并刷新汇总 */
        if (d.type === 'xz:notify-closed') {
          convClear(String(d.route || ''), String(d.cid || ''), 0);
          syncSummaryNotify(0);
          return;
        }
        if (d.type !== 'xz:notify-click') return;
        var p = d.data || {};
        try {
          if (p.letter && XZ.notify.openLetter) XZ.notify.openLetter(p.letter);
          else if (p.cid && XZ.notify.openChat) XZ.notify.openChat(p.cid);
          else if (p.url) location.href = p.url;
        } catch (e) {}
      });
    } catch (e) {}
  })();

  /* 页级老口径保留：给「当前就在这一页看」的调用点用（信箱页不弹信箱横幅）。
     会话级判据并进 fg / send，两者不会互相漏。 */
  XZ.notifyFor = function (view, o) {
    o = o || {};
    /* 浮窗页同一条口径（2026-12-04）：小窗画得出＝in-view，画不出＝none，
       绝不落到下面的 fg()。 */
    var fv = floatVerdict(o);
    if (fv) return fv;
    if (pageHidden()) {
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
