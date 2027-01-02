/* ===========================================================
   序字卡 · 揉纸团 · 折飞机（js/paper.js）
   ------------------------------------------------------------
   聊天页上的另一件「解压小互动」，跟吹泡泡同一族、同一层位：
     · 抽屉「一起解压 → 揉纸团 · 折飞机」点开一局 20 秒；
     · 一张小纸落在底栏上方，两种折法各走一条路：
         - 按住来回揉（累计行程 520px）→ 揉成团，往上甩投纸篓，进了 +1；
         - 左右来回折两下（横向直着拉，每段 ≥60px）→ 折成纸飞机，往上甩飞出去。
     · TA 也在场：你飞出去的飞机他会伸手接（约四成），接住就再扔回来；
       回来那架点一下接住 +1，没接住就飞走了。他接了几架记在计分条上。
     · 平时（不进小游戏）偶尔也会有他折的一架从聊天里飞过去，点一下接住，
       他会小声说一句；不落消息、不催回复。

   ⚠ 层与层级同吹泡泡：`.cx-paper` 是 `.view.cx` 的绝对定位子节点，
      z-index:1、pointer-events:none；纸团/纸篓/飞机自己 auto。压在消息上、底栏下。
   ⚠ 揉与甩是两段手势：揉的时候同一根手指松手不算「甩」，必须重新按下再划；
      揉皱/折好那一下把 down 清掉，别让同一次拖动直接变成投掷。
   ⚠ 皱与飞必须分节点：内层 `.pt-paper-in` 管缩放/圆角/旋转（揉皱），
      外层 `.pt-paper` 管位移与飞行，纸飞机是内层另换的 `.pt-plane`；写在同一枚上会互相覆盖。
   ⚠ 折的判定只认「横向、直、来回」：横向段要把纵向偏差也记着（foldV），
      圆着揉的时候横段会弯，弯过 22px 就作废——不然揉一揉就变成飞机。
   ⚠ 声音只走 XZ.sound.paper：揉＝'stuck'、成团/折好＝'pick'、进篓/接住＝'catch'、
      飞出去＝'flip'、平时 TA 折的飞过来＝'fly'——各自有独立开关（sounds.paper.on），
      静音总闸、后台静默、纸飞机开关都在 sound.js 统一拦，别另建 Audio。
   ⚠ 一局里同时只应有一个玩具在跑：start() 会先 stop 吹泡泡，反之亦然。
   ⚠ 平时多久飞一架（2026-12-06）：settings.byCid[cid].paperGapMin 分钟（0＝从不），
      开关是权限中心「TA 折纸飞机」（taPaperOn）；上一次真飞记在本机
      localStorage['xz-paper-gap-at']，换页重进不提前；面板改完调 refresh()。
   ============================================================ */
(function () {
  'use strict';
  var XZ = window.XZ;
  if (!XZ) return;

  var GAME_MS = 60000;       /* 一局 1 分钟（10 球挑战打完第 10 球会提前收局） */
  var BALL_TOTAL = 10;       /* 揉纸团投篮：10 球挑战 */
  var BEST_KEY = 'xz-paper-best';
  var SHEET_W = 108, SHEET_H = 80;
  var RUB_NEED = 520;        /* 揉皱总行程（px） */
  var FOLD_LEG = 60;         /* 一段横向折叠至少这么长（px） */
  var FOLD_LIMB = 22;        /* 折的时候这一段的纵向偏差上限（再弯就是揉不是折） */
  var BASKET_Y = 191;        /* 纸篓中心距层顶（CSS 的 top:160 + 半个高 31） */
  var BASKET_HALF = 48;      /* 进篓判定半宽 */
  var BACK_PCT = 30;         /* 扔歪后 TA 扔回来的概率（2026-12-05 18→30：「他在场」，他更常捡回来） */
  var HOOP_W = 76, HOOP_H = 56;  /* TA 举着的纸圈（要瞄准它扔） */
  var HOOP_HALF = 32;            /* 穿过判定：纸飞机在纸圈那一行离圈心多近 */
  var HOOP_MOVE_MS = 2400;       /* 圈每隔这么久换一个位置（不是固定靶） */
  var RETURN_MS = 2600;      /* 他把飞机扔回来，等你接这么久 */
  var GAP_DEF = 60;          /* 出厂「隔多久才飞一架」分钟（按人可调，落 paperGapMin；2026-12-16 由 15 放宽） */
  var SHOW_PCT = 35;        /* 出厂「到点这一回真飞」概率（按人可调，落 paperPct；2026-12-18 加，100＝保持原行为） */
  var ENTRY_PCT = 0.02;      /* 进聊天页那一拍的小概率彩蛋（2026-12-16 由 18% 下调） */
  var GAP_KEY = 'xz-paper-gap-at'; /* 上一次真飞过来的时刻；按联系人各记一格 */
  var PLANE_SVG =
    '<svg viewBox="0 0 64 44" fill="none" aria-hidden="true">' +
    '<path class="pp-body" d="M3 24 L60 5 L46 40 L30 26 Z"/>' +
    '<path class="pp-fold" d="M30 26 L60 5"/>' +
    '<path class="pp-tail" d="M30 26 L34 34 L40 38 Z"/>' +
    '</svg>';

  var layer = null;
  var hud = null, hudN = null, hudT = null, hudTa = null, hudTv = null, hudTaSep = null, hudLeft = null, endEl = null, basket = null;
  var hoop = null, hoopT = 0, hoopCx = 0, hoopCy = 0;
  var game = null;           /* {score,balls,planes,rings,catchBack,attempts,planeScore,endAt,tt,shot,seq} */
  var pendingStart = false;
  var ambTimer = 0;
  var best = 0;
  var nextTaForce = null, lastTaAct = '';

  function now() { return Date.now(); }
  function rand(n) { return Math.floor(Math.random() * n); }
  function pick(a) { return a[rand(a.length)]; }
  function taWord() { return XZ.taWordOf ? XZ.taWordOf() : 'TA'; }

  /* 出厂开：用户可以在小册那行长按关掉（只关「平时偶尔飞一架」，手动开局不受影响）。 */
  function on() {
    var s = (XZ.data && XZ.data.settings) || {};
    var c = s.paperToy;
    return !(c && c.on === false);
  }
  /* 这一册有没有可抽的句子：整册关着/全句关掉且没自添＝空，平时自动飞直接停手。 */
  function hasCopy(cid) {
    try { return !XZ.toyHas || XZ.toyHas('paper', cid); } catch (e) { return true; }
  }
  /* 「TA 折纸飞机」这一枚（2026-12-06）：权限中心按人可关，与「TA 吹泡泡」同一把尺。
     关掉只停平时偶尔飞过来的那一架；小册里手动开一局照常。 */
  function taOn(cid) {
    try { if (XZ.permOn) return !!XZ.permOn('paperFold', cid); } catch (e) {}
    try { return (XZ.settingsOf(cid) || {}).taPaperOn !== false; } catch (e) { return true; }
  }
  /* 隔多久才飞一架（2026-12-06 用户：「联系人发纸飞机有点频繁了，要能调频率」）：
     按这一位各记一条分钟数，0＝从不让它自己飞。2026-12-16 起出厂 60 分钟（旧口径 3~9 / 15）。 */
  function gapMin(cid) {
    var v = NaN;
    try { v = Number((XZ.settingsOf(cid) || {}).paperGapMin); } catch (e) { v = NaN; }
    return isFinite(v) ? Math.max(0, Math.min(240, Math.round(v))) : GAP_DEF;
  }
  /* 到点后这一回真不真飞一架（2026-12-18，落 paperPct，0~100；出厂 100=每回都飞）。 */
  function showPct(cid) {
    var v = NaN;
    try { v = Number((XZ.settingsOf(cid) || {}).paperPct); } catch (e) { v = NaN; }
    return isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : SHOW_PCT;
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
    try { if (XZ.toyBest) n = XZ.toyBest('paper', cid); } catch (e) { n = 0; }
    if (!n) n = readBest();
    return n;
  }
  function writeBest(n, cid) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    try {
      if (XZ.toyBestSet) XZ.toyBestSet('paper', cid, n);
      if (n > best) best = n;
      if (n > readBest()) localStorage.setItem(BEST_KEY, String(n));
    } catch (e) {}
  }
  /* TA 在 10 球挑战里也会来凑一脚：按概率帮你扶稳纸篓、或碰歪一下。
     量具可直呼 taActNext('help'|'mess'|'none') 把下一次钉死。 */
  function chooseTaAct() {
    if (nextTaForce) { var v = nextTaForce; nextTaForce = null; return v; }
    var r = Math.random();
    return r < .32 ? 'mess' : r < .64 ? 'help' : 'none';
  }
  function ballChallengeDone() {
    return !!(game && (game.attempts || 0) >= BALL_TOTAL);
  }
  function rect() { return layer ? layer.getBoundingClientRect() : { width: 400, height: 800 }; }

  function paintHud() {
    if (!hud) return;
    if (hudN) hudN.textContent = String(game ? game.score : 0);
    if (hudLeft) hudLeft.textContent = String(game ? Math.max(0, BALL_TOTAL - (game.attempts || 0)) : BALL_TOTAL);
    /* 穿过纸圈的次数（2026-12-05：不是固定靶了，圈会挪，瞄着它扔才穿得过）。 */
    var rings = game ? (game.rings || 0) : 0;
    if (hudTa) { hudTa.hidden = !rings; if (hudTv) hudTv.textContent = String(rings); }
    if (hudTaSep) hudTaSep.hidden = !rings;
    if (hudT) hudT.textContent = (game ? Math.max(0, (game.endAt - now()) / 1000) : 0).toFixed(1) + 's';
  }

  function hudHTML() {
    return '<div class="pt-hud" hidden>' +
      '<span class="pt-hud-n">你 <b class="pt-hud-v">0</b></span>' +
      '<i class="pt-hud-sep" aria-hidden="true"></i>' +
      '<span class="pt-hud-chal">10 球 <b class="pt-hud-left">10</b>/10</span>' +
      '<i class="pt-hud-sep" aria-hidden="true"></i>' +
      '<span class="pt-hud-ta" hidden>穿圈 <b class="pt-hud-tv">0</b></span>' +
      '<i class="pt-hud-sep pt-hud-sep-ta" hidden aria-hidden="true"></i>' +
      '<span class="pt-hud-t">60.0s</span>' +
      '<button type="button" class="pt-hud-x" data-pt="stop" aria-label="结束这一局">收工</button>' +
      '</div>' +
      '<div class="pt-basket" hidden aria-hidden="true"><i></i><b></b></div>' +
      '<div class="pt-hoop" hidden aria-hidden="true"><i></i><b class="pt-hoop-tag">TA</b></div>' +
      '<div class="pt-end" hidden>' +
      '<div class="pt-end-k">这一局</div>' +
      '<div class="pt-end-n">0</div>' +
      '<div class="pt-end-best"></div>' +
      '<div class="pt-end-btns">' +
      '<button type="button" class="pbtn pt-again" data-pt="again">再来一局</button>' +
      '<button type="button" class="pbtn ghost pt-done" data-pt="done">收工</button>' +
      '</div></div>';
  }

  /* ---------- 纸团 / 纸飞机 ---------- */
  function clearShot() {
    if (!layer) return;
    layer.querySelectorAll('.pt-paper, .pt-say, .pt-tip').forEach(function (n) {
      if (n.parentNode) n.parentNode.removeChild(n);
    });
    if (game) game.shot = null;
  }
  function clearAll() {
    if (!layer) return;
    layer.querySelectorAll('.pt-paper, .pt-say, .pt-tip, .pt-plus, .pt-amb').forEach(function (n) {
      if (n.parentNode) n.parentNode.removeChild(n);
    });
    if (game) game.shot = null;
  }

  function say(text) {
    if (!layer) return;
    /* 同时只留一句（2026-12-06）：平时飞过来的原因与接住后的那句不叠着挂，
       新的把旧的收掉——不然一屏两三条小字，读起来像吵架。 */
    layer.querySelectorAll('.pt-say').forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    var n = document.createElement('span');
    n.className = 'pt-say';
    n.textContent = text;
    layer.appendChild(n);
    setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 1900);
  }
  function plusAt(x, y, text) {
    if (!layer) return;
    var n = document.createElement('span');
    n.className = 'pt-plus';
    n.textContent = text;
    n.style.left = x + 'px';
    n.style.top = y + 'px';
    layer.appendChild(n);
    setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 760);
  }

  /* ---------- TA 举着的纸圈 ---------- */
  /* 位置不固定：每 2.4~3.1 秒挪一个点，纸飞机要在纸圈那一行从圈心里穿过去。 */
  function hoopPlace(x, y, instant) {
    if (!hoop) return;
    var lr = rect();
    x = Math.max(10, Math.min(lr.width - HOOP_W - 10, x));
    y = Math.max(230, Math.min(lr.height - 300, y));
    if (instant) hoop.style.transition = 'none';
    hoop.style.left = Math.round(x) + 'px';
    hoop.style.top = Math.round(y) + 'px';
    hoopCx = Math.round(x + HOOP_W / 2);
    hoopCy = Math.round(y + HOOP_H / 2);
    if (instant) { void hoop.offsetWidth; hoop.style.transition = ''; }
  }
  function hoopStep() {
    if (!game || !hoop) return;
    var lr = rect();
    var x = 10 + Math.random() * Math.max(20, lr.width - HOOP_W - 20);
    var y = Math.max(230, lr.height * .30) + (Math.random() * 36 - 18);
    hoopPlace(x, y, false);
    hoopT = setTimeout(hoopStep, HOOP_MOVE_MS + Math.random() * 700);
  }
  function hoopStart() {
    hoopStop();
    if (!hoop) return;
    hoop.hidden = false;
    hoop.classList.remove('is-catch');
    var lr = rect();
    hoopPlace(10 + Math.random() * Math.max(20, lr.width - HOOP_W - 20),
      Math.max(230, lr.height * .30), true);
    hoopT = setTimeout(hoopStep, HOOP_MOVE_MS);
  }
  function hoopStop() {
    if (hoopT) { clearTimeout(hoopT); hoopT = 0; }
    if (hoop) { hoop.hidden = true; hoop.classList.remove('is-catch'); }
  }
  /* 量具与调试：把纸圈**圈心**放到指定位置（瞬时，不算它自己挪），返回是否放好。 */
  function hoopAt(x, y) {
    if (!hoop) return false;
    if (!hoop.hidden) hoop.classList.remove('is-catch');
    var lr = rect();
    var topY = y == null ? Math.max(230, lr.height * .30) : (y - HOOP_H / 2);
    hoopPlace((x == null ? lr.width / 2 : x) - HOOP_W / 2, topY, true);
    if (hoopT) { clearTimeout(hoopT); hoopT = 0; }
    if (game) hoopT = setTimeout(hoopStep, HOOP_MOVE_MS + 500);
    return true;
  }

  function newSheet() {
    if (!layer || !game) return;
    var lr = rect();
    var wrap = document.createElement('div');
    wrap.className = 'pt-paper';
    wrap.setAttribute('aria-label', '按住揉一揉，或左右折两下');
    wrap.style.width = SHEET_W + 'px';
    wrap.style.height = SHEET_H + 'px';
    wrap.style.left = Math.round(lr.width / 2 - SHEET_W / 2) + 'px';
    wrap.style.top = Math.round(lr.height - 214) + 'px';
    wrap.innerHTML = '<span class="pt-paper-in"><span class="pt-crease"></span></span>';
    layer.appendChild(wrap);
    var inner = wrap.firstChild;
    inner.style.setProperty('--p', '0');
    inner.style.setProperty('--f', '0');

    var st = {
      wrap: wrap, inner: inner, phase: 'sheet', p: 0, rub: 0,
      down: false, lastX: 0, lastY: 0, sx: 0, sy: 0, dx: 0, dy: 0,
      snd: 0, tip: null, foldDir: 0, foldAcc: 0, foldV: 0, foldN: 0, retT: 0
    };
    game.shot = st;
    /* 「按住揉一揉」只在这一局第一张纸上露一次。 */
    if (game.seq === 1) {
      var tip = document.createElement('span');
      tip.className = 'pt-tip';
      tip.textContent = '揉成团，或左右折两下';
      tip.style.left = '50%';
      tip.style.top = Math.round(lr.height - 250) + 'px';
      layer.appendChild(tip);
      st.tip = tip;
    }

    function dropTip() {
      if (st.tip && st.tip.parentNode) st.tip.parentNode.removeChild(st.tip);
      st.tip = null;
    }
    function finish() {
      dropTip();
      wrap.style.pointerEvents = 'none';
      if (!game) return;
      if (ballChallengeDone()) {
        setTimeout(function () {
          if (!game) return;
          if (endEl) endEl.setAttribute('data-score', String(game.score));
          endGame(true, true);
        }, 460);
        return;
      }
      setTimeout(function () {
        if (!game || game.shot !== st) return;
        newSheet();
      }, 460);
    }
    function toBall() {
      st.phase = 'ball';
      wrap.classList.add('is-ball');
      wrap.setAttribute('aria-label', '往上甩，投进纸篓');
      wrap.classList.remove('is-grab');
      st.down = false;
      try { XZ.sound.paper('pick'); } catch (e) {}
    }
    function toPlane() {
      if (st.phase !== 'sheet') return;
      dropTip();
      st.phase = 'plane';
      wrap.classList.add('is-plane');
      wrap.setAttribute('aria-label', '往上甩，把纸飞机飞出去');
      wrap.classList.remove('is-grab');
      inner.style.display = 'none';
      var pl = document.createElement('span');
      pl.className = 'pt-plane';
      pl.innerHTML = PLANE_SVG;
      wrap.appendChild(pl);
      st.down = false;
      try { XZ.sound.paper('pick'); } catch (e) {}
      say('折好了 · 往上甩');
    }
    function make() {
      if (!game) return;
      game.score++;
      game.balls = (game.balls || 0) + 1;
      paintHud();
      try { XZ.sound.paper('land'); } catch (e) {}
      if (basket) {
        basket.classList.remove('is-hit');
        void basket.offsetWidth;
        basket.classList.add('is-hit');
      }
      plusAt(Math.round(rect().width / 2 - 8), BASKET_Y - 22, '+1');
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      finish();
    }
    function missBack() {
      /* TA 把扔歪的纸团捡回来：从纸篓口飞回原位，纸团还是那个纸团。 */
      try { wrap.getAnimations().forEach(function (a) { a.cancel(); }); } catch (e) {}
      var lr2 = rect();
      var homeX = Math.round(lr2.width / 2 - SHEET_W / 2), homeY = Math.round(lr2.height - 214);
      say(taWord() + ' 把纸团扔回来了');
      wrap.style.pointerEvents = 'none';
      var bx = Math.round(lr2.width / 2 - SHEET_W / 2), by = BASKET_Y - SHEET_H / 2;
      wrap.style.left = bx + 'px';
      wrap.style.top = by + 'px';
      wrap.style.transform = 'none';
      var anim = null;
      try {
        anim = wrap.animate([
          { transform: 'translate(0,0) scale(.92)' },
          { transform: 'translate(' + Math.round((homeX - bx) * .55) + 'px,' + Math.round((homeY - by) - 90) + 'px) scale(.98)' },
          { transform: 'translate(' + (homeX - bx) + 'px,' + (homeY - by) + 'px) scale(1)' }
        ], { duration: 620, easing: 'cubic-bezier(.25,.7,.35,1)' });
      } catch (e) {}
      var done = function () {
        if (!game || game.shot !== st) return;
        wrap.style.left = homeX + 'px';
        wrap.style.top = homeY + 'px';
        wrap.style.transform = 'none';
        wrap.style.pointerEvents = 'auto';
        try { wrap.getAnimations().forEach(function (a) { a.cancel(); }); } catch (e) {}
        st.phase = 'ball';
        st.down = false;
        try { XZ.sound.paper('pick'); } catch (e) {}
      };
      if (anim) anim.onfinish = done; else setTimeout(done, 620);
    }

    /* 纸飞机掷出去：方向按你那一甩走（不再固定往左右某一侧），
       TA 举着的纸圈会挪——在纸圈那一行从圈心里穿过去＝穿过去（+1，他接住再扔回来）；
       没穿过就顺着这一甩飞出窗外（+1）。 */
    function flyPlane() {
      var lr2 = rect();
      var startX = parseFloat(wrap.style.left) || 0, startY = parseFloat(wrap.style.top) || 0;
      if (st.dy > -46) {                    /* 还是得往上甩 */
        wrap.style.transform = 'none';
        wrap.style.pointerEvents = 'auto';
        return;
      }
      st.down = false;
      st.phase = 'flying';
      wrap.style.pointerEvents = 'none';
      wrap.style.transform = 'none';
      try { XZ.sound.paper('flip'); } catch (e) {}
      var sx = startX + SHEET_W / 2, sy = startY + SHEET_H / 2;
      var vx = st.dx, vy = st.dy;
      var angle = Math.atan2(vy, vx) * 180 / Math.PI;
      /* 圈心按**此刻屏幕上**的位置算（它可能正在挪），别用下一站的目标点。 */
      var hCx = hoopCx, hCy = hoopCy;
      try {
        if (hoop && !hoop.hidden) {
          var hr = hoop.getBoundingClientRect(), lr0 = layer.getBoundingClientRect();
          hCx = hr.left - lr0.left + hr.width / 2;
          hCy = hr.top - lr0.top + hr.height / 2;
        }
      } catch (e) {}
      var through = false;
      var tHo = (hCy - sy) / vy;
      if (isFinite(tHo) && tHo > 0) {
        var aimX = sx + vx * tHo;
        through = Math.abs(aimX - hCx) <= HOOP_HALF;
      }
      var endX, endY;
      if (through) {
        endX = hCx - SHEET_W / 2;
        endY = hCy - SHEET_H / 2;
      } else {
        /* 顺着这一甩的方向一直飞到出界（斜着甩就斜着飞，不是固定那一侧） */
        var kx = vx > 0 ? (lr2.width + 80 - sx) / vx
          : vx < 0 ? (-80 - sx) / vx : Infinity;
        var ky = (-90 - sy) / vy;
        var k = Math.min(kx > 0 ? kx : Infinity, ky > 0 ? ky : Infinity);
        if (!isFinite(k) || k <= 0) k = 1;
        endX = sx + vx * k - SHEET_W / 2;
        endY = sy + vy * k - SHEET_H / 2;
      }
      var ddx = endX - startX, ddy = endY - startY;
      var anim = null;
      try {
        anim = wrap.animate([
          { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
          { transform: 'translate(' + Math.round(ddx) + 'px,' + Math.round(ddy) + 'px) rotate(' + Math.round(angle) + 'deg)', opacity: 1 }
        ], { duration: through ? 620 : 760, easing: 'cubic-bezier(.2,.6,.4,1)' });
      } catch (e) {}
      var land = function () {
        if (!game || game.shot !== st) return;
        try { wrap.getAnimations().forEach(function (a) { a.cancel(); }); } catch (e) {}
        if (through) {
          wrap.style.left = Math.round(endX) + 'px';
          wrap.style.top = Math.round(endY) + 'px';
          wrap.style.transform = 'none';
          game.score++;
          game.rings = (game.rings || 0) + 1;
          game.planeScore = (game.planeScore || 0) + 1;
          paintHud();
          try { XZ.sound.paper('land'); } catch (e) {}
          plusAt(hCx, hCy, '+1');
          if (hoop) {
            hoop.classList.remove('is-catch');
            void hoop.offsetWidth;
            hoop.classList.add('is-catch');
          }
          say('穿过去了 · ' + taWord() + ' 接住了');
          st.phase = 'held';
          setTimeout(function () {
            if (!game || game.shot !== st) return;
            flyBack();
          }, 700);
          return;
        }
        game.score++;
        game.planes = (game.planes || 0) + 1;
        game.planeScore = (game.planeScore || 0) + 1;
        paintHud();
        plusAt(Math.min(lr2.width - 30, Math.max(30, endX + SHEET_W / 2)),
          Math.max(120, endY + SHEET_H / 2), '+1');
        say('飞出去了');
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
        finish();
      };
      if (anim) anim.onfinish = land; else setTimeout(land, through ? 620 : 760);
    }

    function flyBack() {
      if (!game || game.shot !== st) return;
      st.phase = 'back';                 /* 往回飞：还没到手，点不到 */
      wrap.style.pointerEvents = 'none';
      wrap.classList.remove('is-left');
      wrap.setAttribute('aria-label', '点一下接住');
      var lr2 = rect();
      var startX = parseFloat(wrap.style.left) || 0, startY = parseFloat(wrap.style.top) || 0;
      /* 扔回来的落点也不固定：纸团原位附近随手一丢（±60px 横、±20px 竖）。 */
      var homeX = Math.round(lr2.width / 2 - SHEET_W / 2 + (Math.random() * 120 - 60));
      homeX = Math.max(12, Math.min(lr2.width - SHEET_W - 12, homeX));
      var homeY = Math.round(lr2.height - 214 - 22 + (Math.random() * 40 - 20));
      homeY = Math.max(160, homeY);
      var angle = Math.atan2(homeY + SHEET_H / 2 - (startY + SHEET_H / 2),
        homeX + SHEET_W / 2 - (startX + SHEET_W / 2)) * 180 / Math.PI;
      var anim = null;
      try {
        anim = wrap.animate([
          { transform: 'translate(0,0) rotate(0deg)' },
          { transform: 'translate(' + Math.round(homeX - startX) + 'px,' + Math.round(homeY - startY) + 'px) rotate(' + Math.round(angle) + 'deg)' }
        ], { duration: 900, easing: 'cubic-bezier(.3,.6,.4,1)', fill: 'forwards' });
      } catch (e) {}
      var arrive = function () {
        if (!game || game.shot !== st) return;
        try { wrap.getAnimations().forEach(function (a) { a.cancel(); }); } catch (e) {}
        wrap.style.left = homeX + 'px';
        wrap.style.top = homeY + 'px';
        wrap.style.transform = 'none';
        wrap.style.pointerEvents = 'auto';
        st.phase = 'return';
        say(taWord() + ' 扔回来了 · 点一下接住');
        st.retT = setTimeout(function () {
          if (!game || game.shot !== st || st.phase !== 'return') return;
          st.phase = 'missed';
          wrap.style.pointerEvents = 'none';
          say('没接住');
          try {
            wrap.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-40px)' }],
              { duration: 340, easing: 'ease-in', fill: 'forwards' });
          } catch (e) {}
          setTimeout(function () {
            if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
            finish();
          }, 360);
        }, RETURN_MS);
      };
      if (anim) anim.onfinish = arrive; else setTimeout(arrive, 900);
    }
    function catchReturn() {
      if (!game || game.shot !== st || st.phase !== 'return') return;
      clearTimeout(st.retT);
      st.phase = 'done';
      wrap.style.pointerEvents = 'none';
      game.score++;
      game.catchBack = (game.catchBack || 0) + 1;
      game.planeScore = (game.planeScore || 0) + 1;
      paintHud();
      try { XZ.sound.paper('land'); } catch (e) {}
      var r = wrap.getBoundingClientRect(), lr2 = rect();
      plusAt(r.left - lr2.left + r.width / 2, r.top - lr2.top + r.height / 2, '+1');
      say('接住了');
      try {
        wrap.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.55)', opacity: 0 }],
          { duration: 230, easing: 'ease-in', fill: 'forwards' });
      } catch (e) {}
      setTimeout(function () {
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
        finish();
      }, 240);
    }

    function throwTo() {
      if (st.phase === 'plane') { flyPlane(); return; }
      var lr2 = rect();
      var startX = parseFloat(wrap.style.left) || 0, startY = parseFloat(wrap.style.top) || 0;
      var bx = lr2.width / 2, by = BASKET_Y;
      var vx = st.dx, vy = st.dy;
      wrap.style.transform = 'none';
      wrap.style.pointerEvents = 'none';
      st.down = false;
      /* 往上甩才算投：竖着往下拖就让它落回原位，不白扔一张纸。 */
      if (vy > -46) {
        wrap.style.pointerEvents = 'auto';
        return;
      }
      try { XZ.sound.paper('flip'); } catch (e) {}
      /* 10 球挑战：每往上甩出一颗纸团记一次出手（返回重试也算下一颗）。 */
      game.attempts = (game.attempts || 0) + 1;
      var taAct = chooseTaAct();
      game.lastTaAct = taAct; lastTaAct = taAct;
      if (taAct === 'help') game.taHelp = (game.taHelp || 0) + 1;
      if (taAct === 'mess') game.taMess = (game.taMess || 0) + 1;
      if (basket) {
        basket.classList.remove('is-help', 'is-mess');
        if (taAct === 'help') basket.classList.add('is-help');
        if (taAct === 'mess') basket.classList.add('is-mess');
      }
      if (taAct === 'help') say(taWord() + ' 扶稳了纸篓');
      else if (taAct === 'mess') say(taWord() + ' 碰了一下纸篓');
      paintHud();
      var t = (startY + SHEET_H / 2 - by) / (-vy);   /* 两个负数相除＝正 */
      if (!isFinite(t) || t <= 0) t = 1;
      var landX = startX + SHEET_W / 2 + vx * t;
      var half = BASKET_HALF + (taAct === 'help' ? 24 : taAct === 'mess' ? -20 : 0);
      var isMake = Math.abs(landX - bx) < half;
      var tx = isMake ? bx - SHEET_W / 2 : Math.max(8, Math.min(lr2.width - SHEET_W - 8, landX - SHEET_W / 2));
      var ty = isMake ? by - SHEET_H / 2 : by - 30;
      var ddx = tx - startX, ddy = ty - startY;
      var anim = null;
      try {
        anim = wrap.animate([
          { transform: 'translate(0,0) scale(1)' },
          { transform: 'translate(' + Math.round(ddx * .5) + 'px,' + Math.round(ddy - 96) + 'px) scale(.96)' },
          { transform: 'translate(' + ddx + 'px,' + ddy + 'px) scale(.86)' }
        ], { duration: 520, easing: 'cubic-bezier(.3,.6,.3,1)' });
      } catch (e) {}
      var land = function () {
        if (!game || game.shot !== st) return;
        if (isMake) { make(); return; }
        /* 没进：落点往下掉一段、淡掉；有概率 TA 扔回来。 */
        wrap.style.transform = 'translate(' + ddx + 'px,' + ddy + 'px)';
        try {
          var a2 = wrap.animate([
            { transform: wrap.style.transform, opacity: 1 },
            { transform: 'translate(' + ddx + 'px,' + (ddy + 70) + 'px)', opacity: 0 }
          ], { duration: 300, easing: 'ease-in', fill: 'forwards' });
          a2.onfinish = function () {
            if (!game || game.shot !== st) return;
            if (!ballChallengeDone() && Math.random() * 100 < BACK_PCT) missBack();
            else {
              if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
              finish();
            }
          };
        } catch (e) {
          if (!ballChallengeDone() && Math.random() * 100 < BACK_PCT) missBack();
          else { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); finish(); }
        }
      };
      if (anim) anim.onfinish = land; else setTimeout(land, 520);
    }

    /* 折的进度：两段横折（都要直）才算折好，给 CSS 的 --f。 */
    function foldF() {
      var v = (st.foldN * FOLD_LEG + Math.min(FOLD_LEG, st.foldAcc)) / (FOLD_LEG * 2);
      return Math.max(0, Math.min(1, v));
    }

    wrap.addEventListener('pointerdown', function (e) {
      if (!game) return;
      if (st.phase === 'return') { e.preventDefault(); catchReturn(); return; }
      if (st.phase !== 'sheet' && st.phase !== 'ball' && st.phase !== 'plane') return;
      e.preventDefault();
      st.down = true;
      st.sx = st.lastX = e.clientX;
      st.sy = st.lastY = e.clientY;
      st.dx = 0; st.dy = 0;
      try { wrap.setPointerCapture(e.pointerId); } catch (err) {}
      wrap.classList.add('is-grab');
    });
    wrap.addEventListener('pointermove', function (e) {
      if (!game || !st.down) return;
      var dx = e.clientX - st.lastX, dy = e.clientY - st.lastY;
      st.lastX = e.clientX; st.lastY = e.clientY;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (st.phase === 'sheet') {
        st.rub += d;
        /* 折：只认横向、直、来回。横向段把纵向偏差也记着，弯过 FOLD_LIMB 就作废。 */
        var adx = Math.abs(dx), ady = Math.abs(dy);
        if (adx >= 4 && adx >= ady * 1.6) {
          var dir = dx > 0 ? 1 : -1;
          if (st.foldDir === dir) {
            st.foldAcc += adx; st.foldV += ady;
          } else {
            if (st.foldDir && st.foldAcc >= FOLD_LEG && st.foldV <= FOLD_LIMB) st.foldN++;
            st.foldDir = dir; st.foldAcc = adx; st.foldV = ady;
          }
          if (st.foldDir && st.foldV > FOLD_LIMB) { st.foldDir = 0; st.foldAcc = 0; st.foldV = 0; }
          st.inner.style.setProperty('--f', foldF().toFixed(3));
          if (st.foldN >= 2) { toPlane(); return; }
        } else if (ady > 10 && st.foldDir) {
          st.foldDir = 0; st.foldAcc = 0; st.foldV = 0;
          st.inner.style.setProperty('--f', foldF().toFixed(3));
        }
        var p = Math.min(1, st.rub / RUB_NEED);
        st.p = p;
        st.inner.style.setProperty('--p', p.toFixed(3));
        if (p > .05) dropTip();
        if (d > 1.5 && now() - st.snd > 95) {
          st.snd = now();
          try { XZ.sound.paper('stuck'); } catch (err) {}
        }
        if (p >= 1) toBall();
      } else if (st.phase === 'ball' || st.phase === 'plane') {
        st.dx = e.clientX - st.sx;
        st.dy = e.clientY - st.sy;
        var max = 150;
        var mx = Math.max(-max, Math.min(max, st.dx));
        var my = Math.max(-max, Math.min(max * .7, st.dy));
        wrap.style.transform = 'translate(' + mx + 'px,' + my + 'px)';
      }
    });
    var up = function (e) {
      if (!st.down) { wrap.classList.remove('is-grab'); return; }
      st.down = false;
      wrap.classList.remove('is-grab');
      try { wrap.releasePointerCapture(e.pointerId); } catch (err) {}
      if (st.phase === 'ball' || st.phase === 'plane') throwTo();
    };
    wrap.addEventListener('pointerup', up);
    wrap.addEventListener('pointercancel', function (e) {
      st.down = false;
      wrap.classList.remove('is-grab');
      try { wrap.releasePointerCapture(e.pointerId); } catch (err) {}
      if (st.phase === 'ball' || st.phase === 'plane') wrap.style.transform = 'none';
    });
  }

  /* 接住纸飞机后把纸条摊成一张字卡（2026-12-16；2026-12-24 去掉右上角假折角灰色三角，
     只留干净圆角纸面与字卡正文）：样式像字卡库翻出来的一张纸卡；几秒后自己收走。 */
  function showNoteCard(text) {
    if (!layer || !text) return;
    layer.querySelectorAll('.pt-note-card').forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    var card = document.createElement('div');
    card.className = 'pt-note-card';
    card.setAttribute('role', 'status');
    card.innerHTML = '<span class="pt-note-card-in"><b>纸条上的字</b><em class="pt-note-card-tx"></em></span>';
    var tx = card.querySelector('.pt-note-card-tx');
    if (tx) tx.textContent = text;
    layer.appendChild(card);
    setTimeout(function () { if (card.parentNode) card.parentNode.removeChild(card); }, 3200);
  }

  /* ---------- 平时偶尔飞一架（TA 折的） ---------- */
  /* 纸条上写什么（2026-12-19 用户：「有的纸飞机没有显示有用的内容反而是莫名其妙的内容，
     正常应该可以抽取【主字卡】」）：先从主字卡池抽一张（与 TA 回话同一口径：三本书占比、
     抽屉与停用闸都认）；主字卡池空着再退回小玩意字卡库（纸飞机册），仍空落内置兜底。 */
  function pickNote(cid) {
    var note = '';
    try { if (XZ.pick) note = XZ.pick('main', cid, cid) || ''; } catch (e) {}
    if (!note) { try { if (XZ.toyPick) note = XZ.toyPick('paper', cid) || ''; } catch (e) {} }
    if (!note) note = pick(['闲着折了一架，飞给你。', '刚折好，试飞一下。', '折着玩，看见就接。']);
    return note;
  }
  /* force＝手动预览（设置里「飞一架」）：绕过「平时偶尔飞」那枚全局开关，
     但仍认这一行的权限（taOn）与群聊闸（群里没有单独的 TA）。 */
  function spawnAmbientPlane(force) {
    if (!layer || game) return false;
    var cid = XZ.contactId && XZ.contactId();
    if (!cid || (XZ.isGroup && XZ.isGroup(cid))) return false;
    if (!force && (!on() || !hasCopy(cid))) return false;
    if (!taOn(cid)) return false;
    noteAt(cid);
    var lr = rect();
    var fromLeft = Math.random() < .5;
    var el = document.createElement('span');
    /* 纸飞机真的夹着一张纸条，接住时摊开成一张字卡给用户看（2026-12-16 用户口径）。 */
    var note = pickNote(cid);
    el.className = 'pt-amb' + (fromLeft ? ' from-l' : ' from-r');
    el.setAttribute('aria-label', (taWord() + ' 折的纸飞机 · 点一下接住纸条'));
    el.style.width = '74px';
    el.style.height = '50px';
    el.style.top = Math.round(214 + Math.random() * Math.max(60, lr.height - 500)) + 'px';
    /* 2026-12-24 用户：「纸飞机直接显示了内容，而不是点击纸飞机后出现」：
       飞过来的飞机只是一架纸飞机，身上什么都不挂、不露出任何纸条或提示字；
       点一下接住，才摊开那张写着纸条原文的字卡。 */
    el.innerHTML = PLANE_SVG;
    layer.appendChild(el);
    /* 2027-01-02 用户：「纸飞机触发没有音效」——平时 TA 折纸飞机飞过来这一路
       原来一声都不响（小游戏里也借翻字卡开关）。现在一飞过来就出纸飞机自己的
       掠过声（sounds.paper 独立开关），自己这一本账互不连坐。 */
    try { if (XZ.sound && XZ.sound.paper) XZ.sound.paper('fly'); } catch (e) {}
    /* 2026-12-19 用户：「错过会直接什么也不显示，无法显示在聊天的系统消息里」——
       飞过来这一拍就往聊天落一条系统消息（跟吹泡泡/爱心同一口径），接不接得住
       都留一行。2026-12-23 用户：「系统消息也是直接显示了里面的内容，而不是打开才能看」——
       正文不再写纸条内容，纸条原文另存在 paperNote 里，点那行系统消息摊开再看。 */
    try {
      var w = taWord();
      /* 2026-12-19 修补：纸条是主字卡原文（用户自己写的字），标 noTa 让聊天页渲染系统行时
         整句原样显示，不把原文里的「他／她／TA」当称呼改掉；单字称呼与「折」之间不留空格。 */
      var lead = w === 'TA' ? 'TA ' : w;
      var sys = lead + '折了一张纸条飞过来' + (note ? ' · 点一下看纸条。' : '。');
      XZ.push('system', sys, { toy: 'paper', noTa: 1, paperNote: note || '' }, cid);
      if (XZ.touch) XZ.touch();
    } catch (e) {}
    /* 2026-12-06：飞过来时小声说一句「为什么」——之前只有一架飞机掠过，
       不说在做什么。不催回复。 */
    say(taWord() + ' 折了一张纸条飞过来。');
    var dist = (fromLeft ? 1 : -1) * (lr.width + 180);
    var anim = null;
    try {
      anim = el.animate([
        { transform: 'translate(0,0) rotate(' + (fromLeft ? -8 : 8) + 'deg)' },
        { transform: 'translate(' + Math.round(dist * .5) + 'px,-12px) rotate(' + (fromLeft ? -2 : 2) + 'deg)', offset: .5 },
        { transform: 'translate(' + dist + 'px,4px) rotate(' + (fromLeft ? 4 : -4) + 'deg)' }
      ], { duration: 6200 + Math.random() * 1600, easing: 'linear' });
    } catch (e) {}
    var gone = false;
    function kill() {
      if (gone) return;
      gone = true;
      try { el.getAnimations().forEach(function (a) { a.cancel(); }); } catch (e) {}
      if (el.parentNode) el.parentNode.removeChild(el);
    }
    if (anim) anim.onfinish = kill;
    setTimeout(kill, 8200);
    el.addEventListener('pointerdown', function (e) {
      if (gone) return;
      e.preventDefault();
      gone = true;
      try { el.getAnimations().forEach(function (a) { a.cancel(); }); } catch (err) {}
      try { XZ.sound.paper('land'); } catch (err) {}
      say(taWord() + ' 折的 · ' + pick(['接住啦。', '给你的。', '飞得还行。']));
      showNoteCard(note);
      el.classList.add('is-caught');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 520);
    });
    return true;
  }

  /* 排下一次（2026-12-06）：按这一位的 paperGapMin「至少隔这么久」，
     换页／重进聊天页也不提前飞（lastAt 记在本机）。0＝从不让它自己飞。 */
  function scheduleAmbient(ms) {
    if (ambTimer) { clearTimeout(ambTimer); ambTimer = 0; }
    if (!layer || !on()) return;
    var cid = XZ.contactId && XZ.contactId();
    if (!cid || (XZ.isGroup && XZ.isGroup(cid))) return;
    if (!taOn(cid) || !hasCopy(cid)) return;
    var gap = gapMin(cid);
    if (!gap) return;
    var gapMs = gap * 60000;
    var since = now() - lastAt(cid);
    var wait = Math.max(ms == null ? 0 : ms, gapMs - Math.max(0, since));
    if (wait < 5000) wait = 5000;
    wait += Math.random() * gapMs * .25;
    ambTimer = setTimeout(function () {
      ambTimer = 0;
      if (!layer) return;
      if (document.hidden || game || !on()) { scheduleAmbient(); return; }
      var c2 = XZ.contactId && XZ.contactId();
      var p = showPct(c2);
      if (p > 0 && Math.random() * 100 < p) spawnAmbientPlane();
      /* 没掷中也按完整间隔再排下一回（不拿「上次真飞」的旧时刻算短钟） */
      scheduleAmbient(gapMin(c2) * 60000);
    }, wait);
  }
  /* 进聊天页那一拍的小概率彩蛋：18% 会在几秒后飞一架过来。同一枚 paperGapMin 也管这里。 */
  function entryMaybe() {
    if (!layer || !on() || game) return;
    var cid = XZ.contactId && XZ.contactId();
    if (!cid || (XZ.isGroup && XZ.isGroup(cid))) return;
    if (!taOn(cid) || !hasCopy(cid)) return;
    var gap = gapMin(cid);
    if (!gap) return;
    if (now() - lastAt(cid) < gap * 60000) return;
    if (Math.random() > ENTRY_PCT) return;
    var ly = layer;
    setTimeout(function () {
      /* 切人／换页之后旧层的钟别把飞机飞进新会话（与泡泡层同一手法）。 */
      if (!layer || layer !== ly || !on() || game) return;
      spawnAmbientPlane();
    }, 4000 + Math.random() * 6000);
  }
  /* 设置面板改完分钟数后重排（0→非 0、非 0→0 与开关都立刻生效）。 */
  function refresh() { if (layer && !game) scheduleAmbient(); }

  /* ---------- 一局 ---------- */
  /* 结算进聊天（2026-12-05 用户：「功能互动了之后，聊天里并没有结算信息」）：
     与吹泡泡同一口径——真打完（自然到点／收工／换去另一个玩具）落一条系统行；
     开局重开与中途离开不落，0 分且不到 2.5 秒的也不落。 */
  function recordGame(score, beganAt, balls, planes, rings, catchBack, attempts) {
    try {
      if (!(score > 0 || now() - beganAt > 2500)) return;
      var cid = XZ.contactId && XZ.contactId();
      var parts = [];
      if (balls > 0) parts.push('投进了 ' + balls + ' 个纸团');
      if (attempts > 0) parts.push('10 球挑战 进 ' + (balls || 0) + '/' + attempts);
      if (planes > 0) parts.push('飞出了 ' + planes + ' 架纸飞机');
      if (rings > 0) parts.push('穿过纸圈 ' + rings + ' 次');
      if (catchBack > 0) parts.push('接住他扔回来的 ' + catchBack + ' 架');
      var line = parts.length ? (parts.join('，') + '。') : '一个纸团也没投进，也没飞出一架飞机。';
      XZ.push('system', line, { toy: 'paper' }, cid);
      if (XZ.touch) XZ.touch();
    } catch (e) {}
  }
  function endGame(show, record) {
    var had = !!game, score = game ? game.score : 0, began = game ? game.beganAt : 0;
    var balls = game ? (game.balls || 0) : 0, planes = game ? (game.planes || 0) : 0;
    var rings = game ? (game.rings || 0) : 0, catchBack = game ? (game.catchBack || 0) : 0;
    var attempts = game ? (game.attempts || 0) : 0, planeScore = game ? (game.planeScore || 0) : 0;
    var cid = game ? (game.cid || (XZ.contactId && XZ.contactId()) || '') : '';
    if (game) {
      clearTimeout(game.tt);
      game = null;
    }
    clearAll();
    hoopStop();
    if (layer) layer.classList.remove('is-game');
    if (hud) hud.hidden = true;
    if (basket) { basket.hidden = true; basket.classList.remove('is-help', 'is-mess'); }
    /* 成绩落账（本机）：10 球挑战进主页角标；纸飞机最高分与 TA 挑战书按位各记。 */
    if (record && had) {
      writeBest(score, cid);
      try {
        if (attempts > 0 && XZ.toyBasketSet) XZ.toyBasketSet(cid, balls, Math.min(BALL_TOTAL, attempts));
        if (planeScore > 0 && XZ.toyBestSet) XZ.toyBestSet('planes', cid, planeScore);
        if (rings > 0 && XZ.toyTaSet) XZ.toyTaSet('planes', cid, rings);
      } catch (e) {}
    }
    if (endEl) endEl.hidden = !show;   /* 关局/收工＝把结算卡一起收走（2026-12-05 用户报「关不掉页面」） */
    if (show && endEl) {
      var s = Number(endEl.getAttribute('data-score') || 0);
      var n = endEl.querySelector('.pt-end-n');
      var b = endEl.querySelector('.pt-end-best');
      if (n) n.textContent = String(s);
      if (b) {
        var bv = bestNow(cid);
        var chal = (XZ.toyChallenge ? XZ.toyChallenge('planes', cid) : '');
        b.textContent = '最好 ' + bv + ' 分' +
          (attempts > 0 ? ' · 投篮 ' + balls + '/' + Math.min(BALL_TOTAL, attempts) : '') +
          (chal ? ' · ' + chal : '');
      }
      endEl.hidden = false;
      endEl.classList.remove('is-in');
      void endEl.offsetWidth;
      endEl.classList.add('is-in');
    }
    if (record && had) recordGame(score, began, balls, planes, rings, catchBack, attempts);
    scheduleAmbient();
  }
  function tick() {
    if (!game) return;
    paintHud();
    if (now() >= game.endAt) {
      var s = game.score;
      if (endEl) endEl.setAttribute('data-score', String(s));
      endGame(true, true);
      return;
    }
    game.tt = setTimeout(tick, 100);
  }
  function start() {
    if (!layer) { pendingStart = true; return false; }
    if (XZ.Bubbles && XZ.Bubbles.playing && XZ.Bubbles.playing()) { try { XZ.Bubbles.stop(); } catch (e) {} }
    endGame(false);
    var cid0 = XZ.contactId && XZ.contactId();
    best = bestNow(cid0);
    lastTaAct = ''; nextTaForce = null;
    game = {
      cid: cid0, score: 0, balls: 0, planes: 0, rings: 0, catchBack: 0,
      attempts: 0, planeScore: 0, taHelp: 0, taMess: 0, lastTaAct: '',
      beganAt: now(), endAt: now() + GAME_MS, tt: 0, shot: null, seq: 1
    };
    if (layer) layer.classList.add('is-game');
    if (hud) hud.hidden = false;
    if (basket) { basket.hidden = false; basket.classList.remove('is-help', 'is-mess'); }
    if (endEl) endEl.hidden = true;
    paintHud();
    hoopStart();
    newSheet();
    tick();
    return true;
  }

  /* ---------- 接线 ---------- */
  function mount(root) {
    leave();
    var cx = (root && root.querySelector) ? root.querySelector('.view.cx') : document.querySelector('.view.cx');
    if (!cx) return false;
    layer = document.createElement('div');
    layer.className = 'cx-paper';
    layer.innerHTML = hudHTML();
    cx.appendChild(layer);
    hud = layer.querySelector('.pt-hud');
    hudN = layer.querySelector('.pt-hud-v');
    hudLeft = layer.querySelector('.pt-hud-left');
    hudT = layer.querySelector('.pt-hud-t');
    hudTa = layer.querySelector('.pt-hud-ta');
    hudTv = layer.querySelector('.pt-hud-tv');
    hudTaSep = layer.querySelector('.pt-hud-sep-ta');
    endEl = layer.querySelector('.pt-end');
    basket = layer.querySelector('.pt-basket');
    hoop = layer.querySelector('.pt-hoop');
    var hoopTag = hoop && hoop.querySelector('.pt-hoop-tag');
    if (hoopTag) hoopTag.textContent = taWord();
    best = readBest();
    layer.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-pt]') : null;
      if (!b) return;
      var act = b.getAttribute('data-pt');
      if (act === 'stop' || act === 'done') endGame(false, true);
      else if (act === 'again') start();
    });
    scheduleAmbient();
    entryMaybe();
    if (pendingStart) {
      pendingStart = false;
      setTimeout(function () { if (layer) start(); }, 260);
    }
    return true;
  }
  function leave() {
    if (ambTimer) { clearTimeout(ambTimer); ambTimer = 0; }
    hoopStop();
    if (game) { clearTimeout(game.tt); game = null; }
    if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
    layer = null; hud = null; hudN = null; hudT = null; hudTa = null; hudTv = null; hudTaSep = null; hudLeft = null;
    endEl = null; basket = null; hoop = null;
  }

  function setOn(v) {
    v = !!v;
    try {
      XZ.data.settings = XZ.data.settings || {};
      XZ.data.settings.paperToy = XZ.data.settings.paperToy || {};
      XZ.data.settings.paperToy.on = v;
      if (XZ.save) XZ.save();
    } catch (e) {}
    if (!v) { if (ambTimer) { clearTimeout(ambTimer); ambTimer = 0; } }
    else if (layer && !game) scheduleAmbient();
    try { document.dispatchEvent(new CustomEvent('xz:papertoy', { detail: { on: v } })); } catch (e) {}
    return v;
  }

  XZ.PaperToy = {
    mount: mount,
    leave: leave,
    start: start,
    stop: function () { endGame(false, true); },
    on: on,
    setOn: setOn,
    best: function () { return bestNow(); },
    planeBest: function (cid) { return XZ.toyBest ? XZ.toyBest('planes', cid) : 0; },
    basketBest: function (cid) { return XZ.toyBasketOf ? XZ.toyBasketOf(cid) : null; },
    challenge: function (toy, cid) { return XZ.toyChallenge ? XZ.toyChallenge(toy || 'planes', cid) : ''; },
    taActNext: function (v) { nextTaForce = (v === 'help' || v === 'mess' || v === 'none') ? v : null; return true; },
    lastTaAct: function () { return (game && game.lastTaAct) || lastTaAct || ''; },
    attempts: function () { return game ? (game.attempts || 0) : 0; },
    ballsLeft: function () { return game ? Math.max(0, BALL_TOTAL - (game.attempts || 0)) : BALL_TOTAL; },
    taActs: function () { return game ? { help: game.taHelp || 0, mess: game.taMess || 0 } : { help: 0, mess: 0 }; },
    score: function () { return game ? game.score : 0; },
    playing: function () { return !!game; },
    /* 量具用：当前纸团／飞机处在哪一段（sheet / ball / plane / flying / held / back / return / done / null）。 */
    phase: function () { return game && game.shot ? game.shot.phase : ''; },
    count: function () { return layer ? layer.querySelectorAll('.pt-paper').length : 0; },
    /* 量具与调试用：这一局穿过纸圈几次、纸圈现在在哪；hoopAt 可把圈摆到指定点。 */
    ringScore: function () { return game ? (game.rings || 0) : 0; },
    taScore: function () { return game ? (game.rings || 0) : 0; },   /* 旧名兼容 */
    hoopAt: hoopAt,
    hoopCenter: function () { return { x: hoopCx, y: hoopCy }; },
    ambientPlane: spawnAmbientPlane,
    ambientCount: function () { return layer ? layer.querySelectorAll('.pt-amb').length : 0; },
    /* 2026-12-06：隔多久飞一架（分钟，0＝从不让它自己飞）；设置面板改完调 refresh 重排。 */
    gapMin: function (cid) { return gapMin(cid); },
    /* 2026-12-18：到点这一回真飞的概率（0~100，按人可调，落 paperPct）。 */
    showPct: function (cid) { return showPct(cid); },
    taOn: function (cid) { return taOn(cid); },
    refresh: refresh
  };
})();
