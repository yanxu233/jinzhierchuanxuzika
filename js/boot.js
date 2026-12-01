/* ===========================================================
   序字卡 · 开屏（js/boot.js）
   ------------------------------------------------------------
   开屏＝**一扇窗**（2026-11-26 十六改：默认雪景图整段退场——没传背景图时
   窗外不摆图，只留一句引导；传了图才随机抽一张）：
   室内永远一样（窗、帘、台），窗外是**用户自己批量传的照片**。

   分层（css/muse.css「开屏（窗景）」段）：
     .boot         室内：浅墙＋一盏暖灯（.boot-lamp，左上有光源的暖）
     .boot-rod/.boot-curt   窗帘杆＋两片白窗帘（轻轻晃）
     .boot-win     窗：白框 ＋ canvas 窗外照片/空纸 ＋ canvas 玻璃（凝雾＋天气）
     .boot-frame/.boot-sheen  白框倒角层＋玻璃反光（精装件）
     .boot-sill    窗台
     .boot-note    每日寄语（HI 25 句按日期取模，逐字浮现）

   窗外：**用户自己批量传的照片**（2026-11-26 十六改：单张 bootPic 升级成一组
   bootPics——data.settings.bootPics 是 'idb:bootbg-xxx' 的数组，字节在本机 IDB，
   入口「这台设备 → 开屏图片」，js/app.js 的 XZ.openBootPic；每次开屏随机抽一张，
   不连着抽同一张）。内置图一张不留（霜枝景、雨滴、assets/splash/ 全退场）。
   没传／传过但字节找不着（换机、清过存储）＝窗外空白，给一句引导去传图；
   开屏不许空窗卡住。

   天气（2026-11-27）：**壁纸随机之外再随机抽一档天气动画**，十档＝雨／雨夹雪／
   雪／小雪／薄雾／雪光／雷雨／大风／雨后／晴天（排除「停」）。跟抽壁纸同一口径：
   每次开屏现掷、不落盘，刷新／重放就换一掷；**不碰 settings.weather、不改
   data-season**——开屏这档是它自己的演出，跟主页面那套天气无关。
   背景音（2026-12-01）：这一档自己铺一条小循环背景音（js/sound.js 的
   XZ.sound.splash/splashStop），退场渐隐，不碰主页面的 ambient 底噪。
   **空窗也播**（用户口径）：天气画在玻璃 canvas 上，引导文字 z-index:4 仍盖在上头。
   雪系档复用下面那套雪花引擎，其余档只用低透明冰蓝／灰的细线、纱带、柔光，
   不加色相、不做闪电白闪。不要去搬 winter.js 的 .atmo 层——它在 .boot 背后。
   前一版 codrops 雨滴引擎收进 _retired/js/boot-rain-engine.js（随时接回，
   接回要自备 blur/sharp 两张采样图，assets/splash 已删）。

   规矩：
     · 这是**壳**：盖住 .app，等首页挂好再退场（app.js 调 XZ.splash.hide()）。
     · 室内全白＋一盏暖灯（用户口径），夜色交给窗外那张照片演。
     · 减少动画档照常飘、只放慢一档（dt × .45）——定住等于开屏什么都没有。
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

  /* ---------- 寄语自动念（2026-12-01；同日撤掉喇叭按钮）----------
     MiniMax 语音开着且至少一位联系人绑了 voice_id 时，开屏**一挂就自动发起**：
     先合成（不需要手势），拿到音频就试播——APK 的 WebView 免手势
     （MainActivity 里 setMediaPlaybackRequiresUserGesture(false)），
     开屏直接响；网页冷启动没有手势，多半被浏览器拦下，那就静默收场
     （2026-12-01 晚用户：「开屏不需要显示圈起来的按钮」，喇叭不再摆进页面）。
     音色从「绑了音色的联系人」里现掷一枚，几个人绑就几个人的声音随机挑；
     合成/缓存/静音口径都在 js/minimax.js 的 splashSpeak。
     念着期间开屏不自己退场：兜底钟清掉（自动播那发顺延到 7s，给合成留时间），
     hide() 见 sayHold 让路，念完（或念不出）那一拍再收；被拦路径补一拍 2.5s 退场钟。
     开屏拆掉时顺手停声。 */
  var SAY_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"' +
    ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M4 9.5h3.4L12 5.8v12.4l-4.6-3.7H4z"/>' +
    '<path d="M15.2 9.2a4 4 0 0 1 0 5.6M17.8 6.8a7.4 7.4 0 0 1 0 10.4"/></svg>';
  var sayBusy = false, sayHold = false;

  /* 排查落点（2026-12-01）：自动播每一拍都往 localStorage 'xz-say-log' 记一条
     （最近 10 条，查看存储面板里看得到）。真机「没有自动播」时对一眼就知道
     死在哪一步——unavail（没资格念）／auto-kick／synth-ok／play-start／
     play-blocked（浏览器拦）／synth-err／auto-out。只记这一件事，别的不碰。 */
  function sayTrace(step) {
    try {
      var k = 'xz-say-log', v = JSON.parse(localStorage.getItem(k) || '[]');
      if (!Array.isArray(v)) v = [];
      v.push({ t: Date.now(), s: String(step).slice(0, 80) });
      if (v.length > 10) v = v.slice(-10);
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {}
  }
  function sayAvail() {
    return !!(window.XZ && XZ.MiniMax && XZ.MiniMax.splashAvail && XZ.MiniMax.splashAvail());
  }
  function mountSay(note) {
    sayBusy = false; sayHold = false;
    if (!note) return null;
    if (!sayAvail()) { sayTrace('unavail'); return null; }
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'boot-say';
    b.setAttribute('aria-label', '朗读今日寄语');
    b.innerHTML = SAY_ICON;
    b.addEventListener('click', function () { sayPlay(b, false); });
    /* 2026-12-01 晚（用户：「开屏不需要显示圈起来的按钮」）：
       **不 appendChild**——开屏只自动念，人看不见任何按钮。这只游离的按钮
       只当状态位用（busy/playing 那几个类名照旧写在它身上，play() 也认它）。
       想再把按钮摆回来，这里 append 回去＋mount 里取法改回 querySelector 即可。 */
    return b;
  }
  /* auto＝开屏自动发起的那一 发：被拦不退场（喇叭兜底＋补退场钟）、合成失败不出声不 toast；
     手点的那一发被拦才 toast＋照常退场。 */
  function sayPlay(btn, auto) {
    if (!XZ.MiniMax || !XZ.MiniMax.splashSpeak || !XZ.MiniMax.play) return;
    if (btn.classList.contains('playing')) {    /* 正在念：再点一下＝收 */
      XZ.MiniMax.stop();
      btn.classList.remove('playing');
      btn.innerHTML = SAY_ICON;
      sayHold = false; sayBusy = false;
      hide(true);
      return;
    }
    if (sayBusy) return;
    sayBusy = true;
    btn.classList.add('busy');
    /* 点播期间别让兜底钟／minMs 到点把开屏收走 */
    if (bootTimer) { clearTimeout(bootTimer); bootTimer = 0; }
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0; }
    sayHold = true;
    XZ.MiniMax.splashSpeak(pickHi()).then(function (u) {
      if (!el || fading) return;          /* 开屏这会儿已经收了，别再出声 */
      sayTrace('synth-ok');
      btn.classList.remove('busy');
      /* 声音要出场了，把天气背景音收了，别两道声叠着 */
      try { if (XZ.sound && XZ.sound.splashStop) XZ.sound.splashStop(); } catch (e) {}
      XZ.MiniMax.play(u, btn, function () {
        sayHold = false; sayBusy = false;
        btn.innerHTML = SAY_ICON;
        hide(true);
      }, auto ? function () {
        /* 自动播被拦（网页冷启动没手势）：不硬闯——开屏不摆按钮了，只补一拍
           退场钟照常收，静默收场。 */
        sayTrace('play-blocked');
        sayHold = false; sayBusy = false;
        btn.classList.remove('playing');
        btn.innerHTML = SAY_ICON;
        if (bootTimer) clearTimeout(bootTimer);
        bootTimer = setTimeout(function () { bootTimer = 0; hide(true); }, 2500);
      } : null, auto ? function () {
        /* 真响起来了：兜底钟掐掉——开屏陪到底，念完那一下自己收 */
        sayTrace('play-start');
        if (bootTimer) { clearTimeout(bootTimer); bootTimer = 0; }
      } : null);
    }).catch(function (e) {
      sayTrace('synth-err:' + ((e && e.message) || e));
      btn.classList.remove('busy');
      sayHold = false; sayBusy = false;
      if (!auto && XZ.toast) XZ.toast((e && e.message) ? e.message : '这句念不出来。');
      hide(true);
    });
  }

  /* ---------- 画布与素材 ---------- */
  var el = null, t0 = 0, fading = false, minMs = 3200;
  var out = null, glass = null, octx = null, gctx = null;
  var backdrop = null, bctx = null;
  var W = 0, H = 0, dpr = 1;
  var flakes = [], glassFog = [], fogLayer = null, nearSprite = null, bandSprite = null;
  var picRef = '', picImg = null, picPool = [];
  var raf = 0, lastT = 0, lastPaint = 0, r0 = 0, bootTimer = 0, hideTimer = 0, cleanupTimer = 0, slow = 1;
  var picSeq = 0;
  /* 开屏天气：跟壁纸一样每次现掷、不落盘。forcedWx 只给 again(type) 的确定性重放用，
     掷完即清，不写 settings（主页面天气跟这一档完全无关；背景音是开屏自己的小循环）。 */
  var WX = ['rain', 'sleet', 'snow', 'flake', 'fog', 'glow', 'storm', 'wind', 'afterrain', 'clear'];
  var wxType = '', forcedWx = '', wxParts = [], wxBands = [], wxGlow = null;

  /* 存档那只键（js/core.js 的 KEY）。开屏跑在 app.js 的 XZ.load() 之前，
     这时候 XZ.data 还没有，只能自己读一眼原档——字段就是 load 之后
     XZ.data.settings.bootPics 那一格，值不会有两份。 */
  var STORE_KEY = 'xuzika-v1';
  /* 用户批量传的那组照片钥匙。冷启动 read 原档、重放读 XZ.data；两条路同一格。
     老档只有单张 bootPic，也一并收进来（load 里会正式搬家，这里先兜住冷启动那一发）。 */
  function storedPicRefs() {
    var raws = [];
    var s = (window.XZ && XZ.data && XZ.data.settings);
    if (s) {
      if (Array.isArray(s.bootPics)) raws = s.bootPics.slice();
      else if (typeof s.bootPic === 'string' && s.bootPic) raws = [s.bootPic];
    } else {
      try {
        var raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
        var st = raw && raw.settings;
        if (st) {
          if (Array.isArray(st.bootPics)) raws = st.bootPics.slice();
          else if (typeof st.bootPic === 'string' && st.bootPic) raws = [st.bootPic];
        }
      } catch (e) {}
    }
    var out = [], seen = {};
    for (var i = 0; i < raws.length; i++) {
      var k = picKey(raws[i]);
      if (k && !seen[k]) { seen[k] = 1; out.push('idb:' + k); }
    }
    return out;
  }
  /* 每次开屏现掷一张，不落盘——刷新／再打开就是新的一掷，跟精神体
     「刷新就重掷」同一口径。想「每张轮着来」是另一种规则，用户要的是随机。 */
  function pickPic() {
    picPool = storedPicRefs();
    if (!picPool.length) return '';
    return picPool[Math.floor(Math.random() * picPool.length)];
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
    for (i = 0; i < 32; i++) {
      flakes.push({ x: Math.random() * W, y: Math.random() * H,
                    r: .9 + Math.random() * 1.7, v: 18 + Math.random() * 24,
                    ph: Math.random() * 6.28, near: false });
    }
    for (i = 0; i < 6; i++) {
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
    /* 近景雪朵只画预渲染 sprite；每帧给 canvas 开 blur 滤镜是真机长任务来源。 */
    if (nearSprite) {
      gctx.globalAlpha = .6;
      for (i = 0; i < flakes.length; i++) {
        f = flakes[i];
        if (!f.near) continue;
        gctx.drawImage(nearSprite, f.x - 8, f.y - 8, 16, 16);
      }
      gctx.globalAlpha = 1;
    }
  }

  /* ---------- 开屏天气：十档现掷，全部画在玻璃 canvas 上 ----------
     不碰 winter.js 那套 .atmo：它在 .boot 背后，开屏根本看不见。
     雪系档直接复用下面那套 flakes（含近景虚焦 sprite）；其余档只补很轻的
     画布零件——低透明冰蓝细线、灰纱带、中性柔光，不加色相、不做闪电白闪。 */
  function wxSnowy() { return wxType === 'snow' || wxType === 'flake' || wxType === 'sleet'; }
  function wxRainy() { return wxType === 'rain' || wxType === 'storm' || wxType === 'sleet' || wxType === 'afterrain'; }
  function pickWx() {
    wxType = WX.indexOf(forcedWx) >= 0 ? forcedWx : WX[Math.floor(Math.random() * WX.length)];
    forcedWx = '';
  }
  function seedWeather() {
    wxParts = []; wxBands = []; wxGlow = null; flakes = [];
    var i;
    if (wxSnowy()) seedFlakes();
    if (wxRainy()) {
      var n = wxType === 'storm' ? 42 : (wxType === 'afterrain' ? 14 : 30);
      for (i = 0; i < n; i++) {
        wxParts.push({ x: Math.random() * W, y: Math.random() * H,
          v: 300 + Math.random() * (wxType === 'storm' ? 260 : 180),
          len: 9 + Math.random() * 9, a: .22 + Math.random() * .30 });
      }
    }
    if (wxType === 'wind') {
      for (i = 0; i < 12; i++) {
        wxParts.push({ x: Math.random() * W, y: Math.random() * H,
          v: 520 + Math.random() * 420, len: 34 + Math.random() * 46,
          a: .10 + Math.random() * .14, wind: true });
      }
    }
    if (wxType === 'fog' || wxType === 'afterrain') {
      var bn = wxType === 'fog' ? 4 : 2;
      for (i = 0; i < bn; i++) {
        wxBands.push({ y: H * (.10 + i * .22), w: W * (.7 + Math.random() * .5),
          v: 5 + Math.random() * 7, a: wxType === 'fog' ? .13 : .06, ph: Math.random() * 6.28 });
      }
    }
    if (wxType === 'glow' || wxType === 'clear') {
      wxGlow = { x: W * (.3 + Math.random() * .4), y: H * (.14 + Math.random() * .18),
        r: Math.max(W, H) * (.5 + Math.random() * .2),
        a: wxType === 'glow' ? .16 : .09 };
    }
  }
  function updateWeather(dt) {
    var i, p;
    for (i = 0; i < wxParts.length; i++) {
      p = wxParts[i];
      if (p.wind) {
        p.x += p.v * dt;
        if (p.x - p.len > W) { p.x = -p.len; p.y = Math.random() * H; }
      } else {
        p.y += p.v * dt;
        p.x -= p.v * .16 * dt;                       /* 雨丝略斜 */
        if (p.y > H + 20) { p.y = -p.len - Math.random() * 40; p.x = Math.random() * (W + 40); }
        if (p.x < -20) p.x = W + 10;
      }
    }
    for (i = 0; i < wxBands.length; i++) {
      wxBands[i].y += wxBands[i].v * dt;
      if (wxBands[i].y > H + 40) wxBands[i].y = -40;
    }
  }
  function paintWeather(t) {
    var i, p, b;
    /* 雾带在最底，雨丝／风线在上；软椭圆是预渲染的，逐帧只贴一次。 */
    for (i = 0; i < wxBands.length; i++) {
      b = wxBands[i];
      if (!bandSprite) continue;
      gctx.globalAlpha = b.a / .85;               /* sprite 中心 .85，还原成雾档 .13／雨后 .06 */
      gctx.drawImage(bandSprite,
        (W - b.w) / 2 + Math.sin(t * .18 + b.ph) * 12, b.y, b.w, 26);
      gctx.globalAlpha = 1;
    }
    if (wxGlow) {
      var col = wxType === 'glow' ? '124,156,182' : '255,255,255';  /* 雪光冰蓝／晴天中性白 */
      var gg = gctx.createRadialGradient(wxGlow.x, wxGlow.y, 0, wxGlow.x, wxGlow.y, wxGlow.r);
      gg.addColorStop(0, 'rgba(' + col + ',' + (wxGlow.a * (.78 + .22 * Math.sin(t * .7))).toFixed(3) + ')');
      gg.addColorStop(1, 'rgba(' + col + ',0)');
      gctx.fillStyle = gg;
      gctx.fillRect(0, 0, W, H);
    }
    for (i = 0; i < wxParts.length; i++) {
      p = wxParts[i];
      gctx.globalAlpha = p.a;
      if (p.wind) {
        gctx.fillStyle = '#e2eaf2';
        gctx.fillRect(p.x - p.len, p.y, p.len, 1);
      } else {
        gctx.strokeStyle = '#7c9cb6';
        gctx.lineWidth = 1.2;
        gctx.beginPath();
        gctx.moveTo(p.x, p.y - p.len);
        gctx.lineTo(p.x - p.len * .16, p.y);
        gctx.stroke();
      }
    }
    gctx.globalAlpha = 1;
  }

  /* ---------- 玻璃：四角凝雾＋天气 ---------- */
  function buildFogLayer() {
    fogLayer = document.createElement('canvas');
    fogLayer.width = W; fogLayer.height = H;
    var fx = fogLayer.getContext('2d');
    for (var i = 0; i < glassFog.length; i++) {
      var gf = glassFog[i];
      var fg = fx.createRadialGradient(gf.x, gf.y, 2, gf.x, gf.y, gf.r);
      fg.addColorStop(0, 'rgba(238,244,250,' + gf.a + ')');
      fg.addColorStop(1, 'rgba(238,244,250,0)');
      fx.fillStyle = fg;
      fx.fillRect(gf.x - gf.r, gf.y - gf.r, gf.r * 2, gf.r * 2);
    }
    /* 雾带用一枚预渲染的软椭圆：逐帧建渐变会在带子两头留下硬边（像横条）。 */
    if (!bandSprite) {
      bandSprite = document.createElement('canvas');
      bandSprite.width = 256; bandSprite.height = 64;
      var bx = bandSprite.getContext('2d');
      var bg = bx.createRadialGradient(128, 32, 4, 128, 32, 126);
      bg.addColorStop(0, 'rgba(150,158,168,.85)');
      bg.addColorStop(1, 'rgba(150,158,168,0)');
      bx.fillStyle = bg; bx.fillRect(0, 0, 256, 64);
    }
  }
  function buildNearSprite() {
    nearSprite = document.createElement('canvas');
    nearSprite.width = 32; nearSprite.height = 32;
    var sx = nearSprite.getContext('2d');
    sx.filter = 'blur(2.5px)';
    sx.fillStyle = 'rgba(242,247,252,.9)';
    sx.beginPath(); sx.arc(16, 16, 4.6, 0, 6.284); sx.fill();
  }
  function paintGlass(t, dt) {
    gctx.clearRect(0, 0, W, H);
    /* 2026-11-27：天气跟照片无关——空窗也播（引导文字 z-index:4 盖在上头）。
       凝雾是玻璃本身的，照片在不在都画；雪只由抽中的天气档决定。 */
    if (fogLayer) gctx.drawImage(fogLayer, 0, 0, W, H);
    paintWeather(t);
    paintFlakes();
  }

  /* ---------- 主循环 ---------- */
  function loop(ts) {
    if (!glass || fading) return;
    if (document.hidden) { lastT = 0; lastPaint = 0; raf = requestAnimationFrame(loop); return; }
    /* 开屏只需 30fps；60fps 在低端机上是整段主线程长任务，肉眼差别很小。 */
    if (ts - lastPaint < 33) { raf = requestAnimationFrame(loop); return; }
    lastPaint = ts;
    if (!lastT) lastT = ts;
    var dt = Math.min(.05, (ts - lastT) / 1000 || .016);
    lastT = ts;
    updateWeather(dt * slow);
    updateFlakes(dt * slow);
    paintGlass((ts - r0) / 1000, dt);
    raf = requestAnimationFrame(loop);
  }
  function stopLoop() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  /* ---------- 窗外：随机抽中的那张照片（没抽到＝空纸＋引导）----------
     照片直出、不裁色相（放进来的是谁的照片就是谁的），只做两件小事：
     ① 铺满窗（cover，2026-11-28 用户拍板「窗内铺满、保留窗框」——不拉伸，
        按原比例放大到盖住整扇窗，多出来的部分裁掉；方形图会裁掉左右两边）；
     ② 一层很淡的压暗＋暗角——玻璃本来就在挡光，也让白雪花落上去看得见
        （原版压冷蓝那层是给霜枝景的，随内置图一起退场）。
     ⚠ 2026-11-28「比例不对」的真因不在 cover 算法，而在下面把 backdrop 拷到
        out 时漏了 dpr：整张被多放大一档（实测 1.5 倍），方图只剩中间一小块。 */
  function isNight() {
    return document.documentElement.getAttribute('data-theme') === 'night';
  }
  /* 空窗那句引导：没抽到照片才露出来，点一下关掉开屏直接进面板传图。 */
  function paintGuide() {
    if (!el) return;
    var b = el.querySelector('.boot-guide');
    if (!b) return;
    b.hidden = !!(picImg && picImg.width && picImg.height);
  }
  function guideTap() {
    if (!XZ.openBootPic) return;
    hide(true);
    XZ.openBootPic();
  }
  function paintBackdrop() {
    if (!bctx) return;
    bctx.clearRect(0, 0, W, H);
    if (picImg && picImg.width && picImg.height) {
      /* cover：按原比例放大到盖满整扇窗，多出的边裁掉（绝不等比拉歪）。
         1.02 是给 .boot-out 那层 1.03 放大留的余量，别让四边露出窗衬。 */
      var ir = picImg.width / picImg.height, wr = W / H, dw, dh;
      if (ir > wr) { dh = H * 1.02; dw = dh * ir; } else { dw = W * 1.02; dh = dw / ir; }
      bctx.drawImage(picImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
      bctx.fillStyle = isNight() ? 'rgba(6,10,18,.34)' : 'rgba(20,30,44,.12)';
      bctx.fillRect(0, 0, W, H);
      /* 照片档才压暗角，让雪花与窗框之间有层次；照片不染任何色相（放进来是谁的就是谁的） */
      var vg = bctx.createRadialGradient(W * .5, H * .42, Math.min(W, H) * (.34),
                                         W * .5, H * .45, Math.max(W, H) * .78);
      vg.addColorStop(0, 'rgba(18,26,40,0)');
      vg.addColorStop(1, isNight() ? 'rgba(8,12,20,.42)' : 'rgba(20,30,46,.24)');
      bctx.fillStyle = vg; bctx.fillRect(0, 0, W, H);
    } else {
      /* 没传照片（也含传过但字节丢了）：窗外只留一张中性纸面＋一句引导，
         天光／暖光／暗角／雪全撤（2026-11-26 十六改用户口径「开屏的图片删掉」）。
         引导的字是 DOM（.boot-guide），这里只铺纸，昼夜各一档灰。 */
      var pg = bctx.createLinearGradient(0, 0, 0, H);
      if (isNight()) { pg.addColorStop(0, '#2c323a'); pg.addColorStop(1, '#242930'); }
      else { pg.addColorStop(0, '#f2f4f5'); pg.addColorStop(1, '#e7eaec'); }
      bctx.fillStyle = pg; bctx.fillRect(0, 0, W, H);
    }
    paintGuide();
    /* backdrop 的像素尺寸是 W*dpr，而 octx 自带 dpr 变换；不写目标尺寸会被再放大
       一档 dpr（实测 1.5 倍），正方形图只剩中间一块——2026-11-28「比例不对」的真因。 */
    if (out && octx) octx.drawImage(backdrop, 0, 0, W, H);
  }

  /* ---------- 组装 ---------- */
  function sizeCanvases() {
    var r = out.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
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
    picImg = null;                 /* 重放时别端着上一发那张，先归零再画空窗/引导 */
    pickWx(); seedWeather();       /* 天气与照片各自现掷一档：空窗也照常播 */
    /* 天气背景音（2026-12-01）：按这一发抽到的档铺一条小循环背景音，
       开屏退场（dismiss）由 XZ.sound.splashStop() 渐隐断连。开屏天气不写
       settings.weather，所以走 XZ.sound.splash(type) 那条独立声部。
       冷启动没手势、静音、天气音关掉、场景音在播时它自己退场，不报错、不补一声。 */
    try { if (XZ.sound && XZ.sound.splash) XZ.sound.splash(wxType); } catch (e) {}
    paintBackdrop();
    loadUserPic();          /* 照片异步到；没传到／字节找不着就一直是上面那张空纸＋引导 */
    var note = el.querySelector('.boot-note');
    /* 寄语上方的日期小标（2026-11-28）：窗下那片空白给一枚出处——CSS 的
       .boot-note::before 读这个属性，字不走逐字浮现，开屏一上来就在，先有「页眉」。 */
    var d = new Date(), wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
    note.setAttribute('data-date', (d.getMonth() + 1) + '月' + d.getDate() + '日 · ' + wd);
    note.innerHTML = saySpans();
    var sayBtn = mountSay(note);  /* 只自动念；按钮不摆进页面（2026-12-01 用户口径） */
    /* 自动播（2026-12-01 用户口径「要自动播放」）：开屏一挂就发起——先合成
       （不需要手势），APK WebView 免手势直接响；网页冷启动多半被浏览器拦，
       补一拍退场钟照常收。合成要几秒，兜底钟从 4.5s 顺延到 7s。 */
    if (sayBtn) {
      sayTrace('auto-kick');
      sayPlay(sayBtn, true);
      if (bootTimer) clearTimeout(bootTimer);
      /* 兜底退场（自动播那发 7s 起）：合成还在飞（sayBusy）多半是慢网，
         别把开屏硬关——音频回来发现 fading 就丢了，等于「没有自动播」。
         顺延一拍接着等；念完/被拦/念不出各自有收场，轮不到这里硬关。 */
      bootTimer = setTimeout(function sayOut() {
        if (sayBusy) { bootTimer = setTimeout(sayOut, 3000); return; }
        bootTimer = 0;
        sayTrace('auto-out');
        hide(true);
      }, 7000);
    }
    glassFog = [];
    var fogSpots = [[W * .06, H * .1, 64, .22], [W * .94, H * .16, 58, .2], [W * .1, H * .88, 60, .2],
                    [W * .92, H * .84, 55, .18], [W * .5, H * .96, 78, .16], [W * .04, H * .5, 40, .14]];
    for (var i = 0; i < fogSpots.length; i++) glassFog.push({ x: fogSpots[i][0], y: fogSpots[i][1], r: fogSpots[i][2], a: fogSpots[i][3] });
    buildFogLayer();
    buildNearSprite();
    /* 系统「减少动画」也照常飘——定住＝开屏什么都没有（历史反馈「根本没有动画」）。
       只把节奏放慢一档（dt × .45），主循环与正常档走同一条，不再分静／动两套。 */
    slow = calm() ? .45 : 1;
    lastT = 0; r0 = performance.now();
    paintGlass(0, .016);
    raf = requestAnimationFrame(loop);
    /* 兜底：4.5 秒后无论如何退场（活着时 mount 会摘掉 CSS 兜底）。 */
    if (bootTimer) clearTimeout(bootTimer);
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0; }
    bootTimer = setTimeout(function () { hide(true); }, 4500);
  }

  /* ---------- 素材：用户批量传的照片里随机抽一张（本机 IDB，引用记在 settings.bootPics）----------
     读不到任何一个环节都不报错：开屏只有几秒，宁可退到空纸＋引导，也别挂着半张窗。
     XZ.media.url 会把 Blob 换成 objectURL（字符串值直接透传），这里当 <img> 用。 */
  function loadUserPic() {
    picRef = pickPic();
    picImg = null;
    var my = ++picSeq;
    var key = picKey(picRef);
    if (!key) { paintBackdrop(); if (gctx) paintGlass(0, .016); return; }
    var get = (XZ.media && XZ.media.url) ? XZ.media.url(key) : XZ.idbGet(key);
    Promise.resolve(get).then(function (u) {
      /* 重放中途又抽了一张（面板里连点两次「看一眼开屏」）：
         上一发回来晚了就别往新窗上盖旧图。 */
      if (my !== picSeq) return;
      if (!u) { picImg = null; paintBackdrop(); if (gctx) paintGlass(0, .016); return; }
      var im = new Image();
      im.onload = function () {
        if (my !== picSeq) return;
        picImg = im;
        paintBackdrop();                 /* 天气已在 mount 里掷好，跟照片加载互不干扰 */
        if (gctx) paintGlass(0, .016);
      };
      im.onerror = function () {
        if (my !== picSeq) return;
        picImg = null; paintBackdrop(); if (gctx) paintGlass(0, .016);
      };
      im.src = u;
    }, function () {
      if (my === picSeq) { picImg = null; paintBackdrop(); if (gctx) paintGlass(0, .016); }
    });
  }

  /* ---------- 公告卡（站名／作者／红线／灵感／借鉴／版本，样式 v77＋v237）----------
     2026-12-01：正文加作者/红线/未成年人责任/灵感/借鉴/网络已有想法六段；
     3 秒自关撤掉（内容这么长读不完），改卡底一枚「确认进入」——
     点它或右上 × 才收，与红线那句「点击确认进入即视为年满 18」对上。 */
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
      '<p class="hello-lead">12.01 开始内测</p>' +
      '<p class="hello-note">禁止任何二传链接、APK、内测密码。</p>' +
      '<p class="hello-note">功能还没做完，测试是真的测试。</p>' +
      '<div class="hello-sec"><h3 class="hello-st">作者</h3>' +
      '<p class="hello-note">小红书 @言序（1842523578）</p>' +
      '<p class="hello-note">字卡传讯网站本质只是工具，建议根据个人习惯调整概率和适应使用。</p></div>' +
      '<div class="hello-sec"><h3 class="hello-st">红线</h3>' +
      '<p class="hello-note">未满 18 禁入 · 禁止二传链接与商用。</p>' +
      '<p class="hello-note">未满 18 周岁，禁止使用本站。</p>' +
      '<p class="hello-note">点击「确认进入」即视为你确认已年满 18 周岁，并已阅读、理解并同意本页全文。这份确认只在你本次打开里有效，下次进入会再请你读一遍；它不会上传，不属于数据收集。</p></div>' +
      '<div class="hello-sec"><h3 class="hello-st">未成年人使用的责任</h3>' +
      '<p class="hello-note">本站禁止未满 18 周岁的未成年人使用；未成年人违规使用的，相关责任由其本人及监护人承担。</p></div>' +
      '<div class="hello-sec"><h3 class="hello-st">灵感</h3>' +
      '<p class="hello-note">随机回复的基础逻辑、基础框架，灵感来源为 milk 字卡 · 小红书 @milk（2777299956）。</p></div>' +
      '<div class="hello-sec"><h3 class="hello-st">借鉴</h3>' +
      '<p class="hello-note">公用字卡＋专享字卡模式，借鉴自小红书 @默玉（8012400317）。</p>' +
      '<p class="hello-note">「提问」的单选与多选的选答案机制，借鉴自小红书 @FelixFelicis（9416318007）的「帮我决定」功能。</p></div>' +
      '<div class="hello-sec"><h3 class="hello-st">网络已有想法</h3>' +
      '<p class="hello-note">以下功能源于网络上已有的类似想法，但设计均由我独立完成：</p>' +
      '<p class="hello-note">换头像，灵感来自看到网络上有人提议小手机想要 chat 自己换头像。</p></div>' +
      '<p class="hello-sig">序字卡' + (XZ.VERSION ? ' · v' + XZ.VERSION : '') + '</p>' +
      '</div>' +
      '<div class="hello-ft">' +
      '<button type="button" class="hello-ok pbtn wide">确认进入</button>' +
      '</div>' +
      '</div>';
    document.body.appendChild(c);
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { c.classList.add('hello--in'); });
    });
    var closed = false;
    var close = function () {
      if (closed) return;
      closed = true;
      c.classList.add('hello--out');
      setTimeout(function () { if (c.parentNode) c.parentNode.removeChild(c); }, 450);
    };
    c.querySelector('.hello-x').addEventListener('click', close);
    c.querySelector('.hello-ok').addEventListener('click', close);
  }

  /* ---------- 内测门（2026-12-01 十七改）：开屏退了先输密码才进 ----------
     用户口径：「开屏需要输入 425876 的密码才能进入」；公告卡同时写「禁止任何
     二传链接、APK、内测密码」。门只挂在开屏退场这一处——dismiss() 把开屏层
     拆干净（700ms）之后才落地，输对了再放公告卡；层级 150 在最上
     （弹层 100 / 公告卡 110 / 开屏 120）。
     通过记录落 localStorage：**这台设备只输一次**，之后刷新、关浏览器重开、
     APK 杀掉进程再进都不再拦（2026-12-01 用户口径：「只需要输入一次密码」；
     此前只落 sessionStorage，每开一次都要重输）。sessionStorage 只作老档迁移。
     ⚠ 无头/量具（navigator.webdriver）直接放行——几十支 CDP 量具都从冷启动开局，
       不放过全卡在门上；真机浏览器与 APK WebView 都不带这个标记，用户照旧要输。
       判据只认 webdriver，别拿 UA 或时间窗做旁路。
     ⚠ 纯前端门：源码里看得见这串码，它拦的是「随手点开链接的人」，不是逆向。 */
  var GATE_CODE = '425876';
  var GATE_KEY = 'xz-gate-ok';
  var gateEl = null;

  function gatePassed() {
    try { if (navigator.webdriver) return true; } catch (e) {}
    try { if (localStorage.getItem(GATE_KEY) === '1') return true; } catch (e) {}
    /* 老档：以前只落 sessionStorage，这次会话里已经输过的顺手升成长期记录 */
    try { if (sessionStorage.getItem(GATE_KEY) === '1') { gateMark(); return true; } } catch (e) {}
    return false;
  }
  function gateMark() {
    try { localStorage.setItem(GATE_KEY, '1'); } catch (e) {}
    try { sessionStorage.setItem(GATE_KEY, '1'); } catch (e) {}
  }

  /* 退场之后的总入口：没过门就拦，过了照旧出公告卡。
     ⚠ 量具契约：webdriver 也照旧拿到公告卡（_smoke_gate 钉着这一条），
       挡住的真点由各量具自己点掉「确认进入」——别在 boot 里给测试开后门。 */
  function enter() {
    if (gateEl) return;
    if (gatePassed()) { showHello(); return; }
    showGate();
  }

  function showGate() {
    if (gateEl) return;
    var g = document.createElement('div');
    g.className = 'gate';
    g.setAttribute('role', 'dialog');
    g.setAttribute('aria-modal', 'true');
    g.setAttribute('aria-label', '内测密码');
    g.innerHTML =
      '<form class="gate-card" novalidate>' +
      '<p class="gate-tt">序字卡</p>' +
      '<p class="gate-sub">内测中 · 请输入密码</p>' +
      '<input class="gate-in" type="password" inputmode="numeric" pattern="[0-9]*"' +
      ' maxlength="6" autocomplete="off" autocapitalize="off" spellcheck="false"' +
      ' aria-label="内测密码" placeholder="······">' +
      '<button class="gate-go" type="submit">进入</button>' +
      '<p class="gate-err" role="alert" aria-live="polite"></p>' +
      '</form>';
    document.body.appendChild(g);
    gateEl = g;

    var card = g.querySelector('.gate-card');
    var input = g.querySelector('.gate-in');
    var err = g.querySelector('.gate-err');
    var done = false;

    var ok = function () {
      if (done) return;
      done = true;
      gateMark();
      g.classList.add('gate--out');
      setTimeout(function () {
        if (g.parentNode) g.parentNode.removeChild(g);
        if (gateEl === g) gateEl = null;
        showHello();
      }, 380);
    };
    var bad = function () {
      if (done) return;
      err.textContent = '密码不对，再试一次';
      card.classList.remove('gate-bad');
      void card.offsetWidth;          /* 重播抖动：同一帧加同一个类名不回流，动画不会重跑 */
      card.classList.add('gate-bad');
      input.value = '';
      try { input.focus(); } catch (e) {}
    };

    card.addEventListener('submit', function (e) {
      e.preventDefault();
      if (input.value === GATE_CODE) ok(); else bad();
    });
    /* inputmode 只是要个数字键盘，粘贴进来照样能带字母——这一行把它滤成纯数字，
       顺便做「满六位对上就直接进」，省掉再点一次「进入」。 */
    input.addEventListener('input', function () {
      var d = input.value.replace(/\D/g, '').slice(0, 6);
      if (d !== input.value) input.value = d;
      if (err.textContent) err.textContent = '';
      if (d === GATE_CODE) ok();
    });
    /* 点在卡外的墙上＝把焦点交回输入框，别让人以为门卡死了 */
    g.addEventListener('mousedown', function (e) {
      if (e.target !== g) return;
      try { input.focus(); } catch (x) {}
    });

    requestAnimationFrame(function () {
      requestAnimationFrame(function () { g.classList.add('gate--in'); });
    });
    /* 等落地动画走完再聚焦：安卓自动弹键盘要用户手势，不弹也无妨，光标已经在框里 */
    setTimeout(function () { if (!done) { try { input.focus(); } catch (e) {} } }, 380);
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
    var guide = el.querySelector('.boot-guide');
    if (guide) guide.addEventListener('click', guideTap);
    mount();
  }
  function dismiss() {
    if (!el || fading) return;
    fading = true;
    stopLoop();
    /* 天气背景音跟着开屏一起退：渐隐约半秒，跟 .boot--out 的淡出同一节奏。 */
    try { if (XZ.sound && XZ.sound.splashStop) XZ.sound.splashStop(); } catch (e) {}
    /* 寄语点播还念着的话一起收声——开屏没了，声音不该飘进聊天页。 */
    try { if (XZ.MiniMax && XZ.MiniMax.stop) XZ.MiniMax.stop(); } catch (e) {}
    el.classList.add('boot--out');
    cleanupTimer = setTimeout(function () {
      if (!el) return;
      var note = el.querySelector('.boot-note');
      if (note) note.innerHTML = '';
      flakes = []; wxParts = []; wxBands = []; wxGlow = null;
      enter();
    }, 700);
  }
  function hide(force) {
    if (!el || fading) return;
    /* 寄语点播念着的时候，首页挂好那一下的 hide() 让路——念完（或出错）
       的那一拍自己 hide(true) 收。force（引导传图/调试重放）照旧直接收。 */
    if (sayHold && !force) return;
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
    /* 窗外现在抽到哪张：ref＝这次随机抽中的引用，hasPic＝图真的画上去了
       （引用在、字节没了＝false），count＝相册里一共几张（量具据此分「没传」与「传了但找不着」）。 */
    pic: function () { return { ref: picRef, hasPic: !!picImg, count: picPool.length }; },
    /* 当前开屏天气档（量具对档用）。跟 XZ.weather.current() 没关系，各掷各的。 */
    wx: function () { return wxType; },
    /* 这一档画了多少零件：雨丝/风线＋纱带＋光斑；雪系档另看 flakes()。 */
    parts: function () { return wxParts.length + wxBands.length + (wxGlow ? 1 : 0); },
    /* 调试：重放一遍窗景（壁纸与天气都重掷；传 type 可强制指定天气档，只影响这一发） */
    again: function (type) {
      var b = document.getElementById('boot');
      if (!b) return;
      fading = false;
      t0 = Date.now();
      if (cleanupTimer) { clearTimeout(cleanupTimer); cleanupTimer = 0; }
      stopLoop();
      flakes = [];                 /* 重掷：上一发的雪别留到新窗 */
      wxParts = []; wxBands = []; wxGlow = null;
      forcedWx = WX.indexOf(type) >= 0 ? type : '';
      b.classList.remove('boot--out');
      b.style.animation = 'none';
      mount();
    }
  };

  /* 内测门的调试钩子（量具从冷启动开局时先调 open() 再谈页面） */
  XZ.gate = {
    /* 当作已通过：门在就拆掉并把公告卡放出来，门不在就只记一笔 */
    open: function () {
      gateMark();
      if (!gateEl) return;
      var g = gateEl;
      gateEl = null;
      if (g.parentNode) g.parentNode.removeChild(g);
      showHello();
    },
    /* 门这会儿在不在（量具断言用） */
    on: function () { return !!gateEl; },
    /* 这次会话算不算已经过了（webdriver 恒 true） */
    passed: function () { return gatePassed(); },
    /* 忘记通过记录（下一次开屏重开门）——长期与老档两处一起清 */
    reset: function () {
      try { localStorage.removeItem(GATE_KEY); } catch (e) {}
      try { sessionStorage.removeItem(GATE_KEY); } catch (e) {}
    }
  };

  if (document.getElementById('boot')) build();
  else document.addEventListener('DOMContentLoaded', build);
})();
