/* 牌桌只剩占卜一页（2026-11-19）：
     占卜   #/divine  —— 塔罗 / 雷诺曼，XZ.drawDivineN 出牌。
   ⚠ 抽字卡的**整页**（#/xinxun，三本主题册 + 一张大牌 + 两行手牌）已退场：
     用户口径「抽字卡就是在聊天里显示和使用的功能」——它现在只住在聊天页里
     那枚 **#cdPanel 就地抽屉**（本体＝view-profile 的 paneCards）；
     整页的代码挪去了 _retired/js/view-xinxun-page.js（不加载，要接回随时能拿）。
     老链接 #/xinxun?deck=tarot|lenormand 仍由 app.js 重定向到占卜页。
   牌册（data.xinxun.sessions）与 markSeen('xinxun') 都被占卜页接着用，别删。

   2026-11-26 用户口径「序字卡只需要显示牌面意思 / 去掉图片，纯文字」：
   牌面册（用户导入 dvimg: 图）整块退场；顶栏那枚改「牌意」＝118 张牌的纯文字图鉴。
   牌面只给关键词＋核心牌意，塔罗另列正位／逆位两栏，抽到那一面标出来。
   历史记录升成整页：能展开看牌意、能删单条／清空，存档键仍是 data.xinxun.sessions。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  /* 顶栏「牌意」那枚图标：一张立牌＋牌面一枚四角星，跟占卜自己的牌同一副
     语言（24 格 / 1.5 细线 / 圆头圆角）；app.js 的 DI 没露到页面侧，就地画一枚。 */
  var ICO_ARTS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="6" y="3.2" width="12" height="17.6" rx="2.2"/>' +
    '<path d="M12 8.4l.8 2.4 2.4.8-2.4.8-.8 2.4-.8-2.4-2.4-.8 2.4-.8Z"/></svg>';

  /* 旧存档里的用途槽：老记录按组名认，认不出就回「牌」 */
  var OLD = { main: '主字卡', open: '开场', view: '印象', reason: '没说出口', dream: '梦境', ask: '问句' };

  function st(cid) { return XZ.xinxunOf(cid); }

  /* 牌册的账：抽过的每一手都记在同一本里。
     cards 存紧凑快照 {deck,i,name,u}，牌意现算——牌库改文案时历史跟着改，不焊死。
     老记录只有 text，没有 cards，照原样显示。 */
  function compact(cards) {
    return (cards || []).filter(Boolean).map(function (c) {
      return { deck: c.deck || 'tarot', i: c.i || '', name: c.name || '', u: !!c.u };
    });
  }

  /* 2026-12-04 用户口径「我是要保存所有历史记录」：抽过的每一手全留，不封顶。
     （原来悄悄截到 120 条，最早的那几手会被挤掉——这行撤了。） */
  /* v396：返回这一手的落账时间（毫秒）。今日牌与当前读数靠它对上「是不是同一手」，
     不再按牌面猜（同一天抽到同样一张牌是另一手）。 */
  function record(cid, g, gn, text, q, cards) {
    var s = st(cid);
    s.sessions = s.sessions || [];
    var stamp = Date.now();
    s.sessions.unshift({ t: stamp, g: g, gn: gn, text: text, q: q || '', cards: compact(cards) });
    return stamp;
  }

  /* ---------- 今日牌（2026-12-04） ----------
     每天在这一位抽的第一手自动标成「今日牌」，页顶挂着，抽新牌前一直看得到。
     账在 s.divToday：day 是 toDateString()（与今日留言同一口径），cards 存快照
     ＋牌意（kw/text 抽的时候现算好存死）——TA 开场提牌（core.js 的
     divineTaMention）读这份快照，不依赖 divine.js（它是占卜页懒加载的）。 */
  function todaySnap(cid, cards, deck, by, q, stamp) {
    var day = new Date().toDateString();
    var s = st(cid);
    if (s.divToday && s.divToday.day === day) return;   /* 每日第一手：今天已标过就不再换 */
    s.divToday = {
      day: day, deck: deck || 'tarot', by: by || 'me', q: q || '',
      at: Number(stamp) || 0,   /* 哪一手（与 sessions 的 t 同一枚），页顶去重用 */
      cards: (cards || []).filter(Boolean).map(function (c) {
        var m = meaningOf(c, !!c.u);
        return { deck: c.deck || 'tarot', i: c.i || '', name: c.name || '', u: !!c.u, kw: m.kw || '', text: m.text || '' };
      })
    };
  }

  function todayHTML(t) {
    if (!t || !Array.isArray(t.cards) || !t.cards.length) return '';
    var isToday = t.day === new Date().toDateString();
    var d = new Date(t.day);
    var dayLab = isToday ? '今日牌'
      : (isNaN(d.getTime()) ? '上一次的牌' : (d.getMonth() + 1) + '月' + d.getDate() + '日的牌');
    var rows = t.cards.filter(Boolean).map(function (c) {
      return '<span class="dv-today-card"><b>' + XZ.esc(c.name || '') + '</b>' +
        (c.deck === 'tarot' ? '<i>' + (c.u ? '逆' : '正') + '</i>' : '') +
        '<span>' + XZ.esc(c.kw || '') + '</span></span>';
    }).join('');
    return '<div class="dv-today-hd"><span class="dv-today-lab">' + dayLab + '</span>' +
      (t.q ? '<span class="dv-today-q">问 · ' + XZ.esc(t.q) + '</span>' : '') + '</div>' +
      '<div class="dv-today-cards">' + rows + '</div>' +
      (isToday ? '' : '<p class="dv-today-hint">今天还没抽——抽一手，就是今天的牌</p>');
  }

  function albumLabel(s) {
    if (s.gn) return s.gn;
    var g = s.g && XZ.groupById ? XZ.groupById(s.g) : null;
    if (g) return g.name;
    return OLD[s.g] || XZ.deckName(s.g) || '牌';
  }

  /* 拼给界面看的字：英文档把那几段拼句按「零件」翻（整串拼好再翻是命中不了的），
     简体／繁體档原样返回（繁體那一层由 lang.js 的 DOM 转换兜）。 */
  function TL(v) {
    var t = String(v == null ? '' : v);
    return XZ.lang && XZ.lang.conv ? XZ.lang.conv(t) : t;
  }

  /* 从快照取牌意：先查现牌库，查不到再回退到老快照里的 mean。 */
  function meaningOf(c, rev) {
    var full = c && XZ.divineCardOf ? XZ.divineCardOf(c.deck, c.i) : null;
    if (full) return XZ.divineMeaning(full, rev);
    if (!c) return { kw: '', text: '', rev: false };
    return {
      kw: c.kw || c.mean || '',
      text: (rev && c.rv) || c.core || c.mean || '',
      rev: !!rev
    };
  }

  function readingStamp(cid, last, cards) {
    var key = JSON.stringify(compact(cards));
    var list = st(cid).sessions || [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!s || !Number(s.t)) continue;
      if (s.g !== last.deck || String(s.q || '') !== String(last.q || '')) continue;
      if (JSON.stringify(compact(s.cards)) === key) return Number(s.t);
    }
    return Date.now();
  }

  function readingText(cid, last, cards, stamp) {
    var lines = ['序字卡 · 占卜记录'];
    lines.push('日期：' + XZ.dayLabel(stamp) + ' ' + XZ.hm(stamp));
    lines.push('牌副：' + (XZ.deckName(last.deck) || '牌'));
    lines.push('抽牌：' + (last.by === 'ta' ? XZ.taWordOf(cid) : '我'));
    if (last.q) lines.push('问题：' + last.q);
    lines.push('');
    cards.forEach(function (c, i) {
      var m = meaningOf(c, !!c.u);
      lines.push((i + 1) + '. ' + (c.name || '牌') +
        (c.deck === 'tarot' ? (c.u ? '（逆位）' : '（正位）') : ''));
      if (m.kw) lines.push('关键词：' + m.kw);
      if (m.text) lines.push('牌意：' + m.text);
      lines.push('');
    });
    return XZ.lang.conv(lines.join('\n').trim());
  }

  function readingFilename(ts) {
    var d = new Date(ts);
    function p(n) { return ('0' + n).slice(-2); }
    return '序字卡-占卜-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) +
      '-' + p(d.getHours()) + p(d.getMinutes()) + '.txt';
  }

  /* 全部历史一键导出（2026-12-04 用户口径「保存所有历史记录」的另一半：
     留得住，也带得走）。每手一段，格式与单手导出同一家。 */
  function allReadingsText(cid) {
    var list = (st(cid).sessions || []).slice();
    var lines = ['序字卡 · 占卜记录（全部 ' + list.length + ' 手）', '导出时间：' + XZ.dayLabel(Date.now()) + ' ' + XZ.hm(Date.now()), ''];
    list.forEach(function (s) {
      lines.push('—— ' + XZ.dayLabel(s.t) + ' ' + XZ.hm(s.t) + ' · ' + albumLabel(s) + ' ——');
      if (s.q) lines.push('问题：' + s.q);
      var cards = Array.isArray(s.cards) ? s.cards.filter(Boolean) : [];
      if (cards.length) {
        cards.forEach(function (c, i) {
          var m = meaningOf(c, !!c.u);
          lines.push((i + 1) + '. ' + (c.name || '牌') +
            (c.deck === 'tarot' ? (c.u ? '（逆位）' : '（正位）') : ''));
          if (m.kw) lines.push('关键词：' + m.kw);
          if (m.text) lines.push('牌意：' + m.text);
        });
      } else if (s.text) {
        lines.push(s.text);
      }
      lines.push('');
    });
    return XZ.lang.conv(lines.join('\n').trim());
  }

  function allReadingsFilename() {
    var d = new Date();
    function p(n) { return ('0' + n).slice(-2); }
    return '序字卡-占卜-全部-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) +
      '-' + p(d.getHours()) + p(d.getMinutes()) + '.txt';
  }

  function copyReading(text) {
    var ok = function () { XZ.toast('牌意已复制'); };
    var no = function () { XZ.toast('这台浏览器不让网页复制，试试导出。'); };
    function legacy() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;left:-999px;top:0;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        var r = document.execCommand('copy');
        document.body.removeChild(ta);
        return r;
      } catch (e) { return false; }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok, function () { if (legacy()) ok(); else no(); });
    } else if (legacy()) ok(); else no();
  }

  /* 一张牌的正／逆两栏：抽到的那一面亮起来，另一面留在旁边压浅一档。
     drawn=false（图鉴／历史折开）时两面都不标；雷诺曼只有一栏，恒亮。
     v425（2026-12-09）：真抽出来的那一手只读抽到的那一面——另一面收进 <details>，
     点开才看。旧写法两面并排、各占一段正文，抽到正位的人也要读一遍逆位的解释，
     读起来像「两件不相干的事摆在同一张纸上」。两面仍都留在 DOM 里（量具按
     .dv-face .dv-side / .dv-read .dv-side 数栏，.is-on 只给抽到的那一面）。 */
  function sideHTML(kw, text, label, on) {
    return '<div class="dv-side' + (on ? ' is-on' : '') + '">' +
      '<span class="dv-orient">' + XZ.esc(label) + '</span>' +
      '<span class="dv-kw">' + XZ.esc(kw || '') + '</span>' +
      '<span class="dv-core">' + XZ.esc(text || '') + '</span></div>';
  }

  function cardMeanHTML(c, drawnRev, drawn, compactMode) {
    if (!c) return '';
    if (c.deck === 'tarot') {
      var up = meaningOf(c, false), rv = meaningOf(c, true);
      if (!drawn) {
        return sideHTML(up.kw, up.text, '正位', false) +
          sideHTML(rv.kw, rv.text, '逆位', false);
      }
      var onSide = drawnRev
        ? sideHTML(rv.kw, rv.text, '逆位', true)
        : sideHTML(up.kw, up.text, '正位', true);
      var altSide = drawnRev
        ? sideHTML(up.kw, up.text, '正位', false)
        : sideHTML(rv.kw, rv.text, '逆位', false);
      return onSide +
        '<details class="dv-alt">' +
        '<summary>' + (drawnRev ? '正位' : '逆位') + '怎么看</summary>' +
        altSide + '</details>';
    }
    var one = meaningOf(c, false);
    return sideHTML(one.kw, one.text, compactMode ? '牌意' : '牌意', !compactMode || !!drawn);
  }

  /* ---------- 历史记录（整页） ---------- */

  function openAlbum(cid) {
    var filter = 'all';
    var query = '';
    var opened = {};
    var listEl = null, countEl = null, qEl = null, qxEl = null;

    function normText(text) {
      var s = String(text == null ? '' : text);
      return XZ.lang && XZ.lang.norm ? XZ.lang.norm(s) : s;
    }

    function dateBits(ts) {
      var d = new Date(Number(ts) || 0);
      if (!Number(ts) || isNaN(d.getTime())) return [];
      function p(n) { return ('0' + n).slice(-2); }
      var y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
      return [
        XZ.dayLabel(ts), XZ.hm(ts),
        y + '-' + p(m) + '-' + p(day),
        y + '.' + p(m) + '.' + p(day),
        m + '月' + day + '日',
        m + '.' + p(day),
        p(m) + '.' + p(day),
        m + '/' + day + '/' + y
      ];
    }

    function matches(s) {
      if (filter !== 'all' && s.g !== filter) return false;
      var terms = normText(query).trim().toLowerCase().split(/\s+/).filter(Boolean);
      if (!terms.length) return true;
      var cards = Array.isArray(s.cards) ? s.cards : [];
      var chunks = [s.q, s.text, s.gn, albumLabel(s)].concat(dateBits(s.t));
      cards.forEach(function (c) {
        if (!c) return;
        chunks.push(c.name);
        var up = meaningOf(c, false), rv = meaningOf(c, true);
        chunks.push(up.kw, up.text, rv.kw, rv.text);
      });
      var hay = normText(chunks.join(' ')).toLowerCase();
      return terms.every(function (term) { return hay.indexOf(term) >= 0; });
    }

    function rowHTML(s) {
      var open = !!opened[s.t];
      var cards = Array.isArray(s.cards) ? s.cards : [];
      var detail = cards.length
        ? '<div class="dvhist-detail">' + cards.map(function (c) {
          return '<div class="dvhist-card">' +
            '<b>' + XZ.esc(c.name || '') + '</b>' +
            cardMeanHTML(c, !!c.u, false, true) + '</div>';
        }).join('') + '</div>'
        : '<div class="dvhist-detail dvhist-legacy">' + XZ.esc(s.text || '') + '</div>';
      return '<div class="dvhist-item' + (open ? ' open' : '') + '">' +
        '<button type="button" class="dvhist-row" data-exp="' + s.t + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
        '<span class="dvhist-when">' + XZ.esc(XZ.dayLabel(s.t) + ' · ' + XZ.hm(s.t)) + '</span>' +
        '<span class="dvhist-tag">' + XZ.esc(albumLabel(s)) + '</span>' +
        (s.q ? '<span class="dvhist-q">问 · ' + XZ.esc(s.q) + '</span>' : '') +
        '<span class="dvhist-tx">' + XZ.esc(s.text) + '</span>' +
        '</button>' +
        '<button type="button" class="dvhist-del" data-del="' + s.t + '" aria-label="删掉这一手">×</button>' +
        (open ? detail : '') + '</div>';
    }

    function paint() {
      if (!listEl) return;
      var all = (st(cid).sessions || []).slice();
      var items = all.filter(matches);
      listEl.innerHTML = items.length
        ? '<div class="dvhist-list">' + items.map(rowHTML).join('') + '</div>'
        : '<div class="empty">' + (all.length
          ? '没有找到这一手。换个词，或清空筛选。'
          : '还没有抽过牌。翻一张，看看落下来的是什么。') + '</div>';
      if (countEl) {
        var narrowed = filter !== 'all' || !!query.trim();
        countEl.textContent = narrowed ? '找到 ' + items.length + ' / ' + all.length + ' 手' : '共 ' + all.length + ' 手';
      }
      if (qxEl) qxEl.hidden = !query.length;
      var seg = document.querySelector('.dvhist-seg');
      if (seg) seg.querySelectorAll('[data-f]').forEach(function (b) {
        b.classList.toggle('on', b.dataset.f === filter);
      });
    }

    var body =
      '<div class="dvhist">' +
      '<div class="dvhist-find">' + XZ.icon.search +
      '<input class="input dvhist-qin" id="dvHistQ" type="search" placeholder="搜问题、牌名或日期" autocomplete="off" enterkeyhint="search" aria-label="搜索历史记录">' +
      '<button class="dvhist-qx" type="button" id="dvHistQX" aria-label="清空搜索" hidden>×</button>' +
      '</div>' +
      '<div class="dvhist-count" id="dvHistCount" aria-live="polite"></div>' +
      '<div class="dvhist-bar">' +
      '<div class="seg dvhist-seg">' +
      '<button type="button" data-f="all" class="on">全部</button>' +
      '<button type="button" data-f="tarot">塔罗</button>' +
      '<button type="button" data-f="lenormand">雷诺曼</button>' +
      '</div>' +
      '<button type="button" class="pbtn ghost dvhist-exp" id="dvHistExp">导出全部</button>' +
      '<button type="button" class="pbtn ghost dvhist-clear" id="dvHistClear">清空</button>' +
      '</div>' +
      '<div id="dvHistList"></div></div>';

    XZ.sheet('历史记录', body, function (bd) {
      listEl = bd.querySelector('#dvHistList');
      countEl = bd.querySelector('#dvHistCount');
      qEl = bd.querySelector('#dvHistQ');
      qxEl = bd.querySelector('#dvHistQX');
      paint();

      qEl.addEventListener('input', function (e) {
        XZ.keepCaret(qEl, function () { query = qEl.value; paint(); }, e.isComposing);
      });
      qEl.addEventListener('compositionend', function () {
        XZ.keepCaret(qEl, function () { query = qEl.value; paint(); }, false);
      });
      qxEl.addEventListener('click', function () {
        query = '';
        qEl.value = '';
        paint();
        qEl.focus();
      });

      bd.addEventListener('click', function (e) {
        var segBtn = e.target.closest('.dvhist-seg [data-f]');
        if (segBtn) {
          filter = segBtn.dataset.f;
          paint();
          return;
        }
        if (e.target.closest('#dvHistExp')) {
          var all = (st(cid).sessions || []).length;
          if (!all) { XZ.toast('还没有抽过牌，先抽一手'); return; }
          var done = XZ.download(allReadingsFilename(), allReadingsText(cid), 'text/plain');
          XZ.toast(done ? '全部 ' + all + ' 手已导出' : '导出失败，试试复制');
          return;
        }
        if (e.target.closest('#dvHistClear')) {
          XZ.confirm({ title: '清空历史记录', body: '抽过的牌都收不回来。', okText: '清空', danger: true })
            .then(function (yes) {
              if (!yes) return;
              st(cid).sessions = [];
              opened = {};
              query = '';
              filter = 'all';
              qEl.value = '';
              XZ.save();
              paint();
              XZ.toast('历史记录清空了');
            });
          return;
        }
        var del = e.target.closest('[data-del]');
        if (del) {
          var at = Number(del.dataset.del);
          XZ.confirm({ title: '删掉这一手', body: '这一手的牌意也一起收走，删了找不回来。', okText: '删掉', danger: true })
            .then(function (yes) {
              if (!yes) return;
              var s = st(cid);
              s.sessions = (s.sessions || []).filter(function (x) { return Number(x.t) !== at; });
              delete opened[at];
              XZ.save();
              paint();
            });
          return;
        }
        var row = e.target.closest('[data-exp]');
        if (row) {
          var t = Number(row.dataset.exp);
          if (opened[t]) delete opened[t]; else opened[t] = 1;
          paint();
        }
      });
    }, { full: true });
  }

  /* ---------- 牌意图鉴（顶栏「牌意」；替掉原图片导入的牌面册） ---------- */

  function openDex(cid) {
    var view = st(cid).divDeck || 'tarot';
    var q = '';
    var openKey = '';
    var listEl = null;

    function groupOf(c) {
      if (c.deck !== 'tarot') return '';
      var p = c.i.charAt(0);
      return p === 't' ? '大阿尔克那' : ({ w: '权杖', c: '圣杯', s: '宝剑', p: '钱币' }[p] || '');
    }

    function match(c) {
      if (!q) return true;
      var text = [c.name, c.en, c.kw, c.core, c.rvKw, c.rv].join(' ').toLowerCase();
      return text.indexOf(q.toLowerCase()) >= 0;
    }

    function itemHTML(c) {
      var open = openKey === c.i;
      var m = XZ.divineMeaning(c, false);
      return '<div class="dvdx-cell' + (open ? ' open' : '') + '">' +
        '<button type="button" class="dvdx-item" data-card="' + XZ.esc(c.i) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
        '<span class="dvdx-n">' + XZ.esc(c.n !== undefined && c.n !== null ? String(c.n) : '') + '</span>' +
        '<b>' + XZ.esc(c.name) + '</b><span class="dvdx-en">' + XZ.esc(c.en || '') + '</span>' +
        '<span class="dvdx-kw">' + XZ.esc(m.kw) + '</span>' +
        '<span class="dvdx-core">' + XZ.esc(m.text) + '</span></button>' +
        (open ? '<div class="dvdx-detail"><span class="dvdx-cap">' +
          XZ.esc([XZ.deckName(c.deck), groupOf(c), c.en].filter(Boolean).join(' · ')) + '</span>' +
          cardMeanHTML(c, false, false, true) + '</div>' : '') + '</div>';
    }

    function paint() {
      if (!listEl) return;
      var pile = (XZ.DIVINE[view] || []).filter(match);
      var html = '';
      if (!pile.length) {
        html = '<div class="empty">没有对上这一句的牌。换个词试试。</div>';
      } else {
        var groups = view === 'tarot'
          ? ['大阿尔克那', '权杖', '圣杯', '宝剑', '钱币']
          : [''];
        groups.forEach(function (g) {
          var list = pile.filter(function (c) { return groupOf(c) === g; });
          if (!list.length) return;
          if (g) html += '<div class="dvdx-gh">' + XZ.esc(g) + ' · ' + list.length + ' 张</div>';
          html += list.map(itemHTML).join('');
        });
      }
      listEl.innerHTML = html;
      var stat = document.querySelector('#dvDxStat');
      if (stat) stat.textContent = '共 ' + pile.length + ' 张' + (q ? ' · 对上这一句' : '');
      var seg = document.querySelector('.dvdx-seg');
      if (seg) seg.querySelectorAll('[data-v]').forEach(function (b) {
        b.classList.toggle('on', b.dataset.v === view);
      });
    }

    var body =
      '<div class="dvdx">' +
      '<div class="dvdx-bar">' +
      '<div class="seg dvdx-seg">' + XZ.DECKS.map(function (d) {
        return '<button type="button" data-v="' + d.id + '"' + (d.id === view ? ' class="on"' : '') + '>' +
          XZ.esc(d.name) + '</button>';
      }).join('') + '</div>' +
      '<input type="search" class="rp-input dvdx-q" id="dvDxQ" maxlength="16" ' +
      'placeholder="搜牌名或关键词…" autocomplete="off">' +
      '</div>' +
      '<p class="hint" id="dvDxStat"></p>' +
      '<div id="dvDxList"></div></div>';

    XZ.sheet('牌意', body, function (bd) {
      listEl = bd.querySelector('#dvDxList');
      paint();
      /* 2026-11-29 全站查同类：这条输入回调会重画牌意列表（行数跟着结果变），
         包 keepCaret 兜光标；组词收尾再补一次（安卓有的输入法不补发终态 input）。 */
      var dxQEl = bd.querySelector('#dvDxQ');
      function onDxQ(e) {
        var composing = !!(e && e.isComposing);
        var run = function () {
          q = dxQEl.value.trim();
          openKey = '';
          paint();
        };
        if (XZ.keepCaret) XZ.keepCaret(dxQEl, run, composing);
        else if (!composing) run();
      }
      dxQEl.addEventListener('input', onDxQ);
      dxQEl.addEventListener('compositionend', function () { onDxQ(null); });
      bd.addEventListener('click', function (e) {
        var v = e.target.closest('.dvdx-seg [data-v]');
        if (v) {
          view = v.dataset.v;
          openKey = '';
          paint();
          return;
        }
        var it = e.target.closest('[data-card]');
        if (!it) return;
        openKey = openKey === it.dataset.card ? '' : it.dataset.card;
        paint();
      });
    }, { full: true });
  }

  /* ===================== 占卜（塔罗 / 雷诺曼） ===================== */

  var WHO = [{ k: 'me', n: '我来抽' }, { k: 'ta', n: '让 TA 抽' }];
  var TA_WASH = 1100;
  var ME_WASH = 700;
  var MAX_DRAW = 3;
  var PILE_COLS = 4, PILE_ROWS = 3;
  var SPREAD = PILE_COLS * PILE_ROWS;
  var FLIP_MS = 620;
  var TA_GAP = 340;

  /* 想问的事：多行书写线，120 字。预设问题整块撤掉（2026-11-27 用户口径
     「不需要有任何预设问题」），问什么只由用户自己写。
     草稿存 s.divQ——刷新不丢，但换手不自动清空。 */
  var ASK_MAX = 120;

  function topbar(title) {
    return '<header class="topbar">' +
      '<button class="tb" data-go="home" aria-label="返回">' + XZ.icon.back + '</button>' +
      '<span class="tb-title">' + title + '</span>' +
      '<div class="tb-acts">' +
      '<button class="tb tb-txt" data-act="dex" type="button" aria-label="牌意" title="牌意">' +
        ICO_ARTS + '<span style="display:none">牌意</span></button>' +
      '<button class="tb tb-txt" data-act="album" type="button" aria-label="历史记录" title="历史记录">' +
        (XZ.icon.history || '') + '<span style="display:none">历史记录</span></button>' +
      '</div>' +
      '</header>';
  }

  function wireBar(root, cid) {
    root.querySelector('[data-go]').addEventListener('click', function () { XZ.back('home'); });
    root.querySelector('[data-act="album"]').addEventListener('click', function () { openAlbum(cid); });
    root.querySelector('[data-act="dex"]').addEventListener('click', function () { openDex(cid); });
  }

  function cardsOf(div) {
    if (!div) return [];
    if (Array.isArray(div.cards)) return div.cards.filter(Boolean);
    if (div.card) return [div.card];
    if (div.name) return [div];
    return [];
  }

  function divineSay(cards) {
    return cards.map(function (c) {
      var m = meaningOf(c, !!c.u);
      return '「' + (c.name || '') + '」' + (m.rev ? '（逆）' : '') + '——' + m.kw;
    }).join('  ');
  }

  function divineRecord(cards) {
    return cards.map(function (c) {
      var m = meaningOf(c, !!c.u);
      return (c.name || '') + (m.rev ? '（逆）' : '') + '——' + m.kw;
    }).join(' ／ ');
  }

  XZ.ViewDivine = {
    mount: function (root) {
      if (XZ.featOn && !XZ.featOn('divine')) { if (XZ.toast) XZ.toast('「占卜」已关闭 · 去 设置 → 功能开关 打开'); location.hash = '#/home'; return; }
      /* 群聊不是一位联系人（2026-12-15）：占卜页有「谁来抽 TA」这一档，
         群聊里没有单独的 TA——直接回聊天页并说明，不给群建占卜账。 */
      if (XZ.isGroup && XZ.isGroup()) {
        if (XZ.toast) XZ.toast('群聊里没有单独的 TA，占卜只在单聊里用。');
        location.hash = '#/home';
        return;
      }
      var pageCid = XZ.contactId();
      var s = st(pageCid);
      var qm = (location.hash.split('?')[1] || '').match(/deck=(tarot|lenormand)/);
      s.divDeck = (qm && qm[1]) || s.divDeck || 'tarot';

      var drawer = 'me';
      var busy = false;
      var question = typeof s.divQ === 'string' ? s.divQ : '';
      var phase = 'idle';
      /* 「牌面这一手画过没有」的签名（2026-12-01，用户：「很多页面都莫名其妙的自动抖动，
         有重新出现页面动画」）：paintDivine 会把整块牌面 innerHTML 重写，而 .dv-mini
         带着 dvin 入场动画——以前 onData（TA 来一句、30 秒那拍落账）也走这里，
         于是人没碰这一页，牌面也会重新翻一遍。同一手牌／同一副／同一个抽签人就不再重画；
         真换了牌（抽完、换副、换人、再抽一手）签名变了，入场动画照旧播。 */
      var idlePaintSig = null;
      var pending = [];
      var pickedSlots = [];
      var cardOfSlot = {};
      var pickBy = 'me';
      var timers = [];

      function later(fn, ms) {
        var t = setTimeout(function () {
          timers = timers.filter(function (x) { return x !== t; });
          fn();
        }, ms);
        timers.push(t);
        return t;
      }
      function clearTimers() {
        timers.forEach(clearTimeout);
        timers = [];
      }
      function abortPick() {
        clearTimers();
        busy = false;
        phase = 'idle';
        pending = [];
        pickedSlots = [];
        cardOfSlot = {};
      }
      /* v427：新的一手、或从牌桌退回读数时，把这一屏各自从头看——.dv-stage 是
         自己的滚动口，上一手翻到一半的滚动位置会留在同一个 scrollTop 上，
         换短内容时读作「结果页从中间开始」。 */
      function stageTop() {
        if (stageEl) { try { stageEl.scrollTop = 0; } catch (e) {} }
      }
      /* 挑牌时改牌副／换人／改张数会把翻了一半的牌整手作废（abortPick），
         原来一声不响；给一句回执，别让人以为是自己点空了。 */
      function dropPickNotice() {
        if (phase === 'pick') XZ.toast('换了设置，这一手重来');
      }

      s.divCount = Math.max(1, Math.min(MAX_DRAW, parseInt(s.divCount, 10) || 1));

      root.innerHTML =
        '<div class="view dv-page">' +
        topbar('占卜') +
        /* v133 页头：跟字卡库／信箱同一副左对齐标题＋一行副标；
           原来顶栏下面直接是牌组控件，读起来像设置表而不是一张牌面。 */
        /* v138：页头 h1 节点与类名一个不动（量具/字体巡检按它找），视觉上退到读屏；
           顶栏那一枚「占卜」才是这一页唯一的标题，页头只留一行副标。 */
        /* v143：副标「抽一张牌，问一句此刻最想问的」跟牌背、牌下说明重复，撤掉；
           .lib-head 与 .lib-book 节点留着（量具/字体巡检按它们找）。 */
        '<div class="lib-head">' +
        '<h1 class="lib-book">占卜</h1>' +
        '</div>' +
        /* v138：三排控件＋问句收进同一张卡（.dv-setup），卡内不画线，行与行只靠留白。
           v146：卡头改成可点的折叠条；抽牌阶段整叠收起成一行摘要，首屏让给牌阵。
           #dvDecks / #dvWho / #dvCounts / #dvAsk / #dvAskN / #dvAskClr 一个没改——
           量具全按这些钩子找（程序 .click() 对折叠起来的节点照旧生效）。 */
        /* 今日牌挂设置卡上方：抽过就显示，没抽时 #dvToday 是空壳（:empty 不占位） */
        '<div id="dvToday" class="dv-today">' + todayHTML(s.divToday) + '</div>' +
        '<div class="dv-setup" id="dvSetup">' +
        /* v392：卡头按阶段换两种样子——没在抽牌时只是「这一卦 ＋ 牌副·张数」，
           没有箭头（那时没有可折叠的东西，摆了也是个按了没反应的假按钮）；
           洗牌／挑牌时整行才是真按钮，右端「改设置／收起」＋细线箭头。
           箭头不再用字符 ⌄：那枚在部分机型字库里偏上、粗细也不对，像掉出来的一笔。 */
        '<button class="dv-setup-toggle" type="button" id="dvSetupToggle" aria-controls="dvSetupBody" aria-expanded="true">' +
        '<span class="dv-setup-lab">这一卦</span>' +
        '<span class="dv-setup-meta" id="dvSetupMeta"></span>' +
        '<span class="dv-setup-sum" id="dvSetupSum"></span>' +
        /* 这枚不做 aria-hidden：它是按钮真正说「改设置／收起」的那两个字，
           藏起来读屏就只会念一串摘要（v392 巡检发现）。箭头 SVG 仍藏。 */
        '<span class="dv-setup-more" id="dvSetupMore"></span>' +
        '<span class="dv-setup-arw" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"' +
          ' stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9.5 6 6 6-6"/></svg></span>' +
        '</button>' +
        '<div class="dv-setup-body" id="dvSetupBody">' +
        /* v467：逐项照言字卡占卜那一叠排——先写问句，再挑牌副／谁来抽／抽几张，
           最后一行说明＋通栏「开始抽牌」；起卦屏下方不再挂牌背，洗牌时才出牌背。 */
        '<div class="dv-askbar">' +
        '<div class="dv-ask-hd">' +
        '<label class="dv-ask-t" for="dvAsk">想问的事</label>' +
        '<span class="dv-ask-n" id="dvAskN">0 / ' + ASK_MAX + '</span>' +
        '</div>' +
        '<div class="dv-ask-line">' +
        '<textarea class="rp-input dv-ask" id="dvAsk" rows="2" maxlength="' + ASK_MAX +
        '" placeholder="这轮想问什么？写一句，或留空直接抽。">' + XZ.esc(question) + '</textarea>' +
        '<button class="dv-ask-clr" type="button" id="dvAskClr" aria-label="清空" hidden>×</button>' +
        '</div>' +
        '</div>' +
        '<div class="dv-deckbar dv-row"><span class="dv-lb">牌副</span><div class="dv-decks" id="dvDecks"></div></div>' +
        '<div class="dv-deckbar dv-row"><span class="dv-lb">谁来抽</span><div class="seg" id="dvWho"></div></div>' +
        '<div class="dv-deckbar dv-countbar dv-row"><span class="dv-lb">抽几张</span><div class="seg" id="dvCounts"></div></div>' +
        '<p class="dv-mode-use" id="dvModeUse"></p>' +
        '<button class="dv-start" type="button" id="dvStart">开始抽牌</button>' +
        '<p class="dv-foot" id="dvFoot">抽完只显示牌意文字，可复制、导出或记进聊天。</p>' +
        '</div>' +
        '</div>' +
        '<div class="dv-stage"><div class="dv" id="dvBox"></div></div>' +
        /* v396：抽完一手的播报位（读屏专用）。放在 #dvBox 外面——#dvBox 会整块重画，
           里面的 role=status 节点是「新插入的」，多数读屏不会主动念。 */
        '<p class="dv-sr" id="dvSr" role="status" aria-live="polite"></p>' +
        '</div>';

      wireBar(root, pageCid);

      var decksEl = root.querySelector('#dvDecks');
      var whoEl = root.querySelector('#dvWho');
      var countsEl = root.querySelector('#dvCounts');
      var askEl = root.querySelector('#dvAsk');
      var askClr = root.querySelector('#dvAskClr');
      var askN = root.querySelector('#dvAskN');
      var box = root.querySelector('#dvBox');
      var pageEl = root.querySelector('.dv-page');
      var stageEl = root.querySelector('.dv-stage');
      var setupEl = root.querySelector('#dvSetup');
      var setupToggle = root.querySelector('#dvSetupToggle');
      var setupSum = root.querySelector('#dvSetupSum');
      var setupMeta = root.querySelector('#dvSetupMeta');
      var setupMore = root.querySelector('#dvSetupMore');
      var todayEl = root.querySelector('#dvToday');
      var dvSr = root.querySelector('#dvSr');
      var modeUseEl = root.querySelector('#dvModeUse');
      var startBtn = root.querySelector('#dvStart');
      var footEl = root.querySelector('#dvFoot');
      /* 抽完那一手若是今天的头一手，页顶这张卡当场长出来（#dvBox 重画不带它）。
         v396：这一手就是今日牌那一手时不再重复摆一张——用「这一手的落账时间」对
         今日牌快照的 at，两者相等才藏（不按牌面比：同一天抽到同样一张牌是另一手，
         该显示）。旧存档没有 at/t，两边都不藏，与从前一样。 */
      function paintToday() {
        if (!todayEl) return;
        /* v425：洗牌／挑牌时整页只留这一件事——今日牌是「另一手」的读数，
           摆在这一屏上就是「打开抽牌页，上面还挂着不相干的牌」。抽完（结果态）
           或没开始抽时才摆。 */
        if (phase === 'wash' || phase === 'pick') { todayEl.innerHTML = ''; return; }
        var t = st(pageCid).divToday;
        var last = (s.divine && s.divine.deck === s.divDeck) ? s.divine : null;
        var same = !!(t && last && t.at && last.t && t.at === last.t);
        todayEl.innerHTML = same ? '' : todayHTML(t);
      }

      /* v146/v396：抽牌那两步与「已经出结果」的读数态都把设置卡收成一行，
         首屏让给牌阵／牌意。折叠只在「有东西可收」时成立：洗牌、挑牌，
         或 idle 但还摆着一手的读数。空态没有可折叠的东西，卡头只报牌副与张数。
         用户点摘要行就地摊开；改完任一控件 abortPick 回 idle，摊开态保持。 */
      var setupOpen = false;
      function setupSummary() {
        var d = deckNow();
        var bits = [TL(d.name || '占卜'), TL(drawer === 'ta' ? '让 TA 抽' : '我来抽'), TL(s.divCount + ' 张')];
        var q = (askEl.value || '').trim();
        if (q) bits.push(TL('问：') + (q.length > 12 ? q.slice(0, 12) + '…' : q));
        return bits.join(' · ');
      }
      function hasHand() {
        var last = (s.divine && s.divine.deck === s.divDeck) ? s.divine : null;
        return cardsOf(last).length > 0;
      }
      function setupFoldable() {
        return phase === 'wash' || phase === 'pick' || (phase === 'idle' && hasHand());
      }
      function syncSetup() {
        /* v392：卡头按阶段换两种样子。v396：出结果也算「有东西可收」——
           读数才是主角，设置卡收成「塔罗 · 我来抽 · 3 张 · 改设置」；
           没抽牌也没结果时卡头不是按钮，右端只报「牌副 · 张数」。 */
        var foldable = setupFoldable();
        var folded = foldable && !setupOpen;
        setupEl.classList.toggle('dv-setup--fold', folded);
        setupEl.classList.toggle('dv-setup--foldable', foldable);
        setupToggle.setAttribute('aria-expanded', folded ? 'false' : 'true');
        setupToggle.setAttribute('aria-disabled', foldable ? 'false' : 'true');
        setupToggle.setAttribute('tabindex', foldable ? '0' : '-1');
        setupSum.textContent = folded ? setupSummary() : '';
        setupMeta.textContent = foldable ? '' : (TL(deckNow().name || '占卜') + ' · ' + TL(s.divCount + ' 张'));
        setupMore.textContent = foldable ? (folded ? '改设置' : '收起') : '';
      }
      setupToggle.addEventListener('click', function () {
        /* 没有可折叠的东西时这行不是按钮（空态），点了什么也不做。 */
        if (!setupFoldable()) return;
        setupOpen = !setupOpen;
        syncSetup();
      });

      /* v467：主按钮的读数说明——抽几张／谁来抽当场换一句白话，
         按钮本身叫「开始抽牌」（让 TA 抽时叫「让 TA 开始抽」）。 */
      function syncGo() {
        var n = Math.max(1, Math.min(MAX_DRAW, parseInt(s.divCount, 10) || 1));
        if (modeUseEl) {
          modeUseEl.textContent = TL(drawer === 'ta'
            ? 'TA 来洗牌、抽牌 · 抽完直接发进聊天'
            : (n > 1 ? '抽 ' + n + ' 张 · 每张给一段牌意' : '抽 1 张 · 就这一张说的'));
        }
        if (startBtn) {
          startBtn.textContent = TL(drawer === 'ta' ? '让 TA 开始抽' : '开始抽牌');
          startBtn.disabled = phase !== 'idle' || busy;
        }
        if (footEl) {
          footEl.textContent = TL(drawer === 'ta'
            ? 'TA 抽的会当场发进聊天，也能复制或导出。'
            : '抽完只显示牌意文字，可复制、导出或记进聊天。');
        }
      }
      if (startBtn) startBtn.addEventListener('click', function () {
        if (busy || phase !== 'idle') return;
        startDraw(drawer === 'ta' ? 'ta' : 'me');
      });

      function syncAsk() {
        question = askEl.value.trim();
        s.divQ = question;
        askClr.hidden = !askEl.value.length;
        askN.textContent = askEl.value.length + ' / ' + ASK_MAX;
        XZ.save();
      }
      askEl.addEventListener('input', function (e) {
        /* keepCaret（core.js）：计数行与清空 × 显隐虽不改盒子，照全站口径兜一层。 */
        XZ.keepCaret(askEl, syncAsk, e.isComposing);
      });
      /* 安卓输入法可能只改 DOM 不派 input；失焦时以稿纸真值为准，不能回滚旧状态。 */
      askEl.addEventListener('compositionend', function () {
        XZ.keepCaret(askEl, syncAsk, false);
      });
      askEl.addEventListener('blur', function () { syncAsk(); });
      askClr.addEventListener('click', function () {
        askEl.value = '';
        syncAsk();
        askEl.focus();
      });
      askClr.hidden = !askEl.value.length;
      askN.textContent = askEl.value.length + ' / ' + ASK_MAX;

      function paintDecks() {
        var hadFocus = decksEl.contains(document.activeElement);
        decksEl.innerHTML = XZ.DECKS.map(function (d) {
          var on = d.id === s.divDeck;
          return '<div class="dv-deck-opt' + (on ? ' on' : '') + '">' +
            '<button type="button" data-d="' + d.id + '"' + (on ? ' class="on"' : '') +
            ' aria-pressed="' + (on ? 'true' : 'false') + '">' +
            XZ.esc(d.name) + '</button>' +
            (d.sub ? '<small>' + XZ.esc(d.sub) + '</small>' : '') + '</div>';
        }).join('');
        /* 整枚瓦片可点（含副标 <small>）：按钮的点击冒泡到外层只触发一次。
           v468 缺陷修：以前只给 button 绑 click，点在副标上没反应。 */
        decksEl.querySelectorAll('.dv-deck-opt').forEach(function (w) {
          w.addEventListener('click', function (e) {
            var b = w.querySelector('[data-d]');
            if (!b) return;
            if (e && e.target && e.target.closest && e.target.closest('[data-d]')) b = e.target.closest('[data-d]');
            if (b.dataset.d === s.divDeck) return;
            dropPickNotice();
            s.divDeck = b.dataset.d;
            abortPick();
            XZ.save();
            paintDecks();
            paintDivine();
          });
        });
        if (hadFocus) {
          var pickD = decksEl.querySelector('[data-d].on');
          if (pickD) { try { pickD.focus({ preventScroll: true }); } catch (e) {} }
        }
      }

      function deckNow() {
        return XZ.DECKS.filter(function (x) { return x.id === s.divDeck; })[0] || {};
      }

      function paintWho() {
        var hadFocus = whoEl.contains(document.activeElement);
        whoEl.innerHTML = WHO.map(function (w) {
          var on = w.k === drawer;
          return '<button type="button" data-w="' + w.k + '"' + (on ? ' class="on"' : '') +
            ' aria-pressed="' + (on ? 'true' : 'false') + '">' + XZ.esc(w.n) + '</button>';
        }).join('');
        whoEl.querySelectorAll('[data-w]').forEach(function (b) {
          b.addEventListener('click', function () {
            if (b.dataset.w === drawer) return;
            dropPickNotice();
            drawer = b.dataset.w === 'ta' ? 'ta' : 'me';
            abortPick();
            paintWho();
            paintDivine();
          });
        });
        if (hadFocus) {
          var pickW = whoEl.querySelector('[data-w].on');
          if (pickW) { try { pickW.focus({ preventScroll: true }); } catch (e) {} }
        }
      }

      function paintCounts() {
        var hadFocus = countsEl.contains(document.activeElement);
        var list = [];
        for (var i = 1; i <= MAX_DRAW; i++) list.push(i);
        countsEl.innerHTML = list.map(function (n) {
          var on = n === s.divCount;
          return '<button type="button" data-c="' + n + '"' + (on ? ' class="on"' : '') +
            ' aria-pressed="' + (on ? 'true' : 'false') + '">' + n + ' 张</button>';
        }).join('');
        countsEl.querySelectorAll('[data-c]').forEach(function (b) {
          b.addEventListener('click', function () {
            var n = parseInt(b.dataset.c, 10) || 1;
            if (n === s.divCount) return;
            dropPickNotice();
            s.divCount = n;
            abortPick();
            XZ.save();
            paintCounts();
            /* v427：这里原来「有旧读数就只 syncSetup」，挑牌改张数时 phase 已回 idle
               却一个节点都没重画——牌阵留在屏上、再点哪张都不动（读作「坏了」）。
               一律 paintDivine：没有旧读数就回牌背，有旧读数就回上一手（同一手早退）。 */
            paintDivine();
          });
        });
        if (hadFocus) {
          var pickC = countsEl.querySelector('[data-c].on');
          if (pickC) { try { pickC.focus({ preventScroll: true }); } catch (e) {} }
        }
      }

      function startDraw(by) {
        if (XZ.careGuard && !XZ.careGuard('divine')) return;
        if (busy || phase !== 'idle') return;
        syncAsk();
        busy = true;
        setupOpen = false;          /* v146：每一手都从折叠态开始，主角是牌阵 */
        pickBy = by;
        phase = 'wash';
        stageTop();
        paintDivine();
        later(function () {
          busy = false;
          pending = XZ.drawDivineN(s.divDeck, s.divCount);
          pickedSlots = [];
          cardOfSlot = {};
          phase = 'pick';
          paintDivine();
          if (by === 'ta') taFlipAll();
        }, by === 'ta' ? TA_WASH : ME_WASH);
      }

      function taFlipAll() {
        var k = 0;
        (function next() {
          if (phase !== 'pick' || k >= pending.length) return;
          k++;
          later(function () {
            if (phase !== 'pick') return;
            flipFree(true);
            next();
          }, k === 1 ? 320 : FLIP_MS + TA_GAP);
        })();
      }

      function flipFree(auto, want) {
        if (phase !== 'pick') return;
        if (pickedSlots.length >= pending.length) return;
        var slot;
        if (auto) {
          var free = [];
          for (var i = 0; i < SPREAD; i++) if (!cardOfSlot.hasOwnProperty(i)) free.push(i);
          if (!free.length) return;
          slot = free[Math.floor(free.length / 2)];
        } else {
          slot = Number(want);
          if (!(slot >= 0 && slot < SPREAD) || cardOfSlot.hasOwnProperty(slot)) return;
        }
        cardOfSlot[slot] = pending[pickedSlots.length];
        pickedSlots.push(slot);
        var el = box.querySelector('.dv-slot[data-slot="' + slot + '"]');
        if (el) {
          setSlotFace(el, cardOfSlot[slot]);
          el.classList.add('on');
          el.setAttribute('aria-label', (cardOfSlot[slot].name || '') + '（已翻开）');
        }
        var left = box.querySelector('.dv-pick-n');
        if (left) left.textContent = pickLabel();
        if (pickedSlots.length >= pending.length) later(finishHand, FLIP_MS + 480);
      }

      function finishHand() {
        if (phase !== 'pick') return;
        var d = deckNow();
        var cards = pickedSlots.map(function (i) { return cardOfSlot[i]; }).filter(Boolean);
        var by = pickBy;
        var q = (askEl.value || '').trim().slice(0, ASK_MAX);
        question = q; s.divQ = q;
        abortPick();
        stageTop();
        if (!cards.length) { paintDivine(); return; }
        var stamp = record(pageCid, s.divDeck, (d.name || '牌') + (by === 'ta' ? ' · TA 抽的' : ''), divineRecord(cards), q, cards);
        /* v396：t＝这一手的落账时间；页顶「今日牌」拿它判断「是不是同一手」 */
        s.divine = { deck: s.divDeck, card: cards[0], cards: cards, by: by, q: q, t: stamp };
        todaySnap(pageCid, cards, s.divDeck, by, q, stamp);
        if (todayEl) paintToday();
        var say = (q ? '问「' + q + '」' : '') + divineSay(cards);
        if (by === 'ta') {
          XZ.push('ta', say, { kind: 'divine', divine: compact(cards), q: q }, pageCid);
          XZ.touch();
          XZ.toast(say);
        } else {
          XZ.touch();
        }
        announceHand(cards);
      }

      /* v396：抽完一手把焦点交给结果卡（刚点的那枚牌随重画没了，焦点不回 body），
         再让读屏播报一句抽到了什么。 */
      function announceHand(cards) {
        if (dvSr) {
          dvSr.textContent = '抽到 ' + cards.map(function (c) {
            return '「' + (c.name || '牌') + '」' +
              (c.deck === 'tarot' ? (c.u ? '（逆）' : '（正）') : '');
          }).join(' ');
        }
        var el = box.querySelector('.dv-face, .dv-hand');
        if (!el) return;
        el.setAttribute('tabindex', '-1');
        try { el.focus({ preventScroll: true }); }
        catch (e) { try { el.focus(); } catch (e2) {} }
      }

      function pickLabel() {
        var left = pending.length - pickedSlots.length;
        return left > 0
          ? TL('挑 ' + pending.length + ' 张 · 还差 ' + left + ' 张')
          : TL('就这一手');
      }

      /* 纯文字牌面：翻开的那一张正面写牌名＋正逆小标，不再有任何 <img>。 */
      function setSlotFace(el, c) {
        var face = el.querySelector('.dv-pk .f');
        if (!face || !c) return;
        face.innerHTML = '<span class="dv-fname">' + XZ.esc(c.name || '') + '</span>' +
          (c.deck === 'tarot' ? '<span class="dv-orient">' + (c.u ? '逆' : '正') + '</span>' : '');
      }

      function paintWash(byTa) {
        var d = deckNow();
        box.innerHTML =
          '<button class="dv-back busy" type="button" aria-disabled="true" aria-label="正在洗牌">' +
          '<span class="dv-mark">✦</span>' +
          '<span class="dv-name">' + XZ.esc(d.name || '牌') + '</span>' +
          '<em>洗牌…</em>' +
          '</button>' +
          '<p class="hint">' + XZ.esc(TL(byTa ? 'TA 正在洗这一副牌…' : '正在把这一副牌洗开…')) + '</p>';
      }

      function paintSpread() {
        var d = deckNow();
        var slots = '';
        for (var i = 0; i < SPREAD; i++) {
          var on = cardOfSlot.hasOwnProperty(i);
          slots += '<button type="button" class="dv-slot' + (on ? ' on' : '') + '" data-slot="' + i + '"' +
            ' style="--i:' + i + '"' +
            ' aria-label="' + (on ? XZ.esc(cardOfSlot[i].name || '') + '（已翻开）' : '翻这一张') + '">' +
            '<span class="dv-deal"><span class="dv-pk">' +
            '<span class="f"><span class="dv-fname"></span></span>' +
            '<span class="b"><i>✦</i></span>' +
            '</span></span></button>';
        }
        var qline = question ? '<p class="dv-q">' + XZ.esc(TL('问 · ') + question) + '</p>' : '';
        box.innerHTML =
          '<span class="dv-meta">' + XZ.esc(TL(d.name || '') + ' · ' + TL(pickBy === 'ta' ? 'TA 抽的' : '你来挑')) + '</span>' +
          qline +
          '<div class="dv-pile' + (pickBy === 'ta' ? ' auto' : '') + '">' + slots + '</div>' +
          /* v425：挑到一半要有出口——原来进了挑牌就只能一路挑完，
             想改主意只能去点卡头「改设置」再换个牌副（绕一圈才回到原样）。 */
          '<div class="dv-pick-foot">' +
          '<p class="dv-pick-n hint" role="status" aria-live="polite">' + XZ.esc(pickLabel()) + '</p>' +
          (pickBy === 'ta' ? '' : '<button type="button" class="dv-abort" data-a="abort">不抽了</button>') +
          '</div>';

        var abortBtn = box.querySelector('[data-a="abort"]');
        if (abortBtn) abortBtn.onclick = function () {
          abortPick();
          stageTop();
          paintDivine();
        };

        pickedSlots.forEach(function (slot) {
          var el = box.querySelector('.dv-slot[data-slot="' + slot + '"]');
          if (!el) return;
          setSlotFace(el, cardOfSlot[slot]);
          el.querySelector('.dv-pk').style.transition = 'none';
        });

        box.querySelectorAll('.dv-slot').forEach(function (el) {
          el.addEventListener('click', function () {
            if (pickBy === 'ta') return;
            flipFree(false, Number(el.dataset.slot));
          });
        });
      }

      function paintDivine() {
        var d = deckNow();
        var taMode = drawer === 'ta';
        var n = s.divCount;
        syncSetup();   /* v146：每个阶段先定设置卡的折叠态，再画牌桌 */
        syncGo();      /* v467：说明句与「开始抽牌」按当前设置／阶段刷新 */
        paintToday();  /* v396：页顶那张要不要摆，跟「这一手是不是今日牌」一起定 */
        /* v425：整页按阶段分屏（form／wash／pick／result）——CSS 只让当前阶段的东西显形，
           不再把「设置页 + 今日牌 + 牌桌 / 结果」同时铺在一屏上。phase 是内存态，
           这一枚只是给 CSS 的钩子，不影响任何存档。 */
        if (pageEl) {
          pageEl.dataset.dvStage = phase === 'idle' ? (hasHand() ? 'result' : 'form') : phase;
        }

        if (phase === 'wash') { idlePaintSig = null; paintWash(taMode); return; }
        if (phase === 'pick') { idlePaintSig = null; paintSpread(); return; }

        var last = (s.divine && s.divine.deck === s.divDeck) ? s.divine : null;
        var cards = cardsOf(last);
        /* 同一手牌不重写 DOM（见 idlePaintSig 的注释）：背景数据一变就重写，
           .dv-mini 的 dvin 会跟着重播——那是「没点它也翻牌」的来源。 */
        var sig = JSON.stringify([s.divDeck, n, taMode, last]);
        if (sig === idlePaintSig) return;
        idlePaintSig = sig;

        if (!cards.length) {
          /* v468（用户：「还没抽牌就出现牌的ui在下面挂着挡着」）：起卦屏只有上面那张
             起卦卡，下面不摆任何牌背／说明；开抽走通栏「开始抽牌」，洗牌那一拍才出牌背。
             #dvBox 留空、.dv-stage 由 CSS 在 form 阶段 display:none。 */
          box.innerHTML = '';
          return;
        }

        var byTa = last.by === 'ta';
        var qline = last.q ? '<p class="dv-q">' + XZ.esc(TL('问 · ') + last.q) + '</p>' : '';
        /* v467：动作 2×2——主排「再抽／记进聊天」，次排「复制／导出」。 */
        var acts = '<div class="dv-acts">' +
          '<button class="pbtn ghost" type="button" data-a="again">再抽' + (cards.length > 1 ? '一手' : '一张') + '</button>' +
          (byTa
            ? '<button class="pbtn" type="button" data-a="chat">去聊天看</button>'
            : '<button class="pbtn" type="button" data-a="keep">记进聊天</button>') +
          '<button class="pbtn ghost" type="button" data-a="copy" title="复制整手牌意">复制牌意</button>' +
          '<button class="pbtn ghost" type="button" data-a="export" title="导出整手牌意为文本">导出文本</button>' +
          '</div>';

        if (cards.length > 1) {
          var caps = [];
          if (d.name) caps.push(TL(d.name));
          caps.push(TL(byTa ? 'TA 抽的' : '我来抽'));
          caps.push(TL(cards.length + ' 张'));
          /* v425：多张合并成一张读数纸——抬头（牌副 · 人 · 张数 ＋ 问句）、
             一排牌面小签、逐张牌意。原来是「一行 meta ＋ 一排三张小卡 ＋ 一张
             牌意清单」三块各自成页，同一条信息在屏上出现两遍。 */
          box.innerHTML =
            '<section class="dv-reading">' +
            '<header class="dv-reading-hd">' +
            '<span class="cap">' + XZ.esc(caps.join(' · ')) + '</span>' +
            qline +
            '</header>' +
            '<div class="dv-hand">' + cards.map(function (c, i) {
              return '<figure class="dv-mini" style="animation-delay:' + (i * 90) + 'ms">' +
                '<span class="dv-fname">' + XZ.esc(c.name || '') + '</span>' +
                (c.deck === 'tarot' ? '<span class="dv-orient">' + (c.u ? '逆' : '正') + '</span>' : '') +
                '</figure>';
            }).join('') + '</div>' +
            '<ul class="dv-read">' + cards.map(function (c) {
              return '<li><b>' + XZ.esc(c.name || '') + '</b>' +
                cardMeanHTML(c, !!c.u, true, true) + '</li>';
            }).join('') + '</ul>' +
            '</section>' + acts;
        } else {
          var c0 = cards[0] || {};
          var head = [];
          if (d.name) head.push(TL(d.name));
          head.push(TL(byTa ? 'TA 抽的' : '我来抽'));
          if (c0.en) head.push(c0.en);
          var orient = c0.deck === 'tarot' ? (c0.u ? '逆位' : '正位') : '';
          /* v425：牌名与正逆并排（读这一手第一眼要的就是这两件），抬头只留
             牌副与人，问句跟着抬头走；牌意只读抽到的那一面（另一面见 .dv-alt）。 */
          box.innerHTML =
            '<figure class="dv-face is-text">' +
            '<figcaption>' +
            '<div class="dv-face-hd">' +
            '<span class="cap">' + XZ.esc(head.join(' · ')) + '</span>' +
            (last.q ? '<p class="dv-q">' + XZ.esc(TL('问 · ') + last.q) + '</p>' : '') +
            '</div>' +
            '<div class="dv-face-nm">' +
            '<h3>' + XZ.esc(c0.name || '') + '</h3>' +
            (orient ? '<span class="dv-ori">' + orient + '</span>' : '') +
            '</div>' +
            cardMeanHTML(c0, !!c0.u, true, false) +
            '</figcaption></figure>' + acts;
        }

        box.querySelector('[data-a="again"]').onclick = function () {
          /* v396：点了就真抽（从前只清掉上一手、要再点一次牌背，读作「点了没反应」）。
             沿用「谁来抽」这一格：让 TA 抽就是 TA 抽。上一手不用先清——
             finishHand 会整份换掉，抽到一半改设置 abort 回来还能看回原来那一手。 */
          startDraw(drawer);
        };
        var stamp = readingStamp(pageCid, last, cards);
        var reading = readingText(pageCid, last, cards, stamp);
        box.querySelector('[data-a="copy"]').onclick = function () { copyReading(reading); };
        box.querySelector('[data-a="export"]').onclick = function () {
          var done = XZ.download(readingFilename(stamp), reading, 'text/plain');
          XZ.toast(done ? '牌意已导出' : '导出失败，试试复制');
        };
        var keepBtn = box.querySelector('[data-a="keep"]');
        if (keepBtn) keepBtn.onclick = function () {
          var say = (last.q ? '问「' + last.q + '」' : '') + '抽到' + divineSay(cards);
          XZ.push('me', say, { kind: 'divine', divine: compact(cards), q: last.q || '' });
          XZ.touch();
          XZ.toast(say);
        };
        var chatBtn = box.querySelector('[data-a="chat"]');
        if (chatBtn) chatBtn.onclick = function () { XZ.go('chuanxun'); };
      }

      function onData() { if (phase === 'idle') paintDivine(); }
      document.addEventListener('xz:data', onData);
      paintDecks();
      paintWho();
      paintCounts();
      paintToday();
      paintDivine();
      XZ.markSeen('xinxun');

      return function () {
        document.removeEventListener('xz:data', onData);
        clearTimers();
        busy = false;
        phase = 'idle';
      };
    }
  };
})();
