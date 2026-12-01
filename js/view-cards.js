/* 字卡库 · 独立页（#/cards）
   两本书：公用字卡（谁都用得到）与专属字卡（只绑给这一位）。
   分类照 mochi 那七类，全收：主字卡（TA 说话用的）、颜文字、emoji、
   表情包、图片、拍一拍、语音。带字节的三类在本机 IndexedDB，卡里只留 idb:<key>。
   写入只走 XZ.* ：XZ.newGroup / setGroup / delGroup / addCards / setCard / delCard；
   进出格式走 XZ.io（认言字卡、mochi 全量、mochi 裸库、TXT、序字卡自家五种）。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  var st = { scope: 'public', cat: '主字卡', gid: null, q: '', focus: null };
  /* 列表滚动位置：进组前记、返回列表时还（2026-11-28 体检实抓——返回回列表
     这一手把人送回顶部，深处第十几组又要从头滚）。fromGroup 区分「从组回来」
     与「列表内重画」——重画时保住用户此刻的高度，别拿旧值拉走。切书/跨书归零。 */
  var listScroll = 0, fromGroup = false;
  /* 组内三态跟着 gid 走：换组/回列表/切书时清干净，别把 A 组选中的下标带到 B 组。 */
  var lastGid = null;

  function freshLg() {
    return {
      gid: null, q: '', select: false, sort: false, dupOnly: false,
      selected: {}, dupCount: {}, dupExtra: {}, dupN: 0, dupGroups: 0,
      undo: null, view: [], prefix: [], heights: {}, metricDirty: true,
      cardsRef: null, cardsLen: -1, order: null, range: '', raf: 0,
      virtual: false, drag: null, dragAt: 0, playing: null
    };
  }
  var lg = freshLg();
  function resetLg() {
    if (lg.raf) cancelAnimationFrame(lg.raf);
    lg = freshLg();
  }
  function invalidateCards() {
    lg.metricDirty = true;
    lg.heights = {};
    lg.prefix = [];
    lg.range = '';
    lg.order = null;
  }
  function textKey(c) { return String(c == null ? '' : c).trim(); }
  /* 复制一句到剪贴板（2026-12-01）：卡片面板「复制这一句」用。
     与信讯/聊天那条链同口径：先走异步剪贴板，不行退回 execCommand。 */
  function copyPlain(text, ok, no) {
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
      navigator.clipboard.writeText(text).then(ok, function () {
        if (legacy()) ok(); else if (no) no();
      });
    } else if (legacy()) ok(); else if (no) no();
  }
  function hashText(s) {
    var h = 2166136261, v = String(s == null ? '' : s);
    for (var i = 0; i < v.length; i++) { h ^= v.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }
  function dupKey(c) { return textKey(c); }

  /* 别处跳进来时可以点名要哪一本、哪一类——
     聊天页表情包面板的「管理」就带 ?scope=own&cat=表情包 过来，
     不然跳过去还停在「主字卡」，等于让人再找一次。 */
  function applyHash() {
    var q = location.hash.split('?')[1] || '';
    if (!q) return;
    q.split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i < 0) return;
      var k = decodeURIComponent(kv.slice(0, i));
      var v = decodeURIComponent(kv.slice(i + 1));
      if (k === 'scope' && (v === 'public' || v === 'own')) st.scope = v;
      if (k === 'cat' && XZ.CATS.indexOf(v) >= 0) st.cat = v;
    });
    st.gid = null;
  }

  function contactName() { return XZ.contactName(); }

  function scopeOf(g) { return (g && g.scope) === 'own' ? 'own' : 'public'; }

  /* ---------- 专属归属（2026-12-01，照言字卡绑定层移植） ----------
     病根＝XZ.contactId() 会静默回落到最近会话／第一位联系人：
     新建专属组时「绑给谁」从来没法挑，绑错了也改不了；contactId 空的专属组
     谁都抽不到（groupUsableFor：g.contactId === who 永假）＝死账，页面上
     却看不出。现在：绑人弹层一处（未绑定态明说、✓ 标当前、批量绑其余）、
     新建时给谁可选人、组设置能换人、列表行与组详情都标归属。 */

  /* 单聊联系人（群不当字卡的主人——群只继承成员的卡） */
  function singlesOf() {
    return XZ.contacts().filter(function (c) { return c && c.kind !== 'group'; });
  }
  /* 归属名：认通讯录里真有这个人，找不到（删了联系人）＝''——
     别用 XZ.contactName，它找不到会回落到第一位联系人，会念错人。 */
  function ownerNameOf(id) {
    if (!id) return '';
    var list = XZ.contacts();
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === id) return list[i].name || '未命名';
    }
    return '';
  }
  function boundTag(g) {
    if (scopeOf(g) !== 'own') return '';
    var nm = ownerNameOf(g.contactId);
    return nm ? '<em class="tag dim">@' + XZ.esc(nm) + '</em>'
              : '<em class="tag">未绑定</em>';
  }
  /* 绑人弹层：挑人 → onPick(id, also)。
     opts.noFree＝不给「未绑定」那一行（改专属时没有解绑可言）；
     opts.batch＝带「其余未绑定的专属组一起给 TA」的勾（言字卡 #412 同款）。 */
  function openBindPicker(cur, opts, onPick) {
    opts = opts || {};
    var owners = singlesOf();
    var rest = opts.batch ? XZ.groups().filter(function (x) {
      return x && (!opts.group || x.id !== opts.group.id) && scopeOf(x) === 'own' && !x.contactId;
    }) : [];
    var rows = [];
    if (!opts.noFree) {
      rows.push({ id: '', label: '未绑定（TA 用不到这组字卡）' });
    }
    owners.forEach(function (c) {
      rows.push({ id: c.id, label: c.name || '未命名' });
    });
    /* 群也能绑专属（#216）：这张表原来只列单聊，于是「改专属」改成先挑人之后
       （2026-12-01），在群会话里点它只能挑到某位成员，**群里那本绑不回群自己**。
       当前正开着的是一个群时，末尾补一行「这个群」——不把别的群也列进来，
       绑群的主语仍是「此刻这一本」。 */
    if (XZ.isGroup && XZ.isGroup()) {
      var gnow = XZ.contact();
      if (gnow && gnow.id) rows.push({ id: gnow.id, label: (gnow.name || '这个群') + '（这个群）' });
    }
    var body =
      (cur ? '' : '<p class="hint">这组卡现在「未绑定」＝哪位 TA 都取不到；点下面一位，这组就归 TA 用。</p>') +
      rows.map(function (r) {
        return '<div class="row"><span class="k">' + XZ.esc(r.label) + '</span>' +
          '<button class="pbtn ghost" type="button" data-bind="' + XZ.esc(r.id) + '">' +
          (cur === r.id ? '✓ 在 TA 名下' : '绑给 TA') + '</button></div>';
      }).join('') +
      (owners.length ? '' : '<p class="hint">还没有联系人：先到聊天页右上加一位，再来把字卡绑给 TA。</p>') +
      (opts.batch && rest.length
        ? '<div class="row"><span class="k">同时把其余 ' + rest.length + ' 个未绑定的专属分组也绑给 TA<small>导进来一整本时不用一组组点</small></span>' +
          '<input type="checkbox" class="sw" id="bindAlso"></div>'
        : '');
    XZ.sheet(opts.title || '绑给谁', body, function (bd) {
      bd.querySelectorAll('[data-bind]').forEach(function (b) {
        b.addEventListener('click', function () {
          var also = opts.batch && !!bd.querySelector('#bindAlso') && bd.querySelector('#bindAlso').checked;
          XZ.closeSheet();
          onPick(b.dataset.bind, also, rest);
        });
      });
    });
  }

  function catCount(scope, cat) {
    var n = 0;
    XZ.groups().forEach(function (g) {
      if (scopeOf(g) !== scope) return;
      if (g.category !== cat) return;
      n += (g.cards || []).length;
    });
    return n;
  }

  XZ.ViewCards = {
    mount: function (root) {
      root.innerHTML =
        '<div class="view lib">' +
        '<header class="topbar lib-bar">' +
        '<button class="tb" data-go="home" aria-label="返回">' + XZ.icon.back + '</button>' +
        '<span class="tb-title">字卡库</span>' +
        '<div class="tb-acts">' +
        '<button class="tb" data-act="search" aria-label="搜索字卡">' + XZ.icon.search + '</button>' +
        '<button class="tb" data-act="more" aria-label="更多">' + XZ.icon.dots + '</button>' +
        '</div>' +
        '</header>' +
        '<div class="lib-head"><div class="lib-hd">' +
        '<h1 class="lib-book" id="libBook"></h1>' +
        '<div class="lib-tabs" id="libTabs"></div>' +
        '</div></div>' +
        '<div class="lib-search" id="libSearch" hidden>' +
        '<input class="input" type="search" id="libSearchInput" placeholder="搜组名或字卡内容" aria-label="搜索字卡" autocomplete="off">' +
        '<button type="button" id="libSearchClear" aria-label="清空搜索" hidden>' + XZ.icon.close + '</button>' +
        '</div>' +
        '<div class="vbody lib-body" id="libBody"></div>' +
        '</div>';

      var bodyEl = root.querySelector('#libBody');
      var tabsEl = root.querySelector('#libTabs');
      var bookEl = root.querySelector('#libBook');
      var headEl = root.querySelector('.lib-head');
      var searchEl = root.querySelector('#libSearch');
      var searchInput = root.querySelector('#libSearchInput');
      var searchClear = root.querySelector('#libSearchClear');

      /* 「‹」回上一页：抽屉进的回聊天页，联系人页「字卡库」进的回联系人页。
         ⚠ 组详情不是路由：在组里按顶栏返回先回组列表——不然连同一条内容区
         面包屑（‹ 公用字卡＝回列表）行为都不一样，APK 返回手势还会把人
         直接扔出字卡库丢掉列表位置（2026-11-28 用户口径）。 */
      root.querySelector('[data-go]').addEventListener('click', function () {
        if (st.gid) { st.gid = null; paint(); return; }
        XZ.back('home');
      });
      root.querySelector('[data-act="more"]').addEventListener('click', openMore);
      root.querySelector('[data-act="search"]').addEventListener('click', function () {
        searchEl.hidden = false;
        searchInput.focus();
      });
      function onSearchInput(e) {
        /* keepCaret（core.js）：行尾那枚清空 × 曾是 flex 项、显隐时输入框跟着缩，
           「打字甩光标」的病根之一（CSS v157 已改恒占位）。再兜一层保险。 */
        XZ.keepCaret(searchInput, function () {
          st.q = searchInput.value.trim();
          searchClear.hidden = !searchInput.value;
          st.gid = null;
          paint();
        }, e.isComposing);
      }
      searchInput.addEventListener('input', onSearchInput);
      /* 输入法收尾（ask.js 稿纸同款病历）：安卓 WebView 不少输入法在候选字落定
         那一下不再补派 input（或终态 input 仍带 isComposing=true），上面那支
         回调全程被 composing 闸住——搜索词落不进 st.q，看起来就是「打了字、
         搜索没反应」。compositionend 必到，用 composing=false 再收一次。 */
      searchInput.addEventListener('compositionend', function () {
        XZ.keepCaret(searchInput, function () {
          st.q = searchInput.value.trim();
          searchClear.hidden = !searchInput.value;
          st.gid = null;
          paint();
        }, false);
      });
      searchInput.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          if (searchInput.value) clearSearch();
          else { searchEl.hidden = true; searchInput.blur(); }
        }
      });
      searchClear.addEventListener('click', clearSearch);

      /* 组详情的搜索、多选与拖拽都挂在同一个滚动容器上：虚拟窗口每次换片，
         不用给每一张卡重新绑一套监听。 */
      bodyEl.addEventListener('click', function (e) {
        var act = e.target.closest('[data-lg-act]');
        if (act && bodyEl.contains(act)) { onLgAction(act.dataset.lgAct, act); return; }
        var card = e.target.closest('.lib-card,.lib-img,.lib-voice');
        if (!card || !bodyEl.contains(card)) return;
        if (Date.now() - lg.dragAt < 350) return;
        /* 语音卡挂 data-play、其余挂 data-i——两条都读，别让语音条拿到 NaN 下标 */
        var raw = card.dataset.i != null ? card.dataset.i : card.dataset.play;
        var g = XZ.groupById(st.gid), idx = +raw;
        if (!g || !isFinite(idx)) return;
        if (lg.select) {
          if (lg.selected[idx]) delete lg.selected[idx]; else lg.selected[idx] = true;
          renderCards(g, true);
          return;
        }
        if (card.classList.contains('lib-voice')) playVoice(g, idx, card);
        else if (card.classList.contains('lib-img')) openMedia(g, idx);
        else openCard(g, idx);
      });
      bodyEl.addEventListener('click', function (e) {
        if (e.target.closest('#lgFindClear')) { clearGroupFind(); return; }
      });
      bodyEl.addEventListener('input', function (e) {
        if (e.target.id !== 'lgFind') return;
        XZ.keepCaret(e.target, function () {
          lg.q = e.target.value.trim();
          var clear = bodyEl.querySelector('#lgFindClear');
          if (clear) clear.hidden = !e.target.value;
          invalidateCards();
          var g = XZ.groupById(st.gid);
          if (g) renderCards(g, true);
        }, e.isComposing);
      });
      bodyEl.addEventListener('compositionend', function (e) {
        if (e.target.id !== 'lgFind') return;
        XZ.keepCaret(e.target, function () {
          lg.q = e.target.value.trim();
          var clear = bodyEl.querySelector('#lgFindClear');
          if (clear) clear.hidden = !e.target.value;
          invalidateCards();
          var g = XZ.groupById(st.gid);
          if (g) renderCards(g, true);
        }, false);
      });
      bodyEl.addEventListener('keydown', function (e) {
        if (e.target.id === 'lgFind') {
          if (e.key === 'Escape') {
            e.preventDefault();
            if (e.target.value) clearGroupFind();
            else e.target.blur();
          }
          return;
        }
        if (e.key === 'Enter' && e.isComposing) return;
        if (!lg.sort || !e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
        var card = e.target.closest('.lib-card,.lib-img,.lib-voice');
        if (!card) return;
        e.preventDefault();
        if (typeof moveByKeyboard !== 'function') return;
        moveByKeyboard(+card.dataset.i, e.key === 'ArrowUp' ? -1 : 1);
      });
      bodyEl.addEventListener('pointerdown', function (e) {
        var handle = e.target.closest('[data-lg-drag]');
        if (!handle || !lg.sort || lg.q || lg.dupOnly || lg.select) return;
        var card = handle.closest('.lib-card,.lib-img,.lib-voice');
        if (!card) return;
        e.preventDefault();
        if (typeof startDrag !== 'function') return;
        startDrag(+card.dataset.i, e);
      });
      /* 拖拽/滚动这几个口是并行线还没接完的占位：函数未定义时别在 mount
         阶段就抛 ReferenceError，把整页字卡库带死。真接上后这些 typeof 自然放行。 */
      if (typeof onDragMove === 'function') window.addEventListener('pointermove', onDragMove, { passive: false });
      if (typeof onDragUp === 'function') window.addEventListener('pointerup', onDragUp);
      if (typeof onDragCancel === 'function') window.addEventListener('pointercancel', onDragCancel);
      var resizeObs = null;
      if (window.ResizeObserver) {
        /* 这条观察者原是给虚拟滚动预留的：renderCards 未定义时它每次都静默抛
           ReferenceError，等于没重绘。2026-11-30 接上 renderCards 后它才真开始
           重画——会在搜索定位的 lib-flash rAF 之后把节点换掉（闪一下没了），还会
           因「重绘改尺寸→再触发」来回抖。现在 renderCards 只管组内三态重绘，
           不需要尺寸触发，这里只标记度量失效。 */
        resizeObs = new ResizeObserver(function () { invalidateCards(); });
        resizeObs.observe(bodyEl);
      }

      function clearSearch() {
        searchInput.value = '';
        st.q = '';
        st.gid = null;
        paint();
        searchInput.focus();
      }

      function onData() { paint(); }
      document.addEventListener('xz:data', onData);

      /* 安卓返回键／返回手势的层栈里没有组详情（视图内 state 不是路由）——
         挂一枚拦截：在组里按返回先回列表，不出字卡库（2026-11-28 用户拍板 2）。
         返回函数存在＝backnav 报「可返回」，系统手势有反应。 */
      XZ.backIntercept = function () {
        if (!st.gid) return null;
        return function () { st.gid = null; paint(); };
      };

      /* ---------- 书名与切书 ----------
         书名最大，切书最小。数字放书名下面，别让两个控件都在报数。 */
      function scopeTotal(scope) {
        var n = 0;
        XZ.groups().forEach(function (g) { if (scopeOf(g) === scope) n += (g.cards || []).length; });
        return n;
      }
      function paintTabs() {
        var n = scopeTotal(st.scope);
        var gn = XZ.groups().filter(function (g) { return scopeOf(g) === st.scope; }).length;
        bookEl.innerHTML = (st.scope === 'own' ? '专属字卡' : '公用字卡') +
          '<small>' + n + ' 张 · ' + gn + ' 组</small>';
        tabsEl.innerHTML =
          '<button class="lib-tab' + (st.scope === 'public' ? ' on' : '') + '" type="button" data-s="public">公用</button>' +
          '<button class="lib-tab' + (st.scope === 'own' ? ' on' : '') + '" type="button" data-s="own">专属</button>';
        tabsEl.querySelectorAll('.lib-tab').forEach(function (b) {
          b.addEventListener('click', function () {
            st.scope = b.dataset.s;
            st.gid = null;
            listScroll = 0;            /* 换一本书，位置从头 */
            fromGroup = false;
            paint();
          });
        });
      }

      /* 一行预览：三类字给句子，带字节的只报个数 */
      function previewOf(g) {
        var arr = g.cards || [];
        if (!arr.length) return '空的，还没往里放东西';
        if (g.category === '语音') return '语音 ' + arr.length + ' 条';
        if (g.category === '表情包' || g.category === '图片') return '图片 ' + arr.length + ' 张';
        if (g.category === 'emoji') return arr.slice(0, 10).join(' ');
        return arr[0];
      }

      function searchQuery() {
        var q = st.q.toLowerCase();
        return XZ.lang && XZ.lang.norm ? XZ.lang.norm(q) : q;
      }

      function searchableText(c) {
        if (typeof c !== 'string' || /^(idb:|data:|https?:)/i.test(c)) return '';
        return c.toLowerCase();
      }

      function markHit(text, q) {
        var src = String(text || ''), low = src.toLowerCase(), at = 0, out = '';
        while (at < src.length) {
          var i = low.indexOf(q, at);
          if (i < 0) { out += XZ.esc(src.slice(at)); break; }
          out += XZ.esc(src.slice(at, i)) + '<mark class="lib-hit">' + XZ.esc(src.slice(i, i + q.length)) + '</mark>';
          at = i + q.length;
        }
        return out;
      }

      function paintSearch() {
        var q = searchQuery(), groups = [], hits = [], hitCount = 0;
        XZ.groups().forEach(function (g) {
          if (scopeOf(g) !== st.scope) return;
          var nameHit = String(g.name || '').toLowerCase().indexOf(q) >= 0;
          if (nameHit) groups.push(g);
          (g.cards || []).forEach(function (c, i) {
            if (searchableText(c).indexOf(q) < 0) return;
            hits.push({ g: g, i: i, text: c });
            hitCount++;
          });
        });
        var rows = groups.map(function (g) {
          return '<button class="lib-row" type="button" data-g="' + XZ.esc(g.id) + '">' +
            '<span class="n">' + markHit(g.name, q) + '</span>' +
            '<span class="meta"><span>' + XZ.esc(g.category) + '</span><span>' + (g.cards || []).length + ' 张</span></span>' +
            '<span class="p">组名命中 · 点开看全部</span></button>';
        }).concat(hits.map(function (h) {
          return '<button class="lib-row lib-search-row" type="button" data-g="' + XZ.esc(h.g.id) + '" data-i="' + h.i + '">' +
            '<span class="n">' + XZ.esc(h.g.name) + '</span>' +
            '<span class="meta"><span>' + XZ.esc(h.g.category) + '</span></span>' +
            '<span class="p">' + markHit(h.text, q) + '</span></button>';
        })).join('');
        /* 这本搜不到时看另一本：公用/专属两本书各搜各的，别让用户以为「没有」
           其实是「在另一本里」（2026-11-28 用户拍板 1）。只在空态给指路，别到处写。 */
        var other = st.scope === 'public' ? 'own' : 'public', cross = null;
        if (!rows) {
          var cn = 0, gn = 0;
          XZ.groups().forEach(function (g) {
            if (scopeOf(g) !== other) return;
            if (String(g.name || '').toLowerCase().indexOf(q) >= 0) gn++;
            (g.cards || []).forEach(function (c) {
              if (searchableText(c).indexOf(q) >= 0) cn++;
            });
          });
          if (cn || gn) cross = { cards: cn, groups: gn };
        }
        var crossHtml = cross
          ? '<button class="pbtn wide lib-cross" type="button" id="libCross">去「' +
            (other === 'own' ? '专属' : '公用') + '」那本搜（' +
            (cross.cards ? cross.cards + ' 张字卡' : '') +
            (cross.cards && cross.groups ? ' · ' : '') +
            (cross.groups ? cross.groups + ' 个组名' : '') + '）</button>'
          : '';
        bodyEl.innerHTML =
          '<div class="lib-list' + (rows ? ' stamped' : '') + '">' +
          (rows ? '<span class="lib-stamp">' + hitCount + ' 张字卡 · ' + groups.length + ' 个组名</span>' : '') +
          (rows || '<div class="empty">' +
            (cross
              ? '这一本里没有「' + XZ.esc(st.q) + '」——另一本里有，点下面去搜。'
              : '两本书里都没有「' + XZ.esc(st.q) + '」，可以换一个词再试。') +
            '</div>') +
          '</div>' + crossHtml +
          '<p class="hint lib-hint">在当前这本书里搜组名和文字内容；图片与语音没有可搜的文字。</p>';
        var crossBtn = bodyEl.querySelector('#libCross');
        if (crossBtn) crossBtn.addEventListener('click', function () {
          st.scope = other;
          st.gid = null;
          listScroll = 0;              /* 换一本书，位置从头 */
          fromGroup = false;
          paint();
        });
        bodyEl.querySelectorAll('.lib-row').forEach(function (b) {
          b.addEventListener('click', function () {
            st.scope = scopeOf(XZ.groupById(b.dataset.g));
            st.cat = XZ.groupById(b.dataset.g).category;
            st.gid = b.dataset.g;
            st.focus = b.dataset.i == null ? null : +b.dataset.i;
            st.q = '';
            searchInput.value = '';
            searchClear.hidden = true;
            searchEl.hidden = true;
            paint();
          });
        });
      }

      /* ---------- 组列表 ---------- */
      function paintList() {
        if (st.q) { paintSearch(); return; }
        var cats = XZ.LIVE_CATS.map(function (c) {
          var n = catCount(st.scope, c);
          return '<button type="button" data-c="' + c + '"' + (st.cat === c ? ' class="on"' : '') + '>' +
            c + '<i>' + n + '</i></button>';
        }).join('');

        var src = '';
        if (st.scope === 'own') {
          var s = XZ.srcOf();
          src =
            '<div class="lib-src">' +
            '<span class="k">这一位从哪儿取卡</span>' +
            '<div class="seg lib-seg">' +
            '<button type="button" data-src="pub"' + (s.pub ? ' class="on"' : '') + '>公用 ' + (s.pub ? '开' : '关') + '</button>' +
            '<button type="button" data-src="own"' + (s.own ? ' class="on"' : '') + '>专属 ' + (s.own ? '开' : '关') + '</button>' +
            '</div></div>';
        }

        var list = XZ.groups().filter(function (g) {
          return scopeOf(g) === st.scope && g.category === st.cat;
        });

        /* 每行带首句：认组靠句子，不靠组名。 */
        var rows = list.length ? list.map(function (g) {
          var arr = g.cards || [];
          return '<button class="lib-row' + (g.off ? ' off' : '') + '" type="button" data-g="' + g.id + '">' +
            '<span class="n">' + XZ.esc(g.name) + '</span>' +
            '<span class="meta">' +
            (g.ask ? '<em class="tag">可问</em>' : '') +
            (g.off ? '<em class="tag dim">已停用</em>' : '') +
            boundTag(g) +
            '<span>' + arr.length + ' 张</span>' +
            '</span>' +
            '<span class="p">' + XZ.esc(previewOf(g)) + '</span>' +
            '</button>';
        }).join('')
          : '<div class="empty">' + (st.scope === 'own'
            ? '还没有专属字卡。专属只给 ' + XZ.esc(contactName()) + ' 用，别的人抽不到。'
            : '这一类还没有分组。') + '</div>';

        /* 来源总闸放在页签上面：页签是索引牌，要跟下面的叠纸连成一体，
           中间不能隔一层。 */
        bodyEl.innerHTML =
          src +
          '<div class="lib-cats" id="libCats">' + cats + '</div>' +
          '<div class="lib-list' + (list.length ? ' stamped' : '') + '">' +
          (list.length
            ? '<span class="lib-stamp">' + XZ.esc(st.cat) + ' · ' + list.length + ' 组</span>'
            : '') +
          rows + '</div>' +
          '<button class="lib-new" type="button" id="libNew">＋ 新建分组</button>' +
          '<p class="hint lib-hint">导入在右上角 ⋯。七类都收；' +
          '表情包／图片／语音的字节存在本机，用 ⋯ 里的「导出字卡」会把字节一起写进包里，换机器也能带走。</p>';

        bodyEl.querySelectorAll('#libCats button').forEach(function (b) {
          b.addEventListener('click', function () { st.cat = b.dataset.c; paint(); });
        });
        bodyEl.querySelectorAll('[data-src]').forEach(function (b) {
          b.addEventListener('click', function () {
            XZ.setSrc(b.dataset.src, b.dataset.src === 'pub' ? !XZ.srcOf().pub : !XZ.srcOf().own);
            paint();
          });
        });
        bodyEl.querySelectorAll('.lib-row').forEach(function (b) {
          b.addEventListener('click', function () {
            listScroll = bodyEl.scrollTop;   /* 进组前记下，返回时还 */
            fromGroup = true;
            st.gid = b.dataset.g;
            paint();
          });
        });
        bodyEl.querySelector('#libNew').addEventListener('click', function () { openNew(); });

        /* 从组详情回来还位置；列表内重画（xz:data）保住此刻的高度。
           双补（keepCaret 同款）：rAF 设一次，120ms 后再钉一次——innerHTML
           重排后浏览器的 scroll anchoring 会在布局时把 scrollTop 拉走，只补
           一帧会被它覆盖（实测 600 被压到 324）。 */
        var to = fromGroup ? listScroll : bodyEl.scrollTop;
        fromGroup = false;
        if (to) {
          requestAnimationFrame(function () { bodyEl.scrollTop = to; });
          setTimeout(function () { bodyEl.scrollTop = to; }, 120);
        }
      }

      /* ---------- 组详情 ----------
         上半屏只留三行：回来的路、组名、一行元信息。
         原来那四行设置（停用／问句／归属／批量）全收进「设置」，
         否则首屏四个胶囊按钮，字反而要滚下去才看得见。

         七类的卡形态不同，渲染分四支：
           字（主字卡／拍一拍）· 颜文字 · emoji 网格 · 图（表情包／图片）· 语音条 */
      function isPic(cat) { return cat === '表情包' || cat === '图片'; }

      /* 组内可见卡：组内搜索与查重两道筛子叠在原数组上，data-i 始终是**原下标**
         （删/移动要按它回写整组，不能用筛后序号）。 */
      function visibleList(g) {
        var arr = g.cards || [], out = [];
        var q = lg.q ? (XZ.lang && XZ.lang.norm ? XZ.lang.norm(lg.q) : lg.q).toLowerCase() : '';
        arr.forEach(function (c, i) {
          if (q && searchableText(c).indexOf(q) < 0) return;
          if (lg.dupOnly && (lg.dupCount[dupKey(c)] || 0) < 2) return;
          out.push({ i: i, c: c });
        });
        return out;
      }
      function cardListHtml(g) {
        var cat = g.category, vis = visibleList(g), all = g.cards || [];
        if (!all.length) return '<div class="empty">这一组还是空的。</div>';
        if (!vis.length) return '<div class="empty">' +
          (lg.q ? '这一组里没有「' + XZ.esc(lg.q) + '」。' : '这一组里没有重复的句子。') + '</div>';
        function cls(i) { return (lg.select && lg.selected[i] ? ' sel' : '') + (lg.dupOnly && lg.dupExtra[i] ? ' dup' : ''); }
        /* 排序态才给把手：平时不占位，免得每张卡右上角多一枚装饰。 */
        function grip() {
          return lg.sort ? '<span class="lg-grip" data-lg-drag aria-hidden="true"></span>' : '';
        }
        if (isPic(cat)) {
          return vis.map(function (v) {
            return '<button class="lib-img' + cls(v.i) + '" type="button" data-i="' + v.i + '">' +
              grip() + '<img alt="" data-ref="' + XZ.esc(v.c) + '"></button>';
          }).join('');
        }
        if (cat === '语音') {
          return vis.map(function (v) {
            var dur = XZ.voiceDurOf(v.c);
            /* data-i 与 data-play 并存：播放委托读 play，拖拽/键盘排序读 i。
               只挂 play 的话拖语音会拿到 NaN 下标。 */
            return '<button class="lib-voice' + cls(v.i) + '" type="button" data-play="' + v.i + '" data-i="' + v.i + '">' +
              grip() + '<span class="wv">▶</span><span class="wvt">语音 ' + (v.i + 1) +
              (dur ? ' · ' + dur.toFixed(1) + 's' : '') + '</span></button>';
          }).join('');
        }
        return vis.map(function (v) {
          var n = lg.dupOnly ? '<em class="lib-dupn">' + (lg.dupCount[dupKey(v.c)] || 1) + ' 张一样</em>' : '';
          return '<button class="lib-card' + cls(v.i) + '" type="button" data-i="' + v.i + '">' +
            grip() + '<span class="tx">' + XZ.esc(v.c) + '</span>' + n + '</button>';
        }).join('');
      }
      /* stamp 与卡片同住 .lib-cards，局部重绘要连它一起重画 */
      function cardsStamp(g) {
        var cat = g.category;
        var stamped = !isPic(cat) && cat !== 'emoji' && (g.cards || []).length > 0 && !lg.q && !lg.dupOnly;
        return stamped ? '<span class="lib-stamp">' + XZ.esc(g.name) + ' · ' + (g.cards || []).length + '</span>' : '';
      }
      /* 只重画卡片区，不动 #lgFind 输入框（保住光标与 IME）。 */
      function renderCards(g) {
        if (!g) return;
        var box = bodyEl.querySelector('.lib-cards');
        if (!box) return;
        box.innerHTML = cardsStamp(g) + cardListHtml(g);
        fillMedia();
        updateLgBar(g);
      }

      /* 一张图／一条语音是多少字节，本机取回来才看得见 */
      function fillMedia() {
        bodyEl.querySelectorAll('img[data-ref]').forEach(function (img) {
          /* 懒加载（2026-11-19，与聊天页同一批口径）：属性在 src 之前挂才生效。 */
          img.loading = 'lazy';
          img.decoding = 'async';
          var ref = img.getAttribute('data-ref');
          if (!ref) return;
          if (/^data:/i.test(ref) || /^https?:/i.test(ref)) { img.src = ref; return; }
          if (ref.indexOf(XZ.IDB_PREFIX) === 0) {
            XZ.media.url(ref.slice(XZ.IDB_PREFIX.length)).then(function (u) {
              if (u) img.src = u; else markLibMissing(img);
            }).catch(function () { markLibMissing(img); });
          } else markLibMissing(img);
        });
        function markLibMissing(img) {
          var btn = img.parentNode;
          if (btn && btn.classList) btn.classList.add('is-missing');
        }
      }

      /* ---------- 组内三态：查重账 / 操作条 / 分发 ----------
         dupCount[key]＝这一句在原数组里出现几次；dupExtra[i]＝第 i 张是可并掉的重复
         （每组保留第一张）。只在进组和查重模式切换时算，卡增删由 calcDup 重跑。 */
      function calcDup(g) {
        var cnt = {}, extra = {}, arr = g.cards || [], first = {};
        arr.forEach(function (c) { var k = dupKey(c); cnt[k] = (cnt[k] || 0) + 1; });
        arr.forEach(function (c, i) {
          var k = dupKey(c);
          if (first[k]) extra[i] = true; else first[k] = true;
        });
        lg.dupCount = cnt;
        lg.dupExtra = extra;
        lg.dupN = Object.keys(extra).length;
        lg.dupGroups = Object.keys(cnt).filter(function (k) { return cnt[k] > 1; }).length;
      }
      function updateLgBar(g) {
        if (!g) return;
        var bar = bodyEl.querySelector('.lib-lgacts');
        if (!bar) return;
        var picked = Object.keys(lg.selected).filter(function (i) {
          return lg.selected[i] && (g.cards || [])[+i] !== undefined;
        }).length;
        var sel = bar.querySelector('[data-lg-act="selall"]');
        if (sel) sel.textContent = picked ? '全选（' + picked + '）' : '全选';
        var del = bar.querySelector('[data-lg-act="del"]');
        if (del) del.disabled = !picked;
        var mv = bar.querySelector('[data-lg-act="move"]');
        if (mv) mv.disabled = !picked;
      }
      function clearGroupFind() {
        var el = bodyEl.querySelector('#lgFind');
        if (el) el.value = '';
        lg.q = '';
        var clear = bodyEl.querySelector('#lgFindClear');
        if (clear) clear.hidden = true;
        invalidateCards();
        var g = XZ.groupById(st.gid);
        if (g) renderCards(g);
      }
      function clearGroupMulti() {
        lg.select = false;
        lg.selected = {};
        var g = XZ.groupById(st.gid);
        if (g) paint();
      }
      function onLgAction(act) {
        var g = XZ.groupById(st.gid);
        if (!g) return;
        if (act === 'multi') {
          lg.select = !lg.select;
          lg.selected = {};
          if (lg.select) { lg.dupOnly = false; lg.q = ''; }
          paint();   /* 整条操作条要换按钮组 */
          return;
        }
        if (act === 'dup') {
          lg.dupOnly = !lg.dupOnly;
          lg.q = '';
          if (lg.dupOnly) { lg.select = false; lg.selected = {}; calcDup(g); }
          paint();
          return;
        }
        if (act === 'sort') {
          lg.sort = !lg.sort;
          /* 三态互斥：有筛选时卡片顺序≠原数组下标，拖拽会搬错张，所以进排序先清干净。 */
          if (lg.sort) { lg.q = ''; lg.dupOnly = false; lg.select = false; lg.selected = {}; lg.drag = null; }
          paint();
          return;
        }
        if (act === 'selall') {
          var vis = visibleList(g);
          var allOn = vis.length && vis.every(function (v) { return lg.selected[v.i]; });
          lg.selected = {};
          if (!allOn) vis.forEach(function (v) { lg.selected[v.i] = true; });
          renderCards(g);
          return;
        }
        if (act === 'del' || act === 'move') {
          var idxs = Object.keys(lg.selected).filter(function (i) {
            return lg.selected[i] && (g.cards || [])[+i] !== undefined;
          }).map(Number).sort(function (a, b) { return a - b; });
          if (!idxs.length) return;
          var picked = idxs.map(function (i) { return g.cards[i]; });
          if (act === 'del') {
            XZ.confirm({
              title: '删掉这 ' + picked.length + ' 张',
              body: '从「' + XZ.esc(g.name) + '」里拿掉这 ' + picked.length + ' 张，收不回来。',
              okText: '删掉', danger: true
            }).then(function (yes) {
              if (!yes) return;
              XZ.setCardBatch([{ id: g.id, cards: g.cards.filter(function (_, i) { return idxs.indexOf(i) < 0; }) }]);
              lg.selected = {};
              st.gid = null;
              paint();
              XZ.toast('删掉了 ' + picked.length + ' 张');
            });
          } else {
            openMove(picked, function () {
              XZ.setCardBatch([{ id: g.id, cards: g.cards.filter(function (_, i) { return idxs.indexOf(i) < 0; }) }]);
              lg.selected = {};
              st.gid = null;
              paint();
            });
          }
          return;
        }
        if (act === 'mergdup') {
          if (!lg.dupN) return;
          XZ.confirm({
            title: '并掉 ' + lg.dupN + ' 张重复',
            body: '一样的句子只留第一张，多的 ' + lg.dupN + ' 张拿掉。',
            okText: '并掉', danger: true
          }).then(function (yes) {
            if (!yes) return;
            var n = lg.dupN;
            XZ.setCardBatch([{ id: g.id, cards: g.cards.filter(function (_, i) { return !lg.dupExtra[i]; }) }]);
            lg.dupOnly = false;
            calcDup(XZ.groupById(g.id) || g);
            paint();
            XZ.toast('并掉了 ' + n + ' 张');
          });
          return;
        }
      }
      /* ---------- 组内排序（2026-11-30）：拖拽把手 + Alt+↑/↓ ----------
         只重排当前组，落定时才 XZ.setCardBatch 原子写整组（与多选删/并重同一口）；
         拖的过程中只画提示，不每动一下都写库。排序态与搜索/查重/多选互斥（见 onLgAction）。 */
      function dragCardAt(i) {
        return bodyEl.querySelector('.lib-card[data-i="' + i + '"],.lib-img[data-i="' + i + '"],.lib-voice[data-i="' + i + '"]');
      }
      function clearDragMarks() {
        bodyEl.querySelectorAll('.lgdragging,.lgdropover').forEach(function (el) {
          el.classList.remove('lgdragging', 'lgdropover');
        });
      }
      function reorderCards(g, from, to) {
        var arr = (g.cards || []).slice();
        if (from < 0 || from >= arr.length) return false;
        to = Math.max(0, Math.min(arr.length - 1, to));
        if (from === to) return false;
        var item = arr.splice(from, 1)[0];
        arr.splice(to, 0, item);
        return XZ.setCardBatch([{ id: g.id, cards: arr }]);
      }
      function startDrag(i, e) {
        if (!XZ.groupById(st.gid)) return;
        lg.drag = { from: i, to: i, raf: 0 };
        var card = dragCardAt(i);
        if (card) card.classList.add('lgdragging');
        try { document.body.classList.add('lg-dragging'); } catch (err) {}
      }
      function onDragMove(e) {
        var d = lg.drag;
        if (!d) return;
        if (e.cancelable) e.preventDefault();
        /* 每帧最多命中一次：指针事件比帧密，别每发都做 elementFromPoint。 */
        if (d.raf) return;
        var x = e.clientX, y = e.clientY;
        d.raf = requestAnimationFrame(function () {
          if (!lg.drag) return;
          lg.drag.raf = 0;
          var el = document.elementFromPoint(x, y);
          var card = el && el.closest ? el.closest('.lib-card,.lib-img,.lib-voice') : null;
          if (!card || !bodyEl.contains(card)) return;
          var raw = card.dataset.i != null ? card.dataset.i : card.dataset.play;
          var idx = +raw;
          if (!isFinite(idx) || idx === lg.drag.to) return;
          lg.drag.to = idx;
          bodyEl.querySelectorAll('.lgdropover').forEach(function (x2) { x2.classList.remove('lgdropover'); });
          card.classList.add('lgdropover');
        });
      }
      function onDragUp() {
        var d = lg.drag;
        if (!d) return;
        lg.drag = null;
        if (d.raf) cancelAnimationFrame(d.raf);
        clearDragMarks();
        try { document.body.classList.remove('lg-dragging'); } catch (err) {}
        /* 拖完这一拍别让 click 再弹一次编辑/播放 */
        lg.dragAt = Date.now();
        var g = XZ.groupById(st.gid);
        if (!g || d.from === d.to) return;
        if (reorderCards(g, d.from, d.to)) {
          paint();   /* 整页重绘：按钮态与卡片顺序一起换 */
          XZ.toast('顺序已更新');
        }
      }
      function onDragCancel() {
        var d = lg.drag;
        if (!d) return;
        if (d.raf) cancelAnimationFrame(d.raf);
        lg.drag = null;
        clearDragMarks();
        try { document.body.classList.remove('lg-dragging'); } catch (err) {}
        lg.dragAt = Date.now();
      }
      function moveByKeyboard(i, dir) {
        var g = XZ.groupById(st.gid);
        if (!g) return;
        var to = i + dir;
        if (to < 0 || to >= (g.cards || []).length) return;
        if (!reorderCards(g, i, to)) return;
        paint();
        var el = dragCardAt(to);
        if (el) { try { el.focus({ preventScroll: true }); } catch (err) {} }
      }
      /* 多选后「移出」：选一个目标组，把挑中的卡搬过去（源组交给回调删）。
         目标组同句已有就不重复加——沿用 XZ.addCards 的组内去重口径。 */
      function openMove(picked, done) {
        var others = XZ.groups().filter(function (x) { return x.id !== st.gid; });
        /* 组多时给一把搜的筛子：一堵墙的名单逐行读小字太苦（言字卡「放入分组」同一课） */
        var many = others.length > 6;
        XZ.sheet('移到哪一组',
          (many
            ? '<div class="field"><span>搜组名</span><input class="input" type="search" id="mvFind" placeholder="比如：晚安" autocomplete="off"></div>'
            : '') +
          '<div id="mvList">' +
          (others.length
            ? others.map(function (x) {
              return '<div class="row"><span class="k">' + XZ.esc(x.name) +
                '<small>' + XZ.esc(x.category) + ' · ' + (x.cards || []).length + ' 张</small></span>' +
                '<button class="pbtn ghost" type="button" data-mv="' + XZ.esc(x.id) + '">移过去</button></div>';
            }).join('')
            : '<p class="hint">还没有别的组，先在列表里建一组。</p>') +
          '</div>',
          function (bd) {
            function renderList(q) {
              var box = bd.querySelector('#mvList');
              if (!box) return;
              var hits = others.filter(function (x) {
                return !q || String(x.name || '').toLowerCase().indexOf(q) >= 0;
              });
              box.innerHTML = hits.length
                ? hits.map(function (x) {
                  return '<div class="row"><span class="k">' + XZ.esc(x.name) +
                    '<small>' + XZ.esc(x.category) + ' · ' + (x.cards || []).length + ' 张</small></span>' +
                    '<button class="pbtn ghost" type="button" data-mv="' + XZ.esc(x.id) + '">移过去</button></div>';
                }).join('')
                : '<p class="hint">没有名字对得上的组。</p>';
              wire(box);
            }
            function wire(box) {
              box.querySelectorAll('[data-mv]').forEach(function (b) {
                b.addEventListener('click', function () {
                  var n = XZ.addCards(b.dataset.mv, picked);
                  XZ.closeSheet();
                  if (n) done();
                  XZ.toast(n ? '移过去 ' + n + ' 张' : '那一组里已经有这些了');
                });
              });
            }
            wire(bd);
            var find = bd.querySelector('#mvFind');
            if (find) find.addEventListener('input', function () {
              renderList(find.value.trim().toLowerCase());
            });
          });
      }

      function addZoneHtml(g) {
        var cat = g.category;
        if (isPic(cat)) {
          return '<div class="lib-add"><button class="pbtn ghost wide" type="button" id="lgPick">＋ 选图片（可多选）</button></div>';
        }
        if (cat === '语音') {
          return '<div class="lib-add"><button class="pbtn ghost wide" type="button" id="lgRec">● 录一段</button></div>';
        }
        return '<div class="lib-add">' +
          '<input class="input" id="lgAdd" placeholder="写一句…" maxlength="200">' +
          '<button class="pbtn" type="button" id="lgAddBtn">加进去</button>' +
          '<button class="pbtn ghost" type="button" id="lgBulk">批量</button></div>';
      }

      function paintGroup() {
        var g = XZ.groupById(st.gid);
        if (!g) { st.gid = null; paintList(); return; }

        /* 归属念**这本册子真绑的那一位/那个群**（2026-11-28 绑群配套）——
           别拿此刻开着的会话冒充（列表里混着各位的专属，标签跟着会话走会念错人）。
           没绑（或绑的人已删）＝当场明说，别装作还归谁（2026-12-01）。 */
        var who = scopeOf(g) === 'own'
          ? (ownerNameOf(g.contactId) ? '@' + ownerNameOf(g.contactId) : '未绑定（谁也抽不到）')
          : '所有人';
        var cat = g.category;
        calcDup(g);   /* 每次进组重算查重账，卡增删后不失效 */
        /* 组内搜索常驻、多选与查重的操作条只在对应态出现——三个按钮同一行，
           全是 data-lg-act 委托，局部重绘后不用重新绑。 */
        var barHtml =
          '<div class="lib-lgbar">' +
          '<div class="lib-lgfind">' +
          '<input class="input" type="search" id="lgFind" placeholder="只在这一组里找" aria-label="组内搜索" value="' + XZ.esc(lg.q) + '" autocomplete="off">' +
          '<button type="button" id="lgFindClear" aria-label="清空组内搜索"' + (lg.q ? '' : ' hidden') + '>' + XZ.icon.close + '</button>' +
          '</div>' +
          '<div class="lib-lgacts">' +
          '<button type="button" data-lg-act="multi"' + (lg.select ? ' class="on"' : '') + '>' + (lg.select ? '完成' : '多选') + '</button>' +
          (lg.select ? '<button type="button" data-lg-act="selall">全选</button>' +
            '<button type="button" data-lg-act="del" class="danger">删除</button>' +
            '<button type="button" data-lg-act="move">移出</button>' : '') +
          '<button type="button" data-lg-act="dup"' + (lg.dupOnly ? ' class="on"' : '') + '>' + (lg.dupOnly ? '退出' : '查重') + '</button>' +
          '<button type="button" data-lg-act="sort"' + (lg.sort ? ' class="on"' : '') + '>' + (lg.sort ? '完成' : '排序') + '</button>' +
          (lg.dupOnly && lg.dupN ? '<button type="button" data-lg-act="mergdup">并掉 ' + lg.dupN + ' 张</button>' : '') +
          '</div></div>';

        bodyEl.innerHTML =
          '<button class="lib-crumb" type="button" id="lgBack">‹ ' +
          (st.scope === 'own' ? '专属字卡' : '公用字卡') + '</button>' +
          '<input class="lib-name" id="lgName" value="' + XZ.esc(g.name) + '" maxlength="24" aria-label="组名">' +
          '<div class="lib-gmeta">' +
          '<span>' + XZ.esc(cat) + ' · ' + (g.cards || []).length + ' 张 · ' + XZ.esc(who) + '</span>' +
          (g.ask ? '<span>· 可问</span>' : '') +
          (g.off ? '<span>· 已停用</span>' : '') +
          '<span class="sp"></span>' +
          '<button class="set" type="button" id="lgSet">设置</button>' +
          '</div>' +
          barHtml +
          '<div class="lib-cards' + (lg.sort ? ' sorting' : '') + '" data-cat="' + XZ.esc(cat) + '">' +
          cardsStamp(g) + cardListHtml(g) + '</div>' +
          addZoneHtml(g);

        fillMedia();
        updateLgBar(g);
        bodyEl.querySelector('#lgBack').addEventListener('click', function () { st.gid = null; paint(); });
        var nameEl = bodyEl.querySelector('#lgName');
        nameEl.addEventListener('change', function () {
          XZ.setGroup(g.id, { name: nameEl.value });
          nameEl.value = XZ.groupById(g.id).name;
        });
        nameEl.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); nameEl.blur(); }
        });
        bodyEl.querySelector('#lgSet').addEventListener('click', function () { openGroupSet(g); });

        /* 卡片的点击统一走 bodyEl 那一条委托（见 mount 顶部）：以前这里又给每张卡
           直接绑一次，委托里多选 toggle 完，直接绑的 openCard 又跟着弹出来，点在
           选中态上会莫名打开「这一句」。局部重绘 renderCards 后也不必再补绑。 */
        if (st.focus != null) {
          var focusIdx = st.focus;
          st.focus = null;
          requestAnimationFrame(function () {
            var hit = bodyEl.querySelector('[data-i="' + focusIdx + '"], [data-play="' + focusIdx + '"]');
            if (!hit) return;
            hit.classList.add('lib-flash');
            try { hit.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
            catch (e) { try { hit.scrollIntoView({ block: 'center' }); } catch (e2) {} }
            setTimeout(function () { hit.classList.remove('lib-flash'); }, 2200);
          });
        }

        var pickBtn = bodyEl.querySelector('#lgPick');
        if (pickBtn) pickBtn.addEventListener('click', function () { pickPictures(g); });
        var recBtn = bodyEl.querySelector('#lgRec');
        if (recBtn) recBtn.addEventListener('click', function () { toggleRec(g, recBtn); });

        var addEl = bodyEl.querySelector('#lgAdd');
        if (addEl) {
          function addOne() {
            var t = addEl.value.trim();
            if (!t) return;
            var n = XZ.addCards(g.id, [t]);
            /* 每加一句 paint() 会把 bodyEl 整个重画（#lgAdd 是的新节点）——
               焦点跟着搬过去，才能一句接一句写；重画后输入框不会自己回到手上。
               重复句不清空：留住原句（并全选）让人就地改，别把打好的字吃掉了。 */
            var next = bodyEl.querySelector('#lgAdd') || addEl;
            if (!n) {
              XZ.toast('这一组里已经有这一句了');
              try { next.focus({ preventScroll: true }); next.select(); } catch (e) {}
              return;
            }
            next.value = '';
            try { next.focus({ preventScroll: true }); } catch (e) {}
          }
          bodyEl.querySelector('#lgAddBtn').addEventListener('click', addOne);
          addEl.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addOne(); }
          });
          /* 往单行框里贴一整段（两行以上）＝用户要的「一行一个字卡」：
             别让浏览器把换行压成空格，直接摊到批量面板里去，落几个字都看得见。 */
          addEl.addEventListener('paste', function (e) {
            var t = e.clipboardData && e.clipboardData.getData('text');
            if (!t) return;
            var lines = String(t).split(/\r?\n/).filter(function (x) { return x.trim(); });
            if (lines.length < 2) return;
            e.preventDefault();
            openBulk(g, t);
          });
        }
        var bulkBtn = bodyEl.querySelector('#lgBulk');
        if (bulkBtn) bulkBtn.addEventListener('click', function () { openBulk(g); });
      }

      /* ---------- 图与音：选进来、放出来、删掉 ---------- */
      /* 图片/表情包可一次挑多张（2026-12-01）：与周边上架同一把 pickImages，
         逐张读进来后一次落库；一张都不新（都在这组里）就说一句，别静默。 */
      function pickPictures(g) {
        var many = XZ.media.pickImages || XZ.media.pickImage;
        var isMany = !!XZ.media.pickImages;
        many.call(XZ.media, function (r) {
          var list = Array.isArray(r) ? r : [r];
          var jobs = list.map(function (x) {
            return x && x.inline ? XZ.io.putMedia(x.inline) : Promise.resolve(XZ.IDB_PREFIX + (x && x.key));
          });
          Promise.all(jobs).then(function (refs) {
            var n = XZ.addCards(g.id, refs);
            if (!n) XZ.toast(isMany && list.length > 1 ? '这几张都在这组里了' : '这张已经在这一组里了');
            else if (isMany && list.length > 1) XZ.toast('加了 ' + n + ' 张');
          }).catch(function () {
            XZ.toast('这几张没存下来，换一张试试');
          });
        }, function () {
          XZ.toast('这张图读不出来，换一张试试');
        });
      }

      var recOn = false;
      function toggleRec(g, btn) {
        if (!XZ.media.canRecord()) {
          XZ.toast('这一台录不了音（要 https 或 localhost）');
          return;
        }
        if (!recOn) {
          var started = XZ.media.startRecord(function (sec) {
            btn.textContent = '■ 停（' + sec.toFixed(1) + 's）';
          }, function (blob, dur) {
            recOn = false;
            XZ.media.put(XZ.media.keyOf('voice'), blob).then(function (key) {
              XZ.addCards(g.id, [XZ.IDB_PREFIX + key]);
              /* 真时长落账（2026-11-30）：这条语音进库时就记下秒数，
                 TA 抽到它回话时直接用，列表也能显示，不再现掷假秒数。 */
              XZ.setVoiceDur(key, dur);
            }).catch(function () {
              XZ.toast('这一台存不下语音');
            });
          }, function () {
            recOn = false;
            btn.textContent = '● 录一段';
          });
          recOn = !!started;
        } else {
          XZ.media.stopRecord();
        }
      }

      function mediaRef(g, idx) {
        var ref = (g.cards || [])[idx] || '';
        if (ref.indexOf(XZ.IDB_PREFIX) === 0) return XZ.media.url(ref.slice(XZ.IDB_PREFIX.length));
        return Promise.resolve(/^(data:|https?:)/i.test(ref) ? ref : '');
      }

      function playVoice(g, idx, btn) {
        mediaRef(g, idx).then(function (u) {
          if (!u) return;
          var a = new Audio(u);
          /* 老语音/导入的语音没记时长：元数据一到就回填一次，往后 TA 抽到它
             也用真秒数，不再拿现掷的假秒数糊弄。 */
          var ref = (g.cards || [])[idx];
          a.addEventListener('loadedmetadata', function () {
            if (isFinite(a.duration) && a.duration > 0) XZ.setVoiceDur(ref, a.duration);
          });
          /* 静音模式：语音照放（按钮动效、时长照旧），只是没声；中途切回有声也跟得上。 */
          var un = XZ.sound.guardAudio ? XZ.sound.guardAudio(a) : null;
          a.play().catch(function () { if (un) un(); });
          if (btn) {
            var off = function () { btn.classList.remove('on'); if (un) un(); };
            btn.classList.add('on');
            a.addEventListener('ended', off);
            /* 按钮亮多久按真时长算（+0.4s 收尾），没记过时仍回落到 8s 兜底。 */
            var dur = XZ.voiceDurOf(ref);
            setTimeout(off, dur ? Math.round((dur + 0.4) * 1000) : 8000);
          }
        });
      }

      function openMedia(g, idx) {
        var isVoice = g.category === '语音';
        XZ.sheet(isVoice ? '这一条语音' : '这一张图',
          (isVoice
            ? '<button class="pbtn wide" type="button" id="mvPlay">听一遍</button>'
            : '<div class="lib-preview"><img id="mvImg" alt=""></div>') +
          '<div class="row"><span class="k">从这一组里删掉<small>字节也一起清掉，收不回来</small></span>' +
          '<button class="pbtn ghost" type="button" id="mvDel">删除</button></div>',
          function (bd) {
            if (isVoice) {
              bd.querySelector('#mvPlay').addEventListener('click', function () { playVoice(g, idx); });
            } else {
              mediaRef(g, idx).then(function (u) { if (u) bd.querySelector('#mvImg').src = u; });
            }
            bd.querySelector('#mvDel').addEventListener('click', function () {
              XZ.confirm({
                title: '删掉这一张',
                body: '从这一组里拿掉，本机存的字节也一起清掉。',
                okText: '删掉', danger: true
              }).then(function (yes) {
                if (!yes) return;
                XZ.delCard(g.id, idx);
                XZ.closeSheet();
              });
            });
          });
      }

      /* ---------- 一组的设置：四个开关全在这儿 ---------- */
      function openGroupSet(g) {
        var own = scopeOf(g) === 'own';
        var askRow = g.category === '主字卡'
          ? '<div class="row"><span class="k">当问句用<small>出题时能从这一组取一句当题目</small></span>' +
            '<button class="pbtn ghost" type="button" id="gsAsk">' + (g.ask ? '开着' : '关着') + '</button></div>'
          : '';
        /* 群也能绑专属（2026-11-28，#216 配套）：绑给群的这本＝这个群的私房话，
           群里谁开口都抽得到（groupUsableFor 的群支按落点会话判）；绑给成员的
           照旧只给那一位（#577 收窄不动）。写侧沿用 XZ.contactId()——群聊里
           它就是群 id，core 的读侧认 kind==='group' 的 contactId。 */
        var isGrpChat = XZ.isGroup && XZ.isGroup();
        var scopeRow = '<div class="row"><span class="k">' + (own ? '改成公用' : (isGrpChat ? '只给这个群用' : '只给这一位用')) +
          '<small>' + (own ? '公用：每位联系人都用得到'
            : (isGrpChat ? '专属：只给「' + XZ.esc(contactName()) + '」这个群——群里谁开口都抽得到'
                         : '专属：只有 ' + XZ.esc(contactName()) + ' 用得到')) + '</small></span>' +
          '<button class="pbtn ghost" type="button" id="gsScope">' + (own ? '转公用' : '改专属') + '</button></div>';
        /* 绑给谁（2026-12-01）：专属组要能看、能换主人。没绑的当场说明后果。 */
        var bindRow = own
          ? '<div class="row"><span class="k">绑给谁<small>' +
            (ownerNameOf(g.contactId)
              ? '这组专属现在归 ' + XZ.esc(ownerNameOf(g.contactId)) + ' 用'
              : '还没绑：现在哪位 TA 都取不到这组') + '</small></span>' +
            '<button class="pbtn ghost" type="button" id="gsBind">' + (g.contactId ? '换人' : '去绑定') + '</button></div>'
          : '';
        /* 主题册与私密册（2026-11-30）：以前只能靠导入带标记的包才有，
           现在页面里也能设。选「秘密」时 core.setGroup 会强制 private；
           关掉私密册时若还是秘密主题会退回普通，别留「秘密却公开抽」的怪档。 */
        var themeOpts = [['', '普通'], ['unsaid', '没说出口'], ['wished', '想收到'], ['secret', '秘密']];
        var themeRow = '<div class="row"><span class="k">主题册<small>给这一组做个记号，导出时会带着走</small></span>' +
          '<select class="input lib-set-sel" id="gsTheme">' +
          themeOpts.map(function (o) {
            return '<option value="' + o[0] + '"' + ((g.theme || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
          }).join('') + '</select></div>' +
          '<div class="row"><span class="k">私密册<small>只按组抽，不进 TA 的通用池</small></span>' +
          '<button class="pbtn ghost" type="button" id="gsPrivate">' + (g.private ? '开着' : '关着') + '</button></div>';
        XZ.sheet('这一组的设置',
          askRow +
          '<div class="row"><span class="k">这组给 TA 用<small>停用后这一组不再被抽到，句子还在</small></span>' +
          '<button class="pbtn ghost" type="button" id="gsOff">' + (g.off ? '已停用' : '开着') + '</button></div>' +
          (own ? bindRow : '') + scopeRow + themeRow +
          '<div class="row"><span class="k">批量粘贴<small>一行一句，一次加一批</small></span>' +
          '<button class="pbtn ghost" type="button" id="gsBulk">贴一段</button></div>' +
          '<div class="row"><span class="k">删掉这一组<small>连同里面的句子一起没了</small></span>' +
          '<button class="pbtn ghost" type="button" id="gsDel">删除</button></div>',
          function (bd) {
            var askBtn = bd.querySelector('#gsAsk');
            if (askBtn) askBtn.addEventListener('click', function () {
              XZ.setGroup(g.id, { ask: !XZ.groupById(g.id).ask });
            });
            bd.querySelector('#gsOff').addEventListener('click', function () {
              XZ.setGroup(g.id, { off: !XZ.groupById(g.id).off });
            });
            bd.querySelector('#gsTheme').addEventListener('change', function () {
              XZ.setGroup(g.id, { theme: this.value });
              /* 选「秘密」会把 private 一起点上（core 里强制），按钮文案跟上 */
              var pv = bd.querySelector('#gsPrivate');
              if (pv) pv.textContent = XZ.groupById(g.id).private ? '开着' : '关着';
            });
            bd.querySelector('#gsPrivate').addEventListener('click', function () {
              var now = !XZ.groupById(g.id).private;
              XZ.setGroup(g.id, { private: now });
              this.textContent = now ? '开着' : '关着';
              /* 关掉私密册时若主题还是「秘密」，core 会退回普通，下拉跟着回 */
              var th = bd.querySelector('#gsTheme');
              if (th) th.value = XZ.groupById(g.id).theme || '';
            });
            var scopeBtn = bd.querySelector('#gsScope');
            if (scopeBtn) scopeBtn.addEventListener('click', function () {
              var cur = XZ.groupById(g.id);
              if (scopeOf(cur) === 'own') {
                XZ.setGroup(g.id, { scope: 'public' });
                XZ.closeSheet();
              } else {
                /* 改专属不再悄悄绑给「此刻开着的会话」：先挑人，挑完才落账。
                   「未绑定」那行不给——专程来改专属的没有解绑可言。 */
                XZ.closeSheet();
                openBindPicker('', { noFree: true, title: '这组专属给谁' }, function (id) {
                  if (!id) return;
                  XZ.setGroup(g.id, { scope: 'own', contactId: id });
                  XZ.toast('已绑给 ' + (ownerNameOf(id) || '未命名'));
                });
              }
            });
            var bindBtn = bd.querySelector('#gsBind');
            if (bindBtn) bindBtn.addEventListener('click', function () {
              openBindPicker(g.contactId, { group: g, batch: true }, function (id, also, rest) {
                var n = 0;
                if (id && also) {
                  rest.forEach(function (x) { XZ.setGroup(x.id, { contactId: id }); n++; });
                }
                XZ.setGroup(g.id, { contactId: id });
                var nm = ownerNameOf(id);
                XZ.toast(id
                  ? '已绑定：' + nm + (n ? '（连同另外 ' + n + ' 组一起给了 TA）' : '')
                  : '已解绑 · TA 用不到这组字卡');
                /* 挑人弹层会把本面板关掉（XZ.sheet 单层）——带着新归属重开，
                   「绑给谁」那一行当场念对，不用退出去再进来。 */
                var fresh = XZ.groupById(g.id);
                if (fresh) openGroupSet(fresh);
              });
            });
            bd.querySelector('#gsBulk').addEventListener('click', function () {
              XZ.closeSheet();
              openBulk(g);
            });
            bd.querySelector('#gsDel').addEventListener('click', function () {
              XZ.confirm({
                title: '删掉这一组',
                body: '「' + XZ.groupById(g.id).name + '」这一组，里面的句子一起没了。',
                okText: '删掉', danger: true
              }).then(function (yes) {
                if (!yes) return;
                XZ.delGroup(g.id);
                XZ.closeSheet();
                st.gid = null;
                paint();
              });
            });
          });
      }

      /* ---------- 点一句：改它、复制它、搬去别组，或者删它 ---------- */
      function openCard(g, idx) {
        var old = (g.cards || [])[idx] || '';
        XZ.sheet('这一句',
          '<label class="field"><span>改这一句</span>' +
          '<textarea class="input lib-paste one" id="edText" maxlength="200">' + XZ.esc(old) + '</textarea></label>' +
          '<button class="pbtn wide" type="button" id="edOk">存下</button>' +
          '<div class="row"><span class="k">复制这一句<small>抄到剪贴板，别处可以直接贴</small></span>' +
          '<button class="pbtn ghost" type="button" id="edCopy">复制</button></div>' +
          '<div class="row"><span class="k">移到别组<small>这一句搬过去，这边就没了</small></span>' +
          '<button class="pbtn ghost" type="button" id="edMove">移出</button></div>' +
          '<div class="row"><span class="k">删掉这一句<small>收不回来</small></span>' +
          '<button class="pbtn ghost" type="button" id="edDel">删除</button></div>',
          function (bd) {
            var t = bd.querySelector('#edText');
            function save() {
              XZ.setCard(g.id, idx, t.value);
              XZ.closeSheet();
            }
            bd.querySelector('#edOk').addEventListener('click', save);
            /* 键盘：Ctrl/⌘ + Enter 存下（Enter 留给多行句子自己换行） */
            t.addEventListener('keydown', function (e) {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
            });
            bd.querySelector('#edCopy').addEventListener('click', function () {
              copyPlain(old, function () {
                XZ.closeSheet();
                XZ.toast('已复制');
              }, function () {
                XZ.toast('这一台复制不了');
              });
            });
            /* 单句「移出」复用多选那条路（openMove 会列出别的组、并做组内去重）；
               搬成功才把源组这张删掉——目标组已有同一句时不丢原句。 */
            bd.querySelector('#edMove').addEventListener('click', function () {
              XZ.closeSheet();
              openMove([old], function () { XZ.delCard(g.id, idx); });
            });
            bd.querySelector('#edDel').addEventListener('click', function () {
              XZ.confirm({
                title: '删掉这一句',
                body: '这一句会从这一组里没了，收不回来。',
                okText: '删掉', danger: true
              }).then(function (yes) {
                if (!yes) return;
                XZ.delCard(g.id, idx);
                XZ.closeSheet();
              });
            });
            t.focus();
          });
      }

      function paint() {
        paintTabs();
        /* 进了组就把书名行收起来：不然「公用字卡／公用字卡／主字卡」三层标题叠在一起。 */
        headEl.hidden = !!st.gid;
        if (st.gid !== lastGid) {
          lastGid = st.gid;
          lg.q = '';
          lg.select = false;
          lg.selected = {};
          lg.dupOnly = false;
        }
        if (st.gid) paintGroup();
        else paintList();
        /* 组详情：让「写一句」无论内容多短都落在视口底（见 v240 的 flex 口径）。
           列表页不加这个类，照旧是普通文档流。 */
        bodyEl.classList.toggle('lib-body--group', !!st.gid);
      }

      /* ---------- 新建分组 ---------- */
      /* init（2026-12-01）：「给谁」的挑人弹层会把本面板关掉（XZ.sheet 单层），
         挑完带状态重开——打了一半的组名、选好的类目不能丢。 */
      function openNew(init) {
        init = init || {};
        var scope = init.scope || st.scope;
        var cat = init.category || st.cat;
        var owner = init.owner !== undefined ? init.owner : XZ.contactId();
        var name0 = init.name || '';
        XZ.sheet('新建分组',
          '<label class="field"><span>组名</span><input class="input" id="ngName" placeholder="比如：晚安" maxlength="24"></label>' +
          '<div class="field"><span>这一类</span><div class="lib-catpick" id="ngCat">' +
          XZ.LIVE_CATS.map(function (c) {
            return '<button type="button" data-v="' + c + '"' + (c === cat ? ' class="on"' : '') + '>' + c + '</button>';
          }).join('') + '</div></div>' +
          '<div class="field"><span>归谁</span><div class="seg" id="ngScope">' +
          '<button type="button" data-v="public"' + (scope === 'public' ? ' class="on"' : '') + '>公用</button>' +
          '<button type="button" data-v="own"' + (scope === 'own' ? ' class="on"' : '') + '>专属</button>' +
          '</div></div>' +
          '<div class="field" id="ngOwnRow"><span>给谁</span>' +
          '<div class="row"><span class="k" id="ngWhoName"></span>' +
          '<button class="pbtn ghost" type="button" id="ngWho">换一位</button></div></div>' +
          '<button class="pbtn wide" type="button" id="ngOk">建 好</button>',
          function (bd) {
            var name = bd.querySelector('#ngName');
            name.value = name0;
            var ownRow = bd.querySelector('#ngOwnRow');
            var whoName = bd.querySelector('#ngWhoName');
            function paintWho() {
              if (!whoName) return;
              var nm = ownerNameOf(owner);
              whoName.textContent = nm ? '这组专属只给 ' + nm + ' 用' : '还没挑人（建好后 TA 取不到）';
            }
            function paintOwnRow() { if (ownRow) ownRow.hidden = scope !== 'own'; }
            paintWho();
            paintOwnRow();
            bd.querySelectorAll('#ngCat button').forEach(function (b) {
              b.addEventListener('click', function () {
                bd.querySelectorAll('#ngCat button').forEach(function (x) { x.classList.remove('on'); });
                b.classList.add('on');
                cat = b.dataset.v;
              });
            });
            bd.querySelectorAll('#ngScope button').forEach(function (b) {
              b.addEventListener('click', function () {
                bd.querySelectorAll('#ngScope button').forEach(function (x) { x.classList.remove('on'); });
                b.classList.add('on');
                scope = b.dataset.v;
                paintOwnRow();
              });
            });
            bd.querySelector('#ngWho').addEventListener('click', function () {
              /* 本面板会被挑人弹层关掉（XZ.sheet 单层）：先把打了一半的组名
                 和这一刻的状态收好，挑完带回来重开。 */
              var keep = { name: name.value, category: cat, scope: scope, owner: owner };
              openBindPicker(owner, { noFree: true, title: '这组给谁' }, function (id) {
                if (!id) { openNew(keep); return; }
                keep.owner = id;
                openNew(keep);
              });
            });
            bd.querySelector('#ngOk').addEventListener('click', function () {
              var g = XZ.newGroup({
                name: name.value, category: cat, scope: scope,
                contactId: scope === 'own' ? owner : undefined
              });
              XZ.closeSheet();
              st.scope = scope;
              st.cat = cat;
              st.gid = g.id;
              paint();
              if (scope === 'own' && !ownerNameOf(owner)) {
                XZ.toast('还没绑人：到组里「设置 → 绑给谁」挑一位，TA 才取得到');
              }
            });
            name.focus();
          });
      }

      /* ---------- 批量写进去 ----------
         一行一句（XZ.addCards 本来就按行拆）。seed 是「从添加框直接贴进来」那一整段；
         面板里实时报「能加几句／几句已经有了」，别再让人贴完心里没底。 */
      function openBulk(g, seed) {
        XZ.sheet('批量写进去',
          '<label class="field"><span>一行一句</span>' +
          '<textarea class="input lib-paste" id="bkText" placeholder="今天也在想你。&#10;外面下雨了。">' + (seed ? XZ.esc(seed) : '') + '</textarea></label>' +
          '<p class="hint" id="bkCount"></p>' +
          '<button class="pbtn wide" type="button" id="bkOk">加进去</button>',
          function (bd) {
            var ta = bd.querySelector('#bkText');
            var cnt = bd.querySelector('#bkCount');
            function read() {
              var cur = XZ.groupById(g.id) || g;
              var have = (cur.cards || []);
              var seen = {};
              var total = 0, dup = 0;
              String(ta.value || '').split(/\r?\n/).forEach(function (l) {
                var s = l.trim();
                if (!s) return;
                total++;
                if (have.indexOf(s) >= 0 || seen[s]) { dup++; return; }
                seen[s] = 1;
              });
              return { total: total, dup: dup, fresh: total - dup };
            }
            function paint() {
              var r = read();
              if (!r.total) { cnt.textContent = '一行写一句，一次加一批。'; return; }
              cnt.textContent = r.fresh
                ? (r.dup ? '能加 ' + r.fresh + ' 句；' + r.dup + ' 句这一组里已经有了' : '能加 ' + r.fresh + ' 句')
                : '这 ' + r.dup + ' 句都在这组里了';
            }
            ta.addEventListener('input', paint);
            paint();
            /* 键盘：Ctrl/⌘ + Enter 直接收（一整段贴完不用去够按钮） */
            function go() {
              var n = XZ.addCards(g.id, ta.value);
              XZ.closeSheet();
              XZ.toast(n ? '加了 ' + n + ' 句' : '没有新的句子');
            }
            ta.addEventListener('keydown', function (e) {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); go(); }
            });
            bd.querySelector('#bkOk').addEventListener('click', go);
            try { ta.focus(); } catch (e) {}
          });
      }

      /* ---------- 导入 ---------- */
      function openImport() {
        XZ.sheet('导入字卡',
          '<label class="field"><span>从本机选一份（.json / .txt）</span>' +
          '<div class="filepick"><input type="file" id="imFile" accept=".json,.txt,application/json,text/plain">' +
          '<span class="fp-btn">选择文件</span>' +
          '<span class="fp-name">未选择文件</span></div></label>' +
          '<label class="field"><span>或把整份内容贴进来</span>' +
          '<textarea class="input lib-paste" id="imText" placeholder="言字卡导出的字卡包、mochi 的字卡库、TXT…"></textarea></label>' +
          '<button class="pbtn wide" type="button" id="imGo">读进来</button>' +
          '<div class="lib-sum" id="imSum"></div>' +
          '<div class="lib-acts" id="imAct"></div>',
          function (bd) {
            var ta = bd.querySelector('#imText');
            var sum = bd.querySelector('#imSum');
            var act = bd.querySelector('#imAct');
            /* 文件内容单独留在变量里。塞进 textarea.value 的话，
               十几 MB 的 JSON 就能把标签页钉死——那才是「导完直接卡死」的头号原因。 */
            var fileText = '';
            ta.addEventListener('input', function () { fileText = ''; });

            bd.querySelector('#imFile').addEventListener('change', function () {
              var f = this.files && this.files[0];
              if (!f) return;
              var fr = new FileReader();
              XZ.busy(bd, true);
              fr.onload = function () {
                XZ.busy(bd, false);
                fileText = String(fr.result || '');
                ta.hidden = false;
                ta.value = '';
                ta.placeholder = '已读入 ' + f.name + '（' + (fileText.length / 1048576).toFixed(1) + ' MB），点「读进来」';
                analyze();
              };
              fr.onerror = function () {
                XZ.busy(bd, false);
                fileText = '';
                sum.textContent = '这个文件读不出来，换一份试试。';
              };
              fr.readAsText(f);
            });
            bd.querySelector('#imGo').addEventListener('click', function () {
              var btn = this;
              XZ.busy(btn, true);
              /* 解析大包要跑一下，别让按钮看着像没点上 */
              setTimeout(function () { XZ.busy(btn, false); analyze(); }, 16);
            });

            function analyze() {
              var text = (fileText || ta.value).trim();
              sum.innerHTML = '';
              act.innerHTML = '';
              if (!text) { sum.textContent = '先选一份文件，或把内容贴进来。'; return; }
              var res = XZ.io.read(text);

              if (res.kind === 'empty') { sum.textContent = '这份是空的。'; return; }
              if (res.kind === 'bad-json') {
                sum.textContent = '这份 JSON 没解析出来——多半是文件被截断，或者贴进来时少了半个括号。' +
                  '用「从本机选一份」直接读文件，别复制粘贴。';
                return;
              }
              if (res.kind === 'unknown') {
                var ks = (res.detectKeys || []).join('、');
                sum.textContent = '认不出这是什么格式。' +
                  (ks ? '这份文件的顶层字段是：' + ks + '。' : '') +
                  '认的是：序字卡自家、言字卡、mochi 全量、mochi 裸库、TXT（【组名】一行开一组）。';
                return;
              }

              var nPub = res.groups.public.length, nOwn = res.groups.own.length;
              var html = '认出是 <b>' + res.label + '</b>。';
              if (nPub) html += '<br>公用 ' + nPub + ' 组 · ' + countCards(res.groups.public) + ' 张';
              if (nOwn) html += '<br>专属 ' + nOwn + ' 组 · ' + countCards(res.groups.own) + ' 张';
              /* 「我的」册（2026-11-20）：自家包才带这一格 */
              if (res.mine && res.mine.length) {
                var nMine = 0;
                res.mine.forEach(function (g) { nMine += (g.list || []).length; });
                html += '<br>「我的」' + res.mine.length + ' 组 · ' + nMine + ' 张（导进来时一起带上）';
              }
              if (res.needScope) {
                /* 裸库没写落哪一边：先按公用数一遍，报数用；写库时再按选的来 */
                var probe = XZ.io.fromLib(res.lib, 'public');
                res.probe = probe;
                html += '<br>这份没写落哪一本，共 ' + probe.groups.length + ' 组 · ' + countCards(probe.groups) + ' 张，下面选一本放进去。';
              }

              /* 按七类报一遍，再报带字节的量——大包要让人有心理准备。
                 统计要把 probe 也算上，否则裸库这里永远是空的。 */
              var stat = res.groups.public.concat(res.groups.own);
              if (res.probe) stat = stat.concat(res.probe.groups);
              /* 「我的」册的字节也算进心理准备那一行 */
              if (res.mine && res.mine.length) {
                stat = stat.concat(res.mine.map(function (g) {
                  return { category: g.cat, cards: g.list || [] };
                }));
              }
              var byCat = {}, bytes = 0, nByte = 0, biggest = 0;
              stat.forEach(function (g) {
                (g.cards || []).forEach(function (c) {
                  byCat[g.category] = (byCat[g.category] || 0) + 1;
                  if (typeof c === 'string' && /^data:/i.test(c)) {
                    bytes += c.length;
                    nByte++;
                    if (c.length > biggest) biggest = c.length;
                  }
                });
              });
              var catBits = XZ.LIVE_CATS.filter(function (c) { return byCat[c]; })
                .map(function (c) { return c + ' ' + byCat[c]; });
              if (catBits.length) html += '<br>' + catBits.join(' · ');
              if (nByte) {
                html += '<br>其中 ' + nByte + ' 张带字节，约 ' + (bytes / 1048576).toFixed(1) + ' MB，' +
                  '导入时要一张张存进本机，慢一点是正常的。';
                if (biggest > 6 * 1024 * 1024) html += '<br>⚠ 有单张超过 6 MB，那一张会跳过（太大，浏览器扛不住）。';
              }
              var skip = XZ.io.skipText(res.skipped);
              if (skip) html += '<br>另有 ' + skip;
              sum.innerHTML = html;

              /* 大包别把一坨 base64 留在输入框里：已经读进内存了，框里收起来 */
              if (text.length > 200000) {
                ta.value = '';
                ta.placeholder = '内容已读入（' + (text.length / 1048576).toFixed(1) + ' MB），改这份内容请重新选文件';
                ta.hidden = true;
              }

              if (res.needScope) {
                act.innerHTML =
                  '<button class="pbtn" type="button" data-sc="public">导到公用</button>' +
                  '<button class="pbtn ghost" type="button" data-sc="own">导到专属</button>';
              } else {
                act.innerHTML = '<button class="pbtn" type="button" data-sc="all">导进来</button>';
              }
              act.querySelectorAll('[data-sc]').forEach(function (b) {
                b.addEventListener('click', function () {
                  doImport(res, b.dataset.sc, b);
                });
              });
            }

            function doImport(res, mode, btn) {
              var list = [], cid = XZ.contactId();
              if (res.needScope) {
                var got = XZ.io.fromLib(res.lib, mode === 'own' ? 'own' : 'public');
                res.skipped = got.skipped;
                list = got.groups.map(function (g) {
                  return { name: g.name, category: g.category, scope: mode, contactId: cid, cards: g.cards, ask: false };
                });
              } else if (mode === 'public' || mode === 'own') {
                list = res.groups[mode === 'own' ? 'own' : 'public'].map(function (g) {
                  return { name: g.name, category: g.category, scope: mode, contactId: cid, cards: g.cards, ask: g.ask };
                });
              } else {
                list = res.groups.public.concat(res.groups.own).map(function (g) {
                  return {
                    name: g.name, category: g.category,
                    scope: g.scope === 'own' ? 'own' : 'public',
                    contactId: g.scope === 'own' ? (g.contactId || cid) : '',
                    cards: g.cards, ask: g.ask
                  };
                });
              }

              /* 带字节的卡要一张张落库：先把进度支起来，否则大包会像卡死 */
              var nByte = 0;
              list.forEach(function (g) {
                (g.cards || []).forEach(function (c) {
                  if (typeof c === 'string' && /^data:/i.test(c)) nByte++;
                });
              });
              act.innerHTML = '';
              if (btn) { btn.disabled = true; btn.textContent = nByte ? '存图 0/' + nByte : '正在写…'; }
              sum.innerHTML = nByte
                ? '正在把 ' + nByte + ' 张图音存进本机，一张张来，别关页面。'
                : '正在写…';

              /* 让上面这两行先画出来，再开始同步遍历（几千张卡时那一步也会卡一下） */
              setTimeout(function () {
                var r = XZ.io.merge(list, {
                  contactId: cid,
                  preserveOwners: res.kind === 'xuzika',
                  onProgress: function (d, t) {
                    if (btn) btn.textContent = '存图 ' + d + '/' + t;
                    if (sum) sum.innerHTML = '正在存第 ' + d + ' / ' + t + ' 张…别关页面。';
                  }
                });
                /* 「我的」册跟在字卡库后面落（2026-11-20）：只在「导进来」整包模式下带 */
                if (res.mine && res.mine.length && mode === 'all') {
                  r = Promise.resolve(r).then(function (out0) {
                    return XZ.io.mergeMine(res.mine, {
                      onProgress: function (d, t) {
                        if (btn) btn.textContent = '存图 ' + d + '/' + t;
                        if (sum) sum.innerHTML = '正在存「我的」第 ' + d + ' / ' + t + ' 张…别关页面。';
                      }
                    }).then(function (mout) {
                      return {
                        added: out0.added + mout.added,
                        made: out0.made,
                        dropped: out0.dropped + mout.dropped,
                        mineAdded: mout.added
                      };
                    });
                  });
                }
                Promise.resolve(r).then(function (out) {
                  XZ.closeSheet();
                  st.scope = mode === 'own' ? 'own' : (mode === 'public' ? 'public' : st.scope);
                  st.gid = null;
                  paint();
                  var skip = XZ.io.skipText(res.skipped);
                  var bits = [];
                  if (out.added) bits.push('加了 ' + out.added + ' 张');
                  if (out.mineAdded) bits.push('「我的」添了 ' + out.mineAdded + ' 张');
                  if (out.made) bits.push('新开 ' + out.made + ' 组');
                  if (out.dropped) bits.push(out.dropped + ' 张太大没存下');
                  if (skip) bits.push(skip);
                  XZ.toast(bits.length ? bits.join('，') : '没有新的卡');
                }).catch(function (e) {
                  XZ.closeSheet();
                  XZ.toast('导入中断：' + ((e && e.message) || '未知错误'));
                });
              }, 30);
            }
          });
      }

      function countCards(list) {
        var n = 0;
        (list || []).forEach(function (g) { n += (g.cards || []).length; });
        return n;
      }

      /* ---------- 导出 ---------- */
      function openExport() {
        var n = XZ.groups().length, c = XZ.cardCount(), all = scopeTotal(st.scope);
        XZ.sheet('导出字卡',
          '<p class="hint">库里现在 ' + n + ' 组，这一本 ' + all + ' 张（TA 说话用得到 ' + c + ' 张）。' +
          '七类全带；表情包／图片／语音会把字节一起写进包里，文件会大一些。</p>' +

          '<div class="lib-ghd">备份 · 换机器用这个</div>' +
          '<div class="row"><span class="k">序字卡<small>自家格式：外层带 app 标记，导回来一句不丢</small></span>' +
          '<button class="pbtn ghost" type="button" data-x="xuzika">导出</button></div>' +

          '<div class="lib-ghd">给 mochi 用 · 它是按类型分桶的</div>' +
          '<div class="row"><span class="k">全量<small>公用＋专属一起，连每位归属一块儿带走</small></span>' +
          '<button class="pbtn ghost" type="button" data-x="mochi-full">导出</button></div>' +
          '<div class="row"><span class="k">单库 · 公用<small>只有公用那一本</small></span>' +
          '<button class="pbtn ghost" type="button" data-x="mochi-pub">导出</button></div>' +
          '<div class="row"><span class="k">单库 · 专属<small>只有专属那一本</small></span>' +
          '<button class="pbtn ghost" type="button" data-x="mochi-own">导出</button></div>' +

          '<div class="lib-ghd">给言字卡用 · 按组，跟本站是同一套</div>' +
          '<div class="row"><span class="k">言字卡<small>内容跟「序字卡」一模一样，只去掉外层那个 app 标记</small></span>' +
          '<button class="pbtn ghost" type="button" data-x="ordinal">导出</button></div>' +

          '<div class="lib-ghd">只要字</div>' +
          '<div class="row"><span class="k">TXT<small>【组名】一行开一组；图与音写不进去</small></span>' +
          '<button class="pbtn ghost" type="button" data-x="txt">导出</button></div>',
          function (bd) {
            bd.querySelectorAll('[data-x]').forEach(function (b) {
              b.addEventListener('click', function () {
                var kind = b.dataset.x;
                XZ.busy(b, true);
                Promise.resolve(XZ.io.emit(kind, st.scope)).then(function (text) {
                  XZ.busy(b, false);
                  if (!text) { XZ.toast('没有可导出的字卡'); return; }
                  XZ.download(XZ.io.filename(kind, st.scope), text, XZ.io.mime(kind));
                  XZ.closeSheet();
                  XZ.toast('已导出 ' + XZ.io.filename(kind, st.scope));
                });
              });
            });
          });
      }

      /* ---------- 管理分组（2026-12-01，照言字卡同日那版移植） ----------
         病根＝改名只藏在「进组后点组名」一处，删组要进组再开设置，
         屏上没有任何一处能总览「我有哪些组、各归谁」。这里一张册子列全：
         行内改名（input 就地改）、停用／恢复、删除（确认），底部留新建。 */
      function openGrpManage() {
        function draw(bd) {
          var list = XZ.groups().filter(function (g) { return scopeOf(g) === st.scope; });
          bd.innerHTML = list.length
            ? list.map(function (g) {
              var nm = ownerNameOf(g.contactId);
              var sub = XZ.esc(g.category) + ' · ' + (g.cards || []).length + ' 张' +
                (scopeOf(g) === 'own' ? (nm ? ' · @' + XZ.esc(nm) : ' · <b>未绑定</b>') : '') +
                (g.off ? ' · 已停用' : '');
              return '<div class="row" data-id="' + XZ.esc(g.id) + '">' +
                '<span class="k">' + XZ.esc(g.name) + '<small>' + sub + '</small></span>' +
                '<span class="lib-mg-acts">' +
                '<button class="pbtn ghost" type="button" data-mg="rename">改名</button>' +
                '<button class="pbtn ghost" type="button" data-mg="off">' + (g.off ? '恢复' : '停用') + '</button>' +
                '<button class="pbtn ghost" type="button" data-mg="del">删</button>' +
                '</span></div>';
            }).join('')
            : '<div class="empty">这一本还没有分组。</div>' +
              '<button class="pbtn wide" type="button" id="mgNew">＋ 新建分组</button>';
          if (!list.length) {
            var nb = bd.querySelector('#mgNew');
            if (nb) nb.addEventListener('click', function () { XZ.closeSheet(); openNew(); });
          }
          bd.querySelectorAll('[data-mg]').forEach(function (b) {
            b.addEventListener('click', function () {
              var row = b.closest('[data-id]');
              var g = XZ.groupById(row && row.getAttribute('data-id'));
              if (!g) return;
              var act = b.dataset.mg;
              if (act === 'off') {
                XZ.setGroup(g.id, { off: !g.off });
                draw(bd);
                return;
              }
              if (act === 'del') {
                XZ.confirm({
                  title: '删掉「' + g.name + '」',
                  body: '这一组连同里面的 ' + (g.cards || []).length + ' 张一起没了，收不回来。',
                  okText: '删掉', danger: true
                }).then(function (yes) {
                  if (!yes) return;
                  XZ.delGroup(g.id);
                  draw(bd);
                  XZ.toast('删掉了这一组');
                });
                return;
              }
              /* 改名：k 那块就地换 input，存下落账；Esc／空名不动 */
              if (act === 'rename') {
                var k = row.querySelector('.k');
                if (!k || k.querySelector('input')) return;
                k.innerHTML = '<input class="input lib-mg-name" value="' + XZ.esc(g.name) + '" maxlength="24" aria-label="组名">';
                var inp = k.querySelector('input');
                inp.focus();
                try { inp.select(); } catch (e) {}
                function commit() {
                  var v = inp.value.trim();
                  if (v && v !== g.name) { XZ.setGroup(g.id, { name: v }); XZ.toast('改好了'); }
                  draw(bd);
                }
                inp.addEventListener('keydown', function (e) {
                  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); commit(); }
                  if (e.key === 'Escape') { e.preventDefault(); draw(bd); }
                });
                inp.addEventListener('blur', commit);
              }
            });
          });
        }
        XZ.sheet('管理分组（' + (st.scope === 'own' ? '专属' : '公用') + '）',
          '<p class="hint">改名只动组名，里面的字卡照旧；停用的组 TA 抽不到但句子还在。</p>' +
          '<div id="mgList"></div>' +
          '<button class="pbtn wide" type="button" id="mgNew2">＋ 新建分组</button>',
          function (bd) {
            var box = bd.querySelector('#mgList');
            draw(box);
            bd.querySelector('#mgNew2').addEventListener('click', function () {
              XZ.closeSheet();
              openNew();
            });
          });
      }

      /* ---------- 右上 ⋯ ---------- */
      function openMore() {
        XZ.sheet('更多',
          '<div class="row"><span class="k">管理分组<small>改名／停用／删除／新建，一张册子列全</small></span>' +
          '<button class="pbtn ghost" type="button" data-a="manage">管理</button></div>' +
          '<div class="row"><span class="k">导入字卡<small>言字卡 / mochi / TXT 都认</small></span>' +
          '<button class="pbtn ghost" type="button" data-a="import">导入</button></div>' +
          '<div class="row"><span class="k">导出字卡<small>导成言字卡或 mochi 认得的格式</small></span>' +
          '<button class="pbtn ghost" type="button" data-a="export">导出</button></div>',
          function (bd) {
            bd.querySelector('[data-a="manage"]').addEventListener('click', function () {
              XZ.closeSheet();
              openGrpManage();
            });
            bd.querySelector('[data-a="import"]').addEventListener('click', function () {
              XZ.closeSheet();
              openImport();
            });
            bd.querySelector('[data-a="export"]').addEventListener('click', function () {
              XZ.closeSheet();
              openExport();
            });
          });
      }

      applyHash();
      paint();
      return function () {
        document.removeEventListener('xz:data', onData);
        XZ.backIntercept = null;
      };
    }
  };

  /* 从哪儿都能把字卡库叫出来 */
  XZ.openCards = function () { if (XZ.go) XZ.go('cards'); };
})();
