/* 原生能力桥（只有 APK 壳里才活着；普通浏览器整份是空转）。
   必须在 notify.js / keepalive.js 之前加载：那两处按 XZ.native.* 是否存在决定走哪条路。

   APK 里由打包脚本往 index.html 注入两段 vendor：
     js/vendor/capacitor.js                    → window.capacitorExports（registerPlugin）
     js/vendor/capacitor-local-notifications.js → window.capacitorLocalNotifications
   Capacitor 自己的 native-bridge.js 由 WebView 最先注入 window.Capacitor。

   浏览器里这些全局变量都不存在 → isNative=false → 所有方法都是 no-op，
   桌面端仍走 Notification API / 静音音频那套，行为一个字不改。 */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};

  var cap = window.Capacitor;
  var core = window.capacitorExports;
  var isNative = !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());

  var LN = null, KA = null;
  if (isNative) {
    try { LN = (window.capacitorLocalNotifications || {}).LocalNotifications || null; } catch (e) {}
    try { if (core && core.registerPlugin) KA = core.registerPlugin('XzKeepAlive'); } catch (e) {}
  }

  /* 权限缓存：notify.perm() 是同步接口（设置页直接读），原生那边是异步的。
     模块加载时拉一次、点开关申请后再改一次，设置页读缓存即可。 */
  var permCache = 'default';
  if (LN && LN.checkPermissions) {
    Promise.resolve(LN.checkPermissions()).then(function (r) {
      permCache = mapPerm(r && r.display);
    }, function () {});
  }

  /* 保活缓存，同权限：设置页同步读，原生状态异步拉。
     keepSeq 是「最后一次意图」的代次：start/stop 的异步回包只有最新那次能写缓存，
     否则一轮回话里 30 秒 tick／xz:data 多次启停，晚到的 stop 会把刚起的服务记成关。 */
  var keepCache = false;
  var keepSeq = 0;
  if (KA && KA.isRunning) {
    Promise.resolve(KA.isRunning()).then(function (r) { keepCache = !!(r && r.running); }, function () {});
  }

  /* startForegroundService 是异步的：插件 resolve 那会儿服务往往还没 onCreate。
     落地后再 isRunning() 读一次真值，别信 start() 的回包（那只是「请求已发出」）。 */
  function keepSettle(seq) {
    if (!KA || !KA.isRunning) return Promise.resolve(false);
    return Promise.resolve(KA.isRunning()).then(function (r) {
      if (seq !== keepSeq) return keepCache;
      keepCache = !!(r && r.running);
      return keepCache;
    }, function () { return false; });
  }

  var nextId = 1;
  function notifId() {
    /* LocalNotifications 要 int id；时间戳低 9 位 + 自增，避免同一秒连发互相顶掉 */
    return (Date.now() % 1000000000) + (nextId++ % 1000);
  }
  function mapPerm(p) {
    p = String(p || '').toLowerCase();
    return p === 'granted' ? 'granted' : p === 'denied' ? 'denied' : 'default';
  }

  var native = {
    /* 是否跑在真正接了原生插件的 APK 里 */
    available: isNative && !!LN,
    keepAvailable: isNative && !!KA,
    permCache: function () { return permCache; },
    keepCache: function () { return keepCache; },
    /* 原生 Activity 的真实前后台。悬浮聊天窗会让部分 WebView 的
       document.hidden 停在 false，通知不能只看网页那一枚。 */
    isForeground: function () {
      try {
        if (isNative && window.XZAndroid && typeof window.XZAndroid.isForeground === 'function') {
          return !!window.XZAndroid.isForeground();
        }
      } catch (e) {}
      return typeof document !== 'undefined' && !document.hidden;
    },
    /* 屏幕是不是锁着（2026-12-04 三轮）：来电全屏通知只在锁屏时保留；
       老壳没有这个方法 → false（行为与以前一样，照旧发全屏通知）。 */
    isLocked: function () {
      try {
        if (isNative && window.XZAndroid && typeof window.XZAndroid.isLocked === 'function') {
          return !!window.XZAndroid.isLocked();
        }
      } catch (e) {}
      return false;
    },

    perm: function () {
      if (!native.available) return 'unsupported';
      try {
        var p = LN.checkPermissions();
        return Promise.resolve(p).then(function (r) {
          var v = mapPerm(r && r.display);
          /* 顺手刷新同步缓存：用户去系统设置里打开通知再回来，设置页那一行
             还写着「未允许」就是这里没回写（2026-12-01 模拟器实测）。 */
          permCache = v;
          return v;
        }, function () { return 'default'; });
      } catch (e) { return Promise.resolve('default'); }
    },
    ask: function () {
      if (!native.available) return Promise.resolve('unsupported');
      try {
        var p = LN.requestPermissions();
        return Promise.resolve(p).then(function (r) {
          permCache = mapPerm(r && r.display);
          return permCache;
        }, function () { permCache = 'denied'; return 'denied'; });
      } catch (e) { permCache = 'denied'; return Promise.resolve('denied'); }
    },
    /* 立刻弹一条系统通知。o: { title, body, cid, src, avatar?, image? }
       avatar/image 是图片 dataURL：APK 自己的通知构建器能把它们画成头像与大图
       （LocalNotifications 在安卓端只认打包的 drawable，画不了动态图）。
       老包没有 XZAndroid.notify 时回落到插件的纯文字通知，不至于整条不弹。 */
    notify: function (o) {
      if (!native.available) return Promise.resolve(false);
      o = o || {};
      var body = String(o.body || '').slice(0, 120);
      if (!body) return Promise.resolve(false);
      var payload = {
        title: String(o.title || '序字卡'),
        body: body,
        cid: o.cid || '',
        src: o.src || ''
      };
      if (typeof o.avatar === 'string' && o.avatar) payload.avatar = o.avatar;
      if (typeof o.image === 'string' && o.image) payload.image = o.image;
      /* 信件通知的直达键（2026-12-14）：正文住在信箱，聊天里不一定有那一行。 */
      if (typeof o.letter === 'string' && o.letter) payload.letter = o.letter;
      if (o.mode === 'vibrate' || o.mode === 'silent') payload.mode = o.mode;
      if (o.lock === 'name' || o.lock === 'hidden') payload.lock = o.lock;
      if (typeof o.ringtone === 'string' && o.ringtone) payload.ringtone = o.ringtone;
      /* 2027-01-02：notify.js 折好的三枚新字段（点通知打开方式 / 气泡通知 / 夜间主题）
         以前在这里被重建 payload 时丢了，APK 里那两项设置一直没进原生。 */
      if (o.open === 'float') payload.open = 'float';
      if (o.bubble === true) payload.bubble = true;
      if (o.night === true) payload.night = true;
      try {
        if (window.XZAndroid && typeof window.XZAndroid.notify === 'function') {
          window.XZAndroid.notify(JSON.stringify(payload));
          return Promise.resolve(true);
        }
      } catch (e) {}
      try {
        var req = {
          notifications: [{
            id: notifId(),
            title: payload.title,
            body: body,
            schedule: { at: new Date(Date.now() + 80) },
            extra: { cid: payload.cid, src: payload.src, letter: payload.letter || '' }
          }]
        };
        return Promise.resolve(LN.schedule(req)).then(function () { return true; }, function () { return false; });
      } catch (e) { return Promise.resolve(false); }
    },

    /* ---------- 系统通知自检与直达（2026-12-01）----------
       用户报「TA 主动发消息有声音、通知不弹在屏幕上方」：先要把「应用通知被关」
       与「通知类别被降成普通（不悬浮）」分开，再把人送到能改的那一页。
       notifyInfo 是同步读（桥方法直接 return 字符串），只报三样：
         enabled＝系统有没有允许这个应用发通知；
         global ＝全局那条渠道的 importance（-1＝还没建）；
         min    ＝我们自己「响铃」档渠道里最低的 importance（按人建的 xzk_*_a_*）。
       ⚠ 只统计 `_a_` 那档：`_s_`/`_v_` 按设计就低，算进去会永远报「不会横幅」。 */
    notifyInfo: function () {
      if (!isNative) return null;
      try {
        if (window.XZAndroid && typeof window.XZAndroid.notifyInfo === 'function') {
          var raw = window.XZAndroid.notifyInfo();
          return raw ? JSON.parse(raw) : null;
        }
      } catch (e) {}
      return null;
    },
    openNotifySettings: function () {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && typeof window.XZAndroid.openNotifySettings === 'function') {
          window.XZAndroid.openNotifySettings();
          return true;
        }
      } catch (e) {}
      return false;
    },

    /* 后台 TA 来电：系统来电通知 + 全屏意图 + 接听/拒绝。
       老包没有这两支时 incoming() 自动退回普通通知。 */
    get callAvailable() {
      if (!isNative) return false;
      try { return !!(window.XZAndroid && typeof window.XZAndroid.callNotify === 'function'); }
      catch (e) { return false; }
    },
    callNotify: function (o) {
      if (!native.callAvailable) return false;
      try {
        var p = {
          title: String((o && o.title) || '序字卡'),
          body: String((o && o.body) || '来电了'),
          cid: (o && o.cid) || '',
          avatar: (o && o.avatar) || '',
          mode: (o && o.mode) || 'all',
          lock: (o && o.lock) || 'full',
          ringtone: (o && o.ringtone) || '',
          video: !!(o && o.video)
        };
        window.XZAndroid.callNotify(JSON.stringify(p));
        return true;
      } catch (e) { return false; }
    },
    callCancel: function (cid) {
      if (!native.callAvailable) return false;
      try { window.XZAndroid.callCancel(String(cid || '')); return true; }
      catch (e) { return false; }
    },
    /* 把通知栏里所有来电通知一次撤完（2026-12-24 红米 K70：清完数据/残留时用）。
       原生只摘来电号段（3e8+），不碰消息通知与保活前台服务那条。老包没有 → false。 */
    callCancelAll: function () {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && typeof window.XZAndroid.callCancelAll === 'function') {
          window.XZAndroid.callCancelAll(); return true;
        }
      } catch (e) {}
      return false;
    },
    /* 清除全部数据时原生侧收尾（2026-12-24 红米 K70）：两套悬浮窗收起并把原生缓存的
       旧联系人头像/通话态清掉、来电通知撤回、桌面小组件里的旧联系人擦掉。
       老包没有 clearAllUi → 逐支退回 hide/callCancelAll，不会一声不响丢给老壳。 */
    clearAllUi: function () {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && typeof window.XZAndroid.clearAllUi === 'function') {
          window.XZAndroid.clearAllUi(); return true;
        }
      } catch (e) {}
      try { if (window.XZAndroid && window.XZAndroid.floatHide) window.XZAndroid.floatHide(); } catch (e) {}
      try { if (window.XZAndroid && window.XZAndroid.chatFloatHide) window.XZAndroid.chatFloatHide(); } catch (e) {}
      try {
        if (window.XZAndroid && typeof window.XZAndroid.callCancelAll === 'function') window.XZAndroid.callCancelAll();
      } catch (e) {}
      return false;
    },
    pickRingtone: function (cid, current) {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && typeof window.XZAndroid.pickRingtone === 'function') {
          window.XZAndroid.pickRingtone(String(cid || ''), String(current || '')); return true;
        }
      } catch (e) {}
      return false;
    },
    /* 系统闹钟：进程被杀也能在最近的回话/来电/来信时刻被唤醒。 */
    scheduleWake: function (o) {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && typeof window.XZAndroid.scheduleWake === 'function') {
          window.XZAndroid.scheduleWake(JSON.stringify(o || {})); return true;
        }
      } catch (e) {}
      return false;
    },
    cancelWake: function () {
      if (!isNative) return false;
      try { if (window.XZAndroid && window.XZAndroid.cancelWake) { window.XZAndroid.cancelWake(); return true; } }
      catch (e) {}
      return false;
    },
    /* 健康提醒（2026-12-20）：网页把未来 48 小时的提醒排成清单交给原生闹钟；
       网页进程被杀掉时原生到点直接弹系统通知。老包没有这方法 → false，网页照旧 tick。 */
    remindNative: function () {
      if (!isNative) return false;
      try { return !!(window.XZAndroid && typeof window.XZAndroid.scheduleReminds === 'function'); }
      catch (e) { return false; }
    },
    scheduleReminds: function (events) {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && typeof window.XZAndroid.scheduleReminds === 'function') {
          window.XZAndroid.scheduleReminds(JSON.stringify(events || [])); return true;
        }
      } catch (e) {}
      return false;
    },

    /* 保活体检（2026-12-04）：电池优化白名单 / 精确闹钟 / 自启动。
       同步读，设置页打开就能画；三个跳转交给原生。 */
    keepHealth: function () {
      if (!isNative) return null;
      try {
        if (window.XZAndroid && typeof window.XZAndroid.keepHealth === 'function') {
          return JSON.parse(window.XZAndroid.keepHealth() || '{}');
        }
      } catch (e) {}
      return null;
    },
    requestIgnoreBattery: function () {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.requestIgnoreBattery) {
          window.XZAndroid.requestIgnoreBattery(); return true;
        }
      } catch (e) {}
      return false;
    },
    /* 设置页「打一拍」：走原生心跳同一条路，不为自检另造一套。 */
    tickNow: function () {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.tickNow) {
          window.XZAndroid.tickNow(); return true;
        }
      } catch (e) {}
      return false;
    },
    openExactAlarmSettings: function () {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.openExactAlarmSettings) {
          window.XZAndroid.openExactAlarmSettings(); return true;
        }
      } catch (e) {}
      return false;
    },
    openAutoStart: function () {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.openAutoStart) {
          window.XZAndroid.openAutoStart(); return true;
        }
      } catch (e) {}
      return false;
    },

    keepStart: function () {
      if (!native.keepAvailable) return Promise.resolve(false);
      var seq = ++keepSeq;
      try {
        return Promise.resolve(KA.start()).then(function () {
          return keepSettle(seq);
        }, function () {
          if (seq === keepSeq) keepCache = false;
          return false;
        });
      } catch (e) {
        if (seq === keepSeq) keepCache = false;
        return Promise.resolve(false);
      }
    },
    keepStop: function () {
      if (!native.keepAvailable) return Promise.resolve(false);
      var seq = ++keepSeq;
      try {
        return Promise.resolve(KA.stop()).then(function () {
          if (seq === keepSeq) keepCache = false;
          return false;
        }, function () { return false; });
      } catch (e) { return Promise.resolve(false); }
    },
    keepState: function () {
      if (!native.keepAvailable) return Promise.resolve(null);
      try {
        return Promise.resolve(KA.isRunning()).then(function (r) {
          keepCache = !!(r && r.running);
          return keepCache;
        }, function () { return false; });
      } catch (e) { return Promise.resolve(false); }
    },

    /* ---------- 通话悬浮小窗（APK 专属；浏览器整段空转）----------
       网页那枚 .call-mini 只在 App 内飘，切到别的页面就没了。这几支把通话状态
       交给原生挂到 WindowManager 上，App 退到后台也还在、点得动。
       ⚠ 只有 App 不在前台时才落窗：前台仍用网页那枚小卡，两套不同时亮（由
       view-chuanxun 那头按 document.hidden 决定调 sync 还是 hide）。
       权限是 SYSTEM_ALERT_WINDOW 特殊权限，requestPermissions 弹不出来，
       floatAsk() 只能跳系统设置页让用户手动放行；没授权时下面几支全空转，
       后台来电仍走原来那条普通通知，不退化。 */
    /* ⚠ 不能用模块加载时的快照：XZAndroid 是 MainActivity 在 super.onCreate()
       之后才 addJavascriptInterface 的，页面可能先于桥注入就加载完 native.js——
       那时读到的是 undefined，快照会恒为 false、悬浮窗整条失效。改成运行时 getter。 */
    get floatAvailable() {
      if (!isNative) return false;
      try { return !!(window.XZAndroid && typeof window.XZAndroid.floatPerm === 'function'); }
      catch (e) { return false; }
    },
    floatPerm: function () {
      if (!native.floatAvailable) return true;   /* 浏览器/老包：当作没必要申请，别挡通话 */
      try { return !!window.XZAndroid.floatPerm(); } catch (e) { return false; }
    },
    floatAsk: function () {
      if (!native.floatAvailable) return;
      try { window.XZAndroid.floatAsk(); } catch (e) {}
    },
    /* o: { state: incoming|calling|connected, name, startAt(ms), avatar(dataURL), night } */
    floatSync: function (o) {
      if (!native.floatAvailable) return;
      try { window.XZAndroid.floatSync(JSON.stringify(o || {})); } catch (e) {}
    },
    floatHide: function () {
      if (!native.floatAvailable) return;
      try { window.XZAndroid.floatHide(); } catch (e) {}
    },

    /* ---------- 系统原生小窗（画中画，2026-12-23）----------
       把整个应用交给 Android 系统缩成原生浮动小窗（安卓 8 以上、系统带画中画能力）。
       与上面自制的悬浮小窗不是一回事：这里缩的是整个序字卡，功能一个不少。 */
    nativePipAvailable: function () {
      try {
        return !!(isNative && window.XZAndroid
          && typeof window.XZAndroid.enterNativePip === 'function'
          && typeof window.XZAndroid.nativePipSupported === 'function'
          && window.XZAndroid.nativePipSupported());
      } catch (e) { return false; }
    },
    enterNativePip: function () {
      if (!native.nativePipAvailable()) return false;
      try { window.XZAndroid.enterNativePip(); return true; } catch (e) { return false; }
    },
    inPip: function () {
      try {
        return !!(isNative && window.XZAndroid && typeof window.XZAndroid.inPip === 'function'
          && window.XZAndroid.inPip());
      } catch (e) { return false; }
    },

    /* ---------- 聊天小窗 / 屏幕常亮 / 小框回话（2026-11-28，APK 专属）----------
       与通话那支 float* 是两套东西：那支显示通话中，这支显示「最后一句 + 回」。
       全走运行时 getter 判 XZAndroid（同上面那条注释：桥注入晚于本模块加载）。 */
    setKeepScreenOn: function (on) {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.setKeepScreenOn) {
          window.XZAndroid.setKeepScreenOn(!!on); return true;
        }
      } catch (e) {}
      return false;
    },
    /* o = { cid, name, last, lines?, unread?, night?, mode?, size?, safeTop? }：交给原生画那张系统浮条。 */
    chatFloat: function (o) {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.chatFloat) {
          window.XZAndroid.chatFloat(JSON.stringify(o || {})); return true;
        }
      } catch (e) {}
      return false;
    },
    chatFloatHide: function () {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.chatFloatHide) {
          window.XZAndroid.chatFloatHide(); return true;
        }
      } catch (e) {}
      return false;
    },
    /* 回前台只暂存浮窗（保留已加载好的聊天网页），下次切出去直接复用；老包回落 hide。 */
    chatFloatPark: function () {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.chatFloatPark) {
          window.XZAndroid.chatFloatPark(); return true;
        }
      } catch (e) {}
      return false;
    },
    /* 用户是不是正在小窗里操作（2026-12-04 二轮）：网页切人前问这一枚。
       老包没有这个方法 → false（行为与以前一样：消息来了就切人）。 */
    chatFloatBusy: function () {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.chatFloatBusy) return !!window.XZAndroid.chatFloatBusy();
      } catch (e) {}
      return false;
    },
    /* 小窗是不是收成了小球（2026-12-05）：原生真状态。老包没这个方法 → false，
       网页回落到 JS 镜像（apkFloatCollapsedFlag），行为与以前一样。 */
    chatFloatCollapsed: function () {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.chatFloatCollapsed) return !!window.XZAndroid.chatFloatCollapsed();
      } catch (e) {}
      return false;
    },
    chatFloatResetSize: function (mode) {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.chatFloatResetSize) {
          /* 2026-12-05：六档模式原样交给原生 normMode 收口；以前在这里把新档
             （看着你/呼吸/夜间）压成 caption，清自由尺寸会清错那一本。 */
          window.XZAndroid.chatFloatResetSize(mode); return true;
        }
      } catch (e) {}
      return false;
    },
    /* 原生侧自由尺寸回读：返回 "wDp,hDp,rev"（没设过/老包返回空串）。2027-01-01 */
    chatFloatCustomSize: function (mode) {
      if (!isNative) return '';
      try {
        if (window.XZAndroid && window.XZAndroid.chatFloatCustomSize) {
          return String(window.XZAndroid.chatFloatCustomSize(String(mode || 'chat')) || '');
        }
      } catch (e) {}
      return '';
    },
    chatFloatResetPos: function (mode) {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.chatFloatResetPos) {
          window.XZAndroid.chatFloatResetPos(mode === 'card' ? 'card' : mode === 'chat' ? 'chat' : 'caption'); return true;
        }
      } catch (e) {}
      return false;
    },
    /* 悬浮小窗点「回」→ 透明小输入卡（QuickReplyActivity），不把主界面顶上来。 */
    openQuickReply: function (cid) {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.openQuickReply) {
          window.XZAndroid.openQuickReply(String(cid || '')); return true;
        }
      } catch (e) {}
      return false;
    },
    /* 动态快捷方式：list = [{ label:'回给 · 名字', cid }]，长按桌面图标最前面一枚。 */
    setShortcuts: function (list) {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.setShortcuts) {
          window.XZAndroid.setShortcuts(JSON.stringify(list || [])); return true;
        }
      } catch (e) {}
      return false;
    },
    /* 桌面小组件：o = { cid, name, last, unread, night }。 */
    widgetSync: function (o) {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.widgetSync) {
          window.XZAndroid.widgetSync(JSON.stringify(o || {})); return true;
        }
      } catch (e) {}
      return false;
    },
    /* 进会话/已读后收掉这一位的系统通知（2026-12-31）。 */
    notifyClear: function (cid) {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.notifyClear) {
          window.XZAndroid.notifyClear(String(cid || '')); return true;
        }
      } catch (e) {}
      return false;
    },
    /* 电台媒体会话（2026-12-31）：{title,sub}；暂停时调 mediaStop 撤控制条。 */
    mediaSession: function (o) {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.mediaSession) {
          window.XZAndroid.mediaSession(JSON.stringify(o || {})); return true;
        }
      } catch (e) {}
      return false;
    },
    mediaStop: function () {
      if (!isNative) return false;
      try { if (window.XZAndroid && window.XZAndroid.mediaStop) { window.XZAndroid.mediaStop(); return true; } } catch (e) {}
      return false;
    },
    /* 电台原生声景/朗读（2027-01-01）。 */
    radioBedStart: function (o) {
      if (!isNative) return false;
      try { if (window.XZAndroid && window.XZAndroid.radioBedStart) { window.XZAndroid.radioBedStart(JSON.stringify(o || {})); return true; } } catch (e) {}
      return false;
    },
    radioBedLevel: function (o) {
      if (!isNative) return false;
      try { if (window.XZAndroid && window.XZAndroid.radioBedLevel) { window.XZAndroid.radioBedLevel(JSON.stringify(o || {})); return true; } } catch (e) {}
      return false;
    },
    radioBedStop: function () {
      if (!isNative) return false;
      try { if (window.XZAndroid && window.XZAndroid.radioBedStop) { window.XZAndroid.radioBedStop(); return true; } } catch (e) {}
      return false;
    },
    radioVoicePlay: function (url) {
      if (!isNative) return false;
      try { if (window.XZAndroid && window.XZAndroid.radioVoicePlay) { window.XZAndroid.radioVoicePlay(String(url || '')); return true; } } catch (e) {}
      return false;
    },
    radioVoiceStop: function () {
      if (!isNative) return false;
      try { if (window.XZAndroid && window.XZAndroid.radioVoiceStop) { window.XZAndroid.radioVoiceStop(); return true; } } catch (e) {}
      return false;
    },
    /* 本机语音转文字（2026-12-31）。 */
    speechAvailable: function () {
      if (!isNative) return false;
      try { return !!(window.XZAndroid && window.XZAndroid.speechAvailable && window.XZAndroid.speechAvailable()); } catch (e) { return false; }
    },
    speechStart: function () {
      if (!isNative) return false;
      try { if (window.XZAndroid && window.XZAndroid.speechStart) { window.XZAndroid.speechStart(); return true; } } catch (e) {}
      return false;
    },
    speechStop: function () {
      if (!isNative) return false;
      try { if (window.XZAndroid && window.XZAndroid.speechStop) { window.XZAndroid.speechStop(); return true; } } catch (e) {}
      return false;
    },
    /* 原生拍照（2026-12-31）：结果经 XZ.onNativePhoto(dataUrl) 回调。 */
    takePhoto: function () {
      if (!isNative) return false;
      try { if (window.XZAndroid && window.XZAndroid.takePhoto) { window.XZAndroid.takePhoto(); return true; } } catch (e) {}
      return false;
    },
    deviceState: function () {
      if (!isNative) return null;
      try {
        if (window.XZAndroid && window.XZAndroid.deviceState) return JSON.parse(window.XZAndroid.deviceState() || '{}');
      } catch (e) {}
      return null;
    },
    calendarAdd: function (title, ymd, desc) {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.calendarAdd) {
          window.XZAndroid.calendarAdd(String(title || ''), String(ymd || ''), String(desc || '')); return true;
        }
      } catch (e) {}
      return false;
    },
    shareText: function (text, title) {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.shareText) {
          window.XZAndroid.shareText(String(text || ''), String(title || '')); return true;
        }
      } catch (e) {}
      return false;
    },
    haptic: function (ms) {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.haptic) return !!window.XZAndroid.haptic(Number(ms) || 8);
      } catch (e) {}
      return false;
    },
    /* 常驻保活通知控制条（2026-12-31）：{cid,name,last,unread,night}。 */
    keepBar: function (o) {
      if (!isNative) return false;
      try {
        if (window.XZAndroid && window.XZAndroid.keepBar) {
          window.XZAndroid.keepBar(JSON.stringify(o || {})); return true;
        }
      } catch (e) {}
      return false;
    },
    /* 本机系统朗读（2026-12-31）：主页面走 XZAndroid，浮窗页走 XZFloatNative。 */
    ttsAvailable: function () {
      try {
        if (typeof window !== 'undefined' && window.XZAndroid && typeof window.XZAndroid.ttsAvailable === 'function') {
          return !!window.XZAndroid.ttsAvailable();
        }
        if (typeof window !== 'undefined' && window.XZFloatNative && typeof window.XZFloatNative.ttsAvailable === 'function') {
          return !!window.XZFloatNative.ttsAvailable();
        }
      } catch (e) {}
      return false;
    },
    ttsSpeak: function (text, rate) {
      try {
        var t = String(text == null ? '' : text);
        var r = Number(rate) || 1;
        if (typeof window !== 'undefined' && window.XZAndroid && typeof window.XZAndroid.ttsSpeak === 'function') {
          return !!window.XZAndroid.ttsSpeak(t, r);
        }
        if (typeof window !== 'undefined' && window.XZFloatNative && typeof window.XZFloatNative.ttsSpeak === 'function') {
          return !!window.XZFloatNative.ttsSpeak(t, r);
        }
      } catch (e) {}
      return false;
    },
    ttsStop: function () {
      try {
        if (typeof window !== 'undefined' && window.XZAndroid && typeof window.XZAndroid.ttsStop === 'function') {
          window.XZAndroid.ttsStop(); return true;
        }
        if (typeof window !== 'undefined' && window.XZFloatNative && typeof window.XZFloatNative.ttsStop === 'function') {
          window.XZFloatNative.ttsStop(); return true;
        }
      } catch (e) {}
      return false;
    },
    ttsVoices: function () {
      try {
        if (typeof window !== 'undefined' && window.XZAndroid && typeof window.XZAndroid.ttsVoices === 'function') {
          return JSON.parse(window.XZAndroid.ttsVoices() || '[]');
        }
      } catch (e) {}
      return [];
    },
    ttsSetVoice: function (id) {
      try {
        if (typeof window !== 'undefined' && window.XZAndroid && typeof window.XZAndroid.ttsSetVoice === 'function') {
          window.XZAndroid.ttsSetVoice(String(id || '')); return true;
        }
      } catch (e) {}
      return false;
    },
    oemInfo: function () {
      try {
        if (typeof window !== 'undefined' && window.XZAndroid && typeof window.XZAndroid.oemInfo === 'function') {
          return JSON.parse(window.XZAndroid.oemInfo() || '{}');
        }
      } catch (e) {}
      return null;
    },
    openOem: function (key) {
      try {
        if (typeof window !== 'undefined' && window.XZAndroid && typeof window.XZAndroid.openOem === 'function') {
          window.XZAndroid.openOem(String(key || '')); return true;
        }
      } catch (e) {}
      return false;
    }
  };

  XZ.native = native;

  /* 点通知直达那一位：extra.cid 由 notify() 写进去。
     延迟一拍注册——native.js 在 notify.js 之前加载，那时 openChat 还没挂上。 */
  if (native.available && LN.addListener) {
    setTimeout(function () {
      try {
        LN.addListener('localNotificationActionPerformed', function (ev) {
          var ex = (ev && ev.notification && ev.notification.extra) || {};
          /* 信件通知：直达那一封（老包只有 extra，走这一条兜底）。 */
          if (ex.letter && XZ.notify && XZ.notify.openLetter) { XZ.notify.openLetter(ex.letter); return; }
          if (ex.cid && XZ.notify && XZ.notify.openChat) XZ.notify.openChat(ex.cid);
        });
      } catch (e) {}
    }, 0);
  }
})();
