/* ===========================================================
   序字卡 · 爱心、烟花、撒星星、飘花瓣与飞吻（js/sparks.js）
   ------------------------------------------------------------
   聊天页上的另一层「TA 来的一点小心意」，与吹泡泡同一族、同一层位：
     · 爱心：TA 那一侧（左）撒一串小爱心，慢慢往上飘；
     · 烟花：一枚小火点从底边升到半空炸开，散一圈带色的火星（每发掷一色：
       暖金／玫红／青蓝／紫藤／薄荷绿），一次连放两三发；
     · 撒星星（2026-12-24）：几颗小星星从一侧飘上去，带一点闪烁，夜里更亮；
     · 飘花瓣（2026-12-24）：几片花瓣旋转飘落；
     · 飞吻（2026-12-24）：小爱心沿一条弧线飞过去，配一声「啵」。
   五种都只做视觉＋聊天里一条带原因的系统消息，不做小游戏。

   两路触发（2026-12-07 用户「爱心和烟花特效，联系人可以随机概率触发」）：
     · 各自独立间隔：隔 heartGapMin / fireGapMin / starGapMin / petalGapMin /
       kissGapMin 分钟掷一次对应 Pct，中了才放（没有「自己飘」的回落）；
     · TA 回话那一拍：XZ.push(from='ta') 落库时掷一次（onTaMsg，core.js 接线），
       同一种 8 分钟内最多由消息触发一回，免得连着回话连着放。

   ⚠ 层与层级同吹泡泡：.cx-sparks 是 .view.cx 的绝对定位子节点，z-index:1、
      pointer-events:none——特效只演给人看，谁也点不到它，消息照旧能滚。
   ⚠ 只在单聊触发：群里没有单独的「TA」（与吹泡泡/纸飞机同一把尺）。
   ⚠ navigator.webdriver 里自动那两路都不掷（ambient／onTaMsg）：
      几十支量具在数聊天消息条数，随机插系统行会假红；量具要量就直调
      hearts(cid,true)／firework(cid,true)／stars(cid,true)／petals(cid,true)／kiss(cid,true)。
   ⚠ 爱心的上升/摆动复用泡泡那两套 keyframes（xz-bub-rise/xz-bub-sway），
      外层管升、内层管摆，两套 transform 必须分节点（与泡泡同一条铁律）。
   ⚠ 烟花的升空与炸开走 WAAPI（el.animate，paper.js 同款）：炸点、火星
      全按当时的层几何现算；每个节点都挂兜底钟，不许残渣挂在层里。
   ⚠ 新三种与爱心/烟花同一副机制：权限中心各一行（starTa／petalTa／kissTa）、
     回复设置各自的间隔/概率/试一下、字卡库小玩意册的系统预设＋我的添加/上传。
   ⚠ 飞吻那声「啵」走 XZ.sound.kiss()：归「飞吻声」（sounds.kiss）自己那一本账，
      静音/后台照拦，不吃按钮音与天气音。
   ============================================================ */
(function () {
  'use strict';
  var XZ = window.XZ;
  if (!XZ) return;

  var MSG_COOL = 8 * 60000;   /* 消息触发那一路：同一种放完最少隔这么久 */
  var GAP_DEF_H = 60;         /* 出厂「隔多久掷一次爱心」分钟（2026-12-16 由 15 放宽） */
  var GAP_DEF_F = 90;         /* 出厂「隔多久掷一次烟花」分钟（2026-12-18 曾试 240 太离奇，调回 90） */
  var GAP_DEF_S = 60;         /* 出厂「隔多久掷一次星星」分钟（2026-12-24） */
  var GAP_DEF_P = 60;         /* 出厂「隔多久掷一次花瓣」分钟（2026-12-24） */
  var GAP_DEF_K = 90;         /* 出厂「隔多久飞一次吻」分钟（2026-12-24） */
  var PCT_DEF_H = 4;         /* 出厂「掷中就放爱心」概率（2026-12-16 由 30 下调） */
  var PCT_DEF_F = 3;         /* 出厂「掷中就放烟花」概率（2026-12-18 调回 10） */
  var PCT_DEF_S = 4;         /* 出厂「掷中就撒星星」概率 */
  var PCT_DEF_P = 4;         /* 出厂「掷中就飘花瓣」概率 */
  var PCT_DEF_K = 3;         /* 出厂「掷中就飞吻」概率 */
  var ENTRY_H = 0.02;         /* 进聊天页那一拍的小概率彩蛋：爱心 */
  var ENTRY_F = 0.012;         /* 进聊天页那一拍的小概率彩蛋：烟花 */
  var ENTRY_S = 0.012;         /* 进聊天页那一拍的小概率彩蛋：星星 */
  var ENTRY_P = 0.015;         /* 进聊天页那一拍的小概率彩蛋：花瓣 */
  var ENTRY_K = 0.01;         /* 进聊天页那一拍的小概率彩蛋：飞吻 */

  var layer = null;
  var timers = [];            /* 本层的所有钟（挂载/收起成对，离开全清） */
  /* 我自己连点同一行时的合流（2026-12-07）：1.2 秒里再点一次只补几颗，
     不再叠一整捧、也不再落第二条系统行（两条「你放的」小条会压在同一格）。 */
  var MERGE_MS = 1200;
  var manualAt = { heart: 0, fire: 0, star: 0, petal: 0, kiss: 0 };

  function now() { return Date.now(); }
  function rand(n) { return Math.floor(Math.random() * n); }
  function pick(a) { return a[rand(a.length)]; }
  function taWord(cid) { return XZ.taWordOf ? XZ.taWordOf(cid) : 'TA'; }
  /* 系统里要求减少动态（prefers-reduced-motion）：爱心不再飘，只原地淡一淡。 */
  function reduceMotion() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch (e) { return false; }
  }

  /* 2026-12-21（红米 K70 APK「撒小爱心永远看不见 · 吹泡泡也看不见，烟花小纸条不受影响」）：
     原来爱心/泡泡的升降全是 CSS animation；系统开着「减少动画」（WebView 命中
     prefers-reduced-motion:reduce）时，muse.css 那条全局闸把所有 CSS 动画压成
     0.001ms——爱心瞬间跳到透明末帧、泡泡瞬间移出屏外再被 animationend 收走，
     于是永远看不见；烟花/纸飞机走 WAAPI 不受影响。
     现在爱心的漂浮/倾斜改由 WAAPI（el.animate）驱动——同一套关键帧、同一组
     变量在 JS 里现算；没有 el.animate 的老 WebView 仍退回 CSS 那套 keyframes。 */
  function heartVars(el) {
    function v(name, def) {
      var n = parseFloat(el.style.getPropertyValue(name));
      return isFinite(n) ? n : def;
    }
    return {
      dur: v('--dur', 6), op: v('--op', .82), d10: v('--d10', 0), r10: v('--r10', -26),
      drift: v('--drift', 0), riseNeg: v('--riseneg', -320),
      tilt: v('--tilt', 6), tiltNeg: v('--tiltn', -6), sway: v('--sway', 2.8)
    };
  }
  function floatHeart(el, inner) {
    if (!el || typeof el.animate !== 'function') return null;
    inner = inner || el.querySelector('.cx-ht-in');
    var v = heartVars(el);
    var rm = el.classList.contains('is-rm');
    var op = Math.max(0, Math.min(1, v.op));
    var an;
    if (rm) {
      an = el.animate([
        { opacity: 0, transform: 'translate3d(0,8px,0) scale(.92)' },
        { opacity: op, transform: 'none', offset: .28 },
        { opacity: op, offset: .74 },
        { opacity: 0, transform: 'translate3d(0,-16px,0) scale(.98)' }
      ], { duration: 1400, easing: 'ease-out', fill: 'forwards' });
      if (inner) { try { inner.style.animation = 'none'; } catch (e) {} }
    } else {
      an = el.animate([
        { opacity: 0, transform: 'translate3d(0,0,0) scale(.5)' },
        { opacity: op, transform: 'translate3d(' + v.d10 + 'px,' + v.r10 + 'px,0) scale(1)', offset: .10 },
        { opacity: op, offset: .86 },
        { opacity: 0, transform: 'translate3d(' + v.drift + 'px,' + v.riseNeg + 'px,0) scale(.9)' }
      ], { duration: Math.max(1, v.dur) * 1000, easing: 'cubic-bezier(.24,.08,.4,.94)', fill: 'forwards' });
      if (inner) {
        try {
          inner.animate([
            { transform: 'rotate(' + v.tiltNeg + 'deg) scale(.98)' },
            { transform: 'rotate(' + v.tilt + 'deg) scale(1.03)' }
          ], { duration: Math.max(1, v.sway) * 1000, easing: 'ease-in-out', iterations: Infinity, direction: 'alternate' });
          inner.style.animation = 'none';
        } catch (e) {}
      }
    }
    try { el.style.animation = 'none'; } catch (e) {}
    return an;
  }

  function later(fn, ms) {
    var t = setTimeout(function () {
      /* 自摘（2026-12-07 复查触发逻辑时补）：长会话里 timers 数组不许无界涨——
         爱心一枚一枚错开冒、烟花一次十来枚火星，每个钟到点都把自己从队里摘走。 */
      var i = timers.indexOf(t);
      if (i >= 0) timers.splice(i, 1);
      fn();
    }, ms);
    timers.push(t);
    return t;
  }
  /* 没到点就被掐掉的钟（schedule 重排/leave）也摘干净，光 clearTimeout 会留死柄。 */
  function cancel(t) {
    if (!t) return;
    clearTimeout(t);
    var i = timers.indexOf(t);
    if (i >= 0) timers.splice(i, 1);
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
  function heartOn(cid) {
    try { if (XZ.permOn) return !!XZ.permOn('heartTa', cid); } catch (e) {}
    try { return (XZ.settingsOf(cid) || {}).heartTaOn !== false; } catch (e) { return true; }
  }
  function fireOn(cid) {
    try { if (XZ.permOn) return !!XZ.permOn('fireTa', cid); } catch (e) {}
    try { return (XZ.settingsOf(cid) || {}).fireTaOn !== false; } catch (e) { return true; }
  }
  function heartGap(cid) { return num(cid, 'heartGapMin', GAP_DEF_H, 240); }
  function fireGap(cid) { return num(cid, 'fireGapMin', GAP_DEF_F, 240); }
  function heartPct(cid) { return num(cid, 'heartPct', PCT_DEF_H, 100); }
  function firePct(cid) { return num(cid, 'firePct', PCT_DEF_F, 100); }
  function starOn(cid) {
    try { if (XZ.permOn) return !!XZ.permOn('starTa', cid); } catch (e) {}
    try { return (XZ.settingsOf(cid) || {}).starTaOn !== false; } catch (e) { return true; }
  }
  function petalOn(cid) {
    try { if (XZ.permOn) return !!XZ.permOn('petalTa', cid); } catch (e) {}
    try { return (XZ.settingsOf(cid) || {}).petalTaOn !== false; } catch (e) { return true; }
  }
  function kissOn(cid) {
    try { if (XZ.permOn) return !!XZ.permOn('kissTa', cid); } catch (e) {}
    try { return (XZ.settingsOf(cid) || {}).kissTaOn !== false; } catch (e) { return true; }
  }
  function starGap(cid) { return num(cid, 'starGapMin', GAP_DEF_S, 240); }
  function petalGap(cid) { return num(cid, 'petalGapMin', GAP_DEF_P, 240); }
  function kissGap(cid) { return num(cid, 'kissGapMin', GAP_DEF_K, 240); }
  function starPct(cid) { return num(cid, 'starPct', PCT_DEF_S, 100); }
  function petalPct(cid) { return num(cid, 'petalPct', PCT_DEF_P, 100); }
  function kissPct(cid) { return num(cid, 'kissPct', PCT_DEF_K, 100); }
  function lastAt(key, cid) {
    try { return Number(localStorage.getItem(key + ':' + (cid || ''))) || 0; } catch (e) { return 0; }
  }
  function noteAt(key, cid) {
    try { localStorage.setItem(key + ':' + (cid || ''), String(now())); } catch (e) {}
  }

  /* ---------- 爱心 ---------- */
  var HEART_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<path d="M12 20.6C6.9 16.8 3.6 13.8 3.6 10.2a4.8 4.8 0 0 1 8.4-3.2 4.8 4.8 0 0 1 8.4 3.2c0 3.6-3.3 6.6-8.4 10.4z"/></svg>';

  /* 一颗心的一生（2026-12-07 用户「爱心的动画很丑啊」后重做）：
     旧版借泡泡那套——从底边匀速一路升到顶上、左右机械平移、透明度从头到尾不动，
     读起来像一串粉色气球。现在每颗心：淡入 → 朝屏幕里侧斜着飘一段
     （--drift 横漂 ＋ --rise 到五六到八成半层高）→ 边飘边轻轻转（--tilt）
     → 末段淡出。外层管升降与淡入淡出，内层管倾斜（两套 transform 必须分节点）。
     ⚠ 尺寸与不透明度别收得太小太淡：底部 168px 是底栏（z2），爱心的前半生从底栏
       后面出来，太小太淡就整段看不见（第一版 12~22px／.45 就是这么糊掉的）。
     ⚠ .cx-ht 的兜底变量让 ta-rua.js 那几只小爱心（只设 --rise/--sway）照旧能跑。 */
  function spawnHeart(o) {
    if (!layer) return;
    o = o || {};
    var lr = layer.getBoundingClientRect();
    var h = lr.height || 600;
    var rm = reduceMotion();                                  /* 减少动态：原地淡，不飘 */
    /* 一捧分三档纵深：远（小、略虚、淡）／近（默认）／深（深一档粉，见 CSS .is-deep）。
       只随机远近，深浅那一档在下面定。 */
    var far = Math.random() < 0.32;
    var size = o.size || (far ? (12 + rand(7)) : (18 + rand(13)));   /* 远 12~18／近 18~30 */
    var dur = o.dur || (rm ? 1.4 : (5 + Math.random() * 2.2));
    var x = (o.x == null) ? (5 + Math.random() * 34) : o.x;    /* 从 TA 那一侧（左）飘上来 */
    var el = document.createElement('span');
    el.className = 'cx-ht' + (Math.random() < 0.45 ? ' is-deep' : '') + (far ? ' is-far' : '') + (rm ? ' is-rm' : '');
    el.setAttribute('aria-hidden', 'true');
    el.style.left = x.toFixed(2) + '%';
    el.style.width = size + 'px';
    el.style.height = size + 'px';
    el.style.setProperty('--dur', dur.toFixed(2) + 's');
    /* 升到五六到八成半层高：要真的穿过聊天中段，别缩在底栏后面；末端淡出，不撞顶边 */
    var riseV = h * (0.55 + Math.random() * 0.3) + size;
    el.style.setProperty('--rise', riseV.toFixed(0) + 'px');
    el.style.setProperty('--riseneg', (-riseV).toFixed(0) + 'px');
    /* 朝屏幕里侧漂：TA 那侧的往右、你自己那侧的往左，两边都朝中间散开 */
    var inward = (x < 50 ? 1 : -1) * (16 + Math.random() * 44);
    el.style.setProperty('--drift', inward.toFixed(1) + 'px');
    /* 关键帧里只写 var()、不做 calc(var()*数字)：iOS Safari 旧内核会把带乘法/除法的
       keyframes 整条丢掉，爱心就永远停在 opacity:0（看不到特效）。乘出来的数在 JS 里先算好。 */
    el.style.setProperty('--d10', (inward * 0.1).toFixed(1) + 'px');
    el.style.setProperty('--r10', (-riseV * 0.08).toFixed(0) + 'px');
    /* 远的那一档更淡：纵深靠「更小＋更淡＋一点点虚」三件事一起做 */
    var opV = far ? (0.44 + Math.random() * 0.18) : (0.66 + Math.random() * 0.28);
    el.style.setProperty('--op', opV.toFixed(2));
    el.style.setProperty('--sway', (2.2 + Math.random() * 1.2).toFixed(2) + 's');
    var tiltV = 4 + Math.random() * 6;
    el.style.setProperty('--tilt', tiltV.toFixed(1) + 'deg');
    el.style.setProperty('--tiltn', (-tiltV).toFixed(1) + 'deg');
    el.innerHTML = '<span class="cx-ht-in">' + HEART_SVG + '</span>';
    layer.appendChild(el);
    var gone = false;
    function kill() {
      if (gone) return;
      gone = true;
      if (el.parentNode) el.parentNode.removeChild(el);
    }
    var wa = null;
    try { wa = floatHeart(el); } catch (err) { wa = null; }
    if (wa) {
      try { wa.onfinish = kill; } catch (err) {}
    } else {
      el.addEventListener('animationend', function (e) {
        if (e.target === el) kill();
      });
    }
    later(kill, dur * 1000 + 500);   /* 兜底钟：不派 animationend 的 WebView 也不许留残渣 */
  }

  function whisper(text, right) {
    if (!layer) return;
    var n = layer.querySelectorAll('.cx-bub-whisper').length;
    var e = document.createElement('span');
    e.className = 'cx-bub-whisper' + (right ? ' is-r' : '');
    /* 同层已经有小条挂着就往上错一行（2026-12-07）：连点爱心/烟花时
       两条「你放的」原来压在 bottom:88 同一格，后一条把前一条盖掉。 */
    if (n) e.style.bottom = (88 + Math.min(n, 3) * 24) + 'px';
    e.textContent = text;
    layer.appendChild(e);
    if (typeof e.animate === 'function') {
      try {
        e.animate([
          { opacity: 0, transform: 'translateY(5px)' },
          { opacity: 1, transform: 'none', offset: .12 },
          { opacity: 1, transform: 'none', offset: .72 },
          { opacity: 0, transform: 'translateY(-3px)' }
        ], { duration: 2500, easing: 'ease-out', fill: 'forwards' });
        e.style.animation = 'none';
      } catch (err) {}
    }
    later(function () { if (e.parentNode) e.parentNode.removeChild(e); }, 2500);
  }

  /* 心里一暖的那一句：进聊天里的系统消息（与「TA 吹的」同一口径）。 */
  var HEART_WHY = [
    { l: '心里忽然一暖，朝你这边撒了一把小爱心。' },
    { l: '想起你笑的样子，随手放了几颗爱心，慢慢飘过去。' },
    { l: '没什么事，就是有点想你了，撒了一把小爱心。' },
    { l: '翻到一张你的照片，心里一软，放了几颗爱心。' }
  ];

  /* 这一册有没有可抽的句子：整册关着/全句关掉且没自添＝空，自动触发直接停手
     （2026-12-23 用户：「我把小玩意，健康提醒都关了，网站还是能发」）。 */
  function toyReady(kind, cid) {
    try { return !XZ.toyHas || XZ.toyHas(kind, cid); } catch (e) { return true; }
  }
  /* 先从小玩意字卡库抽一句（系统预设 + 用户添/上传），库空才退回内置兜底。 */
  function sparkWhy(kind, cid, lines) {
    try {
      if (XZ.toyPick) {
        var s = XZ.toyPick(kind, cid);
        if (s) return s;
      }
    } catch (e) {}
    return pick(lines).l;
  }
  function sparkMsg(cid, lines, tag) {
    try {
      var w = taWord(cid);
      var kk = tag === 'fire' ? 'fire' : tag === 'star' ? 'star' : tag === 'petal' ? 'petal' : tag === 'kiss' ? 'kiss' : 'heart';
      var why = (kk === 'heart' || kk === 'fire')
        ? sparkWhy(tag === 'fire' ? 'fire' : 'heart', cid, lines)
        : sparkWhy(kk, cid, lines);
      XZ.push('system', w + ' ' + why, { toy: 'sparks', spark: tag }, cid);
      if (XZ.touch) XZ.touch();
    } catch (e) {}
  }

  /* 放一串爱心：force＝手动预览（设置里「试一下」/量具），绕过权限与间隔也不掷webdriver。
     mine＝我自己放的（2026-12-07 用户：「我放爱心和放烟花也要放在小册里」）：
     从你这一侧（右）往上飘、小条写「你放的」、聊天行用你的口吻；自己的玩法不认
     权限/群聊闸（TA 那两道闸都是「他主动」的尺，管不着我自己玩）。 */
  function heartShow(cid, force, mine) {
    /* 层还没挂（脚本顺序/别的原因）就当场补挂一次，别让「放了却什么都没有」。 */
    if (!layer) { try { mount(); } catch (e) {} }
    if (!layer) return false;
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    if (!cid) return false;
    if (!mine && !force && (!heartOn(cid) || !toyReady('heart', cid))) return false;
    if (!mine && (XZ.isGroup && XZ.isGroup(cid))) return false;
    noteAt('xz-heart-gap-at', cid);
    /* 我自己连点：1.2 秒里再点只补 3 颗、不再落第二条系统行（小条也错位挂上去）。 */
    var merge = false;
    if (mine) {
      merge = (now() - (manualAt.heart || 0)) < MERGE_MS;
      manualAt.heart = now();
    }
    var ly = layer;
    var n = merge ? 3 : (7 + rand(4));   /* 7~10 枚：一捧撒出来，稀稀几颗读不成「一把」 */
    for (var i = 0; i < n; i++) {
      (function (k) {
        later(function () {
          if (!ly || layer !== ly) return;
          spawnHeart({
            x: mine ? (62 + Math.random() * 30) : (5 + Math.random() * 32)
          });
        }, k * 210);
      })(i);
    }
    whisper(mine ? '你放的' : (taWord(cid) + ' 撒的'), !!mine);
    if (merge) return true;
    try {
      var w = taWord(cid);
      if (mine) {
        XZ.push('system', '你朝这边撒了一把小爱心，慢慢飘了过去。', { toy: 'sparks', spark: 'heart', mine: true }, cid);
        if (XZ.touch) XZ.touch();
      } else {
        var hline = sparkWhy('heart', cid, HEART_WHY);
        XZ.push('system', w + ' ' + hline, { toy: 'sparks', spark: 'heart' }, cid);
        if (XZ.touch) XZ.touch();
      }
    } catch (e) {}
    return true;
  }

  /* ---------- 烟花 ---------- */
  /* 一发的颜色（2026-12-07 用户「没什么颜色」）：每发从这盘里掷一色，
     暖金是本行，另配玫红／青蓝／紫藤／薄荷绿；同一发的火星同色，弹与弹之间换着来。
     四段色都给全（core 亮心／rim 主色／soft 淡色／out 收尾透明）——CSS 渐变拿 var 拼，
     零件只在 JS 这条路上出生，所以颜色一定是在的，夜里也不再另配一份。 */
  var FW_HUES = [
    { core: 'rgba(255,249,228,.98)', rim: 'rgba(235,201,146,.9)',  soft: 'rgba(235,201,146,.32)', out: 'rgba(235,201,146,0)' },
    { core: 'rgba(255,241,244,.98)', rim: 'rgba(242,164,177,.9)',  soft: 'rgba(242,164,177,.32)', out: 'rgba(242,164,177,0)' },
    { core: 'rgba(240,249,255,.98)', rim: 'rgba(146,198,226,.9)',  soft: 'rgba(146,198,226,.32)', out: 'rgba(146,198,226,0)' },
    { core: 'rgba(247,242,255,.98)', rim: 'rgba(191,164,224,.9)',  soft: 'rgba(191,164,224,.32)', out: 'rgba(191,164,224,0)' },
    { core: 'rgba(241,251,244,.98)', rim: 'rgba(161,209,173,.9)',  soft: 'rgba(161,209,173,.32)', out: 'rgba(161,209,173,0)' }
  ];
  function paintHue(el, h) {
    el.style.setProperty('--fw-core', h.core);
    el.style.setProperty('--fw-rim', h.rim);
    el.style.setProperty('--fw-soft', h.soft);
    el.style.setProperty('--fw-out', h.out);
  }
  /* 一发：火点从底边升到半空炸开，散一圈火星＋一记光晕。
     升空与火星走 WAAPI，几何按当下的层现算；每个节点都带兜底钟。
     2026-12-07 用户「动画太短」：升空 820~1140ms → 1100~1480ms，
     火星 8~13 枚飞 560~980ms → 13~19 枚飞 880~1500ms、散得更开，
     中途加一拍「悬着再淡」的过渡，收尾不再是一闪就没。
     side＝'mine'（2026-12-07 我也放）：炸点偏你这一侧（右），默认偏 TA 那一侧。 */
  function fireOne(side) {
    if (!layer) return;
    var lr = layer.getBoundingClientRect();
    var w = lr.width || 400, h = lr.height || 700;
    var sx = w * (side === 'mine' ? (0.36 + Math.random() * 0.44) : (0.18 + Math.random() * 0.5));
    var sy = h * (0.20 + Math.random() * 0.17);
    var hue = FW_HUES[rand(FW_HUES.length)];
    var shell = document.createElement('span');
    shell.className = 'cx-fw-shell';
    shell.setAttribute('aria-hidden', 'true');
    shell.style.left = Math.round(sx) + 'px';
    paintHue(shell, hue);
    layer.appendChild(shell);
    var fly = 1100 + rand(380);
    var up = h - sy;
    var anim = null;
    try {
      anim = shell.animate([
        { transform: 'translate3d(0,0,0)', opacity: .95 },
        { transform: 'translate3d(' + (rand(18) - 9) + 'px,' + Math.round(-up) + 'px,0)', opacity: 1 }
      ], { duration: fly, easing: 'cubic-bezier(.24,.62,.44,1)' });
    } catch (e) {}
    /* 升空路上撒两粒尾迹（按缓动近似的进度点），一闪就没——「一路往上」看得见。 */
    [0.38, 0.66].forEach(function (p, k) {
      later(function () {
        if (!layer || !shell.isConnected) return;
        var tr = document.createElement('span');
        tr.className = 'cx-fw-tr';
        tr.style.left = Math.round(sx + (k ? 4 : -4) + rand(6) - 3) + 'px';
        tr.style.top = Math.round(h - up * p) + 'px';
        paintHue(tr, hue);
        layer.appendChild(tr);
        try {
          tr.animate([
            { opacity: .8, transform: 'scale(1)' },
            { opacity: 0, transform: 'scale(.3)' }
          ], { duration: 340, easing: 'ease-out' });
        } catch (e) {}
        later(function () { if (tr.parentNode) tr.parentNode.removeChild(tr); }, 400);
      }, fly * p);
    });
    function burst() {
      if (!layer) return;
      if (shell.parentNode) shell.parentNode.removeChild(shell);
      /* 光晕：一记快速的亮斑扩散 */
      var flash = document.createElement('span');
      flash.className = 'cx-fw-flash';
      flash.style.left = Math.round(sx - 34) + 'px';
      flash.style.top = Math.round(sy - 34) + 'px';
      flash.style.width = '68px';
      flash.style.height = '68px';
      paintHue(flash, hue);
      layer.appendChild(flash);
      later(function () { if (flash.parentNode) flash.parentNode.removeChild(flash); }, 700);
      /* 火星：13~19 枚，向外散得更开＋一点重力下坠，先悬着再淡出去 */
      var n = 13 + rand(6);
      for (var i = 0; i < n; i++) {
        (function (k) {
          var sp = document.createElement('span');
          sp.className = 'cx-fw-sp' + (k % 3 === 0 ? ' big' : '');
          sp.style.left = Math.round(sx) + 'px';
          sp.style.top = Math.round(sy) + 'px';
          paintHue(sp, hue);
          layer.appendChild(sp);
          var ang = Math.PI * 2 * (k / n) + Math.random() * .5;
          var dist = 44 + Math.random() * 74;
          var dx = Math.cos(ang) * dist;
          var dy = Math.sin(ang) * dist + dist * .38;   /* 一点重力：终点比直飞低一截 */
          var dur = 880 + rand(620);
          try {
            sp.animate([
              { transform: 'translate3d(0,0,0)', opacity: 1 },
              { transform: 'translate3d(' + Math.round(dx * .55) + 'px,' + Math.round(dy * .55) + 'px,0)', opacity: .92, offset: .55 },
              { transform: 'translate3d(' + Math.round(dx) + 'px,' + Math.round(dy) + 'px,0)', opacity: 0 }
            ], { duration: dur, easing: 'cubic-bezier(.15,.6,.4,1)' });
          } catch (e) {}
          later(function () { if (sp.parentNode) sp.parentNode.removeChild(sp); }, dur + 60);
        })(i);
      }
    }
    if (anim) anim.onfinish = burst;
    else later(burst, fly);
    later(function () { if (shell.parentNode) shell.parentNode.removeChild(shell); }, fly + 200);
  }

  var FIRE_WHY = [
    { l: '今晚有点值得庆祝的小事，给你放了一发烟花。' },
    { l: '心情正好，放一枚小烟花，抬头看看。' },
    { l: '攒了个小小的开心，放一发烟花分你一半。' }
  ];

  /* mine＝我自己放的（2026-12-07 用户：「我放爱心和放烟花也要放在小册里」）：
     炸点偏你这一侧（右）、聊天行用你的口吻；自己的玩法不认权限/群聊闸。 */
  function fireShow(cid, force, mine) {
    if (!layer) return false;
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    if (!cid) return false;
    if (!mine && (XZ.isGroup && XZ.isGroup(cid))) return false;
    if (!mine && !force && (!fireOn(cid) || !toyReady('fire', cid))) return false;
    noteAt('xz-fire-gap-at', cid);
    /* 我自己连点：1.2 秒里再点只补一发、不再落第二条系统行。 */
    var merge = false;
    if (mine) {
      merge = (now() - (manualAt.fire || 0)) < MERGE_MS;
      manualAt.fire = now();
    }
    /* 一次放 2~3 发，错开升空——一发看完就没了，两三发连着才像「放烟花」。
       ⚠ 后面几发是排着钟的：必须记住这一拍的层，切页／换会话之后（layer 变了）
         就不许再打——否则排队中的第 2、3 发会落到回来后的新层里，
         读作「刚进聊天页就莫名炸了一发」（量具 [7] 偶发的残渣就是这么来的）。 */
    var ly = layer;
    var shots = merge ? 1 : (2 + rand(2));
    for (var i = 0; i < shots; i++) {
      (function (k) {
        later(function () {
          if (!ly || layer !== ly) return;
          fireOne(mine ? 'mine' : '');
        }, i * (900 + rand(600)));
      })(i);
    }
    if (merge) return true;
    if (mine) {
      try {
        XZ.push('system', '你放了一发小烟花，半空里炸开了。', { toy: 'sparks', spark: 'fire', mine: true }, cid);
        if (XZ.touch) XZ.touch();
      } catch (e) {}
    } else {
      sparkMsg(cid, FIRE_WHY, 'fire');
    }
    return true;
  }

  /* ===================== 撒星星（2026-12-24） =====================
     几颗小星星从一侧飘上去，外/内两层：外层 WAAPI 管上升/淡入淡出，
     内层管闪烁（缩放/透明度/轻转）。夜里亮一档（CSS 走 --st-n 与更亮的光晕）。 */
  var STAR_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<path d="M12 2.8c.7 4.9 2.3 6.5 7.2 7.2-4.9.7-6.5 2.3-7.2 7.2-.7-4.9-2.3-6.5-7.2-7.2 4.9-.7 6.5-2.3 7.2-7.2Z"/></svg>';
  /* 2026-12-27 用户：「撒星星的动画没什么颜色 看不清」——旧色板是浅奶黄/浅蓝的低饱和
     淡色，在浅色聊天背景上几乎与底色融在一起。现在换成四枚饱和色（金/天蓝/玫红/紫），
     每枚配一条同色系深描边 --st-s 与更实的彩色光晕；夜档仍用更亮的 --st-n 但保留饱和度。 */
  var STAR_HUES = [
    { c: 'rgba(255,184,42,.98)',  s: 'rgba(170,98,0,.72)',   n: 'rgba(255,224,122,.99)', g: 'rgba(255,176,36,.82)' },
    { c: 'rgba(68,164,255,.97)',  s: 'rgba(14,88,182,.70)',  n: 'rgba(160,216,255,.99)', g: 'rgba(64,152,255,.80)' },
    { c: 'rgba(255,96,148,.97)',  s: 'rgba(186,32,88,.68)',  n: 'rgba(255,186,208,.99)', g: 'rgba(255,86,144,.80)' },
    { c: 'rgba(160,112,255,.97)', s: 'rgba(90,44,186,.68)',  n: 'rgba(210,186,255,.99)', g: 'rgba(148,98,255,.80)' }
  ];
  function spawnStar(o) {
    if (!layer) return;
    o = o || {};
    var lr = layer.getBoundingClientRect();
    var h = lr.height || 600;
    var rm = reduceMotion();
    var far = Math.random() < 0.3;
    var size = o.size || (far ? (10 + rand(5)) : (13 + rand(8)));
    var dur = o.dur || (rm ? 1.4 : (4.6 + Math.random() * 2.4));
    var x = (o.x == null) ? (5 + Math.random() * 32) : o.x;    /* TA 那一侧（左）往上飘 */
    var riseV = h * (0.5 + Math.random() * 0.35) + size;
    var inward = (x < 50 ? 1 : -1) * (10 + Math.random() * 32);
    var opV = far ? (0.74 + Math.random() * 0.16) : (0.92 + Math.random() * 0.08);
    var hue = STAR_HUES[rand(STAR_HUES.length)];
    var el = document.createElement('span');
    el.className = 'cx-st' + (far ? ' is-far' : '') + (rm ? ' is-rm' : '');
    el.setAttribute('aria-hidden', 'true');
    el.style.left = x.toFixed(2) + '%';
    el.style.width = size + 'px';
    el.style.height = size + 'px';
    el.style.setProperty('--dur', dur.toFixed(2) + 's');
    el.style.setProperty('--op', opV.toFixed(2));
    el.style.setProperty('--drift', inward.toFixed(1) + 'px');
    el.style.setProperty('--riseneg', (-riseV).toFixed(0) + 'px');
    el.style.setProperty('--d12', (inward * 0.12).toFixed(1) + 'px');
    el.style.setProperty('--r12', (-riseV * 0.12).toFixed(0) + 'px');
    el.style.setProperty('--tw', (0.85 + Math.random() * 0.7).toFixed(2) + 's');
    el.style.setProperty('--st-c', hue.c);
    el.style.setProperty('--st-s', hue.s);
    el.style.setProperty('--st-n', hue.n);
    el.style.setProperty('--st-g', hue.g);
    el.innerHTML = '<span class="cx-st-in">' + STAR_SVG + '</span>';
    layer.appendChild(el);
    var inner = el.firstChild;
    var gone = false;
    function kill() {
      if (gone) return;
      gone = true;
      if (el.parentNode) el.parentNode.removeChild(el);
    }
    if (typeof el.animate === 'function') {
      try {
        var an;
        if (rm) {
          an = el.animate([
            { opacity: 0, transform: 'translate3d(0,8px,0) scale(.8)' },
            { opacity: opV, transform: 'none', offset: .28 },
            { opacity: opV, offset: .74 },
            { opacity: 0, transform: 'translate3d(0,-16px,0) scale(.95)' }
          ], { duration: 1400, easing: 'ease-out', fill: 'forwards' });
        } else {
          an = el.animate([
            { opacity: 0, transform: 'translate3d(0,18px,0) scale(.45) rotate(-12deg)' },
            { opacity: opV, transform: 'translate3d(' + (inward * 0.12).toFixed(1) + 'px,' + (-riseV * 0.12).toFixed(0) + 'px,0) scale(1) rotate(0deg)', offset: .12 },
            { opacity: opV * 0.95, offset: .84 },
            { opacity: 0, transform: 'translate3d(' + inward.toFixed(1) + 'px,' + (-riseV).toFixed(0) + 'px,0) scale(.82) rotate(14deg)' }
          ], { duration: dur * 1000, easing: 'cubic-bezier(.22,.08,.4,.94)', fill: 'forwards' });
        }
        try { an.onfinish = kill; } catch (e) {}
        el.style.animation = 'none';
        if (inner && !rm && typeof inner.animate === 'function') {
          try {
            inner.animate([
              { opacity: .62, transform: 'scale(.78) rotate(0deg)' },
              { opacity: 1, transform: 'scale(1.15) rotate(20deg)', offset: .5 },
              { opacity: .68, transform: 'scale(.84) rotate(40deg)' }
            ], { duration: (0.85 + Math.random() * 0.7) * 1000, easing: 'ease-in-out', iterations: Infinity, direction: 'alternate' });
            inner.style.animation = 'none';
          } catch (e) {}
        } else if (inner) {
          try { inner.style.animation = 'none'; } catch (e) {}
        }
      } catch (e) {}
    }
    later(kill, dur * 1000 + 500);
  }

  var STAR_WHY = [
    { l: '今晚的夜色很好，朝你这边撒了一把小星星。' },
    { l: '抬头看见一颗很亮的星星，撒了几颗小星星给你。' },
    { l: '对着星星许了个小小的愿，撒一把星星分你一半。' }
  ];

  function starShow(cid, force, mine) {
    if (!layer) { try { mount(); } catch (e) {} }
    if (!layer) return false;
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    if (!cid) return false;
    if (!mine && !force && (!starOn(cid) || !toyReady('star', cid))) return false;
    if (!mine && (XZ.isGroup && XZ.isGroup(cid))) return false;
    noteAt('xz-star-gap-at', cid);
    var merge = false;
    if (mine) {
      merge = (now() - (manualAt.star || 0)) < MERGE_MS;
      manualAt.star = now();
    }
    var ly = layer;
    var n = merge ? 3 : (8 + rand(4));   /* 8~11 颗小星星 */
    for (var i = 0; i < n; i++) {
      (function (k) {
        later(function () {
          if (!ly || layer !== ly) return;
          spawnStar({ x: mine ? (62 + Math.random() * 30) : (5 + Math.random() * 32) });
        }, k * 170);
      })(i);
    }
    whisper(mine ? '你撒的' : (taWord(cid) + ' 撒的'), !!mine);
    if (merge) return true;
    try {
      var w = taWord(cid);
      if (mine) {
        XZ.push('system', '你朝这边撒了一把小星星，闪着光飘了过去。', { toy: 'sparks', spark: 'star', mine: true }, cid);
        if (XZ.touch) XZ.touch();
      } else {
        var sline = sparkWhy('star', cid, STAR_WHY);
        XZ.push('system', w + ' ' + sline, { toy: 'sparks', spark: 'star' }, cid);
        if (XZ.touch) XZ.touch();
      }
    } catch (e) {}
    return true;
  }

  /* ===================== 飘花瓣（2026-12-24） =====================
     几片花瓣从上方旋转着飘落；外层 WAAPI 管下落/横漂/淡出，内层管旋转。 */
  var PETAL_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<path d="M12 2.6c4.6 3.2 7.6 7.5 7.4 12.2-.2 3.7-2.9 6.2-7.4 6.2s-7.2-2.5-7.4-6.2C4.4 10.1 7.4 5.8 12 2.6Z"/>' +
    '<path class="pt-vein" d="M12 5.8c-.2 4.6-1.3 8.8-3 12.6"/></svg>';
  var PETAL_HUES = [
    'rgba(239,164,184,.86)', 'rgba(247,206,214,.9)', 'rgba(244,188,164,.84)', 'rgba(230,198,232,.84)'
  ];
  function spawnPetal(o) {
    if (!layer) return;
    o = o || {};
    var lr = layer.getBoundingClientRect();
    var h = lr.height || 600;
    var rm = reduceMotion();
    var size = o.size || (10 + rand(8));
    var dur = o.dur || (rm ? 1.4 : (6.4 + Math.random() * 3.2));
    var x = (o.x == null) ? (6 + Math.random() * 32) : o.x;
    var fall = h + 80;
    var drift = (x < 50 ? 1 : -1) * (18 + Math.random() * 55) + (rand(24) - 12);
    var opV = 0.82 + Math.random() * 0.12;
    var el = document.createElement('span');
    el.className = 'cx-pt' + (rm ? ' is-rm' : '');
    el.setAttribute('aria-hidden', 'true');
    el.style.left = x.toFixed(2) + '%';
    el.style.width = size + 'px';
    el.style.height = Math.round(size * 1.15) + 'px';
    el.style.setProperty('--dur', dur.toFixed(2) + 's');
    el.style.setProperty('--op', opV.toFixed(2));
    el.style.setProperty('--drift', drift.toFixed(0) + 'px');
    el.style.setProperty('--fall', fall.toFixed(0) + 'px');
    el.style.setProperty('--spin', (3.6 + Math.random() * 2.2).toFixed(2) + 's');
    el.style.setProperty('--pt-c', PETAL_HUES[rand(PETAL_HUES.length)]);
    el.innerHTML = '<span class="cx-pt-in">' + PETAL_SVG + '</span>';
    layer.appendChild(el);
    var inner = el.firstChild;
    var gone = false;
    function kill() {
      if (gone) return;
      gone = true;
      if (el.parentNode) el.parentNode.removeChild(el);
    }
    if (typeof el.animate === 'function') {
      try {
        var an;
        if (rm) {
          an = el.animate([
            { opacity: 0, transform: 'translate3d(0,8px,0) scale(.86)' },
            { opacity: opV, transform: 'none', offset: .28 },
            { opacity: opV, offset: .74 },
            { opacity: 0, transform: 'translate3d(0,-14px,0) scale(.95)' }
          ], { duration: 1400, easing: 'ease-out', fill: 'forwards' });
        } else {
          an = el.animate([
            { opacity: 0, transform: 'translate3d(0,-10px,0) scale(.85)' },
            { opacity: opV, transform: 'translate3d(' + Math.round(drift * 0.1) + 'px,' + Math.round(fall * 0.12) + 'px,0) scale(1)', offset: .12 },
            { opacity: opV * 0.92, transform: 'translate3d(' + Math.round(drift * 0.55) + 'px,' + Math.round(fall * 0.55) + 'px,0)', offset: .55 },
            { opacity: 0, transform: 'translate3d(' + Math.round(drift) + 'px,' + Math.round(fall) + 'px,0) scale(.95)' }
          ], { duration: dur * 1000, easing: 'linear', fill: 'forwards' });
        }
        try { an.onfinish = kill; } catch (e) {}
        el.style.animation = 'none';
        if (inner && !rm && typeof inner.animate === 'function') {
          try {
            inner.animate([
              { transform: 'rotate(0deg) translateX(-3px)' },
              { transform: 'rotate(180deg) translateX(4px)', offset: .5 },
              { transform: 'rotate(360deg) translateX(-3px)' }
            ], { duration: (3.6 + Math.random() * 2.2) * 1000, iterations: Infinity, easing: 'linear' });
            inner.style.animation = 'none';
          } catch (e) {}
        } else if (inner) {
          try { inner.style.animation = 'none'; } catch (e) {}
        }
      } catch (e) {}
    }
    later(kill, dur * 1000 + 500);
  }

  var PETAL_WHY = [
    { l: '路过一棵开花的树，带了几片花瓣，慢慢飘到你这边。' },
    { l: '风里带着几片花瓣，顺手朝你这边撒了过去。' },
    { l: '看见几片花瓣落下，觉得很好看，撒了几片到你这边。' }
  ];

  function petalShow(cid, force, mine) {
    if (!layer) { try { mount(); } catch (e) {} }
    if (!layer) return false;
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    if (!cid) return false;
    if (!mine && !force && (!petalOn(cid) || !toyReady('petal', cid))) return false;
    if (!mine && (XZ.isGroup && XZ.isGroup(cid))) return false;
    noteAt('xz-petal-gap-at', cid);
    var merge = false;
    if (mine) {
      merge = (now() - (manualAt.petal || 0)) < MERGE_MS;
      manualAt.petal = now();
    }
    var ly = layer;
    var n = merge ? 2 : (5 + rand(3));   /* 5~7 片花瓣 */
    for (var i = 0; i < n; i++) {
      (function (k) {
        later(function () {
          if (!ly || layer !== ly) return;
          spawnPetal({ x: mine ? (60 + Math.random() * 30) : (6 + Math.random() * 32) });
        }, k * 230);
      })(i);
    }
    whisper(mine ? '你飘的' : (taWord(cid) + ' 飘的'), !!mine);
    if (merge) return true;
    try {
      var w = taWord(cid);
      if (mine) {
        XZ.push('system', '你朝这边撒了几片花瓣，慢慢飘了过去。', { toy: 'sparks', spark: 'petal', mine: true }, cid);
        if (XZ.touch) XZ.touch();
      } else {
        var pline = sparkWhy('petal', cid, PETAL_WHY);
        XZ.push('system', w + ' ' + pline, { toy: 'sparks', spark: 'petal' }, cid);
        if (XZ.touch) XZ.touch();
      }
    } catch (e) {}
    return true;
  }

  /* ===================== 飞吻（2026-12-24） =====================
     小爱心沿一条抛物线从一侧飞到另一侧，配一声「啵」（XZ.sound.kiss）。
     外层 WAAPI 走弧线，内层轻微脉动；主心后面跟两枚小一点的尾随心。 */
  function spawnKissArc(dir, scale) {
    if (!layer) return;
    var lr = layer.getBoundingClientRect();
    var w = lr.width || 400, h = lr.height || 700;
    var fromLeft = dir !== 'mine';
    var sx = w * (fromLeft ? 0.16 : 0.84);
    var ex = w * (fromLeft ? 0.84 : 0.16);
    var sy = h * 0.64, ey = h * 0.58;
    var cx = w * 0.5, cy = h * 0.26;
    function pt(t) {
      var u = 1 - t;
      return { x: u * u * sx + 2 * u * t * cx + t * t * ex, y: u * u * sy + 2 * u * t * cy + t * t * ey };
    }
    var el = document.createElement('span');
    el.className = 'cx-ks' + (scale < 0.9 ? ' is-trail' : '');
    el.setAttribute('aria-hidden', 'true');
    el.style.left = Math.round(sx) + 'px';
    el.style.top = Math.round(sy) + 'px';
    el.style.width = '24px';
    el.style.height = '24px';
    el.innerHTML = '<span class="cx-ks-in">' + HEART_SVG + '</span>';
    layer.appendChild(el);
    var inner = el.firstChild;
    var gone = false;
    function kill() {
      if (gone) return;
      gone = true;
      if (el.parentNode) el.parentNode.removeChild(el);
    }
    var rm = reduceMotion();
    if (typeof el.animate === 'function') {
      try {
        var an;
        if (rm) {
          an = el.animate([
            { opacity: 0, transform: 'translate3d(0,6px,0) scale(.85)' },
            { opacity: .92, transform: 'none', offset: .28 },
            { opacity: .92, offset: .74 },
            { opacity: 0, transform: 'translate3d(0,-14px,0) scale(.95)' }
          ], { duration: 1400, easing: 'ease-out', fill: 'forwards' });
        } else {
          var ts = [0, 0.12, 0.32, 0.55, 0.78, 1];
          var frames = ts.map(function (t) {
            var p = pt(t);
            var op = t === 0 ? 0 : (t === 1 ? 0 : 0.94);
            var sc = (t === 0 ? 0.5 : t === 0.12 ? 0.95 : t === 0.55 ? 1.08 : t === 1 ? 0.84 : 0.98) * scale;
            var rot = (fromLeft ? 1 : -1) * (-10 + t * 26);
            return {
              opacity: op,
              transform: 'translate3d(' + Math.round(p.x - sx) + 'px,' + Math.round(p.y - sy) + 'px,0) scale(' +
                sc.toFixed(3) + ') rotate(' + rot.toFixed(1) + 'deg)'
            };
          });
          an = el.animate(frames, { duration: 1250 + rand(220), easing: 'cubic-bezier(.32,.06,.36,1)', fill: 'forwards' });
        }
        try { an.onfinish = kill; } catch (e) {}
        el.style.animation = 'none';
        if (inner && !rm && typeof inner.animate === 'function') {
          try {
            inner.animate([
              { transform: 'scale(.92)' },
              { transform: 'scale(1.06)', offset: .5 },
              { transform: 'scale(.96)' }
            ], { duration: 520, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
            inner.style.animation = 'none';
          } catch (e) {}
        } else if (inner) {
          try { inner.style.animation = 'none'; } catch (e) {}
        }
      } catch (e) {}
    }
    later(kill, 2300);
  }

  var KISS_WHY = [
    { l: '隔着屏幕朝你飞了个吻，记得接住。' },
    { l: '忽然想亲你一下，只好把吻折成弧线飞过来。' },
    { l: '心里软了一下，朝你这边飞了个轻轻的吻。' }
  ];

  function kissShow(cid, force, mine) {
    if (!layer) { try { mount(); } catch (e) {} }
    if (!layer) return false;
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    if (!cid) return false;
    if (!mine && !force && (!kissOn(cid) || !toyReady('kiss', cid))) return false;
    if (!mine && (XZ.isGroup && XZ.isGroup(cid))) return false;
    noteAt('xz-kiss-gap-at', cid);
    var merge = false;
    if (mine) {
      merge = (now() - (manualAt.kiss || 0)) < MERGE_MS;
      manualAt.kiss = now();
    }
    var ly = layer;
    try { if (XZ.sound && XZ.sound.kiss) XZ.sound.kiss(0.9); } catch (e) {}
    spawnKissArc(mine ? 'mine' : '', 1);
    if (!merge) {
      later(function () { if (ly && layer === ly) spawnKissArc(mine ? 'mine' : '', 0.58); }, 130);
      later(function () { if (ly && layer === ly) spawnKissArc(mine ? 'mine' : '', 0.42); }, 250);
    }
    whisper(mine ? '你飞的' : (taWord(cid) + ' 飞的'), !!mine);
    if (merge) return true;
    try {
      var w = taWord(cid);
      if (mine) {
        XZ.push('system', '你朝这边飞了一个吻，轻轻落了过去。', { toy: 'sparks', spark: 'kiss', mine: true }, cid);
        if (XZ.touch) XZ.touch();
      } else {
        var kline = sparkWhy('kiss', cid, KISS_WHY);
        XZ.push('system', w + ' ' + kline, { toy: 'sparks', spark: 'kiss' }, cid);
        if (XZ.touch) XZ.touch();
      }
    } catch (e) {}
    return true;
  }

  /* ---------- 触发闸 ---------- */
  function autoGate(cid) {
    if (!layer || !cid) return false;
    if (XZ.isGroup && XZ.isGroup(cid)) return false;
    if (typeof navigator !== 'undefined' && navigator.webdriver) return false;
    if (document.hidden) return false;
    return true;
  }

  /* 各自独立的间隔：隔 gapMin 分钟掷一次 pct，中了才放（没掷中这一拍就空过）。 */
  function plumb(kind) {
    var gapKey = 'xz-' + kind + '-gap-at';
    function gapOf(cid) {
      if (kind === 'heart') return heartGap(cid);
      if (kind === 'fire') return fireGap(cid);
      if (kind === 'star') return starGap(cid);
      if (kind === 'petal') return petalGap(cid);
      return kissGap(cid);
    }
    function pctOf(cid) {
      if (kind === 'heart') return heartPct(cid);
      if (kind === 'fire') return firePct(cid);
      if (kind === 'star') return starPct(cid);
      if (kind === 'petal') return petalPct(cid);
      return kissPct(cid);
    }
    function onOf(cid) {
      var on = kind === 'heart' ? heartOn(cid) : kind === 'fire' ? fireOn(cid)
        : kind === 'star' ? starOn(cid) : kind === 'petal' ? petalOn(cid) : kissOn(cid);
      return on && toyReady(kind, cid);
    }
    function showOf(cid) {
      return kind === 'heart' ? heartShow : kind === 'fire' ? fireShow
        : kind === 'star' ? starShow : kind === 'petal' ? petalShow : kissShow;
    }
    var entryP = kind === 'heart' ? ENTRY_H : kind === 'fire' ? ENTRY_F
      : kind === 'star' ? ENTRY_S : kind === 'petal' ? ENTRY_P : ENTRY_K;
    var t = 0;
    function schedule(ms) {
      if (t) { cancel(t); t = 0; }
      if (!layer) return;
      var cid = XZ.contactId && XZ.contactId();
      if (!cid || (XZ.isGroup && XZ.isGroup(cid))) return;
      if (!onOf(cid)) return;
      var gap = gapOf(cid);
      if (!gap) return;
      var gapMs = gap * 60000;
      var since = now() - lastAt(gapKey, cid);
      var wait = Math.max(ms == null ? 0 : ms, gapMs - Math.max(0, since));
      if (wait < 5000) wait = 5000;
      wait += Math.random() * gapMs * .25;
      t = setTimeout(function () {
        t = 0;
        if (!layer) return;
        if (document.hidden) { schedule(); return; }
        var c2 = XZ.contactId && XZ.contactId();
        if (c2 && onOf(c2) && gapOf(c2) && Math.random() * 100 < pctOf(c2)) {
          noteAt(gapKey, c2);
          showOf(c2)(c2);
        }
        schedule();
      }, wait);
    }
    /* 进聊天页那一拍的小概率彩蛋：与吹泡泡的 entryMaybe 同一口（间隔先过闸）。 */
    function entry() {
      if (!layer) return;
      var cid = XZ.contactId && XZ.contactId();
      if (!autoGate(cid)) return;
      if (!onOf(cid)) return;
      var gap = gapOf(cid);
      if (!gap) return;
      if (now() - lastAt(gapKey, cid) < gap * 60000) return;
      if (Math.random() > entryP) return;
      later(function () {
        if (!layer) return;
        /* 到点复查（2026-12-07 复查触发逻辑时补）：进页后这几秒里页面被切后台、
           或开关/间隔被改掉，就别再放——不然后台白落一条「撒了一把爱心」，
           回来只看见消息看不见特效。 */
        if (document.hidden) return;
        var c2 = XZ.contactId && XZ.contactId();
        if (!c2 || c2 !== cid) return;
        if (!onOf(c2) || !gapOf(c2)) return;
        noteAt(gapKey, c2);
        showOf(c2)(c2);
      }, 5000 + Math.random() * 7000);
    }
    return { schedule: schedule, entry: entry, timer: function () { return t; }, stop: function () { cancel(t); t = 0; } };
  }
  var plumH = plumb('heart');
  var plumF = plumb('fire');
  var plumS = plumb('star');
  var plumP = plumb('petal');
  var plumK = plumb('kiss');

  /* TA 回话那一拍（core.js XZ.push 接线）：掷一次，先挑一种再掷它的概率；
     同一种 8 分钟内最多由消息触发一回。正在看的这本才演（层只挂当前会话）。 */
  function onTaMsg(cid) {
    if (!autoGate(cid)) return;
    if (cid !== ((XZ.contactId && XZ.contactId()) || '')) return;
    /* 五月色等概率挑一种（旧口径先 heart/fire，再以 25% 概率换成三种新动画，
       既保住既有量具里 Math.random=.4 的确定性，也让新三种回话那一路能触发）。 */
    var kind = Math.random() < .5 ? 'heart' : 'fire';
    var pickNew = Math.random();
    if (pickNew < .25) kind = pickNew < .0833 ? 'star' : (pickNew < .1667 ? 'petal' : 'kiss');
    if (!toyReady(kind, cid)) return;
    /* 间隔拨 0＝从不放（与「隔多久掷一次」那格的说明同一把尺）：两路一起停。 */
    var kindGap = kind === 'heart' ? heartGap(cid)
      : kind === 'fire' ? fireGap(cid)
      : kind === 'star' ? starGap(cid)
      : kind === 'petal' ? petalGap(cid) : kissGap(cid);
    if (!kindGap) return;
    /* 烟花回话那一路也认「至少隔这么久」（2026-12-18 用户：「放烟花频率过高」）：
       上一版只有 8 分钟冷却，聊得密时几乎每几分钟就能放一发；现在要距上一发烟花
       过了 fireGapMin 分钟，回话那一拍才有资格再掷。爱心照旧。
       新三种（2026-12-24）同样认间隔，免得回话连着来。 */
    if (kind === 'fire' && now() - lastAt('xz-fire-gap-at', cid) < kindGap * 60000) return;
    if (kind !== 'heart' && kind !== 'fire' && now() - lastAt('xz-' + kind + '-gap-at', cid) < kindGap * 60000) return;
    var msgKey = 'xz-' + kind + '-msg-at';
    if (now() - lastAt(msgKey, cid) < MSG_COOL) return;
    var pct = kind === 'heart' ? heartPct(cid)
      : kind === 'fire' ? firePct(cid)
      : kind === 'star' ? starPct(cid)
      : kind === 'petal' ? petalPct(cid) : kissPct(cid);
    if (pct <= 0) return;
    var onOk = kind === 'heart' ? heartOn(cid)
      : kind === 'fire' ? fireOn(cid)
      : kind === 'star' ? starOn(cid)
      : kind === 'petal' ? petalOn(cid) : kissOn(cid);
    if (!onOk) return;
    if (Math.random() * 100 >= pct) return;
    noteAt(msgKey, cid);
    (kind === 'heart' ? heartShow : kind === 'fire' ? fireShow : kind === 'star' ? starShow : kind === 'petal' ? petalShow : kissShow)(cid);
  }

  /* 设置面板改完分钟数/概率后重排。 */
  function refresh() {
    if (!layer) return;
    plumH.schedule();
    plumF.schedule();
    plumS.schedule();
    plumP.schedule();
    plumK.schedule();
  }

  function mount(root) {
    leave();
    var cx = (root && root.querySelector) ? root.querySelector('.view.cx') : document.querySelector('.view.cx');
    if (!cx) return false;
    layer = document.createElement('div');
    layer.className = 'cx-sparks';
    cx.appendChild(layer);
    plumH.schedule(40000 + Math.random() * 80000);
    plumF.schedule(90000 + Math.random() * 120000);
    plumS.schedule(65000 + Math.random() * 100000);
    plumP.schedule(100000 + Math.random() * 120000);
    plumK.schedule(110000 + Math.random() * 130000);
    plumH.entry();
    plumF.entry();
    plumS.entry();
    plumP.entry();
    plumK.entry();
    return true;
  }
  function leave() {
    clearTimers();
    plumH.stop();
    plumF.stop();
    plumS.stop();
    plumP.stop();
    plumK.stop();
    if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
    layer = null;
  }

  XZ.Sparks = {
    mount: mount,
    leave: leave,
    /* 强制口：hearts(cid[,force[,mine]]) / firework(cid[,force[,mine]]) /
       stars / petals / kiss（2026-12-24 三种新动画同一副口）。
       force＝绕过权限与间隔（设置里「试一下」/量具）；mine＝我自己放的
       （「我的小册」用：从你这一侧出、你的口吻落行，不认权限/群聊闸）。 */
    hearts: heartShow,
    firework: fireShow,
    stars: starShow,
    petals: petalShow,
    kiss: kissShow,
    onTaMsg: onTaMsg,
    heartGap: heartGap,
    fireGap: fireGap,
    starGap: starGap,
    petalGap: petalGap,
    kissGap: kissGap,
    heartPct: heartPct,
    firePct: firePct,
    starPct: starPct,
    petalPct: petalPct,
    kissPct: kissPct,
    heartOn: heartOn,
    fireOn: fireOn,
    starOn: starOn,
    petalOn: petalOn,
    kissOn: kissOn,
    refresh: refresh,
    /* 揉精神体（ta-rua.js）的小爱心共用同一条 WAAPI 漂浮路。 */
    floatHeart: floatHeart,
    /* 量具用：层里活着的爱心/火星/星星/花瓣/飞吻残渣计数。 */
    count: function () {
      return layer ? layer.querySelectorAll('.cx-ht,.cx-fw-shell,.cx-fw-sp,.cx-fw-flash,.cx-st,.cx-pt,.cx-ks').length : 0;
    },
    heartCount: function () { return layer ? layer.querySelectorAll('.cx-ht').length : 0; },
    starCount: function () { return layer ? layer.querySelectorAll('.cx-st').length : 0; },
    petalCount: function () { return layer ? layer.querySelectorAll('.cx-pt').length : 0; },
    kissCount: function () { return layer ? layer.querySelectorAll('.cx-ks').length : 0; }
  };
})();
