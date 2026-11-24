/* 经期记录 · 独立整页（#/period）
   只做两件事：记下经期的日子、推算下一次大概什么时候。
   不记症状/情绪/体重那些，用户口径「不用那么复杂」。

   ⚠ 这是「我的」身体账，跟联系人无关：全局一本，不按 cid 分；
     读只走 XZ.Period.*，写只走 add/update/remove/setSettings，自己不翻 data.period。
   ⚠ 配色：这个页面是纯灰阶，不上冰蓝也不上粉红（用户 2026-11-20 口径）。
   ⚠ 不挂 document 级 xz:data —— 这一页没有别处会改的共享状态，
     每次进来 mount 现读，面板里改完自己重画；跨页由 route 重 mount 兜。 */
(function () {
  'use strict';
  var XZ = window.XZ;
  var P = null;

  var WD = ['一', '二', '三', '四', '五', '六', '日'];

  function topbar() {
    return '<header class="topbar pd-bar">' +
      '<button class="tb" data-go="home" aria-label="返回">' + XZ.icon.back + '</button>' +
      '<span class="tb-title">经期记录</span>' +
      '</header>';
  }

  /* 把 YYYY-MM-DD 说成「11月20日」 */
  function dayCN(s) {
    if (!s) return '—';
    var p = s.split('-');
    return (+p[1]) + '月' + (+p[2]) + '日';
  }

  /* 某天落在哪一条已记的经期里（含首尾），返回那一条；没落就 null */
  function recAt(day) {
    var rec = P.records(), i, sp;
    for (i = 0; i < rec.length; i++) {
      sp = P.spanOf(rec[i]);
      if (day >= sp.start && day <= sp.end) return rec[i];
    }
    return null;
  }

  XZ.ViewPeriod = {
    mount: function (root) {
      P = XZ.Period;
      var todayStr = P.today();
      var tp = P.parse(todayStr);
      var viewY = tp.getFullYear(), viewM = tp.getMonth();   // 日历当前查看的年月

      root.innerHTML =
        '<div class="view pdpage">' + topbar() +
        '<div class="vbody pd-body">' +

        '<section class="pd-hero" id="pdHero"></section>' +
        '<div id="pdNudge"></div>' +

        '<div class="pd-actions">' +
        '<button class="send pd-add" id="pdAdd" type="button">记 一 次</button>' +
        '<button class="pd-set" id="pdSet" type="button" aria-label="基准设置">' + XZ.icon.gear + '<span>基准</span></button>' +
        '</div>' +

        '<section class="pd-cal" id="pdCal"></section>' +

        '<section class="pd-list-wrap">' +
        '<div class="pd-sec-t"><span>记过的日子</span><small id="pdCount"></small></div>' +
        '<div class="pd-list" id="pdList"></div>' +
        '</section>' +

        '<p class="pd-foot">日子由你记，推算只是照着从前的间隔往后望。<br>记满两三次，下一次会更准些。</p>' +

        '</div></div>';

      var heroEl = root.querySelector('#pdHero');
      var nudgeEl = root.querySelector('#pdNudge');
      var calEl = root.querySelector('#pdCal');
      var listEl = root.querySelector('#pdList');
      var countEl = root.querySelector('#pdCount');

      /* ---------- 顶部状态：一句安静的话 + 一个大数 ---------- */
      function paintHero() {
        var s = P.status();
        var big, lead, sub;
        var rg = s.next ? P.rangeOf(s.next) : null;
        var nextTxt = s.next ? (+s.next.split('-')[1]) + '/' + (+s.next.split('-')[2]) : '—';
        if (s.kind === 'period') {
          big = '<em>' + s.dayN + '</em><span class="pd-big-u">天</span>';
          lead = '今天，第 ' + s.dayN + ' 天';
          /* 经期中也把下次说出来——这时候恰恰最想知道，别只丢一个天数 */
          sub = '约 ' + dayCN(s.endSp) + ' 结束；下次在 ' + dayCN(rg.lo) + ' — ' + dayCN(rg.hi) + ' 之间。';
        } else if (s.kind === 'wait') {
          big = s.days > 0
            ? '<em>' + s.days + '</em><span class="pd-big-u">天后</span>'
            : '<em>就</em><span class="pd-big-u">是这几天</span>';
          lead = '照从前的间隔，就在这些天';
          sub = '大约 ' + dayCN(rg.lo) + ' — ' + dayCN(rg.hi) + '，前后浮动几天都算准。';
        } else {
          big = '<em>—</em>';
          lead = '还没有记过';
          sub = '记下一次开始的日期，就能往后推了。';
        }
        heroEl.innerHTML =
          '<div class="pd-hero-top">' +
          '<div class="pd-big">' + big + '</div>' +
          '<div class="pd-hero-word"><b>' + XZ.esc(lead) + '</b><small>' + XZ.esc(sub) + '</small></div>' +
          '</div>' +
          '<div class="pd-stats">' +
          '<div><b>' + s.cycle + '</b><small>平均周期 · 天</small></div>' +
          '<div><b>' + s.len + '</b><small>持续 · 天</small></div>' +
          '<div><b>' + nextTxt + '</b><small>下次预计 · 月/日</small></div>' +
          '</div>';
      }

      /* ---------- 进行中却早过了平均天数：提醒补结束日，不然下次推算偏早 ---------- */
      function paintNudge() {
        var c = P.stale();
        if (!c) { nudgeEl.innerHTML = ''; return; }
        nudgeEl.innerHTML =
          '<button type="button" class="pd-nudge" id="pdNudgeBtn">' +
          '<i class="pd-nd-dot" aria-hidden="true"></i>' +
          '<span>' + dayCN(c.start) + ' 那次还没记结束？补上结束日，下次推算才准。</span>' +
          '<em aria-hidden="true">›</em></button>';
      }

      /* ---------- 月历：周一打头，实际经期实底、预测描边、今天一点 ---------- */
      function paintCal() {
        var first = new Date(viewY, viewM, 1);
        var dow = (first.getDay() + 6) % 7;             // 周一＝0
        var dim = new Date(viewY, viewM + 1, 0).getDate();
        var cells = '', i, d, day, st, cls;
        for (i = 0; i < dow; i++) cells += '<i class="pd-cell blank" aria-hidden="true"></i>';
        for (d = 1; d <= dim; d++) {
          day = viewY + '-' + ('0' + (viewM + 1)).slice(-2) + '-' + ('0' + d).slice(-2);
          st = P.dayState(day);
          cls = 'pd-cell' + (st ? ' ' + st : '') + (day === todayStr ? ' today' : '');
          cells += '<button type="button" class="' + cls + '" data-day="' + day + '"' +
            ' aria-label="' + day + (st === 'period' ? ' 经期' : st === 'predict' ? ' 预计' : '') + '">' +
            '<span>' + d + '</span></button>';
        }
        calEl.innerHTML =
          '<div class="pd-cal-hd">' +
          '<button type="button" class="pd-nav" data-nav="-1" aria-label="上个月">‹</button>' +
          '<b>' + viewY + ' 年 ' + (viewM + 1) + ' 月</b>' +
          '<button type="button" class="pd-nav" data-nav="1" aria-label="下个月">›</button>' +
          '<button type="button" class="pd-today" data-nav="0">回到这个月</button>' +
          '</div>' +
          '<div class="pd-cal-grid">' + WD.map(function (w) { return '<i class="pd-wd">' + w + '</i>'; }).join('') + cells + '</div>' +
          '<div class="pd-legend">' +
          '<span><i class="pd-lg period"></i>记过的经期</span>' +
          '<span><i class="pd-lg predict"></i>预计的经期</span>' +
          '<span><i class="pd-lg today"></i>今天</span>' +
          '</div>';
      }

      /* ---------- 记过的日子（新的在上） ---------- */
      function paintList() {
        var rec = P.records().slice().reverse(), i;
        countEl.textContent = rec.length ? '共 ' + rec.length + ' 次' : '';
        if (!rec.length) {
          listEl.innerHTML = '<p class="pd-empty">还没有记录。点上面的日子，或按「记一次」。</p>';
          return;
        }
        listEl.innerHTML = rec.map(function (c, idx) {
          var sp = P.spanOf(c);
          var older = rec[idx + 1];              // 倒序里下一条＝时间上更早的一次
          var gap = older ? P.diff(older.start, c.start) : 0;   // 距上次的间隔，恒为正
          var tail = c.end ? '记到 ' + dayCN(c.end) : '进行中';
          return '<button type="button" class="pd-row" data-id="' + XZ.esc(c.id) + '">' +
            '<span class="pd-row-d">' + (+sp.start.split('-')[1]) + '/' + (+sp.start.split('-')[2]) + '</span>' +
            '<span class="pd-row-m"><b>' + dayCN(sp.start) + ' 起 · 共 ' + sp.days + ' 天</b>' +
            '<small>' + XZ.esc(tail) + (gap ? ' · 距上次 ' + gap + ' 天' : '') +
            (c.note ? ' · ' + XZ.esc(c.note) : '') + '</small></span>' +
            '<span class="pd-row-go">›</span></button>';
        }).join('');
      }

      function paintAll() { paintHero(); paintNudge(); paintCal(); paintList(); }

      /* ---------- 记一次 / 改一次 ----------
         id 为空＝新增；传 start 预填那天（点日历进来）。结束日留空＝还在进行中。 */
      function openRecord(id, presetDay) {
        var cur = id ? P.byId(id) : null;
        var st = P.stale();
        /* 过期太久的记录不该一键「就在今天结束」——那会拉出一条几十天的假经期 */
        var canFinish = cur && !cur.end && (!st || st.id !== cur.id);
        var start = cur ? cur.start : (presetDay || todayStr);
        var end = cur ? cur.end : '';
        var note = cur ? cur.note : '';
        var body =
          '<div class="pd-form">' +
          /* 2026-11-21：原生 type=date 弹的是浏览器日历，换成站内自绘字段（XZ.dateField）。
             这里只给桩子（无 type），组件接管后收成 hidden；读值照旧走 #pdStart/#pdEnd.value。 */
          '<div class="pd-frow"><label for="pdStart">开始那天</label>' +
          '<input class="input" id="pdStart" value="' + XZ.esc(start) + '"></div>' +
          '<div class="pd-frow"><label for="pdEnd">结束那天 <small>（还没结束可留空）</small></label>' +
          '<input class="input" id="pdEnd" value="' + XZ.esc(end) + '"></div>' +
          '<div class="pd-frow"><label for="pdNote">记一句 <small>（选填）</small></label>' +
          '<input class="input" type="text" id="pdNote" maxlength="60" placeholder="比如：这几天有点累" value="' + XZ.esc(note) + '"></div>' +
          (canFinish ? '<button type="button" class="pd-finish" id="pdFinish">就在今天结束</button>' : '') +
          (cur ? '<button type="button" class="pd-del" id="pdDel">删掉这一次</button>' : '') +
          '</div>';
        XZ.sheet(cur ? '改一次' : '记一次', body, function (bd) {
          var sEl = bd.querySelector('#pdStart');
          var eEl = bd.querySelector('#pdEnd');
          var nEl = bd.querySelector('#pdNote');
          XZ.dateField(sEl);                /* 站内自绘日历，替掉浏览器默认那张 */
          XZ.dateField(eEl, { placeholder: '还没结束' });
          function save() {
            var s = sEl.value, e = eEl.value;
            if (!P.valid(s)) { XZ.toast('先选一个开始的日子。'); return; }
            if (e && !P.valid(e)) { XZ.toast('结束那天填得不对。'); return; }
            if (e && P.diff(s, e) < 0) { XZ.toast('结束那天在开始之前了。'); return; }
            if (cur) P.update(cur.id, { start: s, end: e, note: nEl.value.trim() });
            else P.add({ start: s, end: e, note: nEl.value.trim() });
            XZ.closeSheet();
            paintAll();
            XZ.toast(cur ? '改好了。' : '记下了。');
          }
          /* 底栏常驻存钮：内容长出滚动条也够得着（从当前 sheet 内取，别全局摸） */
          var ft = bd.parentNode.querySelector('.sheet-ft');
          if (ft) {
            ft.innerHTML = '<button type="button" class="send" id="pdSave">存 下</button>';
            ft.querySelector('#pdSave').addEventListener('click', save);
          } else {
            /* 万一宿主没给底栏（老壳），在表单里补一枚 */
            var b = document.createElement('button');
            b.type = 'button'; b.className = 'send pd-save-inline'; b.textContent = '存 下';
            b.addEventListener('click', save);
            bd.appendChild(b);
          }
        /* 进行中的记录一键收尾：点一下把结束日落到今天，不用再点开改日期 */
        var fin = bd.querySelector('#pdFinish');
        if (fin) fin.addEventListener('click', function () {
          if (P.today() < cur.start) { XZ.toast('开始日还没到呢。'); return; }
          P.update(cur.id, { end: P.today() });
          XZ.closeSheet();
          paintAll();
          XZ.toast('这次记全了。');
        });
        var del = bd.querySelector('#pdDel');
        if (del) del.addEventListener('click', function () {
            XZ.confirm({
              title: '删掉这一次？', body: '删了就找不回来了，推算也会跟着变。',
              okText: '删掉', cancelText: '再想想', danger: true
            }).then(function (yes) {
              if (!yes) return;
              P.remove(cur.id);
              XZ.closeSheet();
              paintAll();
              XZ.toast('删掉了。');
            });
          });
        }, { full: false, foot: '<span></span>' });
      }

      /* ---------- 基准设置：没有足够历史时才用得上 ---------- */
      function openSettings() {
        var s = P.settings();
        var body =
          '<div class="pd-form">' +
          '<p class="pd-hint">记满两三次之后，周期与天数会按你实际记的算；这里填的只在开头兜个底。</p>' +
          '<div class="pd-frow"><label for="pdCycle">周期大概几天</label>' +
          '<input class="input" type="number" id="pdCycle" min="18" max="60" value="' + s.cycleLen + '"></div>' +
          '<div class="pd-frow"><label for="pdLen">通常持续几天</label>' +
          '<input class="input" type="number" id="pdLen" min="1" max="15" value="' + s.periodLen + '"></div>' +
          '</div>';
        XZ.sheet('基准', body, function (bd) {
          var cEl = bd.querySelector('#pdCycle'), lEl = bd.querySelector('#pdLen');
          var ft = bd.parentNode.querySelector('.sheet-ft');
          function save() {
            P.setSettings({ cycleLen: cEl.value, periodLen: lEl.value });
            XZ.closeSheet();
            paintAll();
            XZ.toast('基准存好了。');
          }
          if (ft) {
            ft.innerHTML = '<button type="button" class="send" id="pdSetSave">存 下</button>';
            ft.querySelector('#pdSetSave').addEventListener('click', save);
          } else {
            var b = document.createElement('button');
            b.type = 'button'; b.className = 'send pd-save-inline'; b.textContent = '存 下';
            b.addEventListener('click', save);
            bd.appendChild(b);
          }
        }, { full: false, foot: '<span></span>' });
      }

      /* ---------- 事件 ---------- */
      root.querySelector('[data-go]').addEventListener('click', function () { XZ.back('home'); });
      root.querySelector('#pdAdd').addEventListener('click', function () { openRecord(null, todayStr); });
      root.querySelector('#pdSet').addEventListener('click', openSettings);
      nudgeEl.addEventListener('click', function (e) {
        if (!e.target.closest || !e.target.closest('#pdNudgeBtn')) return;
        var c = P.stale();
        if (c) openRecord(c.id, null);
      });

      calEl.addEventListener('click', function (e) {
        var nav = e.target.closest ? e.target.closest('[data-nav]') : null;
        if (nav) {
          var n = +nav.dataset.nav;
          if (n === 0) { viewY = tp.getFullYear(); viewM = tp.getMonth(); }
          else {
            viewM += n;
            if (viewM < 0) { viewM = 11; viewY--; }
            if (viewM > 11) { viewM = 0; viewY++; }
          }
          paintCal();
          return;
        }
        var cell = e.target.closest ? e.target.closest('[data-day]') : null;
        if (!cell) return;
        var day = cell.dataset.day;
        /* 还没到的日子只读：点未来格弹个空表单，容易误记成一个不存在的开始日 */
        if (day > todayStr) { XZ.toast('还没到的日子，先不记。'); return; }
        var hit = recAt(day);
        if (hit) openRecord(hit.id, null);
        else openRecord(null, day);
      });

      listEl.addEventListener('click', function (e) {
        var row = e.target.closest ? e.target.closest('[data-id]') : null;
        if (row) openRecord(row.dataset.id, null);
      });

      paintAll();
      /* 这一页没有常驻钟、没有 document 级监听，返回 null 即无需 cleanup。 */
      return null;
    }
  };
})();
