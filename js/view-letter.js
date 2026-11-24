/* 写信 · 照「muse 稿纸」：顶栏 + 大标题 + 稿纸 + 整宽封寄 + 信箱。
   抽屉入口只在聊天页左上那枚（2026-11-20 用户口径）—— 这一页不摆。

   2026-11-18 照言字卡 js/mailbox.js 补的那一批（机制面，不是换皮）：
     ① 分册：信箱按联系人各一本（chips 切「全部／某位」），信上带 cid，
        名字与落款取**写信那位**，不再拿此刻开着的那位冒充；
     ② 未读：进页不再一把全标读；点开哪封读哪封，列表留未读记号，
        聊天里那行「点开看」直达**那一封**（信被删了就说实话）；
     ③ 读信页：按段排（空行切段、首行缩进）、日期栏 + 第 N 封、夹的图、
        回信由头「回你 X 的那封信」、删除（两段确认）、回一封信；
     ④ 稿纸写给谁写在页题上（筛选在「全部」时取此刻那位），寄出后排的回信
        记着收信人（mailReplyCid）——中途切去别人聊天，答复不会落到别人头上。

   2026-11-18 晚 · 信箱补全（用户「功能没设计完整」那一批）：
     ⑤ 写信夹图：稿纸工具栏「从本机传一张／从字卡库挑一张」，夹的图随信走；
     ⑥ 草稿：写到一半切走不丢（按收信人各存一份，发出去才清）；
     ⑦ 整理：搜索、按周/月折叠、全部标已读、批量删除、清空全部；
     ⑧ 收发分栏：全部／来信／寄出／收藏，来信带 新·已回·看过 标签；
     ⑨ 收藏：读信弹层一枚「收藏」，列表带星标；
     ⑩ 信箱单独导出/导入：只带信件这一批，导入按 id 合并不覆盖。
   机制判定仍在 core.js（排钟/投递/夹图池/读信排版），这一页只管可见面。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  /* 分册筛选记在本机：与言字卡同一个键名口径（换设备不串） */
  var SCOPE_KEY = 'xuzika-mail-scope';
  function scopeGet() {
    try { return localStorage.getItem(SCOPE_KEY) || 'all'; } catch (e) { return 'all'; }
  }
  function scopeSet(v) {
    try {
      if (!v || v === 'all') localStorage.removeItem(SCOPE_KEY);
      else localStorage.setItem(SCOPE_KEY, v);
    } catch (e) {}
  }
  /* 人删了之后筛选停在一位不存在的册上＝一屏空白，看着像信箱坏了：脏值当场回落「全部」
     （群也一样回落——群不写信，chips 里根本没有它） */
  function scopeNow() {
    var s = scopeGet();
    if (s === 'all') return 'all';
    var hit = XZ.contacts().some(function (c) { return c.id === s && c.kind !== 'group'; });
    return hit ? s : 'all';
  }

  /* 草稿存本机：按收信人各一份（不进 data，搬机器不带走——它就该留在这台设备上） */
  function draftKey(cid) { return 'xuzika-mail-draft:' + (cid || 'c0'); }
  function draftLoad(cid) {
    try {
      var raw = localStorage.getItem(draftKey(cid));
      if (!raw) return null;
      var o = JSON.parse(raw);
      return (o && typeof o === 'object') ? o : null;
    } catch (e) { return null; }
  }
  function draftSave(cid, text, imgs) {
    try {
      if (!text && !(imgs && imgs.length)) localStorage.removeItem(draftKey(cid));
      else localStorage.setItem(draftKey(cid), JSON.stringify({ text: text || '', imgs: imgs || [], t: Date.now() }));
    } catch (e) {}
  }
  function draftClear(cid) { try { localStorage.removeItem(draftKey(cid)); } catch (e) {} }

  /* 分组那一栏的键与抬头：周以周一为首、月按自然月；列表本来就按时间新→旧，分组自然连着 */
  function groupOf(t, mode) {
    if (mode === 'none') return null;
    var d = new Date(t || 0);
    if (mode === 'month') {
      return { k: d.getFullYear() + '-' + (d.getMonth() + 1), label: d.getFullYear() + '年' + (d.getMonth() + 1) + '月' };
    }
    var day = (d.getDay() + 6) % 7;
    var mon = new Date(d); mon.setDate(d.getDate() - day); mon.setHours(0, 0, 0, 0);
    var sun = new Date(mon); sun.setDate(mon.getDate() + 6);
    return {
      k: 'w' + mon.getTime(),
      label: (mon.getMonth() + 1) + '月' + mon.getDate() + '日 — ' + (sun.getMonth() + 1) + '月' + sun.getDate() + '日'
    };
  }

  XZ.ViewLetter = {
    mount: function (root) {
      /* 进信箱页＝信箱的内容已经看得见，信箱那几条横幅当场收起（言字卡同口径） */
      if (XZ.notify && XZ.notify.dismissSrc) XZ.notify.dismissSrc('letter');
      var composeTo = '';        // 稿纸此刻写给谁（页题与寄出的 cid 都认它）
      var scope = scopeNow();
      var dir = 'all';           // 收发分栏：all|in|out|fav
      var q = '';                // 搜索词
      var group = 'none';        // 折叠：none|week|month
      var batch = false;         // 批量选择模式
      var selected = {};         // 批量选中的信 id
      var pendingImgs = [];      // 这一封待夹的图（idb:钥匙 或 data/https 地址）

      /* 群不写信（2026-11-21）：来信按人各一本，群里没有「他」给谁落笔——chips 里不摆。 */
      function singles() { return XZ.contacts().filter(function (c) { return c && c.kind !== 'group'; }); }
      function nameOf(cid) { return XZ.contactName(cid); }
      /* 这一位那本（新→旧）；「全部」＝所有人混在一起按时间排 */
      function bookOf(who) {
        if (!who || who === 'all') {
          return XZ.letters().filter(function (l) { return l && l.id; })
            .slice().sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
        }
        return XZ.letterBook(who);
      }
      function unreadOf(who) {
        return bookOf(who).filter(function (l) { return l.from === 'ta' && !l.read; }).length;
      }
      /* 稿纸的收信人：筛中某位＝那一位；「全部」＝此刻开着的那位（页题写明，不静默决定） */
      function targetNow() {
        if (scope !== 'all') return scope;
        var a = XZ.contactId();
        if (singles().some(function (c) { return c.id === a; })) return a;
        return (singles()[0] || {}).id || 'c0';
      }

      /* ---------- 来信提醒的形式（2026-11-19）----------
         与抽周边页「催我上架」同一套口径：off / page / chat / both，默认 page。
         聊天那行在 core 的 mailDeliver 里落；这一页只管页内那条提示。 */
      var MAIL_OPTS = [
        { v: 'off', n: '关', d: '不提醒，信只留在信箱' },
        { v: 'page', n: '页内提示', d: '信箱顶部出一条' },
        { v: 'chat', n: '聊天里说', d: '聊天里留一行指针' },
        { v: 'both', n: '两者都要', d: '聊天说一句 ＋ 页内留条' }
      ];
      function noticeDay() {
        var d = new Date();
        return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
      }
      function letterMode() {
        var s = XZ.data.settings || (XZ.data.settings = {});
        return s.letterMode || 'page';
      }
      function unreadNewest() {
        return bookOf(scope).filter(function (l) { return l.from === 'ta' && !l.read; });
      }
      function paintUrge() {
        var el = root.querySelector('#ltUrge');
        if (!el) return;
        var s = XZ.data.settings || {};
        var m = s.letterMode || 'page';
        var un = unreadNewest();
        var show = (m === 'page' || m === 'both') && un.length && s.letterSeen !== noticeDay();
        if (!show) { el.hidden = true; el.innerHTML = ''; return; }
        var newest = un[0];
        el.hidden = false;
        el.innerHTML = '<p>' + XZ.esc(XZ.ta(newest.kind === 'reply'
          ? 'TA 回了你一封信，还躺在信箱里。'
          : 'TA 寄来一封信，还躺在信箱里。', XZ.letterCid(newest))) + '</p>' +
          '<button type="button" class="go" data-urge-read>去读</button>' +
          '<button type="button" data-urge-x>知道了</button>';
      }
      /* 右上角齿轮：写信自己的设置层（与抽周边页同一副四选） */
      function openMailSettings() {
        var m = letterMode();
        var body = '<div class="row"><span class="k">来信提醒<small>' +
          XZ.esc(XZ.ta('TA 寄来信或回你信时，用哪种方式提醒你；信本身永远留在信箱里。')) +
          '</small></span></div>' +
          '<div class="seg notice-opts" id="ltNoticeMode">' + MAIL_OPTS.map(function (o) {
            return '<button type="button" data-v="' + o.v + '"' + (m === o.v ? ' class="on"' : '') + '>' +
              o.n + '<i>' + o.d + '</i></button>';
          }).join('') + '</div>' +
          /* 形式预览（2026-11-19 晚）：与「回复设置 → 出现形式」同一副——
             选哪档当场看长什么样；预览里的按钮只是画着，点不动。 */
          '<div class="pv-slot" id="ltNoticePv">' + XZ.noticePreviewHTML('letterMode', m) + '</div>' +
          '<p class="notice-note">默认「页内提示」。前台横幅由「这台设备 → 消息提醒」另管；改完立刻生效。</p>';
        XZ.sheet('写信 · 设置', body, function (bd) {
          var seg = bd.querySelector('#ltNoticeMode');
          seg.addEventListener('click', function (e) {
            var b = e.target.closest ? e.target.closest('button') : null;
            if (!b) return;
            var v = b.getAttribute('data-v');
            var s = XZ.data.settings || (XZ.data.settings = {});
            s.letterMode = v;
            XZ.save();
            seg.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
            var pv = bd.querySelector('#ltNoticePv');
            if (pv) pv.innerHTML = XZ.noticePreviewHTML('letterMode', v);
            paintUrge();
            var hit = MAIL_OPTS.filter(function (o) { return o.v === v; })[0];
            XZ.toast('「来信提醒」已设为：' + (hit ? hit.n : ''));
          });
        });
      }

      function paintChips() {
        var bar = root.querySelector('#ltWho');
        if (!bar) return;
        /* 只有一位联系人时不摆分册：一枚「全部」对着一个名字，是噪音 */
        if (singles().length <= 1) { bar.hidden = true; bar.innerHTML = ''; return; }
        bar.hidden = false;
        var items = [{ id: 'all', n: '全部', u: unreadOf('all') }].concat(singles().map(function (c) {
          return { id: c.id, n: c.name || 'TA', u: unreadOf(c.id) };
        }));
        bar.innerHTML = items.map(function (it) {
          return '<button type="button" class="fchip' + (it.id === scope ? ' on' : '') + '" data-scope="' + XZ.esc(it.id) + '">' +
            XZ.esc(it.n) + (it.u ? '<i>' + it.u + '</i>' : '') + '</button>';
        }).join('');
        bar.querySelectorAll('[data-scope]').forEach(function (b) {
          b.addEventListener('click', function () {
            if (scope === b.dataset.scope) return;
            saveDraft();
            scope = b.dataset.scope;
            scopeSet(scope);
            composeTo = targetNow();
            selected = {};
            loadDraft();
            paintChips();
            paintPaper();
            paint();
          });
        });
      }

      /* 收发分栏那一排：全部／来信／寄出／收藏，与联系人分册正交 */
      function paintDir() {
        var bar = root.querySelector('#ltDir');
        if (!bar) return;
        var defs = [
          { k: 'all', n: '全部' }, { k: 'in', n: '来信' },
          { k: 'out', n: '寄出' }, { k: 'fav', n: '收藏' }
        ];
        bar.innerHTML = defs.map(function (d) {
          return '<button type="button" class="fchip' + (d.k === dir ? ' on' : '') + '" data-dir="' + d.k + '">' + d.n + '</button>';
        }).join('');
        bar.querySelectorAll('[data-dir]').forEach(function (b) {
          b.addEventListener('click', function () {
            if (dir === b.dataset.dir) return;
            dir = b.dataset.dir;
            selected = {};
            paintDir();
            paint();
          });
        });
      }

      function paintPaper() {
        var to = root.querySelector('#ltTo');
        var who = composeTo || targetNow();
        if (to) to.textContent = '给' + nameOf(who);
        /* 落款是**写信的人**：稿纸抬头写「给谁」，署名该是我，不是收信那位。
           （原来两处都取收信人名字，一封「给宝宝」的信最后署名也是「宝宝」。） */
        var sign = root.querySelector('#ltSign');
        if (sign) sign.textContent = '— ' + XZ.meName(who) + '·今天';
      }

      /* 按 dir / q 过滤一封当前书里的信 */
      function passFilter(l) {
        if (dir === 'in' && l.from !== 'ta') return false;
        if (dir === 'out' && l.from !== 'me') return false;
        if (dir === 'fav' && !l.fav) return false;
        if (q) {
          var hay = String(l.text || '') + ' ' + (nameOf(XZ.letterCid(l)) || '');
          if (hay.toLowerCase().indexOf(q.toLowerCase()) < 0) return false;
        }
        return true;
      }

      function paint() {
        var list = root.querySelector('#ltList');
        if (!list) return;
        /* 人删了之后筛选停在一个不存在的册上＝一屏空白，看着像信箱坏了：脏值当场回落 */
        var s = scopeNow();
        if (s !== scope) scope = s;
        var ls = bookOf(scope).filter(passFilter);
        if (!ls.length) {
          list.innerHTML = '<div class="sheet-empty">' +
            '<p class="se-txt">' + (q ? '没有这一封。' : '这一栏是空的。') + '</p>' +
            '<span class="se-hint">' + (q ? '换个词再搜搜' : '写一封等回信 · TA 自己也会寄来') + '</span>' +
            '</div>';
        } else {
          var multi = singles().length > 1;
          var lastGK = null, html = '';
          ls.forEach(function (l) {
            var gk = groupOf(l.t, group);
            if (gk && gk.k !== lastGK) {
              html += '<div class="lt-grp">' + XZ.esc(gk.label) + '</div>';
              lastGK = gk.k;
            }
            var mine = l.from === 'me';
            var who = XZ.letterCid(l);
            var head = (l.text || '').split('\n').filter(function (x) { return x && x.indexOf('> ') !== 0; })[0] ||
              (l.text || '').split('\n')[0] || '（空白的信）';
            var st = XZ.letterState(l);
            var tag = st === 'replied' ? '<span class="mail-tag replied">已回</span>'
              : st === 'new' ? '<span class="mail-tag fresh">新</span>' : '';
            html += '<button class="mail-row' + (!mine && !l.read ? ' unread' : '') +
              (l.fav ? ' fav' : '') + (batch && selected[l.id] ? ' picked' : '') +
              '" type="button" data-id="' + XZ.esc(l.id) + '">' +
              (batch ? '<span class="mail-pick">' + (selected[l.id] ? '✓' : '') + '</span>' : '') +
              '<span class="env">' + XZ.icon.mail + '</span>' +
              '<span class="tx">' +
              (multi && scope === 'all' ? '<i class="mb-who">' + XZ.esc(mine ? '我寄出' : nameOf(who)) + '</i>' : '') +
              tag + (l.kind === 'reply' && !mine ? '<span class="lq-tag">引</span>' : '') +
              XZ.esc(head) + '</span>' +
              '<time>' + XZ.dayLabel(l.t) + ' · ' + XZ.hm(l.t) + '</time>' +
              (l.fav ? '<span class="mail-star">★</span>' : '') +
              '</button>';
          });
          list.innerHTML = html;
          list.querySelectorAll('.mail-row').forEach(function (el) {
            el.addEventListener('click', function () {
              if (batch) {
                var id = el.dataset.id;
                if (selected[id]) delete selected[id]; else selected[id] = 1;
                el.classList.toggle('picked', !!selected[id]);
                var box = el.querySelector('.mail-pick');
                if (box) box.textContent = selected[id] ? '✓' : '';
                paintBatchBar();
              } else {
                openLetter(el.dataset.id);
              }
            });
          });
        }
        var c = root.querySelector('#ltCount');
        if (c) {
          var u = unreadOf(scope);
          c.textContent = bookOf(scope).length + ' 封' + (u ? ' · ' + u + ' 未读' : '');
        }
        var empty = root.querySelector('#ltEmptyWho');
        if (empty) empty.hidden = !(singles().length > 1 && scope !== 'all');
        paintBatchBar();
        paintUrge();
      }

      /* 批量条：只有 batch 才现形；「删除所选」两段确认 */
      function paintBatchBar() {
        var bar = root.querySelector('#ltBatchBar');
        if (!bar) return;
        bar.hidden = !batch;
        if (!batch) return;
        var n = Object.keys(selected).length;
        bar.querySelector('.bb-n').textContent = '已选 ' + n + ' 封';
        var del = bar.querySelector('#bbDel');
        if (del) del.disabled = !n;
      }
      function setBatch(on) {
        batch = on;
        selected = {};
        var b = root.querySelector('#ltBatch');
        if (b) { b.textContent = on ? '完成' : '批量'; b.classList.toggle('on', on); }
        paint();
      }

      /* 打开一封：排版在 core 的 XZ.openLetterSheet 一处（聊天里「TA 当面摊开」
         与这里共用同一份信纸），这一页只负责「这一位」相关的后续 */
      function openLetter(id) {
        var l = XZ.letterById(id);
        if (!l) {
          XZ.toast('它可能已经被删掉了。');
          return;
        }
        XZ.openLetterSheet(l, {
          onRead: function () {
            paintChips();
            paint();
            if (unreadOf('all') === 0) XZ.markSeen('letter');
          },
          onDelete: function () {
            paintChips();
            paint();
          },
          onFav: function () { paint(); },
          onReply: function (m) {
            composeTo = XZ.letterCid(m);
            if (scope !== 'all' && scope !== composeTo) {
              scope = composeTo;
              scopeSet(scope);
              paintChips();
            }
            loadDraft();
            paintPaper();
            var ta = root.querySelector('#letterTxt');
            if (ta) {
              ta.focus();
              try { ta.scrollIntoView({ block: 'center' }); } catch (e) {}
            }
          }
        });
      }

      /* ---------- 草稿 ---------- */
      function saveDraft() {
        var ta = root.querySelector('#letterTxt');
        if (!ta) return;
        draftSave(composeTo || targetNow(), ta.value, pendingImgs);
      }
      function loadDraft() {
        var ta = root.querySelector('#letterTxt');
        if (!ta) return;
        var d = draftLoad(composeTo || targetNow());
        ta.value = d && d.text ? d.text : '';
        pendingImgs = d && Array.isArray(d.imgs) ? d.imgs.slice() : [];
        paintAttach();
      }
      function paintAttach() {
        var box = root.querySelector('#ltAttach');
        if (!box) return;
        if (!pendingImgs.length) { box.innerHTML = ''; box.hidden = true; return; }
        box.hidden = false;
        box.innerHTML = '<span class="at-cap">夹了 ' + pendingImgs.length + ' 张</span>' +
          pendingImgs.map(function (ref, i) {
            return '<span class="at-item"><img data-ref="' + XZ.esc(ref) + '" alt="信里的图">' +
              '<button type="button" data-rm="' + i + '" aria-label="拿掉这张">×</button></span>';
          }).join('');
        /* idb 钥匙换回地址（与读信页同一口径） */
        box.querySelectorAll('img[data-ref]').forEach(function (img) {
          /* 懒加载（2026-11-19，与聊天页同一批口径）：属性在 src 之前挂才生效。 */
          img.loading = 'lazy';
          img.decoding = 'async';
          var ref = img.getAttribute('data-ref');
          if (/^(data:|https?:)/i.test(ref)) { img.src = ref; return; }
          if (ref.indexOf(XZ.IDB_PREFIX) === 0 && XZ.media && XZ.media.url) {
            XZ.media.url(ref.slice(XZ.IDB_PREFIX.length)).then(function (u) { if (u) img.src = u; }).catch(function () {});
          }
        });
        box.querySelectorAll('[data-rm]').forEach(function (b) {
          b.addEventListener('click', function () {
            pendingImgs.splice(+b.getAttribute('data-rm'), 1);
            paintAttach();
            saveDraft();
          });
        });
      }
      /* 传图：本机选一张，进 IndexedDB，钥匙（或内联 dataURL）进待夹列表 */
      function pickLocal() {
        if (!XZ.media || !XZ.media.pickImage) { XZ.toast('这台设备传不了图。'); return; }
        XZ.media.pickImage(function (r) {
          if (!r) return;
          var ref = r.inline || (XZ.IDB_PREFIX + r.key);
          pendingImgs.push(ref);
          paintAttach();
          saveDraft();
          XZ.toast('夹好一张图。');
        }, function () { XZ.toast('这张图没读进来，换一张试试。'); });
      }
      /* 贴图：从字卡库「表情包／图片」两挑，点一张进待夹列表（不直接寄） */
      function pickFromLib() {
        var pool = [];
        XZ.groups().forEach(function (g) {
          if (!g || (g.category !== '表情包' && g.category !== '图片')) return;
          (g.cards || []).forEach(function (c) {
            if (typeof c === 'string' && c) pool.push({ ref: c, from: g.name || '字卡库' });
          });
        });
        if (!pool.length) {
          XZ.toast('字卡库里还没有表情包或图片。');
          return;
        }
        var bd = XZ.sheet('从字卡库挑一张',
          '<p class="hint">点一张夹进这封信，不是直接寄出。</p>' +
          '<div class="lt-libpick">' + pool.map(function (p, i) {
            return '<button type="button" class="lt-libcell" data-i="' + i + '"><img data-ref="' + XZ.esc(p.ref) + '" alt="字卡图"></button>';
          }).join('') + '</div>',
          function (b) {
            b.querySelectorAll('img[data-ref]').forEach(function (img) {
              /* 懒加载（与写信页同一批口径）：属性在 src 之前挂才生效。 */
              img.loading = 'lazy';
              img.decoding = 'async';
              var ref = img.getAttribute('data-ref');
              if (/^(data:|https?:)/i.test(ref)) { img.src = ref; return; }
              if (ref.indexOf(XZ.IDB_PREFIX) === 0 && XZ.media && XZ.media.url) {
                XZ.media.url(ref.slice(XZ.IDB_PREFIX.length)).then(function (u) { if (u) img.src = u; }).catch(function () {});
              }
            });
            b.querySelectorAll('[data-i]').forEach(function (btn) {
              btn.addEventListener('click', function () {
                pendingImgs.push(pool[+btn.getAttribute('data-i')].ref);
                XZ.closeSheet();
                paintAttach();
                saveDraft();
                XZ.toast('夹好一张图。');
              });
            });
          }, { full: true });
        return bd;
      }

      function sendLetter() {
        var t = root.querySelector('#letterTxt');
        var btn = root.querySelector('#ltSend');
        if (!t) return;
        var text = t.value.trim();
        if (!text && !pendingImgs.length) {
          XZ.toast('空白的信寄不出去。');
          t.focus();
          return;
        }
        var to = composeTo || targetNow();
        /* 封寄的一瞬间把稿纸收一下、按钮转一小圈：
           否则点下去什么都没有，只有一条横幅飘过来。 */
        if (XZ.haptic) XZ.haptic(8);
        if (btn) XZ.busy(btn, true);
        var msg = {
          id: XZ.uid('l'), from: 'me', kind: 'sent', text: text,
          t: Date.now(), read: true, cid: to
        };
        if (pendingImgs.length === 1) msg.img = pendingImgs[0];
        else if (pendingImgs.length > 1) msg.imgs = pendingImgs.slice();
        XZ.letters().push(msg);
        /* 与 core.js mailDeliver 同一条封顶（2026-11-18）：超 800 删最旧 200 */
        if (XZ.letters().length > 800) XZ.letters().splice(0, 200);
        XZ.touch();
        draftClear(to);
        t.value = '';
        pendingImgs = [];
        paintAttach();
        paint();
        paintChips();
        XZ.markSeen('letter');
        var paper = root.querySelector('.lt-paper');
        if (paper) paper.classList.add('lt-sent');
        setTimeout(function () {
          if (btn) XZ.busy(btn, false);
          if (paper) paper.classList.remove('lt-sent');
        }, 620);
        XZ.toast('信在路上，慢一点到。');

        /* 回信排期：先掷 replyPct（0～100，100＝每封必回），掷中了才把时刻记进
           data.mailReplyAt（等待取 mail.replyMin ~ replyMax，秒级）。
           这里**只排期、不生成**——真正的落信在 XZ.mailTick 里，跟主动来信同一口钟。
           收信人记在 mailReplyCid 上：寄给 A 之后切去 B 聊天，答复仍落在 A 那本。 */
        var mc = XZ.mailCfg();
        if (mc.replyPct > 0 && Math.random() * 100 < mc.replyPct) {
          var wait = (mc.replyMin + Math.random() * (mc.replyMax - mc.replyMin)) * 1000;
          var at = Date.now() + wait;
          var cur = XZ.data.mailReplyAt || 0;
          var sameWho = (XZ.data.mailReplyCid || to) === to;
          if (!cur || !sameWho || at < cur) {
            XZ.data.mailReplyAt = at;
            XZ.data.mailReplyCid = to;
            XZ.save();
            setTimeout(function () { XZ.mailTick(); }, wait + 200);
          }
        }
      }

      /* ---------- 整理动作 ---------- */
      function readAll() {
        var n = 0;
        bookOf(scope).forEach(function (l) {
          if (l && l.from === 'ta' && !l.read) { l.read = true; n++; }
        });
        if (n) { XZ.touch(); XZ.toast(n + ' 封来信标成看过了。'); }
        else XZ.toast('没有未读的来信。');
        paintChips();
        paint();
      }
      function delSelected() {
        var ids = Object.keys(selected);
        if (!ids.length) return;
        XZ.confirm({
          title: '删掉这 ' + ids.length + ' 封？',
          body: '选中的信会从这个信箱里消失，收不回来。',
          okText: '删除', danger: true
        }).then(function (yes) {
          if (!yes) return;
          var kill = {}; ids.forEach(function (id) { kill[id] = 1; });
          var arr = XZ.letters();
          for (var i = arr.length - 1; i >= 0; i--) if (arr[i] && kill[arr[i].id]) arr.splice(i, 1);
          selected = {};
          XZ.touch();
          setBatch(false);
          paintChips();
          XZ.toast('删掉了 ' + ids.length + ' 封。');
        });
      }
      function clearAll() {
        XZ.confirm({
          title: '清空整个信箱？',
          body: '所有人的信（收的、寄的、收藏的）都会没，收不回来。字卡和聊天不受影响。',
          okText: '清空', danger: true
        }).then(function (yes) {
          if (!yes) return;
          XZ.letters().length = 0;
          XZ.touch();
          selected = {};
          setBatch(false);
          paintChips();
          XZ.toast('信箱空了。');
        });
      }
      function exportMail() {
        var day = new Date().toISOString().slice(0, 10);
        XZ.download('序字卡-信箱-' + day + '.json', XZ.mailExportText(), 'application/json');
        XZ.toast('信箱已经导出（' + XZ.letters().length + ' 封）。');
      }
      function importMail(input) {
        var f = input && input.files && input.files[0];
        if (!f) return;
        var fr = new FileReader();
        fr.onload = function () {
          var r = XZ.mailImportText(String(fr.result || ''));
          input.value = '';
          if (r.bad) { XZ.toast('这不是序字卡的信箱文件。'); return; }
          XZ.toast('并进来 ' + r.added + ' 封' + (r.skipped ? '，跳过 ' + r.skipped + ' 封重复的' : '') + '。');
          paintChips();
          paint();
        };
        fr.onerror = function () { input.value = ''; XZ.toast('文件打不开，再试一次。'); };
        fr.readAsText(f);
      }

      root.innerHTML =
        '<div class="view lt">' +
        '<header class="topbar lt-bar">' +
        '<button class="tb" data-go="home" aria-label="返回">' + XZ.icon.back + '</button>' +
        '<span class="tb-title">写信</span>' +
        '<div class="tb-acts">' +
        '<button class="tb" data-act="set" aria-label="写信设置">' + XZ.icon.gear + '</button>' +
        '</div>' +
        '</header>' +
        '<div class="vbody lt-scroll">' +
        '<h1 class="lt-title">封一封信</h1>' +
        '<div class="lt-urge" id="ltUrge" hidden></div>' +
        '<div class="lt-paper">' +
        '<div class="lt-hd"><span class="to" id="ltTo">给' + XZ.esc(nameOf(targetNow())) + '</span>' +
        '<em>' + XZ.dayLabel(Date.now()) + '</em></div>' +
        '<textarea id="letterTxt" placeholder="写一封…"></textarea>' +
        '<div class="lt-attach" id="ltAttach" hidden></div>' +
        '<div class="lt-paper-tools">' +
        '<button type="button" id="ltLocal">传一张图</button>' +
        '<button type="button" id="ltLib">从字卡库挑</button>' +
        '<span class="lt-draft" id="ltDraft"></span>' +
        '</div>' +
        '<div class="lt-sign" id="ltSign">— ' + XZ.esc(XZ.meName(targetNow())) + '·今天</div>' +
        '<span class="wax">寄</span>' +
        '</div>' +
        '<button class="send wide" id="ltSend" type="button">封寄</button>' +
        '<div class="lt-boxhd"><span class="t">信箱 <b id="ltCount">0 封</b></span></div>' +
        '<div class="lt-who" id="ltWho" hidden></div>' +
        '<div class="lt-dir" id="ltDir"></div>' +
        '<div class="lt-tools">' +
        '<input class="lt-q" id="ltQ" type="search" placeholder="搜信…" autocomplete="off">' +
        '<select id="ltGroup" class="lt-sel" aria-label="按什么折叠">' +
        '<option value="none">不分组</option><option value="week">按周</option><option value="month">按月</option>' +
        '</select>' +
        '</div>' +
        '<div class="lt-tools lt-mgmt">' +
        '<button type="button" id="ltReadAll">全部标已读</button>' +
        '<button type="button" id="ltBatch">批量</button>' +
        '<button type="button" id="ltExport">导出</button>' +
        '<label class="lt-import">导入<input type="file" id="ltImport" accept="application/json,.json"></label>' +
        '<button type="button" id="ltClear" class="danger">清空</button>' +
        '</div>' +
        '<div class="lt-batchbar" id="ltBatchBar" hidden>' +
        '<span class="bb-n">已选 0 封</span>' +
        '<button type="button" id="bbAll">全选</button>' +
        '<button type="button" id="bbDel" disabled>删除所选</button>' +
        '</div>' +
        '<div class="lt-list" id="ltList"></div>' +
        '</div>' +
        '</div>';

      composeTo = targetNow();

      root.querySelector('[data-go]').addEventListener('click', function () { XZ.back('home'); });
      root.querySelector('[data-act="set"]').addEventListener('click', openMailSettings);
      root.querySelector('#ltUrge').addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button') : null;
        if (!b) return;
        if (b.hasAttribute('data-urge-x')) {
          var s = XZ.data.settings || (XZ.data.settings = {});
          s.letterSeen = noticeDay();
          XZ.save();
          paintUrge();
          return;
        }
        if (b.hasAttribute('data-urge-read')) {
          var un = unreadNewest();
          if (un[0]) openLetter(un[0].id);
        }
      });
      root.querySelector('#ltSend').addEventListener('click', sendLetter);
      root.querySelector('#ltLocal').addEventListener('click', pickLocal);
      root.querySelector('#ltLib').addEventListener('click', pickFromLib);
      root.querySelector('#ltQ').addEventListener('input', function () { q = this.value.trim(); paint(); });
      root.querySelector('#ltGroup').addEventListener('change', function () { group = this.value; paint(); });
      root.querySelector('#ltReadAll').addEventListener('click', readAll);
      root.querySelector('#ltBatch').addEventListener('click', function () { setBatch(!batch); });
      root.querySelector('#ltExport').addEventListener('click', exportMail);
      root.querySelector('#ltImport').addEventListener('change', function () { importMail(this); });
      root.querySelector('#ltClear').addEventListener('click', clearAll);
      root.querySelector('#bbAll').addEventListener('click', function () {
        bookOf(scope).filter(passFilter).forEach(function (l) { selected[l.id] = 1; });
        paint();
      });
      root.querySelector('#bbDel').addEventListener('click', delSelected);
      /* 输入即存草稿；旁边那行小字给个「草稿已留」的回报，不占地方 */
      var draftTip = root.querySelector('#ltDraft');
      var tipT = null;
      root.querySelector('#letterTxt').addEventListener('input', function () {
        saveDraft();
        if (draftTip) {
          draftTip.textContent = '草稿已留';
          clearTimeout(tipT);
          tipT = setTimeout(function () { if (draftTip) draftTip.textContent = ''; }, 1600);
        }
      });

      /* 数据变了（新信到、删了一封、寄出一封）：重画列表与未读，
         **不再顺手把所有人的信标读**——进页不等于读完（2026-11-18 改）。 */
      var onData = function () {
        paintChips();
        paintPaper();
        paint();
      };
      document.addEventListener('xz:data', onData);

      paintDir();
      paintChips();
      paintPaper();
      loadDraft();
      paint();

      /* 聊天里那行「点开看」／横幅点了：直达那一封（挂在本页 mount 之后） */
      XZ.openLetterById = openLetter;
      /* 别处让人「回一封信」时的落点（聊天里当面摊开那一层）：把稿纸指给写信那位 */
      if (XZ.pendingCompose) {
        composeTo = XZ.pendingCompose;
        XZ.pendingCompose = '';
        if (scope !== 'all' && scope !== composeTo) { scope = composeTo; scopeSet(scope); paintChips(); }
        loadDraft();
        paintPaper();
        var ta0 = root.querySelector('#letterTxt');
        if (ta0) { try { ta0.focus(); } catch (e) {} }
      }
      if (XZ.pendingLetter) {
        var pid = XZ.pendingLetter;
        XZ.pendingLetter = '';
        setTimeout(function () { openLetter(pid); }, 60);
      }

      /* 切走这一页前把草稿落妥（切功能页／点头像去联系人页都算） */
      return function () {
        saveDraft();
        if (tipT) clearTimeout(tipT);
        document.removeEventListener('xz:data', onData);
        if (XZ.openLetterById === openLetter) XZ.openLetterById = null;
      };
    }
  };
})();
