/* 作息与护眼（2026-12-03）
   ------------------------------------------------------------
   三块东西，共用一个「这台设备上」的账：
     ① 久用提醒：连续用 45 分钟，全屏强制休息 20 秒（可推迟一次、可按住跳过）；
     ② 护眼：夜里自动暖屏 + 压暗（固定视口层，不做 #app filter）；
     ③ 夜间限用：每晚掷一次，按概率收起占卜/抽字符/商城/外卖（可扩到发送/通话/问答），
        执行者从「开着监视的联系人」里挑，长按 3 秒可解除。
   配置在 settings.care（进存档、跟着导出）；计时在本机 localStorage['xz-care']
   （这台设备的账，不进存档、不跟着导出）。监视状态与名单在 core 的 watch*。 */
(function () {
  'use strict';
  var XZ = window.XZ;
  if (!XZ) return;

  var KEY = 'xz-care';
  var EYEKEY = 'xz-eye-boot';
  /* 量具环境：不自动掷夜间签、不自动挂暖屏。
     真机上 navigator.webdriver 为 false，功能照常；量具要测就直调 careNightTest /
     careSet({eyes:{mode:'on'}})。这样夜里跑回归不会被随机锁/染色干扰。 */
  var WEBDRIVER = false;
  try { WEBDRIVER = !!(navigator && navigator.webdriver); } catch (e) {}
  var SCOPE_LABEL = {
    divine: '占卜', glyph: '抽字符', shop: '商城', takeout: '外卖',
    send: '发消息', call: '通话', ask: '问答'
  };
  var REST_OPEN = null;      /* { el, layer, timer, ... } */
  var NIGHT_UI = null;
  /* 被拦动作的留痕去重：同一项 300ms 内只算一次（手抖/合成重复事件），
     不同项/隔开再点各留一条。说明层仍按 L._guardAt 的 1.2s 并。 */
  var GUARD_MSG = { scope: '', at: 0 };

  function num(v, lo, hi, d) {
    v = +v;
    if (!isFinite(v)) return d;
    return Math.max(lo, Math.min(hi, Math.round(v * 100) / 100));
  }
  function timeOk(s) { return /^([01]?\d|2[0-3]):[0-5]\d$/.test(String(s || '')); }
  function timeNorm(s, d) {
    if (!timeOk(s)) return d;
    var p = String(s).split(':');
    return ('0' + (+p[0])).slice(-2) + ':' + p[1];
  }
  function parseTime(s) {
    var p = timeNorm(s, '00:00').split(':');
    return (+p[0]) * 60 + (+p[1]);
  }
  function inWindow(from, to, at) {
    var d = at ? new Date(at) : new Date();
    var cur = d.getHours() * 60 + d.getMinutes();
    var a = parseTime(from), b = parseTime(to);
    if (a === b) return true;
    if (a < b) return cur >= a && cur < b;
    return cur >= a || cur < b;
  }
  function windowEnd(from, to, at) {
    var a = parseTime(from), b = parseTime(to);
    var d = at ? new Date(at) : new Date();
    var cur = d.getHours() * 60 + d.getMinutes();
    var end = new Date(d);
    end.setHours(Math.floor(b / 60), b % 60, 0, 0);
    if (b <= a) {
      if (cur >= a) end.setDate(end.getDate() + 1);
    }
    return end.getTime();
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function hhmm(ms) {
    var d = new Date(ms);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function norm(raw) {
    raw = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    var rest = (raw.rest && typeof raw.rest === 'object') ? raw.rest : {};
    var eyes = (raw.eyes && typeof raw.eyes === 'object') ? raw.eyes : {};
    var night = (raw.night && typeof raw.night === 'object') ? raw.night : {};
    var scopes = (night.scopes && typeof night.scopes === 'object') ? night.scopes : {};
    return {
      rest: {
        on: rest.on !== false,
        workMin: num(rest.workMin, 5, 240, 45),
        restSec: num(rest.restSec, 10, 180, 20),
        idleMin: num(rest.idleMin, 1, 60, 6),
        snooze: num(rest.snooze, 0, 3, 1),
        snoozeMin: num(rest.snoozeMin, 1, 30, 5),
        hard: rest.hard !== false
      },
      eyes: {
        /* 默认关：不自动暖屏。联系人按 forcePct 在时段里替你打开一次。 */
        mode: (eyes.mode === 'on' || eyes.mode === 'auto') ? eyes.mode : 'off',
        from: timeNorm(eyes.from, '20:00'),
        to: timeNorm(eyes.to, '07:00'),
        warm: num(eyes.warm, 0, 60, 25),
        dim: num(eyes.dim, 0, 30, 8),
        forcePct: num(eyes.forcePct, 0, 100, 25),
        motion: eyes.motion === true,
        read: eyes.read === true
      },
      night: {
        on: night.on !== false,
        pct: num(night.pct, 0, 100, 30),
        from: timeNorm(night.from, '23:00'),
        to: timeNorm(night.to, '07:00'),
        mode: night.mode === 'window' ? 'window' : 'minutes',
        lockMin: num(night.lockMin, 10, 480, 45),
        graceSec: num(night.graceSec, 0, 300, 60),
        override: night.override !== false,
        scopes: {
          divine: scopes.divine !== false,
          glyph: scopes.glyph !== false,
          shop: scopes.shop !== false,
          takeout: scopes.takeout !== false,
          send: scopes.send === true,
          call: scopes.call === true,
          ask: scopes.ask === true
        }
      }
    };
  }
  XZ.careCfg = function () {
    var s = (XZ.data && XZ.data.settings) || {};
    return norm(s.care);
  };
  function deepMerge(base, patch) {
    Object.keys(patch || {}).forEach(function (k) {
      var v = patch[k];
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        base[k] = (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) ? base[k] : {};
        deepMerge(base[k], v);
      } else if (v !== undefined) {
        base[k] = v;
      }
    });
    return base;
  }
  XZ.careSet = function (patch) {
    if (!XZ.data) return XZ.careCfg();
    XZ.data.settings = XZ.data.settings || {};
    var base = deepMerge(Object.assign({}, XZ.data.settings.care || {}), patch || {});
    XZ.data.settings.care = norm(base);
    /* 手动选「关」＝今晚不再让联系人替你开；选常开/自动＝收回强制状态。 */
    var ep = patch && patch.eyes;
    if (ep && ep.mode === 'off') {
      L.eyeForceUntil = 0;
      L.eyeForceBy = '';
      L.eyeForceOffKey = nightKey();
      saveLocal();
    } else if (ep && (ep.mode === 'on' || ep.mode === 'auto')) {
      L.eyeForceUntil = 0;
      L.eyeForceBy = '';
      L.eyeForceOffKey = '';
      saveLocal();
    }
    try { XZ.save(); } catch (e) {}
    try { XZ.careEyeApply(); } catch (e) {}
    try { XZ.careSyncChat(); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('xz:care')); } catch (e) {}
    return XZ.careCfg();
  };

  /* ---------- 本机账 ---------- */
  function loadLocal() {
    var o = {};
    try { o = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { o = {}; }
    if (typeof o !== 'object' || Array.isArray(o)) o = {};
    ['useMs', 'lastInputAt', 'lastTickAt', 'deferUntil', 'restUntil', 'restDeferFrom', 'snoozeN', 'skipped',
     'nightAt', 'nightUntil', 'eyeWarm', 'eyeDim', 'eyeForceUntil'].forEach(function (k) {
      if (typeof o[k] !== 'number' || !isFinite(o[k])) o[k] = 0;
    });
    ['nightKey', 'nightBy', 'overrideKey', 'saidKey', 'eyeForceBy', 'eyeForceKey', 'eyeForceOffKey'].forEach(function (k) {
      if (typeof o[k] !== 'string') o[k] = '';
    });
    if (!o.nightScopes || typeof o.nightScopes !== 'object' || Array.isArray(o.nightScopes)) o.nightScopes = null;
    return o;
  }
  var L = loadLocal();
  var eyeLast = '';
  function saveLocal() {
    try { localStorage.setItem(KEY, JSON.stringify(L)); } catch (e) {}
  }
  function saveEyeBoot(on, warm, dim) {
    try { localStorage.setItem(EYEKEY, JSON.stringify({ on: !!on, warm: warm, dim: dim, at: Date.now() })); } catch (e) {}
  }

  /* ---------- 护眼 ---------- */
  XZ.careEyeApply = function () {
    var e = XZ.careCfg().eyes;
    var forced = L.eyeForceUntil > Date.now() && L.eyeForceOffKey !== nightKey();
    var on = e.mode === 'on' || (e.mode === 'auto' && !WEBDRIVER && inWindow(e.from, e.to)) || forced;
    var key = (on ? '1' : '0') + '|' + e.warm + '|' + e.dim + '|' + (e.motion ? '1' : '0');
    /* 每 30 秒一拍都调这里：读数没变就一个样式都不写、localStorage 也不碰。 */
    if (key === eyeLast) return on;
    var root = document.documentElement;
    try {
      if (on) {
        root.setAttribute('data-eye', '1');
        root.style.setProperty('--eye-warm', (e.warm / 60 * 0.35).toFixed(3));
        root.style.setProperty('--eye-dim', (e.dim / 30 * 0.30).toFixed(3));
      } else {
        root.removeAttribute('data-eye');
      }
      root.setAttribute('data-care-motion', e.motion ? '0' : '1');
    } catch (err) {}
    saveEyeBoot(on, e.warm, e.dim);
    eyeLast = key;
    return on;
  };
  /* 页面里的「减少动效」：app.js 的 rmMotion 也认这一口。 */
  XZ.careMotionOff = function () { return XZ.careCfg().eyes.motion === true; };

  /* 联系人替你开护眼：默认关着，晚上按 forcePct 掷一次。
     开了就留到这一档时段结束；手动点「关」＝今晚不再开（eyeForceOffKey）。 */
  XZ.careEyeState = function () {
    var until = L.eyeForceUntil > Date.now() ? L.eyeForceUntil : 0;
    var active = !!until && L.eyeForceOffKey !== nightKey();
    return { active: active, until: active ? until : 0, by: active ? L.eyeForceBy : '' };
  };
  XZ.careEyeStatus = function () {
    var e = XZ.careCfg().eyes;
    var f = XZ.careEyeState();
    if (f.active) {
      return (byName(f.by) || '联系人') + ' 替你开着 · 还剩 ' +
        Math.max(1, Math.ceil((f.until - Date.now()) / 60000)) + ' 分钟';
    }
    if (e.mode === 'on') return '常开';
    if (e.mode === 'auto') return inWindow(e.from, e.to) ? '夜间自动 · 开着' : '自动 · 时段外';
    return '关着';
  };
  function eyeForceTick(now) {
    var e = XZ.careCfg().eyes;
    if (!(e.forcePct > 0)) return;
    if (e.mode !== 'off') return;
    if (WEBDRIVER) return;
    if (!inWindow(e.from, e.to, now)) return;
    var people = XZ.watchPeople ? XZ.watchPeople() : [];
    if (!people.length) return;
    var key = nightKey();
    if (L.eyeForceOffKey === key) return;
    if (L.eyeForceKey === key) return;
    L.eyeForceKey = key;
    if (Math.random() * 100 >= e.forcePct) { saveLocal(); return; }
    var end = windowEnd(e.from, e.to, now);
    if (end - now < 30 * 60000) { saveLocal(); return; }
    var by = pickEnforcer(people);
    L.eyeForceUntil = end;
    L.eyeForceBy = by;
    saveLocal();
    XZ.careEyeApply();
    var nm = byName(by) || '联系人';
    try {
      XZ.push('system', nm + '把护眼打开了 · 屏幕会暖一点，夜里别离太近', { careEye: 1, by: by }, by);
      XZ.touch();
    } catch (e2) {}
    try { document.dispatchEvent(new CustomEvent('xz:care')); } catch (e2) {}
  }
  XZ.careEyeForceTest = function () {
    var people = XZ.watchPeople ? XZ.watchPeople() : [];
    if (!people.length) return false;
    L.eyeForceKey = nightKey();
    L.eyeForceOffKey = '';
    L.eyeForceUntil = Date.now() + 3600000;
    L.eyeForceBy = pickEnforcer(people);
    saveLocal();
    XZ.careEyeApply();
    var nm = byName(L.eyeForceBy) || '联系人';
    try {
      XZ.push('system', nm + '把护眼打开了 · 屏幕会暖一点，夜里别离太近', { careEye: 1, by: L.eyeForceBy }, L.eyeForceBy);
      XZ.touch();
    } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('xz:care')); } catch (e) {}
    return true;
  };

  /* ---------- 夜间限用 ---------- */
  function nightKey() {
    try { if (XZ.nightNightKey) return XZ.nightNightKey(); } catch (e) {}
    var d = new Date();
    if (d.getHours() < 7) d = new Date(d.getTime() - 86400000);
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function pickEnforcer(people) {
    if (!people || !people.length) return '';
    var cur = XZ.contactId ? XZ.contactId() : '';
    for (var i = 0; i < people.length; i++) if (people[i].cid === cur) return cur;
    people.sort(function (a, b) { return (b.lastAt || 0) - (a.lastAt || 0); });
    return people[0].cid;
  }
  function scopesList(n, onlyOn) {
    var out = [];
    Object.keys(SCOPE_LABEL).forEach(function (k) {
      if (onlyOn === false) return;
      if (n.scopes[k]) out.push(SCOPE_LABEL[k]);
    });
    return out;
  }
  XZ.careNightState = function () {
    var active = L.nightUntil > Date.now();
    return {
      active: active,
      until: active ? L.nightUntil : 0,
      by: active ? L.nightBy : '',
      scopes: active ? (L.nightScopes || null) : null,
      key: L.nightKey || '',
      override: !!(L.overrideKey && L.overrideKey === L.nightKey)
    };
  };
  XZ.careBlocked = function (scope) {
    var c = XZ.careCfg();
    var n = c.night;
    if (!n.on || !scope) return null;
    if (!(L.nightUntil > Date.now())) return null;
    if (!n.scopes[scope]) return null;
    if (L.overrideKey && L.overrideKey === L.nightKey) return null;
    if (!(XZ.watchPeople && XZ.watchPeople().length)) return null;
    return { until: L.nightUntil, by: L.nightBy || '', scope: scope };
  };
  function byName(cid) {
    var c = cid && XZ.contact ? XZ.contact(cid) : null;
    return (c && c.name) || '';
  }
  function careLockBody(b) {
    var left = Math.max(1, Math.ceil((b.until - Date.now()) / 60000));
    var n = XZ.careCfg().night;
    var who = byName(b.by);
    var scopes = n.scopes;
    var names = Object.keys(scopes).filter(function (k) { return scopes[k]; }).map(function (k) { return SCOPE_LABEL[k]; });
    return '<div class="care-lock">' +
      '<p class="care-lock-who">' + XZ.esc(who || '夜里') + '把灯关了</p>' +
      '<p class="care-lock-scope">' + (names.length ? '收起了：' + XZ.esc(names.join('、')) : '今晚先不开放') + '</p>' +
      '<p class="care-lock-left">还剩 ' + left + ' 分钟</p>' +
      '<button class="pbtn ghost wide" type="button" id="careLockOk">知道了</button>' +
      (n.override ? '<button class="pbtn wide care-hold" type="button" id="careLockOverride">我还不困（按住 3 秒）</button>' : '') +
      '<p class="hint">在「监视」页把这一位收回，也能立刻解除。</p>' +
      '</div>';
  }
  function bindHold(btn, ms, fn) {
    if (!btn) return;
    var t = null;
    function start(e) {
      if (e && e.cancelable) e.preventDefault();
      clearTimeout(t);
      t = setTimeout(function () { t = null; fn(); }, ms);
    }
    function end() { clearTimeout(t); t = null; }
    btn.addEventListener('pointerdown', start);
    btn.addEventListener('pointerup', end);
    btn.addEventListener('pointercancel', end);
    btn.addEventListener('pointerleave', end);
    btn.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') start(e); });
    btn.addEventListener('keyup', end);
  }
  XZ.careNightOverride = function () {
    L.overrideKey = L.nightKey || nightKey();
    L.nightUntil = 0;
    L.nightAt = 0;
    L.nightBy = '';
    L.nightScopes = null;
    saveLocal();
    try { XZ.closeSheet(); } catch (e) {}
    try { XZ.careSyncChat(); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('xz:care')); } catch (e) {}
    if (XZ.toast) XZ.toast('好 · 今晚不锁了。');
    return true;
  };
  function openNightNotice() {
    var b = XZ.careBlocked('__notice');
    var n = XZ.careCfg().night;
    if (!(L.nightUntil > Date.now())) return;
    var body = careLockBody({ until: L.nightUntil, by: L.nightBy });
    try {
      XZ.sheet('今 晚 先 到 这 儿', body, function (bd) {
        var ok = bd.querySelector('#careLockOk');
        if (ok) ok.addEventListener('click', function () { XZ.closeSheet(); });
        bindHold(bd.querySelector('#careLockOverride'), 3000, function () { XZ.careNightOverride(); });
      });
    } catch (e) {}
  }
  function showCareLock(b) {
    var now = Date.now();
    /* 每次点被禁用的功能，都在执行者那一本聊天里留一条（2026-12-04 用户口径）。
       同一项 300ms 内的重复事件并成一条，避免手抖刷屏；换一项/隔开再点各留一条。 */
    if (b.by && !(GUARD_MSG.scope === b.scope && now - GUARD_MSG.at < 300)) {
      GUARD_MSG = { scope: b.scope, at: now };
      try {
        var leftMin = Math.max(1, Math.ceil((b.until - Date.now()) / 60000));
        XZ.push('system', '你点了「' + (SCOPE_LABEL[b.scope] || '这一项') + '」，今晚收着 · 还剩 ' + leftMin + ' 分钟',
          { careNightGuard: 1, by: b.by, scope: b.scope }, b.by);
        XZ.touch();
      } catch (e2) {}
    }
    if (L._guardAt && now - L._guardAt < 1200) return;
    L._guardAt = now;
    var n = XZ.careCfg().night;
    try {
      XZ.sheet('今 晚 先 到 这 儿', careLockBody(b), function (bd) {
        var ok = bd.querySelector('#careLockOk');
        if (ok) ok.addEventListener('click', function () { XZ.closeSheet(); });
        bindHold(bd.querySelector('#careLockOverride'), 3000, function () { XZ.careNightOverride(); });
      });
    } catch (e) {}
    return false;
  }
  XZ.careGuard = function (scope) {
    var b = XZ.careBlocked(scope);
    if (!b) return true;
    showCareLock(b);
    return false;
  };
  function releaseNight(reason) {
    if (!(L.nightUntil > 0)) return;
    var expired = Date.now() >= L.nightUntil;
    L.nightUntil = 0;
    L.nightAt = 0;
    L.nightBy = '';
    L.nightScopes = null;
    saveLocal();
    try { if (document.querySelector('.care-lock')) XZ.closeSheet(); } catch (e) {}
    try { XZ.careSyncChat(); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('xz:care')); } catch (e) {}
    if (expired && reason === 'expire' && XZ.toast) XZ.toast('灯亮了 · 可以了。');
  }

  /* 其他页的锁定提示：可逛/可看，但今晚不能做那个动作。
     聊天页的「发送」有自己的锁定条，这里只覆盖占卜/抽字符/商城/外卖。 */
  function careSyncBanner() {
    var map = { divine: 'divine', glyph: 'glyph', shop: 'shop', takeout: 'takeout' };
    var scope = map[XZ.view || ''];
    var b = scope ? XZ.careBlocked(scope) : null;
    var old = document.getElementById('xzCareBanner');
    if (!scope || !b) {
      if (old && old.parentNode) old.parentNode.removeChild(old);
      return;
    }
    var host = document.querySelector('#stage .view .vbody') || document.querySelector('#stage .vbody');
    if (!host) {
      if (old && old.parentNode) old.parentNode.removeChild(old);
      return;
    }
    var left = Math.max(1, Math.ceil((b.until - Date.now()) / 60000));
    var what = scope === 'divine' ? '可以看牌面，今晚不能抽'
      : scope === 'glyph' ? '可以看图鉴，今晚不能抽'
      : scope === 'shop' ? '可以逛，今晚不能下单'
      : '可以逛菜单，今晚不能下单';
    /* 同一页上只改字，不拆了再插——每 30 秒重插一次会把滚动位置顶一下。 */
    if (old && old.parentNode === host) {
      var sp = old.querySelector('.care-banner-tx span');
      if (sp) sp.textContent = '还剩 ' + left + ' 分钟 · ' + what;
      return;
    }
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var el = document.createElement('div');
    el.id = 'xzCareBanner';
    el.className = 'care-banner';
    el.innerHTML = '<div class="care-banner-tx"><b>今晚收起了这个入口</b><span>还剩 ' + left + ' 分钟 · ' + what + '</span></div>' +
      '<button type="button" class="care-banner-over">我还不困（按住 3 秒）</button>';
    host.insertBefore(el, host.firstChild);
    bindHold(el.querySelector('.care-banner-over'), 3000, function () { XZ.careNightOverride(); });
  }
  XZ.careSyncBanner = careSyncBanner;

  /* 聊天底栏的锁定条：只锁「发送」；别的范围按动作给说明层 + 页顶横幅。 */
  XZ.careSyncChat = function () {
    try { careSyncBanner(); } catch (e) {}
    var blocked = !!XZ.careBlocked('send');
    try { document.documentElement.setAttribute('data-care-send', blocked ? '1' : '0'); } catch (e) {}
    if (blocked) {
      try {
        var inp = document.querySelector('#cxInput');
        /* Android 上可见的是 contenteditable 那只框（js/input-ce.js），
           焦点不在幽灵 textarea 上——两枚都认。 */
        var vis = (XZ.ceBoxOf && XZ.ceBoxOf(inp)) || inp;
        if (inp && (document.activeElement === inp || document.activeElement === vis)) inp.blur();
      } catch (e) {}
    }
    var old = document.getElementById('xzCareLock');
    if (!blocked) { if (old && old.parentNode) old.parentNode.removeChild(old); return; }
    if (XZ.view !== 'chuanxun') { if (old && old.parentNode) old.parentNode.removeChild(old); return; }
    if (old) {
      var tx = old.querySelector('.cx-care-left');
      if (tx) tx.textContent = '还剩 ' + Math.max(1, Math.ceil((L.nightUntil - Date.now()) / 60000)) + ' 分钟';
      return;
    }
    var bar = document.createElement('div');
    bar.id = 'xzCareLock';
    bar.className = 'cx-care-lock';
    bar.innerHTML = '<div class="cx-care-tx"><b>' + XZ.esc(byName(L.nightBy) || '夜里') + ' 说今晚先到这儿</b>' +
      '<span class="cx-care-left">还剩 ' + Math.max(1, Math.ceil((L.nightUntil - Date.now()) / 60000)) + ' 分钟</span></div>' +
      '<button class="cx-care-over" type="button">我还不困（按住 3 秒）</button>';
    var host = document.querySelector('.cx') || document.querySelector('#stage') || document.body;
    host.appendChild(bar);
    bindHold(bar.querySelector('.cx-care-over'), 3000, function () { XZ.careNightOverride(); });
  };

  /* ---------- 久用提醒 ---------- */
  function restNames() {
    var people = (XZ.watchPeople ? XZ.watchPeople() : []).map(function (p) { return p.name || ''; }).filter(Boolean);
    if (!people.length) return '';
    if (people.length <= 3) return people.join('、') + ' 让你歇一会儿';
    return people.slice(0, 3).join('、') + ' 等 ' + people.length + ' 人让你歇一会儿';
  }
  function restClose() {
    if (!REST_OPEN) return;
    try { XZ.dropLayer(REST_OPEN.close); } catch (e) {}
    if (REST_OPEN.timer) clearInterval(REST_OPEN.timer);
    if (REST_OPEN.el && REST_OPEN.el.parentNode) REST_OPEN.el.parentNode.removeChild(REST_OPEN.el);
    REST_OPEN = null;
  }
  function restDone(reason) {
    var r = XZ.careCfg().rest;
    var now = Date.now();
    if (reason === 'snooze') {
      L.restUntil = 0;
      L.deferUntil = now + r.snoozeMin * 60000;
      L.snoozeN = (L.snoozeN || 0) + 1;
      L.useMs = r.workMin * 60000;
    } else if (reason === 'skip') {
      L.restUntil = 0;
      L.deferUntil = 0;
      L.useMs = 0;
      L.snoozeN = 0;
      L.skipped = (L.skipped || 0) + 1;
    } else {
      L.restUntil = 0;
      L.deferUntil = 0;
      L.useMs = 0;
      L.snoozeN = 0;
    }
    L.lastTickAt = now;
    L.restDeferFrom = 0;
    saveLocal();
    restClose();
    try { document.dispatchEvent(new CustomEvent('xz:care')); } catch (e) {}
    if (XZ.toast) XZ.toast(reason === 'snooze' ? ('好 · 再等 ' + r.snoozeMin + ' 分钟。')
      : reason === 'skip' ? '跳过了 · 下一次再提醒。' : '歇好了。');
  }
  function openRestGate() {
    if (REST_OPEN) return;
    var r = XZ.careCfg().rest;
    var now = Date.now();
    if (!(L.restUntil > now)) L.restUntil = now + r.restSec * 1000;
    L.useMs = 0;
    L.restDeferFrom = 0;
    L.deferUntil = 0;
    saveLocal();
    var who = restNames();
    var el = document.createElement('div');
    el.className = 'care-rest';
    el.innerHTML = '<div class="care-rest-card" role="dialog" aria-modal="true" aria-labelledby="careRestTt" tabindex="-1">' +
      '<div class="care-rest-ring" id="careRestRing"><b id="careRestN">' + Math.ceil((L.restUntil - now) / 1000) + '</b><span>秒</span></div>' +
      '<h2 id="careRestTt">' + XZ.esc(who || '眼睛该歇了') + '</h2>' +
      '<p class="care-rest-sub">望向 6 米外，眨眨眼。</p>' +
      '<div class="care-rest-tips"><span>远眺</span><span>眨眼</span><span>喝口水</span></div>' +
      '<button class="pbtn wide care-rest-go" type="button" id="careRestGo" disabled>还有 ' + Math.ceil((L.restUntil - now) / 1000) + ' 秒</button>' +
      (r.snooze > 0 && (L.snoozeN || 0) < r.snooze ? '<button class="pbtn ghost wide" type="button" id="careRestSnooze">再等 ' + r.snoozeMin + ' 分钟</button>' : '') +
      '<p class="care-rest-skip" id="careRestSkip">按住数字 2.5 秒跳过</p>' +
      '</div>';
    document.body.appendChild(el);
    try { el.querySelector('.care-rest-card').focus({ preventScroll: true }); } catch (e) {}
    /* hard=true 时 Esc / 返回键不关；hard=false 才允许层栈关闭。 */
    var close = function () {
      if (!XZ.careCfg().rest.hard) restDone('done');
    };
    XZ.pushLayer(close, el.querySelector('.care-rest-card'));
    REST_OPEN = { el: el, close: close, timer: null };
    var go = el.querySelector('#careRestGo');
    var nEl = el.querySelector('#careRestN');
    var leftEl = el.querySelector('.care-rest-left');
    function tickGate() {
      if (!REST_OPEN) return;
      var left = Math.max(0, Math.ceil((L.restUntil - Date.now()) / 1000));
      if (nEl) nEl.textContent = left;
      if (left <= 0) {
        go.disabled = false;
        go.textContent = '好了，继续';
        if (leftEl) leftEl.textContent = '';
      } else {
        go.disabled = true;
        go.textContent = '还有 ' + left + ' 秒';
      }
    }
    tickGate();
    REST_OPEN.timer = setInterval(tickGate, 250);
    go.addEventListener('click', function () {
      if (Date.now() < L.restUntil) return;
      restDone('done');
    });
    var snooze = el.querySelector('#careRestSnooze');
    if (snooze) snooze.addEventListener('click', function () {
      if ((L.snoozeN || 0) >= r.snooze) { if (XZ.toast) XZ.toast('这一次不能再推迟了。'); return; }
      restDone('snooze');
    });
    var skipEl = el.querySelector('#careRestSkip');
    var holdT = null;
    function holdStart(e) {
      if (e && e.cancelable) e.preventDefault();
      clearTimeout(holdT);
      holdT = setTimeout(function () { holdT = null; restDone('skip'); }, 2500);
    }
    function holdEnd() { clearTimeout(holdT); holdT = null; }
    [el.querySelector('#careRestRing'), el.querySelector('#careRestN')].forEach(function (n) {
      if (!n) return;
      n.addEventListener('pointerdown', holdStart);
      n.addEventListener('pointerup', holdEnd);
      n.addEventListener('pointercancel', holdEnd);
      n.addEventListener('pointerleave', holdEnd);
    });
    if (skipEl) skipEl.addEventListener('click', function () { if (XZ.toast) XZ.toast('按住数字 2.5 秒可以跳过。'); });
    /* 不强制档（hard=false）：给一个正常关闭口 */
    if (!r.hard) {
      var x = document.createElement('button');
      x.className = 'care-rest-x';
      x.type = 'button';
      x.setAttribute('aria-label', '关闭');
      x.textContent = '×';
      x.addEventListener('click', function () { restDone('done'); });
      el.querySelector('.care-rest-card').appendChild(x);
    }
    try { document.dispatchEvent(new CustomEvent('xz:care')); } catch (e) {}
  }
  XZ.careRestTest = function () {
    L.useMs = XZ.careCfg().rest.workMin * 60000;
    L.deferUntil = 0;
    L.restUntil = 0;
    L.lastTickAt = Date.now();
    openRestGate();
    return true;
  };
  function restStatus() {
    var r = XZ.careCfg().rest;
    if (!r.on) return '关着';
    if (L.restUntil > Date.now()) return '正在休息 · 还剩 ' + Math.ceil((L.restUntil - Date.now()) / 1000) + ' 秒';
    var use = Math.max(0, (L.useMs || 0) / 60000);
    var left = Math.max(0, r.workMin - use);
    if (L.deferUntil > Date.now()) return '已连续 ' + Math.floor(use) + ' 分钟 · 推迟到 ' + hhmm(L.deferUntil);
    return '已连续 ' + Math.floor(use) + ' 分钟 · ' + Math.ceil(left) + ' 分钟后提醒';
  }

  function nightStatus() {
    var c = XZ.careCfg();
    var n = c.night;
    var s = XZ.careNightState();
    if (!n.on) return '关着';
    if (!(XZ.watchPeople && XZ.watchPeople().length)) return '没有联系人开着监视';
    if (s.active) return hhmm(s.until) + ' 前收着 · ' + (byName(s.by) || '夜里');
    if (!inWindow(n.from, n.to)) return n.from + '–' + n.to + ' 之间掷一次';
    if (L.nightAt > Date.now()) return hhmm(L.nightAt) + ' 起锁 · ' + (byName(L.nightBy) || '夜里');
    if (L.overrideKey && L.overrideKey === L.nightKey) return '今晚已解除';
    if (L.nightKey === nightKey()) return '今晚没被选中';
    return '等第一拍掷签';
  }
  XZ.careRestStatus = restStatus;
  XZ.careNightStatus = nightStatus;
  XZ.careNightTest = function () {
    var n = XZ.careCfg().night;
    var people = XZ.watchPeople ? XZ.watchPeople() : [];
    if (!people.length) { if (XZ.toast) XZ.toast('没有联系人开着监视，夜间限用不生效。'); return false; }
    L.nightKey = nightKey();
    L.nightAt = Date.now();
    L.nightUntil = 0;
    L.overrideKey = '';
    L.nightBy = pickEnforcer(people);
    L.nightScopes = Object.assign({}, n.scopes);
    saveLocal();
    applyNightLock(true);
    return true;
  };

  function applyNightLock(force) {
    var c = XZ.careCfg();
    var n = c.night;
    if (!n.on) return;
    var people = XZ.watchPeople ? XZ.watchPeople() : [];
    if (!people.length) return;
    if (!L.nightBy || !people.some(function (p) { return p.cid === L.nightBy; })) {
      L.nightBy = pickEnforcer(people);
    }
    var now = Date.now();
    var end = windowEnd(n.from, n.to, now);
    var until = now + n.lockMin * 60000;
    if (n.mode === 'window') until = end;
    until = Math.min(until, end);
    /* 手动「今晚试一次」不受窗口与 5 分钟余量限制，方便预览/量具。 */
    if (force) until = now + Math.min(n.lockMin, 480) * 60000;
    if (!force && until <= now + 5 * 60000) { L.nightAt = 0; saveLocal(); return; }
    L.nightAt = 0;
    L.nightUntil = until;
    L.nightScopes = Object.assign({}, n.scopes);
    saveLocal();
    /* 在「执行者」那一本聊天里留一条系统消息（2026-12-04）：
       菜单层与横幅都浮在页面上，翻聊天时看不到「今晚为什么做得少了」。
       只落一条（applyNightLock 每次锁只走一遍），不跟每次点被拦的动作刷。 */
    if (L.nightBy) {
      try {
        var labels = [];
        Object.keys(L.nightScopes || {}).forEach(function (k) {
          if (L.nightScopes[k] && SCOPE_LABEL[k]) labels.push(SCOPE_LABEL[k]);
        });
        var leftMin = Math.max(1, Math.ceil((L.nightUntil - Date.now()) / 60000));
        var who = byName(L.nightBy) || '夜里';
        XZ.push('system', who + '把灯关了 · 今晚先到这儿' +
          (labels.length ? '（' + labels.join('、') + '）' : '') +
          '，还剩 ' + leftMin + ' 分钟', { careNight: 1, by: L.nightBy }, L.nightBy);
        XZ.touch();
      } catch (e2) {}
    }
    try { XZ.careSyncChat(); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('xz:care')); } catch (e) {}
    if (XZ.toast) XZ.toast((byName(L.nightBy) || '夜里') + '把灯关了。');
    var calling = false;
    try { calling = !!(XZ.callState && XZ.callState()); } catch (e) {}
    if (!calling) openNightNotice();
  }

  /* 到点该弹了，但正在通话/输入/别的弹层上：最多让 90 秒。
     通话不让位会被骂「打电话时弹休息」；输入中弹会把正在打的字打断。
     通话不给 90 秒上限——等挂断，挂断后下一拍再看。 */
  function restBlockReason(now) {
    var calling = false;
    try { calling = !!(XZ.callState && XZ.callState()); } catch (e) {}
    if (calling) return 'call';
    var layer = null;
    try { layer = XZ.topLayer && XZ.topLayer(); } catch (e) {}
    if (layer) return 'layer';
    var ae = document && document.activeElement;
    if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable) &&
        now - (L.lastInputAt || 0) < 3000) return 'typing';
    return '';
  }

  /* ---------- 每拍 ---------- */
  XZ.careTick = function () {
    if (!XZ.data) return;
    var c = XZ.careCfg();
    var now = Date.now();
    /* 护眼：时段跨越时自动开/关；联系人按概率替你打开 */
    try { XZ.careEyeApply(); } catch (e) {}
    try { eyeForceTick(now); } catch (e) {}
    /* 休息计时 */
    var r = c.rest;
    if (!r.on) {
      if (REST_OPEN) restDone('done');
      L.useMs = 0;
      L.restUntil = 0;
      L.deferUntil = 0;
      L.restDeferFrom = 0;
    } else if (L.restUntil > now) {
      if (!REST_OPEN) openRestGate();
    } else if (!REST_OPEN) {
      if (document.hidden) {
        L.lastTickAt = now;
        L.useMs = 0;
      } else {
        var gap = now - (L.lastTickAt || now);
        L.lastTickAt = now;
        if (gap < 0 || gap > 120000 || now - (L.lastInputAt || now) > r.idleMin * 60000) {
          L.useMs = 0;
        } else {
          L.useMs = (L.useMs || 0) + gap;
        }
        if (L.deferUntil > now) {
          /* 推迟中，不弹 */
        } else if (L.useMs >= r.workMin * 60000) {
          var why = restBlockReason(now);
          if (why === 'call') {
            L.restDeferFrom = now;
            L.deferUntil = now + 60000;
            saveLocal();
          } else if (why) {
            if (!(L.restDeferFrom > 0)) L.restDeferFrom = now;
            if (now - L.restDeferFrom < 90000) {
              L.deferUntil = now + 30000;
              saveLocal();
            } else {
              L.restDeferFrom = 0;
              L.deferUntil = 0;
              openRestGate();
            }
          } else {
            L.restDeferFrom = 0;
            L.deferUntil = 0;
            openRestGate();
          }
        }
      }
    }
    /* 夜间限用 */
    var n = c.night;
    var people = XZ.watchPeople ? XZ.watchPeople() : [];
    /* 执行者被收回/删了：锁立刻收，不等到「一个人都不剩」。 */
    if (L.nightBy && people.length && !people.some(function (p) { return p.cid === L.nightBy; })) {
      if (L.nightUntil > 0) releaseNight('by-off');
      else if (L.nightAt > 0) {
        L.nightAt = 0;
        L.nightBy = '';
        L.nightScopes = null;
        saveLocal();
        try { document.dispatchEvent(new CustomEvent('xz:care')); } catch (e) {}
      }
    }
    if (!n.on || !people.length) {
      if (L.nightUntil > 0) releaseNight('off');
      if (L.nightAt > 0) {
        L.nightAt = 0;
        L.nightBy = '';
        L.nightScopes = null;
        saveLocal();
      }
    } else if (!inWindow(n.from, n.to)) {
      if (L.nightUntil > 0) releaseNight('window');
      if (L.nightAt > 0) {
        L.nightAt = 0;
        L.nightBy = '';
        L.nightScopes = null;
        saveLocal();
      }
    } else {
      var key = nightKey();
      if (L.nightKey !== key) {
        L.nightKey = key;
        L.nightAt = 0;
        L.nightUntil = 0;
        L.nightBy = '';
        L.nightScopes = null;
        L.overrideKey = '';
        L.saidKey = '';
        if (Math.random() * 100 < n.pct && !WEBDRIVER) {
          L.nightBy = pickEnforcer(people);
          L.nightScopes = Object.assign({}, n.scopes);
          L.nightAt = now + n.graceSec * 1000;
        }
        saveLocal();
        try { document.dispatchEvent(new CustomEvent('xz:care')); } catch (e) {}
      }
      if (L.nightUntil > 0 && now >= L.nightUntil) releaseNight('expire');
      if (!(L.nightUntil > 0) && L.nightAt > 0 && now >= L.nightAt) applyNightLock(false);
    }
    try { XZ.careSyncChat(); } catch (e) {}
  };

  XZ.careBoot = function () {
    XZ.careEyeApply();
    var now = Date.now();
    if (!L.lastTickAt) L.lastTickAt = now;
    if (!L.lastInputAt) L.lastInputAt = now;
    ['pointerdown', 'touchstart', 'mousedown', 'keydown', 'scroll'].forEach(function (ev) {
      document.addEventListener(ev, function () { L.lastInputAt = Date.now(); }, { passive: true, capture: true });
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        L.lastTickAt = Date.now();
        L.useMs = 0;
        saveLocal();
      } else {
        L.lastTickAt = Date.now();
        try { XZ.careTick(); } catch (e) {}
      }
    });
    window.addEventListener('pagehide', function () { L.lastTickAt = Date.now(); saveLocal(); });
    ['pageshow', 'storage'].forEach(function (ev) {
      window.addEventListener(ev, function () {
        if (ev === 'storage') L = loadLocal();
        try { XZ.careTick(); } catch (e) {}
      });
    });
    document.addEventListener('xz:care', function () {
      try { XZ.careSyncChat(); } catch (e) {}
    });
    XZ.careSyncChat();
    try { XZ.careTick(); } catch (e) {}
  };
})();
