/* 后台保活：让切到后台的页面不被系统冻结，回复链（setTimeout）能继续走，
   后台通知（XZ.notify.bg）才弹得出来——所以它和「浏览器后台通知」必须成对开。

   2026-12-24 升级到 yanio 同口径（多策略 + 双引擎 + 自愈）：
     ① 策略（XZ.data.settings.keepMode，缺省手机 auto / 电脑 mix）：
        · mix  = 混音优先：独立的 WebAudio 近无声循环，不抢音频焦点，可与其他 App 并行；
        · bg   = 后台优先：<audio> 近无声 + MediaSession + audioSession=playback，锁屏更稳，
                 代价是可能暂停其他 App 的音频；
        · auto = 自动：手机端持续走 bg；桌面端平时 mix，后台被系统挂起时临时升级到 bg，
                 回前台自动降回 mix。
     ② 只在后台播（前台省电）：切后台那一拍起播，回前台停住并保留已解锁的许可；
        手机端 auto/bg 在前台保留静音循环（音量 0），切后台那一拍不用重新 play()。
     ③ 音频停滞 / 挂起自愈：WebAudio 上下文被挂起或音频时钟 25 秒不前进时，
        立刻重建 / 升级到 <audio>；<audio> 被暂停、报错或起播被拒时回落 WebAudio。
     ④ 原生 APK 的前台 Service（XZ.native.keepStart/Stop）保持不变，与网页音频并列。

   它不保证「一定活着」——浏览器/系统说了不算的地方我们只尽力：
   钟尽量继续走；真被挂起了，回来那刻回复链照旧按存档接着走（消息不丢）。

   判据只有 XZ.keep.state() 一处；出厂默认开（settings.keepAlive !== false）。 */
(function () {
  'use strict';
  var XZ = window.XZ;
  var KA_RATE = 8000, KA_SECS = 2;             // WebAudio 混音近无声循环
  var STALL_MS = 25000;                        // 音频时钟超过 25 秒不前进＝被系统挂起
  var EL_STALL_MS = 2000;                      // <audio> stalled/waiting 观察窗
  var EL_COOLDOWN = 20000;                     // <audio> 起播被拒后的冷却，期间退回 WebAudio
  var WATCH_STEPS = [5000, 15000, 60000];      // 后台补播退避
  var NOTIFY_ICON = 'icon-192.png';

  var ctx = null, src = null, buf = null;      // WebAudio 引擎
  var el = null, elUrl = '', elSrc = '';       // <audio> 引擎
  var armed = false, unlocked = false, lifecycleBound = false;
  var nativeDesired = null;                    /* 上次请求原生 Service 的意图（tri-state），挡重复启停 */
  var fgStandby = false, autoBg = false;
  var elFailAt = 0, elFailSrc = '';
  var progressAt = 0, lastOkAt = 0;
  var tickTimer = null, watchTimer = null, watchStep = 0, watchDue = 0;
  var recoverTimer = null, recoverAt = 0;
  var elStallTimer = null;

  /* 计时器兜底：个别测试沙箱 / 老环境没有 setInterval，别让保活模块一加载就炸 */
  var _T = {
    st: (typeof setTimeout === 'function') ? setTimeout : null,
    ct: (typeof clearTimeout === 'function') ? clearTimeout : null,
    si: (typeof setInterval === 'function') ? setInterval : null,
    ci: (typeof clearInterval === 'function') ? clearInterval : null
  };
  function tSet(fn, ms) { try { if (_T.st) return _T.st(fn, ms); } catch (e) {} return 0; }
  function tClear(id) { try { if (id && _T.ct) _T.ct(id); } catch (e) {} }
  function iSet(fn, ms) { try { if (_T.si) return _T.si(fn, ms); } catch (e) {} return 0; }
  function iClear(id) { try { if (id && _T.ci) _T.ci(id); } catch (e) {} }

  function data() { return (XZ && XZ.data && XZ.data.settings) || null; }
  function keepOn() { var s = data(); return !s || s.keepAlive !== false; }
  function isPhone() {
    try {
      return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    } catch (e) { return false; }
  }
  function isIOS() {
    try {
      return /iPad|iPhone|iPod/.test(navigator.userAgent || '') ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    } catch (e) { return false; }
  }
  function hiddenNow() {
    try { return document.visibilityState === 'hidden' || document.hidden; } catch (e) { return false; }
  }
  function keepModePref() {
    var s = data();
    var m = s && s.keepMode;
    if (m === 'bg' || m === 'mix' || m === 'auto') return m;
    /* 缺省 mix：保持「前台歇着、只在后台播」的省电口径；auto/bg 由设置或迁移按需开启 */
    return 'mix';
  }
  function keepMode() {
    var pref = keepModePref();
    if (pref === 'auto' && isPhone()) return 'bg';
    if (pref === 'bg') return 'bg';
    /* auto（桌面）与 mix：后台上下文被系统挂起 / 时钟停滞时临时升级到 bg，
       回前台 autoBg 清零自动回到 mix；不让默认策略回落成「被挂起后一直没声」。 */
    return (autoBg && hiddenNow()) ? 'bg' : 'mix';
  }
  function useEl() { return keepMode() === 'bg'; }
  function setAudioSession(type) {
    try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) {}
  }

  /* ---------------- WebAudio 引擎（混音优先） ---------------- */
  /* 2 秒 8kHz 单声道近无声 buffer：交替 ±0.0005（真非零，系统认「在放音」；
     不是全零——全零会被有的实现当没声直接摘掉设备占用），听感上是零。 */
  function silentBuffer(c) {
    var n = KA_RATE * KA_SECS;
    var b = c.createBuffer(1, n, KA_RATE);
    var d = b.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (i % 2) ? 0.0005 : -0.0005;
    return b;
  }
  function ensureCtx() {
    if (ctx && ctx.state === 'closed') { ctx = null; buf = null; src = null; }
    if (ctx) return ctx;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();              /* 独立的一枚，不碰 sound.js 的单例 */
      buf = silentBuffer(ctx);
      try {
        ctx.onstatechange = function () {
          if (!keepOn()) return;
          if (ctx.state === 'running') {
            lastOkAt = Date.now();
            progressAt = Date.now();
          } else if (hiddenNow()) {
            autoBg = true;
            recoverSoon();
          }
        };
      } catch (e) {}
      return ctx;
    } catch (e) { ctx = null; buf = null; return null; }
  }
  function playWebAudio() {
    var c = ensureCtx();
    if (!c || !buf) return false;
    if (c.state === 'suspended' || c.state === 'interrupted') {
      try { var p = c.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
    }
    if (src) return c.state === 'running';
    try {
      src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      var g = c.createGain();
      g.gain.value = 0.001;        /* 近无声，不吵人 */
      src.connect(g);
      g.connect(c.destination);
      src.start(0);
      progressAt = Date.now();
      if (c.state === 'running') lastOkAt = Date.now();
      return true;
    } catch (e) { src = null; return false; }
  }
  function stopWebAudio() {
    if (!src) return;
    try { src.stop(); } catch (e) {}
    try { src.disconnect(); } catch (e) {}
    src = null;
  }

  /* ---------------- <audio> 引擎（后台优先） ---------------- */
  function silentUrl() {
    if (elUrl) return elUrl;
    try {
      var rate = 44100, secs = 1, n = rate * secs;
      var raw = new ArrayBuffer(44 + n * 2);
      var v = new DataView(raw);
      var w = function (o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
      w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE');
      w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
      v.setUint16(32, 2, true); v.setUint16(34, 16, true);
      w(36, 'data'); v.setUint32(40, n * 2, true);
      var amp = isIOS() ? 0.002 : 0.02;
      var k = 2 * Math.PI * 18000 / rate;
      for (var i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin(k * i) * amp * 32767), true);
      elUrl = URL.createObjectURL(new Blob([raw], { type: 'audio/wav' }));
    } catch (e) { elUrl = ''; }
    return elUrl;
  }
  function clearElStall() {
    if (elStallTimer) { tClear(elStallTimer); elStallTimer = null; }
  }
  function dropEl() {
    clearElStall();
    if (!el) return;
    var old = el;
    old.__keepDrop = true;
    try { old.pause(); } catch (e) {}
    try { old.removeAttribute('src'); old.load(); } catch (e) {}
    el = null;
    elSrc = '';
  }
  function elVolume() {
    if (!el) return;
    try { el.volume = (hiddenNow() && !fgStandby) ? 0.2 : 0; } catch (e) {}
  }
  function bindEl(node) {
    if (!node || node.__keepBound) return;
    node.__keepBound = true;
    node.addEventListener('playing', function () {
      if (el !== node || !keepOn()) return;
      node.__primed = true;
      elFailAt = 0; elFailSrc = '';
      progressAt = Date.now();
      lastOkAt = Date.now();
      clearElStall();
      elVolume();
    });
    node.addEventListener('timeupdate', function () {
      if (el !== node || !keepOn()) return;
      progressAt = Date.now();
      clearElStall();
    });
    ['stalled', 'waiting'].forEach(function (type) {
      node.addEventListener(type, function () {
        if (el !== node || !keepOn() || node.__keepDrop || node.paused) return;
        if (!hiddenNow() && fgStandby) return;
        clearElStall();
        var at = progressAt;
        elStallTimer = tSet(function () {
          elStallTimer = null;
          if (el !== node || !keepOn() || node.paused || node.ended || node.__keepDrop) return;
          if (progressAt > at) return;
          dropEl();
          recoverSoon();
        }, EL_STALL_MS);
      });
    });
    ['pause', 'ended', 'error'].forEach(function (type) {
      node.addEventListener(type, function () {
        if (el !== node || !keepOn() || node.__keepDrop) return;
        if (node.__keepFgPause) { node.__keepFgPause = false; return; }
        if (type === 'pause' && fgStandby) return;
        clearElStall();
        recoverSoon();
      });
    });
  }
  function ensureEl() {
    var want = silentUrl();
    if (!want) return null;
    if (el && elSrc === want) return el;
    dropEl();
    try {
      el = document.createElement('audio');
      el.loop = true;
      el.preload = 'auto';
      el.setAttribute('playsinline', '');
      el.src = want;
      elSrc = want;
      bindEl(el);
      return el;
    } catch (e) { el = null; elSrc = ''; return null; }
  }
  function setMediaSession(on) {
    if (!('mediaSession' in navigator)) return;
    try {
      var ms = navigator.mediaSession;
      if (on && window.MediaMetadata) {
        var icon = '';
        try { icon = new URL(NOTIFY_ICON, location.href).href; } catch (e0) { icon = NOTIFY_ICON; }
        ms.metadata = new MediaMetadata({
          title: '序字卡 后台保活',
          artist: '序字卡',
          album: '序字卡',
          artwork: [{ src: icon, sizes: '192x192', type: 'image/png' }]
        });
        ms.playbackState = 'playing';
        try { ms.setActionHandler('pause', function () { if (keepOn()) keep.sync(); }); } catch (e1) {}
        try { ms.setActionHandler('stop', function () { if (keepOn()) keep.sync(); }); } catch (e2) {}
      } else {
        ms.metadata = null;
        ms.playbackState = 'none';
      }
    } catch (e) {}
  }
  function playEl() {
    var want = silentUrl();
    if (!want) return fallbackMix();
    if (elFailSrc === want && Date.now() - elFailAt < EL_COOLDOWN) return fallbackMix();
    var node = ensureEl();
    if (!node) return fallbackMix();
    try {
      elVolume();
      var p = node.play();
      setAudioSession('playback');
      setMediaSession(true);
      var ok = function () {
        if (!keepOn() || el !== node) return;
        if (!node.paused) {
          node.__primed = true;
          elFailAt = 0; elFailSrc = '';
          progressAt = Date.now();
          lastOkAt = Date.now();
          elVolume();
          if (!hiddenNow() && !isPhone()) {
            /* 桌面前台省电：这一次起播只用来解锁 <audio>，随后按住 */
            node.__keepFgPause = true;
            try { node.pause(); } catch (e) {}
            fgStandby = true;
          }
        }
      };
      var fail = function () {
        if (!keepOn() || el !== node) return;
        elFailAt = Date.now(); elFailSrc = want;
        dropEl();
        setMediaSession(false);
        setAudioSession('ambient');
        fallbackMix();
      };
      if (p && p.then) p.then(ok, fail);
      else if (p && p.catch) { ok(); p.catch(fail); }
      else ok();
      return true;
    } catch (e) {
      elFailAt = Date.now(); elFailSrc = want;
      dropEl();
      return fallbackMix();
    }
  }
  function fallbackMix() {
    setMediaSession(false);
    setAudioSession('ambient');
    return playWebAudio();
  }

  /* ---------------- 播放控制 ---------------- */
  function engineAlive() {
    if (el && !el.paused && !el.ended) return true;
    return !!(src && ctx && ctx.state === 'running');
  }
  function needsPlay() {
    if (useEl()) return !(el && !el.paused && !el.ended);
    return !(src && ctx && ctx.state === 'running');
  }
  function startTone() {
    if (!keepOn()) return false;
    if (useEl()) {
      /* 后台优先 / 手机自动：停掉 WebAudio 循环，避免两份声音叠着 */
      stopWebAudio();
      return playEl();
    }
    /* 混音优先：不写 MediaSession / 不抢音频焦点 */
    if (el && !el.paused) { el.__keepFgPause = true; try { el.pause(); } catch (e) {} }
    setMediaSession(false);
    return fallbackMix();
  }
  function stopTone() {
    clearElStall();
    dropEl();
    stopWebAudio();
    setMediaSession(false);
    setAudioSession('auto');
  }
  function enterBackground() {
    if (!keepOn()) return;
    fgStandby = false;
    if (!useEl() && ctx && ctx.state !== 'running' && hiddenNow()) {
      try { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
    }
    if (needsPlay()) startTone();
    watchStart();
  }
  function enterForeground() {
    if (!keepOn()) return;
    autoBg = false;
    watchStop();
    if (isPhone() && keepModePref() === 'auto') {
      /* 只有显式选了「自动」的手机端才在前台保留静音循环（音量 0）：切后台那一拍
         不用重新 play()，避免无手势起播被拒。缺省 mix 仍在前台彻底歇着省电。 */
      fgStandby = false;
      if (needsPlay()) startTone();
      elVolume();
      return;
    }
    /* 前台省电待命：停掉真正发声的循环，保留已解锁的上下文 / 音频元素的许可 */
    fgStandby = true;
    stopWebAudio();
    if (el) {
      elVolume();
      if (!el.paused) {
        el.__keepFgPause = true;
        try { el.pause(); } catch (e) {}
      }
      if (!el.__primed && !(elFailSrc === elSrc && Date.now() - elFailAt < EL_COOLDOWN)) {
        try {
          var pr = el.play();
          if (pr && pr.catch) pr.catch(function () {});
        } catch (e) {}
      }
    }
  }
  /* 旧测试 / 兼容口径的别名：切后台就播，回前台就歇着 */
  function play() { enterBackground(); }
  function stopAudio() { enterForeground(); }
  /* 事件驱动恢复：尽快补播，800ms 冷却避免失败时反复重建元素 */
  function recoverSoon() {
    if (!keepOn() || recoverTimer) return;
    var now = Date.now();
    if (now - recoverAt < 800) return;
    recoverAt = now;
    recoverTimer = tSet(function () {
      recoverTimer = null;
      if (!keepOn()) return;
      if (!hiddenNow() && !isPhone()) { enterForeground(); return; }
      if (needsPlay()) startTone();
      progressAt = Date.now();
    }, 250);
  }
  function stopRecover() {
    if (recoverTimer) { tClear(recoverTimer); recoverTimer = null; }
  }

  /* ---------------- 看门狗：后台补播 / 停滞检测 ---------------- */
  function tick() {
    if (!keepOn() || !hiddenNow()) return;
    var active = engineAlive();
    if (active) {
      if (!progressAt) progressAt = Date.now();
      if (Date.now() - progressAt > STALL_MS) {
        /* 音频看似在播但时钟一直不前进＝被系统挂起：重建 / 升级到后台优先 */
        if (useEl()) dropEl();
        else { stopWebAudio(); autoBg = true; }
        progressAt = Date.now();
        recoverSoon();
        return;
      }
      if (!useEl() && ctx && ctx.state !== 'running') { autoBg = true; recoverSoon(); return; }
      if (useEl() && needsPlay()) recoverSoon();
    } else if (!fgStandby) {
      recoverSoon();
    }
  }
  function startTick() {
    if (tickTimer) return;
    tickTimer = iSet(tick, 1000);
  }
  function stopTick() {
    if (tickTimer) { iClear(tickTimer); tickTimer = null; }
  }
  function watchStart() {
    if (!keepOn() || !hiddenNow() || watchTimer) return;
    watchStep = 0;
    scheduleWatch();
  }
  function scheduleWatch() {
    if (watchTimer || !keepOn() || !hiddenNow()) return;
    var delay = WATCH_STEPS[Math.min(watchStep, WATCH_STEPS.length - 1)];
    watchDue = Date.now() + delay;
    watchTimer = tSet(function () {
      watchTimer = null;
      watchDue = 0;
      if (!keepOn() || !hiddenNow()) { watchStep = 0; return; }
      tick();
      if (!keepOn() || !hiddenNow()) return;
      if (!useEl() && ctx && ctx.state !== 'running') autoBg = true;
      if (needsPlay()) startTone();
      watchStep = Math.min(watchStep + 1, WATCH_STEPS.length - 1);
      scheduleWatch();
    }, delay);
  }
  function watchStop() {
    if (watchTimer) { tClear(watchTimer); watchTimer = null; }
    watchDue = 0;
    watchStep = 0;
  }

  /* 原生 APK 的前台 Service：Android 12+ 不允许从后台起，所以只要想守就在前台先起好，
     切后台时服务已在跑；再加同步幂等，挡住 30 秒 tick／xz:data 的重复启停。 */
  function nativeKeep(on) {
    if (!XZ.native || !XZ.native.keepAvailable) return;
    var want = !!on;
    if (nativeDesired === want) return;
    nativeDesired = want;
    if (want) XZ.native.keepStart(); else XZ.native.keepStop();
  }

  /* 首次手势解锁：浏览器不让无交互自动发声。第一次手势里 resume / 起一下，
     前台的这一次起了头立刻按住，真正响起来的是切后台那一拍。 */
  function bindUnlock() {
    if (unlocked) return;
    unlocked = true;
    ['pointerdown', 'touchstart', 'touchend', 'click', 'keydown'].forEach(function (ev) {
      document.addEventListener(ev, function () {
        if (!armed || !keepOn()) return;
        ensureCtx();
        if (ctx && (ctx.state === 'suspended' || ctx.state === 'interrupted')) {
          try { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
        }
        if (document.hidden) {
          recoverAt = 0;
          elFailAt = 0; elFailSrc = '';
          if (needsPlay()) startTone();
          return;
        }
        if (useEl()) {
          var node = ensureEl();
          if (node && !node.__primed && !(elFailSrc === elSrc && Date.now() - elFailAt < EL_COOLDOWN)) {
            try { startTone(); } catch (e) {}
          }
        } else {
          /* 混音优先：前台手势里只需起一次头解锁上下文；已经解锁且在运行的不再每次点按都重建音源 */
          if (ctx && ctx.__unlocked && ctx.state === 'running') return;
          playWebAudio();
          stopWebAudio();
          if (ctx) {
            ctx.__unlocked = true;
            if (ctx.state === 'suspended') {
              try { var pp = ctx.resume(); if (pp && pp.catch) pp.catch(function () {}); } catch (e2) {}
            }
          }
        }
      }, { passive: true });
    });
  }

  function bindLifecycle() {
    if (lifecycleBound) return;
    lifecycleBound = true;
    document.addEventListener('visibilitychange', function () {
      if (!armed || !keepOn()) return;
      if (document.hidden) play(); else stopAudio();
    });
    window.addEventListener('pageshow', function () {
      if (!armed || !keepOn()) return;
      if (hiddenNow()) enterBackground(); else enterForeground();
    });
    document.addEventListener('freeze', function () {
      if (!armed || !keepOn()) return;
      if (hiddenNow()) enterBackground();
    });
    document.addEventListener('resume', function () {
      if (!armed || !keepOn()) return;
      if (hiddenNow()) enterBackground(); else enterForeground();
    });
    window.addEventListener('focus', function () {
      if (!armed || !keepOn()) return;
      if (!hiddenNow()) enterForeground();
    });
  }

  var keep = XZ.keep = {
    on: function () {
      armed = true;
      nativeKeep(true);
      ensureCtx();
      bindUnlock();
      bindLifecycle();
      startTick();
      if (hiddenNow()) enterBackground(); else enterForeground();
      return keep.state().audio;
    },
    off: function () {
      armed = false;
      nativeKeep(false);
      stopTick();
      watchStop();
      stopRecover();
      stopTone();
      progressAt = 0;
      autoBg = false;
      fgStandby = false;
      return false;
    },
    /* 写手：值落 settings.keepAlive，再按值开/关。返回真实运行状态。 */
    set: function (v) {
      if (XZ.data && XZ.data.settings) {
        XZ.data.settings.keepAlive = !!v;
        if (XZ.save) XZ.save();
      }
      return v ? keep.on() : keep.off();
    },
    /* 按需保活的两个口径（2026-12-01 分家）：
       ① APK 的前台 Service 常驻——只要设置开着就不收；
       ② 音频送达优先：APK 里只要开着保活、人切到后台就播。 */
    sync: function () {
      var s = data();
      if (!s || s.keepAlive === false) return keep.off();
      if (!XZ.apk || !XZ.apk.on || !XZ.apk.on()) return keep.on();
      nativeKeep(true);
      armed = true;
      ensureCtx();
      bindUnlock();
      bindLifecycle();
      startTick();
      if (hiddenNow()) enterBackground(); else enterForeground();
      return keep.state();
    },
    /* 唯一判据：on 是设置意图，audio 是真实有没有在播
       （前台歇着＝false；autoplay 没解锁的 hidden＝也是 false） */
    state: function () {
      var nk = !!(XZ.native && XZ.native.keepAvailable);
      var pref = keepModePref();
      return {
        on: keepOn(),
        audio: engineAlive(),
        armed: !!armed,
        nativeKeep: nk,                                  /* 有没有前台 Service 这条真保活 */
        service: nk ? XZ.native.keepCache() : false,     /* 它此刻在不在跑 */
        mode: pref,
        effective: keepMode(),
        hidden: hiddenNow(),
        ctx: ctx ? ctx.state : 'none',
        el: el ? (el.paused ? 'paused' : (el.ended ? 'ended' : 'playing')) : 'none',
        fgStandby: !!(armed && fgStandby && !hiddenNow()),
        autoBg: !!(pref === 'auto' && autoBg && hiddenNow()),
        progressAt: progressAt || 0,
        lastOk: lastOkAt || 0
      };
    },
    /* 异步回读原生真值：startForegroundService 是异步的，插件 start() 的回包不能当真。
       设置页打开与点「试试」后各调一次；探到「想守但没在跑」就把幂等标记清掉，
       下一次 sync 再试一次——这样系统把服务杀了也能自愈。 */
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
     自己绑 DOMContentLoaded 会抢在 load 之前，那时 XZ.data 还是空的，保活起不来。 */
  function arm() {
    var s = data();
    if (!s || s.keepAlive === false) { armed = false; return false; }
    return keep.on();
  }
  XZ.keepArm = arm;
})();
