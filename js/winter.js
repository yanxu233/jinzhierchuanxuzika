/* ===========================================================
   序字卡 · 天气（js/winter.js）
   ------------------------------------------------------------
   只干一件事：在 .app 里挂一层「窗外」。
     rain          ── 云 ＋ 细雨
     snow          ── 雪岭(上) ＋ 雪地反光(下) ＋ 飘雪(满幅)
     flake（小雪） ── 同一场雪，只几片，落得更慢
   这一层夹在「body 的底色」和「玻璃卡片」之间：
   卡片有 backdrop-filter，会把雪再模糊一次，才像隔着一层窗。

   ⚠ 2026-11-21 天气从「季节开关」长成可换的几档：
      雨 / 雪 / 小雪，出口在侧边栏底部那枚天气钮（XZ.openWeather）。
      雪与小雪带冬天那套底色（data-season="winter"）；雨只落雨，不换底色。
      节奏一律求稳求静：同一档里时长只在小范围浮动，不忽快忽慢。

   ⚠ 2026-11-19 霜角（右下那枚冰花）撤下：它是一枝枝状冰花，13% 落在
      浅底色上被读成「一块莫名其妙的灰色印记」（用户圈图直问）。
      与 fiber.jpg 那滴墨同一课——页面上不放「一团东西」。
   ============================================================ */
(function () {
  'use strict';
  var XZ = window.XZ;

  /* 天气档位。'none' 就是收掉这一层。
     sleet＝雨夹雪，fog＝薄雾，glow＝雪光（雪停后的返光，夜里最亮）。
     2026-11-26 又添四档：storm＝雷雨（云＋细雨＋极慢的远光，不闪白）、
     wind＝大风（长而慢的风线）、afterrain＝雨后（几粒水珠）、clear＝晴天（一团暖光）。
     这四档跟雨／薄雾同族，不带冬天底色。 */
  var TYPES = ['none', 'rain', 'sleet', 'snow', 'flake', 'fog', 'glow',
    'storm', 'wind', 'afterrain', 'clear'];

  /* 雪花形：遮罩地址**只在 CSS 里写一次**（css/winter.css 的 .flake、
     css/muse.css 的 .lk-snowwin i，同一张 ornate）。
     ⚠ 2026-11-19：别再把 --art 内联进 style —— 内联里的相对 URL
       各浏览器解析基准不一致（有的按文档地址），部署在子目录时会 404，
       遮罩全透明＝屏上一片雪都没有，症状就是「雪花开关点了没反应」。
     这里只管尺寸、透明度、节奏这些纯数值。 */
  function night() {
    return document.documentElement.getAttribute('data-theme') === 'night';
  }

  /* 系统「减少动画」开着时也照常飘——这层天气是氛围本体，定住＝开关点了没反应
     （Windows 关掉「动画效果」就命中这条，用户报的是「切换天气还是没有动画」）。
     只把节奏放慢一档；CSS 那边只让出 will-change，不再停 animation。 */
  function calm() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch (e) { return false; }
  }

  /* ---------- 自动模式（2026-12-18）----------
     三态互斥，从根上避免「跟着真实天气」与「昼夜联动」两个自动源互相同步 settings.weather
     打架：manual 手动（出厂）/ real 跟着窗外的天 / daynight 昼夜。
     自动档是**派生**出来的，不写回 weather——用户手动档原样留着，切回 manual 立刻回来。 */
  function autoMode() {
    var s = XZ.data && XZ.data.settings;
    var m = s && s.wxAuto;
    return (m === 'real' || m === 'daynight') ? m : 'manual';
  }
  /* Open-Meteo weather_code → 本仓档位。不认识的码返回 ''＝不换档，别乱动。 */
  function codeToWeather(code) {
    var c = Number(code);
    /* Open-Meteo 的 code 合法区间 0~99；野值（老档/脏数据）不换档，别把 999 读成雷雨。 */
    if (!isFinite(c) || c < 0 || c > 99) return '';
    if (c === 0 || c === 1) return 'clear';
    if (c === 2 || c === 3 || c === 45 || c === 48) return 'fog';
    if (c >= 51 && c <= 67) return 'rain';
    if (c >= 71 && c <= 77) return 'snow';
    if (c >= 80 && c <= 82) return 'rain';
    if (c === 85 || c === 86) return 'flake';
    if (c >= 95) return 'storm';
    return '';
  }
  function current() {
    var s = XZ.data && XZ.data.settings;
    if (!s) return 'none';
    var mode = autoMode();
    if (mode === 'daynight') return night() ? 'glow' : 'clear';
    if (mode === 'real') {
      var rt = s.wxRealType;
      if (rt && TYPES.indexOf(rt) >= 0) return rt;
      /* 还没拉到真实天气：先按手动档显示，拉到再换 */
    }
    if (s.weather && TYPES.indexOf(s.weather) >= 0) return s.weather;
    /* 老存档没有 weather：沿用原来的 season 开关 */
    return s.season === 'none' ? 'none' : 'snow';
  }

  /* 带冬天底色的几档：雪、小雪、雨夹雪、雪光。
     雨、薄雾与新增的雷雨／大风／雨后／晴天只落天气，不换整页底色。 */
  function winterish(t) { return t === 'snow' || t === 'flake' || t === 'sleet' || t === 'glow'; }
  function snowpiece(t) { return t === 'snow' || t === 'flake'; }

  /* 雪色两档（2026-12-01）：'ice'＝冰蓝（默认，老存档没有这个字段也是它）、
     'white'＝白。只换颜色不换形状——--snow 那枚变量在 css/winter.css 里
     由 html[data-snowcolor="white"] 覆盖，这里只管把属性挂上/摘下。 */
  function snowColor() {
    var s = XZ.data && XZ.data.settings;
    return (s && s.snowColor === 'white') ? 'white' : 'ice';
  }
  function setSnowColor(v) {
    if (!XZ.data || !XZ.data.settings) return;
    XZ.data.settings.snowColor = (v === 'white') ? 'white' : 'ice';
    if (XZ.save) XZ.save();
    paintSnowColor();
    try { document.dispatchEvent(new CustomEvent('xz:weather')); } catch (e) {}
  }
  function paintSnowColor() {
    if (snowColor() === 'white') document.documentElement.setAttribute('data-snowcolor', 'white');
    else document.documentElement.removeAttribute('data-snowcolor');
  }

  /* 每一档的件数。求稳求静：雪不多到糊屏，雨不密到吵眼。 */
  /* 2026-12-31：雪花件数收两成（16→12 / 10→8 等）——每片都是一枚带遮罩、投影与
     逐帧动画的独立节点，手机高刷屏上 20 枚同转就是主线程持续重算样式。少几片
     仍是满屏飘雪，密度变化肉眼几乎看不出来，交互帧率稳得多。 */
  function dotCount(t) {
    if (!night() || !snowpiece(t)) return 0;
    return t === 'snow' ? 10 : 7;
  }
  function flakeCount(t) {
    if (t === 'snow') return night() ? 8 : 12;
    if (t === 'flake') return night() ? 5 : 7;      /* 小雪：只几片 */
    if (t === 'sleet') return night() ? 4 : 5;      /* 雨夹雪：雪只作陪 */
    return 0;
  }
  function rainCount(t) {
    if (t === 'rain') return night() ? 18 : 22;
    if (t === 'sleet') return night() ? 10 : 12;
    if (t === 'storm') return night() ? 26 : 32;   /* 雷雨比雨密一点，仍不糊屏 */
    return 0;
  }
  /* 大风：几根又长又慢的风线，复用 .rainfall 那一套，只把长度与时长拉开。
     「不快不密」照旧——风是慢慢过去的，不是被吹成一片雨。 */
  function windCount(t) { return t === 'wind' ? (night() ? 7 : 9) : 0; }

  function dot() {
    var s = (1.2 + Math.random() * 1.6).toFixed(2);
    var d = (12 + Math.random() * 4).toFixed(1);
    var dl = (-Math.random() * 22).toFixed(1);
    var x = Math.round(Math.random() * 40 - 20);
    var o = (0.30 + Math.random() * 0.28).toFixed(2);
    return '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;' +
      '--s:' + s + 'px;--d:' + d + 's;--dl:' + dl + 's;--x:' + x + 'px;--o:' + o + '"></i>';
  }

  function flake(t) {
    /* 雪花规格：
       ① 形状只用一种（三种不同花纹混着飘＝花，
          看着像贴纸不像雪，而且缩到十几像素时另外两种糊成一坨）；
       ② 尺寸 14~28px——**下限不能再小**：再小枝就碎了，
          碎出来是一圈点，看着像虚线不像雪花；
       ③ 下雪 16 片、小雪 9 片、雨夹雪 6 片；时长只在小范围浮动，
          飘得匀、不忽快忽慢。 */
    var light = t !== 'snow';
    var w = (light ? 14 + Math.random() * 10 : 15 + Math.random() * 13).toFixed(1);
    var d = (light ? 32 + Math.random() * 6 : 24 + Math.random() * 4).toFixed(1);
    var dl = (-Math.random() * (light ? 28 : 20)).toFixed(1);
    var x = Math.round(Math.random() * (light ? 24 : 52) - (light ? 12 : 26));
    var o = (light ? 0.42 + Math.random() * 0.20 : 0.50 + Math.random() * 0.22).toFixed(2);
    /* 减少动画：照常飘，只是慢一档——定住就等于「切换天气没动画」。 */
    if (calm()) {
      return '<i class="flake" style="left:' + (Math.random() * 100).toFixed(1) + '%;' +
        '--w:' + w + 'px;--d:' + (d * 1.25).toFixed(1) + 's;--dl:' + dl + 's;--x:' + x + 'px;--o:' + o + '"></i>';
    }
    return '<i class="flake" style="left:' + (Math.random() * 100).toFixed(1) + '%;' +
      '--w:' + w + 'px;--d:' + d + 's;--dl:' + dl + 's;--x:' + x + 'px;--o:' + o + '"></i>';
  }

  function drop(t) {
    /* 细雨：一根根短发丝，不是水柱。
       时长 4.6~5.6s、水平只偏 ±4px——像慢慢落，不像被风刮。
       雷雨的雨丝略长一点，仍是同一支笔，不另画一套。 */
    var h = (t === 'storm' ? 18 + Math.random() * 16 : 14 + Math.random() * 12).toFixed(0);
    var w = (0.7 + Math.random() * 0.5).toFixed(2);
    var d = (4.6 + Math.random() * 1.0).toFixed(1);
    var dl = (-Math.random() * 5).toFixed(1);
    var x = Math.round(Math.random() * 8 - 4);
    var o = (0.26 + Math.random() * 0.18).toFixed(2);
    if (calm()) {
      return '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;' +
        '--h:' + h + 'px;--w:' + w + 'px;--d:' + (d * 1.25).toFixed(1) + 's;--dl:' + dl + 's;--x:' + x + 'px;--o:' + o + '"></i>';
    }
    return '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;' +
      '--h:' + h + 'px;--w:' + w + 'px;--d:' + d + 's;--dl:' + dl + 's;--x:' + x + 'px;--o:' + o + '"></i>';
  }

  /* 大风的一根风线：长短在 60~110px，走得比雨慢一倍多，只偏 ±9px。 */
  function streak() {
    var h = (60 + Math.random() * 50).toFixed(0);
    var w = (0.6 + Math.random() * 0.4).toFixed(2);
    var d = (9 + Math.random() * 4).toFixed(1);
    var dl = (-Math.random() * 8).toFixed(1);
    var x = Math.round(Math.random() * 18 - 9);
    var o = (0.12 + Math.random() * 0.10).toFixed(2);
    if (calm()) {
      return '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;' +
        '--h:' + h + 'px;--w:' + w + 'px;--d:' + (d * 1.25).toFixed(1) + 's;--dl:' + dl + 's;--x:' + x + 'px;--o:' + o + '"></i>';
    }
    return '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;' +
      '--h:' + h + 'px;--w:' + w + 'px;--d:' + d + 's;--dl:' + dl + 's;--x:' + x + 'px;--o:' + o + '"></i>';
  }

  /* 天气面板里那扇小窗（XZ.season.preview）：面板是整页不透明的，
     外面的天气在它背后，换一档当场看不见。这几片就是「窗外」的缩样，
     跟外面同一套形状与节奏——预览不能骗人。 */
  function preview(type) {
    type = type || current();
    if (type === 'none') return '<div class="wx-sky" data-wx="none"></div>';
    if (type === 'fog') {
      return '<div class="wx-sky" data-wx="fog">' +
        '<span class="wx-fogband"></span><span class="wx-fogband"></span><span class="wx-fogband"></span>' +
        '</div>';
    }
    if (type === 'glow') {
      return '<div class="wx-sky" data-wx="glow"><span class="wx-glow"></span><span class="wx-reflect"></span></div>';
    }
    if (type === 'clear') {
      return '<div class="wx-sky" data-wx="clear"><span class="wx-warm"></span></div>';
    }
    if (type === 'afterrain') {
      return '<div class="wx-sky" data-wx="afterrain">' +
        '<span class="wx-fogband"></span><span class="wx-drop"></span><span class="wx-drop"></span>' +
        '</div>';
    }
    if (type === 'wind') {
      var gusts = '';
      for (var g = 0; g < 4; g++) {
        gusts += '<i class="wx-wind" style="top:' + (12 + g * 21) + '%;' +
          '--w:' + (54 + (g % 3) * 12) + 'px;--d:' + (6 + g * .8).toFixed(1) + 's;' +
          '--dl:' + (-(g * 1.3)).toFixed(1) + 's;--o:' + (0.32 + (g % 2) * .10).toFixed(2) + '"></i>';
      }
      return '<div class="wx-sky" data-wx="wind">' + gusts + '</div>';
    }
    var seeds = type === 'flake'
      ? [[12, 12], [31, 44], [56, 20], [78, 58]]
      : [[8, 10], [24, 46], [40, 20], [57, 58], [74, 28], [90, 64]];
    var out = '';
    for (var i = 0; i < seeds.length; i++) {
      var isRain = type === 'rain' || type === 'storm' || (type === 'sleet' && i % 2 === 0);
      if (isRain) {
        out += '<i class="wx-rain" style="left:' + seeds[i][0] + '%;top:' + seeds[i][1] + '%;' +
          '--h:' + (7 + (i % 3) * 2) + 'px;--w:1px;' +
          '--d:' + (3.8 + (i % 4) * 0.35).toFixed(2) + 's;' +
          '--dl:' + (-(i * 0.7)).toFixed(1) + 's;' +
          '--o:' + (0.48 + (i % 3) * 0.08).toFixed(2) + '"></i>';
      } else {
        out += '<i class="wx-snow" style="left:' + seeds[i][0] + '%;top:' + seeds[i][1] + '%;' +
          '--w:' + (10 + (i % 3) * 2) + 'px;' +
          '--d:' + (7.5 + (i % 4) * 0.8).toFixed(1) + 's;' +
          '--dl:' + (-(i * 0.9)).toFixed(1) + 's;' +
          '--o:' + (0.62 + (i % 3) * 0.08).toFixed(2) + '"></i>';
      }
    }
    return '<div class="wx-sky" data-wx="' + type + '">' + out +
      (type === 'storm' ? '<span class="wx-rumble"></span>' : '') + '</div>';
  }

  /* 聊天页自己有背景图，氛围层留在 .app 里会被整张盖住。
     放进 .cx 后仍低于消息（.vbody z-index:1）与底栏，但高于页面背景。
     ⚠ 2026-12-04（iPhone 15 Pro Max：「切功能页／打开信都不顺畅地闪一下」）：
     搬动＝removeChild＋insertBefore，浏览器会把子树里的 CSS 动画**从头重启**——
     探针（_scratch/xz_atmo_move_probe.cjs）量到一片雪的 animation.currentTime
     从 1483ms 直接变 0，整片雪同时跳回起点，屏幕上就是闪一下。
     搬之前把每个动画的 currentTime 按「元素＋动画名」抄下来，插好之后写回
     新的动画对象上（元素还是同一批，只是动画被重建）。这样切页只是换宿主，
     雪的相位不断。别改成 clone／重建 DOM：那会丢相位也丢事件。 */
  function moveKeepPhase(atmo, host) {
    if (!host || atmo.parentNode === host) return;
    var saved = [];
    try {
      atmo.getAnimations({ subtree: true }).forEach(function (a) {
        var t = a.effect && a.effect.target;
        var ct = a.currentTime;
        if (!t || ct == null || !isFinite(ct)) return;
        saved.push({ el: t, n: a.animationName || '', t: ct });
      });
    } catch (e) { saved = []; }
    host.insertBefore(atmo, host.firstChild);
    if (!saved.length) return;
    try {
      atmo.getAnimations({ subtree: true }).forEach(function (a) {
        var t = a.effect && a.effect.target;
        var n = a.animationName || '';
        for (var i = 0; i < saved.length; i++) {
          if (saved[i].el === t && saved[i].n === n) {
            try { a.currentTime = saved[i].t; } catch (e) {}
            saved.splice(i, 1);
            break;
          }
        }
      });
    } catch (e) {}
  }
  /* 真正的聊天页那一层：美化设置里的真样张/预览克隆也带 .view.cx，
     只能认 stage 的直接子节点，别把天气层搬进预览克隆里被她一起丢掉。 */
  function realChatView() {
    return document.querySelector('#stage > .view.cx');
  }
  function pageHidden() {
    try {
      if (XZ.native && XZ.native.available && typeof XZ.native.isForeground === 'function'
          && XZ.native.isForeground()) return false;
    } catch (e) {}
    return !!document.hidden;
  }
  function rehome(toApp) {
    var atmo = document.querySelector('.atmo');
    if (!atmo) return null;
    var chat = toApp ? null : realChatView();
    var host = chat || document.getElementById('app');
    moveKeepPhase(atmo, host);
    return atmo;
  }

  function ensure(t, force) {
    var app = document.getElementById('app');
    if (!app) return null;
    var atmo = document.querySelector('.atmo');
    /* force＝换档时要另建一层做交叉淡入淡出，不能把旧层 rehome 了事。
       新层插在最前，document.querySelector('.atmo') 从此拿到新层，交互/rehome 都跟着走。 */
    if (atmo && !force) return rehome();
    var body = '', i;
    if (t === 'rain' || t === 'sleet' || t === 'storm') {
      var drops = '', sleetFlakes = '';
      for (i = 0; i < rainCount(t); i++) drops += drop(t);
      for (i = 0; i < flakeCount(t); i++) sleetFlakes += flake(t);
      body =
        (t === 'sleet'
          ? '<div class="atmo-cloud"></div><div class="atmo-cold"></div><div class="atmo-snowfield"></div>'
          : '<div class="atmo-cloud"></div>') +
        '<div class="rainfall">' + drops + '</div>' +
        (t === 'storm' ? '<div class="atmo-rumble"></div>' : '') +
        (sleetFlakes ? '<div class="flakes">' + sleetFlakes + '</div>' : '');
    } else if (t === 'wind') {
      var gusts = '';
      for (i = 0; i < windCount(t); i++) gusts += streak();
      body = '<div class="atmo-windveil"></div><div class="rainfall">' + gusts + '</div>';
    } else if (snowpiece(t)) {
      var dots = '', flakes = '';
      for (i = 0; i < dotCount(t); i++) dots += dot();
      for (i = 0; i < flakeCount(t); i++) flakes += flake(t);
      /* 远山雾不放进来：那三张画是纸本设色，放大到屏幕上当背景只会变成一团污渍。
         雾留在提案页里展示；主站只留「雪岭 + 雪地反光 + 屋里的东西」。 */
      body =
        '<div class="atmo-window"></div>' +
        '<div class="atmo-cold"></div>' +
        '<div class="atmo-snowfield"></div>' +
        (dots ? '<div class="snowfall">' + dots + '</div>' : '') +
        '<div class="flakes">' + flakes + '</div>';
    } else if (t === 'fog') {
      /* 薄雾只铺一层极慢的灰纱，不挂颗粒：安静到几乎只是「底亮了一档」。 */
      body = '<div class="atmo-fog"></div>';
    } else if (t === 'glow') {
      /* 雪光＝雪停后的那一层返光。白天只有冬天那套底色与雪地；
         月晕只在夜色里亮（.atmo-moon 的显示交给 CSS）。 */
      body =
        '<div class="atmo-window"></div>' +
        '<div class="atmo-cold"></div>' +
        '<div class="atmo-snowfield"></div>' +
        '<div class="atmo-moon"></div>';
    } else if (t === 'afterrain') {
      /* 雨后：比薄雾还淡的一层水汽，玻璃上几粒慢慢滑的水珠。 */
      body = '<div class="atmo-fog atmo-fog--thin"></div><div class="atmo-drops"></div>';
    } else if (t === 'clear') {
      /* 晴天与「停」的分界就是这一团很淡的暖光；不放任何粒子。 */
      body = '<div class="atmo-warm"></div>';
    }
    atmo = document.createElement('div');
    atmo.className = 'atmo';
    atmo.setAttribute('aria-hidden', 'true');
    atmo.innerHTML = body;
    var host = realChatView() || app;
    host.insertBefore(atmo, host.firstChild);
    return atmo;
  }

  function dropLayer() {
    /* 交叉淡入淡出期间可能同时有两层 `.atmo`（一层在退场、一层在进场）；
       拆层必须一次拆干净，否则换档连点会攒出好几层雪。 */
    var all = document.querySelectorAll('.atmo');
    for (var i = 0; i < all.length; i++) {
      if (all[i].parentNode) all[i].parentNode.removeChild(all[i]);
    }
  }

  /* ---------- 天气层点一下：一记天气音 ＋ 一小圈反馈（2026-11-28） ----------
     用户口径：先是「点击屏幕上的雪花要有互动音效」，接着说「还有别的天气可以做什么」，
     拍板做**雪／雨（含雷雨、雨夹雪、雨后）／雪光／晴天**四族。

     为什么按几何判命中：这层是背景——`.atmo` 自身 pointer-events:none，还压在 `.vbody`
     下面，粒子永远收不到 click。按下时量实时 rect（含 CSS transform 的落点），
     落进 26px 就算点中最近的那一颗；雨丝很细（1px 宽），同样是「离线心 26px 内」。
     雪光那枚月亮是整幅大小的渐变层（`inset:0`），按**同一套几何**算椭圆命中：
     光晕是 `radial-gradient(40% 32% at 74% 6%)`，落点在这个椭圆里就算点中月亮；
     白天没有月亮，退到雪地上那圈返光（`.atmo-snowfield` 的 rect）。
     晴天那层 `.atmo-warm` 铺满整幅，点空白处就是「点了一下那团光」。

     音：`XZ.sound.weatherTap()`——固定走「随天气」那套音色（雨 2600Hz／雪 1700Hz 颗粒／
     晴天 3200Hz），不看按钮音选了什么档；2026-12-11 起闸门归「音效设置 · 天气互动音」
     （自己的开关与音量）＋静音总闸，不再因为按钮音或天气底噪关着而哑／回落。
     雷雨另掷 8% 打一次闪＋远低鸣。
     跳过交互件与消息气泡：点按钮有按钮自己那声、点气泡是长按菜单的地盘。 */
  var ATMO_TAP_R = 26, atmoTapAt = 0;
  var ATMO_SKIP = 'button,a,input,textarea,select,label,summary,[role="button"],' +
    '.msg,.msg-row,.msg-bubble,.c-row,.drawer-item,.member-pick,.pcard,.sheet-bd,.lib-item,' +
    /* 名牌自己有按钮触点音（`sound.js` 的 TAP_SEL 认它）；不在这里让开，
       同一枪会先 weatherTap 再 button tap，用户听成两声。
       名单与 sound.js 的 TAP_SEL 对齐：认得 button/select 等即可。 */
    '.cx-namecard.cs-on';

  function atmoQ(sel) { return document.querySelector('.atmo ' + sel); }

  /* 一组粒子：找离落点最近、且落进半径的那一枚 */
  function nearEls(layer, sel, x, y, r) {
    if (!layer) return null;
    var els = layer.querySelectorAll(sel);
    var rr = (r || ATMO_TAP_R) * (r || ATMO_TAP_R);
    var best = null, bestD = rr;
    for (var i = 0; i < els.length; i++) {
      var b = els[i].getBoundingClientRect();
      if (!b.width && !b.height) continue;
      var dx = x - (b.left + b.width / 2);
      var dy = y - (b.top + b.height / 2);
      var d = dx * dx + dy * dy;
      if (d <= bestD) { bestD = d; best = els[i]; }
    }
    return best;
  }

  /* 雨后那两粒水珠是 `::before/::after`（量不到 rect），但它们的列位置写死：
     24% 与 68%。落点离某一列 26px 内就算碰到那一粒。 */
  function beadNear(x) {
    var layer = atmoQ('.atmo-drops');
    if (!layer) return null;
    var r = layer.getBoundingClientRect();
    var cols = [r.left + r.width * .24, r.left + r.width * .68];
    for (var i = 0; i < cols.length; i++) {
      if (Math.abs(x - cols[i]) <= ATMO_TAP_R) return { col: i, x: cols[i] };
    }
    return null;
  }

  /* 雪光：夜里点月亮（椭圆），白天点雪地（矩形） */
  function moonNear(x, y) {
    var layer = atmoQ('.atmo-moon');
    if (!layer) return null;
    var cs = window.getComputedStyle(layer);
    if (!cs || cs.display === 'none') return null;
    var r = layer.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    var cx = r.left + r.width * .74, cy = r.top + r.height * .06;
    var rx = r.width * .40, ry = r.height * .32;
    var dx = (x - cx) / rx, dy = (y - cy) / ry;
    if (dx * dx + dy * dy <= 1) {
      return { x: cx, y: cy, cx: cx, cy: cy };
    }
    return null;
  }
  function fieldNear(x, y) {
    var layer = atmoQ('.atmo-snowfield');
    if (!layer) return null;
    var r = layer.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
    return { x: x, y: y };
  }

  function flakePop(layer, flake, cx, cy) {
    var lr = layer.getBoundingClientRect();
    var fr = flake.getBoundingClientRect();
    var w = Math.max(10, Math.round(fr.width) || 14);
    var b = document.createElement('b');
    b.className = 'flake-pop';
    b.style.setProperty('--w', w + 'px');
    b.style.setProperty('--px', (cx - lr.left).toFixed(1) + 'px');
    b.style.setProperty('--py', (cy - lr.top).toFixed(1) + 'px');
    layer.appendChild(b);
    /* 涟漪只是视觉反馈：600ms 自己收，别攒 DOM（WebView 里删除节点比停动画划算） */
    setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, 620);
  }

  /* ---------- 你在雪地上踩的那一脚（2026-12-07） ----------
     用户：「我踩雪，聊天屏幕上并没有任何变化啊」／「没有踩雪的痕迹和动画」。
     原来点空白雪地只给 v134 那圈 1px 的 atmo-field（.7s、.55）：白纸上几乎看不见，
     抬手就没了，也不留痕。现在每一脚留一枚鞋印（左右脚交替、6 秒淡走），
     当场再扬一团雪末（.7s）——「踩下去」这件事才看得见、也留得下。
     ⚠ 印子只画图形、不写字；坐标按 .atmo 的 rect 现算（桌面宽窗里 app 只是手机壳）；
       印子挂在 .atmo 自己身上（不是只在下面那半幅 .atmo-snowfield），
       上半屏踩下去也留得住。
     ⚠ 攒太多节点要收：只留最近 24 枚，其余连柄摘走。 */
  var printSide = 1, printNodes = [];
  function stepMark(x, y) {
    var atmo = document.querySelector('.atmo');
    if (!atmo) return false;
    var ar = atmo.getBoundingClientRect();
    if (!ar.width || !ar.height) return false;
    if (x < ar.left || x > ar.right || y < ar.top || y > ar.bottom) return false;
    var mk = function (cls, life, extra) {
      var b = document.createElement('b');
      b.className = cls;
      b.style.setProperty('--px', (x - ar.left).toFixed(1) + 'px');
      b.style.setProperty('--py', (y - ar.top).toFixed(1) + 'px');
      if (extra) extra(b);
      atmo.appendChild(b);
      setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, life);
      return b;
    };
    /* 一步画两只鞋印（前一只、后一只）：落单的一只读不出「走过去」，
       两只一前一后地踩出来才像脚印。连踩几下，整串的方向左右交替。 */
    var side = printSide;
    printSide = -printSide;
    var b = mk('atmo-print', 6400, function (e) {
      e.style.setProperty('--rot', (side * (6 + Math.random() * 8)).toFixed(1) + 'deg');
      e.innerHTML = '<i></i><i></i>';
    });
    printNodes.push(b);
    while (printNodes.length > 24) {
      var old = printNodes.shift();
      if (old && old.parentNode) old.parentNode.removeChild(old);
    }
    /* 鞋跟落下去扬起的那一团雪末 */
    mk('atmo-kick', 760);
    return true;
  }

  /* 通用反馈：一枚 <b> 一波，落到哪一层就画在哪一层（跟着那层一起被裁剪/淡出） */
  function atmoPop(layer, cls, x, y, size, life) {
    if (!layer) return null;
    var lr = layer.getBoundingClientRect();
    var b = document.createElement('b');
    b.className = 'atmo-pop ' + cls;
    b.style.setProperty('--w', (size || 24) + 'px');
    b.style.setProperty('--px', (x - lr.left).toFixed(1) + 'px');
    b.style.setProperty('--py', (y - lr.top).toFixed(1) + 'px');
    layer.appendChild(b);
    setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, life || 760);
    return b;
  }

  /* 雷雨那一下：一道很淡的白闪 ＋ 远低鸣（同时给；低鸣自己更轻） */
  function stormFlash(x) {
    var atmo = document.querySelector('.atmo');
    if (!atmo) return;
    var ar = atmo.getBoundingClientRect();
    var b = document.createElement('b');
    b.className = 'atmo-flash';
    /* 用这一层的 rect 算百分比：桌面宽窗里 app 只是一只手机壳，window.innerWidth 会算偏 */
    b.style.setProperty('--fx', (ar.width ? (x - ar.left) / ar.width * 100 : 50).toFixed(1) + '%');
    atmo.appendChild(b);
    setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, 520);
    if (XZ.sound && XZ.sound.rumble) XZ.sound.rumble(.55);
  }

  /* 这一档「点哪儿算点中了什么」——返回 {kind, ...}；null＝这一下不算 */
  function atmoHit(t, x, y) {
    if (snowpiece(t)) {
      var f = nearEls(atmoQ('.flakes'), '.flake', x, y);
      if (f) return { kind: 'snow', el: f, layer: '.flakes' };
      /* 夜里那层细雪点（.snowfall i）也是雪：以前只有大雪花算，
         点在小雪点上白点一下（2026-12-11「天气互动不完整」补上）。 */
      var sd = nearEls(atmoQ('.snowfall'), 'i', x, y);
      if (sd) return { kind: 'snow', el: sd, layer: '.snowfall' };
    }
    if (t === 'rain' || t === 'storm' || t === 'sleet') {
      var d = nearEls(atmoQ('.rainfall'), 'i', x, y);
      if (d) return { kind: 'rain', el: d };
      /* 雨夹雪：雨丝没碰到，再试那几片雪 */
      if (t === 'sleet') {
        var f2 = nearEls(atmoQ('.flakes'), '.flake', x, y);
        if (f2) return { kind: 'snow', el: f2, layer: '.flakes' };
      }
    }
    if (t === 'afterrain') {
      var bd = beadNear(x);
      if (bd) return { kind: 'drop', x: bd.x };
    }
    if (t === 'glow') {
      var m = moonNear(x, y);
      if (m) return { kind: 'moon', x: m.x, y: m.y };
      var fl = fieldNear(x, y);
      if (fl) return { kind: 'field', x: x, y: y };
      /* 2026-12-07：雪光不铺 .atmo-snowfield（原来到这里就 return null，
         整幅天光点不出声、也踩不了）。雪光下整幅就是雪地——拿 .atmo 本身当
         雪面，与 wind/fog「整幅都能点」同一口径；点月亮仍是月亮，不算踩脚。 */
      var ga = document.querySelector('.atmo');
      if (!ga) return null;
      var gr = ga.getBoundingClientRect();
      if (!gr.width || !gr.height) return null;
      if (x < gr.left || x > gr.right || y < gr.top || y > gr.bottom) return null;
      return { kind: 'field', x: x, y: y };
    }
    if (t === 'wind' || t === 'fog') {
      /* 这两档没有「一颗可点的小东西」：风是几道长线、雾是一整片纱。
         所以整幅空白都能点，风另记下落点在左半还是右半——风从那一侧起。 */
      var atmo = document.querySelector('.atmo');
      if (!atmo) return null;
      var ar = atmo.getBoundingClientRect();
      if (!ar.width || !ar.height) return null;
      if (t === 'wind') return { kind: 'wind', x: x, y: y, dir: x < ar.left + ar.width / 2 ? 1 : -1 };
      return { kind: 'fog', x: x, y: y };
    }
    if (t === 'clear') return { kind: 'sun', x: x, y: y };
    return null;
  }

  var gustT = 0;
  function windGust(hit) {
    var atmo = document.querySelector('.atmo');
    if (!atmo) return;
    atmo.style.setProperty('--gust-x', (hit.dir > 0 ? 48 : -48) + 'px');
    atmo.classList.remove('is-gust');
    void atmo.offsetWidth;       /* 连点两次也要重新起势，别让 class 没变就不重放 */
    atmo.classList.add('is-gust');
    clearTimeout(gustT);
    gustT = setTimeout(function () { atmo.classList.remove('is-gust'); }, 980);
    /* 四道短弧：贴着落点那一侧生成，顺着风向扫过去 */
    var layer = atmoQ('.rainfall');
    if (!layer) return;
    var lr = layer.getBoundingClientRect();
    for (var i = 0; i < 4; i++) {
      var b = document.createElement('b');
      b.className = 'atmo-gust';
      b.style.setProperty('--gy', Math.max(24, Math.min(lr.height - 30, hit.y - lr.top + (i - 1.5) * 46)).toFixed(1) + 'px');
      b.style.setProperty('--gx', hit.dir > 0 ? '1' : '-1');
      b.style.setProperty('--gstart', (hit.x - lr.left + (i - 1.5) * 12).toFixed(1) + 'px');
      layer.appendChild(b);
      (function (node) { setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 980); })(b);
    }
  }

  function atmoFx(t, hit, x, y) {
    var kind = hit.kind;
    if (kind === 'snow') {
      var popLayer = atmoQ(hit.layer || '.flakes') || atmoQ('.flakes');
      if (popLayer) flakePop(popLayer, hit.el, x, y);
    } else if (kind === 'rain') {
      /* 落在水面的一圈扁椭圆：宽 30、压到 .40 才像地上的一摊水 */
      atmoPop(atmoQ('.rainfall'), 'atmo-rain', x, y, 30, 680);
      if (t === 'storm' && Math.random() < .08) stormFlash(x);
    } else if (kind === 'drop') {
      /* 玻璃上的水珠：正圆、小一圈，像被指尖碰掉 */
      atmoPop(atmoQ('.atmo-drops'), 'atmo-drop', hit.x, y, 20, 700);
    } else if (kind === 'moon') {
      atmoPop(atmoQ('.atmo-moon'), 'atmo-halo', hit.x, hit.y, 260, 980);
      atmoPop(atmoQ('.atmo-moon'), 'atmo-star', x, y, 14, 900);
      if (Math.random() < .5) {
        atmoPop(atmoQ('.atmo-moon'), 'atmo-star', x + 18, y - 14, 10, 900);
      }
    } else if (kind === 'field') {
      /* 2026-12-07：glow（雪光）没有 .atmo-snowfield 那层，回落 .atmo 本身——
         涟漪别跟着哑掉。 */
      atmoPop(atmoQ('.atmo-snowfield') || document.querySelector('.atmo'), 'atmo-field', x, y, 46, 700);
      /* 你的那一脚：鞋印 ＋ 扬起来的雪末（2026-12-07 用户「没有踩雪的痕迹和动画」）。
         只给「踩在雪地上」这一路（空白处／雪光整幅）；点中雪花仍是那圈 flake-pop。 */
      stepMark(x, y);
    } else if (kind === 'sun') {
      atmoPop(atmoQ('.atmo-warm'), 'atmo-sun', x, y, 78, 1140);
    } else if (kind === 'wind') {
      windGust(hit);
    } else if (kind === 'fog') {
      atmoPop(atmoQ('.atmo-fog'), 'atmo-wipe', x, y, 150, 1260);
    }
  }

  /* ---------- TA 也在雪里（2026-12-05，js/calm.js） ----------
     判定（跟不跟、落点、概率）全在 calm.js，这里只管两件画面上的事：
       taPop ＝ TA 那一脚：落在哪一层、画多大的圈。比你那圈大一圈、更实——
                一朵软雾加一圈线；雨天是一摊更扁更大的水花。same＝跟你踩到同一颗。
       paw   ＝ 精神体的一枚爪印：落在 .atmo 自己身上（雪粒之上、消息之下），
                7 秒后摘掉（CSS 里 6.4 秒淡走；WebView 里删节点比停动画划算）。
     ⚠ 爪印不放话、不出字：精神体是动物，只做动物会做的事。
     ⚠ 坐标用 weather 层的 rect 现算（--px/--py），别拿 window.innerWidth——
       桌面宽窗里 app 只是一只手机壳，那样会算偏（stormFlash 同一条课）。 */
  function taPop(x, y, kind, same) {
    var wet = kind === 'rain' || kind === 'drop';
    var layer = wet ? (atmoQ('.rainfall') || atmoQ('.atmo-drops'))
                    : (atmoQ('.flakes') || atmoQ('.atmo-snowfield'));
    if (!layer) layer = document.querySelector('.atmo');
    if (!layer) return false;
    var cls = 'atmo-ta ' + (wet ? 'atmo-ta-wet' : 'atmo-ta-snow');
    var b = atmoPop(layer, cls, x, y, same ? (wet ? 92 : 104) : (wet ? 60 : 66), same ? 1000 : 900);
    if (b && same) b.classList.add('is-same');
    return !!b;
  }
  function paw(x, y, rot, species) {
    var atmo = document.querySelector('.atmo');
    if (!atmo) return false;
    var ar = atmo.getBoundingClientRect();
    var b = document.createElement('b');
    /* 雨／雷雨／雨后落地是湿脚印（深一档）；雪族与雨夹雪是雪里压出来的印。 */
    var wt = current();
    b.className = 'atmo-paw ' + (species === 'rabbit' ? 'is-rabbit' : 'is-cat') +
      ((wt === 'rain' || wt === 'storm' || wt === 'afterrain') ? ' is-wet' : '');
    b.style.setProperty('--px', (x - ar.left).toFixed(1) + 'px');
    b.style.setProperty('--py', (y - ar.top).toFixed(1) + 'px');
    b.style.setProperty('--rot', (rot || 0).toFixed(1) + 'deg');
    atmo.appendChild(b);
    setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, 7000);
    return true;
  }

  /* 点在「地上」的那一脚（2026-12-05 用户：「邀请联系人踩雪，我踩不了啊」）：
     原来只有「正好点中那 16 片雪花的 26px 圈」才算一脚——空白处十下九下没反应，
     读起来就是踩不动；2026-12-11 用户又补了两句：「天气互动不完整，而且点击雪花会延迟」。
     现在每一档天气的空白处都有自己的落点：
       · 雪／小雪／雨夹雪／雪光 → 一脚雪声 ＋ 鞋印（flake-pop 那种小圈换成踩下去的印子）；
       · 雨／雷雨 → 一摊水花（atmo-rain 扁椭圆，跟点到雨丝同一套）；
       · 雨后 → 碰掉一粒水珠（atmo-drop，跟点那两列水珠同一套）。
     ⚠ 抬手才响会被读成「点了没反应」：按下后**下一帧**就响（约 16ms），
       同时在这一帧里盯住指针——移开 9px 就算滚动/翻页，撤销这一脚、不出声。
       快速点按抬手早于下一帧时，抬手做兜底；已经响过的不再补第二声。 */
  function groundKindOf(t) {
    if (t === 'snow' || t === 'flake' || t === 'sleet' || t === 'glow') {
      return { snd: 'field', fx: 'field', calm: 'snow' };
    }
    if (t === 'rain' || t === 'storm') return { snd: 'rain', fx: 'rain', calm: 'rain' };
    if (t === 'afterrain') return { snd: 'drop', fx: 'drop', calm: 'drop' };
    return null;
  }
  var groundDown = null, groundRaf = 0;
  function groundCancel() {
    groundDown = null;
    if (groundRaf) { try { cancelAnimationFrame(groundRaf); } catch (e) {} groundRaf = 0; }
  }
  /* 真落下这一脚：音（比点中小东西轻一点）＋画面＋报给 calm/together。 */
  function groundFire(g) {
    if (!g || XZ.view !== 'chuanxun') return false;
    var t = current();
    atmoTapAt = Date.now();
    if (XZ.sound && XZ.sound.weatherTap) XZ.sound.weatherTap(.82, '', g.k.snd);
    else if (XZ.sound && XZ.sound.play) XZ.sound.play('tap');
    if (XZ.haptic) XZ.haptic(3);
    atmoFx(t, { kind: g.k.fx, x: g.x, y: g.y }, g.x, g.y);
    if (XZ.Calm && XZ.Calm.onStep) {
      try { XZ.Calm.onStep(g.k.calm, g.x, g.y); } catch (err) {}
    }
    return true;
  }
  /* 按下即算：下一帧就落（rAF；后台标签页不跑帧，抬手兜底）。 */
  function groundArm() {
    if (groundRaf) { try { cancelAnimationFrame(groundRaf); } catch (e) {} }
    groundRaf = requestAnimationFrame(function () {
      groundRaf = 0;
      var g = groundDown;
      if (!g) return;
      groundDown = null;
      groundFire(g);
    });
  }

  function onAtmoDown(e) {
    var t = current();
    if (t === 'none') return;
    /* 天气触屏音只留在聊天页（2026-12-02 用户口径）：别页虽然也铺着天气层，
       但点空白是翻页／看字卡的地盘，不再响天气音，也不画涟漪。
       判据认路由的 XZ.view（由 app.js 的 route() 写），不拿 body 的旧 dataset 猜。 */
    if (XZ.view !== 'chuanxun') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    /* 每一按都先把上一次的「待定落点」清掉：不然上一次按在别处（按钮/气泡）留下的
       记录会被这一次的抬手认成一脚。 */
    groundCancel();
    var el = e.target;
    if (!el || !el.closest) return;
    if (el.closest(ATMO_SKIP)) return;
    var hit = atmoHit(t, e.clientX, e.clientY);
    if (!hit) {
      /* 没点中某一颗：按「踩在地上」记一笔，下一帧落。滚动/翻页在 pointermove
         里撤销（>9px）；按太久（>460ms）抬手也不算。 */
      var gk = groundKindOf(t);
      if (!gk) return;
      groundDown = { at: Date.now(), x: e.clientX, y: e.clientY, id: e.pointerId, k: gk };
      groundArm();
      return;
    }
    var now = Date.now();
    if (now - atmoTapAt < 45) return;     /* 同一下的连带（多指/重放）只算一次 */
    atmoTapAt = now;
    /* 第三参＝点中的是什么（snow／rain／drop／moon／field／sun／wind／fog）：
       同一场天气里点雪花、点月亮、点那团光，各是不同的音色（2026-12-01）。 */
    if (XZ.sound && XZ.sound.weatherTap) XZ.sound.weatherTap(1, '', hit.kind);
    else if (XZ.sound && XZ.sound.play) XZ.sound.play('tap');
    if (XZ.haptic) XZ.haptic(4);
    atmoFx(t, hit, e.clientX, e.clientY);
    /* TA 也在雪里（2026-12-05，js/calm.js）：只把「踩」的那几类报过去，
       跟不跟、落在哪由它定（它自己守权限／概率／间隔）。这一下该有的音与涟漪
       上面已经给完了，它只添 TA 的那一脚，不改你的。 */
    if (XZ.Calm && XZ.Calm.onStep) {
      try { XZ.Calm.onStep(hit.kind, e.clientX, e.clientY); } catch (err) {}
    }
  }
  /* 抬手兜底：下一帧还没到（后台标签页/帧被节流）就先落这一脚。 */
  function onAtmoUp(e) {
    var g = groundDown;
    groundCancel();
    if (!g || XZ.view !== 'chuanxun') return;
    if (g.id !== undefined && e.pointerId !== undefined && g.id !== e.pointerId) return;
    if (Date.now() - g.at > 460) return;                          /* 按太久＝不是点 */
    if (Math.abs(e.clientX - g.x) > 9 || Math.abs(e.clientY - g.y) > 9) return;  /* 滑了＝滚动，不算 */
    groundFire(g);
  }
  /* 指针一移开就把待定的那一脚撤掉：滚动、翻页手势都不该响。 */
  function onAtmoMove(e) {
    var g = groundDown;
    if (!g) return;
    if (g.id !== undefined && e.pointerId !== undefined && e.pointerId !== g.id) return;
    if (Math.abs(e.clientX - g.x) > 9 || Math.abs(e.clientY - g.y) > 9) groundCancel();
  }
  document.addEventListener('pointerdown', onAtmoDown, { passive: true });
  document.addEventListener('pointerup', onAtmoUp, { passive: true });
  document.addEventListener('pointermove', onAtmoMove, { passive: true });
  document.addEventListener('pointercancel', groundCancel, { passive: true });
  /* 探针口：量具按它拿「这一点附近有没有雪」而不必自己算 rect */
  function flakeAt(x, y) {
    var layer = atmoQ('.flakes');
    if (!layer) return null;
    var f = nearEls(layer, '.flake', x, y);
    if (!f) return null;
    var r = f.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height), x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  /* 探针口：这一档在这一点的命中类型（''＝不算点中）。量具不复制几何逻辑。 */
  function hitAt(x, y) {
    var h = atmoHit(current(), x, y);
    return h ? h.kind : '';
  }

  /* 换档交叉淡入淡出（2026-12-18）：原来 dropLayer()+ensure() 先拆后建，
     新层的粒子全从起点开始落，屏幕上就是「闪一下」。现在留旧层渐渐淡出、
     新层从透明淡入，两套粒子叠着换过去。
     ⚠ 只作用于「换到另一档」：开机首建、切页 rehome、回前台 resume（都走另一条路）
       不受影响——那几处要的是保相位，不是淡入淡出。
     ⚠ 退场层带 .atmo--leaving，正常逻辑一律用 .atmo:not(.atmo--leaving) 认「当前层」，
       最多同时两层，连点换档先把上一批退场层收掉。 */
  var FADE_MS = 300;
  function apply(opts) {
    opts = opts || {};
    var s = XZ.data && XZ.data.settings;
    if (!s) return;
    /* 老存档没有天气字段：沿用原「季节」的默认——冬天开着 */
    if (s.season === undefined) {
      s.season = 'winter';
      if (XZ.save) XZ.save();
    }
    var t = current();
    document.documentElement.setAttribute('data-weather', t);
    paintSnowColor();
    if (winterish(t)) document.documentElement.setAttribute('data-season', 'winter');
    else document.documentElement.removeAttribute('data-season');

    var cur = document.querySelector('.atmo:not(.atmo--leaving)');
    /* 换到 none（停）没有新层可叠，照旧硬拆；其余档位有旧层才交叉淡。 */
    var fade = opts.fade !== false && cur && t !== 'none';
    if (fade) {
      var stale = document.querySelectorAll('.atmo--leaving');
      for (var si = 0; si < stale.length; si++) {
        if (stale[si].parentNode) stale[si].parentNode.removeChild(stale[si]);
      }
      cur.classList.add('atmo--leaving');
      var outgoing = cur;
      setTimeout(function () {
        if (outgoing.parentNode) outgoing.parentNode.removeChild(outgoing);
      }, FADE_MS + 50);
    } else {
      dropLayer();
    }
    if (t !== 'none') {
      var next = ensure(t, !!fade);
      if (next && fade) {
        next.classList.add('atmo--enter');
        /* 双帧后再摘 enter：保证 opacity:0 已被合成，过渡才真的跑起来 */
        requestAnimationFrame(function () {
          requestAnimationFrame(function () { next.classList.remove('atmo--enter'); });
        });
      }
    }
    /* --bg 可能被冬天那套覆盖，浏览器栏跟着重读一次。 */
    if (XZ.syncThemeColor) XZ.syncThemeColor();
  }

  function setWeather(t) {
    if (TYPES.indexOf(t) < 0) t = 'none';
    if (!XZ.data || !XZ.data.settings) return;
    XZ.data.settings.weather = t;
    /* season 仍留着：雪 / 小雪 / 雨夹雪 / 雪光带冬天底色，别的档不换底色。
       老版本读 season 的地方（开屏、缓存）也还能对上。 */
    XZ.data.settings.season = winterish(t) ? 'winter' : 'none';
    if (XZ.save) XZ.save();
    apply();
    try { document.dispatchEvent(new CustomEvent('xz:weather')); } catch (e) {}
  }

  /* ---------- 自动模式对外口（2026-12-18）----------
     setAuto 只切模式，不写 weather（用户手动档原样留着）；换档后的重绘交
     apply()——daynight 靠 applyTheme 已有的 season.apply() 自然生效，real 靠
     autoFromReal 在拉到数据时主动重绘。返回是否真的换了模式。 */
  function setAuto(mode) {
    if (mode !== 'manual' && mode !== 'real' && mode !== 'daynight') return false;
    if (!XZ.data || !XZ.data.settings) return false;
    var changed = autoMode() !== mode;
    XZ.data.settings.wxAuto = mode;
    if (XZ.save) XZ.save();
    apply();
    try { document.dispatchEvent(new CustomEvent('xz:weather')); } catch (e) {}
    return changed;
  }
  /* realWeather 拉到一档后喂进来：只有 real 模式才跟，档位没变就不重绘（别为同一
     场雨反复起淡入淡出）。wxRealType 单独存，不碰 weather。返回是否换了档。 */
  function autoFromReal(code) {
    var s = XZ.data && XZ.data.settings;
    if (!s || autoMode() !== 'real') return false;
    var t = codeToWeather(code);
    if (!t || t === s.wxRealType) return false;
    s.wxRealType = t;
    if (XZ.save) XZ.save();
    apply();
    try { document.dispatchEvent(new CustomEvent('xz:weather')); } catch (e) {}
    return true;
  }

  /* ---------- 回前台／回聊天后的自愈（2026-12-09，荣耀 GT90）----------
     用户：「切换其他功能回来，下雪会自动停」＋「长时间挂后台切回来也会停」。
     雪／雨是 infinite CSS 动画，被 data-hidden / .xz-layer-open / .xz-turning
     这三枚状态位按着（见 winter.css）。这三位平时由 app.js 成对加/摘；
     但页面被冻结、WebView 吞掉收尾、或某层没走 onClose 时会留下一个死位，
     动画就永久停在半帧。app.js 的 resumeWeather 先收死位，再调到这里：
       · 文档不可见、或层／过渡正开着 → 不动（那是**正常**暂停）；
       · 不该暂停却发现有动画是 paused（合成器按死）→ 拆了重挂一整套；
       · force=true（后台超过 15 秒）→ 无条件重挂：光摘类不一定能重启。
     ⚠ 别改成「每次回前台都重挂」——相位会每次跳回起点。
     ⚠ 重挂走 dropLayer()+ensure()，与 apply() 换档同一条路，别再写一套 DOM。 */
  function resume(force) {
    var t = current();
    if (t === 'none' || pageHidden()) return false;
    var html = document.documentElement;
    if (html.hasAttribute('data-hidden')) html.removeAttribute('data-hidden');
    if (html.classList.contains('xz-layer-open') ||
        html.classList.contains('xz-turning') ||
        html.classList.contains('xz-vt')) return false;
    var atmo = document.querySelector('.atmo');
    /* 天气层被上一页/预览带走了（2026-12-15：「美化设置返回天气会消失」）：
       没层就当场补建一整套，别只认「层在但停了」。 */
    if (!atmo) { ensure(t); return true; }
    var paused = false;
    try {
      atmo.getAnimations({ subtree: true }).forEach(function (a) {
        if (a && a.playState === 'paused') paused = true;
      });
    } catch (e) { paused = false; }
    if (!paused && !force) return false;
    dropLayer();
    ensure(t);
    return true;
  }

  XZ.season = {
    apply: apply,
    set: function (on) { setWeather(on ? 'snow' : 'none'); },
    preview: preview,
    on: function () { return winterish(current()); },
    weather: current,
    setWeather: setWeather,
    resume: resume,
    rehome: rehome,
    flakeAt: flakeAt,
    hitAt: hitAt,
    taPop: taPop,
    paw: paw,
    types: TYPES,
    snowColor: snowColor,
    setSnowColor: setSnowColor,
    /* 自动模式（三态互斥，避免两个自动源互相覆盖） */
    auto: autoMode,
    setAuto: setAuto,
    autoFromReal: autoFromReal,
    codeToWeather: codeToWeather
  };
  /* 天气是季节开关的延伸：同一套实现，给新入口一个直白的名字。 */
  XZ.weather = XZ.season;
})();
