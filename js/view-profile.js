  /* 联系人主页（#/profile）
   聊天页顶栏那枚头像点进来：这一整页只管「看这一位」。
   2026-11-19 定稿：快捷入口——
   日程（给 TA 写的，到点 TA 在聊天里提起）／状态（TA 的状态记录，按天一条一条；每日留言搬进右上角「翻日历」）／
   信件（与这一位的往来信）／存款（我的 / TA 两本余额 + 流水）／
   礼物（礼物柜，照 mochi giftbox）／外卖（这一位的点单记录，2026-11-30 补）——抽字符／抽盲盒
   2026-11-20 按用户口径搬去顶栏中间两枚圆钮（昵称页里已有，顶栏那句是重复）。
   ⚠ 音乐（一起听）2026-11-20 晚按用户口径搬回侧边栏「其他功能」，
   这排不再有「音乐」页签；播放器仍是 #/player 那一整页。
   ⚠ 抽字卡不在这排：2026-11-19 晚用户拍板「抽字卡就是在聊天里显示和使用的功能」，
   抽屉只住在聊天底栏 #cdPanel（paneCards 经 XZ.cdPaneMount 挂载），别加回来。
   点入口不换页，就地换 #pfPane 的内容；默认停在「日程」。
   零件仍旧走 muse 那套：面板、圆角、阴影只画一次（版式在 css/muse-views.css 的 .pfpage 一段）。
   改资料只有一条路：点头像／点角上那支笔（XZ.openContactEditor）。
   2026-11-18 晚用户再点两口：
   ① 面板头不写标题——入口那枚 tag 已经说了名字，再写一遍是复读
     （用户原话：「tag里已经写了日程 下面有写日程两个字」）；五块一律直入内容。
     信件那枚「去写信」胶囊 2026-11-20 晚也撤了（跟日程／状态同一形制）。
   ② 右上角日历按 日／周／月 三档翻（原来只能一天一天翻），选完段就地重画当前面板；
     2026-11-20 晚再定：五块都吃这个时间（默认今天），周／月档把整段摊开、按天分组。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  var I = {
    /* 日程：一枚图钉（TA 的日常，寻踪） */
    sched: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s6.5-5.4 6.5-10.5a6.5 6.5 0 1 0-13 0C5.5 15.6 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.4"/></svg>',
    /* 状态：一段折线（寻踪的脚印） */
    status: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 12h4l2.2-5.5 3.6 11L15.5 12h5"/></svg>',
    /* 信件：一个信封（与信箱列表共用 XZ.icon.mail，2026-11-18 统一画法） */
    mail: XZ.icon.mail,
    /* 存款：一只钱包 */
    bank: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.4" y="6" width="17.2" height="13" rx="2.4"/><path d="M16.4 12.5h.01M3.4 9.4h17.2"/></svg>',
    /* 礼物：一只礼盒 */
    gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="9.4" width="16" height="11.2" rx="1.8"/><path d="M2.8 9.4h18.4M12 9.4v11.2M12 9.2c-1.4 0-4.4-.5-4.4-2.8 0-1.5 1.1-2.4 2.3-2.4 1.7 0 2.1 2.4 2.1 5.2Zm0 0c1.4 0 4.4-.5 4.4-2.8 0-1.5-1.1-2.4-2.3-2.4-1.7 0-2.1 2.4-2.1 5.2Z"/></svg>',
    /* 外卖：一只直身打包纸袋（与聊天页底栏那枚同一画法） */
    takeout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.6 8.4h16.8v10a2 2 0 0 1-2 2H5.6a2 2 0 0 1-2-2Z"/><path d="M8.4 8.4V7.2a3.6 3.6 0 0 1 7.2 0v1.2"/><path d="M3.6 12.2h16.8"/></svg>',
    /* 铅笔：改头像、改资料 */
    pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.4 19.6h3.8L18.6 9.2a2 2 0 0 0-2.8-2.8L5.2 16.8v2.8Z"/><path d="m14.4 8 2.8 2.8"/></svg>',
    /* 小圆点：此刻状态前的那一枚 */
    dot: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="5"/></svg>',
    /* 刷新：一枚循环箭头（寻踪页那枚同款） */
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v5h-5"/></svg>',
    /* 日历：右上角那枚「翻到哪一天」 */
    cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.6" y="5" width="16.8" height="15" rx="2.2"/><path d="M8 2.8v4M16 2.8v4M3.6 10h16.8"/></svg>',
    /* 抽盲盒：一只带盖的方盒，角上一粒四角星＝隐藏款记号（共用 XZ.icon.box） */
    box: XZ.icon.box,
    /* 左右箭头：日程记录翻日期 */
    left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 6 8.5 12l6 6"/></svg>',
    right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m9.5 6 6 6-6 6"/></svg>',
    /* 心：每日留言卡右下那枚（2026-11-19 标题进卡后照参考卡补的记号） */
    heart: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M12 20.1 5.2 13a4.6 4.6 0 0 1 6.4-6.6l.4.4.4-.4a4.6 4.6 0 0 1 6.4 6.6z"/></svg>',
    /* 拖拽把手：六粒点（纪念日卡片右侧，按住上下拖排序；2026-11-21） */
    grip: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.35"/><circle cx="15" cy="6" r="1.35"/><circle cx="9" cy="12" r="1.35"/><circle cx="15" cy="12" r="1.35"/><circle cx="9" cy="18" r="1.35"/><circle cx="15" cy="18" r="1.35"/></svg>'
  };

  /* 旧回礼池 XZ.GIFT_BACK 只留兼容；自动回赠已移除，不再从这里触发。 */

  /* 从 #/profile?cid=c0 里取这一位；没带就取当前开着的那位。 */
  function cidFromHash() {
    var q = location.hash.split('?')[1] || '';
    var m = /[?&]cid=([^&]+)/.exec(q);
    return m ? decodeURIComponent(m[1]) : '';
  }

  /* 日程一条左边那格图标：**按句子稳定选一枚**（同一句话永远是同一枚，
     不做动画也不轮换）。参考图里每条前面一格圆角图标，看着不是一堆同一个记号；
     我们没有「类型」这个字段，就按句子的哈希挑——别引入新的数据。 */
  var DL_ICONS = [
    /* 图钉（就是「日程」那枚） */
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s6.5-5.4 6.5-10.5a6.5 6.5 0 1 0-13 0C5.5 15.6 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.4"/></svg>',
    /* 茶杯 */
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.6 8.6h11v5.6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M15.6 10h1.6a2.6 2.6 0 0 1 0 5.2h-1.6"/><path d="M3.6 21.4h13.6"/></svg>',
    /* 本子 */
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="4.6" y="3.4" width="14.8" height="17.2" rx="2.2"/><path d="M8.6 3.4v17.2"/></svg>',
    /* 音符 */
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="17.2" r="3"/><circle cx="17.4" cy="15" r="3"/><path d="M10 17.2V6.4l10.4-2.2V15"/></svg>',
    /* 太阳 */
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.6 5.6 7.2 7.2M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6"/></svg>',
    /* 月亮 */
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.4A8.2 8.2 0 0 1 9.6 4 8.4 8.4 0 1 0 20 14.4z"/></svg>',
    /* 叶子 */
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19.4 4.6c-8 0-13.2 3.6-13.2 9.2a4.6 4.6 0 0 0 4.6 4.6c5.6 0 8.6-5.2 8.6-13.8z"/><path d="M8.4 19.6c1.4-3.6 3.6-6.4 7.2-8.6"/></svg>',
    /* 笔 */
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.4 19.6h3.8L18.6 9.2a2 2 0 0 0-2.8-2.8L5.2 16.8v2.8Z"/><path d="m14.4 8 2.8 2.8"/></svg>'
  ];
  function dlIconOf(text) {
    var h = 0, t = String(text == null ? '' : text);
    for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 9973;
    return DL_ICONS[h % DL_ICONS.length];
  }
  /* 节标题：今天／昨天／26.11.18（只写一天，见 paneSched 的注） */
  function dayWord(k) {
    if (k === todayKey()) return '今天';
    var y = new Date(); y.setDate(y.getDate() - 1); y.setHours(0, 0, 0, 0);
    if (k === y.toDateString()) return '昨天';
    return dayStamp(Date.parse(k));
  }

  /* 日期牌：参考图那种 26.11.18 */
  function dayStamp(ts) {
    var d = ts ? new Date(ts) : new Date();
    if (!d || isNaN(d.getTime())) d = new Date();
    return String(d.getFullYear()).slice(2) + '.' +
      ('0' + (d.getMonth() + 1)).slice(-2) + '.' +
      ('0' + d.getDate()).slice(-2);
  }

  /* 今日留言的键：与 XZ.data.daily 同一副（new Date().toDateString()） */
  function todayKey() { return new Date().toDateString(); }
  function keyOf(ts) { return new Date(ts).toDateString(); }

  /* ---------- 翻日期的三档：日／周／月（右上角日历按钮，2026-11-18 补全） ----------
     view = { day, span }：day 是锚点（toDateString 键），span 是档位。
     周从周一起算，月按自然月；一段的覆盖区间都算成 [lo, hi) 毫秒。 */
  function dayAt(dayKey) {
    var d = new Date(Date.parse(dayKey));
    if (!d || isNaN(d.getTime())) d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }
  function spanRange(day, span) {
    var d0 = dayAt(day);
    if (span === 'week') {
      d0.setDate(d0.getDate() - (d0.getDay() + 6) % 7);
      var w1 = new Date(d0); w1.setDate(w1.getDate() + 7);
      return [d0.getTime(), w1.getTime()];
    }
    if (span === 'month') {
      d0.setDate(1);
      var m1 = new Date(d0); m1.setMonth(m1.getMonth() + 1);
      return [d0.getTime(), m1.getTime()];
    }
    var d1 = new Date(d0); d1.setDate(d1.getDate() + 1);
    return [d0.getTime(), d1.getTime()];
  }
  function inSpan(ts, day, span) {
    var r = spanRange(day, span);
    return ts >= r[0] && ts < r[1];
  }
  function spanNow(day, span) { return inSpan(Date.now(), day, span); }
  /* 短签（面板里「正在看 …」）：26.11.18 ／ 11.16 – 11.22 ／ 26.11 */
  function spanText(day, span) {
    var d = dayAt(day);
    if (span === 'month') return String(d.getFullYear()).slice(2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2);
    if (span === 'week') {
      var r = spanRange(day, span);
      var a = new Date(r[0]), b = new Date(r[1] - 1);
      return (a.getMonth() + 1) + '.' + a.getDate() + ' – ' + (b.getMonth() + 1) + '.' + b.getDate();
    }
    return dayStamp(d.getTime());
  }
  /* 全签（日历面板正中那枚）：带「今天／本周／本月」前缀 */
  function spanLabel(day, span) {
    var now = spanNow(day, span);
    if (span === 'month') {
      var d = dayAt(day);
      return (now ? '本月 · ' : '') + d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月';
    }
    if (span === 'week') return (now ? '本周 · ' : '') + spanText(day, span);
    return (now ? '今天 · ' : '') + spanText(day, span);
  }
  function spanStep(day, span, dir) {
    var d = dayAt(day);
    if (span === 'month') {
      /* 先落到 1 号再跨月：31 号往回跨短月会滚出去（3.31 → 3.3，还是当月） */
      d.setDate(1);
      d.setMonth(d.getMonth() + dir);
    }
    else if (span === 'week') d.setDate(d.getDate() + 7 * dir);
    else d.setDate(d.getDate() + dir);
    return d.toDateString();
  }
  function spanBackWord(span) {
    return span === 'week' ? '本周' : span === 'month' ? '本月' : '今天';
  }
  /* 2026-11-20 晚用户口径：五块都按右上角选中的时间过滤，默认只看今天；
     周／月档要把这一段的记录摊开，按天分组。rows = [{t, html}]。 */
  function spanRows(rows, view) {
    rows.sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
    var out = '', cur = '';
    rows.forEach(function (r) {
      var k = keyOf(r.t);
      if (view.span !== 'day' && k !== cur) {
        cur = k;
        out += '<div class="dl-daysub">' + XZ.esc(dayWord(k)) + '</div>';
      }
      out += r.html;
    });
    return out;
  }
  /* 面板头：回程小签＋时间段标题。
     日档写「今天／昨天／26.11.18」（与旧口径一致），周／月写「本周 …／2026 年 11 月」。 */
  function spanHead(root, h2id, backId, view) {
    var isNow = spanNow(view.day, view.span);
    if (backId) {
      var back = root.querySelector('#' + backId);
      if (back) {
        back.style.display = isNow ? 'none' : '';
        if (!isNow) back.textContent = '正在看 ' + spanText(view.day, view.span) + ' · 回到' + spanBackWord(view.span);
      }
    }
    if (h2id) {
      var h = root.querySelector('#' + h2id);
      if (h) h.textContent = view.span === 'day' ? dayWord(view.day) : spanLabel(view.day, view.span);
    }
    return isNow;
  }
  function spanEmptyWord(view) {
    if (view.span === 'week') return '这一周';
    if (view.span === 'month') return '这个月';
    return view.day === todayKey() ? '今天' : '这一天';
  }
  /* 空态：一枚纸卡（一只淡图标＋一句说明）。原先只丢一行灰字在空白里，
     面板空得像没加载完；纸卡把空也当成一块内容来收。
     文案由各面板拼好（含转义）再传进来，这里只负责壳。 */
  function emptyCard(ico, text) {
    return '<div class="pf-empty">' +
      '<span class="pf-empty-ico" aria-hidden="true">' + ico + '</span>' +
      '<p>' + text + '</p>' +
      '</div>';
  }

  /* ---------- 今日留言面板 ----------
     2026-11-19 三改起是**主要入口**：状态页那张留言卡点一下就开这一张
     （卡上不再摆表单）。回话、TA 接的那句、往日都在这面板里。
     cid 由开面板的一方给（联系人页当前这一位），回复别记到别人账上；
     文案照 2026-11-19 的口径：留言场景不用「寄」字，按钮＝「回 一 句」。 */
  XZ.openDailyMsg = function (cid) {
    cid = cid || XZ.contactId();
    var tw = XZ.taWordOf(cid);
    var body =
      '<div class="dm-hd"><span class="pf-meta" id="dmDay"></span></div>' +
      '<div class="dm-thread" id="dmThread"></div>' +
      '<div class="dm-form" id="dmForm">' +
      '<input class="input" id="dmText" maxlength="120" placeholder="回' + XZ.esc(tw) + '一句…">' +
      '<button class="pbtn" id="dmSend" type="button">回 一 句</button>' +
      '</div>' +
      '<p class="dm-stat" id="dmStat"></p>' +
      '<div class="dm-sec">往 日</div>' +
      '<div class="dm-past" id="dmPast"></div>';

    var onData = function () {};
    XZ.sheet('今 日 留 言', body, function (bd) {
      function paintPast() {
        var today = todayKey();
        var past = XZ.dailyLog(cid).filter(function (x) { return x && x.d !== today; }).reverse();
        var box = bd.querySelector('#dmPast');
        if (!past.length) { box.innerHTML = '<p class="dm-empty">还没有往日的留言。</p>'; return; }
        box.innerHTML = past.map(function (e) {
          var rows = [];
          if (e.text) rows.push('<div class="dm-row ta">' + XZ.esc(e.text) + '</div>');
          if (e.mine) rows.push('<div class="dm-row me">' + XZ.esc(e.mine) + '</div>');
          if (e.ta) rows.push('<div class="dm-row ta">' + XZ.esc(e.ta) + '</div>');
          return '<div class="dm-day"><div class="dm-day-d">' + dayStamp(e.t) + '</div>' + rows.join('') + '</div>';
        }).join('');
      }
      function paint() {
        var e = XZ.dailyEntry(todayKey(), cid);
        bd.querySelector('#dmDay').textContent = dayStamp(e.t);
        var rows = [];
        if (e.text) rows.push('<div class="dm-row ta">' + XZ.esc(e.text) + '</div>');
        if (e.mine) rows.push('<div class="dm-row me">' + XZ.esc(e.mine) + '</div>');
        if (e.ta) rows.push('<div class="dm-row ta">' + XZ.esc(e.ta) + '</div>');
        bd.querySelector('#dmThread').innerHTML = rows.join('');
        bd.querySelector('#dmForm').style.display = e.mine ? 'none' : '';
        var st = bd.querySelector('#dmStat');
        if (e.mine && e.taAt && e.taAt > Date.now()) st.textContent = tw + '约在 ' + XZ.leftText(e.taAt - Date.now()) + '后回你。';
        else if (e.mine && !e.ta) st.textContent = tw + '今天没接话。';
        else st.textContent = '';
        paintPast();
      }
      function send() {
        var inp = bd.querySelector('#dmText');
        var v = (inp.value || '').trim();
        if (!v) { XZ.toast('想好再回，空着发不出去。'); return; }
        var r = XZ.dailyReply(v, cid);
        if (!r.ok) { XZ.toast('今天已经回过了。'); paint(); return; }
        inp.value = '';
        XZ.toast('回过去了。');
        paint();
        if (r.scheduled && r.at > Date.now()) {
          setTimeout(function () { XZ.dailyTick(); }, r.at - Date.now() + 250);
        }
      }
      bd.querySelector('#dmSend').addEventListener('click', send);
      bd.querySelector('#dmText').addEventListener('keydown', function (e) {
        /* 安卓输入法选候选字那一下也会派 Enter——别把半句话当成「回一句」发出去。
           个别 WebView 把组合中的回车报成 keyCode 229，一并挡。 */
        if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send(); }
      });
      var onDataInner = function () { paint(); };
      onData = onDataInner;
      document.addEventListener('xz:data', onDataInner);
      paint();
    }, {
      onClose: function () {
        document.removeEventListener('xz:data', onData);
      }
    });
  };

  /* ---------- 七枚入口的面板 ---------- */

  /* 日程：TA 的日常（寻踪，照 mochi 的 checkin 设计）。日常是**联系人自己的**，不是我写的——
     三组字卡（在哪里／在做什么／想对你说）各抽一条拼一条日常；刷新换一条，旧的落历史账。
     2026-11-20 晚按用户给的参考图改了两处（原话「关于日程显示的效果，我想要的是图片上这样的。
     所以才让你在右上角设计切换时间的功能。我只需要每天只显示每天的数据。」）：
     ① 默认只摊**今天**（view.span === 'day'）：顶上「今天／昨天／26.11.18」一枚节标题，
        下面一条一条；切到周／月档则把这一段的记录摊开、按天分组（2026-11-20 晚再定）。
        翻日子只在**右上角那枚日历按钮**里。
     ② 一条的形制＝左边一格圆角图标（按句子稳定选一枚线图标）＋ 粗题（在做什么）
        ＋ 灰注（在哪里）＋ 想说的话 ＋ 时刻。
     原来那张「三栏卡 ＋ 刷 新」撤了（参考图上没有这么一张，而且它跟今天第一条是同一份内容）；
     刷新收成节标题右端一枚小圆钮，**只在看「今天」时露面**——它只往今天的账上添一条。 */
  function paneSched(root, cid, view) {
    root.innerHTML =
      '<button class="tf-backtoday" id="dlViewing" type="button" style="display:none"></button>' +
      /* 2026-11-21：清单收进一张白纸卡，空白才有边界（v60 段）。 */
      '<div class="pf-sheet">' +
      '<div class="dl-dayhd">' +
      '<h2 class="dl-day" id="dlDay"></h2>' +
      '<span class="pf-meta" id="dlCount"></span>' +
      '<button class="dl-refresh" id="dlRefresh" type="button" aria-label="换一条日程" title="换一条日程">' + I.refresh + '</button>' +
      '</div>' +
      '<div class="dl-hist" id="dlHist"></div>' +
      '</div>';

    function paint() {
      /* 卡：进面板先看一眼——账本还空着（第一次生成没落历史）先落一条，
         到点没更新的也先补一条（无声；带推送的自动更新归 dlTick 那一拍） */
      if (!XZ.dlLogOf(cid).length) XZ.dlRefresh(cid, false);
      var c = XZ.dlOf(cid);
      if (c.nextAt && Date.now() >= c.nextAt) XZ.dlRefresh(cid, false);

      spanHead(root, 'dlDay', 'dlViewing', view);
      /* 刷新只往今天的账上添一条：只有「日档 + 今天」才露面 */
      var isToday = view.span === 'day' && view.day === todayKey();
      root.querySelector('#dlRefresh').style.display = isToday ? '' : 'none';

      /* 选中这一段里的记录，新的在上；周／月按天分组（spanRows） */
      var rows = [];
      XZ.dlLogOf(cid).forEach(function (x) {
        if (!x || !x.t || !inSpan(x.t, view.day, view.span)) return;
        rows.push({
          t: x.t,
          html: '<div class="dl-item">' +
            '<span class="dl-ico" aria-hidden="true">' + dlIconOf(x.action || x.place || '') + '</span>' +
            '<div class="dl-main">' +
            '<b class="dl-title">' + XZ.esc(x.action || x.place || '—') + '</b>' +
            (x.place ? '<span class="dl-sub">' + XZ.esc(x.place) + '</span>' : '') +
            (x.msg ? '<span class="dl-say">“' + XZ.esc(x.msg) + '”</span>' : '') +
            '<time class="dl-time">' + XZ.hm(x.t) + '</time>' +
            '</div></div>'
        });
      });
      var box = root.querySelector('#dlHist');
      root.querySelector('#dlCount').textContent = rows.length ? '共 ' + rows.length + ' 条' : '';
      if (!rows.length) {
        box.innerHTML = emptyCard(I.sched,
          isToday ? '今天还没有日程记录。点「今天」旁边那枚小圆钮换一条。' : spanEmptyWord(view) + '没有日程记录。');
        return;
      }
      box.innerHTML = spanRows(rows, view);
    }

    /* 刷新：当着面换一条（不往聊天推——推送是自动更新那一支的事） */
    root.querySelector('#dlRefresh').addEventListener('click', function () {
      XZ.dlRefresh(cid, false);
      XZ.toast('换了一条日程。');
      paint();
    });
    root.querySelector('#dlViewing').addEventListener('click', function () {
      view.day = todayKey();
      paint();
    });

    paint();
  }

  /* 状态：这一位的**状态记录**，按天一条一行（2026-11-20 用户口径：
     「联系人的状态为什么不是每一条都保存，像日程一样显示」）。
     每一次「换 一 个」都落一条进 statusLog（core 的 XZ.rollStatus），这里按天摊开：
     默认只看今天（日档）；周／月档把这一段摊开、按天分组。
     翻日子照旧走右上角那枚日历（日／周／月三档）。
     ⚠ 每日留言不再占这一页（用户 2026-11-20「移动到切换日期的功能里」）——
       它在日历面板里，跟着选中的那一天一起看。 */
  function paneStatus(root, cid, view) {
    root.innerHTML =
      '<button class="tf-backtoday" id="stViewing" type="button" style="display:none"></button>' +
      '<div class="pf-sheet">' +
      '<div class="dl-dayhd">' +
      '<h2 class="dl-day" id="stDay"></h2>' +
      '<span class="pf-meta" id="stCount"></span>' +
      '<button class="dl-refresh" id="pfRoll" type="button" aria-label="换一个状态" title="换一个状态">' + I.refresh + '</button>' +
      '</div>' +
      '<div class="dl-hist" id="stHist"></div>' +
      '</div>';

    function paint() {
      var isToday = spanHead(root, 'stDay', 'stViewing', view) && view.span === 'day';
      /* 2026-11-20 用户口径：换状态那枚钮跟日程那枚一样，收在节标题右端，
         不再贴在头像底下——只有「日档 + 今天」才露面（它只往今天添一条）。 */
      root.querySelector('#pfRoll').style.display = isToday ? '' : 'none';

      /* 选中这一段里的状态记录，新的在上；周／月按天分组 */
      var rows = [];
      XZ.statusLogOf(cid).forEach(function (x) {
        if (!x || !x.t || !inSpan(x.t, view.day, view.span)) return;
        rows.push({
          t: x.t,
          html: '<div class="dl-item">' +
            '<span class="dl-ico" aria-hidden="true">' + I.status + '</span>' +
            '<div class="dl-main">' +
            '<b class="dl-title">' + XZ.esc(x.text) + '</b>' +
            '<time class="dl-time">' + XZ.hm(x.t) + '</time>' +
            '</div></div>'
        });
      });
      var box = root.querySelector('#stHist');
      root.querySelector('#stCount').textContent = rows.length ? '共 ' + rows.length + ' 条' : '';
      if (!rows.length) {
        box.innerHTML = emptyCard(I.status,
          isToday ? '今天还没有换过状态。点「今天」旁边那枚小圆钮抽一张。' : spanEmptyWord(view) + '没有状态记录。');
        return;
      }
      box.innerHTML = spanRows(rows, view);
    }

    root.querySelector('#stViewing').addEventListener('click', function () {
      view.day = todayKey();
      paint();
    });

    /* 换一个：抽一张状态钉在这一位身上（落进状态的历史账）。库里空着就不硬抽。 */
    root.querySelector('#pfRoll').addEventListener('click', function () {
      if (!XZ.miscPool('status', cid).length) {
        XZ.toast('现在抽不出状态：系统预设关掉了，自己的两本书里也没有卡。');
        return;
      }
      XZ.rollStatus(cid);
    });

    paint();
  }

  /* 信件：与日程／状态同一个形制（2026-11-20 用户口径：「点击信件也不应该显示圈起来
     的地方，应该和其他页面一样，视觉统一」）——顶上不再单摆「去写信」胶囊、也不再把
     今天那封摊成一张大纸卡；只留一枚时间节标题 ＋ 一条一条的清单。
     写信的入口仍在抽屉「信箱」（#/letter），这一页只负责看往来。
     账本还是 data.letters 那一本，这里只滤出这一位的；点一条开读信页。
     2026-11-20 晚：五块都吃右上角选中的时间（默认今天），周／月按天分组。 */
  function paneLetter(root, cid, view) {
    root.innerHTML =
      '<button class="tf-backtoday" id="ltViewing" type="button" style="display:none"></button>' +
      '<div class="pf-sheet">' +
      '<div class="dl-dayhd">' +
      '<h2 class="dl-day" id="ltDay"></h2>' +
      '<span class="pf-meta" id="ltCount"></span>' +
      '</div>' +
      '<div class="lt-list" id="ltList"></div>' +
      '</div>';

    function paint() {
      /* 2026-11-21 起面板头只剩时间一枚大标题，跟日程／状态／礼物同一形制——
         原先「往来信 ＋ 右侧小字今天」两截，小字那枚又小又飘；而且「往来信」
         跟页签「信件」是复读（见文件头那条口径）。 */
      spanHead(root, 'ltDay', 'ltViewing', view);

      var all = XZ.letters().filter(function (l) { return l && XZ.letterCid(l) === cid; });
      var rows = [];
      all.forEach(function (l) {
        if (!l.t || !inSpan(l.t, view.day, view.span)) return;
        var mine = l.from === 'me';
        var head2 = mine ? '我寄出的' : (l.kind === 'proactive' ? XZ.taWordOf(cid) + '主动写来的' : XZ.taWordOf(cid) + '回的');
        var sub = (l.text || '').trim() || '（' + (l.cards || []).length + ' 张字卡）';
        /* 行里只写时刻：日档下面板头已经写了日子（今天／26.11.18），
           周／月档由 spanRows 的按天节标题交代——再写一遍日期是复读。 */
        rows.push({
          t: l.t,
          html: '<button class="lt-item" data-id="' + XZ.esc(l.id || '') + '" type="button">' +
            '<span class="lt-ico" aria-hidden="true">' + I.mail + '</span>' +
            '<span class="lt-row">' +
            '<b class="lt-tt">' + XZ.esc(head2) + '</b>' +
            '<span class="lt-sub">' + XZ.esc(sub) + '</span>' +
            '<time class="lt-tm">' + XZ.hm(l.t) + '</time>' +
            '</span></button>'
        });
      });

      var hist = root.querySelector('#ltList');
      root.querySelector('#ltCount').textContent = rows.length ? '共 ' + rows.length + ' 封' : '';
      if (!rows.length) {
        hist.innerHTML = emptyCard(I.mail,
          !all.length
            ? '还没通过信。抽屉「信箱」里写一封，' + XZ.esc(XZ.taWordOf(cid)) + '会回。'
            : spanEmptyWord(view) + '没有往来信。');
        return;
      }
      hist.innerHTML = spanRows(rows, view);
    }
    function openOne(id) {
      var l = XZ.letters().filter(function (x) { return x && x.id === id; })[0];
      if (!l || !XZ.openLetterSheet) return;
      XZ.openLetterSheet(l, {
        onRead: paint,
        onDelete: paint,
        /* 读完就能回：把稿纸指给这一位，跳去写信页落笔（聊天里当面摊开同一口径） */
        onReply: function (m) {
          XZ.pendingCompose = XZ.letterCid(m);
          XZ.pendingReplyTo = m.id;
          if (XZ.go) XZ.go('letter');
        }
      });
    }
    root.querySelector('#ltList').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.lt-item') : null;
      if (!b || !b.dataset.id) return;
      openOne(b.dataset.id);
    });
    root.querySelector('#ltViewing').addEventListener('click', function () {
      view.day = todayKey();
      paint();
    });
    paint();
  }

  /* 存款：我 + 这位联系人两本余额 + 这本聊天里的红包流水。
     账本按人一本（settings.rpWalletByCid[cid]，单位分）。 */
  function paneBank(root, cid, view) {
    root.innerHTML =
      '<button class="tf-backtoday" id="bkV" type="button" style="display:none"></button>' +
      '<div class="bank-hero">' +
      '<div class="bank-card"><span class="bank-l">我 的</span><b class="bank-n" id="bkMy"></b></div>' +
      '<div class="bank-card"><span class="bank-l" id="bkTaL"></span><b class="bank-n" id="bkTa"></b></div>' +
      '</div>' +
      '<div class="dl-dayhd">' +
      '<h2 class="dl-day" id="bkDay"></h2>' +
      '<span class="pf-meta" id="bkCount"></span>' +
      '</div>' +
      '<div class="rp-list" id="bkList"></div>';

    function paint() {
      if (XZ.rpSweep() && XZ.touch) XZ.touch();
      var w = XZ.rpWallet(cid);
      /* 数目＋「元」分两截：元收小一档、整行不断行——不然大额会把「元」挤到下一行。
         标题跟礼物／日程同一形制：一枚时间大标题，「流水」不写（页签已是「存款」）。 */
      root.querySelector('#bkMy').innerHTML =
        '<span class="v">' + XZ.esc(XZ.rpNum(w.my)) + '</span><span class="u">元</span>';
      root.querySelector('#bkTaL').textContent = XZ.contactName(cid) + ' 的';
      root.querySelector('#bkTa').innerHTML =
        '<span class="v">' + XZ.esc(XZ.rpNum(w.ta)) + '</span><span class="u">元</span>';

      spanHead(root, 'bkDay', 'bkV', view);

      /* 流水跟右上角选中的时间走（余额是资产，不随时间变） */
      var all = (XZ.data.chats[cid] && XZ.data.chats[cid].msgs || []).filter(function (m) {
        return m && m.kind === 'rp' && m.rp;
      });
      var ST = { pending: '待领取', claimed: '已领取', expired: '已过期 · 退回' };
      var rows = [];
      all.forEach(function (m) {
        var t = m.rp.ts || m.t;
        if (!t || !inSpan(t, view.day, view.span)) return;
        var mine = m.from === 'me';
        var stKey = m.rp.status || 'pending';
        /* 与信件同一口径：行里只写时刻，日子由面板头／按天节标题交代。
           账本式：谁＋状态在左，金额带正负符号靠右，时刻压在金额下面。 */
        rows.push({
          t: t,
          html: '<div class="rp-item">' +
            '<div class="rp-main">' +
            '<span class="rp-who">' + (mine ? '我发出' : XZ.esc(XZ.contactName(cid)) + '发来') + '</span>' +
            '<span class="rp-st ' + XZ.esc(stKey) + '">' + XZ.esc(ST[stKey] || '') + '</span>' +
            '</div>' +
            '<b class="rp-fen ' + (mine ? 'out' : 'in') + '">' + (mine ? '−' : '+') +
            XZ.rpNum(m.rp.fen || 0) + '<i>元</i></b>' +
            '<time class="rp-t">' + XZ.hm(t) + '</time>' +
            '</div>'
        });
      });
      var box = root.querySelector('#bkList');
      root.querySelector('#bkCount').textContent = rows.length ? '共 ' + rows.length + ' 笔' : '';
      box.classList.toggle('is-empty', !rows.length);
      if (!rows.length) {
        box.innerHTML = emptyCard(I.bank,
          !all.length
            ? '还没有红包往来。聊天页底栏那枚红包发一笔，这里就有了。'
            : spanEmptyWord(view) + '没有红包流水。');
        return;
      }
      box.innerHTML = spanRows(rows, view);
    }
    root.querySelector('#bkV').addEventListener('click', function () {
      view.day = todayKey();
      paint();
    });
    paint();
  }

  /* 礼物柜（礼物屋的册子，照 mochi giftbox 的形制）：收到 / 送出两册 + 心意留言 + 回礼。 */
  function paneGift(root, cid, view) {
    /* 页签记在 view 上（2026-12-01）：xz:data 一来整块面板重画，记模块层会丢，
       记这里重画后还落回原来那一侧。须在 innerHTML 之前取——模板要用它落 sel。 */
    var tab = view.gbTab || 'out';
    root.innerHTML =
      '<button class="tf-backtoday" id="gbViewing" type="button" style="display:none"></button>' +
      '<div class="gb-hero">' +
      '<div class="gb-stat"><b id="gbIn">0</b><span>' + XZ.esc(XZ.taWordOf(cid)) + '送我的</span></div>' +
      '<div class="gb-stat"><b id="gbOut">0</b><span>我送' + XZ.esc(XZ.taWordOf(cid)) + '的</span></div>' +
      '</div>' +
      '<div class="gb-tabs">' +
      '<button class="gb-tab' + (tab === 'out' ? ' sel' : '') + '" data-k="out" type="button">我送的</button>' +
      '<button class="gb-tab' + (tab === 'in' ? ' sel' : '') + '" data-k="in" type="button">' + XZ.esc(XZ.taWordOf(cid)) + '送的</button>' +
      '</div>' +
      '<div class="dl-dayhd"><h2 class="dl-day" id="gbDay"></h2><span class="pf-meta" id="gbCount"></span></div>' +
      '<div class="gb-grid" id="gbGrid"></div>';

    function paint() {
      spanHead(root, 'gbDay', 'gbViewing', view);
      var all = XZ.giftsOf(cid);
      root.querySelector('#gbIn').textContent = all.filter(function (x) { return x.side === 'in'; }).length;
      root.querySelector('#gbOut').textContent = all.filter(function (x) { return x.side === 'out'; }).length;

      /* 礼物记录跟右上角选中的时间走；总数仍是全部（资产不看时间） */
      var rows = [];
      all.forEach(function (x) {
        if (x.side !== tab || !x.t || !inSpan(x.t, view.day, view.span)) return;
        var from = x.side === 'in' ? XZ.esc(XZ.taWordOf(cid)) + ' 送我' : '我 送 ' + XZ.esc(XZ.taWordOf(cid));
        rows.push({
          t: x.t,
          html: '<button class="gb-card" data-id="' + XZ.esc(x.id) + '" type="button">' +
            '<span class="gb-emoji">' + XZ.esc(x.emoji) + '</span>' +
            '<span class="gb-name">' + XZ.esc(x.name) + '</span>' +
            (x.price ? '<span class="gb-price">' + XZ.rpFen(x.price) + '</span>' : '') +
            '<span class="gb-wish">' + XZ.esc(x.wish ? '“' + x.wish + '”' : '') + '</span>' +
            '<span class="gb-meta">' + XZ.esc(from) + ' · ' + XZ.hm(x.t) + '</span>' +
            '</button>'
        });
      });
      var grid = root.querySelector('#gbGrid');
      root.querySelector('#gbCount').textContent = rows.length ? '共 ' + rows.length + ' 件' : '';
      if (!rows.length) {
        grid.innerHTML = emptyCard(I.gift,
          all.filter(function (x) { return x.side === tab; }).length
            ? spanEmptyWord(view) + '没有礼物记录。'
            : (tab === 'out' ? '还没送过。' : XZ.esc(XZ.taWordOf(cid)) + '还没送过你东西。'));
        return;
      }
      grid.innerHTML = spanRows(rows, view);
    }
    root.querySelector('#gbViewing').addEventListener('click', function () {
      view.day = todayKey();
      paint();
    });
    root.querySelector('.gb-tabs').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.gb-tab') : null;
      if (!b) return;
      tab = b.dataset.k;
      view.gbTab = tab;
      root.querySelectorAll('.gb-tab').forEach(function (t) { t.classList.toggle('sel', t === b); });
      paint();
    });

    /* 送礼 / 记一件入口已撤（2026-11-28 用户口径）；送礼仍走聊天页礼物屋。 */

    /* 卡片点开：详情弹层——心意留言、上面的对话（双方都能追）、删这件 */
    root.querySelector('#gbGrid').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.gb-card') : null;
      if (!b) return;
      var e = XZ.giftsOf(cid).filter(function (x) { return x && x.id === b.dataset.id; })[0];
      if (!e) return;
      var body =
        '<div class="gb-detail">' +
        '<span class="gb-detail-emoji">' + XZ.esc(e.emoji) + '</span>' +
        '<b class="gb-detail-name">' + XZ.esc(e.name) + '</b>' +
        (e.price ? '<span class="gb-detail-price">' + XZ.rpFen(e.price) + '</span>' : '') +
        '<p class="gb-detail-wish">' + XZ.esc(e.wish ? '“' + e.wish + '”' : '没写心意。') + '</p>' +
        '<span class="gb-detail-meta">' + dayStamp(e.t) + '</span>' +
        '</div>' +
        '<div class="dm-sec">这件上的话</div>' +
        '<div class="dm-thread" id="gdReps"></div>' +
        '<div class="dm-form"><input class="input" id="gdText" maxlength="60" placeholder="再说一句…">' +
        '<button class="pbtn" id="gdSend" type="button">说</button></div>' +
        '<button class="pbtn ghost wide" id="gdDel" type="button">把这件从柜子里拿走</button>';
      XZ.sheet('礼 物', body, function (bd) {
        function paintReps() {
          bd.querySelector('#gdReps').innerHTML = (e.replies || []).map(function (r) {
            var who = r.who === 'me' ? '我' : XZ.taWordOf(cid);
            return '<div class="dm-row ' + (r.who === 'me' ? 'me' : 'ta') + '">' + XZ.esc(who + '：' + r.text) + '</div>';
          }).join('') || '<p class="dm-empty">还没说过来话。</p>';
        }
        bd.querySelector('#gdSend').addEventListener('click', function () {
          var inp = bd.querySelector('#gdText');
          var v = (inp.value || '').trim();
          if (!v) { XZ.toast('想好再说。'); return; }
          XZ.giftReply(cid, e.id, 'me', v);
          /* 我追的一句也落进聊天（TA 收礼回话那路同款，不建卡片） */
          XZ.push('me', '（关于「' + e.name + '」）' + v, null, cid);
          inp.value = '';
          paintReps();
        });
        bd.querySelector('#gdDel').addEventListener('click', function () {
          XZ.giftDel(cid, e.id);
          XZ.toast('拿走了。');
          paint();
        });
        paintReps();
      });
    });
    paint();
  }

  /* 外卖记录（2026-11-30，用户报「联系人主页缺少外卖记录」；2026-12-01 补上「我点的／TA请的」
     两枚页签，与礼物柜同一套 .gb-tabs 形制）：
     账本本来就是 data.takeout[cid]（跟聊天页「订单」同一本，不另存一份），
     这里只做**这一位的账**：我点的与 TA 请的分两数、两页签，下面按右上角选中的时间摊订单。
     一单一行纸卡，沿用聊天页订单那套 .wm-hord 行语言（店名／状态／时刻 → 菜名 → 金额与去向），
     把那几枚按钮（详情／再来一单）摘掉——这是记录页，点单仍在聊天页底栏。 */
  function paneTakeout(root, cid, view) {
    var tw = XZ.taWordOf(cid);
    /* 页签记在 view 上：xz:data 重画后还落回原来那一侧（与礼物柜同款，见 paneGift）。
       须在 innerHTML 之前取——模板要用它落 sel。 */
    var tab = view.wmTab || 'out';
    root.innerHTML =
      '<button class="tf-backtoday" id="wmViewing" type="button" style="display:none"></button>' +
      '<div class="gb-hero">' +
      '<div class="gb-stat"><b id="wmMine">0</b><span>我点的</span></div>' +
      '<div class="gb-stat"><b id="wmTa">0</b><span>' + XZ.esc(tw) + '请的</span></div>' +
      '</div>' +
      '<div class="gb-tabs">' +
      '<button class="gb-tab' + (tab === 'out' ? ' sel' : '') + '" data-k="out" type="button">我点的</button>' +
      '<button class="gb-tab' + (tab === 'in' ? ' sel' : '') + '" data-k="in" type="button">' + XZ.esc(tw) + '请的</button>' +
      '</div>' +
      '<div class="dl-dayhd"><h2 class="dl-day" id="wmDay"></h2><span class="pf-meta" id="wmCount"></span></div>' +
      '<div class="wm-hist" id="wmList"></div>';

    var ST = { placed: '接单中', accepted: '已接单', onway: '在路上', arrived: '已送到' };

    function paint() {
      spanHead(root, 'wmDay', 'wmViewing', view);
      var all = XZ.takeoutOf(cid) || [];
      root.querySelector('#wmMine').textContent = all.filter(function (o) { return o && o.by !== 'ta'; }).length;
      root.querySelector('#wmTa').textContent = all.filter(function (o) { return o && o.by === 'ta'; }).length;

      var rows = [];
      all.forEach(function (o) {
        if (!o || !o.id) return;
        if ((o.by === 'ta') !== (tab === 'in')) return;
        var t = o.placedAt || 0;
        if (!t || !inSpan(t, view.day, view.span)) return;
        var st = XZ.takeoutStatusAt(o);
        var tone = XZ.takeoutTone(o.shopId);
        var names = (o.items || []).map(function (it) {
          return XZ.esc(it.name || '一份') + ' ×' + Math.max(1, Math.round(it.qty || 1));
        }).join('、');
        var dest = o.to === 'me' ? '送到你这边' : '送到' + XZ.esc(tw) + '那边';
        if (o.by === 'ta') dest += ' · ' + XZ.esc(tw) + ' 请你';
        rows.push({
          t: t,
          html: '<div class="wm-hord" style="--shop-ink:' + tone.ink + ';--shop-soft:' + tone.soft +
            ';--shop-line:' + tone.line + '">' +
            '<div class="wm-hhd"><b>' + XZ.esc(o.shop || '外卖') + '</b>' +
            '<span>' + XZ.esc(ST[st] || '接单中') + '</span><time>' + XZ.hm(t) + '</time></div>' +
            '<p class="wm-hitems">' + (names || '一单外卖') + '</p>' +
            '<div class="wm-hft"><span>' + XZ.rpFen(o.fen || 0) + ' · ' + XZ.esc(dest) + '</span></div>' +
            '</div>'
        });
      });

      var box = root.querySelector('#wmList');
      root.querySelector('#wmCount').textContent = rows.length ? '共 ' + rows.length + ' 单' : '';
      if (!rows.length) {
        var sideCount = all.filter(function (o) { return o && (o.by === 'ta') === (tab === 'in'); }).length;
        box.innerHTML = emptyCard(I.takeout,
          sideCount
            ? spanEmptyWord(view) + '没有外卖记录。'
            : (tab === 'out'
              ? '你还没点过外卖。聊天页底栏那枚外卖点一顿，这里就有了。'
              : XZ.esc(tw) + '还没请过你。'));
        return;
      }
      box.innerHTML = spanRows(rows, view);
    }
    root.querySelector('#wmViewing').addEventListener('click', function () {
      view.day = todayKey();
      paint();
    });
    root.querySelector('.gb-tabs').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.gb-tab') : null;
      if (!b) return;
      tab = b.dataset.k;
      view.wmTab = tab;
      root.querySelectorAll('.gb-tab').forEach(function (t) { t.classList.toggle('sel', t === b); });
      paint();
    });
    paint();
  }

  /* ---------- 字卡抽屉（本体；只挂在聊天底栏 #cdPanel，经 XZ.cdPaneMount 挂载） ----------
     2026-11-19 晚用户口径：「抽字卡就是在聊天里显示和使用的功能」——抽屉不在联系人页摆页签，
     这一份 paneCards 只有聊天底栏一个家。只留一件事：
       · 随机抽取四屉 × 两种模式（照表情包【想收到】同一套，XZ.cdDraw 唯一入口）：
         想收到的／正在想的／没说出口的／秘密——四屉 2026-11-21 起同一口池子＝
         字卡库「公用＋专属」两本书的主字卡（XZ.pool('main')；用户圈四枚 chip 口径
         「应该都是从字卡库的【公用字卡】和【专属字卡】里抽取」，原三本主题册退役不再当池子）——
         我自己抽＝800ms 短拍；请 TA 抽＝静候 3 秒＋答应概率
         XZ.CD_OK_PCT（拒绝只落回话，不落账、不消费冷却）；四屉各一本 10 分钟冷却、
         整屉覆盖、跨屉去重。抽到的卡点一张直接发进聊天——联系人页不许调聊天页的
         reply()（三页红线），TA 的回话走 core 的 XZ.cardReplyLater（延迟照
         settings.replyMin~replyMax，落账走 asSpeak 那套）。
       ⚠ 2026-11-21 用户圈图口径：「不需要显示我圈起来的部分，我只需要可以抽顶部的
       四个部分」——原先的翻库视图（公用/专属、搜索框、分组 chips、整本卡列表、
       「翻回自己的库」）整块撤下，抽屉只摆四屉 + 当前那一屉的内容。
     读写只走 XZ.*（cdDrawOf / cdPoolOf / cdDraw），页面间不互相调函数。
     状态记在模块层（cdPane）：换页签／离开页面＝静候中那屉不要了（timer 里查 .cd-pane
     还在不在），冷却是「抽完才起算」的绝对时刻，不吃这个亏。 */
  var cdPane = { view: '' };
  var cdPaneBusy = false, cdPaneMode = 'ta', cdPaneRefuse = false, cdPaneTimer = 0;

  function paneCards(root, cid) {
    function defOf(k) {
      var d = null;
      (XZ.CD_DRAWS || []).forEach(function (x) { if (x.k === k) d = x; });
      return d;
    }
    function firstKey() {
      var first = (XZ.CD_DRAWS || [])[0];
      return first ? first.k : '';
    }
    function coolLeft(k) {
      var at = XZ.cdDrawAt ? XZ.cdDrawAt(cid, k) : 0;
      return at ? at + (XZ.CD_DRAW_COOL || 6e5) - Date.now() : 0;
    }
    function coolSay(ms) {
      var s = Math.ceil(ms / 1000);
      var m = Math.floor(s / 60);
      s = s % 60;
      return m > 0 ? m + ' 分 ' + s + ' 秒' : s + ' 秒';
    }
    /* 点「随手抽几张」＝只开抽屉视图（不抽）；抽不抽由屉里两枚模式钮说了算。 */
    function tryDraw(k) {
      if (!k || cdPaneBusy) return;
      if (cdPane.view !== k) cdPaneRefuse = false;
      cdPane.view = k;
      paint();
    }
    function ask(kind, mode) {
      if (cdPaneBusy) return;
      var def = defOf(kind);
      if (!def) return;
      cdPaneRefuse = false;
      if (coolLeft(kind) > 0) { paint(); return; }
      if (!XZ.cdPoolOf(def).length) { paint(); return; }
      cdPaneMode = mode === 'me' ? 'me' : 'ta';
      cdPaneBusy = true;
      paint(); /* cdPaneBusy 时正文＝等待块（文案随模式走） */
      cdPaneTimer = setTimeout(function () {
        cdPaneTimer = 0;
        cdPaneBusy = false;
        /* 人走了（翻去别的页签／离开这一页）＝这屉不要了：不落账、不消费冷却。 */
        if (!root.isConnected || !root.querySelector('.cd-pane') || cdPane.view !== kind) return;
        if (cdPaneMode === 'ta') {
          /* 请 TA 抽：答应有概率——拒绝只落回话，不抽、不消费冷却。 */
          var pct = Math.max(0, Math.min(100, Math.round(+XZ.CD_OK_PCT || 0) || 0));
          if (!(Math.random() * 100 < pct)) {
            cdPaneRefuse = true;
            paint();
            XZ.toast('「' + XZ.contactName(cid) + '」这次没有答应');
            return;
          }
        }
        XZ.cdDraw(cid, kind, cdPaneMode);
        paint();
      }, cdPaneMode === 'me' ? 800 : 3000);
    }
    function wireAsk(box, kind) {
      box.querySelectorAll('[data-cdact]').forEach(function (b) {
        b.addEventListener('click', function () { ask(kind, b.dataset.cdact); });
      });
    }
    function send(t) {
      if (!t) return;
      XZ.push('me', t, null, cid);
      XZ.touch();
      /* 回话分两路：挂在**聊天壳**里（#cdPanel，paneCards 现在唯一的家）就走聊天页
         自己的 reply()（XZ.cxReply——正在输入／已读不回那一整套形态）；
         别的挂点兜底走 core 的 XZ.cardReplyLater（保底必回一句）。 */
      if (XZ.view === 'chuanxun' && XZ.cxReply) XZ.cxReply(false);
      else if (XZ.cardReplyLater) XZ.cardReplyLater(cid);
      XZ.toast('已发进聊天');
      paint();
    }
    function goLib() {
      /* 抽屉不再分「当前是哪本书」，空池指路直接落字卡库（默认公用·主字卡，页内可切专属）。 */
      location.hash = '#/cards?cat=' + encodeURIComponent('主字卡');
    }
    function actRow(kind) {
      return '<div class="stk-wrow">' +
        '<button class="stk-go" type="button" data-cdact="me"' +
        ' title="当场随机抽 2~10 张，整屉覆盖上一回">我自己抽一屉</button>' +
        '<button class="stk-go" type="button" data-cdact="ta"' +
        ' title="向 TA 申请让 TA 给你抽；TA 可能答应，也可能这次先不答应">请 ' +
        XZ.esc(XZ.taWordOf(cid)) + ' 抽一屉</button>' +
        '</div>';
    }
    function paintShelf(box, kind) {
      var def = defOf(kind);
      if (!def) {
        var fk = firstKey();
        cdPane.view = fk;
        if (fk && fk !== kind) paint();
        return;
      }
      var body = box.querySelector('.cd-body');
      if (!body) return;
      var name = XZ.esc(XZ.contactName(cid));
      var cap = '<div class="cd-sh-cap">「' + name + '」 · ' + XZ.esc(def.n) + '</div>';
      if (cdPaneBusy) {
        /* 等待块：请 TA 抽＝静候 3 秒；我自己抽＝洗一洗的短拍。 */
        body.innerHTML = cap + '<div class="stk-wait">' +
          '<span class="stk-wdots" aria-hidden="true"><i></i><i></i><i></i></span>' +
          (cdPaneMode === 'me'
            ? '<p>正在随机为你抽取…</p><span>洗一洗，马上就好</span>'
            : '<p>「' + name + '」正在随机为你抽取中…</p>' +
              '<span>静候 3 秒 · ' + XZ.esc(XZ.taWordOf(cid)) + ' 这就去挑' + XZ.esc(def.n) + '</span>') +
          '</div>';
        return;
      }
      if (cdPaneRefuse) {
        body.innerHTML = cap + '<div class="stk-empty stk-refuse">' +
          '<p>「' + name + '」想了想，这次先没答应。</p>' +
          '<span>可以再求一次，或者自己抽一屉——点头不点头的分寸在 ' + XZ.esc(XZ.taWordOf(cid)) + '。</span>' +
          '<div class="stk-wrow">' +
          '<button class="stk-go" type="button" data-cdact="ta">再求一次</button>' +
          '<button class="stk-go" type="button" data-cdact="me">我自己抽</button>' +
          '</div></div>';
        wireAsk(body, kind);
        return;
      }
      var rec = (XZ.cdDrawOf ? XZ.cdDrawOf(cid)[kind] : null) || { cards: [], at: 0, by: '' };
      var cards = rec.cards || [];
      var left = coolLeft(kind);
      var poolN = XZ.cdPoolOf ? XZ.cdPoolOf(def).length : 0;
      if (cards.length) {
        var byTxt = rec.by === 'me' ? '我抽的' : XZ.taWordOf(cid) + ' 抽的';
        var d = rec.at ? new Date(rec.at) : null;
        body.innerHTML = cap +
          '<div class="cd-grp">' +
          cards.map(function (t) {
            return '<button class="cd-card" type="button" data-t="' + XZ.esc(t) + '">' + XZ.esc(t) + '</button>';
          }).join('') +
          '</div>' +
          '<div class="stk-wfoot"><span>上次抽取：' +
          (d ? (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 ' + XZ.hm(rec.at) : '') +
          ' · ' + XZ.esc(byTxt) +
          (left > 0 ? ' · ' + coolSay(left) + '后能再抽' : '') +
          '</span></div>' +
          (left > 0 || !poolN ? '' : actRow(kind));
        body.querySelectorAll('.cd-card[data-t]').forEach(function (b) {
          b.addEventListener('click', function () { send(b.dataset.t); });
        });
        wireAsk(body, kind);
      } else {
        var e1, e2, ebtn = '';
        if (!poolN) {
          /* 四屉同一口池子（2026-11-21）：空态不再分「哪本册子」——统一指路两本书 */
          e1 = '字卡库里还没有能抽的主字卡。';
          e2 = '往字卡库「公用」或「专属」两本书里添几句主字卡，才有得为你挑。';
          ebtn = '<button class="stk-go" type="button" data-act="cd-lib">去字卡库</button>';
        } else {
          e1 = '这一屉还没抽过。';
          e2 = '自己抽一屉当场就好；请 ' + XZ.esc(XZ.taWordOf(cid)) + ' 抽要静候 3 秒，' +
            XZ.esc(XZ.taWordOf(cid)) + ' 可能答应、也可能这次先不答应。每抽完冷却 10 分钟，新的一屉盖过旧的。';
        }
        body.innerHTML = cap + '<div class="stk-empty"><p>' + e1 + '</p><span>' + e2 + '</span>' + ebtn + '</div>' +
          (!poolN ? '' : actRow(kind));
        body.querySelectorAll('[data-act="cd-lib"]').forEach(function (b) {
          b.addEventListener('click', goLib);
        });
        wireAsk(body, kind);
      }
    }
    function paint() {
      if (!root.isConnected) return;
      /* 2026-11-21 用户圈图口径：只留顶部四屉，翻库那套（书／搜索／分组／整本卡列表）整块撤下。
         打开面板先落在第一屉（还没抽过＝空态提示），之后停在上次看的那一屉。 */
      if (!defOf(cdPane.view)) cdPane.view = firstKey();
      /* 抽控行（2026-11-19 三改口径「省略重复的字、并列一行」）：行头一枚小注
         「随手抽几张」，四枚短 chip 只留各自的差别（def.s）——
         ⚠ 别改回「四枚各写全一句」那版，占半屏全是重复的字。 */
      var draws = (XZ.CD_DRAWS || []).map(function (x) {
        return '<button class="stk-draw' + (cdPane.view === x.k ? ' on' : '') + '" type="button"' +
          ' data-act="cd-draw" data-kind="' + XZ.esc(x.k) + '"' +
          ' title="随机抽 2~10 张 · 抽不抽、谁抽，点开这一屉再说">' + XZ.esc(x.s || x.n) + '</button>';
      }).join('');
      root.innerHTML =
        '<div class="cd-pane">' +
        '<div class="cd-acts"><span class="cd-acts-t">随手抽几张</span>' + draws + '</div>' +
        '<div class="cd-body"></div>' +
        '</div>';
      var box = root.querySelector('.cd-pane');
      if (cdPane.view) paintShelf(box, cdPane.view);
      box.querySelectorAll('[data-act="cd-draw"]').forEach(function (b) {
        b.addEventListener('click', function () { tryDraw(b.dataset.kind); });
      });
    }
    paint();
  }
  /* 聊天底栏「抽字卡」面板的挂载钩子（2026-11-19 晚用户拍板「抽字卡就是在聊天里
     显示和使用的功能」）：面板壳在 view-chuanxun（#cdPanel），本体仍是这一份
     paneCards——只暴露挂载点，不复制实现。联系人页不再摆「字卡」页签
     （中午曾错放进快捷入口，当晚删除；root 卸载即安全断抽）。 */
  XZ.cdPaneMount = paneCards;


  XZ.ViewProfile = {
    mount: function (root) {
      var c0 = XZ.contact(cidFromHash() || XZ.contactId());
      if (!c0) { location.hash = '#/home'; return; }
      var cid = c0.id;

      /* 五枚（2026-11-19 参考稿甲案；音乐 2026-11-20 晚搬回侧边栏）：抽周边不挤这排——
         「玩」的功能跟这五枚「档案」不是一个气质，三字标签也把「二字」节奏挤垮了，
         2026-11-20 曾挪到顶栏圆钮（#pfBarActs），同日夜里整枚搬去抽屉顶栏并改名「周边」
         （app.js 的 data-act="box"），联系人页顶栏那一排连壳一起摘掉——别再往回加。
         抽字符 2026-11-20 晚按用户口径整枚搬去侧边栏（抽屉顶栏放大镜左边那枚字牌钮），
         联系人页不再有它——别加回来。
         字卡抽屉不在这排——2026-11-19 晚用户拍板「抽字卡就是在聊天里显示和使用的功能」，
         抽屉只住在聊天底栏（#cdPanel，paneCards 经 XZ.cdPaneMount 挂载），
         中午曾错放进这一排的那枚「字卡」页签同日删除，别加回来。
         装扮不占这一排：2026-11-19 按用户口径搬进抽屉（顶部栏最左那枚 → 这一位 → 装扮权限，
         XZ.openDecoPanel，app.js）。
         两张玩卡（2026-11-20 起是顶栏圆钮）都不嵌面板、各跳独立整页（2026-11-19 晚用户口径：
         「为什么点抽字符打开的不是独立页面」——嵌入会顶走日程/状态这些正在看的内容）：
         抽周边 #/box（抽字符搬去侧边栏后仍跳 #/glyph，整页本体不变）。 */
      var TABS = [
        { k: 'sched', ico: I.sched, label: '日程' },
        { k: 'status', ico: I.status, label: '状态' },
        { k: 'letter', ico: I.mail, label: '信件' },
        { k: 'bank', ico: I.bank, label: '存款' },
        { k: 'gift', ico: I.gift, label: '礼物' },
        /* 2026-11-30 用户报「联系人主页缺少外卖记录」：外卖账在 data.takeout[cid]，
           聊天页底栏的「订单」藏在点单面板里，这一页原先没有入口——补成第六枚。 */
        { k: 'takeout', ico: I.takeout, label: '外卖' }
      ];

      root.innerHTML =
        '<div class="view pfpage">' +
        '<header class="topbar pf-bar">' +
        '<button class="tb" data-act="close" aria-label="回到聊天" title="回到聊天">' + XZ.icon.close + '</button>' +
        /* 2026-11-20 用户口径：名字在页里已经写了一遍（头像下面那行），顶栏那枚重复、
           还平白占着整条中轴——摘掉，换成玩一玩的几枚钮（原先是页签行下那两张玩卡）。
           抽字符 2026-11-20 晚搬去侧边栏；虚拟精神体 2026-11-20 晚按用户口径撤下这排
           （改从聊天页长按顶栏头像进，见 view-chuanxun 的顶栏长按）。
           抽周边 2026-11-20 夜整枚搬去抽屉顶栏、并改名「周边」（app.js 的 data-act="box"）——
           这一排就此空了，连壳一起摘掉：两条入口指向同一页＝多设计一个。 */
        '<div class="tb-acts">' +
        '<button class="tb" data-act="date" aria-label="翻日期" title="按日 · 周 · 月翻日期">' + I.cal + '</button>' +
        '</div>' +
        '</header>' +
        '<div class="vbody pf-body">' +

        /* ---------- 大头像：角上那枚笔就是改头像 ---------- */
        '<section class="pf-hero">' +
        '<button class="pf-big" id="pfBig" type="button" aria-label="改这一位" title="改这一位">' +
        '<span class="pf-ava" id="pfAva"></span>' +
        '<span class="pf-pen" aria-hidden="true">' + I.pen + '</span>' +
        '</button>' +
        '<h1 class="pf-nm" id="pfName"></h1>' +
        /* ---------- 此刻：状态跟「换一个」 ---------- */
        /* 2026-11-19 用户直派：状态前面那粒蓝点（.pf-dot）删掉，太丑。
           2026-11-20 晚照参考图补回一枚**线图标**（不是那粒蓝点）：小小的、灰的，
           只当「一个记号」，不抢字。 */
        '<div class="pf-now">' +
        '<span class="pf-nowico" aria-hidden="true">' + I.status + '</span>' +
        '<span class="pf-state" id="pfState"></span>' +
        '</div>' +
        /* 关系摘要（2026-11-21 加，2026-11-28 改口径）：只统计今天的条数与最近一次，
           用聊天账本现算，不落新字段。 */
        '<p class="pf-rel" id="pfRel"></p>' +
        /* 这一位的玩页（2026-11-30）：展柜／周边／抽字符从抽屉顶栏搬到这一页。
           不占下面那排页签（那是档案），也不占顶栏（那排刚清空）——
           头像下面一条安静的文字链，点一枚跳整页。 */
        '<div class="pf-play" role="group" aria-label="这一位的玩法">' +
        '<button type="button" class="pf-play-b" data-k="cabinet">展柜</button>' +
        '<i aria-hidden="true">·</i>' +
        '<button type="button" class="pf-play-b" data-k="box">周边</button>' +
        '<i aria-hidden="true">·</i>' +
        '<button type="button" class="pf-play-b" data-k="glyph">抽字符</button>' +
        '</div>' +
        '</section>' +

        /* ---------- 六枚快捷入口：不换页，就地换 #pfPane ---------- */
        '<nav class="pf-tabs" id="pfTabs" aria-label="快捷入口">' +
        TABS.map(function (t, i) {
          return '<button class="pf-tab' + (i === 0 ? ' on' : '') + '" type="button" data-k="' + t.k +
            '" title="' + t.label + '" aria-label="' + t.label + '">' + t.ico + '<span>' + t.label + '</span></button>';
        }).join('') +
        '</nav>' +

        /* ---------- 面板：一枚入口一块，showPane 就地换 ---------- */
        '<div class="pf-pane" id="pfPane"></div>' +

        '</div>' +
        '</div>';

      var avaEl = root.querySelector('#pfAva');
      var nameEl = root.querySelector('#pfName');
      var stEl = root.querySelector('#pfState');
      var relEl = root.querySelector('#pfRel');
      var paneEl = root.querySelector('#pfPane');
      /* 玩链：整页跳，先确保当前这一位就是这一页的 cid（深链 ?cid= 进来的也一样）。 */
      root.querySelectorAll('.pf-play-b').forEach(function (b) {
        b.addEventListener('click', function () {
          if (XZ.contactId() !== cid && XZ.switchContact) XZ.switchContact(cid);
          XZ.go(b.dataset.k);
        });
      });
      var active = 'sched';
      /* 右上角日历按钮管的「正在看哪一段」：day 是锚点、span 是档位（日／周／月），
         日程记录与状态时间线都听它（默认今天 · 日档） */
      var view = { day: todayKey(), span: 'day' };

      /* 各面板各画各的；xz:data 来了就重画当前这块。
         五块都是普通面板，自己 innerHTML 覆盖，不挂 document 级监听。
         周边（原抽周边）也不在这五块里——它是整页 #/box，入口在抽屉顶栏那一枚。 */
      var painters = {
        sched: function () { paneSched(paneEl, cid, view); },
        status: function () { paneStatus(paneEl, cid, view); },
        letter: function () { paneLetter(paneEl, cid, view); },
        bank: function () { paneBank(paneEl, cid, view); },
        gift: function () { paneGift(paneEl, cid, view); },
        takeout: function () { paneTakeout(paneEl, cid, view); }
      };

      function showPane(k) {
        active = k;
        root.querySelectorAll('.pf-tab').forEach(function (b) {
          b.classList.toggle('on', b.dataset.k === k);
        });
        /* 右上角那枚日历按钮是**整页**的时间开关（2026-11-20 晚用户口径：
           这一页就是按切换的时间显示记录的，默认今天，想看别的日期／区间只能切它），
           不随面板摘放——原先按 active 藏了信件/存款/礼物三块，看着像抽风。 */
        paneEl.innerHTML = '';
        (painters[k] || painters.sched)();
      }
      /* 权限中心「细调」跳进来（2026-11-19）：直接落到「装扮」那枚页签。 */
      XZ.pfShowPane = showPane;

      /* 名片下那行关系摘要（2026-11-21 加，2026-11-28 用户圈图改口径）：
         只统计**今天**（本地日）的条数与最近一次，不再把全部历史条数摆出来；
         下方「今天」那块写着 1 条，上面却写 549 条，两把尺摆一起读着像坏的。
         只数现有聊天账本，不新增字段；首条消息会被裁剪，所以不写「认识多少天」。 */
      function paintRel() {
        var msgs = (XZ.data.chats && XZ.data.chats[cid] && XZ.data.chats[cid].msgs) || [];
        var day = todayKey();
        var n = 0, lastAt = 0;
        msgs.forEach(function (m) {
          if (!m) return;
          var at = m.t || (m.rp && m.rp.ts) || 0;
          if (!at || keyOf(at) !== day) return;
          n++;
          if (at > lastAt) lastAt = at;
        });
        if (!n) { relEl.textContent = '今天还没有聊过'; return; }
        relEl.textContent = '今天共 ' + n + ' 条消息' + (lastAt ? ' · 最近 ' + XZ.hm(lastAt) : '');
      }

      /* 2026-11-28：页尾那句「先到这儿／下一次日常」整块删除（用户口径：很奇怪）。
         列表末尾留白即可，不再收口成一句话；I.clock / .pf-foot 一并退场。 */

      function paint() {
        var c = XZ.contact(cid);
        if (!c) { location.hash = '#/home'; return; }
        avaEl.innerHTML = c.avatar ? '<img src="' + XZ.esc(c.avatar) + '" alt="">' : XZ.face();
        nameEl.textContent = c.name || '联系人';

        /* 此刻：钉在这一位身上的那一句。库里空着就说清楚，别装成有。 */
        var status = XZ.statusOf(c.id);
        var has = XZ.miscHas('status', cid);
        stEl.textContent = status || (has ? '还没抽状态' : '还没有状态卡');
        /* 别用 .empty：那是全站「空状态块」的类名（自带底色与内边距），
           挂上来会给这一行套一块白板。这里另起一个名。 */
        stEl.classList.toggle('pf-none', !status);

        paintRel();
        (painters[active])();
      }
      function openEditor() {
        if (XZ.openContactEditor) XZ.openContactEditor(cid);
      }

      /* 左上「×」回上一页（兜底聊天页）：这一页正常从聊天页点头像进来。 */
      root.querySelector('[data-act="close"]').addEventListener('click', function () {
        XZ.back('home');
      });
      /* 右上角那枚日历：切换日期独立在这里（用户 2026-11-18 三次口径；当日晚再补全）——
         日／周／月三档 ‹ › 翻 ＋ 有记录的日子点着跳 ＋ 回到今天／本周／本月；
         选完当前面板就地重画。 */
      root.querySelector('[data-act="date"]').addEventListener('click', function () {
        /* tmp 在 onReady 与 onClose 外面就声明——两边都要摸它（onClose 里没有 tmp 会直接炸） */
        var tmp = { day: view.day, span: view.span };
        var body =
          '<div class="pf-spans" id="dsSpans">' +
          '<button class="pf-span" data-s="day" type="button">日</button>' +
          '<button class="pf-span" data-s="week" type="button">周</button>' +
          '<button class="pf-span" data-s="month" type="button">月</button>' +
          '</div>' +
          '<div class="pf-daynav">' +
          '<button class="pf-nav" data-act="prev" aria-label="上一段">' + I.left + '</button>' +
          '<span class="pf-nav-d" id="dsDay"></span>' +
          '<button class="pf-nav" data-act="next" aria-label="下一段">' + I.right + '</button>' +
          '</div>' +
          '<button class="tf-backtoday" id="dsBack" type="button" style="display:none"></button>' +
          /* 2026-11-20 用户口径：照言字卡补「纪念日」——一般记的是在一起多少天。
             只落名字与起始日，第几天现场按今天算；点卡片就地改，＋设一个就地添。 */
          '<div class="an-head">' +
          '<span class="dm-sec">纪 念 日</span>' +
          '<button class="an-add" id="dsAnnAdd" type="button">＋ 设 一 个</button>' +
          '</div>' +
          '<div class="an-form" id="dsAnnForm"></div>' +
          '<div class="an-list" id="dsAnn"></div>' +
          '<div class="dm-sec">有 记 录 的 日 子</div>' +
          '<div class="ds-days" id="dsList"></div>' +
          /* 2026-11-20 用户口径：每日留言搬进「翻日历」——选到哪一天，这里就摆那一天那条
             （题／我回的那句／TA 接的那句；今天还能点着去回一句）。 */
          '<div class="dm-sec">当 日 留 言</div>' +
          '<div class="ds-daily" id="dsDaily"></div>';
        XZ.sheet('翻 日 历', body, function (bd) {
          function paintSpans() {
            bd.querySelectorAll('.pf-span').forEach(function (b) {
              b.classList.toggle('sel', b.dataset.s === tmp.span);
            });
          }
          function paintDay() {
            bd.querySelector('#dsDay').textContent = spanLabel(tmp.day, tmp.span);
            var isNow = spanNow(tmp.day, tmp.span);
            var back = bd.querySelector('#dsBack');
            back.style.display = isNow ? 'none' : '';
            if (!isNow) back.textContent = '回到' + spanBackWord(tmp.span);
          }
          function paintList() {
            /* 日子的并集：当前面板那本账（日程／状态／信件／流水／礼物／外卖）＋ 留言那本账——
               留言 2026-11-20 搬进这张日历后，有留言的日子也得能点着跳过去。 */
            var seen = {};
            var days = [];
            function addDay(k) { if (k && !seen[k]) { seen[k] = 1; days.push(k); } }
            if (active === 'status') {
              XZ.statusLogOf(cid).forEach(function (x) {
                if (x && x.t) addDay(keyOf(x.t));
              });
            } else if (active === 'letter') {
              XZ.letters().forEach(function (l) {
                if (l && XZ.letterCid(l) === cid && l.t) addDay(keyOf(l.t));
              });
            } else if (active === 'bank') {
              ((XZ.data.chats[cid] && XZ.data.chats[cid].msgs) || []).forEach(function (m) {
                if (!m || m.kind !== 'rp' || !m.rp) return;
                var t = m.rp.ts || m.t;
                if (t) addDay(keyOf(t));
              });
            } else if (active === 'gift') {
              XZ.giftsOf(cid).forEach(function (x) {
                if (x && x.t) addDay(keyOf(x.t));
              });
            } else if (active === 'takeout') {
              /* 外卖看的是下单日（跟礼物一样按记录的时刻），不是送达时刻。 */
              XZ.takeoutOf(cid).forEach(function (o) {
                if (o && o.placedAt) addDay(keyOf(o.placedAt));
              });
            } else {
              XZ.dlLogOf(cid).forEach(function (x) {
                if (x && x.t) addDay(keyOf(x.t));
              });
            }
            XZ.dailyLog(cid).forEach(function (e) {
              if (e && e.d) addDay(e.d);
            });
            var today = todayKey();
            if (!seen[today]) days.unshift(today);
            days.sort(function (a, b) { return Date.parse(b) - Date.parse(a); });
            /* 只点亮**锚点那一天**：周／月档面板会摊开整段，但这里点的是「跳到哪一天」。 */
            bd.querySelector('#dsList').innerHTML = days.map(function (k) {
              var sel = (k === tmp.day);
              return '<button class="ds-day' + (sel ? ' sel' : '') + '" data-day="' + XZ.esc(k) + '" type="button">' +
                (k === today ? '今天 · ' : '') + dayStamp(Date.parse(k)) +
                '</button>';
            }).join('');
          }
          /* 当日留言：选到哪一天就摆那一天那块账（不新建账——只看不写）。
             今天那块的正文跟 data.daily 同步（与 XZ.dailyEntry 同一条口径）；
             今天的块还给一枚「回 一 句」，点开原来的留言面板（回话／TA 接的那句都在那儿）。 */
          function paintDaily() {
            var k = tmp.day;
            if (k === todayKey()) XZ.dailyEnsure(cid);
            var e = XZ.dailyLog(cid).filter(function (x) { return x && x.d === k; })[0] || null;
            if (k === todayKey()) {
              if (!e) e = { d: k, t: Date.now(), text: '', mine: '', ta: '' };
              var dailyNow = XZ.dailyOf(cid);
              if (dailyNow && dailyNow.d === k && dailyNow.text) e.text = dailyNow.text;
            }
            var box = bd.querySelector('#dsDaily');
            if (!e || !(e.text || e.mine || e.ta)) {
              box.innerHTML = '<p class="dm-empty">' +
                (k === todayKey() ? '今天还没有留言。' : '这一天没有留言。') + '</p>';
              return;
            }
            var rows = [];
            if (e.text) rows.push('<div class="dm-row ta">' + XZ.esc(e.text) + '</div>');
            if (e.mine) rows.push('<div class="dm-row me">' + XZ.esc(e.mine) + '</div>');
            if (e.ta) rows.push('<div class="dm-row ta">' + XZ.esc(e.ta) + '</div>');
            box.innerHTML = '<div class="dm-day">' +
              '<div class="dm-day-d">' + dayStamp(Date.parse(k)) + '</div>' +
              '<div class="dm-thread">' + rows.join('') + '</div>' +
              (k === todayKey() && e.text
                ? '<button class="ds-dmgo" id="dsDmGo" type="button">' +
                  (e.mine ? '看 看 今 日 留 言' : '回 一 句') + '</button>'
                : '') +
              '</div>';
            var go = box.querySelector('#dsDmGo');
            if (go) go.addEventListener('click', function () { XZ.openDailyMsg(cid); });
          }
          /* ---------- 纪念日（2026-11-20，照言字卡补） ----------
             用户口径：一般记的是「在一起多少天」。只存名字与起始日（core 的 XZ.anniv*），
             第几天／还有几天在这里现场算：起始日＝第 1 天、将来＝还有 N 天、当天＝今天。
             添／改都在这一层就地展开，不叠第二个 sheet——叠了会把整张日历盖掉。 */
          function anStamp(ymd) { return String(ymd || '').replace(/-/g, '.'); }
          function paintAnniv() {
            var list = XZ.annivOf(cid);
            var box = bd.querySelector('#dsAnn');
            if (!list.length) {
              box.innerHTML = '<div class="pf-empty an-empty">' +
                '<span class="pf-empty-ico" aria-hidden="true">' + I.heart + '</span>' +
                '<p>还没有纪念日。设一个，记着在一起多少天。</p>' +
                '</div>';
              return;
            }
            box.innerHTML = list.map(function (a) {
              var d = XZ.annivDays(a.date);
              var num = d.kind === 'today'
                ? '<b class="an-today">今天</b>'
                : '<em>' + (d.kind === 'future' ? '还有' : '第') + '</em><b>' + d.n + '</b><small>天</small>';
              return '<div class="an-card" data-id="' + XZ.esc(a.id) + '" role="button" tabindex="0">' +
                '<span class="an-main">' +
                '<span class="an-name">' + XZ.esc(a.name) + '</span>' +
                '<span class="an-date">' + anStamp(a.date) + (d.kind === 'future' ? '' : ' 起') + '</span>' +
                '</span>' +
                '<span class="an-tail">' +
                '<span class="an-days">' + num + '</span>' +
                '<span class="an-grip" title="按住拖动排序" aria-hidden="true">' + I.grip + '</span>' +
                '</span>' +
                '</div>';
            }).join('');
          }
          /* 卡片点击编辑（2026-11-21 用户口径）：点哪一张，编辑表单就展开在
             哪一张的位置上（原卡片暂时收起），不再跳到列表顶上——
             「点一下就能改」要看得见它去哪了。＋设一个仍用列表顶上那格。 */
          var annInline = null;
          function clearAnnForm() {
            var top = bd.querySelector('#dsAnnForm');
            if (top) top.innerHTML = '';
            if (annInline && annInline.parentNode) annInline.parentNode.removeChild(annInline);
            annInline = null;
            bd.querySelectorAll('.an-card.is-editing').forEach(function (c) {
              c.classList.remove('is-editing');
            });
          }
          function openAnnForm(id) {
            clearAnnForm();
            var cur = null;
            XZ.annivOf(cid).forEach(function (a) { if (a.id === id) cur = a; });
            var now = new Date();
            var ymd = now.getFullYear() + '-' +
              ('0' + (now.getMonth() + 1)).slice(-2) + '-' + ('0' + now.getDate()).slice(-2);
            var html =
              '<div class="an-form-in">' +
              '<div class="an-frow"><label for="anName">叫什么</label>' +
              '<input class="input" id="anName" maxlength="20" placeholder="在一起 / TA 的生日" value="' +
              XZ.esc(cur ? cur.name : '') + '"></div>' +
              '<div class="an-frow"><label for="anDate">' + (cur ? '哪一天起' : '从哪天起') + '</label>' +
              /* 2026-11-21：原生 type=date 弹的是浏览器日历，换成站内自绘字段（XZ.dateField）。
                 这里只给桩子（无 type），组件接管后收成 hidden；读值照旧走 #anDate.value。 */
              '<input class="input" id="anDate" value="' + XZ.esc(cur ? cur.date : ymd) + '"></div>' +
              '<div class="an-fbtns">' +
              '<button class="pbtn" id="anSave" type="button">存 下</button>' +
              '<button class="an-cancel" id="anCancel" type="button">取 消</button>' +
              (cur ? '<button class="an-del" id="anDel" type="button">删 掉</button>' : '') +
              '</div></div>';
            var box = null;
            if (cur) {
              var card = bd.querySelector('.an-card[data-id="' + XZ.esc(cur.id) + '"]');
              if (card && card.parentNode) {
                var wrap = document.createElement('div');
                wrap.className = 'an-form an-form-inline';
                wrap.innerHTML = html;
                card.classList.add('is-editing');
                card.parentNode.insertBefore(wrap, card.nextSibling);
                annInline = wrap;
                box = wrap;
              }
            }
            if (!box) {
              box = bd.querySelector('#dsAnnForm');
              box.innerHTML = html;
            }
            var nEl = box.querySelector('#anName');
            var dEl = box.querySelector('#anDate');
            XZ.dateField(dEl);                /* 站内自绘日历，替掉浏览器默认那张 */
            box.querySelector('#anSave').addEventListener('click', function () {
              var nm = nEl.value.trim();
              if (!nm) { XZ.toast('先给它起个名字。'); nEl.focus(); return; }
              if (!/^\d{4}-\d{2}-\d{2}$/.test(dEl.value)) { XZ.toast('先选一个日子。'); return; }
              if (cur) XZ.annivUpdate(cid, cur.id, nm, dEl.value);
              else XZ.annivAdd(cid, nm, dEl.value);
              clearAnnForm();
              paintAnniv();
              XZ.toast(cur ? '改好了。' : '记下了。');
            });
            box.querySelector('#anCancel').addEventListener('click', function () {
              clearAnnForm();
            });
            var del = box.querySelector('#anDel');
            if (del) del.addEventListener('click', function () {
              XZ.confirm({
                title: '删掉这个纪念日？', body: '删了就找不回来了。',
                okText: '删掉', cancelText: '再想想', danger: true
              }).then(function (yes) {
                if (!yes) return;
                XZ.annivDel(cid, cur.id);
                clearAnnForm();
                paintAnniv();
                XZ.toast('删掉了。');
              });
            });
            if (!cur) { try { nEl.focus({ preventScroll: true }); } catch (e) {} }
            if (box.scrollIntoView) { try { box.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
          }
          bd.querySelector('#dsAnnAdd').addEventListener('click', function () { openAnnForm(''); });
          /* ---------- 拖拽排序（2026-11-21） ----------
             只有卡片右侧那枚把手起拖，卡片本体照旧点开改——
             手指按在把手上时 touch-action:none，不跟面板滚动抢手势。
             拖动时直接在 DOM 里挪位置（所见即所得），松手才把顺序落账（XZ.annivReorder）。 */
          var drag = null, lastDragEnd = 0;
          function dragMove(ev) {
            if (!drag || ev.pointerId !== drag.pid) return;
            ev.preventDefault();
            var cards = [].slice.call(drag.box.querySelectorAll('.an-card')).filter(function (c) {
              return c !== drag.el;
            });
            var next = null;
            for (var i = 0; i < cards.length; i++) {
              var r = cards[i].getBoundingClientRect();
              if (ev.clientY < r.top + r.height / 2) { next = cards[i]; break; }
            }
            if (next) drag.box.insertBefore(drag.el, next);
            else drag.box.appendChild(drag.el);
            drag.moved = true;
          }
          function dragEnd(ev) {
            if (!drag) return;
            if (ev && ev.pointerId != null && ev.pointerId !== drag.pid) return;
            document.removeEventListener('pointermove', dragMove);
            document.removeEventListener('pointerup', dragEnd);
            document.removeEventListener('pointercancel', dragEnd);
            var el = drag.el, box = drag.box, moved = drag.moved;
            el.classList.remove('dragging');
            drag = null;
            if (!moved) return;
            lastDragEnd = Date.now();
            var ids = [].slice.call(box.querySelectorAll('.an-card')).map(function (c) {
              return c.dataset.id;
            });
            if (XZ.annivReorder(cid, ids)) paintAnniv();
          }
          bd.querySelector('#dsAnn').addEventListener('pointerdown', function (ev) {
            var g = ev.target.closest ? ev.target.closest('.an-grip') : null;
            if (!g) return;
            var card = g.closest('.an-card');
            if (!card) return;
            if (ev.pointerType === 'mouse' && ev.button !== 0) return;
            drag = { el: card, box: bd.querySelector('#dsAnn'), pid: ev.pointerId, moved: false };
            card.classList.add('dragging');
            ev.preventDefault();
            document.addEventListener('pointermove', dragMove);
            document.addEventListener('pointerup', dragEnd);
            document.addEventListener('pointercancel', dragEnd);
          });
          bd.querySelector('#dsAnn').addEventListener('click', function (ev) {
            if (ev.target.closest && ev.target.closest('.an-grip')) return;
            if (Date.now() - lastDragEnd < 300) return;
            var b = ev.target.closest ? ev.target.closest('.an-card') : null;
            if (b) openAnnForm(b.dataset.id);
          });
          bd.querySelector('#dsAnn').addEventListener('keydown', function (ev) {
            if (ev.key !== 'Enter' && ev.key !== ' ') return;
            var b = ev.target.closest ? ev.target.closest('.an-card') : null;
            if (!b) return;
            ev.preventDefault();
            openAnnForm(b.dataset.id);
          });
          bd.querySelector('#dsSpans').addEventListener('click', function (ev) {
            var b = ev.target.closest ? ev.target.closest('.pf-span') : null;
            if (!b) return;
            tmp.span = b.dataset.s;
            paintSpans(); paintDay(); paintList(); paintDaily();
          });
          bd.querySelector('.pf-daynav').addEventListener('click', function (ev) {
            var b = ev.target.closest ? ev.target.closest('.pf-nav') : null;
            if (!b) return;
            var nk = spanStep(tmp.day, tmp.span, b.dataset.act === 'prev' ? -1 : 1);
            /* 明天／下周／下月还没来，不给翻 */
            if (spanRange(nk, tmp.span)[0] > dayAt(todayKey()).getTime()) return;
            tmp.day = nk;
            paintDay(); paintList(); paintDaily();
          });
          bd.querySelector('#dsBack').addEventListener('click', function () {
            tmp.day = todayKey();
            paintDay(); paintList(); paintDaily();
          });
          bd.querySelector('#dsList').addEventListener('click', function (ev) {
            var b = ev.target.closest ? ev.target.closest('.ds-day') : null;
            if (!b) return;
            tmp.day = b.dataset.day;
            paintDay(); paintList(); paintDaily();
          });
          paintSpans(); paintDay(); paintAnniv(); paintList(); paintDaily();
        },         {
          /* 关面板（或点外面）就算选定：翻到哪段就停在哪儿 */
          onClose: function () {
            view.day = tmp.day;
            view.span = tmp.span;
            (painters[active])();
          }
        });
      });
      /* 改资料只有一条路：头像角上那支笔（点大头像或点笔都进联系人面板）。 */
      root.querySelector('#pfBig').addEventListener('click', openEditor);

      /* 五枚入口：就地换面板。 */
      root.querySelector('#pfTabs').addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('.pf-tab') : null;
        if (!b) return;
        showPane(b.dataset.k);
      });

      /* 顶栏那排玩一玩的钮（抽字符 → 精神体 → 抽周边）2026-11-20 夜全数搬走，
         这一页不再有「跳独立整页」的圆钮：#/box 与 #/glyph 都从抽屉顶栏进。
         别在这里加回来——同一个功能两处入口＝多设计一个（用户口径）。 */

      function onData() { paint(); }
      document.addEventListener('xz:data', onData);
      paint();

      return function () {
        document.removeEventListener('xz:data', onData);
      };
    }
  };
})()
