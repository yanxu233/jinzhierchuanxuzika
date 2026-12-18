/* 后台保活：让切到后台的页面不被系统冻结，回复链（setTimeout）能继续走，
   后台通知（XZ.notify.bg）才弹得出来——所以它和「浏览器后台通知」必须成对开。

   做法（精简自 _retired/js/keepalive.js，跟随言字卡现行口径去掉屏保 Wake Lock）：
     ① 一段 2 秒的近无声循环用**独立的 AudioContext**（WebAudio）放——
        2026-11-28 起不再走 <audio> 元素：HTMLMediaElement 在安卓 WebView/Chrome
        上会向系统要 audio focus（transient may duck），别人的音乐会被压低；
        WebAudio 不请求焦点，跟外面的歌**并行播放**，谁也不压谁。
        仍不碰 js/sound.js 的 AudioContext 单例——这里自己 new 一枚，两条通道互不干扰；
     ② **只在后台播**（2026-11-18）：切后台那一拍起播、回前台歇着——
        前台本来就有人看着，一直空转耗电。首次手势解锁（ctx.resume 认手势），
        前台那一下起了头立刻按住。
     ③ MediaSession 那层随 <audio> 一起退场：WebAudio 不进媒体托盘，
        后台也不会多出一条「正在播放」的卡片。

   它不保证「一定活着」——浏览器/系统说了不算的地方我们只尽力：
   钟尽量继续走；真被挂起了，回来那刻回复链照旧按存档接着走（消息不丢）。

   判据只有 XZ.keep.state() 一处；出厂默认开（settings.keepAlive !== false）。 */
(function () {
  'use strict';
  var XZ = window.XZ;
  var ctx = null, src = null, buf = null, armed = false, unlocked = false;
  var nativeDesired = null;   /* 上次请求原生 Service 的意图（tri-state），挡重复启停 */

  /* 2 秒 8kHz 单声道近无声 buffer：交替 ±0.0005（真非零，系统认「在放音」；
     不是全零——全零会被有的实现当没声直接摘掉设备占用），听感上是零。 */
  function silentBuffer(c) {
    var rate = 8000, secs = 2, n = rate * secs;
    var b = c.createBuffer(1, n, rate);
    var d = b.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (i % 2) ? 0.0005 : -0.0005;
    return b;
  }

  /* 只建不播：context 先立起来（首次手势好 resume 它），播不播交给可见性。 */
  function ensureCtx() {
    if (ctx) return true;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();              /* 独立的一枚，不碰 sound.js 的单例 */
      buf = silentBuffer(ctx);
      return true;
    } catch (e) { ctx = null; return false; }
  }

  function play() {
    if (!ctx || !buf) return false;
    if (ctx.state === 'suspended') {
      try { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
    }
    if (src) return true;
    try {
      src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      var g = ctx.createGain();
      g.gain.value = 0.001;        /* 近无声，不吵人 */
      src.connect(g);
      g.connect(ctx.destination);
      src.start();
      return true;
    } catch (e) { src = null; return false; }
  }

  function stopAudio() {
    if (!src) return;
    try { src.stop(); } catch (e) {}
    try { src.disconnect(); } catch (e) {}
    src = null;
  }

  /* 首次手势解锁：浏览器不让无交互自动发声。就在第一次手势里 resume/起一下
     ——前台的这一次起了头立刻按住，真正让它响起来的是切后台那一拍（onVisible）。 */
  function bindUnlock() {
    if (unlocked) return;
    unlocked = true;
    ['pointerdown', 'touchstart', 'keydown'].forEach(function (ev) {
      document.addEventListener(ev, function tryPlay() {
        if (!armed || !ctx || src) return;
        play();
        if (!document.hidden) stopAudio();
      }, { passive: true });
    });
  }

  function onVisible() {
    /* 切后台就播（送达优先），回前台就歇着省电；APK 分支的起落收在 keep.sync 里。 */
    if (keep.sync) { keep.sync(); if (!document.hidden) stopAudio(); return; }
    if (!armed || !ctx) return;
    if (document.hidden) { play(); return; }
    stopAudio();
  }

  /* 原生 APK 的前台 Service：Android 12+ 不允许从后台起，旧写法
     `on && document.hidden`（只在切后台那一拍才请求）正是「保活一会儿就失效」的根源——
     后台那一次必被系统拒，服务从头到尾没起来。现在改成只要想守就在前台先起好，
     切后台时服务已在跑；再加同步幂等，挡住 30 秒 tick／xz:data 的重复启停。 */
  function nativeKeep(on) {
    if (!XZ.native || !XZ.native.keepAvailable) return;
    var want = !!on;
    if (nativeDesired === want) return;
    nativeDesired = want;
    if (want) XZ.native.keepStart(); else XZ.native.keepStop();
  }

  var keep = XZ.keep = {
    on: function () {
      armed = true;
      nativeKeep(true);
      ensureCtx();
      bindUnlock();
      /* 前台不起播：等切后台那一拍（onVisible）再真播；已经在播的（人刚回来）
         这里顺手收掉，别把静音音频留在前台空转。 */
      if (document.hidden) play(); else stopAudio();
      if (!keep._bound) {
        keep._bound = true;
        document.addEventListener('visibilitychange', onVisible);
      }
      return keep.state().audio;
    },
    off: function () {
      armed = false;
      nativeKeep(false);
      stopAudio();
      return false;
    },
    /* 写手：值落 settings.keepAlive，再按值开/关。返回真实运行状态。 */
    set: function (v) {
      XZ.data.settings.keepAlive = !!v;
      XZ.save();
      return v ? keep.on() : keep.off();
    },
    /* 按需保活的两个口径（2026-12-01 分家）：
       ① APK 的前台 Service **常驻**——只要设置开着就不收。原来的口径是「十分钟内
          没有事件就整份收掉」，收掉的不只是音频还有 FGS：进程当场退化成 cached，
          系统一回手就杀；进程死了 AlarmManager 那条兜底只能弹占位通知（没有
          WebView 跑不了 asTick，消息生成不出来），HyperOS 还可能直接压掉闹钟
          ——用户看到的就是「后台彻底收不到 TA 的消息」。app.js 2026-11-30 承诺
          的本来就是「APK 里后台保活常驻」，这里对齐。FGS 是 IMPORTANCE_MIN 的
          沉底通知，常驻的代价很小。
       ② 音频 2026-12-04 起也是「送达优先」：APK 里只要开着保活、人切到后台就播，
          不再按「十分钟内有钟」收掉——音频是压住 WebView 定时器节流的那条命，
          收掉它等于把「全天持续收到消息」的底抽了。原生那边另有 15 分钟心跳兜底；
          两条一起，才接近 QQ/微信的到达率。省电的开关交给人：设置里的保活总闸。 */
    sync: function () {
      if (!XZ.data || !XZ.data.settings || XZ.data.settings.keepAlive === false) return keep.off();
      if (!XZ.apk || !XZ.apk.on()) return keep.on();
      nativeKeep(true);
      armed = true;
      ensureCtx();
      bindUnlock();
      if (document.hidden) play(); else stopAudio();
      return keep.state();
    },
    /* 唯一判据：on 是设置意图，audio 是真实有没有在播
       （前台歇着＝false；autoplay 没解锁的hidden＝也是false） */
    state: function () {
      var nk = !!(XZ.native && XZ.native.keepAvailable);
      return {
        on: XZ.data && XZ.data.settings ? XZ.data.settings.keepAlive !== false : false,
        audio: !!(src && ctx && ctx.state !== 'closed' && ctx.state !== 'suspended'),
        armed: !!armed,
        nativeKeep: nk,                                  /* 有没有前台 Service 这条真保活 */
        service: nk ? XZ.native.keepCache() : false      /* 它此刻在不在跑 */
      };
    },
    /* 异步回读原生真值：startForegroundService 是异步的，插件 start() 的回包不能当真。
       设置页打开与点「试试」后各调一次；探到「想守但没在跑」就把幂等标记清掉，
       下一次 sync 再试一次——这样系统把服务杀了也能自愈，而不是一直报假状态。 */
    probe: function () {
      if (!XZ.native || !XZ.native.keepAvailable || !XZ.native.keepState) {
        return Promise.resolve(null);
      }
      try {
        return Promise.resolve(XZ.native.keepState()).then(function (r) {
          if (nativeDesired && !r) nativeDesired = null;
          return !!r;
        }, function () {
          nativeDesired = null;
          return false;
        });
      } catch (e) {
        nativeDesired = null;
        return Promise.resolve(false);
      }
    }
  };

  /* 启动钩子：由 app.js 的 boot() 在 XZ.load() 之后调用——本模块比 app.js 先加载，
     自己绑 DOMContentLoaded 会抢在 load 之前，那时 XZ.data 还是空的，保活起不来。
     按时长意图开工（audio 可能因 autoplay 要等首次手势，bindUnlock 会补）。 */
  function arm() {
    var s = XZ.data && XZ.data.settings;
    if (!s || s.keepAlive === false) { armed = false; return false; }
    return keep.on();
  }
  XZ.keepArm = arm;
})();
