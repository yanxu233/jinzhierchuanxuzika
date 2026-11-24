/* 后台保活（实验性）。
   做法：屏幕唤醒锁 + 一段 2 秒的静音 WAV 循环 + MediaSession 元数据。
   它不是「保证后台一定活着」——浏览器说了不算的地方，我们只做两件事：
     ① 让钟尽量继续走；② 万一被挂起，回来的那一刻按时间戳补算（见 app.js 的 tick）。 */
(function () {
  'use strict';
  var XZ = window.XZ;
  var audio = null, lock = null, url = null, armed = false;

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

  function startAudio() {
    if (audio) {
      var p0 = audio.play();
      if (p0 && p0.catch) p0.catch(function () {});
      return;
    }
    try {
      audio = new Audio(silentURL());
      audio.loop = true;
      audio.volume = 0.001;
      audio.setAttribute('playsinline', '');
      var p = audio.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) { audio = null; }
  }

  function stopAudio() {
    if (!audio) return;
    try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (e) {}
    audio = null;
  }

  function acquireLock() {
    if (!('wakeLock' in navigator)) return;
    if (document.visibilityState !== 'visible') return;
    try {
      navigator.wakeLock.request('screen').then(function (l) { lock = l; }).catch(function () {});
    } catch (e) {}
  }

  function releaseLock() {
    try { if (lock) lock.release(); } catch (e) {}
    lock = null;
  }

  function session() {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: '序字卡 · 后台保活',
        artist: '静音',
        album: 'XZ'
      });
    } catch (e) {}
  }

  function onVisible() {
    if (!armed) return;
    if (document.visibilityState === 'visible') { acquireLock(); startAudio(); }
  }

  var keep = XZ.keep = {
    on: function () {
      armed = true;
      startAudio();
      acquireLock();
      session();
      if (!keep._bound) {
        keep._bound = true;
        document.addEventListener('visibilitychange', onVisible);
        document.addEventListener('pointerdown', function () { if (armed) startAudio(); }, { passive: true });
      }
      return true;
    },
    off: function () {
      armed = false;
      stopAudio();
      releaseLock();
      return false;
    },
    set: function (v) {
      XZ.data.settings.keepAlive = !!v;
      XZ.save();
      return v ? keep.on() : keep.off();
    },
    state: function () {
      return { on: !!XZ.data.settings.keepAlive, audio: !!audio, lock: !!lock };
    }
  };
})();
