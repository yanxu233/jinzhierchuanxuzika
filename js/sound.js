/* ===========================================================
   序字卡 · 音效引擎（参考言字卡 sound.js + tapsound.js）
   三件事：消息音效 / 通话铃声 / 按钮触点音。
   内置音色全部 Web Audio 实时合成，零音频文件；也支持本地上传音频
   （字节存 IndexedDB，配置里只留文件名，不撑爆 localStorage）。

   ⚠ AudioContext 单例：iOS 对每页 context 数量有硬上限，全站只共用这一枚。
   首手势解锁（进页第一次触摸就创建并 resume），后台回前台补 resume。
   ⚠ 任何人不许 close() 这枚枢纽。

   配置存 data.settings.sounds（随存档走）：
     partnerMsg / myMsg / callRing / callRingVideo / tap
   每档 { on, preset, custom }；tap 多一枚 vol。custom 是上传时的文件名，
   字节以 idb 键 'sound:<档位>' 存在本机 blob 库。
   总闸 data.settings.muted（侧边栏「静音模式」）在这里拦 play/ringStart，
   并按 xz:mute 广播给不走本引擎的音乐/语音；各档 on 保持原样不被改写。

   触发点（只在此文件与各页接一次，别在页面里各写一套）：
     消息音 —— core.js 的 XZ.push 调 XZ.sound.onPush(from)
     铃声   —— view-chuanxun.js 通话 startCall/connected/miss/hangup 调 ringStart/ringStop
     触点音 —— 本文件末尾的全局 pointer 委托自动生效
   =========================================================== */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};

  /* ---------- 配置：默认值 + 规整 ---------- */
  var DEFAULTS = {
    partnerMsg: { on: true, preset: 'ding', custom: '', use: 'preset' },
    myMsg: { on: false, preset: 'pop', custom: '', use: 'preset' },
    callRing: { on: true, preset: 'ring', custom: '', use: 'preset' },
    callRingVideo: { on: true, preset: 'ringChime', custom: '', use: 'preset' },
    tap: { on: false, preset: 'tick', vol: 70, custom: '', use: 'preset' }
  };
  var KEYS = ['partnerMsg', 'myMsg', 'callRing', 'callRingVideo', 'tap'];

  /* 内置音色名（中文名给面板用）。消息类轻、铃声类长，别拿混。 */
  var MSG_TONES = [
    { k: 'ding', n: '清叮' }, { k: 'pop', n: '轻啵' }, { k: 'note', n: '音符' }
  ];
  var RING_TONES = [
    { k: 'ring', n: '双响铃' }, { k: 'ringOld', n: '老电话' }, { k: 'ringSoft', n: '柔铃' },
    { k: 'ringChime', n: '风铃' }, { k: 'ringPulse', n: '脉冲' }, { k: 'ringBell', n: '钟声' }
  ];
  var TAP_TONES = [
    { k: 'tick', n: '轻点' }, { k: 'wood', n: '木叩' }, { k: 'drop', n: '水滴' },
    { k: 'bubble', n: '气泡' }, { k: 'glass', n: '玻璃' }
  ];

  /* 一串音：[频率, 起点秒, 时长秒, 波形, 音量]。多拍叠在同一 currentTime。 */
  var SEQ = {
    /* 消息 */
    ding: [[1047, 0, .22, 'sine', .40]],
    pop: [[1250, 0, .09, 'triangle', .34]],
    note: [[659, 0, .16, 'sine', .38], [880, .11, .20, 'sine', .32]],
    /* 铃声 */
    ring: [[784, 0, .24, 'sine', .40], [784, .34, .24, 'sine', .40]],
    ringOld: [[660, 0, .10, 'square', .20], [660, .16, .10, 'square', .20],
              [660, .44, .10, 'square', .20], [660, .60, .10, 'square', .20]],
    ringSoft: [[523, 0, .30, 'sine', .34], [659, .22, .30, 'sine', .34], [784, .44, .40, 'sine', .32]],
    ringChime: [[1046, 0, .30, 'sine', .30], [1318, .16, .45, 'sine', .26], [1046, .78, .25, 'sine', .28]],
    ringPulse: [[440, 0, .14, 'triangle', .30], [440, .26, .14, 'triangle', .30],
                [440, .52, .14, 'triangle', .30], [440, .78, .14, 'triangle', .30]],
    ringBell: [[392, 0, 1.10, 'sine', .38], [392, 1.30, 1.10, 'sine', .32]]
  };
  /* 触点音：[频率, 滑到的频率(可为0), 起点秒, 时长秒, 波形, 音量] —— 短、轻、跟手 */
  var TAP_SEQ = {
    tick: [[2093, 0, 0, .018, 'sine', .41], [3136, 0, .001, .010, 'triangle', .16]],
    wood: [[520, 0, 0, .050, 'triangle', .42], [780, 0, 0, .028, 'sine', .17], [130, 0, 0, .070, 'sine', .15]],
    drop: [[1500, 620, 0, .085, 'sine', .27]],
    bubble: [[460, 980, 0, .055, 'sine', .37]],
    glass: [[2637, 0, 0, .100, 'sine', .18], [3520, 0, .004, .060, 'sine', .08]]
  };

  function sounds() {
    var d = XZ.data;
    if (!d) return null;
    d.settings = d.settings || {};
    if (!d.settings.sounds || typeof d.settings.sounds !== 'object') d.settings.sounds = {};
    var s = d.settings.sounds;
    KEYS.forEach(function (k) {
      var def = DEFAULTS[k];
      var cur = s[k];
      var o = { on: def.on, preset: def.preset, custom: def.custom || '', use: def.use || 'preset' };
      if (cur && typeof cur === 'object') {
        o.on = cur.on === true;
        o.preset = (k === 'tap' ? TAP_TONES : (k === 'callRing' || k === 'callRingVideo' ? RING_TONES : MSG_TONES))
          .some(function (t) { return t.k === cur.preset; }) ? cur.preset : def.preset;
        o.custom = typeof cur.custom === 'string' ? cur.custom.slice(0, 80) : '';
        o.use = cur.use === 'custom' ? 'custom' : 'preset';
        if (k === 'tap') {
          var v = Number(cur.vol);
          o.vol = isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : def.vol;
        }
      }
      s[k] = o;
    });
    return s;
  }
  XZ.sound = XZ.sound || {};
  XZ.sound.defaults = function () { return JSON.parse(JSON.stringify(DEFAULTS)); };
  XZ.sound.cfg = function (key) {
    var s = sounds();
    return s && s[key] ? s[key] : JSON.parse(JSON.stringify(DEFAULTS[key] || DEFAULTS.partnerMsg));
  };
  XZ.sound.setCfg = function (key, patch) {
    var s = sounds(); if (!s || !s[key] || !patch) return null;
    Object.keys(patch).forEach(function (k) { if (k in s[key]) s[key][k] = patch[k]; });
    try { XZ.save(); } catch (e) {}
    return s[key];
  };
  XZ.sound.keys = KEYS.slice();

  /* ---------- 静音模式：全站总闸（2026-11-20）----------
     各档自己的 on 是「这一档要不要响」，muted 是「这台设备现在一律别响」——
     两件事，互不改写：关掉静音后原来开着的那几档照旧响。
     存 data.settings.muted（随 settings 整格进存档），切换广播 xz:mute，
     音乐引擎与聊天语音都挂这一支事件，不用各自去猜开关。 */
  XZ.sound.muted = function () {
    return !!(XZ.data && XZ.data.settings && XZ.data.settings.muted === true);
  };
  function muteEvent() {
    try { document.dispatchEvent(new CustomEvent('xz:mute')); } catch (e) {}
  }
  XZ.sound.setMuted = function (on) {
    if (!XZ.data) return false;
    XZ.data.settings = XZ.data.settings || {};
    XZ.data.settings.muted = !!on;
    if (on) XZ.sound.ringStop();          /* 静音那一刻就把在响的铃声掐掉，不等下一拍 */
    try { XZ.save(); } catch (e) {}
    muteEvent();
    return XZ.sound.muted();
  };
  XZ.sound.toggleMuted = function () { return XZ.sound.setMuted(!XZ.sound.muted()); };
  /* 给「不走 XZ.sound.play」的直接 Audio（聊天语音、字卡语音）用：
     初挂时按当前静音态设 muted，之后随 xz:mute 跟着变，不会放了一半才响。 */
  XZ.sound.guardAudio = function (a) {
    if (!a) return function () {};
    var sync = function () { try { a.muted = XZ.sound.muted(); } catch (e) {} };
    sync();
    document.addEventListener('xz:mute', sync);
    return function () { document.removeEventListener('xz:mute', sync); };
  };

  XZ.sound.tones = function (key) {
    if (key === 'tap') return TAP_TONES.slice();
    if (key === 'callRing' || key === 'callRingVideo') return RING_TONES.slice();
    return MSG_TONES.slice();
  };

  /* ---------- AudioContext 单例 ---------- */
  var actx = null;
  function ctx() {
    if (actx) {
      if (actx.state === 'suspended') { try { actx.resume(); } catch (e) {} }
      return actx;
    }
    var C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    try { actx = new C(); } catch (e) { return null; }
    return actx;
  }
  (function unlock() {
    var once = function () { try { ctx(); } catch (e) {} };
    ['pointerdown', 'touchend', 'keydown'].forEach(function (ev) {
      window.addEventListener(ev, once, { once: true, capture: true });
    });
  })();
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && actx && actx.state === 'suspended') { try { actx.resume(); } catch (e) {} }
  });

  function seqLen(preset) {
    var q = SEQ[preset] || SEQ.ding;
    return q.reduce(function (m, x) { return Math.max(m, x[1] + x[2]); }, 0);
  }
  function playSeq(preset, gainScale) {
    var c = ctx(); if (!c) return false;
    var q = SEQ[preset] || SEQ.ding;
    var t0 = c.currentTime;
    try {
      q.forEach(function (n) {
        var t = t0 + n[1];
        var osc = c.createOscillator(), g = c.createGain();
        osc.type = n[3];
        osc.frequency.setValueAtTime(n[0], t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, n[4] * (gainScale || 1)), t + .015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + n[2]);
        osc.connect(g); g.connect(c.destination);
        osc.start(t); osc.stop(t + n[2] + .02);
      });
      return true;
    } catch (e) { return false; }
  }

  /* ---------- 自定义音频：字节进 IndexedDB，内存留一份可播的 URL ----------
     upload 走 FileReader 读成 dataURL：既能直接给 <audio> 播，也不依赖 objectURL 的生命周期。 */
  var customUrl = {};   /* key -> dataURL */
  /* 自定义音效的活证据只在 settings.sounds.*.custom，data 树里没有 idb: 引用。
     写入侧在这里登记豁免前缀，「查看存储」清理只认 XZ.idbPinned 那张表。 */
  if (XZ.idbPin) XZ.idbPin('sound:');
  function idbKey(key) { return 'sound:' + key; }
  function bootCustom() {
    if (!XZ.idbGet) return;
    KEYS.forEach(function (k) {
      var cfg = XZ.sound.cfg(k);
      if (!cfg.custom) return;
      Promise.resolve(XZ.idbGet(idbKey(k))).then(function (v) {
        if (typeof v === 'string' && v.indexOf('data:audio') === 0) customUrl[k] = v;
        else XZ.sound.setCfg(k, { custom: '', use: 'preset' });   /* 配置说有、字节读不到：别留假话 */
      }).catch(function () { XZ.sound.setCfg(k, { custom: '', use: 'preset' }); });
    });
  }
  /* bootCustom 必须在 XZ.load() 之后跑（加载前 data 还空、读不到上传的档位）。
     包在 XZ.load 上而不是在 IIFE 末尾直调：任何加载路径（开屏 / 导入数据）都覆盖到。 */
  if (typeof XZ.load === 'function') {
    var _load = XZ.load;
    XZ.load = function () {
      var d = _load.apply(this, arguments);
      try { bootCustom(); } catch (e) {}
      return d;
    };
  }
  XZ.sound.upload = function (key, file) {
    if (KEYS.indexOf(key) < 0 || !file) return Promise.resolve(false);
    if (file.size > 512 * 1024) return Promise.resolve(false);
    return new Promise(function (resolve) {
      var r = new FileReader();
      r.onload = function () {
        var url = String(r.result || '');
        if (!XZ.idbSet) { resolve(false); return; }
        Promise.resolve(XZ.idbSet(idbKey(key), url)).then(function () {
          customUrl[key] = url;
          XZ.sound.setCfg(key, { custom: file.name || '上传的音频', use: 'custom' });
          resolve(true);
        }).catch(function () { resolve(false); });
      };
      r.onerror = function () { resolve(false); };
      r.readAsDataURL(file);
    });
  };
  XZ.sound.clearCustom = function (key) {
    delete customUrl[key];
    XZ.sound.setCfg(key, { custom: '', use: 'preset' });
    /* 没有 idbDelete：写空串把那格覆盖掉，读取时按「没有」处理 */
    if (XZ.idbSet) { try { Promise.resolve(XZ.idbSet(idbKey(key), '')).catch(function () {}); } catch (e) {} }
  };
  XZ.sound.hasCustomBytes = function (key) { return !!customUrl[key]; };

  /* ---------- 单次播放 ----------
     custom 优先，读不到就回内置；on 关着不响。ring 用 startRing 而非这个。 */
  var lastPlay = { key: '', at: 0 };
  XZ.sound.play = function (key) {
    if (XZ.sound.muted()) return false;
    var cfg = XZ.sound.cfg(key);
    if (!cfg || !cfg.on) return false;
    var url = customUrl[key];
    var useCustom = cfg.use === 'custom' && cfg.custom && url;
    if (useCustom) {
      try {
        var a = new Audio(url);
        a.volume = key === 'tap' ? (cfg.vol || 70) / 100 : 1;
        var p = a.play();
        if (p && p.catch) p.catch(function () { playSeq(cfg.preset); });
        lastPlay = { key: key, at: Date.now() };
        return true;
      } catch (e) { /* 落到内置 */ }
    }
    var ok = playSeq(cfg.preset, key === 'tap' ? (cfg.vol || 70) / 100 : 1);
    if (ok) lastPlay = { key: key, at: Date.now() };
    return ok;
  };

  /* ---------- 来电铃声：循环到接通/挂断 ---------- */
  var ringTimer = null, ringAudio = null;
  XZ.sound.ringStop = function () {
    if (ringTimer) { clearTimeout(ringTimer); ringTimer = null; }
    if (ringAudio) { try { ringAudio.pause(); } catch (e) {} ringAudio = null; }
  };
  XZ.sound.ringStart = function (video) {
    XZ.sound.ringStop();
    if (XZ.sound.muted()) return false;
    var key = video ? 'callRingVideo' : 'callRing';
    var cfg = XZ.sound.cfg(key);
    if (!cfg.on) return false;
    var url = customUrl[key];
    var useCustom = cfg.use === 'custom' && cfg.custom && url;
    if (useCustom) {
      try {
        var a = new Audio(url);
        a.loop = true; a.volume = 1;
        var p = a.play();
        if (p && p.catch) p.catch(function () {});
        ringAudio = a;
        return true;
      } catch (e) { /* 落到内置 */ }
    }
    var gap = Math.max(1200, Math.round(seqLen(cfg.preset) * 1000) + 500);
    var cycle = function () {
      playSeq(cfg.preset);
      ringTimer = setTimeout(cycle, gap);
    };
    cycle();
    return true;
  };

  /* ---------- 消息音触发（core.js XZ.push 调） ---------- */
  XZ.sound.onPush = function (from) {
    if (from === 'ta') XZ.sound.play('partnerMsg');
    else if (from === 'me') XZ.sound.play('myMsg');
    /* system 不响 */
  };

  /* ---------- 按钮触点音：全局委托 ----------
     只「读」事件，不 preventDefault / stopPropagation —— 全站长按与手势都挂在这些事件上。
     小按钮：按下 70ms 没滑走就响（跟手）；大块可点行：等 pointerup 判位移/按住时长。 */
  var TAP_SEL = 'button, a[href], [role="button"], summary, label, select,' +
    ' input[type="checkbox"], input[type="radio"], .drawer-item, .c-row';
  var TAP_SKIP = '[data-tap-silent], input[type="text"], input[type="number"], input[type="search"],' +
    ' textarea, [contenteditable], .ce-box, canvas';
  var TAP_BIG = '.drawer-item, .c-row';
  var MOVE_PX = 10, QUICK_MS = 70, HOLD_MS = 700, GAP_MS = 45;
  var tapLast = 0, down = { id: -1, x: 0, y: 0, t: 0, ok: false, big: false, fired: false, timer: 0 };

  function tapTarget(el) {
    if (!el || typeof el.closest !== 'function') return null;
    var t = el.closest(TAP_SEL);
    if (!t || t.closest(TAP_SKIP)) return null;
    return t;
  }
  function clearTimer() { if (down.timer) { clearTimeout(down.timer); down.timer = 0; } }
  function resetDown() { clearTimer(); down.ok = false; down.big = false; down.fired = false; down.id = -1; }
  function tapPlay() {
    var now = Date.now();
    if (now - tapLast < GAP_MS) return false;
    tapLast = now;
    return XZ.sound.play('tap');
  }
  if (window.PointerEvent) {
    document.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) { resetDown(); return; }
      var t = tapTarget(e.target);
      down.id = e.pointerId; down.x = e.clientX; down.y = e.clientY;
      down.t = Date.now(); down.ok = !!t; down.fired = false;
      down.big = !!(t && typeof t.matches === 'function' && t.matches(TAP_BIG));
      clearTimer();
      if (t && !down.big) {
        down.timer = setTimeout(function () {
          down.timer = 0;
          if (!down.ok || down.fired) return;
          down.fired = true;
          tapPlay();
        }, QUICK_MS);
      }
    }, true);
    document.addEventListener('pointermove', function (e) {
      if (!down.ok || e.pointerId !== down.id) return;
      if (Math.abs(e.clientX - down.x) > MOVE_PX || Math.abs(e.clientY - down.y) > MOVE_PX) {
        clearTimer(); down.ok = false;
      }
    }, true);
    document.addEventListener('pointerup', function (e) {
      if (e.pointerId !== down.id) { resetDown(); return; }
      var ok = down.ok, fired = down.fired;
      var moved = Math.abs(e.clientX - down.x) > MOVE_PX || Math.abs(e.clientY - down.y) > MOVE_PX;
      var held = (Date.now() - down.t) > HOLD_MS;
      resetDown();
      if (fired || !ok || moved || held) return;
      tapPlay();
    }, true);
    document.addEventListener('pointercancel', resetDown, true);
  } else {
    document.addEventListener('click', function (e) { if (tapTarget(e.target)) tapPlay(); }, true);
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
    if (tapTarget(e.target)) tapPlay();
  }, true);

  /* ---------- 只读探针（量具用，不造 AudioContext） ---------- */
  XZ.sound.probe = function () {
    var s = sounds();
    return {
      on: KEYS.map(function (k) { return k + ':' + (s[k].on ? '1' : '0'); }).join(','),
      cfg: JSON.parse(JSON.stringify(s || {})),
      muted: XZ.sound.muted(),
      customReady: KEYS.filter(function (k) { return !!customUrl[k]; }),
      ctx: actx ? String(actx.state || '') : 'none',
      last: lastPlay.key, ringOn: !!(ringTimer || ringAudio)
    };
  };

})();
