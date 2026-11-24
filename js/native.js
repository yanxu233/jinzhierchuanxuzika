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

  /* 保活缓存，同权限：设置页同步读，原生状态异步拉。 */
  var keepCache = false;
  if (KA && KA.isRunning) {
    Promise.resolve(KA.isRunning()).then(function (r) { keepCache = !!(r && r.running); }, function () {});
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

    perm: function () {
      if (!native.available) return 'unsupported';
      try {
        var p = LN.checkPermissions();
        return Promise.resolve(p).then(function (r) { return mapPerm(r && r.display); }, function () { return 'default'; });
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
    /* 立刻弹一条系统通知。o: { title, body, cid, src } */
    notify: function (o) {
      if (!native.available) return Promise.resolve(false);
      o = o || {};
      var body = String(o.body || '').slice(0, 120);
      if (!body) return Promise.resolve(false);
      try {
        var req = {
          notifications: [{
            id: notifId(),
            title: String(o.title || '序字卡'),
            body: body,
            schedule: { at: new Date(Date.now() + 80) },
            extra: { cid: o.cid || '', src: o.src || '' }
          }]
        };
        return Promise.resolve(LN.schedule(req)).then(function () { return true; }, function () { return false; });
      } catch (e) { return Promise.resolve(false); }
    },

    keepStart: function () {
      if (!native.keepAvailable) return Promise.resolve(false);
      try {
        return Promise.resolve(KA.start()).then(function (r) {
          keepCache = !(r && r.running === false);
          return keepCache;
        }, function () { keepCache = false; return false; });
      } catch (e) { keepCache = false; return Promise.resolve(false); }
    },
    keepStop: function () {
      if (!native.keepAvailable) return Promise.resolve(false);
      try { return Promise.resolve(KA.stop()).then(function () { keepCache = false; return true; }, function () { return false; }); }
      catch (e) { return Promise.resolve(false); }
    },
    keepState: function () {
      if (!native.keepAvailable) return Promise.resolve(null);
      try {
        return Promise.resolve(KA.isRunning()).then(function (r) {
          keepCache = !!(r && r.running);
          return keepCache;
        }, function () { return false; });
      } catch (e) { return Promise.resolve(false); }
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
          if (ex.cid && XZ.notify && XZ.notify.openChat) XZ.notify.openChat(ex.cid);
        });
      } catch (e) {}
    }, 0);
  }
})();
