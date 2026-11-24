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
     sleet＝雨夹雪，fog＝薄雾，glow＝雪光（雪停后的返光，夜里最亮）。 */
  var TYPES = ['none', 'rain', 'sleet', 'snow', 'flake', 'fog', 'glow'];

  /* 雪花形：遮罩地址**只在 CSS 里写一次**（css/winter.css 的 .flake、
     css/muse.css 的 .lk-snowwin i，同一张 ornate）。
     ⚠ 2026-11-19：别再把 --art 内联进 style —— 内联里的相对 URL
       各浏览器解析基准不一致（有的按文档地址），部署在子目录时会 404，
       遮罩全透明＝屏上一片雪都没有，症状就是「雪花开关点了没反应」。
     这里只管尺寸、透明度、节奏这些纯数值。 */
  function night() {
    return document.documentElement.getAttribute('data-theme') === 'night';
  }

  /* 系统「减少动画」开着时，天气不能整层消失——那等于开关点了没反应
     （Windows 的「动画效果」关掉就会命中这条）：改成**不动的天气**，
     位置直接写进 --t / --y，CSS 那边只停掉 animation。 */
  function calm() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch (e) { return false; }
  }

  function current() {
    var s = XZ.data && XZ.data.settings;
    if (!s) return 'none';
    if (s.weather && TYPES.indexOf(s.weather) >= 0) return s.weather;
    /* 老存档没有 weather：沿用原来的 season 开关 */
    return s.season === 'none' ? 'none' : 'snow';
  }

  /* 带冬天底色的几档：雪、小雪、雨夹雪、雪光。
     雨与薄雾只落天气，不换整页底色。 */
  function winterish(t) { return t === 'snow' || t === 'flake' || t === 'sleet' || t === 'glow'; }
  function snowpiece(t) { return t === 'snow' || t === 'flake'; }

  /* 每一档的件数。求稳求静：雪不多到糊屏，雨不密到吵眼。 */
  function dotCount(t) {
    if (!night() || !snowpiece(t)) return 0;
    return t === 'snow' ? 12 : 8;
  }
  function flakeCount(t) {
    if (t === 'snow') return night() ? 10 : 16;
    if (t === 'flake') return night() ? 6 : 9;      /* 小雪：只几片 */
    if (t === 'sleet') return night() ? 4 : 6;      /* 雨夹雪：雪只作陪 */
    return 0;
  }
  function rainCount(t) {
    if (t === 'rain') return night() ? 18 : 22;
    if (t === 'sleet') return night() ? 10 : 12;
    return 0;
  }

  function dot() {
    var s = (1.2 + Math.random() * 1.6).toFixed(2);
    var d = (12 + Math.random() * 4).toFixed(1);
    var dl = (-Math.random() * 22).toFixed(1);
    var x = Math.round(Math.random() * 40 - 20);
    var o = (0.22 + Math.random() * 0.26).toFixed(2);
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
    var o = (light ? 0.30 + Math.random() * 0.18 : 0.38 + Math.random() * 0.20).toFixed(2);
    /* 减少动画：不飘、就地铺开（--t 给一个竖位置），屏上仍是雪。 */
    if (calm()) {
      return '<i class="flake still" style="left:' + (Math.random() * 100).toFixed(1) + '%;' +
        'top:' + (4 + Math.random() * 84).toFixed(1) + '%;' +
        '--w:' + w + 'px;--o:' + o + '"></i>';
    }
    return '<i class="flake" style="left:' + (Math.random() * 100).toFixed(1) + '%;' +
      '--w:' + w + 'px;--d:' + d + 's;--dl:' + dl + 's;--x:' + x + 'px;--o:' + o + '"></i>';
  }

  function drop() {
    /* 细雨：一根根短发丝，不是水柱。
       时长 4.6~5.6s、水平只偏 ±4px——像慢慢落，不像被风刮。 */
    var h = (14 + Math.random() * 12).toFixed(0);
    var w = (0.7 + Math.random() * 0.5).toFixed(2);
    var d = (4.6 + Math.random() * 1.0).toFixed(1);
    var dl = (-Math.random() * 5).toFixed(1);
    var x = Math.round(Math.random() * 8 - 4);
    var o = (0.14 + Math.random() * 0.12).toFixed(2);
    if (calm()) {
      return '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;' +
        'top:' + (4 + Math.random() * 86).toFixed(1) + '%;' +
        '--h:' + h + 'px;--w:' + w + 'px;--o:' + o + '"></i>';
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
    var seeds = type === 'flake'
      ? [[12, 12], [31, 44], [56, 20], [78, 58]]
      : [[8, 10], [24, 46], [40, 20], [57, 58], [74, 28], [90, 64]];
    var out = '';
    for (var i = 0; i < seeds.length; i++) {
      var isRain = type === 'rain' || (type === 'sleet' && i % 2 === 0);
      if (isRain) {
        out += '<i class="wx-rain" style="left:' + seeds[i][0] + '%;top:' + seeds[i][1] + '%;' +
          '--h:' + (7 + (i % 3) * 2) + 'px;--w:1px;' +
          '--d:' + (3.8 + (i % 4) * 0.35).toFixed(2) + 's;' +
          '--dl:' + (-(i * 0.7)).toFixed(1) + 's;' +
          '--o:' + (0.30 + (i % 3) * 0.06).toFixed(2) + '"></i>';
      } else {
        out += '<i class="wx-snow" style="left:' + seeds[i][0] + '%;top:' + seeds[i][1] + '%;' +
          '--w:' + (10 + (i % 3) * 2) + 'px;' +
          '--d:' + (7.5 + (i % 4) * 0.8).toFixed(1) + 's;' +
          '--dl:' + (-(i * 0.9)).toFixed(1) + 's;' +
          '--o:' + (0.46 + (i % 3) * 0.08).toFixed(2) + '"></i>';
      }
    }
    return '<div class="wx-sky" data-wx="' + type + '">' + out + '</div>';
  }

  /* 聊天页自己有背景图，氛围层留在 .app 里会被整张盖住。
     放进 .cx 后仍低于消息（.vbody z-index:1）与底栏，但高于页面背景。 */
  function rehome(toApp) {
    var atmo = document.querySelector('.atmo');
    if (!atmo) return null;
    var chat = toApp ? null : document.querySelector('#stage .view.cx');
    var host = chat || document.getElementById('app');
    if (host && atmo.parentNode !== host) host.insertBefore(atmo, host.firstChild);
    return atmo;
  }

  function ensure(t) {
    var app = document.getElementById('app');
    if (!app) return null;
    var atmo = document.querySelector('.atmo');
    if (atmo) return rehome();
    var body = '', i;
    if (t === 'rain' || t === 'sleet') {
      var drops = '', sleetFlakes = '';
      for (i = 0; i < rainCount(t); i++) drops += drop();
      for (i = 0; i < flakeCount(t); i++) sleetFlakes += flake(t);
      body =
        (t === 'sleet'
          ? '<div class="atmo-cloud"></div><div class="atmo-cold"></div><div class="atmo-snowfield"></div>'
          : '<div class="atmo-cloud"></div>') +
        '<div class="rainfall">' + drops + '</div>' +
        (sleetFlakes ? '<div class="flakes">' + sleetFlakes + '</div>' : '');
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
    }
    atmo = document.createElement('div');
    atmo.className = 'atmo';
    atmo.setAttribute('aria-hidden', 'true');
    atmo.innerHTML = body;
    var host = document.querySelector('#stage .view.cx') || app;
    host.insertBefore(atmo, host.firstChild);
    return atmo;
  }

  function dropLayer() {
    var a = document.querySelector('.atmo');
    if (a && a.parentNode) a.parentNode.removeChild(a);
  }

  function apply() {
    var s = XZ.data && XZ.data.settings;
    if (!s) return;
    /* 老存档没有天气字段：沿用原「季节」的默认——冬天开着 */
    if (s.season === undefined) {
      s.season = 'winter';
      if (XZ.save) XZ.save();
    }
    var t = current();
    document.documentElement.setAttribute('data-weather', t);
    if (winterish(t)) document.documentElement.setAttribute('data-season', 'winter');
    else document.documentElement.removeAttribute('data-season');
    dropLayer();          /* 换档要换一整套，先拆再建 */
    if (t !== 'none') ensure(t);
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

  XZ.season = {
    apply: apply,
    set: function (on) { setWeather(on ? 'snow' : 'none'); },
    preview: preview,
    on: function () { return winterish(current()); },
    weather: current,
    setWeather: setWeather,
    rehome: rehome,
    types: TYPES
  };
  /* 天气是季节开关的延伸：同一套实现，给新入口一个直白的名字。 */
  XZ.weather = XZ.season;
})();
