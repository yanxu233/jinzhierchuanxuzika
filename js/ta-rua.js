/* ===========================================================
   序字卡 · TA 揉一揉你的精神体（js/ta-rua.js）
   ------------------------------------------------------------
   2026-12-07 用户：「关于【揉一揉精神体】也要可以概率触发联系人揉用户的精神体」。
   「揉一揉」那一页（js/view-rua.js）只有你自己动手；这一层补上 TA 的那一手：
   聊天页上，TA 偶尔伸手揉一揉**你的**那只精神体——爪印、呼噜圈、几枚小爱心，
   聊天里同时落一条带原因的系统消息（说了他为什么揉）。

   与「TA 吹泡泡 / 折纸飞机 / 放爱心」同一副骨架：
     · 权限中心一行「TA 揉你的精神体」（taRuaOn，按人可关）；
     · 隔 ruaGapMin 分钟掷一次 ruaPct（两格都按人存，0＝从不）；
     · 设置里「现在试一下」走 force 口，绕过间隔与概率（仍认群聊与这一行的权限）。
   只做视觉＋一句话，不写设定、不改存档、不进「揉一揉」那本本机小账。

   ⚠ 层与层级同吹泡泡：.cx-tarua 是 .view.cx 的绝对定位子节点，z-index 1、
      pointer-events:none——谁也点不到它，消息照旧能滚。
   ⚠ 只在单聊触发：群里没有单独的「TA」（与吹泡泡/纸飞机同一把尺）。
   ⚠ navigator.webdriver 里自动那一路不掷：几十支量具在数聊天消息条数，
      随机插系统行会假红；量具要量就直调 rub(cid, true)（force 口）。
   ⚠ 「揉没揉过」按联系人各记一格（localStorage xz-rua-gap-at:<cid>），
      换页重进聊天页不会提前揉；设置里改完调 refresh() 重排钟。
   ⚠ 爱心复用泡泡那两套 keyframes（xz-bub-rise/xz-bub-sway），外层管升、
      内层管摆，两套 transform 必须分节点（与泡泡同一条铁律）。
   ============================================================ */
(function () {
  'use strict';
  var XZ = window.XZ;
  if (!XZ) return;

  var GAP_DEF = 60;              /* 出厂「隔多久揉一回」分钟（按人可调，落 ruaGapMin；2026-12-18 曾试 240 太离奇，调回 60） */
  var PCT_DEF = 15;              /* 出厂「这一回真揉」概率（按人可调，落 ruaPct；2026-12-18 调回 15） */
  var ENTRY_PCT = 0.05;          /* 进聊天页那一拍的小概率彩蛋 */
  var GAP_KEY = 'xz-rua-gap-at'; /* 上一次真揉的时刻；按联系人各记一格（本机存储） */

  var layer = null;
  var timer = 0;                 /* 排下一回那口钟 */
  var timers = [];               /* 特效节点的收尾钟（挂载/收起成对，离开全清） */

  function now() { return Date.now(); }
  function rand(n) { return Math.floor(Math.random() * n); }
  function pick(a) { return a[rand(a.length)]; }
  function taWord(cid) { return XZ.taWordOf ? XZ.taWordOf(cid) : 'TA'; }

  function later(fn, ms) {
    var t = setTimeout(function () {
      var i = timers.indexOf(t);
      if (i >= 0) timers.splice(i, 1);
      fn();
    }, ms);
    timers.push(t);
    return t;
  }
  function clearTimers() {
    timers.forEach(function (t) { clearTimeout(t); });
    timers = [];
  }

  /* ---------- 按人参数 ---------- */
  function num(cid, key, def, max) {
    var v = NaN;
    try { v = Number((XZ.settingsOf(cid) || {})[key]); } catch (e) { v = NaN; }
    return isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : def;
  }
  function on(cid) {
    try { if (XZ.permOn) return !!XZ.permOn('ruaTa', cid); } catch (e) {}
    try { return (XZ.settingsOf(cid) || {}).taRuaOn !== false; } catch (e) { return true; }
  }
  function hasCopy(cid) {
    try { return !XZ.toyHas || XZ.toyHas('rua', cid); } catch (e) { return true; }
  }
  function gapMin(cid) { return num(cid, 'ruaGapMin', GAP_DEF, 240); }
  function pct(cid) { return num(cid, 'ruaPct', PCT_DEF, 100); }
  function lastAt(cid) {
    try { return Number(localStorage.getItem(GAP_KEY + ':' + (cid || ''))) || 0; } catch (e) { return 0; }
  }
  function noteAt(cid) {
    try { localStorage.setItem(GAP_KEY + ':' + (cid || ''), String(now())); } catch (e) {}
  }

  /* ---------- 你那只是谁 ----------
     spirit.js 是按需加载的（聊天页未必在），这里只读 data.spirit[cid].me：
     设过名字就用名字，没设过就按形态说「你的猫／你的兔／你的狐」。 */
  var SP_N = { cat: '猫', rabbit: '兔', fox: '狐' };
  function petOf(cid) {
    var d = null;
    try { d = XZ.data && XZ.data.spirit && XZ.data.spirit[cid]; } catch (e) { d = null; }
    var me = d && typeof d === 'object' ? d.me : null;
    var nm = me && me.name != null ? String(me.name).trim().slice(0, 12) : '';
    var sp = me && me.species;
    if (sp !== 'rabbit' && sp !== 'fox') sp = 'cat';
    return { name: nm, label: nm || ('你的' + SP_N[sp]) };
  }

  /* 为什么揉（一句原因）：只写动物身体做得出来的事（与精神体页同一口径）。 */
  var WHY = [
    { l: '看见{p}趴在脚边，弯下腰伸手揉了揉它的头，它把下巴搁在{ta}手心里不动了。' },
    { l: '路过时顺手揉了揉{p}的耳朵，它眯起眼，喉咙里滚出一串轻轻的声响。' },
    { l: '把{p}捞到腿上揉了一会儿，它翻过身，把最软的肚子露给{ta}。' },
    { l: '低头看见{p}，从后颈一直揉到尾巴根，它整只都软了下去。' }
  ];

  /* ---------- 零件 ---------- */
  var HEART_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<path d="M12 20.6C6.9 16.8 3.6 13.8 3.6 10.2a4.8 4.8 0 0 1 8.4-3.2 4.8 4.8 0 0 1 8.4 3.2c0 3.6-3.3 6.6-8.4 10.4z"/></svg>';

  function whisper(text) {
    if (!layer) return;
    /* 只留一枚：手动试一下紧跟着排钟那一拍时，两枚「揉了揉」会钉在同一处叠死。 */
    layer.querySelectorAll('.cx-bub-whisper').forEach(function (o) { if (o.parentNode) o.parentNode.removeChild(o); });
    var n = document.createElement('span');
    n.className = 'cx-bub-whisper';
    n.textContent = text;
    layer.appendChild(n);
    if (typeof n.animate === 'function') {
      try {
        n.animate([
          { opacity: 0, transform: 'translateY(5px)' },
          { opacity: 1, transform: 'none', offset: .12 },
          { opacity: 1, transform: 'none', offset: .72 },
          { opacity: 0, transform: 'translateY(-3px)' }
        ], { duration: 2500, easing: 'ease-out', fill: 'forwards' });
        n.style.animation = 'none';
      } catch (e) {}
    }
    later(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 2500);
  }
  /* 一枚爪印：从 TA 那一侧（左下）轻轻按下去，慢慢浮起来淡掉。 */
  function paw(x, bottom, delay) {
    if (!layer) return;
    var n = document.createElement('i');
    n.className = 'cx-tr-paw';
    n.setAttribute('aria-hidden', 'true');
    n.style.left = x.toFixed(1) + '%';
    n.style.bottom = bottom.toFixed(1) + '%';
    n.style.animationDelay = delay.toFixed(2) + 's';
    n.innerHTML = (XZ.icon && XZ.icon.paw) || '';
    layer.appendChild(n);
    later(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 2300 + delay * 1000);
  }
  /* 一圈呼噜：垫子上往外漾开的细圈，两枚错开。 */
  function ring(x, bottom, delay) {
    if (!layer) return;
    var n = document.createElement('i');
    n.className = 'cx-tr-ring';
    n.setAttribute('aria-hidden', 'true');
    n.style.left = x.toFixed(1) + '%';
    n.style.bottom = bottom.toFixed(1) + '%';
    n.style.animationDelay = delay.toFixed(2) + 's';
    layer.appendChild(n);
    later(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 1700 + delay * 1000);
  }
  /* 小爱心：复用 sparks.js 那条 WAAPI 漂浮路（与烟花/纸飞机同一条路，
     系统「减少动画」把 CSS 全局闸压成 0.001ms 时也照样看得见）。 */
  function heart(x) {
    if (!layer) return;
    var lr = layer.getBoundingClientRect();
    var h = lr.height || 600;
    var size = 13 + rand(8);
    var dur = 6.4 + Math.random() * 3.2;
    var el = document.createElement('span');
    el.className = 'cx-ht';
    el.setAttribute('aria-hidden', 'true');
    el.style.left = x.toFixed(2) + '%';
    el.style.width = size + 'px';
    el.style.height = size + 'px';
    el.style.setProperty('--dur', dur.toFixed(2) + 's');
    el.style.setProperty('--rise', (h + size + 70) + 'px');
    el.style.setProperty('--riseneg', -(h + size + 70) + 'px');
    el.style.setProperty('--r10', (-(h + size + 70) * 0.08).toFixed(0) + 'px');
    el.style.setProperty('--sway', (2.8 + Math.random() * 2.4).toFixed(2) + 's');
    el.style.setProperty('--swayx', (4 + Math.random() * 6).toFixed(1) + 'px');
    el.innerHTML = '<span class="cx-ht-in">' + HEART_SVG + '</span>';
    layer.appendChild(el);
    var gone = false;
    function kill() {
      if (gone) return;
      gone = true;
      if (el.parentNode) el.parentNode.removeChild(el);
    }
    var wa = null;
    try { if (XZ.Sparks && XZ.Sparks.floatHeart) wa = XZ.Sparks.floatHeart(el); } catch (e) { wa = null; }
    if (wa) {
      try { wa.onfinish = kill; } catch (e) {}
    } else {
      el.addEventListener('animationend', function (e) { if (e.target === el) kill(); });
    }
    later(kill, dur * 1000 + 500);   /* 兜底钟：不派 animationend 的 WebView 也不许留残渣 */
  }

  /* ---------- 真揉一回 ----------
     force＝手动预览（设置里「试一下」/量具）：绕过概率与间隔，仍认群聊闸；
     权限那一道由调用方在面板里先判（与「吹一串」同一口径）。 */
  function show(cid, force) {
    if (!layer) return false;
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    if (!cid || (XZ.isGroup && XZ.isGroup(cid))) return false;
    if (XZ.featOn && !XZ.featOn('spirit', cid)) return false;
    if (!force && (!on(cid) || !hasCopy(cid))) return false;
    noteAt(cid);
    var ly = layer;
    var pet = petOf(cid);
    var w = taWord(cid);
    whisper(pet.name ? (w + ' 揉了揉' + pet.name) : (w + ' 揉了揉它'));
    /* 爪印、呼噜圈、小爱心都从左边（TA 那一侧）出来，错开一拍。 */
    var baseX = 9 + Math.random() * 13;
    var baseB = 25 + Math.random() * 9;
    for (var i = 0; i < 3; i++) {
      (function (k) {
        later(function () {
          if (!ly || layer !== ly) return;
          paw(baseX + k * 5, baseB - k * 3, k * .18);
        }, 180 + k * 240);
      })(i);
    }
    for (var j = 0; j < 2; j++) {
      (function (k) {
        later(function () {
          if (!ly || layer !== ly) return;
          ring(baseX + 4, baseB - 1, k * .16);
        }, 200 + k * 420);
      })(j);
    }
    for (var m = 0; m < 4; m++) {
      (function (k) {
        later(function () {
          if (!ly || layer !== ly) return;
          heart(6 + Math.random() * 24);
        }, 320 + k * 260);
      })(m);
    }
    /* 聊天里的系统消息（每句都带一句原因）：先从小玩意字卡库抽，库空退回内置兜底。 */
    try {
      var rawLine = '';
      try { if (XZ.toyPick) rawLine = XZ.toyPick('rua', cid) || ''; } catch (e) {}
      if (!rawLine) rawLine = pick(WHY).l;
      var line = rawLine.replace(/\{p\}/g, pet.label).replace(/\{ta\}/g, w);
      XZ.push('system', w + ' ' + line, { toy: 'rua', ruaTa: true }, cid);
      if (XZ.touch) XZ.touch();
    } catch (e) {}
    return true;
  }

  /* ---------- 排钟 ----------
     隔 gapMin 分钟掷一次 pct（0＝从不）；没掷中就这一拍空过，下回再来。 */
  function schedule(ms) {
    if (timer) { clearTimeout(timer); timer = 0; }
    if (!layer) return;
    var cid = XZ.contactId && XZ.contactId();
    if (!cid || (XZ.isGroup && XZ.isGroup(cid))) return;
    if (!on(cid) || !hasCopy(cid)) return;
    var gap = gapMin(cid);
    if (!gap) return;
    var gapMs = gap * 60000;
    var since = now() - lastAt(cid);
    var wait = Math.max(ms == null ? 0 : ms, gapMs - Math.max(0, since));
    if (wait < 5000) wait = 5000;
    wait += Math.random() * gapMs * .25;
    timer = setTimeout(function () {
      timer = 0;
      if (!layer) return;
      if (document.hidden) { schedule(); return; }
      var c2 = XZ.contactId && XZ.contactId();
      if (c2 && c2 === cid && on(c2) && hasCopy(c2) && gapMin(c2) && Math.random() * 100 < pct(c2)) {
        /* 到点再核一次「隔了多久」：进页彩蛋可能刚揉过，别让排好的钟紧跟其后再来一回。 */
        if (now() - lastAt(c2) < gapMin(c2) * 60000) { schedule(); return; }
        show(c2);   /* show 自己记 lastAt——掷中才记，没掷中不占钟 */
      }
      schedule();
    }, wait);
  }
  /* 进聊天页那一拍的小概率彩蛋：与吹泡泡的 entryMaybe 同一口（间隔先过闸）。 */
  function entry() {
    if (!layer) return;
    var cid = XZ.contactId && XZ.contactId();
    if (!cid || (XZ.isGroup && XZ.isGroup(cid))) return;
    if (typeof navigator !== 'undefined' && navigator.webdriver) return;
    if (document.hidden) return;
    if (!on(cid) || !hasCopy(cid)) return;
    var gap = gapMin(cid);
    if (!gap) return;
    if (now() - lastAt(cid) < gap * 60000) return;
    if (Math.random() > ENTRY_PCT) return;
    later(function () {
      if (!layer) return;
      /* 到点复查：进页后这几秒里切了后台、换了人、关了这一行，就别再揉。 */
      if (document.hidden) return;
      var c2 = XZ.contactId && XZ.contactId();
      if (!c2 || c2 !== cid) return;
      if (!on(c2) || !hasCopy(c2) || !gapMin(c2)) return;
      show(c2);
    }, 5000 + Math.random() * 6000);
  }
  /* 设置面板改完分钟数/概率后重排（0→非 0、非 0→0 都要立刻生效）。 */
  function refresh() { if (layer) schedule(); }

  function mount(root) {
    leave();
    var cx = (root && root.querySelector) ? root.querySelector('.view.cx') : document.querySelector('.view.cx');
    if (!cx) return false;
    layer = document.createElement('div');
    layer.className = 'cx-tarua';
    cx.appendChild(layer);
    schedule(40000 + Math.random() * 70000);   /* 进场先等 40~110 秒 */
    entry();
    return true;
  }
  function leave() {
    if (timer) { clearTimeout(timer); timer = 0; }
    clearTimers();
    if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
    layer = null;
  }

  XZ.TaRua = {
    mount: mount,
    leave: leave,
    /* 强制口：rub(cid[,force])——设置里「试一下」与量具用。 */
    rub: show,
    on: on,
    gapMin: gapMin,
    pct: pct,
    refresh: refresh,
    /* 量具用：下一回那口钟排上了没有（0＝从不 / 换了人 / 关了这一行都该是 false）。 */
    armed: function () { return !!timer; },
    /* 量具用：层里还挂着的零件数（爪印＋呼噜圈＋爱心）。 */
    count: function () {
      return layer ? layer.querySelectorAll('.cx-tr-paw,.cx-tr-ring,.cx-ht').length : 0;
    }
  };
})();
