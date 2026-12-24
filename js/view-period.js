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

  /* 某天落在哪一条已记的经期里——判定收口到内核 activeOn，
     进行中且过了推算结束日的那条也算「还没完」，跟大卡/日历同一口径 */
  function recAt(day) {
    return P.activeOn(day);
  }

  XZ.ViewPeriod = {
    mount: function (root) {
      if (XZ.featOn && !XZ.featOn('period')) { if (XZ.toast) XZ.toast('「经期记录」已关闭 · 去 设置 → 功能开关 打开'); location.hash = '#/home'; return; }
      P = XZ.Period;
      var viewY, viewM, lastDay = '';
      /* 今天与「回到这个月」一律现取（2026-11-30）：页面挂着过午夜/跨月不再停在昨天那格 */
      function syncToday() {
        var tp = P.parse(P.today());
        viewY = tp.getFullYear(); viewM = tp.getMonth(); lastDay = P.today();
      }
      syncToday();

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
      var wrapEl = root.querySelector('.pd-list-wrap');
      var addEl = root.querySelector('#pdAdd');

      function basisText() {
        var b = P.basis();
        /* 起伏大到平均值不代表任何一次时，照实把几次间隔说出来，不报一个假「平均 28 天」 */
        if (b.volatile) {
          return '最近几次间隔 ' + b.gaps.join('、') + ' 天，起伏较大；下一次按最近一次的 ' +
            b.gaps[b.gaps.length - 1] + ' 天算，前后浮动约 ' + b.fuzz + ' 天，仅供参考。';
        }
        if (!b.count) return '还没有可用的周期间隔，先按基准 ' + b.baseline + ' 天推算；记满两三次会更有参考价值。';
        if (b.count === 1) return '只参考最近 1 次间隔，预测仅供参考；前后浮动约 ' + b.fuzz + ' 天，再记几次会更稳。';
        return '按最近 ' + b.count + ' 次有效间隔推算，前后浮动约 ' + b.fuzz + ' 天。';
      }

      /* ---------- 顶部状态：一句安静的话 + 一个大数 ---------- */
      function paintHero() {
        var s = P.status(), basis = P.basis();
        var big, lead, sub;
        var rg = s.next ? P.rangeOf(s.next) : null;
        var nextTxt = s.next ? dayCN(s.next) : '—';
        if (s.kind === 'period') {
          big = '<em>' + s.dayN + '</em><span class="pd-big-u">天</span>';
          lead = '今天，第 ' + s.dayN + ' 天';
          /* 经期中也把下次说出来——这时候恰恰最想知道，别只丢一个天数。
             推算的结束日已经过去时不能说「约过去某天结束」，改成请补结束日。 */
          sub = s.over
            ? '已经第 ' + s.dayN + ' 天，还没记结束；记上之后，下次的日子才算得准。'
            : '约 ' + dayCN(s.endSp) + ' 结束；下次在 ' + dayCN(rg.lo) + ' — ' + dayCN(rg.hi) + ' 之间。';
        } else if (s.kind === 'wait') {
          if (s.days < 0) {
            /* 旧账里最近一次早过了：再拿老区间说「就是这几天」会骗人 */
            big = '<em>已过</em>';
            lead = '预计的日子过了，记一次新的吧';
            sub = '接着往下记，往后推的日子才准。';
          } else {
            big = s.days > 0
              ? '<em>' + s.days + '</em><span class="pd-big-u">天后</span>'
              : '<em>就</em><span class="pd-big-u">就是这几天</span>';
            /* 起伏大时按最近一次真实间隔说，不拿假平均数当「照从前的间隔」 */
            lead = basis.volatile ? '这几回忽长忽短，按最近一次往下望' : '照从前的间隔，就在这些天';
            sub = basis.volatile
              ? '最近几次 ' + basis.gaps.join('、') + ' 天，前后浮动约 ' + basis.fuzz + ' 天，仅供参考。'
              : '大约 ' + dayCN(rg.lo) + ' — ' + dayCN(rg.hi) + '，前后浮动几天都算准。';
          }
        } else {
          /* 空档不再塞 46px 的墨色「—」——在这种字体里会摊成一条黑色粗横杠
             （用户：「就是有黑色地方的丑」）；换成小一号浅灰细横杠，与底部占位同一档。 */
          big = '<em class="pd-big-none">—</em>';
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
          (s.next
            ? '<button type="button" class="pd-nextjump" id="pdNextJump" aria-label="在月历里看 ' + dayCN(s.next) + '">' +
              '<b>' + nextTxt + '</b><small>下次预计 ›</small></button>'
            : '<div><b class="pd-stat-none">' + nextTxt + '</b><small>下次预计</small></div>') +
          '</div>' +
          '<p class="pd-basis" id="pdBasis">' + XZ.esc(basisText()) + '</p>';
      }

      /* ---------- 进行中却早过了平均天数：提醒补结束日，不然下次推算偏早 ---------- */
      function paintNudge() {
        var c = P.stale();
        if (!c) { nudgeEl.innerHTML = ''; return; }
        nudgeEl.innerHTML =
          '<button type="button" class="pd-nudge" id="pdNudgeBtn">' +
          '<i class="pd-nd-dot" aria-hidden="true"></i>' +
          '<span>' + dayCN(c.start) + ' 那次还没记结束？点这里补上。</span>' +
          '<em aria-hidden="true">›</em></button>';
      }

      /* ---------- 月历：周一打头，实际经期实底、预测描边、今天一点 ---------- */
      function paintCal() {
        var tdy = P.today();
        var first = new Date(viewY, viewM, 1);
        var dow = (first.getDay() + 6) % 7;             // 周一＝0
        var dim = new Date(viewY, viewM + 1, 0).getDate();
        var cells = '', i, d, day, st, cls;
        for (i = 0; i < dow; i++) cells += '<i class="pd-cell blank" aria-hidden="true"></i>';
        for (d = 1; d <= dim; d++) {
          day = viewY + '-' + ('0' + (viewM + 1)).slice(-2) + '-' + ('0' + d).slice(-2);
          st = P.dayState(day);
          cls = 'pd-cell' + (st ? ' ' + st : '') + (day === tdy ? ' today' : '');
          cells += '<button type="button" class="' + cls + '" data-day="' + day + '"' +
            (day === tdy ? ' aria-current="date"' : '') +
            ' aria-label="' + day + (day === tdy ? ' 今天' : '') +
            (st === 'period' ? ' 经期' : st === 'predict' ? ' 预计' : '') + '">' +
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
        wrapEl.classList.toggle('is-empty', !rec.length);
        if (!rec.length) {
          /* 大卡已经说过「还没有记过／记下一次开始的日期」，这里不再重复一遍 */
          listEl.innerHTML = '';
          return;
        }
        var avg = P.avgCycle(), newestId = rec.length ? rec[0].id : '';
        /* rec 是倒序，rec[0] 才是日期最近的一次；别的未收尾都是老账，只标记不弹提示 */
        listEl.innerHTML = rec.map(function (c, idx) {
          var sp = P.spanOf(c);
          var older = rec[idx + 1];              // 倒序里下一条＝时间上更早的一次
          var gap = older ? P.diff(older.start, c.start) : 0;   // 距上次的间隔，恒为正
          var delta = gap ? gap - avg : 0;
          /* 偏差满两天才说，差一天是噪音；写成「晚/早」不带负号 */
          var offTxt = Math.abs(delta) >= 2
            ? '比平时' + (delta > 0 ? '晚' : '早') + Math.abs(delta) + ' 天' : '';
          var isOpen = !c.end;
          var oldOpen = isOpen && c.id !== newestId;
          /* 进行中/没收尾收成一枚小胶囊贴在标题右侧；正文里不再重复同一句。 */
          var tag = isOpen ? (oldOpen ? '没收尾' : '进行中') : '';
          var tail = c.end ? '记到 ' + dayCN(c.end) : '';
          /* 长跨度这条本身横跨好几个周期，标题已经说了「共 N 天」；
             再拿「距上次/比平时」这两个按开始日算的指标上去，读着像算错。
             这类行只报「跨度偏长 + 核对」，间隔与偏差都不摆。 */
          var parts = [];
          if (tail) parts.push(tail);
          if (!sp.long) {
            if (gap) parts.push('距上次 ' + gap + ' 天');
            if (offTxt) parts.push(offTxt);
          }
          if (c.note) parts.push(c.note);
          if (sp.long) parts.push('跨度偏长，核对下结束日');
          return '<button type="button" class="pd-row' + (oldOpen || sp.long ? ' pd-row-tip' : '') + '" data-id="' + XZ.esc(c.id) + '">' +
            '<span class="pd-row-d">' + (+sp.start.split('-')[1]) + '/' + (+sp.start.split('-')[2]) + '</span>' +
            '<span class="pd-row-m"><span class="pd-row-top"><b>' + dayCN(sp.start) + ' 起 · 共 ' + sp.days + ' 天</b>' +
            (tag ? '<i class="pd-row-tag">' + tag + '</i>' : '') +
            '</span>' +
            '<small>' + XZ.esc(parts.join(' · ')) + '</small></span>' +
            '<span class="pd-row-go">›</span></button>';
        }).join('');
      }

      function paintAction() {
        var s = P.status(), stale = P.stale(), active = recAt(P.today());
        var label = '记 一 次', mode = 'form';
        if (stale) {
          label = '补上次结束日'; mode = 'stale';
        } else if (s.kind === 'period') {
          if (active && !active.end) { label = '这次今天结束'; mode = 'end'; }
          else { label = '查看这次记录'; mode = 'view'; }
        } else if (s.kind === 'wait') {
          var rg = P.rangeOf(s.next);
          if (s.days <= 0 || (P.today() >= rg.lo && P.today() <= rg.hi)) {
            label = '这次今天来了'; mode = 'start';
          }
        }
        addEl.textContent = label;
        addEl.dataset.mode = mode;
      }

      function paintAll() { paintHero(); paintNudge(); paintCal(); paintList(); paintAction(); }

      function conflictText(chk) {
        if (!chk || !chk.conflict) return '这段日子没能记下。';
        if (chk.code === 'duplicate') return '这一天已经记过了。';
        if (chk.code === 'open-previous') return dayCN(chk.conflict.start) + ' 那次还没结束，先给它补个结束日。';
        return '这段时间和 ' + dayCN(chk.conflict.start) + ' 那次重叠了。';
      }

      function continueAfterClose(chk, start) {
        XZ.confirm({
          title: '上一次还没记结束',
          body: dayCN(chk.conflict.start) + ' 那次还在进行中。先补上结束日，再记这次开始，可以吗？',
          okText: '去补结束日', cancelText: '再想想'
        }).then(function (yes) {
          if (!yes) return;
          XZ.closeSheet();
          openRecord(chk.conflict.id, null, start);
        });
      }

      function quickStart() {
        var input = { start: P.today(), end: '', note: '' };
        var chk = P.check(input, null, true);
        if (!chk.ok) {
          if (chk.code === 'open-previous') continueAfterClose(chk, input.start);
          else XZ.toast(conflictText(chk));
          return;
        }
        if (!P.add(input)) { XZ.toast('这次没能记下，请再试一次。'); return; }
        paintAll();
        XZ.toast('记下了，这次从今天开始。');
      }

      function quickEnd() {
        var cur = recAt(P.today());
        if (!cur || cur.end) { if (cur) openRecord(cur.id, null); return; }
        if (!P.update(cur.id, { end: P.today() })) { openRecord(cur.id, null); return; }
        paintAll();
        XZ.toast('这次记全了。');
      }

      function runPrimary() {
        var mode = addEl.dataset.mode;
        if (mode === 'start') quickStart();
        else if (mode === 'end') quickEnd();
        else if (mode === 'stale') { var c = P.stale(); if (c) openRecord(c.id, null); }
        else if (mode === 'view') { var cur = recAt(P.today()); if (cur) openRecord(cur.id, null); }
        else openRecord(null, P.today());
      }

      /* ---------- 记一次 / 改一次 ----------
         id 为空＝新增；传 start 预填那天（点日历进来）。结束日留空＝还在进行中。 */
      function openRecord(id, presetDay, followStart) {
        var cur = id ? P.byId(id) : null;
        var st = P.stale();
        var nextStart = followStart || '';
        /* 过期太久的记录不该一键「就在今天结束」——那会拉出一条几十天的假经期。
           接着要记新一次时也不能一键收到今天，否则两次会重叠。 */
        var canFinish = cur && !cur.end && !nextStart && (!st || st.id !== cur.id);
        var start = cur ? cur.start : (presetDay || P.today());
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
          /* 跨度明显偏长只提示核对，不自动改数据——也许是真忘了收尾，也许真就那么长 */
          (cur && P.spanOf(cur).long
            ? '<p class="pd-longtip">这次记了 ' + P.spanOf(cur).days + ' 天，比平常长不少；结束日是不是填错了？</p>' : '') +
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
            var s = sEl.value, e = eEl.value, note = nEl.value.trim();
            if (!P.valid(s)) { XZ.toast('先选一个开始的日子。'); return; }
            if (s > P.today()) { XZ.toast('还没到的日子，先不记。'); return; }
            if (e && !P.valid(e)) { XZ.toast('结束那天填得不对。'); return; }
            if (e && e > P.today()) { XZ.toast('还没到的日子，先不记。'); return; }
            if (e && P.diff(s, e) < 0) { XZ.toast('结束那天在开始之前了。'); return; }
            if (nextStart && e && e >= nextStart) { XZ.toast('上一次的结束日要早于这次开始。'); return; }
            var input = { start: s, end: e, note: note };
            var chk = P.check(input, cur ? cur.id : null, !cur);
            if (!chk.ok) {
              if (!cur && chk.code === 'open-previous') continueAfterClose(chk, s);
              else XZ.toast(conflictText(chk));
              return;
            }
            var saved = cur ? P.update(cur.id, input) : P.add(input);
            if (!saved) { XZ.toast('这段日子没能记下，请再试一次。'); return; }
            if (nextStart && !P.add({ start: nextStart, end: '', note: '' })) {
              XZ.closeSheet(); paintAll();
              XZ.toast('上一次收好了，但新的一次没能记下；请再点一次主按钮。');
              return;
            }
            XZ.closeSheet();
            paintAll();
            XZ.toast(nextStart ? '上一次收好了，这次也记下了。' : cur ? '改好了。' : '记下了。');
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
              title: '删掉这一次？', body: '删了就找不回来了。',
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
          '<p class="pd-hint">这里填的只在开头兜个底，之后按你实际记的算。</p>' +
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
      addEl.addEventListener('click', runPrimary);
      root.querySelector('#pdSet').addEventListener('click', openSettings);
      /* 「下次预计」一点，月历直接翻到那个月——跨月预测不必自己按好几次下个月 */
      heroEl.addEventListener('click', function (e) {
        var jump = e.target.closest ? e.target.closest('#pdNextJump') : null;
        if (!jump) return;
        var next = P.status().next;
        if (!next) return;
        var tp = P.parse(next);
        viewY = tp.getFullYear(); viewM = tp.getMonth();
        paintCal();
        if (calEl.scrollIntoView) calEl.scrollIntoView({ block: 'start', behavior: 'smooth' });
      });
      nudgeEl.addEventListener('click', function (e) {
        if (!e.target.closest || !e.target.closest('#pdNudgeBtn')) return;
        var c = P.stale();
        if (c) openRecord(c.id, null);
      });

      calEl.addEventListener('click', function (e) {
        var nav = e.target.closest ? e.target.closest('[data-nav]') : null;
        if (nav) {
          var n = +nav.dataset.nav;
          if (n === 0) { syncToday(); }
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
        if (day > P.today()) { XZ.toast('还没到的日子，先不记。'); return; }
        var hit = recAt(day);
        if (hit) openRecord(hit.id, null);
        else openRecord(null, day);
      });

      listEl.addEventListener('click', function (e) {
        var row = e.target.closest ? e.target.closest('[data-id]') : null;
        if (row) openRecord(row.dataset.id, null);
      });

      paintAll();

      /* 跨午夜/跨月：页面挂着不刷时，切回前台发现「今天」变了就整页重画。
         不挂常驻钟，离开页面由路由调 cleanup 撤监听。 */
      function onVisible() {
        if (document.visibilityState !== 'visible') return;
        if (P.today() !== lastDay) { syncToday(); paintAll(); }
      }
      document.addEventListener('visibilitychange', onVisible);
      return function () { document.removeEventListener('visibilitychange', onVisible); };
    }
  };
})();
