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
  /* 健康提醒（2026-12-20）：监视里的联系人到点提醒起来活动、喝水、吃饭。
     2026-12-24 再添护眼 / 伸展肩颈 / 深呼吸三类（用户：「需要更多类型关心文案并添加进入
     字卡的系统预设字卡和自行添加字卡」）；除吃饭按饭点时段外，其余五类都是
     「检查间隔 + 每次概率 + 冷却 + 每日上限」四格自由调，到点掷签、中了才弹。
     文案从字卡库「小玩意」各册抽（系统预设 + 我的添加），库空时不提醒（也不退回兜底句）。 */
  var REMIND_GAP_KINDS = ['move', 'water', 'eyes', 'stretch', 'breath'];
  var REMIND_SLOTS = ['breakfast', 'lunch', 'dinner'];
  var REMIND_SLOT_NAME = { breakfast: '早饭', lunch: '午饭', dinner: '晚饭' };
  var REMIND_ICON = { move: '🚶', water: '💧', meal: '🍚', eyes: '👀', stretch: '🧘', breath: '🌬️' };
  function remindLastKey(kind) { return 'lastFire' + kind.charAt(0).toUpperCase() + kind.slice(1); }
  /* 夜间规则（2026-12-20）：夜里不再按钟点一刀切——
     23:00~01:00 降档（只有最近碰过手机＝还醒着才可能提醒，用夜间文案、低概率、长冷却、少次数）；
     01:00~06:00 深夜硬静默；06:00~23:00 照日间规则。
     三个时刻、夜间概率/冷却/上限、多久没碰手机算睡了都在 settings.care.remind.night。 */
  var REST_OPEN = null;      /* { el, layer, timer, ... } */
  var REMIND_UI = null;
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
  function minHHMM(m) {
    m = Math.max(0, Math.min(24 * 60 - 1, Math.round(m)));
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }
  /* 老档只有单个饭点时刻：搬成「前后各 90 分钟」的随机时段（08:00 → 06:30~09:30，同 mochi 早饭窗）。 */
  function remindWinFromOld(t, defFrom, defTo) {
    if (!timeOk(t)) return [defFrom, defTo];
    var c = parseTime(t);
    return [minHHMM(c - 90), minHHMM(c + 90)];
  }

  function norm(raw) {
    raw = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    var rest = (raw.rest && typeof raw.rest === 'object') ? raw.rest : {};
    var eyes = (raw.eyes && typeof raw.eyes === 'object') ? raw.eyes : {};
    var night = (raw.night && typeof raw.night === 'object') ? raw.night : {};
    var scopes = (night.scopes && typeof night.scopes === 'object') ? night.scopes : {};
    var rem = (raw.remind && typeof raw.remind === 'object' && !Array.isArray(raw.remind)) ? raw.remind : {};
    var rmv = (rem.move && typeof rem.move === 'object') ? rem.move : {};
    var rwt = (rem.water && typeof rem.water === 'object') ? rem.water : {};
    var rme = (rem.eyes && typeof rem.eyes === 'object') ? rem.eyes : {};
    var rst = (rem.stretch && typeof rem.stretch === 'object') ? rem.stretch : {};
    var rbr = (rem.breath && typeof rem.breath === 'object') ? rem.breath : {};
    var rml = (rem.meal && typeof rem.meal === 'object') ? rem.meal : {};
    var rmn = (rem.night && typeof rem.night === 'object' && !Array.isArray(rem.night)) ? rem.night : {};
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
      },
      remind: {
        ver: 4,
        on: rem.on !== false,
        /* 活动 / 喝水 / 护眼 / 伸展 / 深呼吸（概率触发）：每 gapMin 分钟掷一次签，
           概率 pct 掷中才提醒；两次至少隔 coolMin 分钟、一天最多 dailyMax 次（0＝不限）。
           2026-12-24 用户：「联系人提醒吃饭喝水不该一直有弹窗，要概率触发，并且可以
           自由修改频率概率」——出厂从 25% 高频下调到「偶尔才弹」：活动 30/15/60/6，
           喝水 / 护眼 / 伸展 / 深呼吸 都 30/12/60/5。
           老档里还停在上一版出厂值的在 careBoot 一次性迁到这一版，自己改过的不碰。 */
        move: {
          on: rmv.on !== false,
          gapMin: num(rmv.gapMin, 1, 360, 30),
          pct: num(rmv.pct, 0, 100, 15),
          coolMin: num(rmv.coolMin, 0, 240, 60),
          dailyMax: num(rmv.dailyMax, 0, 99, 6)
        },
        water: {
          on: rwt.on !== false,
          gapMin: num(rwt.gapMin, 1, 360, 30),
          pct: num(rwt.pct, 0, 100, 12),
          coolMin: num(rwt.coolMin, 0, 240, 60),
          dailyMax: num(rwt.dailyMax, 0, 99, 5)
        },
        eyes: {
          on: rme.on !== false,
          gapMin: num(rme.gapMin, 1, 360, 30),
          pct: num(rme.pct, 0, 100, 12),
          coolMin: num(rme.coolMin, 0, 240, 60),
          dailyMax: num(rme.dailyMax, 0, 99, 5)
        },
        stretch: {
          on: rst.on !== false,
          gapMin: num(rst.gapMin, 1, 360, 30),
          pct: num(rst.pct, 0, 100, 12),
          coolMin: num(rst.coolMin, 0, 240, 60),
          dailyMax: num(rst.dailyMax, 0, 99, 5)
        },
        breath: {
          on: rbr.on !== false,
          gapMin: num(rbr.gapMin, 1, 360, 30),
          pct: num(rbr.pct, 0, 100, 12),
          coolMin: num(rbr.coolMin, 0, 240, 60),
          dailyMax: num(rbr.dailyMax, 0, 99, 5)
        },
        /* 吃饭（照 mochi 饭点提醒）：每顿是一个可调时段（默认早 06:30~09:30、
           午 11:00~13:30、晚 17:00~19:30），时段内每 gapMin 分钟按 pct 掷一次签，
           掷中才提醒；每顿每天最多一次，没掷中就在时段里继续等。 */
        meal: (function () {
          var b = Array.isArray(remindWinFromOld(rml.breakfast, '06:30', '09:30')) ? remindWinFromOld(rml.breakfast, '06:30', '09:30') : ['06:30', '09:30'];
          var l = Array.isArray(remindWinFromOld(rml.lunch, '11:00', '13:30')) ? remindWinFromOld(rml.lunch, '11:00', '13:30') : ['11:00', '13:30'];
          var dn = Array.isArray(remindWinFromOld(rml.dinner, '17:00', '19:30')) ? remindWinFromOld(rml.dinner, '17:00', '19:30') : ['17:00', '19:30'];
          /* 菜单（2026-12-24 用户「联系人提醒吃饭的时候直接就问你要不要吃…
             功能里可以设置菜单，用户文字输入、批量一行一个，在里面随机选择」）：
             一行一道，存成清洗过的数组；提醒时随机抽一道直接问「要不要吃X？」。
             留空＝照旧只用吃饭册的字卡文案。 */
          var menu = rml.menu;
          if (typeof menu === 'string') menu = menu.split(/\r?\n/);
          if (!Array.isArray(menu)) menu = [];
          var menuOut = [], menuSeen = {};
          menu.forEach(function (line) {
            var s = String(line == null ? '' : line).replace(/\r/g, '').trim();
            if (!s) return;
            if (s.length > 60) s = s.slice(0, 60);
            if (menuSeen[s]) return;
            menuSeen[s] = 1;
            if (menuOut.length < 200) menuOut.push(s);
          });
          return {
            on: rml.on !== false,
            breakfastOn: rml.breakfastOn !== false,
            lunchOn: rml.lunchOn !== false,
            dinnerOn: rml.dinnerOn !== false,
            breakfastFrom: timeNorm(rml.breakfastFrom, b[0]),
            breakfastTo: timeNorm(rml.breakfastTo, b[1]),
            lunchFrom: timeNorm(rml.lunchFrom, l[0]),
            lunchTo: timeNorm(rml.lunchTo, l[1]),
            dinnerFrom: timeNorm(rml.dinnerFrom, dn[0]),
            dinnerTo: timeNorm(rml.dinnerTo, dn[1]),
            gapMin: num(rml.gapMin, 1, 60, 5),
            pct: num(rml.pct, 0, 100, 1),
            menu: menuOut
          };
        })(),
        /* 夜间规则：from~deepFrom 降档（醒着才提醒、用夜间文案、低概率/长冷却/少次数），
           deepFrom~to 深夜硬静默；awakeMin＝多久没碰手机算睡了（0＝不判断）。 */
        night: {
          from: timeNorm(rmn.from, '23:00'),
          deepFrom: timeNorm(rmn.deepFrom, '01:00'),
          to: timeNorm(rmn.to, '06:00'),
          pct: num(rmn.pct, 0, 100, 15),
          coolMin: num(rmn.coolMin, 0, 240, 45),
          dailyMax: num(rmn.dailyMax, 0, 99, 2),
          awakeMin: num(rmn.awakeMin, 0, 120, 20)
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
    /* 改了活动/喝水间隔就按新间隔重排下一拍（不然刚设成 5 分钟还要等旧的 60 分钟）。 */
    var rp = patch && patch.remind;
    if (rp) {
      var nr = XZ.careCfg().remind;
      REMIND_GAP_KINDS.forEach(function (k) {
        if (rp.on === false || rp[k]) L.remind[k + 'NextAt'] = Date.now() + nr[k].gapMin * 60000;
      });
      if (rp.meal) L.remind.mealCheckAt = 0;
      L.remind.snoozeKind = '';
      L.remind.snoozeUntil = 0;
      saveLocal();
      try { if (XZ.careRemindNativeSync) XZ.careRemindNativeSync(true); } catch (e) {}
    }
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
    if (!o.remind || typeof o.remind !== 'object' || Array.isArray(o.remind)) o.remind = {};
    var rm = o.remind;
    ['moveNextAt', 'waterNextAt', 'eyesNextAt', 'stretchNextAt', 'breathNextAt', 'mealCheckAt', 'lastAt',
     'lastFireMove', 'lastFireWater', 'lastFireEyes', 'lastFireStretch', 'lastFireBreath', 'snoozeUntil', 'muteUntil'].forEach(function (k) {
      if (typeof rm[k] !== 'number' || !isFinite(rm[k])) rm[k] = 0;
    });
    ['mealDay', 'countDay', 'lastKind', 'lastSlot', 'lastText', 'lastBy', 'snoozeKind', 'nightDay'].forEach(function (k) {
      if (typeof rm[k] !== 'string') rm[k] = '';
    });
    if (!rm.mealDone || typeof rm.mealDone !== 'object' || Array.isArray(rm.mealDone)) rm.mealDone = {};
    if (!rm.count || typeof rm.count !== 'object' || Array.isArray(rm.count)) rm.count = {};
    if (!rm.nightCount || typeof rm.nightCount !== 'object' || Array.isArray(rm.nightCount)) rm.nightCount = {};
    REMIND_GAP_KINDS.forEach(function (k) {
      if (typeof rm.count[k] !== 'number' || !isFinite(rm.count[k]) || rm.count[k] < 0) rm.count[k] = 0;
      if (typeof rm.nightCount[k] !== 'number' || !isFinite(rm.nightCount[k]) || rm.nightCount[k] < 0) rm.nightCount[k] = 0;
    });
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

  /* ---------- 健康提醒（2026-12-20）：起来活动 / 喝水 / 吃饭 ---------- */
  function remindDayKey(now) {
    var d = new Date(now);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  /* 夜间三态：day＝日间照常；low＝夜间降档（只在最近碰过手机＝还醒着时掷签，用夜间文案/低概率/长冷却/少次数）；
     deep＝深夜硬静默（完全不提醒）。时刻都来自 settings.care.remind.night，不再写死。 */
  function remindMinOfDay(now) {
    var d = new Date(now);
    return d.getHours() * 60 + d.getMinutes();
  }
  function remindInMinWin(a, b, cur) {
    a = parseTime(a); b = parseTime(b);
    if (a === b) return false;
    if (a < b) return cur >= a && cur < b;
    return cur >= a || cur < b;
  }
  function remindNightCfg() {
    var c = XZ.careCfg().remind;
    return (c && c.night) || { from: '23:00', deepFrom: '01:00', to: '06:00', pct: 15, coolMin: 45, dailyMax: 2, awakeMin: 20 };
  }
  function remindPhase(now, ng) {
    ng = ng || remindNightCfg();
    var cur = remindMinOfDay(now);
    if (!remindInMinWin(ng.from, ng.to, cur)) return 'day';
    if (remindInMinWin(ng.deepFrom, ng.to, cur)) return 'deep';
    return 'low';
  }
  /* 属于哪一晚：早上 12 点以前还算前一晚（跨零点用）。 */
  function remindNightKey(now) {
    var d = new Date(now);
    if (d.getHours() < 12) d.setDate(d.getDate() - 1);
    return remindDayKey(d.getTime());
  }
  /* 「今晚」静音到什么时候：夜里＝今天/明早的 to；白天＝下一次夜里的 to。 */
  function remindNightEnd(now, ng) {
    ng = ng || remindNightCfg();
    now = now == null ? Date.now() : now;
    var end = new Date(now);
    var toMin = parseTime(ng.to);
    if (remindPhase(now, ng) !== 'day') {
      end.setHours(Math.floor(toMin / 60), toMin % 60, 0, 0);
      if (end.getTime() <= now) end.setDate(end.getDate() + 1);
      return end.getTime();
    }
    var fromMin = parseTime(ng.from);
    end.setHours(Math.floor(fromMin / 60), fromMin % 60, 0, 0);
    if (end.getTime() <= now) end.setDate(end.getDate() + 1);
    end.setHours(Math.floor(toMin / 60), toMin % 60, 0, 0);
    if (parseTime(ng.to) <= parseTime(ng.from)) end.setDate(end.getDate() + 1);
    return end.getTime();
  }
  /* 最近 awakeMin 分钟内碰过手机＝还醒着（→ 夜里降档才有资格提醒）；0＝不判断。 */
  function remindActive(now, ng) {
    ng = ng || remindNightCfg();
    if (!(ng.awakeMin > 0)) return true;
    var last = L.lastInputAt || 0;
    if (!last) return false;
    return Math.abs(now - last) <= ng.awakeMin * 60000;
  }
  function remindCanFire(now, phase, ng, st) {
    st = st || L.remind;
    ng = ng || remindNightCfg();
    if (st.muteUntil > now) return false;
    if (L.nightUntil > now) return false;
    if (phase === 'deep') return false;
    if (phase === 'low' && !remindActive(now, ng)) return false;
    return true;
  }
  function remindMorning(now) {
    var d = new Date(now);
    if (d.getHours() >= 12) d.setDate(d.getDate() + 1);
    d.setHours(6, 0, 0, 0);
    return d.getTime();
  }
  function remindInWin(from, to, now) {
    var d = new Date(now);
    var cur = d.getHours() * 60 + d.getMinutes();
    var a = parseTime(from), b = parseTime(to);
    if (a === b) return true;
    if (a < b) return cur >= a && cur <= b;
    return cur >= a || cur <= b;
  }
  function remindTitle(kind, slot) {
    if (kind === 'move') return '该起来活动一下了';
    if (kind === 'water') return '该喝口水了';
    if (kind === 'eyes') return '让眼睛歇一歇吧';
    if (kind === 'stretch') return '该松松肩颈了';
    if (kind === 'breath') return '该深呼吸一下了';
    if (kind === 'meal') return (slot && REMIND_SLOT_NAME[slot]) ? ('该吃' + REMIND_SLOT_NAME[slot] + '了') : '该吃饭了';
    return '提醒你一下';
  }
  /* 文案只从字卡库抽（2026-12-23）：整册关掉 / 全句关掉且没自添时返回空串，
     调用方据此直接停手——不再退回内置兜底句继续发提醒。 */
  function remindCopy(kind, by, night) {
    var t = '';
    try {
      if (night && XZ.toyPickNight) t = XZ.toyPickNight(kind, by) || '';
      if (!t && XZ.toyPick) t = XZ.toyPick(kind, by) || '';
    } catch (e) {}
    return t;
  }
  /* 吃饭菜单（2026-12-24）：设置里一行一道，提醒时随机抽一道直接问「要不要吃X？」；
     菜单空着就照旧用吃饭册的字卡文案。 */
  function mealMenu() {
    var mc = XZ.careCfg().remind.meal;
    return (mc && Array.isArray(mc.menu)) ? mc.menu : [];
  }
  XZ.careMealMenu = mealMenu;
  /* 菜单转盘（2026-12-24 用户：「菜单应该也可以设置成转盘。可以查看转盘，
     我可以主动使用这个功能。选择随机抽和邀请联系人抽参考意见。」）：
     和吃饭提醒共用同一份菜单与随机口径；自己抽只回结果，请 TA 抽会把
     「帮你转了一下菜单转盘：要不要吃X？」作为参考意见落进聊天。 */
  function mealWheelSpin(rng) {
    var menu = mealMenu();
    if (!menu.length) return { ok: false, why: 'empty', total: 0 };
    var r = typeof rng === 'function' ? rng() : Math.random();
    if (!isFinite(r)) r = 0;
    var i = Math.floor(r * menu.length);
    if (i < 0) i = 0;
    if (i >= menu.length) i = menu.length - 1;
    return { ok: true, dish: menu[i], index: i, total: menu.length };
  }
  XZ.careMealWheelSpin = mealWheelSpin;
  XZ.careMealWheelAsk = function (opts) {
    opts = opts || {};
    var menu = mealMenu();
    if (!menu.length) return { ok: false, why: 'empty', total: 0 };
    var people = XZ.watchPeople ? XZ.watchPeople() : [];
    var by = opts.by || (people.length ? pickEnforcer(people) : (XZ.contactId ? XZ.contactId() : ''));
    if (!by) return { ok: false, why: 'nobody', total: menu.length };
    var nm = byName(by) || '联系人';
    var idx = -1, dish = '';
    if (opts.dish && menu.indexOf(String(opts.dish)) >= 0) {
      dish = String(opts.dish); idx = menu.indexOf(dish);
    } else if (opts.index != null) {
      idx = Math.floor(+opts.index);
      if (!isFinite(idx) || idx < 0 || idx >= menu.length) idx = 0;
      dish = menu[idx];
    } else {
      var sp = mealWheelSpin(opts.rng);
      if (!sp.ok) return sp;
      idx = sp.index; dish = sp.dish;
    }
    var line = nm + ' 帮你转了一下菜单转盘：要不要吃' + dish + '？';
    try {
      if (XZ.push) XZ.push('system', line, { careMealWheel: 1, mealWheel: 1, by: by, mealDish: dish }, by);
      if (XZ.touch) XZ.touch();
    } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('xz:care')); } catch (e) {}
    return { ok: true, by: by, name: nm, dish: dish, index: idx, total: menu.length, text: line };
  };
  function remindMealAsk(rng) {
    var sp = mealWheelSpin(rng);
    return sp.ok ? ('要不要吃' + sp.dish + '？') : '';
  }
  /* 这一类的文案来源在不在：吃饭菜单填了就算有（不要求吃饭册文案开着）。 */
  function remindHasSource(kind, by) {
    if (kind === 'meal' && mealMenu().length) return true;
    return !XZ.toyHas || XZ.toyHas(kind, by);
  }
  function remindClose() {
    if (!REMIND_UI) return;
    try { XZ.dropLayer(REMIND_UI.close); } catch (e) {}
    if (REMIND_UI.el && REMIND_UI.el.parentNode) REMIND_UI.el.parentNode.removeChild(REMIND_UI.el);
    REMIND_UI = null;
  }
  function showRemindCard(o) {
    remindClose();
    var esc = XZ.esc ? XZ.esc : function (s) { return String(s == null ? '' : s); };
    var el = document.createElement('div');
    el.className = 'care-remind';
    el.innerHTML = '<div class="care-remind-card" role="dialog" aria-modal="true" aria-labelledby="careRemindTt" tabindex="-1">' +
      '<div class="care-remind-ico" aria-hidden="true">' + (REMIND_ICON[o.kind] || '🙂') + '</div>' +
      '<h2 id="careRemindTt">' + esc(o.title) + '</h2>' +
      '<p class="care-remind-who">' + esc(o.name || 'TA') + ' 提醒你</p>' +
      '<p class="care-remind-tx">' + esc(o.copy) + '</p>' +
      '<button class="pbtn wide care-remind-ok" type="button" id="careRemindOk">知道了</button>' +
      (o.kind !== 'meal' ? '<button class="pbtn ghost wide" type="button" id="careRemindSnooze">过 10 分钟再说</button>' : '') +
      '<button class="pbtn ghost wide care-remind-mute" type="button" id="careRemindMute">今晚不提醒了</button>' +
      '<p class="care-remind-foot">文案可以在 字卡库 → 小玩意 里改</p>' +
      '</div>';
    document.body.appendChild(el);
    try { el.querySelector('.care-remind-card').focus({ preventScroll: true }); } catch (e) {}
    var close = function () { remindClose(); };
    XZ.pushLayer(close, el.querySelector('.care-remind-card'));
    REMIND_UI = { el: el, close: close };
    el.addEventListener('click', function (e) { if (e.target === el) close(); });
    var okBtn = el.querySelector('#careRemindOk');
    if (okBtn) okBtn.addEventListener('click', function () {
      close();
      try { document.dispatchEvent(new CustomEvent('xz:care')); } catch (e) {}
    });
    var sn = el.querySelector('#careRemindSnooze');
    if (sn) sn.addEventListener('click', function () {
      var next = Date.now() + 10 * 60000;
      if (REMIND_GAP_KINDS.indexOf(o.kind) >= 0) L.remind[o.kind + 'NextAt'] = next;
      L.remind.snoozeKind = o.kind;
      L.remind.snoozeUntil = next;
      saveLocal();
      try { if (XZ.careRemindNativeSync) XZ.careRemindNativeSync(true); } catch (e) {}
      close();
      if (XZ.toast) XZ.toast('好 · 10 分钟后再提醒你。');
      try { document.dispatchEvent(new CustomEvent('xz:care')); } catch (e) {}
    });
    var mt = el.querySelector('#careRemindMute');
    if (mt) mt.addEventListener('click', function () {
      XZ.careRemindMuteTonight(Date.now());
      close();
      if (XZ.toast) XZ.toast('好 · 今晚不再提醒你，明早自动恢复。');
    });
  }
  function remindFire(kind, slot, opts) {
    opts = opts || {};
    var now = opts.now || Date.now();
    var people = XZ.watchPeople ? XZ.watchPeople() : [];
    if (!people.length) return null;
    var by = opts.by || pickEnforcer(people);
    if (!by) return null;
    var nm = byName(by) || '联系人';
    var copy = (kind === 'meal' ? remindMealAsk(opts.rng) : '') || remindCopy(kind, by, !!opts.night);
    if (!copy) return null;
    var title = remindTitle(kind, slot || '');
    var msg = nm + ' 提醒你：' + copy;
    try {
      if (XZ.push) XZ.push('system', msg, { careRemind: 1, remind: kind, remindSlot: slot || '', by: by }, by);
      if (XZ.touch) XZ.touch();
    } catch (e) {}
    L.remind.lastKind = kind;
    L.remind.lastSlot = slot || '';
    L.remind.lastText = copy;
    L.remind.lastBy = by;
    L.remind.lastAt = now;
    saveLocal();
    if (!opts.silent) showRemindCard({ kind: kind, slot: slot || '', by: by, name: nm, title: title, copy: copy });
    try {
      if (document.hidden && XZ.notifyFor) {
        XZ.notifyFor('chuanxun', {
          title: nm + ' 提醒你', body: copy, src: 'chat', uid: 'remind:' + kind + ':' + by,
          cid: by, action: function () { if (XZ.notify && XZ.notify.openChat) XZ.notify.openChat(by); }
        });
      }
    } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('xz:care')); } catch (e) {}
    return { kind: kind, slot: slot || '', by: by, name: nm, title: title, copy: copy, text: msg };
  }
  function remindTick(now, rng) {
    if (!XZ.data || !XZ.data.settings) return;
    var cfg = XZ.careCfg().remind;
    if (!cfg || !cfg.on) return;
    var people = XZ.watchPeople ? XZ.watchPeople() : [];
    if (!people.length) return;
    var by = pickEnforcer(people);
    if (!by) return;
    var ng = cfg.night || remindNightCfg();
    var roll = typeof rng === 'function' ? rng : Math.random;
    var st = L.remind;
    var day = remindDayKey(now);
    var phase = remindPhase(now, ng);
    var nKey = remindNightKey(now);
    var dirty = false;
    function zeroCounts() {
      var o = {};
      REMIND_GAP_KINDS.forEach(function (k) { o[k] = 0; });
      return o;
    }
    if (st.countDay !== day) { st.countDay = day; st.count = zeroCounts(); dirty = true; }
    if (st.nightDay !== nKey) { st.nightDay = nKey; st.nightCount = zeroCounts(); dirty = true; }
    REMIND_GAP_KINDS.forEach(function (kind) {
      var kc = cfg[kind];
      var key = kind + 'NextAt';
      if (!kc || !kc.on) { if (st[key]) { st[key] = 0; dirty = true; } return; }
      if (!remindHasSource(kind, by)) return;   /* 这一册全关着且没填吃饭菜单：不提醒、不掷签 */
      if (!(st[key] > 0)) { st[key] = now + kc.gapMin * 60000; dirty = true; return; }
      if (now < st[key]) return;
      /* 随机触发（照 mochi 喝水）：每 gapMin 分钟掷一次签；掷中才提醒。
         两次至少隔 coolMin、一天最多 dailyMax（0＝不限）都是掷签前的闸。
         夜间（low）：只在最近碰过手机时才有资格；概率取 min(日间, 夜间)、
         冷却取 max(日间, 夜间)、次数按夜间上限、文案走夜间组。deep 完全静默。 */
      st[key] = now + kc.gapMin * 60000;
      dirty = true;
      var snoozed = st.snoozeKind === kind && st.snoozeUntil > 0 && now >= st.snoozeUntil;
      if (!remindCanFire(now, phase, ng, st)) {
        if (snoozed) { st.snoozeKind = ''; st.snoozeUntil = 0; dirty = true; }
        return;
      }
      var night = phase === 'low';
      if (!snoozed) {
        var effPct = night ? Math.min(kc.pct, ng.pct) : kc.pct;
        var effCool = night ? Math.max(kc.coolMin || 0, ng.coolMin || 0) : (kc.coolMin || 0);
        var effDaily = night ? ng.dailyMax : kc.dailyMax;
        var used = night ? (st.nightCount[kind] || 0) : (st.count[kind] || 0);
        if (effDaily > 0 && used >= effDaily) return;
        var lastFire = st[remindLastKey(kind)] || 0;
        if (effCool > 0 && lastFire > 0 && now - lastFire < effCool * 60000) return;
        if (roll() * 100 >= effPct) return;
      } else {
        st.snoozeKind = '';
        st.snoozeUntil = 0;
      }
      st.count[kind] = (st.count[kind] || 0) + 1;
      if (night) st.nightCount[kind] = (st.nightCount[kind] || 0) + 1;
      st[remindLastKey(kind)] = now;
      remindFire(kind, '', { now: now, night: night, rng: rng });
    });
    var mc = cfg.meal;
    if (st.mealDay !== day) { st.mealDay = day; st.mealDone = {}; st.mealCheckAt = 0; dirty = true; }
    if (mc && mc.on && remindHasSource('meal', by)) {
      if (!(st.mealCheckAt > 0) || now >= st.mealCheckAt) {
        st.mealCheckAt = now + mc.gapMin * 60000;
        dirty = true;
        /* 吃饭只在日间（day）掷签；夜里降档/深夜静默都不打扰。 */
        if (phase === 'day' && remindCanFire(now, phase, ng, st)) {
          for (var i = 0; i < REMIND_SLOTS.length; i++) {
            var slot = REMIND_SLOTS[i];
            if (!mc[slot + 'On']) continue;
            if (st.mealDone[slot]) continue;
            if (!remindInWin(mc[slot + 'From'], mc[slot + 'To'], now)) continue;
            /* 每顿在饭点时段内每 gapMin 分钟掷一次，掷中才提醒；没中继续等（像 mochi 饭点提醒）。 */
            if (roll() * 100 < mc.pct) {
              st.mealDone[slot] = 1;
              remindFire('meal', slot, { now: now, rng: rng });
            }
            break;
          }
        }
      }
    }
    if (dirty) {
      saveLocal();
      try { if (XZ.careRemindNativeSync) XZ.careRemindNativeSync(true); } catch (e) {}
    }
  }
  /* 今晚不再提醒（手动，明早自动恢复）。 */
  XZ.careRemindMuted = function () {
    var u = L.remind.muteUntil || 0;
    return u > Date.now();
  };
  XZ.careRemindMuteUntil = function () {
    var u = L.remind.muteUntil || 0;
    return u > Date.now() ? u : 0;
  };
  XZ.careRemindMuteTonight = function (now) {
    now = now == null ? Date.now() : now;
    var until = remindNightEnd(now, remindNightCfg());
    L.remind.muteUntil = until;
    saveLocal();
    try { if (XZ.careRemindNativeSync) XZ.careRemindNativeSync(true); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('xz:care')); } catch (e) {}
    return until;
  };
  XZ.careRemindUnmute = function () {
    L.remind.muteUntil = 0;
    saveLocal();
    try { if (XZ.careRemindNativeSync) XZ.careRemindNativeSync(true); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('xz:care')); } catch (e) {}
    return true;
  };
  XZ.careRemindPhase = function (now) { return remindPhase(now == null ? Date.now() : now, remindNightCfg()); };
  XZ.careRemindActive = function (ts) { L.lastInputAt = ts == null ? Date.now() : ts; saveLocal(); return L.lastInputAt; };
  XZ.careRemindTest = function (kind, slot) {
    kind = (kind === 'meal' || REMIND_GAP_KINDS.indexOf(kind) >= 0) ? kind : 'move';
    var people = XZ.watchPeople ? XZ.watchPeople() : [];
    if (!people.length) { if (XZ.toast) XZ.toast('没有联系人开着监视，提醒不生效。'); return false; }
    if (kind === 'meal' && !slot) {
      var h = new Date().getHours();
      slot = h < 10 ? 'breakfast' : (h < 15 ? 'lunch' : 'dinner');
    }
    if (!remindHasSource(kind, pickEnforcer(people))) {
      if (XZ.toast) XZ.toast('这一册的文案都关着，先打开至少一句再试。');
      return false;
    }
    var res = remindFire(kind, kind === 'meal' ? slot : '');
    if (!res) return false;
    if (kind !== 'meal') {
      var cfg = XZ.careCfg().remind[kind];
      var gap = (cfg && cfg.gapMin ? cfg.gapMin : 30) * 60000;
      L.remind[kind + 'NextAt'] = Date.now() + gap;
      saveLocal();
    }
    try { if (XZ.careRemindNativeSync) XZ.careRemindNativeSync(true); } catch (e) {}
    return true;
  };
  /* 每拍也可由量具传入指定时刻与随机源（自动投递的判定与真实时钟同一套逻辑）。 */
  XZ.careRemindTick = function (now, rng) { remindTick(now == null ? Date.now() : now, rng); };
  XZ.careRemindState = function () {
    return JSON.parse(JSON.stringify(L.remind));
  };
  XZ.careRemindStatus = function (kind) {
    var c = XZ.careCfg().remind;
    if (!c || !c.on) return '关着';
    var people = XZ.watchPeople ? XZ.watchPeople() : [];
    if (!people.length) return '没有联系人开着监视';
    var now = Date.now();
    var ng = c.night || remindNightCfg();
    var st = L.remind;
    if (st.muteUntil > now) return '今晚已静音';
    if (remindPhase(now, ng) === 'deep') return '深夜静默中 · ' + ng.to + ' 恢复';
    var byNow = pickEnforcer(people);
    if (kind === 'meal') {
      var mc = c.meal;
      if (!mc || !mc.on) return '关着';
      if (!remindHasSource(kind, byNow)) return '文案全关着 · 不提醒';
      var day = remindDayKey(now);
      var done = (st.mealDay === day && st.mealDone) ? st.mealDone : {};
      var d = new Date(now);
      var curMin = d.getHours() * 60 + d.getMinutes();
      var any = false;
      var win = function (sl) { return mc[sl + 'From'] + '~' + mc[sl + 'To']; };
      for (var i = 0; i < REMIND_SLOTS.length; i++) {
        var sl = REMIND_SLOTS[i];
        if (!mc[sl + 'On']) continue;
        any = true;
        if (done[sl]) continue;
        var a = parseTime(mc[sl + 'From']), b = parseTime(mc[sl + 'To']);
        if (remindInWin(mc[sl + 'From'], mc[sl + 'To'], now)) {
          return '正在 ' + REMIND_SLOT_NAME[sl] + ' 时段 · ' + win(sl) + ' · 每次 ' + mc.pct + '%';
        }
        if (a > curMin) {
          return '下一顿 ' + REMIND_SLOT_NAME[sl] + ' · ' + win(sl) + ' · 每次 ' + mc.pct + '%';
        }
      }
      if (!any) return '三顿都关着';
      return '今天的饭点时段都过了';
    }
    var kc = c[kind];
    if (!kc || !kc.on) return '关着';
    if (!remindHasSource(kind, byNow)) return '文案全关着 · 不提醒';
    var next = st[kind + 'NextAt'];
    var pct = kc.pct != null ? kc.pct : 25;
    var todayKey = remindDayKey(now);
    var cnt = (st.countDay === todayKey && st.count && st.count[kind]) || 0;
    var daily = kc.dailyMax > 0 ? (' · 今天 ' + cnt + '/' + kc.dailyMax) : '';
    if (next > now) return '下次检查大约 ' + hhmm(next) + ' · ' + pct + '%' + daily;
    return '等下一拍 · ' + pct + '%' + daily;
  };

  /* ---------- 进程被杀后的系统提醒（2026-12-20） ----------
     提醒本来靠网页 30 秒一拍；APK 进程被系统收走就没人掷签了。
     这里用与 remindTick 同一套规则预演未来 48 小时的提醒（最多 100 条），
     交给原生按闹钟排好：网页活着由网页自己提醒（原生让路不弹），
     网页不在时原生到点就弹一条系统通知（点开直达聊天）。 */
  var remindPlanAt = 0;
  function remindNativePlan(now) {
    var out = [];
    if (!XZ.data || !XZ.data.settings) return out;
    var cfg = XZ.careCfg().remind;
    if (!cfg || !cfg.on) return out;
    var people = XZ.watchPeople ? XZ.watchPeople() : [];
    if (!people.length) return out;
    var by = pickEnforcer(people);
    if (!by) return out;
    var nm = byName(by) || '联系人';
    var ng = cfg.night || remindNightCfg();
    var horizon = now + 48 * 3600000;
    var limit = 100;
    var dayNow = remindDayKey(now);
    var muteUntil = L.remind.muteUntil || 0;
    var lockUntil = L.nightUntil > now ? L.nightUntil : 0;
    function copyOf(kind, night) {
      if (kind === 'meal') {
        var ask = remindMealAsk();
        if (ask) return ask;
      }
      var t = '';
      try {
        if (night && XZ.toyPickNight) t = XZ.toyPickNight(kind, by) || '';
        if (!t && XZ.toyPick) t = XZ.toyPick(kind, by) || '';
      } catch (e) {}
      return t;
    }
    function put(at, kind, slot, night) {
      if (at <= now + 1000 || at > horizon || out.length >= limit) return false;
      var copy = copyOf(kind, !!night);
      if (!copy) return false;
      var ev = {
        at: Math.round(at), cid: by,
        title: remindTitle(kind, slot || ''),
        body: nm + ' 提醒你：' + copy
      };
      if (night) ev.night = 1;
      out.push(ev);
      return true;
    }
    REMIND_GAP_KINDS.forEach(function (kind) {
      var kc = cfg[kind];
      if (!kc || !kc.on) return;
      if (!remindHasSource(kind, by)) return;
      var nextAt = L.remind[kind + 'NextAt'];
      var checkAt = nextAt > now ? nextAt : now + kc.gapMin * 60000;
      var lastFire = L.remind[remindLastKey(kind)] || 0;
      var dk = dayNow;
      var count = (L.remind.countDay === dayNow && L.remind.count)
        ? (L.remind.count[kind] || 0) : 0;
      var nk = remindNightKey(now);
      var ncount = (L.remind.nightDay === nk && L.remind.nightCount)
        ? (L.remind.nightCount[kind] || 0) : 0;
      var guard = 0;
      while (checkAt <= horizon && out.length < limit && guard++ < 20000) {
        var curDay = remindDayKey(checkAt);
        if (curDay !== dk) { dk = curDay; count = 0; }
        var curNK = remindNightKey(checkAt);
        if (curNK !== nk) { nk = curNK; ncount = 0; }
        var ph = remindPhase(checkAt, ng);
        var skip = ph === 'deep' || checkAt <= muteUntil || (lockUntil && checkAt <= lockUntil);
        if (!skip) {
          var night = ph === 'low';
          var effPct = night ? Math.min(kc.pct, ng.pct) : kc.pct;
          var effCool = night ? Math.max(kc.coolMin || 0, ng.coolMin || 0) : (kc.coolMin || 0);
          var effDaily = night ? ng.dailyMax : kc.dailyMax;
          var used = night ? ncount : count;
          var blocked = (effDaily > 0 && used >= effDaily) ||
            (effCool > 0 && lastFire > 0 && checkAt - lastFire < effCool * 60000);
          if (!blocked && Math.random() * 100 < effPct) {
            if (!put(checkAt, kind, '', night)) break;
            count++;
            if (night) ncount++;
            lastFire = checkAt;
          }
        }
        checkAt += kc.gapMin * 60000;
      }
    });
    var mc = cfg.meal;
    if (mc && mc.on && remindHasSource('meal', by)) {
      var base = new Date(now);
      base.setHours(0, 0, 0, 0);
      for (var di = 0; di <= 2; di++) {
        var date = new Date(base.getTime());
        date.setDate(date.getDate() + di);
        var dsKey = date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
        var day0 = date.getTime();
        for (var si = 0; si < REMIND_SLOTS.length; si++) {
          var slot = REMIND_SLOTS[si];
          if (!mc[slot + 'On']) continue;
          if (dsKey === dayNow && L.remind.mealDay === dayNow && L.remind.mealDone && L.remind.mealDone[slot]) continue;
          var a = parseTime(mc[slot + 'From']), b = parseTime(mc[slot + 'To']);
          var start, end;
          if (a <= b) { start = day0 + a * 60000; end = day0 + b * 60000; }
          else { start = day0 + a * 60000; end = day0 + 86400000 + b * 60000; }
          var step = mc.gapMin * 60000;
          var t = start;
          if (t < now) t += Math.ceil((now - t) / step) * step;
          var hit = false;
          while (t <= end && t <= horizon && t > now && !hit) {
            var okTime = t > muteUntil && !(lockUntil && t <= lockUntil) && remindPhase(t, ng) === 'day';
            if (okTime && Math.random() * 100 < mc.pct) {
              if (put(t, 'meal', slot, false)) hit = true; else break;
            }
            t += step;
          }
        }
      }
    }
    out.sort(function (x, y) { return x.at - y.at; });
    return out.slice(0, limit);
  }
  XZ.careRemindNativePlan = function (now) { return remindNativePlan(now == null ? Date.now() : now); };
  XZ.careRemindNativeSync = function (force) {
    if (!XZ.native || typeof XZ.native.scheduleReminds !== 'function') return false;
    var now = Date.now();
    if (!force && now - remindPlanAt < 5 * 60000) return false;
    remindPlanAt = now;
    var plan = [];
    try { plan = remindNativePlan(now); } catch (e) { plan = []; }
    try { return !!XZ.native.scheduleReminds(plan); } catch (e) { return false; }
  };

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
    try { remindTick(now); } catch (e) {}
    try { if (XZ.careRemindNativeSync) XZ.careRemindNativeSync(false); } catch (e) {}
    try { XZ.careSyncChat(); } catch (e) {}
  };

  XZ.careBoot = function () {
    /* 提醒从「固定间隔 + 固定饭点」改成随机触发（0.4.12）；0.4.13 又把出厂从
       12%/45分/6 与 15%/50分/4 放宽到 25%/25分/16 与 25%/25分/12：
       老档 ver 不是 3 时一次性迁移（恰好停在上一版出厂值的才换新，自己改过的不碰），
       保留用户的开关与三个饭点开关；单点时间由 norm 的 remindWinFromOld 转成时段。 */
    try {
      var cs = XZ.data && XZ.data.settings && XZ.data.settings.care;
      var cr = cs && cs.remind;
      if (cr && cr.ver !== 4) {
        var isOldDef = function (kc, g, p, c, d) {
          return kc && kc.gapMin === g && kc.pct === p && kc.coolMin === c && kc.dailyMax === d;
        };
        if (cr.ver === 2) {
          if (isOldDef(cr.move, 10, 12, 45, 6)) cr.move = { on: cr.move.on !== false, gapMin: 10, pct: 25, coolMin: 25, dailyMax: 16 };
          if (isOldDef(cr.water, 8, 15, 50, 4)) cr.water = { on: cr.water.on !== false, gapMin: 8, pct: 25, coolMin: 25, dailyMax: 12 };
          cr.ver = 3;
        } else if (cr.ver !== 3) {
          var om = cr.meal || {};
          cs.remind = {
            ver: 3,
            on: cr.on !== false,
            move: { on: !(cr.move && cr.move.on === false) },
            water: { on: !(cr.water && cr.water.on === false) },
            meal: {
              on: om.on !== false,
              breakfastOn: om.breakfastOn !== false,
              lunchOn: om.lunchOn !== false,
              dinnerOn: om.dinnerOn !== false,
              breakfast: om.breakfast || '', lunch: om.lunch || '', dinner: om.dinner || ''
            }
          };
          cr = cs.remind;
        }
        if (cr.ver === 3) {
          /* 2026-12-24：上一版出厂太密（25% / 10 或 8 分 / 日 16 与 12；饭点 4 分 2%），
             还停在旧出厂值的整类挪到新出厂（更稀、仍按概率）；自己改过的不碰。 */
          if (isOldDef(cr.move, 10, 25, 25, 16)) cr.move = { on: cr.move.on !== false, gapMin: 30, pct: 15, coolMin: 60, dailyMax: 6 };
          if (isOldDef(cr.water, 8, 25, 25, 12)) cr.water = { on: cr.water.on !== false, gapMin: 30, pct: 12, coolMin: 60, dailyMax: 5 };
          if (cr.meal && cr.meal.gapMin === 4 && cr.meal.pct === 2) { cr.meal.gapMin = 5; cr.meal.pct = 1; }
          cr.ver = 4;
        }
        XZ.data.settings.care = norm(cs);
        if (XZ.save) XZ.save();
      }
    } catch (e) {}
    try { if (XZ.careRemindNativeSync) XZ.careRemindNativeSync(true); } catch (e) {}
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
      /* 监视名单/开关一变（xz:care）就立刻重排原生闹钟清单，不等 5 分钟节流。 */
      try { if (XZ.careRemindNativeSync) XZ.careRemindNativeSync(true); } catch (e) {}
    });
    XZ.careSyncChat();
    try { XZ.careTick(); } catch (e) {}
  };
})();
