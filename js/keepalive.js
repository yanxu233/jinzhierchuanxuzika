/* 后台保活：让切到后台的页面不被系统冻结，回复链（setTimeout）能继续走，
   后台通知（XZ.notify.bg）才弹得出来——所以它和「浏览器后台通知」必须成对开。

   做法（精简自 _retired/js/keepalive.js，跟随言字卡现行口径去掉屏保 Wake Lock）：
     ① 一段 2 秒的近无声 WAV 循环播放，绑定到独立 <audio> 元素
        （不碰 js/sound.js 的 AudioContext 单例，两条音频通道互不干扰）；
     ② MediaSession 元数据，让浏览器把它当成媒体播放，后台不掐；
     ③ **只在后台播**（2026-11-18）：切后台那一拍起播、回前台歇着——
        前台本来就有人看着，一直空转耗电还常驻系统媒体托盘。首次手势
        解锁 autoplay（iOS 认「元素在手势里播过」），前台那一下播完立刻按住。

   它不保证「一定活着」——浏览器/系统说了不算的地方我们只尽力：
   钟尽量继续走；真被挂起了，回来那刻回复链照旧按存档接着走（消息不丢）。

   判据只有 XZ.keep.state() 一处；出厂默认开（settings.keepAlive !== false）。 */
(function () {
  'use strict';
  var XZ = window.XZ;
  var audio = null, url = null, armed = false, unlocked = false;

  /* 2 秒 8kHz 单声道静音 WAV —— 全 128（PCM 中点），不是一个字节的 0 */
  function silentURL() {
    if (url) return url;
    var rate = 8000, secs = 2, n = rate * secs;
    var buf = new ArrayBuffer(44 + n), v = new DataView(buf);
    function w(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
    w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate, true);
    v.setUint16(32, 1, true); v.setUint16(34, 8, true);
    w(36, 'data'); v.setUint32(40, n, true);
    for (var i = 0; i < n; i++) v.setUint8(44 + i, 128);
    url = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
    return url;
  }

  function play() {
    if (!audio) return false;
    var p;
    try { p = audio.play(); } catch (e) { return false; }
    if (p && p.catch) p.catch(function () { /* autoplay 没解锁：等首次手势 */ });
    return true;
  }

  /* 只造元素不播：元素先立起来（首次手势好解锁它），播不播交给可见性。 */
  function ensureAudio() {
    if (audio) return true;
    try {
      audio = new Audio(silentURL());
      audio.loop = true;
      audio.volume = 0.001;          /* 近无声，不吵人 */
      audio.setAttribute('playsinline', '');
      session();
      return true;
    } catch (e) { audio = null; return false; }
  }

  function stopAudio() {
    if (!audio) return;
    try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (e) {}
    audio = null;
  }

  function session() {
    if (!('mediaSession' in navigator) || !window.MediaMetadata) return;
    try {
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: '序字卡 后台保活', artist: '静音', album: 'XZ'
      });
    } catch (e) {}
  }

  /* 首次手势解锁：浏览器不让无交互自动播放。就在第一次手势里 play 一下
     （iOS 认「元素在手势里播过」，这一下就是解锁）——前台的这一次播完立刻按住，
     真正让它响起来的是切后台那一拍（onVisible）。 */
  function bindUnlock() {
    if (unlocked) return;
    unlocked = true;
    ['pointerdown', 'touchstart', 'keydown'].forEach(function (ev) {
      document.addEventListener(ev, function tryPlay() {
        if (!armed || !audio || !audio.paused) return;
        play();
        if (!document.hidden) { try { audio.pause(); } catch (e) {} }
      }, { passive: true });
    });
  }

  function onVisible() {
    if (!armed || !audio) return;
    if (document.hidden) { play(); return; }
    /* 回前台就让它歇着：保活只服务「切后台不被冻结」，前台空转耗电、
       还在系统媒体托盘常驻一条「后台保活」，都是白占。 */
    if (!audio.paused) { try { audio.pause(); } catch (e) {} }
  }

  /* 原生 APK 里再叠一层前台 Service（通知栏常驻，进程不被杀）；
     静音音频照旧——它保的是 JS timer，两者互补，谁也替不了谁。 */
  function nativeKeep(on) {
    if (!XZ.native || !XZ.native.keepAvailable) return;
    if (on) XZ.native.keepStart(); else XZ.native.keepStop();
  }

  var keep = XZ.keep = {
    on: function () {
      armed = true;
      nativeKeep(true);
      ensureAudio();
      bindUnlock();
      /* 前台不起播：等切后台那一拍（onVisible）再真播 */
      if (document.hidden) play();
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
    /* 唯一判据：on 是设置意图，audio 是真实有没有在播
       （前台歇着＝false；autoplay 没解锁的hidden＝也是false） */
    state: function () {
      var nk = !!(XZ.native && XZ.native.keepAvailable);
      return {
        on: XZ.data && XZ.data.settings ? XZ.data.settings.keepAlive !== false : false,
        audio: !!(audio && !audio.paused),
        armed: !!armed,
        nativeKeep: nk,                                  /* 有没有前台 Service 这条真保活 */
        service: nk ? XZ.native.keepCache() : false      /* 它此刻在不在跑 */
      };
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
