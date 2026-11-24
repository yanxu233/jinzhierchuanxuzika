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

  /* 标题带上这一位的名字：册子按人各一本，进谁的聊天页打开就是谁的
     （跟抽屉里那枚放大镜同一套范围口径，2026-11-20 晚）。 */
  function glyphTitle() {
    return '抽字符 · ' + XZ.contactName();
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
    var cls = 'gp-c' + (n ? '' : ' off');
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
      '<span class="em">' + XZ.glyphEmblemHTML(o, 19) + '</span>' +
      '<span class="w">' + XZ.esc(XZ.glyphName(o)) + '</span>' +
      (t !== 'norm' ? '<i class="star">' + (t === 'flash' ? '✦✦' : '✦') + '</i>' : '') +
      (n > 1 ? '<i class="n">×' + n + '</i>' : '') +
      (who ? '<em class="who">' + XZ.esc(who) + '</em>' : '') +
      '</span>';
  }

  /* ---------- 集邮册本体：塞进 host（整页的滚动区／联系人页的 #pfPane 都行） ----------
     返回卸载函数（摘掉 xz:data、清掉洗牌钟）。同一时刻只该挂一份。 */
  XZ.glyphPane = function (host) {
    /* 追加，不覆盖：整页壳里顶栏已经在了，联系人页的 #pfPane 由调用方先清空 */
    var scroll = document.createElement('div');
    scroll.className = 'gp-scroll';
    scroll.innerHTML =
      '<div class="gp-hero" id="gpHero"></div>' +
      '<button class="send gp-draw" id="gpDraw" type="button">抽一枚字符</button>' +
      '<div class="gp-stats" id="gpStats"></div>' +
      '<div class="gp-book" id="gpBook"></div>' +
      '<p class="gp-ta" id="gpTa"></p>';
    host.appendChild(scroll);
    host = scroll;

    var heroEl = host.querySelector('#gpHero');
    var statsEl = host.querySelector('#gpStats');
    var bookEl = host.querySelector('#gpBook');
    var taEl = host.querySelector('#gpTa');

    var busy = false, washTimer = null;

    function paintHero() {
      var g = XZ.glyphRoot();
      /* 2026-11-19 用户直派：那排 7px accent 蓝点（额度点）删掉——
         剩几次右边那句「还可抽 N 枚」本来就写着，点是重复信息。 */
      var luck = '<div class="gp-luck"><span>今日</span>' +
        '<span>' + (g.left > 0 ? '还可抽 ' + g.left + ' 枚' : '抽完了 · 零点再来') + '</span></div>';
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
        big = '<div class="gp-big"><span class="hint">字池里躺着 ' + XZ.glyphPoolSize() +
          ' 枚字符，每一枚都有自己的图案与寓意。<br>抽中哪枚全凭运气——你和 TA 抽到的，都点亮同一本册。</span></div>';
      }
      heroEl.innerHTML = luck + big;
    }

    function paintStats() {
      var s = XZ.glyphStatsOf();
      statsEl.innerHTML = '<span>收集 ' + s.got + '/' + s.total + '</span>' +
        '<span>稀有 ' + s.rare + '</span><span>闪光 ' + s.flash + '</span>';
    }

    function paintBook() {
      var g = XZ.glyphRoot();
      bookEl.innerHTML = XZ.GLYPHS.map(function (c) {
        var ids = (c.list || []).map(function (o) { return o.w; });
        var got = 0;
        ids.forEach(function (id) { if (g.mine[id] || g.ta[id]) got++; });
        return '<div class="gp-chap" id="chap-' + c.id + '">' +
          '<div class="gp-chap-hd"><b>' + XZ.esc(c.name) + '</b><small>' + XZ.esc(c.sub) + '</small>' +
          '<span class="gp-stamp">' + got + ' / ' + ids.length + '</span></div>' +
          '<div class="gp-grid">' + ids.map(function (id) { return tile(id, g); }).join('') + '</div>' +
          '</div>';
      }).join('');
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
        taEl.innerHTML = XZ.esc(XZ.ta('TA 还没路过字池。他每隔一阵会自己抽一枚字符，抽中就落进聊天。')) + quota;
        return;
      }
      var o = XZ.glyphOf(hit.id) || {};
      taEl.innerHTML = XZ.esc(XZ.ta('TA 最近抽中「' + XZ.glyphName(o) + ' · ' + o.zh + '」')) +
        '<time>' + XZ.dayLabel(hit.t) + ' · ' + XZ.hm(hit.t) + '</time>' + quota;
    }

    function paintAll() { paintHero(); paintStats(); paintBook(); paintTa(); }

    host.querySelector('#gpDraw').addEventListener('click', function () {
      if (busy) return;
      var g = XZ.glyphRoot();
      if (g.left <= 0) {
        XZ.toast('今天的字符都抽完了，零点再来。');
        return;
      }
      busy = true;
      heroEl.querySelector('.gp-big').innerHTML = '<span class="hint g-wash">洗一池字符…</span>';
      washTimer = setTimeout(function () {
        washTimer = null;
        busy = false;
        var r = XZ.glyphDraw();
        paintAll();
        if (!r) return;
        var o = XZ.glyphOf(r.id) || {};
        if (r.tier === 'flash') XZ.toast('闪光字符「' + XZ.glyphName(o) + '」——全池只有两枚。');
        else if (r.tier === 'rare') XZ.toast('稀有的「' + XZ.glyphName(o) + ' · ' + o.zh + '」，手气不错。');
        else if (r.dup) XZ.toast('「' + XZ.glyphName(o) + '」已经有了，叠成重复。');
      }, WASH);
    });

    function onData() {
      /* 页开着时 TA 到点抽字符（glyphTick）也要照进册 */
      paintAll();
    }
    document.addEventListener('xz:data', onData);
    paintAll();

    return function () {
      document.removeEventListener('xz:data', onData);
      if (washTimer) { clearTimeout(washTimer); washTimer = null; }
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
