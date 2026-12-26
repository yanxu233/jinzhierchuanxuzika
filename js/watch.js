/* 监视 · 总页（#/watch，2026-12-03）
   ------------------------------------------------------------
   四个页签：监视 / 休息 / 护眼 / 夜间。
   · 监视：总开关、所有单聊的开关、可见范围、露相节奏、最近看到；
     ⚠ 监视是全天常驻的，没有「进入翻看的概率」（2026-12-04 撤）；
        随机的是露相窗——到点就开，平时页面上不露标。
   · 休息 / 护眼 / 夜间：读写 XZ.care*（js/care.js），不另存一份。
   监视状态与名单在 core 的 watch*；这里只做界面与少量测试入口。 */
(function () {
  'use strict';
  var XZ = window.XZ;
  if (!XZ) return;

  var TAB = 'monitor';
  var INTRO_KEY = 'xz-watch-intro';
  /* TA 的日记：记住上次翻到哪一位、哪一天（2026-12-24）。存本机 localStorage，
     重进监视页/刷新不再重置回「当前联系人 + 今天」。 */
  var DIA_LAST_KEY = 'xz-diary-last-v1';
  function diaLoadLast() {
    try {
      var o = JSON.parse(localStorage.getItem(DIA_LAST_KEY) || '{}');
      return o && typeof o === 'object' ? o : {};
    } catch (e) { return {}; }
  }
  function diaSaveLast(cid, day) {
    try { localStorage.setItem(DIA_LAST_KEY, JSON.stringify({ cid: cid || '', day: day || '' })); } catch (e) {}
  }
  /* 已记下的日期 → 相对今天的偏移（未来日期或认不出回落今天 0；
     过去能翻到多早由这位联系人最早一条记录决定，不再有固定天数上限）。 */
  function diaOffFromDay(day) {
    if (!day || typeof day !== 'string') return 0;
    var p = day.split('-');
    if (p.length < 3) return 0;
    var a = new Date(); a.setHours(12, 0, 0, 0);
    var b = new Date(Number(p[0]) || 1970, (Number(p[1]) || 1) - 1, Number(p[2]) || 1);
    if (isNaN(b.getTime())) return 0;
    b.setHours(12, 0, 0, 0);
    var off = Math.round((b.getTime() - a.getTime()) / 86400000);
    if (off > 0 || off < -36500) return 0;
    return off;
  }
  function introDone() {
    try { return localStorage.getItem(INTRO_KEY) === '1'; } catch (e) { return true; }
  }
  function introMark() {
    try { localStorage.setItem(INTRO_KEY, '1'); } catch (e) {}
  }
  XZ.watchIntroDone = introDone;
  XZ.watchIntroMark = introMark;
  function esc(s) { return XZ.esc ? XZ.esc(s) : String(s == null ? '' : s); }
  function num(v, d) { v = +v; return isFinite(v) ? v : d; }
  function hhmm(ms) {
    var d = new Date(ms || 0);
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  function logLine(e) {
    if (e.kind === 'recall') return '翻到你撤回的那句';
    if (e.kind === 'old') return '翻了你早前说过的话';
    if (e.kind === 'xchat') return '看了你和' + (e.srcName ? '「' + e.srcName + '」' : '别人') + '的对话';
    if (e.kind === 'usage') return e.text || '看到你用了很久';
    if (e.kind === 'routine') return e.text || '看到你这么晚还醒着';
    if (e.kind === 'habit') return e.text || '看了你最近的聊天';
    return '';
  }
  function personRows() {
    var people = XZ.watchPeople ? XZ.watchPeople() : [];
    var all = (XZ.contacts ? XZ.contacts() : []).filter(function (c) { return c && c.id && c.kind !== 'group'; });
    if (!all.length) return '<p class="hint">还没有单聊联系人。</p>';
    return all.map(function (c) {
      var p = null;
      for (var i = 0; i < people.length; i++) if (people[i].cid === c.id) p = people[i];
      var on = !!p;
      var sc = on && XZ.watchScopeOf ? XZ.watchScopeOf(c.id) : null;
      var narrow = !!(sc && (!sc.chats || !sc.history || !sc.cross || !sc.usage || !sc.routine));
      var eta = '';
      if (on && !p.peeking && p.nextAt > Date.now()) {
        eta = ' · 约 ' + Math.max(1, Math.round((p.nextAt - Date.now()) / 60000)) + ' 分钟后露相';
      }
      var st = on
        ? (p.peeking ? '正在翻看 · 还剩 ' + Math.max(1, Math.ceil((p.until - Date.now()) / 60000)) + ' 分钟' : '全天在看 · 此刻没露相') +
          eta + (narrow ? ' · 范围已收' : '')
        : '已收回 · 只看你们这本聊天';
      return '<div class="wv-person' + (on ? ' on' : '') + '" data-cid="' + esc(c.id) + '">' +
        '<span class="wv-ava">' + (XZ.faceHTML ? XZ.faceHTML(c.id) : '') + '</span>' +
        /* 名字与右边那枚「权限」都进同一页（2026-12-08）：逐位的开关、五格范围、
           TA 行为、按人功能都在「这一位的权限」里，监视页不再单开一张范围弹层。
           开关自己另管开/关，点它不会误跳（handler 里拦了 closest）。 */
        '<span class="wv-pn" data-wperson="' + esc(c.id) + '" role="button" tabindex="0"' +
        ' aria-label="打开' + esc(c.name || 'TA') + '的权限"><b>' + esc(c.name || 'TA') + '</b><small>' + esc(st) + '</small></span>' +
        '<button type="button" class="wv-scope" data-wscope-cid="' + esc(c.id) + '" aria-label="打开' + esc(c.name || 'TA') + '的权限">权限</button>' +
        '<input type="checkbox" class="sw" data-wcid="' + esc(c.id) + '" aria-label="允许' + esc(c.name || 'TA') + '监视"' + (on ? ' checked' : '') + '>' +
        '</div>';
    }).join('');
  }
  function logRows() {
    /* 只取现在还开着的人：按人各取一段再合，别先拿全局前 12 条——
       那样收回的人把名额占满后，开着的人反而一条都看不到（2026-12-04 修）。 */
    var logs = [];
    (XZ.watchPeople ? XZ.watchPeople() : []).forEach(function (p) {
      if (XZ.watchLog) logs = logs.concat(XZ.watchLog(p.cid, 8) || []);
    });
    logs.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    logs = logs.filter(function (e) { return XZ.watchLogVisible ? XZ.watchLogVisible(e) : true; });
    logs = logs.slice(0, 8);
    if (!logs.length) return '<p class="hint">还没有翻看记录。</p>';
    return logs.map(function (e) {
      var line = logLine(e);
      if (!line) return '';
      return '<div class="wv-logrow"><span>' + hhmm(e.at) + '</span><b>' + esc(e.name || '') + '</b><em>' + esc(line) + '</em></div>';
    }).join('');
  }
  function introHTML() {
    if (introDone()) return '';
    var people = XZ.watchPeople ? XZ.watchPeople() : [];
    if (!people.length) return '';
    return '<div class="wv-card wv-intro" id="wvIntro">' +
      '<div class="wv-hd"><span>监视已开启</span><span class="wv-hd-s">' + people.length + ' 位全天在看</span></div>' +
      '<p>开着的单聊联系人能看到你全部单聊、聊天历史、跨会话、使用时长与作息；群聊不参与监视本身，但群里的记录也能被转来，单聊里的记录也能转到群里。</p>' +
      '<p class="hint">平时不露标：只有在某位真的翻看的那一小段，聊天页才会出现「正在翻看」。引用别处的话、转来一段都不挑这段窗口——监视一直在。收回某一位只影响他自己；全部暂停会保留逐位开关。</p>' +
      '<div class="wv-intro-acts">' +
      '<button type="button" class="pbtn ghost" id="wvIntroOk">知道了</button>' +
      '<button type="button" class="pbtn ghost" id="wvIntroOff">全部暂停</button>' +
      '<button type="button" class="pbtn ghost" id="wvIntroManage">逐位管理</button>' +
      '</div></div>';
  }
  function useText() {
    var u = XZ.watchUsage ? XZ.watchUsage() : null;
    var today = '今天还没怎么用';
    var nights = '还没有作息记录';
    if (u) {
      var m = u.minutes || 0;
      if (m >= 60) today = '今天用了 ' + Math.floor(m / 60) + ' 小时' + (m % 60 ? ' ' + (m % 60) + ' 分' : '');
      else if (m > 0) today = '今天用了 ' + m + ' 分钟';
      if (u.nights && u.nights.length) nights = '最近存下 ' + u.nights.length + ' 晚作息';
      if (u.lateNow && m >= 20) nights = '此刻还在深夜 · ' + nights;
    }
    return { today: today, nights: nights };
  }
  /* 来敲门的本机小账：今天敲了几次、上一次是谁、开没开（读 XZ.Knock.stats）。
     写在「来敲门」那块最下面——用户能一眼确认功能真的在跑，不必等概率撞上。 */
  function knockStatText() {
    var st = null;
    try { st = XZ.Knock && XZ.Knock.stats ? XZ.Knock.stats() : null; } catch (e) { st = null; }
    if (!st) return '';
    var out = '今天已敲 ' + (st.n || 0) + ' 次';
    if (st.last) out += ' · 上次 ' + hhmm(st.last);
    var h = st.hist && st.hist.length ? st.hist[st.hist.length - 1] : null;
    if (h) out += ' · 最近：' + (h.name || 'TA') + (h.open ? '（开了）' : '（没应）');
    return out;
  }
  function monitorHTML() {
    var c = XZ.watchCfg();
    var kn = c.knock || { on: true, pct: 6, coolMin: 8, daily: 4 };
    var ut = useText();
    return '<section class="wv-sec" data-wtab-body="monitor">' + introHTML() +
      '<div class="wv-card">' +
      '<div class="wv-hd"><span>监视</span><span class="wv-hd-s">全天常驻 · 平时不露标</span></div>' +
      '<div class="row"><span class="k">总开关<small>关掉＝所有联系人都不看也不管；逐位开关会保留</small></span>' +
      '<input type="checkbox" class="sw" id="wvMaster"' + (c.on ? ' checked' : '') + ' aria-label="监视总开关"></div>' +
      '<div class="wv-now"><b id="wvGlobal">' + esc(XZ.watchGlobalText ? XZ.watchGlobalText() : '') + '</b>' +
      '<span id="wvCur">' + esc(XZ.watchStatusText ? XZ.watchStatusText() : '') + '</span></div>' +
      '<div class="wv-people" id="wvPeople">' + personRows() + '</div>' +
      '<div class="wv-scope"><b>开启后能看到</b><p>全部单聊 · 聊天历史 · 跨会话 · 使用时长 · 作息</p>' +
      '<b>转发涵括</b><p>群聊里的记录能转来 · 单聊里的记录能转到群里</p>' +
      '<b>不包含</b><p>群聊本身 · 信箱 · 通话记录 · 商城/外卖订单 · 经期记录</p></div>' +
      '<div class="wv-acts">' +
      '<button class="pbtn ghost wide" type="button" id="wvAllOff">全部联系人收回</button>' +
      /* 敲门试一次放第一屏（2026-12-05 用户：「现在没有测试敲门的按钮啊」——
         原来只在最下面「来敲门」那块，得滑两屏才看得到）。 */
      '<button class="pbtn ghost wide" type="button" data-knock-test>试一次敲门</button>' +
      '</div>' +
      '</div>' +
      '<div class="wv-card">' +
      '<div class="wv-hd"><span>这台设备</span><span class="wv-hd-s">他们能看到的使用时长与作息</span></div>' +
      '<div class="wv-now"><b id="wvUseToday">' + esc(ut.today) + '</b><span id="wvUseNights">' + esc(ut.nights) + '</span></div>' +
      '<p class="hint">只在页面前台累计；切后台、关页回来的空档不算。0~5 点用够 20 分钟才记一晚。</p>' +
      '</div>' +
      '<div class="wv-card">' +
      '<div class="wv-hd"><span>露相节奏</span><span class="wv-hd-s">平时不露，偶尔才露出来</span></div>' +
      '<div class="row"><span class="k">隔多久露一次相<small>两次露面之间的随机区间（分钟）；到点就开，不再掷「这次要不要看」</small></span>' +
      '<div class="num"><input class="input" id="wvMin" type="number" min="1" max="1440" value="' + c.minMin + '"><span>~</span>' +
      '<input class="input" id="wvMax" type="number" min="1" max="1440" value="' + c.maxMin + '"><span>分</span></div></div>' +
      '<div class="row"><span class="k">一次露多久<small>一段露相窗的长度（分钟）</small></span>' +
      '<div class="num"><input class="input" id="wvDurMin" type="number" min="1" max="180" value="' + c.durMin + '"><span>~</span>' +
      '<input class="input" id="wvDurMax" type="number" min="1" max="180" value="' + c.durMax + '"><span>分</span></div></div>' +
      '<div class="row"><span class="k">引用别处的话<small>全天都可能：TA 回话改成引用别处一句话的概率（每轮掷一次）；0＝从不，0~100 自由设（出厂 5%）；开关关掉＝完全不触发</small></span>' +
      '<div class="num"><input type="checkbox" class="sw" id="wvQuoteOn"' + (c.quoteOn ? ' checked' : '') + ' aria-label="引用别处的话开关"><input class="input" id="wvQuote" type="number" min="0" max="100" value="' + c.quotePct + '"' + (c.quoteOn === false ? ' disabled' : '') + '><span>%</span></div></div>' +
      '<div class="row"><span class="k">翻出旧对话 / 转来一段<small>全天都可能：翻出本会话的旧对话、把别处一段转来的概率（每轮掷一次）；0＝从不，0~100 自由设（出厂 2%）；开关关掉＝完全不触发</small></span>' +
      '<div class="num"><input type="checkbox" class="sw" id="wvLeakOn"' + (c.leakOn ? ' checked' : '') + ' aria-label="翻出旧对话 / 转来一段开关"><input class="input" id="wvLeak" type="number" min="0" max="100" value="' + c.leakPct + '"' + (c.leakOn === false ? ' disabled' : '') + '><span>%</span></div></div>' +
      '<div class="row"><span class="k">两次之间至少隔<small>引用或转来之后歇一会儿（分钟）；0＝无冷却（出厂默认）</small></span>' +
      '<div class="num"><input class="input" id="wvLeakCool" type="number" min="0" max="240" value="' + c.leakCoolMin + '"><span>分</span></div></div>' +
      '<div class="row"><span class="k">翻出 / 转来几条<small>每次翻出旧对话或转来一段带几条的区间（1~9999 条，可自由设置，出厂 1~3）；两边都有旧话时优先一边一条</small></span>' +
      '<div class="num"><input class="input" id="wvFwdMin" type="number" min="1" max="9999" value="' + c.fwdMin + '"><span>~</span>' +
      '<input class="input" id="wvFwdMax" type="number" min="1" max="9999" value="' + c.fwdMax + '"><span>条</span></div></div>' +
      '<button class="pbtn ghost wide" type="button" id="wvPeek">现在露一次相</button>' +
      '</div>' +
      '<div class="wv-card">' +
      '<div class="wv-hd"><span>来敲门</span><span class="wv-hd-s">聊着聊着，别处有人想找你</span></div>' +
      '<div class="row"><span class="k">有人会来敲门<small>你在某一位那儿聊天时，别的单聊联系人可能来敲一下；门开在聊天页顶上</small></span>' +
      '<input type="checkbox" class="sw" id="wvKnockOn"' + (kn.on ? ' checked' : '') + '></div>' +
      '<div class="row"><span class="k">敲门的概率<small>每发一条消息掷一次；一直聊着时约每分钟再掷一次</small></span>' +
      '<div class="num"><input class="input" id="wvKnockPct" type="number" min="0" max="100" value="' + kn.pct + '"><span>%</span></div></div>' +
      '<div class="row"><span class="k">两次之间至少隔<small>刚敲过就歇一会儿（分钟）</small></span>' +
      '<div class="num"><input class="input" id="wvKnockCool" type="number" min="1" max="120" value="' + kn.coolMin + '"><span>分</span></div></div>' +
      '<div class="row"><span class="k">一天最多几次<small>0＝不敲</small></span>' +
      '<div class="num"><input class="input" id="wvKnockDaily" type="number" min="0" max="24" value="' + kn.daily + '"><span>次</span></div></div>' +
      '<button class="pbtn ghost wide" type="button" id="wvKnockTest" data-knock-test>现在敲一次</button>' +
      '<p class="hint" id="wvKnockStat">' + esc(knockStatText()) + '</p>' +
      '<p class="hint">只在别的单聊里挑；那一位的监视收回了就不再敲，群聊不参与，5 分钟内刚聊过的也跳过。' +
      '敲门声走触点音那枚 AudioContext，静音模式照旧不响；监视总开关关着时没人来敲。</p>' +
      '</div>' +
      '<div class="wv-card">' +
      '<div class="wv-hd"><span>最近看到</span><span class="wv-hd-s">按人分开记</span></div>' +
      '<div class="wv-log" id="wvLog">' + logRows() + '</div>' +
      '</div>' +
      '</section>';
  }
  /* 联系人权限页签（2026-12-15）：把「这一位的权限」整页并进监视功能——
     用户口径「联系人的权限完全更改，放入监视功能」。这一页只列单聊联系人，
     点一位进他的三段权限（能做 / 能看见 / 能用）；整台设备的功能开关仍在「功能开关」。
     ⚠ 行用 .wv-prow 不用 .wv-person：老量具按 .wv-person 数监视名单，会多算。 */
  function permRows() {
    var all = (XZ.contacts ? XZ.contacts() : []).filter(function (c) { return c && c.id && c.kind !== 'group'; });
    if (!all.length) return '<p class="hint">还没有单聊联系人。</p>';
    /* 整台设备已卸载的功能不参与「能用」计数（2026-12-15）：
       联系人没有这项权限，监视里也不该把它算进去。 */
    var perTotal = XZ.FEATS ? XZ.FEATS.filter(function (f) { return f.per && XZ.featOn(f.id); }).length : 0;
    return all.map(function (c) {
      var s = XZ.permSummary ? XZ.permSummary(c.id) : { on: 0, total: 0 };
      var sc = XZ.watchScopeOf ? XZ.watchScopeOf(c.id) : null;
      var see = (XZ.watchPermOn && XZ.watchPermOn(c.id))
        ? ((XZ.WATCH_SCOPES || []).filter(function (k) { return sc && sc[k]; }).length + '/' + (XZ.WATCH_SCOPES ? XZ.WATCH_SCOPES.length : 5) + ' 格')
        : '只看你们这本';
      var off = XZ.featsPersonOffCount ? XZ.featsPersonOffCount(c.id) : 0;
      return '<button type="button" class="wv-prow" data-wperm="' + esc(c.id) + '">' +
        '<span class="wv-ava">' + (XZ.faceHTML ? XZ.faceHTML(c.id) : '') + '</span>' +
        '<span class="wv-pn"><b>' + esc(c.name || 'TA') + '</b>' +
        '<small>能做 ' + s.on + ' 项 · 能看见 ' + see + ' · ' +
        (perTotal ? ('能用 ' + (perTotal - off) + '/' + perTotal) : '能用 —') + '</small></span>' +
        '<span class="wv-arrow" aria-hidden="true">›</span>' +
        '</button>';
    }).join('');
  }
  function permHTML() {
    return '<section class="wv-sec" data-wtab-body="people" hidden>' +
      '<div class="wv-card">' +
      '<div class="wv-hd"><span>联系人权限</span><span class="wv-hd-s">能做 · 能看见 · 能用</span></div>' +
      '<p class="hint wv-perm-lead">点一位进去看：TA 能做什么、能看见什么、这一位能用哪些功能。整台设备开不开启，在「设置 → 功能开关」里改（已关闭的功能不会出现在这里）。</p>' +
      '<div class="wv-perm-list" id="wvPermList">' + permRows() + '</div>' +
      '</div></section>';
  }
  /* 菜单转盘（2026-12-24 用户：「菜单应该也可以设置成转盘。可以查看转盘，
     我可以主动使用这个功能。选择随机抽和邀请联系人抽参考意见。」）：
     从吃饭卡的「查看菜单转盘」打开，把菜单里每一道画成扇区——只查看也行；
     底下两枚动作：自己随机抽（结果留在面板与提示里）／请 TA 抽参考意见
     （转完把「联系人 帮你转了一下菜单转盘：要不要吃X？」落进聊天）。
     选哪一道仍走 XZ.careMealWheelSpin / XZ.careMealWheelAsk，与吃饭提醒同一份菜单。 */
  var MEALW_COLORS = ['#f3b0aa', '#f7cd8f', '#a9d6b5', '#9fc6e8', '#c9b3e6', '#f3b2cd', '#efd59a', '#9bd4cf'];
  function mealWheelSVG(menu) {
    var n = menu.length;
    if (!n) return '';
    var R = 88, cx = 100, cy = 100, out = '';
    if (n === 1) {
      out += '<circle cx="100" cy="100" r="' + R + '" fill="' + MEALW_COLORS[0] + '"/>';
      out += '<text x="100" y="40" text-anchor="middle" class="mealw-lb">' + esc(menu[0].slice(0, 8)) + '</text>';
      return out;
    }
    var slice = 360 / n;
    for (var i = 0; i < n; i++) {
      var a0 = (-90 + i * slice) * Math.PI / 180;
      var a1 = (-90 + (i + 1) * slice) * Math.PI / 180;
      var x0 = cx + R * Math.cos(a0), y0 = cy + R * Math.sin(a0);
      var x1 = cx + R * Math.cos(a1), y1 = cy + R * Math.sin(a1);
      var large = slice > 180 ? 1 : 0;
      out += '<path d="M' + cx + ' ' + cy + ' L' + x0.toFixed(2) + ' ' + y0.toFixed(2) +
        ' A' + R + ' ' + R + ' 0 ' + large + ' 1 ' + x1.toFixed(2) + ' ' + y1.toFixed(2) +
        ' Z" fill="' + MEALW_COLORS[i % MEALW_COLORS.length] + '" stroke="rgba(255,255,255,.78)" stroke-width="1"/>';
    }
    if (n <= 14) {
      for (var j = 0; j < n; j++) {
        var mid = -90 + (j + 0.5) * slice;
        var label = menu[j].length > 8 ? menu[j].slice(0, 8) + '…' : menu[j];
        out += '<text x="100" y="30" text-anchor="middle" class="mealw-lb" transform="rotate(' + (mid + 90) + ' 100 100)">' + esc(label) + '</text>';
      }
    }
    return out;
  }
  function openMealWheel() {
    var menu = (XZ.careMealMenu ? XZ.careMealMenu() : []).slice();
    var n = menu.length;
    var body = '<div class="mealw" id="mealWheel">' +
      (n
        ? '<p class="mealw-lead">菜单里有 ' + n + ' 道。转盘可以随便看；自己抽一道，或者请联系人帮你抽个参考意见。</p>' +
          '<div class="mealw-stage">' +
          '<div class="mealw-wr">' +
          '<div class="mealw-rot" id="mealWheelRot"><svg class="mealw-art" viewBox="0 0 200 200" aria-hidden="true">' + mealWheelSVG(menu) + '</svg></div>' +
          '<span class="mealw-ptr" aria-hidden="true"></span>' +
          '<span class="mealw-hub" aria-hidden="true"></span>' +
          '</div>' +
          '<div class="mealw-res" id="mealWheelRes" aria-live="polite">转一下看看吃什么</div>' +
          '</div>' +
          '<div class="mealw-acts">' +
          '<button class="pbtn wide" type="button" id="mealWheelSelf">随机抽</button>' +
          '<button class="pbtn ghost wide" type="button" id="mealWheelAsk">请 TA 抽（参考意见）</button>' +
          '</div>' +
          '<div class="mealw-list"><span class="mealw-list-hd">菜单里的 ' + n + ' 道</span>' +
          menu.map(function (d, i) { return '<span class="mealw-chip" data-dish-i="' + i + '">' + esc(d) + '</span>'; }).join('') +
          '</div>' +
          '<p class="hint">「随机抽」只在当前面板出结果；「请 TA 抽」会请当前这位联系人帮你转一下，把结果作为参考意见落进你们的聊天。</p>'
        : '<p class="hint mealw-empty">菜单还是空的。先在 监视 → 提醒 → 吃饭 → 菜单 里一行一个写几道菜，再来转转盘。</p>') +
      '</div>';
    XZ.sheet('菜单转盘', body, function (bd) {
      if (!n) return;
      var rotEl = bd.querySelector('#mealWheelRot');
      var resEl = bd.querySelector('#mealWheelRes');
      var selfBtn = bd.querySelector('#mealWheelSelf');
      var askBtn = bd.querySelector('#mealWheelAsk');
      if (!rotEl || !resEl || !selfBtn || !askBtn) return;
      var rot = 0, busy = false;
      var reduce = false;
      try {
        reduce = !!(XZ.careMotionOff && XZ.careMotionOff()) ||
          (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      } catch (e) {}
      function spin(mode) {
        if (busy) return;
        var pick = XZ.careMealWheelSpin ? XZ.careMealWheelSpin() : null;
        if (!pick || !pick.ok) {
          resEl.textContent = '菜单是空的，先写几道菜';
          return;
        }
        busy = true;
        selfBtn.disabled = true; askBtn.disabled = true;
        resEl.classList.add('is-busy');
        resEl.textContent = '转盘转起来…';
        var slice = 360 / pick.total;
        var curMod = ((rot % 360) + 360) % 360;
        var wantMod = ((-(pick.index + 0.5) * slice) % 360 + 360) % 360;
        var delta = (wantMod - curMod + 360) % 360;
        var target = rot + (reduce ? 0 : 360 * 4) + delta;
        rot = target;
        if (reduce) {
          rotEl.style.transition = 'none';
          rotEl.style.transform = 'rotate(' + target + 'deg)';
          void rotEl.offsetWidth;
        } else {
          rotEl.style.transform = 'rotate(' + target + 'deg)';
        }
        var dur = reduce ? 20 : 1900;
        setTimeout(function () {
          busy = false;
          if (!document.body.contains(bd)) return;
          selfBtn.disabled = false; askBtn.disabled = false;
          resEl.classList.remove('is-busy');
          resEl.classList.add('is-done');
          if (mode === 'ask') {
            var r = XZ.careMealWheelAsk ? XZ.careMealWheelAsk({ index: pick.index, dish: pick.dish }) : null;
            if (r && r.ok) {
              resEl.textContent = r.name + ' 的参考意见：要不要吃' + r.dish + '？';
              if (XZ.toast) XZ.toast(r.name + ' 帮你转到：' + r.dish);
            } else {
              resEl.textContent = '转到了：' + pick.dish;
              if (XZ.toast) XZ.toast(r && r.why === 'nobody' ? '没有可以邀请的联系人' : '转盘还没准备好，稍后再试');
            }
          } else {
            resEl.textContent = '转到：' + pick.dish;
            if (XZ.toast) XZ.toast('转到了：' + pick.dish);
          }
          try {
            document.dispatchEvent(new CustomEvent('xz:mealwheel', {
              detail: { dish: pick.dish, index: pick.index, mode: mode }
            }));
          } catch (e) {}
        }, dur);
      }
      selfBtn.addEventListener('click', function () { spin('self'); });
      askBtn.addEventListener('click', function () { spin('ask'); });
    });
  }
  XZ.openMealWheel = openMealWheel;

  /* 提醒页签（2026-12-20）：联系人到点提醒起来活动、喝水、吃饭。
     2026-12-24 再添护眼 / 伸展肩颈 / 深呼吸三类（用户：「更多类型关心文案」＋
     「吃饭喝水不该一直有弹窗，要概率触发，并可以自由修改频率概率」）。
     文案在字卡库 → 小玩意（系统预设 + 我的添加）；这里只管开关、间隔/概率/冷却/
     每日上限/饭点与试一次。除吃饭按饭点外，其余五类每次到检查点只按概率掷签，
     掷中才弹。 */
  function remindHTML() {
    var r = XZ.careCfg().remind || {};
    function cap(k) { return k.charAt(0).toUpperCase() + k.slice(1); }
    function slotRow(slot, id, label, mc) {
      return '<div class="row wv-rem-mealrow"><span class="k">' + label + '<small>时段内随机提醒</small></span>' +
        '<div class="num wv-rem-time"><input class="input" id="wvRemMeal' + id + 'From" type="time" value="' + esc(mc[slot + 'From']) + '" aria-label="' + label + '开始时间">' +
        '<span>~</span><input class="input" id="wvRemMeal' + id + 'To" type="time" value="' + esc(mc[slot + 'To']) + '" aria-label="' + label + '结束时间">' +
        '<input type="checkbox" class="sw" id="wvRemMeal' + id + 'On" aria-label="提醒' + label + '"' + (mc[slot + 'On'] ? ' checked' : '') + '></div></div>';
    }
    function gapCard(kind, title, sub) {
      var kc = r[kind] || { on: true, gapMin: 30, pct: 12, coolMin: 60, dailyMax: 5 };
      var pct = kc.pct != null ? kc.pct : 12;
      var cool = kc.coolMin != null ? kc.coolMin : 60;
      var daily = kc.dailyMax != null ? kc.dailyMax : 5;
      return '<div class="wv-card wv-rem-card" data-rem-card="' + kind + '">' +
        '<div class="wv-hd"><span>' + title + '</span><span class="wv-hd-s" id="wvRemSt_' + kind + '">' +
        esc(XZ.careRemindStatus ? XZ.careRemindStatus(kind) : '') + '</span></div>' +
        '<div class="row"><span class="k">让联系人提醒我<small>' + sub + ' · 关掉＝这一类完全不提醒</small></span>' +
        '<input type="checkbox" class="sw" id="wvRem' + cap(kind) + 'On" aria-label="' + title + '提醒"' +
        (kc.on ? ' checked' : '') + '></div>' +
        '<div class="row"><span class="k">隔多久检查一次<small>1~360 分钟；每这么久掷一次签，提醒时间随机；夜里按夜间规则降档/静默</small></span>' +
        '<div class="num"><input class="input" id="wvRem' + cap(kind) + 'Gap" type="number" min="1" max="360" value="' + kc.gapMin + '"><span>分</span></div></div>' +
        '<div class="row"><span class="k">每次触发概率<small>0~100%；掷中才提醒，没中继续等下一次</small></span>' +
        '<div class="num"><input class="input" id="wvRem' + cap(kind) + 'Pct" type="number" min="0" max="100" value="' + pct + '"><span>%</span></div></div>' +
        '<div class="row"><span class="k">两次至少隔<small>0~240 分钟；勾「不限」就关掉这条限制</small></span>' +
        '<div class="num"><input class="input" id="wvRem' + cap(kind) + 'Cool" type="number" min="0" max="240" value="' + cool + '"' + (cool === 0 ? ' disabled' : '') + '><span>分</span>' +
        '<label class="wv-rem-unlim"><input type="checkbox" id="wvRem' + cap(kind) + 'CoolOff"' + (cool === 0 ? ' checked' : '') + '><span>不限</span></label></div></div>' +
        '<div class="row"><span class="k">一天最多几次<small>0~99 次；勾「不限」就关掉每日上限</small></span>' +
        '<div class="num"><input class="input" id="wvRem' + cap(kind) + 'Daily" type="number" min="0" max="99" value="' + daily + '"' + (daily === 0 ? ' disabled' : '') + '><span>次</span>' +
        '<label class="wv-rem-unlim"><input type="checkbox" id="wvRem' + cap(kind) + 'DailyOff"' + (daily === 0 ? ' checked' : '') + '><span>不限</span></label></div></div>' +
        '<div class="wv-rem-acts">' +
        '<button class="pbtn ghost" type="button" data-remind-test="' + kind + '">现在提醒一次</button>' +
        '<button class="pbtn ghost" type="button" data-remind-lib="' + kind + '">去改文案</button>' +
        '</div></div>';
    }
    var mc = r.meal || { on: true, breakfastOn: true, lunchOn: true, dinnerOn: true,
      breakfastFrom: '06:30', breakfastTo: '09:30', lunchFrom: '11:00', lunchTo: '13:30',
      dinnerFrom: '17:00', dinnerTo: '19:30', gapMin: 4, pct: 2 };
    var ng = r.night || { from: '23:00', deepFrom: '01:00', to: '06:00', pct: 15, coolMin: 45, dailyMax: 2, awakeMin: 20 };
    var muteOn = !!(XZ.careRemindMuted && XZ.careRemindMuted());
    var mealPct = mc.pct != null ? mc.pct : 2;
    var mealGap = mc.gapMin != null ? mc.gapMin : 4;
    var apkRem = !!(XZ.native && XZ.native.remindNative && XZ.native.remindNative());
    var kh = apkRem && XZ.native.keepHealth ? XZ.native.keepHealth() : null;
    var perm = apkRem && XZ.native.permCache ? XZ.native.permCache() : '';
    var apkHint = '';
    if (apkRem) {
      apkHint += '<p class="hint">APK 里会把未来 48 小时的提醒预排进系统闹钟：就算应用被系统收走，到点也会弹系统通知（需允许序字卡发通知）。</p>';
      if (perm !== 'granted' || (kh && kh.exactAlarm === false)) {
        apkHint += '<div class="wv-rem-acts">';
        if (perm !== 'granted') apkHint += '<button class="pbtn ghost" type="button" id="wvRemPerm">允许通知</button>';
        if (kh && kh.exactAlarm === false) apkHint += '<button class="pbtn ghost" type="button" id="wvRemExact">允许闹钟和提醒</button>';
        apkHint += '</div>';
      }
    }
    return '<section class="wv-sec" data-wtab-body="remind" hidden>' +
      '<div class="wv-card">' +
      '<div class="wv-hd"><span>健康提醒</span><span class="wv-hd-s">开着的监视者随机提醒你</span></div>' +
      '<p class="hint">不是在固定时间弹：每过一阵（或饭点时段里）先掷一次概率签，掷中才从开着监视的联系人里挑一位，用这一位的口气提醒你，同时在你们聊天里留一条系统消息；没掷中就不弹、接着等下一次。现在有活动、喝水、护眼、伸展肩颈、深呼吸、吃饭六类，前五类每一类都能单独调检查间隔、每次概率、冷却和每日上限，吃饭可调饭点时段和每顿概率；觉得太频繁就把概率调低、间隔调长，甚至可以整类关掉。没有联系人开着监视时不提醒。夜里默认 23:00 起只按夜间规则走：23:00~01:00 只在最近碰过手机（还醒着）时低概率提醒、用「夜里轻提醒」那组文案；01:00~06:00 完全静默。文案在「字卡库 → 小玩意 → 健康提醒」里可以自己添、上传，也有系统预设。</p>' +
      '<div class="row"><span class="k">提醒总开关<small>关掉＝活动、喝水、护眼、伸展、深呼吸、吃饭都不提醒</small></span>' +
      '<input type="checkbox" class="sw" id="wvRemOn"' + (r.on !== false ? ' checked' : '') + ' aria-label="健康提醒总开关"></div>' +
      apkHint +
      '<div class="row wv-rem-muterow"><span class="k">今晚不提醒<small id="wvRemMuteTip">' + (muteOn ? '今晚已静音 · 明早自动恢复' : '夜里不想被打扰？点右边今晚静音，明早自动恢复') + '</small></span>' +
      '<button class="pbtn ghost" type="button" id="wvRemMuteBtn">' + (muteOn ? '恢复提醒' : '今晚不提醒') + '</button></div>' +
      '<div class="wv-rem-night">' +
      '<div class="row wv-rem-nightrow"><span class="k">夜间时段<small>默认 23:00~06:00；这段只按夜间规则走（降档或静默），06:00 后恢复日间</small></span>' +
      '<div class="num wv-rem-time"><input class="input" id="wvRemNightFrom" type="time" value="' + esc(ng.from) + '" aria-label="夜间开始时间"><span>~</span><input class="input" id="wvRemNightTo" type="time" value="' + esc(ng.to) + '" aria-label="夜间结束时间"></div></div>' +
      '<div class="row wv-rem-nightrow"><span class="k">深夜完全静默从<small>从这里到夜间结束完全不提醒；放在夜间时段之内</small></span>' +
      '<div class="num wv-rem-time"><input class="input" id="wvRemDeepFrom" type="time" value="' + esc(ng.deepFrom) + '" aria-label="深夜静默开始时间"></div></div>' +
      '<div class="row"><span class="k">夜间触发概率<small>0~100%；取它和日间概率里较小的，出厂 15%</small></span>' +
      '<div class="num"><input class="input" id="wvRemNightPct" type="number" min="0" max="100" value="' + ng.pct + '"><span>%</span></div></div>' +
      '<div class="row"><span class="k">夜间两次至少隔<small>0~240 分钟；取它和日间冷却里较大的，出厂 45</small></span>' +
      '<div class="num"><input class="input" id="wvRemNightCool" type="number" min="0" max="240" value="' + ng.coolMin + '"><span>分</span></div></div>' +
      '<div class="row"><span class="k">夜间最多几次<small>0~99 次；0＝不限，出厂 2</small></span>' +
      '<div class="num"><input class="input" id="wvRemNightDaily" type="number" min="0" max="99" value="' + ng.dailyMax + '"><span>次</span></div></div>' +
      '<div class="row"><span class="k">多久没碰手机算睡了<small>0~120 分钟；0＝不判断；夜里降档时只有这段时间内碰过手机才提醒</small></span>' +
      '<div class="num"><input class="input" id="wvRemAwakeMin" type="number" min="0" max="120" value="' + ng.awakeMin + '"><span>分</span></div></div>' +
      '</div>' +
      '</div>' +
      gapCard('move', '起来活动', '坐久了，由联系人偶尔提醒你起身走走') +
      gapCard('water', '喝水', '由联系人偶尔提醒你喝口水') +
      gapCard('eyes', '护眼', '盯屏幕久了，偶尔提醒你远眺、眨眼歇一歇') +
      gapCard('stretch', '伸展肩颈', '坐僵了，偶尔提醒你松松肩颈、伸个懒腰') +
      gapCard('breath', '深呼吸', '忙了一阵，偶尔提醒你停下来慢慢呼吸几下') +
      '<div class="wv-card wv-rem-card" data-rem-card="meal">' +
      '<div class="wv-hd"><span>吃饭</span><span class="wv-hd-s" id="wvRemSt_meal">' +
      esc(XZ.careRemindStatus ? XZ.careRemindStatus('meal') : '') + '</span></div>' +
      '<div class="row"><span class="k">让联系人提醒我吃饭<small>每顿在饭点时段里随机掷签；每顿每天最多一次</small></span>' +
      '<input type="checkbox" class="sw" id="wvRemMealOn" aria-label="吃饭提醒"' + (mc.on ? ' checked' : '') + '></div>' +
      '<div class="row"><span class="k">饭点内多久掷一次签<small>1~60 分钟；在下面的时段里每这么久掷一次</small></span>' +
      '<div class="num"><input class="input" id="wvRemMealGap" type="number" min="1" max="60" value="' + mealGap + '"><span>分</span></div></div>' +
      '<div class="row"><span class="k">每顿触发概率<small>0~100%；掷中才提醒，没中继续等，过时段就没了</small></span>' +
      '<div class="num"><input class="input" id="wvRemMealPct" type="number" min="0" max="100" value="' + mealPct + '"><span>%</span></div></div>' +
      '<div class="row wv-rem-mealmenurow"><span class="k">菜单<small>一行一个，批量写饭菜名字；提醒时从菜单里随机挑一道，直接问「要不要吃…」；留空＝只用吃饭册的提醒文案</small></span></div>' +
      '<textarea class="input wv-rem-mealmenu" id="wvRemMealMenu" rows="3" placeholder="一行一个，例如：&#10;番茄炒蛋&#10;牛肉面&#10;麻辣烫" aria-label="吃饭提醒菜单">' + esc((mc.menu || []).join('\n')) + '</textarea>' +
      '<div class="wv-rem-acts wv-rem-wheelrow">' +
      '<button class="pbtn ghost" type="button" id="wvRemMealWheel">查看菜单转盘</button>' +
      '</div>' +
      slotRow('breakfast', 'B', '早饭', mc) +
      slotRow('lunch', 'L', '午饭', mc) +
      slotRow('dinner', 'D', '晚饭', mc) +
      '<div class="wv-rem-acts">' +
      '<button class="pbtn ghost" type="button" data-remind-test="meal">现在提醒一次</button>' +
      '<button class="pbtn ghost" type="button" data-remind-lib="meal">去改文案</button>' +
      '</div></div>' +
      '</section>';
  }

  function restHTML() {
    var r = XZ.careCfg().rest;
    return '<section class="wv-sec" data-wtab-body="rest" hidden>' +
      '<div class="wv-card">' +
      '<div class="wv-hd"><span>久用提醒</span><span class="wv-hd-s" id="wvRestSt">' + esc(XZ.careRestStatus ? XZ.careRestStatus() : '') + '</span></div>' +
      '<div class="row"><span class="k">强制休息<small>连续用太久，全屏弹一次休息闸</small></span>' +
      '<input type="checkbox" class="sw" id="wvRestOn"' + (r.on ? ' checked' : '') + '></div>' +
      '<div class="row"><span class="k">连续用多久<small>到点弹一次（分钟）</small></span>' +
      '<div class="num"><input class="input" id="wvWork" type="number" min="5" max="240" value="' + r.workMin + '"><span>分</span></div></div>' +
      '<div class="row"><span class="k">强制休息多久<small>倒计时结束才能继续（秒）</small></span>' +
      '<div class="num"><input class="input" id="wvRestSec" type="number" min="10" max="180" value="' + r.restSec + '"><span>秒</span></div></div>' +
      '<div class="row"><span class="k">多久没交互算离开<small>超过就重新计时（分钟）</small></span>' +
      '<div class="num"><input class="input" id="wvIdle" type="number" min="1" max="60" value="' + r.idleMin + '"><span>分</span></div></div>' +
      '<div class="row"><span class="k">可推迟几次<small>每次推迟几分钟；0＝不许推迟</small></span>' +
      '<div class="num"><input class="input" id="wvSnooze" type="number" min="0" max="3" value="' + r.snooze + '"><span>次</span>' +
      '<input class="input" id="wvSnoozeMin" type="number" min="1" max="30" value="' + r.snoozeMin + '"><span>分</span></div></div>' +
      '<div class="row"><span class="k">不强制关闭<small>关＝允许 Esc/点遮罩关闭；开＝倒计时结束才能继续</small></span>' +
      '<input type="checkbox" class="sw" id="wvHard"' + (r.hard ? ' checked' : '') + '></div>' +
      '<button class="pbtn ghost wide" type="button" id="wvRestTest">试一次休息闸</button>' +
      '<p class="hint">署名：所有开着的监视者；收回某一位只把他从名单里拿掉。护眼提醒本身不受影响。</p>' +
      '</div></section>';
  }
  function eyesHTML() {
    var e = XZ.careCfg().eyes;
    function seg(v, label) {
      return '<button type="button" data-wseg="eyes.mode" data-v="' + v + '"' + (e.mode === v ? ' class="on"' : '') + '>' + label + '</button>';
    }
    return '<section class="wv-sec" data-wtab-body="eyes" hidden>' +
      '<div class="wv-card">' +
      '<div class="wv-hd"><span>护眼</span><span class="wv-hd-s" id="wvEyeSt">' + esc(XZ.careEyeStatus ? XZ.careEyeStatus() : '关着') + '</span></div>' +
      '<div class="row"><span class="k">模式<small>默认关；自动＝只在时段内；常开＝一直</small></span>' +
      '<div class="seg wv-seg">' + seg('auto', '自动') + seg('on', '常开') + seg('off', '关') + '</div></div>' +
      '<div class="row"><span class="k">时段<small>自动模式生效的时间</small></span>' +
      '<div class="num"><input class="input" id="wvEyeFrom" type="time" value="' + e.from + '"><span>~</span>' +
      '<input class="input" id="wvEyeTo" type="time" value="' + e.to + '"></div></div>' +
      '<div class="row"><span class="k">暖色<small>0~60；越高越暖</small></span>' +
      '<div class="num wv-range"><input type="range" min="0" max="60" value="' + e.warm + '" id="wvWarm"><b id="wvWarmV">' + e.warm + '</b></div></div>' +
      '<div class="row"><span class="k">压暗<small>0~30；越高越暗</small></span>' +
      '<div class="num wv-range"><input type="range" min="0" max="30" value="' + e.dim + '" id="wvDim"><b id="wvDimV">' + e.dim + '</b></div></div>' +
      '<div class="row"><span class="k">联系人偶尔替你打开<small>默认关着；每晚掷一次，中了由开着的监视者打开暖屏，并在聊天里留一条系统消息；0＝从不</small></span>' +
      '<div class="num"><input class="input" id="wvEyeForce" type="number" min="0" max="100" value="' + e.forcePct + '"><span>%</span></div></div>' +
      '<div class="wv-presets"><button type="button" data-wpreset="15,5">轻</button><button type="button" data-wpreset="25,8">中</button><button type="button" data-wpreset="40,18">深</button></div>' +
      '<button class="pbtn ghost wide" type="button" id="wvEyeTest">现在试一次（让联系人替你开）</button>' +
      '<div class="row"><span class="k">减少动效<small>收掉天气、消息入场与页面过渡</small></span>' +
      '<input type="checkbox" class="sw" id="wvMotion"' + (e.motion ? ' checked' : '') + '></div>' +
      '<div class="row"><span class="k">长文行距<small>只作用于信箱稿纸与字卡详情</small></span>' +
      '<input type="checkbox" class="sw" id="wvRead"' + (e.read ? ' checked' : '') + '></div>' +
      '<p class="hint">护眼是屏幕滤镜，不是系统亮度；颜色选择器与图片预览也会一起变暖。</p>' +
      '</div></section>';
  }
  function nightHTML() {
    var n = XZ.careCfg().night;
    function scope(id, label) {
      return '<label class="wv-check"><input type="checkbox" data-wscope="' + id + '"' + (n.scopes[id] ? ' checked' : '') + '><span>' + label + '</span></label>';
    }
    return '<section class="wv-sec" data-wtab-body="night" hidden>' +
      '<div class="wv-card">' +
      '<div class="wv-hd"><span>夜间限用</span><span class="wv-hd-s" id="wvNightSt">' + esc(XZ.careNightStatus ? XZ.careNightStatus() : '') + '</span></div>' +
      '<div class="row"><span class="k">夜间限用<small>只对开着的监视者生效；没人开着＝整档不生效</small></span>' +
      '<input type="checkbox" class="sw" id="wvNightOn"' + (n.on ? ' checked' : '') + '></div>' +
      '<div class="row"><span class="k">今晚被选中的概率<small>每晚只掷一次</small></span>' +
      '<div class="num"><input class="input" id="wvNightPct" type="number" min="0" max="100" value="' + n.pct + '"><span>%</span></div></div>' +
      '<div class="row"><span class="k">时段<small>只在里面掷签与生效</small></span>' +
      '<div class="num"><input class="input" id="wvNightFrom" type="time" value="' + n.from + '"><span>~</span>' +
      '<input class="input" id="wvNightTo" type="time" value="' + n.to + '"></div></div>' +
      '<div class="row"><span class="k">锁多久<small>锁一段／锁到早上</small></span>' +
      '<div class="seg wv-seg" id="wvNightMode"><button type="button" data-wseg="night.mode" data-v="minutes"' + (n.mode === 'minutes' ? ' class="on"' : '') + '>锁一段</button>' +
      '<button type="button" data-wseg="night.mode" data-v="window"' + (n.mode === 'window' ? ' class="on"' : '') + '>到早上</button></div></div>' +
      '<div class="row"><span class="k">锁多少分钟<small>「锁一段」时用</small></span>' +
      '<div class="num"><input class="input" id="wvLockMin" type="number" min="10" max="480" value="' + n.lockMin + '"><span>分</span></div></div>' +
      '<div class="row"><span class="k">提前告知<small>锁之前留多少秒</small></span>' +
      '<div class="num"><input class="input" id="wvGrace" type="number" min="0" max="300" value="' + n.graceSec + '"><span>秒</span></div></div>' +
      '<div class="row"><span class="k">允许按住解除<small>3 秒；关掉后只能去监视页收回</small></span>' +
      '<input type="checkbox" class="sw" id="wvOverride"' + (n.override ? ' checked' : '') + '></div>' +
      '<div class="wv-scopes"><b>收起的范围</b><div class="wv-scope-grid">' +
      [['divine', '占卜', 'divine'], ['glyph', '抽字符', ''], ['shop', '商城', 'gift'], ['takeout', '外卖', 'takeout'],
        ['send', '发消息', ''], ['call', '通话', ''], ['ask', '问答', 'ask']].filter(function (x) {
          /* 功能开关里收起的那枚不再列（2026-12-08）：它整页都进不去，夜里拦不拦没意义。 */
          return !x[2] || !XZ.featOn || XZ.featOn(x[2]);
        }).map(function (x) { return scope(x[0], x[1]); }).join('') + '</div></div>' +
      '<button class="pbtn ghost wide" type="button" id="wvNightTest">今晚试一次</button>' +
      '<p class="hint">浏览不拦，动作才拦；设置、监视页、导出/导入永远可用。</p>' +
      '</div></section>';
  }

  /* TA 的日记（2026-12-16）：反向监视——偷看 TA 写的一页日记。
     按联系人、按天各一页，内容由 XZ.Diary 从真实账里织（今天聊了几句、状态/日程、
     每日留言、信、礼物、外卖、字符、精神体、天气），存进 data.diary[cid][day]。
     这一页只负责摆：联系人 chips ＋ 日期翻页（今天往前 7 天）＋ 一张信纸。 */
  function diaryHTML() {
    return '<section class="wv-sec dia-sec" data-wtab-body="diary" hidden>' +
      '<div class="wv-card dia-card">' +
      '<div class="wv-hd"><span>TA 的日记</span><span class="wv-hd-s">反着看一眼 · 偷看一页</span></div>' +
      '<p class="hint dia-lead">这里收着 TA 自己写下的日记：按联系人各一本、一天一页。翻过哪一天最上面会落一枚「已偷看」的小印。</p>' +
      '<div class="dia-people" id="diaPeople"></div>' +
      '<div class="dia-nav">' +
      '<button class="pbtn ghost" id="diaPrev" type="button">‹ 前一天</button>' +
      '<b class="dia-day" id="diaDay"></b>' +
      '<button class="pbtn ghost" id="diaNext" type="button">后一天 ›</button>' +
      '</div>' +
      '<div class="dia-sheet" id="diaSheet"></div>' +
      '<p class="hint dia-foot" id="diaFoot"></p>' +
      '</div></section>';
  }

  XZ.ViewWatch = {
    mount: function (root) {
      root.innerHTML = '<div class="view wv-page">' +
        '<header class="topbar wv-bar"><button class="tb" id="wvBack" type="button" aria-label="返回">' + XZ.icon.back + '</button>' +
        '<span class="tb-title">监 视</span></header>' +
        '<div class="vbody wv-body">' +
        '<div class="wv-tabs" role="tablist">' +
        '<button type="button" class="wv-tab" data-wtab="monitor">监视</button>' +
        '<button type="button" class="wv-tab" data-wtab="people">联系人权限</button>' +
        '<button type="button" class="wv-tab" data-wtab="diary">TA 的日记</button>' +
        '<button type="button" class="wv-tab" data-wtab="rest">休息</button>' +
        '<button type="button" class="wv-tab" data-wtab="remind">提醒</button>' +
        '<button type="button" class="wv-tab" data-wtab="eyes">护眼</button>' +
        '<button type="button" class="wv-tab" data-wtab="night">夜间</button>' +
        '</div>' +
        monitorHTML() + permHTML() + diaryHTML() + restHTML() + remindHTML() + eyesHTML() + nightHTML() +
        '</div></div>';

      var bd = root.querySelector('.wv-body');
      var back = root.querySelector('#wvBack');
      if (back) back.addEventListener('click', function () { if (XZ.back) XZ.back('home'); else XZ.go('home'); });

      /* 「监视」这一段仍是一根 1934px 的长条（2026-12-08）：概览＝总开关/这台设备/最近看到，
         节奏＝露相与敲门。逐位那一段（名单 497px）点进去是独立页 #/watch/contact?cid=…，
         不再在这一页里挤着。 */
      var mono = bd.querySelector('[data-wtab-body="monitor"]');
      if (mono && XZ.sectionSeg) XZ.sectionSeg(mono, {
        key: 'watch-monitor', headSel: '.wv-hd',
        groups: [
          { k: 'over', n: '概览', heads: ['监视', '这台设备', '最近看到'] },
          { k: 'pace', n: '节奏', heads: ['露相节奏', '来敲门'] }
        ]
      });

      /* 从外部（功能开关页 / 深链）可以用 ?tab=people 直接落在联系人权限页签；
         没带参数就回到监视，免得停在别处进来找不到名单。 */
      TAB = 'monitor';
      var qtab = /[?&]tab=([a-z]+)/.exec(location.hash || '');
      if (qtab && ['monitor', 'people', 'diary', 'rest', 'remind', 'eyes', 'night'].indexOf(qtab[1]) >= 0) TAB = qtab[1];
      function bindPermRows() {
        bd.querySelectorAll('[data-wperm]').forEach(function (b) {
          b.addEventListener('click', function () {
            var cid = b.getAttribute('data-wperm');
            if (XZ.go) XZ.go('perm?cid=' + encodeURIComponent(cid));
            else location.hash = '#/perm?cid=' + encodeURIComponent(cid);
          });
        });
      }
      bindPermRows();
      function showTab(name) {
        TAB = name;
        bd.querySelectorAll('[data-wtab]').forEach(function (b) {
          var on = b.getAttribute('data-wtab') === name;
          b.classList.toggle('on', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        bd.querySelectorAll('[data-wtab-body]').forEach(function (s) {
          s.hidden = s.getAttribute('data-wtab-body') !== name;
        });
        if (name === 'diary') paintDiary();
      }

      /* ---------- TA 的日记（2026-12-16）---------- */
      var diaRemember = diaLoadLast();
      var diaState = {
        cid: diaRemember.cid || (XZ.contactId && XZ.contactId()) || '',
        off: diaOffFromDay(diaRemember.day)
      };
      function diaContacts() {
        return (XZ.contacts ? XZ.contacts() : []).filter(function (c) {
          return c && c.id && c.kind !== 'group';
        });
      }
      function paintDiary() {
        var host = bd.querySelector('[data-wtab-body="diary"]');
        if (!host) return;
        var people = diaContacts();
        if (!people.length) {
          var pl0 = host.querySelector('#diaPeople');
          if (pl0) pl0.innerHTML = '';
          var sh0 = host.querySelector('#diaSheet');
          if (sh0) sh0.innerHTML = '<p class="dia-empty">还没有单聊联系人。</p>';
          var dd0 = host.querySelector('#diaDay'); if (dd0) dd0.textContent = '';
          var df0 = host.querySelector('#diaFoot'); if (df0) df0.textContent = '';
          return;
        }
        var has = false;
        people.forEach(function (c) { if (c.id === diaState.cid) has = true; });
        if (!has) diaState.cid = people[0].id;
        var pl = host.querySelector('#diaPeople');
        if (pl) {
          pl.innerHTML = people.map(function (c) {
            var on = c.id === diaState.cid;
            return '<button class="dia-p' + (on ? ' on' : '') + '" type="button" data-dcid="' + esc(c.id) + '"' +
              ' aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(c.name || 'TA') + '</button>';
          }).join('');
        }
        var earliest = (XZ.Diary && XZ.Diary.earliestKey) ? XZ.Diary.earliestKey(diaState.cid) : '';
        var day = (XZ.Diary ? XZ.Diary.dayOffsetKey(diaState.off) : '');
        if (earliest && day && day < earliest) { diaState.off = 0; day = XZ.Diary.dayOffsetKey(0); }
        diaSaveLast(diaState.cid, day);
        var pg = (XZ.Diary && XZ.Diary.peek) ? XZ.Diary.peek(diaState.cid, day) : null;
        var elDay = host.querySelector('#diaDay');
        if (elDay) {
          elDay.textContent = (XZ.Diary ? XZ.Diary.dayLabel(day) : day) +
            (diaState.off === 0 ? ' · 今天' : '');
        }
        var prev = host.querySelector('#diaPrev'), next = host.querySelector('#diaNext');
        if (prev) prev.disabled = !day || !earliest || day <= earliest;
        if (next) next.disabled = diaState.off >= 0;
        var sheet = host.querySelector('#diaSheet');
        if (sheet) {
          if (!pg) sheet.innerHTML = '<p class="dia-empty">这一页还没有写。</p>';
          else sheet.innerHTML =
            '<div class="dia-paper">' +
            '<div class="dia-phd"><span class="dia-mood">' + esc(pg.mood || '') + '</span>' +
            '<span class="dia-seen">' + (pg.seen ? '已偷看' : '未翻过') + '</span></div>' +
            '<h3 class="dia-title">' + esc(pg.title || '一页日记') + '</h3>' +
            '<div class="dia-lines">' + (pg.lines || []).map(function (s) {
              return '<p class="dia-line">' + esc(s) + '</p>';
            }).join('') + '</div>' +
            '<div class="dia-sign">—— ' + esc((XZ.contact && (XZ.contact(diaState.cid) || {}).name) || 'TA') + '</div>' +
            '</div>';
        }
        var foot = host.querySelector('#diaFoot');
        if (foot) {
          var n = (XZ.Diary && XZ.Diary.list) ? XZ.Diary.list(diaState.cid).length : 0;
          var eLabel = (XZ.Diary && XZ.Diary.dayLabel && earliest) ? XZ.Diary.dayLabel(earliest) : earliest;
          foot.textContent = '这一本已经存下 ' + n + ' 页 · 最早到 ' + eLabel + ' · 日记只在这台设备上。';
        }
      }
      function wireDiary() {
        var host = bd.querySelector('[data-wtab-body="diary"]');
        if (!host) return;
        var pl = host.querySelector('#diaPeople');
        if (pl) pl.addEventListener('click', function (ev) {
          var b = ev.target.closest ? ev.target.closest('.dia-p') : null;
          if (!b) return;
          diaState.cid = b.getAttribute('data-dcid');
          paintDiary();
        });
        var prev = host.querySelector('#diaPrev');
        if (prev) prev.addEventListener('click', function () {
          var cur = (XZ.Diary && XZ.Diary.dayOffsetKey) ? XZ.Diary.dayOffsetKey(diaState.off) : '';
          var e0 = (XZ.Diary && XZ.Diary.earliestKey) ? XZ.Diary.earliestKey(diaState.cid) : '';
          if (cur && (!e0 || cur > e0)) { diaState.off--; paintDiary(); }
        });
        var next = host.querySelector('#diaNext');
        if (next) next.addEventListener('click', function () {
          if (diaState.off < 0) { diaState.off++; paintDiary(); }
        });
      }
      wireDiary();
      bd.querySelectorAll('[data-wtab]').forEach(function (b) {
        b.addEventListener('click', function () { showTab(b.getAttribute('data-wtab')); });
      });
      showTab(TAB);
      function removeIntro() {
        var el = bd.querySelector('#wvIntro');
        if (el && el.parentNode) el.parentNode.removeChild(el);
      }
      var introOk = bd.querySelector('#wvIntroOk');
      if (introOk) introOk.addEventListener('click', function () {
        introMark();
        removeIntro();
        try { XZ.watchChromePaint(); } catch (e) {}
      });
      var introOff = bd.querySelector('#wvIntroOff');
      if (introOff) introOff.addEventListener('click', function () {
        XZ.watchSet({ on: false });
        introMark();
        removeIntro();
        paintMonitor();
      });
      var introManage = bd.querySelector('#wvIntroManage');
      if (introManage) introManage.addEventListener('click', function () {
        var peopleEl = bd.querySelector('#wvPeople');
        if (peopleEl) { try { peopleEl.scrollIntoView({ block: 'center' }); } catch (e) {} }
      });

      function paintMonitor() {
        var intro = bd.querySelector('#wvIntro');
        if (intro && (introDone() || !(XZ.watchPeople ? XZ.watchPeople() : []).length)) {
          if (intro.parentNode) intro.parentNode.removeChild(intro);
        }
        var g = bd.querySelector('#wvGlobal');
        if (g) g.textContent = XZ.watchGlobalText ? XZ.watchGlobalText() : '';
        var cur = bd.querySelector('#wvCur');
        if (cur) cur.textContent = XZ.watchStatusText ? XZ.watchStatusText() : '';
        var ut = useText();
        var utEl = bd.querySelector('#wvUseToday');
        if (utEl) utEl.textContent = ut.today;
        var unEl = bd.querySelector('#wvUseNights');
        if (unEl) unEl.textContent = ut.nights;
        var list = bd.querySelector('#wvPeople');
        if (list) list.innerHTML = personRows();
        var log = bd.querySelector('#wvLog');
        if (log) log.innerHTML = logRows();
        var plist = bd.querySelector('#wvPermList');
        if (plist) { plist.innerHTML = permRows(); bindPermRows(); }
        bindPeople();
        var m = bd.querySelector('#wvMaster');
        if (m) m.checked = XZ.watchCfg().on;
        bd.querySelectorAll('[data-wcid]').forEach(function (i) { i.disabled = m ? !m.checked : false; });
        syncKnockFields();
      }
      function bindPeople() {
        bd.querySelectorAll('[data-wcid]').forEach(function (inp) {
          inp.addEventListener('change', function () {
            XZ.watchOnSet(inp.getAttribute('data-wcid'), inp.checked);
            paintMonitor();
            try { document.dispatchEvent(new CustomEvent('xz:care')); } catch (e) {}
          });
        });
        /* 行尾那枚「权限」与点名字都进同一页（2026-12-08）：逐位范围不再另开弹层，
           开关、范围、TA 行为、按人功能都在「这一位的权限」里。
           2026-12-15 起这一页归在「监视 → 联系人权限」页签里，入口仍是这枚钮。 */
        bd.querySelectorAll('[data-wscope-cid]').forEach(function (b) {
          b.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            var cid = b.getAttribute('data-wscope-cid');
            if (XZ.go) XZ.go('perm?cid=' + encodeURIComponent(cid));
            else location.hash = '#/perm?cid=' + encodeURIComponent(cid);
          });
        });
        /* 点名字＝这一位的独立页（2026-12-08）。开关在行内另有自己的 handler，
           这里只在名字那一块上接。 */
        bd.querySelectorAll('[data-wperson]').forEach(function (p) {
          function go() {
            var cid = p.getAttribute('data-wperson');
            if (XZ.go) XZ.go('watch/contact?cid=' + encodeURIComponent(cid));
            else location.hash = '#/watch/contact?cid=' + encodeURIComponent(cid);
          }
          p.addEventListener('click', function (e) {
            if (e.target && e.target.closest && e.target.closest('input,button')) return;
            go();
          });
          p.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); }
          });
        });
      }
      paintMonitor();

      var master = bd.querySelector('#wvMaster');
      if (master) master.addEventListener('change', function () {
        XZ.watchSet({ on: master.checked });
        paintMonitor();
      });
      var allOff = bd.querySelector('#wvAllOff');
      if (allOff) allOff.addEventListener('click', function () {
        XZ.watchAllOff();
        paintMonitor();
      });
      /* 数字格：落账之后必须把「规整后的真值」写回框里（2026-12-03 同类问题扫查）。
         旧代码只 watchSet 不回写：填 9999 时存档夹到 1440、框里还写着 9999，
         关掉再开又变 1440 —— 与回话节奏「莫名其妙回弹」同族。
         区间那一头被带着改（下限顶过上限）也一起回写；只有真被夹过才说一句。 */
      var WATCH_FIELDS = [['wvMin', 'minMin'], ['wvMax', 'maxMin'], ['wvDurMin', 'durMin'],
        ['wvDurMax', 'durMax'], ['wvQuote', 'quotePct'], ['wvLeak', 'leakPct'],
        ['wvLeakCool', 'leakCoolMin'], ['wvFwdMin', 'fwdMin'], ['wvFwdMax', 'fwdMax']];
      function syncWatchFields() {
        var c = XZ.watchCfg();
        WATCH_FIELDS.forEach(function (f) {
          var e2 = bd.querySelector('#' + f[0]);
          if (e2) e2.value = c[f[1]];
        });
      }
      function wireNum(id, patchFn) {
        var el = bd.querySelector('#' + id);
        if (!el) return;
        el.addEventListener('change', function () {
          var typed = String(el.value == null ? '' : el.value).trim();
          var v = num(el.value, 0);
          var p = patchFn(v);
          if (p) XZ.watchSet(p);
          syncWatchFields();
          if (isFinite(num(typed, NaN)) && num(typed, NaN) !== num(el.value, NaN) && XZ.toast) {
            XZ.toast('已保存 · 这里只能填 ' + (el.getAttribute('min') || '?') + '~' +
              (el.getAttribute('max') || '?') + '，已改成 ' + el.value);
          }
        });
      }
      wireNum('wvMin', function (v) { return { minMin: Math.max(1, v) }; });
      wireNum('wvMax', function (v) { return { maxMin: Math.max(1, v) }; });
      wireNum('wvDurMin', function (v) { return { durMin: Math.max(1, v) }; });
      wireNum('wvDurMax', function (v) { return { durMax: Math.max(1, v) }; });
      wireNum('wvQuote', function (v) { return { quotePct: Math.max(0, Math.min(100, v)) }; });
      wireNum('wvLeak', function (v) { return { leakPct: Math.max(0, Math.min(100, v)) }; });
      wireNum('wvLeakCool', function (v) { return { leakCoolMin: Math.max(0, Math.min(240, v)) }; });
      wireNum('wvFwdMin', function (v) { return { fwdMin: Math.max(1, Math.min(9999, v)) }; });
      wireNum('wvFwdMax', function (v) { return { fwdMax: Math.max(1, Math.min(9999, v)) }; });
      /* 两条功能的开关（2026-12-25 用户：「还需要有开启或关闭的按钮」）：
         关掉＝彻底不触发（概率照样留着，再开起来沿用原值）；关着时概率框置灰。 */
      [['wvQuoteOn', 'quoteOn', 'wvQuote'], ['wvLeakOn', 'leakOn', 'wvLeak']].forEach(function (p) {
        var sw = bd.querySelector('#' + p[0]);
        if (!sw) return;
        sw.addEventListener('change', function () {
          var patch = {}; patch[p[1]] = !!this.checked;
          XZ.watchSet(patch);
          var inp = bd.querySelector('#' + p[2]);
          if (inp) inp.disabled = !this.checked;
        });
      });
      /* 来敲门（2026-12-05）：概率与节奏落 settings.watch.knock。
         ⚠ watchSet 是「整格替换」，必须把四格一起递过去；只递一格会把其余清回出厂值。 */
      function knockPatch(patch) {
        var k = XZ.watchCfg().knock;
        var out = { on: k.on, pct: k.pct, coolMin: k.coolMin, daily: k.daily };
        Object.keys(patch || {}).forEach(function (key) { out[key] = patch[key]; });
        return { knock: out };
      }
      function syncKnockFields() {
        var k = XZ.watchCfg().knock;
        [['wvKnockPct', k.pct], ['wvKnockCool', k.coolMin], ['wvKnockDaily', k.daily]].forEach(function (p) {
          var el = bd.querySelector('#' + p[0]);
          if (el) el.value = p[1];
        });
        var on = bd.querySelector('#wvKnockOn');
        if (on) on.checked = k.on;
        var st = bd.querySelector('#wvKnockStat');
        if (st) st.textContent = knockStatText();
      }
      /* 与 wireNum 同一口径：watchSet 会把数夹进合法区间，夹完必须写回框里。 */
      function wireKnockNum(id, key, lo, hi) {
        var el = bd.querySelector('#' + id);
        if (!el) return;
        el.addEventListener('change', function () {
          var typed = String(el.value == null ? '' : el.value).trim();
          var patch = {};
          patch[key] = Math.max(lo, Math.min(hi, num(el.value, lo)));
          XZ.watchSet(knockPatch(patch));
          syncKnockFields();
          if (isFinite(num(typed, NaN)) && num(typed, NaN) !== num(el.value, NaN) && XZ.toast) {
            XZ.toast('已保存 · 这里只能填 ' + lo + '~' + hi + '，已改成 ' + el.value);
          }
        });
      }
      wireKnockNum('wvKnockPct', 'pct', 0, 100);
      wireKnockNum('wvKnockCool', 'coolMin', 1, 120);
      wireKnockNum('wvKnockDaily', 'daily', 0, 24);
      var knockOn = bd.querySelector('#wvKnockOn');
      if (knockOn) knockOn.addEventListener('change', function () {
        XZ.watchSet(knockPatch({ on: knockOn.checked }));
        syncKnockFields();
      });
      /* 两处同一枚动作：第一屏那枚「试一次敲门」与「来敲门」块里那枚「现在敲一次」。
         门开在聊天页；人还在监视页时会先跳过去，mount 之后补敲（见 js/knock.js）。 */
      bd.querySelectorAll('[data-knock-test]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (XZ.Knock && XZ.Knock.test) XZ.Knock.test();
        });
      });
      var peek = bd.querySelector('#wvPeek');
      if (peek) peek.addEventListener('click', function () {
        var p = XZ.watchPeople ? XZ.watchPeople() : [];
        var cid = p.length ? p[0].cid : XZ.contactId();
        if (!XZ.watchStartNow(cid)) { if (XZ.toast) XZ.toast('这一位现在没开监视。'); return; }
        XZ.touch();
        if (XZ.watchChromePaint) XZ.watchChromePaint();
        paintMonitor();
      });

      /* 休息 */
      function restPaint() {
        var st = bd.querySelector('#wvRestSt');
        if (st) st.textContent = XZ.careRestStatus ? XZ.careRestStatus() : '';
      }
      /* 与 wireNum 同一口径：careSet 会把数夹进合法区间，夹完必须写回框里
         （旧代码只写存档，框里留着越界值，重进页面又换成另一个数）。 */
      function careNum(id, patchFn, getFn) {
        var el = bd.querySelector('#' + id);
        if (!el) return;
        el.addEventListener('change', function () {
          var typed = String(el.value == null ? '' : el.value).trim();
          var v = num(el.value, 0);
          var c = XZ.careSet(patchFn(v));
          var real = getFn(c);
          el.value = real;
          if (isFinite(num(typed, NaN)) && num(typed, NaN) !== num(real, NaN) && XZ.toast) {
            XZ.toast('已保存 · 这里只能填 ' + (el.getAttribute('min') || '?') + '~' +
              (el.getAttribute('max') || '?') + '，已改成 ' + real);
          }
          restPaint();
        });
      }
      function careBool(id, patchFn) {
        var el = bd.querySelector('#' + id);
        if (!el) return;
        el.addEventListener('change', function () {
          XZ.careSet(patchFn(el.checked));
        });
      }
      careBool('wvRestOn', function (v) { return { rest: { on: v } }; });
      careBool('wvHard', function (v) { return { rest: { hard: v } }; });
      careNum('wvWork', function (v) { return { rest: { workMin: v } }; }, function (c) { return c.rest.workMin; });
      careNum('wvRestSec', function (v) { return { rest: { restSec: v } }; }, function (c) { return c.rest.restSec; });
      careNum('wvIdle', function (v) { return { rest: { idleMin: v } }; }, function (c) { return c.rest.idleMin; });
      careNum('wvSnooze', function (v) { return { rest: { snooze: v } }; }, function (c) { return c.rest.snooze; });
      careNum('wvSnoozeMin', function (v) { return { rest: { snoozeMin: v } }; }, function (c) { return c.rest.snoozeMin; });
      var restTest = bd.querySelector('#wvRestTest');
      if (restTest) restTest.addEventListener('click', function () { XZ.careRestTest(); });
      /* 护眼页签补一枚「现在试一次」（2026-12-04）：休息/夜间都有，就它没有；
         走的是联系人替你开的同一条路（careEyeForceTest），不是另写一套滤镜。 */
      var eyeTest = bd.querySelector('#wvEyeTest');
      if (eyeTest) eyeTest.addEventListener('click', function () {
        if (!XZ.careEyeForceTest()) { if (XZ.toast) XZ.toast('现在没有联系人开着监视。'); return; }
        eyesPaint();
      });

      /* 护眼 */
      function eyesPaint() {
        var e = XZ.careCfg().eyes;
        var w = bd.querySelector('#wvWarm'), d = bd.querySelector('#wvDim');
        if (w) w.value = e.warm;
        if (d) d.value = e.dim;
        var wv = bd.querySelector('#wvWarmV'), dv = bd.querySelector('#wvDimV');
        if (wv) wv.textContent = e.warm;
        if (dv) dv.textContent = e.dim;
        var st = bd.querySelector('#wvEyeSt');
        if (st) st.textContent = XZ.careEyeStatus ? XZ.careEyeStatus() : '';
      }
      bd.querySelectorAll('[data-wseg]').forEach(function (b) {
        b.addEventListener('click', function () {
          var path = b.getAttribute('data-wseg').split('.');
          var v = b.getAttribute('data-v');
          var patch = { eyes: { mode: v } };
          if (path[0] === 'night') patch = { night: { mode: v } };
          XZ.careSet(patch);
          var grp = b.parentNode;
          if (grp) grp.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
          if (path[0] === 'eyes') eyesPaint();
        });
      });
      var eyeFrom = bd.querySelector('#wvEyeFrom'), eyeTo = bd.querySelector('#wvEyeTo');
      if (eyeFrom) eyeFrom.addEventListener('change', function () { XZ.careSet({ eyes: { from: eyeFrom.value } }); });
      if (eyeTo) eyeTo.addEventListener('change', function () { XZ.careSet({ eyes: { to: eyeTo.value } }); });
      var warm = bd.querySelector('#wvWarm'), dim = bd.querySelector('#wvDim');
      function eyePreview() {
        var e = XZ.careCfg().eyes;
        var wv = bd.querySelector('#wvWarmV'), dv = bd.querySelector('#wvDimV');
        if (wv) wv.textContent = warm.value;
        if (dv) dv.textContent = dim.value;
        try {
          document.documentElement.style.setProperty('--eye-warm', (num(warm.value, 25) / 60 * 0.35).toFixed(3));
          document.documentElement.style.setProperty('--eye-dim', (num(dim.value, 8) / 30 * 0.30).toFixed(3));
        } catch (e2) {}
      }
      if (warm) warm.addEventListener('input', eyePreview);
      if (dim) dim.addEventListener('input', eyePreview);
      if (warm) warm.addEventListener('change', function () { XZ.careSet({ eyes: { warm: num(warm.value, 25) } }); });
      if (dim) dim.addEventListener('change', function () { XZ.careSet({ eyes: { dim: num(dim.value, 8) } }); });
      bd.querySelectorAll('[data-wpreset]').forEach(function (b) {
        b.addEventListener('click', function () {
          var p = b.getAttribute('data-wpreset').split(',');
          XZ.careSet({ eyes: { warm: +p[0], dim: +p[1] } });
          eyesPaint();
        });
      });
      careNum('wvEyeForce', function (v) { return { eyes: { forcePct: v } }; }, function (c) { return c.eyes.forcePct; });
      careBool('wvMotion', function (v) { return { eyes: { motion: v } }; });
      careBool('wvRead', function (v) { return { eyes: { read: v } }; });

      /* 健康提醒（2026-12-20） */
      function remMutePaint() {
        var tip = bd.querySelector('#wvRemMuteTip'), btn = bd.querySelector('#wvRemMuteBtn');
        if (!tip || !btn) return;
        var on = !!(XZ.careRemindMuted && XZ.careRemindMuted());
        tip.textContent = on ? '今晚已静音 · 明早自动恢复' : '夜里不想被打扰？点右边今晚静音，明早自动恢复';
        btn.textContent = on ? '恢复提醒' : '今晚不提醒';
      }
      function remindPaint() {
        ['move', 'water', 'eyes', 'stretch', 'breath', 'meal'].forEach(function (k) {
          var st = bd.querySelector('#wvRemSt_' + k);
          if (st) st.textContent = XZ.careRemindStatus ? XZ.careRemindStatus(k) : '';
        });
        remMutePaint();
      }
      var REM_LIMITS = [
        ['wvRemMoveCool', 'wvRemMoveCoolOff', 'move', 'coolMin', 60],
        ['wvRemMoveDaily', 'wvRemMoveDailyOff', 'move', 'dailyMax', 6],
        ['wvRemWaterCool', 'wvRemWaterCoolOff', 'water', 'coolMin', 60],
        ['wvRemWaterDaily', 'wvRemWaterDailyOff', 'water', 'dailyMax', 5],
        ['wvRemEyesCool', 'wvRemEyesCoolOff', 'eyes', 'coolMin', 60],
        ['wvRemEyesDaily', 'wvRemEyesDailyOff', 'eyes', 'dailyMax', 5],
        ['wvRemStretchCool', 'wvRemStretchCoolOff', 'stretch', 'coolMin', 60],
        ['wvRemStretchDaily', 'wvRemStretchDailyOff', 'stretch', 'dailyMax', 5],
        ['wvRemBreathCool', 'wvRemBreathCoolOff', 'breath', 'coolMin', 60],
        ['wvRemBreathDaily', 'wvRemBreathDailyOff', 'breath', 'dailyMax', 5]
      ];
      function remOffSync() {
        var c = XZ.careCfg().remind;
        REM_LIMITS.forEach(function (f) {
          var chk = bd.querySelector('#' + f[1]), inp = bd.querySelector('#' + f[0]);
          if (!chk) return;
          var v = c[f[2]][f[3]];
          chk.checked = v === 0;
          if (inp) {
            inp.disabled = v === 0;
            if (v === 0) inp.value = 0;
          }
        });
      }
      function remNumField(id, kind, key, lo, hi, dflt) {
        var el = bd.querySelector('#' + id);
        if (!el) return;
        el.addEventListener('change', function () {
          var typed = String(el.value == null ? '' : el.value).trim();
          var v = Math.max(lo, Math.min(hi, num(el.value, dflt)));
          var p = {}; p[kind] = {}; p[kind][key] = v;
          XZ.careSet({ remind: p });
          var c = XZ.careCfg().remind;
          el.value = kind === 'meal' ? c.meal[key] : c[kind][key];
          if (isFinite(num(typed, NaN)) && num(typed, NaN) !== num(el.value, NaN) && XZ.toast) {
            XZ.toast('已保存 · 这里只能填 ' + lo + '~' + hi + '，已改成 ' + el.value);
          }
          remOffSync();
          remindPaint();
        });
      }
      var remOn = bd.querySelector('#wvRemOn');
      if (remOn) remOn.addEventListener('change', function () {
        XZ.careSet({ remind: { on: remOn.checked } });
        remindPaint();
      });
      ['move', 'water', 'eyes', 'stretch', 'breath'].forEach(function (k) {
        var sw = bd.querySelector('#wvRem' + (k.charAt(0).toUpperCase() + k.slice(1)) + 'On');
        if (!sw) return;
        sw.addEventListener('change', function () {
          var p = {}; p[k] = { on: sw.checked };
          XZ.careSet({ remind: p });
          remindPaint();
        });
      });
      remNumField('wvRemMoveGap', 'move', 'gapMin', 1, 360, 30);
      remNumField('wvRemMovePct', 'move', 'pct', 0, 100, 15);
      remNumField('wvRemMoveCool', 'move', 'coolMin', 0, 240, 60);
      remNumField('wvRemMoveDaily', 'move', 'dailyMax', 0, 99, 6);
      remNumField('wvRemWaterGap', 'water', 'gapMin', 1, 360, 30);
      remNumField('wvRemWaterPct', 'water', 'pct', 0, 100, 12);
      remNumField('wvRemWaterCool', 'water', 'coolMin', 0, 240, 60);
      remNumField('wvRemWaterDaily', 'water', 'dailyMax', 0, 99, 5);
      remNumField('wvRemEyesGap', 'eyes', 'gapMin', 1, 360, 30);
      remNumField('wvRemEyesPct', 'eyes', 'pct', 0, 100, 12);
      remNumField('wvRemEyesCool', 'eyes', 'coolMin', 0, 240, 60);
      remNumField('wvRemEyesDaily', 'eyes', 'dailyMax', 0, 99, 5);
      remNumField('wvRemStretchGap', 'stretch', 'gapMin', 1, 360, 30);
      remNumField('wvRemStretchPct', 'stretch', 'pct', 0, 100, 12);
      remNumField('wvRemStretchCool', 'stretch', 'coolMin', 0, 240, 60);
      remNumField('wvRemStretchDaily', 'stretch', 'dailyMax', 0, 99, 5);
      remNumField('wvRemBreathGap', 'breath', 'gapMin', 1, 360, 30);
      remNumField('wvRemBreathPct', 'breath', 'pct', 0, 100, 12);
      remNumField('wvRemBreathCool', 'breath', 'coolMin', 0, 240, 60);
      remNumField('wvRemBreathDaily', 'breath', 'dailyMax', 0, 99, 5);
      remNumField('wvRemMealGap', 'meal', 'gapMin', 1, 60, 5);
      remNumField('wvRemMealPct', 'meal', 'pct', 0, 100, 1);
      /* 夜间规则（2026-12-20）：时刻可调，概率/冷却/上限/多久没碰手机算睡了都可调。 */
      function remNightNum(id, key, lo, hi, dflt) {
        var el = bd.querySelector('#' + id);
        if (!el) return;
        el.addEventListener('change', function () {
          var typed = String(el.value == null ? '' : el.value).trim();
          var v = Math.max(lo, Math.min(hi, num(el.value, dflt)));
          var p = { night: {} }; p.night[key] = v;
          XZ.careSet({ remind: p });
          var c = XZ.careCfg().remind.night;
          el.value = c[key];
          if (isFinite(num(typed, NaN)) && num(typed, NaN) !== num(el.value, NaN) && XZ.toast) {
            XZ.toast('已保存 · 这里只能填 ' + lo + '~' + hi + '，已改成 ' + el.value);
          }
          remindPaint();
        });
      }
      function remNightTime(id, key) {
        var tm = bd.querySelector('#' + id);
        if (!tm) return;
        tm.addEventListener('change', function () {
          var p = { night: {} }; p.night[key] = tm.value;
          XZ.careSet({ remind: p });
          tm.value = XZ.careCfg().remind.night[key];
          remindPaint();
        });
      }
      remNightTime('wvRemNightFrom', 'from');
      remNightTime('wvRemNightTo', 'to');
      remNightTime('wvRemDeepFrom', 'deepFrom');
      remNightNum('wvRemNightPct', 'pct', 0, 100, 15);
      remNightNum('wvRemNightCool', 'coolMin', 0, 240, 45);
      remNightNum('wvRemNightDaily', 'dailyMax', 0, 99, 2);
      remNightNum('wvRemAwakeMin', 'awakeMin', 0, 120, 20);
      var remMuteBtn = bd.querySelector('#wvRemMuteBtn');
      if (remMuteBtn) remMuteBtn.addEventListener('click', function () {
        if (XZ.careRemindMuted && XZ.careRemindMuted()) XZ.careRemindUnmute();
        else if (XZ.careRemindMuteTonight) XZ.careRemindMuteTonight();
        remMutePaint();
        remindPaint();
      });
      REM_LIMITS.forEach(function (f) {
        var chk = bd.querySelector('#' + f[1]);
        if (!chk) return;
        chk.addEventListener('change', function () {
          var p = {}; p[f[2]] = {}; p[f[2]][f[3]] = chk.checked ? 0 : f[4];
          XZ.careSet({ remind: p });
          remOffSync();
          remindPaint();
        });
      });
      remOffSync();
      var remMealOn = bd.querySelector('#wvRemMealOn');
      if (remMealOn) remMealOn.addEventListener('change', function () {
        XZ.careSet({ remind: { meal: { on: remMealOn.checked } } });
        remindPaint();
      });
      var remMealMenu = bd.querySelector('#wvRemMealMenu');
      if (remMealMenu) remMealMenu.addEventListener('change', function () {
        var lines = String(remMealMenu.value == null ? '' : remMealMenu.value).split(/\r?\n/);
        XZ.careSet({ remind: { meal: { menu: lines } } });
        remMealMenu.value = (XZ.careCfg().remind.meal.menu || []).join('\n');
        remindPaint();
      });
      var remMealWheel = bd.querySelector('#wvRemMealWheel');
      if (remMealWheel) remMealWheel.addEventListener('click', function () {
        /* 先把框里还没失焦的改动落账，再按最新菜单开转盘 */
        if (remMealMenu && document.activeElement === remMealMenu) remMealMenu.dispatchEvent(new Event('change', { bubbles: true }));
        if (XZ.openMealWheel) XZ.openMealWheel();
      });
      [['B', 'breakfast'], ['L', 'lunch'], ['D', 'dinner']].forEach(function (pair) {
        var id = pair[0], slot = pair[1];
        [['From', slot + 'From'], ['To', slot + 'To']].forEach(function (tf) {
          var tm = bd.querySelector('#wvRemMeal' + id + tf[0]);
          if (!tm) return;
          tm.addEventListener('change', function () {
            var p = {}; p[tf[1]] = tm.value;
            XZ.careSet({ remind: { meal: p } });
            tm.value = XZ.careCfg().remind.meal[tf[1]];
            remindPaint();
          });
        });
        var sw = bd.querySelector('#wvRemMeal' + id + 'On');
        if (sw) sw.addEventListener('change', function () {
          var p = {}; p[slot + 'On'] = sw.checked;
          XZ.careSet({ remind: { meal: p } });
          remindPaint();
        });
      });
      bd.querySelectorAll('[data-remind-test]').forEach(function (b) {
        b.addEventListener('click', function () {
          var kind = b.getAttribute('data-remind-test');
          if (XZ.careRemindTest) XZ.careRemindTest(kind);
          remindPaint();
        });
      });
      bd.querySelectorAll('[data-remind-lib]').forEach(function (b) {
        b.addEventListener('click', function () {
          var kind = b.getAttribute('data-remind-lib');
          if (XZ.openToyLib) XZ.openToyLib(kind);
          else if (XZ.toast) XZ.toast('字卡库还没准备好，稍后再试。');
        });
      });
      var remPerm = bd.querySelector('#wvRemPerm');
      if (remPerm) remPerm.addEventListener('click', function () {
        if (!XZ.native || !XZ.native.ask) return;
        Promise.resolve(XZ.native.ask()).then(function (v) {
          if (XZ.toast) XZ.toast(v === 'granted' ? '通知权限已允许。' : '还没允许通知，到系统设置里给序字卡打开。');
        });
      });
      var remExact = bd.querySelector('#wvRemExact');
      if (remExact) remExact.addEventListener('click', function () {
        if (XZ.native && XZ.native.openExactAlarmSettings) {
          XZ.native.openExactAlarmSettings();
          if (XZ.toast) XZ.toast('在「闹钟和提醒」里允许序字卡，到点会更准时。');
        }
      });
      remindPaint();

      /* 夜间 */
      function nightPaint() {
        var st = bd.querySelector('#wvNightSt');
        if (st) st.textContent = XZ.careNightStatus ? XZ.careNightStatus() : '';
      }
      careBool('wvNightOn', function (v) { return { night: { on: v } }; });
      careNum('wvNightPct', function (v) { return { night: { pct: v } }; }, function (c) { return c.night.pct; });
      careNum('wvLockMin', function (v) { return { night: { lockMin: v } }; }, function (c) { return c.night.lockMin; });
      careNum('wvGrace', function (v) { return { night: { graceSec: v } }; }, function (c) { return c.night.graceSec; });
      careBool('wvOverride', function (v) { return { night: { override: v } }; });
      var nf = bd.querySelector('#wvNightFrom'), nt = bd.querySelector('#wvNightTo');
      if (nf) nf.addEventListener('change', function () { XZ.careSet({ night: { from: nf.value } }); nightPaint(); });
      if (nt) nt.addEventListener('change', function () { XZ.careSet({ night: { to: nt.value } }); nightPaint(); });
      bd.querySelectorAll('[data-wscope]').forEach(function (inp) {
        inp.addEventListener('change', function () {
          var patch = { night: { scopes: {} } };
          patch.night.scopes[inp.getAttribute('data-wscope')] = inp.checked;
          XZ.careSet(patch);
          nightPaint();
        });
      });
      var nightTest = bd.querySelector('#wvNightTest');
      if (nightTest) nightTest.addEventListener('click', function () { XZ.careNightTest(); nightPaint(); });

      function onCare() {
        try { paintMonitor(); restPaint(); remindPaint(); nightPaint(); eyesPaint(); } catch (e) {}
      }
      document.addEventListener('xz:care', onCare);
      /* 路由换页时把 document 级监听摘掉：这一页重进来会重新挂一份。 */
      return function () { document.removeEventListener('xz:care', onCare); };
    }
  };
  XZ.openWatchPage = function () { if (XZ.go) XZ.go('watch'); };

  /* ---------- 这一位的权限（#/perm?cid=…；老地址 #/watch/contact?cid=… 照旧）----------
     用户：「侧边栏的【功能开关】和【监视】功能联系人的权限没有结合啊，看不懂联系人
     到底有什么权限」。这一页把三块并在一处，数据全走 core，不另存：
       · TA 能做什么   —— XZ.PERMS（回复设置那批开关，按这一位读写）
       · TA 能看见什么 —— watchOn ＋ 五格范围 ＋ 最近看到
       · 能用哪些功能  —— per 功能的按人开关 ＋ 整台设备共用的状态
     ⚠ `#wvpOn` 与 `[data-wvps]` 是老量具的钩子（_smoke_settings_seg / _smoke_watch_conceal），
       别改名；五格始终画出来，监视没开时 disabled。 */
  var PERM_GROUPS = [
    { k: 'initiative', n: 'TA 主动做的' },
    { k: 'manner', n: 'TA 回话的样子' }
  ];
  var PP_SCOPES = [
    ['chats', '全部单聊', '你所有的单聊；群聊记录也走这一格'],
    ['history', '聊天历史', '能翻、能转你们这一本早前说过的话'],
    ['cross', '跨会话', '能把别处的话引过来、转过来'],
    ['usage', '使用时长', '能看到你今天用了多久'],
    ['routine', '作息', '能看到你深夜还醒着']
  ];
  XZ.ViewWatchPerson = {
    mount: function (root) {
      var m = /[?&]cid=([^&]+)/.exec(location.hash || '');
      var cid = m ? decodeURIComponent(m[1]) : (XZ.contactId ? XZ.contactId() : '');
      var c = (XZ.contact && XZ.contact(cid)) || {};
      var name = c.name || 'TA';

      function gateNote(permId) {
        var gate = XZ.featGateOf ? XZ.featGateOf(permId) : '';
        var why = gate && XZ.featOffReason ? XZ.featOffReason(gate, cid) : '';
        if (!why) return '';
        var gm = gate && XZ.featMap ? XZ.featMap[gate] : null;
        var gn = (gm && gm.name) || '这个功能';
        return why === 'device'
          ? '「' + gn + '」在这台设备上已关闭 · 去 设置 → 功能开关 打开'
          : '「' + gn + '」只对这位收着 · 到「能用」里打开';
      }
      function permRows(group) {
        return XZ.PERMS.filter(function (p) {
          return p.group === group && (!XZ.permAvailable || XZ.permAvailable(p.id));
        }).map(function (p) {
          var note = gateNote(p.id);
          var on = XZ.permOn(p.id, cid);
          return '<div class="ta-row' + (on ? '' : ' is-off') + '" data-pprow="' + p.id + '">' +
            '<div class="ta-k"><b>' + esc(p.name) + '</b><small class="ta-sum">' + esc(p.desc) +
            (note ? '<i class="pp-gate">' + esc(note) + '</i>' : '') + '</small></div>' +
            '<input type="checkbox" class="sw ta-sw" data-pperm="' + p.id + '" aria-label="' + esc(p.name) + '"' +
            (note ? ' disabled' : '') + (on ? ' checked' : '') + '>' +
            '</div>';
        }).join('');
      }
      function scopeCount() {
        if (!XZ.watchPermOn(cid)) return 0;
        return XZ.WATCH_SCOPES.filter(function (k) { return XZ.watchScopeOn(cid, k); }).length;
      }
      /* 已卸载的功能连列表都不该出现（2026-12-15）：计数与列表都先按整台设备装着的那几枚滤。 */
      function featOnCount() {
        return XZ.FEATS.filter(function (f) { return f.per && XZ.featOn(f.id) && XZ.featOn(f.id, cid); }).length;
      }
      function featAllCount() {
        return XZ.FEATS.filter(function (f) { return f.per && XZ.featOn(f.id); }).length;
      }
      function summaryLine() {
        var ps = XZ.permSummary ? XZ.permSummary(cid) : { on: 0 };
        var sc = XZ.watchScopeOf(cid);
        var see = XZ.watchPermOn(cid)
          ? [
              sc.chats ? '全部单聊' : '你们这本',
              sc.history ? '聊天历史' : '',
              sc.cross ? '跨会话' : '',
              sc.usage ? '使用时长' : '',
              sc.routine ? '作息' : ''
            ].filter(Boolean).join(' · ')
          : '只看你们这本聊天（监视收着）';
        var pn = XZ.FEATS.filter(function (f) { return f.per && XZ.featOn(f.id) && XZ.featOn(f.id, cid); })
          .map(function (f) { return f.name; });
        return '能做 ' + ps.on + ' 项；能看见 ' + see + '；这一位能用 ' +
          (pn.length ? pn.join('、') : (featAllCount() ? '（按人功能都收着）' : '（没有装按人功能）')) + '。';
      }
      function stat(n, label) {
        return '<div><b>' + n + '</b><small>' + label + '</small></div>';
      }
      function watchHTML() {
        var perOn = XZ.watchPermOn(cid);
        var globalOn = XZ.watchCfg().on;
        var sc = XZ.watchScopeOf(cid);
        var seen = XZ.watchSeenText ? XZ.watchSeenText(cid) : '';
        var logs = (XZ.watchLog ? (XZ.watchLog(cid, 8) || []) : []).filter(function (e) {
          return logLine(e) && (!XZ.watchLogVisible || XZ.watchLogVisible(e));
        });
        return '<div class="wv-card">' +
          '<div class="wv-hd"><span>TA 能看见什么</span><span class="wv-hd-s">监视是全天常驻的</span></div>' +
          '<div class="row"><span class="k">允许这位监视<small>关掉＝只看你们这本聊天，也不会再露相</small></span>' +
          '<input type="checkbox" class="sw" id="wvpOn" aria-label="允许' + esc(name) + '监视"' +
          (perOn ? ' checked' : '') + (globalOn ? '' : ' disabled') + '></div>' +
          (globalOn ? '' : '<p class="hint pp-warn">监视总开关关着（在监视页打开），下面五格先不起作用。</p>') +
          PP_SCOPES.map(function (s) {
            return '<div class="row"><span class="k">' + esc(s[1]) + '<small>' + esc(s[2]) + '</small></span>' +
              '<input type="checkbox" class="sw" data-wvps="' + s[0] + '"' + (sc[s[0]] ? ' checked' : '') +
              (perOn ? '' : ' disabled') + '></div>';
          }).join('') +
          '<p class="hint">最近看到：' + esc(seen || '还没有') + '</p>' +
          '<button class="pbtn ghost wide" type="button" id="wvpPeek"' + (perOn ? '' : ' disabled') +
          '>现在露一次相</button>' +
          '<div class="wv-hd" style="margin-top:10px"><span>最近看到</span><span class="wv-hd-s">只记这一位</span></div>' +
          (logs.length ? logs.map(function (e) {
            return '<div class="wv-logrow"><span>' + hhmm(e.at) + '</span><b>' + esc(e.name || name) +
              '</b><em>' + esc(logLine(e)) + '</em></div>';
          }).join('') : '<p class="hint">还没有翻看记录。</p>') +
          '<p class="hint">收回这一位只影响他自己；总开关与别的人不受影响。</p>' +
          '</div>';
      }
      function useHTML() {
        /* 已卸载的功能不在这页出现（2026-12-15）：整台设备卸掉哪一枚，联系人就没有这项权限。 */
        var perInstalled = XZ.FEATS.filter(function (f) { return f.per && XZ.featOn(f.id); });
        var rows = perInstalled.map(function (f) {
          var why = XZ.featOffReason ? XZ.featOffReason(f.id, cid) : '';
          var on = XZ.featOn(f.id, cid);
          return '<div class="ta-row' + (on ? '' : ' is-off') + '" data-pfrow="' + f.id + '">' +
            '<div class="ta-k"><b>' + esc(f.name) + '</b><small class="ta-sum">' + esc(f.desc) + '</small></div>' +
            '<input type="checkbox" class="sw ta-sw" data-pfeat="' + f.id + '" aria-label="' + esc(f.name) + '"' +
            (on ? ' checked' : '') + '></div>';
        }).join('');
        var dev = ['cards', 'gift', 'takeout', 'rp', 'ask', 'sticker', 'mic'].map(function (id) {
          var fm = XZ.featMap && XZ.featMap[id];
          if (!fm || !XZ.featOn(id)) return '';
          return '<span class="pp-chip on">' + esc(fm.name) + '</span>';
        }).join('');
        return '<div class="wv-card">' +
          '<div class="wv-hd"><span>这一位能用哪些功能</span><span class="wv-hd-s">按人各记</span></div>' +
          '<div class="pp-tools"><button type="button" class="pbtn ghost" data-pfall="1">全部开</button>' +
          '<button type="button" class="pbtn ghost" data-pfall="0">全部关</button></div>' +
          '<div class="pp-sub">这一位单独收的（这台设备仍装着）</div>' +
          (rows || '<p class="hint">这台设备没有装可单独授权的功能。</p>') +
          '<div class="pp-sub">这台设备共用的</div>' +
          '<div class="pp-chips">' + (dev || '<p class="hint">都关闭了。</p>') + '</div>' +
          '<p class="hint">整台设备开不开启，在「设置 → 功能开关」里改；已关闭的功能不在这页列表里；这里只管这一位能不能用。</p>' +
          '<button class="pbtn ghost wide" type="button" id="wvpGoFeats">去功能开关 ›</button>' +
          '</div>';
      }
      /* 翻字卡动画（2026-12-24 用户：「有概率联系人自己打开这个动画，可以调整概率
         或关闭，也可以由用户自己点击动画按钮打开页面」→「在联系人的权限里」）：
         这一位的权限页里多一张卡——自动翻开关、概率、冷却与「打开翻字卡动画」按钮。
         读写与回复设置同一本账（settings.byCid[cid] 的 cardSearchAutoOn / cardSearchPct /
         cardSearchCoolMin），不另存；按钮回聊天页按这一位开试看（XZ.cxCardSearchPreview）。 */
      function cardAnimHTML() {
        var s = XZ.settingsOf ? XZ.settingsOf(cid) : {};
        var on = s.cardSearchAutoOn !== false;
        var pct = s.cardSearchPct == null ? 25 : Math.max(0, Math.min(100, Math.round(Number(s.cardSearchPct) || 0)));
        var cool = s.cardSearchCoolMin == null ? 0 : Math.max(0, Math.min(1440, Math.round(Number(s.cardSearchCoolMin) || 0)));
        return '<div class="wv-card" id="wvpCardAnim">' +
          '<div class="wv-hd"><span>翻字卡动画</span><span class="wv-hd-s">回复前自己翻几张字卡</span></div>' +
          '<div class="row"><span class="k">让 TA 自己翻字卡<small>准备回复时有概率自己打开翻字卡动画；关掉＝只保留你手动点开</small></span>' +
          '<input type="checkbox" class="sw" id="wvpCardAuto" aria-label="让 TA 自己翻字卡"' +
          (on ? ' checked' : '') + '></div>' +
          '<div class="row"><span class="k">自动翻开概率<small>0~100%；0＝从不自动翻开</small></span>' +
          '<div class="num"><input class="input" id="wvpCardPct" type="number" min="0" max="100" value="' + pct + '"><span>%</span></div></div>' +
          '<div class="row"><span class="k">两次至少隔<small>0~1440 分钟；0＝不冷却</small></span>' +
          '<div class="num"><input class="input" id="wvpCardCool" type="number" min="0" max="1440" value="' + cool + '"><span>分</span></div></div>' +
          (!on || pct <= 0 ? '<p class="hint" id="wvpCardTip">' : '<p class="hint" id="wvpCardTip" hidden>') +
          '自动翻开关着或概率是 0：TA 不会自己打开，只保留你手动点开。</p>' +
          '<button class="pbtn ghost wide" type="button" id="wvpCardPlay">打开翻字卡动画</button>' +
          '</div>';
      }
      function body() {
        var ps = XZ.permSummary ? XZ.permSummary(cid) : { on: 0 };
        return '<div class="wv-card pp-over" id="wvPersonCard">' +
          '<div class="wv-person' + (XZ.watchAlways(cid) ? ' on' : '') + '" data-cid="' + esc(cid) + '">' +
          '<span class="wv-ava">' + (XZ.faceHTML ? XZ.faceHTML(cid) : '') + '</span>' +
          '<span class="wv-pn"><b>' + esc(name) + '</b><small>' +
          esc(XZ.watchStatusText ? XZ.watchStatusText(cid) : '') + '</small></span>' +
          '</div>' +
          '<div class="pp-stats">' + stat(ps.on, '能做') + stat(scopeCount(), '能看见') +
          stat(featOnCount() + '/' + featAllCount(), '能用') + '</div>' +
          '<p class="pp-line">' + esc(summaryLine()) + '</p>' +
          '</div>' +
          '<div class="pg-bar" id="wvpSegs"></div>' +
          '<section class="pg-seg" data-pseg-body="act">' +
          '<div class="wv-card">' +
          '<div class="wv-hd"><span>TA 能做什么</span><span class="wv-hd-s">开关即存 · 概率去回复设置调</span></div>' +
          '<div class="pp-tools"><button type="button" class="pbtn ghost" data-ppall="1">全部开</button>' +
          '<button type="button" class="pbtn ghost" data-ppall="0">全部关</button></div>' +
          PERM_GROUPS.map(function (g) {
            return '<div class="pp-sub">' + g.n + '</div>' + permRows(g.k);
          }).join('') +
          '<p class="hint">这里只有开／关；概率、等待、条数仍在回复设置里调。</p>' +
          '</div>' +
          cardAnimHTML() +
          '</section>' +
          '<section class="pg-seg" data-pseg-body="see">' + watchHTML() + '</section>' +
          '<section class="pg-seg" data-pseg-body="use">' + useHTML() + '</section>';
      }
      root.innerHTML = '<div class="view wv-page">' +
        '<header class="topbar wv-bar"><button class="tb" id="wvpBack" type="button" aria-label="返回">' + XZ.icon.back + '</button>' +
        '<span class="tb-title">' + esc(name) + ' · 权限</span></header>' +
        '<div class="vbody wv-body" id="wvpBody">' + body() + '</div></div>';
      var bd = root.querySelector('#wvpBody');
      root.querySelector('#wvpBack').addEventListener('click', function () {
        if (XZ.back) XZ.back('watch'); else if (XZ.go) XZ.go('watch');
      });
      function initSeg() {
        var bar = bd.querySelector('#wvpSegs');
        if (!bar || !XZ.pageSeg) return;
        XZ.pageSeg({
          bar: bar, key: 'perm-' + cid,
          groups: [{ k: 'act', n: '能做' }, { k: 'see', n: '能看见' }, { k: 'use', n: '能用' }]
        });
      }
      function paint() {
        var vb = bd.closest ? bd.closest('.vbody') : null;
        var top = vb ? vb.scrollTop : 0;
        bd.innerHTML = body();
        bind();
        initSeg();
        if (vb) vb.scrollTop = top;
      }
      function bind() {
        var sw = bd.querySelector('#wvpOn');
        if (sw) sw.addEventListener('change', function () {
          XZ.watchOnSet(cid, this.checked);
          paint();
        });
        bd.querySelectorAll('[data-wvps]').forEach(function (inp) {
          inp.addEventListener('change', function () {
            var patch = {};
            patch[inp.getAttribute('data-wvps')] = inp.checked;
            if (patch.chats === false) patch.cross = false;
            XZ.watchScopeSet(cid, patch);
            paint();
          });
        });
        var peek = bd.querySelector('#wvpPeek');
        if (peek) peek.addEventListener('click', function () {
          if (!XZ.watchStartNow(cid)) { if (XZ.toast) XZ.toast('这一位现在没开监视。'); return; }
          XZ.touch();
          paint();
          if (XZ.toast) XZ.toast('露一次相了');
        });
        bd.querySelectorAll('input[data-pperm]').forEach(function (inp) {
          inp.addEventListener('change', function () {
            XZ.permSet(inp.getAttribute('data-pperm'), inp.checked, cid);
            paint();
          });
        });
        bd.querySelectorAll('input[data-pfeat]').forEach(function (inp) {
          inp.addEventListener('change', function () {
            XZ.featSet(inp.getAttribute('data-pfeat'), inp.checked, cid);
            paint();
          });
        });
        /* 翻字卡动画这一张卡：改数字/拨开关就地更新，不整页重画（2026-12-24）。
           以前这里 `XZ.touch()` 之后调 `paint()`，把整页 `bd.innerHTML = body()` 重建：
           正在编辑的输入框被摘掉 → 手机键盘当场收起 → 页面/滚动位置跟着一跳
           （用户报「在设置里修改数值时屏幕会莫名其妙上弹」）。照通话设置数字格同一
           口径：夹值写回框、落账、只刷新那张卡里的提示，不重建 DOM。 */
        function cardAnimTipSync() {
          var st = XZ.settingsOf ? XZ.settingsOf(cid) : {};
          var onNow = st.cardSearchAutoOn !== false;
          var pctNow = st.cardSearchPct == null ? 25 : Number(st.cardSearchPct) || 0;
          var tip = bd.querySelector('#wvpCardTip');
          if (tip) tip.hidden = !(!onNow || pctNow <= 0);
        }
        var cardAuto = bd.querySelector('#wvpCardAuto');
        if (cardAuto) cardAuto.addEventListener('change', function () {
          XZ.settingSet(cid, 'cardSearchAutoOn', !!this.checked);
          XZ.touch();
          cardAnimTipSync();
        });
        [['#wvpCardPct', 'cardSearchPct', 100], ['#wvpCardCool', 'cardSearchCoolMin', 1440]].forEach(function (it) {
          var el = bd.querySelector(it[0]);
          if (!el) return;
          el.addEventListener('change', function () {
            var raw = String(this.value == null ? '' : this.value).trim();
            if (!raw || !isFinite(Number(raw))) {
              /* 空框/乱填不动存档，把真值写回框里（与回话节奏数字格同一口径） */
              var cur = XZ.settingsOf ? XZ.settingsOf(cid) : {};
              this.value = cur[it[1]] == null ? (it[1] === 'cardSearchPct' ? 25 : 0) : cur[it[1]];
              return;
            }
            var v = Math.max(0, Math.min(it[2], Math.round(Number(raw))));
            this.value = v;
            XZ.settingSet(cid, it[1], v);
            XZ.touch();
            cardAnimTipSync();
          });
        });
        var cardPlay = bd.querySelector('#wvpCardPlay');
        if (cardPlay) cardPlay.addEventListener('click', function () {
          if (XZ.switchContact) XZ.switchContact(cid);
          if (XZ.go) XZ.go('home'); else location.hash = '#/home';
          var tries = 0;
          var run = function () {
            if (XZ.cxCardSearchPreview && XZ.contactId && XZ.contactId() === cid) {
              XZ.cxCardSearchPreview();
              return;
            }
            if (++tries < 24) { setTimeout(run, 150); return; }
            if (XZ.toast) XZ.toast('聊天页还没准备好，稍后再试');
          };
          setTimeout(run, 320);
        });
        bd.querySelectorAll('[data-ppall]').forEach(function (b) {
          b.addEventListener('click', function () {
            var on = b.getAttribute('data-ppall') === '1';
            var map = {};
            XZ.PERMS.forEach(function (p) {
              if (p.group === 'entry') return;
              /* 「全部开」不把「TA 自己换装扮」一起打开：那一枚照原厂要亲手授权，
                 批量开等于绕过用户对 TA 动外观的那道确认；想开就单独拨。 */
              if (on && p.id === 'deco') return;
              map[p.id] = on;
            });
            XZ.permSetMany(map, cid);
            paint();
            if (XZ.toast) XZ.toast(on ? '这一位的 TA 行为都打开了' : '这一位的 TA 行为都关掉了');
          });
        });
        bd.querySelectorAll('[data-pfall]').forEach(function (b) {
          b.addEventListener('click', function () {
            var on = b.getAttribute('data-pfall') === '1';
            XZ.FEATS.forEach(function (f) { if (f.per && XZ.featOn(f.id)) XZ.featSet(f.id, on, cid); });
            paint();
            if (XZ.toast) XZ.toast(on ? '这一位能用的功能都打开了' : '这一位能用的功能都收着了');
          });
        });
        var goF = bd.querySelector('#wvpGoFeats');
        if (goF) goF.addEventListener('click', function () {
          if (XZ.go) XZ.go('feats');
        });
      }
      bind();
      initSeg();
      /* 别处改了（总开关、露相钟走点）就重画这一页 */
      var onCare = function () { paint(); };
      document.addEventListener('xz:care', onCare);
      return function () { document.removeEventListener('xz:care', onCare); };
    }
  };
  /* 新名字与老名字是同一页：抽屉/功能开关/回复设置走 #/perm?cid=，书签与老量具
     仍走 #/watch/contact?cid=。别复制成两份，改一处另一处就跟不上。 */
  XZ.ViewPermPerson = XZ.ViewWatchPerson;
})();
