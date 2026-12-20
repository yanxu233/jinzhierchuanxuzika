/* ===========================================================
   序字卡 · 开屏（js/boot.js）
   ------------------------------------------------------------
   开屏＝**一扇窗**，三档模式（2026-12-04）：
   · image：用户相册随机抽一张，带慢推镜、柔光与浮尘，不叠天气。
   · mix：按图片概率随机选图片或天气窗景；无照片时自动走窗景。
   · scene：随机天气＋时段，程序画统一街景与雨雪云雾，不依赖照片。
   室内永远一样（窗、帘、台、一点暖光），每日寄语三档都有。

   分层（css/muse.css「开屏（窗景）」段）：
     .boot         室内：浅墙＋一盏暖灯（.boot-lamp，左上有光源的暖）
     .boot-rod/.boot-curt   窗帘杆＋两片白窗帘（轻轻晃）
     .boot-win     窗：白框 ＋ canvas 窗外照片/程序街景 ＋ canvas 玻璃（凝雾＋天气）
     .boot-frame/.boot-sheen  白框倒角层＋玻璃反光（精装件）
     .boot-sill    窗台
     .boot-note    每日寄语（HI 25 句按日期取模，逐字浮现）

   图片模式：settings.bootPics 存 'idb:bootbg-xxx' 数组，字节在本机 IDB；
   每次开屏随机抽一张，不叠天气。
   没传／字节找不着（换机、清过存储）＝空窗＋引导，开屏不许卡住。

   天气窗景模式：十类天气＝晴天／多云／下雨／雷雨／下雪／日落／夜晚／
   雾天／雨后／春日，随机搭配清晨／午后／傍晚／夜晚。每次开屏现掷、不落盘，
   **不碰 settings.weather、不改 data-season**。背景音只属于窗景模式，
   退场渐隐，不碰主页面的 ambient 底噪。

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
     ⚠ 2026-12-19（iQOO Neo7「开屏时间莫名其妙变长」）：自动播**不再拦住开屏退场**——
     开屏照 minMs／首页挂好那一拍准时收，语音在背后接着念完（合成慢或音频长都不拖开屏；
     合成回来时开屏已收就不再出声）。手点的那一发仍由 sayHold 陪到念完；开屏拆掉时
     自动播的声不掐断，也别让它在开屏没了之后才开腔。 */
  var SAY_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"' +
    ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M4 9.5h3.4L12 5.8v12.4l-4.6-3.7H4z"/>' +
    '<path d="M15.2 9.2a4 4 0 0 1 0 5.6M17.8 6.8a7.4 7.4 0 0 1 0 10.4"/></svg>';
  var sayBusy = false, sayHold = false, sayAuto = false;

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
    sayBusy = false; sayHold = false; sayAuto = false;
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
      sayHold = false; sayBusy = false; sayAuto = false;
      hide(true);
      return;
    }
    if (sayBusy) return;
    sayBusy = true;
    sayAuto = !!auto;
    btn.classList.add('busy');
    /* 手点那发才让开屏陪着；自动播不拦退场（2026-12-19 起），也不清掉
       minMs／兜底钟——开屏按正常节奏收，语音在背后接着念。 */
    if (!auto) {
      if (bootTimer) { clearTimeout(bootTimer); bootTimer = 0; }
      if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0; }
      sayHold = true;
    }
    XZ.MiniMax.splashSpeak(pickHi()).then(function (u) {
      if (!el || fading) { sayBusy = false; sayAuto = false; return; }   /* 开屏这会儿已经收了，别再出声 */
      sayTrace('synth-ok');
      btn.classList.remove('busy');
      /* 声音要出场了，把天气背景音收了，别两道声叠着 */
      try { if (XZ.sound && XZ.sound.splashStop) XZ.sound.splashStop(); } catch (e) {}
      XZ.MiniMax.play(u, btn, function () {
        sayHold = false; sayBusy = false; sayAuto = false;
        btn.innerHTML = SAY_ICON;
        if (!auto) hide(true);
      }, auto ? function () {
        /* 自动播被拦（网页冷启动没手势）：不硬闯——静默收场，开屏照常按
           minMs／兜底钟退场。 */
        sayTrace('play-blocked');
        sayHold = false; sayBusy = false; sayAuto = false;
        btn.classList.remove('playing');
        btn.innerHTML = SAY_ICON;
      } : null, auto ? function () {
        /* 真响起来了：照常记一笔，不掐兜底钟、也不拦开屏退场。 */
        sayTrace('play-start');
      } : null);
    }).catch(function (e) {
      sayTrace('synth-err:' + ((e && e.message) || e));
      btn.classList.remove('busy');
      sayHold = false; sayBusy = false; sayAuto = false;
      if (!auto && XZ.toast) XZ.toast((e && e.message) ? e.message : '这句念不出来。');
      if (!auto) hide(true);
    });
  }

  /* ---------- 画布与素材 ---------- */
  /* 开屏最短停留（2026-12-08，用户「安卓/iOS 流畅度还能怎么优化」→ 开屏缩短）：
     原来 3200ms＋700ms 淡出，首页常常 0.9~1.2 秒就挂好了，却还要在窗景里干等
     两秒多——冷启动到能点约 4 秒，体感全压在它身上（6× CPU 节流实测 FCP 460ms、
     DCL 850ms，加载本身并不慢）。
     现在 1800ms：窗景（雪／天气／寄语）仍完整演一段，但不再把「想用」的人扣住。
     ⚠ 这是「最短」不是「固定」：首页没挂好时照旧等，兜底 7s／4.5s 那几枚不动。
     ⚠ 点播寄语（sayHold）与引导页（gate）各有自己的钟，不读这一枚。 */
  var el = null, t0 = 0, fading = false, minMs = 1800;
  var out = null, glass = null, octx = null, gctx = null;
  var backdrop = null, bctx = null;
  var W = 0, H = 0, dpr = 1;
  var flakes = [], glassFog = [], fogLayer = null, nearSprite = null, bandSprite = null;
  var picRef = '', picImg = null, picPool = [];
  var raf = 0, lastT = 0, lastPaint = 0, r0 = 0, bootTimer = 0, hideTimer = 0, cleanupTimer = 0, slow = 1;
  var bootHold = false, bootHoldTimer = 0;
  var picSeq = 0;
  /* 开屏三档：image 画用户相册；mix 按图片概率随机二选一；scene 画随机天气窗景。
     天气每次现掷、不落盘；forcedWx 只给 again(type) 的确定性重放用。
     旧档/量具的 sleet/flake/glow/wind 仍认，分别归到雨/雪/夜/多云。 */
  var bootMode = 'mix', bootSetting = 'mix';
  var WX = ['clear', 'cloudy', 'rain', 'storm', 'snow', 'sunset', 'night', 'fog', 'afterrain', 'spring'];
  var WX_ALIAS = { sleet: 'rain', flake: 'snow', glow: 'night', wind: 'cloudy' };
  var PERIODS = ['morning', 'afternoon', 'dusk', 'night'];
  var WX_NAME = { clear: '晴天', cloudy: '多云', rain: '下雨', storm: '雷雨', snow: '下雪',
    sunset: '日落', night: '夜晚', fog: '雾天', afterrain: '雨后', spring: '春日' };
  var PERIOD_NAME = { morning: '清晨', afternoon: '午后', dusk: '傍晚', night: '夜晚' };
  var wxType = '', forcedWx = '', wxKindType = '', periodType = '', sceneSeed = 1;
  var wxParts = [], wxBands = [], wxGlow = null;
  var drops = [], clouds = [], stars = [], petals = [], stormFlash = 0, cloudSprite = null;
  var dust = [];

  /* 开屏要的那两格（js/core.js 的 BOOT_KEY）。开屏跑在 app.js 的 XZ.load() 之前，
     这时候 XZ.data 还没有；大档的整份存档已经搬进 IndexedDB（2026-12-02），
     localStorage 里只剩一枚小件 xz-boot（每次落盘顺手写），所以先读它、再回落旧键。
     字段就是 load 之后 XZ.data.settings.bootPics 那一格，值不会有两份。 */
  var STORE_KEY = 'xuzika-v1';
  var BOOT_KEY = 'xz-boot';
  function bootCfg() {
    try {
      var o = JSON.parse(localStorage.getItem(BOOT_KEY) || 'null');
      if (o && typeof o === 'object') return o;
    } catch (e) {}
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { return null; }
  }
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
        var raw = bootCfg();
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
  /* 冷启动时 XZ.data 可能还没挂：先读 xz-boot，再回落旧整档。
     三档只有一个真值；没有旧档时默认混合。 */
  function storedBootMode() {
    var m = '';
    var s = (window.XZ && XZ.data && XZ.data.settings);
    if (s) m = s.bootMode;
    else {
      try {
        var raw = bootCfg(), st = raw && raw.settings;
        if (st) m = st.bootMode;
      } catch (e) {}
    }
    return m === 'image' || m === 'scene' ? m : 'mix';
  }
  function storedBootMix() {
    var n = 50;
    var s = (window.XZ && XZ.data && XZ.data.settings);
    if (s) n = Number(s.bootMix);
    else {
      try {
        var raw = bootCfg(), st = raw && raw.settings;
        if (st && st.bootMix != null) n = Number(st.bootMix);
      } catch (e) {}
    }
    return isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 50;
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

  /* ---------- 图片模式的浮尘光点：慢、少、只在照片前 ---------- */
  function seedDust() {
    dust = [];
    for (var i = 0; i < 22; i++) {
      dust.push({ x: Math.random() * W, y: Math.random() * H,
        r: .6 + Math.random() * 1.5, v: 3 + Math.random() * 7,
        ph: Math.random() * 6.28, a: .10 + Math.random() * .22 });
    }
  }
  function updateDust(dt) {
    for (var i = 0; i < dust.length; i++) {
      var p = dust[i];
      p.y -= p.v * dt;
      p.x += Math.sin(p.ph + p.y * .02) * 2.2 * dt;
      if (p.y < -8) { p.y = H + 8; p.x = Math.random() * W; }
    }
  }
  function paintDust(t) {
    for (var i = 0; i < dust.length; i++) {
      var p = dust[i];
      gctx.globalAlpha = p.a * (.65 + .35 * Math.sin(t * .8 + p.ph));
      gctx.fillStyle = isNight() ? 'rgba(246,235,208,.9)' : 'rgba(255,250,232,.95)';
      gctx.beginPath(); gctx.arc(p.x, p.y, p.r, 0, 6.284); gctx.fill();
    }
    gctx.globalAlpha = 1;
  }

  /* ---------- 开屏天气：十档现掷，全部画在玻璃 canvas 上 ----------
     不碰 winter.js 那套 .atmo：它在 .boot 背后，开屏根本看不见。
     雪系档直接复用下面那套 flakes（含近景虚焦 sprite）；其余档只补很轻的
     画布零件——低透明冰蓝细线、灰纱带、中性柔光，不加色相、不做闪电白闪。 */
  function wxKind() { return WX_ALIAS[wxType] || wxType; }
  function wxSnowy() { return wxKind() === 'snow' || wxType === 'sleet' || wxType === 'flake'; }
  function wxRainy() { return wxKind() === 'rain' || wxKind() === 'storm' || wxKind() === 'afterrain' || wxType === 'sleet'; }
  function pickWx() {
    wxType = (WX.indexOf(forcedWx) >= 0 || WX_ALIAS[forcedWx]) ? forcedWx : WX[Math.floor(Math.random() * WX.length)];
    wxKindType = wxKind();
    forcedWx = '';
  }
  function pickPeriod() {
    if (wxKindType === 'sunset') return 'dusk';
    if (wxKindType === 'night') return 'night';
    return PERIODS[Math.floor(Math.random() * PERIODS.length)];
  }
  function soundWx() {
    return ({ cloudy: 'clear', sunset: 'clear', spring: 'clear' })[wxKindType] || wxKindType;
  }
  function buildCloudSprite() {
    if (cloudSprite) return;
    cloudSprite = document.createElement('canvas');
    cloudSprite.width = 256; cloudSprite.height = 96;
    var c = cloudSprite.getContext('2d');
    var g = c.createRadialGradient(128, 50, 8, 128, 50, 120);
    g.addColorStop(0, 'rgba(255,255,255,.78)');
    g.addColorStop(.55, 'rgba(255,255,255,.38)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.beginPath(); c.ellipse(128, 50, 124, 42, 0, 0, 6.284); c.fill();
  }
  function seedWeather() {
    wxParts = []; wxBands = []; wxGlow = null; flakes = [];
    drops = []; clouds = []; stars = []; petals = []; stormFlash = 0;
    if (bootMode !== 'scene') return;
    var i;
    if (wxSnowy()) seedFlakes();
    if (wxRainy()) {
      var n = wxKindType === 'storm' ? 42 : (wxKindType === 'afterrain' ? 14 : 30);
      for (i = 0; i < n; i++) {
        wxParts.push({ x: Math.random() * W, y: Math.random() * H,
          v: 300 + Math.random() * (wxKindType === 'storm' ? 260 : 180),
          len: 9 + Math.random() * 9, a: .18 + Math.random() * .24 });
      }
      /* 玻璃上的水珠：少、慢、长短不一，跟窗外雨丝是两层。 */
      var dn = wxKindType === 'storm' ? 16 : 11;
      for (i = 0; i < dn; i++) {
        drops.push({ x: Math.random() * W, y: Math.random() * H,
          r: 1.2 + Math.random() * 2.2, v: 10 + Math.random() * 24,
          a: .16 + Math.random() * .22 });
      }
    }
    /* 旧调试档仍保留：sleet 是雨雪都有，wind 是十二条风线。 */
    if (wxType === 'sleet' || wxType === 'flake') seedFlakes();
    if (wxType === 'wind') {
      for (i = 0; i < 12; i++) {
        wxParts.push({ x: Math.random() * W, y: Math.random() * H,
          v: 520 + Math.random() * 420, len: 34 + Math.random() * 46,
          a: .10 + Math.random() * .14, wind: true });
      }
    }
    if (wxKindType === 'cloudy' || wxKindType === 'clear' || wxKindType === 'spring' || wxKindType === 'night') {
      buildCloudSprite();
      var cn = wxKindType === 'cloudy' ? 5 : 3;
      for (i = 0; i < cn; i++) {
        clouds.push({ x: Math.random() * W, y: H * (.08 + Math.random() * .34),
          w: W * (.34 + Math.random() * .34), v: 3 + Math.random() * 7,
          a: wxKindType === 'cloudy' ? .30 : .16 });
      }
    }
    if (wxKindType === 'night') {
      for (i = 0; i < 26; i++) {
        stars.push({ x: Math.random() * W, y: Math.random() * H * .58,
          r: .5 + Math.random() * 1.1, ph: Math.random() * 6.28 });
      }
    }
    if (wxKindType === 'spring') {
      for (i = 0; i < 18; i++) {
        petals.push({ x: Math.random() * W, y: Math.random() * H,
          v: 16 + Math.random() * 22, ph: Math.random() * 6.28,
          r: 1.6 + Math.random() * 1.4, a: .35 + Math.random() * .30 });
      }
    }
    if (wxKindType === 'fog' || wxKindType === 'afterrain') {
      var bn = wxKindType === 'fog' ? 4 : 2;
      for (i = 0; i < bn; i++) {
        wxBands.push({ y: H * (.10 + i * .22), w: W * (.7 + Math.random() * .5),
          v: 5 + Math.random() * 7, a: wxKindType === 'fog' ? .13 : .06, ph: Math.random() * 6.28 });
      }
    }
    if (wxKindType === 'glow' || wxKindType === 'clear' || wxKindType === 'sunset' || wxKindType === 'spring') {
      wxGlow = { x: W * (.3 + Math.random() * .4), y: H * (.14 + Math.random() * .18),
        r: Math.max(W, H) * (.5 + Math.random() * .2),
        a: wxKindType === 'sunset' ? .18 : (wxKindType === 'spring' ? .10 : .09) };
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
    for (i = 0; i < drops.length; i++) {
      p = drops[i];
      p.y += p.v * dt;
      p.x += Math.sin(p.y * .04) * 1.8 * dt;
      if (p.y > H + 8) { p.y = -8; p.x = Math.random() * W; }
    }
    for (i = 0; i < clouds.length; i++) {
      p = clouds[i];
      p.x += p.v * dt;
      if (p.x - p.w > W) { p.x = -p.w; p.y = H * (.08 + Math.random() * .34); }
    }
    for (i = 0; i < petals.length; i++) {
      p = petals[i];
      p.y += p.v * dt;
      p.x += Math.sin(p.ph + p.y * .02) * 13 * dt;
      if (p.y > H + 8) { p.y = -8; p.x = Math.random() * W; }
    }
    if (wxKindType === 'storm') {
      if (stormFlash <= 0 && Math.random() < dt * .10) stormFlash = 1;
      stormFlash = Math.max(0, stormFlash - dt * 2.2);
    }
  }
  function paintWeather(t) {
    var i, p, b;
    if (bootMode !== 'scene') return;
    /* 雾带在最底，云、光、雨雪在其上。 */
    for (i = 0; i < wxBands.length; i++) {
      b = wxBands[i];
      if (!bandSprite) continue;
      gctx.globalAlpha = b.a / .85;
      gctx.drawImage(bandSprite,
        (W - b.w) / 2 + Math.sin(t * .18 + b.ph) * 12, b.y, b.w, 26);
    }
    gctx.globalAlpha = 1;
    if (wxGlow) {
      var col = wxKindType === 'sunset' ? '255,190,148' : (periodType === 'night' ? '170,198,226' : '255,255,255');
      var gx = wxGlow.x + Math.sin(t * .07) * W * .025;
      var gy = wxGlow.y + Math.cos(t * .05) * H * .012;
      var gg = gctx.createRadialGradient(gx, gy, 0, gx, gy, wxGlow.r);
      gg.addColorStop(0, 'rgba(' + col + ',' + (wxGlow.a * (.78 + .22 * Math.sin(t * .7))).toFixed(3) + ')');
      gg.addColorStop(1, 'rgba(' + col + ',0)');
      gctx.fillStyle = gg;
      gctx.fillRect(0, 0, W, H);
    }
    /* 雨后的彩虹用两秒慢慢显形，不突然糊在窗上。 */
    if (wxKindType === 'afterrain') {
      var rainbow = ['214,151,151', '222,185,137', '214,211,143', '151,194,163', '143,183,205'];
      gctx.globalAlpha = Math.min(1, t / 2.2) * .22;
      gctx.lineWidth = 5;
      for (i = 0; i < rainbow.length; i++) {
        gctx.strokeStyle = 'rgba(' + rainbow[i] + ',1)';
        gctx.beginPath(); gctx.arc(W * .70, H * .57, W * (.25 + i * .018), Math.PI * 1.08, Math.PI * 1.92); gctx.stroke();
      }
      gctx.globalAlpha = 1;
    }
    if (cloudSprite) {
      for (i = 0; i < clouds.length; i++) {
        p = clouds[i];
        gctx.globalAlpha = p.a;
        gctx.drawImage(cloudSprite, p.x, p.y, p.w, p.w * .375);
      }
      gctx.globalAlpha = 1;
    }
    for (i = 0; i < stars.length; i++) {
      p = stars[i];
      gctx.globalAlpha = .35 + .45 * (Math.sin(t * 1.7 + p.ph) * .5 + .5);
      gctx.fillStyle = '#f4f7fb';
      gctx.beginPath(); gctx.arc(p.x, p.y, p.r, 0, 6.284); gctx.fill();
    }
    gctx.globalAlpha = 1;
    for (i = 0; i < wxParts.length; i++) {
      p = wxParts[i];
      gctx.globalAlpha = p.a;
      if (p.wind) {
        gctx.fillStyle = '#e2eaf2';
        gctx.fillRect(p.x - p.len, p.y, p.len, 1);
      } else {
        gctx.strokeStyle = periodType === 'night' ? '#9fb6c9' : '#7c9cb6';
        gctx.lineWidth = 1.1;
        gctx.beginPath();
        gctx.moveTo(p.x, p.y - p.len);
        gctx.lineTo(p.x - p.len * .16, p.y);
        gctx.stroke();
      }
    }
    /* 玻璃水珠：椭圆身＋一点高光，慢慢滑落。 */
    for (i = 0; i < drops.length; i++) {
      p = drops[i];
      gctx.globalAlpha = p.a;
      gctx.fillStyle = periodType === 'night' ? '#b9cedd' : '#eaf2f8';
      gctx.beginPath(); gctx.ellipse(p.x, p.y, p.r * .72, p.r * 1.35, -.08, 0, 6.284); gctx.fill();
      gctx.globalAlpha = p.a * .7;
      gctx.fillStyle = '#ffffff';
      gctx.beginPath(); gctx.arc(p.x - p.r * .22, p.y - p.r * .35, Math.max(.45, p.r * .22), 0, 6.284); gctx.fill();
    }
    gctx.globalAlpha = 1;
    for (i = 0; i < petals.length; i++) {
      p = petals[i];
      gctx.save();
      gctx.translate(p.x, p.y);
      gctx.rotate(Math.sin(t * 1.2 + p.ph) * .8);
      gctx.globalAlpha = p.a;
      gctx.fillStyle = '#e7b7c4';
      gctx.beginPath(); gctx.ellipse(0, 0, p.r, p.r * .55, 0, 0, 6.284); gctx.fill();
      gctx.restore();
    }
    if (stormFlash > 0) {
      gctx.fillStyle = 'rgba(244,248,255,' + (stormFlash * .16).toFixed(3) + ')';
      gctx.fillRect(0, 0, W, H);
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
    if (fogLayer) gctx.drawImage(fogLayer, 0, 0, W, H);
    if (bootMode === 'image') paintDust(t);
    else { paintWeather(t); paintFlakes(); }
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
    if (bootMode === 'image') updateDust(dt * slow);
    else { updateWeather(dt * slow); updateFlakes(dt * slow); }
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
    b.hidden = bootMode === 'scene' || !!(picImg && picImg.width && picImg.height);
  }
  function guideTap() {
    if (!XZ.openBootPic) return;
    hide(true);
    XZ.openBootPic();
  }
  function scenePalette() {
    var k = wxKindType, p = periodType;
    if (k === 'night') p = 'night';
    if (k === 'sunset') p = 'dusk';
    var o = {
      clear:   { top: '#8fb6d2', bottom: '#e8f0f2', ground: '#b9c2c3', ink: '#65747c' },
      cloudy:  { top: '#a7b4bc', bottom: '#e3e7e8', ground: '#aeb7b9', ink: '#66737a' },
      rain:    { top: '#718896', bottom: '#c5d0d4', ground: '#89979d', ink: '#4f606a' },
      storm:   { top: '#4f5d69', bottom: '#9aa7ae', ground: '#66757d', ink: '#3f4d57' },
      snow:    { top: '#aab9c4', bottom: '#eef2f3', ground: '#e7ecee', ink: '#74838c' },
      sunset:  { top: '#8f7f96', bottom: '#f2bd9f', ground: '#a99791', ink: '#6f6068' },
      night:   { top: '#1d2938', bottom: '#52616e', ground: '#35434d', ink: '#26343f' },
      fog:     { top: '#b7c0c4', bottom: '#e2e6e6', ground: '#b5bdbc', ink: '#748084' },
      afterrain:{ top: '#7fa6bd', bottom: '#dbe9e9', ground: '#9dafb2', ink: '#58717d' },
      spring:  { top: '#9fc3d2', bottom: '#edf2e8', ground: '#a9bea4', ink: '#5f7868' }
    }[k] || { top: '#9fb9c9', bottom: '#e6ecec', ground: '#b4bfbe', ink: '#65757b' };
    if (p === 'morning') {
      o.top = k === 'night' ? o.top : '#b8ced8';
      o.bottom = k === 'night' ? o.bottom : '#f4ece0';
    } else if (p === 'dusk' && k !== 'sunset' && k !== 'night') {
      o.top = '#9a8e9f'; o.bottom = '#efc3a8';
    } else if (p === 'night' && k !== 'night') {
      o.top = '#263443'; o.bottom = '#65737d'; o.ground = '#3f4d55'; o.ink = '#2b3943';
    }
    return o;
  }
  function paintSceneBackdrop() {
    var P = scenePalette(), hy = H * .64, i, x, y, w, h;
    var sky = bctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, P.top); sky.addColorStop(.62, P.bottom); sky.addColorStop(1, P.ground);
    bctx.fillStyle = sky; bctx.fillRect(0, 0, W, H);

    /* 天光：太阳/月亮与一层很柔的方向光。 */
    var night = periodType === 'night' || wxKindType === 'night';
    var cx = W * (.68 + Math.sin(sceneSeed * 1.7) * .08);
    var cy = H * (wxKindType === 'sunset' ? .43 : (night ? .20 : .18));
    var rg = bctx.createRadialGradient(cx, cy, 2, cx, cy, Math.max(W, H) * .34);
    rg.addColorStop(0, night ? 'rgba(226,236,245,.40)' : (wxKindType === 'sunset' ? 'rgba(255,215,170,.62)' : 'rgba(255,248,220,.58)'));
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    bctx.fillStyle = rg; bctx.fillRect(0, 0, W, H);
    bctx.fillStyle = night ? '#e8eef2' : (wxKindType === 'sunset' ? '#ffd4a3' : '#fff7dc');
    bctx.beginPath(); bctx.arc(cx, cy, night ? 13 : 16, 0, 6.284); bctx.fill();
    if (night) {
      bctx.fillStyle = P.top;
      bctx.beginPath(); bctx.arc(cx + 6, cy - 4, 12, 0, 6.284); bctx.fill();
    }

    /* 远处楼房：同一套剪影，只随天色换墨色。 */
    bctx.fillStyle = P.ink;
    bctx.globalAlpha = night ? .42 : .20;
    x = -8;
    i = 0;
    while (x < W + 10) {
      w = 22 + ((i * 17 + sceneSeed * 31) % 26);
      h = 28 + ((i * 23 + sceneSeed * 47) % 58);
      bctx.fillRect(x, hy - h, w, h + 8);
      bctx.globalAlpha = (night ? .30 : .16);
      bctx.fillStyle = '#f4ead2';
      for (y = hy - h + 8; y < hy - 5; y += 12) {
        for (var xx = x + 5; xx < x + w - 4; xx += 10) bctx.fillRect(xx, y, 3, 5);
      }
      bctx.fillStyle = P.ink;
      bctx.globalAlpha = night ? .42 : .20;
      x += w + 5; i++;
    }
    bctx.globalAlpha = 1;

    /* 街道与人行道：雨后有湿地反光，雪天铺白。 */
    var road = bctx.createLinearGradient(0, hy, 0, H);
    road.addColorStop(0, P.ground);
    road.addColorStop(1, night ? '#26333c' : (wxKindType === 'snow' ? '#dfe6e8' : '#8f9b9e'));
    bctx.fillStyle = road; bctx.fillRect(0, hy, W, H - hy);
    bctx.fillStyle = night ? 'rgba(230,238,242,.10)' : 'rgba(255,255,255,.26)';
    bctx.beginPath();
    bctx.moveTo(W * .44, hy); bctx.lineTo(W * .56, hy);
    bctx.lineTo(W * .86, H); bctx.lineTo(W * .12, H); bctx.closePath(); bctx.fill();
    bctx.strokeStyle = night ? 'rgba(235,242,246,.14)' : 'rgba(255,255,255,.34)';
    bctx.lineWidth = 1;
    for (i = 0; i < 5; i++) {
      y = hy + 12 + i * i * 5;
      bctx.beginPath(); bctx.moveTo(W * .18 - i * 4, y); bctx.lineTo(W * .82 + i * 4, y); bctx.stroke();
    }

    /* 两侧树：春日有绿冠，雪天枝头落雪，其余只留安静剪影。 */
    for (i = 0; i < 4; i++) {
      x = i < 2 ? W * (.06 + i * .10) : W * (.78 + (i - 2) * .11);
      var ty = hy + 6 + (i % 2) * 8;
      bctx.strokeStyle = P.ink; bctx.lineWidth = 3; bctx.globalAlpha = .55;
      bctx.beginPath(); bctx.moveTo(x, ty); bctx.lineTo(x, ty - 54 - i * 4); bctx.stroke();
      if (wxKindType === 'spring') {
        bctx.fillStyle = i % 2 ? '#7f9f7d' : '#93ae86'; bctx.globalAlpha = .72;
        bctx.beginPath(); bctx.arc(x - 8, ty - 58, 18, 0, 6.284); bctx.arc(x + 9, ty - 64, 20, 0, 6.284); bctx.fill();
      } else if (wxKindType === 'snow') {
        bctx.strokeStyle = '#eef3f4'; bctx.lineWidth = 2; bctx.globalAlpha = .8;
        bctx.beginPath(); bctx.moveTo(x - 12, ty - 52); bctx.lineTo(x + 13, ty - 58); bctx.stroke();
      }
    }
    bctx.globalAlpha = 1;

    /* 湿地反光：几条竖着的淡色，不要画成镜子。 */
    if (wxKindType === 'rain' || wxKindType === 'storm' || wxKindType === 'afterrain') {
      bctx.fillStyle = night ? 'rgba(210,226,236,.10)' : 'rgba(240,247,249,.20)';
      for (i = 0; i < 16; i++) {
        x = (i * 47 + sceneSeed * 29) % W;
        y = hy + 12 + ((i * 31) % Math.max(20, H - hy - 20));
        bctx.fillRect(x, y, 1 + (i % 3), 8 + (i % 4) * 5);
      }
    }
    /* 玻璃外的柔焦暗角，让窗框与景色分开。 */
    var vg = bctx.createRadialGradient(W * .5, H * .44, Math.min(W, H) * .30,
                                      W * .5, H * .48, Math.max(W, H) * .76);
    vg.addColorStop(0, 'rgba(20,28,34,0)');
    vg.addColorStop(1, night ? 'rgba(10,16,22,.36)' : 'rgba(40,50,56,.16)');
    bctx.fillStyle = vg; bctx.fillRect(0, 0, W, H);
  }

  function paintBackdrop() {
    if (!bctx) return;
    bctx.clearRect(0, 0, W, H);
    if (bootMode === 'scene') {
      paintSceneBackdrop();
      paintGuide();
      if (out && octx) octx.drawImage(backdrop, 0, 0, W, H);
      return;
    }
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
    bootSetting = storedBootMode();
    bootMode = bootSetting;
    if (bootSetting === 'mix') {
      var mixPct = storedBootMix();
      var mixHasPic = storedPicRefs().length > 0;
      bootMode = mixHasPic && Math.random() * 100 < mixPct ? 'image' : 'scene';
    }
    if (el) {
      el.setAttribute('data-boot-mode', bootMode);
      el.setAttribute('data-boot-setting', bootSetting);
    }
    picImg = null; picRef = ''; picPool = []; dust = [];
    if (el) el.classList.remove('has-photo');
    if (bootMode === 'scene') {
      sceneSeed = Math.random() * 1000;
      pickWx(); periodType = pickPeriod(); seedWeather();
      if (el) {
        el.setAttribute('data-boot-scene', wxKindType);
        el.setAttribute('data-boot-period', periodType);
      }
      /* 天气背景音只属于窗景模式；图片模式不叠天气，也不留上一发的声。 */
      try {
        if (XZ.sound && XZ.sound.splash) XZ.sound.splash(soundWx());
      } catch (e) {}
    } else {
      wxType = ''; wxKindType = ''; periodType = ''; seedWeather();
      if (el) { el.removeAttribute('data-boot-scene'); el.removeAttribute('data-boot-period'); }
      try { if (XZ.sound && XZ.sound.splashStop) XZ.sound.splashStop(); } catch (e) {}
    }
    paintBackdrop();
    if (bootMode === 'image') loadUserPic();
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
        if (bootHold) { bootTimer = setTimeout(sayOut, 1000); return; }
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
    /* 兜底：4.5 秒后无论如何退场（活着时 mount 会摘掉 CSS 兜底）。
       2026-12-20：首页视图按需分片还在路上时由 app.js 挂 bootHold，hide() 会自行让路（自带 30s 上限），
       别在内容到齐前把开屏撤掉露出一页空壳。 */
    if (bootTimer) clearTimeout(bootTimer);
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0; }
    bootTimer = setTimeout(function () { hide(true); }, 4500);
  }

  /* ---------- 素材：用户批量传的照片里随机抽一张（本机 IDB，引用记在 settings.bootPics）----------
     读不到任何一个环节都不报错：开屏只有几秒，宁可退到空纸＋引导，也别挂着半张窗。
     XZ.media.src 会把 Blob 换成 objectURL（字符串值直接透传），这里当 <img> 用。 */
  function loadUserPic() {
    picRef = pickPic();
    picImg = null;
    var my = ++picSeq;
    var key = picKey(picRef);
    if (!key) { paintBackdrop(); if (gctx) paintGlass(0, .016); return; }
    var get = (XZ.media && XZ.media.src) ? XZ.media.src(key) : XZ.idbGet(key);
    Promise.resolve(get).then(function (u) {
      /* 重放中途又抽了一张（面板里连点两次「看一眼开屏」）：
         上一发回来晚了就别往新窗上盖旧图。 */
      if (my !== picSeq) return;
      if (!u) { picImg = null; paintBackdrop(); if (gctx) paintGlass(0, .016); return; }
      var im = new Image();
      im.onload = function () {
        if (my !== picSeq) return;
        picImg = im;
        if (el) {
          el.classList.remove('has-photo');
          void el.offsetWidth;
          el.style.setProperty('--boot-pan-x', (Math.random() * 2.4 - 1.2).toFixed(2) + '%');
          el.style.setProperty('--boot-pan-y', (Math.random() * 1.8 - .9).toFixed(2) + '%');
          el.classList.add('has-photo');
        }
        seedDust();
        paintBackdrop();                 /* 照片到后重画，推镜/柔光/浮尘接上 */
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
      /* 内测版号（2026-12-03，用户：「3秒公告里缺少写内测的版号」）：
         原来只有卡底那行 .hello-sig 写着版本，可正文六段超一屏、.hello-bd 自己滚，
         版号落在滚动区最底下——不滚到底根本看不见，读作「公告里没有版号」。
         这里在抬头紧跟标题放一枚常驻小字，一开卡就在视野里。
         2026-12-04 用户：「公告无法点击查看【版本更新】的内容」——小字改成按钮，
         点它开「版本更新」面板（下面的 verBtn 接线）。 */
      (XZ.VERSION ? '<button type="button" class="hello-ver" aria-label="查看版本更新 · 内测版 v' + XZ.VERSION + '">内测版 v' + XZ.VERSION + '</button>' : '') +
      '<button type="button" class="hello-x" aria-label="关闭公告">' + X_ICON + '</button></div>' +
      /* 首屏收束（2026-12-04）：滚动区外再包一层 .hello-bdwrap，提示层贴着滚动区
         底边但不跟着滚；确认话术挪到卡底按钮旁，致谢四段默认折进 details。
         ⚠ 所有原段文字都还在卡片里（details 内容也算 textContent），逐句核对不丢。 */
      '<div class="hello-bdwrap"><div class="hello-bd">' +
      '<p class="hello-lead">12.01 开始内测</p>' +
      '<p class="hello-note">禁止任何二传链接、APK、内测密码。</p>' +
      '<p class="hello-note">功能还没做完，测试是真的测试。</p>' +
      /* 「这次改了什么」（2026-12-04）：用户「公告不显示版本更新的内容还是感觉
         很突兀」。更新内容直接摊在正文里，数据取 changelog 那一份（XZ.loadChangelog），
         不另写文案；抬头那枚版号退成「看全部」的辅助入口。容器先空着，取回来再填。 */
      '<div class="hello-upd" id="helloUpd" aria-live="polite"></div>' +
      /* 检查更新一行（2026-12-04，参考言字卡开屏 #ageGateUpdate）：公告卡每次进入都读一遍，
         进卡就问一次线上 version.json，把「是不是最新」摆在明处；线上有新版时点一下
         就拉新版重开（走 update-check.js 那只手：SW update＋带时间戳硬刷）。
         容器先 hidden，回执到了才亮——查不到就不亮行，不拿一发失败的请求吓用户。 */
      '<div class="hello-upd-check" id="helloUpdCheck" hidden>' +
      '<button type="button" class="hello-chk"></button></div>' +
      '<div class="hello-sec"><h3 class="hello-st">红线</h3>' +
      '<p class="hello-note">未满 18 禁入 · 禁止二传链接与商用。</p>' +
      '<p class="hello-note">未满 18 周岁，禁止使用本站。</p></div>' +
      '<div class="hello-sec"><h3 class="hello-st">未成年人使用的责任</h3>' +
      '<p class="hello-note">本站禁止未满 18 周岁的未成年人使用；未成年人违规使用的，相关责任由其本人及监护人承担。</p></div>' +
      /* 致谢四段直接摊开（2026-12-04，用户「灵感致谢部分被省略缩起来，不合理」）：
         公告是给第一次来的人读的，致谢也是正文；不再包 details 折叠，
         外面 .hello-ack 给一道发丝线与红线段分组（CSS v341）。 */
      '<div class="hello-ack">' +
      '<div class="hello-sec"><h3 class="hello-st">作者</h3>' +
      '<p class="hello-note">小红书 @言序（1842523578）</p>' +
      '<p class="hello-note">字卡传讯网站本质只是工具，建议根据个人习惯调整概率和适应使用。</p></div>' +
      '<div class="hello-sec"><h3 class="hello-st">灵感</h3>' +
      '<p class="hello-note">随机回复的基础逻辑、基础框架，灵感来源为 milk 字卡 · 小红书 @milk（2777299956）。</p></div>' +
      '<div class="hello-sec"><h3 class="hello-st">借鉴</h3>' +
      '<p class="hello-note">公用字卡＋专享字卡模式，借鉴自小红书 @默玉（8012400317）。</p>' +
      '<p class="hello-note">「提问」的单选与多选的选答案机制，借鉴自小红书 @FelixFelicis（9416318007）的「帮我决定」功能。</p></div>' +
      '<div class="hello-sec"><h3 class="hello-st">网络已有想法</h3>' +
      '<p class="hello-note">以下功能源于网络上已有的类似想法，但设计均由我独立完成：</p>' +
      '<p class="hello-note">换头像，灵感来自看到网络上有人提议小手机想要 chat 自己换头像。</p></div>' +
      '</div>' +
      '<p class="hello-sig">序字卡' + (XZ.VERSION ? ' · v' + XZ.VERSION : '') + '</p>' +
      '</div>' +
      '<div class="hello-scrollhint" aria-hidden="true"><span>下面还有内容，往下看</span></div>' +
      '</div>' +
      '<div class="hello-ft">' +
      '<p class="hello-agree">点击「确认进入」即视为你确认已年满 18 周岁，并已阅读、理解并同意本页全文。这份确认只在你本次打开里有效，下次进入会再请你读一遍；它不会上传，不属于数据收集。</p>' +
      '<button type="button" class="hello-ok pbtn wide">确认进入</button>' +
      '</div>' +
      '</div>';
    document.body.appendChild(c);
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { c.classList.add('hello--in'); });
    });
    var closed = false;
    /* 滚动提示（2026-12-04）：只在「下面还有内容」时露一行字。判据是偏差量
       gap＝scrollHeight-clientHeight-scrollTop（不是简单的「在不在底部」），
       致谢组展开/收起会改内容高度，toggle 后也跟一拍。 */
    var bdEl = c.querySelector('.hello-bd'), hintEl = c.querySelector('.hello-scrollhint');
    var hintSync = function () {
      if (!bdEl || !hintEl) return;
      var gap = bdEl.scrollHeight - bdEl.clientHeight - bdEl.scrollTop;
      hintEl.classList.toggle('is-hidden', gap <= 4);
    };
    if (bdEl) {
      bdEl.addEventListener('scroll', hintSync, { passive: true });
      hintSync();
    }
    var close = function () {
      if (closed) return;
      closed = true;
      c.classList.add('hello--out');
      setTimeout(function () { if (c.parentNode) c.parentNode.removeChild(c); }, 450);
    };
    c.querySelector('.hello-x').addEventListener('click', close);
    c.querySelector('.hello-ok').addEventListener('click', close);
    /* 抬头版号与正文「看全部版本记录」走同一条出口（2026-12-04）。
       ⚠ 公告卡 z-index 110 在 .app 之上，而 .ov 是 .app（z-index 1，自成层叠上下文）
         里的 absolute 子元素——弹层抬多高都盖不过公告卡。开面板期间给公告卡挂
         .hello--yield（淡出后 visibility:hidden，整层不挡手），面板关掉（onClose）
         再摘掉淡回，「确认进入」这一步没被绕过。 */
    var verBtn = c.querySelector('.hello-ver');
    var verBusy = false;
    var openVer = function (from) {
      if (verBusy || !XZ.openVersion) return;
      verBusy = true;
      c.classList.add('hello--yield');
      var restore = function () {
        verBusy = false;
        if (!c.parentNode) return;
        c.classList.remove('hello--yield');
        var back = from && from.parentNode ? from : verBtn;
        try { back.focus({ preventScroll: true }); }
        catch (e) { try { back.focus(); } catch (e2) {} }
      };
      try { XZ.openVersion({ onClose: restore }); }
      catch (e) { restore(); }
    };
    if (verBtn) verBtn.addEventListener('click', function () { openVer(verBtn); });
    /* 摘要：公告只读预生成的 js/changelog-head.js（v / name / 当天全部条目＋分类），
       不再为了几行把整本 js/changelog.js（500KB+）拉下来解析——那是每次冷启
       都要付的一笔。「看全部版本记录」仍走 openVer → XZ.loadChangelog 取全量。
       head 取不到（生成物缺失/旧产物）才回落到整本，别让公告空着。
       ⚠ 生成物由 tools/gen-changelog-head.cjs 出，check-project 会核对它没漂。
       2026-12-18 用户：「更新公告没有显示今天的改动啊，和 yanio 的更新公告一样」——
       本次更新块对齐 yanio 公告：分类标签（全部/新增/优化/修复）按当天所有版本统计，
       列表默认预览 4 条可展开当天全部，多版按版本条目分组，摘要写当天共几版几处。 */
    var updEl = c.querySelector('#helloUpd');
    if (updEl) {
      var UPD_PREVIEW = 4;
      var UPD_CATS = [
        { id: 'all', label: '全部' },
        { id: 'new', label: '新增' },
        { id: 'improve', label: '优化' },
        { id: 'fix', label: '修复' }
      ];
      var updItemCat = function (t) {
        var s = String(t == null ? '' : t).trim();
        var hd = s.split(/[：:]/)[0];
        if (/新增|新添|添加/.test(hd)) return 'new';
        if (/^(修|顺修|修好|修复|修掉|修完)/.test(s)) return 'fix';
        if (/修复|修好|修掉|顺修|解决/.test(hd)) return 'fix';
        if (/修复|修好|修掉|顺修/.test(s)) return 'fix';
        if (/新增|新添|补上|补全/.test(s)) return 'new';
        if (/^(加上|加入|多出)/.test(s)) return 'new';
        return 'improve';
      };
      /* 回落路径（无 head 时读整本 changelog）：与 gen-changelog-head 同口径组当天列表 */
      var updBuildToday = function (arr, e) {
        var day = (e && e.d) || '';
        var out = [], seen = {};
        var push = function (x) {
          var its = (x && x.items) || [];
          if (!its.length) return;
          var key = (x.v || '') + '\u0002' + (x.name || '') + '\u0002' + its.join('\u0001');
          if (seen[key]) return;
          seen[key] = 1;
          out.push({
            v: x.v || '',
            name: x.name || '',
            items: its.map(function (t) {
              return (t && typeof t === 'object')
                ? { t: String(t.t == null ? '' : t.t), cat: t.cat || updItemCat(t.t) }
                : { t: String(t), cat: updItemCat(t) };
            })
          });
        };
        (arr || []).forEach(function (x) {
          if (!x || (day && x.d !== day)) return;
          push(x);
        });
        if (!out.length && e) push(e);
        return out;
      };
      var paintHelloUpd = function (e, today) {
        if (closed || !updEl.parentNode || !e) return;
        var esc = XZ.esc || function (s) { return String(s == null ? '' : s); };
        var list = (today && today.length) ? today : updBuildToday([], e);
        var flat = [];
        list.forEach(function (ent, ei) {
          (ent.items || []).forEach(function (it) {
            flat.push({
              t: typeof it === 'object' ? it.t : it,
              cat: (typeof it === 'object' && it.cat) || updItemCat(typeof it === 'object' ? it.t : it),
              v: ent.v || '',
              name: ent.name || '',
              ei: ei
            });
          });
        });
        var total = flat.length;
        var counts = { all: total, new: 0, improve: 0, fix: 0 };
        flat.forEach(function (x) { if (counts[x.cat] != null) counts[x.cat]++; });
        var day = e.d || '';
        var dayTxt = '';
        if (day && total) {
          var md = String(day).replace(/^\d{4}-/, '').replace('-', '.');
          dayTxt = md + ' 当天共 ' + (list.length > 1 ? list.length + ' 版 · ' : '') + total + ' 处改动';
        } else if (total) {
          dayTxt = '本版 ' + total + ' 处改动';
        }
        updEl.innerHTML =
          '<div class="hello-upd-hd"><span class="hello-upd-tt">这次改了什么</span>' +
          '<span class="hello-upd-v">v' + esc(e.v || '') + '</span></div>' +
          (e.name ? '<p class="hello-upd-name">' + esc(e.name) + '</p>' : '') +
          '<div class="hello-upd-cats" role="group" aria-label="更新分类">' +
          UPD_CATS.map(function (cc) {
            return '<button type="button" class="hello-upd-cat" data-upd-cat="' + cc.id + '"' +
              ' aria-pressed="false">' + cc.label + '<i>' + (counts[cc.id] || 0) + '</i></button>';
          }).join('') +
          '</div>' +
          '<ul class="hello-upd-list"></ul>' +
          '<button type="button" class="hello-upd-fold" aria-expanded="false" hidden></button>' +
          (dayTxt ? '<p class="hello-upd-sum">' + esc(dayTxt) + '</p>' : '') +
          '<button type="button" class="hello-upd-more"><span>看全部版本记录</span>' +
          '<svg class="hello-upd-arrow" viewBox="0 0 18 18" fill="none" stroke="currentColor"' +
          ' stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<path d="M6.5 4.5 11 9l-4.5 4.5"/></svg></button>';
        var listEl = updEl.querySelector('.hello-upd-list');
        var foldBtn = updEl.querySelector('.hello-upd-fold');
        var catsEl = updEl.querySelector('.hello-upd-cats');
        var st = { cat: 'all', open: false };
        var catLabel = function (id) {
          for (var i = 0; i < UPD_CATS.length; i++) if (UPD_CATS[i].id === id) return UPD_CATS[i].label;
          return '';
        };
        var paintList = function () {
          if (!listEl || closed) return;
          if (catsEl) {
            var bs = catsEl.querySelectorAll('[data-upd-cat]');
            for (var i = 0; i < bs.length; i++) {
              var k = bs[i].getAttribute('data-upd-cat');
              var on = k === st.cat;
              bs[i].classList.toggle('on', on);
              bs[i].setAttribute('aria-pressed', on ? 'true' : 'false');
              var ci = bs[i].querySelector('i');
              if (ci) ci.textContent = String(counts[k] || 0);
            }
          }
          var arr = st.cat === 'all' ? flat : flat.filter(function (x) { return x.cat === st.cat; });
          var shown = st.open ? arr : arr.slice(0, UPD_PREVIEW);
          var multi = list.length > 1;
          var html = '', curEi = -1;
          shown.forEach(function (x) {
            if (multi && x.ei !== curEi) {
              curEi = x.ei;
              html += '<li class="hello-upd-ver"><b>v' + esc(x.v) + '</b>' +
                (x.name ? '<span>' + esc(x.name) + '</span>' : '') + '</li>';
            }
            html += '<li data-cat="' + esc(x.cat) + '">' + esc(x.t) + '</li>';
          });
          listEl.innerHTML = html;
          listEl.classList.toggle('is-open', st.open);
          if (foldBtn) {
            if (arr.length <= UPD_PREVIEW) {
              foldBtn.hidden = true;
              foldBtn.textContent = '';
              foldBtn.setAttribute('aria-expanded', 'false');
            } else {
              foldBtn.hidden = false;
              foldBtn.textContent = st.open
                ? '收起，只看前 ' + UPD_PREVIEW + ' 条'
                : '展开当天' + (st.cat === 'all' ? '' : catLabel(st.cat)) + '全部 ' + arr.length + ' 条';
              foldBtn.setAttribute('aria-expanded', st.open ? 'true' : 'false');
            }
          }
          hintSync();
        };
        updEl.addEventListener('click', function (ev) {
          var t = ev.target;
          if (!t || !t.closest) return;
          var cb = t.closest('[data-upd-cat]');
          if (cb) {
            var next = cb.getAttribute('data-upd-cat');
            if (next && next !== st.cat) {
              st.cat = next;
              paintList();
            }
            return;
          }
          if (t.closest('.hello-upd-fold')) {
            st.open = !st.open;
            paintList();
          }
        });
        var more = updEl.querySelector('.hello-upd-more');
        if (more) more.addEventListener('click', function () { openVer(more); });
        paintList();
      };
      var head = XZ.CHANGELOG_HEAD;
      if (head && head.v) {
        paintHelloUpd(head, head.today || updBuildToday([], head));
      } else if (XZ.loadChangelog) {
        XZ.loadChangelog().then(function (arr) {
          var list = arr || [], e = null;
          for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].v === XZ.VERSION) { e = list[i]; break; }
          }
          if (!e && list.length) e = list[0];
          if (!e) return;
          paintHelloUpd(e, updBuildToday(list, e));
        }).catch(function () {});
      }
    }
    /* 检查更新那一行的接线（2026-12-04）。判据只认 XZ.updateCheck.probe 的回执，
       四态各一句（句首「检查更新：」跟言字卡 #4678 同一口径——这一行自己说清
       自己是干什么的，不靠用户猜「线上也是这一版」在比对哪两版）。
       newer 态点按＝拉新版重开；same/fail 点按＝再问一次。
       ⚠ probe 回执是异步的，公告卡随时可能被关掉：paint 前先看节点还在不在。 */
    var chkEl = c.querySelector('#helloUpdCheck');
    var chkBtn = c.querySelector('.hello-chk');
    var chkState = '';
    var chkPaint = function (t, hot) {
      if (!chkBtn || !chkBtn.parentNode) return;
      chkBtn.textContent = t;
      chkState = hot || chkState;
      if (chkEl) {
        chkEl.classList.toggle('is-newer', hot === 'newer');
        chkEl.hidden = !t;
      }
      hintSync();
    };
    var chkQuery = function () {
      if (!chkBtn || closed) return;
      chkPaint('检查更新：正在问线上那一版…');
      XZ.updateCheck.probe(function (st, v) {
        if (closed || !chkBtn.parentNode) return;
        if (st === 'newer') chkPaint('检查更新：线上已有新版 v' + v + '（这一页是 v' + XZ.VERSION + '）· 点按拉取新版并重开', 'newer');
        else if (st === 'same') chkPaint('检查更新：线上也是这一版' + (v ? ' v' + v : '') + ' · 点按再查一次', 'same');
        else if (st === 'fail') chkPaint('检查更新：网络不稳，没问到线上那一版 · 点按再试', 'fail');
        else { chkState = st; chkEl.hidden = true; }   /* app／no-ver：不亮这一行 */
      });
    };
    if (chkBtn && XZ.updateCheck && XZ.updateCheck.probe) {
      chkBtn.addEventListener('click', function () {
        if (chkState === 'newer') {
          /* 拉新版：先说清正在干什么再走——刷新是整页重载，别让用户以为点了没反应 */
          chkPaint('检查更新：正在拉取新版…几秒后自动重开', 'newer');
          try { XZ.updateCheck.refresh(); } catch (e) {}
          return;
        }
        chkQuery();
      });
      chkQuery();
    }
  }

  /* ---------- 内测门（2026-12-01 十七改）：开屏退了先输密码才进 ----------
     用户口径：「开屏需要输入 425876 的密码才能进入」；公告卡同时写「禁止任何
     二传链接、APK、内测密码」。门只挂在开屏退场这一处——dismiss() 把开屏层
     拆干净（700ms）之后才落地，输对了再放公告卡；层级 150 在最上
     （弹层 100 / 公告卡 110 / 开屏 120）。
     通过记录落 localStorage：**这台设备只输一次**，之后刷新、关浏览器重开、
     APK 杀掉进程再进都不再拦（2026-12-01 用户口径：「只需要输入一次密码」；
     此前只落 sessionStorage，每开一次都要重输）。sessionStorage 只作老档迁移。
     2026-12-20 再补长期 cookie（绕开 localStorage 5MB 配额满写不进）＋ APK 原生
     SharedPreferences（XZAndroid.gateOk/gateOkMark/gateOkReset），四处任一生效即放行。
     ⚠ 无头/量具（navigator.webdriver）直接放行——几十支 CDP 量具都从冷启动开局，
       不放过全卡在门上；真机浏览器与 APK WebView 都不带这个标记，用户照旧要输。
       判据只认 webdriver，别拿 UA 或时间窗做旁路。
     ⚠ 纯前端门：源码里看得见这串码，它拦的是「随手点开链接的人」，不是逆向。 */
  var GATE_CODE = '425876';
  var GATE_KEY = 'xz-gate-ok';
  var GATE_COOKIE = 'xz-gate-ok=1; Max-Age=31536000; Path=/; SameSite=Lax';
  var GATE_COOKIE_CLEAR = 'xz-gate-ok=; Max-Age=0; Path=/; SameSite=Lax';
  var gateEl = null;

  /* 2026-12-20：放行记录再备一枚长期 cookie（不进 localStorage 配额）。
     病根：localStorage 每 origin 只有 ~5MB，xuzika-pics 里的背景/配图内联 dataURL
     ＋聊天快照等吃满后，gateMark() 的 setItem 会静默抛错 —— 其余数据在 IndexedDB
     里照旧好好的，只有这枚十几字节的放行键永远写不进去，于是「每次打开都要重输」。 */
  function gateCookie() {
    try {
      return /(?:^|;\s*)xz-gate-ok=1(?:;|$)/.test(document.cookie || '');
    } catch (e) { return false; }
  }
  function gateCookieSet() {
    try { document.cookie = GATE_COOKIE; } catch (e) {}
  }
  function gateCookieClear() {
    try { document.cookie = GATE_COOKIE_CLEAR; } catch (e) {}
  }
  /* APK 里再落一格原生 SharedPreferences（XZAndroid 新版才有）：WebView 的
     本地存储/缓存被系统清掉也还认得这台设备过过门。没有桥的浏览器/老包走上面两路。 */
  function gateNativeRead() {
    try {
      return !!(window.XZAndroid && typeof XZAndroid.gateOk === 'function' && XZAndroid.gateOk());
    } catch (e) { return false; }
  }
  function gateNativeSet() {
    try { if (window.XZAndroid && typeof XZAndroid.gateOk === 'function') XZAndroid.gateOkMark(); } catch (e) {}
  }
  function gateNativeClear() {
    try { if (window.XZAndroid && typeof XZAndroid.gateOk === 'function') XZAndroid.gateOkReset(); } catch (e) {}
  }

  function gatePassed() {
    try { if (navigator.webdriver) return true; } catch (e) {}
    try { if (localStorage.getItem(GATE_KEY) === '1') return true; } catch (e) {}
    /* localStorage 配额满/被禁时（见 gateCookie 注释）另一路也认，读到顺手补记回去 */
    if (gateCookie()) { try { localStorage.setItem(GATE_KEY, '1'); } catch (e) {} return true; }
    if (gateNativeRead()) { gateMark(); return true; }
    /* 老档：以前只落 sessionStorage，这次会话里已经输过的顺手升成长期记录 */
    try { if (sessionStorage.getItem(GATE_KEY) === '1') { gateMark(); return true; } } catch (e) {}
    return false;
  }
  function gateMark() {
    try { localStorage.setItem(GATE_KEY, '1'); } catch (e) {}
    try { sessionStorage.setItem(GATE_KEY, '1'); } catch (e) {}
    gateCookieSet();
    gateNativeSet();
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
      try { input.focus({ preventScroll: true }); } catch (e) { try { input.focus(); } catch (e2) {} }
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
      try { input.focus({ preventScroll: true }); } catch (x) { try { input.focus(); } catch (x2) {} }
    });

    requestAnimationFrame(function () {
      requestAnimationFrame(function () { g.classList.add('gate--in'); });
    });
    /* 等落地动画走完再聚焦：安卓自动弹键盘要用户手势，不弹也无妨，光标已经在框里 */
    setTimeout(function () { if (!done) { try { input.focus({ preventScroll: true }); } catch (e) { try { input.focus(); } catch (e2) {} } } }, 380);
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
    /* 手点的那发跟着开屏一起收声；自动播的那发（2026-12-19 起不再拦开屏）
       让它把这一句念完，别开屏按 1.8s 准时退了、寄语刚开口就被掐断。 */
    if (!sayAuto) { try { if (XZ.MiniMax && XZ.MiniMax.stop) XZ.MiniMax.stop(); } catch (e) {} }
    el.classList.add('boot--out');
    cleanupTimer = setTimeout(function () {
      if (!el) return;
      var note = el.querySelector('.boot-note');
      if (note) note.innerHTML = '';
      flakes = []; wxParts = []; wxBands = []; wxGlow = null;
      drops = []; clouds = []; stars = []; petals = []; stormFlash = 0; dust = [];
      enter();
    }, 700);
  }
  function hide(force) {
    if (!el || fading) return;
    /* 2026-12-20：首屏视图分片在途时 app.js 挂着 bootHold——兜底 hide(true) / 首页挂好前的 hide 先让路，
       半秒后再看一次；首屏挂好那一刻 hold(false) 后由 app.js 正常调 hide() 出场。 */
    if (bootHold) {
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(function () { hideTimer = 0; hide(force); }, 500);
      return;
    }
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

  /* 2026-12-20：首页视图分片还在下载时 hold(true) 让 4.5s/7s 兜底钟让路；
     首屏挂好（或失败）后 hold(false)。自带 30 秒上限，极端情况也绝不会把开屏永久钉住。 */
  function hold(on) {
    bootHold = !!on;
    if (bootHoldTimer) { clearTimeout(bootHoldTimer); bootHoldTimer = 0; }
    if (bootHold) bootHoldTimer = setTimeout(function () { bootHold = false; bootHoldTimer = 0; }, 30000);
  }
  XZ.splash = {
    /* 首页挂好了 → 退场（等雪落完这一段） */
    hide: function () { hide(false); },
    /* 首屏视图分片在途：兜底退场钟先让路（上限 30s） */
    hold: hold,
    /* 量具/调试：单独把公告卡拉出来看 */
    hello: function () { showHello(); },
    /* 今天那句寄语（量具对句用） */
    hi: function () { return pickHi(); },
    /* 玻璃上的雪花数（量具断言用） */
    flakes: function () { return flakes.length; },
    /* 窗外现在抽到哪张：ref＝这次随机抽中的引用，hasPic＝图真的画上去了
       （引用在、字节没了＝false），count＝相册里一共几张（量具据此分「没传」与「传了但找不着」）。 */
    pic: function () { return { ref: picRef, hasPic: !!picImg, count: picPool.length }; },
    /* 当前开屏形态与天气档（量具对档用）。跟 XZ.weather.current() 没关系，各掷各的。 */
    mode: function () { return bootMode; },
    setting: function () { return bootSetting; },
    wx: function () { return wxType; },
    period: function () { return periodType; },
    scene: function () {
      return { mode: bootMode, wx: wxType, kind: wxKindType, period: periodType,
        weatherName: WX_NAME[wxKindType] || '', periodName: PERIOD_NAME[periodType] || '' };
    },
    /* 这一档画了多少零件：雨丝/风线＋纱带＋光斑；雪系档另看 flakes()。 */
    parts: function () { return wxParts.length + wxBands.length + (wxGlow ? 1 : 0); },
    motion: function () {
      return wxParts.length + wxBands.length + (wxGlow ? 1 : 0) + flakes.length +
        drops.length + clouds.length + stars.length + petals.length + dust.length;
    },
    imageFx: function () { return dust.length + (picImg ? 1 : 0); },
    petals: function () { return petals.length; },
    /* 调试：重放一遍窗景（图片重抽／天气与时点重掷；传 type 可强制指定天气档）。 */
    again: function (type) {
      var b = document.getElementById('boot');
      if (!b) return;
      fading = false;
      t0 = Date.now();
      if (cleanupTimer) { clearTimeout(cleanupTimer); cleanupTimer = 0; }
      stopLoop();
      flakes = []; wxParts = []; wxBands = []; wxGlow = null;
      drops = []; clouds = []; stars = []; petals = []; stormFlash = 0; dust = [];
      forcedWx = (WX.indexOf(type) >= 0 || WX_ALIAS[type]) ? type : '';
      b.classList.remove('boot--out');
      b.style.animation = 'none';
      mount();
      /* 重放也照 minMs 退场（2026-12-19）：自动寄语不再把开屏留到语音念完，
         不补这一拍重放会一直挂到 4.5s 兜底钟。 */
      hide(false);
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
    /* 忘记通过记录（下一次开屏重开门）——长期、会话、cookie、原生四处一起清 */
    reset: function () {
      try { localStorage.removeItem(GATE_KEY); } catch (e) {}
      try { sessionStorage.removeItem(GATE_KEY); } catch (e) {}
      gateCookieClear();
      gateNativeClear();
    }
  };

  /* 系统浮窗页（2026-12-02）：开屏、内测门、公告卡、开屏语音一律不在这页发生——
     它只画聊天页本身，窗口外壳由原生管。开屏节点留着反而会盖住聊天。 */
  if (XZ.floatPage && XZ.floatPage()) {
    var fb = document.getElementById('boot');
    if (fb && fb.parentNode) fb.parentNode.removeChild(fb);
  }
  else if (document.getElementById('boot')) build();
  else document.addEventListener('DOMContentLoaded', build);
})();
