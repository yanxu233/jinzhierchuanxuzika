/* ===========================================================
   退场：抽字卡**整页**（#\/xinxun）
   ------------------------------------------------------------
   2026-11-19 用户口径：「全屏的抽字卡功能我不是已经删掉了吗」。
   实际状态：抽屉里那枚入口 2026-11-19 当晚就收了（抽字卡改成
   **聊天页里就地的 #cdPanel 抽屉**——「抽字卡就是在聊天里显示和使用的功能」），
   但**整页 #/xinxun 的路由与页面代码还留着**，谁打个 URL 就能进。
   这一版把它整块摘掉：

     · app.js 的 VIEWS 去掉 xinxun；#/xinxun 重定向到 #/home
       （老链接 #/xinxun?deck=tarot|lenormand 仍去占卜页 #/divine）。
     · 本文件挪进 _retired/，**不加载**；要接回就把它挪回 js/、
       在 index.html 里照原顺序插回去、再把 app.js 的 VIEWS 补上。

   留下的东西（都还在用，别删）：
     · data.xinxun.sessions —— 占卜页的牌册也在这一本里。
     · XZ.markSeen('xinxun') —— 占卜页记的是同一个 seen 键。
     · d-unsaid / d-wished / d-secret 三本册子 —— 字卡抽屉四屉就靠它们抽。
   =========================================================== */
(function () {
  'use strict';
  var XZ = window.XZ;

  var I = {
    mark: '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1"><path d="M14 3.4 24.6 14 14 24.6 3.4 14Z"/><circle cx="14" cy="14" r="3.4"/></svg>'
  };

  function st() { return XZ.data.xinxun; }

  function record(g, gn, text) {
    var s = st();
    s.sessions = s.sessions || [];
    s.sessions.unshift({ t: Date.now(), g: g, gn: gn, text: text });
    if (s.sessions.length > 120) s.sessions.length = 120;
  }

  function topbar(title) {
    return '<header class="topbar">' +
      '<button class="tb" data-go="home" aria-label="返回">' + XZ.icon.back + '</button>' +
      '<span class="tb-title">' + title + '</span>' +
      '<div class="tb-acts">' +
      '<button class="tb-txt" data-act="album" type="button">牌册</button>' +
      '<button class="tb" data-act="menu" aria-label="切换功能页面">' + XZ.icon.menu + '</button>' +
      '</div>' +
      '</header>';
  }

  function wireBar(root) {
    root.querySelector('[data-go]').addEventListener('click', function () { location.hash = '#/home'; });
    root.querySelector('[data-act="menu"]').addEventListener('click', function () {
      if (XZ.openDrawer) XZ.openDrawer();
    });
  }

  /* 抽字卡的三本主题册。方向不一样：第一本我可以递给 TA，
     第二本是我盼 TA 说的（只作对照），第三本只留给自己。
     组 id 固定，取词仍走 XZ.pick({group:id})，不另写一套口径。 */
  var THEMES = [
    { k: 'unsaid', id: 'd-unsaid', n: '没说出口的话', sub: '攒着没给你的',
      foot: '你抽的', tip: '抽到的这句，可以记进聊天里。', hint: '还没有牌。<br>抽一张，看看哪句话一直没说出口。', canSend: true,
      icon: '<path d="M3 2.5h10v7H7.5L4.5 12V9.5H3z"/>' },
    { k: 'wished', id: 'd-wished', n: '想收到的话', sub: '想听你对我说的',
      foot: '想听他说的', tip: '这句不用你来说，等他自己说。', hint: '还没有牌。<br>抽一张，看看今天想收到哪一句。', canSend: false,
      icon: '<path d="M8 13C4.5 10.4 2.5 8.4 2.5 6.1 2.5 4.3 3.8 3.2 5.3 3.2c1 0 2 .6 2.7 1.5.7-.9 1.7-1.5 2.7-1.5 1.5 0 2.8 1.1 2.8 2.9C13.5 8.4 11.5 10.4 8 13Z"/>' },
    { k: 'secret', id: 'd-secret', n: '秘密', sub: '只留给自己',
      foot: '只给自己看', tip: '只有你看得见，不进聊天。', hint: '还没有牌。<br>抽一张，把藏着的那句摊开给自己看。', canSend: false,
      icon: '<rect x="3" y="7" width="10" height="6.5" rx="1.2"/><path d="M5.3 7V5.2a2.7 2.7 0 0 1 5.4 0V7"/>' }
  ];

  function themeOf(k) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].k === k) return THEMES[i];
    return THEMES[0];
  }
  function themeName(t) {
    var g = XZ.groupById(t.id);
    return (g && g.name) || t.n;
  }

  /* ===================== 抽字卡：三本主题册 ===================== */
  XZ.ViewXinxun = {
    mount: function (root) {
      var s = st();
      s.hands = s.hands || { me: [], ta: [] };
      var theme = themeOf(s.drawTheme);

      root.innerHTML =
        '<div class="view xn">' +
        topbar('抽字卡') +
        '<div class="xn-mine">' +
        '<div class="xn-themes" id="xnThemes"></div>' +
        '<div class="xn-scroll">' +
        '<div class="xn-body" id="xnBody">' +
        '<div class="xn-big" id="xnBig"></div>' +
        '<p class="xn-tip" id="xnTip"></p>' +
        '</div>' +
        '<div class="xn-hands" id="xnHands">' +
        '<div class="xn-hand"><span class="lab"><b>你</b><i id="xnMeN">0</i></span><div class="cards" id="xnMe"></div></div>' +
        '<div class="xn-hand"><span class="lab"><b>他</b><i id="xnTaN">0</i></span><div class="cards" id="xnTa"></div></div>' +
        '</div>' +
        '</div>' +
        '<div class="xn-drawwrap">' +
        '<button class="send xn-draw" type="button" id="xnDraw">抽一张</button>' +
        '<button class="pbtn ghost xn-keep" type="button" id="xnKeep" hidden>记进聊天</button>' +
        '</div>' +
        '</div>' +
        '</div>';

      wireBar(root);

      var themesEl = root.querySelector('#xnThemes');
      var bigEl = root.querySelector('#xnBig');
      var tipEl = root.querySelector('#xnTip');
      var handsEl = root.querySelector('#xnHands');
      var meEl = root.querySelector('#xnMe');
      var taEl = root.querySelector('#xnTa');
      var keepEl = root.querySelector('#xnKeep');

      function paintThemes() {
        themesEl.innerHTML = THEMES.map(function (t) {
          return '<button class="xn-theme' + (t.k === theme.k ? ' on' : '') + '" type="button" data-t="' + t.k + '">' +
            '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3">' + t.icon + '</svg>' +
            '<b>' + XZ.esc(t.n) + '</b><small>' + XZ.esc(t.sub) + '</small></button>';
        }).join('');
        themesEl.querySelectorAll('.xn-theme').forEach(function (b) {
          b.addEventListener('click', function () {
            if (b.dataset.t === theme.k) return;
            theme = themeOf(b.dataset.t);
            s.drawTheme = theme.k;
            XZ.save();
            paintMine();
          });
        });
      }

      function paintMine() {
        s.drawTheme = theme.k;
        paintThemes();

        var c = s.center;
        var hasCard = !!(c && c.text && c.g === theme.id);
        var pic = (XZ.pics && XZ.pics().xinxun) || '';
        if (hasCard) {
          bigEl.innerHTML = (pic ? '<span class="pic" style="background-image:url(' + pic + ')"></span>' : '') +
            '<span class="lbl">' + XZ.esc(c.gn || themeName(theme)) + '</span>' +
            '<p class="txt">' + XZ.esc(c.text) + '</p>' +
            '<span class="foot">' + theme.foot + '</span>' +
            '<span class="wax">牌<br>桌</span>';
        } else {
          bigEl.innerHTML = '<p class="txt hint" style="margin:auto 0">' + theme.hint + '</p>';
        }
        tipEl.textContent = theme.tip;

        /* 手牌只有「没说出口的话」才有对方那两行：
           「想收到的话」是对照，「秘密」不给人看。 */
        handsEl.hidden = !theme.canSend;
        keepEl.hidden = !theme.canSend || !hasCard;
        if (!theme.canSend) return;

        var me = s.hands.me || [];
        meEl.innerHTML = [0, 1, 2].map(function (i) {
          var t = me[i];
          if (!t) return '<div class="xn-card slot"></div>';
          return '<div class="xn-card">' + XZ.esc(t.slice(0, 12)) + '</div>';
        }).join('');

        var ta = s.hands.ta || [];
        taEl.innerHTML = [0, 1, 2].map(function (i) {
          var o = ta[i];
          if (o && o.revealed) return '<div class="xn-card">' + XZ.esc(o.text.slice(0, 12)) + '</div>';
          return '<div class="xn-card back" data-i="' + i + '"><span class="mark">' + I.mark + '</span></div>';
        }).join('');
        taEl.querySelectorAll('.back').forEach(function (b) {
          b.addEventListener('click', function () {
            var i = +b.dataset.i;
            var text = XZ.pick({ group: theme.id }) || '……';
            ta[i] = { text: text, revealed: true };
            XZ.touch();
          });
        });

        var nMe = root.querySelector('#xnMeN');
        if (nMe) nMe.textContent = me.length ? me.length : '';
        var nTa = root.querySelector('#xnTaN');
        if (nTa) nTa.textContent = ta.filter(function (o) { return o && o.revealed; }).length || '';
      }

      function draw() {
        var text = XZ.pick({ group: theme.id });
        if (!text) {
          XZ.toast('「' + theme.n + '」这一本还没有卡。');
          return;
        }
        var nm = themeName(theme);
        s.center = { text: text, g: theme.id, gn: nm, t: Date.now() };
        record(theme.id, nm, text);
        if (theme.canSend) {
          s.hands.me = [text].concat(s.hands.me || []).slice(0, 3);
          s.hands.ta = [];
        }
        XZ.touch();
      }

      function keep() {
        var c = s.center;
        if (!theme.canSend || !c || c.g !== theme.id || !c.text) return;
        XZ.push('me', c.text);
        XZ.touch();
        XZ.toast(c.text);
      }

      root.querySelector('#xnDraw').addEventListener('click', draw);
      keepEl.addEventListener('click', keep);

      function onData() { paintMine(); }
      document.addEventListener('xz:data', onData);
      paintMine();
      XZ.markSeen('xinxun');

      return function () { document.removeEventListener('xz:data', onData); };
    }
  };
})();
