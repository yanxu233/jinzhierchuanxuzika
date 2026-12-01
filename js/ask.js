/* 问答 · 出题与作答
   ------------------------------------------------------------
   底栏第二行那枚问号：以前是从字卡库里挑一句问句发出去（组上「当问句用」）。
   现在照言字卡那套改成「自己出题」：
     ① 面板里先选题型（单选 / 多选 / 文字题），写题目、写答案（一行一个）；
     ② 发出去落成**一张题卡**（我的气泡里），卡上写着题目与选项；
     ③ 到点 TA 在**同一张卡**上作答——选中项亮起打勾，卡底一行落款；
        文字题没有选项，TA 从字卡库抽一两张卡答你，原文排在卡底。

   为什么把答案回填进同一张卡、而不是另起一条 TA 气泡：
     题与答是一件事，分成两条就散了；回翻时也一眼看得出「这道题 TA 怎么答的」。
     （言字卡同口径：`.ask-card` 从「等 TA 回答」翻成「TA 选了…」。）

   数据全部挂在消息上（`kind:'ask'` ＋ `ask:{}`），不另立一张表：
     导入导出、清屏、翻历史都跟着那条聊天走，不用两头对齐。

   ---- 2026-11-18 补齐言字卡那三样（用户「问答功能机制不全」）----
     ① **回答时间**：这一题隔多久才答，面板里现调——随机（区间两个数 ＋ 秒/分钟）
        或自定义（一个数 ＋ 秒/分钟）。以前写死 2~8 秒，用户既量不出来也调不了。
        两档各自的单位分开放，切档不互相改读法（言字卡 _askDelayUnit／_askRandUnit 同口径）。
     ② **配图**：题目最多 3 张、答案一行一张（按行序贴到第 1、2…个答案上；
        图比答案多时，多出的图自己就是一个答案＝「只配图也能当选项」）。
        2026-11-20 起题目与答案配图都走 pickImages 批量多选（一次挑多张，
        超名额明说没带上），不再一次一张地点文件框。
        字节走本机 IndexedDB（XZ.media.pickImage → 一把钥匙），消息里只留 `{k,in}`，
        与聊天里的图片消息同一条口径：**绝不把 base64 塞进 data**。
     ③ **重复提问**：一枚开关管「发出去之后这道题留不留着」。开着＝题目、答案、配图
        都还在，同一道题再问一遍不用重打；关掉＝发送那一刻清回空框。
        题型与回答时间不受这枚开关牵连（言字卡 BUGS #200 同口径）。

   面板档位（题型／回答时间四格／重复提问）记**本机** localStorage（`xz.ask.pref`），
   不进 data 也不进导出：它回答的是「我上次怎么用这个面板」，不是「这份存档是什么」。
   配图只活在内存里（一串 base64 几百 KB），刷新后不自己回来——与言字卡同一条取舍：
   要留就留题目与答案那一族文字。

   作答时间：`dueAt` 落盘——中间切页、退到后台、甚至关掉再打开，
   回来时 sweep 把过期的题补答，别让题卡永远停在「等你回答」。
   ------------------------------------------------------------ */
(function () {
  'use strict';
  var XZ = window.XZ;

  var QMAX = 60;      /* 题目最长 60 字（言字卡同档） */
  var OMIN = 2;       /* 至少两个答案，才叫选择题 */
  var OMAX = 8;       /* 一行一个，八行撑满一屏就够 */
  var LIMG = 3;       /* 题目配图上限（言字卡 ASK_MAX_IMGS 同档） */
  var LETTER = 'ABCDEFGH';
  /* 卷头那两个字：跟着 type 走，跟出题面板四枚题型钮同一套叫法 */
  var TYPE_LABEL = { choice: '单选', multi: '多选', seq: '排序', text: '文字题' };
  var WAIT_LO = 2, WAIT_HI = 8;   /* 出厂回答时间：随机 2~8 秒 */

  var timers = {};    /* 消息 id → 定时器 */
  /* 面板草稿：关掉再打开还在（题写了一半被打断不用重写）。
     发出去之后留不留着，由面板那枚「重复提问」决定（默认留着＝言字卡出厂档）。 */
  var draft = { type: 'choice', q: '', opts: '', max: '3' };

  /* 这一发已选的配图（题目配图 / 答案配图）。
     每一项 { k: 本机钥匙, in: 存不进 IndexedDB 时的内联图, src: 面板预览地址 }。
     `src` 只在内存里，不进消息——消息只认 `k` 与 `in`。 */
  var imgs = [];
  var optImgs = [];   /* 按答案行序对齐：第 i 张贴到第 i 行 */

  /* ---------------- 面板档位（本机，不进存档） ---------------- */
  var PREF_KEY = 'xz.ask.pref';

  function clampNum(v, unit) {
    var cap = unit === 'm' ? 1440 : 3600;   /* 分钟最多一天、秒最多一小时（两档同顶） */
    v = Math.round(Number(v));
    if (!isFinite(v) || v < 1) v = 1;
    return Math.min(cap, v);
  }

  function loadPref() {
    var p = {
      keep: true,
      delayMode: 'random',
      delayUnit: 's',
      delayNum: 5,
      randMin: WAIT_LO,
      randMax: WAIT_HI,
      randUnit: 's'
    };
    try {
      var raw = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        if (typeof raw.keep === 'boolean') p.keep = raw.keep;
        if (raw.delayMode === 'custom' || raw.delayMode === 'random') p.delayMode = raw.delayMode;
        if (raw.delayUnit === 'm' || raw.delayUnit === 's') p.delayUnit = raw.delayUnit;
        if (raw.randUnit === 'm' || raw.randUnit === 's') p.randUnit = raw.randUnit;
        if (isFinite(+raw.delayNum)) p.delayNum = +raw.delayNum;
        if (isFinite(+raw.randMin)) p.randMin = +raw.randMin;
        if (isFinite(+raw.randMax)) p.randMax = +raw.randMax;
      }
    } catch (e) { /* 这格被禁掉／写坏：静默落回出厂档，不拦面板 */ }
    /* 脏值一律夹回可用的数：一格坏值不许把作答时间拖成 0 或 NaN 分钟 */
    p.delayNum = clampNum(p.delayNum, p.delayUnit);
    p.randMin = clampNum(p.randMin, p.randUnit);
    p.randMax = Math.max(p.randMin, clampNum(p.randMax, p.randUnit));
    return p;
  }
  var pref = loadPref();
  function savePref() {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(pref)); } catch (e) {}
  }
  /* 外部面板（2026-12-01 起只有出题卷自己；原先「回复设置 → 模式」页签也读这档，
     该页签已退场）要读写「问答隔多久答」这一档：
     给一枚内核口，别处不许直接翻本模块的 pref 或这枚 localStorage 键。
     读出的是规整后的现值；写只开「隔多久答」这一档（区间/固定值几格仍在出题卷里调）。 */
  XZ.askPref = function () {
    return { mode: pref.delayMode, num: pref.delayNum, unit: pref.delayUnit,
             min: pref.randMin, max: pref.randMax, rUnit: pref.randUnit };
  };
  XZ.askPrefMode = function (v) {
    pref.delayMode = v === 'custom' ? 'custom' : 'random';
    savePref();
  };

  /* 这一题隔多久答：自定义＝就那个数（不抖）；随机＝区间里抽一个。
     单位各档各记，切档不互相改读法。 */
  function delayMs() {
    var lo, hi, unit;
    if (pref.delayMode === 'custom') {
      lo = hi = pref.delayNum; unit = pref.delayUnit;
    } else {
      lo = pref.randMin; hi = pref.randMax; unit = pref.randUnit;
    }
    var v = lo + Math.random() * Math.max(0, hi - lo);
    var ms = v * (unit === 'm' ? 60000 : 1000);
    /* 兜一道底：再小的数也别一秒内落地（看着像没答），再大也别超过一天 */
    return Math.max(800, Math.min(ms, 24 * 3600 * 1000));
  }
  /* 一句人话，只给「发出去了」那声反馈用（不落盘、不参与判定）。
     刻意返回**整句后半段**：两种档位的说法不一样（「6 分钟后 TA 回答」／
     「TA 会在 2~8 秒之间回答」），拼在外面那层只负责前半个逗号。 */
  function delayLabel() {
    if (pref.delayMode === 'custom') {
      return pref.delayNum + ' ' + (pref.delayUnit === 'm' ? '分钟' : '秒') + '后 TA 回答';
    }
    var u = pref.randUnit === 'm' ? '分钟' : '秒';
    return pref.randMin === pref.randMax
      ? pref.randMin + ' ' + u + '后 TA 回答'
      : 'TA 会在 ' + pref.randMin + '~' + pref.randMax + ' ' + u + '之间回答';
  }

  /* 卷头标注用的短说法：「6 分钟后作答」「2~8 秒之间作答」。
     跟上面那句整句分开——两处要塞的位置宽度差一倍，共用一句会撑破卷头。 */
  function delayBrief() {
    if (pref.delayMode === 'custom') {
      return pref.delayNum + ' ' + (pref.delayUnit === 'm' ? '分钟' : '秒') + '后作答';
    }
    var u = pref.randUnit === 'm' ? '分钟' : '秒';
    return pref.randMin === pref.randMax
      ? pref.randMin + ' ' + u + '后作答'
      : pref.randMin + '~' + pref.randMax + ' ' + u + '之间作答';
  }

  /* ---------------- 小工具 ---------------- */
  function askOf(m) { return (m && m.ask) || null; }
  function waiting(m) { var a = askOf(m); return !!a && a.status === 'waiting'; }
  function letterOf(i) { return LETTER.charAt(i) || String(i + 1); }
  /* 这一题一共几个选项：文字行与图各算一份，取长的那个。
     第 N 张图与第 N 行文字并成一个选项；图比文字多时，多出的图自己就是一个选项。 */
  function optCount(a) {
    return Math.max(((a && a.opts) || []).length, ((a && a.optImgs) || []).length);
  }
  function pickLabel(m, i) {
    var o = (askOf(m).opts || [])[i];
    return o ? '「' + o + '」' : letterOf(i) + '（图）';
  }
  /* 旁白里的称呼跟着这一位的性别走（没设置＝中性「TA」，2026-11-18）。
     这些句子是**当场算出来的**、不进存档，所以换字不违反「原文不动」那条：
     用户自己写的题面、TA 抽到的那几张卡，一个字都不碰。 */
  function tw(s) { return XZ.ta ? XZ.ta(s) : s; }
  /* 一句话说清 TA 怎么答的（卡底那行，也给列表摘要用） */
  function ansText(m) {
    var a = askOf(m);
    if (!a) return '';
    if (a.status !== 'answered') return '等你回答';
    if (a.noAns) return tw('TA 没答上来');
    if (a.type === 'text') {
      var parts = a.parts || [];
      return parts.length ? tw('TA 用 ' + parts.length + ' 张字卡答了你') : tw('TA 没答上来');
    }
    if (a.type === 'multi') {
      var ix = (a.picksIdx || []).slice().sort(function (x, y) { return x - y; });
      return ix.length ? tw('TA 勾了') + ix.map(function (i) { return pickLabel(m, i); }).join('')
        : tw('TA 没答上来');
    }
    if (a.type === 'seq') {
      var od = a.order || [];
      return od.length ? tw('TA 排的序：') + od.map(function (i) { return pickLabel(m, i); }).join('→')
        : tw('TA 没答上来');
    }
    var i2 = Number.isInteger(a.pickIdx) ? a.pickIdx : -1;
    return i2 >= 0 ? tw('TA 选了') + pickLabel(m, i2) : tw('TA 没答上来');
  }
  function summary(m) { return '提问 · ' + String((m && m.text) || ''); }

  /* ---------------- 卡面 ----------------
     2026-11-21 第六版：**卡匣**。用户原话「聊天里发送问答的卡片 UI 和 mochi 太像了，
     不行，要设计序字卡自己的 UI」——上一版是一张圆角白卡 + 宋体「出题」+ A/B/C/D + 勾
     + ※ 脚注，那是**通用问卷卡**的形制，换到任何一个 App 里都成立，序字卡自己的东西
     一点没留下（顺带还踩了宋体 Heavy 那笔字体债：「出题」四个字糊成一团）。

     这一版把「答案」从「某个选项打了个勾」改成**「TA 当场抽出来的一张卡」**——
     这正是这个产品里真实发生的事：文字题是 TA 从字卡库抽句子，选择题是 TA 从你写的
     几张里抽一张。于是：

       题面  一张纸（--paper-2 + 左侧 3px 装订线，跟字卡库那叠纸同一条线）
       卷头  一枚「问」细描边小印（跟信封右下角那枚蜡印同一套语言：只描线、里面放字）
             ＋ 右侧等宽小字「题型 · 状态」（题型走 CSS ::before，不落文本节点）
       选项  一行一条，**没有字母、没有勾、没有行线**，只有等宽卡号 1..8
       答案  一张纯白的小卡，错开 20px、压住题边、微斜 −0.7°，盖一枚「答」小印；
             等 TA 时是一张**空卡位**（一张还没落字的卡 + 三点）
       落款  只有「这句是谁给的」还需要说的时候才落一行（排序题那串名次）

     ⚠ 全灰阶：题面纸压一档、抽出来的卡是纯白，靠**明度差**分出「纸／卡」两层，
       不给任何一块铺色相（冰蓝只在状态位，这张卡没有状态位）。
     ⚠ `.msg-bubble` 自带 white-space:pre-wrap，卡里是拼出来的 HTML，必须收回 normal，
       否则标签之间的换行会变成空格，把选项行撑歪。
     ⚠ 选项编号**不补零**（写 1..8 不写 01）：排序题那几条量具按「1/2/3」认名次，
       补零会当场红（见 tools/_smoke_ask_seq.cjs）。
     ⚠ `.askc-tick` 那枚节点留着（量具数它），但视觉上从「墨勾」改成**一枚空心小点**
       ——卡从这里被抽走了，位置留个空位，不再打勾。 */
  function imgHTML(o, cls, alt) {
    if (!o || !o.k) return '';
    return '<img class="' + cls + '" alt="' + alt + '" data-media="' + XZ.esc(o.k) + '"' +
      (o.in ? ' src="' + XZ.esc(o.in) + '"' : '') + '>';
  }

  function render(m) {
    var a = askOf(m);
    if (!a) return '';
    var done = a.status === 'answered' && !a.noAns;
    var multi = a.type === 'multi';
    var type = a.type || 'choice';
    var waiting = !a.status || a.status === 'waiting';
    var st = a.noAns ? '没抽到' : (done ? '已答' : '还在挑');

    var html = '<div class="msg-bubble askc' + (a.status === 'answered' ? ' answered' : '') +
      (a.noAns ? ' noans' : '') + '" data-t="' + XZ.esc(type) + '">';

    /* 卷头：一枚「问」小印 ＋ 题型（等宽小字）＋ 右侧状态。
       题型用**真文本节点**、不走 CSS ::before——那是可见的字，繁体档要跟着转
       （lang.js 的观察器只盖 DOM 文本，盖不到 CSS content）。 */
    html += '<div class="askc-hd"><span class="askc-tag" aria-hidden="true">问</span>' +
      '<span class="askc-type">' + TYPE_LABEL[type] + '</span>' +
      '<span class="askc-st">' + st + '</span></div>';
    html += '<p class="askc-q">' + XZ.esc(m.text || '') + '</p>';

    /* 题目配图：一排小方图（不抢题面的位置） */
    var qi = a.imgs || [];
    if (qi.length) {
      html += '<div class="askc-imgs">' + qi.map(function (o) {
        return imgHTML(o, 'askc-qi', '配图');
      }).join('') + '</div>';
    }

    /* 选择题：选项一行一个（文字与图并成一行）。
       排序题答完不摆在这儿——答案就是那一叠卡的顺序，直接摆进下面那张抽出来的卡里
       （题面再摊一遍＝同一份字写两遍，卡会高出一百多像素）。 */
    var seqOd = (type === 'seq' && done) ? (a.order || []) : null;
    if (type !== 'text' && !seqOd) {
      var n = optCount(a);
      var on = {};
      if (done && multi) (a.picksIdx || []).forEach(function (i) { on[i] = 1; });
      else if (done && Number.isInteger(a.pickIdx)) on[a.pickIdx] = 1;
      html += '<div class="askc-opts' + (done ? ' done' : '') + '">';
      for (var i = 0; i < n; i++) {
        var txt = (a.opts || [])[i] || '';
        var im = (a.optImgs || [])[i];
        var mark = done && on[i];
        html += '<div class="askc-opt' + (mark ? ' on' : '') + '">' +
          '<span class="askc-no">' + (i + 1) + '</span>' +
          '<span class="askc-main">' + imgHTML(im, 'askc-oi', '答案配图') +
          (txt ? '<span class="askc-t">' + XZ.esc(txt) + '</span>' : '') + '</span>' +
          '<span class="askc-tick" aria-hidden="true"></span>' +
          '</div>';
      }
      html += '</div>';
    }

    /* ---- TA 抽出来的那一张 ---- */
    if (waiting) {
      html += '<div class="askc-slot"><span class="askc-draw-lbl">TA 还在挑</span>' +
        '<span class="askc-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>';
    } else if (a.noAns) {
      html += '<div class="askc-slot empty"><span class="askc-draw-lbl">这次没抽出来</span></div>';
    } else if (seqOd) {
      /* 排序题：抽出来的是一叠**摆好了**的卡（第 1 名在最上） */
      html += '<div class="askc-draw seq">' +
        '<div class="askc-draw-hd"><span class="askc-draw-lbl">按顺序摆好</span>' +
        '<span class="askc-seal" aria-hidden="true">答</span>' +
        '<span class="askc-draw-no">' + seqOd.length + ' 张</span></div>' +
        '<div class="askc-opts">';
      for (var r = 0; r < seqOd.length; r++) {
        var oi = seqOd[r];
        html += '<div class="askc-opt' + (r === 0 ? ' on' : '') + '">' +
          '<span class="askc-no">' + (r + 1) + '</span>' +
          '<span class="askc-main">' + imgHTML((a.optImgs || [])[oi], 'askc-oi', '答案配图') +
          ((a.opts || [])[oi] ? '<span class="askc-t">' + XZ.esc((a.opts || [])[oi]) + '</span>' : '') +
          '</span></div>';
      }
      html += '</div></div>';
    } else {
      /* 抽中哪几张：单选一张、多选按勾的顺序升序、文字题是抽到的句子 */
      var picks = [];
      if (type === 'text') {
        (a.parts || []).forEach(function (p) { picks.push({ no: '', text: p, img: null }); });
      } else if (type === 'multi') {
        (a.picksIdx || []).slice().sort(function (x, y) { return x - y; }).forEach(function (i) {
          picks.push({ no: String(i + 1), text: (a.opts || [])[i] || '', img: (a.optImgs || [])[i] });
        });
      } else {
        var i3 = Number.isInteger(a.pickIdx) ? a.pickIdx : -1;
        if (i3 >= 0) picks.push({ no: String(i3 + 1), text: (a.opts || [])[i3] || '', img: (a.optImgs || [])[i3] });
      }
      if (picks.length) {
        var noTxt = picks.map(function (p) { return p.no; }).filter(Boolean).join(' · ');
        var lbl = type === 'text'
          ? '从字卡库抽的' + (picks.length > 1 ? ' ' + picks.length + ' 张' : '')
          : (picks.length > 1 ? 'TA 抽的 ' + picks.length + ' 张' : 'TA 抽的');
        html += '<div class="askc-draw">' +
          '<div class="askc-draw-hd"><span class="askc-draw-lbl">' + lbl + '</span>' +
          '<span class="askc-seal" aria-hidden="true">答</span>' +
          '<span class="askc-draw-no">' + (type === 'text' ? '字卡' : noTxt) + '</span></div>';
        picks.forEach(function (p) {
          html += imgHTML(p.img, 'askc-draw-oi', '答案配图');
          if (p.text) html += '<p class="askc-draw-t">' + XZ.esc(p.text) + '</p>';
        });
        html += '</div>';
      } else {
        html += '<div class="askc-slot empty"><span class="askc-draw-lbl">这次没抽出来</span></div>';
      }
    }

    /* 落款：只剩排序题还需要落一句（那几条已经摆进卡里，落款报个总数就够——
       原文那串「3 → 2 → 1 → 4」引的是题面上的编号，那一串字这会儿已经不在卡上了，
       再写出来就是让人回头找编号）。 */
    if (seqOd) {
      html += '<div class="askc-note">' + tw('TA 排的序 · ' + seqOd.length + ' 张都摆好了') + '</div>';
    }
    return html + '</div>';
  }

  /* ---------------- 作答 ---------------- */
  function locate(id) {
    var chats = XZ.data.chats || {};
    var keys = Object.keys(chats);
    for (var k = 0; k < keys.length; k++) {
      var ms = (chats[keys[k]] && chats[keys[k]].msgs) || [];
      for (var i = ms.length - 1; i >= 0; i--) {
        if (ms[i] && ms[i].id === id) return { m: ms[i], cid: keys[k] };
      }
    }
    return null;
  }

  /* 判答：单选抽一个、多选抽 2~pickMax 个、文字题从字卡池抽一两张。
     选项数走 optCount——只配图、不写字的那些行同样是选项。 */
  function judge(m, cid) {
    var a = askOf(m);
    if (!a || a.status !== 'waiting') return;
    a.status = 'answered';

    if (a.type === 'text') {
      var pool = XZ.pool('main', cid, cid);
      if (!pool.length) { a.noAns = true; a.parts = []; }
      else {
        var bag = pool.slice();
        var want = 1 + Math.floor(Math.random() * Math.min(2, bag.length));
        var got = [];
        for (var i = 0; i < want && bag.length; i++) {
          got.push(bag.splice(Math.floor(Math.random() * bag.length), 1)[0]);
        }
        a.parts = got;
      }
    } else if (a.type === 'multi') {
      var total = optCount(a);
      if (total < 2) { a.noAns = true; }
      else {
        var hi = Math.max(2, Math.min(Number(a.pickMax) || 2, total));
        var n = 2 + Math.floor(Math.random() * (hi - 1));   /* 2..hi */
        var take = [];
        var bag2 = [];
        for (var q = 0; q < total; q++) bag2.push(q);
        for (var j = 0; j < Math.min(n, bag2.length); j++) {
          take.push(bag2.splice(Math.floor(Math.random() * bag2.length), 1)[0]);
        }
        a.picksIdx = take;
      }
    } else if (a.type === 'seq') {
      /* 排序题：把所有选项洗成一个名次（a.order＝原下标按 TA 排的先后，
         第 1 名在前）。不足两项排不了，与 multi 的 noAns 同口径。 */
      var cnt2 = optCount(a);
      if (cnt2 < 2) { a.noAns = true; }
      else {
        var bag3 = [];
        for (var s = 0; s < cnt2; s++) bag3.push(s);
        for (var k = cnt2 - 1; k > 0; k--) {               /* Fisher-Yates */
          var w = Math.floor(Math.random() * (k + 1));
          var tmp = bag3[k]; bag3[k] = bag3[w]; bag3[w] = tmp;
        }
        a.order = bag3;
      }
    } else {
      var cnt = optCount(a);
      a.pickIdx = cnt ? Math.floor(Math.random() * cnt) : -1;
      if (a.pickIdx < 0) a.noAns = true;
    }

    /* 题卡答复也是这一位的一次真实回复：先结清聊天页还在等的普通回复轮，
       否则会出现「答案已显示 → 对方已读不回 → 又补一句普通气泡」。 */
    if (XZ.cxMarkAnswered) XZ.cxMarkAnswered(cid || XZ.contactId(), m);
    XZ.touch();
    /* 人在别的页面：给一声，别让答案悄悄落下来 */
    var o = {
      title: XZ.contactName(cid || XZ.contactId()),
      body: a.type === 'text'
        ? (a.parts && a.parts.length
            ? (XZ.joinCards ? XZ.joinCards(a.parts) : a.parts.join(' '))
            : tw('TA 没答上来'))
        : ansText(m),
      src: 'ask',
      uid: 'ask:' + (cid || XZ.contactId()),
      cid: cid || XZ.contactId(),
      action: function () { XZ.notify.openChat(cid || XZ.contactId()); }
    };
    if (XZ.view === 'chuanxun') XZ.notifyFor('chuanxun', o);
    else XZ.notify.send(o);
  }

  /* 排一次作答：dueAt 落盘，定时器只活在这一页里（刷新后 sweep 接手）。
     这次改动之前发出的老卡没有 dueAt，按出厂 2~8 秒补一个。 */
  function arm(m, cid) {
    var a = askOf(m);
    if (!a || a.status !== 'waiting') return;
    if (!a.dueAt) a.dueAt = Date.now() + delayMs();
    if (timers[m.id]) return;
    var left = Math.max(400, a.dueAt - Date.now());
    timers[m.id] = setTimeout(function () {
      delete timers[m.id];
      var hit = locate(m.id);
      if (hit) judge(hit.m, hit.cid);
    }, left);
  }

  /* 补答：进聊天页、切回前台、刷新之后都走这一发。
     过期的当场判，没过期的重新排上。 */
  function sweep() {
    var chats = XZ.data.chats || {};
    Object.keys(chats).forEach(function (cid) {
      var ms = (chats[cid] && chats[cid].msgs) || [];
      ms.forEach(function (m) {
        if (!m || m.kind !== 'ask' || !waiting(m)) return;
        if (!m.ask.dueAt) { arm(m, cid); return; }
        if (Date.now() >= m.ask.dueAt) judge(m, cid);
        else arm(m, cid);
      });
    });
  }

  /* ---------------- 出题面板 ---------------- */
  function parseOpts(text) {
    return String(text || '').split(/\r?\n/).map(function (s) { return s.trim(); })
      .filter(Boolean).slice(0, OMAX);
  }

  /* 配图缩略图：面板里现画（预览地址在内存里），卡上另走钥匙 */
  function thumbsHTML(list) {
    return list.map(function (o, i) {
      return '<span class="ask-th">' +
        '<img src="' + XZ.esc(o.src || '') + '" alt="配图 ' + (i + 1) + '">' +
        '<button class="ask-th-x" type="button" data-i="' + i + '" aria-label="删掉这张配图">×</button>' +
        '</span>';
    }).join('');
  }

  /* 关掉出题面板：只清 DOM，草稿与已选配图都还在模块里，下次打开照旧带回来。 */
  function closePanel() {
    var p = document.querySelector('#askPanel');
    if (!p) return;
    p.hidden = true;
    p.innerHTML = '';
    /* 面板顶上那枚调高把手住在聊天页（不在面板 innerHTML 里），
       这里收面板得喊一声，别让把手孤零零留在底栏上。 */
    try { document.dispatchEvent(new Event('xz:panel-hidden')); } catch (e) {}
  }

  function open() {
    var cid = XZ.contactId();
    var lib = XZ.pool('ask');   /* 组上标了「当问句用」的那几组，可以一键填进题目 */

    /* 面板＝**一张出题卷**，跟发出去的题卡同一副形制：白纸、左侧装订线、卷头一道虚线、
       栏目用 01/02/03 编号。以前这里是通用表单零件（药丸分段、圆角输入框、开关），
       摆在任何设置页里都成立——用户两次说「没有完整独特的 ui」就是冲这个。
       形制与题卡对齐（css/muse-views.css 的「出题卷」一段）。 */
    var body =
      '<div class="ask-f">' +
      '<div class="ask-sheet">' +

      '<div class="ask-sheet-hd">' +
      '<b>出题</b><span class="ask-sheet-meta" id="askMeta"></span>' +
      '</div>' +

      '<section class="ask-blk">' +
      '<div class="ask-blk-h"><i>01</i><b>题型</b><em id="askHint"></em></div>' +
      '<div class="seg ask-kinds" id="askType" role="tablist" aria-label="题型">' +
      '<button type="button" data-type="choice" role="tab">单选</button>' +
      '<button type="button" data-type="multi" role="tab">多选</button>' +
      '<button type="button" data-type="seq" role="tab">排序</button>' +
      '<button type="button" data-type="text" role="tab">文字题</button>' +
      '</div>' +
      '</section>' +

      '<section class="ask-blk">' +
      '<div class="ask-blk-h"><i>02</i><b>题目</b><em>最多 ' + QMAX + ' 字</em></div>' +
      '<div class="ask-q">' +
      '<input class="ask-q-in" id="askQ" maxlength="' + QMAX + '" autocomplete="off" placeholder="例如：今晚吃什么？">' +
      /* 快捷清空 ×（2026-11-19）：写在题目右边，空了就藏起来——
         常驻一颗 × 在空白横线上，看着像误触陷阱（答案稿纸同一条规矩） */
      '<button class="ask-x" id="askQX" type="button" aria-label="清空题目" hidden>×</button>' +
      (lib.length ? '<button class="ask-q-lib" id="askLibBtn" type="button" aria-label="从字卡库取一句问句">从库取</button>' : '') +
      '</div>' +
      '<div class="ask-lib" id="askLib" hidden>' +
      lib.map(function (q, i) {
        return '<button type="button" class="ask-lib-i" data-i="' + i + '">' + XZ.esc(q) + '</button>';
      }).join('') +
      '</div>' +
      '<div class="ask-thumbs" id="askThumbs" hidden></div>' +
      '<button class="ask-img-add" id="askImgBtn" type="button">' +
      '<span class="ask-img-tx">＋ 配图</span>' +
      '<em class="ask-sub">可一次多选，最多 ' + LIMG + ' 张，跟题目一起发</em></button>' +
      '</section>' +

      '<section class="ask-blk" id="askOptsBox">' +
      '<div class="ask-blk-h"><i>03</i><b>答案</b><em id="askOptsSub">一行一个，至少 2 个，TA 才有得挑</em></div>' +
      '<div class="ask-write">' +
      /* 稿纸右上角的 ×：一把擦掉整张稿纸（题目 × 同一条规矩，空了就藏） */
      '<button class="ask-x ask-x-paper" id="askOX" type="button" aria-label="清空全部答案" hidden>×</button>' +
      /* 答案＝**一行一格**（2026-11-19 用户报「答案处没有全部删除或单独删除某一行的×按钮」）：
         一整块 textarea 里行是纯文本，单删某一行没法挂控件。现在每行一格，
         行尾一枚 ×（该行有字或不止一行才露面），点掉整行；Enter 直接跳下一行。
         草稿口径不变：仍是 '\n' 连接的一串，发送端照旧 parseOpts。 */
      '<div class="ask-rows" id="askRows"></div>' +
      /* 「＋ 加一行答案」长在稿纸底上（2026-11-18 用户报「无法增加答案的行数」：
         回车加行一直是活的，是入口看不出来）。上限 OMAX 从前是静默截断——
         打了 9 行只取前 8、一声不吭，用户只当「加不上」。现在按钮写明上限、
         03 标题右边实时报数、到顶点击有话、超了发送明说。 */
      '<button class="ask-addrow" id="askAddRow" type="button">' +
      '<span>＋ 加一行答案</span><em>最多 ' + OMAX + ' 个</em>' +
      '</button>' +
      '</div>' +
      '<div class="ask-thumbs" id="askOptThumbs" hidden></div>' +
      '<button class="ask-img-add" id="askOptImgBtn" type="button">' +
      '<span class="ask-img-tx">＋ 给答案配图</span>' +
      '<em class="ask-sub">可一次多选，按行序贴到第 1、2…个答案</em></button>' +

      /* 多选时的「最多勾几个」：它不是独立一栏，是 03 答案底下的一条**填空行**
         （编号跳号会让人以为漏了东西） */
      '<div class="ask-fill" id="askMaxBox" hidden>' +
      '<span>最多勾</span>' +
      '<input class="ask-fill-in" id="askMax" inputmode="numeric" maxlength="2" value="3">' +
      '<span>个，TA 至少勾 2 个</span>' +
      '</div>' +
      '</section>' +

      /* 回答时间：这一题隔多久才答。随机＝区间里抽（两个数 ＋ 一枚单位）；
         自定义＝就那个数。两档同一副形制，切档不互相改读法。 */
      '<section class="ask-blk">' +
      '<div class="ask-blk-h"><i>04</i><b>回答时间</b><em>TA 隔多久答这一题</em></div>' +
      '<div class="seg ask-tabs" id="askDelayMode" role="tablist" aria-label="回答时间模式">' +
      '<button type="button" data-mode="random" role="tab">随机</button>' +
      '<button type="button" data-mode="custom" role="tab">自定义</button>' +
      '</div>' +
      '<div class="ask-time" id="askRandBox">' +
      '<input class="ask-num" id="askRandMin" type="number" min="1" max="3600" inputmode="numeric" aria-label="最快多久">' +
      '<span class="dash">~</span>' +
      '<input class="ask-num" id="askRandMax" type="number" min="1" max="3600" inputmode="numeric" aria-label="最慢多久">' +
      '<div class="seg ask-unit" id="askRandUnit" role="tablist" aria-label="随机区间单位">' +
      '<button type="button" data-unit="s" role="tab">秒</button>' +
      '<button type="button" data-unit="m" role="tab">分钟</button>' +
      '</div>' +
      '</div>' +
      '<div class="ask-time" id="askCustBox" hidden>' +
      '<input class="ask-num" id="askDelayNum" type="number" min="1" max="1440" inputmode="numeric" aria-label="回答时间">' +
      '<div class="seg ask-unit" id="askCustUnit" role="tablist" aria-label="回答时间单位">' +
      '<button type="button" data-unit="s" role="tab">秒</button>' +
      '<button type="button" data-unit="m" role="tab">分钟</button>' +
      '</div>' +
      '</div>' +
      '<p class="hint" id="askDelayTip"></p>' +
      '</section>' +

      /* 卷末脚注：重复提问。它管的是「这一发发完之后」，不是卷面上的内容，
         所以不占编号，做成一道细线下面的 ※ 注（跟真的卷子一样） */
      '<div class="ask-note">' +
      '<span class="ask-star">※</span>' +
      '<span class="k">重复提问<small>发完留着题目与答案；关掉＝发完清空</small></span>' +
      '<input type="checkbox" class="sw" id="askKeep"' + (pref.keep ? ' checked' : '') + '>' +
      '</div>' +

      '</div>' +
      '</div>';

    /* 「发出这道题」钉在面板底栏：内容长出滚动条时（带图、题面长、
       多选还要填数字），主操作不能跟着滚到看不见的地方。 */
    var foot = '<button class="pbtn wide" id="askGo" type="button">发出这道题</button>';

    /* 2026-11-20 晚用户口径：出题面板从底部弹层改成**就地面板**——
       跟抽字卡／礼物屋／发红包／表情包挂在同一处，共用 48vh 那副骨架
       （聊天页 .composer 里的 #askPanel）。.sheet-bd/.sheet-ft 两个类名照留：
       量具仍在量「发送键不在滚动区里」，壳的尺寸由 .ask-panel 接管。 */
    if (XZ.closeSheet) XZ.closeSheet();
    var panel = document.querySelector('#askPanel');
    if (!panel) return;
    panel.innerHTML =
      '<div class="stk-hd">' +
      '<span class="stk-t">提问 · ' + XZ.esc(XZ.contactName()) + '</span>' +
      '<button class="stk-mng" type="button" data-act="ask-hist">历史</button>' +
      '<button class="stk-x" type="button" data-act="ask-close">收起</button>' +
      '</div>' +
      '<div class="sheet-bd">' + body + '</div>' +
      '<div class="sheet-ft">' + foot + '</div>';
    panel.hidden = false;
    panel.querySelector('[data-act="ask-close"]').addEventListener('click', closePanel);
    panel.querySelector('[data-act="ask-hist"]').addEventListener('click', openHistory);

    (function (bd) {
      var qEl = bd.querySelector('#askQ');
      var rowsEl = bd.querySelector('#askRows');
      var optsBox = bd.querySelector('#askOptsBox');
      var maxBox = bd.querySelector('#askMaxBox');
      var maxEl = bd.querySelector('#askMax');
      var subEl = bd.querySelector('#askOptsSub');
      var hintEl = bd.querySelector('#askHint');
      var libEl = bd.querySelector('#askLib');
      var type = draft.type;

      /* 上次的草稿：题目、答案、题型、最多选几个都带回来。
         答案草稿还是 '\n' 连接的一串（旧口径）；进面板摊成行，
         行尾的空行是打字时随手敲的回车，摊行前抖掉。 */
      var rows = String(draft.opts || '').split(/\r?\n/);
      while (rows.length > 1 && !rows[rows.length - 1]) rows.pop();
      /* 稿纸默认摆三行（2026-11-19 用户「答案为什么不默认显示为3行，只留一行不方便」）：
         一行稿纸连三个候选都摆不开。不够三行（含空稿纸）一律补齐到三行，
         多的照旧——空行不进发送口径（parseOpts 滤空），只是留给手的位置。 */
      while (rows.length < 3) rows.push('');
      qEl.value = draft.q || '';
      maxEl.value = draft.max || '3';

      function paint() {
        bd.querySelectorAll('#askType button').forEach(function (b) {
          b.classList.toggle('on', b.dataset.type === type);
        });
        var isText = type === 'text';
        optsBox.hidden = isText;
        maxBox.hidden = type !== 'multi';
        subEl.textContent = '一行一个，至少 ' + OMIN + ' 个，'
          + (type === 'multi' ? 'TA 会勾几个' : type === 'seq' ? 'TA 会排出先后' : 'TA 才有得挑');
        /* 03 标题右边那行说明：写开了就换成报数（「已写 N 个 · 最多 8 个」），
           空着保留原来那句怎么写。上限从前是静默截断，现在把数摆在卷面上。 */
        paintRows();
        /* 卷头右侧那行小标注：题型 ＋ 多久答。它是**卷面上的标注**，
            所以只写短的（「单选 · 2~8 秒之间作答」），不写整句解释——
            整句塞进去会把卷头撑成两行，像一段说明文压在上面。 */
        hintEl.textContent = isText ? 'TA 抽字卡回你'
          : type === 'multi' ? 'TA 勾 2 个以上'
          : type === 'seq' ? 'TA 给它们排出先后'
          : 'TA 挑一个';
        paintMeta();
      }
      /* 答案报数：非空行一行一个（与 parseOpts 同一个口径，纯图行另算）。 */
      function optsVal() { return rows.join('\n'); }
      function liveRows() { return parseOpts(optsVal()).length; }
      /* 以稿纸上真正摆着的字为准回读一行一格（2026-11-24 红米 K80 报「填了 2 个
         却说只有一个」）：安卓 WebView 的中文输入法偶尔只把字落进 input，
         没派 input 事件（组合输入被打断、或点发送时组合还没收尾）。
         以前发送只认内存里的 rows，于是屏幕上两行有字、parseOpts 只数到一行。
         回读只改内存，不重画 DOM——重画会在手指还按着的时候打断输入。 */
      function syncFromDom() {
        var ins = rowsEl.querySelectorAll('.ask-row-in');
        if (!ins.length) return;
        rows.length = ins.length;
        for (var i = 0; i < ins.length; i++) rows[i] = ins[i].value;
        draft.opts = optsVal();
        paintRowX();
        paintRows();
        paintX();
      }
      function paintRows() {
        var n = liveRows();
        var txt = n > 0 ? '已写 ' + n + ' 个 · 至少 ' + OMIN + ' 个 / 最多 ' + OMAX + ' 个'
          /* 擦空了要落回原来的说明句：报数是「写了几个」的话，空稿纸上还印着它就说不通了 */
          : type === 'multi' ? '一行一个，TA 会勾几个'
          : type === 'seq' ? '一行一个，TA 会排出先后'
          : '一行一个，TA 从里面挑';
        /* 值没变就别写：textContent 每次赋值都会换掉那个文本节点，
           打字时一敲一个字就多一次 DOM 变更，WebView 那边白白多一次重排。 */
        if (subEl.textContent !== txt) subEl.textContent = txt;
      }

      /* 行渲染：每行一格（input ＋ 行尾 ×）。只在**增删行**时整排重画；
         打字只改值与 × 的显隐，不重画——重画会打断输入焦点。
         占位示例只在整张稿纸空着时印（写过字还印「椰子鸡」就误导了）。 */
      var EXAMPLES = ['椰子鸡', '寿司', '随便煮点'];
      /* 2026-11-26 修「在半句话中间插字，字却跑到最后」：安卓 WebView 里在 input
         回调内切任何同级按钮的 hidden（重排）会把正在输入的 input 选区甩到 value
         末尾。下面几个 paint 只改按钮显隐／说明文字，包一层把光标留住；输入法
         组词那一下（e.isComposing）不碰选区，免得提前把候选串提交掉。
         ⚠ 2026-11-27 二修（用户再报「输入的文字插不到中间，总被塞到最末」）：
         上一版只补了「同步」这一半。真机上是**先缩框、后甩光标**——第一下字让
         行尾 × 露面，flex 行里的 input 当场从 303px 缩到 279px（题目框 340→308），
         WebView 的输入法把「聚焦元素尺寸变了」当成一次打断，在回调**之后**
         才把光标丢到末尾，所以同步 setSelectionRange 白补。
         两条一起上：① 两枚 × 改由 CSS 用 visibility 藏（仍占位，盒子不变，
         见 muse-views.css v134）；② 这里发现选区真被挪了，就在下一帧与 120ms
         后各再补一次（只在值没变、手没挪走时补）。
         以后别再给这排按钮加 display:none 一类的显隐——那正是病根。 */
      function keepCaret(inp, fn, composing) {
        /* 2026-11-28 收编：这一份搬进了 core.js 的 XZ.keepCaret，全站每个
           会碰 DOM 的 input 回调共用它（聊天输入／各搜索框／占卜问句）。
           这里留个别名，两轮真机修出来的口径不变。 */
        return XZ.keepCaret(inp, fn, composing);
      }
      function paintRowsDom(focusIdx) {
        var sheetEmpty = rows.every(function (r) { return !r.trim(); });
        rowsEl.innerHTML = rows.map(function (v, i) {
          /* 行尾 ×：该行有字才露面；空稿纸（三格全是占位）整排不摆——
             没字可删，点 × 只是徒手拆占位 */
          var showX = v.length > 0 || (rows.length > 1 && !sheetEmpty);
          return '<div class="ask-row">' +
            '<input class="ask-row-in" data-i="' + i + '" autocomplete="off"' +
            (sheetEmpty && EXAMPLES[i] ? ' placeholder="' + EXAMPLES[i] + '"' : '') + '>' +
            '<button class="ask-x ask-row-x" data-i="' + i + '" type="button" aria-label="删掉这一行"' +
            (showX ? '' : ' hidden') + '>×</button>' +
            '</div>';
        }).join('');
        rowsEl.querySelectorAll('.ask-row-in').forEach(function (inp) {
          var i = Number(inp.dataset.i);
          inp.value = rows[i];
          inp.addEventListener('input', function (e) {
            rows[i] = inp.value;
            draft.opts = optsVal();
            keepCaret(inp, function () { paintRowX(); paintRows(); paintX(); }, e.isComposing);
          });
          /* 输入法收尾：候选字落定的那一下即使没派 input，也把这一格收进稿纸 */
          inp.addEventListener('compositionend', function () {
            rows[i] = inp.value;
            draft.opts = optsVal();
            keepCaret(inp, function () { paintRowX(); paintRows(); paintX(); }, false);
          });
          /* 行内回车＝下一行（稿纸还有空格）／真加一行（写满了）。
             ⚠ 组合输入时按回车是在选候选字，不是换行——别在这一刻拆稿纸；
             安卓 WebView 有的输入法把回车报成 keyCode 13 但 key 不叫 Enter，
             光认 e.key 会把两个答案敲进同一格，发送就只数到一个。 */
          inp.addEventListener('keydown', function (e) {
            if (e.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter' || e.keyCode === 13) { e.preventDefault(); addRow(i); }
          });
          /* 多行粘贴（2026-11-19 用户「答案框被固定死了，不方便粘贴」）：
             一行一格的 input 会把换行掐掉，整段答案清单贴不进来。
             所以 paste 拦下来自己摊：粘进哪行，就按换行拆开——第一行留在
             光标处（保留粘贴点前后的字），后面几行插到下面当新行。
             单行粘贴照旧走浏览器默认。尾巴上带回车的（从别处整段复制
             常见）抖掉，不摊出一排空行。 */
          inp.addEventListener('paste', function (e) {
            var txt = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
            if (!txt || txt.indexOf('\n') < 0) return;
            e.preventDefault();
            var s = inp.selectionStart || 0, end = inp.selectionEnd || 0;
            var before = rows[i].slice(0, s), after = rows[i].slice(end);
            var lines = txt.replace(/\r/g, '').split('\n');
            while (lines.length > 1 && !lines[lines.length - 1]) lines.pop();
            if (!lines.length) return;
            rows[i] = before + lines[0] + after;
            var caret = (before + lines[0]).length;
            if (lines.length > 1) {
              var add = lines.slice(1);
              rows.splice.apply(rows, [i + 1, 0].concat(add));
            }
            draft.opts = optsVal();
            paintRowsDom(i);
            paintRows();
            paintX();
            /* 重画完把光标放回刚贴上的第一行末尾，接着改不用重新点 */
            var el = rowsEl.querySelector('.ask-row-in[data-i="' + i + '"]');
            if (el) { try { el.focus(); el.setSelectionRange(caret, caret); } catch (err) {} }
          });
        });
        rowsEl.querySelectorAll('.ask-row-x').forEach(function (x) {
          x.addEventListener('click', function () { delRow(Number(x.dataset.i)); });
        });
        if (typeof focusIdx === 'number') {
          var list = rowsEl.querySelectorAll('.ask-row-in');
          var el = list[Math.min(focusIdx, list.length - 1)];
          if (el) { try { el.focus(); } catch (e) {} }
        }
      }
      /* 行尾 × 的显隐：打字只改值不重画，所以整排 × 一起刷——
         第一行从空到有字的那一刻，底下空行的 × 也要跟着露面 */
      function paintRowX() {
        var sheetEmpty = rows.every(function (r) { return !r.trim(); });
        rowsEl.querySelectorAll('.ask-row-x').forEach(function (x) {
          var i = Number(x.dataset.i);
          setHidden(x, !(rows[i].length > 0 || (rows.length > 1 && !sheetEmpty)));
        });
      }
      /* 删一行：× 点掉的就是整行；删空了（或只剩空行）回到默认三行空稿纸——
         空稿纸的形制只有一种，别让面板停在一条孤线上 */
      function delRow(i) {
        syncFromDom();
        rows.splice(i, 1);
        if (!rows.length || rows.every(function (r) { return !r.trim(); })) rows = ['', '', ''];
        draft.opts = optsVal();
        paintRowsDom(i < rows.length ? i : rows.length - 1);
        paintRows();
        paintX();
      }
      /* 「加一行答案」／行内回车：补一行空格、聚焦过去。
         带 at＝从第 at 行敲了回车：后面已有空格就光标挪过去（下一行空着，
         没道理跳过它直奔末行）；后面全满才真加一行。不带你＝「加一行」
         按钮：末行是空行就不重复补（刚回过车），否则往末尾补。
         到顶了给话——「点了没反应」这一族是零容忍。 */
      function addRow(at) {
        syncFromDom();
        if (liveRows() >= OMAX) { XZ.toast('最多 ' + OMAX + ' 个答案，写不下更多了'); return; }
        var target;
        if (typeof at === 'number') {
          target = -1;
          for (var i = at + 1; i < rows.length; i++) {
            if (rows[i] === '') { target = i; break; }
          }
          if (target < 0) { rows.push(''); draft.opts = optsVal(); target = rows.length - 1; }
        } else {
          var last = rows.length - 1;
          if (rows[last] !== '') { rows.push(''); draft.opts = optsVal(); }
          target = rows.length - 1;
        }
        paintRowsDom(target);
      }

      /* 快捷清空 ×（2026-11-19）：题目与答案右边的「一把擦掉」。
         只在有字时露面；点完光标留在原处，接着写不用再点一遍输入框。
         答案那枚连 03 的报数一起归位。 */
      var qxEl = bd.querySelector('#askQX');
      var oxEl = bd.querySelector('#askOX');
      /* 显隐只写一次：值没变就别碰 DOM（打字时一个字一次变更＝一次无谓重排）。
         真正的「藏」由 CSS v134 用 visibility 做，盒子不动，见 keepCaret 那段注释。 */
      function setHidden(el, want) {
        if (!el) return;
        if (!!el.hidden === !!want) return;
        el.hidden = !!want;
      }
      function paintX() {
        setHidden(qxEl, !qEl.value);
        setHidden(oxEl, !rows.some(function (r) { return r.length > 0; }));
      }
      qxEl.addEventListener('click', function () {
        qEl.value = '';
        draft.q = '';
        paintX();
        try { qEl.focus(); } catch (e) {}
      });
      oxEl.addEventListener('click', function () {
        rows = ['', '', ''];   /* 擦完回到默认三行空稿纸，跟刚开面板一个样 */
        draft.opts = '';
        paintRowsDom(0);
        paintRows();
        paintX();
      });

      function paintMeta() {
        var m = bd.querySelector('#askMeta');
        if (!m) return;
        var t = type === 'multi' ? '多选' : type === 'text' ? '文字题'
          : type === 'seq' ? '排序' : '单选';
        m.textContent = t + ' · ' + delayBrief();
        /* 文字题没有答案框，题目那一段的说明也得跟着变 */
      }
      paint();
      paintRowsDom();
      paintX();   /* 草稿带着字回来时，两枚 × 也要跟着露面 */

      bd.querySelectorAll('#askType button').forEach(function (b) {
        b.addEventListener('click', function () {
          type = b.dataset.type;
          draft.type = type;
          paint();
        });
      });
      qEl.addEventListener('input', function (e) {
        draft.q = qEl.value;
        keepCaret(qEl, paintX, e.isComposing);
      });
      /* 题面这一格同理：候选字落定即使没派 input，也把稿收进草稿并留住光标 */
      qEl.addEventListener('compositionend', function () {
        draft.q = qEl.value;
        keepCaret(qEl, paintX, false);
      });

      bd.querySelector('#askAddRow').addEventListener('click', addRow);
      maxEl.addEventListener('input', function () { draft.max = maxEl.value; });

      /* 重复提问：即点即记（本机），下一发就按这一档来 */
      bd.querySelector('#askKeep').addEventListener('change', function () {
        pref.keep = !!this.checked;
        savePref();
      });

      /* ---- 配图 ----
         题目配图 / 答案配图共用一段逻辑：选一张 → 进本机 IndexedDB → 缩略图进条子。
         「重复提问」开着时这两条缩略图跟着面板留着；关掉时发送那一刻一起清。 */
      function paintThumbs() {
        var t1 = bd.querySelector('#askThumbs');
        t1.innerHTML = thumbsHTML(imgs);
        t1.hidden = !imgs.length;
        var b1 = bd.querySelector('#askImgBtn');
        b1.querySelector('.ask-img-tx').textContent = imgs.length
          ? '已配 ' + imgs.length + '/' + LIMG + ' 张，再加几张'
          : '＋ 配图';
        /* 配了图之后那半句上限说明就是废话（「已配 2/3 张」已经说完了），收起来省一行高 */
        b1.querySelector('em').hidden = imgs.length > 0;
        b1.classList.toggle('on', imgs.length > 0);

        var t2 = bd.querySelector('#askOptThumbs');
        t2.innerHTML = thumbsHTML(optImgs);
        t2.hidden = !optImgs.length;
        var b2 = bd.querySelector('#askOptImgBtn');
        b2.querySelector('.ask-img-tx').textContent = optImgs.length
          ? '已配 ' + optImgs.length + ' 张，再加几张'
          : '＋ 给答案配图';
        b2.classList.toggle('on', optImgs.length > 0);
      }
      paintThumbs();

      /* 批量配图（2026-11-20 用户「给答案配图无法批量上传图片」）：
         以前走 pickImage 单选，一次只能挑一张，配三个答案要点三轮文件框。
         现在走 XZ.media.pickImages（input.multiple，周边架同一条路）：
         一次多选、逐张压缩落本机（坏图按张跳过，别拖垮整批），
         超出名额的多出来的明说一声「没带上」，别静默丢。 */
      function addImg(list, max) {
        var left = max - list.length;
        if (left <= 0) {
          XZ.toast('最多 ' + max + ' 张配图');
          return;
        }
        XZ.media.pickImages(function (rs) {
          if (rs.length > left) {
            XZ.toast('最多 ' + max + ' 张，多出来的 ' + (rs.length - left) + ' 张没带上');
            rs = rs.slice(0, left);
          }
          var pending = 0;
          rs.forEach(function (r) {
            var it = { k: r.key, in: r.inline || '', src: r.inline || '' };
            list.push(it);
            /* 预览地址要现取一次：落库只回钥匙（内联图只在 IndexedDB 存不下时才有） */
            if (!it.src) {
              pending++;
              XZ.media.url(r.key).then(function (u) {
                it.src = u || '';
                if (--pending === 0) paintThumbs();
              }).catch(function () {
                if (--pending === 0) paintThumbs();
              });
            }
          });
          paintThumbs();
        }, function (err) {
          XZ.toast((err && err.message) || '换一张试试');
        });
      }

      bd.querySelector('#askImgBtn').addEventListener('click', function () { addImg(imgs, LIMG); });
      bd.querySelector('#askOptImgBtn').addEventListener('click', function () { addImg(optImgs, OMAX); });
      /* 删缩略图：事件委托挂在条子上，重画多少次都不用重绑 */
      [['#askThumbs', imgs], ['#askOptThumbs', optImgs]].forEach(function (pair) {
        bd.querySelector(pair[0]).addEventListener('click', function (e) {
          var b = e.target.closest ? e.target.closest('.ask-th-x') : null;
          if (!b) return;
          pair[1].splice(+b.getAttribute('data-i'), 1);
          paintThumbs();
        });
      });

      /* 「库」：从字卡库里那几组问句直接取一句（老功能别丢，变成了加速入口） */
      var libBtn = bd.querySelector('#askLibBtn');
      if (libBtn) {
        libBtn.addEventListener('click', function () {
          libEl.hidden = !libEl.hidden;
          libBtn.classList.toggle('on', !libEl.hidden);
        });
        libEl.querySelectorAll('.ask-lib-i').forEach(function (b) {
          b.addEventListener('click', function () {
            var q = lib[+b.dataset.i] || '';
            qEl.value = q.slice(0, QMAX);
            draft.q = qEl.value;
            libEl.hidden = true;
            if (libBtn) libBtn.classList.remove('on');
            try { qEl.focus(); } catch (e) {}
          });
        });
      }

      /* ---- 回答时间 ---- */
      var randMinEl = bd.querySelector('#askRandMin');
      var randMaxEl = bd.querySelector('#askRandMax');
      var numEl = bd.querySelector('#askDelayNum');
      randMinEl.value = pref.randMin;
      randMaxEl.value = pref.randMax;
      numEl.value = pref.delayNum;

      function paintDelay() {
        bd.querySelectorAll('#askDelayMode button').forEach(function (b) {
          b.classList.toggle('on', b.dataset.mode === pref.delayMode);
        });
        bd.querySelector('#askRandBox').hidden = pref.delayMode !== 'random';
        bd.querySelector('#askCustBox').hidden = pref.delayMode !== 'custom';
        bd.querySelectorAll('#askRandUnit button').forEach(function (b) {
          b.classList.toggle('on', b.dataset.unit === pref.randUnit);
        });
        bd.querySelectorAll('#askCustUnit button').forEach(function (b) {
          b.classList.toggle('on', b.dataset.unit === pref.delayUnit);
        });
        bd.querySelector('#askDelayTip').textContent = pref.delayMode === 'custom'
          ? '发出去之后，TA 隔 ' + pref.delayNum + ' ' + (pref.delayUnit === 'm' ? '分钟' : '秒') + '才答你。'
          : '发出去之后，TA 在这段区间里随抽一个时间答你（' +
            pref.randMin + '~' + pref.randMax + ' ' + (pref.randUnit === 'm' ? '分钟' : '秒') + '）。';
        /* 卷头那行标注跟着一起变，否则改完档位，卷面上还印着旧的时间 */
        if (typeof paintMeta === 'function') paintMeta();
      }
      paintDelay();

      bd.querySelectorAll('#askDelayMode button').forEach(function (b) {
        b.addEventListener('click', function () {
          pref.delayMode = b.dataset.mode;
          savePref();
          paintDelay();
        });
      });
      /* 单位切换：只换读法，不改数字（同一段时间，别悄悄乘 60） */
      bd.querySelectorAll('#askRandUnit button').forEach(function (b) {
        b.addEventListener('click', function () {
          pref.randUnit = b.dataset.unit;
          pref.randMin = clampNum(pref.randMin, pref.randUnit);
          pref.randMax = Math.max(pref.randMin, clampNum(pref.randMax, pref.randUnit));
          randMinEl.value = pref.randMin;
          randMaxEl.value = pref.randMax;
          savePref();
          paintDelay();
        });
      });
      bd.querySelectorAll('#askCustUnit button').forEach(function (b) {
        b.addEventListener('click', function () {
          pref.delayUnit = b.dataset.unit;
          pref.delayNum = clampNum(pref.delayNum, pref.delayUnit);
          numEl.value = pref.delayNum;
          savePref();
          paintDelay();
        });
      });
      /* 数字格：有字才落账、留空不动——一个空框不该把上一档悄悄改成 1 秒 */
      function commitNum(el, key) {
        var raw = String(el.value || '').trim();
        if (!raw) { el.value = pref[key]; return; }
        var unit = key === 'delayNum' ? pref.delayUnit : pref.randUnit;
        pref[key] = clampNum(raw, unit);
        el.value = pref[key];
        savePref();
        paintDelay();
      }
      randMinEl.addEventListener('change', function () {
        commitNum(randMinEl, 'randMin');
        /* 最快顶过最慢：把最慢一起顶上去，不报错也不夹回原值 */
        if (pref.randMin > pref.randMax) {
          pref.randMax = pref.randMin;
          randMaxEl.value = pref.randMax;
          savePref();
          paintDelay();
        }
      });
      randMaxEl.addEventListener('change', function () {
        commitNum(randMaxEl, 'randMax');
        if (pref.randMax < pref.randMin) {
          pref.randMin = pref.randMax;
          randMinEl.value = pref.randMin;
          savePref();
          paintDelay();
        }
      });
      numEl.addEventListener('change', function () { commitNum(numEl, 'delayNum'); });

      /* 发送键在常驻底栏里，从 .sheet 那一层取（bd 里没有它） */
      (bd.parentNode.querySelector('#askGo') || bd.querySelector('#askGo')).addEventListener('click', function () {
        /* 发出前最后回读一次稿纸：屏幕上写着几行就是几个，别拿内存里的旧账拦人 */
        syncFromDom();
        var q = String(qEl.value || '').trim();
        if (!q && !imgs.length) {
          XZ.toast('先写下想问 TA 的话（或者配一张图）');
          try { qEl.focus(); } catch (e) {}
          return;
        }

        var list = [];
        var oimgs = [];
        var max = 3;
        var count = 0;
        if (type !== 'text') {
          /* 超过上限的行是从前静默丢掉的那批——现在明说一声，
           草稿（重复提问留着时）仍保留全文，用户自己删。 */
          var rawRows = String(optsVal() || '').split(/\r?\n/)
            .map(function (s) { return s.trim(); }).filter(Boolean).length;
          if (rawRows > OMAX) XZ.toast('答案最多 ' + OMAX + ' 个，多出来的那几行没带上');
          list = parseOpts(optsVal());
          /* 配图与文字行按位置对齐：第 i 张图贴第 i 行；多出的图自己占一行。
             存进消息时只留 {k,in}——`src` 是面板预览用的，不进存档。 */
          oimgs = optImgs.slice(0, OMAX).map(function (o) {
            return o ? { k: o.k, in: o.in || '' } : null;
          });
          count = Math.max(list.length, oimgs.length);
          while (oimgs.length < count) oimgs.push(null);
          /* 一行算一个答案的条件：有字，或有图（只配图也算一个选项） */
          var real = 0;
          for (var r = 0; r < count; r++) {
            if ((list[r] || '') || (oimgs[r] && oimgs[r].k)) real++;
          }
          if (real < OMIN) {
            XZ.toast('至少写 ' + OMIN + ' 个答案（一行一个，也可以只配图）');
            var firstIn = rowsEl.querySelector('.ask-row-in');
            try { if (firstIn) firstIn.focus(); } catch (e) {}
            return;
          }
          count = real;
        }
        if (type === 'multi') {
          var v = Math.round(Number(String(maxEl.value || '').trim()));
          if (!Number.isFinite(v) || v < 2) {
            XZ.toast('「最多选几个」填 2 以上的整数');
            try { maxEl.focus(); } catch (e) {}
            return;
          }
          max = Math.min(v, count);
        }

        var m = XZ.push('me', q, {
          kind: 'ask',
          ask: {
            type: type,
            opts: type === 'text' ? null : list,
            optImgs: type === 'text' ? null : oimgs,
            imgs: imgs.map(function (o) { return { k: o.k, in: o.in || '' }; }),
            pickMax: type === 'multi' ? max : null,
            status: 'waiting',
            pickIdx: null,
            picksIdx: null,
            order: null,
            parts: null,
            noAns: false,
            dueAt: 0
          }
        }, cid);

        /* 发出去之后：题目与答案留不留着，看「重复提问」那一枚。
           题型 / 最多选几个 / 回答时间不受它牵连——那是「怎么用面板」，不是「这一发写了什么」。 */
        if (pref.keep) {
          draft.q = q;
          draft.opts = optsVal();
        } else {
          draft.q = '';
          draft.opts = '';
          imgs = [];
          optImgs = [];
        }
        draft.max = maxEl.value;
        draft.type = type;

        XZ.touch();
        XZ.closeSheet();
        arm(m, cid);
        XZ.toast('发出去了，' + delayLabel());
      });
    })(panel.querySelector('.sheet-bd'));
  }

  /* ---------------- 历史记录（整页） ----------------
     提问的记录不另立一张表：每一道题本来就是聊天里的一张题卡（`kind:'ask'`），
     它跟那本聊天一起存档、一起导出。这一页只把这一本里的题卡按时间摊成一张目录，
     能搜、能按题型筛、能摊开看当时的卡与答案，也能把旧题原样带回出题卷再问一遍。
     ⚠ 这页不删记录：题卡的本体在聊天里，要删该在聊天里删，不然两处各有一套生死。 */
  function historyMsgs(cid) {
    return (XZ.chat(cid).msgs || []).filter(function (m) {
      return m && m.kind === 'ask' && askOf(m);
    }).sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
  }

  /* 配图在历史里现取：题卡只存钥匙（k），字节走本机库。 */
  function hydrate(scope) {
    if (!scope) return;
    scope.querySelectorAll('img[data-media]:not([src])').forEach(function (img) {
      var k = img.getAttribute('data-media');
      if (!k || !XZ.media || !XZ.media.url) return;
      XZ.media.url(k).then(function (u) {
        if (u && img.isConnected) img.src = u;
      }).catch(function () {});
    });
  }

  /* 把一道旧题带回出题卷：题型、题目、答案原样铺回草稿；
     配图不跟过来（消息里只存了钥匙，预览要现取），所以有图时明说一声。 */
  function reuse(m) {
    var a = askOf(m);
    if (!a) return;
    draft.type = a.type || 'choice';
    draft.q = String(m.text || '');
    draft.opts = (a.opts || []).join('\n');
    draft.max = a.pickMax ? String(a.pickMax) : (draft.max || '3');
    imgs = [];
    optImgs = [];
    if ((a.imgs && a.imgs.length) ||
        (a.optImgs && a.optImgs.some(function (o) { return !!o; }))) {
      XZ.toast('配图没有跟过来，重新选一次');
    }
    /* 走聊天页那枚「提问」钮：开面板、亮起底栏、贴底一条龙都在 toggleAsk 里，
       别在这里另起一套（不然 nav 不亮、也不贴底）。 */
    var btn = document.querySelector('[data-act="ask"]');
    if (btn) { try { btn.click(); return; } catch (e) {} }
    open();
  }

  function openHistory() {
    var cid = XZ.contactId();
    var filter = 'all';
    var query = '';
    var opened = {};
    var listEl = null, countEl = null, qEl = null, qxEl = null;

    function labelOf(m) {
      var a = askOf(m);
      return TYPE_LABEL[(a && a.type) || 'choice'] || '单选';
    }

    function matches(m) {
      var a = askOf(m);
      if (!a) return false;
      if (filter !== 'all' && (a.type || 'choice') !== filter) return false;
      var terms = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
      if (!terms.length) return true;
      var chunks = [m.text, (a.opts || []).join(' '), (a.parts || []).join(' '), ansText(m)];
      var hay = chunks.join(' ').toLowerCase();
      return terms.every(function (t) { return hay.indexOf(t) >= 0; });
    }

    function rowHTML(m) {
      var on = !!opened[m.id];
      return '<div class="dvhist-item' + (on ? ' open' : '') + '">' +
        '<button type="button" class="dvhist-row" data-exp="' + XZ.esc(m.id) + '" aria-expanded="' + (on ? 'true' : 'false') + '">' +
        '<span class="dvhist-when">' + XZ.esc(XZ.dayLabel(m.t) + ' · ' + XZ.hm(m.t)) + '</span>' +
        '<span class="dvhist-tag">' + XZ.esc(labelOf(m)) + '</span>' +
        '<span class="dvhist-q">' + XZ.esc(m.text || '（只有配图，没写题目）') + '</span>' +
        '<span class="dvhist-tx">' + XZ.esc(ansText(m)) + '</span>' +
        '</button>' +
        (on ? '<div class="dvhist-detail askh-detail">' +
          '<div class="askh-card"><div class="msg">' + render(m) + '</div></div>' +
          '<div class="askh-acts">' +
          '<button type="button" class="pbtn ghost" data-again="' + XZ.esc(m.id) + '">再问一次</button>' +
          '<button type="button" class="pbtn ghost" data-goto="' + XZ.esc(m.id) + '">去聊天里看</button>' +
          '</div></div>' : '') +
        '</div>';
    }

    function paint() {
      if (!listEl) return;
      var all = historyMsgs(cid);
      var items = all.filter(matches);
      listEl.innerHTML = items.length
        ? items.map(rowHTML).join('')
        : '<div class="empty">' + (all.length
          ? '没有找到这一题。换个词，或清空筛选。'
          : '还没有提过问。在底栏点「提问」，写一道题发出去。') + '</div>';
      if (countEl) {
        countEl.textContent = (query.trim() || filter !== 'all')
          ? '找到 ' + items.length + ' / ' + all.length + ' 题' : '共 ' + all.length + ' 题';
      }
      if (qxEl) qxEl.hidden = !query.length;
      var seg = document.querySelector('.askh-seg');
      if (seg) seg.querySelectorAll('[data-f]').forEach(function (b) {
        b.classList.toggle('on', b.dataset.f === filter);
      });
      hydrate(listEl);
    }

    var body =
      '<div class="dvhist askh">' +
      '<div class="dvhist-find">' + (XZ.icon.search || '') +
      '<input class="input dvhist-qin" id="askHistQ" type="search" placeholder="搜题目、选项或答案" autocomplete="off" enterkeyhint="search" aria-label="搜索提问记录">' +
      '<button class="dvhist-qx" type="button" id="askHistQX" aria-label="清空搜索" hidden>×</button>' +
      '</div>' +
      '<div class="dvhist-count" id="askHistCount" aria-live="polite"></div>' +
      '<div class="dvhist-bar">' +
      '<div class="seg dvhist-seg askh-seg">' +
      '<button type="button" data-f="all" class="on">全部</button>' +
      '<button type="button" data-f="choice">单选</button>' +
      '<button type="button" data-f="multi">多选</button>' +
      '<button type="button" data-f="seq">排序</button>' +
      '<button type="button" data-f="text">文字题</button>' +
      '</div></div>' +
      '<div id="askHistList"></div>' +
      '</div>';

    XZ.sheet('提问记录', body, function (bd) {
      listEl = bd.querySelector('#askHistList');
      countEl = bd.querySelector('#askHistCount');
      qEl = bd.querySelector('#askHistQ');
      qxEl = bd.querySelector('#askHistQX');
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
        try { qEl.focus(); } catch (e) {}
      });

      bd.addEventListener('click', function (e) {
        var chip = e.target.closest('.askh-seg [data-f]');
        if (chip) { filter = chip.dataset.f; paint(); return; }

        var again = e.target.closest('[data-again]');
        if (again) {
          var mid = again.getAttribute('data-again');
          var mm = null;
          XZ.chat(cid).msgs.forEach(function (x) { if (x.id === mid) mm = x; });
          if (mm) {
            XZ.closeSheet();
            setTimeout(function () { reuse(mm); }, 30);
          }
          return;
        }
        var jump = e.target.closest('[data-goto]');
        if (jump) {
          var mid2 = jump.getAttribute('data-goto');
          XZ.closeSheet();
          setTimeout(function () {
            if (typeof XZ.contactId === 'function' && XZ.contactId() !== cid && XZ.switchContact) XZ.switchContact(cid);
            if (XZ.view !== 'chuanxun' && XZ.go) XZ.go('home');
            if (XZ.cxFocusMsg) XZ.cxFocusMsg(mid2);
            else XZ.pendingCxFocus = { mid: mid2, nav: null };
          }, 40);
          return;
        }
        var row = e.target.closest('[data-exp]');
        if (row) {
          var id = row.getAttribute('data-exp');
          if (opened[id]) delete opened[id]; else opened[id] = 1;
          paint();
        }
      });
    }, { full: true });
  }

  XZ.Ask = {
    open: open,
    close: closePanel,
    render: render,
    sweep: sweep,
    arm: arm,
    summary: summary,
    ansText: ansText,
    history: openHistory,
    reuse: reuse
  };

  /* 手机切回前台时，后台被节流的定时器可能已经晚了：
     回来先补一发，题卡不会卡在「等你回答」。 */
  try {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') sweep();
    });
  } catch (e) {}
})();
