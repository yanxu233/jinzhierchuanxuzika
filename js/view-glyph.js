/* 抽字符页（#/glyph）：集邮册。
   每枚字符＝一个 emoji ＋ 英文词 ＋ 中文名 ＋ 一句寓意（js/glyph.js 的 XZ.GLYPHS）。
   头卡＝今日额度 ＋「抽一枚字符」（洗一池字的停顿再翻卡，TA_WASH 同款）；
   下面十册按意境排，字格四态——没抽到（暗格虚线）／我抽到／TA 抽中／
   两边都有（--ice 霜边光圈）；重复叠 ×N，稀有 ✦、闪光 ✦✦。
   图案＝emoji（2026-11-20 定稿，字母 SVG 已取消）。
   TA 自己抽字符不在这页点——他挂在 app.js 的 30 秒钟上（XZ.glyphTick），
   抽中就往聊天里落符牌卡；这页只管「我抽」和看册。
   账在 js/glyph.js（XZ.glyphRoot / glyphDraw / glyphStatsOf），页面不直翻 data。
   入口（2026-11-19 用户口径）：抽屉不摆了，只从联系人页快捷入口进——
   所以内容抽成 XZ.glyphPane(host)（联系人页 #pfPane 就地嵌），整页视图只是
   给它套一个顶栏壳，两处共用同一份零件，别再各画各的。 */
(function () {
  'use strict';
  var XZ = window.XZ;
  var WASH = 1100;   // 洗一池字符那一段停顿（毫秒，占卜 TA_WASH 同款）

  /* 抽完额度那句给个真数，别只说「零点再来」让人猜还要等多久。 */
  function tillTomorrow() {
    var now = new Date();
    var left = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now;
    var h = Math.floor(left / 3600000), m = Math.ceil((left % 3600000) / 60000);
    return h > 0 ? (h + ' 小时 ' + m + ' 分') : (m + ' 分');
  }

  /* 标题带上这一位的名字：册子按人各一本，进谁的聊天页打开就是谁的
     （跟抽屉里那枚放大镜同一套范围口径，2026-11-20 晚）。 */
  function glyphTitle() {
    return ((XZ.isGroup && XZ.isGroup()) ? '群聊字符' : '抽字符') + ' · ' + XZ.contactName();
  }

  function topbar(title) {
    return '<header class="topbar">' +
      '<button class="tb" data-go="home" aria-label="返回">' + XZ.icon.back + '</button>' +
      '<span class="tb-title" id="gpTitle">' + XZ.esc(title) + '</span>' +
      '</header>';
  }

  function tierTag(t) {
    return t === 'flash' ? '✦✦ 闪光' : t === 'rare' ? '✦ 稀有' : '普通';
  }

  /* 一枚字符格：暗格（没抽到）／me／ta／both（霜边光圈）四态，
      格里是图案＋英文词；重复叠 ×N，档位角星只在稀有与闪光上。 */
  function tile(id, g) {
    var o = XZ.glyphOf(id) || {};
    var t = o.tier || 'norm';
    var mine = g.mine[id] || 0, ta = g.ta[id] || 0;
    var n = mine + ta;
    var cls = 'gp-c' + (n ? ' gp-got' : ' off');
    if (t === 'flash') cls += ' g-flash';
    else if (t === 'rare') cls += ' g-rare';
    if (n && mine && ta) cls += ' both';
    else if (n && ta) cls += ' ta';
    else if (n) cls += ' me';
    /* 两边都有＝光圈自己说话，不用再挂小记号；单边才标「我／TA」 */
    var who = '';
    if (n && !mine) who = XZ.taWord();
    else if (n && !ta) who = '我';
    return '<span class="' + cls + '" data-id="' + XZ.esc(id) + '">' +
      '<span class="em">' + XZ.glyphEmblemHTML(o, 30) + '</span>' +
      '<span class="w">' + XZ.esc(XZ.glyphName(o)) + '</span>' +
      '<span class="zh">' + XZ.esc(o.zh || '') + '</span>' +
      (t !== 'norm' ? '<i class="star">' + (t === 'flash' ? '✦✦' : '✦') + '</i>' : '') +
      (n > 1 ? '<i class="n">×' + n + '</i>' : '') +
      (who ? '<em class="who">' + XZ.esc(who) + '</em>' : '') +
      '</span>';
  }

  /* ---------- 集邮册本体：塞进 host（整页的滚动区／联系人页的 #pfPane 都行） ----------
     返回卸载函数（摘掉 xz:data、清掉洗牌钟）。同一时刻只该挂一份。 */
  XZ.glyphPane = function (host) {
    /* 这一页可能挂在群聊上：群聊有自己一本热闹池，文案跟着分。
       每次现取而不是挂页时定死——页开着时从抽屉切人也要跟着换。 */
    function inGroup() { return !!(XZ.isGroup && XZ.isGroup()); }
    /* 追加，不覆盖：整页壳里顶栏已经在了，联系人页的 #pfPane 由调用方先清空 */
    var scroll = document.createElement('div');
    scroll.className = 'gp-scroll';
    scroll.innerHTML =
      '<div class="gp-hero" id="gpHero"></div>' +
      '<button class="send gp-draw cta" id="gpDraw" type="button">抽一枚字符</button>' +
      '<div class="gp-stats" id="gpStats"></div>' +
      '<p class="gp-ta" id="gpTa"></p>' +
      '<div class="gp-filters">' +
        '<button class="gp-filter" id="gpFilter" type="button" aria-pressed="false">只看已收集</button>' +
        '<button class="gp-filter" id="gpRare" type="button" aria-pressed="false">稀有/闪光</button>' +
      '</div>' +
      '<div class="gp-book" id="gpBook"></div>';
    host.appendChild(scroll);
    host = scroll;

    var heroEl = host.querySelector('#gpHero');
    var statsEl = host.querySelector('#gpStats');
    var bookEl = host.querySelector('#gpBook');
    var taEl = host.querySelector('#gpTa');

    var busy = false, washTimer = null, onlyGot = false, onlyRare = false;

    /* 同一段 HTML 不重写节点（2026-12-01）：集邮册一屏五百多个节点，
       以前任何一发 xz:data（TA 来消息、30 秒那拍、抽屉里改个字符）都整本重写，
       手机上是肉眼可见的一闪。内容没变就一个节点都不碰；真变了才换。 */
    function setHTML(el, html) {
      if (el.__h === html) return false;
      el.__h = html;
      el.innerHTML = html;
      return true;
    }

    function paintHero() {
      var g = XZ.glyphRoot();
      /* 2026-11-19 用户直派：那排 7px accent 蓝点（额度点）删掉——
         剩几次右边那句「还可抽 N 枚」本来就写着，点是重复信息。 */
      var luck = '<div class="gp-luck"><span>今日</span>' +
        '<span>' + (g.left > 0 ? '还可抽 ' + g.left + ' 枚' : '抽完了 · 距明天 ' + tillTomorrow()) + '</span></div>';
      var big = '';
      if (g.last) {
        var l = g.last;
        var o = XZ.glyphOf(l.id) || {};
        var from = l.who === 'ta' ? XZ.ta('TA 抽中的') : '你抽到的';
        big = '<div class="gp-big">' +
          '<span class="em' + (l.tier === 'flash' ? ' g-flash' : l.tier === 'rare' ? ' g-rare' : '') + '">' +
          XZ.glyphEmblemHTML(o, 40) + '</span>' +
          '<span class="w">' + XZ.esc(XZ.glyphName(o)) + '</span>' +
          '<span class="cap">' + XZ.esc(o.zh) + ' · ' + tierTag(l.tier) + ' · ' + XZ.esc(from) + '</span>' +
          '<span class="lore">' + XZ.esc(o.lore) + '</span>' +
          '<span class="note">' + (l.dup ? '册子里已经有了，叠了一枚重复。' : '一枚新的，记进册子里了。') + '</span>' +
          '</div>';
      } else {
        /* 群聊另有一本池（热闹/接话那一套），单聊照旧是情侣那本——文案跟着分。 */
        var isG = inGroup();
        big = '<div class="gp-big"><span class="hint">' +
          (isG ? '群聊字池' : '字池') + '里躺着 ' + XZ.glyphPoolSize() +
          ' 枚字符，每一枚都有自己的图案与寓意。<br>' +
          (isG ? '群里谁抽到的，都点亮这一本册。' : '抽中哪枚全凭运气——你和 TA 抽到的，都点亮同一本册。') +
          '</span></div>';
      }
      setHTML(heroEl, luck + big);
      /* 额度用尽的按钮：文案说清「零点再来」并置灰；仍可点——量具会直接
         把 left 改回 1 再点同一枚钮，真 disabled 会吃掉那次点击。 */
      var draw = host.querySelector('#gpDraw');
      if (g.left > 0) {
        draw.textContent = '抽一枚字符';
        draw.removeAttribute('aria-disabled');
      } else {
        draw.textContent = '今天的抽完了 · 零点再来';
        draw.setAttribute('aria-disabled', 'true');
      }
    }

    function paintStats() {
      var s = XZ.glyphStatsOf();
      setHTML(statsEl, '<span>收集 ' + s.got + '/' + s.total + '</span>' +
        '<span>稀有 ' + s.rare + '</span><span>闪光 ' + s.flash + '</span>');
    }

    function paintBook() {
      var g = XZ.glyphRoot();
      /* 两枚丸子是 AND：收过 + 稀有/闪光可叠加；都不选就全铺。 */
      var pass = function (id) {
        if (onlyGot && !(g.mine[id] || g.ta[id])) return false;
        if (onlyRare && XZ.glyphTierOf(id) === 'norm') return false;
        return true;
      };
      /* 按当前这一位选池：单聊情侣册，群聊热闹册，绝不串。 */
      var html = XZ.glyphBooksOf().map(function (c) {
        var ids = (c.list || []).map(function (o) { return o.w; });
        var got = 0;
        ids.forEach(function (id) { if (g.mine[id] || g.ta[id]) got++; });
        var shown = ids.filter(pass);
        if ((onlyGot || onlyRare) && !shown.length) return '';
        return '<div class="gp-chap" id="chap-' + c.id + '">' +
          '<div class="gp-chap-hd"><b>' + XZ.esc(c.name) + '</b><small>' + XZ.esc(c.sub) + '</small>' +
          '<span class="gp-stamp">' + got + ' / ' + ids.length + '</span></div>' +
          '<div class="gp-grid">' + shown.map(function (id) { return tile(id, g); }).join('') + '</div>' +
          '</div>';
      }).join('');
      setHTML(bookEl, html);
    }

    function paintTa() {
      var g = XZ.glyphRoot();
      /* TA 的按天额度也摆出来（2026-11-19 晚补 XZ.GLYPH_TA_DAILY）：
         只写「最近抽中哪枚」时，人会以为他一天到晚都在抽。 */
      var quota = '<span class="gp-taquota">' +
        XZ.esc(XZ.ta(g.taLeft > 0 ? '今天还能抽 ' + g.taLeft + ' 枚' : '今天的抽完了')) + '</span>';
      var hit = null;
      for (var i = 0; i < g.log.length; i++) {
        if (g.log[i].who === 'ta') { hit = g.log[i]; break; }
      }
      if (!hit) {
        setHTML(taEl, XZ.esc(XZ.ta(inGroup()
          ? '还没人路过群聊字池。大家每隔一阵会自己抽一枚，抽中就落进群里。'
          : 'TA 还没路过字池。他每隔一阵会自己抽一枚字符，抽中就落进聊天。')) + quota);
        return;
      }
      var o = XZ.glyphOf(hit.id) || {};
      setHTML(taEl, XZ.esc(XZ.ta(inGroup()
        ? '群里最近抽中「' + XZ.glyphName(o) + ' · ' + o.zh + '」'
        : 'TA 最近抽中「' + XZ.glyphName(o) + ' · ' + o.zh + '」')) +
        '<time>' + XZ.dayLabel(hit.t) + ' · ' + XZ.hm(hit.t) + '</time>' + quota);
    }

    function paintAll() { paintHero(); paintStats(); paintBook(); paintTa(); }

    host.querySelector('#gpDraw').addEventListener('click', function () {
      if (busy) return;
      if (XZ.careGuard && !XZ.careGuard('glyph')) return;
      var g = XZ.glyphRoot();
      var drawCid = XZ.contactId();
      if (g.left <= 0) {
        XZ.toast('今天的字符都抽完了，' + tillTomorrow() + '再来。');
        return;
      }
      busy = true;
      bookEl.classList.add('gp-washing');
      heroEl.querySelector('.gp-big').innerHTML = '<span class="hint g-wash">洗一池字符…</span>';
      washTimer = setTimeout(function () {
        washTimer = null;
        busy = false;
        bookEl.classList.remove('gp-washing');
        var r = XZ.glyphDraw(drawCid);
        paintAll();
        if (!r) return;
        var o = XZ.glyphOf(r.id) || {};
        if (r.tier === 'flash') XZ.toast('闪光字符「' + XZ.glyphName(o) + '」——全池只有两枚。');
        else if (r.tier === 'rare') XZ.toast('稀有的「' + XZ.glyphName(o) + ' · ' + o.zh + '」，手气不错。');
        else if (r.dup) XZ.toast('「' + XZ.glyphName(o) + '」已经有了，叠成重复。');
      }, WASH);
    });

    /* 只看已收集：空册一行都不剩，收过哪一册才露哪一册；计数仍写总张数。 */
    host.querySelector('#gpFilter').addEventListener('click', function () {
      onlyGot = !onlyGot;
      this.setAttribute('aria-pressed', onlyGot ? 'true' : 'false');
      this.textContent = onlyGot ? '看全部字符' : '只看已收集';
      paintBook();
    });

    /* 稀有/闪光：19 稀有＋2 闪光，跟「只看已收集」叠加，不另存偏好。 */
    host.querySelector('#gpRare').addEventListener('click', function () {
      onlyRare = !onlyRare;
      this.setAttribute('aria-pressed', onlyRare ? 'true' : 'false');
      paintBook();
    });

    /* 集邮册里点亮的字格可点开详情（2026-11-30）：跟聊天旁注复用同一张卡，
       只给收过的格子手型；暗格保持不可点，不剧透没抽到的寓意。 */
    bookEl.addEventListener('click', function (e) {
      var el = e.target;
      while (el && el !== bookEl && !(el.classList && el.classList.contains('gp-got'))) el = el.parentNode;
      if (!el || el === bookEl) return;
      var id = el.getAttribute('data-id');
      if (!id) return;
      var g = XZ.glyphRoot();
      var gl = null;
      for (var i = 0; i < g.log.length; i++) {
        if (g.log[i].id === id) { gl = g.log[i]; break; }
      }
      if (!gl) gl = { id: id, who: g.mine[id] ? 'me' : 'ta' };
      XZ.openGlyphSheet(gl);
    });

    function onData() {
      /* 页开着时 TA 到点抽字符（glyphTick）也要照进册 */
      paintAll();
    }
    document.addEventListener('xz:data', onData);
    paintAll();

    /* 跨零点：glyphRoot 是懒重置，但页面只在 mount／xz:data 重画；
       挂着过夜会一直写「距明天…」并让 CTA 保持置灰。每分钟只看一眼日期，
       真换天才 touch 落账并重画；额度用完时顺手把倒计时刷新。 */
    var lastDay = XZ.glyphRoot().day;
    var checkDay = function () {
      /* ⚠ 先读原始存档的 day：glyphRoot() 自己会懒重置日期，先调用它就永远比不出换日。 */
      var today = new Date().toDateString();
      var raw = (XZ.data.glyphs || {})[XZ.contactId()] || {};
      if (raw.day && raw.day !== today) {
        XZ.glyphRoot();          /* 懒补我／TA 两本额度 */
        lastDay = today;
        if (XZ.touch) XZ.touch();
      } else if (XZ.glyphRoot().left <= 0) paintHero();
    };
    XZ.glyphRefreshCheck = checkDay;   /* 量具按它模拟零点，不用真等 60 秒 */
    var dayTimer = setInterval(checkDay, 60000);

    return function () {
      document.removeEventListener('xz:data', onData);
      clearInterval(dayTimer);
      if (XZ.glyphRefreshCheck === checkDay) XZ.glyphRefreshCheck = null;
      if (washTimer) { clearTimeout(washTimer); washTimer = null; }
      bookEl.classList.remove('gp-washing');
      busy = false;
    };
  };

  XZ.ViewGlyph = {
    mount: function (root) {
      root.innerHTML =
        '<div class="view gpage">' +
        topbar(glyphTitle()) +
        '</div>';
      root.querySelector('[data-go]').addEventListener('click', function () { XZ.back('home'); });
      /* 册子本体（含滚动区）由 glyphPane 自己摆 */
      var un = XZ.glyphPane(root.querySelector('.gpage'));
      /* 页开着时从抽屉里换了人：账由 glyphPane 按 xz:data 自己重画，标题也跟着换名字。 */
      function onData() {
        var t = root.querySelector('#gpTitle');
        if (t) t.textContent = glyphTitle();
      }
      document.addEventListener('xz:data', onData);
      return function () {
        document.removeEventListener('xz:data', onData);
        if (un) un();
      };
    }
  };
})();
