/* ===========================================================
   序字卡 · 开屏（js/boot.js）
   ------------------------------------------------------------
   开屏＝**一扇窗**，三档模式（2026-12-04）：
   · image：用户相册随机抽一张，带慢推镜、柔光与浮尘，不叠天气。
   · mix：按图片概率随机选图片或天气窗景；无照片时自动走窗景。
   · scene：随机天气＋时段，程序画「一扇小窗＋蓝天白云」的窗景与雨雪，不依赖照片
     （2026-12-20 照用户初版重画：窗外只有天——奶白的云在飘、太阳的光晕在呼吸、星子在眨）。
   室内永远一样（窗、帘、台、一点暖光），每日寄语三档都有。

   分层（css/muse.css「开屏（窗景）」段）：
     .boot         室内：浅墙＋一盏暖灯（.boot-lamp，左上有光源的暖）
     .boot-rod/.boot-curt   窗帘杆＋两片白窗帘（轻轻晃）
     .boot-win     窗：白框 ＋ canvas 窗外照片/程序天空 ＋ canvas 玻璃（凝雾＋天气）
     .boot-frame/.boot-sheen  白框倒角层＋玻璃反光（精装件）
     .boot-sill    窗台
     .boot-note    每日寄语（HI 25 句按日期取模，逐字浮现）

   图片模式：settings.bootPics 存 'idb:bootbg-xxx' 数组，字节在本机 IDB；
   每次开屏随机抽一张，不叠天气。
   没传／字节找不着（换机、清过存储）＝拿一幅晴窗景垫底＋引导，开屏不许卡住。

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
     现在 2600ms（2026-12-20 用户：「如果你把动画做长了一点，那开屏动画可以默认时间长一点点。
     但的时间也是要几秒，不要过长过离谱」——窗外重画后云要飘一阵才看得见，从 1800 提到这，
     比最早的 3200 还短）：窗景（云／雪／寄语）完整演一段，仍不把「想用」的人扣住。
     ⚠ 这是「最短」不是「固定」：首页没挂好时照旧等，兜底 7s／4.5s 那几枚不动。
     ⚠ 点播寄语（sayHold）与引导页（gate）各有自己的钟，不读这一枚。 */
  var el = null, t0 = 0, fading = false, minMs = 2600;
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
  var wxType = '', forcedWx = '', forcedPeriod = '', wxKindType = '', periodType = '', sceneSeed = 1;
  var wxParts = [], wxBands = [], wxGlow = null;
  var drops = [], petals = [], stormFlash = 0;
  var dust = [];
  /* 窗景：S＝这一发抽到的整幅窗外；sceneOn＝这一帧要不要把 .boot-out 整张重画。 */
  var S = null, sceneOn = false, rainSprite = null, mistSpr = null;
  var trailSprite = null, fogBg = false;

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
    gctx.fillStyle = 'rgba(240,246,252,.85)';
    gctx.beginPath();                               /* 细雪并成一笔路径，一次 fill（2026-12-20 省帧） */
    for (i = 0; i < flakes.length; i++) {
      f = flakes[i];
      if (f.near) continue;
      gctx.moveTo(f.x + f.r, f.y);
      gctx.arc(f.x, f.y, f.r, 0, 6.284);
    }
    gctx.fill();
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

  /* ---------- 开屏天气：十档现掷 ----------
     玻璃 canvas 只留「贴着玻璃」的那一层：雨丝、玻璃水珠（带拖痕）、雪花、花瓣、雷闪。
     云、星、光斑、薄纱这些在窗外的，全归 paintScene 画到 .boot-out 上；
     wxBands／wxGlow 照旧现掷——只给 XZ.splash.parts() 记数（量具对档用），不再往玻璃上画。 */
  function wxKind() { return WX_ALIAS[wxType] || wxType; }
  function wxSnowy() { return wxKind() === 'snow' || wxType === 'sleet' || wxType === 'flake'; }
  function wxRainy() { return wxKind() === 'rain' || wxKind() === 'storm' || wxKind() === 'afterrain' || wxType === 'sleet'; }
  function pickWx() {
    wxType = (WX.indexOf(forcedWx) >= 0 || WX_ALIAS[forcedWx]) ? forcedWx : WX[Math.floor(Math.random() * WX.length)];
    wxKindType = wxKind();
    forcedWx = '';
  }
  function pickPeriod() {
    var fp = forcedPeriod;
    forcedPeriod = '';
    if (wxKindType === 'sunset') return 'dusk';
    if (wxKindType === 'night') return 'night';
    /* again(type, period)：量具/实拍可以钉住时段（2026-12-20），不传＝随机。 */
    if (fp === 'morning' || fp === 'afternoon' || fp === 'dusk' || fp === 'night') return fp;
    return PERIODS[Math.floor(Math.random() * PERIODS.length)];
  }
  function soundWx() {
    return ({ cloudy: 'clear', sunset: 'clear', spring: 'clear' })[wxKindType] || wxKindType;
  }
  function seedWeather() {
    wxParts = []; wxBands = []; wxGlow = null; flakes = [];
    drops = []; petals = []; stormFlash = 0;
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
      /* 玻璃上的水珠：几颗到十几颗、有大有小，慢慢往下滑，跟窗外雨丝是两层（窗外是浅天，珠子要带分量才看得见）；
         tr＝往下滑留下的拖痕长度。 */
      var dn = wxKindType === 'storm' ? 20 : (wxKindType === 'afterrain' ? 7 : 14);
      for (i = 0; i < dn; i++) {
        drops.push({ x: Math.random() * W, y: Math.random() * H,
          r: 1.6 + Math.random() * 2.8, v: 9 + Math.random() * 20,
          a: .34 + Math.random() * .26, tr: 10 + Math.random() * 30 });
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
    if (wxKindType === 'spring') {
      for (i = 0; i < 18; i++) {
        petals.push({ x: Math.random() * W, y: Math.random() * H,
          v: 16 + Math.random() * 22, ph: Math.random() * 6.28,
          r: (1.9 + Math.random() * 1.6) * Math.max(.8, W / 370), a: .45 + Math.random() * .35,
          rot: Math.random() * 6.28, spin: (Math.random() - .5) * 2.4, tum: Math.random() * 6.28, tsp: 1.4 + Math.random() * 1.6 });
      }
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
    for (i = 0; i < drops.length; i++) {
      p = drops[i];
      p.y += p.v * dt;
      p.x += Math.sin(p.y * .04) * 1.8 * dt;
      if (p.y > H + 8) { p.y = -8; p.x = Math.random() * W; }
    }
    for (i = 0; i < petals.length; i++) {
      p = petals[i];
      p.y += p.v * dt;
      p.x += Math.sin(p.ph + p.y * .02) * 15 * dt;
      p.rot += p.spin * dt;
      p.tum += p.tsp * dt;
      if (p.y > H + 10) { p.y = -10; p.x = Math.random() * W; }
      if (p.x < -12) p.x = W + 10; else if (p.x > W + 12) p.x = -10;
    }
    if (wxKindType === 'storm') {
      if (stormFlash <= 0 && Math.random() < dt * .10) stormFlash = 1;
      stormFlash = Math.max(0, stormFlash - dt * 2.2);
    }
  }
  function paintWeather(t) {
    var i, p;
    if (bootMode !== 'scene') return;
    var night = !!(S && S.P.night) || periodType === 'night';
    /* 窗外雨丝：一枚预渲染的渐变细条（上淡下实、略斜），每帧只 drawImage。 */
    if (rainSprite) {
      for (i = 0; i < wxParts.length; i++) {
        p = wxParts[i];
        gctx.globalAlpha = p.a;
        if (p.wind) {
          gctx.fillStyle = '#e2eaf2';
          gctx.fillRect(p.x - p.len, p.y, p.len, 1);
        } else gctx.drawImage(rainSprite, p.x - 7, p.y - p.len, 14, p.len);
      }
      gctx.globalAlpha = 1;
    }
    /* 玻璃水珠：底下压一道暗影，上面是椭圆的珠身＋一点高光，慢慢滑落；
       大珠身后留一道淡拖痕（预渲染的一枚竖渐变条，不每帧建渐变）。 */
    var light = night ? '#d5e3f0' : '#f3f8fc', under = night ? 'rgba(12,18,40,.26)' : 'rgba(58,84,112,.20)';
    for (i = 0; i < drops.length; i++) {
      p = drops[i];
      if (p.r > 1.9 && trailSprite) {
        var twd = Math.max(1, p.r * 1.5);
        gctx.globalAlpha = p.a * (night ? .9 : 1.1);
        gctx.drawImage(trailSprite, p.x - twd / 2, p.y - p.tr, twd, p.tr - p.r);
      }
      gctx.globalAlpha = p.a * .9;
      gctx.fillStyle = under;                                 /* 珠子底下那道暗影：贴着玻璃的水珠才有分量 */
      gctx.beginPath(); gctx.ellipse(p.x + p.r * .14, p.y + 1.2, p.r * .86, p.r * 1.5, -.08, 0, 6.284); gctx.fill();
      gctx.globalAlpha = p.a;
      gctx.fillStyle = light;
      gctx.beginPath(); gctx.ellipse(p.x, p.y, p.r * .72, p.r * 1.35, -.08, 0, 6.284); gctx.fill();
      gctx.globalAlpha = p.a * .8;
      gctx.fillStyle = '#ffffff';
      gctx.beginPath(); gctx.arc(p.x - p.r * .22, p.y - p.r * .35, Math.max(.5, p.r * .24), 0, 6.284); gctx.fill();
    }
    gctx.globalAlpha = 1;
    /* 花瓣：尖上带缺口的一片，边落边翻跟头（压扁＝侧过来）。 */
    for (i = 0; i < petals.length; i++) {
      p = petals[i];
      gctx.save();
      gctx.translate(p.x, p.y);
      gctx.rotate(p.rot);
      gctx.scale(1, .25 + .75 * Math.abs(Math.cos(p.tum)));
      gctx.globalAlpha = p.a;
      var pg = gctx.createLinearGradient(0, -p.r, 0, p.r);
      pg.addColorStop(0, '#fde6ee'); pg.addColorStop(1, '#ee9fba');
      gctx.fillStyle = pg;
      gctx.beginPath();
      gctx.moveTo(-p.r * .16, -p.r * .90);
      gctx.quadraticCurveTo(0, -p.r * .70, p.r * .16, -p.r * .90);
      gctx.quadraticCurveTo(p.r * .40, -p.r * .80, p.r * .78, -p.r * .15);
      gctx.quadraticCurveTo(p.r * .92, p.r * .62, 0, p.r);
      gctx.quadraticCurveTo(-p.r * .92, p.r * .62, -p.r * .78, -p.r * .15);
      gctx.quadraticCurveTo(-p.r * .40, -p.r * .80, -p.r * .16, -p.r * .90);
      gctx.fill();
      gctx.restore();
    }
    if (stormFlash > 0) {
      gctx.fillStyle = 'rgba(244,248,255,' + (stormFlash * .14).toFixed(3) + ')';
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
    /* 凝雾是静态的：不再每帧往玻璃 canvas 上叠一整张（2026-12-20 省帧），直接当它的 CSS 背景。
       老内核 toDataURL 失败就退回每帧叠（paintGlass 里认 fogBg）。 */
    fogBg = false;
    if (glass) {
      try { glass.style.backgroundImage = 'url(' + fogLayer.toDataURL() + ')'; glass.style.backgroundSize = '100% 100%'; fogBg = true; } catch (e) {}
    }
    /* bandSprite 留着（量具与老路都认它），雾本身早改到窗外的 s.mist 去画。 */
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
    /* 雨丝：14×64 的渐变细条，斜度与原来的 .16 一致。 */
    rainSprite = document.createElement('canvas');
    rainSprite.width = 14; rainSprite.height = 64;
    var rx = rainSprite.getContext('2d');
    var rg = rx.createLinearGradient(0, 0, 0, 64);
    rg.addColorStop(0, 'rgba(236,244,250,0)');
    rg.addColorStop(.35, 'rgba(236,244,250,.45)');
    rg.addColorStop(1, 'rgba(240,247,252,1)');
    rx.strokeStyle = rg; rx.lineWidth = 1.1; rx.lineCap = 'round';
    rx.beginPath(); rx.moveTo(12.2, 1); rx.lineTo(2.2, 63); rx.stroke();
    /* 水珠拖痕：8×64 的竖渐变条（上透明下实）。 */
    trailSprite = document.createElement('canvas');
    trailSprite.width = 8; trailSprite.height = 64;
    var tx = trailSprite.getContext('2d');
    var trg = tx.createLinearGradient(0, 0, 0, 64);
    trg.addColorStop(0, 'rgba(234,242,248,0)'); trg.addColorStop(1, 'rgba(234,242,248,.46)');
    tx.fillStyle = trg; tx.fillRect(2.5, 0, 3, 64);
  }
  function paintGlass(t, dt) {
    gctx.clearRect(0, 0, W, H);
    if (fogLayer && !fogBg) gctx.drawImage(fogLayer, 0, 0, W, H);
    if (bootMode === 'image' && !sceneOn) paintDust(t);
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
    /* 窗景整张逐帧重画（scene 档，或图片档没照片时拿它垫底）。 */
    if (sceneOn) { updateScene(dt * slow, (ts - r0) / 1000); paintScene((ts - r0) / 1000); }
    paintGlass((ts - r0) / 1000, dt);
    raf = requestAnimationFrame(loop);
  }
  function stopLoop() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  /* ---------- 窗外窗景（2026-12-27 重画：照参考学画法——Fluent 扁平天气图标＋扁平插画云）----------
     用户初版（原话）：「一扇打开一点的小窗户，窗外是蓝天、白云和一点阳光；配色奶白、浅蓝、淡黄；
     风格软萌、清新、精致的扁平插画；避免文字、复杂装饰、过多天气元素」「我想让它看起来像一扇
     每天都能看到不同风景的小窗户」。
     所以外面只有天——没有山、没有湖、没有城市（2026-11-21「这只是一个窗户而已」）。
     2026-12-27 用户：「但是你画的东西就是很丑啊。根本不知道在画什么，你没有上网学习和参考素材吗？」
     ——照着参考重画，规矩四条：
       ① 云：一整条闭合弧线描出剪影（一个大鼓包偏在一侧＋一高一低两个肩膀，圆头落到平底上），边缘干脆、
          不做模糊；只两段平涂——云身一个色，云腹一条影（整朵剪影 减去 整朵上提的剪影），影色＝天色调白。
          旧版是几枚圆串在一起、底下压一层发灰的模糊阴影，看着像鹅卵石／棉花糖。
       ② 太阳：亮心到暖边的实色圆＋一大片顺滑的奶油色光晕，亮心居中。不要发暗的那一圈环（旧版像荷包蛋），
          也不要偏心的亮心（像一颗球）。
       ③ 天：天顶较深的蓝 → 近处奶白，对比拉开，云才立得住（旧版上下一样淡）。
       ④ 构图按槽位：日月挂上头时大云在另一侧下方、中云在日月正下方、远云小而淡地点在上半；
          日月又大又低（清晨／傍晚）时云都在它上头。鸟只走顶上那条带，不从日月上过。
     动的全画在 .boot-out 上（每帧一整张）；玻璃 canvas 只管贴着玻璃的那层（凝雾、雨珠、雪花、花瓣）。
     ⚠ 别再往窗外加「景」：远山、湖面、芦苇、花枝都试过，用户不认——窗外就是天。 */
  var PERIOD_SKY = {
    morning:   ['#9ccbe8', '#cfe8f6', '#fbe9dc'],
    afternoon: ['#8ac4ec', '#b7def5', '#eaf6fc'],
    dusk:      ['#a3aee6', '#efc0cf', '#ffdcb0'],
    night:     ['#3b4189', '#6267ae', '#9696ca', '#c4bfdc']
  };
  var SKY_STOP = { morning: [0, .52, 1], afternoon: [0, .52, 1], dusk: [0, .55, 1], night: [0, .36, .70, 1] };
  /* 天气＝往一种灰里和：雨天蓝灰、雷雨青灰、雪天浅灰蓝、雾天奶灰；夜里各往深里和。 */
  var WX_GRAY_D = { cloudy: ['#aabbcd', .40], rain: ['#8da2b9', .64], storm: ['#66758a', .80], snow: ['#d6e2ed', .62], fog: ['#dde4ea', .80], afterrain: ['#b9e3f3', .12] };
  var WX_GRAY_N = { cloudy: ['#494f7d', .42], rain: ['#3b4664', .60], storm: ['#252c44', .76], snow: ['#58618d', .42], fog: ['#5b6187', .62] };
  /* 日月：halo＝光晕、disc＝轮身、core＝亮心。旧版那套淡奶白的太阳（不再用深黄圆片）。 */
  var SUN_COL = {
    morning:   { halo: '#ffcf9f', disc: '#fff0dc', core: '#fffaf0' },
    afternoon: { halo: '#ffdf85', disc: '#fff8dc', core: '#fffdf2' },
    dusk:      { halo: '#ffb474', disc: '#ffe1b3', core: '#fff3e2' },
    night:     { halo: '#dfe6ff', disc: '#fff7dc', core: '#ffffff' }
  };
  /* 云：[亮面, 云腹的影]——旧版那套淡色（影色再跟一点当时的天色）。雨天往后各档另有四格（昼两格、夜两格）。 */
  var CLOUD_COL = { morning: ['#ffffff', '#cfe0f0'], afternoon: ['#ffffff', '#c4dbef'], dusk: ['#fff0ea', '#e2afc4'], night: ['#ebe9f6', '#9798cd'] };
  var CLOUD_WX = {
    cloudy: ['#f5f8fb', '#b6c9da', '#b7bbd6', '#5d6593'],
    rain:   ['#e3ebf3', '#9db0c3', '#8a95b4', '#434b6c'],
    storm:  ['#b3bfcc', '#6f7d8a', '#68718c', '#2a3046'],
    snow:   ['#ffffff', '#ccdbec', '#d3d8ee', '#737cae'],
    fog:    ['#f3f5f7', '#d4dbe2', '#a6abc4', '#686e92']
  };
  /* 每档几朵云：[近的, 远的]。晴一点的档远云给两朵（远处一疏一密两小朵，天才有纵深）。 */
  var CLOUD_PLAN = { clear: [2, 2], cloudy: [4, 2], rain: [3, 2], storm: [4, 2], snow: [3, 1], sunset: [2, 2], night: [2, 2], fog: [1, 1], afterrain: [2, 2], spring: [3, 1] };
  /* 哪些档太阳露脸（0＝藏着，只留一点光）。 */
  var SUN_A = { clear: 1, spring: 1, afterrain: 1, sunset: 1, cloudy: 0, rain: 0, storm: 0, snow: 0, fog: 0 };
  var pick = function (o, k, d) { return o[k] == null ? d : o[k]; };

  function hx(c) { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; }
  function cmix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function css(c, a) {
    var s = (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0);
    return a == null ? 'rgb(' + s + ')' : 'rgba(' + s + ',' + (Math.round(a * 1000) / 1000) + ')';
  }
  /* 线性同余伪随机：同一个 seed 掷出同一组云、同一片星（量具要确定性；again() 每次换 seed）。 */
  function rng(seed) {
    var s = (seed >>> 0) || 1;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  /* 离屏层：像素＝逻辑×scale，ctx 自带变换——往带 dpr 变换的 octx 上拷时写明目标逻辑尺寸。 */
  function mkLayer(w, h, scale) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * scale)); c.height = Math.max(1, Math.ceil(h * scale));
    var x = c.getContext('2d');
    x.setTransform(scale, 0, 0, scale, 0, 0);
    return { c: c, x: x, w: w, h: h };
  }
  /* 不带变换的离屏（像素就是逻辑数）：云 sprite 的合成用。 */
  function mkRaw(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
    return { c: c, x: c.getContext('2d'), w: c.width, h: c.height };
  }
  /* 两个圆的上交点（左圆 a、右圆 c）——描云的轮廓时，相邻两个鼓包就在这儿交接。 */
  function circX(a, c) {
    var dx = c.x - a.x, dy = c.y - a.y, d = Math.sqrt(dx * dx + dy * dy) || 1e-4;
    var aa = (a.r * a.r - c.r * c.r + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a.r * a.r - aa * aa));
    return { x: a.x + dx * aa / d + dy * h / d, y: a.y + dy * aa / d - dx * h / d };
  }
  function scenePalette(kind, period) {
    var night = period === 'night', i, sky = [], base = PERIOD_SKY[period];
    for (i = 0; i < base.length; i++) sky.push(hx(base[i]));
    var g = (night ? WX_GRAY_N : WX_GRAY_D)[kind];
    /* 天顶往灰里和多一些、近处少一些：再糟的天气，窗的下沿也要比上头亮——天才有「往下去」的层次。 */
    if (g) for (i = 0; i < sky.length; i++) sky[i] = cmix(sky[i], hx(g[0]), g[1] * (i === 0 ? .84 : (i === sky.length - 1 ? .70 : 1)));
    if (kind === 'spring' && !night) sky[sky.length - 1] = cmix(sky[sky.length - 1], hx('#fadfe6'), .5);
    var sun = SUN_COL[period];
    var cl = CLOUD_COL[period], cw = CLOUD_WX[kind];
    var lit = hx(cl[0]), shade = hx(cl[1]);
    if (cw) { lit = hx(cw[night ? 2 : 0]); shade = hx(cw[night ? 3 : 1]); }
    /* 云腹的影＝天色调白（云底是被天光照亮的，不是脏灰）；坏天气那几档自己带的影色再往天色里和一点。 */
    shade = cmix(shade, sky[1], .12);                                     /* 影色跟一点此刻的天色 */
    var sunA = night ? 0 : pick(SUN_A, kind, 1);
    var star = pick({ night: 1, clear: 1, sunset: .9, spring: .9, cloudy: .5, afterrain: .75, snow: .3, fog: .2, rain: .07, storm: .04 }, kind, 1);
    return {
      kind: kind, period: period, night: night, sky: sky, stops: SKY_STOP[period],
      lit: lit, shade: shade, halo: hx(sun.halo), disc: hx(sun.disc), core: hx(sun.core),
      sunA: sunA, discA: sunA, glowA: sunA ? 1 : (kind === 'cloudy' ? .40 : 0),
      star: night ? star : 0,
      ink: cmix(hx(night ? '#dfe4ff' : '#3f5f80'), sky[0], night ? .3 : .18)      /* 鸟那一笔 */
    };
  }
  /* 云 sprite（2026-12-27 第三轮：用户「还不是不如最左的旧版好看」——把旧版那种多鼓包、软边、淡影的蓬松云请回来，
     只修旧版两处毛病：云腹的影不再是脏灰（换成跟天色走的浅蓝／粉），外缘不糊成一团（只给一点点柔化）。
     轮廓仍是一整条闭合弧线（相邻鼓包在上交点交接）：5～7 个大小不一的鼓包（远云 4 个），大鼓包偏在一侧、
     两边一路小下去，鼓包高低错落（不是一顶圆顶加两只耳朵），鼓包叠得深连成一片。
     上色：整朵竖向渐变——顶上近白、往下渐入影色；云腹再压一团很淡的椭圆影（source-atop，只落在云身里）；
     最后整张柔化 1 个像素（外缘发软，像旧版，但不糊）。按 2 倍画也按 2 倍存。
     回的不只是画布，还有「有内容的那一块」（x0/y0/pw/ph 是 sprite 像素，w/h 是逻辑数）——每帧只拷这一块。 */
  function cloudSprite(seed, lit, shade, far, cache) {
    var key = seed + '|' + css(lit) + '|' + css(shade) + (far ? '|f' : '|n');
    if (cache[key]) return cache[key];
    var q = rng(seed * 7331 + 71), i;
    var SS = 2, BW = 400, BH = 200, base = 180, R = 44 + q() * 10;
    var n = far ? 4 : 5 + Math.floor(q() * 3), mainAt = 1 + Math.floor(q() * (n - 2)), L = [];
    for (i = 0; i < n; i++) {
      var d = Math.abs(i - mainAt), end = i === 0 || i === n - 1;
      var f = i === mainAt ? 1 : Math.max(.38, 1 - d * (.25 + q() * .04) + (q() - .5) * .04);
      var r = R * f * (end ? .92 : 1);
      var k = i === mainAt ? 1.0 : (end ? .76 + q() * .14 : .72 + q() * .24);     /* 高低错落：有的高有的矮 */
      L.push({ r: r, x: 0, y: base - r * k });
    }
    L[mainAt].x = BW / 2 + (q() - .5) * 16;
    for (i = mainAt - 1; i >= 0; i--) L[i].x = L[i + 1].x - (L[i].r + L[i + 1].r) * (.62 + q() * .10);   /* 叠得深，连成一片 */
    for (i = mainAt + 1; i < n; i++) L[i].x = L[i - 1].x + (L[i].r + L[i - 1].r) * (.62 + q() * .10);
    var top = base, x0 = 0, x1 = 0;
    for (i = 0; i < n; i++) top = Math.min(top, L[i].y - L[i].r);
    function shape(c) {                            /* 整朵云的轮廓：一条闭合弧线，从底线左端翻过每个鼓包落回底线右端 */
      var e0 = L[0], eN = L[n - 1];
      var dy0 = base - e0.y, dyN = base - eN.y;
      var h0 = Math.sqrt(Math.max(0, e0.r * e0.r - dy0 * dy0)), hN = Math.sqrt(Math.max(0, eN.r * eN.r - dyN * dyN));
      var P, Q, a0, a1;
      x0 = e0.x - h0; x1 = eN.x + hN;
      c.beginPath();
      c.moveTo(x0, base);                                                 /* 左端鼓包与底线的交点 */
      P = circX(e0, L[1]);
      a0 = Math.atan2(dy0, -h0); a1 = Math.atan2(P.y - e0.y, P.x - e0.x);
      if (a1 < a0) a1 += 6.2832;
      c.arc(e0.x, e0.y, e0.r, a0, a1);                                    /* 翻上左端鼓包，到它与第二个鼓包的上交点 */
      for (i = 1; i < n - 1; i++) {
        P = circX(L[i - 1], L[i]); Q = circX(L[i], L[i + 1]);
        a0 = Math.atan2(P.y - L[i].y, P.x - L[i].x); a1 = Math.atan2(Q.y - L[i].y, Q.x - L[i].x);
        if (a1 < a0) a1 += 6.2832;
        c.arc(L[i].x, L[i].y, L[i].r, a0, a1);                            /* 中间的鼓包：从左交点翻过顶到右交点 */
      }
      P = circX(L[n - 2], eN);
      a0 = Math.atan2(P.y - eN.y, P.x - eN.x); a1 = Math.atan2(dyN, hN);
      if (a1 < a0) a1 += 6.2832;
      c.arc(eN.x, eN.y, eN.r, a0, a1);                                    /* 右端鼓包落回底线 */
      c.closePath();                                                      /* 沿平底回到起点 */
    }
    var body = mkRaw(BW * SS, BH * SS), bx = body.x;
    bx.setTransform(SS, 0, 0, SS, 0, 0);
    shape(bx);
    var gr = bx.createLinearGradient(0, top, 0, base);
    gr.addColorStop(0, css(cmix(lit, [255, 255, 255], .5)));              /* 顶上近白 */
    gr.addColorStop(.40, css(lit));
    gr.addColorStop(.74, css(cmix(lit, shade, .42)));                     /* 往下渐入影色（软，不是一条直边） */
    gr.addColorStop(1, css(cmix(lit, shade, .88)));
    bx.fillStyle = gr; bx.fill();
    /* 云腹再压一团很淡的椭圆影：只在云身里（source-atop），底下中间重一点、往两边散开 */
    var cxm = (x0 + x1) / 2, rw = (x1 - x0) * .48, rh = Math.max(8, (base - top) * .44);
    bx.save();
    bx.globalCompositeOperation = 'source-atop';
    bx.translate(cxm, base - rh * .15);
    bx.scale(1, rh / rw);
    var rg = bx.createRadialGradient(0, 0, 0, 0, 0, rw);
    rg.addColorStop(0, css(shade, .40)); rg.addColorStop(.55, css(shade, .15)); rg.addColorStop(1, css(shade, 0));
    bx.fillStyle = rg; bx.fillRect(-rw, -rw, rw * 2, rw * 2);
    bx.restore();
    /* 整张柔化 1 个像素：外缘发软（旧版那种软乎，但不糊） */
    var out = mkRaw(BW * SS, BH * SS);
    try { out.x.filter = 'blur(' + (far ? .7 : 1.0) + 'px)'; } catch (e) {}
    out.x.drawImage(body.c, 0, 0);
    var y0 = Math.max(0, Math.floor(top) - 3);
    x0 = Math.max(0, Math.floor(x0) - 3); x1 = Math.min(BW, Math.ceil(x1) + 3);
    return (cache[key] = { c: out.c, x0: x0 * SS, y0: y0 * SS, pw: (x1 - x0) * SS, ph: (base - y0 + 3) * SS, w: x1 - x0, h: base - y0 + 3 });
  }
  function buildScene(kind, period, fallback) {
    var r = rng(((sceneSeed * 2654435761) >>> 0) + (fallback ? 97 : 3) + 1);
    var P = scenePalette(kind, period);
    var s = S = { kind: kind, period: period, P: P, fallback: !!fallback, clouds: [], stars: [], spots: [], mist: [],
      birds: null, shoot: null, moonL: null, frame: 0, cost: 0, lite: false };
    var i, lowBody = period === 'morning' || period === 'dusk', right = r() < .5;
    s.lowBody = lowBody;
    /* 日／月：清晨与傍晚又大又低（挨着窗的下沿），午后挂在上头偏一侧，夜里月牙在中天偏上。
       2026-12-22：窗户中间那条竖线已整条删掉（改成一整扇玻璃），日月不必再躲中缝，位置回到自由布局。 */
    var b = s.body = { x: W * .5, y: H * .2, r: W * .09 };
    if (lowBody) { b.r = W * .118; b.x = W * (.5 + (right ? .15 : -.15) + (r() - .5) * .06); b.y = H * (.585 + r() * .04); }
    else { b.r = W * (P.night ? .078 : .088); b.x = W * (right ? .70 : .30) + (r() - .5) * W * .05; b.y = H * (.17 + r() * .05); }
    s.sunRight = b.x > W * .5;
    s.showBody = P.night ? (kind === 'night' || kind === 'clear') : P.discA > 0;

    /* ① 渐变天（静态）：天顶的蓝→半空→近处奶白；日月身后那一大片柔光烤在天里（活着的那一小圈在 paintBody 里呼吸）。 */
    var sky = mkLayer(W, H, 1), sx = sky.x, g = sx.createLinearGradient(0, 0, 0, H), k;
    for (i = 0; i < P.sky.length; i++) g.addColorStop(P.stops[i], css(P.sky[i]));
    sx.fillStyle = g; sx.fillRect(0, 0, W, H);
    if (P.glowA > 0) {
      sx.save();
      sx.globalCompositeOperation = 'screen';
      var gr = sx.createRadialGradient(b.x, b.y, 0, b.x, b.y, Math.max(W, H) * (lowBody ? .82 : .60));
      gr.addColorStop(0, css(P.halo, (lowBody ? .46 : .34) * P.glowA));
      gr.addColorStop(.34, css(P.halo, .13 * P.glowA));
      gr.addColorStop(1, css(P.halo, 0));
      sx.fillStyle = gr; sx.fillRect(0, 0, W, H);
      sx.restore();
    }
    s.skyL = sky;

    /* ② 月牙：外圈沿满月的圆走一段、里圈沿一枚偏开的圆折回来，一笔填成月牙。不裁也不挖——
       旧版「裁满月再 destination-out 挖」会在暗面留一圈虚点边（挖的那笔也被裁了一半）。
       再在月牙里点三个浅浅的陨石坑（source-atop，只落在月牙里）。
       光晕另烤一层：拿月牙自己当影子源晕开（光贴着亮的那一弯），暗面不另铺光——
       旧版在月牙底下铺一片实心径向光，暗面被照成一枚浅盘，像多出一个圈。 */
    if (P.night && s.showBody) {
      var side = Math.ceil(b.r * 2 + 4), ml = mkLayer(side, side, dpr), mx = ml.x, mc2 = side / 2, sd = r() < .5 ? -1 : 1;
      var ox = b.r * .42 * sd, oy = -b.r * .12, R2 = b.r * 1.04, dd = Math.sqrt(ox * ox + oy * oy);
      var aa = (b.r * b.r - R2 * R2 + dd * dd) / (2 * dd), hh = Math.sqrt(Math.max(0, b.r * b.r - aa * aa));
      var ux = -oy / dd, uy = ox / dd;                                     /* 两圆的两个交点 */
      var c1x = mc2 + ox * aa / dd + hh * ux, c1y = mc2 + oy * aa / dd + hh * uy, c2x = mc2 + ox * aa / dd - hh * ux, c2y = mc2 + oy * aa / dd - hh * uy;
      var ccx = mc2 + ox, ccy = mc2 + oy;
      var t1 = Math.atan2(c1y - mc2, c1x - mc2), t2 = Math.atan2(c2y - mc2, c2x - mc2);
      if (t2 < t1) t2 += 6.2832;
      if (Math.cos((t1 + t2) / 2) * ox + Math.sin((t1 + t2) / 2) * oy > 0) { var tt = t1; t1 = t2; t2 = tt + 6.2832; }   /* 外圈要走背着挖心的那半圈 */
      var u1 = Math.atan2(c1y - ccy, c1x - ccx), u2 = Math.atan2(c2y - ccy, c2x - ccx), u1w = u1 < u2 ? u1 + 6.2832 : u1, um = (u2 + u1w) / 2;
      var inX = ccx + R2 * Math.cos(um) - mc2, inY = ccy + R2 * Math.sin(um) - mc2;
      mx.beginPath();
      mx.arc(mc2, mc2, b.r, t1, t2);                                       /* 外圈：从交点 1 走到交点 2 */
      mx.arc(ccx, ccy, R2, u2, inX * inX + inY * inY < b.r * b.r ? u1w : u1, inX * inX + inY * inY < b.r * b.r ? false : true);   /* 里圈：沿挖心的圆折回去（落在满月里的那一段） */
      mx.closePath();
      mx.fillStyle = css(P.disc); mx.fill();
      mx.globalCompositeOperation = 'source-atop';
      mx.fillStyle = 'rgba(236,205,120,.55)';
      mx.beginPath(); mx.arc(mc2 - b.r * .50 * sd, mc2 + b.r * .30, b.r * .13, 0, 6.2832); mx.fill();
      mx.beginPath(); mx.arc(mc2 - b.r * .22 * sd, mc2 + b.r * .66, b.r * .09, 0, 6.2832); mx.fill();
      mx.beginPath(); mx.arc(mc2 - b.r * .62 * sd, mc2 - b.r * .26, b.r * .07, 0, 6.2832); mx.fill();
      mx.globalCompositeOperation = 'source-over';
      s.moonL = ml;
      var pad2 = Math.ceil(b.r * 4.2), mg = mkLayer(pad2 * 2, pad2 * 2, dpr);
      mg.x.shadowColor = css(P.halo, .62);
      mg.x.shadowBlur = b.r * 1.25 * dpr;              /* shadowBlur 不吃 ctx 变换，要自己乘 dpr */
      mg.x.drawImage(ml.c, pad2 - side / 2, pad2 - side / 2, side, side);
      s.moonG = mg;
    }

    /* ③ 云：按槽位排。槽位＝[竖向锚点, 锚点位置, 宽, 横向位置]：b＝云底贴在这条线上、m＝云心在这条线上。
       日月挂上头（午后／夜里）：大云在另一侧下方、中云在日月正下方、小云右下角、第四朵近云左上，远云点在空档里；
       日月又大又低（清晨／傍晚）：云全在它上头，底下只留矮的。日月在哪一边，整张就照着镜子排。
       离日月近的云，云身往暖里和一点（被照亮的那一面）；远的更小更淡更慢（往天色里和一点＝离得远）。 */
    var plan = CLOUD_PLAN[kind] || [2, 1], mirror = b.x < W * .5;
    var nearS = lowBody ? [['b', .36, .56, .30], ['m', .34, .42, .80], ['b', .96, .40, .26], ['b', .96, .30, .78]]
                        : [['b', .88, .62, .30], ['m', .47, .44, .70], ['b', .96, .36, .80], ['m', .20, .34, .26]];
    var farS = lowBody ? [['m', .38, .18, .16], ['m', .12, .14, .86], ['m', .52, .12, .92], ['m', .22, .11, .50]]
                       : [['m', .37, .20, .28], ['m', .10, .15, .44], ['m', .70, .13, .71], ['m', .33, .11, .10]];
    var speed = kind === 'storm' ? 2.6 : (kind === 'rain' ? 1.5 : (wxType === 'wind' ? 2.4 : 1));
    var dir = r() < .5 ? 1 : -1, cache = {};
    var farLit = cmix(P.lit, P.sky[1], .34), farShade = cmix(P.shade, P.sky[1], .40);
    /* 日月的留空：给 1.9 倍半径的一块（去掉云的起伏），槽位本来就避开它，万一随机偏进去了就推开。 */
    var m = b.r * 1.9 - 10, kx0 = b.x - m, kx1 = b.x + m, ky0 = b.y - m, ky1 = b.y + m;
    for (i = 0; i < plan[0] + plan[1]; i++) {
      var far = i >= plan[0], slots = far ? farS : nearS, sl = slots[i % plan[far ? 1 : 0] % slots.length];
      var cw = W * sl[2] * (.90 + r() * .20);
      var cx = W * (mirror ? 1 - sl[3] : sl[3]) + (r() - .5) * W * .07;
      var nearSun = s.showBody && !P.night && Math.abs(cx - b.x) < W * .45 && Math.abs(H * sl[1] - b.y) < H * .45;
      var spr = cloudSprite(1 + Math.floor(r() * 7), far ? farLit : (nearSun ? cmix(P.lit, P.core, .30) : P.lit), far ? farShade : P.shade, far, cache);
      var ch = spr.h * cw / spr.w, ay = H * (sl[1] + (r() - .5) * .04), cy = sl[0] === 'b' ? ay - ch / 2 : ay;
      if (s.showBody && !(cx + cw / 2 < kx0 || cx - cw / 2 > kx1) && !(cy + ch / 2 < ky0 || cy - ch / 2 > ky1)) {
        if (ky0 - ch >= 0 && cy > b.y) cy = ky0 - ch / 2 - 2;
        else if (ky1 + ch <= H) cy = ky1 + ch / 2 + 2;
        else cx = cx < b.x ? kx0 - cw / 2 - 2 : kx1 + cw / 2 + 2;
      }
      s.clouds.push({ spr: spr, far: far, x: cx - cw / 2, y: cy - ch / 2, w: cw, h: ch,
        v: (far ? 4 + r() * 3 : 9 + r() * 6) * speed * dir,
        a: pick({ night: .94, fog: .55 }, kind, 1) * (far ? .96 : 1), ph: r() * 6.2832, bob: far ? 1.2 : 2.4 });
    }
    /* 暖光斑：晴天、日落、春日、雨后、多云才有的几团淡黄，围着日月慢慢往上飘——「一点阳光」。 */
    if (!P.night && P.glowA > 0) {
      var sn2 = kind === 'clear' ? 4 : 3;
      for (i = 0; i < sn2; i++)
        s.spots.push({ x: b.x + (r() - .5) * W * .9, y: Math.max(H * .14, Math.min(H * .84, b.y + (r() - .3) * H * .6)), r: W * (.035 + r() * .035), v: 4 + r() * 6, ph: r() * 6.2832, a: (.12 + r() * .10) * P.glowA });
      s.spotL = mkLayer(64, 64, 1);
      var sg = s.spotL.x.createRadialGradient(32, 32, 2, 32, 32, 31);
      sg.addColorStop(0, css(P.halo, .9)); sg.addColorStop(.55, css(P.halo, .40)); sg.addColorStop(1, css(P.halo, 0));
      s.spotL.x.fillStyle = sg; s.spotL.x.fillRect(0, 0, 64, 64);
    }
    /* 星：夜里撒一把小星（多数很小、一成半中等个头），越靠天顶越亮；另有几颗四角的大星一眨一眨。 */
    if (P.night) {
      var sn = Math.round((70 + r() * 40) * P.star), syMax = H * .86;
      for (i = 0; i < sn; i++) {
        var sy = Math.pow(r(), 1.2) * syMax, mid = r() < .14;
        s.stars.push({ x: r() * W, y: sy, r: mid ? 1.15 + r() * .55 : .35 + Math.pow(r(), 1.8) * .75, b: .5 + .5 * (1 - sy / syMax), ph: r() * 6.2832, sp: .9 + r() * 1.6, big: false });
      }
      if (P.star > .3) {
        s.starL = mkLayer(32, 32, 2);
        var kx = s.starL.x;
        kx.fillStyle = '#fffbe8';
        kx.beginPath(); kx.moveTo(16, 1);
        kx.quadraticCurveTo(17.6, 14.4, 31, 16); kx.quadraticCurveTo(17.6, 17.6, 16, 31);
        kx.quadraticCurveTo(14.4, 17.6, 1, 16); kx.quadraticCurveTo(14.4, 14.4, 16, 1);
        kx.fill();
        for (i = 0; i < 7; i++) s.stars.push({ x: r() * W, y: r() * H * .70, r: 2.4 + r() * 1.6, b: .9, ph: r() * 6.2832, sp: .7 + r() * .9, big: true });
      }
    }
    /* 鸟群：白天、不糟的天气才掠过一队（小小几笔，给一点生活气息）。只走顶上那条带——
       日月挂上头时走另一侧，日月又大又低（大云占着左上）时走右上；不从日月身上过。 */
    if (!P.night && kind !== 'rain' && kind !== 'storm' && kind !== 'fog' && kind !== 'snow' && r() < (kind === 'clear' || kind === 'spring' || kind === 'afterrain' ? .6 : .3)) {
      var bn = 3 + Math.floor(r() * 3), list = [], dr = r() < .5 ? 1 : -1;
      for (i = 0; i < bn; i++) list.push({ dx: -i * (8 + r() * 5) * dr, dy: (i % 2 ? -1 : 1) * i * (2.5 + r() * 2), s: (2.8 + r() * 1.4) * Math.max(.8, W / 370), ph: r() * 6.2832 });
      var bx2 = W * (lowBody ? .56 + r() * .36 : .08 + r() * .36);
      if (mirror) bx2 = W - bx2;
      s.birds = { x: bx2, y: H * (.07 + r() * .13), vx: dr * (16 + r() * 8), list: list };
    }
    /* 薄纱：雾天四道横着慢慢挪的奶白纱。 */
    if (kind === 'fog') {
      if (!mistSpr) {
        mistSpr = mkLayer(256, 64, 1);
        var msg = mistSpr.x.createRadialGradient(128, 32, 4, 128, 32, 126);
        msg.addColorStop(0, 'rgba(255,255,255,.9)'); msg.addColorStop(1, 'rgba(255,255,255,0)');
        mistSpr.x.fillStyle = msg;
        mistSpr.x.beginPath(); mistSpr.x.ellipse(128, 32, 124, 30, 0, 0, 6.2832); mistSpr.x.fill();
      }
      for (i = 0; i < 4; i++) s.mist.push({ x: r() * W * 2 - W * .5, y: H * (.04 + i * .21 + r() * .06), w: W * (1.0 + r() * .7), h: H * (.10 + r() * .07),
        v: (10 + r() * 14) * (r() < .5 ? -1 : 1), a: .26 + r() * .12, ph: r() * 6.2832 });
    }
    s.rainbow = kind === 'afterrain';
    return s;
  }
  /* 图片档没照片（或字节丢了）：拿一幅晴窗景垫底，时段跟真实钟点走
     （again(null, period) 钉过时段的就按钉的来——实拍与量具要确定性）。 */
  function ensureFallback() {
    if (S && S.fallback) return;
    var h = new Date().getHours(), p = forcedPeriod;
    forcedPeriod = '';
    if (PERIODS.indexOf(p) < 0) p = h >= 5 && h < 10 ? 'morning' : h < 16 ? 'afternoon' : h < 19 ? 'dusk' : 'night';
    buildScene('clear', p, true);
  }
  function updateScene(dt, t) {
    var s = S;
    if (!s) return;
    var i, c;
    for (i = 0; i < s.clouds.length; i++) {
      c = s.clouds[i];
      c.x += c.v * dt;
      if (c.x > W + 6) c.x = -c.w - 6; else if (c.x < -c.w - 10) c.x = W + 4;
    }
    for (i = 0; i < s.spots.length; i++) {
      var sp = s.spots[i];
      sp.x += sp.v * .7 * dt; sp.y -= sp.v * .35 * dt;
      if (sp.x - sp.r > W) sp.x = -sp.r;
      if (sp.y + sp.r < 0) sp.y = H + sp.r;
    }
    if (s.birds) {
      s.birds.x += s.birds.vx * dt;
      if (s.birds.x > W + 70) s.birds.x = -70; else if (s.birds.x < -70) s.birds.x = W + 70;
    }
    for (i = 0; i < s.mist.length; i++) {
      var m = s.mist[i];
      m.x += m.v * dt;
      if (m.x - m.w > W * .6) m.x = -m.w * 1.4; else if (m.x + m.w * .2 < -W * .6) m.x = W * 1.1;
    }
    if (s.stars.length && s.P.star > .6) {         /* 流星：晴夜隔几秒划一颗 */
      if (!s.shoot && t > .5 && Math.random() < dt * .42) {
        var dir = Math.random() < .5 ? 1 : -1;
        s.shoot = { x: W * (.2 + Math.random() * .6), y: H * (.03 + Math.random() * .13), ang: dir * (.42 + Math.random() * .4), len: W * (.20 + Math.random() * .10), age: 0 };
      }
      if (s.shoot) {
        s.shoot.age += dt;
        if (s.shoot.age > .8) s.shoot = null;
      }
    }
  }
  /* 一帧一整张。次序＝远近：静态天 → 星／日月／虹 → 远云 → 近云 → 暖光斑 → 鸟 → 薄纱 → 雷闪。
     末尾记一笔记时：低端机上窗景不该跟冷启动解析抢主线程——连续几帧超过 30ms 就降到 lite
     （远云隔一画一、光斑隔一画一、薄纱隔一画一、大星的十字不画），画面元素一个不少。 */
  function paintScene(t) {
    var s = S;
    if (!s || !octx) return;
    var x = octx, i, pass, t0 = performance.now(), lite = s.lite;
    s.frame++;
    x.globalAlpha = 1;
    x.drawImage(s.skyL.c, 0, 0, W, H);
    if (s.stars.length) paintStars(x, s, t);
    paintBody(x, s, t);
    if (s.rainbow) paintRainbow(x, s, t);
    for (pass = 1; pass >= 0; pass--) {             /* 先画远云 */
      for (i = 0; i < s.clouds.length; i++) {
        var c = s.clouds[i];
        if (!!c.far !== !!pass) continue;
        if (lite && pass && (i + s.frame) % 2) continue;
        var spr = c.spr, k = c.w / spr.w;
        x.globalAlpha = c.a;
        x.drawImage(spr.c, spr.x0, spr.y0, spr.pw, spr.ph, c.x, c.y + Math.sin(t * .55 + c.ph) * c.bob, spr.w * k, spr.h * k);
      }
    }
    x.globalAlpha = 1;
    for (i = 0; i < s.spots.length; i++) {
      if (lite && (i + s.frame) % 2) continue;
      var sp = s.spots[i];
      x.globalAlpha = sp.a * (.72 + .28 * Math.sin(t * .8 + sp.ph));
      x.drawImage(s.spotL.c, sp.x - sp.r, sp.y - sp.r, sp.r * 2, sp.r * 2);
    }
    x.globalAlpha = 1;
    if (s.birds) paintBirds(x, s, t);
    for (i = 0; i < s.mist.length; i++) {
      if (lite && (i + s.frame) % 2) continue;
      var m = s.mist[i];
      x.globalAlpha = m.a * (.84 + .16 * Math.sin(t * .6 + m.ph));
      x.drawImage(mistSpr.c, m.x - m.w / 2 + Math.sin(t * .18 + m.ph) * 10, m.y, m.w, m.h);
    }
    x.globalAlpha = 1;
    if (stormFlash > 0 && s.kind === 'storm') {    /* 雷闪：两记，先亮后余 */
      var fl2 = stormFlash * .13 + Math.max(0, Math.sin(stormFlash * 6.2832)) * .05;
      x.fillStyle = 'rgba(236,242,255,' + fl2.toFixed(3) + ')';
      x.fillRect(0, 0, W, H);
    }
    var cost = performance.now() - t0;
    s.cost = s.cost ? s.cost * .75 + cost * .25 : cost;
    if (!s.lite && s.frame > 5 && s.cost > 30) s.lite = true;
  }
  function paintStars(x, s, t) {
    var i, st, tw, P = s.P;
    x.fillStyle = '#f4f2ff';
    x.globalAlpha = .55 * P.star;                   /* 底子：所有小星并成一笔路径，一次 fill */
    x.beginPath();
    for (i = 0; i < s.stars.length; i++) {
      st = s.stars[i];
      if (st.big) continue;
      x.moveTo(st.x + st.r * st.b, st.y);
      x.arc(st.x, st.y, st.r * st.b, 0, 6.2832);
    }
    x.fill();
    x.beginPath();                                  /* 眨：只把「正亮到顶」的那一小半再点一遍 */
    for (i = 0; i < s.stars.length; i++) {
      st = s.stars[i];
      if (st.big) continue;
      tw = .5 + .5 * Math.sin(t * st.sp + st.ph);
      if (tw < .55) continue;
      x.moveTo(st.x + st.r * 1.6, st.y);
      x.arc(st.x, st.y, st.r * (1 + tw * .6), 0, 6.2832);
    }
    x.globalAlpha = .85 * P.star;
    x.fill();
    x.globalAlpha = 1;
    for (i = 0; i < s.stars.length; i++) {          /* 大星：一枚四角的星子，一亮一暗地缩放 */
      st = s.stars[i];
      if (!st.big || (s.lite && (i + s.frame) % 2)) continue;
      tw = .5 + .5 * Math.sin(t * st.sp + st.ph);
      var sz = st.r * (1.9 + .9 * tw);
      x.globalAlpha = st.b * (.45 + .55 * tw) * P.star;
      x.drawImage(s.starL.c, st.x - sz, st.y - sz, sz * 2, sz * 2);
    }
    x.globalAlpha = 1;
    if (s.shoot) {
      var sh = s.shoot, p = sh.age / .8, e = 1 - Math.pow(1 - p, 2);
      var hx2 = sh.x + Math.cos(sh.ang) * sh.len * e, hy2 = sh.y + Math.sin(sh.ang) * sh.len * e;
      var tx = hx2 - Math.cos(sh.ang) * sh.len * .38, ty = hy2 - Math.sin(sh.ang) * sh.len * .38;
      var sg = x.createLinearGradient(tx, ty, hx2, hy2);
      var sa = Math.sin(p * 3.1416) * .9;
      sg.addColorStop(0, 'rgba(238,243,255,0)'); sg.addColorStop(1, 'rgba(255,255,255,' + sa.toFixed(3) + ')');
      x.strokeStyle = sg; x.lineWidth = 1.3; x.lineCap = 'round';
      x.beginPath(); x.moveTo(tx, ty); x.lineTo(hx2, hy2); x.stroke();
    }
  }
  /* 日月。月亮：奶白月牙（自带陨石坑）＋一圈冷白柔光。太阳：一大片奶油色光晕（四档顺滑渐开、慢慢呼吸）
     ＋一轮「亮心→暖边」的实色圆——亮心居中，不要偏心高光（像球），也不要外面那圈发暗的环（像荷包蛋）。 */
  function paintBody(x, s, t) {
    var P = s.P, b = s.body, breath = .94 + .06 * Math.sin(t * 1.1);
    if (P.night) {
      if (!s.moonL) return;
      var pad = s.moonG ? s.moonG.w / 2 : 0;          /* 光贴着亮的那一弯呼吸；暗面透出的是天 */
      if (s.moonG) {
        x.globalAlpha = .72 + .28 * breath;
        x.drawImage(s.moonG.c, b.x - pad, b.y - pad, pad * 2, pad * 2);
        x.globalAlpha = 1;
      }
      x.drawImage(s.moonL.c, b.x - s.moonL.w / 2, b.y - s.moonL.h / 2, s.moonL.w, s.moonL.h);
      return;
    }
    if (!P.discA) return;
    var core = b.r * 4.4 * breath, i;
    /* 几道很淡的细长光线：从轮心放出去，隔着光晕看只是「那边天亮了一点」；角度基本不动，只在很慢地呼吸 */
    if (s.kind !== 'cloudy') {
      var RL = Math.max(W, H) * 1.3, rw = .034 + .010 * Math.sin(t * .4);
      x.save();
      x.translate(b.x, b.y);
      x.rotate(.38);
      x.fillStyle = css(P.halo, s.lowBody ? .085 : .055);
      for (i = 0; i < 8; i++) {
        var an = i * 6.2832 / 8;
        x.beginPath(); x.moveTo(0, 0);
        x.lineTo(Math.cos(an - rw) * RL, Math.sin(an - rw) * RL);
        x.lineTo(Math.cos(an + rw) * RL, Math.sin(an + rw) * RL);
        x.closePath(); x.fill();
      }
      x.restore();
    }
    var cg = x.createRadialGradient(b.x, b.y, b.r * .6, b.x, b.y, core);
    cg.addColorStop(0, css(P.halo, .55)); cg.addColorStop(.22, css(P.halo, .28)); cg.addColorStop(.55, css(P.halo, .09)); cg.addColorStop(1, css(P.halo, 0));
    x.fillStyle = cg; x.fillRect(b.x - core, b.y - core, core * 2, core * 2);
    var dg = x.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);          /* 亮心居中；轮身外缘往光晕里化一点，不要硬边圆片 */
    dg.addColorStop(0, css(P.core)); dg.addColorStop(.5, css(P.disc)); dg.addColorStop(1, css(cmix(P.disc, P.halo, .3)));
    x.fillStyle = dg; x.beginPath(); x.arc(b.x, b.y, b.r, 0, 6.2832); x.fill();
  }
  function paintRainbow(x, s, t) {
    var cols = ['#f3bcbc', '#f6d3ae', '#f4ecb6', '#c6e5c9', '#bcdcef', '#d5c9ec'];
    var a = Math.min(1, t / 1.4) * .26 * (.82 + .18 * Math.sin(t * .7)), R = W * .62, cx = W * .5, cy = H * .80, i, k;
    x.save();
    x.lineCap = 'round';
    for (k = 0; k < 2; k++) {                      /* 两遍由宽到窄叠出柔边 */
      x.globalAlpha = a * [.6, 1][k];
      x.lineWidth = W * [.026, .010][k];
      for (i = 0; i < cols.length; i++) {
        x.strokeStyle = cols[i];
        x.beginPath(); x.arc(cx, cy, R - i * W * .012, Math.PI * 1.03, Math.PI * 1.97); x.stroke();
      }
    }
    x.restore();
  }
  function paintBirds(x, s, t) {
    var bd = s.birds, i, o, flap, wy;
    x.strokeStyle = css(s.P.ink, .70);
    x.lineWidth = 1.25; x.lineCap = 'round';
    for (i = 0; i < bd.list.length; i++) {
      o = bd.list[i];
      flap = Math.sin(t * 11 + o.ph);
      wy = o.s * (.22 + .42 * flap);
      x.beginPath();
      x.moveTo(bd.x + o.dx - o.s, bd.y + o.dy - wy);
      x.quadraticCurveTo(bd.x + o.dx - o.s * .42, bd.y + o.dy + o.s * .16, bd.x + o.dx, bd.y + o.dy);
      x.quadraticCurveTo(bd.x + o.dx + o.s * .42, bd.y + o.dy + o.s * .16, bd.x + o.dx + o.s, bd.y + o.dy - wy);
      x.stroke();
    }
  }
  /* 窗外那一幅现在长什么样（2026-12-20 量具对图用）：on＝窗景在不在画、kind/period、
     云（近／远）、星与大星、日月、暖光斑、薄纱、虹、鸟各几件。 */
  function sceneView() {
    var s = S;
    if (!s) return { on: false };
    var far = 0, spark = 0, i, boxes = [];
    for (i = 0; i < s.clouds.length; i++) {
      if (s.clouds[i].far) far++;
      boxes.push([Math.round(s.clouds[i].x), Math.round(s.clouds[i].y), Math.round(s.clouds[i].w), Math.round(s.clouds[i].h)]);
    }
    for (i = 0; i < s.stars.length; i++) if (s.stars[i].big) spark++;
    return { on: sceneOn, kind: s.kind, period: s.period, fallback: s.fallback, night: s.P.night,
      w: W, h: H, clouds: s.clouds.length, nearClouds: s.clouds.length - far, farClouds: far, cloudBoxes: boxes,
      stars: s.stars.length, sparkles: spark, moon: !!s.moonL, sun: !s.P.night && s.P.discA > 0,
      spots: s.spots.length, veils: s.mist.length, rainbow: !!s.rainbow,
      birds: s.birds ? s.birds.list.length : 0, petals: petals.length, flakes: flakes.length, rain: wxParts.length,
      frame: s.frame, lite: s.lite, cost: Math.round(s.cost),
      body: { x: Math.round(s.body.x), y: Math.round(s.body.y), r: Math.round(s.body.r) } };
  }
  /* ---------- 窗外：随机抽中的那张照片（没抽到＝窗景垫底＋引导）----------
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
  function paintBackdrop() {
    if (!octx) return;
    if (bootMode === 'scene' || !(picImg && picImg.width && picImg.height)) {
      /* 窗景：scene 档，或图片档没照片／字节丢了——2026-12-20 起不再铺一张中性灰纸，
         拿一幅晴窗景垫底（时段跟真实钟点走），引导条浮在上面照旧可点。
         窗外整张交给 paintScene 逐帧画，这里只负责铺第一帧。 */
      if (bootMode !== 'scene') ensureFallback();
      sceneOn = true;
      paintScene(0);
      paintGuide();
      return;
    }
    sceneOn = false;
    bctx.clearRect(0, 0, W, H);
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
    S = null; sceneOn = false;
    if (bootMode === 'scene') {
      sceneSeed = Math.random() * 1000;
      pickWx(); periodType = pickPeriod(); seedWeather();
      buildScene(wxKindType, periodType, false);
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
    forcedPeriod = '';                  /* 图片档的垫底窗景在上一步把它用掉了，别留给下一发 */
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
          /* 多版时列表第一组（v…＋版名）已经写明版名，抬头这行不再重复；只有单版才留这行。 */
          (e.name && list.length <= 1 ? '<p class="hello-upd-name">' + esc(e.name) + '</p>' : '') +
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
      drops = []; petals = []; stormFlash = 0; dust = [];
      S = null; sceneOn = false;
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
        drops.length + petals.length + dust.length +
        (S ? S.clouds.length + S.stars.length + S.spots.length + S.mist.length : 0);
    },
    imageFx: function () { return dust.length + (picImg ? 1 : 0); },
    /* 窗外那一幅现在长什么样（2026-12-20 量具对图用）：on＝窗景在不在画、kind/period、
       云（近／远）、星与大星、日月、暖光斑、薄纱、虹、鸟各几件。 */
    view: sceneView,
    petals: function () { return petals.length; },
    /* 调试：重放一遍窗景（图片重抽／天气与时点重掷；传 type 可强制指定天气档，
       再传 period 钉住时段——实拍与量具用，2026-12-20）。 */
    again: function (type, period) {
      var b = document.getElementById('boot');
      if (!b) return;
      fading = false;
      t0 = Date.now();
      if (cleanupTimer) { clearTimeout(cleanupTimer); cleanupTimer = 0; }
      stopLoop();
      flakes = []; wxParts = []; wxBands = []; wxGlow = null;
      drops = []; petals = []; stormFlash = 0; dust = [];
      S = null; sceneOn = false;
      forcedWx = (WX.indexOf(type) >= 0 || WX_ALIAS[type]) ? type : '';
      forcedPeriod = (PERIODS.indexOf(period) >= 0) ? period : '';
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
