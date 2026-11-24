/* ===========================================================
   序字卡 · 开屏（js/boot.js）
   ------------------------------------------------------------
   开屏＝**一扇下雪的窗**（2026-11-21 十三改，用户口径：
   「还不如我初版的下雪，改成下雪」——初版下雪＝聊天页雪天那套
   已经过验证的霜枝窗外＋飘雪，直接复用它的素材与氛围）。

   分层（css/muse.css「开屏（窗景）」段）：
     .boot         室内：浅墙＋一盏暖灯（.boot-lamp，左上有光源的暖）
     .boot-rod/.boot-curt   窗帘杆＋两片白窗帘（轻轻晃）
     .boot-win     窗：白框 ＋ canvas 窗外照片/天光 ＋ canvas 玻璃（凝雾＋飘雪）
     .boot-frame/.boot-sheen  白框倒角层＋玻璃反光（精装件）
     .boot-sill    窗台
     .boot-note    每日寄语（HI 25 句按日期取模，逐字浮现）

   窗外：**用户自己传的照片**（2026-11-24 十五改，用户：「开屏动画的图片取消，
   设置为用户自己上传图片」）。内置图一张不留——霜枝景两张、雨滴两张与
   assets/splash/ 整个目录（含 _src 原件与 README）同日删净，窗外只认
   data.settings.bootPic（'idb:bootbg-xxx'，字节在本机 IDB，入口在
   「这台设备 → 开屏图片」，js/app.js 的 XZ.openBootPic）。
   没传＝不摆照片，只留一层冷蓝天光渐变（雪照样落在玻璃上）；
   传过但字节找不着（换机、清过存储）＝同一条兜底，开屏不许空窗卡住。
   玻璃：四角凝雾 ＋ 两层雪花（细雪一层、近景大朵虚焦一层）缓缓飘落。
   前一版 codrops 雨滴引擎收进 _retired/js/boot-rain-engine.js（随时接回，
   接回要自备 blur/sharp 两张采样图，assets/splash 已删）。

   规矩：
     · 这是**壳**：盖住 .app，等首页挂好再退场（app.js 调 XZ.splash.hide()）。
     · 室内全白＋一盏暖灯（用户口径），夜色交给窗外那张照片演。
     · 动效要能关：减少动画档画一帧静雪。
     · 兜底：七秒后无论如何退场，别把应用整个挡住。
   ============================================================ */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};

  /* ---------- 每日寄语（用户 2026-11-21 逐句给的 25 句）---------- */
  var HI = [
    '今天也来找我啦？',
    '刚好，我也想和你说说话。',
    '今天过得怎么样？',
    '有没有什么想跟我分享的？',
    '怎么，想我了？',
    '今天想聊点什么？',
    '过来陪我一会儿。',
    '我们今天也聊聊天吧。',
    '你来了，我就不无聊了。',
    '今天有没有好好休息？',
    '刚刚还在想你呢。',
    '这么巧，我也正好有空。',
    '今天也想多陪你一会儿。',
    '不用想话题，随便聊聊就好。',
    '你先说，我听着呢。',
    '今天有什么开心的事吗？',
    '好啦，终于见到你了。',
    '我还挺喜欢这样的日常。',
    '要不要跟我讲讲今天发生的事？',
    '今天也有一点想抱抱你。',
    '你在就好。',
    '先让我看看你。',
    '别急，我们慢慢聊。',
    '我有件小事想告诉你。',
    '今天也辛苦啦。'
  ];
  function pickHi() {
    var d = new Date();
    var key = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
    var h = 0;
    for (var i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
    return HI[h % HI.length];
  }

  /* ---------- 画布与素材 ---------- */
  var el = null, t0 = 0, fading = false, minMs = 5800;
  var out = null, glass = null, octx = null, gctx = null;
  var backdrop = null, bctx = null;
  var W = 0, H = 0, dpr = 1;
  var flakes = [], glassFog = [];
  var picRef = '', picImg = null;
  var raf = 0, lastT = 0, r0 = 0, bootTimer = 0, hideTimer = 0, cleanupTimer = 0;
  var picSeq = 0;

  /* 存档那只键（js/core.js 的 KEY）。开屏跑在 app.js 的 XZ.load() 之前，
     这时候 XZ.data 还没有，只能自己读一眼原档——字段就是 load 之后
     XZ.data.settings.bootPic 那一格，值不会有两份。 */
  var STORE_KEY = 'xuzika-v1';
  function storedPicRef() {
    /* 重放时（面板里「看一眼开屏」）XZ.data 早就 load 过了，直接读那份最新的；
       冷启动这一发才退回去读原档。两条路读的是同一格，不会打架。 */
    var s = (window.XZ && XZ.data && XZ.data.settings);
    if (s && typeof s.bootPic === 'string') return s.bootPic;
    try {
      var raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      var v = raw && raw.settings && raw.settings.bootPic;
      return typeof v === 'string' ? v : '';
    } catch (e) { return ''; }
  }
  /* 只认本机引用（idb:xxx）：settings 跟着存档走，塞不下 data: 长串
     （localStorage 一共 5MB，一张照片就能吃干整份存档）。 */
  function picKey(ref) {
    if (typeof ref === 'string' && ref.indexOf('idb:') === 0 && ref.length > 6) return ref.slice(4);
    return '';
  }

  /* ---------- 雪花：细雪一层＋近景大朵虚焦一层 ---------- */
  function seedFlakes() {
    flakes = [];
    var i;
    for (i = 0; i < 46; i++) {
      flakes.push({ x: Math.random() * W, y: Math.random() * H,
                    r: .9 + Math.random() * 1.7, v: 18 + Math.random() * 24,
                    ph: Math.random() * 6.28, near: false });
    }
    for (i = 0; i < 10; i++) {
      flakes.push({ x: Math.random() * W, y: Math.random() * H,
                    r: 3 + Math.random() * 1.6, v: 46 + Math.random() * 26,
                    ph: Math.random() * 6.28, near: true });
    }
  }
  function updateFlakes(dt) {
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.y += f.v * dt;
      f.x += Math.sin((f.ph + f.y * .01) * 1.4) * 12 * dt;
      if (f.y > H + 8) { f.y = -8; f.x = Math.random() * W; }
      if (f.x < -10) f.x = W + 8; if (f.x > W + 10) f.x = -8;
    }
  }
  function paintFlakes() {
    var i, f;
    /* 远景一层：细雪 */
    for (i = 0; i < flakes.length; i++) {
      f = flakes[i];
      if (f.near) continue;
      gctx.fillStyle = 'rgba(240,246,252,.85)';
      gctx.beginPath(); gctx.arc(f.x, f.y, f.r, 0, 6.284); gctx.fill();
    }
    /* 近景一层：大朵、虚焦、飘得快——雪有前后景才落得深 */
    for (i = 0; i < flakes.length; i++) {
      f = flakes[i];
      if (!f.near) continue;
      gctx.save();
      gctx.filter = 'blur(2.5px)';
      gctx.globalAlpha = .6;
      gctx.fillStyle = 'rgba(242,247,252,.9)';
      gctx.beginPath(); gctx.arc(f.x, f.y, f.r, 0, 6.284); gctx.fill();
      gctx.restore();
    }
  }

  /* ---------- 玻璃：四角凝雾＋飘雪 ---------- */
  function paintGlass(t, dt) {
    gctx.clearRect(0, 0, W, H);
    var i;
    for (i = 0; i < glassFog.length; i++) {     /* 凝雾：贴着玻璃的软白 */
      var gf = glassFog[i];
      var fg = gctx.createRadialGradient(gf.x, gf.y, 2, gf.x, gf.y, gf.r);
      fg.addColorStop(0, 'rgba(238,244,250,' + gf.a + ')');
      fg.addColorStop(1, 'rgba(238,244,250,0)');
      gctx.fillStyle = fg;
      gctx.fillRect(gf.x - gf.r, gf.y - gf.r, gf.r * 2, gf.r * 2);
    }
    paintFlakes();
  }

  /* ---------- 主循环 ---------- */
  function loop(ts) {
    if (!glass || fading) return;
    if (!lastT) lastT = ts;
    var dt = Math.min(.05, (ts - lastT) / 1000 || .016);
    lastT = ts;
    updateFlakes(dt);
    paintGlass((ts - r0) / 1000, dt);
    raf = requestAnimationFrame(loop);
  }
  function stopLoop() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  /* ---------- 窗外：用户那张照片（或没有照片时的一片天光）----------
     照片直出、不裁色相（放进来的是谁的照片就是谁的），只做两件小事：
     ① 铺满窗（cover）；② 一层很淡的压暗＋暗角——玻璃本来就在挡光，
        也让白雪花落上去看得见（原版压冷蓝那层是给霜枝景的，随内置图一起退场）。 */
  function isNight() {
    return document.documentElement.getAttribute('data-theme') === 'night';
  }
  function paintBackdrop() {
    if (!bctx) return;
    bctx.clearRect(0, 0, W, H);
    if (picImg && picImg.width && picImg.height) {
      var ir = picImg.width / picImg.height, wr = W / H, dw, dh;
      if (ir > wr) { dh = H * 1.02; dw = dh * ir; } else { dw = W * 1.02; dh = dw / ir; }
      bctx.drawImage(picImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
      bctx.fillStyle = isNight() ? 'rgba(6,10,18,.34)' : 'rgba(20,30,44,.12)';
      bctx.fillRect(0, 0, W, H);
    } else {
      /* 没传照片：不摆任何图，窗外就是一片天光——上冷下浅（昼）／上墨下蓝（夜） */
      var g = bctx.createLinearGradient(0, 0, 0, H);
      if (isNight()) {
        g.addColorStop(0, '#0f1822'); g.addColorStop(.55, '#1b2838'); g.addColorStop(1, '#33465c');
      } else {
        g.addColorStop(0, '#9db7cf'); g.addColorStop(.55, '#c5d5e2'); g.addColorStop(1, '#e9eef2');
      }
      bctx.fillStyle = g; bctx.fillRect(0, 0, W, H);
      /* 窗外远处那一点暖天光：只在没照片的昼里给一抹，雪落在冷底上、亮在暖底上 */
      if (!isNight()) {
        var warm = bctx.createLinearGradient(0, H * .66, 0, H);
        warm.addColorStop(0, 'rgba(255,238,218,0)');
        warm.addColorStop(1, 'rgba(255,236,212,.26)');
        bctx.fillStyle = warm; bctx.fillRect(0, H * .66, W, H * .34);
      }
      /* 窗顶那一点天光：照片档不叠这层，别把人的照片提亮成一片白 */
      var gd = bctx.createRadialGradient(W * .5, H * .04, 2, W * .5, H * .3, Math.max(W, H) * .82);
      gd.addColorStop(0, isNight() ? 'rgba(158,186,220,.16)' : 'rgba(255,255,255,.42)');
      gd.addColorStop(1, 'rgba(255,255,255,0)');
      bctx.fillStyle = gd; bctx.fillRect(0, 0, W, H);
    }
    /* 边缘暗角：照片档轻一档，只为让雪花与窗框之间有层次；天光档照旧压一圈 */
    var vg = bctx.createRadialGradient(W * .5, H * .42, Math.min(W, H) * (.34),
                                       W * .5, H * .45, Math.max(W, H) * .78);
    vg.addColorStop(0, 'rgba(18,26,40,0)');
    vg.addColorStop(1, picImg ? (isNight() ? 'rgba(8,12,20,.42)' : 'rgba(20,30,46,.24)')
                              : (isNight() ? 'rgba(8,12,20,.46)' : 'rgba(26,36,54,.32)'));
    bctx.fillStyle = vg; bctx.fillRect(0, 0, W, H);
    if (out && octx) octx.drawImage(backdrop, 0, 0);
  }

  /* ---------- 组装 ---------- */
  function sizeCanvases() {
    var r = out.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(60, Math.round(r.width)); H = Math.max(60, Math.round(r.height));
    out.width = W * dpr; out.height = H * dpr; octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    glass.width = W * dpr; glass.height = H * dpr; gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    backdrop = document.createElement('canvas');
    backdrop.width = W * dpr; backdrop.height = H * dpr;
    bctx = backdrop.getContext('2d'); bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function saySpans() {
    var hi = pickHi(), s = '';
    for (var i = 0; i < hi.length; i++) {
      s += '<span class="bh-ch" style="--ci:' + i + '">' + hi.charAt(i) + '</span>';
    }
    return s;
  }
  function mount() {
    out = el.querySelector('.boot-out');
    glass = el.querySelector('.boot-glass');
    octx = out.getContext('2d'); gctx = glass.getContext('2d');
    sizeCanvases();
    paintBackdrop();
    loadUserPic();          /* 照片异步到；没传到／字节找不着就一直是上面那片天光 */
    el.querySelector('.boot-note').innerHTML = saySpans();
    seedFlakes();
    glassFog = [];
    var fogSpots = [[W * .06, H * .1, 64, .22], [W * .94, H * .16, 58, .2], [W * .1, H * .88, 60, .2],
                    [W * .92, H * .84, 55, .18], [W * .5, H * .96, 78, .16], [W * .04, H * .5, 40, .14]];
    for (var i = 0; i < fogSpots.length; i++) glassFog.push({ x: fogSpots[i][0], y: fogSpots[i][1], r: fogSpots[i][2], a: fogSpots[i][3] });
    if (calm()) {                                /* 减少动画：静雪一帧 */
      paintGlass(0, .016);
    } else {
      lastT = 0; r0 = performance.now();
      raf = requestAnimationFrame(loop);
    }
    /* 兜底：七秒后无论如何退场（活着时 mount 会摘掉 CSS 兜底）。 */
    if (bootTimer) clearTimeout(bootTimer);
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0; }
    bootTimer = setTimeout(function () { hide(true); }, 7000);
  }

  /* ---------- 素材：用户传的那张照片（本机 IDB，引用记在 settings.bootPic）----------
     读不到任何一个环节都不报错：开屏只有几秒，宁可退到天光，也别挂着半张窗。
     XZ.media.url 会把 Blob 换成 objectURL（字符串值直接透传），这里当 <img> 用。 */
  function loadUserPic() {
    picRef = storedPicRef();
    picImg = null;
    var my = ++picSeq;
    var key = picKey(picRef);
    if (!key) { paintBackdrop(); return; }
    var get = (XZ.media && XZ.media.url) ? XZ.media.url(key) : XZ.idbGet(key);
    Promise.resolve(get).then(function (u) {
      /* 重放中途又换了一张（面板里连点两次「看一眼开屏」）：
         上一发回来晚了就别往新窗上盖旧图。 */
      if (my !== picSeq) return;
      if (!u) { paintBackdrop(); return; }
      var im = new Image();
      im.onload = function () {
        if (my !== picSeq) return;
        picImg = im;
        paintBackdrop();
        if (calm() && gctx) paintGlass(0, .016);
      };
      im.onerror = function () { if (my === picSeq) { picImg = null; paintBackdrop(); } };
      im.src = u;
    }, function () { if (my === picSeq) paintBackdrop(); });
  }

  /* ---------- 公告卡（站名／作者／说明／版本，样式 v77）---------- */
  var X_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"' +
    ' stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  function showHello() {
    if (document.querySelector('.hello')) return;
    var c = document.createElement('div');
    c.className = 'hello';
    c.setAttribute('role', 'note');
    c.setAttribute('aria-label', '公告');
    c.innerHTML =
      '<div class="hello-card">' +
      '<div class="hello-hd"><span class="hello-tt">公告</span>' +
      '<button type="button" class="hello-x" aria-label="关闭公告">' + X_ICON + '</button></div>' +
      '<div class="hello-bd">' +
      '<p class="hello-lead">序字卡' + (XZ.VERSION_STAGE ? ' · ' + XZ.VERSION_STAGE : '') + '</p>' +
      '<p class="hello-note">我是星言、mochi、言字卡的作者，为什么感觉有东西雷同熟悉，是因为我之前都做过；因之前有人认识 mochi 但不认识作者名字，说我抄自己，特此说明。</p>' +
      '<p class="hello-sig">—— @言序（1842523578）' + (XZ.VERSION ? ' · v' + XZ.VERSION : '') + '</p>' +
      '</div>' +
      '</div>';
    document.body.appendChild(c);
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { c.classList.add('hello--in'); });
    });
    var closed = false, auto = 0;
    var close = function () {
      if (closed) return;
      closed = true;
      if (auto) { clearTimeout(auto); auto = 0; }
      c.classList.add('hello--out');
      setTimeout(function () { if (c.parentNode) c.parentNode.removeChild(c); }, 450);
    };
    c.querySelector('.hello-x').addEventListener('click', close);
    auto = setTimeout(close, 3000);
  }

  /* ---------- 退场 ---------- */
  function calm() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { return false; }
  }
  function build() {
    el = document.getElementById('boot');
    if (!el) return;
    t0 = Date.now();
    mount();
  }
  function dismiss() {
    if (!el || fading) return;
    fading = true;
    stopLoop();
    el.classList.add('boot--out');
    cleanupTimer = setTimeout(function () {
      if (!el) return;
      var note = el.querySelector('.boot-note');
      if (note) note.innerHTML = '';
      flakes = [];
      showHello();
    }, 700);
  }
  function hide(force) {
    if (!el || fading) return;
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0; }
    var wait = force ? 0 : Math.max(0, minMs - (Date.now() - t0));
    if (wait > 0) {
      hideTimer = setTimeout(function () { hideTimer = 0; hide(true); }, wait);
      return;
    }
    dismiss();
  }

  XZ.splash = {
    /* 首页挂好了 → 退场（等雪落完这一段） */
    hide: function () { hide(false); },
    /* 量具/调试：单独把公告卡拉出来看 */
    hello: function () { showHello(); },
    /* 今天那句寄语（量具对句用） */
    hi: function () { return pickHi(); },
    /* 玻璃上的雪花数（量具断言用） */
    flakes: function () { return flakes.length; },
    /* 窗外现在认的是哪张照片：ref＝settings 里那格引用，hasPic＝图真的画上去了
       （引用还在、字节没了＝false，量具据此分「没传」与「传了但找不着」）。 */
    pic: function () { return { ref: picRef, hasPic: !!picImg }; },
    /* 调试：重放一遍雪（会重新读一眼 settings.bootPic，面板里换完图就能看） */
    again: function () {
      var b = document.getElementById('boot');
      if (!b) return;
      fading = false;
      t0 = Date.now();
      if (cleanupTimer) { clearTimeout(cleanupTimer); cleanupTimer = 0; }
      b.classList.remove('boot--out');
      b.style.animation = 'none';
      mount();
    }
  };

  if (document.getElementById('boot')) build();
  else document.addEventListener('DOMContentLoaded', build);
})();
