/* ===========================================================
   序字卡 · 开屏（js/boot.js）
   ------------------------------------------------------------
   开屏＝**一扇下雨的窗**（2026-11-21 十二改，codrops RainEffect 口径）。
   用户 brief：画面是一扇窗，玻璃上有缓缓滑落的雨滴，窗外是朦胧的雨景，
   室内一点暖光，每日随机一句寄语浮在窗下，停片刻淡出进聊天。
   天气系统整个退场（「不做那么多天气设计了……默认下雨就行」）。

   雨滴引擎（2D canvas，codrops RainEffect 的口径）：
     · **两张底**：rain-blur（窗外虚焦的雨云）铺在窗外；
       rain-sharp（清晰版）只做一件事——**透过水珠的折射**。
     · 每颗水珠：围绕圆心的多边形（9 点，半径抖动 ±18%＝「形状有切割」）；
       画法＝clip 形状 → 把 sharp 的对应区域放大 1.12 画进来（折射）→
       上沿白光、下沿暗影（「上面折射光底下是暗影」）→ 一圈亮边。
     · 动态：大珠（r≥4.2）沿玻璃缓缓滑落，左右微摆；滑过路径每隔一段
       **掉一颗小珠**（雨痕不连续）；路径上碰到小珠就**吃掉**（擦掉路径
       里的细小雨点），自己略变重；两珠相触**合并**（按面积合半径，
       重心按大小加权）。
     · 窗外另有极淡的斜雨一层（在玻璃 canvas 上、水珠之下）。
   每日寄语：HI 25 句按日期取模，逐字浮在窗下（位置/机制不变）。
   素材：rain-blur／rain-sharp 由 _scratch/gen_splash_rain.cjs 从
   Pexels 209831 生成（Pexels License），都在 sw.js SHELL 里。

   规矩：
     · 这是**壳**：盖住 .app，等首页挂好再退场（app.js 调 XZ.splash.hide()）。
     · 室内全白＋一盏暖灯（用户口径），夜色交给窗外的雨云演。
     · 动效要能关：减少动画档画一帧静珠。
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
  var el = null, t0 = 0, fading = false, minMs = 5800, cleanupTimer = 0;
  var out = null, glass = null, octx = null, gctx = null;
  var backdrop = null, bctx = null;        /* 窗外虚焦景（blur 图画进来一次） */
  var sharpCvs = null, sctx = null;        /* 折射源：清晰版画进来（尺寸对齐玻璃） */
  var W = 0, H = 0, dpr = 1;
  var drops = [], glassFog = [], rainLines = [];
  var blurImg = null, sharpImg = null, blurReady = false, sharpReady = false;
  var raf = 0, lastT = 0, r0 = 0, bootTimer = 0, hideTimer = 0, cleanupTimer = 0;
  var spawnAcc = 0;

  var BG_BLUR = 'assets/splash/rain-blur.webp';
  var BG_SHARP = 'assets/splash/rain-sharp.webp';

  /* ---------- 雨滴的形：9 点多边形（「形状有切割」）---------- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function makePts(rnd) {
    var pts = [], n = 10;
    for (var i = 0; i < n; i++) {
      var a = i / n * 6.2832 + (rnd() - .5) * .16;
      var rr = 1 + (rnd() - .5) * .22;
      pts.push([Math.sin(a) * rr, -Math.cos(a) * rr]);
    }
    return pts;
  }
  function dropPath(ctx, d) {          /* 相邻点取中点、二次曲线连——圆润的水珠形 */
    var p = d.pts, n = p.length;
    var mx = (p[n - 1][0] + p[0][0]) / 2 * d.r, my = (p[n - 1][1] + p[0][1]) / 2 * d.r;
    ctx.moveTo(mx, my);
    for (var i = 0; i < n; i++) {
      var nx = (p[i][0] + p[(i + 1) % n][0]) / 2 * d.r, ny = (p[i][1] + p[(i + 1) % n][1]) / 2 * d.r;
      ctx.quadraticCurveTo(p[i][0] * d.r, p[i][1] * d.r, nx, ny);
    }
    ctx.closePath();
  }
  function vyOf(r) {          /* 大珠才滑得动；越大越快 */
    return r < 4.2 ? 0 : Math.min(95, 12 + (r - 4.2) * (r - 4.2) * 1.0);
  }
  function makeDrop(x, y, r, isTrail) {
    return { x: x, y: y, r: r, pts: makePts(mulberry32(seedOf('' + Math.round(x) + Math.round(y) + Math.round(r) + Math.random()))),
             vy: isTrail ? 0 : vyOf(r), ph: Math.random() * 6.28, trailAcc: 0 };
  }
  function seedOf(s) {
    var h = 9;
    for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 387420489);
    return h >>> 0;
  }

  /* ---------- 每帧更新：滑落／擦除／合并／蒸发 ---------- */
  function updateDrops(t, dt) {
    var i, j;
    for (i = drops.length - 1; i >= 0; i--) {
      var d = drops[i];
      if (d.vy > 0) {
        var py = d.y;
        d.y += d.vy * dt;
        d.x += Math.sin(t * 1.15 + d.ph) * 8 * dt;
        d.trailAcc = (d.trailAcc || 0) + (d.y - py);
        /* 雨痕不连续：走一段掉一颗小珠 */
        if (d.trailAcc > 12) {
          d.trailAcc = 0;
          drops.push(makeDrop(d.x + (Math.random() - .5) * 3, d.y - 3, .8 + Math.random() * 1.5, true));
          if (drops.length > 200) {
            for (j = 0; j < drops.length; j++) if (drops[j].vy === 0) { drops.splice(j, 1); break; }
          }
        }
        if (d.y > H + d.r) {          /* 落出窗 → 回到顶部换一颗新的 */
          drops.splice(i, 1);
          drops.push(makeDrop(Math.random() * W, -10 - Math.random() * 16, 4.5 + Math.random() * 5));
          continue;
        }
        /* 擦掉路径里的细小雨点：碰到的静珠被吃掉，自己略变重 */
        for (j = drops.length - 1; j >= 0; j--) {
          var o = drops[j];
          if (o === d || o.vy > 0 || o.r >= d.r * .8) continue;
          var ddx = o.x - d.x, ddy = o.y - d.y;
          if (ddx * ddx + ddy * ddy < (d.r + o.r) * (d.r + o.r) * .72) {
            d.r = Math.min(16, Math.sqrt(d.r * d.r + o.r * o.r * .35));
            d.vy = vyOf(d.r);
            drops.splice(j, 1);
            if (i > j) i--;
          }
        }
      } else {
        /* 静珠慢慢蒸发，保持窗上永远是新鲜的水汽 */
        d.r -= dt * .12;
        if (d.r < .6) drops.splice(i, 1);
      }
    }
    /* 两颗雨珠相触 → 合并（面积合半径，重心按大小加权） */
    for (i = 0; i < drops.length; i++) {
      var A = drops[i];
      if (A.vy === 0) continue;
      for (j = drops.length - 1; j > i; j--) {
        var B = drops[j];
        if (B.vy === 0) continue;
        var dx = A.x - B.x, dy = A.y - B.y;
        var rr = (A.r + B.r) * .7;
        if (dx * dx + dy * dy < rr * rr) {
          var big = A.r >= B.r ? A : B, sm = A.r >= B.r ? B : A;
          var area = A.r * A.r + B.r * B.r;
          big.x = (A.x * B.r + B.x * A.r) / (A.r + B.r);
          big.y = (A.y * B.r + B.y * A.r) / (A.r + B.r);
          big.r = Math.min(11, Math.sqrt(area));
          big.vy = vyOf(big.r);
          drops.splice(j, 1);
          if (j === i) { i--; break; }
        }
      }
    }
    /* 顶部不断补新的大珠：雨一直下 */
    spawnAcc += dt;
    if (spawnAcc > .26) {
      spawnAcc = 0;
      drops.push(makeDrop(Math.random() * W, -10 - Math.random() * 14, 4.5 + Math.random() * 5.5));
      if (drops.length > 200) {
        for (j = 0; j < drops.length; j++) if (drops[j].vy === 0) { drops.splice(j, 1); break; }
      }
    }
  }

  /* ---------- 画珠：折射光在上、暗影在下 ---------- */
  function drawDrop(d) {
    /* 暗影（下） */
    gctx.save();
    gctx.translate(d.x + d.r * .12, d.y + d.r * .22);
    gctx.scale(1.06, .88);
    gctx.beginPath(); dropPath(gctx, d);
    gctx.fillStyle = 'rgba(6,10,16,.20)'; gctx.fill();
    gctx.restore();
    /* 折射（透过水珠看清晰版的景） */
    gctx.save();
    gctx.translate(d.x, d.y);
    gctx.beginPath(); dropPath(gctx, d); gctx.clip();
    var src = sharpReady ? sharpCvs : backdrop;
    var k = d.r * 2.1;
    if (src) {
      gctx.drawImage(src, (d.x - k / 2) * dpr, (d.y - k / 2) * dpr, k * dpr, k * dpr,
                     -d.r * 1.14, -d.r * 1.14, d.r * 2.28, d.r * 2.28);
    } else {
      gctx.fillStyle = 'rgba(120,136,152,.8)';
      gctx.fillRect(-d.r * 1.2, -d.r * 1.2, d.r * 2.4, d.r * 2.4);
    }
    /* 上面折射光、底下暗影 */
    var hl = gctx.createLinearGradient(0, -d.r, 0, d.r);
    hl.addColorStop(0, 'rgba(255,255,255,.32)');
    hl.addColorStop(.45, 'rgba(255,255,255,.03)');
    hl.addColorStop(1, 'rgba(8,14,22,.22)');
    gctx.fillStyle = hl;
    gctx.fillRect(-d.r * 1.2, -d.r * 1.2, d.r * 2.4, d.r * 2.4);
    gctx.restore();
    /* 一圈亮边 */
    gctx.beginPath(); dropPath(gctx, d);
    gctx.strokeStyle = 'rgba(255,255,255,.30)'; gctx.lineWidth = 1; gctx.stroke();
  }
  /* 小珠用省笔渲染：一颗亮点（性能保护） */
  function drawDropCheap(d) {
    gctx.beginPath(); gctx.arc(d.x, d.y, d.r, 0, 6.284);
    gctx.fillStyle = 'rgba(202,218,234,.30)'; gctx.fill();
    gctx.beginPath(); gctx.arc(d.x - d.r * .3, d.y - d.r * .35, d.r * .42, 0, 6.284);
    gctx.fillStyle = 'rgba(240,246,252,.55)'; gctx.fill();
  }

  /* ---------- 玻璃层：凝雾 → 窗外斜雨 → 水珠 ---------- */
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
    /* 窗外极淡的一层斜雨 */
    gctx.strokeStyle = 'rgba(206,220,236,.16)';
    gctx.lineWidth = 1;
    for (i = 0; i < rainLines.length; i++) {
      var rl = rainLines[i];
      rl.y += rl.v * dt; rl.x += rl.v * .1 * dt;
      if (rl.y > H + 20) { rl.y = -20 - Math.random() * 40; rl.x = Math.random() * (W + 60) - 30; }
      gctx.beginPath();
      gctx.moveTo(rl.x, rl.y);
      gctx.lineTo(rl.x - rl.v * .024, rl.y - rl.len);
      gctx.stroke();
    }
    for (i = 0; i < drops.length; i++) {
      if (drops[i].r < 2.2) drawDropCheap(drops[i]);
      else drawDrop(drops[i]);
    }
  }

  /* ---------- 主循环 ---------- */
  function loop(ts) {
    if (!glass || fading) return;
    if (!lastT) lastT = ts;
    var dt = Math.min(.05, (ts - lastT) / 1000 || .016);
    lastT = ts;
    updateDrops((ts - r0) / 1000, dt);
    paintGlass((ts - r0) / 1000, dt);
    raf = requestAnimationFrame(loop);
  }
  function stopLoop() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  /* ---------- 窗外虚焦景：blur 图铺一次 ---------- */
  function paintBackdrop() {
    if (!bctx) return;
    bctx.clearRect(0, 0, W, H);
    if (blurReady) {
      var ir = blurImg.width / blurImg.height, wr = W / H, dw, dh;
      if (ir > wr) { dh = H * 1.06; dw = dh * ir; } else { dw = W * 1.06; dh = dw / ir; }
      bctx.drawImage(blurImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
    } else {
      var g = bctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#39434f'); g.addColorStop(.6, '#4a5866'); g.addColorStop(1, '#252d38');
      bctx.fillStyle = g; bctx.fillRect(0, 0, W, H);
    }
    var v = bctx.createLinearGradient(0, 0, 0, H);
    v.addColorStop(0, 'rgba(8,12,20,.22)'); v.addColorStop(1, 'rgba(8,12,20,.08)');
    bctx.fillStyle = v; bctx.fillRect(0, 0, W, H);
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
    sharpCvs = document.createElement('canvas');
    sharpCvs.width = W * dpr; sharpCvs.height = H * dpr;
    sctx = sharpCvs.getContext('2d'); sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSharp();
  }
  function drawSharp() {
    if (!sctx || !sharpImg) return;
    var ir = sharpImg.width / sharpImg.height, wr = W / H, dw, dh;
    if (ir > wr) { dh = H * 1.06; dw = dh * ir; } else { dw = W * 1.06; dh = dw / ir; }
    sctx.clearRect(0, 0, W, H);
    sctx.drawImage(sharpImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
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
    el.querySelector('.boot-note').innerHTML = saySpans();
    if (sharpReady) drawSharp();
    /* 撒珠：小珠铺面，几颗大珠开滑 */
    var rnd = mulberry32(20261121);
    for (var i = 0; i < 90; i++) {
      var u = rnd();
      var r = u < .6 ? 1.2 + rnd() * 2.6 : u < .9 ? 3 + rnd() * 3 : 5.5 + rnd() * 4;
      drops.push(makeDrop(rnd() * W, rnd() * H, r, r < 4.2));
    }
    glassFog = [];
    var fogSpots = [[W * .06, H * .1, 64, .16], [W * .94, H * .16, 58, .14], [W * .1, H * .88, 60, .15],
                    [W * .92, H * .84, 55, .13], [W * .5, H * .96, 78, .12], [W * .04, H * .5, 40, .1]];
    for (i = 0; i < fogSpots.length; i++) glassFog.push({ x: fogSpots[i][0], y: fogSpots[i][1], r: fogSpots[i][2], a: fogSpots[i][3] });
    rainLines = [];
    for (i = 0; i < 22; i++) rainLines.push({ x: Math.random() * (W + 60) - 30, y: Math.random() * H, len: 10 + Math.random() * 10, v: 260 + Math.random() * 200 });
    if (calm()) {                                /* 减少动画：静珠一帧 */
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

  /* ---------- 素材：两张真图（blur 铺窗外、sharp 供折射）---------- */
  function loadPhotos() {
    blurImg = new Image();
    blurImg.onload = function () {
      blurReady = true;
      paintBackdrop();
      if (calm() && octx && glass) paintGlass(0, .016);
    };
    blurImg.src = BG_BLUR;
    sharpImg = new Image();
    sharpImg.onload = function () {
      sharpReady = true;
      drawSharp();
    };
    sharpImg.src = BG_SHARP;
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
      drops = [];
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
    /* 首页挂好了 → 退场（等雨下完这一段） */
    hide: function () { hide(false); },
    /* 量具/调试：单独把公告卡拉出来看 */
    hello: function () { showHello(); },
    /* 今天那句寄语（量具对句用） */
    hi: function () { return pickHi(); },
    /* 玻璃上的水珠数（量具断言用） */
    drops: function () { return drops.length; },
    /* 调试：重放一遍雨 */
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

  loadPhotos();
  if (document.getElementById('boot')) build();
  else document.addEventListener('DOMContentLoaded', build);
})();
