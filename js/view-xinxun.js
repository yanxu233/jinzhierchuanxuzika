/* 牌桌只剩占卜一页（2026-11-19）：
     占卜   #/divine  —— 塔罗 / 雷诺曼，XZ.drawDivine 出牌。
   ⚠ 抽字卡的**整页**（#/xinxun，三本主题册 + 一张大牌 + 两行手牌）已退场：
     用户口径「抽字卡就是在聊天里显示和使用的功能」——它现在只住在聊天页里
     那枚 **#cdPanel 就地抽屉**（本体＝view-profile 的 paneCards）；
     整页的代码挪去了 _retired/js/view-xinxun-page.js（不加载，要接回随时能拿）。
     老链接 #/xinxun?deck=tarot|lenormand 仍由 app.js 重定向到占卜页。
   牌册（data.xinxun.sessions）与 markSeen('xinxun') 都被占卜页接着用，别删。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  /* 旧存档里的用途槽：迁过来时按组名认，认不出就回「牌」 */
  var OLD = { main: '主字卡', open: '开场', view: '印象', reason: '没说出口', dream: '梦境', ask: '问句' };

  function st() { return XZ.data.xinxun; }

  /* 牌册的账：两页都记在同一本里。q＝抽牌时写的那个问题（2026-11-22），老记录没有这一格。 */
  function record(g, gn, text, q) {
    var s = st();
    s.sessions = s.sessions || [];
    s.sessions.unshift({ t: Date.now(), g: g, gn: gn, text: text, q: q || '' });
    if (s.sessions.length > 120) s.sessions.length = 120;
  }

  function albumLabel(s) {
    if (s.gn) return s.gn;
    var g = s.g && XZ.groupById ? XZ.groupById(s.g) : null;
    if (g) return g.name;
    return OLD[s.g] || '牌';
  }

  /* 历史记录：抽过的牌都攒在这儿（占卜页顶栏右上角那枚按钮）。
     2026-11-21 用户口径：「这个页面右上角的牌册应该修改为历史记录」——
     按钮与面板抬头都写「历史记录」，存档键仍是 data.xinxun.sessions（别改，牌册那本账一直在用）。 */
  function openAlbum() {
    var sessions = (st().sessions || []).slice();
    var body = sessions.length
      ? '<div class="album-list">' + sessions.map(function (s) {
        return '<div class="album-row">' +
          '<span class="lbl">' + XZ.esc(albumLabel(s)) + '</span>' +
          (s.q ? '<span class="q">问 · ' + XZ.esc(s.q) + '</span>' : '') +
          '<span class="tx">' + XZ.esc(s.text) + '</span>' +
          '<time>' + XZ.dayLabel(s.t) + ' · ' + XZ.hm(s.t) + '</time>' +
          '</div>';
      }).join('') + '</div>'
      : '<div class="empty">还没有抽过牌。翻一张，看看落下来的是什么。</div>';
    XZ.sheet('历史记录', body);
  }

  /* 牌面册（2026-11-22 用户口径「默认的占卜牌面删掉，换成自己导入」）：
     随包图撤掉，图存在 IndexedDB 的 dvimg:<deck>:<i>。这里按牌副列出全部 118 张，
     每张能单独换／删；也能一次选一批——按文件名对号（t00、l1…）或按牌序从头铺。
     牌名与牌意是牌库内置的，册子只动图，不动文字。 */
  function openArtBook() {
    var view = st().divDeck || 'tarot';
    var bdRef = null;

    function pileOf(id) { return XZ.DIVINE[id] || []; }
    function cardById(id) {
      var pile = pileOf(view);
      for (var i = 0; i < pile.length; i++) if (pile[i].i === id) return pile[i];
      return null;
    }

    function gridHTML() {
      return '<div class="dv-art-grid">' + pileOf(view).map(function (c, i) {
        return '<div class="dv-art-cell" data-card="' + XZ.esc(c.i) + '">' +
          '<button type="button" class="dv-art-face" data-pick="' + XZ.esc(c.i) + '" aria-label="给' + XZ.esc(c.name) + '换图">' +
          '<span class="ph">✦</span></button>' +
          '<button type="button" class="dv-art-del" data-del="' + XZ.esc(c.i) + '" aria-label="删掉' + XZ.esc(c.name) + '的图" hidden>×</button>' +
          '<span class="num">' + (c.n !== undefined && c.n !== null ? c.n : (i + 1)) + '</span>' +
          '<span class="nm">' + XZ.esc(c.name) + '</span></div>';
      }).join('') + '</div>';
    }

    function fillThumbs(bd) {
      var n = 0;
      pileOf(view).forEach(function (c) {
        var cell = bd.querySelector('[data-card="' + c.i + '"]');
        if (!cell) return;
        var ph = cell.querySelector('.ph');
        var del = cell.querySelector('.dv-art-del');
        XZ.dvArtUrl(c).then(function (u) {
          if (!cell.parentNode) return;
          if (u) {
            ph.innerHTML = '<img alt="" src="' + u + '">';
            del.hidden = false;
            n++;
          } else {
            ph.textContent = '✦';
            del.hidden = true;
          }
          var tip = bd.querySelector('#dvArtTip');
          if (tip) tip.textContent = '已放图 ' + n + ' 张 · 点一张换图，× 删掉';
        });
      });
    }

    function refresh() { if (bdRef) fillThumbs(bdRef); }

    function putOne(card, file) {
      XZ.dvArtRead(file, function (dataUrl) {
        XZ.idbSet(XZ.dvArtKey(card), dataUrl).then(function () {
          XZ.dvArtForget(card);
          refresh();
          XZ.toast('换好了：' + (card.name || '牌'));
        }).catch(function () { XZ.toast('这张没存上，换一张试试'); });
      }, function () { XZ.toast('这张图打不开'); });
    }

    function pickFile(multiple, cb) {
      var input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      if (multiple) input.multiple = true;
      input.style.display = 'none';
      document.body.appendChild(input);
      input.addEventListener('change', function () {
        var files = Array.prototype.slice.call(input.files || []);
        document.body.removeChild(input);
        if (files.length) cb(files);
      });
      input.click();
    }

    /* 按文件名对号：t00 / l1 / wA / pq 这类牌编号，或牌上的数字。
       文件名带 - _ 空格前缀也认（比如 01_t00.webp），取最后一段对号。 */
    function batchByName(files, bd) {
      var pile = pileOf(view);
      var byId = {}, byNum = {};
      pile.forEach(function (c) {
        byId[String(c.i).toLowerCase()] = c;
        if (c.n !== undefined && c.n !== null) byNum[String(c.n)] = c;
      });
      var jobs = [];
      files.forEach(function (f) {
        var base = (f.name || '').replace(/\.[^.]+$/, '').trim().toLowerCase();
        base = base.split(/[-_\s]+/).pop();
        var c = byId[base] || byNum[base];
        if (c) jobs.push({ c: c, f: f });
      });
      return jobs;
    }

    /* 按牌序铺满：选中的图从第一张开始依次落——用来一次灌一整副。
       会盖掉已有的图，先把话说清楚。 */
    function batchByOrder(files, bd) {
      var pile = pileOf(view);
      return files.slice(0, pile.length).map(function (f, i) { return { c: pile[i], f: f }; });
    }

    function runBatch(jobs, bd, label) {
      if (!jobs.length) { XZ.toast('没有对上号的图：文件名要用牌编号，像 t00.webp'); return; }
      var done = 0, bad = 0;
      (function step(i) {
        if (i >= jobs.length) {
          XZ.toast('存好 ' + done + ' 张' + (bad ? '，跳过 ' + bad + ' 张' : '') + '（' + label + '）');
          refresh();
          return;
        }
        var job = jobs[i];
        XZ.dvArtRead(job.f, function (dataUrl) {
          XZ.idbSet(XZ.dvArtKey(job.c), dataUrl).then(function () {
            XZ.dvArtForget(job.c);
            done++;
            step(i + 1);
          }).catch(function () { bad++; step(i + 1); });
        }, function () { bad++; step(i + 1); });
      })(0);
    }

    var body =
      '<div class="dv-art-book">' +
      '<div class="seg dv-art-seg" id="dvArtDecks">' + XZ.DECKS.map(function (d) {
        return '<button type="button" data-v="' + d.id + '"' + (d.id === view ? ' class="on"' : '') + '>' + XZ.esc(d.name) + '</button>';
      }).join('') + '</div>' +
      '<p class="hint" id="dvArtTip">正在数已放的图…</p>' +
      '<div class="dv-art-ops">' +
      '<button class="pbtn ghost" type="button" data-batch="name">按文件名对号</button>' +
      '<button class="pbtn ghost" type="button" data-batch="order">按牌序铺满</button>' +
      '<button class="pbtn ghost" type="button" data-batch="clear">清空本副</button>' +
      '</div>' +
      gridHTML() +
      '</div>';

    XZ.sheet('牌面册', body, function (bd) {
      bdRef = bd;
      fillThumbs(bd);

      bd.querySelectorAll('[data-v]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (b.dataset.v === view) return;
          view = b.dataset.v;
          bd.querySelectorAll('[data-v]').forEach(function (x) { x.classList.toggle('on', x === b); });
          var grid = bd.querySelector('.dv-art-grid');
          grid.outerHTML = gridHTML();
          fillThumbs(bd);
        });
      });

      bd.addEventListener('click', function (e) {
        var pick = e.target.closest('[data-pick]');
        if (pick) {
          var card = cardById(pick.dataset.pick);
          if (card) pickFile(false, function (files) { putOne(card, files[0]); });
          return;
        }
        var del = e.target.closest('[data-del]');
        if (del) {
          var c2 = cardById(del.dataset.del);
          if (!c2) return;
          XZ.idbDel(XZ.dvArtKey(c2)).catch(function () {}).then(function () {
            XZ.dvArtForget(c2);
            refresh();
          });
          return;
        }
        var batch = e.target.closest('[data-batch]');
        if (!batch) return;
        var mode = batch.dataset.batch;
        if (mode === 'clear') {
          XZ.confirm({ body: '清空这一副的牌面图？牌名和牌意不会动。', okText: '清空' }).then(function (yes) {
            if (!yes) return;
            var pile = pileOf(view);
            return Promise.all(pile.map(function (c) {
              return Promise.resolve(XZ.idbDel(XZ.dvArtKey(c))).catch(function () {});
            })).then(function () {
              pile.forEach(XZ.dvArtForget);
              refresh();
              XZ.toast('清空了，牌面回到文字');
            });
          });
          return;
        }
        pickFile(true, function (files) {
          runBatch(mode === 'name' ? batchByName(files, bd) : batchByOrder(files, bd), bd,
            mode === 'name' ? '按文件名' : '按牌序');
        });
      });
    });
  }

  function topbar(title) {
    return '<header class="topbar">' +
      '<button class="tb" data-go="home" aria-label="返回">' + XZ.icon.back + '</button>' +
      '<span class="tb-title">' + title + '</span>' +
      '<div class="tb-acts">' +
      '<button class="tb-txt" data-act="arts" type="button">牌面</button>' +
      '<button class="tb-txt" data-act="album" type="button">历史记录</button>' +
      '</div>' +
      '</header>';
  }

  function wireBar(root) {
    root.querySelector('[data-go]').addEventListener('click', function () { XZ.back('home'); });
    root.querySelector('[data-act="album"]').addEventListener('click', openAlbum);
    root.querySelector('[data-act="arts"]').addEventListener('click', openArtBook);
  }

  /* 抽字卡整页已退场（挪去 _retired/js/view-xinxun-page.js）：
     三本主题册 THEMES、themeOf / themeName 与 XZ.ViewXinxun 一并搬走。
     下面的占卜页不碰这三本册子——它只跟牌副与牌册打交道。 */

  /* ===================== 占卜（塔罗 / 雷诺曼） ===================== */
  /* 谁来抽（照言字卡那一格）：我抽＝我自己点牌翻牌；TA 抽＝他现抽一张，
     翻完这一手当场落进聊天（对方气泡的牌面卡）——那一卦是他说的话，不是我替他发。 */
  var WHO = [{ k: 'me', n: '我来抽' }, { k: 'ta', n: '让 TA 抽' }];
  var TA_WASH = 1100;   // TA 抽那一段「他在洗牌」的停顿（毫秒）
  var ME_WASH = 700;    // 我自己抽那一段洗牌（2026-11-20 用户口径「也没有抽牌的动画」）
  var MAX_DRAW = 3;     // 一手最多抽几张（用户口径「可以抽1~3张牌」）
  /* 铺开一张牌阵自己挑（2026-11-22 用户口径「抽牌动画也不是铺开的几行牌里选择」）：
     洗完牌把整副牌铺成几行暗牌（4 列 × 3 行 = 12 张），不是扇形五张，
     挑哪一张、从哪一张开始翻都由手指决定——牌在点下去那一刻才定。 */
  var PILE_COLS = 4, PILE_ROWS = 3;   // 牌阵排布：几列 × 几行
  var SPREAD = PILE_COLS * PILE_ROWS; // 铺开的暗牌总数
  var FLIP_MS = 620;    // 翻一张牌的时长（与 CSS 的 .dv-pk 过渡同值）
  var TA_GAP = 340;     // TA 抽时逐张翻开的间隔

  /* 想问的事（2026-11-22 用户口径「占卜功能没有设计输入文字问题」）：
     抽牌前先写一句想问的，那一手牌连带这个问题一起记进牌册／聊天。
     草稿存 s.divQ，跟牌副一样是页面自己的偏好——刷新不丢，但换手不自动清空
     （写都写了，再抽一手多半还是同一个问题）。 */
  var ASK_MAX = 60;     // 问题最多多少字（牌面上就一行，别写成长文）

  /* 一手牌存在 s.divine 里，形状两代并存：
     老档 { deck, card, by }（单张），新档 { deck, card, cards, by }（cards 是这一手的全部）。 */
  function cardsOf(div) {
    if (!div) return [];
    if (Array.isArray(div.cards)) return div.cards.filter(Boolean);
    if (div.card) return [div.card];
    if (div.name) return [div];
    return [];
  }
  function divineSay(cards) {
    return cards.map(function (c) { return '「' + c.name + '」——' + c.mean; }).join('  ');
  }
  function divineRecord(cards) {
    return cards.map(function (c) { return c.name + '——' + c.mean; }).join(' ／ ');
  }

  XZ.ViewDivine = {
    mount: function (root) {
      var s = st();

      /* #/divine?deck=lenormand 可以带进来；没带就接着上次的那副牌。 */
      var qm = (location.hash.split('?')[1] || '').match(/deck=(tarot|lenormand)/);
      s.divDeck = (qm && qm[1]) || s.divDeck || 'tarot';

      /* 谁来抽是「这一下的选择」，不落存档（同言字卡：每次进页回「我来抽」）。
         记进存档的话，下次点一下就凭空多一条 TA 发来的消息。 */
      var drawer = 'me';
      var busy = false;       // 正在洗牌：这一段不接受第二次点击
      var question = typeof s.divQ === 'string' ? s.divQ : '';  // 想问的事（草稿，落在 s.divQ）

      /* 抽牌的三个阶段：idle（牌背／上一手）→ wash（洗牌）→ pick（铺开的牌阵自己挑） */
      var phase = 'idle';
      var pending = [];       // 这一手抽好的牌（按翻开先后发出去）
      var pickedSlots = [];   // 已经翻开的槽位（记点下去的先后）
      var cardOfSlot = {};    // 槽位 → 牌
      var pickBy = 'me';      // 这一手是谁抽的（洗的那一下就定死了）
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

      /* 抽几张落存档（1~3），跟牌副一样是这个页面自己的偏好。 */
      s.divCount = Math.max(1, Math.min(MAX_DRAW, parseInt(s.divCount, 10) || 1));

      root.innerHTML =
        '<div class="view dv-page">' +
        topbar('占卜') +
        '<div class="dv-deckbar"><div class="seg" id="dvDecks"></div><div class="seg" id="dvWho"></div></div>' +
        '<div class="dv-deckbar dv-countbar"><span class="dv-count-t">抽几张</span><div class="seg" id="dvCounts"></div></div>' +
        '<div class="dv-askbar"><label class="dv-ask-t" for="dvAsk">想问的事</label>' +
        '<div class="dv-ask-line"><input class="rp-input dv-ask" id="dvAsk" type="text" maxlength="' + ASK_MAX +
        '" placeholder="把心里想问的写下来，可以留空" value="' + XZ.esc(question) + '">' +
        '<button class="dv-ask-clr" type="button" id="dvAskClr" aria-label="清空" hidden>×</button></div></div>' +
        '<div class="dv-stage"><div class="dv" id="dvBox"></div></div>' +
        '</div>';

      wireBar(root);

      var decksEl = root.querySelector('#dvDecks');
      var whoEl = root.querySelector('#dvWho');
      var countsEl = root.querySelector('#dvCounts');
      var askEl = root.querySelector('#dvAsk');
      var askClr = root.querySelector('#dvAskClr');
      var box = root.querySelector('#dvBox');

      /* 问题草稿：边写边落盘（跟牌副一样），清空的 × 只在有字时出现。 */
      function syncAsk() {
        question = askEl.value.trim();
        s.divQ = question;
        askClr.hidden = !askEl.value.length;
        XZ.save();
      }
      askEl.addEventListener('input', syncAsk);
      askEl.addEventListener('blur', function () { askEl.value = question; syncAsk(); });
      askClr.addEventListener('click', function () {
        askEl.value = '';
        syncAsk();
        askEl.focus();
      });
      askClr.hidden = !askEl.value.length;

      function paintDecks() {
        decksEl.innerHTML = XZ.DECKS.map(function (d) {
          return '<button type="button" data-d="' + d.id + '"' + (d.id === s.divDeck ? ' class="on"' : '') + '>' + XZ.esc(d.name) + '</button>';
        }).join('');
        decksEl.querySelectorAll('[data-d]').forEach(function (b) {
          b.addEventListener('click', function () {
            if (b.dataset.d === s.divDeck) return;
            s.divDeck = b.dataset.d;
            abortPick();          /* 换牌副＝换一副牌，手里那半手作废 */
            XZ.save();
            paintDecks();
            paintDivine();
          });
        });
      }

      function deckNow() {
        return XZ.DECKS.filter(function (x) { return x.id === s.divDeck; })[0] || {};
      }

      /* 谁来抽：两枚，与牌副那排同一个分段控件形制 */
      function paintWho() {
        if (!whoEl) return;
        whoEl.innerHTML = WHO.map(function (w) {
          return '<button type="button" data-w="' + w.k + '"' + (w.k === drawer ? ' class="on"' : '') + '>' +
            XZ.esc(w.n) + '</button>';
        }).join('');
        whoEl.querySelectorAll('[data-w]').forEach(function (b) {
          b.addEventListener('click', function () {
            if (b.dataset.w === drawer) return;
            drawer = b.dataset.w === 'ta' ? 'ta' : 'me';
            abortPick();          /* 挑到一半换人＝这一手作废，别把「我挑的」记成 TA 抽的 */
            paintWho();
            paintDivine();
          });
        });
      }

      /* 抽几张：1 / 2 / 3 三档，与牌副那排同一个分段形制（一行只摆这一件事）。 */
      function paintCounts() {
        if (!countsEl) return;
        var list = [];
        for (var i = 1; i <= MAX_DRAW; i++) list.push(i);
        countsEl.innerHTML = list.map(function (n) {
          return '<button type="button" data-c="' + n + '"' + (n === s.divCount ? ' class="on"' : '') + '>' +
            n + ' 张</button>';
        }).join('');
        countsEl.querySelectorAll('[data-c]').forEach(function (b) {
          b.addEventListener('click', function () {
            var n = parseInt(b.dataset.c, 10) || 1;
            if (n === s.divCount) return;
            s.divCount = n;
            abortPick();
            XZ.save();
            paintCounts();
            /* 手里还摊着上一手时，张数只在「下一手」生效——不把已经翻开的牌重播一遍翻牌。 */
            if (!(s.divine && s.divine.deck === s.divDeck && cardsOf(s.divine).length)) paintDivine();
          });
        });
      }

      /* ---------- 抽牌：洗牌 → 摊五张暗牌 → 手指翻开 ---------- */

      function startDraw(by) {
        if (busy || phase !== 'idle') return;
        busy = true;
        pickBy = by;
        phase = 'wash';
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

      /* TA 抽：他自己一张一张翻（洗牌已经洗干净了），我这边只看着 */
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

      /* 翻一张：有手指点的就翻那一张，没有（TA）就翻中间那张还扣着的。
         ⚠ 点已经翻开的那张＝什么都不做——别掉进「自动挑一张还扣着的」那条分支，
         那会变成「点一下反而多翻一张」。 */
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
        var q = (askEl.value || '').trim().slice(0, ASK_MAX);  /* 抽牌那一刻写下的问题 */
        question = q; s.divQ = q;
        abortPick();
        if (!cards.length) { paintDivine(); return; }
        s.divine = { deck: s.divDeck, card: cards[0], cards: cards, by: by, q: q };
        record(s.divDeck, (d.name || '牌') + (by === 'ta' ? ' · TA 抽的' : ''), divineRecord(cards), q);
        var say = (q ? '问「' + q + '」' : '') + divineSay(cards);
        if (by === 'ta') {
          XZ.push('ta', say, { kind: 'divine', divine: cards, q: q }, XZ.contactId());
          XZ.touch();
          XZ.toast(say);
        } else {
          XZ.touch();      /* 存 + 广播；本页在 xz:data 上重画 */
        }
      }

      function pickLabel() {
        var left = pending.length - pickedSlots.length;
        return left > 0
          ? '挑 ' + pending.length + ' 张 · 还差 ' + left + ' 张'
          : '就这一手';
      }

      /* 把一张牌的图塞进 <img>：图在 IndexedDB，按 deck+i 取；没导入就让 CSS 的
         .noart 文字牌面接住（现在无图是常态，不再只当意外）。读库是异步的，
         翻牌那一下不等待——牌先翻，图随后落上来。 */
      function fillArt(im, c, onNoArt) {
        if (!im) return;
        im.alt = (c && c.name) || '';
        XZ.dvArtUrl(c).then(function (u) {
          if (!im.parentNode) return;
          function noart() {
            var host = im.parentNode;
            if (host) host.classList.add('noart');
            /* 先让回调往牌面写牌名，再摘掉空 img——倒过来的话 im.parentNode
               已经是 null，回调拿不到宿主节点，小牌就空成一片。 */
            if (onNoArt) onNoArt(c);
            if (im.parentNode) im.remove();
          }
          if (!u) { noart(); return; }
          im.onload = function () { if (im.parentNode) im.parentNode.classList.add('hasart'); };
          im.onerror = noart;
          im.src = u;
        });
      }

      function setSlotFace(el, c) {
        var im = el.querySelector('.dv-pk .f img');
        if (!im || !c) return;
        fillArt(im, c, function (card) {
          /* 铺开的牌没导入图：翻开后这一面写牌名，别留一张空纸。 */
          var face = el.querySelector('.dv-pk .f');
          if (face && !face.querySelector('.dv-fname')) {
            var nm = document.createElement('span');
            nm.className = 'dv-fname';
            nm.textContent = card.name || '';
            face.appendChild(nm);
          }
        });
      }

      /* ---------- 画：三个阶段各一副画面 ---------- */

      function paintWash(byTa) {
        var d = deckNow();
        box.innerHTML =
          '<button class="dv-back busy" type="button" aria-disabled="true">' +
          '<span class="dv-mark">✦</span>' +
          '<span class="dv-name">' + XZ.esc(d.name || '牌') + '</span>' +
          '<em>洗牌…</em>' +
          '</button>' +
          '<p class="hint">' + (byTa ? 'TA 正在洗这一副牌…' : '正在把这一副牌洗开…') + '</p>';
      }

      function paintSpread() {
        var d = deckNow();
        var slots = '';
        /* 牌阵：整副牌铺成几行（4 列 × 3 行），一张挨一张，不再斜着扇开。
           发牌仍逐张淡入（--i 给 CSS 算 animation-delay），翻牌照旧是真 3D。 */
        for (var i = 0; i < SPREAD; i++) {
          var on = cardOfSlot.hasOwnProperty(i);
          slots += '<button type="button" class="dv-slot' + (on ? ' on' : '') + '" data-slot="' + i + '"' +
            ' style="--i:' + i + '"' +
            ' aria-label="' + (on ? XZ.esc(cardOfSlot[i].name || '') + '（已翻开）' : '翻这一张') + '">' +
            '<span class="dv-deal">' +
            '<span class="dv-pk">' +
            '<span class="f"><img alt=""></span>' +
            '<span class="b"><i>✦</i></span>' +
            '</span>' +
            '</span>' +
            '</button>';
        }
        /* 把写下的问题带到牌桌上，摊开时就能看见自己在问什么。 */
        var qline = question ? '<p class="dv-q">问 · ' + XZ.esc(question) + '</p>' : '';
        box.innerHTML =
          '<span class="dv-meta">' + XZ.esc((d.name || '') + ' · ' + (pickBy === 'ta' ? 'TA 抽的' : '你来挑')) + '</span>' +
          qline +
          '<div class="dv-pile' + (pickBy === 'ta' ? ' auto' : '') + '">' + slots + '</div>' +
          '<p class="dv-pick-n hint">' + XZ.esc(pickLabel()) + '</p>';

        /* 已经翻开的那几张（xz:data 中途重画也别让它们扣回去） */
        pickedSlots.forEach(function (slot) {
          var el = box.querySelector('.dv-slot[data-slot="' + slot + '"]');
          if (!el) return;
          setSlotFace(el, cardOfSlot[slot]);
          el.querySelector('.dv-pk').style.transition = 'none';
        });

        box.querySelectorAll('.dv-slot').forEach(function (el) {
          el.addEventListener('click', function () {
            if (pickBy === 'ta') return;      /* TA 抽的那一手不给手插 */
            flipFree(false, Number(el.dataset.slot));
          });
        });
      }

      function paintDivine() {
        var d = deckNow();
        var taMode = drawer === 'ta';
        var n = s.divCount;

        if (phase === 'wash') { paintWash(taMode); return; }
        if (phase === 'pick') { paintSpread(); return; }

        var last = (s.divine && s.divine.deck === s.divDeck) ? s.divine : null;
        var cards = cardsOf(last);

        if (!cards.length) {
          var sub = taMode ? '让「' + XZ.contactName() + '」抽' : '点一下抽 ' + n + ' 张';
          box.innerHTML =
            '<button class="dv-back" type="button" id="dvDraw">' +
            '<span class="dv-mark">✦</span>' +
            '<span class="dv-name">' + XZ.esc(d.name || '牌') + '</span>' +
            '<em>' + XZ.esc(sub) + '</em></button>' +
            '<p class="hint">' + (taMode
              ? 'TA 抽的这一卦，抽完当场发进聊天。'
              : XZ.esc(d.name || '') + ' · ' + XZ.esc(d.sub || '') + ' · 抽 ' + n + ' 张牌，只给牌名和一行牌意。') + '</p>';
          box.querySelector('#dvDraw').onclick = function () {
            if (busy || phase !== 'idle') return;
            startDraw(taMode ? 'ta' : 'me');
          };
          return;
        }

        var byTa = last.by === 'ta';
        var qline = last.q ? '<p class="dv-q">问 · ' + XZ.esc(last.q) + '</p>' : '';
        var acts = '<div class="dv-acts">' +
          '<button class="pbtn ghost" type="button" data-a="again">再抽' + (cards.length > 1 ? '一手' : '一张') + '</button>' +
          (byTa
            ? '<button class="pbtn ghost" type="button" data-a="chat">去聊天看</button>'
            : '<button class="pbtn" type="button" data-a="keep">记进聊天</button>') +
          '</div>';

        /* 一手多张（2026-11-20 用户口径「可以抽1~3张牌」）：牌面并排，
           说明改成下面那张纸上的清单——不给每张牌各配一段说明，那样三张就摊不下了。 */
        if (cards.length > 1) {
          var caps = [];
          if (byTa) caps.push('TA 抽的');
          if (d.name) caps.push(d.name);
          caps.push(cards.length + ' 张');
          box.innerHTML =
            '<span class="dv-meta">' + XZ.esc(caps.join(' · ')) + '</span>' +
            qline +
            '<div class="dv-hand">' + cards.map(function (c, i) {
              return '<figure class="dv-mini" style="animation-delay:' + (i * 90) + 'ms">' +
                '<img class="dv-art" alt=""></figure>';
            }).join('') + '</div>' +
            '<ul class="dv-read">' + cards.map(function (c) {
              return '<li><b>' + XZ.esc(c.name) + '</b><span>' + XZ.esc(c.mean) + '</span></li>';
            }).join('') + '</ul>' +
            acts;
        } else {
          var c0 = cards[0] || {};
          /* 抬头只留一张牌真正有的东西：塔罗大牌有 n、小牌没有，别印出「塔罗 · · Two of Wands」。 */
          var one = [];
          if (byTa) one.push('TA 抽的');
          if (d.name) one.push(d.name);
          if (c0.n !== undefined && c0.n !== null && c0.n !== '') one.push(String(c0.n));
          if (c0.en) one.push(c0.en);
          box.innerHTML =
            qline +
            '<figure class="dv-face">' +
            '<img class="dv-art" alt="">' +
            '<figcaption>' +
            '<span class="cap">' + XZ.esc(one.join(' · ')) + '</span>' +
            '<h3>' + XZ.esc(c0.name) + '</h3>' +
            '<p>' + XZ.esc(c0.mean) + '</p>' +
            '</figcaption></figure>' + acts;
        }

        box.querySelectorAll('.dv-art').forEach(function (im, i) {
          fillArt(im, cards[i] || {}, function (card) {
            /* 一手多张没导入图：小牌里写牌名，别让 .dv-hand 空成一片。
               单张结果页另有 .dv-face.noart 纸卡（h3 已是牌名），这里不管。 */
            var fig = im.parentNode;
            if (!fig || !fig.classList.contains('dv-mini') || fig.querySelector('.dv-fname')) return;
            var nm = document.createElement('span');
            nm.className = 'dv-fname';
            nm.textContent = card.name || '';
            fig.appendChild(nm);
          });
        });
        box.querySelector('[data-a="again"]').onclick = function () {
          s.divine = null;
          XZ.save();
          paintDivine();
        };
        var keepBtn = box.querySelector('[data-a="keep"]');
        if (keepBtn) keepBtn.onclick = function () {
          var say = (last.q ? '问「' + last.q + '」' : '') + '抽到' + divineSay(cards);
          XZ.push('me', say, { kind: 'divine', divine: cards, q: last.q || '' });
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
