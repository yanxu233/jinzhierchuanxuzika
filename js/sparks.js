/* ===========================================================
   序字卡 · 爱心与烟花（js/sparks.js）
   ------------------------------------------------------------
   聊天页上的另一层「TA 来的一点小心意」，与吹泡泡同一族、同一层位：
     · 爱心：TA 那一侧（左）撒一串小爱心，慢慢往上飘；
     · 烟花：一枚小火点从底边升到半空炸开，散一圈带色的火星（每发掷一色：
       暖金／玫红／青蓝／紫藤／薄荷绿），一次连放两三发。
   两种都只做视觉＋聊天里一条带原因的系统消息，不做小游戏。

   两路触发（2026-12-07 用户「爱心和烟花特效，联系人可以随机概率触发」）：
     · 各自独立间隔：隔 heartGapMin / fireGapMin 分钟掷一次 heartPct / firePct，
       中了才放（没有「自己飘」的回落——没掷中就是这一拍什么都不发生）；
     · TA 回话那一拍：XZ.push(from='ta') 落库时掷一次（onTaMsg，core.js 接线），
       同一种 8 分钟内最多由消息触发一回，免得连着回话连着放。

   ⚠ 层与层级同吹泡泡：.cx-sparks 是 .view.cx 的绝对定位子节点，z-index:1、
      pointer-events:none——特效只演给人看，谁也点不到它，消息照旧能滚。
   ⚠ 只在单聊触发：群里没有单独的「TA」（与吹泡泡/纸飞机同一把尺）。
   ⚠ navigator.webdriver 里自动那两路都不掷（ambient／onTaMsg）：
      几十支量具在数聊天消息条数，随机插系统行会假红；量具要量就直调
      hearts(cid,true)／firework(cid,true)（force 口，不做 webdriver 拦）。
   ⚠ 爱心的上升/摆动复用泡泡那两套 keyframes（xz-bub-rise/xz-bub-sway），
      外层管升、内层管摆，两套 transform 必须分节点（与泡泡同一条铁律）。
   ⚠ 烟花的升空与炸开走 WAAPI（el.animate，paper.js 同款）：炸点、火星
      全按当时的层几何现算；每个节点都挂兜底钟，不许残渣挂在层里。
   ⚠ 权限中心两行「TA 放爱心」（heartTa／heartTaOn）与「TA 放烟花」
     （fireTa／fireTaOn）；间隔与概率按人存 behaviorOf(cid)。
   ============================================================ */
(function () {
  'use strict';
  var XZ = window.XZ;
  if (!XZ) return;

  var MSG_COOL = 8 * 60000;   /* 消息触发那一路：同一种放完最少隔这么久 */
  var GAP_DEF_H = 60;         /* 出厂「隔多久掷一次爱心」分钟（2026-12-16 由 15 放宽） */
  var GAP_DEF_F = 90;         /* 出厂「隔多久掷一次烟花」分钟（2026-12-18 曾试 240 太离奇，调回 90） */
  var PCT_DEF_H = 15;         /* 出厂「掷中就放爱心」概率（2026-12-16 由 30 下调） */
  var PCT_DEF_F = 10;         /* 出厂「掷中就放烟花」概率（2026-12-18 调回 10） */
  var ENTRY_H = 0.07;         /* 进聊天页那一拍的小概率彩蛋：爱心 */
  var ENTRY_F = 0.05;         /* 进聊天页那一拍的小概率彩蛋：烟花 */

  var layer = null;
  var timers = [];            /* 本层的所有钟（挂载/收起成对，离开全清） */
  /* 我自己连点同一行时的合流（2026-12-07）：1.2 秒里再点一次只补几颗，
     不再叠一整捧、也不再落第二条系统行（两条「你放的」小条会压在同一格）。 */
  var MERGE_MS = 1200;
  var manualAt = { heart: 0, fire: 0 };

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
      XZ.push('system', w + ' ' + sparkWhy(tag === 'fire' ? 'fire' : 'heart', cid, lines), { toy: 'sparks', spark: tag }, cid);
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
    var isHeart = kind === 'heart';
    function gapOf(cid) { return isHeart ? heartGap(cid) : fireGap(cid); }
    function pctOf(cid) { return isHeart ? heartPct(cid) : firePct(cid); }
    function onOf(cid) { return (isHeart ? heartOn(cid) : fireOn(cid)) && toyReady(isHeart ? 'heart' : 'fire', cid); }
    function showOf(cid) { return isHeart ? heartShow : fireShow; }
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
      if (Math.random() > (isHeart ? ENTRY_H : ENTRY_F)) return;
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

  /* TA 回话那一拍（core.js XZ.push 接线）：掷一次，先挑一种再掷它的概率；
     同一种 8 分钟内最多由消息触发一回。正在看的这本才演（层只挂当前会话）。 */
  function onTaMsg(cid) {
    if (!autoGate(cid)) return;
    if (cid !== ((XZ.contactId && XZ.contactId()) || '')) return;
    var kind = Math.random() < .5 ? 'heart' : 'fire';
    if (!toyReady(kind, cid)) return;
    /* 间隔拨 0＝从不放（与「隔多久掷一次」那格的说明同一把尺）：两路一起停。 */
    var kindGap = kind === 'heart' ? heartGap(cid) : fireGap(cid);
    if (!kindGap) return;
    /* 烟花回话那一路也认「至少隔这么久」（2026-12-18 用户：「放烟花频率过高」）：
       上一版只有 8 分钟冷却，聊得密时几乎每几分钟就能放一发；现在要距上一发烟花
       过了 fireGapMin 分钟，回话那一拍才有资格再掷。爱心照旧。 */
    if (kind === 'fire' && now() - lastAt('xz-fire-gap-at', cid) < kindGap * 60000) return;
    var msgKey = 'xz-' + kind + '-msg-at';
    if (now() - lastAt(msgKey, cid) < MSG_COOL) return;
    var pct = kind === 'heart' ? heartPct(cid) : firePct(cid);
    if (pct <= 0) return;
    if (kind === 'heart' ? !heartOn(cid) : !fireOn(cid)) return;
    if (Math.random() * 100 >= pct) return;
    noteAt(msgKey, cid);
    (kind === 'heart' ? heartShow : fireShow)(cid);
  }

  /* 设置面板改完分钟数/概率后重排。 */
  function refresh() {
    if (!layer) return;
    plumH.schedule();
    plumF.schedule();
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
    plumH.entry();
    plumF.entry();
    return true;
  }
  function leave() {
    clearTimers();
    plumH.stop();
    plumF.stop();
    if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
    layer = null;
  }

  XZ.Sparks = {
    mount: mount,
    leave: leave,
    /* 强制口：hearts(cid[,force[,mine]]) / firework(cid[,force[,mine]])。
       force＝绕过权限与间隔（设置里「试一下」/量具）；mine＝我自己放的
       （「我的小册」用：从你这一侧出、你的口吻落行，不认权限/群聊闸）。 */
    hearts: heartShow,
    firework: fireShow,
    onTaMsg: onTaMsg,
    heartGap: heartGap,
    fireGap: fireGap,
    heartPct: heartPct,
    firePct: firePct,
    heartOn: heartOn,
    fireOn: fireOn,
    refresh: refresh,
    /* 揉精神体（ta-rua.js）的小爱心共用同一条 WAAPI 漂浮路。 */
    floatHeart: floatHeart,
    /* 量具用：层里活着的爱心/火星残渣计数。 */
    count: function () {
      return layer ? layer.querySelectorAll('.cx-ht,.cx-fw-shell,.cx-fw-sp,.cx-fw-flash').length : 0;
    },
    heartCount: function () { return layer ? layer.querySelectorAll('.cx-ht').length : 0; }
  };
})();
