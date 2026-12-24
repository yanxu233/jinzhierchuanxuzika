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
  function record(cid, g, gn, text, q, cards, rand) {
    var s = st(cid);
    s.sessions = s.sessions || [];
    var stamp = Date.now();
    var entry = { t: stamp, g: g, gn: gn, text: text, q: q || '', cards: compact(cards) };
    if (rand && Number(rand.min) > 0 && Number(rand.max) > 0) {
      entry.rand = { min: Number(rand.min), max: Number(rand.max) };
    }
    s.sessions.unshift(entry);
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
  /* 随机张数区间的一手：结果抬头、历史记录与导出都写清「随机 X~Y 张 · 实际抽到 N 张」。 */
  function randText(rand, n) {
    if (!rand || !Number(rand.min) || !Number(rand.max)) return '';
    return TL('随机 ' + Number(rand.min) + '~' + Number(rand.max) + ' 张 · 实际抽到 ' + (Number(n) || 0) + ' 张');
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
    if (last.rand) {
      lines.push('张数：随机 ' + Number(last.rand.min) + '~' + Number(last.rand.max) +
        ' 张 · 实际抽到 ' + cards.length + ' 张');
    }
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
      if (s.rand) {
        lines.push('张数：随机 ' + Number(s.rand.min) + '~' + Number(s.rand.max) +
          ' 张 · 实际抽到 ' + cards.length + ' 张');
      }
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
      var chunks = [s.q, s.text, s.gn, albumLabel(s), s.rand ? randText(s.rand, cards.length) : ''].concat(dateBits(s.t));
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
        (s.rand ? '<span class="dvhist-rand">' + XZ.esc(randText(s.rand, cards.length)) + '</span>' : '') +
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
  var QUICK_DRAW = 3;       /* 快捷胶囊 1/2/3 张；更大张数走自由输入 */
  var SPREAD_MIN = 12;      /* 挑牌桌最少铺 12 个牌位（4 列 × 3 行） */
  var PILE_COLS = 4, PILE_ROWS = 3;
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

  function wireBar(root, cid, onBack) {
    root.querySelector('[data-go]').addEventListener('click', function () {
      if (onBack && onBack()) return;
      XZ.back('home');
    });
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
      /* 群聊没有单独的 TA：只回聊天页，不给群建占卜账。 */
      if (XZ.isGroup && XZ.isGroup()) {
        if (XZ.toast) XZ.toast('群聊里没有单独的 TA，占卜只在单聊里用。');
        location.hash = '#/home';
        return;
      }
      var pageCid = XZ.contactId();
      var s = st(pageCid);
      var qm = (location.hash.split('?')[1] || '').match(/deck=(tarot|lenormand)/);
      s.divDeck = (qm && qm[1]) || s.divDeck || 'tarot';

      /* 这一副牌能抽几张：塔罗 78、雷诺曼 40。张数不再钉死在 1~3。 */
      function deckMax() {
        var pile = (XZ.DIVINE && XZ.DIVINE[s.divDeck]) || [];
        return Math.max(1, pile.length || 78);
      }
      /* 随机张数区间：on 时每次抽牌在 min~max 里现掷一个张数（让 TA 抽时由 TA 定）。 */
      function rangeOf() {
        var mx = deckMax();
        if (!s.divRange || typeof s.divRange !== 'object' || Array.isArray(s.divRange)) {
          s.divRange = { on: false, min: 1, max: Math.min(QUICK_DRAW, mx) };
        }
        var r = s.divRange;
        var a = parseInt(r.min, 10), b = parseInt(r.max, 10);
        if (!isFinite(a)) a = 1;
        if (!isFinite(b)) b = Math.min(QUICK_DRAW, mx);
        a = Math.max(1, Math.min(mx, a));
        b = Math.max(1, Math.min(mx, b));
        if (b < a) b = a;
        r.on = !!r.on; r.min = a; r.max = b;
        return r;
      }
      function fixedCount() {
        var v = parseInt(s.divCount, 10);
        if (!isFinite(v)) v = 1;
        v = Math.max(1, Math.min(deckMax(), v));
        s.divCount = v;
        return v;
      }
      /* 开抽这一手到底抽几张：固定张数，或按区间现掷（TA 抽时就是 TA 掷）。 */
      function rollDrawCount() {
        var r = rangeOf();
        if (r.on) return r.min + Math.floor(Math.random() * (r.max - r.min + 1));
        return fixedCount();
      }

      var drawer = 'me';
      var busy = false;
      var question = typeof s.divQ === 'string' ? s.divQ : '';
      /* v492：四屏分开——form（起卦／写问句）→ wash（洗牌）→ pick（挑牌）→ result（读数）。
         起卦卡不再折叠成一行摘要；抽牌／结果两屏整块隐藏起卦卡与今日牌，各占整屏。 */
      var phase = 'form';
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
      var drawTarget = 1;
      var drawRand = null;      /* 这一手若按随机区间定张数，记下区间（结果/历史要写明） */
      var spreadSize = SPREAD_MIN;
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
      function clearHandRun() {
        clearTimers();
        busy = false;
        pending = [];
        pickedSlots = [];
        cardOfSlot = {};
      }
      function abortPick() {
        clearHandRun();
        phase = 'form';
      }
      /* v427：新的一手、或从牌桌退回起卦屏时，把这一屏各自从头看——.dv-stage 是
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

      s.divCount = fixedCount();
      var initRange = rangeOf();

      root.innerHTML =
        '<div class="view dv-page" data-dv-stage="form">' +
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
        /* v492：起卦屏单独一张卡，问句输入永远摊开、不再折叠成摘要行；
           洗牌／挑牌／结果三屏由 CSS 把这张卡与今日牌整块收起，只留当前一屏。 */
        '<div id="dvToday" class="dv-today">' + todayHTML(s.divToday) + '</div>' +
        '<div class="dv-setup" id="dvSetup">' +
        '<div class="dv-setup-hd">' +
        '<span class="dv-setup-lab">这一卦</span>' +
        '<span class="dv-setup-meta" id="dvSetupMeta"></span>' +
        '</div>' +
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
        '<div class="dv-deckbar dv-countbar dv-row"><span class="dv-lb">抽几张</span>' +
        '<div class="dv-countctl">' +
        '<div class="seg dv-countmode" id="dvCountMode" role="group" aria-label="张数方式">' +
        '<button type="button" data-m="fixed"' + (!initRange.on ? ' class="on"' : '') + ' aria-pressed="' + (!initRange.on ? 'true' : 'false') + '">固定张数</button>' +
        '<button type="button" data-m="rand"' + (initRange.on ? ' class="on"' : '') + ' aria-pressed="' + (initRange.on ? 'true' : 'false') + '">随机区间</button>' +
        '</div>' +
        '<span class="dv-count-set" id="dvCountSet"' + (initRange.on ? ' hidden' : '') + '>' +
        '<button type="button" class="dv-step" id="dvCountDec" aria-label="少一张">−</button>' +
        '<input class="input dv-count-in" id="dvCount" type="number" inputmode="numeric" ' +
        'min="1" max="' + deckMax() + '" value="' + fixedCount() + '" aria-label="抽几张">' +
        '<button type="button" class="dv-step" id="dvCountInc" aria-label="多一张">＋</button>' +
        '<span class="dv-unit">张</span>' +
        '</span>' +
        '<span class="dv-range-ip" id="dvRangeSet"' + (!initRange.on ? ' hidden' : '') + '>' +
        '<input class="input dv-range-in" id="dvRangeMin" type="number" inputmode="numeric" ' +
        'min="1" max="' + deckMax() + '" value="' + initRange.min + '" aria-label="最少抽几张">' +
        '<span>~</span><input class="input dv-range-in" id="dvRangeMax" type="number" inputmode="numeric" ' +
        'min="1" max="' + deckMax() + '" value="' + initRange.max + '" aria-label="最多抽几张"><span>张</span></span>' +
        '</div>' +
        '</div>' +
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

      wireBar(root, pageCid, function () {
        /* 返回先退一层：抽牌／结果屏回起卦屏（草稿还在），起卦屏才回聊天页。 */
        if (phase !== 'form') {
          abortPick();
          stageTop();
          paintDivine();
          return true;
        }
        return false;
      });

      var decksEl = root.querySelector('#dvDecks');
      var whoEl = root.querySelector('#dvWho');
      var modeEl = root.querySelector('#dvCountMode');
      var countSetEl = root.querySelector('#dvCountSet');
      var rangeSetEl = root.querySelector('#dvRangeSet');
      var countIn = root.querySelector('#dvCount');
      var countDec = root.querySelector('#dvCountDec');
      var countInc = root.querySelector('#dvCountInc');
      var rangeMin = root.querySelector('#dvRangeMin');
      var rangeMax = root.querySelector('#dvRangeMax');
      var askEl = root.querySelector('#dvAsk');
      var askClr = root.querySelector('#dvAskClr');
      var askN = root.querySelector('#dvAskN');
      var box = root.querySelector('#dvBox');
      var pageEl = root.querySelector('.dv-page');
      var stageEl = root.querySelector('.dv-stage');
      var setupEl = root.querySelector('#dvSetup');
      var setupMeta = root.querySelector('#dvSetupMeta');
      var todayEl = root.querySelector('#dvToday');
      var dvSr = root.querySelector('#dvSr');
      var modeUseEl = root.querySelector('#dvModeUse');
      var startBtn = root.querySelector('#dvStart');
      var footEl = root.querySelector('#dvFoot');
      /* 今日牌只在起卦屏露出一张卡：抽牌／结果两屏各占整屏，不再把上一手的读数
         压在牌桌／结果上方。 */
      function paintToday() {
        if (!todayEl) return;
        if (phase !== 'form') { todayEl.innerHTML = ''; return; }
        todayEl.innerHTML = todayHTML(st(pageCid).divToday);
      }

      function countSummary() {
        var r = rangeOf();
        if (r.on) return TL('随机 ' + r.min + '~' + r.max + ' 张');
        return TL(fixedCount() + ' 张');
      }
      /* v492：卡头只是静态标题（不再能点成折叠条），问句输入永远摊开着。 */
      function syncSetup() {
        if (setupMeta) setupMeta.textContent = TL(deckNow().name || '占卜') + ' · ' + countSummary();
      }

      /* v467：主按钮的读数说明——抽几张／谁来抽当场换一句白话，
         按钮本身叫「开始抽牌」（让 TA 抽时叫「让 TA 开始抽」）。
         v492：随机张数区间打开时，说明句跟着报「每次在 X~Y 张里随机」。 */
      function syncGo() {
        var n = fixedCount();
        var r = rangeOf();
        if (modeUseEl) {
          if (drawer === 'ta') {
            modeUseEl.textContent = TL(r.on
              ? 'TA 来洗牌、抽牌 · 每次在 ' + r.min + '~' + r.max + ' 张里随机 · 抽完直接发进聊天'
              : 'TA 来洗牌、抽牌 · 抽完直接发进聊天');
          } else {
            modeUseEl.textContent = TL(r.on
              ? '每次在 ' + r.min + '~' + r.max + ' 张里随机抽 · 每张给一段牌意'
              : (n > 1 ? '抽 ' + n + ' 张 · 每张给一段牌意' : '抽 1 张 · 就这一张说的'));
          }
        }
        if (startBtn) {
          startBtn.textContent = TL(drawer === 'ta' ? '让 TA 开始抽' : '开始抽牌');
          startBtn.disabled = phase !== 'form' || busy;
        }
        if (footEl) {
          footEl.textContent = TL(drawer === 'ta'
            ? 'TA 抽的会当场发进聊天，也能复制或导出。'
            : '抽完只显示牌意文字，可复制、导出或记进聊天。');
        }
      }
      if (startBtn) startBtn.addEventListener('click', function () {
        if (busy || phase !== 'form') return;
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
            fixedCount();
            rangeOf();
            abortPick();
            XZ.save();
            paintDecks();
            paintCounts();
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

      function persistCounts() {
        XZ.save();
        paintCounts();
        syncSetup();
        syncGo();
      }
      /* 自由张数：固定张数（可输入或 −/＋步进）／随机区间（最少~最多）两态切换。
         同一时刻只露一套控件，去掉重复的「1 张」与整行灰输入框。 */
      function setFixedCount(v) {
        var n = Math.max(1, Math.min(deckMax(), parseInt(v, 10) || 1));
        s.divCount = n;
        var r = rangeOf();
        if (r.on) r.on = false;
        persistCounts();
      }
      function paintCounts() {
        var r = rangeOf();
        var n = fixedCount();
        if (modeEl) {
          modeEl.querySelectorAll('[data-m]').forEach(function (b) {
            var on = (b.dataset.m === 'rand') === r.on;
            b.classList.toggle('on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
        }
        if (countSetEl) countSetEl.hidden = r.on;
        if (rangeSetEl) rangeSetEl.hidden = !r.on;
        if (countIn) {
          countIn.max = String(deckMax());
          if (document.activeElement !== countIn) countIn.value = String(n);
          countIn.disabled = r.on;
        }
        if (countDec) countDec.disabled = r.on || n <= 1;
        if (countInc) countInc.disabled = r.on || n >= deckMax();
        if (rangeMin) {
          rangeMin.max = String(deckMax());
          if (document.activeElement !== rangeMin) rangeMin.value = String(r.min);
          rangeMin.disabled = !r.on;
        }
        if (rangeMax) {
          rangeMax.max = String(deckMax());
          if (document.activeElement !== rangeMax) rangeMax.value = String(r.max);
          rangeMax.disabled = !r.on;
        }
      }
      if (modeEl) modeEl.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('[data-m]') : null;
        if (!b || !modeEl.contains(b)) return;
        var on = b.dataset.m === 'rand';
        if (rangeOf().on === on) return;
        rangeOf().on = on;
        XZ.save();
        paintCounts();
        syncSetup(); syncGo();
      });
      if (countDec) countDec.addEventListener('click', function () {
        if (rangeOf().on) return;
        if (fixedCount() <= 1) return;
        setFixedCount(fixedCount() - 1);
      });
      if (countInc) countInc.addEventListener('click', function () {
        if (rangeOf().on) return;
        if (fixedCount() >= deckMax()) return;
        setFixedCount(fixedCount() + 1);
      });
      if (countIn) {
        countIn.addEventListener('input', function () {
          var raw = parseInt(countIn.value, 10);
          if (!isFinite(raw) || raw < 1 || raw > deckMax()) return;
          if (!rangeOf().on && raw === fixedCount()) { syncSetup(); syncGo(); return; }
          rangeOf().on = false;
          s.divCount = raw;
          XZ.save();
          paintCounts();
          syncSetup();
          syncGo();
        });
        var commitCount = function () {
          var raw = parseInt(countIn.value, 10);
          var v = isFinite(raw) ? Math.max(1, Math.min(deckMax(), raw)) : fixedCount();
          s.divCount = v;
          rangeOf().on = false;
          countIn.value = String(v);
          persistCounts();
        };
        countIn.addEventListener('change', commitCount);
        countIn.addEventListener('blur', commitCount);
      }
      function readRangeInputs(commit) {
        var r = rangeOf();
        var a = parseInt(rangeMin.value, 10);
        var b = parseInt(rangeMax.value, 10);
        var ok = isFinite(a) && isFinite(b) && a >= 1 && b >= 1 &&
          a <= deckMax() && b <= deckMax() && a <= b;
        if (!commit) {
          if (!ok) return;
          r.min = a; r.max = b;
          XZ.save();
          syncSetup(); syncGo();
          return;
        }
        if (!isFinite(a)) a = r.min;
        if (!isFinite(b)) b = r.max;
        a = Math.max(1, Math.min(deckMax(), a));
        b = Math.max(1, Math.min(deckMax(), b));
        if (a > b) {
          /* 改哪一格就让它赢：把上限调低，下限跟着降；把下限调高，上限跟着升。 */
          if (document.activeElement === rangeMax) a = b; else b = a;
        }
        r.min = a; r.max = b;
        rangeMin.value = String(a);
        rangeMax.value = String(b);
        XZ.save();
        paintCounts();
        syncSetup(); syncGo();
      }
      if (rangeMin) {
        rangeMin.addEventListener('input', function () { readRangeInputs(false); });
        rangeMin.addEventListener('change', function () { readRangeInputs(true); });
        rangeMin.addEventListener('blur', function () { readRangeInputs(true); });
      }
      if (rangeMax) {
        rangeMax.addEventListener('input', function () { readRangeInputs(false); });
        rangeMax.addEventListener('change', function () { readRangeInputs(true); });
        rangeMax.addEventListener('blur', function () { readRangeInputs(true); });
      }

      function startDraw(by) {
        if (XZ.careGuard && !XZ.careGuard('divine')) return;
        if (busy || (phase !== 'form' && phase !== 'result')) return;
        syncAsk();
        busy = true;
        pickBy = by;
        /* 按当前固定张数或随机区间定这一手抽几张（让 TA 抽时也是这一步掷签）。 */
        var roll = rangeOf();
        drawRand = roll.on ? { min: roll.min, max: roll.max } : null;
        drawTarget = rollDrawCount();
        spreadSize = Math.max(SPREAD_MIN, drawTarget);
        phase = 'wash';
        stageTop();
        paintDivine();
        later(function () {
          busy = false;
          pending = XZ.drawDivineN(s.divDeck, drawTarget);
          spreadSize = Math.max(SPREAD_MIN, pending.length);
          pickedSlots = [];
          cardOfSlot = {};
          phase = 'pick';
          paintDivine();
          if (by === 'ta') taFlipAll();
        }, by === 'ta' ? TA_WASH : ME_WASH);
      }

      function taFlipAll() {
        /* 张数多时不再一张一张等近一秒：一次全翻开，再落结果，不然抽 20 张要等半分钟。 */
        if (pending.length > 12) {
          later(function () {
            if (phase !== 'pick') return;
            for (var i = 0; i < pending.length; i++) flipFree(true);
          }, 260);
          return;
        }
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
          for (var i = 0; i < spreadSize; i++) if (!cardOfSlot.hasOwnProperty(i)) free.push(i);
          if (!free.length) return;
          slot = free[Math.floor(free.length / 2)];
        } else {
          slot = Number(want);
          if (!(slot >= 0 && slot < spreadSize) || cardOfSlot.hasOwnProperty(slot)) return;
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
        clearHandRun();
        phase = cards.length ? 'result' : 'form';
        stageTop();
        if (!cards.length) { paintDivine(); return; }
        var rand = drawRand;
        var stamp = record(pageCid, s.divDeck, (d.name || '牌') + (by === 'ta' ? ' · TA 抽的' : ''), divineRecord(cards), q, cards, rand);
        /* v396：t＝这一手的落账时间；页顶「今日牌」拿它判断「是不是同一手」 */
        s.divine = { deck: s.divDeck, card: cards[0], cards: cards, by: by, q: q, t: stamp };
        if (rand) s.divine.rand = rand;
        todaySnap(pageCid, cards, s.divDeck, by, q, stamp);
        if (todayEl) paintToday();
        paintDivine();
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
        for (var i = 0; i < spreadSize; i++) {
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
          '<div class="dv-pile' + (pickBy === 'ta' ? ' auto' : '') + (spreadSize > SPREAD_MIN ? ' many' : '') + '">' + slots + '</div>' +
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
        syncSetup();
        syncGo();
        paintToday();
        /* v492：四屏各自独立——form（起卦设置）／wash／pick／result。
           CSS 只让当前这一屏显形：抽牌与结果两屏整块收起起卦卡与今日牌。 */
        if (pageEl) pageEl.dataset.dvStage = phase;

        if (phase === 'form') { idlePaintSig = null; box.innerHTML = ''; return; }
        if (phase === 'wash') { idlePaintSig = null; paintWash(taMode); return; }
        if (phase === 'pick') { idlePaintSig = null; paintSpread(); return; }

        var last = (s.divine && s.divine.deck === s.divDeck) ? s.divine : null;
        var cards = cardsOf(last);
        if (!cards.length) {
          phase = 'form';
          if (pageEl) pageEl.dataset.dvStage = 'form';
          paintToday();
          box.innerHTML = '';
          return;
        }
        /* 同一手牌不重写 DOM（见 idlePaintSig 的注释）：背景数据一变就重写，
           .dv-mini 的 dvin 会跟着重播——那是「没点它也翻牌」的来源。 */
        var sig = JSON.stringify([phase, s.divDeck, last]);
        if (sig === idlePaintSig) return;
        idlePaintSig = sig;

        var byTa = last.by === 'ta';
        var qline = last.q ? '<p class="dv-q">' + XZ.esc(TL('问 · ') + last.q) + '</p>' : '';
        var randNote = last.rand ? randText(last.rand, cards.length) : '';
        var randLine = randNote ? '<span class="dv-rand">' + XZ.esc(randNote) + '</span>' : '';
        var againTxt = last.rand
          ? (cards.length > 1 ? '再随机一手' : '再随机一张')
          : ('再抽' + (cards.length > 1 ? '一手' : '一张'));
        /* v467：动作 2×2——主排「再抽／记进聊天」，次排「复制／导出」；
           v492：下面再摆一枚「改设置」回起卦屏（不再折叠在卡头里）。 */
        var acts = '<div class="dv-acts">' +
          '<button class="pbtn ghost" type="button" data-a="again">' + againTxt + '</button>' +
          (byTa
            ? '<button class="pbtn" type="button" data-a="chat">去聊天看</button>'
            : '<button class="pbtn" type="button" data-a="keep">记进聊天</button>') +
          '<button class="pbtn ghost" type="button" data-a="copy" title="复制整手牌意">复制牌意</button>' +
          '<button class="pbtn ghost" type="button" data-a="export" title="导出整手牌意为文本">导出文本</button>' +
          '</div>' +
          '<button class="dv-tosetup" type="button" data-a="setup">' + XZ.esc(TL('改设置')) + '</button>';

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
            randLine +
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
            randLine +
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
             finishHand 会整份换掉，抽到一半回起卦屏还能再改设置。 */
          startDraw(drawer);
        };
        var setupBtn = box.querySelector('[data-a="setup"]');
        if (setupBtn) setupBtn.onclick = function () {
          abortPick();
          stageTop();
          paintDivine();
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

      function onData() { if (phase === 'form' || phase === 'result') paintDivine(); }
      document.addEventListener('xz:data', onData);
      /* 安卓系统返回键也遵守「先回起卦屏、再回聊天页」。 */
      var myBack = function () {
        if (phase === 'form') return null;
        return function () { abortPick(); stageTop(); paintDivine(); };
      };
      XZ.backIntercept = myBack;
      paintDecks();
      paintWho();
      paintCounts();
      paintToday();
      paintDivine();
      XZ.markSeen('xinxun');

      return function () {
        document.removeEventListener('xz:data', onData);
        if (XZ.backIntercept === myBack) XZ.backIntercept = null;
        clearTimers();
        busy = false;
        phase = 'form';
      };
    }
  };
})();
