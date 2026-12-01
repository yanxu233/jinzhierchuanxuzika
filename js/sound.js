/* ===========================================================
   序字卡 · 音效引擎（参考言字卡 sound.js + tapsound.js）
   三件事：消息音效 / 通话铃声 / 按钮触点音。
   内置音色全部 Web Audio 实时合成，零音频文件；也支持本地上传音频
   （字节存 IndexedDB，配置里只留文件名，不撑爆 localStorage）。

   ⚠ AudioContext 单例：iOS 对每页 context 数量有硬上限，全站只共用这一枚。
   首手势解锁（进页第一次触摸就创建并 resume），后台回前台补 resume。
   ⚠ 任何人不许 close() 这枚枢纽。

   配置存 data.settings.sounds（随存档走）：
     partnerMsg / myMsg / callRing / callRingVideo / tap
   每档 { on, preset, custom }；tap 多一枚 vol。custom 是上传时的文件名，
   字节以 idb 键 'sound:<档位>' 存在本机 blob 库。
   总闸 data.settings.muted（侧边栏「静音模式」）在这里拦 play/ringStart，
   并按 xz:mute 广播给不走本引擎的音乐/语音；各档 on 保持原样不被改写。

   触发点（只在此文件与各页接一次，别在页面里各写一套）：
     消息音 —— core.js 的 XZ.push 调 XZ.sound.onPush(from)
     铃声   —— view-chuanxun.js 通话 startCall/connected/miss/hangup 调 ringStart/ringStop
     触点音 —— 本文件末尾的全局 pointer 委托自动生效
   =========================================================== */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};

  /* ---------- 配置：默认值 + 规整 ---------- */
  var DEFAULTS = {
    partnerMsg: { on: true, preset: 'ding', custom: '', use: 'preset' },
    myMsg: { on: false, preset: 'pop', custom: '', use: 'preset' },
    callRing: { on: true, preset: 'ring', custom: '', use: 'preset' },
    callRingVideo: { on: true, preset: 'ringChime', custom: '', use: 'preset' },
    /* wxOn（2026-11-28 用户报「天气只能调整音量，无法关闭声音」）：选了「随天气」
       后这一枚单独管「按钮要不要响天气音」，关掉＝按钮回落到「弹一下」照常有声，
       不是把整个按钮音关掉。跟天气面板那枚背景音总闸各管各的，两处都能关。 */
    tap: { on: true, preset: 'boing', vol: 70, wxOn: true, custom: '', use: 'preset' }
  };
  var KEYS = ['partnerMsg', 'myMsg', 'callRing', 'callRingVideo', 'tap'];

  /* 内置音色名（中文名给面板用）。消息类轻、铃声类长，别拿混。 */
  var MSG_TONES = [
    { k: 'ding', n: '清叮' }, { k: 'pop', n: '轻啵' }, { k: 'note', n: '音符' }
  ];
  var RING_TONES = [
    { k: 'ring', n: '双响铃' }, { k: 'ringOld', n: '老电话' }, { k: 'ringSoft', n: '柔铃' },
    { k: 'ringChime', n: '风铃' }, { k: 'ringPulse', n: '脉冲' }, { k: 'ringBell', n: '钟声' }
  ];
  var TAP_TONES = [
    { k: 'boing', n: '弹一下' },
    { k: 'wx', n: '随天气' },
    { k: 'send', n: '寄出' },
    { k: 'toggleOn', n: '弹开' }, { k: 'toggleOff', n: '弹合' },
    { k: 'tick', n: '轻点' }, { k: 'wood', n: '木叩' }, { k: 'drop', n: '水滴' },
    { k: 'bubble', n: '气泡' }, { k: 'glass', n: '玻璃' }
  ];

  /* 一串音：[频率, 起点秒, 时长秒, 波形, 音量]。多拍叠在同一 currentTime。 */
  var SEQ = {
    /* 消息 */
    ding: [[1047, 0, .22, 'sine', .40]],
    pop: [[1250, 0, .09, 'triangle', .34]],
    note: [[659, 0, .16, 'sine', .38], [880, .11, .20, 'sine', .32]],
    /* 铃声 */
    ring: [[784, 0, .24, 'sine', .40], [784, .34, .24, 'sine', .40]],
    ringOld: [[660, 0, .10, 'square', .20], [660, .16, .10, 'square', .20],
              [660, .44, .10, 'square', .20], [660, .60, .10, 'square', .20]],
    ringSoft: [[523, 0, .30, 'sine', .34], [659, .22, .30, 'sine', .34], [784, .44, .40, 'sine', .32]],
    ringChime: [[1046, 0, .30, 'sine', .30], [1318, .16, .45, 'sine', .26], [1046, .78, .25, 'sine', .28]],
    ringPulse: [[440, 0, .14, 'triangle', .30], [440, .26, .14, 'triangle', .30],
                [440, .52, .14, 'triangle', .30], [440, .78, .14, 'triangle', .30]],
    ringBell: [[392, 0, 1.10, 'sine', .38], [392, 1.30, 1.10, 'sine', .32]]
  };
  /* 触点音：[频率, 滑到的频率(可为0), 起点秒, 时长秒, 波形, 音量] —— 短、轻、跟手 */
  var TAP_SEQ = {
    /* v147 寄出：低起上扬再回落，像一句词离手。起点比弹开低、波形不同，两声分得开。 */
    send: [[330, 760, 0, .075, 'sine', .36], [820, 600, .050, .065, 'triangle', .17]],
    /* v141 开关：升两拍＝打开，降两拍＝关掉。跟通用 boing 同一族滑音，只是方向相反。 */
    toggleOn: [[520, 780, 0, .050, 'sine', .32], [780, 1040, .043, .048, 'sine', .17]],
    toggleOff: [[780, 520, 0, .050, 'sine', .30], [520, 392, .043, .048, 'sine', .15]],
    /* v140 弹一下：两拍滑音——先压下去(620→380)，再弹回来(430→590)。 */
    boing: [[620, 380, 0, .055, 'sine', .40], [430, 590, .042, .060, 'triangle', .20]],
    tick: [[2093, 0, 0, .018, 'sine', .41], [3136, 0, .001, .010, 'triangle', .16]],
    wood: [[520, 0, 0, .050, 'triangle', .42], [780, 0, 0, .028, 'sine', .17], [130, 0, 0, .070, 'sine', .15]],
    drop: [[1500, 620, 0, .085, 'sine', .27]],
    bubble: [[460, 980, 0, .055, 'sine', .37]],
    glass: [[2637, 0, 0, .100, 'sine', .18], [3520, 0, .004, .060, 'sine', .08]]
  };

  function sounds() {
    var d = XZ.data;
    if (!d) return null;
    d.settings = d.settings || {};
    if (!d.settings.sounds || typeof d.settings.sounds !== 'object') d.settings.sounds = {};
    var s = d.settings.sounds;
    KEYS.forEach(function (k) {
      var def = DEFAULTS[k];
      var cur = s[k];
      var o = { on: def.on, preset: def.preset, custom: def.custom || '', use: def.use || 'preset' };
      if (cur && typeof cur === 'object') {
        o.on = cur.on === true;
        o.preset = (k === 'tap' ? TAP_TONES : (k === 'callRing' || k === 'callRingVideo' ? RING_TONES : MSG_TONES))
          .some(function (t) { return t.k === cur.preset; }) ? cur.preset : def.preset;
        o.custom = typeof cur.custom === 'string' ? cur.custom.slice(0, 80) : '';
        o.use = cur.use === 'custom' ? 'custom' : 'preset';
        if (k === 'tap') {
          var v = Number(cur.vol);
          o.vol = isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : def.vol;
          /* 老档缺 wxOn＝出厂开（选了 wx 照旧响），显式关掉才关。 */
          o.wxOn = cur.wxOn !== false;
        }
      }
      s[k] = o;
    });
    v140TapBootstrap(s);
    return s;
  }
  /* v140：出厂没动过的触点音配置直接升到「弹一下 + 开」。用户改过任何一档就不碰。
     ⚠ 本机一次性旗标，不进 data（跟别的视图态一个口径），免得每次读配置都重写存档。 */
  var TAP_BOING_FLAG = 'xz-tap-boing-v1';
  function v140TapBootstrap(s) {
    try {
      if (localStorage.getItem(TAP_BOING_FLAG)) return;
      var t = s.tap;
      if (t && t.on === false && t.preset === 'tick' && t.vol === 70 && !t.custom && t.use === 'preset') {
        t.on = true; t.preset = 'boing';
        try { XZ.save(); } catch (e) {}
      }
      localStorage.setItem(TAP_BOING_FLAG, '1');
    } catch (e) {}
  }
  XZ.sound = XZ.sound || {};
  XZ.sound.defaults = function () { return JSON.parse(JSON.stringify(DEFAULTS)); };
  XZ.sound.cfg = function (key) {
    var s = sounds();
    return s && s[key] ? s[key] : JSON.parse(JSON.stringify(DEFAULTS[key] || DEFAULTS.partnerMsg));
  };
  XZ.sound.setCfg = function (key, patch) {
    var s = sounds(); if (!s || !s[key] || !patch) return null;
    Object.keys(patch).forEach(function (k) { if (k in s[key]) s[key][k] = patch[k]; });
    try { XZ.save(); } catch (e) {}
    return s[key];
  };
  XZ.sound.keys = KEYS.slice();

  /* ---------- 静音模式：全站总闸（2026-11-20）----------
     各档自己的 on 是「这一档要不要响」，muted 是「这台设备现在一律别响」——
     两件事，互不改写：关掉静音后原来开着的那几档照旧响。
     存 data.settings.muted（随 settings 整格进存档），切换广播 xz:mute，
     音乐引擎与聊天语音都挂这一支事件，不用各自去猜开关。 */
  XZ.sound.muted = function () {
    return !!(XZ.data && XZ.data.settings && XZ.data.settings.muted === true);
  };
  function muteEvent() {
    try { document.dispatchEvent(new CustomEvent('xz:mute')); } catch (e) {}
  }
  XZ.sound.setMuted = function (on) {
    if (!XZ.data) return false;
    XZ.data.settings = XZ.data.settings || {};
    XZ.data.settings.muted = !!on;
    if (on) XZ.sound.ringStop();          /* 静音那一刻就把在响的铃声掐掉，不等下一拍 */
    try { XZ.save(); } catch (e) {}
    muteEvent();
    return XZ.sound.muted();
  };
  XZ.sound.toggleMuted = function () { return XZ.sound.setMuted(!XZ.sound.muted()); };
  /* 给「不走 XZ.sound.play」的直接 Audio（聊天语音、字卡语音）用：
     初挂时按当前静音态设 muted，之后随 xz:mute 跟着变，不会放了一半才响。 */
  XZ.sound.guardAudio = function (a) {
    if (!a) return function () {};
    var sync = function () { try { a.muted = XZ.sound.muted(); } catch (e) {} };
    sync();
    document.addEventListener('xz:mute', sync);
    return function () { document.removeEventListener('xz:mute', sync); };
  };

  XZ.sound.tones = function (key) {
    if (key === 'tap') return TAP_TONES.slice();
    if (key === 'callRing' || key === 'callRingVideo') return RING_TONES.slice();
    return MSG_TONES.slice();
  };

  /* ---------- AudioContext 单例 ---------- */
  var actx = null;
  function ctx() {
    if (actx) {
      if (actx.state === 'suspended') { try { actx.resume(); } catch (e) {} }
      return actx;
    }
    var C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    try { actx = new C(); } catch (e) { return null; }
    return actx;
  }
  (function unlock() {
    /* 首次手势既解锁音效，也让天气背景音按当前天气真正建起来（没手势前只记状态）。 */
    var once = function () {
      try { ctx(); } catch (e) {}
      try { wxApply(); } catch (e) {}
    };
    ['pointerdown', 'touchend', 'keydown'].forEach(function (ev) {
      window.addEventListener(ev, once, { once: true, capture: true });
    });
  })();
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && actx && actx.state === 'suspended') { try { actx.resume(); } catch (e) {} }
  });

  /* ---------- 天气背景音（2026-11-26，11-26 晚扩成音色表）----------
     一层平稳的环境底噪，跟着侧边栏那枚天气钮走。零音频文件：一段循环噪声
     分五路——A 带通＝雨的沙沙，B 低通＝风雪的轻响，rumble＝远处的低沉垫底，
     grit＝细砂般的冰晶，shimmer＝空气与水汽的高频；再有一条极慢的 gust
     去推 B 路截止频率，让「大风」真的像风，而不是把音量调大。
     每档音色查 WX_PRESET（不是两路调比例，那是上一版的做法），切档只改增益与
     截止频率（setTargetAtTime 渐变），不拆节点、不重启源，所以没有咔哒声。
     ⚠ 所有调制 ≤0.1Hz：只有缓慢的起伏，没有节拍、没有偶尔一声的雷或水滴。

     ⚠ 只用 sound.js 这一枚 AudioContext 单例，别自己再 new 一个（iOS 有硬上限）。
     ⚠ 总闸 muted 时把 master 与各支路平滑归零，不动开关与音量——跟「一起听」同一口径。
     ⚠ 浏览器没点过页面之前 actx 还不存在，这里只算状态、不建节点；等首次手势
        的解锁回调再补一次 apply()，不会在没有手势时强行出声。
     开关与音量存 settings.wxNoise（settings 整桶进存档），页面只走 XZ.sound.ambient.*。 */
  /* 音量按 0–200% 输出；100% 是正常响亮，200% 交给压缩器防削波。
     每档同时改增益与滤波频段，避免所有天气只是同一段噪声的不同音量。 */
  var WX_PRESET = {
    none:      { rain: 0,     wind: 0,    rumble: 0,     grit: 0,    shimmer: 0,    gust: 0,  rainHz: 900,  windHz: 420  },
    rain:      { rain: .28,   wind: .045, rumble: .008,  grit: 0,    shimmer: 0,    gust: 20, rainHz: 1900, windHz: 520  },
    sleet:     { rain: .17,   wind: .10,  rumble: .006,  grit: .014, shimmer: 0,    gust: 28, rainHz: 1450, windHz: 430  },
    snow:      { rain: .012,  wind: .18,  rumble: 0,     grit: 0,    shimmer: .005, gust: 25, rainHz: 700,  windHz: 340  },
    flake:     { rain: .008,  wind: .10,  rumble: 0,     grit: 0,    shimmer: .003, gust: 20, rainHz: 950,  windHz: 480  },
    fog:       { rain: 0,     wind: .06,  rumble: 0,     grit: 0,    shimmer: .002, gust: 12, rainHz: 600,  windHz: 260  },
    glow:      { rain: 0,     wind: .08,  rumble: .003,  grit: 0,    shimmer: .010, gust: 20, rainHz: 800,  windHz: 360  },
    storm:     { rain: .34,   wind: .055, rumble: .020,  grit: .006, shimmer: 0,    gust: 55, rainHz: 2400, windHz: 650  },
    wind:      { rain: 0,     wind: .22,  rumble: 0,     grit: 0,    shimmer: .003, gust: 90, rainHz: 500,  windHz: 1400 },
    afterrain: { rain: .008,  wind: .04,  rumble: .002,  grit: 0,    shimmer: .012, gust: 15, rainHz: 1200, windHz: 420  },
    clear:     { rain: 0,     wind: .015, rumble: 0,     grit: 0,    shimmer: .003, gust: 8,  rainHz: 1800, windHz: 700  },
    /* 场景环境音（2026-11-28 晚）：不是天气，是「在哪儿」的一层底噪，同一段合成器、零文件。
       与天气互斥（选了场景就顶替天气底噪，不让两层糊一起），各自记自己的音量。
       仍安静、无事件音；海边的浪靠 swell 把风路极慢推起来（≤0.1Hz）。 */
    sea:       { rain: .02,   wind: .11,  rumble: .012,  grit: .004, shimmer: .002, gust: 30, rainHz: 900,  windHz: 300, swell: .55 },
    stream:    { rain: .22,   wind: .02,  rumble: .004,  grit: .010, shimmer: .006, gust: 12, rainHz: 2300, windHz: 600, swell: .16 },
    night:     { rain: 0,     wind: .035, rumble: .006,  grit: 0,    shimmer: .004, gust: 8,  rainHz: 600,  windHz: 240 },
    cafe:      { rain: .06,   wind: .09,  rumble: .008,  grit: .006, shimmer: .002, gust: 10, rainHz: 1100, windHz: 480 },
    fire:      { rain: .04,   wind: .05,  rumble: .018,  grit: .012, shimmer: .002, gust: 16, rainHz: 800,  windHz: 320 }
  };
  /* 场景清单只给面板挑，顺序就是胶囊顺序；''＝跟着天气走。 */
  var WX_SCENES = [
    { k: '', n: '跟着天气', s: '窗外是什么就放什么' },
    { k: 'sea', n: '海边', s: '一层一层涌上来的浪' },
    { k: 'stream', n: '溪流', s: '水从石头上过去' },
    { k: 'night', n: '夜里', s: '很轻很轻的底噪' },
    { k: 'cafe', n: '咖啡馆', s: '远处的说话声' },
    { k: 'fire', n: '壁炉', s: '低低的火与暖意' }
  ];
  /* 旧的两元组视图：值与上一版完全一致，量具与既有读法照旧。 */
  var WX_WEIGHT = {};
  Object.keys(WX_PRESET).forEach(function (k) {
    WX_WEIGHT[k] = [WX_PRESET[k].rain, WX_PRESET[k].wind];
  });
  /* 一档天气不止一种声音（2026-11-28）：每档 2~3 种音色。11-28 晚把九档也按雨档
     的口径拉开——同一段噪声靠频段＋体感分开，不再只是同一档音量的小偏移。
     底噪仍安静，不做偶尔一声的雷或水滴；首种 o:{} 即原本那一档。
     ⚠ 老量具的档位判据不能越：大风 windHz>1200、雨后 shimmer>.006、
     雷雨 rumble>.008 且雨路>rumble、晴天风路<.03——每种变体都得守住。 */
  var WX_VARIANTS = {
    /* 三种雨要「一听就不同」：同一段噪声靠频段＋体感分开——
       细雨＝高频细沙（窄、轻）；近雨＝中低频带颗粒（宽、有砂）；远雨＝低频闷响（更低、加风）。
       仍是平稳底噪，不加快照式的雷声／水滴。 */
    rain: [
      { k: 'steady', n: '细雨', o: { rain: .24, rainHz: 2600, rumble: .004 } },
      { k: 'near', n: '近一些的雨', o: { rain: .36, rainHz: 950, grit: .014, rumble: .018, wind: .05 } },
      { k: 'far', n: '远处的雨', o: { rain: .14, rainHz: 620, rumble: .022, wind: .085, gust: 14 } }
    ],
    /* 雨夹雪：雨与雪粒两种成分此消彼长，第三种让风裹着走。 */
    sleet: [
      { k: 'mixed', n: '雨里带雪', o: {} },
      { k: 'grainy', n: '雪粒更密', o: { rain: .10, wind: .08, grit: .030, shimmer: .004, rainHz: 1100 } },
      { k: 'gusty', n: '风裹着雪', o: { rain: .10, wind: .19, gust: 45, windHz: 360 } }
    ],
    /* 下雪：静落 / 有风 / 沙沙，靠支路权重与频段分开，量具那条「雪走风路」三种都守得住。 */
    snow: [
      { k: 'still', n: '静静落雪', o: { wind: .16, shimmer: .004, rain: .006, windHz: 320, gust: 18 } },
      { k: 'breeze', n: '雪里有风', o: { wind: .28, gust: 42, shimmer: .003, windHz: 460 } },
      { k: 'grain', n: '细雪沙沙', o: { wind: .12, grit: .020, shimmer: .012, rainHz: 1100, windHz: 320 } }
    ],
    flake: [
      { k: 'few', n: '几片雪花', o: { wind: .09, shimmer: .003, rain: .005 } },
      { k: 'soft', n: '软软地飘', o: { wind: .17, shimmer: .009, gust: 28, windHz: 420 } },
      { k: 'near', n: '近处的雪', o: { wind: .07, grit: .018, rain: .014, rainHz: 1200, shimmer: .005 } }
    ],
    /* 薄雾：几乎不动 / 潮气 / 低雾，三种的差别在风路的高低与有没有垫底低响。 */
    fog: [
      { k: 'hush', n: '几乎不动', o: { wind: .05, shimmer: .002, gust: 8, windHz: 240 } },
      { k: 'damp', n: '潮气重些', o: { wind: .11, shimmer: .009, windHz: 320, rain: .004 } },
      { k: 'low', n: '低低的雾', o: { wind: .09, rumble: .012, windHz: 200, gust: 16 } }
    ],
    glow: [
      { k: 'glow', n: '雪光', o: {} },
      { k: 'air', n: '空气发亮', o: { wind: .14, shimmer: .020, rainHz: 1600, windHz: 500, gust: 26 } },
      { k: 'deep', n: '夜更深了', o: { wind: .05, rumble: .014, shimmer: .004, windHz: 270, gust: 10 } }
    ],
    /* 雷雨三种都能过「低响>.008、雨>.16 且雨>低响」；风的频段一律低于大风那档。 */
    storm: [
      { k: 'far', n: '远处低响', o: { rain: .22, rumble: .022, wind: .05, rainHz: 1800, windHz: 500, gust: 45 } },
      { k: 'pour', n: '雨更密', o: { rain: .42, shimmer: .004, rumble: .012, wind: .06, rainHz: 2600, gust: 50 } },
      { k: 'gusty', n: '风推着雨', o: { rain: .28, wind: .13, gust: 85, rainHz: 2000, windHz: 620, rumble: .014 } }
    ],
    /* 大风三种 windHz 都 >1200、gust 都 >60、雨路全收掉。 */
    wind: [
      { k: 'light', n: '轻轻的风', o: { wind: .20, windHz: 1350, gust: 70, shimmer: .003 } },
      { k: 'wide', n: '宽一些的风', o: { wind: .26, windHz: 1750, gust: 105, shimmer: .002 } },
      { k: 'low', n: '低处的风', o: { wind: .23, windHz: 1250, rumble: .012, gust: 80 } }
    ],
    /* 雨后三种 shimmer 都 >.006，量具那条「水汽高频最高」不会被随机变体撞红。 */
    afterrain: [
      { k: 'wet', n: '水汽还没干', o: { shimmer: .013, wind: .04, rain: .006, rainHz: 1300 } },
      { k: 'heavy', n: '水汽更重', o: { shimmer: .022, rain: .014, rainHz: 1600, wind: .05, rumble: .003 } },
      { k: 'calm', n: '快干了', o: { shimmer: .008, wind: .02, rain: .003, rainHz: 1000, gust: 10 } }
    ],
    /* 晴天三种风路都 <.03，保持「几乎静着」。 */
    clear: [
      { k: 'quiet', n: '几乎没声音', o: { wind: .012, shimmer: .002, gust: 6 } },
      { k: 'air', n: '一点空气', o: { wind: .022, shimmer: .008, windHz: 950, gust: 10 } },
      { k: 'soft', n: '暖一点', o: { wind: .018, rumble: .003, shimmer: .004, windHz: 600, gust: 9 } }
    ],
    /* 场景也一档多声（2026-11-28 晚）：跟天气同一套机制，首种 o:{}＝原本那一档。
       仍是小偏移、仍安静、无事件音；海边三档靠 swell 的深浅与频段分开。 */
    sea: [
      { k: 'wave', n: '一层一层', o: {} },
      { k: 'near', n: '近一点的浪', o: { wind: .15, swell: .64, windHz: 380, rumble: .010 } },
      { k: 'far', n: '远一点的浪', o: { wind: .075, swell: .40, windHz: 220, rumble: .016, shimmer: .004 } }
    ],
    stream: [
      { k: 'over', n: '水过石头', o: {} },
      { k: 'fast', n: '急一些', o: { rain: .30, rainHz: 2800, grit: .014 } },
      { k: 'slow', n: '缓一些', o: { rain: .16, rainHz: 1700, shimmer: .010, rumble: .006 } }
    ],
    night: [
      { k: 'still', n: '静静的夜', o: {} },
      { k: 'air', n: '有点风', o: { wind: .06, gust: 14, windHz: 300 } },
      { k: 'low', n: '低低的夜', o: { rumble: .012, shimmer: .002, wind: .025 } }
    ],
    cafe: [
      { k: 'corner', n: '安静角落', o: {} },
      { k: 'busy', n: '人声多一点', o: { rain: .10, wind: .13, rainHz: 1300, grit: .008 } },
      { k: 'far', n: '远一点的桌', o: { rain: .04, wind: .07, shimmer: .004, rainHz: 900 } }
    ],
    fire: [
      { k: 'ember', n: '余烬', o: {} },
      { k: 'bright', n: '火旺一点', o: { rumble: .024, grit: .018, rain: .06, rainHz: 900 } },
      { k: 'windy', n: '风里火响', o: { wind: .09, gust: 20, rumble: .016 } }
    ]
  };
  var amb = null, visData = new Float32Array(256), visFreq = new Uint8Array(128);
  var wxSurpriseN = 0;
  var wxNormGain = 1, wxNormWeather = '', wxNormRms = 0, wxNormTarget = 0;

  function wxCfg() {
    var s = XZ.data && XZ.data.settings;
    var o = s && s.wxNoise;
    var v = o ? Number(o.vol) : 30;
    if (!isFinite(v)) v = 30;
    var by = {};
    if (o && o.byWeather && typeof o.byWeather === 'object') {
      Object.keys(WX_PRESET).forEach(function (k) {
        if (k === 'none') return;
        var n = Number(o.byWeather[k]);
        if (isFinite(n)) by[k] = Math.max(0, Math.min(200, Math.round(n)));
      });
    }
    var byV = {};
    if (o && o.byVariant && typeof o.byVariant === 'object') {
      Object.keys(WX_VARIANTS).forEach(function (k) {
        var want = o.byVariant[k];
        var list = WX_VARIANTS[k];
        for (var i = 0; i < list.length; i++) {
          if (list[i].k === want) { byV[k] = want; break; }
        }
      });
    }
    /* 睡眠定时（2026-11-28）：sleepMin＝选了几分钟，sleepUntil＝到点的 epoch 毫秒。
       两个都得从存档读回来再写回去，否则 wxPersist() 一存就把定时抹掉。 */
    var sm = o ? Number(o.sleepMin) : 0;
    if (!isFinite(sm) || sm < 0) sm = 0;
    var su = o ? Number(o.sleepUntil) : 0;
    if (!isFinite(su) || su < 0) su = 0;
    return {
      on: !(o && o.on === false),
      vol: Math.max(0, Math.min(200, Math.round(v))),
      byWeather: by,
      byVariant: byV,
      norm: !!(o && o.norm === true),
      sleepMin: sm,
      sleepUntil: su,
      /* 场景音：''＝跟着天气走（出厂口径）；认得的键才算，老档野值不炸。 */
      scene: (o && typeof o.scene === 'string' && WX_PRESET[o.scene] && o.scene !== 'none') ? o.scene : '',
      /* 叠着放（2026-11-28 晚）：默认关＝场景顶替天气；开了按 mixBal 把两种音色插值。 */
      mix: !!(o && o.mix === true),
      mixBal: (function () {
        var b = o ? Number(o.mixBal) : 50;
        return isFinite(b) ? Math.max(0, Math.min(100, Math.round(b))) : 50;
      })()
    };
  }
  /* 真正出声的那一档：选了场景就用场景底噪顶替天气，没选仍走天气。
     ⚠ 只影响音频取档，不动 XZ.weather()——页面上的天气、雪、开屏预览照旧。 */
  function wxSoundKey(cfg) {
    var c = cfg || wxCfg();
    return c.scene || wxWeather();
  }
  /* 当前档的音色＝底 preset + 该变体的小偏移。没选／老档没有＝原本那一档。 */
  function wxVariantOf(t, cfg) {
    var list = WX_VARIANTS[t];
    if (!list) return null;
    var key = (cfg || wxCfg()).byVariant[t];
    for (var i = 0; i < list.length; i++) if (list[i].k === key) return list[i];
    return list[0];
  }
  function wxPresetFor(t, cfg) {
    var base = WX_PRESET[t] || WX_PRESET.none;
    var v = wxVariantOf(t, cfg);
    if (!v || !v.o) return base;
    var out = {}, k;
    for (k in base) if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = base[k];
    for (k in v.o) if (Object.prototype.hasOwnProperty.call(v.o, k)) out[k] = v.o[k];
    return out;
  }
  /* 真正喂给合成器的音色：默认＝当前那一档；开了「叠着放」且选了场景，
     就在天气与场景之间按 mixBal 插值（0＝全天气，100＝全场景）。不新增节点、不重启源。 */
  function wxEffectivePreset(cfg) {
    var c = cfg || wxCfg(), t = wxSoundKey(c);
    var p = wxPresetFor(t, c);
    if (!c.mix || !c.scene) return p;
    var other = wxPresetFor(wxWeather(), c), b = c.mixBal / 100, out = {}, k;
    for (k in p) {
      if (!Object.prototype.hasOwnProperty.call(p, k)) continue;
      out[k] = (typeof p[k] === 'number' && typeof other[k] === 'number')
        ? other[k] * (1 - b) + p[k] * b : p[k];
    }
    return out;
  }
  /* 切档时换一种，且绝不连着选同一种（同一档切走再切回也会变）。 */
  function wxPickVariant(t) {
    var list = WX_VARIANTS[t];
    if (!list || list.length < 2) return '';
    var cfg = wxCfg(), prev = cfg.byVariant[t];
    var cand = list.filter(function (v) { return v.k !== prev; });
    var v = cand[Math.floor(Math.random() * cand.length)] || list[0];
    cfg.byVariant[t] = v.k;
    if (XZ.data) {
      XZ.data.settings = XZ.data.settings || {};
      XZ.data.settings.wxNoise = cfg;
      try { XZ.save(); } catch (e) {}
    }
    return v.k;
  }
  function wxVolFor(t, cfg) {
    var c = cfg || wxCfg();
    return c.byWeather[t] !== undefined ? c.byWeather[t] : c.vol;
  }
  function wxWeather() {
    return (XZ.season && XZ.season.weather) ? XZ.season.weather() : 'none';
  }
  function wxActive() {
    var c = wxCfg(), t = wxSoundKey(c);
    return c.on && wxVolFor(t, c) > 0 && t !== 'none' && !XZ.sound.muted();
  }
  function wxBuild() {
    if (amb) return true;
    var c = actx;
    if (!c) return false;
    try {
      /* 两段循环噪声叠着互相掩（2026-11-28 v131）：单段 2 秒循环仔细听有「转圈」的
         周期感。两段长度互不成整数比（2s ／ 3.113s），各自的循环点被另一段的连续
         噪声盖住；接缝再各做 50ms 交叉淡化＝接缝本身也听不出来。每段 .707 增益，
         两段功率和＝原来一段（1.0），整体响度与上一版一致。 */
      function makeSrc(seconds) {
        var n = Math.floor(c.sampleRate * seconds);
        var b = c.createBuffer(1, n, c.sampleRate);
        var dd = b.getChannelData(0), j;
        /* 粉红噪声（Paul Kellet 七极点近似）：白噪声＋一阶平滑听着偏「嘶」，
           粉红噪声每倍频程能量递减，雨/风/浪更像自然底噪。生成后统一归一到
           旧底噪的 RMS（≈.37），整体响度与上一版一致，量具的相对判据也不受影响。 */
        var f0 = 0, f1 = 0, f2 = 0, f3 = 0, f4 = 0, f5 = 0, f6 = 0, sum = 0;
        for (j = 0; j < n; j++) {
          var w2 = Math.random() * 2 - 1;
          f0 = .99886 * f0 + w2 * .0555179;
          f1 = .99332 * f1 + w2 * .0750759;
          f2 = .96900 * f2 + w2 * .1538520;
          f3 = .86650 * f3 + w2 * .3104856;
          f4 = .55000 * f4 + w2 * .5329522;
          f5 = -.7616 * f5 - w2 * .0168980;
          var v = (f0 + f1 + f2 + f3 + f4 + f5 + f6 + w2 * .5362) * .11;
          f6 = w2 * .115926;
          /* 粉红与白各半：纯粉红低频太重，会把风路抬过雨路（雨档听着像风）；
             各半后低频回到旧平衡，高频仍比纯白柔一半。 */
          var mixv = v * .35 + w2 * .65;
          dd[j] = mixv; sum += mixv * mixv;
        }
        var scale = .37 / Math.max(.0001, Math.sqrt(sum / n));
        for (j = 0; j < n; j++) dd[j] *= scale;
        var seam = Math.floor(c.sampleRate * .05);
        for (j = 0; j < seam; j++) {
          var t2 = j / seam;
          dd[n - seam + j] = dd[n - seam + j] * (1 - t2) + dd[j] * t2;
        }
        var s2 = c.createBufferSource();
        s2.buffer = b; s2.loop = true;
        return s2;
      }
      var srcA = makeSrc(2), srcB = makeSrc(3.113);
      var srcGainA = c.createGain(), srcGainB = c.createGain();
      srcGainA.gain.value = .707; srcGainB.gain.value = .707;
      srcA.connect(srcGainA); srcB.connect(srcGainB);
      var bp = c.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = .5;
      var lp = c.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = .4;
      var hpR = c.createBiquadFilter();
      hpR.type = 'highpass'; hpR.frequency.value = 60;
      var lpR = c.createBiquadFilter();
      lpR.type = 'lowpass'; lpR.frequency.value = 90; lpR.Q.value = .7;
      var bpG = c.createBiquadFilter();
      bpG.type = 'bandpass'; bpG.frequency.value = 3200; bpG.Q.value = 5;
      var bpS = c.createBiquadFilter();
      bpS.type = 'bandpass'; bpS.frequency.value = 5200; bpS.Q.value = .8;
      var ga = c.createGain(), gb = c.createGain(), master = c.createGain();
      var gr = c.createGain(), gg = c.createGain(), gs = c.createGain();
      function analyser() {
        var a = c.createAnalyser();
        a.fftSize = 256; a.smoothingTimeConstant = .78;
        return a;
      }
      var aa = analyser(), ab = analyser(), ar = analyser(), ag = analyser(), ass = analyser();
      var output = analyser(), comp = c.createDynamicsCompressor();
      /* 总输出一层很轻的高频柔化（5.2kHz 以上 -3dB）：粉红噪声已经不刺，
         再压掉滤波支路剩下的那点「沙沙尖」，长时间当背景听更不累。 */
      var shelf = c.createBiquadFilter();
      shelf.type = 'highshelf'; shelf.frequency.value = 5200; shelf.gain.value = -3;
      comp.threshold.value = -8; comp.knee.value = 12;
      comp.ratio.value = 12; comp.attack.value = .005; comp.release.value = .25;
      ga.gain.value = 0; gb.gain.value = 0; gr.gain.value = 0;
      gg.gain.value = 0; gs.gain.value = 0; master.gain.value = 0;
      srcGainA.connect(bp); srcGainB.connect(bp);
      bp.connect(ga); ga.connect(aa); aa.connect(master);
      srcGainA.connect(lp); srcGainB.connect(lp);
      lp.connect(gb); gb.connect(ab); ab.connect(master);
      srcGainA.connect(hpR); srcGainB.connect(hpR);
      hpR.connect(lpR); lpR.connect(gr); gr.connect(ar); ar.connect(master);
      srcGainA.connect(bpG); srcGainB.connect(bpG);
      bpG.connect(gg); gg.connect(ag); ag.connect(master);
      srcGainA.connect(bpS); srcGainB.connect(bpS);
      bpS.connect(gs); gs.connect(ass); ass.connect(master);
      master.connect(shelf); shelf.connect(comp); comp.connect(output); output.connect(c.destination);
      /* 风雪那一路极慢地呼吸一点，幅度不超过那一档权重的 8%，不是节奏。
         另一条 0.045Hz 只推截止频率，做出很轻的一涨一落，不动音量。 */
      var lfo = c.createOscillator(), lg = c.createGain();
      lfo.type = 'sine'; lfo.frequency.value = .08; lg.gain.value = 0;
      lfo.connect(lg); lg.connect(gb.gain); lfo.start();
      var ls = c.createGain();
      ls.gain.value = 0;
      lfo.connect(ls); ls.connect(gs.gain);
      var gustLfo = c.createOscillator(), gust = c.createGain();
      gustLfo.type = 'sine'; gustLfo.frequency.value = .045; gust.gain.value = 0;
      gustLfo.connect(gust); gust.connect(lp.frequency); gustLfo.start();
      /* 雨路极慢漂移（0.03Hz，±12% 中心频率）：让雨「一直在下」却不是死循环，
         幅度压在 ≤0.1Hz 的口径里，不动音量、不加事件音。 */
      var driftLfo = c.createOscillator(), drift = c.createGain();
      driftLfo.type = 'sine'; driftLfo.frequency.value = .03; drift.gain.value = 0;
      driftLfo.connect(drift); drift.connect(bp.frequency); driftLfo.start();
      srcA.start(); srcB.start();
      amb = {
        a: ga, b: gb, master: master, lg: lg,
        rumble: gr, grit: gg, shimmer: gs, ls: ls, gust: gust, drift: drift,
        srcCount: 2,
        filters: { rain: bp, wind: lp },
        meters: { rain: aa, wind: ab, rumble: ar, grit: ag, shimmer: ass },
        output: output
      };
      return true;
    } catch (e) { return false; }
  }
  /* 让路（2026-11-26 晚四改）：消息声/铃声响起时，背景音自己退到四成半，
     过一会儿再慢慢回来——不是把提示音加大，是整个画面更安静。
     ⚠ 触点音不惊动它：否则连点几下按钮，底噪会一跳一跳。 */
  var wxDuckUntil = 0, wxDuckTimer = 0;
  function wxDuck(ms) {
    if (!amb || !wxActive()) return;
    ms = ms || 900;
    wxDuckUntil = Date.now() + ms;
    if (wxDuckTimer) clearTimeout(wxDuckTimer);
    wxDuckTimer = setTimeout(function () {
      wxDuckTimer = 0; wxDuckUntil = 0;
      try { wxApply(); } catch (e) {}
    }, ms);
    try { wxApply(); } catch (e) {}
  }
  function wxNormReset() {
    wxNormGain = 1; wxNormRms = 0; wxNormTarget = 0;
  }
  function wxNormTick() {
    var cfg = wxCfg(), t = wxSoundKey(cfg);
    if (!cfg.norm || !wxActive() || !amb || !actx) { wxNormReset(); return; }
    if (wxNormWeather !== t) { wxNormWeather = t; wxNormGain = 1; }
    amb.output.getFloatTimeDomainData(visData);
    var sum = 0;
    for (var i = 0; i < visData.length; i++) sum += visData[i] * visData[i];
    wxNormRms = Math.sqrt(sum / visData.length);
    wxNormTarget = wxVolFor(t, cfg) / 100 * .11;
    if (wxNormRms < .00001) return;
    var want = Math.max(.35, Math.min(4, wxNormTarget / wxNormRms));
    wxNormGain += (want - wxNormGain) * .25;
    var duck = wxDuckUntil > Date.now() ? .45 : 1;
    try {
      amb.master.gain.setTargetAtTime(
        wxVolFor(t, cfg) / 100 * 1.6 * wxNormGain * duck,
        actx.currentTime, .8
      );
    } catch (e) {}
  }
  function wxApply() {
    var ok = wxActive();
    if (!actx || !wxBuild()) return ok;       /* 没解锁／建不出来：只报状态 */
    var cfg = wxCfg(), t = wxSoundKey(cfg);
    var p = wxEffectivePreset(cfg), now = actx.currentTime, k = .35;
    if (wxNormWeather !== t) { wxNormWeather = t; wxNormGain = 1; }
    if (!cfg.norm) wxNormGain = 1;
    var duck = wxDuckUntil > Date.now() ? .45 : 1;
    function ramp(param, v) { param.setTargetAtTime(ok ? v : 0, now, k); }
    try {
      ramp(amb.a.gain, p.rain);
      ramp(amb.b.gain, p.wind);
      /* 场景带 swell（海边浪的起伏）：默认仍是那 8%，只有场景档才加深到 55%。 */
      ramp(amb.lg.gain, p.wind * (p.swell || .08));
      ramp(amb.rumble.gain, p.rumble);
      ramp(amb.grit.gain, p.grit);
      ramp(amb.shimmer.gain, p.shimmer);
      ramp(amb.ls.gain, p.shimmer * .10);
      ramp(amb.gust.gain, p.gust);
      /* 雨路极慢漂移的深度：中心频率的 12%，风/雾档雨路为 0 时听不见，不必特判。 */
      if (amb.drift) ramp(amb.drift.gain, p.rainHz * .12);
      amb.filters.rain.frequency.setTargetAtTime(p.rainHz, now, k);
      amb.filters.wind.frequency.setTargetAtTime(p.windHz, now, k);
      ramp(amb.master.gain, wxVolFor(t, cfg) / 100 * 1.6 * wxNormGain * duck);
    } catch (e) {}
    return ok;
  }
  function wxPersist() {
    if (!XZ.data) return;
    XZ.data.settings = XZ.data.settings || {};
    XZ.data.settings.wxNoise = wxCfg();
    try { XZ.save(); } catch (e) {}
    wxApply();
  }
  /* 睡眠定时到点：把开关关掉（走 wxApply 渐变归零，不 pause、不丢音量与档位），
     清掉定时，广播一声让开着的面板重画。冷启动也在 load 后先跑一次——
     应用关着时到点了，回来不该又自己响。 */
  function wxSleepCheck() {
    var c = wxCfg();
    if (!c.sleepUntil || Date.now() < c.sleepUntil || !XZ.data) return false;
    c.on = false; c.sleepMin = 0; c.sleepUntil = 0;
    XZ.data.settings = XZ.data.settings || {};
    XZ.data.settings.wxNoise = c;
    wxPersist();
    try { document.dispatchEvent(new CustomEvent('xz:wx-sleep')); } catch (e) {}
    return true;
  }
  function wxSample() {
    var out = {
      active: wxActive(), rms: 0, peak: 0, wave: [], spectrum: [],
      norm: wxCfg().norm, normGain: wxNormGain,
      bands: { rain: 0, wind: 0, rumble: 0, grit: 0, shimmer: 0 }
    };
    var i;
    for (i = 0; i < 48; i++) out.wave.push(0);
    for (i = 0; i < 32; i++) out.spectrum.push(0);
    if (!amb || !actx) return out;
    function rms(node) {
      node.getFloatTimeDomainData(visData);
      var sum = 0, peak = 0;
      for (var j = 0; j < visData.length; j++) {
        var v = visData[j]; sum += v * v;
        if (Math.abs(v) > peak) peak = Math.abs(v);
      }
      return { rms: Math.sqrt(sum / visData.length), peak: peak };
    }
    var master = Math.max(0, amb.master.gain.value);
    Object.keys(out.bands).forEach(function (k) {
      var linear = Math.max(0, Math.min(1, rms(amb.meters[k]).rms * master * 6.7));
      /* 对数刻度只放大肉眼看不见的弱支路，五格仍读同一份真实输出。 */
      out.bands[k] = Math.log1p(linear * 40) / Math.log(41);
    });
    amb.output.getFloatTimeDomainData(visData);
    for (i = 0; i < visData.length; i++) {
      var value = visData[i];
      out.rms += value * value;
      if (Math.abs(value) > out.peak) out.peak = Math.abs(value);
    }
    out.rms = Math.sqrt(out.rms / visData.length);
    for (i = 0; i < 48; i++) out.wave[i] = visData[Math.floor(i * visData.length / 48)] * 2.6;
    amb.output.getByteFrequencyData(visFreq);
    var bins = amb.output.frequencyBinCount;
    for (i = 0; i < 32; i++) {
      var lo = Math.max(1, Math.floor(Math.pow(i / 32, 2) * bins));
      var hi = Math.min(bins, Math.max(lo + 1, Math.floor(Math.pow((i + 1) / 32, 2) * bins)));
      var total = 0;
      for (var j = lo; j < hi; j++) total += visFreq[j];
      out.spectrum[i] = total / (hi - lo) / 255;
    }
    return out;
  }
  /* 踩雪／点一下的短音（2026-11-28）：**点一下才响**，不做偶尔自动一声。
     同一枚 AudioContext 单例，零音频文件；一小段噪声过带通再分几粒极短包络，
     接进 ambient 的 master（因此吃同一份音量、静音、让路）。雪族＝踩雪的
     granular 沙沙，其余族＝一记很轻的同族短音，免得聊天页那枚小牌点了没反应。
     ⚠ 不涉及循环节点、不拆 amb，播完自己断连。 */
  /* 场景点一下的短音（v136）：各自一记，仍是用户点的、不做自动响。
     海边＝低沉一记浪；溪流＝高频水声；夜里＝极轻空气；咖啡馆＝杯响；壁炉＝低火一响。 */
  var WX_STEP_SCENE = {
    sea:    { hz: 320,  q: .6, type: 'lowpass',   dur: .42, grains: 3, gap: .10, peak: .050, decay: .16 },
    stream: { hz: 2600, q: 1.4, type: 'bandpass', dur: .22, grains: 2, gap: .05, peak: .038, decay: .09 },
    night:  { hz: 420,  q: .5, type: 'lowpass',   dur: .34, grains: 1, gap: 0,   peak: .022, decay: .26 },
    cafe:   { hz: 1100, q: 2,  type: 'bandpass', dur: .22, grains: 1, gap: 0,   peak: .030, decay: .15, ping: 880 },
    fire:   { hz: 180,  q: .7, type: 'lowpass',   dur: .28, grains: 3, gap: .05, peak: .045, decay: .08 }
  };
  /* 自动花样（2026-11-28 尾）：选了「随天气」后，每一下自动换一记小花样，轮着来、不连重，
     纯内存、不写存档、不跟变体那格抢。主频段一个不动（档还是那个档），只动颗粒数、
     衰减与一枚极轻的点音——同一场雨连点几下也不会像复读机。
     ⚠ 第一花样的 o 全空＝原本那一记，老量具的频段判据与老耳朵都照旧。 */
  var WX_TAP_FLAIR = {
    rain:      [{ n: '细雨' }, { n: '近雨', p: .10, ac: 1320 }, { n: '远雨', g: -1, d: .025 }],
    sleet:     [{ n: '雨里带雪' }, { n: '雪粒', g: 1, p: .08 }, { n: '风裹着', d: .03 }],
    snow:      [{ n: '静静落雪' }, { n: '沙沙', g: 1 }, { n: '风一过', d: .02, ac: 2100 }],
    flake:     [{ n: '几片雪花' }, { n: '软软地飘', d: .02 }, { n: '近处的雪', g: 1, p: .06 }],
    fog:       [{ n: '几乎不动' }, { n: '潮气', d: .02 }, { n: '低雾', p: .06 }],
    glow:      [{ n: '雪光' }, { n: '空气发亮', ac: 2400 }, { n: '夜更深', d: .025 }],
    storm:     [{ n: '远处低响' }, { n: '雨更密', g: 1 }, { n: '风推着雨', d: .02, ac: 700 }],
    wind:      [{ n: '长风', d: .02 }, { n: '阵风', g: 1 }, { n: '细风', p: .08 }],
    afterrain: [{ n: '水汽' }, { n: '一滴', ac: 1800 }, { n: '很远', d: .03 }],
    clear:     [{ n: '轻空气' }, { n: '微光', ac: 2600 }, { n: '更轻', p: -.05 }],
    sea:       [{ n: '一层浪' }, { n: '涌近', p: .10 }, { n: '退远', d: .05 }],
    stream:    [{ n: '水声' }, { n: '溅一下', ac: 3100 }, { n: '缓一点', d: .03 }],
    night:     [{ n: '很轻' }, { n: '一口气', d: .05 }, { n: '更远', p: -.05 }],
    cafe:      [{ n: '杯响' }, { n: '杯沿', ping: 660 }, { n: '碰一下', ping: 990, g: 2 }],
    fire:      [{ n: '火苗' }, { n: '爆一粒', ac: 520 }, { n: '低燃', d: .03 }]
  };
  var wxFlairIdx = {};
  function wxFlairNext(t) {
    var list = WX_TAP_FLAIR[t] || [{}];
    var i = wxFlairIdx[t];
    i = (typeof i === 'number' && i >= 0 && i < list.length) ? (i + 1) % list.length : 0;
    wxFlairIdx[t] = i;
    return { n: list[i].n || '', o: list[i] };
  }
  function wxFlairName(t) {
    var list = WX_TAP_FLAIR[t] || [], i = wxFlairIdx[t];
    return (typeof i === 'number' && list[i]) ? (list[i].n || '') : '';
  }
  var wxStepShape = '';
  var wxTapLast = { key: '', at: 0, ok: false, gain: 0, flair: '' };
  /* 静音／档位关时不该出声，但探针也要如实记「这一下没响」，别留上一次的旧值。
     key 可指定：天气面板里「听一下这一档」放的是那一档的音，探针要记那一档而不是当前天气。 */
  function wxTapRecord(ok, gain, flair, key) {
    wxTapLast = { key: key || wxTapKey(), at: Date.now(), ok: !!ok, gain: gain || 0, flair: flair || '' };
  }
  /* 一发天气短音：形状（频段／粒数／杯响）只由档位表决定，dest 决定它吃哪份音量——
     踩雪走 amb.master（吃天气底噪的音量/静音/让路），触点音走 destination（吃按钮音的音量）。
     peakMul=1 时与原 wxStep 的波形、包络逐字一致，老量具与老耳朵都不受影响。 */
  function wxShot(t, dest, peakMul, flair) {
    if (!actx || !dest) return false;
    var a = WX_STEP_SCENE[t];
    var f = (flair && flair.o) ? flair.o : {};
    var snowy = !a && (t === 'snow' || t === 'flake' || t === 'sleet' || t === 'glow');
    var dur = a ? a.dur : (snowy ? .28 : .16);
    var now = actx.currentTime;
    try {
      var len = Math.floor(actx.sampleRate * dur);
      var buf = actx.createBuffer(1, len, actx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      var src = actx.createBufferSource(); src.buffer = buf;
      var bp = actx.createBiquadFilter();
      bp.type = a ? a.type : 'bandpass';
      bp.frequency.value = a ? a.hz : (snowy ? 1700
        : (t === 'rain' || t === 'sleet' || t === 'afterrain' || t === 'storm') ? 2600
        : (t === 'wind') ? 700 : 3200);
      bp.Q.value = a ? a.q : (snowy ? 1.1 : .8);
      var g = actx.createGain(); g.gain.value = 0;
      src.connect(bp); bp.connect(g); g.connect(dest);
      var grains = Math.max(1, (a ? a.grains : (snowy ? 4 : 2)) + (f.g || 0)), n, at, peak;
      var decay = (a ? a.decay : (snowy ? .045 : .07)) + (f.d || 0);
      for (n = 0; n < grains; n++) {
        at = now + n * (a ? a.gap : (snowy ? .026 : .038));
        peak = (a ? (a.peak - n * .006) : (snowy ? (.055 - n * .007) : .032)) * (1 + (f.p || 0));
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(Math.min(.48, Math.max(.002, peak * peakMul)), at + .004);
        g.gain.exponentialRampToValueAtTime(.0001, at + decay);
      }
      src.start(now);
      src.stop(now + dur);
      src.onended = function () {
        try { src.disconnect(); bp.disconnect(); g.disconnect(); } catch (e) {}
      };
      /* 咖啡馆那一记杯响：一枚极轻的正弦点，跟噪声短音一起进 dest，播完自断。
         自动花样能把杯沿换成另一音高；另有 ac 是各档彩蛋点音，同样极轻、同样自断。 */
      var ping = f.ping || (a && a.ping);
      if (ping || f.ac) {
        var osc = actx.createOscillator(), og = actx.createGain();
        osc.type = 'sine'; osc.frequency.value = ping || f.ac;
        og.gain.setValueAtTime(.0001, now);
        og.gain.linearRampToValueAtTime(Math.min(.06, (ping ? .012 : .008) * peakMul), now + .008);
        og.gain.exponentialRampToValueAtTime(.0001, now + (ping ? .18 : .12));
        osc.connect(og); og.connect(dest);
        osc.start(now); osc.stop(now + (ping ? .2 : .14));
        osc.onended = function () {
          try { osc.disconnect(); og.disconnect(); } catch (e) {}
        };
      }
      return true;
    } catch (e) { return false; }
  }
  function wxStep() {
    if (!wxActive() || !actx || !wxBuild()) return false;
    var t = wxSoundKey();
    var ok = wxShot(t, amb.master, 1);
    if (ok) wxStepShape = t;
    return ok;
  }
  /* 天气主题的触点音（2026-11-28 尾）：点按钮时按当前天气／场景响一记同族短音。
     ⚠ 跟 wxStep 分家：不看天气底噪的开关与该档音量（用户可能关着底噪仍要按钮音），
     只吃 tap 自己的 on/vol 与静音总闸；停档落 'clear'（几乎静的空气），不哑。
     仍只用sound.js 这一枚 AudioContext，播完自断连，不建循环节点、不碰 amb。 */
  function wxTapKey() {
    var t = wxSoundKey();
    return (t && t !== 'none') ? t : 'clear';
  }
  /* 指定档位的「听一下」：跟 wxTap 同一副合成、同一道增益，只把 t 从「当前天气」换成传进来的档。 */
  function wxTapAt(t, gainScale, key) {
    if (XZ.sound.muted()) { wxTapRecord(false, 0, '', key); return false; }
    var c = ctx(); if (!c) { wxTapRecord(false, 0, '', key); return false; }
    var mul = Math.max(0, Math.min(2, Number(gainScale) || 0)) * 8;
    if (mul <= 0) { wxTapRecord(false, 0, '', key); return false; }
    var flair = wxFlairNext(t);   /* 不出声就不往下轮，免得静音时白耗掉一记花样 */
    var ok = wxShot(t, c.destination, mul, flair);
    wxTapRecord(ok, mul, flair.n, key);
    return !!ok;
  }
  function wxTap(gainScale) {
    return wxTapAt(wxTapKey(), gainScale, '');
  }
  /* 给面板／量具／音色表读：某档有哪几记花样，上一记落到哪一记。 */
  XZ.sound.tapFlairs = function (t) {
    return (WX_TAP_FLAIR[t || wxTapKey()] || []).map(function (x) { return x.n || ''; });
  };
  XZ.sound.tapFlair = function () { return wxTapLast.flair || ''; };
  /* 开屏天气的背景音（2026-12-01，用户：「开屏触发天气没有背景声音」）：
     开屏抽到哪档天气，玻璃上飘什么，耳朵里就铺什么——跟着开屏退场才渐隐。
     跟页面天气那套 ambient 底噪分家：这里自己起一组小循环，两段互不成整数比
     的粉红噪声（1.7s／2.613s）走同一副滤波（雪族带通沙沙／风雨按 rainHz／
     风雾低通），接法抄 ambient 的两段互掩循环点，短一档。
     闸门沿用 11-28 那套：吃 wxNoise 开关与该档音量、静音总闸；场景音在播时不叠；
     冷启动没手势不建上下文（actx 没有就只记状态不响，跟 ambient 探针同一条规矩）。
     ⚠ 只认 splashNodes 这一组节点：换档＝旧的渐隐、新的顶上；开屏退场由
     boot.js 调 XZ.sound.splashStop() 渐隐断连——不碰 amb、不写 settings.weather。 */
  var splashLast = { type: '', at: 0, ok: false, vol: 0, on: false };
  var splashNodes = null;
  function splashKill(fade) {
    var n = splashNodes; splashNodes = null;
    if (!n) return;
    var c = actx;
    if (fade && c && n.g) {
      try {
        var now = c.currentTime;
        n.g.gain.cancelScheduledValues(now);
        n.g.gain.setValueAtTime(Math.max(.0001, n.g.gain.value), now);
        n.g.gain.linearRampToValueAtTime(.0001, now + .45);
      } catch (e) {}
    }
    setTimeout(function () {
      try { n.sa.stop(); n.sb.stop(); } catch (e) {}
      try { n.sa.disconnect(); n.sb.disconnect(); n.ga.disconnect(); n.gb.disconnect(); n.f.disconnect(); n.g.disconnect(); } catch (e) {}
    }, fade ? 520 : 0);
  }
  function startSplash(t) {
    var c = ctx();
    var cfg = wxCfg(), vol = wxVolFor(t, cfg);
    if (!cfg.on || vol <= 0 || XZ.sound.muted() || !c) {
      splashLast = { type: t, at: Date.now(), ok: false, vol: vol, on: false };
      return false;
    }
    /* 首次手势刚落、ctx 还在 suspended 时 resume() 是异步的：等它跑起来再起循环，
       别把刚点「看一眼开屏」的那声吞掉；resume 失败就只记状态。 */
    if (c.state !== 'running') {
      try { Promise.resolve(c.resume()).then(function () { startSplash(t); }).catch(function () {}); } catch (e) {}
      splashLast = { type: t, at: Date.now(), ok: false, vol: vol, on: false };
      return false;
    }
    var p = wxEffectivePreset(cfg);
    var snowy = (t === 'snow' || t === 'flake' || t === 'sleet' || t === 'glow');
    var windy = (t === 'wind' || t === 'fog');
    try {
      function makeSrc(seconds) {
        var n = Math.floor(c.sampleRate * seconds);
        var b = c.createBuffer(1, n, c.sampleRate);
        var d = b.getChannelData(0), j, sum = 0;
        var f0 = 0, f1 = 0, f2 = 0, f3 = 0, f4 = 0, f5 = 0, f6 = 0;
        for (j = 0; j < n; j++) {
          var w = Math.random() * 2 - 1;
          f0 = .99886 * f0 + w * .0555179;
          f1 = .99332 * f1 + w * .0750759;
          f2 = .96900 * f2 + w * .1538520;
          f3 = .86650 * f3 + w * .3104856;
          f4 = .55000 * f4 + w * .5329522;
          f5 = -.7616 * f5 - w * .0168980;
          var v = (f0 + f1 + f2 + f3 + f4 + f5 + f6 + w * .5362) * .11;
          f6 = w * .115926;
          var m = v * .35 + w * .65;
          d[j] = m; sum += m * m;
        }
        var scale = .37 / Math.max(.0001, Math.sqrt(sum / n));
        for (j = 0; j < n; j++) d[j] *= scale;
        var seam = Math.floor(c.sampleRate * .05);
        for (j = 0; j < seam; j++) {
          var t2 = j / seam;
          d[n - seam + j] = d[n - seam + j] * (1 - t2) + d[j] * t2;
        }
        var s = c.createBufferSource(); s.buffer = b; s.loop = true;
        return s;
      }
      var sa = makeSrc(1.7), sb = makeSrc(2.613);
      var ga = c.createGain(), gb = c.createGain();
      ga.gain.value = .707; gb.gain.value = .707;
      sa.connect(ga); sb.connect(gb);
      var f = c.createBiquadFilter();
      if (windy) { f.type = 'lowpass'; f.frequency.value = p.windHz; f.Q.value = .5; }
      else if (snowy) { f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = 1.1; }
      else { f.type = 'bandpass'; f.frequency.value = p.rainHz || 1900; f.Q.value = .8; }
      var g = c.createGain(), peak = vol / 100 * .085;
      var now = c.currentTime;
      g.gain.setValueAtTime(.0001, now);
      g.gain.linearRampToValueAtTime(peak, now + .25);
      ga.connect(f); gb.connect(f); f.connect(g); g.connect(c.destination);
      sa.start(now); sb.start(now);
      splashNodes = { sa: sa, sb: sb, ga: ga, gb: gb, f: f, g: g };
      splashLast = { type: t, at: Date.now(), ok: true, vol: vol, on: true };
      return true;
    } catch (e) {
      splashLast = { type: t, at: Date.now(), ok: false, vol: vol, on: false };
      return false;
    }
  }
  function wxSplash(t) {
    /* 新的一发顶旧的：换档先让旧声渐隐；这发没响成（静音/关了/没手势）也别留旧声。 */
    splashKill(true);
    splashLast = { type: String(t || ''), at: Date.now(), ok: false, vol: 0, on: false };
    /* 场景音在播时切天气只换画面，不再叠一层天气声——否则听着海边、窗外忽然下起雨。 */
    if (wxCfg().scene) return false;
    /* 冷启动没手势：别为开屏单独建 AudioContext（iOS 硬上限、探针口径也别破）。
       手势解锁后全局 unlock 建好这枚单例，重放「看一眼开屏」就能铺上背景音。 */
    if (!actx) return false;
    if (!t || t === 'none' || !WX_PRESET[t]) return false;
    return startSplash(t);
  }
  XZ.sound.splash = wxSplash;
  /* 开屏退场（boot.js 的 dismiss）把背景音渐隐断连：不碰页面天气的 ambient。 */
  XZ.sound.splashStop = function () {
    var was = splashLast.on || splashLast.ok;
    splashKill(true);
    if (was) splashLast = { type: splashLast.type, at: Date.now(), ok: false, vol: splashLast.vol, on: false };
  };
  /* 只读探针（量具用，不建 AudioContext）：这一发的档、是否真响、背景音还挂着没有。 */
  XZ.sound.splashProbe = function () {
    var c = actx;
    return {
      ctx: c ? String(c.state || '') : 'none',
      muted: XZ.sound.muted(), on: wxCfg().on,
      vol: wxVolFor(splashLast.type || wxSoundKey(), wxCfg()),
      lastType: splashLast.type, lastAt: splashLast.at,
      played: splashLast.ok, lastVol: splashLast.vol,
      loop: !!splashNodes
    };
  };

  XZ.sound.ambient = {
    on: function () { return wxCfg().on; },
    vol: function (weather) {
      return wxVolFor((weather === undefined || weather === null) ? wxSoundKey() : weather);
    },
    set: function (on) {
      if (!XZ.data) return false;
      XZ.data.settings = XZ.data.settings || {};
      var cfg = wxCfg(); cfg.on = !!on;
      XZ.data.settings.wxNoise = cfg;
      wxPersist();
      return !!on;
    },
    setVol: function (v, weather) {
      if (!XZ.data) return 0;
      XZ.data.settings = XZ.data.settings || {};
      /* 面板滑杆不带第二参，必须落到「正在出声的那一档」——场景模式下是场景键，
         写成天气键的话滑了没反应、paint 又读回场景音量＝音量条自己跳回去。 */
      var cfg = wxCfg(), t = (weather === undefined || weather === null) ? wxSoundKey(cfg) : weather;
      var n = Math.max(0, Math.min(200, Math.round(Number(v) || 0)));
      cfg.vol = n;
      if (t !== 'none') cfg.byWeather[t] = n;
      XZ.data.settings.wxNoise = cfg;
      wxPersist();
      return wxVolFor(t, cfg);
    },
    /* 叠着放：关＝场景顶替天气（出厂）；开＝按 mixBal 在天气与场景之间插值。 */
    setMix: function (on) {
      if (!XZ.data) return false;
      XZ.data.settings = XZ.data.settings || {};
      var cfg = wxCfg(); cfg.mix = !!on;
      XZ.data.settings.wxNoise = cfg;
      wxPersist();
      return cfg.mix;
    },
    setMixBal: function (v) {
      if (!XZ.data) return 50;
      XZ.data.settings = XZ.data.settings || {};
      var cfg = wxCfg();
      cfg.mixBal = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
      XZ.data.settings.wxNoise = cfg;
      wxPersist();
      return cfg.mixBal;
    },
    setNorm: function (on) {
      if (!XZ.data) return false;
      XZ.data.settings = XZ.data.settings || {};
      var cfg = wxCfg(); cfg.norm = !!on;
      XZ.data.settings.wxNoise = cfg;
      if (!cfg.norm) wxNormReset();
      wxPersist();
      return cfg.norm;
    },
    /* 当前档的变体 key / 中文名；none 没有变体，返回空串。 */
    variant: function (weather) {
      var v = wxVariantOf((weather === undefined || weather === null) ? wxSoundKey() : weather);
      return v ? v.k : '';
    },
    variantName: function (weather) {
      var v = wxVariantOf((weather === undefined || weather === null) ? wxSoundKey() : weather);
      return v ? v.n : '';
    },
    /* 面板那枚「换一声」：同档轮换下一种，落盘并就地渐变，不重启源。 */
    nextVariant: function () {
      var t = wxSoundKey(), list = WX_VARIANTS[t];
      if (!list || list.length < 2 || !XZ.data) return '';
      var cfg = wxCfg(), cur = -1, i;
      for (i = 0; i < list.length; i++) if (list[i].k === cfg.byVariant[t]) cur = i;
      var v = list[(cur + 1) % list.length];
      cfg.byVariant[t] = v.k;
      XZ.data.settings = XZ.data.settings || {};
      XZ.data.settings.wxNoise = cfg;
      wxPersist();
      return v.n;
    },
    /* 面板把同档几种铺成一排胶囊，点哪枚直接切哪枚；不连重的随机轮换仍走 nextVariant。 */
    variantsFor: function (weather) {
      return (WX_VARIANTS[(weather === undefined || weather === null) ? wxSoundKey() : weather] || []).map(function (v) {
        return { k: v.k, n: v.n };
      });
    },
    setVariant: function (key, weather) {
      var t = (weather === undefined || weather === null) ? wxSoundKey() : weather, list = WX_VARIANTS[t];
      if (!list || !XZ.data) return '';
      for (var i = 0; i < list.length; i++) {
        if (list[i].k !== key) continue;
        var cfg = wxCfg(); cfg.byVariant[t] = key;
        XZ.data.settings = XZ.data.settings || {};
        XZ.data.settings.wxNoise = cfg;
        wxPersist();
        return list[i].n;
      }
      return '';
    },
    /* 场景环境音：''＝跟着天气走；选了就顶替天气底噪，与天气互斥。
       面板只按 WX_SCENES 摆胶囊，这里再认一次键，老档野值当没选。 */
    scenes: function () {
      return WX_SCENES.map(function (s) { return { k: s.k, n: s.n, s: s.s }; });
    },
    scene: function () { return wxCfg().scene; },
    setScene: function (key) {
      if (!XZ.data) return '';
      var k = (key === '') ? '' : String(key || '');
      if (k && !(WX_PRESET[k] && WX_SCENES.some(function (s) { return s.k === k; }))) return '';
      var cfg = wxCfg(); cfg.scene = k;
      XZ.data.settings = XZ.data.settings || {};
      XZ.data.settings.wxNoise = cfg;
      wxPersist();
      /* 小牌跟着改口（不想借 xz:weather——那会顺手换掉天气变体）。 */
      try { document.dispatchEvent(new CustomEvent('xz:wx-scene')); } catch (e) {}
      return k;
    },
    /* 场景模式下长按小牌＝换下一个场景（含「跟着天气」）；天气模式仍走 nextVariant。 */
    nextScene: function () {
      if (!XZ.data) return '';
      var cfg = wxCfg(), cur = -1, i;
      for (i = 0; i < WX_SCENES.length; i++) if (WX_SCENES[i].k === cfg.scene) cur = i;
      var s = WX_SCENES[(cur + 1) % WX_SCENES.length];
      cfg.scene = s.k;
      XZ.data.settings = XZ.data.settings || {};
      XZ.data.settings.wxNoise = cfg;
      wxPersist();
      try { document.dispatchEvent(new CustomEvent('xz:wx-scene')); } catch (e) {}
      return s.n;
    },
    /* 随便来一套：随机场景＋天气＋该档一种音色；只挑、不自动响，开关与音量不动。
       返回场景名（''＝跟着天气）；天气名由面板自己读 probe().weather 写进回执。 */
    surprise: function () {
      if (!XZ.data || !XZ.season || !XZ.season.setWeather) return '';
      var scenes = WX_SCENES.map(function (s) { return s.k; });
      var sc = scenes[Math.floor(Math.random() * scenes.length)];
      var tiers = Object.keys(WX_PRESET).filter(function (k) {
        return k !== 'none' && scenes.indexOf(k) < 0;
      });
      var w = tiers[Math.floor(Math.random() * tiers.length)];
      var cfg = wxCfg(); cfg.scene = sc;
      XZ.data.settings = XZ.data.settings || {};
      XZ.data.settings.wxNoise = cfg;
      XZ.season.setWeather(w);               /* 触发 xz:weather：换音色＋渐变过去 */
      var eff = wxSoundKey(wxCfg()), list = WX_VARIANTS[eff];
      if (list && list.length > 1) {
        var c2 = wxCfg(), cur = c2.byVariant[eff];
        var cand = list.filter(function (v) { return v.k !== cur; });
        if (cand.length) {
          c2.byVariant[eff] = cand[Math.floor(Math.random() * cand.length)].k;
          XZ.data.settings.wxNoise = c2;
        }
      }
      wxPersist();
      wxSurpriseN++;
      try { document.dispatchEvent(new CustomEvent('xz:wx-scene')); } catch (e) {}
      var nm = '';
      WX_SCENES.forEach(function (s) { if (s.k === sc) nm = s.n; });
      return nm;
    },
    /* 睡眠定时：0＝不定时；选了分钟就把到点时刻一起落盘，刷新/关掉应用也认。 */
    sleep: function () {
      var c = wxCfg();
      return {
        min: c.sleepMin, until: c.sleepUntil,
        leftMs: c.sleepUntil ? Math.max(0, c.sleepUntil - Date.now()) : 0
      };
    },
    setSleep: function (min) {
      if (!XZ.data) return 0;
      /* 0＝不定时；其余夹在 1~720 分钟，胶囊是快选、数字框可以任意填。 */
      var n = Math.max(0, Math.min(720, Math.round(Number(min) || 0)));
      var cfg = wxCfg();
      cfg.sleepMin = n;
      cfg.sleepUntil = n ? Date.now() + n * 60000 : 0;
      XZ.data.settings = XZ.data.settings || {};
      XZ.data.settings.wxNoise = cfg;
      wxPersist();
      return cfg.sleepMin;
    },
    checkSleep: wxSleepCheck,
    step: wxStep,
    apply: wxApply,
    sample: wxSample,
    /* 只读探针（量具用，不建 AudioContext、不解锁音频） */
    probe: function () {
      var cfg = wxCfg(), w = wxWeather(), t = wxSoundKey(cfg), v = wxVariantOf(t, cfg);
      return {
        on: cfg.on, vol: wxVolFor(t, cfg), baseVol: cfg.vol, maxVol: 200, weather: w,
        scene: cfg.scene, soundKey: t,
        sceneName: (function () {
          for (var i = 0; i < WX_SCENES.length; i++) if (WX_SCENES[i].k === cfg.scene) return WX_SCENES[i].n;
          return '';
        })(),
        byWeather: cfg.byWeather, byVariant: cfg.byVariant,
        variant: v ? v.k : '', variantName: v ? v.n : '',
        variants: (WX_VARIANTS[t] || []).map(function (x) { return { k: x.k, n: x.n }; }),
        sleepMin: cfg.sleepMin, sleepUntil: cfg.sleepUntil,
        sleepLeftMs: cfg.sleepUntil ? Math.max(0, cfg.sleepUntil - Date.now()) : 0,
        norm: cfg.norm, normGain: wxNormGain,
        normRms: wxNormRms, normTarget: wxNormTarget,
        active: wxActive(), muted: XZ.sound.muted(),
        duck: wxDuckUntil > Date.now(),
        ctx: actx ? String(actx.state || '') : 'none',
        built: !!amb,
        srcCount: amb ? (amb.srcCount || 1) : 0,
        stepShape: wxStepShape,
        surpriseN: wxSurpriseN,
        drift: amb && amb.drift ? amb.drift.gain.value : 0,
        gainA: amb ? amb.a.gain.value : 0,
        gainB: amb ? amb.b.gain.value : 0,
        master: amb ? amb.master.gain.value : 0,
        preset: t,
        /* 目标音色（底 preset + 当前变体偏移），量具读它判档位，不必等 0.35s 渐变走完。 */
        target: wxEffectivePreset(cfg),
        mix: cfg.mix, mixBal: cfg.mixBal,
        filters: {
          rainHz: amb ? amb.filters.rain.frequency.value : 0,
          windHz: amb ? amb.filters.wind.frequency.value : 0
        },
        branches: {
          rain: amb ? amb.a.gain.value : 0,
          wind: amb ? amb.b.gain.value : 0,
          rumble: amb ? amb.rumble.gain.value : 0,
          grit: amb ? amb.grit.gain.value : 0,
          shimmer: amb ? amb.shimmer.gain.value : 0,
          gust: amb ? amb.gust.gain.value : 0
        }
      };
    }
  };
  /* 切到新的一档，从这档几种音色里换一种（不连重），再渐变过去。 */
  document.addEventListener('xz:weather', function () {
    try { wxPickVariant(wxWeather()); } catch (e) {}
    try { wxApply(); } catch (e) {}
  });
  document.addEventListener('xz:mute', function () { try { wxApply(); } catch (e) {} });
  setInterval(function () { try { wxNormTick(); } catch (e) {} }, 600);
  /* 睡眠定时每 10 秒查一次到点；没设定时时 wxSleepCheck 立刻返回，不写盘不广播。 */
  setInterval(function () { try { wxSleepCheck(); } catch (e) {} }, 10000);

  function seqLen(preset) {
    var q = SEQ[preset] || SEQ.ding;
    return q.reduce(function (m, x) { return Math.max(m, x[1] + x[2]); }, 0);
  }
  function playSeq(preset, gainScale) {
    var c = ctx(); if (!c) return false;
    var q = SEQ[preset] || SEQ.ding;
    var t0 = c.currentTime;
    try {
      q.forEach(function (n) {
        var t = t0 + n[1];
        var osc = c.createOscillator(), g = c.createGain();
        osc.type = n[3];
        osc.frequency.setValueAtTime(n[0], t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, n[4] * (gainScale || 1)), t + .015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + n[2]);
        osc.connect(g); g.connect(c.destination);
        osc.start(t); osc.stop(t + n[2] + .02);
      });
      return true;
    } catch (e) { return false; }
  }

  /* 触点音整体音量（v156 · 2026-11-28 用户报「按钮音效声音太小了」）。
     真因是这一族全是 30~70ms 的短滑音：峰值本来就只有 0.3~0.4，再乘默认
     vol 70%，实际听到 0.2 出头，手机外放几乎像没响。这里统一抬一档，
     vol 那根滑杆的 0~100 语义不动（0 仍是静音、100 仍是最响）。
     ⚠ 只抬触点音：消息音 / 铃声（playSeq・ringStart）一个数都没动。
     ⚠ 每枚音符的峰值在 playTap 里再收一道 0.85，木叩那记三音同起也不会糊。 */
  var TAP_BOOST = 1.8;
  function tapBoosted(g) {
    g = Number(g);
    return (isFinite(g) ? Math.max(0, g) : 1) * TAP_BOOST;
  }

  /* v140 触点音专用播放：TAP_SEQ 之前定义了却从没被 playSeq 用到，
     所有 tap 预设实际都落回 SEQ.ding（一条 220ms 的消息叮）。
     ⚠ 第二项是滑到的频率，短起音 .008s，跟手感；只走 transform 之外的音频，不动别的档。 */
  function playTap(preset, gainScale) {
    /* 「随天气」不是 TAP_SEQ 里的一条滑音：按当前天气／场景现场合成短音，
       音量仍走按钮音那一格（含整行/开关的 gain 缩放）。
       2026-11-28：这一档现在能单独关——`wxOn:false` 或天气总闸关着时回落到
       「弹一下」，按钮照常有声，只是不再响天气音（不是把整个按钮音关掉）。 */
    if (preset === 'wx') {
      var tc = XZ.sound.cfg('tap');
      if (tc.wxOn === false || !wxCfg().on) {
        wxTapRecord(false, 0);
        return playTap('boing', gainScale);
      }
      return wxTap(tapBoosted(gainScale));
    }
    var c = ctx(); if (!c) return false;
    var q = TAP_SEQ[preset] || TAP_SEQ.boing;
    var t0 = c.currentTime;
    var scale = tapBoosted(gainScale == null ? 1 : gainScale);
    try {
      q.forEach(function (n) {
        var t = t0 + n[2];
        var osc = c.createOscillator(), g = c.createGain();
        osc.type = n[4];
        osc.frequency.setValueAtTime(n[0], t);
        if (n[1]) osc.frequency.exponentialRampToValueAtTime(Math.max(1, n[1]), t + n[3]);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.min(.85, Math.max(0.0002, n[5] * scale)), t + .008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + n[3]);
        osc.connect(g); g.connect(c.destination);
        osc.start(t); osc.stop(t + n[3] + .02);
      });
      return true;
    } catch (e) { return false; }
  }

  /* ---------- 自定义音频：字节进 IndexedDB，内存留一份可播的 URL ----------
     upload 走 FileReader 读成 dataURL：既能直接给 <audio> 播，也不依赖 objectURL 的生命周期。 */
  var customUrl = {};   /* key -> dataURL */
  /* 自定义音效的活证据只在 settings.sounds.*.custom，data 树里没有 idb: 引用。
     写入侧在这里登记豁免前缀，「查看存储」清理只认 XZ.idbPinned 那张表。 */
  if (XZ.idbPin) XZ.idbPin('sound:');
  function idbKey(key) { return 'sound:' + key; }
  function bootCustom() {
    if (!XZ.idbGet) return;
    KEYS.forEach(function (k) {
      var cfg = XZ.sound.cfg(k);
      if (!cfg.custom) return;
      Promise.resolve(XZ.idbGet(idbKey(k))).then(function (v) {
        if (typeof v === 'string' && v.indexOf('data:audio') === 0) customUrl[k] = v;
        else XZ.sound.setCfg(k, { custom: '', use: 'preset' });   /* 配置说有、字节读不到：别留假话 */
      }).catch(function () { XZ.sound.setCfg(k, { custom: '', use: 'preset' }); });
    });
  }
  /* bootCustom 必须在 XZ.load() 之后跑（加载前 data 还空、读不到上传的档位）。
     包在 XZ.load 上而不是在 IIFE 末尾直调：任何加载路径（开屏 / 导入数据）都覆盖到。 */
  if (typeof XZ.load === 'function') {
    var _load = XZ.load;
    XZ.load = function () {
      var d = _load.apply(this, arguments);
      try { bootCustom(); } catch (e) {}
      /* 存档里的天气与背景音开关在开机第一帧就对齐；没有手势时 wxApply 只记状态。
         睡眠定时先查：应用关着时到点了，回来不能又自己响。 */
      try { wxSleepCheck(); } catch (e) {}
      try { wxApply(); } catch (e) {}
      return d;
    };
  }
  XZ.sound.upload = function (key, file) {
    if (KEYS.indexOf(key) < 0 || !file) return Promise.resolve(false);
    if (file.size > 512 * 1024) return Promise.resolve(false);
    return new Promise(function (resolve) {
      var r = new FileReader();
      r.onload = function () {
        var url = String(r.result || '');
        if (!XZ.idbSet) { resolve(false); return; }
        Promise.resolve(XZ.idbSet(idbKey(key), url)).then(function () {
          customUrl[key] = url;
          XZ.sound.setCfg(key, { custom: file.name || '上传的音频', use: 'custom' });
          resolve(true);
        }).catch(function () { resolve(false); });
      };
      r.onerror = function () { resolve(false); };
      r.readAsDataURL(file);
    });
  };
  XZ.sound.clearCustom = function (key) {
    delete customUrl[key];
    XZ.sound.setCfg(key, { custom: '', use: 'preset' });
    /* 没有 idbDelete：写空串把那格覆盖掉，读取时按「没有」处理 */
    if (XZ.idbSet) { try { Promise.resolve(XZ.idbSet(idbKey(key), '')).catch(function () {}); } catch (e) {} }
  };
  XZ.sound.hasCustomBytes = function (key) { return !!customUrl[key]; };

  /* ---------- 单次播放 ----------
     custom 优先，读不到就回内置；on 关着不响。ring 用 startRing 而非这个。 */
  var lastPlay = { key: '', at: 0 };
  /* 音量 0 是面板明说的「静音」，不能让 `|| 70` 把它读回 70。 */
  function tapVol(cfg) {
    var v = Number(cfg && cfg.vol);
    return isFinite(v) ? Math.max(0, Math.min(100, v)) / 100 : .7;
  }
  function tapIsWx() {
    var c = XZ.sound.cfg('tap');
    return !!(c && c.preset === 'wx');
  }
  XZ.sound.play = function (key) {
    if (XZ.sound.muted()) {
      if (key === 'tap' && tapIsWx()) wxTapRecord(false, 0);
      return false;
    }
    var cfg = XZ.sound.cfg(key);
    if (!cfg || !cfg.on) {
      if (key === 'tap' && tapIsWx()) wxTapRecord(false, 0);
      return false;
    }
    var url = customUrl[key];
    var useCustom = cfg.use === 'custom' && cfg.custom && url;
    if (useCustom) {
      try {
        var a = new Audio(url);
        /* 自己传的音频也吃同一档音量：<audio>.volume 上限是 1，抬到顶为止
           （内置那几条能靠 TAP_BOOST 抬过 1，这里只能封顶）。 */
        a.volume = key === 'tap' ? Math.min(1, tapBoosted(tapVol(cfg))) : 1;
        var p = a.play();
        if (p && p.catch) p.catch(function () {
          if (key === 'tap') playTap(cfg.preset, tapVol(cfg)); else playSeq(cfg.preset);
        });
        lastPlay = { key: key, at: Date.now() };
        if (key !== 'tap') { try { wxDuck(900); } catch (e) {} }
        return true;
      } catch (e) { /* 落到内置 */ }
    }
    var ok = key === 'tap' ? playTap(cfg.preset, tapVol(cfg)) : playSeq(cfg.preset, 1);
    if (ok) {
      lastPlay = { key: key, at: Date.now() };
      if (key !== 'tap') { try { wxDuck(900); } catch (e) {} }
    }
    return ok;
  };

  /* v141 语义触点音：指定一档 preset，但总闸／tap.on／音量仍从用户设置取。
     preset 留空＝用设置里选的那档，只改 gain。 */
  XZ.sound.tapVariant = function (preset, gain) {
    if (XZ.sound.muted()) { if (tapIsWx()) wxTapRecord(false, 0); return false; }
    var cfg = XZ.sound.cfg('tap');
    if (!cfg || !cfg.on) { if (tapIsWx()) wxTapRecord(false, 0); return false; }
    /* 选了「随天气」＝主题盖过语义预设：发送／开关／整行仍留各自的音量缩放，
       但不再冒出一记跟天气无关的滑音。 */
    var use = cfg.preset === 'wx' ? 'wx' : (preset || cfg.preset);
    return playTap(use, (tapVol(cfg)) * (gain == null ? 1 : gain));
  };
  /* 只读：现在「随天气」会按哪一档响（场景优先；停档落晴天）。面板与量具共用。 */
  XZ.sound.tapWeatherKey = wxTapKey;

  /* ---------- 天气层的互动音（2026-11-28） ----------
     点雪花／雨滴／月亮／晴天那一记反馈。跟按钮音是**同一次轻响**，但音色固定走
     「随天气」那一套——**不看用户给按钮音选了哪档**（选了木叩，踩雪声也不该变木叩）。
     闸门仍是一条都不少：静音总闸、按钮音的开关与音量（它是「一记轻响」，不是底噪），
     以及天气音总闸——`wxOn:false` 或背景音关着时回落成「弹一下」，不让这一下哑掉
     （与 playTap('wx') 的处理同一口径：关天气音＝按钮改回弹一下，不是把按钮音关掉）。 */
  XZ.sound.weatherTap = function (gain, type) {
    if (XZ.sound.muted()) { wxTapRecord(false, 0, '', type); return false; }
    var cfg = XZ.sound.cfg('tap');
    if (!cfg || !cfg.on) { wxTapRecord(false, 0, '', type); return false; }
    var g = tapVol(cfg) * (gain == null ? 1 : gain);
    if (!(g > 0)) { wxTapRecord(false, 0, '', type); return false; }
    /* 第二参＝天气面板「听一下这一档」指定的档位（不传＝放当前天气）。
       闸门与按钮音完全一致：wxOn 关掉或天气总闸关着都回落「弹一下」，不哑。 */
    var t = (type && WX_PRESET[type]) ? type : '';
    if (cfg.wxOn === false || !wxCfg().on) return playTap('boing', g);
    if (t) return wxTapAt(t, tapBoosted(g), t);
    return playTap('wx', g);
  };

  /* 雷雨那一下的远低鸣（点雨中落点偶尔打闪时叠在后面的那半声）：
     60→38Hz 的短正弦，峰值极轻，听感是「胸腔里闷一下」而不是一声炸雷。
     与天气短音同一道闸：静音总闸、按钮音开关、天气音总闸（wxOn 关掉＝不要天气音，直接不响）。 */
  XZ.sound.rumble = function (gain) {
    if (XZ.sound.muted()) return false;
    var cfg = XZ.sound.cfg('tap');
    if (!cfg || !cfg.on) return false;
    if (cfg.wxOn === false || !wxCfg().on) return false;
    var c = ctx(); if (!c) return false;
    var k = Math.max(.05, Math.min(1, Number(gain) || .55));
    try {
      var now = c.currentTime;
      var osc = c.createOscillator(), g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(62, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + .44);
      g.gain.setValueAtTime(.0001, now);
      g.gain.exponentialRampToValueAtTime(.09 * k, now + .06);
      g.gain.exponentialRampToValueAtTime(.0001, now + .52);
      osc.connect(g); g.connect(c.destination);
      osc.start(now); osc.stop(now + .54);
      osc.onended = function () { try { osc.disconnect(); g.disconnect(); } catch (e) {} };
      return true;
    } catch (e) { return false; }
  };

  /* ---------- 来电铃声：循环到接通/挂断 ---------- */
  var ringTimer = null, ringAudio = null;
  XZ.sound.ringStop = function () {
    if (ringTimer) { clearTimeout(ringTimer); ringTimer = null; }
    if (ringAudio) { try { ringAudio.pause(); } catch (e) {} ringAudio = null; }
  };
  XZ.sound.ringStart = function (video) {
    XZ.sound.ringStop();
    if (XZ.sound.muted()) return false;
    var key = video ? 'callRingVideo' : 'callRing';
    var cfg = XZ.sound.cfg(key);
    if (!cfg.on) return false;
    var url = customUrl[key];
    var useCustom = cfg.use === 'custom' && cfg.custom && url;
    if (useCustom) {
      try {
        var a = new Audio(url);
        a.loop = true; a.volume = 1;
        var p = a.play();
        if (p && p.catch) p.catch(function () {});
        ringAudio = a;
        try { wxDuck(1600); } catch (e) {}
        return true;
      } catch (e) { /* 落到内置 */ }
    }
    var gap = Math.max(1200, Math.round(seqLen(cfg.preset) * 1000) + 500);
    var cycle = function () {
      playSeq(cfg.preset);
      ringTimer = setTimeout(cycle, gap);
    };
    cycle();
    try { wxDuck(1600); } catch (e) {}
    return true;
  };

  /* ---------- 消息音触发（core.js XZ.push 调） ---------- */
  XZ.sound.onPush = function (from) {
    if (from === 'ta') XZ.sound.play('partnerMsg');
    else if (from === 'me') XZ.sound.play('myMsg');
    /* system 不响 */
  };

  /* ---------- 按钮触点音：全局委托 ----------
     只「读」事件，不 preventDefault / stopPropagation —— 全站长按与手势都挂在这些事件上。
     小按钮：按下 70ms 没滑走就响（跟手）；大块可点行：等 pointerup 判位移/按住时长。 */
  var TAP_SEL = 'button, a[href], [role="button"], summary, label, select,' +
    ' input[type="checkbox"], input[type="radio"], .drawer-item, .c-row,' +
    /* 整枚名牌（名字＋天气）可点以后也得有那一下：点它＝让 TA 接着说，
       跟别的按钮是同一记轻响。开关关着时 .cs-on 被摘掉，这里自然也就不命中。 */
    ' .cx-namecard.cs-on';
  var TAP_SKIP = '[data-tap-silent], input[type="text"], input[type="number"], input[type="search"],' +
    ' textarea, [contenteditable], .ce-box, canvas';
  var TAP_BIG = '.drawer-item, .c-row';
  var MOVE_PX = 10, QUICK_MS = 70, HOLD_MS = 700, GAP_MS = 45;
  var tapLast = 0, down = { id: -1, x: 0, y: 0, t: 0, el: null, ok: false, big: false, fired: false, timer: 0 };

  function tapTarget(el) {
    if (!el || typeof el.closest !== 'function') return null;
    var t = el.closest(TAP_SEL);
    if (!t || t.closest(TAP_SKIP)) return null;
    return t;
  }
  function clearTimer() { if (down.timer) { clearTimeout(down.timer); down.timer = 0; } }
  function resetDown() { clearTimer(); down.ok = false; down.big = false; down.fired = false; down.id = -1; down.el = null; }
  function isToggle(t) { return !!(t && t.matches && t.matches('[aria-pressed]')); }
  function isSend(t) { return !!(t && t.matches && t.matches('#cxSend, .send')); }
  function tapPlay(el, big, toggle) {
    var now = Date.now();
    if (now - tapLast < GAP_MS) return false;
    tapLast = now;
    if (XZ.sound.tapVariant) {
      /* 发送键走专属那声；它 preventDefault 掉合成 click，但触点音仍由 pointerup 这一层给。 */
      if (isSend(el)) return XZ.sound.tapVariant('send');
      /* aria-pressed 在 click 之前读：此刻为 true＝这一下要关掉，走降调。 */
      if (toggle) return XZ.sound.tapVariant(el.getAttribute('aria-pressed') === 'true' ? 'toggleOff' : 'toggleOn');
      if (big) return XZ.sound.tapVariant(null, .65);   /* 整行宽的条目压低一档，不抢注意力 */
    }
    return XZ.sound.play('tap');
  }
  if (window.PointerEvent) {
    document.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) { resetDown(); return; }
      var t = tapTarget(e.target);
      down.id = e.pointerId; down.x = e.clientX; down.y = e.clientY;
      down.t = Date.now(); down.el = t; down.ok = !!t; down.fired = false;
      down.big = !!(t && typeof t.matches === 'function' && t.matches(TAP_BIG));
      clearTimer();
      if (t && !down.big) {
        down.timer = setTimeout(function () {
          down.timer = 0;
          if (!down.ok || down.fired) return;
          down.fired = true;
          tapPlay(t, down.big, isToggle(t));
        }, QUICK_MS);
      }
    }, true);
    document.addEventListener('pointermove', function (e) {
      if (!down.ok || e.pointerId !== down.id) return;
      if (Math.abs(e.clientX - down.x) > MOVE_PX || Math.abs(e.clientY - down.y) > MOVE_PX) {
        clearTimer(); down.ok = false;
      }
    }, true);
    document.addEventListener('pointerup', function (e) {
      if (e.pointerId !== down.id) { resetDown(); return; }
      var ok = down.ok, fired = down.fired, el = down.el, big = down.big, toggle = isToggle(el);
      var moved = Math.abs(e.clientX - down.x) > MOVE_PX || Math.abs(e.clientY - down.y) > MOVE_PX;
      var held = (Date.now() - down.t) > HOLD_MS;
      resetDown();
      if (fired || !ok || moved || held) return;
      /* v139 手感：这一下才算真「点」，跟触点音同一判据，滑动／长按／输入框都不弹。 */
      if (XZ.qPop) XZ.qPop(el, big, toggle || isSend(el));
      tapPlay(el, big, toggle);
    }, true);
    document.addEventListener('pointercancel', resetDown, true);
  } else {
    document.addEventListener('click', function (e) {
      var t = tapTarget(e.target);
      if (!t) return;
      if (XZ.qPop) XZ.qPop(t, false, isToggle(t) || isSend(t));
      tapPlay(t, false, isToggle(t));
    }, true);
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
    var t = tapTarget(e.target);
    if (!t) return;
    if (XZ.qPop) XZ.qPop(t, false, isToggle(t) || isSend(t));
    tapPlay(t, false, isToggle(t));
  }, true);

  /* ---------- 只读探针（量具用，不造 AudioContext） ---------- */
  XZ.sound.probe = function () {
    var s = sounds();
    return {
      on: KEYS.map(function (k) { return k + ':' + (s[k].on ? '1' : '0'); }).join(','),
      cfg: JSON.parse(JSON.stringify(s || {})),
      muted: XZ.sound.muted(),
      customReady: KEYS.filter(function (k) { return !!customUrl[k]; }),
      ctx: actx ? String(actx.state || '') : 'none',
      last: lastPlay.key, ringOn: !!(ringTimer || ringAudio),
      /* 随天气触点音：现在跟随的档与最近一发是否真响，量具不必去钩 AudioContext。 */
      wxTapKey: wxTapKey(), wxTap: JSON.parse(JSON.stringify(wxTapLast)),
      wxTapFlair: wxFlairName(wxTapKey())
    };
  };

})();
