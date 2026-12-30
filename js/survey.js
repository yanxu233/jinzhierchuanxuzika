/* 批量问卷 · 设计 / 发送 / 作答 / 交卷
   ------------------------------------------------------------
   参考 mochi「批量设置问卷」：一次出好几道题，发出去在聊天里落成**一张长卡**，
   TA 逐题作答，进度回写同一张卡，交卷后点卡看每题的答案。

   跟单题「出题卷」（js/ask.js）的分工：
     · ask.js  = 一道题一张卡，题型四种（含排序），有配图、反问池
     · survey.js = 多道题一张卷，题型三种（单选/多选/文字题），无配图
   两边**不共用状态**，也互不改写对方的量具判据（ask 那边有 11 个量具在守）。

   数据全部挂在消息上（kind:'survey' ＋ survey:{}），跟那本聊天一起存档/导出/清屏，
   「联系人答题」＝本机脚本代答，和 ask 的 judge() 同一套口径：
     单选抽一个、多选按 pickMin~max 区间抽、文字题按题目设的区间从字卡池抽（默认 1~2 张、可设 1~99）用 XZ.joinCards 拼。

   面板草稿记本机 localStorage（xz.survey.draft），发出去后保留题目，方便再发一轮；
   ⚠ 每轮是**新消息**，答案只写在自己那条上，不与上一轮串。
   ------------------------------------------------------------ */
(function () {
  'use strict';
  var XZ = window.XZ;

  var DRAFT_KEY = 'xz.survey.draft';
  var MIN_Q = 1;       /* 至少一道题才算卷 */
  var MIN_OPTS = 2;    /* 选择题至少两个答案 */
  /* 评分（2026-12-20）：满分可设 5~100（出厂 10），TA 在 1~满分里随机打分。
     与 ask.js 同一套区间与五档分段（两文件各留一份，别互相依赖内部常量）。 */
  var SAT_DEF = 10, SAT_MIN = 5, SAT_MAX = 100;
  var SAT_LABELS = ['欠佳', '一般', '合格', '良好', '优秀'];
  function satMaxClamp(v) {
    v = Math.round(Number(v));
    if (!isFinite(v) || !v) return SAT_DEF;
    return Math.max(SAT_MIN, Math.min(SAT_MAX, v));
  }
  function satMaxOfQ(q) { return satMaxClamp(q && q.satMax); }
  function satTiers(max) {
    max = satMaxClamp(max);
    var out = [];
    for (var i = 0; i < SAT_LABELS.length; i++) {
      var lo = Math.floor(i * max / 5) + 1;
      var hi = Math.floor((i + 1) * max / 5);
      if (hi < lo) hi = lo;
      out.push([lo, hi, SAT_LABELS[i]]);
    }
    return out;
  }
  /* 文字题回复字卡张数区间（2026-12-24）：与 ask.js 同一套口径，默认 1~2、可设 1~99。 */
  var TEXT_MIN = 1, TEXT_MAX = 99, TEXT_MIN_DEF = 1, TEXT_MAX_DEF = 2;
  function textMinClamp(v) {
    v = Math.round(Number(v));
    if (!isFinite(v) || !v) return TEXT_MIN_DEF;
    return Math.max(TEXT_MIN, Math.min(TEXT_MAX, v));
  }
  function textMaxClamp(v) {
    v = Math.round(Number(v));
    if (!isFinite(v) || !v) return TEXT_MAX_DEF;
    return Math.max(TEXT_MIN, Math.min(TEXT_MAX, v));
  }
  function textRangeOfQ(q) {
    var lo = textMinClamp(q && q.textMin);
    var hi = textMaxClamp(q && q.textMax);
    if (hi < lo) hi = lo;
    return { min: lo, max: hi };
  }
  function textRangeTextQ(q) {
    var tr = textRangeOfQ(q);
    return tr.min === tr.max ? String(tr.min) : tr.min + '~' + tr.max;
  }
  /* 改成多选时由 TA 自己随机定「勾几个」的区间（2026-12-24，与 ask.js 同一套）：
     至少 2 个、最多不超过选项数，左端不超过 n-1；区间落 q.pickMin/q.max，再随机取数。 */
  function multiRangeRoll(total) {
    var n = Math.max(2, Math.floor(Number(total) || 0));
    var lo = n <= 2 ? 2 : 2 + Math.floor(Math.random() * (n - 2));
    var hi = lo + Math.floor(Math.random() * (n - lo + 1));
    return { min: lo, max: hi };
  }
  function multiRangeTextQ(q) {
    if (!q || !q.pickMin) return '';
    var hi = Math.round(Number(q.max) || 0);
    if (!hi) return '';
    var lo = Math.max(2, Math.min(Math.round(Number(q.pickMin) || 2), hi));
    return lo === hi ? String(hi) : lo + '~' + hi;
  }

  var timers = {};     /* 消息 id → 定时器 */
  var typing = false;  /* renderQs 重画时别把 input 事件又写回草稿 */

  /* ---------------- 草稿 ---------------- */
  function blankQ() {
    return { type: 'choice', text: '', opts: ['', '', ''], max: 3, satMax: SAT_DEF,
      textMin: TEXT_MIN_DEF, textMax: TEXT_MAX_DEF };
  }
  function blankDraft() {
    return { qs: [blankQ()], gap: 5, unit: 's' };
  }
  function normQ(q) {
    q = q && typeof q === 'object' ? q : {};
    var type = q.type === 'multi' || q.type === 'text' || q.type === 'seq' || q.type === 'sat'
      ? q.type : 'choice';
    /* 评分题没有选项（答案是 1~10 的分数），别给它补三行空答案。 */
    var opts = type === 'sat' ? []
      : (Array.isArray(q.opts) ? q.opts.map(function (s) { return String(s == null ? '' : s); }) : ['', '', '']);
    while (type !== 'sat' && opts.length < 3) opts.push('');
    var max = Math.round(Number(q.max) || 3);
    var tr = textRangeOfQ(q);
    return { type: type, text: String(q.text || ''), opts: opts, max: Math.max(2, Math.min(20, max)),
      satMax: type === 'sat' ? satMaxClamp(q.satMax) : null,
      textMin: type === 'text' ? tr.min : null,
      textMax: type === 'text' ? tr.max : null };
  }
  function loadDraft() {
    var d = blankDraft();
    try {
      var raw = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        /* 题数没有上限（2026-12-07 用户解除问卷 30 题封顶，与出题面板选项
           不限数量是同一条规矩）：落盘几题就带回几题，不再悄悄砍。 */
        if (Array.isArray(raw.qs) && raw.qs.length) d.qs = raw.qs.map(normQ);
        var g = Math.round(Number(raw.gap) || 5);
        d.gap = Math.max(1, Math.min(3600, g));
        if (raw.unit === 'm' || raw.unit === 's') d.unit = raw.unit;
      }
    } catch (e) {}
    return d;
  }
  var draft = loadDraft();
  function saveDraft() {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ qs: draft.qs, gap: draft.gap, unit: draft.unit })); } catch (e) {}
  }
  /* 只给量具/排查看：拿到的是副本，改它不会动面板 */
  function draftOf() { return JSON.parse(JSON.stringify(draft)); }
  function setDraft(d) {
    if (!d || typeof d !== 'object') return;
    if (Array.isArray(d.qs)) draft.qs = d.qs.map(normQ);
    if (isFinite(+d.gap)) draft.gap = Math.max(1, Math.min(3600, Math.round(+d.gap)));
    if (d.unit === 'm' || d.unit === 's') draft.unit = d.unit;
    saveDraft();
  }

  /* ---------------- 小工具 ---------------- */
  function esc(s) { return XZ.esc ? XZ.esc(s) : String(s == null ? '' : s); }
  function tw(s) { return XZ.ta ? XZ.ta(s) : s; }
  function letter(i) { return 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.charAt(i) || String(i + 1); }
  function typeName(t) {
    return t === 'multi' ? '多选' : t === 'seq' ? '排序' : t === 'text' ? '文字题'
      : t === 'sat' ? '评分' : '单选';
  }
  /* 评分的档位：与 ask.js 同一套五档阅卷语（欠佳/一般/合格/良好/优秀），
     按满分等分成五段（满分 10 时与旧口径完全一致：1-2 / 3-4 / 5-6 / 7-8 / 9-10）。
     不做共享函数是因为 survey.js 不依赖 ask.js 的内部常量；两边文案要改一起改。 */
  function satTier(score, max) {
    var n = Math.round(Number(score) || 0);
    var ts = satTiers(max);
    for (var i = 0; i < ts.length; i++) {
      if (n >= ts[i][0] && n <= ts[i][1]) return ts[i][2];
    }
    return '';
  }
  function msOf(d) { return d.unit === 'm' ? d.gap * 60000 : d.gap * 1000; }
  function gapLabel() {
    return draft.gap + (draft.unit === 'm' ? ' 分钟' : ' 秒');
  }
  function surveyOf(m) { return (m && m.kind === 'survey' && m.survey) ? m.survey : null; }
  function findMsg(cid, mid) {
    var ms = ((XZ.chat(cid) || {}).msgs) || [];
    for (var i = 0; i < ms.length; i++) if (ms[i] && ms[i].id === mid) return ms[i];
    return null;
  }
  /* 答案 → 卡底那一行短句。who='me' 表示「你答的」（TA 出的问卷）；缺省＝TA 答的。 */
  function ansLine(q, ans, who) {
    if (!ans) return '';
    var me = who === 'me';
    if (q.type === 'text') {
      var t = String(ans.text || '').trim();
      return (me ? '你写了「' : 'TA 写了「') + t + '」';
    }
    if (q.type === 'sat') {
      var smax = satMaxOfQ(q);
      var sv = Number.isInteger(ans.idx) ? ans.idx + 1 : 0;
      return sv ? (me ? '你打了 ' : 'TA 打了 ') + sv + '/' + smax + ' · ' + satTier(sv, smax)
        : (me ? '你还没答' : 'TA 没答上来');
    }
    if (q.type === 'seq') {
      var od = Array.isArray(ans.order) ? ans.order : [];
      if (!od.length) return me ? '你还没排' : 'TA 没排上来';
      var seqNames = od.map(function (i) {
        var o = (q.opts || [])[i];
        return o ? '「' + o + '」' : letter(i);
      }).join(' → ');
      return (me ? '你排的序：' : 'TA 排的序：') + seqNames;
    }
    var ix = (q.type === 'multi' ? (ans.idx || []) : (Number.isInteger(ans.idx) ? [ans.idx] : []))
      .slice().sort(function (a, b) { return a - b; });
    if (!ix.length) return me ? '你还没答' : 'TA 没答上来';
    var names = ix.map(function (i) {
      var o = (q.opts || [])[i];
      return o ? '「' + o + '」' : letter(i);
    });
    return ((q.type === 'multi' ? (me ? '你勾了' : 'TA 勾了') : (me ? '你选了' : 'TA 选了'))) + names.join('、');
  }
  /* 这一题答没答（TA 问卷的 answers 是定长数组，未答位是 null）。 */
  function qAnswered(q, ans) {
    if (!ans) return false;
    if (q.type === 'text') return !!String(ans.text || '').trim();
    if (q.type === 'sat') return Number.isInteger(ans.idx) && ans.idx >= 0 && ans.idx < satMaxOfQ(q);
    if (q.type === 'seq') return Array.isArray(ans.order) && ans.order.length === (q.opts || []).length;
    if (Array.isArray(ans.idx)) return ans.idx.length > 0;
    return Number.isInteger(ans.idx);
  }
  function countDone(s) {
    var n = 0;
    (s.answers || []).forEach(function (ans, i) {
      var q = (s.qs || [])[i];
      if (q && qAnswered(q, ans)) n++;
    });
    return n;
  }

  /* ---------------- 聊天里的问卷卡 ----------------
     两种面：
       · 我发的（缺省）：TA 逐题作答，卡底「点开看作答进度」；
       · TA 发的（by:'ta'）：**我来答**——单选点一个、多选勾几个、文字题写一句，
         答满才点「交卷」。历史页里看的是只读副本（ro=true）。 */
  function render(m, ro) {
    var s = surveyOf(m);
    if (!s) return '';
    var qs = s.qs || [];
    var byTa = s.by === 'ta';
    var done = s.status === 'done';
    var n = byTa ? countDone(s) : (s.answers || []).length;
    var interactive = byTa && !done && !ro;
    /* 卷头右侧只放短状态（「已交卷」/「1/3」）：长句会把「问卷 · N 题」
       挤成两行，窄气泡里一眼看不出这是第几题（截图自检抓到过）。 */
    var st = done ? '已交卷' : n + '/' + qs.length;
    var html = '<div class="msg-bubble svyc' + (done ? ' done' : '') + (byTa ? ' is-back' : '') + '"' +
      ' data-svy-status="' + (done ? 'done' : 'waiting') + '" data-svy-open="' + esc(m.id || '') + '">';
    html += '<div class="svyc-hd"><span class="svyc-tag" aria-hidden="true">' + (byTa ? '问' : '卷') + '</span>' +
      '<span class="svyc-t">' + (byTa ? '反问 · 问卷' : '问卷') + ' · ' + qs.length + ' 题</span>' +
      '<span class="svyc-st">' + esc(st) + '</span></div>';
    html += '<div class="svyc-list">';
    qs.forEach(function (q, i) {
      var ans = (s.answers || [])[i] || null;
      var answered = qAnswered(q, ans);
      var type = q.type === 'multi' || q.type === 'text' || q.type === 'seq' || q.type === 'sat'
        ? q.type : 'choice';
      html += '<div class="svyc-q' + (answered ? ' answered' : '') + '">';
      html += '<div class="svyc-qt"><span class="svyc-no">' + (i + 1) + '</span>' +
        '<span class="svyc-tx">' + esc(q.text || '') + '</span>' +
        '<span class="svyc-kind">' + (type === 'text' ? '文字' : typeName(type)) + '</span></div>';
      if (q.changed) {
        var chgRng = q.changed === 'multi' ? multiRangeTextQ(q) : '';
        html += '<div class="svyc-chgline"><span class="svyc-chg">改</span>' + esc(q.changed === 'text'
          ? '原题' + typeName(q.fromType) + ' → 文字题'
          : q.changed === 'sat' ? '原题' + typeName(q.fromType) + ' → 评分'
          : q.changed === 'multi' ? '原题单选 → 多选' + (chgRng ? '（随机定 ' + chgRng + ' 个）' : '') : '原题多选 → 单选') + '</div>';
      }
      if (type === 'sat') {
        /* 评分（2026-12-06 重做；2026-12-20 满分可设 5~100）：
           满分 ≤10 摆一排评分格；满分 >10 摆滑杆＋「就这个分」。只读时分数写 svyc-ans。 */
        var svMax = satMaxOfQ(q);
        var svNow = ans && Number.isInteger(ans.idx) ? ans.idx + 1 : 0;
        if (interactive) {
          if (svMax <= 10) {
            html += '<div class="svyc-sats tap">';
            for (var sj = 1; sj <= svMax; sj++) {
              html += '<button type="button" class="svyc-sat' + (svNow === sj ? ' on' : '') + '"' +
                ' data-svy-pick="' + i + '" data-i="' + (sj - 1) + '" aria-label="评 ' + sj + ' 分">' +
                sj + '</button>';
            }
            html += '</div><div class="svyc-hint">1 · 欠佳 — ' + svMax + ' · 优秀</div>';
          } else {
            html += '<div class="svyc-satslide tap" data-satmax="' + svMax + '">' +
              '<div class="svyc-sat-big"><b data-svy-satval>1</b><span>/' + svMax + '</span></div>' +
              '<input class="svyc-sat-range" type="range" min="1" max="' + svMax + '" step="1" value="1"' +
              ' data-svy-satrange="' + i + '" aria-label="评分 1 到 ' + svMax + ' 分">' +
              '<div class="svyc-sat-ends"><span>1</span><span>' + svMax + '</span></div>' +
              '<button type="button" class="svyc-satgo" data-svy-satgo="' + i + '">就这个分</button>' +
              '</div>';
          }
        }
      } else if (type !== 'text' && (q.opts || []).length) {
        if (interactive && type === 'seq') {
          var od = ans && Array.isArray(ans.order) ? ans.order : [];
          html += '<div class="svyc-opts tap seq">';
          q.opts.forEach(function (o, j) {
            if (!String(o || '').trim()) return;
            var rank = od.indexOf(j);
            html += '<button type="button" class="svyc-opt seq' + (rank >= 0 ? ' on' : '') + '"' +
              ' data-svy-ord="' + i + '" data-i="' + j + '">' +
              '<i>' + (rank >= 0 ? (rank + 1) : letter(j)) + '</i>' + esc(o) + '</button>';
          });
          html += '</div>';
          html += '<div class="svyc-hint">按顺序点：第 1 名先点，再点一下取消</div>';
          if (od.length) {
            html += '<button type="button" class="svyc-ordclear" data-svy-ordclear="' + i + '">重排</button>';
          }
        } else if (interactive) {
          html += '<div class="svyc-opts tap' + (type === 'multi' ? ' multi' : '') + '">';
          q.opts.forEach(function (o, j) {
            if (!String(o || '').trim()) return;
            var on = !ans ? false
              : type === 'multi' ? (Array.isArray(ans.idx) && ans.idx.indexOf(j) >= 0)
                : Number(ans.idx) === j;
            html += '<button type="button" class="svyc-opt' + (on ? ' on' : '') + '"' +
              ' data-svy-' + (type === 'multi' ? 'tog' : 'pick') + '="' + i + '" data-i="' + j + '">' +
              '<i>' + letter(j) + '</i>' + esc(o) + '</button>';
          });
          html += '</div>';
          if (type === 'multi') {
            html += '<div class="svyc-hint">最多选 ' + Math.max(2, Math.min(Number(q.max) || 2, q.opts.length)) + ' 个</div>';
          }
        } else {
          var picked = !ans ? []
            : (Array.isArray(ans.idx) ? ans.idx : (Number.isInteger(ans.idx) ? [ans.idx] : []));
          var od2 = (type === 'seq' && ans && Array.isArray(ans.order)) ? ans.order : [];
          html += '<div class="svyc-opts' + (type === 'seq' ? ' seqview' : '') + '">';
          if (type === 'seq' && od2.length) {
            od2.forEach(function (oi, rank) {
              var o = (q.opts || [])[oi];
              if (!String(o || '').trim()) return;
              html += '<span class="svyc-opt on"><i>' + (rank + 1) + '</i>' + esc(o) + '</span>';
            });
          } else {
            q.opts.forEach(function (o, j) {
              if (!String(o || '').trim()) return;
              html += '<span class="svyc-opt' + (picked.indexOf(j) >= 0 ? ' on' : '') + '"><i>' + letter(j) + '</i>' + esc(o) + '</span>';
            });
          }
          html += '</div>';
        }
      } else if (type === 'text' && interactive) {
        html += '<textarea class="svyc-ta" data-svy-text="' + i + '" rows="2"' +
          ' placeholder="写一句回答">' + esc(ans ? ans.text : '') + '</textarea>';
      }
      if (!interactive && answered) {
        html += '<div class="svyc-ans">' + esc(ansLine(q, ans, byTa ? 'me' : 'ta')) + '</div>';
      }
      html += '</div>';
    });
    html += '</div>';
    if (byTa && !done && !ro) {
      html += '<div class="svyc-sub"><span class="svyc-left">还差 ' + (qs.length - n) + ' 题</span>' +
        '<button type="button" class="pbtn svyc-go" data-svy-submit="' + esc(m.id || '') + '"' +
        (n >= qs.length ? '' : ' disabled') + '>交卷</button></div>';
    } else if (byTa && !done) {
      html += '<div class="svyc-ft">还没交卷</div>';
    } else {
      html += '<div class="svyc-ft">' + (done ? '点开看完整作答' : '点开看作答进度') +
        '<span class="svyc-chev" aria-hidden="true">›</span></div>';
    }
    html += '</div>';
    return html;
  }

  /* 进度回写：只换当前聊天里那张卡的本体，不整屏重渲（打字/滚动都不被打断）。
     DOM 里找不到（人在别的页）就什么也不做——消息本体已经 XZ.touch 落盘了。 */
  function repaint(mid) {
    if (!mid) return;
    var card = document.querySelector('.msg[data-mid="' + mid + '"] .msg-bubble.svyc');
    if (!card || !card.parentNode) return;
    var m = null;
    var chats = (XZ.data && XZ.data.chats) || {};
    Object.keys(chats).some(function (k) {
      var found = findMsg(k, mid);
      if (found) { m = found; return true; }
      return false;
    });
    if (!m || !surveyOf(m)) return;
    var box = document.createElement('div');
    box.innerHTML = render(m);
    var fresh = box.firstElementChild;
    if (!fresh) return;
    /* 原位换内容，不 replaceChild：答完一题可能同时触发别处的异步重渲，
       整节点替换会让紧跟着的点击落在已脱离 DOM 的旧卡上（事件不冒泡到列表）。 */
    card.className = fresh.className;
    card.setAttribute('data-svy-status', fresh.getAttribute('data-svy-status') || 'waiting');
    card.innerHTML = fresh.innerHTML;
  }

  /* ---------------- 作答（单选抽一个 / 多选抽 2~max / 文字题抽字卡） ---------------- */
  /* 答题时换题型（2026-12-24）：你发的单选题 / 多选题轮到 TA 答时，按
     settings.byCid[cid].askAnsTypes 的配置掷一次；换过就改题型的类型并记
     fromType/changed（题面、选项照旧留着，卡上标「原题单选 → 多选」等）。 */
  function rollAnswerType(q, cid) {
    if (!q || (q.type !== 'choice' && q.type !== 'multi')) return;
    if (!XZ.askAnsTypePick) return;
    var fromType = q.type;
    var fromMax = fromType === 'multi' ? (Number(q.max) || 3) : null;
    var to = XZ.askAnsTypePick(cid || XZ.contactId(), fromType);
    if (!to || to === fromType) return;
    q.fromType = fromType;
    q.changed = to === 'text' ? 'text' : (to === 'multi' ? 'multi' : (to === 'sat' ? 'sat' : 'single'));
    q.type = to;
    if (to === 'sat') q.satMax = satMaxOfQ(q);
    if (to === 'multi') {
      var n = (q.opts || []).filter(function (o) { return String(o || '').trim(); }).length;
      var rg = multiRangeRoll(n);
      q.pickMin = rg.min;
      q.max = rg.max;
    } else {
      q.pickMin = null;
      q.max = null;
    }
    /* 原输入的选项一直留在 opts 里；多选原来的上限也记着，重新提问时还原。 */
    if (fromType === 'multi' && to !== 'multi') q.fromMax = fromMax;
  }
  function pickAnswer(q, cid) {
    if (!q) return null;
    if (q.type === 'text') {
      var pool = [];
      try { pool = XZ.pool('main', cid, cid) || []; } catch (e) {}
      if (!pool.length) return { text: '……' };
      var bag = pool.slice();
      var tr = textRangeOfQ(q);
      var lo = Math.min(tr.min, bag.length);
      var hi = Math.max(lo, Math.min(tr.max, bag.length));
      var want = lo + Math.floor(Math.random() * (hi - lo + 1));
      var got = [];
      for (var i = 0; i < want && bag.length; i++) {
        got.push(bag.splice(Math.floor(Math.random() * bag.length), 1)[0]);
      }
      var joined = XZ.joinCards ? XZ.joinCards(got, false, cid) : got.join(' ');
      return { text: joined || '……' };
    }
    if (q.type === 'sat') return { idx: Math.floor(Math.random() * satMaxOfQ(q)) };
    var n = (q.opts || []).filter(function (o) { return String(o || '').trim(); }).length;
    if (!n) return null;
    if (q.type === 'multi') {
      var lo = Math.max(2, Math.min(Number(q.pickMin) || 2, n));
      var hi = Math.max(lo, Math.min(Number(q.max) || lo, n));
      var cnt = lo + Math.floor(Math.random() * (hi - lo + 1));
      var all = [], take = [];
      for (var j = 0; j < n; j++) all.push(j);
      var wantCnt = Math.min(cnt, all.length);
      for (var k = 0; k < wantCnt; k++) {
        take.push(all.splice(Math.floor(Math.random() * all.length), 1)[0]);
      }
      return { idx: take.sort(function (a, b) { return a - b; }) };
    }
    if (q.type === 'seq') {
      var bag3 = [];
      for (var s = 0; s < n; s++) bag3.push(s);
      for (var t = n - 1; t > 0; t--) {
        var w = Math.floor(Math.random() * (t + 1));
        var tmp = bag3[t]; bag3[t] = bag3[w]; bag3[w] = tmp;
      }
      return { order: bag3 };
    }
    return { idx: Math.floor(Math.random() * n) };
  }

  /* 提问功能关闭时整条问卷链停手（2026-12-31）：消息出口的 featMsgBlocked 兜
     kind:'survey'，这里再把计时/作答/交卷/发送一起拦住，旧卡只留作只读。 */
  function askFeatOff(cid) {
    return !!(XZ.featOn && !XZ.featOn('ask', cid || XZ.contactId()));
  }
  /* 一拍答一道：答案只生成一次，同时写进消息与卡片，绝不两处各掷一次 */
  function step(m, cid) {
    if (askFeatOff(cid)) return false;
    var s = surveyOf(m);
    if (!s || s.status !== 'waiting' || s.by === 'ta') return false;
    var i = (s.answers || []).length;
    if (i >= (s.qs || []).length) { finish(m, cid); return false; }
    var q = s.qs[i];
    rollAnswerType(q, cid);
    var ans = pickAnswer(q, cid);
    if (!ans) ans = { text: '……' };
    s.answers.push(ans);
    if (s.answers.length >= s.qs.length) s.status = 'done';
    XZ.touch();
    repaint(m.id);
    if (s.status === 'done') finish(m, cid);
    return true;
  }
  function finish(m, cid) {
    if (timers[m.id]) { clearTimeout(timers[m.id]); delete timers[m.id]; }
    var s = surveyOf(m);
    if (!s || s.status !== 'done' || s.noticed) return;
    s.noticed = true;
    XZ.touch();
    /* ⚠ 别调 cxMarkAnswered：那是单题卡跟 TA 自动回复「结清同一轮」用的，
       会掷出新的普通回复并整列表重渲——问卷交卷时点卡看详情会被它撞掉
       （三次连跑两次红就是它）。问卷与自动回复本来就不共用一个回复轮。 */
    /* 第六轮（2026-12-04）：TA 答完我的问卷，也按概率问回来——
       先掷「出一份问卷」，没中再掷单题反问。两个钩子都在 ask.js 里，
       守「一次只挂一张 / 群聊不问 / 间隔 / 总开关」。 */
    var backSur = null;
    if (XZ.Ask && XZ.Ask.maybeAskSurvey) backSur = XZ.Ask.maybeAskSurvey(cid, 'survey');
    if (!backSur && XZ.Ask && XZ.Ask.maybeAskBack) XZ.Ask.maybeAskBack(cid);
    if (XZ.notify && XZ.notify.fg && (XZ.contactId() !== cid)) {
      try {
        XZ.notify.fg({
          title: XZ.contactName(cid),
          body: tw('TA 交卷了（共 ' + (s.qs || []).length + ' 题）。'),
          src: 'survey', uid: 'survey:' + cid, cid: cid,
          action: function () { XZ.notify.openChat(cid); }
        });
      } catch (e) {}
    }
  }
  /* 排下一拍：间隔带一点抖动，别像节拍器 */
  function arm(m, cid) {
    if (askFeatOff(cid)) return;
    var s = surveyOf(m);
    if (!s || s.status !== 'waiting' || s.by === 'ta') return;
    if (timers[m.id]) clearTimeout(timers[m.id]);
    var base = Math.max(1000, Number(s.gapMs) || 5000);
    var wait = Math.round(base * (0.7 + Math.random() * 0.6));
    s.dueAt = Date.now() + wait;
    timers[m.id] = setTimeout(function () {
      delete timers[m.id];
      if (!step(m, cid)) return;
      var cur = surveyOf(m);
      if (cur && cur.status === 'waiting') arm(m, cid);
    }, wait);
  }
  /* 切回前台：被节流的定时器已经过期时立即补一题，题不会永远停在「作答中」 */
  function sweep() {
    var chats = (XZ.data && XZ.data.chats) || {};
    Object.keys(chats).forEach(function (cid) {
      if (askFeatOff(cid)) return;
      var ms = (chats[cid] && chats[cid].msgs) || [];
      ms.forEach(function (m) {
        var s = surveyOf(m);
        if (!s || s.status !== 'waiting' || s.by === 'ta') return;
        if (s.dueAt && Date.now() < s.dueAt) return;
        if (timers[m.id]) { clearTimeout(timers[m.id]); delete timers[m.id]; }
        step(m, cid);
        var cur = surveyOf(m);
        if (cur && cur.status === 'waiting') arm(m, cid);
      });
    });
  }

  /* ---------------- TA 出问卷（2026-12-04 第六轮） ----------------
     TA 从统一题池组一份 2~4 题的卷，落在聊天里就是 kind:'survey' + survey.by:'ta'。
     这张卡由**我**答：单选点一个、多选勾、文字题写一句，答满点「交卷」。
     answers 定长数组，未答位是 null；半途刷新也能接着答。 */
  var surveyReactTimers = {};
  function findAny(mid) {
    var chats = (XZ.data && XZ.data.chats) || {};
    var keys = Object.keys(chats);
    for (var i = 0; i < keys.length; i++) {
      var m = findMsg(keys[i], mid);
      if (m) return { m: m, cid: keys[i] };
    }
    return null;
  }
  function taSend(cid, qs) {
    if (XZ.featOn && !XZ.featOn('ask', cid || XZ.contactId())) return null;
    cid = cid || XZ.contactId();
    if (!Array.isArray(qs) || !qs.length) return null;
    var first = (qs[0] && qs[0].text) || '';
    var m = XZ.push('ta', '反问 · 问卷 · ' + qs.length + ' 题：' + first, {
      kind: 'survey',
      survey: {
        by: 'ta',
        qs: qs,
        answers: qs.map(function () { return null; }),
        status: 'waiting', gapMs: 0, dueAt: 0, noticed: false
      }
    }, cid);
    XZ.touch();
    if (XZ.contactId() !== cid) {
      try {
        if (XZ.notify && XZ.notify.send) {
          XZ.notify.send({
            title: XZ.contactName(cid),
            body: 'TA 给你出了一份问卷（' + qs.length + ' 题）',
            src: 'survey', uid: 'survey:' + cid, cid: cid,
            action: function () { XZ.notify.openChat(cid); }
          });
        }
      } catch (e) {}
    }
    return m;
  }
  function ensureAnswers(s) {
    if (!Array.isArray(s.answers)) s.answers = [];
    while (s.answers.length < (s.qs || []).length) s.answers.push(null);
  }
  function answerPick(cid, mid, qi, oi) {
    cid = cid || XZ.contactId();
    if (askFeatOff(cid)) return false;
    var m = findMsg(cid, mid);
    var s = surveyOf(m);
    if (!s || s.by !== 'ta' || s.status !== 'waiting') return false;
    qi = Math.round(Number(qi)); oi = Math.round(Number(oi));
    var q = (s.qs || [])[qi];
    if (!q) return false;
    var n = q.type === 'sat' ? satMaxOfQ(q) : (q.opts || []).length;
    if (!(oi >= 0 && oi < n)) return false;
    ensureAnswers(s);
    if (q.type === 'multi') {
      var cur = (s.answers[qi] && Array.isArray(s.answers[qi].idx)) ? s.answers[qi].idx.slice() : [];
      var at = cur.indexOf(oi);
      if (at >= 0) cur.splice(at, 1);
      else {
        var max = Math.max(2, Math.min(Number(q.max) || 2, n));
        if (cur.length >= max) { XZ.toast('最多选 ' + max + ' 个'); return false; }
        cur.push(oi);
      }
      cur.sort(function (a, b) { return a - b; });
      s.answers[qi] = cur.length ? { idx: cur } : null;
    } else {
      s.answers[qi] = { idx: oi };
    }
    if (XZ.haptic) XZ.haptic(4);
    XZ.touch();
    repaint(mid);
    return true;
  }
  function answerOrder(cid, mid, qi, oi) {
    cid = cid || XZ.contactId();
    if (askFeatOff(cid)) return false;
    var m = findMsg(cid, mid);
    var s = surveyOf(m);
    if (!s || s.by !== 'ta' || s.status !== 'waiting') return false;
    qi = Math.round(Number(qi)); oi = Math.round(Number(oi));
    var q = (s.qs || [])[qi];
    if (!q || q.type !== 'seq') return false;
    var n = (q.opts || []).length;
    if (!(oi >= 0 && oi < n)) return false;
    ensureAnswers(s);
    var od = (s.answers[qi] && Array.isArray(s.answers[qi].order)) ? s.answers[qi].order.slice() : [];
    var at = od.indexOf(oi);
    if (at >= 0) od.splice(at, 1); else od.push(oi);
    s.answers[qi] = od.length ? { order: od } : null;
    if (XZ.haptic) XZ.haptic(4);
    XZ.touch();
    repaint(mid);
    return true;
  }
  function answerOrderClear(cid, mid, qi) {
    cid = cid || XZ.contactId();
    if (askFeatOff(cid)) return false;
    var m = findMsg(cid, mid);
    var s = surveyOf(m);
    if (!s || s.by !== 'ta' || s.status !== 'waiting') return false;
    qi = Math.round(Number(qi));
    var q = (s.qs || [])[qi];
    if (!q || q.type !== 'seq') return false;
    ensureAnswers(s);
    s.answers[qi] = null;
    XZ.touch();
    repaint(mid);
    return true;
  }
  function answerText(cid, mid, qi, text) {
    cid = cid || XZ.contactId();
    if (askFeatOff(cid)) return false;
    var m = findMsg(cid, mid);
    var s = surveyOf(m);
    if (!s || s.by !== 'ta' || s.status !== 'waiting') return false;
    qi = Math.round(Number(qi));
    var q = (s.qs || [])[qi];
    if (!q || q.type !== 'text') return false;
    ensureAnswers(s);
    var v = String(text == null ? '' : text);
    s.answers[qi] = v.trim() ? { text: v } : null;
    XZ.touch();
    /* 不重画整张卡（输入框会丢焦点），只把卡底「还差 N 题 / 交卷」刷新一格。
       走 UI 打字时 input 监听已经刷过；这里兜的是 API / 粘贴 / 输入法不派 input 的路径。 */
    syncSubmit(mid);
    return true;
  }
  /* 只改卡底那一行「还差 N 题」与交卷键，不重画整张卡（输入框不丢焦点）。 */
  function syncSubmit(mid) {
    var card = document.querySelector('.msg-bubble.svyc[data-svy-open="' + mid + '"]');
    if (!card) return;
    var hit = findAny(mid);
    var s = hit && surveyOf(hit.m);
    if (!s) return;
    var n = countDone(s), total = (s.qs || []).length;
    var left = card.querySelector('.svyc-left');
    if (left) left.textContent = '还差 ' + (total - n) + ' 题';
    var btn = card.querySelector('[data-svy-submit]');
    if (btn) btn.disabled = n < total;
  }
  function reactSurvey(cid, m) {
    if (!m || surveyReactTimers[m.id]) return;
    surveyReactTimers[m.id] = setTimeout(function () {
      delete surveyReactTimers[m.id];
      if (askFeatOff(cid)) return;
      var hit = findMsg(cid, m.id);
      if (!hit || !hit.survey || hit.survey.status !== 'done') return;
      var line = XZ.pick ? XZ.pick('main', cid, cid) : '';
      if (!line) {
        var pool = ['嗯，我记住了。', '原来是这样。', '好，我知道了。', '听你这么说，我挺高兴的。'];
        line = pool[Math.floor(Math.random() * pool.length)];
      }
      var said = XZ.push('ta', line, null, cid);
      XZ.touch();
      if (XZ.notifyTa) XZ.notifyTa(cid, said);
    }, 900 + Math.floor(Math.random() * 1600));
  }
  function submit(cid, mid) {
    cid = cid || XZ.contactId();
    if (askFeatOff(cid)) return false;
    var m = findMsg(cid, mid);
    var s = surveyOf(m);
    if (!s || s.by !== 'ta' || s.status !== 'waiting') return false;
    ensureAnswers(s);
    var n = countDone(s), total = (s.qs || []).length;
    if (n < total) { XZ.toast('还有 ' + (total - n) + ' 题没答'); return false; }
    (s.qs || []).forEach(function (q, i) {
      if (q.type === 'text' && s.answers[i]) s.answers[i] = { text: String(s.answers[i].text || '').trim() };
    });
    s.status = 'done';
    s.noticed = true;
    XZ.touch();
    repaint(mid);
    reactSurvey(cid, m);
    return true;
  }


  /* ---------------- 发送（我发给 TA） ---------------- */
  function send() {
    if (XZ.featOn && !XZ.featOn('ask', XZ.contactId())) return false;
    var cid = XZ.contactId();
    var qs = [];
    for (var i = 0; i < draft.qs.length; i++) {
      var q = draft.qs[i];
      var text = String(q.text || '').trim();
      if (!text) { XZ.toast('第 ' + (i + 1) + ' 题还没写题目'); return false; }
      var opts = [];
      if (q.type !== 'text' && q.type !== 'sat') {
        opts = q.opts.map(function (o) { return String(o || '').trim(); }).filter(Boolean);
        if (opts.length < MIN_OPTS) { XZ.toast('第 ' + (i + 1) + ' 题至少要 ' + MIN_OPTS + ' 个答案'); return false; }
        if (q.type === 'multi' && q.max > opts.length) q.max = opts.length;
      }
      /* 不经过 normQ：那边会把答案补到三行（编辑器草稿需要），发出去的卷不能带
         空答案——排序题「全排完」按 opts 长度判，多出来的空行会永远排不完。 */
      var tr = textRangeOfQ(q);
      qs.push({
        type: q.type, text: text,
        opts: (q.type === 'text' || q.type === 'sat') ? [] : opts,
        max: q.type === 'multi' ? Math.max(2, Math.min(20, Math.round(Number(q.max) || 3), opts.length)) : null,
        satMax: q.type === 'sat' ? satMaxOfQ(q) : null,
        textMin: q.type === 'text' ? tr.min : null,
        textMax: q.type === 'text' ? tr.max : null
      });
    }
    if (qs.length < MIN_Q) { XZ.toast('至少写一道题'); return false; }
    var m = XZ.push('me', '问卷 · ' + qs.length + ' 题：' + qs[0].text, {
      kind: 'survey',
      survey: {
        qs: qs, answers: [], status: 'waiting',
        by: 'me', gapMs: msOf(draft), dueAt: 0, noticed: false
      }
    }, cid);
    XZ.touch();
    close();
    arm(m, cid);
    if (XZ.haptic) XZ.haptic(8);
    XZ.toast('问卷发出去了，TA 会逐题作答');
    return true;
  }

  /* 原题类型 / 原题最多可选数（答题换题型后重新提问时按原题还原；选项一直在 opts 里）。 */
  function origQType(q) {
    var t = (q && q.changed && q.fromType) ? q.fromType : (q && q.type);
    return t === 'multi' || t === 'text' || t === 'seq' || t === 'sat' ? t : 'choice';
  }
  function origQMax(q) {
    if (!q) return null;
    if (q.changed && q.fromType === 'multi') return q.fromMax || q.max || null;
    if (q.changed) return null;
    return q.max || null;
  }
  /* 长按我发的问卷 →「重新提问」（2026-12-24 用户：「在聊天里长按提问的卡片
     可以快捷使用，重新提问。让联系人再回答一次」）：整份卷照原题类型/选项/上限
     复制成一张新的我的问卷，让 TA 再答一遍；旧卷与答案留在聊天里不动。 */
  function reask(mid) {
    if (XZ.featOn && !XZ.featOn('ask', XZ.contactId())) return null;
    var hit = findAny(mid);
    if (!hit) return null;
    var m = hit.m, s = surveyOf(m);
    if (!s || s.by === 'ta' || !s.qs || !s.qs.length) return null;
    var cid = hit.cid || XZ.contactId();
    var qs = s.qs.map(function (q) {
      var t = origQType(q);
      var opts = (t === 'text' || t === 'sat') ? [] : (q.opts || []).slice();
      return {
        type: t, text: String(q.text || ''), opts: opts,
        max: t === 'multi' ? Math.max(2, Math.min(Number(origQMax(q)) || 3, opts.length || 3)) : null,
        satMax: t === 'sat' ? satMaxOfQ(q) : null,
        textMin: t === 'text' ? q.textMin : null,
        textMax: t === 'text' ? q.textMax : null
      };
    });
    if (!String(qs[0].text || '').trim()) return null;
    var nm = XZ.push('me', '问卷 · ' + qs.length + ' 题：' + qs[0].text, {
      kind: 'survey',
      survey: {
        qs: qs, answers: [], status: 'waiting',
        by: 'me', gapMs: Number(s.gapMs) || msOf(draft), dueAt: 0, noticed: false
      }
    }, cid);
    XZ.touch();
    arm(nm, cid);
    if (XZ.haptic) XZ.haptic(8);
    return nm;
  }

  /* ---------------- 设计面板 ---------------- */
  function optionRows(q, qi) {
    var out = '';
    (q.opts || []).forEach(function (o, j) {
      out += '<div class="svy-row" data-i="' + j + '">' +
        '<span class="svy-row-no">' + letter(j) + '</span>' +
        '<input class="svy-row-in" type="text" value="' + esc(o) + '" placeholder="答案' + (j + 1) + '">' +
        '<button class="svy-row-x" type="button" data-act="opt-del" data-q="' + qi + '" data-i="' + j + '" aria-label="删这一行">×</button>' +
        '</div>';
    });
    return out;
  }
  function qsHTML() {
    return draft.qs.map(function (q, i) {
      var rows = optionRows(q, i);
      var h = '<section class="svy-q" data-q="' + i + '">' +
        '<div class="svy-q-hd"><span class="svy-q-no">第 ' + (i + 1) + ' 题</span>' +
        '<div class="seg svy-type" data-act="type" data-q="' + i + '" role="tablist" aria-label="第 ' + (i + 1) + ' 题题型">' +
        '<button type="button" data-type="choice"' + (q.type === 'choice' ? ' class="on"' : '') + ' role="tab">单选</button>' +
        '<button type="button" data-type="multi"' + (q.type === 'multi' ? ' class="on"' : '') + ' role="tab">多选</button>' +
        '<button type="button" data-type="seq"' + (q.type === 'seq' ? ' class="on"' : '') + ' role="tab">排序</button>' +
        '<button type="button" data-type="text"' + (q.type === 'text' ? ' class="on"' : '') + ' role="tab">文字题</button>' +
        '<button type="button" data-type="sat"' + (q.type === 'sat' ? ' class="on"' : '') + ' role="tab">评分</button>' +
        '</div>' +
        '<button class="svy-q-x" type="button" data-act="q-del" data-q="' + i + '" aria-label="删这一题">×</button></div>' +
        '<input class="svy-q-in" type="text" data-q="' + i + '" value="' + esc(q.text) + '" placeholder="想问 TA 什么？">';
      if (q.type !== 'text' && q.type !== 'sat') {
        h += '<div class="svy-opts"><div class="svy-opts-hd">答案 <small>一行一个，至少 2 个</small></div>' +
          '<div class="svy-rows">' + rows + '</div>' +
          '<button class="svy-add-row" type="button" data-act="opt-add" data-q="' + i + '">＋ 加一个答案</button>';
        if (q.type === 'multi') {
          h += '<label class="svy-max">最多选几个 <input class="svy-max-in" type="number" min="2" max="20" inputmode="numeric" data-q="' + i + '" value="' + q.max + '"></label>';
        }
        h += '</div>';
      } else if (q.type === 'sat') {
        h += '<label class="svy-max svy-satmax">满分 <input class="svy-satmax-in" type="number" min="5" max="100" inputmode="numeric" data-q="' + i + '" value="' + satMaxOfQ(q) + '"> 分（5~100）</label>' +
          '<p class="svy-hint">评分不打选项：TA 会在 1~满分里随机评一个分</p>';
      } else {
        var trq = textRangeOfQ(q);
        h += '<label class="svy-max svy-textrange">回复字卡 ' +
          '<input class="svy-max-in svy-textmin-in" type="number" min="1" max="99" inputmode="numeric" data-q="' + i + '" value="' + trq.min + '" aria-label="最少抽几张字卡">' +
          ' <span class="svy-tilde">~</span> ' +
          '<input class="svy-max-in svy-textmax-in" type="number" min="1" max="99" inputmode="numeric" data-q="' + i + '" value="' + trq.max + '" aria-label="最多抽几张字卡">' +
          ' 张（1~99）</label>' +
          '<p class="svy-hint">TA 在这个区间里随机抽几张字卡答你</p>';
      }
      return h + '</section>';
    }).join('');
  }
  function panelHTML() {
    return '<div class="svy-intro">一题一格，写好后发到聊天。TA 会逐题作答，进度写在同一张卡上。</div>' +
      '<div id="svyQs">' + qsHTML() + '</div>' +
      '<button class="svy-add-q" type="button" data-act="q-add">＋ 再加一题</button>' +
      '<div class="svy-note">' +
      '<span class="k">每题隔多久答<small>发出后 TA 逐题作答</small></span>' +
      '<input class="svy-num" id="svyGap" type="number" min="1" max="3600" inputmode="numeric" value="' + draft.gap + '">' +
      '<div class="seg svy-unit" id="svyUnit" role="tablist" aria-label="间隔单位">' +
      '<button type="button" data-unit="s"' + (draft.unit === 's' ? ' class="on"' : '') + ' role="tab">秒</button>' +
      '<button type="button" data-unit="m"' + (draft.unit === 'm' ? ' class="on"' : '') + ' role="tab">分钟</button>' +
      '</div></div>';
  }
  /* 从 DOM 回读：安卓 WebView 的中文输入法偶尔只落字不派 input，发送前必须回读 */
  function syncFromDom(bd) {
    if (!bd || typing) return;
    var ins = bd.querySelectorAll('.svy-q-in');
    ins.forEach(function (el) {
      var i = Number(el.getAttribute('data-q'));
      if (draft.qs[i]) draft.qs[i].text = el.value;
    });
    bd.querySelectorAll('.svy-row-in').forEach(function (el) {
      var row = el.closest('.svy-row');
      var sec = el.closest('.svy-q');
      var q = draft.qs[Number(sec.getAttribute('data-q'))];
      if (!q) return;
      var j = Number(row.getAttribute('data-i'));
      q.opts[j] = el.value;
    });
    bd.querySelectorAll('.svy-max-in').forEach(function (el) {
      var q = draft.qs[Number(el.getAttribute('data-q'))];
      if (q) q.max = Math.max(2, Math.min(20, Math.round(Number(el.value) || 3)));
    });
    bd.querySelectorAll('.svy-satmax-in').forEach(function (el) {
      var q = draft.qs[Number(el.getAttribute('data-q'))];
      if (q) q.satMax = satMaxClamp(el.value);
    });
    bd.querySelectorAll('.svy-q').forEach(function (sec) {
      var q = draft.qs[Number(sec.getAttribute('data-q'))];
      if (!q || q.type !== 'text') return;
      var mi = sec.querySelector('.svy-textmin-in');
      var ma = sec.querySelector('.svy-textmax-in');
      var lo = mi && String(mi.value || '').trim() !== '' ? textMinClamp(mi.value) : textMinClamp(q.textMin);
      var hi = ma && String(ma.value || '').trim() !== '' ? textMaxClamp(ma.value) : textMaxClamp(q.textMax);
      if (hi < lo) hi = lo;
      q.textMin = lo;
      q.textMax = hi;
    });
    var gap = bd.querySelector('#svyGap');
    if (gap) draft.gap = Math.max(1, Math.min(3600, Math.round(Number(gap.value) || 5)));
    saveDraft();
  }
  function paintQs(bd) {
    var host = bd.querySelector('#svyQs');
    if (host) host.innerHTML = qsHTML();
    var gap = bd.querySelector('#svyGap');
    if (gap) gap.value = draft.gap;
  }
  function open() {
    if (XZ.featGuard && !XZ.featGuard('ask', XZ.contactId())) return;
    if (XZ.closeSheet) XZ.closeSheet();
    var panel = document.querySelector('#surveyPanel');
    if (!panel) return;
    /* 批量问卷是整页活：打开就铺满视口（.svy-full），体自己滚、底栏常驻；
       收起时摘掉类，回到原来的就地面板。
       ⚠ 面板仍留在 .composer 里（root.querySelector 那一堆开合逻辑都靠它）；
       给宿主加 .svy-host 把整条底栏的层叠抬到 .cx-hero/.cx-fab（z-index:6）之上，
       否则头像/汉堡/通话会压在问卷上面。 */
    var host = panel.parentNode;
    if (host && host.classList) host.classList.add('svy-host');
    panel.classList.add('svy-full');
    panel.innerHTML =
      '<div class="stk-hd"><span class="stk-t">问卷 · ' + esc(XZ.contactName()) + '</span>' +
      /* AI 生成只给单聊：群聊没有单独的人设，openPanel 也会挡回去（别留一枚点了只弹提示的按钮）。 */
      ((XZ.isGroup && XZ.isGroup(XZ.contactId()))
        ? '' : '<button class="stk-mng" type="button" data-act="svy-ai">AI 生成</button>') +
      '<button class="stk-mng" type="button" data-act="svy-single">单题</button>' +
      '<button class="stk-x" type="button" data-act="svy-close">关闭</button></div>' +
      '<div class="sheet-bd">' + panelHTML() + '</div>' +
      '<div class="sheet-ft"><button class="pbtn wide" id="svyGo" type="button">发出问卷</button></div>';
    panel.hidden = false;
    var bd = panel.querySelector('.sheet-bd');
    panel.querySelector('[data-act="svy-close"]').addEventListener('click', close);
    panel.querySelector('[data-act="svy-single"]').addEventListener('click', function () {
      close();
      if (XZ.Ask && XZ.Ask.open) XZ.Ask.open();
    });
    /* AI 生成（2026-12-09 用户「根据聊天内容生成问卷存入题库 / 自选范围」）：
       直接开 AI 出题面板并落在「问卷」那段——取材范围、题数区间、预览都住在那边。
       群聊没有这枚按钮（单聊才有单独的人设）。 */
    var aiOpenBtn = panel.querySelector('[data-act="svy-ai"]');
    if (aiOpenBtn) aiOpenBtn.addEventListener('click', function () {
      close();
      if (XZ.AskAI && XZ.AskAI.openPanel) XZ.AskAI.openPanel('svy');
      else if (XZ.toast) XZ.toast('AI 出题还没加载');
    });
    panel.querySelector('#svyGo').addEventListener('click', function () {
      syncFromDom(bd);
      if (XZ.careGuard && !XZ.careGuard('survey')) return;
      if (send()) saveDraft();
    });
    bd.addEventListener('input', function () { syncFromDom(bd); });
    bd.addEventListener('change', function (e) {
      var el = e.target && e.target.closest
        ? e.target.closest('.svy-textmin-in, .svy-textmax-in') : null;
      if (!el) return;
      var sec = el.closest('.svy-q');
      var q = draft.qs[Number(sec && sec.getAttribute('data-q'))];
      if (!q) return;
      var mi = sec.querySelector('.svy-textmin-in');
      var ma = sec.querySelector('.svy-textmax-in');
      var isMin = el.classList.contains('svy-textmin-in');
      var rawLo = mi ? String(mi.value || '').trim() : '';
      var rawHi = ma ? String(ma.value || '').trim() : '';
      var cur = textRangeOfQ(q);
      var lo = rawLo ? textMinClamp(rawLo) : cur.min;
      var hi = rawHi ? textMaxClamp(rawHi) : cur.max;
      if (isMin && lo > hi) hi = lo;
      if (!isMin && hi < lo) lo = hi;
      q.textMin = lo;
      q.textMax = hi;
      if (mi) mi.value = lo;
      if (ma) ma.value = hi;
      saveDraft();
    });
    bd.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
      if (!b) return;
      var act = b.getAttribute('data-act');
      var qi = Number(b.getAttribute('data-q'));
      var q = draft.qs[qi];
      if (act === 'type') {
        /* b 是持有 data-act 的容器，按钮在它里面——从 e.target 往上找按钮 */
        var btn = e.target && e.target.closest ? e.target.closest('button[data-type]') : null;
        if (!btn) return;
        syncFromDom(bd);
        q = draft.qs[qi];
        if (!q) return;
        q.type = btn.getAttribute('data-type');
        saveDraft(); paintQs(bd);
      } else if (act === 'q-add') {
        syncFromDom(bd);
        draft.qs.push(blankQ());
        saveDraft(); paintQs(bd);
        var last = bd.querySelector('.svy-q:last-child .svy-q-in');
        if (last) last.focus();
      } else if (act === 'q-del') {
        syncFromDom(bd);
        if (draft.qs.length <= MIN_Q) { XZ.toast('至少留一道题'); return; }
        draft.qs.splice(qi, 1);
        saveDraft(); paintQs(bd);
      } else if (act === 'opt-add') {
        syncFromDom(bd);
        q = draft.qs[qi];
        if (!q) return;
        q.opts.push('');
        saveDraft(); paintQs(bd);
        var rows = bd.querySelectorAll('.svy-q[data-q="' + qi + '"] .svy-row-in');
        if (rows.length) rows[rows.length - 1].focus();
      } else if (act === 'opt-del') {
        syncFromDom(bd);
        q = draft.qs[qi];
        if (!q) return;
        var oi = Number(b.getAttribute('data-i'));
        q.opts.splice(oi, 1);
        if (!q.opts.length) q.opts.push('');
        saveDraft(); paintQs(bd);
      }
    });
    bd.querySelectorAll('#svyUnit button').forEach(function (u) {
      u.addEventListener('click', function () {
        syncFromDom(bd);
        draft.unit = u.getAttribute('data-unit') === 'm' ? 'm' : 's';
        bd.querySelectorAll('#svyUnit button').forEach(function (x) {
          x.classList.toggle('on', x === u);
        });
        saveDraft();
      });
    });
    try { bd.querySelector('.svy-q-in').focus(); } catch (e) {}
  }
  function close() {
    var p = document.querySelector('#surveyPanel');
    if (p) {
      p.classList.remove('svy-full');
      if (p.parentNode && p.parentNode.classList) p.parentNode.classList.remove('svy-host');
      p.hidden = true;
      p.innerHTML = '';
    }
  }
  function isOpen() {
    var p = document.querySelector('#surveyPanel');
    return !!p && !p.hidden;
  }

  /* ---------------- 只读详情 ---------------- */
  function detail(mid) {
    var m = null;
    var cid = XZ.contactId();
    var here = findMsg(cid, mid);
    if (here) m = here;
    else {
      var chats = (XZ.data && XZ.data.chats) || {};
      Object.keys(chats).some(function (k) {
        var f = findMsg(k, mid);
        if (f) { m = f; cid = k; return true; }
        return false;
      });
    }
    var s = surveyOf(m);
    if (!s) return;
    var byTa = s.by === 'ta';
    var nDone = byTa ? countDone(s) : (s.answers || []).length;
    var body = '<div class="svy-detail"><div class="svy-detail-hd">' + (byTa ? '反问 · 问卷 · ' : '问卷 · ') + (s.qs || []).length + ' 题' +
      '<span>' + (s.status === 'done' ? '已交卷' : (byTa ? '等你答 · ' : '作答中 · ') + nDone + '/' + (s.qs || []).length) + '</span></div>';
    s.qs.forEach(function (q, i) {
      var ans = (s.answers || [])[i];
      /* 单选存 {idx:数字}、多选存 {idx:数组}——对勾判据先把两者归一成数组。
         ⚠ 直接写 (ans.idx||[]).indexOf 会在单选选到第 2 个以后抛
         「indexOf is not a function」，详情整层开不出来（量具抓到过）。 */
      var picked = !ans ? [] : (Array.isArray(ans.idx) ? ans.idx
        : (Number.isInteger(ans.idx) ? [ans.idx] : []));
      body += '<section class="svy-detail-q"><div class="svy-detail-t"><b>' + (i + 1) + '.</b> ' + esc(q.text) +
        (q.changed ? ' <small class="svy-detail-chg">改问</small>' : '') + '</div>';
      if (q.type === 'seq') {
        var od = ans && Array.isArray(ans.order) ? ans.order : [];
        body += '<div class="svy-detail-opts">';
        if (od.length) {
          od.forEach(function (oi, rank) {
            var o = (q.opts || [])[oi];
            body += '<div class="svy-detail-opt on"><i>' + (rank + 1) + '</i>' + esc(o || ('选项 ' + (oi + 1))) + '</div>';
          });
        } else {
          (q.opts || []).forEach(function (o, j) {
            if (!String(o || '').trim()) return;
            body += '<div class="svy-detail-opt"><i>' + letter(j) + '</i>' + esc(o) + '</div>';
          });
        }
        body += '</div>';
      } else if (q.type !== 'text') {
        body += '<div class="svy-detail-opts">';
        (q.opts || []).forEach(function (o, j) {
          if (!String(o || '').trim()) return;
          var on = picked.indexOf(j) >= 0;
          body += '<div class="svy-detail-opt' + (on ? ' on' : '') + '"><i>' + letter(j) + '</i>' + esc(o) +
            (on ? '<span class="svy-detail-tick" aria-hidden="true">✓</span>' : '') + '</div>';
        });
        body += '</div>';
      }
      body += '<div class="svy-detail-a">' + (ans ? esc(ansLine(q, ans, byTa ? 'me' : 'ta')) : tw(byTa ? '你还没答' : '还没答')) + '</div></section>';
    });
    body += '</div>';
    XZ.sheet('问卷详情', body);
  }

  /* ---------------- 接线 ----------------
     点卡开详情自己收口在 document 捕获段：聊天列表那条委派会被别的功能
     重绑/抢先 return（量具实测偶发点卡无反应），走自己的捕获口最稳。
     多选态（.sel-mode）让位给勾选，不抢它的点击。
     2026-12-04 第六轮：TA 问卷卡里的选项/交卷/文字框先在这里收口，
     别让「点卡开详情」把它们盖掉；TA 问卷还没交卷时点空白也不开只读层。 */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var c = t.closest('.msg-bubble.svyc[data-svy-open]');
    if (!c) return;
    if (document.querySelector('.sel-mode')) return;
    var mid = c.getAttribute('data-svy-open');
    var cid = XZ.contactId();

    var pick = t.closest('[data-svy-pick]');
    if (pick) {
      e.preventDefault();
      e.stopImmediatePropagation();
      answerPick(cid, mid, pick.getAttribute('data-svy-pick'), pick.getAttribute('data-i'));
      return;
    }
    var tog = t.closest('[data-svy-tog]');
    if (tog) {
      e.preventDefault();
      e.stopImmediatePropagation();
      answerPick(cid, mid, tog.getAttribute('data-svy-tog'), tog.getAttribute('data-i'));
      return;
    }
    var ord = t.closest('[data-svy-ord]');
    if (ord) {
      e.preventDefault();
      e.stopImmediatePropagation();
      answerOrder(cid, mid, ord.getAttribute('data-svy-ord'), ord.getAttribute('data-i'));
      return;
    }
    var ordc = t.closest('[data-svy-ordclear]');
    if (ordc) {
      e.preventDefault();
      e.stopImmediatePropagation();
      answerOrderClear(cid, mid, ordc.getAttribute('data-svy-ordclear'));
      return;
    }
    var satgo = t.closest('[data-svy-satgo]');
    if (satgo) {
      e.preventDefault();
      e.stopImmediatePropagation();
      var sbox0 = satgo.closest('.svyc-satslide');
      var srng = sbox0 && sbox0.querySelector('[data-svy-satrange]');
      var sqi = satgo.getAttribute('data-svy-satgo');
      var sval0 = Math.round(Number(srng && srng.value) || 1);
      answerPick(cid, mid, sqi, sval0 - 1);
      return;
    }
    var sub = t.closest('[data-svy-submit]');
    if (sub) {
      e.preventDefault();
      e.stopImmediatePropagation();
      submit(cid, mid);
      return;
    }
    if (t.closest('textarea[data-svy-text]')) return;

    var hit = findMsg(cid, mid);
    var s = hit && surveyOf(hit);
    if (s && s.by === 'ta' && s.status !== 'done') return;
    /* stopImmediatePropagation + 下一拍开层：同一个 click 里还有别处调
       closeSheet（点面板外收层那套），当场开的新层会被它顺手关掉
       （量具抓到 detail 已调用但 .ov 为 0）。延到事件循环后再开就稳了。 */
    e.stopImmediatePropagation();
    setTimeout(function () { XZ.Survey.detail(mid); }, 0);
  }, true);
  /* TA 问卷的文字题：边写边落，不重画整张卡（输入框不丢焦点）；
     只顺手把卡底的「还差 N 题」与交卷键刷新一下。 */
  document.addEventListener('input', function (e) {
    var rng = e.target && e.target.closest ? e.target.closest('[data-svy-satrange]') : null;
    if (rng) {
      var sbox = rng.closest('.svyc-satslide');
      var sval = sbox && sbox.querySelector('[data-svy-satval]');
      if (sval) sval.textContent = String(Math.round(Number(rng.value) || 1));
      return;
    }
    var ta = e.target && e.target.closest ? e.target.closest('textarea[data-svy-text]') : null;
    if (!ta) return;
    var c = ta.closest('.msg-bubble.svyc[data-svy-open]');
    if (!c) return;
    var mid = c.getAttribute('data-svy-open');
    answerText(XZ.contactId(), mid, ta.getAttribute('data-svy-text'), ta.value);
    syncSubmit(mid);
  }, true);
  try {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') sweep();
    });
  } catch (e) {}

  XZ.Survey = {
    open: open,
    close: close,
    isOpen: isOpen,
    render: render,
    repaint: repaint,
    sweep: sweep,
    step: step,
    send: send,
    /* 长按聊天里我发的问卷「重新提问」：整份卷原样重发，让 TA 再答一遍。 */
    reask: reask,
    detail: detail,
    draftOf: draftOf,
    setDraft: setDraft,
    /* TA 出的问卷（2026-12-04 第六轮）：落消息 / 作答 / 交卷。 */
    taSend: taSend,
    answerPick: answerPick,
    answerText: answerText,
    answerOrder: answerOrder,
    answerOrderClear: answerOrderClear,
    submit: submit,
    syncSubmit: syncSubmit,
    countDone: countDone
  };
})();
