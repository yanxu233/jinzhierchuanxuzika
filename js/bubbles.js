/* ===========================================================
   序字卡 · 吹泡泡（js/bubbles.js）
   ------------------------------------------------------------
   聊天页上的一层「肥皂泡」小玩具，两副样子共用一套泡泡：
     · 随机飘（平时）：进聊天页偶尔飘两三个，间隔几分钟也会自己飘一串；
       戳破有轻响，不弹任何面板、不进账。
     · 小游戏：抽屉「其他功能 → 吹泡泡」点开一局 20 秒，泡泡从底边往上冒，
       戳破一个记一分；结束时报本局与最好成绩（最好成绩记本机）。

   它是一层 .cx-bubbles：绝对定位铺满 .view.cx，z-index 压在消息之上、
   底栏（z2）与顶栏（z5）之下——泡泡从底边升起时先藏在底栏后面，
   冒出来才看得见；泡泡自己 pointer-events:auto，其余地方照旧能滚消息。

   ⚠ 名字别跟 settings.bubbles 混：那一枚是「TA 一次回几条消息」，
      这里的开关是 settings.bubToy.on（本机全局，不分联系人）。
   ⚠ TA 吹泡泡（2026-12-05）：平时偶尔飘的那几串按 taBubPct 改由 TA 吹，
      泡泡落在左侧、聊天里落一条系统消息；开关是权限中心「TA 吹泡泡」（taBubOn）。
      自动那一路在 navigator.webdriver 里不掷（量具要数消息条数，随机插行会假红）。
   ⚠ 我吹一串（2026-12-07）：meBlow——聊天里点自己那枚头像，白气与泡泡从右边来，
      聊天里落一条系统消息；手动口，不看开关与间隔。
   ⚠ 多久飘一次（2026-12-06）：settings.byCid[cid].bubGapMin 分钟（0＝从不），
      上一次真飘的时刻记在本机 localStorage['xz-bub-gap-at']，换页重进也不会提前冒；
      设置面板改完调 XZ.Bubbles.refresh() 重排。TA 吹时同时说明原因（TA_WHY）。
   ⚠ 泡泡死在动画上：外层管上升、内层管左右摆，两套 transform 必须分层，
      别挤在同一个节点上（挤在一起会互相覆盖，泡泡只剩一半动作）。
   ⚠ 戳破时先把上升动画冻在当前帧再收节点：直接删会让泡泡「跳回底边」一瞬。
   ⚠ 音效只走 XZ.sound.bubblePop / XZ.sound.blow——2027-01-02 起归「吹泡泡声」
      （sounds.bubble）自己那一本账：静音总闸、后台静默、吹泡泡开关都在 sound.js
      统一拦；不跟按钮音的开关/音量/随天气连坐，这里不另建 Audio。
   ============================================================ */
(function () {
  'use strict';
  var XZ = window.XZ;
  if (!XZ) return;

  var GAME_MS = 60000;          /* 一局 1 分钟 */
  var BEST_KEY = 'xz-bub-best'; /* 最好成绩只记本机，不进存档、不随导出走（按联系人另记一格） */
  var MAX_ALIVE = 14;
  var TA_PCT = 4;              /* 出厂「换他吹」概率（按人可调，落 taBubPct；2026-12-16 由 15 下调） */
  var GAP_DEF = 60;             /* 出厂「隔多久才飘一次」分钟（按人可调，落 bubGapMin；2026-12-16 由 30 放宽） */
  var SHOW_PCT = 35;           /* 出厂「到点这一回真飘」概率（按人可调，落 bubPct；2026-12-18 加，100＝保持原行为） */
  var ENTRY_PCT = 0.015;         /* 进聊天页那一拍的小概率彩蛋（2026-12-16 由 8% 下调） */
  var GAP_KEY = 'xz-bub-gap-at';/* 上一次真飘泡泡的时刻；按联系人各记一格（本机全局存储） */
  /* 吹泡泡小游戏难度（2026-12-23 用户：「打雪仗和吹泡泡功能都无法设置难度。那完全是我在碾压」）：
     四档按人记在 byCid.bubDiff（出厂 normal）。难度越高 TA 伸指头戳得越勤、泡泡冒得越密、升得越快；
     平时自己飘的那一路不受它管。 */
  var DIFF_ORDER = ['easy', 'normal', 'hard', 'hell'];
  var BUB_DIFFS = {
    easy:   { key: 'easy',   name: '简单', taMin: 6000, taMax: 9000,  spawnMul: 1.15, durMul: 1.15 },
    normal: { key: 'normal', name: '普通', taMin: 1400, taMax: 2400,  spawnMul: 1,    durMul: 1 },
    hard:   { key: 'hard',   name: '困难', taMin: 750,  taMax: 1250,  spawnMul: .85,  durMul: .88 },
    hell:   { key: 'hell',   name: '地狱', taMin: 320,  taMax: 620,   spawnMul: .7,   durMul: .78 }
  };

  var layer = null, cxEl = null;
  var hud = null, hudN = null, hudT = null, hudTa = null, hudTv = null, hudTaSep = null, endEl = null;
  var game = null;              /* {score,endAt,spawnT,tt,alive:Set} */
  var ambTimer = 0;
  var pendingStart = false;
  var best = 0;

  function now() { return Date.now(); }
  function rand(n) { return Math.floor(Math.random() * n); }
  function pick(a) { return a[rand(a.length)]; }

  /* 出厂开：用户可以在抽屉那行长按关掉（只关「平时自己飘」，手动开局不受影响）。 */
  function on() {
    var s = (XZ.data && XZ.data.settings) || {};
    var c = s.bubToy;
    return !(c && c.on === false);
  }
  /* 这一册有没有可抽的句子：整册关着/全句关掉且没自添＝空，自动吹泡泡直接停手。 */
  function hasCopy(cid) {
    try { return !XZ.toyHas || XZ.toyHas('bubble', cid); } catch (e) { return true; }
  }
  /* TA 吹泡泡（2026-12-05）：平时偶尔飘的那几串，按概率改由 TA 吹。
     开关是权限中心「TA 吹泡泡」（settings.byCid[cid].taBubOn，出厂开），
     概率是 taBubPct（按人各记，出厂 15）。群聊不吹——群里没有单独的「TA」。 */
  function taWord(cid) { return XZ.taWordOf ? XZ.taWordOf(cid) : 'TA'; }
  function taOn(cid) {
    try { if (XZ.permOn) return !!XZ.permOn('bubTa', cid); } catch (e) {}
    try { return (XZ.settingsOf(cid) || {}).taBubOn !== false; } catch (e) { return true; }
  }
  function taPct(cid) {
    var v = NaN;
    try { v = Number((XZ.settingsOf(cid) || {}).taBubPct); } catch (e) { v = NaN; }
    return isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : TA_PCT;
  }
  /* 隔多久才飘一次（2026-12-06 用户：「联系人吹泡泡有点频繁了，需要可以调触发频率」）：
     按这一位各记一条分钟数，0＝从不飘（TA 吹也一起停）。默认 30 分钟——
     旧口径是每 3~9 分钟就飘一串（后改 15 分钟仍偏密），2026-12-15 再调到 30。 */
  function gapMin(cid) {
    var v = NaN;
    try { v = Number((XZ.settingsOf(cid) || {}).bubGapMin); } catch (e) { v = NaN; }
    return isFinite(v) ? Math.max(0, Math.min(240, Math.round(v))) : GAP_DEF;
  }
  /* 到点后这一回真不真飘（2026-12-18，落 bubPct，0~100；出厂 100=每回都飘）。 */
  function showPct(cid) {
    var v = NaN;
    try { v = Number((XZ.settingsOf(cid) || {}).bubPct); } catch (e) { v = NaN; }
    return isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : SHOW_PCT;
  }
  /* 吹泡泡难度：按人记一格 bubDiff（easy／normal／hard／hell），读不到就退回 normal。 */
  function diffOf(cid) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    var v = '';
    try {
      var s = XZ.settingsOf ? XZ.settingsOf(cid) : ((XZ.data && XZ.data.settings && XZ.data.settings.byCid && XZ.data.settings.byCid[cid]) || {});
      v = s && s.bubDiff;
    } catch (e) { v = ''; }
    return BUB_DIFFS[v] ? v : 'normal';
  }
  function diffCfg(cid) { return BUB_DIFFS[diffOf(cid)]; }
  function diffName(cid) { return diffCfg(cid).name; }
  function curDiffCfg() { return (game && game.diff) || diffCfg(); }
  function paintDiffBtn() {
    if (!hud) return;
    var db = hud.querySelector('.cx-bub-diff');
    if (db) db.textContent = '难度·' + ((game && game.diff && game.diff.name) || diffName());
  }
  function applyGameDiff(level) {
    if (game) {
      var cfg = BUB_DIFFS[level] || BUB_DIFFS.normal;
      game.diff = cfg;
      game.diffKey = cfg.key;
      if (game.taT) clearTimeout(game.taT);
      taPopLoop();
    }
    paintHud();
  }
  function setDiff(cid, level) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    if (!BUB_DIFFS[level]) level = 'normal';
    try {
      if (XZ.settingSet) XZ.settingSet(cid, 'bubDiff', level);
      else { XZ.data.settings.byCid = XZ.data.settings.byCid || {}; XZ.data.settings.byCid[cid] = XZ.data.settings.byCid[cid] || {}; XZ.data.settings.byCid[cid].bubDiff = level; }
      if (XZ.save) XZ.save();
    } catch (e) {}
    if (game && (!game.cid || game.cid === cid)) applyGameDiff(level);
    else paintDiffBtn();
    return level;
  }
  function cycleDiff(cid) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    var cur = diffOf(cid);
    var i = DIFF_ORDER.indexOf(cur);
    return setDiff(cid, DIFF_ORDER[(i < 0 ? 1 : i + 1) % DIFF_ORDER.length]);
  }
  function lastAt(cid) {
    try { return Number(localStorage.getItem(GAP_KEY + ':' + (cid || ''))) || 0; } catch (e) { return 0; }
  }
  function noteAt(cid) {
    try { localStorage.setItem(GAP_KEY + ':' + (cid || ''), String(now())); } catch (e) {}
  }
  function readBest() {
    try { var n = parseInt(localStorage.getItem(BEST_KEY) || '0', 10); return isFinite(n) && n > 0 ? n : 0; }
    catch (e) { return 0; }
  }
  function bestNow(cid) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    var n = 0;
    try { if (XZ.toyBest) n = XZ.toyBest('bubbles', cid); } catch (e) { n = 0; }
    if (!n) n = readBest();
    return n;
  }
  function writeBest(n, cid) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    try {
      if (XZ.toyBestSet) XZ.toyBestSet('bubbles', cid, n);
      if (n > best) best = n;
      if (n > readBest()) localStorage.setItem(BEST_KEY, String(n));
    } catch (e) {}
  }

  /* ---------- 泡泡本体 ---------- */
  /* 一层里能放几枚由调用方管；这里只负责画一枚、往上飘、到顶自己收。 */
  function spawnOne(o) {
    if (!layer) return null;
    o = o || {};
    var alive = game ? game.alive : null;
    if (alive && alive.size >= MAX_ALIVE) return null;
    var lr = layer.getBoundingClientRect();
    var h = lr.height || 600;
    var size = o.size || (26 + rand(20));
    var dur = o.dur || (5.6 + Math.random() * 2.6);
    var x = (o.x == null) ? (6 + Math.random() * 86) : o.x;   /* 左缘百分比，留 6% 不贴边 */
    var rise = h + size + 70;
    var sway = 2.6 + Math.random() * 2.4;
    var swayx = 5 + Math.random() * 9;
    var el = document.createElement('span');
    el.className = 'cx-bub' + (o.ta ? ' is-ta' : '');
    el.setAttribute('aria-hidden', 'true');
    el.style.left = x.toFixed(2) + '%';
    el.style.width = size + 'px';
    el.style.height = size + 'px';
    el.style.setProperty('--dur', dur.toFixed(2) + 's');
    el.style.setProperty('--rise', rise + 'px');
    el.style.setProperty('--sway', sway.toFixed(2) + 's');
    el.style.setProperty('--swayx', swayx.toFixed(1) + 'px');
    el.innerHTML = '<span class="cx-bub-in"></span>';
    var inner = el.firstChild;
    layer.appendChild(el);
    if (alive) alive.add(el);
    var gone = false;
    function kill() {
      if (gone) return;
      gone = true;
      if (alive) alive.delete(el);
      if (el.parentNode) el.parentNode.removeChild(el);
    }
    /* 2026-12-21（红米 K70 APK「吹泡泡永远看不见，烟花小纸条不受影响」）：
       上升与左右摆改由 WAAPI 驱动——系统开着「减少动画」时 muse.css 的全局
       CSS 闸会把 animation-duration 压成 0.001ms，纯 CSS 泡泡瞬间移到屏外再被
       animationend 收走；WAAPI 不受影响。没有 el.animate 的老内核仍走 CSS。 */
    var waOK = false;
    if (typeof el.animate === 'function') {
      try {
        var anim = el.animate([
          { transform: 'translate3d(0,0,0)' },
          { transform: 'translate3d(0,' + (-rise) + 'px,0)' }
        ], { duration: Math.max(1, dur) * 1000, easing: 'linear', fill: 'forwards' });
        el._wa = anim;
        el.style.animation = 'none';
        try { anim.onfinish = kill; } catch (e) {}
        waOK = true;
        if (inner) {
          try {
            var ian = inner.animate([
              { transform: 'translate3d(' + (-swayx) + 'px,0,0)' },
              { transform: 'translate3d(' + swayx + 'px,0,0)' }
            ], { duration: Math.max(1, sway) * 1000, easing: 'ease-in-out', iterations: Infinity, direction: 'alternate' });
            inner._wa = ian;
            inner.style.animation = 'none';
          } catch (e) {}
        }
      } catch (e) { waOK = false; }
    }
    if (!waOK) {
      el.addEventListener('animationend', function (e) {
        if (e.target === el) kill();
      });
    }
    /* 兜底钟：个别 WebView 不派 animationend，泡泡不许永远挂在层里。 */
    setTimeout(kill, dur * 1000 + 400);
    return el;
  }

  /* ---------- TA 吹一串（2026-12-05） ---------- */
  /* 左下角一句「TA 吹的」：2.5 秒自己收。泡泡层 pointer-events:none，不吃点击。
     right＝「我吹的」那一路（meBlow）：从小册右侧出，CSS .is-r 换边。 */
  function whisper(text, right) {
    if (!layer) return;
    /* 同一侧已经有小条挂着就往上错一行（同打雪仗气泡那类叠字）：连吹或两边同时吹时，
       两条都钉在 bottom:88 会完全叠死。左右两侧各算各的。 */
    var n = layer.querySelectorAll('.cx-bub-whisper' + (right ? '.is-r' : ':not(.is-r)')).length;
    var e = document.createElement('span');
    e.className = 'cx-bub-whisper' + (right ? ' is-r' : '');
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
    setTimeout(function () { if (e.parentNode) e.parentNode.removeChild(e); }, 2500);
  }
  /* 他为什么吹（2026-12-06 用户：「缺少冒泡泡和原因」）：
     一句原因进聊天里的系统消息，别只报「TA 吹了一串」不讲为什么。 */
  /* 2026-12-07 用户：「还可以加文案 幸福到冒泡泡 之类的，随机触发」——
     原因池分两摞：安静的时候（闷/风/想事/茶）与心里正好的时候（幸福/小开心/
     晒太阳/哼歌/收到消息）。两摞混在同一个池子里掷，泡泡照旧从那侧飘来，
     只是聊天里那句话的语气会换着来。⚠ 每句都要带「吹」与「泡泡」：
     _smoke_bubbles 按 /吹/ 断言，别让新句子漏了这两个字。 */
  var TA_WHY = [
    { l: '一个人在窗边坐着有点闷，吹了几个泡泡玩，几个飘到你这边。' },
    { l: '窗边的风很轻，他顺手吹了一串泡泡，慢慢飘到你这边。' },
    { l: '他在想事情，顺手吹了一串泡泡，慢慢飘了过来。' },
    { l: '刚喝完一盏茶，他对着窗外吹了几个泡泡。' },
    { l: '今天心情好得很，幸福到冒泡泡，吹了一串给你。' },
    { l: '刚遇上一件小小的好事，他乐得吹了一串泡泡。' },
    { l: '窗外太阳晒得正好，他舒服得吹了几个泡泡，慢慢飘过来。' },
    { l: '哼着歌的时候顺手吹了一串泡泡，心情轻快得很。' },
    { l: '刚看到你的消息，心里甜甜的，对着窗外吹了几个泡泡。' },
    { l: '夜里灯下有点困又有点开心，他吹了一串泡泡玩。' }
  ];
  /* 吹气的那一下（2026-12-06）：左下角一小团散开的白气，跟「TA 吹的」一起出现，
     读起来才像「他吹出来的」，不是凭空冒的泡泡。
     right＝「我吹」那一路（meBlow）：白气从右下角散开（CSS .is-r 换边换向）。 */
  function puff(right) {
    if (!layer) return;
    var n = document.createElement('span');
    n.className = 'cx-bub-puff' + (right ? ' is-r' : '');
    n.setAttribute('aria-hidden', 'true');
    layer.appendChild(n);
    if (typeof n.animate === 'function') {
      try {
        n.animate([
          { opacity: 0, transform: 'translate(0,3px) scale(.35)' },
          { opacity: .78, offset: .22 },
          { opacity: 0, transform: 'translate(' + (right ? -13 : 13) + 'px,-24px) scale(1.9)' }
        ], { duration: 900, easing: 'ease-out', fill: 'forwards' });
        n.style.animation = 'none';
      } catch (e) {}
    }
    setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 900);
  }
  /* 真吹一串：泡泡从他那一侧（左边）冒上来，聊天里同时落一条系统消息。
     这是**强制**口（不看概率、不看 webdriver）——概率闸在 taMaybe，量具直接调这一口。
     第二参 force＝手动预览（设置里「吹一串」）：绕过「平时偶尔飘」那枚全局开关，
     但**仍认这一行的权限**（taOn）与群聊闸；手动预览也算一次真冒，记 lastAt。
     群聊不吹：群里没有单独的「TA」；手动开局与别的玩具开着时也不插进来。 */
  function taBlow(cid, force) {
    if (!layer || game) return false;
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    if (!cid || (XZ.isGroup && XZ.isGroup(cid))) return false;
    if ((!force && (!on() || !hasCopy(cid))) || !taOn(cid)) return false;
    noteAt(cid);
    /* 这一批的 4~7 枚是错开 300ms 冒的：先把层记下来，切人／换页之后
       旧层的定时器别把泡泡冒到新会话里（系统消息已经落在旧会话）。 */
    var ly = layer;
    var w = taWord(cid);
    var n = 4 + rand(4);
    for (var i = 0; i < n; i++) {
      (function (k) {
        setTimeout(function () {
          if (!ly || layer !== ly || game) return;
          spawnOne({
            size: 22 + rand(20), dur: 7.2 + Math.random() * 3.4,
            x: 6 + Math.random() * 30, ta: true
          });
        }, k * 300);
      })(i);
    }
    whisper(w + ' 吹的');
    puff();
    /* 吹气的那一口呼气声（2026-12-07 用户：「也没有吹泡泡的声音」）：
       轻一档（.35），与我自己吹的同一枚音色——blow 内部自有闸（静音/触点音）。 */
    try { if (XZ.sound && XZ.sound.blow) XZ.sound.blow(.35, 800); } catch (e) {}
    /* 聊天里的系统消息（用户 2026-12-05：「没有设计聊天里的系统消息」／
       2026-12-06：「缺少冒泡泡和原因」）。每条都带一句原因。
       不弹通知、不进未读——他只是在窗边玩泡泡，喊你一声。 */
    try {
      var why = '';
      try { if (XZ.toyPick) why = XZ.toyPick('bubble', cid) || ''; } catch (e) {}
      if (!why) why = pick(TA_WHY).l;
      var line = w + ' ' + why;
      XZ.push('system', line, { toy: 'bubbles', bubTa: true }, cid);
      if (XZ.touch) XZ.touch();
    } catch (e) {}
    return true;
  }
  /* 我吹泡泡（2026-12-07 用户：「只能联系人吹泡泡，我自己不能吹泡泡」；
     同日追加「没有任何控制、也没有声音」）：改成**按住吹气**——
     按住（meBlowStart）就不停从右边冒、白气一团一团散、呼气声一口接一口；
     松手（meBlowEnd）收口，吹了几枚落一条系统消息。一口气上限 14 枚（肺活量）。
     入口＝聊天里点自己那枚头像开「吹泡泡」小册（app.js 接线）。
     手动口，不看「平时偶尔飘」的开关与间隔，一局在跑时不插。 */
  var meBlowing = null;   /* {cid, n, t1, t2, t3, ly}：一口气活着时的全部钟与计数 */
  var ME_BLOW_MAX = 14;   /* 一口气的肺活量：吹满自动收口 */
  function meBlowStart(cid) {
    if (!layer || game || meBlowing) return false;
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    if (!cid) return false;
    noteAt(cid);
    var ly = layer;
    meBlowing = { cid: cid, n: 0, t1: 0, t2: 0, t3: 0, ly: ly };
    whisper('你吹的', true);
    puff(true);
    /* 起息一口呼气声；还按着就一口接一口（blow 内部有自己的闸：静音/触点音开关）。 */
    var breath = function () {
      if (!meBlowing || meBlowing.ly !== layer) return;
      try { if (XZ.sound && XZ.sound.blow) XZ.sound.blow(.5, 1150); } catch (e) {}
      meBlowing.t3 = setTimeout(breath, 1250);
    };
    breath();
    var step = function () {
      if (!meBlowing || meBlowing.over || meBlowing.ly !== layer || game) { meBlowEnd(true); return; }
      if (meBlowing.n >= ME_BLOW_MAX) { meBlowEnd(true); return; }   /* 气吹满了，自动收口 */
      spawnOne({ size: 22 + rand(20), dur: 7.2 + Math.random() * 3.2, x: 60 + Math.random() * 30 });
      meBlowing.n++;
      meBlowing.t1 = setTimeout(step, 280 + rand(90));
    };
    step();
    meBlowing.t2 = setInterval(function () {
      if (!meBlowing || meBlowing.ly !== layer || game) { meBlowEnd(true); return; }
      puff(true);
    }, 520);
    return true;
  }
  /* 松手收口：吹到了就落一条系统消息（按枚数说，吹满 14 枚另有一句）。
     quiet＝层没了/局开跑这类被动收口：不落消息，免得幻影行。 */
  function meBlowEnd(quiet) {
    var b = meBlowing;
    if (!b) return 0;
    meBlowing = null;
    if (b.t1) clearTimeout(b.t1);
    if (b.t2) clearInterval(b.t2);
    if (b.t3) clearTimeout(b.t3);
    if (quiet || !b.n || b.ly !== layer || game) return b.n || 0;
    try {
      XZ.push('system',
        b.n >= ME_BLOW_MAX
          ? '你一口气吹了 ' + b.n + ' 枚泡泡，都快连成串了，慢慢飘了过去。'
          : '你吹了 ' + b.n + ' 枚泡泡，慢慢飘了过去。',
        { toy: 'bubbles', bubMe: true, n: b.n }, b.cid);
      if (XZ.touch) XZ.touch();
    } catch (e) {}
    return b.n;
  }
  /* 兼容口（量具/老调用）：按一下＝短吹一口，~1.6s 后自动收口。 */
  function meBlow(cid) {
    if (!meBlowStart(cid)) return false;
    setTimeout(function () { if (meBlowing) meBlowEnd(); }, 1600);
    return true;
  }
  /* 自动那一路：掷一次 taBubPct，中了才换他吹。
     ⚠ navigator.webdriver 里不掷：几十支量具都在数聊天消息条数，随机插一条系统行会假红。
     量具要量就临时把 webdriver 按成 false（_smoke_bubbles 这么做），或直接调 taBlow。 */
  function taMaybe(cid) {
    if (!layer || game || !on() || !hasCopy(cid) || !taOn(cid)) return false;
    if (typeof navigator !== 'undefined' && navigator.webdriver) return false;
    if (Math.random() * 100 >= taPct(cid)) return false;
    return taBlow(cid);
  }
  /* 自己飘那一串（没换成 TA 吹）也要在聊天里留一句（2026-12-24 用户：
     「联系人吹泡泡触发，在聊天里放了泡泡。但是聊天里没有系统消息，关于泡泡的」）。
     以前只有换他吹那一路落系统消息，没掷中时泡泡照样飘在聊天里、聊天记录却查无此事。
     这一摞只说「有泡泡飘过」不认作 TA 吹的（那一句带原因，走 taBlow／TA_WHY）。
     ⚠ 每句都要带「泡泡」：_smoke_bubbles 按 /泡泡/ 断言。 */
  var AMB_LINES = [
    '窗边飘来几个泡泡，慢慢飘了过去。',
    '几个泡泡从窗边飘过来，亮了一下又飘走了。',
    '空气里冒起几个泡泡，慢悠悠往上飘。',
    '风把几个泡泡送到窗边，在灯下打了个转。'
  ];
  /* 一次「该飘泡泡了」：先看这一串是不是 TA 吹的，不是就照旧自己飘两三个。
     2026-12-06：频率先过 bubGapMin（0＝从不），真飘了才记时刻。
     2026-12-24：没掷中「换他吹」时也落一条关于泡泡的系统消息（见 AMB_LINES）——
     只要聊天里真飘了泡泡，就有一行说明，不再「有泡泡没记录」。 */
  function ambientBatch() {
    if (!layer || game || !on()) return;
    var cid = XZ.contactId && XZ.contactId();
    if (!hasCopy(cid) || !gapMin(cid)) return;
    noteAt(cid);
    if (taMaybe(cid)) return;
    var ly = layer, n = 2 + rand(3);
    for (var i = 0; i < n; i++) {
      (function (k) {
        setTimeout(function () { if (!game && ly && layer === ly) spawnOne({ size: 20 + rand(22), dur: 8.5 + Math.random() * 4.5 }); }, k * 260);
      })(i);
    }
    try {
      if (!(typeof navigator !== 'undefined' && navigator.webdriver)) {
        XZ.push('system', pick(AMB_LINES), { toy: 'bubbles', bubAmb: true }, cid);
        if (XZ.touch) XZ.touch();
      }
    } catch (e) {}
  }

  /* TA 伸指头戳你刚吹的一个（2026-12-05「他在场」）：只在这一局里有，计他自己的账。 */
  function taPop() {
    if (!game || !layer) return false;
    var arr = [];
    game.alive.forEach(function (el) {
      if (el && el.parentNode && !el.classList.contains('is-pop')) arr.push(el);
    });
    if (!arr.length) return false;
    popBubble(arr[rand(arr.length)], true);
    return true;
  }
  /* TA 的节奏按难度：简单 6~9 秒、普通 1.4~2.4 秒、困难 0.75~1.25 秒、地狱 0.32~0.62 秒伸一次手。 */
  function taPopLoop() {
    if (!game) return;
    var cfg = game.diff || BUB_DIFFS.normal;
    game.taT = setTimeout(function () {
      if (!game) return;
      taPop();
      taPopLoop();
    }, cfg.taMin + Math.random() * (cfg.taMax - cfg.taMin));
  }
  function popBubble(el, byTa) {
    if (!el || !el.parentNode) return false;
    if (game) { if (byTa) game.ta = (game.ta || 0) + 1; else game.score++; paintHud(); }
    /* 冻住当前位置再收：外层上升、内层摆动都在这一拍停掉，泡泡不会跳回底边。
       WAAPI 的动画要先记住当前 transform 再 cancel（取消后回到无位移状态）。 */
    try {
      var cs = getComputedStyle(el), ci = el.firstChild ? getComputedStyle(el.firstChild) : null;
      var m = cs.transform, mi = ci ? ci.transform : '';
      if (el._wa) { try { el._wa.cancel(); } catch (e) {} el._wa = null; }
      var ch = el.firstChild;
      if (ch && ch._wa) { try { ch._wa.cancel(); } catch (e) {} ch._wa = null; }
      el.style.animation = 'none';
      if (m && m !== 'none') el.style.transform = m;
      if (ch && ci) {
        ch.style.animation = 'none';
        if (mi && mi !== 'none') ch.style.transform = mi;
      }
    } catch (e) {}
    /* 圈破：在同一位置放一枚扩散的细圈，300ms 自己收。 */
    try {
      var r = el.getBoundingClientRect(), lr = layer.getBoundingClientRect();
      var ring = document.createElement('span');
      ring.className = 'cx-bub-burst' + (byTa ? ' is-ta' : '');
      ring.style.left = (r.left - lr.left) + 'px';
      ring.style.top = (r.top - lr.top) + 'px';
      ring.style.width = r.width + 'px';
      ring.style.height = r.height + 'px';
      layer.appendChild(ring);
      if (typeof ring.animate === 'function') {
        try {
          ring.animate([
            { transform: 'scale(.55)', opacity: .95 },
            { transform: 'scale(1.85)', opacity: 0 }
          ], { duration: 340, easing: 'ease-out', fill: 'forwards' });
          ring.style.animation = 'none';
        } catch (e) {}
      }
      setTimeout(function () { if (ring.parentNode) ring.parentNode.removeChild(ring); }, 360);
      if (game) {
        var plus = document.createElement('span');
        plus.className = 'cx-bub-plus' + (byTa ? ' is-ta' : '');
        plus.textContent = byTa ? (XZ.taWordOf ? XZ.taWordOf() : 'TA') : '+1';
        plus.style.left = (r.left - lr.left + r.width / 2) + 'px';
        plus.style.top = (r.top - lr.top) + 'px';
        layer.appendChild(plus);
        if (typeof plus.animate === 'function') {
          try {
            plus.animate([
              { opacity: 0, transform: 'translate(-50%,-120%) scale(.9)' },
              { opacity: .9, transform: 'translate(-50%,-141%) scale(.93)', offset: .3 },
              { opacity: 0, transform: 'translate(-50%,-190%) scale(1)' }
            ], { duration: 600, easing: 'ease-out', fill: 'forwards' });
            plus.style.animation = 'none';
          } catch (e) {}
        }
        setTimeout(function () { if (plus.parentNode) plus.parentNode.removeChild(plus); }, 620);
      }
    } catch (e) {}
    el.classList.add('is-pop');
    try { if (XZ.sound && XZ.sound.bubblePop) XZ.sound.bubblePop(.9); } catch (e) {}
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 140);
    if (game && game.alive) game.alive.delete(el);
    return true;
  }

  /* ---------- 平时自己飘 ---------- */
  /* 排下一次（2026-12-06）：不再固定 3~9 分钟，而是按这一位的 bubGapMin
     「至少隔这么久」——期间换页／重进聊天页也不会提前冒（lastAt 记在本机）。
     0＝从不飘：直接不排钟；用户把分钟数改回来时 refresh() 会重排。 */
  function scheduleAmbient(ms) {
    if (ambTimer) { clearTimeout(ambTimer); ambTimer = 0; }
    if (!layer || !on()) return;
    var cid = XZ.contactId && XZ.contactId();
    if (!hasCopy(cid)) return;
    var gap = gapMin(cid);
    if (!gap) return;
    var gapMs = gap * 60000;
    var since = now() - lastAt(cid);
    var wait = Math.max(ms == null ? 0 : ms, gapMs - Math.max(0, since));
    if (wait < 5000) wait = 5000;
    wait += Math.random() * gapMs * .25;   /* 一点抖动，别整点就响 */
    ambTimer = setTimeout(function () {
      ambTimer = 0;
      if (!layer) return;
      if (document.hidden || game || !on()) { scheduleAmbient(); return; }
      var c2 = XZ.contactId && XZ.contactId();
      if (!hasCopy(c2)) { scheduleAmbient(); return; }
      var p = showPct(c2);
      if (p > 0 && Math.random() * 100 < p) ambientBatch();
      /* 没掷中也按完整间隔再排下一回（不拿「上次真飘」的旧时刻算短钟） */
      scheduleAmbient(gapMin(c2) * 60000);
    }, wait);
  }
  /* 进聊天页那一拍的小概率彩蛋：8% 会在几秒后飘两三个（这一串也可能是 TA 吹的）。
     同一枚 bubGapMin 也管这里——刚飘过就别再补。 */
  function entryMaybe() {
    if (!layer || !on() || game) return;
    var cid = XZ.contactId && XZ.contactId();
    if (!hasCopy(cid)) return;
    var gap = gapMin(cid);
    if (!gap) return;
    if (now() - lastAt(cid) < gap * 60000) return;
    if (Math.random() > ENTRY_PCT) return;
    var ly = layer;
    setTimeout(function () {
      /* 切人／换页之后旧层的钟别把泡泡冒进新会话。 */
      if (!layer || layer !== ly || !on() || game) return;
      if (!hasCopy(XZ.contactId && XZ.contactId())) return;
      ambientBatch();
    }, 4500 + Math.random() * 7000);
  }
  /* 设置面板改完分钟数后重排（0→非 0、非 0→0 都要立刻生效）。 */
  function refresh() { if (layer && !game) scheduleAmbient(); }

  /* ---------- 小游戏 ---------- */
  function paintHud() {
    if (!hud) return;
    paintDiffBtn();
    if (hudN) hudN.textContent = String(game ? game.score : 0);
    /* TA 也戳了几个（2026-12-05「他在场」）：他只在自己的账上，不占你的分。 */
    var ta = game ? (game.ta || 0) : 0;
    if (hudTa) { hudTa.hidden = !ta; if (hudTv) hudTv.textContent = String(ta); }
    if (hudTaSep) hudTaSep.hidden = !ta;
    if (hudT) {
      var left = game ? Math.max(0, (game.endAt - now()) / 1000) : 0;
      hudT.textContent = left.toFixed(1) + 's';
    }
  }
  function clearBubbles() {
    if (!layer) return;
    layer.querySelectorAll('.cx-bub, .cx-bub-burst, .cx-bub-plus, .cx-bub-whisper').forEach(function (n) {
      if (n.parentNode) n.parentNode.removeChild(n);
    });
    if (game && game.alive) game.alive.clear();
  }
  /* 结算进聊天（2026-12-05 用户：「功能互动了之后，聊天里并没有结算信息」）：
     一局真打完（自然到点／点收工／换去另一个玩具）落一条系统行；
     开局重开与中途离开不落。0 分且只玩了两秒以内的也不落，免得误点一开局就刷一行。 */
  function recordGame(score, beganAt, ta) {
    try {
      if (!(score > 0 || now() - beganAt > 2500)) return;
      var cid = XZ.contactId && XZ.contactId();
      var line = score > 0 ? ('戳破了 ' + score + ' 个泡泡。') : '一个泡泡也没戳破。';
      if (ta > 0) line = line.replace(/。$/, '') + '（' + (XZ.taWordOf ? XZ.taWordOf(cid) : 'TA') + '也戳了 ' + ta + ' 个。）';
      XZ.push('system', line, { toy: 'bubbles' }, cid);
      if (XZ.touch) XZ.touch();
    } catch (e) {}
  }
  function endGame(show, record) {
    var had = !!game, score = game ? game.score : 0, began = game ? game.beganAt : 0, ta = game ? (game.ta || 0) : 0;
    var cid = game ? (game.cid || (XZ.contactId && XZ.contactId()) || '') : '';
    if (game) {
      clearTimeout(game.spawnT); clearTimeout(game.tt); clearTimeout(game.taT);
      game = null;
    }
    clearBubbles();
    if (hud) hud.hidden = true;
    if (layer) layer.classList.remove('is-game');
    if (record && had) {
      writeBest(score, cid);
      try { if (ta > 0 && XZ.toyTaSet) XZ.toyTaSet('bubbles', cid, ta); } catch (e) {}
    }
    /* 收工＝把结算卡一起收走（2026-12-07 用户报 iOS 桌面捷径「点收工没反应」）：
       show=false 这一路原先只收计分条与泡泡，结算卡原样留着——一局自然打完后
       点【收工】，卡片就永远关不掉。与揉纸团的同一刀补齐（paper.js 同一行）。 */
    if (endEl) endEl.hidden = !show;
    if (show && endEl) {
      var scoreEl = endEl.querySelector('.cx-bub-end-n');
      var bestEl = endEl.querySelector('.cx-bub-end-best');
      var s = Number(endEl.getAttribute('data-score') || 0);
      if (scoreEl) scoreEl.textContent = String(s);
      if (bestEl) {
        var bv = bestNow(cid);
        var chal = (XZ.toyChallenge ? XZ.toyChallenge('bubbles', cid) : '');
        bestEl.textContent = '最好 ' + bv + ' 个' + (chal ? ' · ' + chal : '');
      }
      endEl.hidden = false;
      endEl.classList.remove('is-in');
      void endEl.offsetWidth;
      endEl.classList.add('is-in');
    }
    if (record && had) recordGame(score, began, ta);
    scheduleAmbient();
  }
  function spawnGame() {
    if (!game) return;
    var dc = game.diff || BUB_DIFFS.normal;
    var left = Math.max(0, game.endAt - now());
    var t = 1 - left / GAME_MS;                    /* 0→1，越到后面越密、升得越快 */
    spawnOne({ size: 30 + rand(25), dur: (4.6 - t * 1.4 + Math.random() * .8) * dc.durMul });
    var gap = (560 - t * 250 + rand(90)) * dc.spawnMul;
    game.spawnT = setTimeout(spawnGame, gap);
  }
  function tickGame() {
    if (!game) return;
    paintHud();
    if (now() >= game.endAt) {
      var s = game.score;
      if (endEl) endEl.setAttribute('data-score', String(s));
      endGame(true, true);
      return;
    }
    game.tt = setTimeout(tickGame, 100);
  }
  function start() {
    if (!layer) { pendingStart = true; return false; }
    /* 同一拍只跑一个玩具：吹泡泡开局先把揉纸团的局收掉（那边开局也这样收这里）。 */
    if (XZ.PaperToy && XZ.PaperToy.playing && XZ.PaperToy.playing()) { try { XZ.PaperToy.stop(); } catch (e) {} }
    /* 手动开局不受「平时偶尔飘」那枚开关影响——关掉只是不再自己冒出来。 */
    endGame(false);
    var cid0 = XZ.contactId && XZ.contactId();
    best = bestNow(cid0);
    var dcfg = diffCfg(cid0);
    game = { cid: cid0, score: 0, ta: 0, diff: dcfg, diffKey: dcfg.key, beganAt: now(), endAt: now() + GAME_MS, spawnT: 0, tt: 0, taT: 0, alive: new Set() };
    if (layer) layer.classList.add('is-game');
    if (hud) hud.hidden = false;
    if (endEl) endEl.hidden = true;
    paintHud();
    spawnGame();
    tickGame();
    taPopLoop();          /* 「他在场」：他也伸指头戳 */
    return true;
  }

  /* ---------- 接线 ---------- */
  function hudHTML() {
    return '<div class="cx-bub-hud" hidden>' +
      '<span class="cx-bub-hud-n">你 <b class="cx-bub-hud-v">0</b></span>' +
      '<i class="cx-bub-sep" aria-hidden="true"></i>' +
      '<span class="cx-bub-hud-ta" hidden>TA <b class="cx-bub-hud-tv">0</b></span>' +
      '<i class="cx-bub-sep cx-bub-sep-ta" hidden aria-hidden="true"></i>' +
      '<span class="cx-bub-hud-t">60.0s</span>' +
      '<button type="button" class="cx-bub-diff" data-bub="diff" aria-label="切换难度">难度·' + XZ.esc(diffName()) + '</button>' +
      '<button type="button" class="cx-bub-x" data-bub="stop" aria-label="结束这一局">收工</button>' +
      '</div>' +
      '<div class="cx-bub-end" hidden>' +
      '<div class="cx-bub-end-k">这一局戳破了</div>' +
      '<div class="cx-bub-end-n">0</div>' +
      '<div class="cx-bub-end-best"></div>' +
      '<div class="cx-bub-end-btns">' +
      '<button type="button" class="pbtn cx-bub-again" data-bub="again">再来一局</button>' +
      '<button type="button" class="pbtn ghost cx-bub-done" data-bub="done">收工</button>' +
      '</div></div>';
  }

  function onDown(e) {
    var b = e.target && e.target.closest ? e.target.closest('.cx-bub') : null;
    if (!b || !layer || !layer.contains(b)) return;
    e.preventDefault();
    popBubble(b);
  }
  function onClick(e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-bub]') : null;
    if (!b) return;
    var act = b.getAttribute('data-bub');
    if (act === 'stop' || act === 'done') endGame(false, true);
    else if (act === 'again') start();
    else if (act === 'diff') cycleDiff(game ? game.cid : undefined);
  }

  function mount(root) {
    leave();
    var cx = (root && root.querySelector) ? root.querySelector('.view.cx') : document.querySelector('.view.cx');
    if (!cx) return false;
    cxEl = cx;
    layer = document.createElement('div');
    layer.className = 'cx-bubbles';
    layer.innerHTML = hudHTML();
    cx.appendChild(layer);
    hud = layer.querySelector('.cx-bub-hud');
    hudN = layer.querySelector('.cx-bub-hud-v');
    hudT = layer.querySelector('.cx-bub-hud-t');
    hudTa = layer.querySelector('.cx-bub-hud-ta');
    hudTv = layer.querySelector('.cx-bub-hud-tv');
    hudTaSep = layer.querySelector('.cx-bub-sep-ta');
    endEl = layer.querySelector('.cx-bub-end');
    best = bestNow();
    layer.addEventListener('pointerdown', onDown);
    layer.addEventListener('click', onClick);
    scheduleAmbient(60000 + Math.random() * 90000);   /* 进场先等 1~2.5 分钟 */
    entryMaybe();
    if (pendingStart) {
      pendingStart = false;
      setTimeout(function () { if (layer) start(); }, 260);
    }
    return true;
  }

  function leave() {
    meBlowEnd(true);   /* 吹到一半离开聊天页：安静收口，不落幻影行 */
    if (ambTimer) { clearTimeout(ambTimer); ambTimer = 0; }
    if (game) { clearTimeout(game.spawnT); clearTimeout(game.tt); clearTimeout(game.taT); game = null; }
    if (layer) {
      layer.removeEventListener('pointerdown', onDown);
      layer.removeEventListener('click', onClick);
      if (layer.parentNode) layer.parentNode.removeChild(layer);
    }
    layer = null; cxEl = null; hud = null; hudN = null; hudT = null; hudTa = null; hudTv = null; hudTaSep = null; endEl = null;
  }

  function setOn(v) {
    v = !!v;
    try {
      XZ.data.settings = XZ.data.settings || {};
      XZ.data.settings.bubToy = XZ.data.settings.bubToy || {};
      XZ.data.settings.bubToy.on = v;
      if (XZ.save) XZ.save();
    } catch (e) {}
    if (!v) { if (ambTimer) { clearTimeout(ambTimer); ambTimer = 0; } }
    else if (layer && !game) scheduleAmbient();
    try { document.dispatchEvent(new CustomEvent('xz:bubtoy', { detail: { on: v } })); } catch (e) {}
    return v;
  }

  XZ.Bubbles = {
    mount: mount,
    leave: leave,
    start: start,
    stop: function () { endGame(false, true); },
    spawn: function (n, o) {
      n = Math.max(1, Math.min(20, Number(n) || 1));
      for (var i = 0; i < n; i++) spawnOne(o || {});
    },
    on: on,
    setOn: setOn,
    best: function () { return bestNow(); },
    challenge: function (cid) { return XZ.toyChallenge ? XZ.toyChallenge('bubbles', cid) : ''; },
    taBest: function (cid) { return XZ.toyTaBest ? XZ.toyTaBest('bubbles', cid) : { score: 0, at: 0 }; },
    score: function () { return game ? game.score : 0; },
    playing: function () { return !!game; },
    /* 量具与「他在场」用：TA 伸手戳一个（没有活泡泡就回 false）。 */
    taPop: taPop,
    taScore: function () { return game ? (game.ta || 0) : 0; },
    /* TA 吹泡泡（2026-12-05）：taBlow＝强制吹一串（不看概率，量具用）；
       taMaybe＝自动那一路（掷概率、webdriver 里不掷）。
       ambient＝跑一次「该飘泡泡了」（量具量没换成 TA 吹那一串也落系统消息）。 */
    taBlow: taBlow,
    taMaybe: taMaybe,
    ambient: ambientBatch,
    taOn: function (cid) { return taOn(cid); },
    taPct: function (cid) { return taPct(cid); },
    /* 我吹泡泡（2026-12-07）：meBlow＝短吹一口（兼容口）；
       meBlowStart/meBlowEnd＝按住吹气那一路。
       2026-12-07 曾按用户要求从小册撤掉入口；2026-12-24 用户说
       「聊天里点击用户头像，打开的页面里缺少用户放泡泡的动画」——
       已由 app.js 的 XZ.openMeBubble 以「按住吹气」一行重新挂回。 */
    meBlow: meBlow,
    meBlowStart: meBlowStart,
    meBlowEnd: meBlowEnd,
    meBlowing: function () { return meBlowing ? meBlowing.n : -1; },   /* -1＝没在吹（量具判收口用） */
    /* 2026-12-06：隔多久飘一次（分钟，0＝从不）；设置面板改完调 refresh 重排。 */
    gapMin: function (cid) { return gapMin(cid); },
    /* 2026-12-18：到点这一回真飘的概率（0~100，按人可调，落 bubPct）。 */
    showPct: function (cid) { return showPct(cid); },
    /* 2026-12-23：小游戏难度（easy／normal／hard／hell，按人记 bubDiff）。 */
    diffOf: diffOf,
    diffCfg: diffCfg,
    diffName: diffName,
    setDiff: setDiff,
    cycleDiff: cycleDiff,
    diffs: DIFF_ORDER.map(function (k) { return { key: k, name: BUB_DIFFS[k].name }; }),
    refresh: refresh,
    /* 量具与调试用：当前层里活着的泡泡数（不含圈破残影）。 */
    count: function () { return layer ? layer.querySelectorAll('.cx-bub').length : 0; }
  };
})();
