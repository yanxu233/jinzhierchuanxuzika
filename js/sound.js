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
    tap: { on: true, preset: 'boing', vol: 70, wxOn: true, custom: '', use: 'preset' },
    cardSearch: { on: true, preset: 'paper', vol: 70, custom: '', use: 'preset' },
    /* 互动音效各自一本账（2026-12-11，用户：「按钮声音和天气互动声音，还有其他声音
       控制的地方没有分开，关一个就全部关了」；2027-01-02 补全：用户：「没有单独
       关闭某些音效的功能」）。
       改前这几类都是搭在 tap.on 上（或只看静音总闸）：关掉「点按按钮」，踩雪、擦玻璃、
       揉一揉、TA 那一脚会一起哑；纸飞机、吹泡泡、飞吻、揉精神体、一起解压还借了
       tap/cardSearch/wxTouch 的开关。现在每类一枚开关，互不连坐：
         · paper 纸飞机声（TA 折纸飞机飞过来、折纸、飞出、接住）
         · bubble 吹泡泡声（呼气与戳破）
         · kiss 飞吻声（那一声「啵」）
         · spirit 揉精神体（精神体页揉它时的木叩）
         · calm 一起解压（擦玻璃、一起小游戏里的玻璃／木叩／气泡声）
         · wxTouch 天气互动音（点雪花/踩雪、TA 跟着踩一下、天气小牌那一记）
           —— 另有自己的音量，70＝与改前按钮音同响度；
         · rua 揉一揉；· knock 敲门。
       无音量格的几类增益沿用各自原来的常数（70% 基准，不跟按钮音滑杆走）。
       ⚠ 静音总闸 muted 仍管全部——那是「这台设备现在一律别响」，不是分类开关。 */
    paper: { on: true },
    bubble: { on: true },
    kiss: { on: true },
    spirit: { on: true },
    calm: { on: true },
    wxTouch: { on: true, vol: 70 },
    rua: { on: true },
    knock: { on: true }
  };
  var KEYS = ['partnerMsg', 'myMsg', 'callRing', 'callRingVideo', 'tap', 'cardSearch',
    'paper', 'bubble', 'kiss', 'spirit', 'calm', 'wxTouch', 'rua', 'knock'];
  /* 没有音色表/上传档的纯互动开关（面板只给一枚开关＋试听，不画音色胶囊）。 */
  var PLAIN_INTER = ['paper', 'bubble', 'kiss', 'spirit', 'calm', 'wxTouch', 'rua', 'knock'];

  /* 触点音音量的上限（2026-12-01 用户：「页面点击按钮的声音太小了，无法设置音量大小」）。
     语义仍是 0＝静音、100＝标准，只是把「再往上」那一段让出来：150＝最响。
     v156 那根 0~100 的滑杆在手机上拉到顶仍嫌轻——短滑音本来就难听清，
     而 100 正好被原来的峰值闸卡住，再拖也没余量。现在 100 之后还能多推 50%，
     峰值交给 playTap 的软限幅（tapDest 的 tanh 曲线）兜，不炸不糊。
     ⚠ 老档里的 vol 仍是 0~100，读进来不变；只有新拉过的才会超过 100。 */
  var TAP_VOL_MAX = 150;
  XZ.sound = XZ.sound || {};
  XZ.sound.TAP_VOL_MAX = TAP_VOL_MAX;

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
  var CARD_TONES = [{ k: 'paper', n: '纸张' }];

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
    glass: [[2637, 0, 0, .100, 'sine', .18], [3520, 0, .004, .060, 'sine', .08]],
    /* 飞吻（2026-12-24，js/sparks.js）：一声轻轻的「啵」——先一句软起的圆音，
       再跟一点短亮尾音；只给 XZ.sound.kiss() 用，不进 TAP_TONES（不是按钮音预设）。 */
    kiss: [[720, 1080, 0, .055, 'sine', .40], [1380, 860, .042, .045, 'triangle', .16]],
    /* 敲门（2026-12-05）：两记木叩，低音是拳头碰门板、高音是木头那一下脆响。
       只给 XZ.sound.knock() 用，不进 TAP_TONES——它不是可选的按钮音，
       别出现在「触点音」那张音色表里。 */
    knock: [[190, 120, 0, .075, 'sine', .40], [560, 300, 0, .045, 'triangle', .30],
            [190, 120, .30, .075, 'sine', .34], [560, 300, .30, .045, 'triangle', .24]]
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
      if (def.vol !== undefined) o.vol = def.vol;
      if (k === 'tap') o.wxOn = def.wxOn;
      if (cur && typeof cur === 'object') {
        o.on = cur.on === true;
        var tones = k === 'tap' ? TAP_TONES : (k === 'cardSearch' ? CARD_TONES : (k === 'callRing' || k === 'callRingVideo' ? RING_TONES
          : (PLAIN_INTER.indexOf(k) >= 0 ? [] : MSG_TONES)));
        o.preset = tones.some(function (t) { return t.k === cur.preset; }) ? cur.preset : def.preset;
        o.custom = typeof cur.custom === 'string' ? cur.custom.slice(0, 80) : '';
        o.use = cur.use === 'custom' ? 'custom' : 'preset';
        if (k === 'tap' || k === 'cardSearch' || k === 'wxTouch') {
          var v = Number(cur.vol);
          o.vol = isFinite(v) ? Math.max(0, Math.min(TAP_VOL_MAX, Math.round(v))) : def.vol;
        }
        if (k === 'tap') {
          /* 老档缺 wxOn＝出厂开（选了 wx 照旧响），显式关掉才关。 */
          o.wxOn = cur.wxOn !== false;
        }
      }
      /* 老档第一次读到 wxTouch（2026-12-11 拆账之前没有这一格）：
         天气互动音当时借的是按钮音的音量，所以把 tap.vol 原样接过来（0~150），
         自己调过触点音量的人不会在升级后忽然变轻/变哑。tap 这一格在 KEYS 里排在
         wxTouch 前面，读到这里时 s.tap 已经是规整过的那份。新档没有 s.tap＝出厂 70。 */
      if (k === 'wxTouch' && !(cur && typeof cur === 'object') && s.tap) {
        var tv = Number(s.tap.vol);
        if (isFinite(tv)) o.vol = Math.max(0, Math.min(TAP_VOL_MAX, Math.round(tv)));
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

  /* ---------- 静音模式：总闸 + 六类范围（2026-11-20；2027-01-02 分范围） ----------
     各档自己的 on 是「这一档要不要响」，muted 是「这台设备现在一律别响」——
     两件事，互不改写：关掉静音后原来开着的那几档照旧响。
     2027-01-02 用户：「侧边栏的静音模式可选择静音范围」——在总闸之外再分六类：
       msg 消息与震动 / ring 通话铃声 / tap 按钮音效 / inter 互动音效 /
       amb 天气与背景音 / voice 语音与朗读。
     存 data.settings.muted + data.settings.muteScopes（随 settings 整格进存档），
     切换广播 xz:mute，音乐引擎与聊天语音都挂这一支事件，不用各自去猜开关。
     ⚠ muted(scope) 不传参只认总闸（老调用与量具口径不变）；传 scope 才加认该类。
       总闸 muted=true 一律全静音，优先于六类范围。 */
  var MUTE_SCOPES = ['msg', 'ring', 'tap', 'inter', 'amb', 'voice'];
  var MUTE_SCOPE_LABEL = {
    msg: '消息音效与震动', ring: '通话铃声', tap: '按钮音效',
    inter: '互动音效', amb: '天气与背景音', voice: '语音与朗读'
  };
  function muteScopeRead() {
    var m = XZ.data && XZ.data.settings && XZ.data.settings.muteScopes;
    var out = {};
    MUTE_SCOPES.forEach(function (k) { out[k] = !!(m && typeof m === 'object' && m[k] === true); });
    return out;
  }
  function muteScopeWrite(obj) {
    if (!XZ.data) return null;
    XZ.data.settings = XZ.data.settings || {};
    XZ.data.settings.muteScopes = obj;
    try { XZ.save(); } catch (e) {}
    return obj;
  }
  XZ.sound.muted = function (scope) {
    var s = XZ.data && XZ.data.settings;
    if (!s) return false;
    if (s.muted === true) return true;
    if (!scope) return false;
    var m = s.muteScopes;
    if (!m || typeof m !== 'object') return false;
    if (typeof scope === 'string') return m[scope] === true;
    if (Object.prototype.toString.call(scope) === '[object Array]') {
      return scope.some(function (k) { return m[k] === true; });
    }
    return false;
  };
  XZ.sound.muteScopes = function () { return muteScopeRead(); };
  XZ.sound.muteScopeKeys = MUTE_SCOPES.slice();
  XZ.sound.muteScopeLabel = function (k) { return MUTE_SCOPE_LABEL[k] || k; };
  XZ.sound.muteScopeList = function () {
    var m = muteScopeRead(), out = [];
    MUTE_SCOPES.forEach(function (k) { if (m[k]) out.push(k); });
    return out;
  };
  XZ.sound.anyMuted = function () {
    return XZ.sound.muted() || XZ.sound.muteScopeList().length > 0;
  };
  XZ.sound.mutedLabels = function () {
    if (XZ.sound.muted()) return ['全部静音'];
    return XZ.sound.muteScopeList().map(function (k) { return MUTE_SCOPE_LABEL[k]; });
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
  XZ.sound.setMuteScope = function (scope, on) {
    if (MUTE_SCOPES.indexOf(scope) < 0 || !XZ.data) return false;
    var m = muteScopeRead();
    m[scope] = !!on;
    muteScopeWrite(m);
    if (m.ring) XZ.sound.ringStop();
    muteEvent();
    return m[scope];
  };
  XZ.sound.setAllMuteScopes = function (on) {
    if (!XZ.data) return null;
    var m = {};
    MUTE_SCOPES.forEach(function (k) { m[k] = !!on; });
    muteScopeWrite(m);
    if (m.ring) XZ.sound.ringStop();
    muteEvent();
    return m;
  };
  XZ.sound.clearMuteScopes = function () { return XZ.sound.setAllMuteScopes(false); };
  /* 给「不走 XZ.sound.play」的直接 Audio（聊天语音、字卡语音、通话声音）用：
     初挂时按当前静音态设 muted，之后随 xz:mute 跟着变，不会放了一半才响。
     2027-01-02：认「语音与朗读」范围（guardAudio 管到的都是语音/朗读类）。 */
  XZ.sound.guardAudio = function (a) {
    if (!a) return function () {};
    var sync = function () { try { a.muted = XZ.sound.muted('voice'); } catch (e) {} };
    sync();
    document.addEventListener('xz:mute', sync);
    return function () { document.removeEventListener('xz:mute', sync); };
  };

  /* ---------- 触点音总线：软限幅 ----------
     2026-12-01：音量上限放到 150% 之后，峰值会推过 1.0（两拍短滑音还会在
     重叠的十几毫秒里相加）。直接怼 destination 就是硬削波，听感是「炸」。
     这里给触点音单开一条总线：gain(1) → WaveShaper(tanh) → destination。
     tanh 曲线在中等电平上抬约 3dB（0.5 → 0.70），到 1.0 就压平——
     既让「太小声」这一档真的听得见，又不给硬削波的刺。
     ⚠ 只有触点音走这条：消息音 / 铃声 / 天气底噪仍直接进 destination，
       它们本来就轻且不叠加，别顺手挪过来（铃声一压平就变闷）。
     ⚠ oversample 2x 是为了压住饱和带来的高频镜像；曲线 1024 点，够平。 */
  var tapBus = null;
  function tapDest() {
    var c = ctx();
    if (!c) return null;
    if (tapBus) return tapBus;
    try {
      var g = c.createGain();
      g.gain.value = 1;
      var sh = c.createWaveShaper();
      var n = 1024, curve = new Float32Array(n), k = 1.5, nk = Math.tanh(k);
      for (var i = 0; i < n; i++) {
        var x = (i / (n - 1)) * 2 - 1;
        curve[i] = Math.tanh(k * x) / nk;
      }
      sh.curve = curve;
      sh.oversample = '2x';
      g.connect(sh); sh.connect(c.destination);
      tapBus = g;
      return tapBus;
    } catch (e) { return null; }
  }

  XZ.sound.tones = function (key) {
    if (key === 'tap') return TAP_TONES.slice();
    if (key === 'cardSearch') return CARD_TONES.slice();
    if (key === 'callRing' || key === 'callRingVideo') return RING_TONES.slice();
    if (PLAIN_INTER.indexOf(key) >= 0) return [];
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
  /* ---------- 切后台：网页这一层一声都不再排（2026-12-02） ----------
     用户（iPhone 17 Pro Max · iOS 26.6.1 · 加到主屏）：「把网页浏览器切换到后台会炸音」。
     病根：iOS 切后台会把 AudioContext 冻住（currentTime 停走），而回复链还在跑
     （keepalive 就是为这个）——TA 在后台来的每一句照旧走 playSeq，把振荡器全排进
     同一个冻结的时刻；回前台 resume 那一拍，几十记「叮」同时发声＝炸音。
     三条一起收：
       ① 页面在后台时不再排任何声音（bgQuiet 闸）——后台的提示音交给系统通知，
          不该由网页补一遍；
       ② 切走那一拍先把天气底噪按 30ms 渐隐，再主动 suspend()：让系统来打断
          WebAudio 常留一下爆音，自己挂起没有那个瞬间；
       ③ 回前台 resume 一次，并 wxApply() 把底噪增益按存档重新推上去。
     ⚠ 正在响铃（通话）时不挂起——那一通要听得见。
     ⚠ 保活那枚 AudioContext 在 keepalive.js 里，是另一枚，不受这里影响。 */
  function bgQuiet() { return typeof document !== 'undefined' && !!document.hidden; }
  var bgHold = 0;
  function bgHidden() {
    if (bgHold) { clearTimeout(bgHold); bgHold = 0; }
    if (!actx) return;
    if (ringTimer || ringAudio) return;
    try {
      if (amb && amb.master) {
        var now = actx.currentTime;
        amb.master.gain.cancelScheduledValues(now);
        amb.master.gain.setTargetAtTime(.0001, now, .03);
      }
    } catch (e) {}
    /* 柴火的偶发一粒也不排进冻住的时钟：切走就把定时器收掉，回来 wxApply 重排。 */
    try { wxEmberSchedule(); } catch (e) {}
    bgHold = setTimeout(function () {
      bgHold = 0;
      if (!document.hidden || !actx || ringTimer || ringAudio) return;
      try { if (actx.state === 'running') actx.suspend(); } catch (e) {}
    }, 180);
  }
  function bgShown() {
    if (bgHold) { clearTimeout(bgHold); bgHold = 0; }
    if (!actx) return;
    try {
      if (actx.state !== 'running' && actx.state !== 'closed') {
        var p = actx.resume();
        if (p && p.catch) p.catch(function () {});
      }
    } catch (e) {}
    try { wxApply(); } catch (e) {}
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) bgHidden(); else bgShown();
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
    fire:      { rain: .04,   wind: .05,  rumble: .018,  grit: .012, shimmer: .002, gust: 16, rainHz: 800,  windHz: 320 },
    /* 白噪音（2026-12-16 用户：「不模拟天气，只模拟背景音白噪音」）：不带天气的一层
       平稳底噪，雨路与风路都开着、起伏压得很轻；雨天/晴天那些档位照旧不动。 */
    noise:     { rain: .14,   wind: .12,  rumble: .006,  grit: .004, shimmer: .004, gust: 10, rainHz: 1600, windHz: 700 }
  };
  /* 场景清单只给面板挑，顺序就是胶囊顺序；''＝跟着天气走。 */
  var WX_SCENES = [
    { k: '', n: '跟着天气', s: '窗外是什么就放什么' },
    { k: 'sea', n: '海边', s: '一层一层涌上来的浪' },
    { k: 'stream', n: '溪流', s: '水从石头上过去' },
    { k: 'night', n: '夜里', s: '很轻很轻的底噪' },
    { k: 'cafe', n: '咖啡馆', s: '远处的说话声' },
    { k: 'fire', n: '壁炉', s: '低低的火与暖意' },
    { k: 'noise', n: '白噪音', s: '平平稳稳的一层沙沙' }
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
    ],
    noise: [
      { k: 'soft', n: '柔和白噪音', o: {} },
      { k: 'flat', n: '平平稳稳', o: { rain: .17, wind: .10, shimmer: .008, rumble: .003, gust: 8 } },
      { k: 'thick', n: '厚一点', o: { rain: .20, wind: .15, rumble: .018, rainHz: 1100 } }
    ]
  };
  var amb = null, visData = new Float32Array(256), visFreq = new Uint8Array(128);
  /* 高出力自动补响度用的 RMS 窗（2026-12-25）：比示波器的 256 长得多，
     低频风/雾档 5.8ms 的切片抖得看不出平均响度；2048 样本≈46ms。 */
  var hiBuf = new Float32Array(2048);
  var wxSurpriseN = 0;
  var wxNormGain = 1, wxNormWeather = '', wxNormRms = 0, wxNormTarget = 0;

  function wxCfg() {
    var s = XZ.data && XZ.data.settings;
    var o = s && s.wxNoise;
    /* 出厂 20（2026-12-11 用户：「天气默认音量太大」）：原来 30，同一份按钮音
       在它底下读成「变小了」。老档若不是 30（自己调过）一律不动，见 wxVolBoot。 */
    var v = o ? Number(o.vol) : 20;
    if (!isFinite(v)) v = 20;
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
      })(),
      /* 屋里的炉火（2026-12-11）：出厂开，只在雪类天气与壁炉场景出声。
         老档没这一格＝开，关掉才写 false；不牵动 on/vol/byWeather 任何一格。 */
      ember: !(o && o.ember === false),
      /* 天气页「关闭声音」（2026-12-24）：总静音开关，只停一切天气声（底噪、开屏音、
         互动音、按钮天气音），不动 settings.weather / data-weather，雨雪动画照旧。 */
      quiet: !!(o && o.quiet === true)
    };
  }
  /* 天气底噪音量的老档升级（2026-12-11）：
     出厂 30 → 20（用户：「天气默认音量太大」）。存档里的 wxNoise 只要换过一次天气
     （wxPersist 会整格写回）就有一份自己的数字，光改出厂值救不到老档——所以这里
     一次性把「原封不动还是 30」的那一档跟着降到 20；自己调过的（29／35／45…）
     一个不动，按天气单独设过的 byWeather 也不动（那是他自己按档按出来的）。
     旗标放 localStorage、不进 data（与 v140TapBootstrap 同一条口径：本机一次性记号）。
     ⚠ 必须在 hydrate 之后跑：正本在 IDB，XZ.load 读到的只是镜像（见文件末的包装）。
     ⚠ 不要把这段挪进 wxCfg：那个口每拍都调，写盘与广播都不该挂在读数上。 */
  var WX_VOL_FLAG = 'xz-wx-vol-20';
  function wxVolBoot() {
    try {
      if (localStorage.getItem(WX_VOL_FLAG)) return false;
      var o = XZ.data && XZ.data.settings && XZ.data.settings.wxNoise;
      /* 档还没读进来（或这一格缺省）就先不记号：等 hydrate 回来那一次再看。 */
      if (!o || typeof o !== 'object') return false;
      localStorage.setItem(WX_VOL_FLAG, '1');
      if (Number(o.vol) !== 30) return false;
      o.vol = 20;
      try { XZ.save(); } catch (e) {}
      try { wxApply(); } catch (e) {}
      return true;
    } catch (e) { return false; }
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
  /* 当前实际出声那一层的音量：叠着放（mix）时天气与场景两层一起响，按
     mixBal 把两边的独立音量插值（0＝全天气，100＝全场景）；没叠着放时
     就是「正在出声的那一档」自己的音量（场景顶替天气，否则天气）。 */
  function wxMixVol(cfg) {
    var c = cfg || wxCfg();
    if (!(c.mix && c.scene)) return wxVolFor(wxSoundKey(c), c);
    var b = c.mixBal / 100;
    return wxVolFor(wxWeather(), c) * (1 - b) + wxVolFor(c.scene, c) * b;
  }
  function wxWeather() {
    return (XZ.season && XZ.season.weather) ? XZ.season.weather() : 'none';
  }
  function wxActive() {
    var c = wxCfg(), t = wxSoundKey(c);
    return c.on && !c.quiet && wxMixVol(c) > 0 && t !== 'none' && !XZ.sound.muted('amb');
  }
  /* 暖意副轨（2026-12-11）：只在下雪的几档与壁炉场景添柴火声。
     ⚠ 不新增第二枚总闸——沿用 wxNoise 的开关、音量、静音、睡眠定时与让路；
       别的天气（雨/晴/风/海边…）一个字都不变，老量具的档位判据照旧。 */
  var EMBER_KEYS = { snow: 1, flake: 1, sleet: 1, glow: 1, fire: 1 };
  function wxEmberActive(cfg) {
    var c = cfg || wxCfg();
    return !!(c.ember && wxActive() && EMBER_KEYS[wxSoundKey(c)]);
  }
  var wxEmberTimer = 0, wxEmberOn = false, wxEmberN = 0;
  function wxEmberCrackle() {
    if (!wxEmberActive() || bgQuiet() || !amb) return false;
    var ok = wxShot('ember', amb.master, 1, null, null, null, true);
    if (!ok) return false;
    wxEmberN++;
    /* 三成 chance 补一粒更小的（柴火偶尔连爆两声），间隔不取整拍，不成节奏。 */
    if (Math.random() < .3) setTimeout(function () {
      if (wxEmberActive() && !bgQuiet() && wxShot('ember', amb.master, .55, null, null, null, true)) wxEmberN++;
    }, 90 + Math.random() * 70);
    return true;
  }
  function wxEmberSchedule() {
    var want = wxEmberActive();
    if (want === wxEmberOn && wxEmberTimer) return;   /* 状态没变：不重排，免得一直推迟第一响 */
    wxEmberOn = want;
    if (wxEmberTimer) { clearTimeout(wxEmberTimer); wxEmberTimer = 0; }
    if (!want || !actx || bgQuiet()) return;
    /* 1.2~4.2 秒一粒，无节拍；页面在后台不排（bgQuiet 闸），回前台重排。 */
    wxEmberTimer = setTimeout(function () {
      wxEmberTimer = 0;
      wxEmberCrackle();
      wxEmberSchedule();
    }, 1200 + Math.random() * 3000);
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
      /* 高音量补响度用：在 master 之前测各支路真实 RMS（不受 master 与压缩器影响），
         直接算目标增益，不用慢半拍的闭环去猜。 */
      var preBus = c.createGain(), preIn = c.createAnalyser();
      preIn.fftSize = 2048; preIn.smoothingTimeConstant = 0;
      preBus.connect(preIn); preIn.connect(master);
      /* 压缩之后的真实输出（补响度闭环校压缩衰减；软限幅之前，读数不抖） */
      var postIn = c.createAnalyser();
      postIn.fftSize = 2048; postIn.smoothingTimeConstant = 0;
      /* 总输出一层很轻的高频柔化（5.2kHz 以上 -3dB）：粉红噪声已经不刺，
         再压掉滤波支路剩下的那点「沙沙尖」，长时间当背景听更不累。 */
      var shelf = c.createBiquadFilter();
      shelf.type = 'highshelf'; shelf.frequency.value = 5200; shelf.gain.value = -3;
      /* 2026-12-25 高音量补响度：压缩器改为「只削峰」——门槛 -2dB、比率 4:1（原 -8dB／12:1
         把晴天/薄雾这类低频弱信号压得几乎没声，200% 也拉不起来）。 */
      comp.threshold.value = -2; comp.knee.value = 6;
      comp.ratio.value = 4; comp.attack.value = .003; comp.release.value = .25;
      ga.gain.value = 0; gb.gain.value = 0; gr.gain.value = 0;
      gg.gain.value = 0; gs.gain.value = 0; master.gain.value = 0;
      srcGainA.connect(bp); srcGainB.connect(bp);
      bp.connect(ga); ga.connect(aa); aa.connect(preBus);
      srcGainA.connect(lp); srcGainB.connect(lp);
      lp.connect(gb); gb.connect(ab); ab.connect(preBus);
      srcGainA.connect(hpR); srcGainB.connect(hpR);
      hpR.connect(lpR); lpR.connect(gr); gr.connect(ar); ar.connect(preBus);
      srcGainA.connect(bpG); srcGainB.connect(bpG);
      bpG.connect(gg); gg.connect(ag); ag.connect(preBus);
      srcGainA.connect(bpS); srcGainB.connect(bpS);
      bpS.connect(gs); gs.connect(ass); ass.connect(preBus);
      /* 暖意副轨（2026-12-11，用户：「天气的背景音只有雪的声音，没有暖炉之类温暖的声音」）：
         从上面那两段噪声各分一路进 260Hz 低通＝炉火低燃的呼呼声，独立增益挂在
         同一枚 master 上。不新增 BufferSource（srcCount 仍是 2、零额外缓存），
         只有雪类天气与「壁炉」场景才开；偶发的柴火爆裂另由 wxEmberCrackle
         打短音，不建常驻循环。⚠ 不动上面那五路，量具与老耳朵的档位判据照旧。 */
      var lpE = c.createBiquadFilter();
      lpE.type = 'lowpass'; lpE.frequency.value = 260; lpE.Q.value = .6;
      var emberBed = c.createGain(); emberBed.gain.value = 0;
      srcGainA.connect(lpE); srcGainB.connect(lpE);
      lpE.connect(emberBed); emberBed.connect(preBus);
      /* 末端软限幅（2026-12-25）：高出力补响度后瞬态可能冲过 1.0，tanh 平滑封顶不硬削波，
         小信号保持线性（20%/100% 的响度口径不变）。 */
      var soft = c.createWaveShaper();
      try {
        var sn = 4097, sc = new Float32Array(sn);
        for (var si = 0; si < sn; si++) sc[si] = Math.tanh(((si / (sn - 1)) * 2 - 1) * 4);
        soft.curve = sc; soft.oversample = '2x';
      } catch (e) {}
      master.connect(shelf); shelf.connect(comp); comp.connect(postIn); comp.connect(output); output.connect(soft); soft.connect(c.destination);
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
        ember: emberBed,
        srcCount: 2,
        filters: { rain: bp, wind: lp },
        meters: { rain: aa, wind: ab, rumble: ar, grit: ag, shimmer: ass },
        output: output, preIn: preIn, preBus: preBus, postIn: postIn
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
  /* 高音量自动补响度（2026-12-25 用户：「音量还是感觉特别小，我已经拉了200，还是非常小」）：
     各档原始响度差很大（薄雾/晴天/夜里场景只有雨天的一成上下）；100% 以上不再只按线性推，
     开到 200% 时按实际输出 RMS 自动补到目标响度（统一听感那套闭环，只是默认不落盘、不显示成「归一」）。
     默认 20% 与 100% 原样不动；回到 ≤100% 立刻复位，不改变普通档位。 */
  function wxAutoHi(cfg) {
    return wxMixVol(cfg) > 100;
  }
  function wxNormTick() {
    var cfg = wxCfg(), t = wxSoundKey(cfg);
    var hi = !cfg.norm && wxAutoHi(cfg);
    if ((!cfg.norm && !hi) || !wxActive() || !amb || !actx) { wxNormReset(); return; }
    if (wxNormWeather !== t) { wxNormWeather = t; wxNormGain = 1; }
    var nv = wxMixVol(cfg), baseG = nv / 100 * 1.6;
    var duck = wxDuckUntil > Date.now() ? .45 : 1;
    if (hi) {
      /* 前馈：量 master 之前的支路 RMS，直接算出「要到目标响度还差多少倍」。
         200% 的目标 RMS 在原线性值上再抬一点（.11×2×1.3≈.29），静档也能拉起来。 */
      wxNormTarget = nv / 100 * .11 * (1 + (nv - 100) / 100 * .3);
      amb.preIn.getFloatTimeDomainData(hiBuf);
      var hs = 0;
      for (var hi2 = 0; hi2 < hiBuf.length; hi2++) hs += hiBuf[hi2] * hiBuf[hi2];
      var preRms = Math.sqrt(hs / hiBuf.length);
      if (preRms < .000001) return;
      /* 压缩器对低频风雪的峰值衰减不能忽略：用压缩后的真实输出校一次衰减系数 */
      var postRms = 0;
      if (amb.postIn) {
        amb.postIn.getFloatTimeDomainData(hiBuf);
        var os = 0;
        for (var oi = 0; oi < hiBuf.length; oi++) os += hiBuf[oi] * hiBuf[oi];
        postRms = Math.sqrt(os / hiBuf.length);
      }
      var expect = preRms * baseG * Math.max(.01, wxNormGain);
      var att = (postRms > .00001 && expect > .00001) ? postRms / expect : 1;
      att = Math.max(.18, Math.min(1.15, att));
      var wantHi = wxNormTarget / (Math.max(.000001, preRms * baseG) * att);
      /* 上限 64 倍：再静的一档（晴天/夜里）也能拉到目标，别无限放大底噪。 */
      wantHi = Math.max(.35, Math.min(64, wantHi));
      wxNormGain += (wantHi - wxNormGain) * .45;
      wxNormRms = preRms * baseG * wxNormGain;
      try {
        amb.master.gain.setTargetAtTime(baseG * wxNormGain * duck, actx.currentTime, .18);
      } catch (e) {}
      return;
    }
    /* 普通「统一听感」保持原闭环（4 倍上限，目标 .11×音量）。 */
    amb.output.getFloatTimeDomainData(visData);
    var sum = 0;
    for (var i = 0; i < visData.length; i++) sum += visData[i] * visData[i];
    wxNormRms = Math.sqrt(sum / visData.length);
    wxNormTarget = nv / 100 * .11;
    if (wxNormRms < .00001) return;
    var want = Math.max(.35, Math.min(4, wxNormTarget / wxNormRms));
    wxNormGain += (want - wxNormGain) * .25;
    try {
      amb.master.gain.setTargetAtTime(baseG * wxNormGain * duck, actx.currentTime, .8);
    } catch (e) {}
  }
  function wxApply() {
    var ok = wxActive();
    if (!actx || !wxBuild()) return ok;       /* 没解锁／建不出来：只报状态 */
    var cfg = wxCfg(), t = wxSoundKey(cfg);
    var p = wxEffectivePreset(cfg), now = actx.currentTime, k = .35;
    if (wxNormWeather !== t) { wxNormWeather = t; wxNormGain = 1; }
    if (!cfg.norm && !wxAutoHi(cfg)) wxNormGain = 1;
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
      /* 暖意低燃：只有雪类／壁炉且开关开着才推起来；与柴火爆裂同一份总闸。 */
      if (amb.ember) ramp(amb.ember.gain, wxEmberActive(cfg) ? .35 : 0);
      /* 雨路极慢漂移的深度：中心频率的 12%，风/雾档雨路为 0 时听不见，不必特判。 */
      if (amb.drift) ramp(amb.drift.gain, p.rainHz * .12);
      amb.filters.rain.frequency.setTargetAtTime(p.rainHz, now, k);
      amb.filters.wind.frequency.setTargetAtTime(p.windHz, now, k);
      ramp(amb.master.gain, wxMixVol(cfg) / 100 * 1.6 * wxNormGain * duck);
    } catch (e) {}
    try { wxEmberSchedule(); } catch (e) {}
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
    /* 溪流从 2600 收到 1900（2026-12-01）：2.6kHz 的窄带噪声在手机上是一记「嘶」，
       正是用户说的刺耳那一类；水声的低频成分多留一点反而更像水。 */
    stream: { hz: 1900, q: 1.2, type: 'bandpass', dur: .22, grains: 2, gap: .05, peak: .038, decay: .09 },
    night:  { hz: 420,  q: .5, type: 'lowpass',   dur: .34, grains: 1, gap: 0,   peak: .022, decay: .26 },
    cafe:   { hz: 1100, q: 2,  type: 'bandpass', dur: .22, grains: 1, gap: 0,   peak: .030, decay: .15, ping: 880 },
    fire:   { hz: 180,  q: .7, type: 'lowpass',   dur: .28, grains: 3, gap: .05, peak: .045, decay: .08 },
    /* 暖意副轨的柴火爆裂（2026-12-11）：**不出现在面板的档位里**，只由 wxEmberCrackle
       在雪天／壁炉时偶发一记。短、轻、带通在 1.75kHz——是木柴「啪」的一粒，
       不是踩雪那记沙沙，也不是点小牌的低响；走 amb.master 吃同一份天气音量。 */
    ember:  { hz: 1750, q: 1.3, type: 'bandpass', dur: .032, grains: 1, gap: 0, peak: .022, decay: .065 }
  };
  /* 自动花样（2026-11-28 尾）：选了「随天气」后，每一下自动换一记小花样，轮着来、不连重，
     纯内存、不写存档、不跟变体那格抢。同一场雨连点几下也不会像复读机。
     ⚠ 第一花样的 o 全空＝原本那一记，老量具的频段判据与老耳朵都照旧。
     2026-12-01（用户：「只有一个声音，没有更多区别」）：花样不再只动颗粒数与衰减——
     每一记连**中心频率**也挪开（hz 是百分比，例如 .18＝高 18%），三记之间听得出来。
     非第一记再叠一点点随机抖动（wxShot 里 jit），同一记连按两次也不会一模一样。
     ⚠ hz 别挪过 ±40%：太远就不像同一档天气了，也容易撞上邻档的判据。 */
  var WX_TAP_FLAIR = {
    rain:      [{ n: '细雨' }, { n: '近雨', hz: .18, p: .10, ac: 1320 }, { n: '远雨', hz: -.18, g: -1, d: .025 }],
    sleet:     [{ n: '雨里带雪' }, { n: '雪粒', hz: .15, g: 1, p: .08 }, { n: '风裹着', hz: -.16, d: .03 }],
    snow:      [{ n: '静静落雪' }, { n: '沙沙', hz: .12, g: 1 }, { n: '风一过', hz: -.15, d: .02, ac: 2100 }],
    flake:     [{ n: '几片雪花' }, { n: '软软地飘', hz: -.12, d: .02 }, { n: '近处的雪', hz: .12, g: 1, p: .06 }],
    fog:       [{ n: '几乎不动' }, { n: '潮气', hz: -.10, d: .02 }, { n: '低雾', hz: -.22, p: .06 }],
    glow:      [{ n: '雪光' }, { n: '空气发亮', hz: .20, ac: 2400 }, { n: '夜更深', hz: -.16, d: .025 }],
    storm:     [{ n: '远处低响' }, { n: '雨更密', hz: .12, g: 1 }, { n: '风推着雨', hz: -.20, d: .02, ac: 700 }],
    wind:      [{ n: '长风' }, { n: '阵风', hz: .16, g: 1 }, { n: '细风', hz: .28, p: .08 }],
    afterrain: [{ n: '水汽' }, { n: '一滴', hz: .24, ac: 1800 }, { n: '很远', hz: -.22, d: .03 }],
    clear:     [{ n: '轻空气' }, { n: '微光', hz: .16, ac: 2600 }, { n: '更轻', hz: -.18, p: -.05 }],
    sea:       [{ n: '一层浪' }, { n: '涌近', hz: .12, p: .10 }, { n: '退远', hz: -.20, d: .05 }],
    stream:    [{ n: '水声' }, { n: '溅一下', hz: .18, ac: 3100 }, { n: '缓一点', hz: -.15, d: .03 }],
    night:     [{ n: '很轻' }, { n: '一口气', hz: -.12, d: .05 }, { n: '更远', hz: -.24, p: -.05 }],
    cafe:      [{ n: '杯响' }, { n: '杯沿', hz: .10, ping: 660 }, { n: '碰一下', hz: .20, ping: 990, g: 2 }],
    fire:      [{ n: '火苗' }, { n: '爆一粒', hz: .10, ac: 520 }, { n: '低燃', hz: -.14, d: .03 }]
  };
  /* 点中的是什么，音色再挪一点（2026-12-01「只有一个声音」）：同一场雪里
     点月亮、点雪地、点空气，不该是三记一模一样的沙沙。hz 同上为百分比，
     g/d/p 与花样同一套，命中种类优先于花样（它是「这一下点到的物件」）。 */
  var WX_TAP_KIND = {
    moon:  { hz: .34,  g: -2, d: .06, p: -.12, ac: 2200 },
    field: { hz: -.12, g: 2,  d: .02, p: -.04 },
    sun:   { hz: -.22, g: 1,  d: .07, p: -.10, ac: 520 },
    wind:  { hz: -.30, g: 1,  d: .10, p: -.08 },
    fog:   { hz: -.26, g: 1,  d: .12, p: -.14 },
    /* TA 那一脚（2026-12-05，js/calm.js「一起踩雪」）：比你那记更低、更钝、多两粒——
       「旁边有人也踩了一下」。雪族落到约 750Hz、雨族约 1200Hz，跟你的那记分得开。
       不带 ac：TA 的脚不踩出彩蛋点音。 */
    tasnow: { hz: -.40, g: 2,  d: .09, p: .30 },
    tawet:  { hz: -.34, g: 1,  d: .07, p: .26 },
    drop:  { hz: .42,  g: -2, d: -.01, p: .02, ac: 2600 },
    rain:  {},
    snow:  {}
  };
  /* 触点天气音的乘数（2026-12-01，用户：「触碰屏幕的天气音效声音太大了…有声音很刺耳」）。
     原来 gainScale（0~3）直接 ×8 当增益，出厂 vol 70 时峰值就顶到 .35~.50，
     超过一半的能量还在 2kHz 以上——听着又响又「嘶」。先收到 3.4；
     2026-12-11（用户：「天气默认音量太大，踩雪和点击按钮的声音反而小了」）：
     天气底噪的出厂音量同时从 30 收到 20，底噪一轻，踩雪这一记反而被盖住，
     所以乘数从 3.4 回到 4.2（仍是 8 的一半左右，刺耳那一段的判据与低通都还在），
     两边的相对关系才是「底噪在远处、脚下这一声听得见」。
     峰值闸与 tapDest 的 tanh 软限幅都还在，别再加回去。 */
  var WX_TAP_MUL = 4.2;
  /* 小牌「踩雪」那一记（ambient.step，2026-12-11）：它原先走天气底噪那一路
     （amb.master），所以天气默认从 30 收到 20 时这一记也会跟着轻，于是单独补到
     peakMul 1.8。2026-12-11 第二轮（用户：「按钮声音和天气互动声音…没有分开」）
     改走触点音总线、归 `wxTouch` 自己的开关与音量：总线上没有底噪那层 0.32 的
     master 增益，所以这里的峰值乘数按「volume × 0.82」给——70% 时
     0.055×0.574≈0.0316，与改前（0.055×1.8×0.32）听感持平；滑杆 100% 才是标准响度。
     rawShape=true 让音色仍是初版的 1700Hz 单带通（不叠前置低通）。 */
  var WX_STEP_TOUCH = .82;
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
     peakMul=1 时与原 wxStep 的波形、包络逐字一致，老量具与老耳朵都不受影响。
     2026-12-01（用户：「触碰屏幕的天气音效声音太大了…有声音很刺耳」）：
     ① 中心频率整体下移（雨 2600→1850、雪 1700→1250、晴 3200→1650），
        并在带通**前面**加一道低通把 2kHz 以上的「嘶」削掉——量具实测原来
        50%~63% 的能量在 2kHz 以上，听感就是刺；
     ② 起音 .004→.006、衰减 .045/.07→.06/.085，短促的「咔」变成一口气；
     ③ flair 的 hz（百分比）与 kind（点中的物件）都落在同一个中心频率上。
     ⚠ 带通仍是链上最后一枚滤波器（量具读最后一枚认档），低通排在它前面。
     ⚠ 2026-12-02：`peakMul=1` 的 ambient.step() 是**天气底噪那一路**，不是用户说的触碰音。
        上一轮把「下移频率 + 加低通 + 拉长衰减」一起套了进去，等于顺手改软了踩雪背景音，属于误改；
        现在「底噪那一路」（rawShape=true）走老参数（原中心 2600/1700/3200/700，无前置低通、
        .045/.07 衰减）。2026-12-11 起小牌踩雪改走触点音总线，用第 7 参 rawShape 显式
        指定「要老参数」，不再靠 dest===amb.master 猜（那一路现在只剩炉火爆裂）。
     pan（2026-12-05，可选）：给了才在 gain 后面接一枚 StereoPanner 再进 dest——
     TA 那一脚从左边来（TA 的气泡在左）。没给时链路与改前逐字相同；老 WebView
     没有这枚节点就直接进 dest，只是不分左右。 */
  function wxShot(t, dest, peakMul, flair, kind, pan, rawShape) {
    if (!actx || !dest) return false;
    var a = WX_STEP_SCENE[t];
    var fo = (flair && flair.o) ? flair.o : null;
    var kd = WX_TAP_KIND[kind];
    var f = {}, k0;
    if (fo) for (k0 in fo) if (Object.prototype.hasOwnProperty.call(fo, k0)) f[k0] = fo[k0];
    if (kd) for (k0 in kd) if (Object.prototype.hasOwnProperty.call(kd, k0)) f[k0] = kd[k0];
    var hzPct = (fo && fo.hz ? fo.hz : 0) + (kd && kd.hz ? kd.hz : 0);
    var snowy = !a && (t === 'snow' || t === 'flake' || t === 'sleet' || t === 'glow');
    /* 老参数（不叠前置低通、中心频率与衰减都照初版）：由调用方显式指定，不再看 dest 是谁。 */
    var isAmbientStep = !!rawShape;
    var dur = a ? a.dur : (snowy ? (isAmbientStep ? .28 : .30) : (isAmbientStep ? .16 : .20));
    var now = actx.currentTime;
    try {
      var centre = a ? a.hz : (snowy ? (isAmbientStep ? 1700 : 1250)
        : (t === 'rain' || t === 'afterrain' || t === 'storm') ? (isAmbientStep ? 2600 : 1850)
        : (t === 'wind') ? (isAmbientStep ? 700 : 600) : (isAmbientStep ? 3200 : 1650));
      /* 非第一记（花样有字段）或点中了具体物件时，再抖 ±5%：同一记连按不会一模一样。
         第一记（o 只有名字）不抖，量具的精确频段判据照旧。
         ⚠ 别用 Object.keys(fo).length 判「有字段」——第一记也有 n（名字）。 */
      var hasO = false;
      if (fo) for (k0 in fo) if (k0 !== 'n' && Object.prototype.hasOwnProperty.call(fo, k0)) { hasO = true; break; }
      var jit = (hasO || kd) ? .05 : 0;
      centre = centre * (1 + hzPct + (Math.random() * 2 - 1) * jit);
      centre = Math.max(120, Math.min(6000, centre));
      var len = Math.floor(actx.sampleRate * dur);
      var buf = actx.createBuffer(1, len, actx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      var src = actx.createBufferSource(); src.buffer = buf;
      /* 低通排在带通前面：先把齿音削掉，再让带通定档（最后一枚滤波器＝带通，量具按它认档）。
         底噪那一路不叠这道（保持原样）。 */
      var lp = null;
      if (!isAmbientStep && !(a && a.type === 'lowpass')) {
        lp = actx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = Math.max(320, centre * (a ? 1.2 : 1.0));
        lp.Q.value = .45;
      }
      var bp = actx.createBiquadFilter();
      bp.type = a ? a.type : 'bandpass';
      bp.frequency.value = centre;
      bp.Q.value = a ? a.q : (snowy ? 1.1 : .7);
      var g = actx.createGain(); g.gain.value = 0;
      /* 左右声像：只有带 pan 的那一记（TA 那一脚）才多一枚节点，别的调用方一字不变。 */
      var pn = null, out = dest;
      if (pan != null && actx.createStereoPanner) {
        try {
          pn = actx.createStereoPanner();
          pn.pan.value = Math.max(-1, Math.min(1, pan));
          pn.connect(dest);
          out = pn;
        } catch (e) { pn = null; out = dest; }
      }
      if (lp) { src.connect(lp); lp.connect(bp); } else src.connect(bp);
      bp.connect(g); g.connect(out);
      var grains = Math.max(1, (a ? a.grains : (snowy ? 4 : 2)) + (f.g || 0)), n, at, peak;
      var decay = (a ? a.decay : (snowy ? (isAmbientStep ? .045 : .06) : (isAmbientStep ? .07 : .085))) + (f.d || 0);
      for (n = 0; n < grains; n++) {
        at = now + n * (a ? a.gap : (snowy ? (isAmbientStep ? .026 : .032) : (isAmbientStep ? .038 : .045)));
        peak = (a ? (a.peak - n * .006) : (snowy ? (.055 - n * .007) : .032)) * (1 + (f.p || 0));
        g.gain.setValueAtTime(0, at);
        /* 上限从 .48 抬到 1.05（2026-12-01）：触点音那一路上限由音量滑杆与 WX_TAP_MUL 定，
           超出的部分由 tapDest 的 tanh 软限幅压平。
           ⚠ 天气底噪那一路（wxStep，peakMul=1）峰值只有 .032~.055，碰不到这个闸。 */
        g.gain.linearRampToValueAtTime(Math.min(1.05, Math.max(.002, peak * peakMul)), at + (isAmbientStep ? .004 : .006));
        g.gain.exponentialRampToValueAtTime(.0001, at + decay);
      }
      src.start(now);
      src.stop(now + dur);
      src.onended = function () {
        try { src.disconnect(); if (lp) lp.disconnect(); bp.disconnect(); g.disconnect(); } catch (e) {}
        /* 声像节点等两路（噪声与杯响点音）都收了再摘：那枚正弦尾巴可能比噪声长一点。 */
        if (pn) setTimeout(function () { try { pn.disconnect(); } catch (e) {} }, 600);
      };
      /* 咖啡馆那一记杯响：一枚极轻的正弦点，跟噪声短音一起进 dest，播完自断。
         自动花样能把杯沿换成另一音高；另有 ac 是各档彩蛋点音，同样极轻、同样自断。 */
      var ping = f.ping || (a && a.ping);
      if (ping || f.ac) {
        var osc = actx.createOscillator(), og = actx.createGain();
        osc.type = 'sine'; osc.frequency.value = ping || f.ac;
        og.gain.setValueAtTime(.0001, now);
        og.gain.linearRampToValueAtTime(Math.min(.05, (ping ? .012 : .008) * peakMul), now + .008);
        og.gain.exponentialRampToValueAtTime(.0001, now + (ping ? .18 : .14));
        osc.connect(og); og.connect(out);
        osc.start(now); osc.stop(now + (ping ? .2 : .16));
        osc.onended = function () {
          try { osc.disconnect(); og.disconnect(); } catch (e) {}
        };
      }
      return true;
    } catch (e) { return false; }
  }
  /* 天气小牌那一记（2026-11-28 起叫「踩雪」）。2026-12-11 拆账后：
     闸＝静音总闸／后台静默／`wxTouch` 自己的开关与音量（不再看天气底噪的 on/vol，
     也不再要求底噪真的建起来了——底噪关着，点小牌仍有这一声）；
     走触点音总线（软限幅），音色仍用初版参数（rawShape=true）。 */
  function wxStep() {
    if (!actx) return false;
    if (wxCfg().quiet) return false;
    if (XZ.sound.muted('inter') || bgQuiet()) return false;
    var cfg = XZ.sound.cfg('wxTouch');
    if (!cfg || !cfg.on) return false;
    var vol = tapVol(cfg);
    if (!(vol > 0)) return false;
    var t = wxSoundKey();
    if (!t || t === 'none') return false;
    var ok = wxShot(t, tapDest() || actx.destination, vol * WX_STEP_TOUCH, null, null, null, true);
    if (ok) wxStepShape = t;
    return ok;
  }
  /* 天气主题的触点音（2026-11-28 尾）：点按钮时按当前天气／场景响一记同族短音。
     ⚠ 跟 wxStep 分家：不看天气底噪的开关与该档音量（用户可能关着底噪仍要按钮音）；
     2026-12-11 起「点按钮的天气音」归 tap 自己的 on/vol 与 wxOn 管，
     「点窗外/踩雪」归 wxTouch 管——两条路都只走各自的开关，互不连坐。
     停档落 'clear'（几乎静的空气），不哑。仍只用这一枚 AudioContext，播完自断连。 */
  function wxTapKey() {
    var t = wxSoundKey();
    return (t && t !== 'none') ? t : 'clear';
  }
  /* 指定档位的「听一下」：跟 wxTap 同一副合成、同一道增益，只把 t 从「当前天气」换成传进来的档。
     kind＝点中的是什么（月亮／雪地／晴天那团光…），同一档天气里也有区别。 */
  function wxTapAt(t, gainScale, key, kind) {
    if (wxCfg().quiet) { wxTapRecord(false, 0, '', key); return false; }
    /* 总闸只认 muted()（不带 scope）：tap/inter 的范围闸由上层 play/tapVariant/weatherTap 各管各的。 */
    if (XZ.sound.muted()) { wxTapRecord(false, 0, '', key); return false; }
    var c = ctx(); if (!c) { wxTapRecord(false, 0, '', key); return false; }
    /* 上限 3（2026-12-01）：tapBoosted 在 150% 时是 1.5×1.8＝2.7，原来卡在 2 会让
       滑杆 111% 以上空转。乘数走 WX_TAP_MUL（3.4，出厂档比原来轻一半左右），
       天气那一记的绝对峰值仍由 wxShot 的闸与软限幅兜。 */
    var mul = Math.max(0, Math.min(3, Number(gainScale) || 0)) * WX_TAP_MUL;
    if (mul <= 0) { wxTapRecord(false, 0, '', key); return false; }
    var flair = wxFlairNext(t);   /* 不出声就不往下轮，免得静音时白耗掉一记花样 */
    /* 走触点音总线（2026-12-01）：那一记按钮音才有软限幅，100% 以上也拖得动。 */
    var ok = wxShot(t, tapDest() || c.destination, mul, flair, kind);
    wxTapRecord(ok, mul, flair.n, key);
    return !!ok;
  }
  function wxTap(gainScale, kind) {
    return wxTapAt(wxTapKey(), gainScale, '', kind);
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
    if (!cfg.on || cfg.quiet || vol <= 0 || XZ.sound.muted('amb') || !c) {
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
    /* 天气页「关闭声音」开着：开屏天气窗景照演，声一个都不出。 */
    if (wxCfg().quiet) return false;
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
      muted: XZ.sound.muted('amb'), on: wxCfg().on, quiet: wxCfg().quiet,
      vol: wxVolFor(splashLast.type || wxSoundKey(), wxCfg()),
      lastType: splashLast.type, lastAt: splashLast.at,
      played: splashLast.ok, lastVol: splashLast.vol,
      loop: !!splashNodes
    };
  };

  XZ.sound.ambient = {
    on: function () { return wxCfg().on; },
    /* 天气页「关闭声音」：只关天气这一套声（底噪／开屏音／互动音／按钮天气音），
       天气动画与 settings.weather 一个字不碰，关回来照旧响。 */
    quiet: function () { return wxCfg().quiet; },
    setQuiet: function (on) {
      if (!XZ.data) return false;
      XZ.data.settings = XZ.data.settings || {};
      var cfg = wxCfg(); cfg.quiet = !!on;
      XZ.data.settings.wxNoise = cfg;
      wxPersist();
      return cfg.quiet;
    },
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
      /* 带了第二参＝按那一层自己调（面板里的「天气音量」传天气键、「场景音量」传场景键），
         两层各记各的、互不带着跑；不带第二参仍是老口径：落到正在出声的那一档。 */
      var explicit = !(weather === undefined || weather === null);
      var cfg = wxCfg(), t = explicit ? weather : wxSoundKey(cfg);
      var n = Math.max(0, Math.min(200, Math.round(Number(v) || 0)));
      var isScene = WX_SCENES.some(function (s) { return s.k === t; });
      if (explicit && isScene) {
        /* 场景音量只写场景自己的键，不动基础音量（天气那一层不跟着变）。 */
        cfg.byWeather[t] = n;
      } else {
        /* 天气键（或无参老口径）：照旧写基础音量；改之前先把正在选着的场景音量
           钉成它此刻的值，免得没单独设过场景音量时跟着天气一起变。 */
        if (cfg.scene && cfg.byWeather[cfg.scene] === undefined) {
          cfg.byWeather[cfg.scene] = wxVolFor(cfg.scene, cfg);
        }
        cfg.vol = n;
        if (t !== 'none') cfg.byWeather[t] = n;
      }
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
      /* 手动切「统一听感」时从头记增益：别把高出力自动补的那一档带进 4 倍闭环。 */
      wxNormReset();
      wxPersist();
      return cfg.norm;
    },
    /* 屋里生火（2026-12-11）：出厂开，随雪类天气／壁炉场景自动带一层炉火。
       只记开关，不另设音量——它吃的就是天气底噪那一份；关掉＝雪还是雪，
       一点炉火都没有。wxPersist 会重排柴火定时器。 */
    setEmber: function (on) {
      if (!XZ.data) return false;
      XZ.data.settings = XZ.data.settings || {};
      var cfg = wxCfg(); cfg.ember = !!on;
      XZ.data.settings.wxNoise = cfg;
      wxPersist();
      return cfg.ember;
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
        on: cfg.on, quiet: cfg.quiet, vol: wxVolFor(t, cfg), baseVol: cfg.vol, maxVol: 200, weather: w,
        weatherVol: wxVolFor(w, cfg),
        sceneVol: cfg.scene ? wxVolFor(cfg.scene, cfg) : null,
        mixVol: wxMixVol(cfg),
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
        ember: cfg.ember, emberActive: wxEmberActive(cfg),
        emberBed: amb && amb.ember ? amb.ember.gain.value : 0,
        crackles: wxEmberN,
        active: wxActive(), muted: XZ.sound.muted('amb'),
        muteScopes: muteScopeRead(), anyMuted: XZ.sound.anyMuted(),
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
  setInterval(function () { try { wxNormTick(); } catch (e) {} }, 300);
  /* 睡眠定时每 10 秒查一次到点；没设定时时 wxSleepCheck 立刻返回，不写盘不广播。 */
  setInterval(function () { try { wxSleepCheck(); } catch (e) {} }, 10000);

  function seqLen(preset) {
    var q = SEQ[preset] || SEQ.ding;
    return q.reduce(function (m, x) { return Math.max(m, x[1] + x[2]); }, 0);
  }
  function playSeq(preset, gainScale, force) {
    /* 后台不排（bgQuiet）：排进冻结的时钟只会在回前台那一拍一起炸出来。铃声例外。 */
    if (!force && bgQuiet()) return false;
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
     ⚠ 每枚音符的峰值在 playTap 里再收一道 0.85，木叩那记三音同起也不会糊。
     2026-12-11（用户：「天气默认音量太大，踩雪和点击按钮的声音反而小了」）：
     底噪出厂音量收到 20 之后，按钮这一档从 1.8 抬到 2.1——短滑音本来就难听清，
     它跟底噪是两本账，不该被底噪的相对响度压过去。100% 仍是「标准」、150% 仍更响。 */
  var TAP_BOOST = 2.1;
  function tapBoosted(g) {
    g = Number(g);
    return (isFinite(g) ? Math.max(0, g) : 1) * TAP_BOOST;
  }

  /* v140 触点音专用播放：TAP_SEQ 之前定义了却从没被 playSeq 用到，
     所有 tap 预设实际都落回 SEQ.ding（一条 220ms 的消息叮）。
     ⚠ 第二项是滑到的频率，短起音 .008s，跟手感；只走 transform 之外的音频，不动别的档。 */
  function playTap(preset, gainScale) {
    /* 后台不排（同 playSeq）：按钮/天气短音在后台也没有意义。 */
    if (bgQuiet()) {
      if (preset === 'wx') wxTapRecord(false, 0);
      return false;
    }
    /* 「随天气」不是 TAP_SEQ 里的一条滑音：按当前天气／场景现场合成短音，
       音量仍走按钮音那一格（含整行/开关的 gain 缩放）。
       2026-11-28：这一档能单独关——`wxOn:false` 落回「弹一下」，按钮照常有声。
       2026-12-11：**只认 wxOn**。天气底噪那枚「天气声音」不再把按钮的天气音顶回
       弹一下（用户：「关一个就全部关了」）——底噪、互动音、按钮音三本账各管各的；
       要在按钮上听天气音，就关这一枚「按钮响天气音」。 */
    if (preset === 'wx') {
      var tc = XZ.sound.cfg('tap');
      if (tc.wxOn === false) {
        wxTapRecord(false, 0);
        return playTap('boing', gainScale);
      }
      return wxTap(tapBoosted(gainScale));
    }
    var c = ctx(); if (!c) return false;
    var dest = tapDest() || c.destination;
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
        /* 峰值闸从 .85 抬到 1.5：100% 以上那一段才真的更响；到 1.0 以后的平顶
           由 tapDest 的 tanh 软限幅接住（硬闸会在 100 之后再拖也没变化）。 */
        g.gain.exponentialRampToValueAtTime(Math.min(1.5, Math.max(0.0002, n[5] * scale)), t + .008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + n[3]);
        osc.connect(g); g.connect(dest);
        osc.start(t); osc.stop(t + n[3] + .02);
      });
      return true;
    } catch (e) { return false; }
  }

  /* ---------- 自定义音频：字节进 IndexedDB，内存留一份可播的 URL ----------
     upload 走 FileReader 读成 dataURL：既能直接给 <audio> 播，也不依赖 objectURL 的生命周期。 */
  var customUrl = {};   /* key -> dataURL */
  /* 触点音的上传音频另解一份 AudioBuffer（2026-12-01）：<audio>.volume 上限就是 1，
     60% 以上拖滑杆不再变响，跟内置音色「100% 之后还能再推」对不上。
     解出来走 WebAudio 那一条（tapDest 的软限幅 + 同一套增益），音量就统一了。
     ⚠ 解码失败 / 还没解完时仍回落到 <audio>，那一下不会哑。 */
  var customBuf = {};   /* key -> AudioBuffer（只有 tap 会用） */
  function decodeCustom(key, url) {
    var c = ctx();
    if (!c || !url || typeof fetch !== 'function') return;
    try {
      fetch(url).then(function (r) { return r.arrayBuffer(); })
        .then(function (b) {
          return new Promise(function (res, rej) {
            var p = c.decodeAudioData(b, res, rej);
            if (p && p.then) p.then(res).catch(rej);
          });
        })
        .then(function (buf) { if (buf) customBuf[key] = buf; })
        .catch(function () {});
    } catch (e) {}
  }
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
        if (typeof v === 'string' && v.indexOf('data:audio') === 0) {
          customUrl[k] = v;
          if (k === 'tap') decodeCustom(k, v);
        } else XZ.sound.setCfg(k, { custom: '', use: 'preset' });   /* 配置说有、字节读不到：别留假话 */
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
  /* 天气音量的老档升级要等正本接回来（2026-12-11）：XZ.load 读的是镜像，正本可能
     还在 IDB；hydrate 换过 XZ.data 之后再跑一次，才改得到真正那份 settings.wxNoise。
     成功/失败都接：没有 IDB 的机器 hydrate 也会 resolve，走镜像那份。 */
  if (typeof XZ.hydrate === 'function') {
    var _hydrate = XZ.hydrate;
    XZ.hydrate = function () {
      var p = _hydrate.apply(this, arguments);
      var after = function (r) { try { wxVolBoot(); } catch (e) {} return r; };
      return (p && typeof p.then === 'function') ? p.then(after, after) : after(p);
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
          if (key === 'tap') decodeCustom(key, url);   /* 音量要能推过 100%：先解一份 buffer */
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
    delete customBuf[key];
    XZ.sound.setCfg(key, { custom: '', use: 'preset' });
    /* 没有 idbDelete：写空串把那格覆盖掉，读取时按「没有」处理 */
    if (XZ.idbSet) { try { Promise.resolve(XZ.idbSet(idbKey(key), '')).catch(function () {}); } catch (e) {} }
  };
  XZ.sound.hasCustomBytes = function (key) { return !!customUrl[key]; };

  /* ---------- 单次播放 ----------
     custom 优先，读不到就回内置；on 关着不响。ring 用 startRing 而非这个。 */
  var lastPlay = { key: '', at: 0 };
  /* 音量 0 是面板明说的「静音」，不能让 `|| 70` 把它读回 70。
     2026-12-01：上限从 100 放到 TAP_VOL_MAX（150）——100 以上那一段是「比标准更响」。 */
  function tapVol(cfg) {
    var v = Number(cfg && cfg.vol);
    return isFinite(v) ? Math.max(0, Math.min(TAP_VOL_MAX, v)) / 100 : .7;
  }
  /* 互动音效的开关（2026-12-11；2027-01-02 扩到九类）：跟按钮音分本账。每个键各自
     一枚 on；wxTouch 另有 vol（走 tapVol），其余几类的增益固定按 70% 基准（INTER_VOL），
     不跟按钮音滑杆走、也不吃「随天气」预设——各是各的声。 */
  function interOn(key) {
    var c = XZ.sound.cfg(key);
    return !!(c && c.on);
  }
  var INTER_VOL = .7;
  /* 上传的触点音走 WebAudio：与内置音色同一套增益与软限幅（<audio> 只能到 1.0）。
     峰值本来就是满幅，所以这里只乘 tapVol（0~1.5），不再乘 TAP_BOOST——
     内置那几条要靠 TAP_BOOST 才够响，是因为它们的峰值只有 0.2~0.4。 */
  function playBufTap(buf, vol) {
    var c = ctx(), dest = tapDest();
    if (!c || !dest || !buf) return false;
    try {
      var src = c.createBufferSource(), g = c.createGain();
      src.buffer = buf;
      g.gain.value = Math.max(0, Math.min(1.5, Number(vol) || 0));
      src.connect(g); g.connect(dest);
      src.start(0);
      src.onended = function () { try { src.disconnect(); g.disconnect(); } catch (e) {} };
      return true;
    } catch (e) { return false; }
  }
  function tapIsWx() {
    var c = XZ.sound.cfg('tap');
    return !!(c && c.preset === 'wx');
  }
  XZ.sound.play = function (key) {
    if (XZ.featOn && !XZ.featOn('sound')) return false;
    /* 后台不排（bgQuiet）：消息音／上传的触点音都在这儿，后台一声不响。 */
    if (key === 'cardSearch') return XZ.sound.cardSearch('flip');
    if (bgQuiet()) {
      if (key === 'tap' && tapIsWx()) wxTapRecord(false, 0);
      return false;
    }
    var mscope = (key === 'partnerMsg' || key === 'myMsg') ? 'msg'
      : ((key === 'callRing' || key === 'callRingVideo') ? 'ring' : (key === 'tap' ? 'tap' : 'inter'));
    if (XZ.sound.muted(mscope)) {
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
      /* 触点音：解好的 AudioBuffer 优先（音量能推过 100%）；没解完先走 <audio>。 */
      if (key === 'tap' && customBuf[key] && playBufTap(customBuf[key], tapVol(cfg))) {
        lastPlay = { key: key, at: Date.now() };
        return true;
      }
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
    if (XZ.featOn && !XZ.featOn('sound')) return false;
    if (bgQuiet()) { if (tapIsWx()) wxTapRecord(false, 0); return false; }
    if (XZ.sound.muted('tap')) { if (tapIsWx()) wxTapRecord(false, 0); return false; }
    var cfg = XZ.sound.cfg('tap');
    if (!cfg || !cfg.on) { if (tapIsWx()) wxTapRecord(false, 0); return false; }
    /* 选了「随天气」＝主题盖过语义预设：发送／开关／整行仍留各自的音量缩放，
       但不再冒出一记跟天气无关的滑音。 */
    var use = cfg.preset === 'wx' ? 'wx' : (preset || cfg.preset);
    return playTap(use, (tapVol(cfg)) * (gain == null ? 1 : gain));
  };
  /* 只读：现在「随天气」会按哪一档响（场景优先；停档落晴天）。面板与量具共用。 */
  XZ.sound.tapWeatherKey = wxTapKey;

  /* 敲门（2026-12-05，js/knock.js 用）：别人在聊天页敲门的两记木叩。
     不走 tapVariant——那一口在用户选了「随天气」时会被换成天气音，敲门就不像敲门了；
     但仍走触点音总线（静音总闸、后台静默、软限幅都同一套）。
     不看 tap.on（它是「有人来了」的提示音，不是按钮音）；2026-12-11 起有自己的
     开关 `sounds.knock.on`——用户在音效设置里可以单独把敲门收掉。 */
  XZ.sound.knock = function (soft) {
    if (XZ.featOn && !XZ.featOn('sound')) return false;
    if (XZ.sound.muted('inter')) return false;
    if (bgQuiet()) return false;
    if (!interOn('knock')) return false;
    return playTap('knock', soft ? .42 : .60);
  };

  /* ---------- 吹泡泡的呼气声（2026-12-07，js/bubbles.js 用） ----------
     我按住吹气 / TA 吹一串时那一口「呼——」：白噪过长通滤成气声，包络是
     起息→稳住→收息的一口气（时长可调；按住吹时由 bubbles 一口接一口排）。
     2027-01-02：归 `bubble` 自己那一本账（用户：「没有单独关闭某些音效的功能」）——
     呼气与戳破同属吹泡泡声，开关只认 sounds.bubble.on，不再看 tap.on/音量/随天气；
     固定按 70% 基准（INTER_VOL），静音总闸与后台静默照旧拦。 */
  var blowLastAt = 0, blowLast = { at: 0, gain: 0, ms: 0 };
  XZ.sound.blow = function (gain, ms) {
    if (XZ.featOn && !XZ.featOn('sound')) return false;
    if (bgQuiet()) return false;
    if (XZ.sound.muted('inter')) return false;
    if (!interOn('bubble')) return false;
    blowLast = { at: Date.now(), gain: Math.max(.05, Math.min(1, Number(gain) || .5)), ms: Math.max(300, Math.min(2500, Number(ms) || 900)) };
    var g0 = blowLast.gain * INTER_VOL;
    if (!(g0 > 0)) return false;
    var c = ctx(), dest = tapDest();
    if (!c || !dest || c.state !== 'running') return false;
    if (Date.now() - blowLastAt < 90) return false;   /* 一口接一口的排由调用方管，这里只防叠 */
    blowLastAt = Date.now();
    var dur = blowLast.ms / 1000;
    try {
      var t = c.currentTime;
      var len = Math.floor(c.sampleRate * dur);
      var buf = c.createBuffer(1, len, c.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      var src = c.createBufferSource(), lp = c.createBiquadFilter(), g = c.createGain();
      src.buffer = buf;
      lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = .55;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, g0 * .42), t + .11);   /* 起息 */
      g.gain.setValueAtTime(Math.max(0.0002, g0 * .42), t + dur * .62);          /* 稳住一口气 */
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);                      /* 收息 */
      src.connect(lp); lp.connect(g); g.connect(dest);
      src.start(t); src.stop(t + dur + .02);
      return true;
    } catch (e) { return false; }
  };
  /* 量具探针：只记「想吹」这件事（闸里哪道拦掉不细分），读最后那次调用。 */
  XZ.sound.blowProbe = function () { return { at: blowLast.at, gain: blowLast.gain, ms: blowLast.ms }; };

  /* 吹泡泡的戳破声（2027-01-02 独立成账）：跟呼气同属 `bubble` 那一本，
     不看 btn tap 的开关/音量/随天气；固定 70% 基准，静音总闸与后台静默照拦。 */
  XZ.sound.bubblePop = function (gain) {
    if (XZ.featOn && !XZ.featOn('sound')) return false;
    if (bgQuiet() || XZ.sound.muted('inter')) return false;
    if (!interOn('bubble')) return false;
    var mul = gain == null ? 1 : Math.max(0, Math.min(2, Number(gain) || 0));
    return playTap('bubble', INTER_VOL * mul);
  };

  /* ---------- 飞吻的「啵」声（2026-12-24，js/sparks.js 的飞吻动画） ----------
     2027-01-02：归 `kiss` 自己那一本账，固定 70% 基准；静音总闸、后台静默照旧拦，
     不再看 tap.on/音量与「随天气」预设。 */
  var kissLastAt = 0, kissLastGain = 0, kissLastN = 0;
  XZ.sound.kiss = function (gain) {
    if (XZ.featOn && !XZ.featOn('sound')) return false;
    if (bgQuiet() || XZ.sound.muted('inter')) return false;
    if (!interOn('kiss')) return false;
    var g0 = INTER_VOL * (gain == null ? 1 : Math.max(0, Math.min(2, Number(gain) || 1)));
    if (!(g0 > 0)) return false;
    kissLastAt = Date.now();
    kissLastGain = Math.round(g0 * 100) / 100;
    kissLastN++;
    return playTap('kiss', g0);
  };
  XZ.sound.kissProbe = function () { return { at: kissLastAt, gain: kissLastGain, n: kissLastN }; };

  /* ---------- 揉精神体（2027-01-02，js/view-spirit.js 用） ----------
     在精神体页揉它时那一下木叩（原来是 tapVariant('wood', .18)，借按钮音的开关/音量）。
     现在归 `spirit` 自己那一本账，固定 70% 基准 × .18（与改前默认同响度），不再看 tap。 */
  XZ.sound.spiritPet = function (gain) {
    if (XZ.featOn && !XZ.featOn('sound')) return false;
    if (bgQuiet() || XZ.sound.muted('inter')) return false;
    if (!interOn('spirit')) return false;
    var mul = gain == null ? .18 : Math.max(0, Math.min(2, Number(gain) || 0));
    return playTap('wood', INTER_VOL * mul);
  };

  /* ---------- 一起解压（2027-01-02，js/calm.js / js/together.js 用） ----------
     擦玻璃、打雪仗等一起玩的玻璃／木叩／气泡声：原来借 tapVariant 走按钮音那一本，
     关按钮音会一起哑、选「随天气」还会被换掉。现在归 `calm` 自己那一本账，
     固定 70% 基准 × 传入 gain（与改前默认同响度），不吃 tap.on/音量/随天气。 */
  XZ.sound.calmTap = function (preset, gain) {
    if (XZ.featOn && !XZ.featOn('sound')) return false;
    if (bgQuiet() || XZ.sound.muted('inter')) return false;
    if (!interOn('calm')) return false;
    var mul = gain == null ? 1 : Math.max(0, Math.min(2, Number(gain) || 0));
    /* 'flip' 是原来打雪仗扔雪球借的纸声（cardSearch('flip')）：仍出短纸声，不落回 boing。 */
    if (preset === 'flip') {
      var c = ctx(), dest = tapDest();
      if (!c || !dest || c.state !== 'running') return false;
      try {
        cardPaper(c, dest, c.currentTime, 1800, .032 * INTER_VOL * mul, .12, .72);
        return true;
      } catch (e) { return false; }
    }
    return playTap(preset || 'glass', INTER_VOL * mul);
  };

  /* ---------- 翻字卡纸张音（2026-12-04） ----------
     联系人准备回复时翻的是字卡库，不是键盘：翻卡／抽卡／落地各用一枚短纸声。
     只走现有 AudioContext 与触点音总线，但有独立开关与音量；后台或静音时不排。
     kind 供量具探针读，不另存一份音频配置。 */
  var cardNoiseBuf = null, cardLastAt = 0, cardLastKind = '';
  function cardNoise(c) {
    if (cardNoiseBuf) return cardNoiseBuf;
    var len = Math.floor(c.sampleRate * 0.18);
    cardNoiseBuf = c.createBuffer(1, len, c.sampleRate);
    var d = cardNoiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
    return cardNoiseBuf;
  }
  function cardPaper(c, dest, at, freq, gain, dur, q) {
    var src = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
    src.buffer = cardNoise(c);
    bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q || 0.72;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(bp); bp.connect(g); g.connect(dest);
    src.start(at); src.stop(at + dur + 0.02);
  }
  function cardThump(c, dest, at, f0, f1, gain, dur) {
    var o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(f1, at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g); g.connect(dest); o.start(at); o.stop(at + dur + 0.02);
  }
  XZ.sound.cardSearch = function (kind, cid) {
    if (XZ.featOn && !XZ.featOn('sound')) return false;
    if (bgQuiet() || XZ.sound.muted('inter')) return false;
    var cfg = XZ.sound.cfg('cardSearch');
    if (!cfg || !cfg.on) return false;
    var vol = Math.max(0, Math.min(1.5, (Number(cfg.vol) || 0) / 100));
    if (!(vol > 0)) return false;
    var c = ctx(), dest = tapDest();
    if (!c || !dest || c.state !== 'running') return false;
    var now = Date.now();
    if (now - cardLastAt < 70) return false;
    cardLastAt = now; cardLastKind = kind || 'flip';
    var t = c.currentTime, scale = Math.min(1.5, vol);
    try {
      if (kind === 'lift') {
        cardPaper(c, dest, t, 1080, 0.04 * scale, 0.14, 0.68);
        cardThump(c, dest, t + 0.012, 190, 92, 0.016 * scale, 0.075);
      } else if (kind === 'pick') {
        cardPaper(c, dest, t, 1450, 0.05 * scale, 0.12, 0.72);
        cardThump(c, dest, t + 0.02, 540, 270, 0.025 * scale, 0.09);
      } else if (kind === 'land') {
        cardPaper(c, dest, t, 2850, 0.018 * scale, 0.1, 0.78);
        cardThump(c, dest, t + 0.018, 380, 180, 0.02 * scale, 0.085);
      } else if (kind === 'stuck') {
        cardPaper(c, dest, t, 820, 0.02 * scale, 0.1, 0.7);
        cardPaper(c, dest, t + 0.13, 1580, 0.03 * scale, 0.12, 0.72);
      } else {
        cardPaper(c, dest, t, 1800, 0.032 * scale, 0.12, 0.72);
      }
      return true;
    } catch (e) { return false; }
  };
  XZ.sound.cardSearchProbe = function () {
    var cfg = XZ.sound.cfg('cardSearch');
    return { kind: cardLastKind, at: cardLastAt, on: !!cfg.on, vol: cfg.vol };
  };

  /* ---------- 纸飞机声（2027-01-02，js/paper.js 用） ----------
     用户：「纸飞机触发没有音效」「没有单独关闭某些音效的功能」。
     原来平时 TA 折纸飞机飞过来那一路一声都不响，小游戏里则借翻字卡声的开关；
     现在纸飞机有自己的声音与独立开关 `sounds.paper.on`：
       · fly   —— TA 折的纸飞机从一侧掠过来：一段带一点颤的轻「呼——」
       · fold  —— 左右折成飞机 / 揉成团（折纸摩挲）
       · flip  —— 甩出去（短促纸声）
       · catch —— 接住纸条（纸面一扣）
       · stuck —— 揉皱
     只走现有 AudioContext 与触点音总线（软限幅），固定 70% 基准；静音总闸、
     后台静默、功能开关照拦；不吃 tap.on/音量/随天气。 */
  var paperLastAt = 0, paperLastKind = '', paperLastN = 0;
  XZ.sound.paper = function (kind) {
    if (XZ.featOn && !XZ.featOn('sound')) return false;
    if (bgQuiet() || XZ.sound.muted('inter')) return false;
    if (!interOn('paper')) return false;
    var c = ctx(), dest = tapDest();
    if (!c || !dest || c.state !== 'running') return false;
    var now = Date.now();
    if (now - paperLastAt < 55) return false;
    paperLastAt = now; paperLastKind = kind || 'fly'; paperLastN++;
    var t = c.currentTime, k = INTER_VOL;
    try {
      if (paperLastKind === 'fly') {
        /* 纸飞机掠过：一段噪声带通扫频（620→1900→900Hz），包络两头收、中间起，
           叠一层约 19Hz 的轻颤当纸面抖动；比翻字卡声长，飞过时听着是「呼——」而不是「嗒」。 */
        var dur = .46;
        var len = Math.floor(c.sampleRate * dur);
        var buf = c.createBuffer(1, len, c.sampleRate);
        var d = buf.getChannelData(0);
        for (var i = 0; i < len; i++) {
          var env = Math.sin(Math.PI * i / len);
          var flut = .72 + .28 * Math.sin(i / c.sampleRate * 6.2831853 * 19);
          d[i] = (Math.random() * 2 - 1) * env * flut;
        }
        var src = c.createBufferSource(); src.buffer = buf;
        var bp = c.createBiquadFilter();
        bp.type = 'bandpass'; bp.Q.value = .9;
        bp.frequency.setValueAtTime(620, t);
        bp.frequency.exponentialRampToValueAtTime(1900, t + .16);
        bp.frequency.exponentialRampToValueAtTime(900, t + dur);
        var g = c.createGain();
        g.gain.setValueAtTime(.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(.0002, .06 * k), t + .11);
        g.gain.exponentialRampToValueAtTime(.0001, t + dur);
        src.connect(bp); bp.connect(g); g.connect(dest);
        src.start(t); src.stop(t + dur + .02);
        src.onended = function () { try { src.disconnect(); bp.disconnect(); g.disconnect(); } catch (e) {} };
      } else if (paperLastKind === 'fold' || paperLastKind === 'stuck') {
        cardPaper(c, dest, t, 1500, .048 * k, .12, .7);
        cardPaper(c, dest, t + .06, 980, .03 * k, .10, .65);
      } else if (paperLastKind === 'catch' || paperLastKind === 'land') {
        cardPaper(c, dest, t, 2650, .022 * k, .10, .78);
        cardThump(c, dest, t + .015, 360, 175, .022 * k, .09);
      } else {
        cardPaper(c, dest, t, 1800, .042 * k, .12, .72);
        cardThump(c, dest, t + .01, 460, 220, .016 * k, .08);
      }
      return true;
    } catch (e) { return false; }
  };
  XZ.sound.paperProbe = function () {
    var cfg = XZ.sound.cfg('paper');
    return { kind: paperLastKind, at: paperLastAt, n: paperLastN, on: !!cfg.on };
  };

  /* ---------- 天气层的互动音（2026-11-28；2026-12-11 独立成账） ----------
     点雪花／雨滴／月亮／晴天那一记反馈。音色固定走「随天气」那一套——**不看用户给
     按钮音选了哪档**（选了木叩，踩雪声也不该变木叩）。
     2026-12-11 用户：「按钮声音和天气互动声音…没有分开，关一个就全部关了」：
     闸门从按钮音那本账挪到自己的 `wxTouch`（开关＋音量），不再看 tap.on/tap.vol，
     也不再因为天气底噪关着就回落到「弹一下」——它就是「手指碰到窗外时的那一声」，
     与底噪、按钮音三本账各管各的。静音总闸与后台静默照旧拦。 */
  XZ.sound.weatherTap = function (gain, type, kind) {
    if (XZ.featOn && !XZ.featOn('sound')) { wxTapRecord(false, 0, '', type); return false; }
    if (wxCfg().quiet) { wxTapRecord(false, 0, '', type); return false; }
    if (bgQuiet()) { wxTapRecord(false, 0, '', type); return false; }
    if (XZ.sound.muted('inter')) { wxTapRecord(false, 0, '', type); return false; }
    var cfg = XZ.sound.cfg('wxTouch');
    if (!cfg || !cfg.on) { wxTapRecord(false, 0, '', type); return false; }
    var g = tapVol(cfg) * (gain == null ? 1 : gain);
    if (!(g > 0)) { wxTapRecord(false, 0, '', type); return false; }
    /* 第二参＝天气面板「听一下这一档」指定的档位（不传＝放当前天气）；
       第三参＝点中的物件（moon／field／sun／wind／fog／drop…），同一场天气里也各有各的声。
       音量 0／这一类关着＝不响（自己的开关关掉不该由别的音来顶替）。 */
    var t = (type && WX_PRESET[type]) ? type : '';
    if (t) return wxTapAt(t, tapBoosted(g), t, kind);
    if (kind) return wxTapAt(wxTapKey(), tapBoosted(g), '', kind);
    return wxTapAt(wxTapKey(), tapBoosted(g), '', '');
  };

  /* 雷雨那一下的远低鸣（点雨中落点偶尔打闪时叠在后面的那半声）：
     60→38Hz 的短正弦，峰值极轻，听感是「胸腔里闷一下」而不是一声炸雷。
     2026-12-11：跟天气互动音同一本账（wxTouch 的开关）——它是「点窗外」的附加半声，
     不是按钮音，也不该被天气底噪那枚开关顶掉。 */
  XZ.sound.rumble = function (gain) {
    if (XZ.featOn && !XZ.featOn('sound')) return false;
    if (wxCfg().quiet) return false;
    if (bgQuiet()) return false;
    if (XZ.sound.muted('inter')) return false;
    var wc = XZ.sound.cfg('wxTouch');
    var vol = wc && wc.on ? tapVol(wc) : 0;
    if (!(vol > 0)) return false;          /* 音量 0 ＝这一类静音，也不能只漏出雷声 */
    var c = ctx(); if (!c) return false;
    /* 跟着天气互动音量一起放大／收小；70%（出厂）时与改前同响度。 */
    var k = Math.max(.05, Math.min(1, Number(gain) || .55)) * (vol / .7);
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

  /* ---------- TA 那一脚（2026-12-05，js/calm.js「一起踩雪」） ----------
     你踩雪／踩雨丝时 TA 跟着踩的那一声：比你的那记更低更钝（WX_TAP_KIND 的 tasnow／tawet），
     从左边来（TA 的气泡在左边那一侧）。
     2026-12-11：闸门跟 weatherTap 一起挪到 wxTouch（开关＋音量），不再看按钮音，
     也不再因为天气底噪关着就换成「弹一下」——TA 踩的就是雪，没有雪声时宁可不响。
     `same`＝跟你踩到同一颗时的叠声，仍只在天气那路给。 */
  XZ.sound.taStep = function (wet, same) {
    if (XZ.featOn && !XZ.featOn('sound')) return false;
    if (wxCfg().quiet) return false;
    if (bgQuiet() || XZ.sound.muted('inter')) return false;
    var cfg = XZ.sound.cfg('wxTouch');
    if (!cfg || !cfg.on) return false;
    var c = ctx(); if (!c) return false;
    var g = tapVol(cfg) * .82;
    if (!(g > 0)) return false;
    var dest = tapDest() || c.destination;
    var t = wxTapKey(), kd = wet ? 'tawet' : 'tasnow';
    var mul = Math.max(0, Math.min(3, tapBoosted(g))) * WX_TAP_MUL;
    var ok = wxShot(t, dest, mul, null, kd, -.45);
    if (ok && same) {
      wxShot(t, dest, mul * .7, null, '', -.1);
      setTimeout(function () { wxShot(t, dest, mul * .85, null, kd, -.25); }, 35);
    }
    return !!ok;
  };

  /* ---------- 擦玻璃的那一声（2026-12-05，js/calm.js「擦玻璃」） ----------
     雾玻璃：一小段噪声过低通＋带通（约 900Hz）：抹布蹭过磨砂玻璃的「沙——」。
     雪玻璃（kind='snow'）：抬到 2kHz 一带、收短，是擦雪的碎响（不是同一段声音换个音量）。
     vel＝指速（px/ms），快的重一点、慢的轻一点；这里限频 78ms 一记——连着抹
     听起来是一段，不是一串点。仍是点了才响：不擦不响、后台不响。
     2027-01-02：归「一起解压」`calm` 自己那一本账（不再看天气互动音 wxTouch）；
     天气页 quiet 仍一起静音（天气页「关闭声音」＝这一套全停），静音总闸与后台静默照拦。
     播完自断连，不建循环、不碰 amb。 */
  var calmWipeAt = 0;
  XZ.sound.calmWipe = function (vel, kind) {
    if (XZ.featOn && !XZ.featOn('sound')) return false;
    if (wxCfg().quiet) return false;
    if (bgQuiet() || XZ.sound.muted('inter')) return false;
    if (!interOn('calm')) return false;
    var now = Date.now();
    if (now - calmWipeAt < 78) return false;
    var c = ctx(); if (!c) return false;
    var k = tapBoosted(INTER_VOL) * WX_TAP_MUL;
    if (!(k > 0)) return false;
    var snow = kind === 'snow';
    var v = Math.max(0, Math.min(1, (Number(vel) || 0) / 1.2));
    try {
      var t0 = c.currentTime, dur = snow ? .10 : .13;
      var len = Math.floor(c.sampleRate * dur);
      var buf = c.createBuffer(1, len, c.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      var src = c.createBufferSource(); src.buffer = buf;
      var lp = c.createBiquadFilter();
      lp.type = snow ? 'highpass' : 'lowpass';
      lp.frequency.value = snow ? 1500 : 560; lp.Q.value = snow ? .7 : .4;
      var bp = c.createBiquadFilter(); bp.type = 'bandpass';
      bp.frequency.value = snow ? 2400 : 900; bp.Q.value = snow ? .8 : .5;
      var g = c.createGain();
      var peak = Math.min(.16, .022 * k * (.4 + .6 * v)) * (snow ? .86 : 1);
      g.gain.setValueAtTime(.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + (snow ? .02 : .035));
      g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
      var dest = tapDest() || c.destination;
      src.connect(lp); lp.connect(bp); bp.connect(g); g.connect(dest);
      src.start(t0); src.stop(t0 + dur + .02);
      src.onended = function () { try { src.disconnect(); lp.disconnect(); bp.disconnect(); g.disconnect(); } catch (e) {} };
      calmWipeAt = now;
      return true;
    } catch (e) { return false; }
  };

  /* ---------- 揉一揉（2026-12-05，#/rua 那一页） ----------
     用户：「现在rua没什么声音啊」——原来只有每 26px 一记 wood（.18）与呼噜时一记气泡，
     手机上几乎是哑的。这一族三声都走触点音总线，静音总闸／后台静默照拦。
     2026-12-11：从前借按钮音那本账（tap.on 与音量滑杆），关掉「点按按钮」就一起哑；
     现在有自己的开关 `sounds.rua.on`，增益固定用原出厂 70%（不加音量格，听感不变）。
     仍**不吃「随天气」**：揉毛的动静跟天气无关，别让它被换成雨声/雪声。
       · petRub(vel)：手掌蹭过毛的「簌」，限频 80ms——连着揉是一段，不是一串点；
       · petPurr(deep)：1.5 秒的低频呼噜（52/78Hz 叠一层 24Hz 的颤），趴下之后更低更长；
       · petPat()：摸头的一记很软的闷响（比木叩圆）。 */
  var PET_VOL = .7;
  var petRubAt = 0;
  XZ.sound.petRub = function (vel) {
    if (XZ.featOn && !XZ.featOn('sound')) return false;
    if (XZ.sound.muted('inter') || bgQuiet()) return false;
    if (!interOn('rua')) return false;
    var now = Date.now();
    if (now - petRubAt < 80) return false;
    var c = ctx(); if (!c) return false;
    var k = tapBoosted(PET_VOL);
    if (!(k > 0)) return false;
    var v = Math.max(0, Math.min(1, (Number(vel) || 0) / 1.4));
    try {
      var t0 = c.currentTime, dur = .11;
      var len = Math.floor(c.sampleRate * dur);
      var buf = c.createBuffer(1, len, c.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.5);
      var src = c.createBufferSource(); src.buffer = buf;
      /* 2026-12-06（用户：「声音特别小」）：链条原来是 lowpass(760~1280) → bandpass(1400~2300)，
         带通中心在低通截止之上，噪声能量被砍掉一层；峰值又只有 .030*k（约 .02），
         比按钮音（wood 一记 .42*k）低了二十多倍。现在改成 highpass 去闷 + 带通取「簌」，
         峰值抬到 .30*k 一档，手机外放才听得见。 */
      var hp = c.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = 360; hp.Q.value = .6;
      var bp = c.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 1500 + 900 * v; bp.Q.value = .7;
      var g = c.createGain();
      var peak = Math.min(.62, .42 * k * (.34 + .66 * v));
      g.gain.setValueAtTime(.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + .022);
      g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
      var dest = tapDest() || c.destination;
      src.connect(hp); hp.connect(bp); bp.connect(g); g.connect(dest);
      src.start(t0); src.stop(t0 + dur + .02);
      src.onended = function () { try { src.disconnect(); hp.disconnect(); bp.disconnect(); g.disconnect(); } catch (e) {} };
      petRubAt = now;
      return true;
    } catch (e) { return false; }
  };
  /* 呼噜：几个低频振荡（基频＋二/三/四次泛音）过低通，再用一枚 22~24Hz 的 LFO 抖它的
     音量——听起来是喉咙里那串「咕噜咕噜」，不是一条正弦长音。deep＝已经趴下了（更低、更长）。
     2026-12-06（用户：「声音特别小」）：基频原先是 44/52Hz，低于手机外放能放出来的下限，
     等于只剩一点闷响；峰值 .085*k 又只有按钮音的五分之一。现在基频抬到 96/112Hz
     （泛音落在 200~450Hz，小喇叭才发得出来），峰值抬到 .26*k。 */
  XZ.sound.petPurr = function (deep) {
    if (XZ.featOn && !XZ.featOn('sound')) return false;
    if (XZ.sound.muted('inter') || bgQuiet()) return false;
    if (!interOn('rua')) return false;
    var c = ctx(); if (!c) return false;
    var k = tapBoosted(PET_VOL);
    if (!(k > 0)) return false;
    try {
      var t0 = c.currentTime + .01, dur = deep ? 1.9 : 1.5;
      var base = deep ? 96 : 112;
      var out = c.createGain();
      var peak = Math.min(.5, .22 * k);
      out.gain.setValueAtTime(.0001, t0);
      out.gain.linearRampToValueAtTime(peak, t0 + .20);
      out.gain.setValueAtTime(peak, t0 + dur - .42);
      out.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
      var lp = c.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = deep ? 760 : 900; lp.Q.value = .9;
      var o1 = c.createOscillator(); o1.type = 'sine'; o1.frequency.value = base;
      var o2 = c.createOscillator(); o2.type = 'triangle'; o2.frequency.value = base * 2;
      var o2g = c.createGain(); o2g.gain.value = .50;
      var o3 = c.createOscillator(); o3.type = 'sine'; o3.frequency.value = base * 3.1;
      var o3g = c.createGain(); o3g.gain.value = .22;
      var o4 = c.createOscillator(); o4.type = 'sine'; o4.frequency.value = base * 4.2;
      var o4g = c.createGain(); o4g.gain.value = .12;
      var lfo = c.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = deep ? 21 : 24;
      var lfoG = c.createGain(); lfoG.gain.value = .40;
      var amp = c.createGain(); amp.gain.value = .60;
      lfo.connect(lfoG); lfoG.connect(amp.gain);
      o1.connect(amp); o2.connect(o2g); o2g.connect(amp);
      o3.connect(o3g); o3g.connect(amp); o4.connect(o4g); o4g.connect(amp);
      amp.connect(lp); lp.connect(out); out.connect(tapDest() || c.destination);
      var nodes = [o1, o2, o3, o4, lfo];
      nodes.forEach(function (o) { o.start(t0); o.stop(t0 + dur + .05); });
      o1.onended = function () {
        try {
          nodes.forEach(function (o) { o.disconnect(); });
          o2g.disconnect(); o3g.disconnect(); o4g.disconnect(); lfoG.disconnect();
          amp.disconnect(); lp.disconnect(); out.disconnect();
        } catch (e) {}
      };
      return true;
    } catch (e) { return false; }
  };
  /* 摸头：一记很软的闷响（240→150Hz，加一点二次泛音给小喇叭撑住），比 wood 圆、收得快。 */
  XZ.sound.petPat = function () {
    if (XZ.featOn && !XZ.featOn('sound')) return false;
    if (XZ.sound.muted('inter') || bgQuiet()) return false;
    if (!interOn('rua')) return false;
    var c = ctx(); if (!c) return false;
    var k = tapBoosted(PET_VOL);
    if (!(k > 0)) return false;
    try {
      var t0 = c.currentTime, o = c.createOscillator(), g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(240, t0);
      o.frequency.exponentialRampToValueAtTime(150, t0 + .12);
      var o2 = c.createOscillator(), o2g = c.createGain();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(480, t0);
      o2.frequency.exponentialRampToValueAtTime(300, t0 + .12);
      o2g.gain.value = .22;
      /* 2026-12-06：峰值 .058*k（约 .07）同样只有按钮音的一成多，抬到 .30*k 一档。 */
      g.gain.setValueAtTime(.0001, t0);
      g.gain.linearRampToValueAtTime(Math.min(.6, .30 * k), t0 + .012);
      g.gain.exponentialRampToValueAtTime(.0001, t0 + .15);
      o.connect(g); o2.connect(o2g); o2g.connect(g); g.connect(tapDest() || c.destination);
      o.start(t0); o.stop(t0 + .16); o2.start(t0); o2.stop(t0 + .16);
      o.onended = function () { try { o.disconnect(); o2.disconnect(); o2g.disconnect(); g.disconnect(); } catch (e) {} };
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
    if (XZ.featOn && !XZ.featOn('sound')) return false;
    XZ.sound.ringStop();
    if (XZ.sound.muted('ring')) return false;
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
      playSeq(cfg.preset, null, true);   /* 铃声不受后台静默闸管：那一通要听得见 */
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
      muteScopes: muteScopeRead(),
      anyMuted: XZ.sound.anyMuted(),
      customReady: KEYS.filter(function (k) { return !!customUrl[k]; }),
      ctx: actx ? String(actx.state || '') : 'none',
      last: lastPlay.key, ringOn: !!(ringTimer || ringAudio),
      /* 随天气触点音：现在跟随的档与最近一发是否真响，量具不必去钩 AudioContext。 */
      wxTapKey: wxTapKey(), wxTap: JSON.parse(JSON.stringify(wxTapLast)),
      wxTapFlair: wxFlairName(wxTapKey()),
      /* 触点音音量的口径与总线（2026-12-01）：量具据此判「100 以上也能拖」与软限幅在不在。 */
      volMax: TAP_VOL_MAX, tapBus: !!tapBus,
      customTapBuf: !!customBuf.tap
    };
  };

})();
