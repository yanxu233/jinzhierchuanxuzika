/* 问答 · 出题与作答
   ------------------------------------------------------------
   底栏第二行那枚问号：以前是从字卡库里挑一句问句发出去（组上「当问句用」）。
   现在照言字卡那套改成「自己出题」：
     ① 面板里先选题型（单选 / 多选 / 文字题），写题目、写答案（一行一个）；
     ② 发出去落成**一张题卡**（我的气泡里），卡上写着题目与选项；
     ③ 到点 TA 在**同一张卡**上作答——选中项亮起打勾，卡底一行落款；
        文字题没有选项，TA 从字卡库抽字卡答你（张数区间可自定义，默认 1~2 张），原文排在卡底。

   为什么把答案回填进同一张卡、而不是另起一条 TA 气泡：
     题与答是一件事，分成两条就散了；回翻时也一眼看得出「这道题 TA 怎么答的」。
     （言字卡同口径：`.ask-card` 从「等 TA 回答」翻成「TA 选了…」。）

   数据全部挂在消息上（`kind:'ask'` ＋ `ask:{}`），不另立一张表：
     导入导出、清屏、翻历史都跟着那条聊天走，不用两头对齐。

   ---- 2026-11-18 补齐言字卡那三样（用户「问答功能机制不全」）----
     ① **回答时间**：这一题隔多久才答，面板里现调——随机（区间两个数 ＋ 秒/分钟）
        或自定义（一个数 ＋ 秒/分钟）。以前写死 2~8 秒，用户既量不出来也调不了。
        两档各自的单位分开放，切档不互相改读法（言字卡 _askDelayUnit／_askRandUnit 同口径）。
     ② **配图**：题目与答案都不限张数（2026-12-11 用户「提问的问题不该
        只能添加 3 张图片，应该不受限制」）；答案一行一张（按行序贴到第 1、2…
        个答案上；图比答案多时，多出的图自己就是一个答案＝「只配图也能当选项」）。
        2026-11-20 起题目与答案配图都走 pickImages 批量多选（一次挑多张），
        不再一次一张地点文件框；每条缩略图条末尾另有「清空」一枚，整批擦掉。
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

  /* 题目长度没有上限（2026-12-07 用户「题目莫名其妙最多只能60字，正常应该不受限」）。
     原来这里写死 QMAX=60（「言字卡同档」），输入框挂 maxlength、面板标题报
     「最多 60 字」、「从库取」时再 slice 一刀，三处一起把长题悄悄吃掉。
     现在全删掉：题目是横线上的一行字，写多长都算数——选项数量那回
     （2026-12-04）是同一条规矩，稿纸自己滚、聊天流自己滚。 */
  var OMIN = 2;       /* 至少两个答案，才叫选择题 */
  /* 选项数量没有上限（2026-12-04 用户「提问功能最多只能设置 8 个选项，
     正常应该不受数量限制」）。原来这里写死 OMAX=8（「八行撑满一屏就够」），
     面板到顶给话、发送时截断、反问复制时再截断，三处都会把第 9 个以后的选项
     悄悄吃掉。现在全删掉：稿纸自己滚（.ask-rows 40vh），题卡是纸、聊天流自己滚。
     卡号 1..n 与 LETTER 只是「只配图、没写字」那几行的说法，够不到就回落数字
     （letterOf），所以选项再多也不会画错号。 */
  /* 题目配图不再有名额（2026-12-11 用户「不该只能添加 3 张，应该不受限制」）：
     原来这里写死 LIMG=3，题目那条配图按钮到 3 张就拦、超出的明说「没带上」。
     现在连上限与裁剪一起撤掉：条子自己换行、面板自己滚。 */
  var LETTER = 'ABCDEFGH';
  /* 卷头那两个字：跟着 type 走，跟出题面板四枚题型钮同一套叫法 */
  var TYPE_LABEL = { choice: '单选', multi: '多选', seq: '排序', text: '文字题', sat: '评分' };
  /* 评分（2026-12-06，用户「【满意度】修改为【评分】；重新做设计，与言字卡的
     满意度区分开来；评分依旧是十分满分」；2026-12-20 用户「评分需要新增。
     可以由用户自己设置，满分是多少？设计一个区间。然后联系人随机打分，
     就是按这个区间里随机出」）：
     满分不再钉死 10：可设 5~100（出厂 10），TA 在 1~满分 之间均匀随机打分；
     五档阅卷语（欠佳/一般/合格/良好/优秀）按满分等分成五段；老消息没有
     satMax 仍按 10 读。答题就是点一支刻度尺上的一格（满分大于 10 时改
     滑杆＋就这个分）；答案是分数而不是选项。
     ⚠ 存档里的题型键仍是 'sat'（老消息照旧读得出来），只改给人看的字。 */
  var SAT_DEF = 10, SAT_MIN = 5, SAT_MAX = 100;
  var SAT_LABELS = ['欠佳', '一般', '合格', '良好', '优秀'];
  function satMaxClamp(v) {
    v = Math.round(Number(v));
    if (!isFinite(v) || !v) return SAT_DEF;
    return Math.max(SAT_MIN, Math.min(SAT_MAX, v));
  }
  function satMaxOf(o) { return satMaxClamp(o && o.satMax); }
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
  function satTier(score, max) {
    var n = Math.round(Number(score) || 0);
    var ts = satTiers(max);
    for (var i = 0; i < ts.length; i++) {
      if (n >= ts[i][0] && n <= ts[i][1]) return ts[i][2];
    }
    return '';
  }
  function satScoreOf(a) {
    var max = satMaxOf(a);
    return Number.isInteger(a && a.pickIdx) ? Math.max(1, Math.min(max, a.pickIdx + 1)) : 0;
  }
  function satLine(a) {
    var n = satScoreOf(a);
    var max = satMaxOf(a);
    return n ? n + '/' + max + ' · ' + satTier(n, max) : '';
  }
  /* 文字题回复字卡张数区间（2026-12-24 用户「提问的文字题要可以自定义回复字卡数量的区间」）：
     出厂 1~2 张（与旧口径一致）；可设 1~99，TA 在「最少~最多」里随机抽几张答你。
     区间跟着题走（ask.textMin/textMax、问卷题、题库、反问、复用都带着），
     抽时再按当时池子大小收窄——池子不够就抽到有多少算多少。 */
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
  function textRangeOf(o) {
    var lo = textMinClamp(o && o.textMin);
    var hi = textMaxClamp(o && o.textMax);
    if (hi < lo) hi = lo;
    return { min: lo, max: hi };
  }
  function textRangeText(o) {
    var lo = o && o.min !== undefined ? textMinClamp(o.min) : textMinClamp(o && o.textMin);
    var hi = o && o.max !== undefined ? textMaxClamp(o.max) : textMaxClamp(o && o.textMax);
    if (hi < lo) hi = lo;
    return lo === hi ? String(lo) : lo + '~' + hi;
  }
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
      randUnit: 's',
      satMax: SAT_DEF,
      textMin: TEXT_MIN_DEF,
      textMax: TEXT_MAX_DEF,
      /* 出题前那两个快捷限制（2027-01-02 用户：「提问功能无法在出题前勾选禁止联系人
         触发更换题型」「这个也需要有在提问前勾选禁止联系人触发拒绝回答」）：
         记本机偏好，下一张题卡按这一档带上；每张题卡自己也会记一份（ask.noChg/noRefuse）。 */
      noChg: false,
      noRefuse: false
    };
    try {
      var raw = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        if (typeof raw.keep === 'boolean') p.keep = raw.keep;
        if (typeof raw.noChg === 'boolean') p.noChg = raw.noChg;
        if (typeof raw.noRefuse === 'boolean') p.noRefuse = raw.noRefuse;
        if (raw.delayMode === 'custom' || raw.delayMode === 'random') p.delayMode = raw.delayMode;
        if (raw.delayUnit === 'm' || raw.delayUnit === 's') p.delayUnit = raw.delayUnit;
        if (raw.randUnit === 'm' || raw.randUnit === 's') p.randUnit = raw.randUnit;
        if (isFinite(+raw.delayNum)) p.delayNum = +raw.delayNum;
        if (isFinite(+raw.randMin)) p.randMin = +raw.randMin;
        if (isFinite(+raw.randMax)) p.randMax = +raw.randMax;
        if (isFinite(+raw.satMax)) p.satMax = +raw.satMax;
        if (isFinite(+raw.textMin)) p.textMin = +raw.textMin;
        if (isFinite(+raw.textMax)) p.textMax = +raw.textMax;
      }
    } catch (e) { /* 这格被禁掉／写坏：静默落回出厂档，不拦面板 */ }
    /* 脏值一律夹回可用的数：一格坏值不许把作答时间拖成 0 或 NaN 分钟 */
    p.delayNum = clampNum(p.delayNum, p.delayUnit);
    p.randMin = clampNum(p.randMin, p.randUnit);
    p.randMax = Math.max(p.randMin, clampNum(p.randMax, p.randUnit));
    p.satMax = satMaxClamp(p.satMax);
    p.textMin = textMinClamp(p.textMin);
    p.textMax = Math.max(p.textMin, textMaxClamp(p.textMax));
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
  /* 出题前这两个快捷勾选的读写口（提问设置页与量具共用；不直接碰 pref）。 */
  XZ.askQuickPref = function () {
    return { noChg: !!pref.noChg, noRefuse: !!pref.noRefuse };
  };
  XZ.askQuickSet = function (patch) {
    var o = patch || {};
    if (o.noChg !== undefined) pref.noChg = !!o.noChg;
    if (o.noRefuse !== undefined) pref.noRefuse = !!o.noRefuse;
    savePref();
    /* 提问设置页改「新题默认」时，底下的出题面板若还摊着，这两枚勾选要当场跟上；
       不然回到面板看着是旧值，发送又按旧勾选落旗子（2027-01-02 自查补）。 */
    var p = document.querySelector('#askPanel');
    if (p) {
      var a = p.querySelector('#askNoChg');
      if (a) a.checked = !!pref.noChg;
      var b = p.querySelector('#askNoRefuse');
      if (b) b.checked = !!pref.noRefuse;
    }
    return { noChg: !!pref.noChg, noRefuse: !!pref.noRefuse };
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
  /* 批量问卷（2026-12-04 第六轮）：问卷题也要进统一题池。这里只认消息上的 survey 壳，
     题目本体仍住在那条消息里——不复制成另一条 kind:'ask'，免得答案/进度两处生死。 */
  function surveyOf(m) { return (m && m.kind === 'survey' && m.survey) ? m.survey : null; }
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
    /* 反问卡（2026-12-04）：这张是 TA 问我的，答的人是「你」。
       口径与 TA 答我的那张对称：单选「你选了…」、多选「你勾了…」。 */
    if (a.by === 'ta') {
      if (a.status !== 'answered') return '等你回答';
      if (a.myRefused) return '你拒绝了回答';
      if ((a.type || '') === 'text') {
        var tx = String(a.myText || '').trim();
        return tx ? '你写了「' + tx + '」' : '还没答';
      }
      if ((a.type || '') === 'sat') {
        var sv = satLine(a);
        return sv ? '你打了 ' + sv : '还没答';
      }
      if (a.type === 'multi') {
        var mi = (a.picksIdx || []).slice().sort(function (x, y) { return x - y; });
        return mi.length ? '你勾了' + mi.map(function (i) { return pickLabel(m, i); }).join('')
          : '还没答';
      }
      if (a.type === 'seq') {
        var od = a.order || [];
        return od.length ? '你排的序：' + od.map(function (i) { return pickLabel(m, i); }).join(' → ')
          : '还没答';
      }
      var xi = Number.isInteger(a.pickIdx) ? a.pickIdx : -1;
      return xi >= 0 ? '你选了' + pickLabel(m, xi) : '还没答';
    }
    if (a.status !== 'answered') return '等你回答';
    if (a.refused) return tw('TA 拒绝了回答');
    if (a.noAns) return tw('TA 没答上来');
    if (a.type === 'text') {
      var parts = a.parts || [];
      return parts.length ? tw('TA 用 ' + parts.length + ' 张字卡答了你') : tw('TA 没答上来');
    }
    if (a.type === 'sat') {
      var sv2 = satLine(a);
      return sv2 ? tw('TA 打了 ') + sv2 : tw('TA 没答上来');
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
  function byTa(m) { var a = askOf(m); return !!(a && a.by === 'ta'); }
  function summary(m) { return (byTa(m) ? '反问 · ' : '提问 · ') + String((m && m.text) || ''); }

  /* ---------------- 反问（2026-12-04） ----------------
     用户口径：「提问可能设计有概率被反问同样的问题，提问的历史记录里用户对联系人的
     提问里随机抽取，或者用户可以自己在历史记录里勾选适合可以被联系人反问的问题」。
     口径：
       · 池子＝这一位聊天里**我发出的、答过的**单选/多选/文字题（排序题不做，卡面塞不下名次；
         题面空着的不进）。**默认全部可用**——历史页每题右边那枚「可反问」取消勾选
         ＝禁用这一道（落在 `ask.backOn=false`）；不勾默认就能被随机选到。
       · 时机：TA 答完你的题那一刻掷一次（答完答卡那一下最像真人顺口问回来）；
         已经有 TA 的题卡在等你答时不再叠加第二张。
       · 概率：settings.askBackPct（按人可调，出厂 15，0＝从不）；总开关是权限
         perm.askBack。频率与开关在提问记录页与回复设置「主动」组里都能改。
       · 反问卡就是同一副题卡（kind:'ask'＋ask.by:'ta'），选项可点；我答完 TA
         隔一两秒补一句（字卡库抽，抽不到落一句白话）。 */
  var BACK_PCT = 8;
  var REACT_LO = 900, REACT_HI = 2500;
  var BACK_REACTS = ['嗯，我记住了。', '原来是这样。', '好，我知道了。', '听你这么说，我挺高兴的。'];
  var reactTimers = {};
  /* 文字题反问的草稿（还没点「答」的那一句）。只活在内存里：
     刷新 / 关页就没了——它是一句正在写的话，不是存档。 */
  var textDrafts = {};

  function backPct(cid) {
    var s = XZ.settingsOf ? XZ.settingsOf(cid) : ((XZ.data && XZ.data.settings) || {});
    var v = Number(s && s.askBackPct);
    if (!isFinite(v)) v = BACK_PCT;
    return Math.max(0, Math.min(100, Math.round(v)));
  }
  function backOn(cid) { return XZ.permOn ? XZ.permOn('askBack', cid) : true; }
  /* TA 出问卷 / 换题型（2026-12-04 第六轮）：
       · askSurveyPct：答完你的题、或 TA 主动开口那一拍，按这个概率组一份问卷问你。
         0＝从不出问卷；总开关仍走 perm.askBack（反问与问卷共用一把闸）。
       · askTypes：{on,text,sat,single}——每题被问回来时，可概率改成文字题或评分题；
         多选题在文字未命中时，可概率收成单选。只作用于 TA 问我，我发出去的题不换。
     两格都按人落 settings.byCid[cid]，出厂值在这里兜底。 */
  var ASK_SURVEY_PCT = 5;
  /* 2026-12-30 用户：「提问功能联系人改题型的概率太高了」——两套换题型出厂概率都调低。 */
  var ASK_TYPE_TEXT = 5, ASK_TYPE_SAT = 1, ASK_TYPE_SINGLE = 5;
  /* 答题时换题型（2026-12-24；2026-12-27 加评分；2026-12-30 调低）：你发单选题 / 多选题给 TA，TA 作答前按概率换一种题型答。
       text＝改成文字题（单选/多选都可能）；sat＝改成评分题（小概率）；multi＝单选题改多选答；
       single＝多选题收成单选答。只作用于你问 TA 的题（单题卡与问卷都算），落 settings.byCid[cid].askAnsTypes。 */
  var ASK_ANS_TYPE_TEXT = 5, ASK_ANS_TYPE_SAT = 1, ASK_ANS_TYPE_MULTI = 5, ASK_ANS_TYPE_SINGLE = 5;
  /* 发出提问时当场反问（2026-12-04 第八轮）：你按下「发出这道题」那一刻，
     按这个概率让 TA 立刻问回来；命中后一半是「把你刚问的这道问回来」，
     另一半从历史/题型库的题池里随机抽。答完之后的自动反问（askBackPct）另算。 */
  var ASK_ECHO_PCT = 8;
  var ECHO_SAME_PCT = 50;
  /* 正常聊天里 TA 回完一句也掷一次：闲聊频率高，出厂比「答完题」「发出时」低一档。 */
  var ASK_CHAT_PCT = 4;
  function chatBackPct(cid) {
    var s = XZ.settingsOf ? XZ.settingsOf(cid) : ((XZ.data && XZ.data.settings) || {});
    var v = Number(s && s.askChatPct);
    if (!isFinite(v)) v = ASK_CHAT_PCT;
    return Math.max(0, Math.min(100, Math.round(v)));
  }
  function echoPct(cid) {
    var s = XZ.settingsOf ? XZ.settingsOf(cid) : ((XZ.data && XZ.data.settings) || {});
    var v = Number(s && s.askEchoPct);
    if (!isFinite(v)) v = ASK_ECHO_PCT;
    return Math.max(0, Math.min(100, Math.round(v)));
  }
  function surveyPct(cid) {
    var s = XZ.settingsOf ? XZ.settingsOf(cid) : ((XZ.data && XZ.data.settings) || {});
    var v = Number(s && s.askSurveyPct);
    if (!isFinite(v)) v = ASK_SURVEY_PCT;
    return Math.max(0, Math.min(100, Math.round(v)));
  }
  function typesCfg(cid) {
    var s = XZ.settingsOf ? XZ.settingsOf(cid) : ((XZ.data && XZ.data.settings) || {});
    var o = (s && s.askTypes && typeof s.askTypes === 'object' && !Array.isArray(s.askTypes))
      ? s.askTypes : {};
    function n(v, def) {
      var x = Number(v);
      if (!isFinite(x)) x = def;
      return Math.max(0, Math.min(100, Math.round(x)));
    }
    /* 老档没有 sat 字段：如果用户早先把文字 / 多选收单选的概率都设成 0
       （靠概率 0 停掉换题型），别凭空给他开出 5% 评分；其余情况按新出厂 5% 兜底。 */
    var legacySatOff = o.sat === undefined && Number(o.text) === 0 && Number(o.single) === 0;
    return {
      on: o.on !== false,
      text: n(o.text, ASK_TYPE_TEXT),
      sat: n(o.sat, legacySatOff ? 0 : ASK_TYPE_SAT),
      single: n(o.single, ASK_TYPE_SINGLE)
    };
  }
  /* 「TA 出的问卷」题目从哪来：历史（我答过的题）/ 题型库。默认两边都开；
     单题反问不受它管（那边永远两边一起抽）。 */
  function surveyFrom(cid) {
    var s = XZ.settingsOf ? XZ.settingsOf(cid) : ((XZ.data && XZ.data.settings) || {});
    var o = (s && s.askSurveyFrom && typeof s.askSurveyFrom === 'object' && !Array.isArray(s.askSurveyFrom))
      ? s.askSurveyFrom : {};
    return { history: o.history !== false, bank: o.bank !== false };
  }
  /* 换题型：每题最多换一次；文字题优先，未命中时再按小概率改成评分题，
     最后多选才可能收成单选。
     budget 只在「组一份问卷」时传（{text:1}）——一份卷最多一道改成文字题，
     不然四题全是输入框。单题反问不传 budget，不限。 */
  function typeRoll(cid, type, budget) {
    var c = typesCfg(cid);
    /* 原题是文字题或评分题不再二次互换：文字题没有选项、评分题丢了刻度都不好回退。 */
    if (!c.on || type === 'text' || type === 'sat') return type;
    var canText = !budget || budget.text > 0;
    if (canText && c.text > 0 && Math.random() * 100 < c.text) return 'text';
    if (c.sat > 0 && Math.random() * 100 < c.sat) return 'sat';
    if (type === 'multi' && c.single > 0 && Math.random() * 100 < c.single) return 'choice';
    return type;
  }
  /* 答题时换题型（2026-12-24）：配置按人落 settings.byCid[cid].askAnsTypes，
     老档缺格用出厂值兜底（与 askTypes 同一套夹值口径）。 */
  function ansTypesCfg(cid) {
    var s = XZ.settingsOf ? XZ.settingsOf(cid) : ((XZ.data && XZ.data.settings) || {});
    var o = (s && s.askAnsTypes && typeof s.askAnsTypes === 'object' && !Array.isArray(s.askAnsTypes))
      ? s.askAnsTypes : {};
    function n(v, def) {
      var x = Number(v);
      if (!isFinite(x)) x = def;
      return Math.max(0, Math.min(100, Math.round(x)));
    }
    /* 老档没有 sat 字段：三格概率全为 0 说明用户本来就不要换题型，评分也按 0 兜底；
       其余按新出厂 5% 走。 */
    var legacySatOff = o.sat === undefined &&
      Number(o.text) === 0 && Number(o.multi) === 0 && Number(o.single) === 0;
    return {
      on: o.on !== false,
      text: n(o.text, ASK_ANS_TYPE_TEXT),
      sat: n(o.sat, legacySatOff ? 0 : ASK_ANS_TYPE_SAT),
      multi: n(o.multi, ASK_ANS_TYPE_MULTI),
      single: n(o.single, ASK_ANS_TYPE_SINGLE)
    };
  }
  /* 抽一次答题题型：只认单选题 / 多选题（排序、文字、评分不参与）；
     文字题优先，未命中时按小概率改成评分题，再轮到单选题改多选、多选题收成单选。 */
  function ansTypeRoll(cid, type) {
    if (type !== 'choice' && type !== 'multi') return type;
    var c = ansTypesCfg(cid);
    if (!c.on) return type;
    if (c.text > 0 && Math.random() * 100 < c.text) return 'text';
    if (c.sat > 0 && Math.random() * 100 < c.sat) return 'sat';
    if (type === 'choice' && c.multi > 0 && Math.random() * 100 < c.multi) return 'multi';
    if (type === 'multi' && c.single > 0 && Math.random() * 100 < c.single) return 'choice';
    return type;
  }
  /* 改成多选时由 TA 自己随机定「勾几个」的区间（2026-12-24）：
     原来写死 2~3 个，选项再多也勾不出 4 个以上。现在 TA 先随机定一个区间
     [最少, 最多]（至少 2 个、最多不超过选项数，且左端不超过 n-1 免得总把全部勾满），
     再在区间里随机取一个数勾选项；区间落 pickMin/pickMax，卡面与历史都写出来。 */
  function multiRangeRoll(total) {
    var n = Math.max(2, Math.floor(Number(total) || 0));
    var lo = n <= 2 ? 2 : 2 + Math.floor(Math.random() * (n - 2));
    var hi = lo + Math.floor(Math.random() * (n - lo + 1));
    return { min: lo, max: hi };
  }
  function multiRangeText(o) {
    if (!o) return '';
    var hi = Math.round(Number(o.pickMax || o.max) || 0);
    if (!hi) return '';
    var lo = Math.round(Number(o.pickMin) || 2);
    lo = Math.max(2, Math.min(lo, hi));
    return lo === hi ? String(hi) : lo + '~' + hi;
  }
  /* TA 拒答（2027-01-02）：你发出的题到点该 TA 答的时候，先按 settings.byCid[cid].askRefusePct
     掷一次；命中就拒答这张卡（卡面写「TA 拒绝了回答」）。出厂 2%（非常小概率），0＝从不；
     题卡上勾了「禁止 TA 拒绝回答」（ask.noRefuse）的那一题不掷。 */
  var ASK_REFUSE_PCT = 2;
  function refusePct(cid) {
    var s = XZ.settingsOf ? XZ.settingsOf(cid) : ((XZ.data && XZ.data.settings) || {});
    var v = Number(s && s.askRefusePct);
    if (!isFinite(v)) v = ASK_REFUSE_PCT;
    return Math.max(0, Math.min(100, Math.round(v)));
  }
  /* 把抽到的题型落到单题卡上（题面、选项、配图都留着；只在卡上记 fromType/changed）。
     换成文字 / 单选时把多选题原来的最多可选数记在 fromMax，重新提问时能原样恢复。
     2027-01-02：题卡上勾了「禁止 TA 换题型」（ask.noChg）的那一题不换。 */
  function ansTypeApply(a, cid) {
    if (!a || (a.type !== 'choice' && a.type !== 'multi')) return a;
    if (a.noChg) return a;
    var fromType = a.type;
    var fromMax = fromType === 'multi' ? (a.pickMax || 3) : null;
    var to = ansTypeRoll(cid, fromType);
    if (to === fromType) return a;
    a.fromType = fromType;
    a.changed = to === 'text' ? 'text' : (to === 'multi' ? 'multi' : (to === 'sat' ? 'sat' : 'single'));
    a.type = to;
    if (to === 'sat') a.satMax = satMaxClamp(a.satMax);
    if (to === 'multi') {
      var rg = multiRangeRoll(optCount(a));
      a.pickMin = rg.min;
      a.pickMax = rg.max;
    } else {
      a.pickMin = null;
      a.pickMax = null;
    }
    if (fromType === 'multi' && to !== 'multi') a.fromMax = fromMax;
    return a;
  }
  /* 原题类型 / 原题最多可选数（2026-12-24 用户：「被改成文字题时，原输入的答案不要消失，
     因为用户可能会重新提问」）：答题换题型后，重新提问 / 收进题库 / 反问池都按原题来；
     选项一直留在 opts 里没删，这里把类型与上限也还原。 */
  function origTypeOf(o) {
    var t = (o && o.changed && o.fromType) ? o.fromType : (o && o.type);
    return t === 'multi' || t === 'text' || t === 'seq' || t === 'sat' ? t : 'choice';
  }
  function origMaxOf(o) {
    if (!o) return null;
    if (o.changed && o.fromType === 'multi') return o.fromMax || o.pickMax || o.max || null;
    if (o.changed) return null;
    return o.pickMax || o.max || null;
  }
  /* 最短间隔（第四轮）：默认关；开了以后两次**自动**反问之间至少隔 N 分钟。
     「试一个」是用户亲手点的，不受它管。 */
  function backGapCfg(cid) {
    var s = XZ.settingsOf ? XZ.settingsOf(cid) : ((XZ.data && XZ.data.settings) || {});
    var on = !!(s && s.askBackGapOn === true);
    var min = Math.round(Number(s && s.askBackGap));
    if (!isFinite(min) || min < 1) min = 30;
    min = Math.max(1, Math.min(1440, min));
    return { on: on, min: min };
  }
  function backLastAt(cid) {
    var last = 0;
    ((XZ.chat(cid) || {}).msgs || []).forEach(function (m) {
      if (!m) return;
      var byTa = (m.kind === 'ask' && m.ask && m.ask.by === 'ta') ||
                 (m.kind === 'survey' && m.survey && m.survey.by === 'ta');
      if (byTa && (m.t || 0) > last) last = m.t || 0;
    });
    return last;
  }
  function backGapOk(cid) {
    var g = backGapCfg(cid);
    if (!g.on) return true;
    var last = backLastAt(cid);
    return !last || Date.now() - last >= g.min * 60000;
  }
  /* ---------- 反问时的称呼（2026-12-04 第三轮） ----------
     用户口径：「联系人不一定叫那刻夏，需要可以由用户自己调整设置，然后系统自动识别；
     或者完全取消自动识别，只留用户自己设。两种模式。」
     两种模式，按这一位联系人各记一份（`settings.byCid[cid].askBackNames`）：
       · **自动识别**（默认）：联系人当前的名字 → 你；我的昵称 → 我；
         用户加的外号 / 简称（下面两个列表）一起认。自动那两条是**现读**的，
         改了联系人的名字立刻跟着变，不用再设一遍。
       · **手动设置**：完全不做自动识别，只用两个列表里的词。
         切到手动时会把当前自动认到的名字**铺进列表**，所以能删、能改；
         列表空着＝一个字都不换。
     ⚠ 「你 / 我」本身永远不动：说话的人换了，同一个「你」自然指向另一个人。
       这里只换名字 / 外号；「他 / 她 / TA」仍走每题那枚开关。
     ⚠ 自动那两条只认 ≥2 字的（单字撞词太狠，例如联系人叫「小」会把「小猫咪」换坏）；
       用户自己加的单字外号照用，但界面会提醒一句。 */
  var NAME_MAX = 12, NAME_LEN = 16;
  function normNames(v) {
    var out = [], seen = {};
    (Array.isArray(v) ? v : []).forEach(function (x) {
      var s = String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, NAME_LEN);
      if (!s || seen[s]) return;
      seen[s] = 1;
      out.push(s);
    });
    return out.slice(0, NAME_MAX);
  }
  /* 自动认的那两个名字（现读；不合格回空串）。 */
  function autoNameTa(cid) {
    var n = (XZ.contactName && XZ.contactName(cid)) || '';
    n = String(n).trim();
    if (n.length < 2 || n === '你' || n === '我') return '';
    return n;
  }
  function autoNameMe(cid) {
    var n = (XZ.meName && XZ.meName(cid)) || '';
    n = String(n).trim();
    if (n.length < 2 || n === '我' || n === '你') return '';
    if (n === autoNameTa(cid)) return '';
    return n;
  }
  function namesCfg(cid) {
    var s = XZ.settingsOf ? XZ.settingsOf(cid) : ((XZ.data && XZ.data.settings) || {});
    var o = (s && s.askBackNames && typeof s.askBackNames === 'object' && !Array.isArray(s.askBackNames))
      ? s.askBackNames : {};
    return {
      mode: o.mode === 'manual' ? 'manual' : 'auto',
      ta: normNames(o.ta),
      me: normNames(o.me)
    };
  }
  /* 当前真正生效的两组词：自动模式＝现读的名字＋用户加的外号；手动＝列表原样。 */
  function namesOf(cid) {
    var c = namesCfg(cid);
    var at = autoNameTa(cid), am = autoNameMe(cid);
    var ta = (c.mode === 'manual' ? c.ta.slice() : [at].concat(c.ta));
    var me = (c.mode === 'manual' ? c.me.slice() : [am].concat(c.me));
    ta = normNames(ta.filter(Boolean));
    me = normNames(me.filter(function (n) { return ta.indexOf(n) < 0; }));
    return { mode: c.mode, ta: ta, me: me, autoTa: at, autoMe: am, extraTa: c.ta, extraMe: c.me };
  }
  function namesSave(cid, next) {
    next = {
      mode: next.mode === 'manual' ? 'manual' : 'auto',
      ta: normNames(next.ta),
      me: normNames(next.me)
    };
    if (XZ.settingSet) XZ.settingSet(cid, 'askBackNames', next);
    XZ.touch();
    return next;
  }
  /* 切模式：自动 → 手动时把现读的名字铺进列表（能删能改）；手动 → 自动保留列表现作外号。 */
  function namesMode(cid, mode) {
    var c = namesCfg(cid);
    var now = namesOf(cid);
    var ta = c.ta.slice(), me = c.me.slice();
    if (mode === 'manual') {
      if (now.autoTa && ta.indexOf(now.autoTa) < 0) ta.unshift(now.autoTa);
      if (now.autoMe && me.indexOf(now.autoMe) < 0) me.unshift(now.autoMe);
    }
    return namesSave(cid, { mode: mode === 'manual' ? 'manual' : 'auto', ta: ta, me: me });
  }
  function nameAdd(cid, side, name) {
    var c = namesCfg(cid);
    var v = String(name == null ? '' : name).replace(/\s+/g, ' ').trim().slice(0, NAME_LEN);
    if (!v) return { ok: false, why: 'empty' };
    var now = namesOf(cid);
    if (now.ta.indexOf(v) >= 0 || now.me.indexOf(v) >= 0) return { ok: false, why: 'dup' };
    var list = side === 'me' ? c.me : c.ta;
    if (list.length >= NAME_MAX) return { ok: false, why: 'full' };
    list.push(v);
    namesSave(cid, { mode: c.mode, ta: c.ta, me: c.me });
    return { ok: true, why: '', one: v.length < 2 };
  }
  function nameDel(cid, side, name) {
    var c = namesCfg(cid);
    var list = side === 'me' ? c.me : c.ta;
    var i = list.indexOf(name);
    if (i < 0) return false;
    list.splice(i, 1);
    namesSave(cid, { mode: c.mode, ta: c.ta, me: c.me });
    return true;
  }
  /* 把「现在的名字」加进列表（自动模式本来就认，这一步主要是手动模式补回来）。 */
  function namesReseed(cid) {
    var c = namesCfg(cid);
    var ta = c.ta.slice(), me = c.me.slice();
    var at = autoNameTa(cid), am = autoNameMe(cid);
    if (at && ta.indexOf(at) < 0) ta.unshift(at);
    if (am && me.indexOf(am) < 0) me.unshift(am);
    return namesSave(cid, { mode: c.mode, ta: ta, me: me });
  }
  /* 真换：把所有词按长度从长到短落下去（长名先落，短名不会把刚换出来的字吃回去）。 */
  function backSay(cid, text, he) {
    var s = String(text == null ? '' : text);
    if (!s) return s;
    var nm = namesOf(cid);
    var pairs = [];
    nm.ta.forEach(function (n) { pairs.push({ n: n, to: '你' }); });
    nm.me.forEach(function (n) { pairs.push({ n: n, to: '我' }); });
    pairs.sort(function (a, b) { return b.n.length - a.n.length; });
    pairs.forEach(function (p) {
      if (!p.n || p.n === p.to) return;
      s = s.split(p.n).join(p.to);
    });
    /* 「他 / 她 / TA」→ 你（每题开关，默认关）。先护住「其他」，
       免得把「其他」拆成「其你」；「他们」这类仍会跟着换（开关是用户自己勾的）。 */
    if (he) {
      s = s.split('其他').join('\u0000');
      s = s.replace(/他|她|TA/g, '你');
      s = s.split('\u0000').join('其他');
    }
    return s;
  }
  /* 这一道反问时会怎么说：手改过的用原文；没手改的现算（不落盘）。 */
  function backSayOf(cid, m) {
    var a = askOf(m);
    if (!a) return String((m && m.text) || '');
    if (a.backText) return a.backText;
    return backSay(cid, m.text, !!a.backHe);
  }
  /* 这一道被 TA 问过几次（从已有的反问卡倒推，不另存计数）：
     「可重复使用」是这一轮的口径，把次数摆出来，用户才知道哪道在反复出现。
     2026-12-04 第六轮：统计口扩到「单题反问 + 问卷反问」两族；
     键仍是卡上那个 src（单题＝消息 id；问卷题＝mid#qi；题库＝bank:itemId）。 */
  function backUsed(cid) {
    var map = {};
    function inc(key, t) {
      if (!key) return;
      var u = map[key] || (map[key] = { n: 0, last: 0 });
      u.n++;
      if ((t || 0) > u.last) u.last = t || 0;
    }
    ((XZ.chat(cid) || {}).msgs || []).forEach(function (m) {
      if (!m) return;
      if (m.kind === 'ask' && m.ask && m.ask.by === 'ta') { inc(m.ask.src, m.t); return; }
      if (m.kind === 'survey' && m.survey && m.survey.by === 'ta') {
        (m.survey.qs || []).forEach(function (q) { if (q) inc(q.src, m.t); });
      }
    });
    return map;
  }
  function backUsedTotal(cid) {
    var n = 0;
    ((XZ.chat(cid) || {}).msgs || []).forEach(function (m) {
      if (!m) return;
      if (m.kind === 'ask' && m.ask && m.ask.by === 'ta') n++;
      else if (m.kind === 'survey' && m.survey && m.survey.by === 'ta') n += (m.survey.qs || []).length;
    });
    return n;
  }
  /* ---------------- 统一题池（2026-12-04 第六轮） ----------------
     三处来源编成同一种条目，后面「单题反问」「组一份问卷」「历史页逐题勾选」
     都只认这一种形状：
       · kind:'ask'     ＝ 我发的、TA 答过的单题（消息本体）
       · kind:'surveyQ' ＝ 我发的问卷里、已经答过的那一题（消息本体里的一格）
       · kind:'bank'    ＝ 共享题型库里、这一位有权限问的一题（settings.askBank）
     ⚠ 问卷题不复制成另一条消息：答案/进度/删除都跟着原问卷走，避免两处生死。
     on=false 仍留在 allPoolItems 里（历史页要显示「未勾」），只是不进可抽的 pool。 */
  function poolText(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  }
  function bankItemById(cid, id) {
    if (!id) return null;
    var hit = null;
    askBankOf(cid).items.forEach(function (it) { if (!hit && it.id === id) hit = it; });
    return hit;
  }
  /* 这一条历史题已经收进题库（且题库里那份还在）：反问只走题库版本，
     历史这一条不再进池、也不再摆「可反问」勾。题库那份删了，历史自动恢复可勾。 */
  function bankedAsk(cid, m) {
    return !!(m && m.ask && m.ask.bankId && bankItemById(cid, m.ask.bankId));
  }
  function bankedQ(cid, q) {
    return !!(q && q.bankId && bankItemById(cid, q.bankId));
  }
  function itemOfAsk(m, cid) {
    var a = askOf(m);
    if (!a || m.from === 'ta' || a.by === 'ta') return null;
    if (bankedAsk(cid || XZ.contactId(), m)) return null;
    /* 答题换题型后仍按原题类型与上限进反问池（选项没删；2026-12-24）。 */
    var t = origTypeOf(a);
    if (a.status !== 'answered') return null;
    /* 拒答不是答案（2027-01-02）：TA 拒答过的题不进反问池，也不当「答过的题」。 */
    if (a.refused) return null;
    if (t !== 'text' && t !== 'sat' && optCount(a) < 2) return null;
    if (!poolText(m.text)) return null;
    return {
      key: 'ask:' + m.id, id: m.id, srcKey: m.id, kind: 'ask',
      mid: m.id, qi: -1, type: t, text: poolText(m.text),
      opts: (a.opts || []).slice(), max: origMaxOf(a),
      satMax: t === 'sat' ? satMaxOf(a) : null,
      textMin: t === 'text' ? textRangeOf(a).min : null,
      textMax: t === 'text' ? textRangeOf(a).max : null,
      optImgs: (a.optImgs || []).slice(), imgs: (a.imgs || []).slice(),
      backText: a.backText || '', backHe: !!a.backHe,
      on: a.backOn !== false && !a.noBack, from: 'ask', at: m.t || 0
    };
  }
  /* 不管答没答，把我刚发出去的那道编成条目——「发出时反问同一题」要用它。
     其余字段与 itemOfAsk 一致，on 恒 true（这一道本来就在我手里）。 */
  function itemOfAskLoose(m) {
    var a = askOf(m);
    if (!a || m.from === 'ta' || a.by === 'ta') return null;
    var t = a.type || 'choice';
    if (t !== 'choice' && t !== 'multi' && t !== 'text' && t !== 'seq' && t !== 'sat') return null;
    if (t !== 'text' && t !== 'sat' && optCount(a) < 2) return null;
    if (!poolText(m.text)) return null;
    return {
      key: 'ask:' + m.id, id: m.id, srcKey: m.id, kind: 'ask',
      mid: m.id, qi: -1, type: t, text: poolText(m.text),
      opts: (a.opts || []).slice(), max: a.pickMax || null,
      satMax: t === 'sat' ? satMaxOf(a) : null,
      textMin: t === 'text' ? textRangeOf(a).min : null,
      textMax: t === 'text' ? textRangeOf(a).max : null,
      optImgs: (a.optImgs || []).slice(), imgs: (a.imgs || []).slice(),
      backText: a.backText || '', backHe: !!a.backHe,
      on: true, from: 'ask', at: m.t || 0
    };
  }
  function itemOfSurveyQ(m, qi, cid) {
    var s = surveyOf(m);
    if (!s || s.by === 'ta') return null;
    var q = (s.qs || [])[qi];
    if (!q) return null;
    if (bankedQ(cid || XZ.contactId(), q)) return null;
    if (!(s.answers || [])[qi]) return null;   /* 这一题 TA 还没答到 */
    var t = origTypeOf(q);
    var opts = (q.opts || []).filter(function (o) { return poolText(o); });
    if (t !== 'text' && t !== 'sat' && opts.length < 2) return null;
    if (!poolText(q.text)) return null;
    return {
      key: 'svy:' + m.id + '#' + qi, id: m.id + '#' + qi,
      srcKey: m.id + '#' + qi, kind: 'surveyQ',
      mid: m.id, qi: qi, type: t, text: poolText(q.text),
      opts: opts, max: origMaxOf(q),
      satMax: t === 'sat' ? satMaxClamp(q.satMax) : null,
      textMin: t === 'text' ? textRangeOf(q).min : null,
      textMax: t === 'text' ? textRangeOf(q).max : null,
      optImgs: [], imgs: [],
      backText: q.backText || '', backHe: !!q.backHe,
      on: q.backOn !== false, from: 'svy', at: m.t || 0
    };
  }
  /* 共享库的条目只有 `perms[cid]` 为真的联系人才能拿它反问：
     没权限的条目不进这一位的题池（历史页/题库页仍能看到，只是不参与抽取）。 */
  function itemOfBank(it, cid) {
    if (!it) return null;
    cid = cid || XZ.contactId();
    if (!bankAllowed(it, cid)) return null;
    return {
      key: 'bank:' + it.id, id: 'bank:' + it.id, srcKey: 'bank:' + it.id,
      kind: 'bank', mid: '', qi: -1, type: it.type, text: it.text,
      opts: (it.opts || []).slice(), max: it.max || null,
      satMax: it.type === 'sat' ? satMaxClamp(it.satMax) : null,
      textMin: it.type === 'text' ? textRangeOf(it).min : null,
      textMax: it.type === 'text' ? textRangeOf(it).max : null,
      optImgs: [], imgs: [],
      backText: it.backText || '', backHe: !!it.backHe, tag: it.tag || '',
      on: it.on !== false, from: 'bank', at: it.at || 0
    };
  }
  function allPoolItems(cid) {
    cid = cid || XZ.contactId();
    var out = [];
    ((XZ.chat(cid) || {}).msgs || []).forEach(function (m) {
      if (!m) return;
      if (m.kind === 'ask') {
        var one = itemOfAsk(m, cid);
        if (one) out.push(one);
        return;
      }
      if (m.kind === 'survey') {
        var s = surveyOf(m);
        if (!s || s.by === 'ta') return;
        (s.qs || []).forEach(function (q, i) {
          var it = itemOfSurveyQ(m, i, cid);
          if (it) out.push(it);
        });
      }
    });
    askBankOf(cid).items.forEach(function (it) {
      var one = itemOfBank(it, cid);
      if (one) out.push(one);
    });
    return out;
  }
  function poolItems(cid) {
    return allPoolItems(cid).filter(function (it) { return it.on; });
  }
  /* 兼容旧名：外部（历史页、量具）拿到的仍是「条目」，但 ask 条目保留 .id＝消息 id。 */
  function backPool(cid) { return poolItems(cid); }
  /* TA 的卡还在等你答（单题或问卷，一次只摆一张；也防着一口气掷出好几张）。
     2026-12-04 补：返回「哪一张」而不是只返回 true——「试一个」被挡时要能说清
     是单题还是问卷、几题，并给一枚「去聊天里答」。 */
  function taPendingInfo(cid) {
    var ms = ((XZ.chat(cid) || {}).msgs) || [];
    var now = Date.now(), STALE = 24 * 3600 * 1000;
    for (var i = ms.length - 1; i >= 0; i--) {
      var m = ms[i];
      if (!m) continue;
      /* 超过 24 小时还没答的卡算放弃：它可能早被新消息埋到 120 条窗口之外，
         用户翻不到也答不了；一直当「待答」会把之后的自动反问永久堵死。 */
      if (m.t && now - Number(m.t) > STALE) continue;
      if (m.kind === 'ask' && m.ask && m.ask.by === 'ta' && m.ask.status === 'waiting') {
        return { mid: m.id, kind: 'ask', n: 1, text: String(m.text || '') };
      }
      if (m.kind === 'survey' && m.survey && m.survey.by === 'ta' && m.survey.status === 'waiting') {
        return { mid: m.id, kind: 'survey', n: (m.survey.qs || []).length, text: String(m.text || '') };
      }
    }
    return null;
  }
  function taPending(cid) { return !!taPendingInfo(cid); }
  /* 找不到/不想答的那一张：从聊天里删掉，别让它一直挡着「试一个」。
     只删 TA 的等待卡（单题或问卷），我的题卡碰不到。 */
  function dropPending(cid) {
    cid = cid || XZ.contactId();
    var pd = taPendingInfo(cid);
    if (!pd) return false;
    var ms = (XZ.chat(cid) || {}).msgs || [];
    for (var i = ms.length - 1; i >= 0; i--) {
      if (ms[i] && ms[i].id === pd.mid) { ms.splice(i, 1); break; }
    }
    XZ.touch();
    return true;
  }
  function backPending(cid) { return taPending(cid); }

  /* ---------- 删历史里的提问记录（2026-12-11 用户「提问的历史记录里打错字，删不掉题目」） ----------
     历史页那页的题卡/问卷**本体就是聊天里那张消息**（见 historyGroups），不另立表。
     所以「删记录」＝删那条聊天消息，两处一起消失，才是单一生死；不能在历史页
     只做个隐藏标记，那样聊天里还在、导出还在、反问池子还在，就成了两套账。
     ⚠ 顺序：先摘消息，再 dropMsgMedia 收媒体字节（判活扫的是删完的 data 树）。
     ⚠ id 两种：普通消息 id（整条 ask / 整份 survey）与 'mid#qi'（问卷里的一题）。
       删问卷里的单题要 qs 与 answers 同下标一起摘，否则答案整体错位。 */
  function collectAskMedia(m) {
    var keys = [];
    function take(list) {
      (Array.isArray(list) ? list : []).forEach(function (o) {
        if (o && o.k) keys.push({ k: o.k });
      });
    }
    var a = askOf(m), s = surveyOf(m);
    if (a) { take(a.imgs); take(a.optImgs); }
    if (s) (s.qs || []).forEach(function (q) { take(q && q.imgs); take(q && q.optImgs); });
    return keys;
  }
  function clearAskTimers(mid) {
    if (timers[mid]) { clearTimeout(timers[mid]); delete timers[mid]; }
    if (reactTimers[mid]) { clearTimeout(reactTimers[mid]); delete reactTimers[mid]; }
    delete textDrafts[mid];
  }
  /* 返回 {ok, kind:'ask'|'survey'|'q'}；找不到返回 {ok:false}。调用方自己确认+重画。 */
  function histDel(cid, id) {
    cid = cid || XZ.contactId();
    var qk = splitQKey(id);
    var msgs = ((XZ.chat(cid) || {}).msgs) || [];
    var m = null;
    for (var i = 0; i < msgs.length; i++) {
      if (msgs[i] && msgs[i].id === (qk ? qk.mid : id)) { m = msgs[i]; break; }
    }
    if (!m) return { ok: false };
    var s = surveyOf(m);
    if (qk) {
      if (!s || !s.qs || !s.qs[qk.qi]) return { ok: false };
      /* 只删问卷里的这一题：题面与答案同下标一起摘。 */
      var q = s.qs[qk.qi];
      s.qs.splice(qk.qi, 1);
      if (Array.isArray(s.answers)) s.answers.splice(qk.qi, 1);
      if (!s.qs.length) {
        msgs.splice(msgs.indexOf(m), 1);
        clearAskTimers(m.id);
      }
      XZ.touch();
      if (XZ.dropMsgMedia) {
        XZ.dropMsgMedia({ imgs: [].concat(q && q.imgs || [], q && q.optImgs || [])
          .filter(function (o) { return o && o.k; }).map(function (o) { return { k: o.k }; }) });
      }
      return { ok: true, kind: 'q' };
    }
    /* 整条：单题卡或整份问卷。 */
    var media = collectAskMedia(m);
    msgs.splice(msgs.indexOf(m), 1);
    clearAskTimers(m.id);
    XZ.touch();
    if (XZ.dropMsgMedia) XZ.dropMsgMedia({ imgs: media });
    return { ok: true, kind: s ? 'survey' : 'ask' };
  }
  /* 把一条池子里的题问回来（单选 / 多选 / 文字题；题面、选项、配图都跟着走）。
     题面与选项里的人称在这里换一遍（见 backSay 的注释）：名字 → 你 / 我；
     「你 / 我」原样不动。手改过的题面（backText）直接用那一句。
     2026-12-04 第六轮：先掷「换题型」——原题可能变成文字题，或多选收成单选；
     换过就在卡上记 fromType/changed，历史页据此标「改问」。 */
  function backSendItem(cid, it, budget) {
    if (!it) return null;
    var fromType = it.type;
    var type = typeRoll(cid, fromType, budget);
    if (budget && type === 'text' && fromType !== 'text') budget.text--;
    var noOpts = type === 'text' || type === 'sat';
    var opts = noOpts ? null : (it.opts || []).map(function (s) {
      return backSay(cid, s, !!it.backHe);
    });
    var oimgs = noOpts ? null : (it.optImgs || []).map(function (o) {
      return o ? { k: o.k, in: o.in || '' } : null;
    });
    var n = 0;
    if (!noOpts) {
      n = Math.max((opts || []).length, (oimgs || []).length);
      while (oimgs.length < n) oimgs.push(null);
      if (n < 2) return null;
    }
    var ask = {
      type: type,
      opts: opts,
      optImgs: oimgs,
      /* 题面配图也照抄（只抄钥匙，字节在本机库里）：一张带图的题被问回来时
         图不能凭空少一张——卡面与原来那道长得一样。题面配图不限张数（2026-12-11）。 */
      imgs: (it.imgs || []).map(function (o) {
        return o ? { k: o.k, in: o.in || '' } : null;
      }).filter(Boolean),
      pickMax: type === 'multi' ? Math.max(2, Math.min(Number(it.max) || 2, n)) : null,
      satMax: type === 'sat' ? satMaxClamp(it.satMax) : null,
      textMin: type === 'text' ? textRangeOf(it).min : null,
      textMax: type === 'text' ? textRangeOf(it).max : null,
      status: 'waiting',
      by: 'ta',
      src: it.srcKey,
      myText: '',            /* 文字题：你写的那一句（其它题型恒空） */
      pickIdx: null,
      picksIdx: null,
      order: null,
      parts: null,
      noAns: false,
      dueAt: 0
    };
    if (type !== fromType) {
      ask.fromType = fromType;
      ask.changed = type === 'text' ? 'text' : (type === 'sat' ? 'sat' : 'single');
    }
    return XZ.push('ta', it.backText || backSay(cid, it.text, !!it.backHe), {
      kind: 'ask',
      ask: ask
    }, cid);
  }
  /* 兼容旧入口：传消息（单题）或池子条目都能落一张反问卡。 */
  function backSend(cid, src) {
    if (src && src.kind && src.srcKey) return backSendItem(cid, src);
    var it = src && src.ask ? itemOfAsk(src, cid) : null;
    return it ? backSendItem(cid, it) : null;
  }
  function maybeAskBack(cid, src) {
    if (!cid || (XZ.isGroup && XZ.isGroup(cid))) return null;
    if (!backOn(cid)) return null;
    var pct = backPct(cid);
    if (pct <= 0) return null;
    /* src 只在「答完某一题」那一拍传，用来守住空题面；从别处（问卷交卷）调可不传。 */
    if (src && !String(src.text || '').trim()) return null;
    if (taPending(cid)) return null;
    /* 最短间隔（默认关）：开了以后两次自动反问之间至少隔 N 分钟。
       「试一个」不走这一支，所以手动点它永远当场发。 */
    if (!backGapOk(cid)) return null;
    var pool = poolItems(cid);
    if (!pool.length) return null;
    if (Math.random() * 100 >= pct) return null;
    /* 完全随机：勾上的题一等概率、可重复；不做「刚问过就跳过」那套，
       否则池子只剩两道时会变成固定轮换，不是用户要的随机。 */
    return backSendItem(cid, pool[Math.floor(Math.random() * pool.length)]);
  }
  /* 发出提问时当场反问（第八轮）：你按下「发出这道题」那一刻掷一次。
     命中后：一半把你刚问的这道原样问回来（itemOfAskLoose，不等它答完），
     另一半从历史 + 题型库的题池里随机抽。守群聊 / 权限 / 一次只挂一张 /
     最短间隔；「反问 TA」长按动作不走这一支（用户亲手点的，不再自动叠一张）。 */
  function maybeEchoBack(cid, m) {
    cid = cid || XZ.contactId();
    if (!cid || (XZ.isGroup && XZ.isGroup(cid))) return null;
    if (!backOn(cid)) return null;
    var pct = echoPct(cid);
    if (pct <= 0) return null;
    if (taPending(cid)) return null;
    if (!backGapOk(cid)) return null;
    if (Math.random() * 100 >= pct) return null;
    var same = Math.random() * 100 < ECHO_SAME_PCT;
    if (same) {
      var own = itemOfAskLoose(m);
      if (own) return backSendItem(cid, own);
    }
    var pool = poolItems(cid);
    if (pool.length) return backSendItem(cid, pool[Math.floor(Math.random() * pool.length)]);
    var fallback = itemOfAskLoose(m);
    return fallback ? backSendItem(cid, fallback) : null;
  }
  /* 正常聊天：TA 把这一轮回完，按 askChatPct 掷一次「问回来」。
     与「答完题」「发出时」「TA 出问卷」各自独立；按 cid 读设置，联系人各管各的。
     守群聊 / 权限 / 一次只挂一张 / 最短间隔。 */
  function maybeChatBack(cid) {
    cid = cid || XZ.contactId();
    if (!cid || (XZ.isGroup && XZ.isGroup(cid))) return null;
    if (!backOn(cid)) return null;
    var pct = chatBackPct(cid);
    if (pct <= 0) return null;
    if (taPending(cid)) return null;
    if (!backGapOk(cid)) return null;
    var pool = poolItems(cid);
    if (!pool.length) return null;
    if (Math.random() * 100 >= pct) return null;
    return backSendItem(cid, pool[Math.floor(Math.random() * pool.length)]);
  }
  /* 「试一个」：不等概率、不看「TA 答完」这一拍，当场从勾着的题里抽一道问回来。
     用户用它当场看效果 / 排查「怎么一直不问」；仍然守一次只挂一张、群聊不问。 */
  function backTry(cid) {
    cid = cid || XZ.contactId();
    if (XZ.isGroup && XZ.isGroup(cid)) return { ok: false, why: 'group' };
    if (!backOn(cid)) return { ok: false, why: 'off' };
    try { if (XZ.adoptStored) XZ.adoptStored(); } catch (e) {}
    var pend = taPendingInfo(cid);
    if (pend) return { ok: false, why: 'pending', pend: pend };
    var pool = poolItems(cid);
    if (!pool.length) return { ok: false, why: 'empty' };
    var m = backSendItem(cid, pool[Math.floor(Math.random() * pool.length)]);
    if (!m) return { ok: false, why: 'empty' };
    XZ.touch();
    return { ok: true, id: m.id, text: m.text };
  }
  /* 指定题库里的一道，由 TA 问回来（2026-12-05，js/ask-ai.js 用）。
     与「试一个」同一套闸：群聊不问、权限关不问、一次只挂一张；
     另外还要求这一道在池子里（on 且这一位有权限）——AI 刚出的题默认只给
     出题的那一位，别位调进来时这里会踏实地回 null，而不是绕过权限硬塞。 */
  function taAskBank(cid, id) {
    cid = cid || XZ.contactId();
    if (XZ.isGroup && XZ.isGroup(cid)) return null;
    if (!backOn(cid)) return null;
    if (taPending(cid)) return null;
    var hit = null;
    askBankOf(cid).items.forEach(function (it) { if (!hit && it.id === id) hit = it; });
    if (!hit || !hit.on || !bankAllowed(hit, cid)) return null;
    var one = itemOfBank(hit, cid);
    if (!one) return null;
    var m = backSendItem(cid, one);
    if (m) XZ.touch();
    return m || null;
  }

  /* ---------------- TA 出问卷（2026-12-04 第六轮） ----------------
     用户口径：「有概率联系人给用户出问卷，也是在历史记录里找题目反问用户，
     然后出一个完整的问卷」；组卷时也按概率换题型。题目从统一题池里抽：
     历史单题、问卷里答过的题、题型库，三处混合；同一份卷内按题面去重。
     一张卷 2~4 题；池子不够 2 题就不出（退回单题反问由调用方决定）。
     ⚠ 一次只挂一张：TA 的单题或问卷还在等答时，不再叠第二张。 */
  var SURVEY_MIN = 2, SURVEY_MAX = 4, SURVEY_TEXT_CAP = 1;
  /* 组卷摊开（2026-12-07）：题库条目带 topic 标签（AI 出的题有）。一份卷里
     先各取一个话题、再尽量各取一种题型，最后才随便补——四道题不再全围着
     同一件事问。标签空的（手动题、老题）不挡路，照常在第二/三轮补进来。 */
  function spreadPick(list, want) {
    var out = [], tg = {}, ty = {};
    function take(it) {
      out.push(it);
      var t = String(it.tag || '').toLowerCase();
      if (t) tg[t] = 1;
      ty[it.type || 'choice'] = 1;
    }
    var i, it, t;
    for (i = 0; i < list.length && out.length < want; i++) {
      it = list[i]; t = String(it.tag || '').toLowerCase();
      if (t && tg[t]) continue;
      if (ty[it.type || 'choice']) continue;
      take(it);
    }
    for (i = 0; i < list.length && out.length < want; i++) {
      it = list[i]; t = String(it.tag || '').toLowerCase();
      if (out.indexOf(it) >= 0) continue;
      if (t && tg[t]) continue;
      take(it);
    }
    for (i = 0; i < list.length && out.length < want; i++) {
      it = list[i];
      if (out.indexOf(it) < 0) take(it);
    }
    return out;
  }
  function askSurveyNow(cid) {
    cid = cid || XZ.contactId();
    var src = surveyFrom(cid);
    var pool = poolItems(cid).filter(function (it) {
      return it.kind === 'bank' ? src.bank : src.history;
    });
    if (pool.length < SURVEY_MIN) return null;
    /* 洗牌后按题面去重，别让同一句话在一份卷里出现两次 */
    var bag = pool.slice();
    for (var i = bag.length - 1; i > 0; i--) {
      var k = Math.floor(Math.random() * (i + 1));
      var tmp = bag[i]; bag[i] = bag[k]; bag[k] = tmp;
    }
    var seen = {}, chosen = [];
    bag.forEach(function (it) {
      var key = it.text.toLowerCase();
      if (seen[key]) return;
      seen[key] = 1;
      chosen.push(it);
    });
    var want = SURVEY_MIN + Math.floor(Math.random() * (SURVEY_MAX - SURVEY_MIN + 1));
    chosen = spreadPick(chosen, Math.min(want, chosen.length));
    if (chosen.length < SURVEY_MIN) return null;
    var budget = { text: SURVEY_TEXT_CAP };
    var qs = chosen.map(function (it) {
      var fromType = it.type;
      var type = typeRoll(cid, fromType, budget);
      if (type === 'text' && fromType !== 'text') budget.text--;
      var opts = (type === 'text' || type === 'sat') ? [] : (it.opts || []).map(function (o) {
        return backSay(cid, o, !!it.backHe);
      });
      var q = {
        type: type,
        text: it.backText || backSay(cid, it.text, !!it.backHe),
        opts: opts,
        max: type === 'multi' ? Math.max(2, Math.min(Number(it.max) || 3, opts.length || 3)) : null,
        satMax: type === 'sat' ? satMaxClamp(it.satMax) : null,
        textMin: type === 'text' ? textRangeOf(it).min : null,
        textMax: type === 'text' ? textRangeOf(it).max : null,
        src: it.srcKey
      };
      if (type !== fromType) {
        q.fromType = fromType;
        q.changed = type === 'text' ? 'text' : (type === 'sat' ? 'sat' : 'single');
      }
      return q;
    });
    if (!XZ.Survey || !XZ.Survey.taSend) return null;
    return XZ.Survey.taSend(cid, qs);
  }
  function maybeAskSurvey(cid, why) {
    cid = cid || XZ.contactId();
    if (!cid || (XZ.isGroup && XZ.isGroup(cid))) return null;
    if (!backOn(cid)) return null;
    var pct = surveyPct(cid);
    if (pct <= 0) return null;
    if (taPending(cid)) return null;
    if (!backGapOk(cid)) return null;
    if (Math.random() * 100 >= pct) return null;
    return askSurveyNow(cid);
  }
  /* 「试一份问卷」：不等概率，当场组一份（看效果 / 排查用）；守群聊/等答/池子。 */
  function askSurveyTry(cid) {
    cid = cid || XZ.contactId();
    if (XZ.isGroup && XZ.isGroup(cid)) return { ok: false, why: 'group' };
    if (!backOn(cid)) return { ok: false, why: 'off' };
    try { if (XZ.adoptStored) XZ.adoptStored(); } catch (e) {}
    var pend = taPendingInfo(cid);
    if (pend) return { ok: false, why: 'pending', pend: pend };
    if (poolItems(cid).length < SURVEY_MIN) return { ok: false, why: 'empty' };
    var m = askSurveyNow(cid);
    if (!m) return { ok: false, why: 'empty' };
    XZ.touch();
    return { ok: true, id: m.id, text: m.text };
  }
  /* asTick 的钩子：TA 主动开口那一拍先掷问卷；中了就由问卷顶掉这一句普通开口。 */
  function askSurveyTick(cid) {
    return !!maybeAskSurvey(cid, 'tick');
  }
  /* 我答 TA 的反问卡：单选一次点定，多选勾好再确认。 */
  function answer(cid, mid, idxs) {
    cid = cid || XZ.contactId();
    if (XZ.featOn && !XZ.featOn('ask', cid)) return false;
    var ms = (XZ.chat(cid) || {}).msgs || [];
    var m = null;
    for (var i = ms.length - 1; i >= 0; i--) if (ms[i] && ms[i].id === mid) { m = ms[i]; break; }
    if (!m || m.kind !== 'ask' || !m.ask) return false;
    var a = m.ask;
    if (a.by !== 'ta' || a.status !== 'waiting') return false;
    var n = (a.type || 'choice') === 'sat' ? satMaxOf(a) : optCount(a);
    var got = [];
    (idxs || []).forEach(function (raw) {
      var k = Math.round(Number(raw));
      if (k >= 0 && k < n && got.indexOf(k) < 0) got.push(k);
    });
    if (!got.length) return false;
    if ((a.type || 'choice') === 'multi') {
      var max = Math.max(1, Math.min(Number(a.pickMax) || n, n));
      a.picksIdx = got.slice(0, max).sort(function (x, y) { return x - y; });
      a.pickIdx = null;
    } else {
      a.pickIdx = got[0];
      a.picksIdx = null;
    }
    a.status = 'answered';
    XZ.touch();
    reactTa(cid, m);
    return true;
  }
  /* 文字题反问卡：我把那一句写进去。空白不收；字数不封顶（2026-12-07，
     用户解除题目/作答的字数限制，与出题面板同一条规矩）。 */
  function answerText(cid, mid, text) {
    cid = cid || XZ.contactId();
    if (XZ.featOn && !XZ.featOn('ask', cid)) return false;
    var ms = (XZ.chat(cid) || {}).msgs || [];
    var m = null;
    for (var i = ms.length - 1; i >= 0; i--) if (ms[i] && ms[i].id === mid) { m = ms[i]; break; }
    if (!m || m.kind !== 'ask' || !m.ask) return false;
    var a = m.ask;
    if (a.by !== 'ta' || a.status !== 'waiting' || (a.type || '') !== 'text') return false;
    var v = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!v) return false;
    a.myText = v;
    a.status = 'answered';
    delete textDrafts[m.id];
    XZ.touch();
    reactTa(cid, m);
    return true;
  }
  /* 我拒绝回答 TA 的反问卡（2027-01-02 用户：「并且联系人反问时，用户应该也可以点击拒绝回答」）。
     与作答同一条单一生死：status 落 answered，卡上记 myRefused，卡面写「你拒绝了回答」。
     TA 不再补一句 reactTa（那是答完才有的回应）。 */
  function refuseAsk(cid, mid) {
    cid = cid || XZ.contactId();
    if (XZ.featOn && !XZ.featOn('ask', cid)) return false;
    var ms = (XZ.chat(cid) || {}).msgs || [];
    var m = null;
    for (var i = ms.length - 1; i >= 0; i--) if (ms[i] && ms[i].id === mid) { m = ms[i]; break; }
    if (!m || m.kind !== 'ask' || !m.ask) return false;
    var a = m.ask;
    if (a.by !== 'ta' || a.status !== 'waiting') return false;
    a.myRefused = true;
    a.status = 'answered';
    delete textDrafts[m.id];
    XZ.touch();
    return true;
  }
  /* 排序题反问卡：点一下按「第 1 名→最后」入列，再点一下撤掉；
     点「排好了」才落 answered。局部重画这一张卡，别整列表重渲。 */
  function repaintAsk(mid) {
    if (!mid) return;
    var card = document.querySelector('.msg[data-mid="' + mid + '"] .msg-bubble.askc');
    if (!card) return;
    var hit = locate(mid);
    if (!hit) return;
    var box = document.createElement('div');
    box.innerHTML = render(hit.m);
    var fresh = box.firstElementChild;
    if (!fresh) return;
    card.className = fresh.className;
    card.setAttribute('data-t', fresh.getAttribute('data-t') || '');
    card.innerHTML = fresh.innerHTML;
  }
  function seqAskOf(mid) {
    var hit = locate(mid);
    if (!hit) return null;
    var a = askOf(hit.m);
    if (!a || a.by !== 'ta' || a.status !== 'waiting' || (a.type || '') !== 'seq') return null;
    return { m: hit.m, cid: hit.cid, a: a };
  }
  function answerSeqToggle(cid, mid, oi) {
    if (XZ.featOn && !XZ.featOn('ask', cid)) return false;
    var hit = seqAskOf(mid);
    if (!hit) return false;
    var a = hit.a, n = optCount(a);
    oi = Math.round(Number(oi));
    if (!(oi >= 0 && oi < n)) return false;
    var od = Array.isArray(a.order) ? a.order.slice() : [];
    var at = od.indexOf(oi);
    if (at >= 0) od.splice(at, 1); else od.push(oi);
    a.order = od;
    XZ.touch();
    repaintAsk(mid);
    return true;
  }
  function answerSeqClear(cid, mid) {
    if (XZ.featOn && !XZ.featOn('ask', cid)) return false;
    var hit = seqAskOf(mid);
    if (!hit) return false;
    hit.a.order = [];
    XZ.touch();
    repaintAsk(mid);
    return true;
  }
  function answerSeqDone(cid, mid) {
    if (XZ.featOn && !XZ.featOn('ask', cid)) return false;
    var hit = seqAskOf(mid);
    if (!hit) return false;
    var a = hit.a, n = optCount(a);
    var od = Array.isArray(a.order) ? a.order : [];
    if (od.length !== n) { XZ.toast('还有选项没排'); return false; }
    a.status = 'answered';
    XZ.touch();
    repaintAsk(mid);
    reactTa(hit.cid || cid, hit.m);
    return true;
  }
  /* 长按 TA 发来的题卡 →「反问 TA」：把这题原样发回给 TA，等 TA 答。
     新卡是我的提问（from:'me'），题型/题面/选项/配图都照抄；不触发自动回声，
     也不等 TA 把原来那张答完。 */
  /* 从一条题库条目/反问卡条目落成「我的提问」：题型/题面/选项/配图照抄，
     不复制答案。题库「发到聊天」与长按「反问 TA」共用这一个口。 */
  function pushAskFromItem(cid, it) {
    if (!it || !String(it.text || '').trim()) return null;
    if (XZ.featGuard && !XZ.featGuard('ask', cid)) return null;
    if (XZ.careGuard && !XZ.careGuard('ask')) return null;
    var t = it.type === 'text' ? 'text'
      : it.type === 'multi' ? 'multi'
        : it.type === 'seq' ? 'seq'
          : it.type === 'sat' ? 'sat' : 'choice';
    var noOpts = t === 'text' || t === 'sat';
    var opts = noOpts ? null : (it.opts || []).slice();
    var oimgs = noOpts ? null : (it.optImgs || []).map(function (o) {
      return o ? { k: o.k, in: o.in || '' } : null;
    });
    if (!noOpts) {
      var n = Math.max((opts || []).length, (oimgs || []).length);
      while (oimgs.length < n) oimgs.push(null);
    }
    var out = XZ.push('me', String(it.text || ''), {
      kind: 'ask',
      ask: {
        type: t,
        opts: opts,
        optImgs: oimgs,
        imgs: (it.imgs || []).map(function (o) {
          return o ? { k: o.k, in: o.in || '' } : null;
        }).filter(Boolean),
        pickMax: t === 'multi'
          ? Math.max(2, Math.min(Number(it.max) || 2,
            Math.max((opts || []).length, (oimgs || []).length)))
          : null,
        satMax: t === 'sat' ? satMaxClamp(it.satMax) : null,
        textMin: t === 'text' ? textRangeOf(it).min : null,
        textMax: t === 'text' ? textRangeOf(it).max : null,
        status: 'waiting',
        /* 出题前的两条快捷限制（2027-01-02）：题库发到聊天 / 重新提问都按原题的旗子走；
           原题没带就按本机出题面板那两枚默认。 */
        noChg: it.noChg !== undefined ? !!it.noChg : !!pref.noChg,
        noRefuse: it.noRefuse !== undefined ? !!it.noRefuse : !!pref.noRefuse,
        pickIdx: null,
        picksIdx: null,
        order: null,
        parts: null,
        noAns: false,
        dueAt: 0
      }
    }, cid);
    XZ.touch();
    arm(out, cid);
    if (XZ.haptic) XZ.haptic(8);
    return out;
  }
  function echoToTa(mid) {
    if (XZ.featOn && !XZ.featOn('ask')) return null;
    var hit = locate(mid);
    if (!hit) return null;
    var m = hit.m;
    var a = askOf(m);
    if (!a || a.by !== 'ta' || !String(m.text || '').trim()) return null;
    return pushAskFromItem(hit.cid, {
      type: a.type, text: m.text, opts: a.opts || [], max: a.pickMax,
      satMax: a.satMax, textMin: a.textMin, textMax: a.textMax,
      optImgs: a.optImgs || [], imgs: a.imgs || []
    });
  }
  /* 长按我发的题卡 →「重新提问」（2026-12-24 用户：「在聊天里长按提问的卡片
     可以快捷使用，重新提问。让联系人再回答一次」）：照原题落一张新的我的提问，
     让 TA 再答一次；若旧卡被答题换题型改过，按原题类型/上限/选项还原；
     旧卡与它的答案留在聊天里不动。 */
  function reaskAsk(mid) {
    if (XZ.featOn && !XZ.featOn('ask')) return null;
    var hit = locate(mid);
    if (!hit) return null;
    var m = hit.m;
    var a = askOf(m);
    if (!a || a.by === 'ta' || !String(m.text || '').trim()) return null;
    return pushAskFromItem(hit.cid || XZ.contactId(), {
      type: origTypeOf(a), text: m.text, opts: a.opts || [], max: origMaxOf(a),
      satMax: a.satMax, textMin: a.textMin, textMax: a.textMax,
      noChg: a.noChg, noRefuse: a.noRefuse,
      optImgs: a.optImgs || [], imgs: a.imgs || []
    });
  }
  /* 题库条目「发到聊天」：直接落成我的提问，等 TA 答。手动发送不受 on 开关限制。 */
  function bankSend(cid, id) {
    cid = cid || XZ.contactId();
    if (XZ.featGuard && !XZ.featGuard('ask', cid)) return null;
    var hit = null;
    askBankOf(cid).items.forEach(function (it) { if (!hit && it.id === id) hit = it; });
    if (!hit) return null;
    /* 在谁的会话里发，就默认给谁这项权限（用户口径：在哪个会话问的算谁的）。 */
    if (!hit.perms[cid]) bankPermSet(id, cid, true);
    var out = pushAskFromItem(cid, hit);
    if (!out) return null;
    var echo = null;
    if (!(typeof navigator !== 'undefined' && navigator.webdriver)) {
      echo = maybeEchoBack(cid, out);
    }
    return { m: out, echo: echo };
  }
  /* 我答完之后 TA 补一句（字卡库抽；抽不到落一句白话）。
     只在「这一张还是已答的反问卡」时说话——撤回/删掉/重画都不再补。 */
  function reactTa(cid, m) {
    if (!m || reactTimers[m.id]) return;
    reactTimers[m.id] = setTimeout(function () {
      delete reactTimers[m.id];
      var hit = locate(m.id);
      if (!hit || !hit.m.ask || hit.m.ask.by !== 'ta' || hit.m.ask.status !== 'answered') return;
      var line = XZ.pick ? XZ.pick('main', cid, cid) : '';
      if (!line) line = tw(BACK_REACTS[Math.floor(Math.random() * BACK_REACTS.length)]);
      var said = XZ.push('ta', line, null, cid);
      XZ.touch();
      if (XZ.notifyTa) XZ.notifyTa(cid, said);
    }, REACT_LO + Math.floor(Math.random() * (REACT_HI - REACT_LO)));
  }
  /* 历史页那枚「可反问」：**默认是勾上的**（可选）；取消勾选＝写 `backOn=false`
     禁用这一道（第五轮用户口径）。2026-12-04 第六轮扩到问卷题与题型库：
       · 单题  id＝消息 id
       · 问卷题 id＝mid#qi
       · 题库  id＝bank:itemId
     这一格落在消息/题库上，跟着存档一起导出；删掉原消息它自然就退出池子。 */
  function splitQKey(id) {
    var s = String(id || '');
    var p = s.split('#');
    if (p.length !== 2) return null;
    if (!p[0] || !/^\d+$/.test(p[1])) return null;
    return { mid: p[0], qi: Number(p[1]) };
  }
  function findBankItem(cid, id) {
    var key = String(id || '').replace(/^bank:/, '');
    var hit = null;
    askBankOf(cid).items.forEach(function (it) { if (!hit && it.id === key) hit = it; });
    return hit;
  }
  function backMark(cid, id, allow) {
    cid = cid || XZ.contactId();
    if (/^bank:/.test(String(id || ''))) {
      return !!bankMark(cid, String(id).slice(5), allow);
    }
    var qk = splitQKey(id);
    if (qk) {
      var sm = null;
      ((XZ.chat(cid) || {}).msgs || []).forEach(function (m) { if (!sm && m && m.id === qk.mid) sm = m; });
      var ss = surveyOf(sm);
      if (!ss || ss.by === 'ta') return false;
      var q = (ss.qs || [])[qk.qi];
      if (!q) return false;
      if (allow) delete q.backOn; else q.backOn = false;
      XZ.touch();
      return true;
    }
    var ms = (XZ.chat(cid) || {}).msgs || [];
    var m = null;
    for (var i = ms.length - 1; i >= 0; i--) if (ms[i] && ms[i].id === id) { m = ms[i]; break; }
    if (!m || m.kind !== 'ask' || !m.ask || m.ask.by === 'ta') return false;
    if (allow) {
      delete m.ask.backOn;          /* 删掉禁用标记＝回到默认「可用」 */
      delete m.ask.noBack;
    } else {
      m.ask.backOn = false;
    }
    XZ.touch();
    return true;
  }
  /* 批量启用 / 禁用：单题、问卷题、题库一起动（历史页「全选/清空」）。 */
  function backMarkAll(cid, allow) {
    cid = cid || XZ.contactId();
    var n = 0;
    ((XZ.chat(cid) || {}).msgs || []).forEach(function (m) {
      if (!m) return;
      if (m.kind === 'ask') {
        if (!m.ask || m.ask.by === 'ta') return;
        if (bankedAsk(cid, m)) return;
        var t = m.ask.type || 'choice';
        if (t !== 'choice' && t !== 'multi' && t !== 'text' && t !== 'seq' && t !== 'sat') return;
        if (m.ask.status !== 'answered') return;
        if (m.ask.refused) return;
        if (t !== 'text' && t !== 'sat' && optCount(m.ask) < 2) return;
        if (!String(m.text || '').trim()) return;
        if (allow) { delete m.ask.backOn; delete m.ask.noBack; }
        else m.ask.backOn = false;
        n++;
        return;
      }
      if (m.kind === 'survey') {
        var s = surveyOf(m);
        if (!s || s.by === 'ta') return;
        (s.qs || []).forEach(function (q, i) {
          if (!q || !(s.answers || [])[i]) return;
          if (bankedQ(cid, q)) return;
          var qt = q.type === 'multi' || q.type === 'text' || q.type === 'seq' || q.type === 'sat' ? q.type : 'choice';
          if (qt !== 'text' && qt !== 'sat' &&
              (q.opts || []).filter(function (o) { return poolText(o); }).length < 2) return;
          if (!poolText(q.text)) return;
          if (allow) delete q.backOn; else q.backOn = false;
          n++;
        });
      }
    });
    var bank = askBankOf(cid);
    bank.items.forEach(function (it) {
      if (allow) it.on = true; else it.on = false;
      n++;
    });
    if (bank.items.length) bankSave(cid, bank);
    XZ.touch();
    return n;
  }
  /* 手改反问时的那一句（传空 / 与自动结果一样＝清掉覆盖，回到自动）。 */
  function backTextSet(cid, id, text, he) {
    cid = cid || XZ.contactId();
    var v = String(text == null ? '' : text).trim();
    if (/^bank:/.test(String(id || ''))) {
      var bit = findBankItem(cid, id);
      if (!bit) return false;
      var bsrc = bit.text;
      if (he !== undefined) { if (he) bit.backHe = true; else delete bit.backHe; }
      var bauto = backSay(cid, bsrc, !!bit.backHe);
      if (!v || v === bauto) delete bit.backText;
      else bit.backText = v;
      bankSave(cid, askBankOf(cid));
      XZ.touch();
      return true;
    }
    var qk = splitQKey(id);
    if (qk) {
      var sm = null;
      ((XZ.chat(cid) || {}).msgs || []).forEach(function (m) { if (!sm && m && m.id === qk.mid) sm = m; });
      var ss = surveyOf(sm);
      if (!ss || ss.by === 'ta') return false;
      var q = (ss.qs || [])[qk.qi];
      if (!q) return false;
      if (he !== undefined) { if (he) q.backHe = true; else delete q.backHe; }
      var qauto = backSay(cid, q.text, !!q.backHe);
      if (!v || v === qauto) delete q.backText;
      else q.backText = v;
      XZ.touch();
      return true;
    }
    var ms = (XZ.chat(cid) || {}).msgs || [];
    var m = null;
    for (var i = ms.length - 1; i >= 0; i--) if (ms[i] && ms[i].id === id) { m = ms[i]; break; }
    if (!m || m.kind !== 'ask' || !m.ask || m.ask.by === 'ta') return false;
    if (he !== undefined) {
      if (he) m.ask.backHe = true; else delete m.ask.backHe;
    }
    var auto = backSay(cid, m.text, !!m.ask.backHe);
    if (!v || v === auto) delete m.ask.backText;
    else m.ask.backText = v;
    XZ.touch();
    return true;
  }

  /* ---------------- 题型库（2026-12-04 第六轮 → 2026-12-05 共享） ----------------
     用户口径（2026-12-05）：「要改成是同一个题库，只是可以设置不同联系人的权限，
     有权限的问题才能反问用户。默认用户在哪个会话点击【提问】问的问题，就是哪个
     联系人的权限，但是实际可以自由调整」。
     ⇒ 全站只有一本 `settings.askBank`（不再按 cid 各存一本）；
       每道题带 `perms:{cid:true}`，只有有权限的联系人才能拿它反问。
     旧存档（settings.byCid[cid].askBank）在第一次读取时并进这一本，并补 perms。
     题型：单选/多选/文字题/排序题。出厂空库，不预置。
     `on=false` 只是不进池，条目仍留着，随时能勾回来。 */
  var BANK_MAX = 200, BANK_GROUP_MAX = 20;
  /* 题面不截断（2026-12-07）：题库题面与出题面板题目同一条规矩，写多长都算数；
     去重（bankHash 前）也用全文，超过 100 字的两句不再被并成同一句。 */
  function bankNormText(s) { return poolText(s); }
  function bankHash(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }
  function bankGroupNorm(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var name = poolText(raw.name).slice(0, 12);
    if (!name) return null;
    return {
      id: String(raw.id || ('qg' + bankHash(name))).slice(0, 40),
      name: name,
      at: Number(raw.at) || 0
    };
  }
  /* 权限表只认 `{cid:true}`；显式给了空对象＝一个都不许（手动「发」仍可），
     没给（旧数据）才按 owner 兜底。 */
  function bankNormPerms(raw, fallbackCid) {
    var out = {}, n = 0;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      Object.keys(raw).forEach(function (k) {
        var id = String(k || '').slice(0, 40);
        if (id && raw[k]) { out[id] = true; n++; }
      });
    }
    if (!n && raw === undefined && fallbackCid) out[String(fallbackCid).slice(0, 40)] = true;
    return out;
  }
  function bankNormItem(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var type = raw.type === 'multi' || raw.type === 'text' || raw.type === 'seq' || raw.type === 'sat'
      ? raw.type : 'choice';
    var text = bankNormText(raw.text);
    if (!text) return null;
    /* 评分题不需要选项（答案是 1~满分的分数，满分 5~100、出厂 10），与文字题同一道口。 */
    var opts = (type === 'text' || type === 'sat') ? [] : (Array.isArray(raw.opts) ? raw.opts : [])
      .map(function (o) { return poolText(o); }).filter(Boolean);
    if (type !== 'text' && type !== 'sat' && opts.length < 2) return null;
    var max = Math.round(Number(raw.max) || 3);
    if (type === 'multi') max = Math.max(2, Math.min(20, max, opts.length));
    var tr = textRangeOf(raw);
    return {
      id: String(raw.id || ('qb' + bankHash(type + '|' + text))).slice(0, 40),
      type: type, text: text, opts: opts,
      max: type === 'multi' ? max : null,
      satMax: type === 'sat' ? satMaxClamp(raw.satMax) : null,
      textMin: type === 'text' ? tr.min : null,
      textMax: type === 'text' ? tr.max : null,
      on: raw.on !== false,
      gid: String(raw.gid || '').slice(0, 40),
      from: String(raw.from || 'manual').slice(0, 80),
      /* 话题标签（2026-12-07）：AI 出的题带一枚两到四字的话题，组卷时据此摊开，
         摘要里不显示，只做去重与配平的依据。老条目没有这格＝空串。 */
      tag: String(raw.tag || '').slice(0, 16),
      at: Number(raw.at) || 0,
      backText: String(raw.backText || ''),
      backHe: !!raw.backHe,
      perms: bankNormPerms(raw.perms, raw.owner)
    };
  }
  /* 把每一位旧的那本并进共享库：同名分组合并、同题合并（权限取并集），
     并把这一位历史里指向旧 id 的 bankId 改成合并后的 id——不 remap 的话，
     两条同题合并后另一位的历史会指向一个不存在的 id，「已进题库」当场失效。 */
  function bankEnsureShared() {
    var base = (XZ.data && XZ.data.settings) || null;
    if (!base) return null;
    var raw = base.askBank;
    if (raw && Number(raw.v) >= 2) return raw;
    var contacts = (XZ.contacts ? XZ.contacts() : []).map(function (c) { return c.id; });
    var groups = [], items = [], byName = {}, byId = {}, seenI = {}, salt = 0;
    function ensureGroup(g) {
      if (byName[g.name]) return byName[g.name];
      var id = g.id;
      while (byId[id] && byId[id].name !== g.name) id = 'qg' + bankHash(g.name + '#' + (++salt));
      var one = { id: id, name: g.name, at: g.at };
      byName[g.name] = one;
      byId[id] = one;
      groups.push(one);
      return one;
    }
    contacts.forEach(function (c) {
      var s = base.byCid && base.byCid[c];
      var old = s && s.askBank;
      if (!old) return;
      var idMap = {}, gidMap = {};
      (Array.isArray(old.groups) ? old.groups : []).forEach(function (x) {
        var g = bankGroupNorm(x);
        if (!g) return;
        var use = ensureGroup(g);
        gidMap[g.id] = use.id;
      });
      (Array.isArray(old.items) ? old.items : []).forEach(function (x) {
        var it = bankNormItem(x);
        if (!it) return;
        it.gid = gidMap[it.gid] || '';
        it.perms = {};
        it.perms[c] = true;
        var low = it.text.toLowerCase();
        var dup = seenI[low];
        if (dup) {
          dup.perms[c] = true;
          dup.on = dup.on || it.on;
          idMap[it.id] = dup.id;
          return;
        }
        seenI[low] = it;
        idMap[it.id] = it.id;
        items.push(it);
      });
      /* 这一位聊天里已收进题库的历史源：把旧 bankId 改成合并后的 id。 */
      ((XZ.chat(c) || {}).msgs || []).forEach(function (m) {
        if (!m) return;
        if (m.ask && m.ask.bankId && idMap[m.ask.bankId]) m.ask.bankId = idMap[m.ask.bankId];
        var ss = surveyOf(m);
        if (ss && Array.isArray(ss.qs)) {
          ss.qs.forEach(function (q) {
            if (q && q.bankId && idMap[q.bankId]) q.bankId = idMap[q.bankId];
          });
        }
      });
      delete s.askBank;
    });
    base.askBank = {
      v: 2,
      groups: groups.slice(0, BANK_GROUP_MAX),
      items: items.slice(0, BANK_MAX)
    };
    XZ.touch();
    return base.askBank;
  }
  function askBankOf(cid) {
    var base = (XZ.data && XZ.data.settings) || {};
    if (!base.askBank || Number(base.askBank.v) < 2) bankEnsureShared();
    var raw = base.askBank;
    var groups = [], gids = {}, gnames = {};
    if (raw && Array.isArray(raw.groups)) {
      raw.groups.forEach(function (x) {
        var g = bankGroupNorm(x);
        if (!g || gids[g.id] || gnames[g.name]) return;
        gids[g.id] = 1; gnames[g.name] = 1;
        groups.push(g);
      });
    }
    var items = [];
    if (raw && Array.isArray(raw.items)) {
      raw.items.forEach(function (x) {
        var it = bankNormItem(x);
        if (!it) return;
        if (it.gid && !gids[it.gid]) it.gid = '';
        items.push(it);
      });
    }
    return { v: 2, groups: groups.slice(0, BANK_GROUP_MAX), items: items.slice(0, BANK_MAX) };
  }
  function bankSave(cid, bank) {
    if (!XZ.data) XZ.data = {};
    if (!XZ.data.settings) XZ.data.settings = {};
    XZ.data.settings.askBank = {
      v: 2,
      groups: (bank.groups || []).slice(0, BANK_GROUP_MAX),
      items: (bank.items || []).slice(0, BANK_MAX)
    };
    XZ.touch();
    return bank;
  }
  function bankAllowed(it, cid) {
    cid = cid || XZ.contactId();
    return !!(it && it.perms && it.perms[cid]);
  }
  /* ---------- 题库 / 提问记录里的单选多选答案 → 字卡库（2026-12-24） ----------
     用户：「提问功能题库里的单选多选题答案要可以快捷存入字卡库」
     （侧边栏里那本用于联系人聊天时的字卡库）；
     追问：「也需要可以直接在历史记录里使用这个功能，因为之前没有这个功能，
     所以很多字卡没有存进去啊」——历史记录（单题、问卷逐题、整份问卷）共用这一本账。
     存进公用字卡（主字卡）组「题库答案」——公用字卡所有联系人聊天时都抽得到，
     存完就是聊天可用的主字卡；同句由 XZ.addCards 去重。
     2027-01-02 用户：「【提问】功能，历史记录里的答案无法收入字卡库用作字卡，
     要可以由用户自由选择」——历史记录里把一条/一题的答案摊成句子，逐句勾选再存：
     选项（单选/多选/排序，含被答题改成文字的原题）＋ 文字题里的字卡/答句/自己写的话。 */
  var BANK_CARD_GROUP = '题库答案';
  /* 原题本来是单选/多选，被答题换题型改成文字题后 opts 仍留着（0.4.63）——
     存字卡按原题型认，别让历史里那种题漏掉；排序/评分/文字题不认。 */
  function cardOrigType(x) {
    var t = (x && x.changed && x.fromType) ? x.fromType : (x && x.type);
    return (t === 'choice' || t === 'multi') ? t : '';
  }
  function cardableItem(x) {
    if (!cardOrigType(x)) return false;
    return (x.opts || []).some(function (o) { return !!poolText(o); });
  }
  function bankCardable(it) { return cardableItem(it); }
  /* 新建「题库答案」组时顺手挂进当前公用抽屉（active；同时档也一样，只跟当前这只）：
     自定义抽屉下新组默认不在任何抽屉里，不挂进去聊天就抽不到这些答案。 */
  function askCardDrawerJoin(gid) {
    if (!gid || !XZ.drawerCfg || !XZ.touch) return;
    var cfg;
    try { cfg = XZ.drawerCfg('public'); } catch (e) { return; }
    if (!cfg || !cfg.list) return;
    /* 只挂当前抽屉（2026-12-31 二改：同时档不再往所有开着抽屉里撒）。 */
    var cur = cfg.list.filter(function (d) { return d && d.id === cfg.active; })[0];
    if (!cur || cur.all) return;
    if (!Array.isArray(cur.groups)) cur.groups = [];
    if (cur.groups.indexOf(gid) < 0) { cur.groups.push(gid); XZ.touch(); }
  }
  function askCardGroup() {
    if (!XZ.groups || !XZ.addCards) return null;
    var g = null;
    XZ.groups().forEach(function (x) {
      if (!g && x && x.name === BANK_CARD_GROUP && x.category === '主字卡' && x.scope === 'public') g = x;
    });
    if (!g && XZ.newGroup) {
      g = XZ.newGroup({ name: BANK_CARD_GROUP, category: '主字卡', scope: 'public' });
      if (g) askCardDrawerJoin(g.id);
    }
    return g || null;
  }
  /* opts → 公用主字卡组「题库答案」：同批里先按原文去重，跨批由 XZ.addCards 去重。 */
  function optsToCards(opts) {
    var picks = [], seen = {};
    (opts || []).forEach(function (o) {
      var t = poolText(o);
      if (t && !seen[t]) { seen[t] = 1; picks.push(t); }
    });
    if (!picks.length) return { ok: false, why: 'empty' };
    var g = askCardGroup();
    if (!g) return { ok: false, why: 'nogroup' };
    var added = XZ.addCards(g.id, picks);
    XZ.touch();
    return { ok: true, group: g, added: added, dup: picks.length - added, total: picks.length };
  }
  function pickOptsOf(opts, optIdx) {
    var arr = opts || [];
    if (optIdx === undefined || optIdx === null) return arr.slice();
    var idxs = Array.isArray(optIdx) ? optIdx : [optIdx];
    return idxs.map(function (i) { return arr[Number(i)]; });
  }
  function cardSaveToast(r) {
    if (!r || !r.ok) {
      XZ.toast(r && r.why === 'type' ? '这一题还没有能存成字卡的答案'
        : r && r.why === 'none' ? '先勾选要存的答案'
        : r && r.why === 'empty' ? '这道题还没有答案'
        : '没存进去，再试一次');
      return;
    }
    if (r.added) {
      XZ.toast('已存进字卡库「' + BANK_CARD_GROUP + '」· 新增 ' + r.added + ' 句' +
        (r.dup ? '（' + r.dup + ' 句已有）' : ''));
    } else {
      XZ.toast('已经在字卡库「' + BANK_CARD_GROUP + '」里了');
    }
  }
  function bankToCards(cid, id, optIdx) {
    cid = cid || XZ.contactId();
    var hit = null;
    askBankOf(cid).items.forEach(function (it) { if (!hit && it.id === id) hit = it; });
    if (!hit) return { ok: false, why: 'bad' };
    if (!bankCardable(hit)) return { ok: false, why: 'type' };
    return optsToCards(pickOptsOf(hit.opts, optIdx));
  }
  function cardMsgById(cid, mid) {
    var ms = (XZ.chat ? XZ.chat(cid) : null) || {};
    var arr = ms.msgs || [], hit = null;
    for (var i = 0; i < arr.length; i++) if (arr[i] && arr[i].id === mid) { hit = arr[i]; break; }
    return hit;
  }
  /* ---------- 提问记录里的答案 → 字卡库：逐句可勾选（2027-01-02） ----------
     把一条记录（key＝m.id 或 mid#qi）里所有能当字卡的文字摊平成候选句子：
       · 选项：单选/多选/排序，含被答题换题型改成文字题后仍留着的原选项；
         选中的那句标「TA 选的 / 你选的」，排序题标「第 N 名」；
       · 文字题：TA 抽的字卡（parts）／TA 在问卷里答的那句；我问 TA 的反问就是我写的
         那句，按换行和句末标点拆成一句一句。
     句面按原文去重；存进公用主字卡组「题库答案」。 */
  function splitCardLines(s) {
    var raw = String(s == null ? '' : s).replace(/\r/g, '');
    if (!raw.trim()) return [];
    var out = [];
    raw.split(/[\n]+|[。！？!?；;]+/).forEach(function (p) {
      var t = poolText(p);
      if (t && out.indexOf(t) < 0) out.push(t);
    });
    if (!out.length) { var w = poolText(raw); if (w) out.push(w); }
    return out;
  }
  function histCardItemsOf(q, o) {
    var out = [], seen = {};
    function add(raw, tag) {
      var t = poolText(raw);
      if (!t || seen[t]) return;
      seen[t] = 1;
      out.push({ t: t, tag: tag || '' });
    }
    o = o || {};
    var mine = !!o.mine;   /* 我是答题人（TA 问我的 / TA 出的问卷） */
    var type = (q && q.type) || 'choice';
    var opts = (q && Array.isArray(q.opts)) ? q.opts : [];
    var picked = [];
    function addPick(v) {
      if (Array.isArray(v)) { v.forEach(addPick); return; }
      var n = Number(v);
      if (Number.isInteger(n) && n >= 0 && picked.indexOf(n) < 0) picked.push(n);
    }
    addPick(o.pickIdx); addPick(o.picksIdx);
    var order = Array.isArray(o.order) ? o.order : [];
    if (opts.length) {
      opts.forEach(function (raw, i) {
        var t = poolText(raw);
        if (!t) return;
        var tag = '选项';
        var rk = order.indexOf(i);
        if (rk >= 0) tag = '第 ' + (rk + 1) + ' 名';
        else if (picked.indexOf(i) >= 0) {
          tag = mine ? (type === 'multi' ? '你勾的' : '你选的')
            : (type === 'multi' ? 'TA 勾的' : 'TA 选的');
        }
        add(t, tag);
      });
    }
    if (type === 'text' || (q && q.changed === 'text')) {
      if (mine) {
        splitCardLines(o.myText || o.ansText || '').forEach(function (t) { add(t, '你写的'); });
      } else if (Array.isArray(o.parts) && o.parts.length) {
        o.parts.forEach(function (p) { add(p, 'TA 抽的字卡'); });
      } else {
        splitCardLines(o.ansText || '').forEach(function (t) { add(t, 'TA 答的'); });
      }
    }
    return out;
  }
  function askCardOpts(a) {
    return {
      mine: !!(a && a.by === 'ta'),
      pickIdx: a && a.pickIdx,
      picksIdx: a && a.picksIdx,
      order: a && a.order,
      parts: a && a.parts,
      myText: a && a.myText,
      ansText: ''
    };
  }
  function surveyCardOpts(q, ans, by) {
    var a = (ans && typeof ans === 'object') ? ans : {};
    return {
      mine: !!by,
      pickIdx: a.idx,
      order: a.order,
      parts: a.parts,
      myText: a.text,
      ansText: a.text
    };
  }
  function histCardItems(cid, key) {
    cid = cid || XZ.contactId();
    var out = [], seen = {};
    function merge(list) {
      (list || []).forEach(function (it) {
        if (seen[it.t]) return;
        seen[it.t] = 1;
        out.push({ t: it.t, tag: it.tag || '' });
      });
    }
    var qk = splitQKey(key);
    if (qk) {
      var qm = cardMsgById(cid, qk.mid);
      var qs = surveyOf(qm);
      var q = qs && (qs.qs || [])[qk.qi];
      if (!q) return null;
      merge(histCardItemsOf(q, surveyCardOpts(q, (qs.answers || [])[qk.qi] || null, qs.by === 'ta')));
      return out;
    }
    var m = cardMsgById(cid, key);
    if (!m) return null;
    var sv = surveyOf(m);
    if (sv) {
      (sv.qs || []).forEach(function (qq, i) {
        merge(histCardItemsOf(qq, surveyCardOpts(qq, (sv.answers || [])[i] || null, sv.by === 'ta')));
      });
      return out;
    }
    var a = askOf(m);
    if (!a) return null;
    merge(histCardItemsOf(a, askCardOpts(a)));
    return out;
  }
  /* texts 不给＝候选全存；给了＝只存这些（字符串句面或候选下标）。 */
  function histSaveCards(cid, key, texts) {
    cid = cid || XZ.contactId();
    var items = histCardItems(cid, key);
    if (!items) return { ok: false, why: 'bad' };
    if (!items.length) return { ok: false, why: 'type' };
    var picks = [];
    if (texts === undefined || texts === null) {
      items.forEach(function (it) { picks.push(it.t); });
    } else {
      var arr = Array.isArray(texts) ? texts : [texts];
      arr.forEach(function (v) {
        if (typeof v === 'number' && items[v]) picks.push(items[v].t);
        else {
          var s = poolText(v);
          if (s) picks.push(s);
        }
      });
    }
    if (!picks.length) return { ok: false, why: 'none' };
    return optsToCards(picks);
  }
  /* 历史记录 → 字卡库：key 可为 m.id（单题，或整份问卷＝里面所有答案）
     或 m.id#qi（问卷里的某一题）；optIdx 给了＝只取原选项的下标（老口径），
     不给＝全部能当字卡的候选句子（含文字答句）。 */
  function histToCards(cid, key, optIdx) {
    cid = cid || XZ.contactId();
    if (optIdx === undefined || optIdx === null) return histSaveCards(cid, key);
    var qk = splitQKey(key);
    if (qk) {
      var qm = cardMsgById(cid, qk.mid);
      var qs = surveyOf(qm);
      var q = qs && (qs.qs || [])[qk.qi];
      if (!q) return { ok: false, why: 'bad' };
      if (!cardableItem(q)) return { ok: false, why: 'type' };
      return optsToCards(pickOptsOf(q.opts, optIdx));
    }
    var m = cardMsgById(cid, key);
    if (!m) return { ok: false, why: 'bad' };
    var sv = surveyOf(m);
    if (sv) {
      var all = [];
      (sv.qs || []).forEach(function (q) {
        if (!cardableItem(q)) return;
        (q.opts || []).forEach(function (o) { all.push(o); });
      });
      if (!all.length) return { ok: false, why: 'type' };
      return optsToCards(all);
    }
    var a = askOf(m);
    if (!a) return { ok: false, why: 'bad' };
    if (!cardableItem(a)) return { ok: false, why: 'type' };
    return optsToCards(pickOptsOf(a.opts, optIdx));
  }
  function bankPermSet(id, cid, on) {
    cid = cid || XZ.contactId();
    var bank = askBankOf(cid);
    var hit = null;
    bank.items.forEach(function (it) { if (!hit && it.id === id) hit = it; });
    if (!hit) return false;
    if (on) hit.perms[cid] = true;
    else delete hit.perms[cid];
    bankSave(cid, bank);
    return true;
  }
  function bankHas(cid, text) {
    var key = bankNormText(text).toLowerCase();
    if (!key) return false;
    return askBankOf(cid).items.some(function (it) { return it.text.toLowerCase() === key; });
  }
  function bankFind(cid, text) {
    var key = bankNormText(text).toLowerCase();
    if (!key) return null;
    var hit = null;
    askBankOf(cid).items.forEach(function (it) {
      if (!hit && it.text.toLowerCase() === key) hit = it;
    });
    return hit;
  }
  function bankGroupById(cid, id) {
    var hit = null;
    askBankOf(cid).groups.forEach(function (g) { if (!hit && g.id === id) hit = g; });
    return hit;
  }
  function bankAdd(cid, raw) {
    cid = cid || XZ.contactId();
    var it = bankNormItem(raw);
    if (!it) return { ok: false, why: 'bad' };
    var bank = askBankOf(cid);
    if (bank.items.length >= BANK_MAX) return { ok: false, why: 'full' };
    var dup = null;
    bank.items.forEach(function (x) {
      if (!dup && x.text.toLowerCase() === it.text.toLowerCase()) dup = x;
    });
    /* 重题不再新建：但「在谁那儿问过、收进过」要并进权限——
       默认口径就是「在哪个会话问的，就算谁的权限」。 */
    if (dup) {
      if (!dup.perms[cid]) {
        dup.perms[cid] = true;
        bankSave(cid, bank);
      }
      return { ok: false, why: 'dup', item: dup };
    }
    if (it.gid && !bank.groups.some(function (g) { return g.id === it.gid; })) it.gid = '';
    it.id = 'qb' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    it.at = Date.now();
    if (!Object.keys(it.perms).length) {
      var cc = XZ.contact ? XZ.contact(cid) : null;
      if (!cc || cc.kind !== 'group') it.perms[cid] = true;
    }
    bank.items.push(it);
    bankSave(cid, bank);
    return { ok: true, item: it };
  }
  function bankSet(cid, id, patch) {
    var bank = askBankOf(cid);
    var hit = null;
    bank.items.forEach(function (it) { if (!hit && it.id === id) hit = it; });
    if (!hit) return null;
    var merged = bankNormItem(Object.assign({}, hit, patch || {}, { id: hit.id }));
    if (!merged) return null;
    if (merged.gid && !bank.groups.some(function (g) { return g.id === merged.gid; })) merged.gid = '';
    bank.items = bank.items.map(function (it) { return it.id === id ? merged : it; });
    bankSave(cid, bank);
    return merged;
  }
  function bankDel(cid, id) {
    var bank = askBankOf(cid);
    var before = bank.items.length;
    bank.items = bank.items.filter(function (it) { return it.id !== id; });
    if (bank.items.length === before) return false;
    /* 题库这一份删了：把**所有联系人**历史源上的 bankId 一并摘掉，历史那条恢复
       可勾（backOn 仍是 false，需要用户再勾一次；不会无声回到池子）。
       共享库之后必须扫全部聊天，只扫当前这位会把别位的「已进题库」留成死链。 */
    (XZ.contacts ? XZ.contacts() : []).forEach(function (c) {
      ((XZ.chat(c.id) || {}).msgs || []).forEach(function (m) {
        if (!m) return;
        if (m.ask && m.ask.bankId === id) delete m.ask.bankId;
        var ss = surveyOf(m);
        if (ss && Array.isArray(ss.qs)) {
          ss.qs.forEach(function (q) { if (q && q.bankId === id) delete q.bankId; });
        }
      });
    });
    bankSave(cid, bank);
    return true;
  }
  function bankMark(cid, id, on) {
    return !!bankSet(cid, id, { on: !!on });
  }
  function bankGroupAdd(cid, name) {
    var v = poolText(name).slice(0, 12);
    if (!v) return { ok: false, why: 'empty' };
    var bank = askBankOf(cid);
    if (bank.groups.length >= BANK_GROUP_MAX) return { ok: false, why: 'full' };
    if (bank.groups.some(function (g) { return g.name === v; })) return { ok: false, why: 'dup' };
    var g = { id: 'qg' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4), name: v, at: Date.now() };
    bank.groups.push(g);
    bankSave(cid, bank);
    return { ok: true, group: g };
  }
  function bankGroupRename(cid, id, name) {
    var v = poolText(name).slice(0, 12);
    var bank = askBankOf(cid);
    var hit = null;
    bank.groups.forEach(function (g) { if (!hit && g.id === id) hit = g; });
    if (!hit || !v) return false;
    if (bank.groups.some(function (g) { return g.id !== id && g.name === v; })) return false;
    hit.name = v;
    bankSave(cid, bank);
    return true;
  }
  function bankGroupDel(cid, id) {
    var bank = askBankOf(cid);
    var before = bank.groups.length;
    bank.groups = bank.groups.filter(function (g) { return g.id !== id; });
    if (bank.groups.length === before) return false;
    bank.items.forEach(function (it) { if (it.gid === id) it.gid = ''; });
    bankSave(cid, bank);
    return true;
  }
  function bankImport(cid, list, from) {
    var added = 0, dup = 0;
    (Array.isArray(list) ? list : []).forEach(function (x) {
      var r = bankAdd(cid, Object.assign({}, x, { from: from || x.from || 'manual' }));
      if (r.ok) added++;
      else if (r.why === 'dup') dup++;
    });
    return { added: added, dup: dup };
  }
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

  function render(m, ro) {
    var a = askOf(m);
    if (!a) return '';
    var mine = a.by === 'ta';   /* TA 问我的（反问卡） */
    var done = a.status === 'answered' && !a.noAns && !a.refused && !a.myRefused;
    var multi = a.type === 'multi';
    var type = a.type || 'choice';
    var waiting = !a.status || a.status === 'waiting';
    var st = mine
      ? (waiting ? '等你答' : (a.myRefused ? '已拒答' : (done ? '已答' : '没答')))
      : (a.refused ? '拒答' : (a.noAns ? '没抽到' : (done ? '已答' : '还在挑')));
    /* 可点作答：只有 TA 的卡、还在等、且不是历史页里那份只读副本。 */
    var pickable = mine && waiting && !ro &&
      (type === 'choice' || type === 'multi' || type === 'seq' || type === 'sat');

    var html = '<div class="msg-bubble askc' + (a.status === 'answered' ? ' answered' : '') +
      (a.noAns ? ' noans' : '') + (mine ? ' is-back' : '') + '" data-t="' + XZ.esc(type) + '">';

    /* 卷头：一枚「问」小印 ＋ 题型（等宽小字）＋ 右侧状态。
       题型用**真文本节点**、不走 CSS ::before——那是可见的字，繁体档要跟着转
       （lang.js 的观察器只盖 DOM 文本，盖不到 CSS content）。
       两边格式统一（2026-12-04）：我发的写「提问 · 单选」，TA 问回来的写
       「反问 · 单选」——同一副卷头，用户一眼分得出是谁问的。 */
    html += '<div class="askc-hd"><span class="askc-tag" aria-hidden="true">问</span>' +
      '<span class="askc-type">' + (mine ? '反问 · ' : '提问 · ') + TYPE_LABEL[type] + '</span>' +
      (a.changed ? '<span class="askc-chg" title="TA 换过题型">改问</span>' : '') +
      '<span class="askc-st">' + st + '</span></div>';
    html += '<p class="askc-q">' + XZ.esc(m.text || '') + '</p>';
    /* 换过题型就在题面下说清来路：不然「多选怎么只剩单选」「选项去哪了」没人解释。 */
    if (a.changed) {
      var chgRng = a.changed === 'multi' ? multiRangeText(a) : '';
      html += '<div class="askc-chgline">' + tw(
        a.changed === 'text'
          ? '原题是' + (TYPE_LABEL[a.fromType] || '选择题') + '，TA 改成了文字题'
          : a.changed === 'sat'
            ? '原题是' + (TYPE_LABEL[a.fromType] || '选择题') + '，TA 改成了评分'
            : a.changed === 'multi'
              ? '原题是单选，TA 改成了多选' + (chgRng ? '（随机定 ' + chgRng + ' 个）' : '')
              : '原题是多选，TA 收成了单选'
      ) + '</div>';
    }

    /* 题目配图：一排小方图（不抢题面的位置） */
    var qi = a.imgs || [];
    if (qi.length) {
      html += '<div class="askc-imgs">' + qi.map(function (o) {
        return imgHTML(o, 'askc-qi', '配图');
      }).join('') + '</div>';
    }

    /* 评分（2026-12-06 重做；2026-12-20 满分可设 5~100）：
       · TA 问我：满分 ≤10 摆评分格、点一格就答；满分 >10 摆滑杆＋「就这个分」；
       · TA 答我的 / 已经答过：一张评分单——大分数＋评语印＋五档评语，
         走过的那一档淡淡压深；大分数后面写 /满分。 */
    if (type === 'sat') {
      var satMax = satMaxOf(a);
      var satN = satScoreOf(a);
      var satTs = satTiers(satMax);
      var satLegend = '<div class="askc-rate-legend">' +
        satTs.map(function (t) { return '<span>' + XZ.esc(t[2]) + '</span>'; }).join('') +
        '</div>';
      if (mine && waiting && !ro) {
        if (satMax <= 10) {
          html += '<div class="askc-sat tap"><div class="askc-sat-nums">';
          for (var sg = 0; sg < satTs.length; sg++) {
            html += '<span class="askc-rate-grp">';
            for (var s10 = satTs[sg][0]; s10 <= satTs[sg][1]; s10++) {
              html += '<button type="button" class="askc-sat-n" data-ask-pick="' + (s10 - 1) + '"' +
                ' aria-label="评 ' + s10 + ' 分">' + s10 + '</button>';
            }
            html += '</span>';
          }
          html += '</div>' + satLegend + '</div>';
        } else {
          html += '<div class="askc-sat askc-sat-slide tap">' +
            '<div class="askc-sat-big"><b data-ask-satval>1</b><span>/' + satMax + '</span></div>' +
            '<input class="askc-sat-range" type="range" min="1" max="' + satMax + '" step="1" value="1"' +
            ' data-ask-satrange aria-label="评分 1 到 ' + satMax + ' 分">' +
            '<div class="askc-sat-ends"><span>1</span><span>' + satMax + '</span></div>' +
            satLegend +
            '<button type="button" class="askc-ok" data-ask-satgo>就这个分</button>' +
            '</div>';
        }
      } else if (mine && waiting) {
        html += '<div class="askc-note">去聊天里回答 TA</div>';
      } else if (a.myRefused) {
        html += '<div class="askc-slot empty"><span class="askc-draw-lbl">你拒绝了回答</span></div>';
      } else if (a.refused) {
        html += '<div class="askc-slot empty"><span class="askc-draw-lbl">TA 拒绝了回答</span></div>';
      } else if (waiting) {
        html += '<div class="askc-slot"><span class="askc-draw-lbl">TA 还在评分</span>' +
          '<span class="askc-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>';
      } else if (done && satN) {
        html += '<div class="askc-draw askc-satdraw">' +
          '<div class="askc-draw-hd"><span class="askc-draw-lbl">' +
          (mine ? '你打了分' : 'TA 打了分') + '</span>' +
          '<span class="askc-seal" aria-hidden="true">评</span></div>' +
          '<div class="askc-score"><b>' + satN + '</b><span>/' + satMax + '</span></div>' +
          '<div class="askc-gradebar" role="img" aria-label="评语档位">' +
          satTs.map(function (t) {
            return '<span class="askc-grade-chip' +
              (satN >= t[0] && satN <= t[1] ? ' on' : '') + '">' +
              XZ.esc(t[2]) + '</span>';
          }).join('') + '</div></div>';
      } else {
        html += '<div class="askc-slot empty"><span class="askc-draw-lbl">这次没评分</span></div>';
      }
    }

    /* 选择题：选项一行一个（文字与图并成一行）。
       排序题答完不摆在这儿——答案就是那一叠卡的顺序，直接摆进下面那张抽出来的卡里
       （题面再摊一遍＝同一份字写两遍，卡会高出一百多像素）。 */
    var seqOd = (type === 'seq' && done) ? (a.order || []) : null;
    /* TA 问我排序题：选项点一下按「第 1 名→最后」入列，再点一下撤掉。
       半成品顺序先存 a.order，点「排好了」才落 answered（与多选「就这些」同口径）。 */
    var seqUi = !!(mine && type === 'seq' && waiting && !ro);
    if (type !== 'text' && type !== 'sat' && !seqOd) {
      var n = optCount(a);
      if (seqUi) {
        var od0 = Array.isArray(a.order) ? a.order : [];
        html += '<div class="askc-opts tap seq">';
        for (var si = 0; si < n; si++) {
          var stxt = (a.opts || [])[si] || '';
          var sim = (a.optImgs || [])[si];
          var srank = od0.indexOf(si);
          html += '<button type="button" class="askc-opt is-tap seq' + (srank >= 0 ? ' on' : '') + '"' +
            ' data-ask-ord="' + si + '">' +
            '<span class="askc-no">' + (srank >= 0 ? (srank + 1) : (si + 1)) + '</span>' +
            '<span class="askc-main">' + imgHTML(sim, 'askc-oi', '答案配图') +
            (stxt ? '<span class="askc-t">' + XZ.esc(stxt) + '</span>' : '') + '</span>' +
            '<span class="askc-tick" aria-hidden="true"></span></button>';
        }
        html += '</div>';
        html += '<div class="askc-seq-hint">按顺序点：第 1 名先点，再点一下取消</div>' +
          '<button type="button" class="askc-ok" data-ask-seqdone' +
          (od0.length < n ? ' disabled' : '') + '>排好了</button>' +
          (od0.length ? '<button type="button" class="askc-seq-clear" data-ask-seqclear>重排</button>' : '');
      } else {
        var on = {};
        if (done && multi) (a.picksIdx || []).forEach(function (i) { on[i] = 1; });
        else if (done && Number.isInteger(a.pickIdx)) on[a.pickIdx] = 1;
        html += '<div class="askc-opts' + (done ? ' done' : '') + (pickable ? ' tap' : '') + '">';
        for (var i = 0; i < n; i++) {
          var txt = (a.opts || [])[i] || '';
          var im = (a.optImgs || [])[i];
          var mark = done && on[i];
          var attrs = pickable
            ? (multi ? ' data-ask-toggle="' + i + '"' : ' data-ask-pick="' + i + '"') : '';
          html += (pickable ? '<button type="button"' + attrs : '<div') +
            ' class="askc-opt' + (mark ? ' on' : '') + (pickable ? ' is-tap' : '') + '">' +
            '<span class="askc-no">' + (i + 1) + '</span>' +
            '<span class="askc-main">' + imgHTML(im, 'askc-oi', '答案配图') +
            (txt ? '<span class="askc-t">' + XZ.esc(txt) + '</span>' : '') + '</span>' +
            '<span class="askc-tick" aria-hidden="true"></span>' +
            (pickable ? '</button>' : '</div>');
        }
        html += '</div>';
        if (pickable && multi) {
          html += '<button type="button" class="askc-ok" data-ask-ok disabled>就这些</button>';
        }
      }
    }

    /* ---- 反问 · 文字题：卡里给一个输入框（第四轮） ---- */
    if (type === 'sat') {
      /* 评分已在上面整段画完（刻度尺 / 评分单），这里不再叠「TA 还在挑」那套。 */
    } else if (mine && type === 'text') {
      if (waiting) {
        if (!ro) {
          var dft = textDrafts[m.id] || '';
          html += '<div class="askc-write">' +
            '<textarea class="askc-ta" data-ask-text="' + XZ.esc(m.id) + '" rows="2"' +
            ' placeholder="写一句回答 TA">' + XZ.esc(dft) + '</textarea>' +
            '<button type="button" class="askc-ok" data-ask-send="' + XZ.esc(m.id) + '"' +
            (dft.trim() ? '' : ' disabled') + '>答</button>' +
            '</div>';
        } else {
          html += '<div class="askc-note">去聊天里回答 TA</div>';
        }
      } else if (a.myRefused) {
        html += '<div class="askc-slot empty"><span class="askc-draw-lbl">你拒绝了回答</span></div>';
      } else if (done) {
        html += '<div class="askc-draw"><div class="askc-draw-hd">' +
          '<span class="askc-draw-lbl">你写的</span>' +
          '<span class="askc-seal" aria-hidden="true">答</span>' +
          '<span class="askc-draw-no">字</span></div>' +
          '<p class="askc-draw-t">' + XZ.esc(a.myText || '') + '</p></div>';
      }
    /* ---- TA 抽出来的那一张 ---- */
    } else if (waiting) {
      if (mine) {
        /* 反问卡还在等我答：不摆「TA 还在挑」那套（那张卡此时是空的），
           换一句「怎么答」的说明——选项本身就是按钮。排序题自己的提示
           已经在选项下面，不叠第二句。 */
        if (type !== 'seq') {
          html += '<div class="askc-note">' + (pickable
            ? (multi ? '勾好以后点「就这些」' : '点一个选项回答 TA')
            : '去聊天里回答 TA') + '</div>';
        }
      } else {
        html += '<div class="askc-slot"><span class="askc-draw-lbl">TA 还在挑</span>' +
          '<span class="askc-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>';
      }
    } else if (a.refused) {
      html += '<div class="askc-slot empty"><span class="askc-draw-lbl">TA 拒绝了回答</span></div>';
    } else if (a.myRefused) {
      html += '<div class="askc-slot empty"><span class="askc-draw-lbl">你拒绝了回答</span></div>';
    } else if (a.noAns) {
      html += '<div class="askc-slot empty"><span class="askc-draw-lbl">这次没抽出来</span></div>';
    } else if (seqOd) {
      /* 排序题：抽出来的是一叠**摆好了**的卡（第 1 名在最上） */
      html += '<div class="askc-draw seq">' +
        '<div class="askc-draw-hd"><span class="askc-draw-lbl">' + (mine ? '你排的序' : '按顺序摆好') + '</span>' +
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
        var lbl = mine
          ? (picks.length > 1 ? '你勾的 ' + picks.length + ' 项' : '你选的')
          : type === 'text'
            ? '从字卡库抽的' + (picks.length > 1 ? ' ' + picks.length + ' 张' : '')
            /* 单选题/多选题的答案是「选」出来的，不是抽出来的：
               卷面上写「TA 选的 / TA 勾的」，与反问卡那句「你选的」对称。
               只有文字题才是真从字卡库「抽」的，保留「从字卡库抽的」。 */
            : (picks.length > 1 ? 'TA 勾的 ' + picks.length + ' 项' : 'TA 选的');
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
      html += '<div class="askc-note">' + tw(mine
        ? '你排好了 ' + seqOd.length + ' 张'
        : 'TA 排的序 · ' + seqOd.length + ' 张都摆好了') + '</div>';
    }
    /* 2027-01-02 用户：「并且联系人反问时，用户应该也可以点击拒绝回答」。
       TA 的题卡还在等我答时给一枚「拒绝回答」；点了落 myRefused，卡面写「你拒绝了回答」。 */
    if (mine && waiting && !ro) {
      html += '<div class="askc-refuse-row">' +
        '<button type="button" class="askc-refuse" data-ask-refuse="' + XZ.esc(m.id) + '">拒绝回答</button></div>';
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

  /* 判答：单选抽一个、多选在 pickMin~pickMax 区间里随机抽几个（老卡没有 pickMin 按 2 起）、
     文字题从字卡池按题目设的区间抽。选项数走 optCount——只配图、不写字的那些行同样是选项。 */
  function judge(m, cid) {
    if (XZ.featOn && !XZ.featOn('ask', cid || XZ.contactId())) return;
    var a = askOf(m);
    if (!a || a.status !== 'waiting') return;
    if (a.by === 'ta') return;   /* TA 问我的卡等我答，不走 TA 的作答链 */
    var jc = cid || XZ.contactId();
    /* TA 拒答（2027-01-02）：先掷这一下，中了就整张卡拒答、不改题型也不抽答案。
       题卡上勾了「禁止 TA 拒绝回答」（ask.noRefuse）的那一题不掷。
       自动化量具里默认不掷（与 maybeEchoBack 同一条口径），量具要量这条链时置
       window.__xzAskRefuseForce = true。 */
    var wdRef = typeof navigator !== 'undefined' && navigator.webdriver && !window.__xzAskRefuseForce;
    var rp = refusePct(jc);
    if (!a.noRefuse && rp > 0 && !wdRef && Math.random() * 100 < rp) {
      a.status = 'answered';
      a.refused = true;
      a.noAns = false;
      if (XZ.cxMarkAnswered) XZ.cxMarkAnswered(jc, m);
      XZ.touch();
      if (XZ.view === 'chuanxun') {
        XZ.notifyFor('chuanxun', {
          title: XZ.contactName(jc),
          body: tw('TA 拒绝了回答'),
          src: 'ask',
          uid: 'ask:' + jc,
          cid: jc,
          action: function () { XZ.notify.openChat(jc); }
        });
      } else {
        XZ.notify.send({
          title: XZ.contactName(jc),
          body: tw('TA 拒绝了回答'),
          src: 'ask',
          uid: 'ask:' + jc,
          cid: jc,
          action: function () { XZ.notify.openChat(jc); }
        });
      }
      return;
    }
    /* 答题时换题型（2026-12-24）：你发的单选题 / 多选题，TA 作答前按概率换成
       文字题 / 多选 / 单选来答；换过就在卡上记 fromType/changed。
       题卡勾了「禁止 TA 换题型」（ask.noChg）的那一题由 ansTypeApply 直接跳过。 */
    ansTypeApply(a, jc);
    a.status = 'answered';

    if (a.type === 'text') {
      var pool = XZ.pool('main', cid, cid);
      if (!pool.length) { a.noAns = true; a.parts = []; }
      else {
        var bag = pool.slice();
        var tr = textRangeOf(a);
        var lo = Math.min(tr.min, bag.length);
        var hi = Math.max(lo, Math.min(tr.max, bag.length));
        var want = lo + Math.floor(Math.random() * (hi - lo + 1));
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
        var lo = Math.max(2, Math.min(Number(a.pickMin) || 2, total));
        var hi = Math.max(lo, Math.min(Number(a.pickMax) || lo, total));
        var n = lo + Math.floor(Math.random() * (hi - lo + 1));   /* lo..hi */
        var take = [];
        var bag2 = [];
        for (var q = 0; q < total; q++) bag2.push(q);
        var wantN = Math.min(n, total);
        for (var j = 0; j < wantN; j++) {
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
    } else if (a.type === 'sat') {
      /* 评分：TA 在 1~满分 之间随机打一个分（pickIdx 存 0-based，显示 +1）。
         满分跟着这一题的 satMax 走（老卡没有这格按 10）。 */
      a.pickIdx = Math.floor(Math.random() * satMaxOf(a));
      a.picksIdx = null;
    } else {
      var cnt = optCount(a);
      a.pickIdx = cnt ? Math.floor(Math.random() * cnt) : -1;
      if (a.pickIdx < 0) a.noAns = true;
    }

    /* 题卡答复也是这一位的一次真实回复：先结清聊天页还在等的普通回复轮，
       否则会出现「答案已显示 → 对方已读不回 → 又补一句普通气泡」。 */
    if (XZ.cxMarkAnswered) XZ.cxMarkAnswered(jc, m);
    /* 反问（2026-12-04）：答完这一题，按概率把一道题问回来。
       第六轮起先掷「出一份问卷」，没中再掷单题；两个都守一次只挂一张。
       放在「结清回复轮」之后、通知之前——同一拍里连人带卡一起落，刷新也不会只丢一半。 */
    var backSurvey = maybeAskSurvey(jc, 'ask');
    var back = backSurvey ? null : maybeAskBack(jc, m);
    XZ.touch();
    /* 人在别的页面：给一声，别让答案悄悄落下来 */
    var o = {
      title: XZ.contactName(cid || XZ.contactId()),
      body: (a.type === 'text'
        ? (a.parts && a.parts.length
            ? (XZ.joinCards ? XZ.joinCards(a.parts) : a.parts.join(' '))
            : tw('TA 没答上来'))
        : ansText(m)) + (backSurvey ? ' · 还出了一份问卷' : (back ? ' · 还想问回你一句' : '')),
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
    if (XZ.featOn && !XZ.featOn('ask', cid || XZ.contactId())) return;
    var a = askOf(m);
    if (!a || a.status !== 'waiting') return;
    if (a.by === 'ta') return;   /* 反问卡等我答，没有「到点 TA 作答」这回事 */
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
    if (XZ.featOn && !XZ.featOn('ask', XZ.contactId())) return;
    var chats = XZ.data.chats || {};
    Object.keys(chats).forEach(function (cid) {
      var ms = (chats[cid] && chats[cid].msgs) || [];
      ms.forEach(function (m) {
        if (!m || m.kind !== 'ask' || !waiting(m)) return;
        if (m.ask.by === 'ta') return;   /* TA 反问的卡永远等我答，不补答 */
        if (!m.ask.dueAt) { arm(m, cid); return; }
        if (Date.now() >= m.ask.dueAt) judge(m, cid);
        else arm(m, cid);
      });
    });
  }

  /* ---------------- 出题面板 ---------------- */
  function parseOpts(text) {
    return String(text || '').split(/\r?\n/).map(function (s) { return s.trim(); })
      .filter(Boolean);
  }

  /* 配图缩略图：面板里现画（预览地址在内存里），卡上另走钥匙。
     条子末尾挂一枚「清空」：逐张点 × 在配了七八张时太费手（2026-12-11
     用户「答案添加了配图，无法批量删除」）。它由条子容器上的事件委托接住。 */
  function thumbsHTML(list) {
    if (!list.length) return '';
    return list.map(function (o, i) {
      return '<span class="ask-th">' +
        '<img src="' + XZ.esc(o.src || '') + '" alt="配图 ' + (i + 1) + '">' +
        '<button class="ask-th-x" type="button" data-i="' + i + '" aria-label="删掉这张配图">×</button>' +
        '</span>';
    }).join('') +
      '<button class="ask-th-clear" type="button" data-thclear="1" aria-label="清空这些配图">清空</button>';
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

  /* ---------------- 提问设置（独立【设置】页，2027-01-02） ----------------
     用户：「提问功能没有设计一个单独的【设置】按钮和里面的功能」「相关概率要显示在设置里」。
     一页集中显示并按当前联系人写入所有提问概率（与提问记录页「设置」、回复设置「TA 反问我」
     写同一格）：
       · TA 拒答概率（askRefusePct，出厂 2%）；
       · 答题换题型（askAnsTypes）与四格概率；
       · 反问换题型（askTypes）与三格概率；
       · TA 反问我（askBackPct / 问卷 / 发出时 / 闲聊时）；
       · 新题默认两枚限制（本机 pref，出题面板那两枚快捷勾选）。 */
  function openSettings() {
    var cid = XZ.contactId();
    var rp = refusePct(cid);
    var ac = ansTypesCfg(cid);
    var tc = typesCfg(cid);
    var qp = XZ.askQuickPref();
    function pctRow(id, label, sub, val) {
      return '<div class="row"><span class="k">' + label + '<small>' + sub + '</small></span>' +
        '<div class="num"><input class="input" id="' + id + '" type="number" min="0" max="100" inputmode="numeric" value="' + val + '"><span>%</span></div></div>';
    }
    function swRow(id, label, sub, on) {
      return '<div class="row"><span class="k">' + label + '<small>' + sub + '</small></span>' +
        '<input type="checkbox" class="sw" id="' + id + '" role="switch" aria-label="' + label + '"' +
        (on ? ' checked' : '') + '></div>';
    }
    var body =
      '<div class="ask-set">' +
      '<p class="hint">这一页管「提问」的全部概率，按当前这位联系人各记一份；0＝从不。</p>' +
      '<div class="ask-set-h">拒绝回答</div>' +
      pctRow('askSetRefusePct', 'TA 拒答概率', '到点该 TA 答的时候先掷一次；非常小概率，0＝从不拒答', rp) +
      '<p class="hint">出厂 2%。在出题面板勾上「禁止 TA 拒绝回答」，那一题就不掷。</p>' +
      '<div class="ask-set-h">答题换题型（你问 TA）</div>' +
      swRow('askSetAnsTypeOn', '答题时换题型', '你发单选 / 多选题时，TA 作答前按概率换个题型答', ac.on) +
      pctRow('askSetAnsTypeMulti', '单选→多选', '单选题被 TA 改多选作答的概率', ac.multi) +
      pctRow('askSetAnsTypeSingle', '多选→单选', '多选题被 TA 收成单选作答的概率', ac.single) +
      pctRow('askSetAnsTypeText', '改成文字', '被 TA 改成文字题作答的概率', ac.text) +
      pctRow('askSetAnsTypeSat', '改成评分', '被 TA 改成评分题作答的概率', ac.sat) +
      '<p class="hint">在出题面板勾上「禁止 TA 换题型」，那一题就不换。</p>' +
      '<div class="ask-set-h">反问换题型（TA 问你）</div>' +
      swRow('askSetTypesOn', '反问时换题型', '每题被 TA 问回来时，可按概率换个问法', tc.on) +
      pctRow('askSetTypeText', '改成文字', '被问回来时改成文字题的概率', tc.text) +
      pctRow('askSetTypeSat', '改成评分', '被问回来时改成评分题的概率', tc.sat) +
      pctRow('askSetTypeSingle', '多选收成单选', '文字未命中时多选收成单选的优先', tc.single) +
      '<div class="ask-set-h">TA 反问我（概率）</div>' +
      pctRow('askSetBackPct', '答完题', 'TA 答完你的题后掷一次', backPct(cid)) +
      pctRow('askSetSurveyPct', '问卷', '答完抽一份 2~4 题的卷', surveyPct(cid)) +
      pctRow('askSetEchoPct', '发出时', '你发出提问时当场掷一次', echoPct(cid)) +
      pctRow('askSetChatPct', '闲聊时', 'TA 正常回完一句时掷一次', chatBackPct(cid)) +
      '<p class="hint">「TA 反问我」总开关与每题可反问的勾选在提问记录页与回复设置里；这里只调概率。</p>' +
      '<div class="ask-set-h">新题默认（出题面板）</div>' +
      swRow('askSetNoChg', '禁止 TA 换题型', '新出的题默认带上这枚限制', qp.noChg) +
      swRow('askSetNoRefuse', '禁止 TA 拒绝回答', '新出的题默认不让 TA 拒答', qp.noRefuse) +
      '<p class="hint">这两枚只是出题面板那两个快捷勾选的默认档，每张题卡也会带上出题时勾的那一档。</p>' +
      '</div>';
    XZ.sheet('提问设置 · ' + XZ.contactName(), body, function (bd) {
      function bindPct(id, get, set) {
        var el = bd.querySelector('#' + id);
        if (!el) return;
        el.addEventListener('change', function () {
          var v = set(el.value, cid);
          el.value = v !== undefined ? v : get(cid);
          if (id === 'askSetBackPct') paintAskSet();
        });
      }
      function syncDisabled() {
        var pac = bd.querySelector('#askSetAnsTypeOn');
        var ac2 = ansTypesCfg(cid);
        ['askSetAnsTypeMulti', 'askSetAnsTypeSingle', 'askSetAnsTypeText', 'askSetAnsTypeSat'].forEach(function (id) {
          var el = bd.querySelector('#' + id);
          if (el) el.disabled = !(pac ? !!pac.checked : ac2.on);
        });
        var ptc = bd.querySelector('#askSetTypesOn');
        var tc2 = typesCfg(cid);
        ['askSetTypeText', 'askSetTypeSat', 'askSetTypeSingle'].forEach(function (id) {
          var el = bd.querySelector('#' + id);
          if (el) el.disabled = !(ptc ? !!ptc.checked : tc2.on);
        });
      }
      function paintAskSet() { syncDisabled(); }
      bindPct('askSetRefusePct', XZ.askRefusePct, XZ.askRefuseSet);
      bindPct('askSetAnsTypeMulti', function (c) { return ansTypesCfg(c).multi; }, function (v, c) {
        var cur = ansTypesCfg(c);
        var next = XZ.askAnsTypesSet(c, { on: cur.on, text: cur.text, sat: cur.sat, multi: v, single: cur.single });
        return next.multi;
      });
      bindPct('askSetAnsTypeSingle', function (c) { return ansTypesCfg(c).single; }, function (v, c) {
        var cur = ansTypesCfg(c);
        var next = XZ.askAnsTypesSet(c, { on: cur.on, text: cur.text, sat: cur.sat, multi: cur.multi, single: v });
        return next.single;
      });
      bindPct('askSetAnsTypeText', function (c) { return ansTypesCfg(c).text; }, function (v, c) {
        var cur = ansTypesCfg(c);
        var next = XZ.askAnsTypesSet(c, { on: cur.on, text: v, sat: cur.sat, multi: cur.multi, single: cur.single });
        return next.text;
      });
      bindPct('askSetAnsTypeSat', function (c) { return ansTypesCfg(c).sat; }, function (v, c) {
        var cur = ansTypesCfg(c);
        var next = XZ.askAnsTypesSet(c, { on: cur.on, text: cur.text, sat: v, multi: cur.multi, single: cur.single });
        return next.sat;
      });
      bindPct('askSetTypeText', function (c) { return typesCfg(c).text; }, function (v, c) {
        var cur = typesCfg(c);
        var next = XZ.askTypesSet(c, { on: cur.on, text: v, sat: cur.sat, single: cur.single });
        return next.text;
      });
      bindPct('askSetTypeSat', function (c) { return typesCfg(c).sat; }, function (v, c) {
        var cur = typesCfg(c);
        var next = XZ.askTypesSet(c, { on: cur.on, text: cur.text, sat: v, single: cur.single });
        return next.sat;
      });
      bindPct('askSetTypeSingle', function (c) { return typesCfg(c).single; }, function (v, c) {
        var cur = typesCfg(c);
        var next = XZ.askTypesSet(c, { on: cur.on, text: cur.text, sat: cur.sat, single: v });
        return next.single;
      });
      bindPct('askSetBackPct', XZ.askBackPct, XZ.askBackSet);
      bindPct('askSetSurveyPct', XZ.askSurveyPct, XZ.askSurveySet);
      bindPct('askSetEchoPct', XZ.askEchoPct, XZ.askEchoSet);
      bindPct('askSetChatPct', XZ.askChatPct, XZ.askChatSet);
      var ansOn = bd.querySelector('#askSetAnsTypeOn');
      if (ansOn) {
        ansOn.addEventListener('change', function () {
          var cur = ansTypesCfg(cid);
          XZ.askAnsTypesSet(cid, { on: !!ansOn.checked, text: cur.text, sat: cur.sat, multi: cur.multi, single: cur.single });
          paintAskSet();
        });
      }
      var typesOn = bd.querySelector('#askSetTypesOn');
      if (typesOn) {
        typesOn.addEventListener('change', function () {
          var cur = typesCfg(cid);
          XZ.askTypesSet(cid, { on: !!typesOn.checked, text: cur.text, sat: cur.sat, single: cur.single });
          paintAskSet();
        });
      }
      var noChgSw = bd.querySelector('#askSetNoChg');
      if (noChgSw) {
        noChgSw.addEventListener('change', function () {
          XZ.askQuickSet({ noChg: !!noChgSw.checked });
        });
      }
      var noRefSw = bd.querySelector('#askSetNoRefuse');
      if (noRefSw) {
        noRefSw.addEventListener('change', function () {
          XZ.askQuickSet({ noRefuse: !!noRefSw.checked });
        });
      }
      paintAskSet();
    });
  }

  function open() {
    if (XZ.featGuard && !XZ.featGuard('ask', XZ.contactId())) return;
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
      '<button type="button" data-type="sat" role="tab">评分</button>' +
      '</div>' +
      '</section>' +

      '<section class="ask-blk">' +
      '<div class="ask-blk-h"><i>02</i><b>题目</b></div>' +
      '<div class="ask-q">' +
      '<input class="ask-q-in" id="askQ" autocomplete="off" placeholder="例如：今晚吃什么？">' +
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
      '<em class="ask-sub">可一次多选，张数不限，跟题目一起发</em></button>' +
      '</section>' +

      '<section class="ask-blk" id="askOptsBox">' +
      '<div class="ask-blk-h"><i>03</i><b id="askOptsTitle">答案</b><em id="askOptsSub">一行一个，至少 2 个，TA 才有得挑</em></div>' +
      '<div id="askOptsBody">' +
      '<div class="ask-write">' +
      /* 稿纸右上角的 ×：一把擦掉整张稿纸（题目 × 同一条规矩，空了就藏） */
      '<button class="ask-x ask-x-paper" id="askOX" type="button" aria-label="清空全部答案" hidden>×</button>' +
      /* 答案＝**一行一格**（2026-11-19 用户报「答案处没有全部删除或单独删除某一行的×按钮」）：
         一整块 textarea 里行是纯文本，单删某一行没法挂控件。现在每行一格，
         行尾一枚 ×（该行有字或不止一行才露面），点掉整行；Enter 直接跳下一行。
         草稿口径不变：仍是 '\n' 连接的一串，发送端照旧 parseOpts。 */
      '<div class="ask-rows" id="askRows"></div>' +
      /* 批量导入（2026-12-04 用户「无法选择批量导入答案，一行一个」）：
         多行粘贴摊行一直活着，但入口藏在「粘进某一行」这个动作里，
         看不出来。这里给个显式入口：切成一块 textarea，一行一个，
         确认后按换行拆回稿纸行。 */
      '<div class="ask-batch" id="askBatch" hidden>' +
      '<textarea class="ask-batch-ta" id="askBatchTa" rows="6" placeholder="一行一个答案，整段粘贴进来"></textarea>' +
      '<div class="ask-batch-ft">' +
      '<button class="ask-batch-no" id="askBatchNo" type="button">取消</button>' +
      '<button class="ask-batch-ok" id="askBatchOk" type="button">导入</button>' +
      '</div></div>' +
      /* 「＋ 加一行答案」长在稿纸底上（2026-11-18 用户报「无法增加答案的行数」：
         回车加行一直是活的，是入口看不出来）。2026-12-04 起**不再有数量上限**
         （用户「最多只能设置 8 个选项，正常应该不受数量限制」）——按钮不再写
         「最多 N 个」，到顶也不再拦；03 标题右边只报「已写 N 个」。 */
      '<button class="ask-addrow" id="askAddRow" type="button">' +
      '<span>＋ 加一行答案</span><em>回车也能加</em>' +
      '</button>' +
      '<button class="ask-addrow ask-batch-btn" id="askBatchBtn" type="button">' +
      '<span>批量导入</span><em>一行一个，整段粘贴</em>' +
      '</button>' +
      '</div>' +
      '<div class="ask-thumbs" id="askOptThumbs" hidden></div>' +
      '<button class="ask-img-add" id="askOptImgBtn" type="button">' +
      '<span class="ask-img-tx">＋ 给答案配图</span>' +
      '<em class="ask-sub">可一次多选，按行序贴到第 1、2…个答案</em></button>' +
      '</div>' +

      /* 评分题的「满分」：2026-12-20 用户「评分需要新增。可以由用户自己设置，
         满分是多少？设计一个区间。然后联系人随机打分，就是按这个区间里随机出」。
         区间 5~100（出厂 10）；TA 在 1~满分里随机打分。 */
      '<div class="ask-fill" id="askSatBox" hidden>' +
      '<span>满分</span>' +
      '<input class="ask-fill-in" id="askSatMax" inputmode="numeric" maxlength="3" value="' + pref.satMax + '">' +
      '<span>分（5~100），TA 在 1~满分里随机打分</span>' +
      '</div>' +

      /* 文字题的「回复字卡张数区间」：默认 1~2 张（旧口径），可设 1~99；
         TA 在最少~最多之间随机抽几张卡答你。 */
      '<div class="ask-fill" id="askTextBox" hidden>' +
      '<span>回复字卡</span>' +
      '<input class="ask-fill-in ask-fill-num" id="askTextMin" inputmode="numeric" maxlength="2" value="' + pref.textMin + '">' +
      '<span class="ask-fill-sep">~</span>' +
      '<input class="ask-fill-in ask-fill-num" id="askTextMax" inputmode="numeric" maxlength="2" value="' + pref.textMax + '">' +
      '<span>张（1~99），TA 在这个区间里随机抽</span>' +
      '</div>' +

      /* 多选时的「最多勾几个」：它不是独立一栏，是 03 答案底下的一条**填空行**
         （编号跳号会让人以为漏了东西） */
      '<div class="ask-fill" id="askMaxBox" hidden>' +
      '<span>最多勾</span>' +
      '<input class="ask-fill-in" id="askMax" inputmode="numeric" maxlength="3" value="3">' +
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

      /* 卷末脚注前：作答限制（2027-01-02 用户要求在出题前能勾选禁止 TA 换题型 / 拒答）。
         两个快捷开关记本机偏好（跟着下一张题卡带上），每张题卡也各记一份。 */
      '<div class="ask-limits" id="askLimits">' +
      '<div class="ask-limits-h"><span class="ask-star">※</span><b>作答限制</b><em>只对这一题生效</em></div>' +
      '<label class="ask-limit">' +
      '<span class="k">禁止 TA 换题型<small>答题时不按概率把单选 / 多选改成别的题型</small></span>' +
      '<input type="checkbox" class="sw" id="askNoChg" role="switch" aria-label="禁止 TA 换题型"' +
      (pref.noChg ? ' checked' : '') + '>' +
      '</label>' +
      '<label class="ask-limit">' +
      '<span class="k">禁止 TA 拒绝回答<small>不让 TA 用拒答概率跳过这一题</small></span>' +
      '<input type="checkbox" class="sw" id="askNoRefuse" role="switch" aria-label="禁止 TA 拒绝回答"' +
      (pref.noRefuse ? ' checked' : '') + '>' +
      '</label>' +
      '</div>' +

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
      '<button class="stk-mng" type="button" data-act="ask-set">设置</button>' +
      '<button class="stk-mng" type="button" data-act="ask-survey">问卷</button>' +
      '<button class="stk-mng" type="button" data-act="ask-hist">历史</button>' +
      '<button class="stk-x" type="button" data-act="ask-close">收起</button>' +
      '</div>' +
      '<div class="sheet-bd">' + body + '</div>' +
      '<div class="sheet-ft">' + foot + '</div>';
    panel.hidden = false;
    panel.querySelector('[data-act="ask-close"]').addEventListener('click', closePanel);
    panel.querySelector('[data-act="ask-hist"]').addEventListener('click', openHistory);
    panel.querySelector('[data-act="ask-set"]').addEventListener('click', openSettings);
    /* 批量问卷（2026-12-04）：从单题卷头部进去，两边各管各的草稿，互不改写 */
    panel.querySelector('[data-act="ask-survey"]').addEventListener('click', function () {
      closePanel();
      if (XZ.Survey && XZ.Survey.open) XZ.Survey.open();
    });

    (function (bd) {
      var qEl = bd.querySelector('#askQ');
      var rowsEl = bd.querySelector('#askRows');
      var optsBox = bd.querySelector('#askOptsBox');
      var maxBox = bd.querySelector('#askMaxBox');
      var maxEl = bd.querySelector('#askMax');
      var satBox = bd.querySelector('#askSatBox');
      var satMaxEl = bd.querySelector('#askSatMax');
      var textBox = bd.querySelector('#askTextBox');
      var textMinEl = bd.querySelector('#askTextMin');
      var textMaxEl = bd.querySelector('#askTextMax');
      var optsBody = bd.querySelector('#askOptsBody');
      var optsTitle = bd.querySelector('#askOptsTitle');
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
      if (satMaxEl) satMaxEl.value = pref.satMax;
      if (textMinEl) textMinEl.value = pref.textMin;
      if (textMaxEl) textMaxEl.value = pref.textMax;

      function textRangeNow() {
        return textRangeOf({
          textMin: textMinEl ? textMinEl.value : pref.textMin,
          textMax: textMaxEl ? textMaxEl.value : pref.textMax
        });
      }
      function paint() {
        bd.querySelectorAll('#askType button').forEach(function (b) {
          b.classList.toggle('on', b.dataset.type === type);
        });
        /* 文字题收起稿纸，留「回复字卡」区间一格；评分题收起稿纸，改摆「满分」一格（5~100）。 */
        optsBox.hidden = false;
        optsBody.hidden = type === 'sat' || type === 'text';
        satBox.hidden = type !== 'sat';
        textBox.hidden = type !== 'text';
        maxBox.hidden = type !== 'multi';
        if (optsTitle) optsTitle.textContent = type === 'sat' ? '评分' : type === 'text' ? '回复字卡' : '答案';
        var satNow = satMaxClamp(satMaxEl ? satMaxEl.value : pref.satMax);
        var textNow = textRangeNow();
        subEl.textContent = type === 'sat'
          ? '满分 5~100，TA 在 1~' + satNow + ' 里随机打分'
          : type === 'text'
            ? 'TA 随机抽 ' + textRangeText(textNow) + ' 张字卡答你（1~99）'
            : '一行一个，至少 ' + OMIN + ' 个，'
              + (type === 'multi' ? 'TA 会勾几个' : type === 'seq' ? 'TA 会排出先后'
                 : 'TA 才有得挑');
        /* 03 标题右边那行说明：写开了就换成报数（「已写 N 个 · 最多 8 个」），
           空着保留原来那句怎么写。上限从前是静默截断，现在把数摆在卷面上。 */
        paintRows();
        /* 卷头右侧那行小标注：题型 ＋ 多久答。它是**卷面上的标注**，
            所以只写短的（「单选 · 2~8 秒之间作答」），不写整句解释——
            整句塞进去会把卷头撑成两行，像一段说明文压在上面。 */
        hintEl.textContent = type === 'text' ? 'TA 抽 ' + textRangeText(textNow) + ' 张字卡'
          : type === 'sat' ? 'TA 打 1~' + satNow + ' 分'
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
        if (type === 'sat' || type === 'text') return;   /* 评分/文字题的 03 说明由 paint() 按各自设置写，不按稿纸行数覆盖 */
        var n = liveRows();
        var txt = n > 0 ? '已写 ' + n + ' 个 · 至少 ' + OMIN + ' 个'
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
         空稿纸的形制只有一种，别让面板停在一条孤线上。
         答案配图按行序对齐（optImgs[i] 就是第 i 行的图），删行要连它的图一起删；
         不然图会往上一格，贴到别的答案上（2026-12-11 用户报的「批量删除」）。 */
      function delRow(i) {
        syncFromDom();
        rows.splice(i, 1);
        if (i < optImgs.length) optImgs.splice(i, 1);
        if (!rows.length || rows.every(function (r) { return !r.trim(); })) {
          rows = ['', '', ''];
          /* 还有只配图、没写字的答案时，稿纸别缩得比图还短 */
          while (rows.length < optImgs.length) rows.push('');
        }
        draft.opts = optsVal();
        paintRowsDom(i < rows.length ? i : rows.length - 1);
        paintRows();
        paintX();
        paintThumbs();
      }
      /* 「加一行答案」／行内回车：补一行空格、聚焦过去。
         带 at＝从第 at 行敲了回车：后面已有空格就光标挪过去（下一行空着，
         没道理跳过它直奔末行）；后面全满才真加一行。不带你＝「加一行」
         按钮：末行是空行就不重复补（刚回过车），否则往末尾补。
         2026-12-04 起不再有「到顶」这回事（选项数量无上限）。 */
      function addRow(at) {
        syncFromDom();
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
        /* 只配图、没写字的答案也算答案：有图时这枚「清空全部」也要露面，
           否则那批纯图选项只能靠缩略图条上的「清空」去擦（2026-12-11）。 */
        setHidden(oxEl, !rows.some(function (r) { return r.length > 0; }) && !optImgs.length);
      }
      qxEl.addEventListener('click', function () {
        qEl.value = '';
        draft.q = '';
        paintX();
        try { qEl.focus(); } catch (e) {}
      });
      oxEl.addEventListener('click', function () {
        rows = ['', '', ''];   /* 擦完回到默认三行空稿纸，跟刚开面板一个样 */
        /* 答案＝文字行 ＋ 按行序贴的图：只擦字不擦图，留下的图会贴到新写的
           答案上（2026-12-11 用户「答案添加了配图，无法批量删除」）。一起清。 */
        optImgs.splice(0);
        draft.opts = '';
        paintRowsDom(0);
        paintRows();
        paintX();
        paintThumbs();
      });

      function paintMeta() {
        var m = bd.querySelector('#askMeta');
        if (!m) return;
        m.textContent = (TYPE_LABEL[type] || '单选') + ' · ' + delayBrief();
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

      /* 批量导入（2026-12-04）：开＝稿纸让位给 textarea，现有答案先回填
         （trim 后的非空行，已写的字不丢）；导入＝按换行拆回稿纸行、
         整体替换；取消＝原样回稿纸。空内容点导入等于取消。 */
      var batchBox = bd.querySelector('#askBatch');
      var batchTa = bd.querySelector('#askBatchTa');
      var batchBtn = bd.querySelector('#askBatchBtn');
      var addRowBtn = bd.querySelector('#askAddRow');
      function setBatchMode(on) {
        if (on) syncFromDom();   /* 先把稿纸上的字收进 rows，再回填 */
        batchBox.hidden = !on;
        rowsEl.hidden = on;
        setHidden(addRowBtn, on);
        setHidden(batchBtn, on);
        if (on) {
          batchTa.value = rows.filter(function (r) { return r.trim(); }).join('\n');
          try { batchTa.focus(); } catch (e) {}
        }
      }
      batchBtn.addEventListener('click', function () { setBatchMode(true); });
      bd.querySelector('#askBatchNo').addEventListener('click', function () { setBatchMode(false); });
      bd.querySelector('#askBatchOk').addEventListener('click', function () {
        /* 导入＝答案清单：空行（含行首尾空白的）整行滤掉，不往稿纸上
           落孤零零的空格子；不够三行照旧补齐成稿纸的默认形制。 */
        var lines = batchTa.value.replace(/\r/g, '').split('\n')
          .map(function (s) { return s.trim(); })
          .filter(function (s) { return s; });
        if (!lines.length) { setBatchMode(false); return; }
        while (lines.length < 3) lines.push('');
        rows = lines;
        /* 整批替换了答案行：旧配图是按旧行序贴的，留着会贴到别的答案上
           （2026-12-11 用户「答案添加了配图，无法批量删除」）。一并清掉。 */
        optImgs.splice(0);
        draft.opts = optsVal();
        setBatchMode(false);
        paintRowsDom();
        paintRows();
        paintX();
        paintThumbs();
      });

      maxEl.addEventListener('input', function () { draft.max = maxEl.value; });
      /* 满分：留空不落账，越界夹回 5~100；改完立刻刷卷头与说明。 */
      function commitSatMax() {
        var raw = String(satMaxEl.value || '').trim();
        if (!raw) { satMaxEl.value = pref.satMax; paint(); return; }
        pref.satMax = satMaxClamp(raw);
        satMaxEl.value = pref.satMax;
        savePref();
        paint();
      }
      satMaxEl.addEventListener('change', commitSatMax);
      satMaxEl.addEventListener('input', function () {
        var raw = String(satMaxEl.value || '').trim();
        if (!raw) return;
        var v = Math.round(Number(raw));
        if (!isFinite(v) || v < SAT_MIN || v > SAT_MAX) return;
        pref.satMax = v;
        savePref();
        paint();
      });
      /* 文字题回复字卡张数区间：留空不改，越界夹回 1~99；最少顶过最多时把最多一起顶上去，
         最多低于最少时把最少一起降下来。 */
      function commitTextRange(which) {
        var isMin = which === 'min';
        var el = isMin ? textMinEl : textMaxEl;
        var raw = String(el.value || '').trim();
        if (!raw) { el.value = isMin ? pref.textMin : pref.textMax; paint(); return; }
        var v = isMin ? textMinClamp(raw) : textMaxClamp(raw);
        if (isMin) {
          pref.textMin = v;
          if (pref.textMax < v) pref.textMax = v;
        } else {
          pref.textMax = v;
          if (pref.textMin > v) pref.textMin = v;
        }
        textMinEl.value = pref.textMin;
        textMaxEl.value = pref.textMax;
        savePref();
        paint();
      }
      function liveTextRange(which) {
        var isMin = which === 'min';
        var el = isMin ? textMinEl : textMaxEl;
        var raw = String(el.value || '').trim();
        if (!raw) return;
        var v = Math.round(Number(raw));
        if (!isFinite(v) || v < TEXT_MIN || v > TEXT_MAX) return;
        if (isMin) {
          pref.textMin = v;
          if (pref.textMax < v) { pref.textMax = v; textMaxEl.value = v; }
        } else {
          pref.textMax = v;
          if (pref.textMin > v) { pref.textMin = v; textMinEl.value = v; }
        }
        savePref();
        paint();
      }
      if (textMinEl) {
        textMinEl.addEventListener('change', function () { commitTextRange('min'); });
        textMinEl.addEventListener('input', function () { liveTextRange('min'); });
      }
      if (textMaxEl) {
        textMaxEl.addEventListener('change', function () { commitTextRange('max'); });
        textMaxEl.addEventListener('input', function () { liveTextRange('max'); });
      }

      /* 重复提问：即点即记（本机），下一发就按这一档来 */
      bd.querySelector('#askKeep').addEventListener('change', function () {
        pref.keep = !!this.checked;
        savePref();
      });
      /* 作答限制两枚快捷开关（2027-01-02）：即点即记本机，下一发按这一档带上。 */
      var noChgEl = bd.querySelector('#askNoChg');
      var noRefuseEl = bd.querySelector('#askNoRefuse');
      if (noChgEl) {
        noChgEl.addEventListener('change', function () {
          pref.noChg = !!this.checked;
          savePref();
        });
      }
      if (noRefuseEl) {
        noRefuseEl.addEventListener('change', function () {
          pref.noRefuse = !!this.checked;
          savePref();
        });
      }

      /* ---- 配图 ----
         题目配图 / 答案配图共用一段逻辑：选一张 → 进本机 IndexedDB → 缩略图进条子。
         「重复提问」开着时这两条缩略图跟着面板留着；关掉时发送那一刻一起清。 */
      function paintThumbs() {
        var t1 = bd.querySelector('#askThumbs');
        t1.innerHTML = thumbsHTML(imgs);
        t1.hidden = !imgs.length;
        var b1 = bd.querySelector('#askImgBtn');
        b1.querySelector('.ask-img-tx').textContent = imgs.length
          ? '已配 ' + imgs.length + ' 张，再加几张'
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
        /* 加/删答案配图也会改变「有没有答案」：让稿纸右上那枚清空 × 跟着露面/藏回 */
        paintX();
      }
      paintThumbs();

      /* 批量配图（2026-11-20 用户「给答案配图无法批量上传图片」）：
         以前走 pickImage 单选，一次只能挑一张，配三个答案要点三轮文件框。
         现在走 XZ.media.pickImages（input.multiple，周边架同一条路）：
         一次多选、逐张压缩落本机（坏图按张跳过，别拖垮整批）。
         题目与答案都不再设名额（2026-12-11）：原来题目那条到 LIMG=3 就拦，
         现在跟答案一样，挑几张进几张。 */
      function addImg(list) {
        XZ.media.pickImages(function (rs) {
          var pending = 0;
          rs.forEach(function (r) {
            var it = { k: r.key, in: r.inline || '', src: r.inline || '' };
            list.push(it);
            /* 预览地址要现取一次：落库只回钥匙（内联图只在 IndexedDB 存不下时才有） */
            if (!it.src) {
              pending++;
              XZ.media.src(r.key).then(function (u) {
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

      bd.querySelector('#askImgBtn').addEventListener('click', function () { addImg(imgs); });
      bd.querySelector('#askOptImgBtn').addEventListener('click', function () { addImg(optImgs); });
      /* 删缩略图 / 整条清空：事件委托挂在条子上，重画多少次都不用重绑。
         清空是 2026-12-11 用户「答案添加了配图，无法批量删除」补的：
         缩略图逐张点 × 只能一张一张删，条子末尾那枚「清空」整批擦掉。 */
      [['#askThumbs', imgs], ['#askOptThumbs', optImgs]].forEach(function (pair) {
        bd.querySelector(pair[0]).addEventListener('click', function (e) {
          if (e.target.closest && e.target.closest('.ask-th-clear')) {
            pair[1].splice(0);
            paintThumbs();
            return;
          }
          /* 点缩略图看大图（2026-12-27 用户：「提问功能里的图片无法点击查看」）：
             预览地址已在内存里，直接开全站看图灯箱（XZ.imgLight，与聊天同一盏）。 */
          var thImg = e.target.closest ? e.target.closest('.ask-th img') : null;
          if (thImg) {
            var thSrc = thImg.getAttribute('src') || '';
            if (thSrc && XZ.imgLight) {
              e.preventDefault();
              XZ.imgLight(thSrc, 'xzAskLight', { x: e.clientX, y: e.clientY });
            }
            return;
          }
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
            qEl.value = q;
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
        if (XZ.careGuard && !XZ.careGuard('ask')) return;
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
        if (type !== 'text' && type !== 'sat') {
          /* 选项数量没有上限（2026-12-04）：屏幕上写着几行就发几行，
             不再截断、也不再「多出来的没带上」——从前那两句都是 OMAX=8 的产物。
             文字行与配图按**行**一对一贴：答图 optImgs[i] 就是第 i 行的图；
             空行里只要贴了图也算一个答案（「只配图也能当选项」）。
             ⚠ 别先滤空行再按原下标取图：中间空一行，图就会错位贴到下一个答案上。 */
          for (var ri = 0; ri < rows.length; ri++) {
            var rowTxt = String(rows[ri] || '').trim();
            var rowImg = optImgs[ri];
            if (!rowTxt && !(rowImg && rowImg.k)) continue;
            list.push(rowTxt);
            /* 存进消息时只留 {k,in}——`src` 是面板预览用的，不进存档。 */
            oimgs.push(rowImg ? { k: rowImg.k, in: rowImg.in || '' } : null);
          }
          /* 图比答案行还多：多出的每张图自己占一个答案
             （「只配图也能当选项」，2026-11-20 起的口径）。 */
          for (var oj = rows.length; oj < optImgs.length; oj++) {
            var extra = optImgs[oj];
            if (!extra || !extra.k) continue;
            list.push('');
            oimgs.push({ k: extra.k, in: extra.in || '' });
          }
          count = list.length;
          if (count < OMIN) {
            XZ.toast('至少写 ' + OMIN + ' 个答案（一行一个，也可以只配图）');
            var firstIn = rowsEl.querySelector('.ask-row-in');
            try { if (firstIn) firstIn.focus(); } catch (e) {}
            return;
          }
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

        if (type === 'sat') {
          var satRaw = String(satMaxEl.value || '').trim();
          pref.satMax = satMaxClamp(satRaw || pref.satMax);
          satMaxEl.value = pref.satMax;
          savePref();
        }
        if (type === 'text') {
          var tlRaw = String(textMinEl ? textMinEl.value : pref.textMin).trim();
          var thRaw = String(textMaxEl ? textMaxEl.value : pref.textMax).trim();
          pref.textMin = textMinClamp(tlRaw || pref.textMin);
          pref.textMax = textMaxClamp(thRaw || pref.textMax);
          if (pref.textMax < pref.textMin) pref.textMax = pref.textMin;
          if (textMinEl) textMinEl.value = pref.textMin;
          if (textMaxEl) textMaxEl.value = pref.textMax;
          savePref();
        }
        var m = XZ.push('me', q, {
          kind: 'ask',
          ask: {
            type: type,
            opts: (type === 'text' || type === 'sat') ? null : list,
            optImgs: (type === 'text' || type === 'sat') ? null : oimgs,
            imgs: imgs.map(function (o) { return { k: o.k, in: o.in || '' }; }),
            pickMax: type === 'multi' ? max : null,
            satMax: type === 'sat' ? pref.satMax : null,
            textMin: type === 'text' ? pref.textMin : null,
            textMax: type === 'text' ? pref.textMax : null,
            /* 出题前勾的两条限制（2027-01-02）：跟着这张题卡走，导出来也还在。 */
            noChg: !!(noChgEl ? noChgEl.checked : pref.noChg),
            noRefuse: !!(noRefuseEl ? noRefuseEl.checked : pref.noRefuse),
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
        /* 自动化量具会反复用面板发题：发出时回声是随机的，会把消息计数搅乱；
           测试环境（webdriver）默认不自动回声。量具要量这条链路时直呼
           XZ.Ask.maybeEchoBack（见 _smoke_ask_bank 的 [I] 段）。 */
        var echo = (typeof navigator !== 'undefined' && navigator.webdriver)
          ? null : maybeEchoBack(cid, m);
        XZ.toast(echo ? '发出去了，TA 也问回你一道' : '发出去了，' + delayLabel());
      });
    })(panel.querySelector('.sheet-bd'));
  }

  /* ---------------- 历史记录（整页） ----------------
     提问的记录不另立一张表：单题是聊天里的一张题卡（`kind:'ask'`），
     批量问卷是一张长卡（`kind:'survey'`），答过的问卷题在展开时逐题列出。
     它跟那本聊天一起存档、一起导出。这一页只把这一本里的东西按时间摊成目录，
     能搜、能按题型筛、能摊开看当时的卡与答案，也能把旧题原样带回出题卷再问一遍。
     ⚠ 删记录＝删聊天里那张卡（histDel）：本体在聊天里，两处一起删才是单一生死；
       2026-12-11 在摊开区加「删掉这条/这题/整份」，不再叫人跑去聊天里翻。
     ⚠ 问卷题不复制成 kind:'ask'：答案/进度/删除都跟着原问卷走；要永久留一道，
       走「收进题库」那条唯一允许复制的出口。 */
  /* 问卷题的答案一行说清谁答的（我发的问卷＝TA 答；反问问卷＝你答）。
     2026-12-07 从 openHistory 里挪到模块级：记录导出（histRecordOf）也要用，
     不能让导出只认聊天页里那份闭包。 */
  function ansTextQ(q, ans, by) {
    if (!ans) return by ? '等你答' : '还没答';
    if ((q.type || '') === 'text') {
      var t = String(ans.text || '').trim();
      return (by ? '你写了「' : 'TA 写了「') + t + '」';
    }
    if ((q.type || '') === 'sat') {
      var smax = satMaxClamp(q.satMax);
      var ssv = Number.isInteger(ans.idx) ? ans.idx + 1 : 0;
      return ssv ? (by ? '你给了 ' : 'TA 给了 ') + ssv + '/' + smax + ' · ' + satTier(ssv, smax)
        : (by ? '你还没答' : 'TA 没答上来');
    }
    if ((q.type || '') === 'seq') {
      var od = Array.isArray(ans.order) ? ans.order : [];
      if (!od.length) return by ? '你还没排' : 'TA 没排上来';
      var seqNames = od.map(function (i) {
        var o = (q.opts || [])[i];
        return o ? '「' + o + '」' : String(i + 1);
      }).join(' → ');
      return (by ? '你排的序：' : 'TA 排的序：') + seqNames;
    }
    var ix = (Array.isArray(ans.idx) ? ans.idx
      : (Number.isInteger(ans.idx) ? [ans.idx] : []))
      .slice().sort(function (a, b) { return a - b; });
    if (!ix.length) return by ? '你还没答' : 'TA 没答上来';
    var names = ix.map(function (i) {
      var o = (q.opts || [])[i];
      return o ? '「' + o + '」' : String(i + 1);
    }).join('');
    return (by ? (q.type === 'multi' ? '你勾了' : '你选了')
      : (q.type === 'multi' ? 'TA 勾了' : 'TA 选了')) + names;
  }
  function historyGroups(cid) {
    return ((XZ.chat(cid) || {}).msgs || []).filter(function (m) {
      return m && ((m.kind === 'ask' && askOf(m)) || (m.kind === 'survey' && surveyOf(m)));
    }).sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
  }

  /* ---------- 提问记录的分组与导出（2026-12-07） ----------
     用户：「题库和提问的记录可以设置分组和导出 json，但是两种分开」。
     记录分组跟某一本聊天走（历史页本来就是按人摊开的），存 data.askHistGroups[cid]；
     单条记录的分组写在消息上（m.hgrp），问卷整份算一条。
     导出是两份**不同 kind** 的 JSON：题库 xuzika-ask-bank／记录 xuzika-ask-history，
     各走各的按钮、各起各的文件名，互不混装。 */
  var HIST_GROUP_MAX = 20, HIST_GROUP_LEN = 12;
  function histGroupsOf(cid) {
    if (!XZ.data) XZ.data = {};
    var map = XZ.data.askHistGroups;
    if (!map || typeof map !== 'object' || Array.isArray(map)) {
      map = {}; XZ.data.askHistGroups = map;
    }
    var arr = map[cid];
    if (!Array.isArray(arr)) { arr = []; map[cid] = arr; }
    var out = [], seen = {};
    arr.forEach(function (g) {
      if (!g || typeof g !== 'object') return;
      var id = String(g.id || '').slice(0, 40);
      var name = poolText(g.name).slice(0, HIST_GROUP_LEN);
      if (!id || !name || seen[id]) return;
      seen[id] = 1;
      out.push({ id: id, name: name, at: Number(g.at) || 0 });
    });
    map[cid] = out;
    return out;
  }
  function histGroupAdd(cid, name) {
    var v = poolText(name).slice(0, HIST_GROUP_LEN);
    if (!v) return { ok: false, why: 'empty' };
    var groups = histGroupsOf(cid);
    if (groups.length >= HIST_GROUP_MAX) return { ok: false, why: 'full' };
    if (groups.some(function (g) { return g.name === v; })) return { ok: false, why: 'dup' };
    var g = { id: 'hg' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4), name: v, at: Date.now() };
    groups.push(g);
    XZ.touch();
    return { ok: true, group: g };
  }
  function histGroupRename(cid, id, name) {
    var v = poolText(name).slice(0, HIST_GROUP_LEN);
    if (!v) return false;
    var groups = histGroupsOf(cid), hit = null;
    groups.forEach(function (g) { if (!hit && g.id === id) hit = g; });
    if (!hit) return false;
    if (groups.some(function (g) { return g.id !== id && g.name === v; })) return false;
    hit.name = v;
    XZ.touch();
    return true;
  }
  function histGroupDel(cid, id) {
    var groups = histGroupsOf(cid);
    var before = groups.length;
    var map = XZ.data.askHistGroups;
    map[cid] = groups.filter(function (g) { return g.id !== id; });
    if (map[cid].length === before) return false;
    /* 组没了，记录跟着回到「未分组」——不留一个指向空组的 hgrp。 */
    ((XZ.chat(cid) || {}).msgs || []).forEach(function (m) {
      if (m && m.hgrp === id) delete m.hgrp;
    });
    XZ.touch();
    return true;
  }
  function histGroupSet(cid, mid, gid) {
    var m = null;
    ((XZ.chat(cid) || {}).msgs || []).forEach(function (x) { if (!m && x.id === mid) m = x; });
    if (!m) return false;
    if (gid) m.hgrp = String(gid).slice(0, 40);
    else delete m.hgrp;
    XZ.touch();
    return true;
  }
  function histGroupName(cid, gid) {
    var name = '';
    histGroupsOf(cid).forEach(function (g) { if (g.id === gid) name = g.name; });
    return name;
  }
  /* 导出用的小工具：时间戳、安全文件名、配图只留钥匙（字节在本机 IDB，不进 JSON）。 */
  function exportStamp() {
    var d = new Date();
    var p = function (n) { return ('0' + n).slice(-2); };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  }
  function safeFilePart(s) {
    return String(s == null ? '' : s).replace(/[\\\/:*?"<>|\s]+/g, '').slice(0, 20) || '联系人';
  }
  function mediaKeys(arr) {
    return (Array.isArray(arr) ? arr : []).map(function (o) {
      return o && o.k ? { k: String(o.k) } : null;
    });
  }
  function answerOf(a) {
    if (!a || typeof a !== 'object') return null;
    return {
      myText: String(a.myText || ''),
      pickIdx: Number.isInteger(a.pickIdx) ? a.pickIdx : null,
      picksIdx: Array.isArray(a.picksIdx) ? a.picksIdx.slice() : null,
      order: Array.isArray(a.order) ? a.order.slice() : null,
      parts: Array.isArray(a.parts) ? a.parts.slice() : null,
      noAns: !!a.noAns,
      refused: !!a.refused,
      myRefused: !!a.myRefused
    };
  }
  function histRecordOf(cid, m) {
    var a = askOf(m);
    var base = {
      id: m.id,
      at: Number(m.t) || 0,
      atText: m.t ? new Date(m.t).toISOString() : '',
      group: m.hgrp ? histGroupName(cid, m.hgrp) : ''
    };
    if (a) {
      return Object.assign(base, {
        kind: 'ask',
        from: a.by === 'ta' ? 'ta' : 'me',
        type: a.type || 'choice',
        text: String(m.text || ''),
        opts: (a.opts || []).slice(),
        max: a.pickMax || null,
        pickMin: a.pickMin || null,
        satMax: a.type === 'sat' ? satMaxOf(a) : null,
        textMin: a.type === 'text' ? textRangeOf(a).min : null,
        textMax: a.type === 'text' ? textRangeOf(a).max : null,
        status: a.status || '',
        noChg: !!a.noChg,
        noRefuse: !!a.noRefuse,
        refused: !!a.refused,
        myRefused: !!a.myRefused,
        answer: answerOf(a),
        answerText: ansText(m),
        imgs: mediaKeys(a.imgs),
        optImgs: mediaKeys(a.optImgs)
      });
    }
    var s = surveyOf(m);
    if (!s) return null;
    return Object.assign(base, {
      kind: 'survey',
      from: s.by === 'ta' ? 'ta' : 'me',
      status: s.status || '',
      text: String(m.text || ''),
      questions: (s.qs || []).map(function (q, i) {
        return {
          type: q.type || 'choice',
          text: String(q.text || ''),
          opts: (q.opts || []).slice(),
          max: q.max || null,
          pickMin: q.pickMin || null,
          satMax: q.type === 'sat' ? satMaxClamp(q.satMax) : null,
          textMin: q.type === 'text' ? textRangeOf(q).min : null,
          textMax: q.type === 'text' ? textRangeOf(q).max : null,
          answer: (s.answers || [])[i] || null,
          answerText: ansTextQ(q, (s.answers || [])[i], s.by === 'ta'),
          imgs: mediaKeys(q.imgs),
          optImgs: mediaKeys(q.optImgs)
        };
      })
    });
  }
  /* scope：'all'（全部）／''（未分组）／groupId。 */
  function histExportData(cid, scope) {
    var groups = histGroupsOf(cid);
    var records = historyGroups(cid).filter(function (m) {
      return scope === 'all' || (m.hgrp || '') === scope;
    }).map(function (m) { return histRecordOf(cid, m); }).filter(Boolean);
    var gname = scope === '' ? '未分组' : (scope === 'all' ? '全部' : histGroupName(cid, scope));
    return {
      kind: 'xuzika-ask-history',
      v: 1,
      app: '序字卡',
      at: Date.now(),
      contact: { id: cid, name: XZ.contactName(cid) },
      scope: { group: gname || '全部' },
      mediaNote: '配图只导出引用（k），图片字节仍在这台设备上',
      groups: groups.map(function (g) { return { id: g.id, name: g.name, at: g.at }; }),
      count: records.length,
      records: records
    };
  }
  /* 题库导出：与记录那份分开走。scope 与历史页一致（全部／未分组／某一组）。 */
  function bankExportData(cid, scope) {
    var bank = askBankOf(cid);
    var names = {};
    (XZ.contacts ? XZ.contacts() : []).forEach(function (c) { names[c.id] = c.name || ''; });
    var groups = bank.groups.filter(function (g) { return scope === 'all' || g.id === scope; });
    var items = bank.items.filter(function (it) {
      return scope === 'all' || (it.gid || '') === scope;
    }).map(function (it) {
      return {
        type: it.type,
        text: it.text,
        opts: (it.opts || []).slice(),
        max: it.max || null,
        satMax: it.type === 'sat' ? satMaxClamp(it.satMax) : null,
        textMin: it.type === 'text' ? textRangeOf(it).min : null,
        textMax: it.type === 'text' ? textRangeOf(it).max : null,
        on: it.on !== false,
        gid: it.gid || '',
        gname: (function () {
          var n = '';
          bank.groups.forEach(function (g) { if (g.id === it.gid) n = g.name; });
          return n;
        })(),
        from: it.from || '',
        tag: it.tag || '',
        perms: Object.keys(it.perms || {}),
        permsNames: Object.keys(it.perms || {}).map(function (id) { return names[id] || id; })
      };
    });
    var gname = scope === '' ? '未分组' : (scope === 'all' ? '全部' : (function () {
      var n = '';
      bank.groups.forEach(function (g) { if (g.id === scope) n = g.name; });
      return n;
    })());
    return {
      kind: 'xuzika-ask-bank',
      v: 1,
      app: '序字卡',
      at: Date.now(),
      scope: { group: gname || '全部' },
      groups: groups.map(function (g) { return { id: g.id, name: g.name, at: g.at }; }),
      count: items.length,
      items: items
    };
  }

  /* 配图在历史里现取：题卡只存钥匙（k），字节走本机库。 */
  function hydrate(scope) {
    if (!scope) return;
    scope.querySelectorAll('img[data-media]:not([src])').forEach(function (img) {
      var k = img.getAttribute('data-media');
      if (!k || !XZ.media || !XZ.media.src) return;
      XZ.media.src(k).then(function (u) {
        if (u && img.isConnected) img.src = u;
      }).catch(function () {});
    });
  }

  /* 把一道旧题带回出题卷：题型、题目、答案原样铺回草稿；
     配图不跟过来（消息里只存了钥匙，预览要现取），所以有图时明说一声。 */
  function openAskPanel() {
    /* 走聊天页那枚「提问」钮：开面板、亮起底栏、贴底一条龙都在 toggleAsk 里，
       别在这里另起一套（不然 nav 不亮、也不贴底）。 */
    var btn = document.querySelector('[data-act="ask"]');
    if (btn) { try { btn.click(); return; } catch (e) {} }
    open();
  }
  function reuse(m) {
    var a = askOf(m);
    if (!a) return;
    /* 被 TA 换成文字题 / 多选 / 单选的题，再问一次按原题题型与上限还原；
       原来的选项一直留在 opts 里，一并带回稿纸（2026-12-24）。 */
    var otype = origTypeOf(a);
    var omax = origMaxOf(a);
    draft.type = otype;
    draft.q = String(m.text || '');
    draft.opts = (a.opts || []).join('\n');
    draft.max = omax ? String(omax) : (draft.max || '3');
    if (otype === 'sat') { pref.satMax = satMaxOf(a); savePref(); }
    if (otype === 'text') {
      var tr = textRangeOf(a);
      pref.textMin = tr.min; pref.textMax = tr.max; savePref();
    }
    imgs = [];
    optImgs = [];
    if ((a.imgs && a.imgs.length) ||
        (a.optImgs && a.optImgs.some(function (o) { return !!o; }))) {
      XZ.toast('配图没有跟过来，重新选一次');
    }
    openAskPanel();
  }
  /* 问卷里的一道题也带回出题卷（只取这一题，不整卷复制）。 */
  function reuseQ(m, qi) {
    var s = surveyOf(m);
    var q = s && (s.qs || [])[qi];
    if (!q) return;
    var t = origTypeOf(q);
    var qmax = origMaxOf(q);
    draft.type = t;
    draft.q = String(q.text || '');
    draft.opts = (q.opts || []).join('\n');
    draft.max = qmax ? String(qmax) : (draft.max || '3');
    if (t === 'sat') { pref.satMax = satMaxClamp(q.satMax); savePref(); }
    if (t === 'text') {
      var trq = textRangeOf(q);
      pref.textMin = trq.min; pref.textMax = trq.max; savePref();
    }
    imgs = [];
    optImgs = [];
    openAskPanel();
  }

  function openHistory(opts) {
    if (XZ.featGuard && !XZ.featGuard('ask', XZ.contactId())) return;
    var cid = XZ.contactId();
    /* 两个 WebView（主窗 + APK 小窗）各有一份内存账：另一窗答掉了的卡，
       这一窗可能还留着 waiting。打开记录页先认领一次盘上那份，免得
       「试一个」被一张其实已经答过的卡挡住（用户 APK 实报）。 */
    try { if (XZ.adoptStored) XZ.adoptStored(); } catch (e) {}
    var filter = 'all';
    var query = '';
    var opened = {};
    /* 记录分组（2026-12-07）：'all'／''（未分组）／组 id；改名时记下正在改哪一组。 */
    var histFilter = 'all', histRenaming = '';
    var listEl = null, countEl = null, qEl = null, qxEl = null;
    /* 设置块的重画口：onReady 里定义（只在面板开着时有意义），
       行内「改一句」存下后要连着报数一起刷。 */
    var paintBackCfgFn = null;
    var paintBankFn = null;
    /* 选择题 → 批量移到题库 / 归到记录分组（2026-12-05／2026-12-08）：
       pickMode 打开时每行左侧多一枚小方勾；picks 以 key（ask 消息 id / mid#qi）记；
       两条去处各有一个下拉（记录分组 / 题库分组），互不混用。 */
    var pickMode = false, picks = {};
    var pickBarEl = null, pickCntEl = null, pickGroupEl = null, pickHistGEl = null;
    /* 「⋯」那排批量动作开着没有：进入选择态时先收起来（选择条自己有全选/清空/完成），
       退出时按这个记下的状态还回去。 */
    var histMoreOpen = false;
    /* 存字卡选句面板（2027-01-02）：cardOpen[key] 摊开没有；
       cardSel[key][i] 这一句勾没勾（缺省＝勾上）。 */
    var cardOpen = {}, cardSel = {};

    function pendToast(p) {
      return p && p.kind === 'survey'
        ? 'TA 的问卷还在等你答（' + p.n + ' 题）· 去聊天里答'
        : 'TA 还有一道题在等你答 · 去聊天里答';
    }
    /* 把一条历史题（单题 id 或 mid#qi）收进题库：已收过的直接标 banked；
       收成功后写源上的 bankId 并把 backOn 关掉（反问只走题库版本）。
       返回 {ok,banked,item}，给单条「收进题库」与批量「移到题库」共用。 */
    function bankSourceOf(id, gid) {
      var qk = splitQKey(id);
      if (qk) {
        var sm = null;
        ((XZ.chat(cid) || {}).msgs || []).forEach(function (x) { if (!sm && x.id === qk.mid) sm = x; });
        var ss = surveyOf(sm);
        var q = ss && (ss.qs || [])[qk.qi];
        if (!q) return { ok: false, why: 'bad' };
        if (bankedQ(cid, q)) return { ok: true, banked: true, item: null };
        var qr = bankAdd(cid, {
          type: origTypeOf(q),
          text: q.text, opts: q.opts || [], max: origMaxOf(q) || 3, satMax: q.satMax,
          textMin: q.textMin, textMax: q.textMax,
          from: 'svy:' + qk.mid + '#' + qk.qi, gid: gid
        });
        var qi = qr.ok ? qr.item : (qr.why === 'dup' ? qr.item : null);
        if (qi) { q.bankId = qi.id; q.backOn = false; }
        return { ok: !!qi, why: qr.why, item: qi, banked: !qr.ok && !!qi };
      }
      var m = null;
      ((XZ.chat(cid) || {}).msgs || []).forEach(function (x) { if (!m && x.id === id) m = x; });
      /* 整份问卷（勾的是组行，不是 mid#qi）：把里面每道题都收进题库，已收的跳过。 */
      var sv = surveyOf(m);
      if (sv) {
        var addN = 0, dupN = 0;
        (sv.qs || []).forEach(function (q, i) {
          if (bankedQ(cid, q)) { dupN++; return; }
          var tq = origTypeOf(q);
          var rr = bankAdd(cid, {
            type: tq, text: q.text, opts: q.opts || [], max: origMaxOf(q) || 3, satMax: q.satMax,
            textMin: q.textMin, textMax: q.textMax,
            from: 'svy:' + m.id + '#' + i, gid: gid
          });
          var it = rr.ok ? rr.item : (rr.why === 'dup' ? rr.item : null);
          if (it) { q.bankId = it.id; q.backOn = false; addN++; }
          else dupN++;
        });
        return { ok: addN + dupN > 0, banked: addN === 0, item: null };
      }
      var a = askOf(m);
      if (!a) return { ok: false, why: 'bad' };
      if (bankedAsk(cid, m)) return { ok: true, banked: true, item: null };
      var aot = origTypeOf(a);
      var ar = bankAdd(cid, {
        type: aot, text: m.text, opts: a.opts || [], max: origMaxOf(a) || 3,
        satMax: aot === 'sat' ? satMaxOf(a) : null,
        textMin: a.textMin, textMax: a.textMax,
        from: 'ask:' + m.id, gid: gid
      });
      var ai = ar.ok ? ar.item : (ar.why === 'dup' ? ar.item : null);
      if (ai) { a.bankId = ai.id; a.backOn = false; }
      return { ok: !!ai, why: ar.why, item: ai, banked: !ar.ok && !!ai };
    }
    function paintPickBar() {
      if (!pickBarEl) return;
      pickBarEl.hidden = !pickMode;
      /* 选择态里把「⋯」那排收起来：全选/清空/完成与选择条重复，留着只是两排按钮。 */
      var bulkEl = document.getElementById('askHistBulk');
      if (bulkEl) bulkEl.hidden = pickMode || !histMoreOpen;
      var moreB = document.querySelector('[data-histmore]');
      if (moreB) {
        moreB.setAttribute('aria-expanded', !bulkEl || bulkEl.hidden ? 'false' : 'true');
        moreB.classList.toggle('on', !!bulkEl && !bulkEl.hidden);
      }
      var n = Object.keys(picks).length;
      if (pickCntEl) pickCntEl.textContent = '已选 ' + n + ' 题';
      if (pickGroupEl) {
        var cur = pickGroupEl.value || '';
        var bank = askBankOf(cid);
        var html = '<option value="">未分组</option>';
        bank.groups.forEach(function (g) {
          html += '<option value="' + XZ.esc(g.id) + '">' + XZ.esc(g.name) + '</option>';
        });
        pickGroupEl.innerHTML = html;
        pickGroupEl.value = (cur && bank.groups.some(function (g) { return g.id === cur; })) ? cur : '';
      }
      /* 归到记录分组（2026-12-08）：与题库分组是两本账，别共用一只下拉。 */
      if (pickHistGEl) {
        var curH = pickHistGEl.value || '';
        var groups = histGroupsOf(cid);
        var hh = '<option value="">未分组</option>';
        groups.forEach(function (g) {
          hh += '<option value="' + XZ.esc(g.id) + '">' + XZ.esc(g.name) + '</option>';
        });
        pickHistGEl.innerHTML = hh;
        pickHistGEl.value = (curH && groups.some(function (g) { return g.id === curH; })) ? curH : '';
      }
    }
    function movePicked() {
      var gid = pickGroupEl ? pickGroupEl.value : '';
      var ids = Object.keys(picks);
      if (!ids.length) { XZ.toast('先勾几道题'); return; }
      var added = 0, dup = 0, bad = 0;
      ids.forEach(function (id) {
        var r = bankSourceOf(id, gid);
        if (r.ok) { if (r.banked) dup++; else added++; }
        else bad++;
      });
      XZ.touch();
      picks = {};
      pickMode = false;
      paint();
      paintBackCfg();
      if (paintBankFn) paintBankFn();
      XZ.toast(added ? '已移到题库 ' + added + ' 道' + (dup ? '（' + dup + ' 道已在）' : '')
        : (dup ? '这些题都已在题库' : '没有可移的题'));
    }
    /* 把勾中的记录归到某个记录分组（问卷子题并到它那张卷上）。 */
    function movePickedGroup() {
      var gid = pickHistGEl ? pickHistGEl.value : '';
      var ids = Object.keys(picks), mids = [], seen = {};
      ids.forEach(function (id) {
        var qk = splitQKey(id);
        var mid = qk ? qk.mid : id;
        if (!seen[mid]) { seen[mid] = 1; mids.push(mid); }
      });
      if (!mids.length) { XZ.toast('先勾几道题'); return; }
      var ok = 0;
      mids.forEach(function (mid) { if (histGroupSet(cid, mid, gid)) ok++; });
      XZ.touch();
      picks = {};
      pickMode = false;
      paint();
      XZ.toast(gid
        ? '已归到「' + histGroupName(cid, gid) + '」' + ok + ' 条'
        : '已移出分组 ' + ok + ' 条');
    }

    function labelOfAsk(m) {
      var a = askOf(m);
      var t = TYPE_LABEL[(a && a.type) || 'choice'] || '单选';
      /* 与自己卡片卷头同一口径（2026-12-04）：我发的写「提问 · 单选」，
         TA 问回来的写「反问 · 单选」——列表标签与聊天里那张卡对得上。 */
      return (a && a.by === 'ta') ? '反问 · ' + t : '提问 · ' + t;
    }
    function labelOfGroup(m) {
      var s = surveyOf(m);
      var by = s && s.by === 'ta';
      return (by ? '反问 · 问卷 · ' : '问卷 · ') + ((s && (s.qs || []).length) || 0) + ' 题';
    }
    /* 记录分组：列表上的一枚小标、摊开里的下拉、顶部那排胶囊（2026-12-07）。 */
    function histGroupTag(m) {
      var name = m.hgrp ? histGroupName(cid, m.hgrp) : '';
      return name ? '<span class="dvhist-gtag">' + XZ.esc(name) + '</span>' : '';
    }
    function histGroupSelect(m) {
      var cur = m.hgrp || '';
      var h = '<option value="">未分组</option>';
      histGroupsOf(cid).forEach(function (g) {
        h += '<option value="' + XZ.esc(g.id) + '"' + (g.id === cur ? ' selected' : '') + '>' +
          XZ.esc(g.name) + '</option>';
      });
      return '<div class="askh-hist-gline"><span class="askh-hist-glb">分组</span>' +
        '<select class="input askh-hist-gsel" data-hgrp="' + XZ.esc(m.id) + '"' +
        ' aria-label="这条记录放在哪个分组">' + h + '</select></div>';
    }
    function paintHistGroups() {
      var el = document.querySelector('#askHistGFilter');
      if (!el) return;
      var groups = histGroupsOf(cid);
      if (histFilter !== 'all' && histFilter !== '' &&
          !groups.some(function (g) { return g.id === histFilter; })) histFilter = 'all';
      var real = histFilter !== 'all' && histFilter !== '';
      var h = '<button type="button" data-hfilter="all" class="' +
        (histFilter === 'all' ? 'on' : '') + '">全部</button>' +
        '<button type="button" data-hfilter="none" class="' +
        (histFilter === '' ? 'on' : '') + '">未分组</button>';
      groups.forEach(function (g) {
        h += '<button type="button" data-hfilter="' + XZ.esc(g.id) + '" class="' +
          (histFilter === g.id ? 'on' : '') + '">' + XZ.esc(g.name) + '</button>';
      });
      /* 分组操作跟着胶囊走：不另占一行；只有选中真分组才出改名/删组。 */
      h += '<button type="button" class="askh-hist-gact" data-histgnew="1">＋ 分组</button>';
      if (real) {
        h += '<button type="button" class="askh-hist-gact" data-histgren="1">改名</button>' +
          '<button type="button" class="askh-hist-gact" data-histgdel="1">删组</button>';
      }
      el.innerHTML = h;
    }
    /* 历史页每题右边那枚「可反问」只给能点选作答的题：
       我发的、答过的单选/多选/文字题。**默认勾上**，取消勾选才禁用。 */
    function backableAsk(m) {
      var a = askOf(m);
      if (!a || a.by === 'ta' || m.from === 'ta') return false;
      if (bankedAsk(cid, m)) return false;
      if (a.status !== 'answered' || !String(m.text || '').trim()) return false;
      if (a.refused) return false;   /* 拒答的不是答案（2027-01-02） */
      var t = a.type || 'choice';
      if (t === 'text') return true;   /* 文字题也能反问：卡里写一句（第四轮） */
      if (t === 'sat') return true;    /* 评分也能反问：卡里点一格 */
      return (t === 'choice' || t === 'multi' || t === 'seq') && optCount(a) >= 2;
    }
    /* 问卷里的一题：只给我发的、TA 已经答到的那一题摆勾。 */
    function backableQ(m, i) {
      var s = surveyOf(m);
      if (!s || s.by === 'ta') return false;
      var q = (s.qs || [])[i];
      if (!q || !(s.answers || [])[i]) return false;
      if (bankedQ(cid, q)) return false;
      if (!poolText(q.text)) return false;
      var t = q.type === 'multi' || q.type === 'text' || q.type === 'seq' || q.type === 'sat' ? q.type : 'choice';
      if (t === 'text' || t === 'sat') return true;
      return (q.opts || []).filter(function (o) { return poolText(o); }).length >= 2;
    }
    /* 「反问时会问」那一块：单题、问卷题共用。 */
    function sayHTML(id, sayTxt, he, u, changed) {
      return '<div class="askh-say">' +
        '<div class="askh-say-hd"><span class="askh-say-k">反问时会问</span>' +
        (u && u.n ? '<span class="askh-say-used">问过 ' + u.n + ' 次</span>' : '') +
        (changed ? '<span class="askh-say-b">已改</span>' : '') +
        '<button type="button" class="askh-say-e" data-backed="' + XZ.esc(id) + '">改一句</button></div>' +
        '<p class="askh-say-t">' + XZ.esc(sayTxt || '（空题面）') + '</p>' +
        '<div class="askh-say-edit" hidden>' +
        '<textarea class="input" data-edit-t="' + XZ.esc(id) + '" rows="3">' + XZ.esc(sayTxt) + '</textarea>' +
        '<label class="askh-say-he"><input type="checkbox" data-edit-he="' + XZ.esc(id) + '"' +
        (he ? ' checked' : '') + '> 题里的「他 / 她 / TA」就是 TA</label>' +
        '<p class="askh-say-note">「你 / 我」不用改：TA 问的时候自然反过来。名字没自动换的，在这里写。</p>' +
        '<div class="askh-say-acts">' +
        '<button type="button" class="pbtn ghost" data-edit-save="' + XZ.esc(id) + '">存下</button>' +
        '<button type="button" class="pbtn ghost" data-edit-cancel="' + XZ.esc(id) + '">取消</button>' +
        '</div></div></div>';
    }

    function matchesAsk(m) {
      var a = askOf(m);
      if (!a) return false;
      if (filter === 'back') return a.by === 'ta';
      if (filter === 'survey') return false;
      if (filter !== 'all' && (a.type || 'choice') !== filter) return false;
      var terms = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
      if (!terms.length) return true;
      var chunks = [m.text, (a.opts || []).join(' '), (a.parts || []).join(' '), ansText(m)];
      var hay = chunks.join(' ').toLowerCase();
      return terms.every(function (t) { return hay.indexOf(t) >= 0; });
    }
    function matchesGroup(m) {
      var s = surveyOf(m);
      if (!s) return false;
      if (filter === 'back') return s.by === 'ta';
      if (filter !== 'all' && filter !== 'survey' &&
          !(s.qs || []).some(function (q) { return (q.type || 'choice') === filter; })) return false;
      var terms = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
      if (!terms.length) return true;
      var chunks = [m.text || ''];
      (s.qs || []).forEach(function (q, i) {
        chunks.push(q.text || '', (q.opts || []).join(' '), ansTextQ(q, (s.answers || [])[i], s.by === 'ta'));
      });
      var hay = chunks.join(' ').toLowerCase();
      return terms.every(function (t) { return hay.indexOf(t) >= 0; });
    }
    function groupOpen(m) {
      if (opened[m.id]) return true;
      /* 选择题模式：所有问卷组摊开，逐题小方勾才点得到。 */
      if (pickMode) return true;
      /* 按题型筛时直接摊开：用户点「多选」就是想看每一道多选，不是看一排收着的卷。 */
      if (filter === 'choice' || filter === 'multi' || filter === 'text' || filter === 'seq' || filter === 'sat') return true;
      return !!String(query || '').trim() && matchesGroup(m);
    }

    /* 「存字卡」选句面板（2027-01-02）：把这一条/这一题能当字卡的文字逐条列出来，
       默认全勾，用户自由取消/勾选后点「存入字卡库」一次存进去。 */
    function cardPickHTML(key, items) {
      if (!cardOpen[key] || !items || !items.length) return '';
      var sel = cardSel[key] || {};
      var onN = 0;
      var rows = items.map(function (it, i) {
        var on = sel[i] !== false;
        if (on) onN++;
        return '<label class="askh-cardpick-i' + (on ? ' on' : '') + '">' +
          '<input type="checkbox" data-hcardpick="' + XZ.esc(key) + '" data-hi="' + i + '"' +
          (on ? ' checked' : '') + '>' +
          '<span class="askh-cardpick-t">' + XZ.esc(it.t) + '</span>' +
          (it.tag ? '<em class="askh-cardpick-tag">' + XZ.esc(it.tag) + '</em>' : '') +
          '</label>';
      }).join('');
      return '<div class="askh-cardpick" data-hcardbox="' + XZ.esc(key) + '">' +
        '<div class="askh-cardpick-hd">勾选要存进字卡库的句子</div>' +
        '<div class="askh-cardpick-list">' + rows + '</div>' +
        '<div class="askh-cardpick-ft">' +
        '<button type="button" class="askh-bank-b" data-hcardall="' + XZ.esc(key) + '">全选</button>' +
        '<button type="button" class="askh-bank-b" data-hcardnone="' + XZ.esc(key) + '">清空</button>' +
        '<button type="button" class="askh-bank-b askh-cardpick-save" data-hcardsave="' + XZ.esc(key) + '">存入字卡库（' + onN + '）</button>' +
        '</div></div>';
    }
    /* 勾选变动后只就地同步这一块（不整表重画，免得列表跳回顶上）。 */
    function syncCardPick(box) {
      if (!box) return;
      var key = box.getAttribute('data-hcardbox');
      var sel = cardSel[key] || {};
      var onN = 0;
      box.querySelectorAll('input[data-hcardpick]').forEach(function (cb) {
        var hi = Number(cb.getAttribute('data-hi'));
        var on = !!cb.checked;
        sel[hi] = on;
        var lab = cb.closest('.askh-cardpick-i');
        if (lab) lab.classList.toggle('on', on);
        if (on) onN++;
      });
      cardSel[key] = sel;
      var sv = box.querySelector('[data-hcardsave]');
      if (sv) sv.textContent = '存入字卡库（' + onN + '）';
    }

    /* 历史里给问卷题画的「小卡」：只画这一题，不把整份卷重画一遍。 */
    function miniQHTML(q, ans, by) {
      var t = q.type === 'multi' || q.type === 'text' || q.type === 'seq' || q.type === 'sat' ? q.type : 'choice';
      var picked = !ans ? [] : (Array.isArray(ans.idx) ? ans.idx
        : (Number.isInteger(ans.idx) ? [ans.idx] : []));
      var h = '<div class="msg-bubble askc mini" data-t="' + XZ.esc(t) + '">' +
        '<div class="askc-hd"><span class="askc-tag" aria-hidden="true">问</span>' +
        '<span class="askc-type">' + (by ? '反问 · ' : '问卷 · ') + (TYPE_LABEL[t] || '单选') + '</span>' +
        '<span class="askc-st">' + (ans ? '已答' : '没答') + '</span></div>' +
        '<p class="askc-q">' + XZ.esc(q.text || '') + '</p>';
      if (q.changed) {
        var miniRng = q.changed === 'multi' ? multiRangeText(q) : '';
        h += '<div class="askc-chgline">' + tw(q.changed === 'text'
          ? '原题是' + (TYPE_LABEL[q.fromType] || '选择题') + '，TA 改成了文字题'
          : q.changed === 'sat'
            ? '原题是' + (TYPE_LABEL[q.fromType] || '选择题') + '，TA 改成了评分'
            : q.changed === 'multi'
              ? '原题是单选，TA 改成了多选' + (miniRng ? '（随机定 ' + miniRng + ' 个）' : '')
              : '原题是多选，TA 收成了单选') + '</div>';
      }
      if (t === 'seq') {
        var od = ans && Array.isArray(ans.order) ? ans.order : [];
        h += '<div class="askc-opts done">';
        if (od.length) {
          od.forEach(function (oi, rank) {
            var o = (q.opts || [])[oi];
            h += '<div class="askc-opt' + (rank === 0 ? ' on' : '') + '">' +
              '<span class="askc-no">' + (rank + 1) + '</span>' +
              '<span class="askc-main"><span class="askc-t">' + XZ.esc(o || ('选项 ' + (oi + 1))) + '</span></span>' +
              '<span class="askc-tick" aria-hidden="true"></span></div>';
          });
        } else {
          (q.opts || []).forEach(function (o, j) {
            h += '<div class="askc-opt"><span class="askc-no">' + (j + 1) + '</span>' +
              '<span class="askc-main"><span class="askc-t">' + XZ.esc(o) + '</span></span>' +
              '<span class="askc-tick" aria-hidden="true"></span></div>';
          });
        }
        h += '</div>';
      } else if (t !== 'text' && t !== 'sat') {
        h += '<div class="askc-opts done">';
        (q.opts || []).forEach(function (o, j) {
          var on = picked.indexOf(j) >= 0;
          h += '<div class="askc-opt' + (on ? ' on' : '') + '">' +
            '<span class="askc-no">' + (j + 1) + '</span>' +
            '<span class="askc-main"><span class="askc-t">' + XZ.esc(o) + '</span></span>' +
            '<span class="askc-tick" aria-hidden="true"></span></div>';
        });
        h += '</div>';
      }
      h += '<div class="askc-note">' + XZ.esc(ansTextQ(q, ans, by)) + '</div></div>';
      return h;
    }

    function qRowHTML(m, i, used) {
      var s = surveyOf(m);
      var q = s && (s.qs || [])[i];
      if (!q) return '';
      var t = q.type === 'multi' || q.type === 'text' || q.type === 'seq' || q.type === 'sat' ? q.type : 'choice';
      if ((filter === 'choice' || filter === 'multi' || filter === 'text' || filter === 'seq' || filter === 'sat') && t !== filter) return '';
      var by = s.by === 'ta';
      var ans = (s.answers || [])[i] || null;
      var key = m.id + '#' + i;
      var on = !!opened[key];
      var banked = bankedQ(cid, q);
      var can = !by && !banked && backableQ(m, i);
      var pick = banked
        ? '<span class="askh-pick is-banked" title="已加入题库，反问用题库里的版本"><span>已添加题库</span></span>'
        : (can
          ? '<label class="askh-pick" title="允许 TA 反问我这道题">' +
            '<input type="checkbox" data-back="' + XZ.esc(key) + '"' +
            (q.backOn !== false ? ' checked' : '') + ' aria-label="允许 TA 反问我这道题">' +
            '<span>可反问</span></label>'
          : '');
      /* 已进题库的那几条也允许勾：批量归到记录分组时要选得到它们；
         「移到题库」对它们只会报「已在」。 */
      var sel = pickMode
        ? '<label class="askh-bankpick" title="选择这一条（移题库 / 归组）">' +
          '<input type="checkbox" data-bankpick="' + XZ.esc(key) + '"' +
          (picks[key] ? ' checked' : '') + ' aria-label="选择这一条"></label>'
        : '';
      var say = banked
        ? '<div class="askh-banked-note">已收进题库，反问时会用题库里的版本。</div>'
        : (can
          ? sayHTML(key, q.backText || backSay(cid, q.text, !!q.backHe), !!q.backHe,
              used && used[key], !!q.backText)
          : '');
      var cardItems = histCardItemsOf(q, surveyCardOpts(q, ans, by));
      return '<div class="dvhist-item dvhist-sub' + (on ? ' open' : '') +
        (picks[key] ? ' picked' : '') +
        (pick ? ' has-pick' : '') + (sel ? ' has-bankpick' : '') + '">' +
        sel + pick +
        '<button type="button" class="dvhist-row" data-exp="' + XZ.esc(key) + '" aria-expanded="' + (on ? 'true' : 'false') + '">' +
        '<span class="dvhist-tag">' + XZ.esc((by ? '反问 · ' : '问卷 · ') + (TYPE_LABEL[t] || '单选')) + '</span>' +
        '<span class="dvhist-q">' + XZ.esc(q.text || '（空题面）') + '</span>' +
        '<span class="dvhist-tx">' + XZ.esc(ansTextQ(q, ans, by)) + '</span>' +
        '</button>' +
        (on ? '<div class="dvhist-detail askh-detail">' +
          say +
          '<div class="askh-card"><div class="msg">' + miniQHTML(q, ans, by) + '</div></div>' +
          '<div class="askh-acts">' +
          (by ? '' : '<button type="button" class="pbtn ghost" data-againq="' + XZ.esc(key) + '">再问一次</button>') +
          (banked ? '' : '<button type="button" class="pbtn ghost" data-bankfrom="' + XZ.esc(key) + '">收进题库</button>') +
          (cardItems.length ? '<button type="button" class="pbtn ghost" data-histcard="' + XZ.esc(key) + '">存字卡</button>' : '') +
          '<button type="button" class="pbtn ghost" data-goto="' + XZ.esc(m.id) + '">去聊天里看</button>' +
          '<button type="button" class="pbtn ghost askh-del" data-histdel="' + XZ.esc(key) + '">删掉这题</button>' +
          '</div>' +
          cardPickHTML(key, cardItems) +
          '</div>' : '') +
        '</div>';
    }

    function rowHTML(m, used) {
      var on = !!opened[m.id];
      var a = askOf(m);
      var u = (used && used[m.id]) || null;
      /* 勾选框是 .dvhist-row（一枚 button）的兄弟，不能嵌在按钮里；
         绝对定位在整条右上角，点它不会展开/收起这一条。
         **默认勾上**（2026-12-04 第五轮用户口径：默认就会随机反问；
         只有用户取消勾选才禁用这一道）。 */
      var banked = bankedAsk(cid, m);
      var can = !banked && backableAsk(m);
      var pick = banked
        ? '<span class="askh-pick is-banked" title="已加入题库，反问用题库里的版本"><span>已添加题库</span></span>'
        : (can
          ? '<label class="askh-pick" title="允许 TA 反问我这道题">' +
            '<input type="checkbox" data-back="' + XZ.esc(m.id) + '"' +
            (a && a.backOn !== false && !a.noBack ? ' checked' : '') + ' aria-label="允许 TA 反问我这道题">' +
            '<span>可反问</span></label>'
          : '');
      var sel = pickMode
        ? '<label class="askh-bankpick" title="选择这一条（移题库 / 归组）">' +
          '<input type="checkbox" data-bankpick="' + XZ.esc(m.id) + '"' +
          (picks[m.id] ? ' checked' : '') + ' aria-label="选择这一条"></label>'
        : '';
      /* 摊开后先给一眼「反问时会问什么」：人称换好的那一句，旁边一枚「改一句」。
         没勾也在——先看清楚再决定勾不勾。点「改一句」就地摊开一小块改写区，
         不再叠一层弹层（弹层会把这一页关掉）。 */
      var say = banked
        ? '<div class="askh-banked-note">已收进题库，反问时会用题库里的版本。</div>'
        : (can
          ? sayHTML(m.id, backSayOf(cid, m), a && !!a.backHe, u, a && !!a.backText)
          : '');
      var cardItems = a ? histCardItemsOf(a, askCardOpts(a)) : [];
      return '<div class="dvhist-item' + (on ? ' open' : '') +
        (waiting(m) ? ' is-wait' : '') +
        (picks[m.id] ? ' picked' : '') +
        (pick ? ' has-pick' : '') + (sel ? ' has-bankpick' : '') + '">' +
        sel + pick +
        '<button type="button" class="dvhist-row" data-exp="' + XZ.esc(m.id) + '" aria-expanded="' + (on ? 'true' : 'false') + '">' +
        '<span class="dvhist-when">' + XZ.esc(XZ.hm(m.t)) + '</span>' +
        '<span class="dvhist-tag">' + XZ.esc(labelOfAsk(m)) + '</span>' +
        histGroupTag(m) +
        '<span class="dvhist-q">' + XZ.esc(m.text || '（只有配图，没写题目）') + '</span>' +
        '<span class="dvhist-tx">' + XZ.esc(ansText(m)) + '</span>' +
        '</button>' +
        (on ? '<div class="dvhist-detail askh-detail">' +
          say +
          /* 历史里那张卡是只读副本：反问卡还在等答时也要 `ro`，
             免得点选项落到这份副本上（真作答在聊天页）。 */
          '<div class="askh-card"><div class="msg">' + render(m, true) + '</div></div>' +
          histGroupSelect(m) +
          '<div class="askh-acts">' +
          (a && a.by === 'ta'
            ? ''
            : '<button type="button" class="pbtn ghost" data-again="' + XZ.esc(m.id) + '">再问一次</button>' +
              (banked ? '' : '<button type="button" class="pbtn ghost" data-bankfrom="' + XZ.esc(m.id) + '">收进题库</button>')) +
          (cardItems.length ? '<button type="button" class="pbtn ghost" data-histcard="' + XZ.esc(m.id) + '">存字卡</button>' : '') +
          '<button type="button" class="pbtn ghost" data-goto="' + XZ.esc(m.id) + '">去聊天里看</button>' +
          '<button type="button" class="pbtn ghost askh-del" data-histdel="' + XZ.esc(m.id) + '">删掉这条</button>' +
          '</div>' +
          cardPickHTML(m.id, cardItems) +
          '</div>' : '') +
        '</div>';
    }

    /* 问卷组：一条目录行 + 「查看全部」；点行体展开逐题子行。 */
    function surveyRowHTML(m, used) {
      var s = surveyOf(m);
      if (!s) return '';
      var qs = s.qs || [];
      var by = s.by === 'ta';
      var on = groupOpen(m);
      var nDone = by
        ? qs.filter(function (q, i) { return !!(s.answers || [])[i]; }).length
        : (s.answers || []).length;
      var st = s.status === 'done'
        ? (by ? '你交卷了' : '已交卷')
        : (by ? '等你答 ' + nDone + '/' + qs.length : 'TA 答了 ' + nDone + '/' + qs.length);
      var kids = on ? qs.map(function (q, i) { return qRowHTML(m, i, used); }).join('') : '';
      var bankedN = qs.filter(function (q) { return bankedQ(cid, q); }).length;
      var btag = bankedN
        ? '<span class="askh-grp-banked">已进题库' +
          (bankedN < qs.length ? ' ' + bankedN + '/' + qs.length : '') + '</span>'
        : '';
      /* 卷头已经报了「问卷 · N 题」，正文别再重复一遍前缀——只摆第一道题。 */
      var sub = String(m.text || '').replace(/^(?:反问 · )?问卷 · \d+ 题：/, '').trim();
      if (!sub) sub = (qs[0] && qs[0].text) || '（问卷）';
      /* 选择态里整份问卷也要能勾（归组时它是一条记录；移到题库＝把里面每道题都收进去）。 */
      var sel = pickMode
        ? '<label class="askh-bankpick" title="选中整份问卷">' +
          '<input type="checkbox" data-bankpick="' + XZ.esc(m.id) + '"' +
          (picks[m.id] ? ' checked' : '') + ' aria-label="选中整份问卷"></label>'
        : '';
      /* 整份问卷的候选句子：逐题摊平、按句面去重（与 histCardItems 同一套口径）。 */
      var cardItems = [], cardSeen = {};
      qs.forEach(function (q, i) {
        histCardItemsOf(q, surveyCardOpts(q, (s.answers || [])[i] || null, by)).forEach(function (it) {
          if (cardSeen[it.t]) return;
          cardSeen[it.t] = 1;
          cardItems.push(it);
        });
      });
      return '<div class="dvhist-item svygrp' + (on ? ' open' : '') +
        (s.status === 'done' ? '' : ' is-wait') + (picks[m.id] ? ' picked' : '') +
        (sel ? ' has-bankpick' : '') + '">' +
        sel +
        '<button type="button" class="dvhist-row has-all" data-exp="' + XZ.esc(m.id) + '" aria-expanded="' + (on ? 'true' : 'false') + '">' +
        '<span class="dvhist-when">' + XZ.esc(XZ.hm(m.t)) + '</span>' +
        '<span class="dvhist-tag">' + XZ.esc(labelOfGroup(m)) + '</span>' +
        histGroupTag(m) +
        btag +
        '<span class="dvhist-q">' + XZ.esc(sub) + '</span>' +
        '<span class="dvhist-tx">' + XZ.esc(st) + '</span>' +
        '</button>' +
        '<button type="button" class="askh-all" data-svyall="' + XZ.esc(m.id) + '">查看全部</button>' +
        (on ? '<div class="dvhist-detail askh-detail">' +
          histGroupSelect(m) +
          '<div class="askh-acts">' +
          (cardItems.length ? '<button type="button" class="pbtn ghost" data-histcard="' + XZ.esc(m.id) + '">整份存字卡</button>' : '') +
          (bankedN >= qs.length ? '' : '<button type="button" class="pbtn ghost" data-banksvy="' + XZ.esc(m.id) + '">整份收进题库</button>') +
          '<button type="button" class="pbtn ghost askh-del" data-histdel="' + XZ.esc(m.id) + '">删掉整份</button>' +
          '</div>' +
          cardPickHTML(m.id, cardItems) +
          kids + '</div>' : '') +
        '</div>';
    }

    function paint() {
      if (!listEl) return;
      paintHistGroups();
      var all = historyGroups(cid);
      var items = all.filter(function (m) {
        /* 分组筛在前：'all' 全看，'' 只看未分组，其余只看那组。 */
        if (histFilter !== 'all' && (m.hgrp || '') !== histFilter) return false;
        return m.kind === 'ask' ? matchesAsk(m) : matchesGroup(m);
      });
      var used = backUsed(cid);
      /* 按天分段（2026-12-08）：原来每张卡都重复「12 · 07 周一 · 22:32」，
         十条记录就把日期说了十遍。现在一条日期分隔线管这一天，卡里只留时刻。 */
      var lastDay = '';
      listEl.innerHTML = items.length
        ? items.map(function (m) {
          var d = XZ.dayLabel(m.t);
          var head = '';
          if (d !== lastDay) {
            lastDay = d;
            head = '<div class="dvhist-day"><span>' + XZ.esc(d) + '</span></div>';
          }
          return head + (m.kind === 'ask' ? rowHTML(m, used) : surveyRowHTML(m, used));
        }).join('')
        : (all.length
          ? '<div class="empty">' + (histFilter !== 'all'
            ? '这个分组里还没有记录。切回「全部」看别的。'
            : '没有找到这一题。换个词，或清空筛选。') + '</div>'
          : '<div class="empty dvhist-empty">' +
            '<p>还没有提过问。写一道题发出去，TA 答完就会记在这里。</p>' +
            '<button type="button" class="pbtn" data-goask="1">去提一道题</button></div>');
      var nQ = 0, nS = 0;
      items.forEach(function (m) {
        if (m.kind === 'ask') { nQ++; return; }
        nS++;
        nQ += (surveyOf(m).qs || []).length;
      });
      if (countEl) {
        countEl.textContent = (query.trim() || filter !== 'all' || histFilter !== 'all')
          ? '找到 ' + nQ + ' 题 · ' + nS + ' 份问卷'
          : '共 ' + nQ + ' 题 · ' + nS + ' 份问卷';
      }
      if (qxEl) qxEl.hidden = !query.length;
      var seg = document.querySelector('.askh-seg');
      if (seg) seg.querySelectorAll('[data-f]').forEach(function (b) {
        b.classList.toggle('on', b.dataset.f === filter);
      });
      var pmBtn = document.querySelector('[data-pickmode]');
      if (pmBtn) pmBtn.textContent = pickMode ? '完成' : '选择';
      /* 选择态给整页挂个标记：摊开里的「整份收进题库/分组下拉」这类动作先藏掉，
         免得一边勾一边点到别的。 */
      var rootEl = listEl && listEl.closest ? listEl.closest('.dvhist') : null;
      if (rootEl) {
        rootEl.classList.toggle('pick-on', pickMode);
        /* 一条记录都没有时，搜索/分组/题型这些筛子全是死的——收起来只留空态。 */
        rootEl.classList.toggle('is-empty-all', !all.length);
      }
      paintPickBar();
      hydrate(listEl);
    }

    var body =
      '<div class="dvhist askh" data-htab="log">' +
      /* 顶部三个 tag（2026-12-07）：记录 / 题库 / 设置。三块原本一条长滚里前后交错，
         现在用 data-htab 只显示当前那一段；所有老 id 与监听都不动。 */
      '<div class="seg askh-hist-tabs" id="askhHistTabs" role="tablist" aria-label="提问记录分区">' +
      '<button type="button" data-htab="log" id="askhTabLog" role="tab" aria-selected="true" aria-controls="askHistList" tabindex="0" class="on">记录</button>' +
      '<button type="button" data-htab="bank" id="askhTabBank" role="tab" aria-selected="false" aria-controls="askhBank" tabindex="-1">题库</button>' +
      '<button type="button" data-htab="cfg" id="askhTabCfg" role="tab" aria-selected="false" aria-controls="askhBackCtl" tabindex="-1">设置</button>' +
      '</div>' +
      '<div class="dvhist-find" data-htab-part="log">' + (XZ.icon.search || '') +
      '<input class="input dvhist-qin" id="askHistQ" type="search" placeholder="搜题目、选项或答案" autocomplete="off" enterkeyhint="search" aria-label="搜索提问记录">' +
      '<button class="dvhist-qx" type="button" id="askHistQX" aria-label="清空搜索" hidden>×</button>' +
      '</div>' +
      '<div class="dvhist-tools" data-htab-part="log">' +
      '<div class="dvhist-count" id="askHistCount" aria-live="polite"></div>' +
      '<button type="button" class="dvhist-tool" data-histexp="1" title="按当前分组导出 JSON">导出</button>' +
      '<button type="button" class="dvhist-tool askh-hist-more" data-histmore="1" aria-expanded="false" aria-label="更多题目操作">⋯</button>' +
      '</div>' +
      /* 记录分组：全部 / 未分组 / 自建组，操作（＋分组/改名/删组）并进同一行；
         分组名输入框只在编辑时出现，不再常占一行。
         2026-12-08：行首加一枚 9.5px 的「分组」小标——去掉胶囊外壳后，两排都以
         「全部」开头，不标一下读作两排同类东西（题型的字自己说得清，不标）。 */
      '<div class="askh-frow" data-htab-part="log">' +
      '<span class="askh-frow-k" aria-hidden="true">分组</span>' +
      '<div class="seg askh-hist-gfilter" id="askHistGFilter" role="group" aria-label="记录分组"></div>' +
      '</div>' +
      '<div class="askh-hist-gedit" id="askHistGEdit" data-htab-part="log" hidden>' +
      '<input class="input" id="askHistGName" maxlength="12" autocomplete="off" placeholder="分组名">' +
      '<button type="button" class="askh-back-b" data-histgsave="1">存下</button>' +
      '</div>' +
      /* TA 反问我：总开关 ＋ 频率（三档快捷 ＋ 任意 0~100）＋ 全选/清空 ＋ 说明。
         频率记这一位（settings.byCid[cid].askBackPct），总开关走权限 perm.askBack；
         每题进不进池由下面那枚「可反问」勾选——**默认全部勾上**，
         取消勾选才是禁用这一道（第五轮用户口径）。 */
      '<div class="askh-back">' +
      '<div class="askh-cfg-h" data-htab-part="cfg">反问节奏</div>' +
      '<div class="askh-back-hd" data-htab-part="cfg">' +
      '<span class="askh-back-t">TA 反问我</span>' +
      '<span class="askh-back-sub" id="askhBackCnt">答完有时问回你</span>' +
      '<input type="checkbox" class="sw" id="askhBack" role="switch" aria-label="TA 反问我">' +
      '</div>' +
      '<div class="askh-back-ctl" id="askhBackCtl">' +
      '<div class="askh-back-freq" data-htab-part="cfg">' +
      '<span class="askh-back-lb">答完题</span>' +
      '<div class="seg askh-back-seg" id="askhBackSeg" role="group" aria-label="反问频率快捷档">' +
      '<button type="button" data-p="5">很少</button>' +
      '<button type="button" data-p="15">偶尔</button>' +
      '<button type="button" data-p="30">常常</button>' +
      '</div>' +
      '<span class="askh-back-pct">' +
      '<input id="askhBackPct" type="number" min="0" max="100" inputmode="numeric" aria-label="反问概率">' +
      '<span>%</span></span>' +
      '</div>' +
      '<div class="askh-back-bulk" data-htab-part="log" id="askHistBulk" hidden>' +
      '<span class="askh-back-lb">题目</span>' +
      '<button type="button" class="askh-back-b" data-backall="1">全选</button>' +
      '<button type="button" class="askh-back-b" data-backall="0">清空</button>' +
      '<button type="button" class="askh-back-b" data-backtry="1">试一个</button>' +
      '<button type="button" class="askh-back-b" data-surveytry="1">试一份问卷</button>' +
      '<button type="button" class="askh-back-b" data-pickmode="1">选择</button>' +
      '</div>' +
      /* TA 已经挂了一张在等你答：说清是单题还是问卷、几题，并给一枚直达。
         没挂时不占位；「试一个」被挡也看这一行。 */
      '<div class="askh-pend" id="askhPend" hidden data-htab-part="log">' +
      '<span class="askh-pend-t" id="askhPendT"></span>' +
      '<button type="button" class="askh-back-b" data-gopend="1">去聊天里答</button>' +
      '<button type="button" class="askh-back-b" data-droppend="1">清掉这张</button>' +
      '</div>' +
      /* 最短间隔（第四轮）：默认关。开了以后两次**自动**反问至少隔 N 分钟；
         手动「试一个」不受它管。 */
      '<div class="askh-back-gap" data-htab-part="cfg" title="两次自动反问之间至少隔多久；「试一个」不受它管">' +
      '<span class="askh-back-lb">间隔</span>' +
      '<input type="checkbox" class="sw" id="askhBackGapOn" role="switch" aria-label="最短间隔">' +
      '<span class="askh-back-gap-t">至少隔</span>' +
      '<input id="askhBackGapN" type="number" min="1" max="1440" inputmode="numeric" aria-label="间隔分钟">' +
      '<span class="askh-back-gap-t">分钟</span>' +
      '</div>' +
      /* TA 出问卷 / 换题型（2026-12-04 第六轮）：
         问卷＝答完你的题、或 TA 主动开口那一拍，按这个概率组一份 2~4 题的卷；
         换题型＝每题被问回来时，可概率改成文字题；多选题在文字未命中时
         可概率收成单选。两格都落这一位。 */
      '<div class="askh-cfg-h" data-htab-part="cfg">问卷与题型</div>' +
      '<div class="askh-back-more" data-htab-part="cfg">' +
      '<div class="askh-back-row">' +
      '<span class="askh-back-lb">问卷</span>' +
      '<span class="askh-back-pct">' +
      '<input id="askhSurveyPct" type="number" min="0" max="100" inputmode="numeric" aria-label="TA 出问卷的概率">' +
      '<span>%</span></span>' +
      '<span class="askh-back-more-t">答完抽一份 2~4 题的卷</span>' +
      '</div>' +
      /* 发出提问时当场反问：一半问回刚发的那道，一半从题池随机抽。 */
      '<div class="askh-back-row">' +
      '<span class="askh-back-lb">发出时</span>' +
      '<span class="askh-back-pct">' +
      '<input id="askhEchoPct" type="number" min="0" max="100" inputmode="numeric" aria-label="发出提问时当场反问的概率">' +
      '<span>%</span></span>' +
      '<span class="askh-back-more-t">发出提问时，TA 有概率当场问回来</span>' +
      '</div>' +
      '<div class="askh-back-row">' +
      '<span class="askh-back-lb">闲聊时</span>' +
      '<span class="askh-back-pct">' +
      '<input id="askhChatPct" type="number" min="0" max="100" inputmode="numeric" aria-label="正常聊天回话时反问的概率">' +
      '<span>%</span></span>' +
      '<span class="askh-back-more-t">TA 正常回话时，有概率问回来</span>' +
      '</div>' +
      /* TA 拒答（2027-01-02）：到点该答你的题时按概率拒答，非常小概率；与独立「设置」页写同一格。 */
      '<div class="askh-back-row">' +
      '<span class="askh-back-lb">拒答</span>' +
      '<span class="askh-back-pct">' +
      '<input id="askhRefusePct" type="number" min="0" max="100" inputmode="numeric" aria-label="TA 拒答的概率">' +
      '<span>%</span></span>' +
      '<span class="askh-back-more-t">到点该答你的题时按概率拒答，非常小概率</span>' +
      '</div>' +
      '<div class="askh-back-row askh-back-types">' +
      '<span class="askh-back-lb">换题型</span>' +
      '<span class="askh-back-more-t">反问时可以让 TA 换个问法</span>' +
      '<input type="checkbox" class="sw" id="askhTypesOn" role="switch" aria-label="反问时换题型">' +
      /* 概率不再挤在标题那一行：第二行两格（改成文字 / 改成评分）＋多选收成单选；
         2026-12-27 加评分小概率，关掉时整组一起灰下去，读作「这一组不生效」。 */
      '<div class="askh-back-tset">' +
      '<label class="askh-back-tf"><span>改成文字</span>' +
      '<span class="askh-back-pct"><input id="askhTypeText" type="number" min="0" max="100" inputmode="numeric" aria-label="改成文字题的概率"><span>%</span></span></label>' +
      '<label class="askh-back-tf"><span>改成评分</span>' +
      '<span class="askh-back-pct"><input id="askhTypeSat" type="number" min="0" max="100" inputmode="numeric" aria-label="改成评分题的概率"><span>%</span></span></label>' +
      '<label class="askh-back-tf"><span>多选收成单选</span>' +
      '<span class="askh-back-pct"><input id="askhTypeSingle" type="number" min="0" max="100" inputmode="numeric" aria-label="多选收成单选的优先"><span>%</span></span></label>' +
      '</div>' +
      '</div>' +
      /* 答题时换题型（2026-12-24；2026-12-27 加评分）：你发单选题 / 多选题给 TA，TA 作答前按概率换题型答。
         与回复设置「TA 反问我」那一行写同一格（settings.byCid[cid].askAnsTypes）。 */
      '<div class="askh-back-row askh-back-types askh-back-anstypes">' +
      '<span class="askh-back-lb">答题换题型</span>' +
      '<span class="askh-back-more-t">你发单选 / 多选题时，TA 作答前按概率换个题型答</span>' +
      '<input type="checkbox" class="sw" id="askhAnsTypesOn" role="switch" aria-label="答题时换题型">' +
      '<div class="askh-back-tset askh-ans-tset">' +
      '<label class="askh-back-tf"><span>单选→多选</span>' +
      '<span class="askh-back-pct"><input id="askhAnsTypeMulti" type="number" min="0" max="100" inputmode="numeric" aria-label="单选题改多选作答的概率"><span>%</span></span></label>' +
      '<label class="askh-back-tf"><span>多选→单选</span>' +
      '<span class="askh-back-pct"><input id="askhAnsTypeSingle" type="number" min="0" max="100" inputmode="numeric" aria-label="多选题收成单选作答的概率"><span>%</span></span></label>' +
      '<label class="askh-back-tf"><span>改成文字</span>' +
      '<span class="askh-back-pct"><input id="askhAnsTypeText" type="number" min="0" max="100" inputmode="numeric" aria-label="改成文字题作答的概率"><span>%</span></span></label>' +
      '<label class="askh-back-tf"><span>改成评分</span>' +
      '<span class="askh-back-pct"><input id="askhAnsTypeSat" type="number" min="0" max="100" inputmode="numeric" aria-label="改成评分题作答的概率"><span>%</span></span></label>' +
      '</div>' +
      '</div>' +
      /* 问卷题目从哪抽：历史（我答过的题）／题型库。默认两边都开；
         单题反问不受它管。两边都关＝不出问卷（概率照写也不出）。 */
      '<div class="askh-back-row askh-back-srcs">' +
      '<span class="askh-back-lb">问卷题目</span>' +
      '<label class="askh-back-src"><input type="checkbox" id="askhSurveySrcHis"> 历史</label>' +
      '<label class="askh-back-src"><input type="checkbox" id="askhSurveySrcBank"> 题型库</label>' +
      '</div>' +
      '</div>' +
      /* 反问时的称呼：自动识别 / 手动设置两种模式（2026-12-04 第三轮）。
         自动＝现读联系人名字与我的昵称＋下面加的外号；手动＝只用列出的词。
         展开区就地摊在设置卡里，不另开弹层。 */
      '<div class="askh-cfg-h" data-htab-part="cfg">称呼</div>' +
      '<div class="askh-names" id="askhNames" data-htab-part="cfg">' +
      '<button type="button" class="askh-names-hd" data-namesopen="1" aria-expanded="false">' +
      '<span class="askh-back-lb">称呼</span>' +
      '<span class="askh-names-sum" id="askhNamesSum"></span>' +
      '<span class="askh-names-go" aria-hidden="true">›</span>' +
      '</button>' +
      '<div class="askh-names-bd" id="askhNamesBd" hidden>' +
      '<div class="seg askh-names-seg" id="askhNamesMode" role="group" aria-label="称呼识别模式">' +
      '<button type="button" data-nm="auto">自动识别</button>' +
      '<button type="button" data-nm="manual">手动设置</button>' +
      '</div>' +
      '<p class="askh-names-tip" id="askhNamesTip"></p>' +
      '<div class="askh-names-grp">' +
      '<div class="askh-names-k">联系人的称呼 → 你</div>' +
      '<div class="askh-names-chips" id="askhNamesTa"></div>' +
      '<div class="askh-names-add">' +
      '<input class="input" id="askhNameTaIn" maxlength="16" autocomplete="off" placeholder="再加一个（外号 / 简称）">' +
      '<button type="button" data-nameadd="ta">加</button>' +
      '</div></div>' +
      '<div class="askh-names-grp">' +
      '<div class="askh-names-k">我的称呼 → 我</div>' +
      '<div class="askh-names-chips" id="askhNamesMe"></div>' +
      '<div class="askh-names-add">' +
      '<input class="input" id="askhNameMeIn" maxlength="16" autocomplete="off" placeholder="再加一个（外号 / 简称）">' +
      '<button type="button" data-nameadd="me">加</button>' +
      '</div></div>' +
      '<div class="askh-names-acts">' +
      '<button type="button" class="askh-back-b" data-namesreseed="1">把现在的名字加进列表</button>' +
      '</div>' +
      '</div></div>' +
      /* 题型库（2026-12-04 第六轮）：跟历史里的题一起进池，也会被拿来组问卷。
         就地展开，不另开 sheet——弹层会把这一页关掉，筛选/滚动全丢。 */
      '<div class="askh-bank" id="askhBank" data-htab-part="bank" role="tabpanel" aria-labelledby="askhTabBank">' +
      '<button type="button" class="askh-names-hd" data-bankopen="1" aria-expanded="false">' +
      '<span class="askh-back-lb">题型库</span>' +
      '<span class="askh-names-sum" id="askhBankSum"></span>' +
      '<span class="askh-names-go" aria-hidden="true">›</span>' +
      '</button>' +
      '<div class="askh-bank-bd" id="askhBankBd" hidden>' +
      '<p class="askh-bank-tip" id="askhBankTip"></p>' +
      /* AI 出题（2026-12-05，js/ask-ai.js）：接 OpenAI 兼容接口，按世界观＋这一位的
         人设出题，进共享题库（默认这一位可问），中了概率就当场问一道。
         块按配置现画；XZ.AskAI 没加载时留空，其余题型库照常可用。
         功能开关里收起「AI 出题」时整块不摆（2026-12-08）——抽屉行没了，题库深处
         还留一块配置等于没收干净。 */
      (XZ.featOn && !XZ.featOn('askai') ? '' :
        (XZ.AskAI && XZ.AskAI.bankBlockHTML ? XZ.AskAI.bankBlockHTML(cid) : '')) +
      /* 共享库之后，批量导入/整包收进题库只会默认给当前这一位；
         要一次放给另一位（或整本收回），用这两枚，不必逐条改。 */
      '<div class="askh-bank-tools">' +
      /* 与记录页同一只搜索框（放大镜 ＋ 清空 ×）：原来题库这枚是裸 input，
         既没图标也没有一键清空（Android WebView 不会给 type=search 画 ×）。 */
      '<div class="dvhist-find askh-bank-find">' + (XZ.icon.search || '') +
      '<input class="input askh-bank-qin dvhist-qin" id="askhBankQ" type="search" placeholder="搜题库里的题" autocomplete="off" enterkeyhint="search" aria-label="搜索题型库">' +
      '<button class="dvhist-qx" type="button" id="askhBankQX" aria-label="清空题库搜索" hidden>×</button>' +
      '</div>' +
      '<button type="button" class="dvhist-tool" data-bankexp="1" title="按当前分组导出 JSON">导出</button>' +
      '<button type="button" class="dvhist-tool askh-bank-more" data-bankmore="1" aria-expanded="false" aria-label="更多题库操作">⋯</button>' +
      '</div>' +
      '<div class="askh-bank-pall" id="askhBankPall" hidden>' +
      '<button type="button" class="askh-back-b" data-bankpall="1">这一位全可问</button>' +
      '<button type="button" class="askh-back-b" data-bankpnone="1">这一位全不问</button>' +
      '<button type="button" class="askh-back-b" data-bankpickmode="1">选择</button>' +
      '</div>' +
      /* 题型库自己按题型分格看：题多时不用在一长串里找「哪道是排序」。
         行首「题型」小标与下一行「分组」同起，两排胶囊左缘对得齐。 */
      '<div class="askh-frow">' +
      '<span class="askh-frow-k" aria-hidden="true">题型</span>' +
      '<div class="seg askh-bank-filter" id="askhBankFilter" role="group" aria-label="题型库筛选">' +
      '<button type="button" data-bfilter="all" class="on">全部</button>' +
      '<button type="button" data-bfilter="choice">单选</button>' +
      '<button type="button" data-bfilter="multi">多选</button>' +
      '<button type="button" data-bfilter="seq">排序</button>' +
      '<button type="button" data-bfilter="text">文字题</button>' +
      '<button type="button" data-bfilter="sat">评分</button>' +
      '</div>' +
      '</div>' +
      /* 分组：全部 / 未分组 / 自建组；＋ 分组就地加一个。行首一枚「分组」小标。 */
      '<div class="askh-frow">' +
      '<span class="askh-frow-k" aria-hidden="true">分组</span>' +
      '<div class="seg askh-bank-gfilter" id="askhBankGFilter" role="group" aria-label="题库分组"></div>' +
      '</div>' +
      '<div class="askh-bank-gedit" id="askhBankGEdit" hidden>' +
      '<input class="input" id="askhBankGName" maxlength="12" autocomplete="off" placeholder="分组名">' +
      '<button type="button" class="askh-back-b" data-bankgsave="1">存下</button>' +
      '</div>' +
      '<div id="askhBankList"></div>' +
      /* 题库批量（2026-12-08）：AI 出题一天能攒十几道，逐条停用/删除太费手。
         入口在「⋯」里的「选择」，勾上后这一条两行的小条出现。 */
      '<div class="askh-pickbar" id="askhBankPickBar" hidden>' +
      '<div class="askh-pickbar-r1">' +
      '<span class="askh-pickbar-n" id="askhBankPickCnt">已选 0 道</span>' +
      '<button type="button" class="askh-back-b" data-bankpickall="1">全选</button>' +
      '<button type="button" class="askh-back-b" data-bankpicknone="1">清空</button>' +
      '<button type="button" class="askh-back-b" data-bankpickdone="1">完成</button>' +
      '</div>' +
      '<div class="askh-pickbar-r2">' +
      '<span class="askh-pickbar-k">归组</span>' +
      '<span class="askh-pickbar-set">' +
      '<select class="askh-pickgroup" id="askhBankPickG" aria-label="归到哪个题库分组"></select>' +
      '<button type="button" class="askh-back-b" data-bankpickgroup="1">移入</button>' +
      '</span>' +
      '<span class="askh-pickbar-set">' +
      '<button type="button" class="askh-back-b" data-bankpickoff="1">停用</button>' +
      '<button type="button" class="askh-back-b" data-bankpickon="1">启用</button>' +
      '<button type="button" class="askh-back-b" data-bankpickdel="1">删除</button>' +
      '</span>' +
      '</div>' +
      '</div>' +
      '<button type="button" class="askh-back-b" data-banknew="1">＋ 加一道</button>' +
      '<div class="askh-bank-form" id="askhBankForm" hidden>' +
      '<div class="seg askh-bank-seg" id="askhBankType" role="group" aria-label="题库题型">' +
      '<button type="button" data-btype="choice">单选</button>' +
      '<button type="button" data-btype="multi">多选</button>' +
      '<button type="button" data-btype="seq">排序</button>' +
      '<button type="button" data-btype="text">文字题</button>' +
      '<button type="button" data-btype="sat">评分</button>' +
      '</div>' +
      '<select class="input askh-bank-gsel" id="askhBankGid" aria-label="这道题放在哪个分组"></select>' +
      '<input class="input" id="askhBankText" autocomplete="off" placeholder="题面">' +
      '<textarea class="input" id="askhBankOpts" rows="3" placeholder="一行一个答案（文字题不用填）"></textarea>' +
      '<label class="askh-bank-max">最多选 <input type="number" id="askhBankMax" min="2" max="20" inputmode="numeric" value="3"></label>' +
      '<label class="askh-bank-max" id="askhBankSatMaxBox" hidden>满分 <input type="number" id="askhBankSatMax" min="5" max="100" inputmode="numeric" value="10"></label>' +
      '<label class="askh-bank-max" id="askhBankTextBox" hidden>回复字卡 <input type="number" id="askhBankTextMin" min="1" max="99" inputmode="numeric" value="1"> ~ <input type="number" id="askhBankTextMax" min="1" max="99" inputmode="numeric" value="2"> 张</label>' +
      /* 共享题库之后，这一道给谁问是每道题自己的事：默认只有当前这一位。 */
      '<div class="askh-bank-perms"><span class="askh-bank-perms-k">谁能问</span>' +
      '<div class="askh-bank-perms-c" id="askhBankPerms"></div></div>' +
      '<div class="askh-bank-acts">' +
      '<button type="button" class="pbtn ghost" data-banksave="1">存下</button>' +
      '<button type="button" class="pbtn ghost" data-bankcancel="1">取消</button>' +
      '</div></div>' +
      '</div></div>' +
      '</div>' +
      '<p class="askh-back-tip" id="askhBackTip" data-htab-part="cfg"></p>' +
      '</div>' +
      /* 选择模式：勾几条一起办。2026-12-08 起分两行——上面是选择本身，
         下面是两种去处（归到记录分组 / 收进题库），两个下拉各带一个词的头。 */
      '<div class="askh-pickbar" id="askhPickBar" hidden data-htab-part="log">' +
      '<div class="askh-pickbar-r1">' +
      '<span class="askh-pickbar-n" id="askhPickCnt">已选 0 题</span>' +
      '<button type="button" class="askh-back-b" data-pickall="1">全选</button>' +
      '<button type="button" class="askh-back-b" data-picknone="1">清空</button>' +
      '<button type="button" class="askh-back-b" data-pickcancel="1">完成</button>' +
      '</div>' +
      '<div class="askh-pickbar-r2">' +
      '<span class="askh-pickbar-k">归组</span>' +
      '<select class="askh-pickgroup" id="askhPickHistG" aria-label="归到哪个记录分组"></select>' +
      '<button type="button" class="askh-back-b" data-movehistg="1">移入</button>' +
      '<span class="askh-pickbar-k">题库</span>' +
      '<select class="askh-pickgroup" id="askhPickGroup" aria-label="移到哪个题库分组"></select>' +
      '<button type="button" class="askh-back-b" data-movepick="1">移到题库</button>' +
      '</div>' +
      '</div>' +
      '<div class="dvhist-bar" data-htab-part="log">' +
      /* 题型这排也补一枚「题型」小标：与下一行「分组」的小标同宽同起，
         两排胶囊的左缘才对得齐（2026-12-08 排版）。430 宽量过还有 30px 余量。 */
      '<span class="askh-frow-k" aria-hidden="true">题型</span>' +
      '<div class="seg dvhist-seg askh-seg">' +
      '<button type="button" data-f="all" class="on">全部</button>' +
      '<button type="button" data-f="choice">单选</button>' +
      '<button type="button" data-f="multi">多选</button>' +
      '<button type="button" data-f="seq">排序</button>' +
      '<button type="button" data-f="text">文字题</button>' +
      '<button type="button" data-f="sat">评分</button>' +
      '<button type="button" data-f="survey">问卷</button>' +
      '<button type="button" data-f="back">反问</button>' +
      '</div></div>' +
      '<div id="askHistList" data-htab-part="log" role="tabpanel" aria-labelledby="askhTabLog"></div>' +
      '</div>';

    XZ.sheet('提问记录 · ' + XZ.contactName(), body, function (bd) {
      listEl = bd.querySelector('#askHistList');
      countEl = bd.querySelector('#askHistCount');
      qEl = bd.querySelector('#askHistQ');
      qxEl = bd.querySelector('#askHistQX');
      pickBarEl = bd.querySelector('#askhPickBar');
      pickCntEl = bd.querySelector('#askhPickCnt');
      pickGroupEl = bd.querySelector('#askhPickGroup');
      pickHistGEl = bd.querySelector('#askhPickHistG');

      /* 顶部三 tag（2026-12-07 用户「顶部需要有 tag 切换，功能分开更方便点击」）：
         记录 / 题库 / 设置。只切根节点的 data-htab，由 CSS 藏起另外两段；
         各块自己的 hidden（试一个被挡、题库折叠、选中组才出改名…）一律照旧。
         ⚠ 初始那一次 applyHistTab 要放到 onReady 末尾（题库的点击先绑上）。 */
      var histTab = 'log';
      /* 记住上次停在哪一块（2026-12-08 小组节）：统计／通话记录两页早就把视图记在
         本机（xuzika-stats-view / xuzika-calllog-view），这一页照同一副形制。
         ⚠ 只认用户亲手点的 tag；AI 出题正门带 {bank:true} 进来不覆盖存档，
           下次自己打开仍回到上次停留的那一块。 */
      var histStored = '';
      try {
        var hv = JSON.parse(localStorage.getItem('xuzika-ask-hist-view') || 'null');
        if (hv && (hv.tab === 'log' || hv.tab === 'bank' || hv.tab === 'cfg')) histStored = hv.tab;
      } catch (e) {}
      var histRoot = bd.querySelector('.dvhist.askh');
      var histTabBtns = bd.querySelectorAll('#askhHistTabs [data-htab]');
      function applyHistTab(tab, persist) {
        histTab = tab === 'bank' || tab === 'cfg' ? tab : 'log';
        if (histRoot) histRoot.setAttribute('data-htab', histTab);
        histTabBtns.forEach(function (b) {
          var on = b.getAttribute('data-htab') === histTab;
          b.classList.toggle('on', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
          b.setAttribute('tabindex', on ? '0' : '-1');
        });
        /* ⚠ #askhBackCtl 是结构容器：它包着频率、批量动作、待答提示、
           称呼与题库。切成记录/题库时必须先放出来，否则整段跟着「TA 反问我
           关着」一起收起；只有回到设置页才按开关重算。 */
        var hCtl = bd.querySelector('#askhBackCtl');
        if (hCtl) {
          if (histTab === 'cfg') { try { paintBackCfg(); } catch (e) {} }
          else hCtl.hidden = false;
        }
        if (histTab === 'bank') {
          var hb = bd.querySelector('[data-bankopen]');
          var hbd = bd.querySelector('#askhBankBd');
          if (hb && hbd && hbd.hidden) hb.click();
        }
        /* 只记「用户亲手点的这一块」：初始落点与 {bank:true} 直跳都不算。 */
        if (persist) {
          try { localStorage.setItem('xuzika-ask-hist-view', JSON.stringify({ tab: histTab })); } catch (e) {}
        }
      }
      var histTabsEl = bd.querySelector('#askhHistTabs');
      if (histTabsEl) {
        histTabsEl.addEventListener('click', function (e) {
          var b = e.target && e.target.closest ? e.target.closest('[data-htab]') : null;
          if (b) applyHistTab(b.getAttribute('data-htab'), true);
        });
        /* 键盘/读屏：←/→ 与 Home/End 在三块之间走（与 app.js 的 wireTabs 同一副口径）。
           这里只有三枚，照抄那一小段比跨文件取工具更稳。 */
        histTabsEl.addEventListener('keydown', function (e) {
          var bs = [].slice.call(histTabBtns);
          var i = bs.indexOf(document.activeElement);
          if (i < 0) return;
          var j = -1;
          if (e.key === 'ArrowRight') j = (i + 1) % bs.length;
          else if (e.key === 'ArrowLeft') j = (i - 1 + bs.length) % bs.length;
          else if (e.key === 'Home') j = 0;
          else if (e.key === 'End') j = bs.length - 1;
          if (j < 0) return;
          e.preventDefault();
          bs[j].focus();
          applyHistTab(bs[j].getAttribute('data-htab'), true);
        });
      }
      paint();

      /* ---- TA 反问我：总开关 ＋ 频率 ＋ 全选/清空 ＋ 每题勾选 ---- */
      var backSw = bd.querySelector('#askhBack');
      var backCtl = bd.querySelector('#askhBackCtl');
      var backTip = bd.querySelector('#askhBackTip');
      var backCnt = bd.querySelector('#askhBackCnt');
      var backPctIn = bd.querySelector('#askhBackPct');
      var backGapSw = bd.querySelector('#askhBackGapOn');
      var backGapN = bd.querySelector('#askhBackGapN');
      var surveyPctIn = bd.querySelector('#askhSurveyPct');
      var echoPctIn = bd.querySelector('#askhEchoPct');
      var chatPctIn = bd.querySelector('#askhChatPct');
      var refusePctIn = bd.querySelector('#askhRefusePct');
      var typesOn = bd.querySelector('#askhTypesOn');
      var typeTextIn = bd.querySelector('#askhTypeText');
      var typeSatIn = bd.querySelector('#askhTypeSat');
      var typeSingleIn = bd.querySelector('#askhTypeSingle');
      var ansTypesOn = bd.querySelector('#askhAnsTypesOn');
      var ansTypeMultiIn = bd.querySelector('#askhAnsTypeMulti');
      var ansTypeSingleIn = bd.querySelector('#askhAnsTypeSingle');
      var ansTypeTextIn = bd.querySelector('#askhAnsTypeText');
      var ansTypeSatIn = bd.querySelector('#askhAnsTypeSat');
      var srcHis = bd.querySelector('#askhSurveySrcHis');
      var srcBank = bd.querySelector('#askhSurveySrcBank');
      var pendEl = bd.querySelector('#askhPend');
      var pendT = bd.querySelector('#askhPendT');
      function paintBackCfg() {
        if (!backSw) return;
        var on = backOn(cid);
        var pct = backPct(cid);
        backSw.checked = on;
        /* 只有「设置」页才按总开关把整块收起；记录/题库页里 ctl 还装着
           批量动作与题库，收起会把它们一起藏掉（2026-12-07 三 tag 后的口径）。 */
        backCtl.hidden = !on && histTab === 'cfg';
        if (backPctIn) backPctIn.value = pct;
        var gap = backGapCfg(cid);
        if (backGapSw) backGapSw.checked = gap.on;
        if (backGapN) {
          backGapN.value = gap.min;
          backGapN.disabled = !gap.on;
        }
        if (surveyPctIn) surveyPctIn.value = surveyPct(cid);
        if (echoPctIn) echoPctIn.value = echoPct(cid);
        if (chatPctIn) chatPctIn.value = chatBackPct(cid);
        if (refusePctIn) refusePctIn.value = refusePct(cid);
        var tc = typesCfg(cid);
        if (typesOn) typesOn.checked = tc.on;
        if (typeTextIn) { typeTextIn.value = tc.text; typeTextIn.disabled = !tc.on; }
        if (typeSatIn) { typeSatIn.value = tc.sat; typeSatIn.disabled = !tc.on; }
        if (typeSingleIn) { typeSingleIn.value = tc.single; typeSingleIn.disabled = !tc.on; }
        var ac = ansTypesCfg(cid);
        if (ansTypesOn) ansTypesOn.checked = ac.on;
        if (ansTypeMultiIn) { ansTypeMultiIn.value = ac.multi; ansTypeMultiIn.disabled = !ac.on; }
        if (ansTypeSingleIn) { ansTypeSingleIn.value = ac.single; ansTypeSingleIn.disabled = !ac.on; }
        if (ansTypeTextIn) { ansTypeTextIn.value = ac.text; ansTypeTextIn.disabled = !ac.on; }
        if (ansTypeSatIn) { ansTypeSatIn.value = ac.sat; ansTypeSatIn.disabled = !ac.on; }
        var sf = surveyFrom(cid);
        if (srcHis) srcHis.checked = sf.history;
        if (srcBank) srcBank.checked = sf.bank;
        var pend = taPendingInfo(cid);
        if (pendEl) pendEl.hidden = !pend;
        if (pendT && pend) {
          pendT.textContent = pend.kind === 'survey'
            ? 'TA 的问卷还在等你答（' + pend.n + ' 题）'
            : 'TA 的一道题还在等你答';
        }
        bd.querySelectorAll('#askhBackSeg [data-p]').forEach(function (b) {
          b.classList.toggle('on', Number(b.dataset.p) === pct);
        });
        var eligible = allPoolItems(cid).length;
        var n = backPool(cid).length;
        var usedN = backUsedTotal(cid);
        var bankN = askBankOf(cid).items.length;
        if (backCnt) {
          backCnt.textContent = on
            ? (eligible
                ? (n === 0 ? '已勾 0 / ' + eligible + ' · 还不会问'
                           : '已勾 ' + n + ' / ' + eligible +
                             (bankN ? ' · 题库 ' + bankN : '') +
                             (usedN ? ' · 问过 ' + usedN + ' 次' : ''))
                : '还没有能反问的题')
            : '答完有时问回你';
        }
        backTip.textContent = on
          ? (n ? '默认全部可用：勾上的 ' + n + ' 道会被随机问回来，可以重复；取消勾选就禁用这一道。'
               : '现在一道都没勾——在下面勾上想让 TA 问回来的题。')
          : '打开后，TA 答完你的题有时会问回你。';
      }
      if (backSw) {
        backSw.addEventListener('change', function () {
          XZ.permSet('askBack', !!backSw.checked, cid);
          paintBackCfg();
        });
        bd.querySelectorAll('#askhBackSeg [data-p]').forEach(function (b) {
          b.addEventListener('click', function () {
            XZ.askBackSet(Number(b.dataset.p), cid);
            paintBackCfg();
          });
        });
        /* 任意概率（0~100）：与三档快捷写同一格。 */
        if (backPctIn) {
          backPctIn.addEventListener('change', function () {
            XZ.askBackSet(backPctIn.value, cid);
            paintBackCfg();
          });
        }
        /* 最短间隔（默认关）：开关与分钟写同一对格；关着时数字框读作灰。 */
        if (backGapSw) {
          backGapSw.addEventListener('change', function () {
            var g = backGapCfg(cid);
            XZ.askBackGapSet(cid, !!backGapSw.checked, g.min);
            paintBackCfg();
          });
        }
        if (backGapN) {
          backGapN.addEventListener('change', function () {
            var g = backGapCfg(cid);
            XZ.askBackGapSet(cid, g.on, backGapN.value);
            paintBackCfg();
          });
        }
        /* 问卷概率与换题型：与回复设置「TA 反问我」那一行写同一格。 */
        if (surveyPctIn) {
          surveyPctIn.addEventListener('change', function () {
            XZ.askSurveySet(surveyPctIn.value, cid);
            paintBackCfg();
          });
        }
        if (echoPctIn) {
          echoPctIn.addEventListener('change', function () {
            XZ.askEchoSet(echoPctIn.value, cid);
            paintBackCfg();
          });
        }
        if (chatPctIn) {
          chatPctIn.addEventListener('change', function () {
            XZ.askChatSet(chatPctIn.value, cid);
            paintBackCfg();
          });
        }
        if (refusePctIn) {
          refusePctIn.addEventListener('change', function () {
            XZ.askRefuseSet(refusePctIn.value, cid);
            paintBackCfg();
          });
        }
        if (typesOn) {
          typesOn.addEventListener('change', function () {
            var tc = typesCfg(cid);
            XZ.askTypesSet(cid, { on: !!typesOn.checked, text: tc.text, sat: tc.sat, single: tc.single });
            paintBackCfg();
          });
        }
        [typeTextIn, typeSatIn, typeSingleIn].forEach(function (el) {
          if (!el) return;
          el.addEventListener('change', function () {
            var tc = typesCfg(cid);
            XZ.askTypesSet(cid, {
              on: tc.on,
              text: typeTextIn ? typeTextIn.value : tc.text,
              sat: typeSatIn ? typeSatIn.value : tc.sat,
              single: typeSingleIn ? typeSingleIn.value : tc.single
            });
            paintBackCfg();
          });
        });
        /* 答题换题型（2026-12-24；2026-12-27 加评分）：开关与四格概率写 settings.byCid[cid].askAnsTypes。 */
        if (ansTypesOn) {
          ansTypesOn.addEventListener('change', function () {
            var ac = ansTypesCfg(cid);
            XZ.askAnsTypesSet(cid, { on: !!ansTypesOn.checked, text: ac.text, sat: ac.sat, multi: ac.multi, single: ac.single });
            paintBackCfg();
          });
        }
        [ansTypeMultiIn, ansTypeSingleIn, ansTypeTextIn, ansTypeSatIn].forEach(function (el) {
          if (!el) return;
          el.addEventListener('change', function () {
            var ac = ansTypesCfg(cid);
            XZ.askAnsTypesSet(cid, {
              on: ac.on,
              text: ansTypeTextIn ? ansTypeTextIn.value : ac.text,
              sat: ansTypeSatIn ? ansTypeSatIn.value : ac.sat,
              multi: ansTypeMultiIn ? ansTypeMultiIn.value : ac.multi,
              single: ansTypeSingleIn ? ansTypeSingleIn.value : ac.single
            });
            paintBackCfg();
          });
        });
        [srcHis, srcBank].forEach(function (el) {
          if (!el) return;
          el.addEventListener('change', function () {
            XZ.askSurveyFromSet(cid, {
              history: srcHis ? !!srcHis.checked : true,
              bank: srcBank ? !!srcBank.checked : true
            });
            paintBackCfg();
          });
        });
        /* 全选 / 清空：只动能反问的那批。 */
        bd.querySelectorAll('[data-backall]').forEach(function (b) {
          b.addEventListener('click', function () {
            backMarkAll(cid, b.getAttribute('data-backall') === '1');
            paint();
            paintBackCfg();
          });
        });
        /* 试一个：不等概率、不等答完，当场抽一道问回来（看效果 / 排查用）。 */
        bd.querySelectorAll('[data-backtry]').forEach(function (b) {
          b.addEventListener('click', function () {
            var r = backTry(cid);
            if (r.ok) {
              XZ.toast('TA 问了一题 · 回聊天里答');
              paint();
              paintBackCfg();
              return;
            }
            XZ.toast(r.why === 'empty' ? '先勾一道题'
              : r.why === 'pending' ? pendToast(r.pend)
              : r.why === 'off' ? '先打开「TA 反问我」'
              : '群里不反问');
            if (r.why === 'pending') paint();
            paintBackCfg();
          });
        });
        /* 每题那枚勾：写回那条消息的 ask.backOn（跟着聊天存档走）。 */
        bd.addEventListener('change', function (e) {
          /* 这条记录放进哪个分组（2026-12-07）：问卷整份一条，子题不另设。 */
          var hsel = e.target && e.target.closest ? e.target.closest('select[data-hgrp]') : null;
          if (hsel) {
            histGroupSet(cid, hsel.getAttribute('data-hgrp'), hsel.value);
            paint();
            XZ.toast(hsel.value ? '已放进分组' : '已移到未分组');
            return;
          }
          var bp = e.target && e.target.closest ? e.target.closest('input[data-bankpick]') : null;
          if (bp) {
            var bpid = bp.getAttribute('data-bankpick');
            if (bp.checked) picks[bpid] = 1; else delete picks[bpid];
            var bpCard = bp.closest('.dvhist-item');
            if (bpCard) bpCard.classList.toggle('picked', !!bp.checked);
            paintPickBar();
            return;
          }
          var cb = e.target && e.target.closest ? e.target.closest('input[data-back]') : null;
          if (cb) {
            backMark(cid, cb.getAttribute('data-back'), cb.checked);
            paintBackCfg();
            return;
          }
          /* 改写区里那枚「他 / 她 / TA 就是 TA」：没手改过的句子跟着重算。
             单题、问卷题、题型库三种 id 都要认（bank: / mid#qi / mid）。 */
          var heCb = e.target && e.target.closest ? e.target.closest('input[data-edit-he]') : null;
          if (!heCb) return;
          var heSay = heCb.closest('.askh-say');
          var heId = heCb.getAttribute('data-edit-he');
          if (!heSay || !heId) return;
          var baseText = '';
          if (/^bank:/.test(heId)) {
            var bit = findBankItem(cid, heId);
            if (bit) baseText = bit.text;
          } else {
            var hq = splitQKey(heId);
            if (hq) {
              var hsm = null;
              XZ.chat(cid).msgs.forEach(function (x) { if (!hsm && x.id === hq.mid) hsm = x; });
              var hss = surveyOf(hsm);
              var hqq = hss && (hss.qs || [])[hq.qi];
              if (hqq) baseText = hqq.text;
            } else {
              var heMsg = null;
              XZ.chat(cid).msgs.forEach(function (x) { if (x.id === heId) heMsg = x; });
              if (heMsg) baseText = heMsg.text;
            }
          }
          if (!baseText) return;
          var heTa = heSay.querySelector('textarea');
          var prevAuto = backSay(cid, baseText, !heCb.checked);
          var nextAuto = backSay(cid, baseText, !!heCb.checked);
          if (heTa && (!heTa.value.trim() || heTa.value.trim() === prevAuto)) heTa.value = nextAuto;
        });
        paintBackCfgFn = paintBackCfg;
        paintBackCfg();

        /* ---- 反问时的称呼：自动识别 / 手动设置 ---- */
        var nmBd = bd.querySelector('#askhNamesBd');
        var nmSum = bd.querySelector('#askhNamesSum');
        var nmTip = bd.querySelector('#askhNamesTip');
        var nmTa = bd.querySelector('#askhNamesTa');
        var nmMe = bd.querySelector('#askhNamesMe');
        var nmMode = bd.querySelector('#askhNamesMode');
        function nameChips(list, side, autoName, mode) {
          if (!list.length) return '<span class="askh-nc is-none">（没有）</span>';
          return list.map(function (n) {
            /* 自动认到的那一个不给 ×：要删就切「手动设置」（切过去会铺进列表）。 */
            var isAuto = mode === 'auto' && n === autoName;
            return '<span class="askh-nc' + (isAuto ? ' is-auto' : '') + '">' + XZ.esc(n) +
              (isAuto
                ? '<small>自动</small>'
                : '<button type="button" class="askh-nc-x" data-namedel="' + side +
                  '" data-name="' + XZ.esc(n) + '" aria-label="删掉这个称呼">×</button>') +
              '</span>';
          }).join('');
        }
        function paintNames() {
          if (!nmBd) return;
          var nm = namesOf(cid);
          if (nmMode) nmMode.querySelectorAll('[data-nm]').forEach(function (b) {
            b.classList.toggle('on', b.dataset.nm === nm.mode);
          });
          if (nmSum) {
            var all = nm.ta.concat(nm.me);
            nmSum.textContent = all.length
              ? (nm.mode === 'manual' ? '手动 · ' : '自动 · ') +
                all.slice(0, 3).join(' / ') + (all.length > 3 ? ' 等 ' + all.length + ' 个' : '')
              : '还没设';
          }
          if (nmTa) nmTa.innerHTML = nameChips(nm.ta, 'ta', nm.autoTa, nm.mode);
          if (nmMe) nmMe.innerHTML = nameChips(nm.me, 'me', nm.autoMe, nm.mode);
          if (nmTip) {
            nmTip.textContent = nm.mode === 'manual'
              ? '只用下面列出的词，不做自动识别；空着就一个字都不换。'
              : '自动认：联系人现在的名字 → 你、你的昵称 → 我（单字不自动认）；外号 / 简称在下面加。自带的两个不能单独删——要删就切「手动设置」（会铺进列表）。';
          }
        }
        var nmHd = bd.querySelector('[data-namesopen]');
        if (nmHd && nmBd) {
          nmHd.addEventListener('click', function () {
            var open = nmBd.hidden;
            nmBd.hidden = !open;
            nmHd.setAttribute('aria-expanded', open ? 'true' : 'false');
            if (open) paintNames();
          });
        }
        if (nmMode) {
          nmMode.querySelectorAll('[data-nm]').forEach(function (b) {
            b.addEventListener('click', function () {
              namesMode(cid, b.getAttribute('data-nm'));
              paintNames();
              paint();
              if (paintBackCfgFn) paintBackCfgFn();
            });
          });
        }
        function nameAddFrom(side) {
          var inp = bd.querySelector(side === 'me' ? '#askhNameMeIn' : '#askhNameTaIn');
          var res = nameAdd(cid, side, inp ? inp.value : '');
          if (!res.ok) {
            XZ.toast(res.why === 'dup' ? '这个词已经在列表里了'
              : res.why === 'full' ? '最多 ' + NAME_MAX + ' 个称呼'
              : '先写一个称呼');
            return;
          }
          if (res.one) XZ.toast('单字容易误伤，建议两个字以上；可以先看预览');
          if (inp) inp.value = '';
          paintNames();
          paint();
          if (paintBackCfgFn) paintBackCfgFn();
        }
        bd.querySelectorAll('[data-nameadd]').forEach(function (b) {
          b.addEventListener('click', function () { nameAddFrom(b.getAttribute('data-nameadd')); });
        });
        [['ta', '#askhNameTaIn'], ['me', '#askhNameMeIn']].forEach(function (pair) {
          var inp = bd.querySelector(pair[1]);
          if (!inp) return;
          inp.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.keyCode === 13) {
              e.preventDefault();
              nameAddFrom(pair[0]);
            }
          });
        });
        bd.querySelectorAll('[data-namesreseed]').forEach(function (b) {
          b.addEventListener('click', function () {
            namesReseed(cid);
            paintNames();
            paint();
            if (paintBackCfgFn) paintBackCfgFn();
            XZ.toast('已把现在的名字加进列表');
          });
        });
        /* 称呼 chip 上的 ×（委托：chips 每次重画，不逐枚绑）。 */
        bd.addEventListener('click', function (e) {
          var x = e.target && e.target.closest ? e.target.closest('[data-namedel]') : null;
          if (!x) return;
          nameDel(cid, x.getAttribute('data-namedel'), x.getAttribute('data-name'));
          paintNames();
          paint();
          if (paintBackCfgFn) paintBackCfgFn();
        });
        paintNames();
      }

      /* ---- 题型库：就地展开，增删改都只重画这一块（不整页重渲） ---- */
      (function () {
        var bankBd = bd.querySelector('#askhBankBd');
        var bankSum = bd.querySelector('#askhBankSum');
        var bankTip = bd.querySelector('#askhBankTip');
        var bankPermsEl = bd.querySelector('#askhBankPerms');
        var bankList = bd.querySelector('#askhBankList');
        var bankForm = bd.querySelector('#askhBankForm');
        var bankText = bd.querySelector('#askhBankText');
        var bankOpts = bd.querySelector('#askhBankOpts');
        var bankMax = bd.querySelector('#askhBankMax');
        var bankSatMax = bd.querySelector('#askhBankSatMax');
        var bankSatMaxBox = bd.querySelector('#askhBankSatMaxBox');
        var bankTextMin = bd.querySelector('#askhBankTextMin');
        var bankTextMax = bd.querySelector('#askhBankTextMax');
        var bankTextBox = bd.querySelector('#askhBankTextBox');
        var bankType = bd.querySelector('#askhBankType');
        var bankFilterEl = bd.querySelector('#askhBankFilter');
        var bankGFilterEl = bd.querySelector('#askhBankGFilter');
        var bankGName = bd.querySelector('#askhBankGName');
        var bankGSave = bd.querySelector('[data-bankgsave]');
        var bankGid = bd.querySelector('#askhBankGid');
        var bankQ = bd.querySelector('#askhBankQ');
        var bankQx = bd.querySelector('#askhBankQX');
        var bankPickBar = bd.querySelector('#askhBankPickBar');
        var bankPickCnt = bd.querySelector('#askhBankPickCnt');
        var bankPickSel = bd.querySelector('#askhBankPickG');
        var bankPickModeBtn = bd.querySelector('[data-bankpickmode]');
        var editId = null;
        var formType = 'choice';
        var bankFilter = 'all';
        var bankGFilter = 'all';
        var bankQuery = '';
        /* 题库批量（2026-12-08）：选择态、已勾的 id、摊开看答案的 id。 */
        var bankPickMode = false, bankPicks = {}, bankOpen = {};
        /* 「⋯」里的全可问/全不问/选择那一排开着没有：选择态时收起来（底下另有条），
           退出按这个状态还回去。 */
        var bankPallOpen = false;
        var bankRenaming = '';
        var formPerms = {};
        function setFormType(t) {
          formType = t === 'multi' || t === 'seq' || t === 'text' || t === 'sat' ? t : 'choice';
          if (bankType) bankType.querySelectorAll('[data-btype]').forEach(function (b) {
            b.classList.toggle('on', b.getAttribute('data-btype') === formType);
          });
          if (bankOpts) bankOpts.hidden = formType === 'text' || formType === 'sat';
          if (bankMax && bankMax.parentNode) bankMax.parentNode.hidden = formType !== 'multi';
          if (bankSatMaxBox) bankSatMaxBox.hidden = formType !== 'sat';
          if (bankTextBox) bankTextBox.hidden = formType !== 'text';
        }
        function paintGroupControls() {
          var bank = askBankOf(cid);
          if (bankGFilter !== 'all' && bankGFilter !== '' &&
              !bank.groups.some(function (g) { return g.id === bankGFilter; })) bankGFilter = 'all';
          if (bankGFilterEl) {
            var h = '<button type="button" data-gfilter="all" class="' +
              (bankGFilter === 'all' ? 'on' : '') + '">全部</button>' +
              '<button type="button" data-gfilter="none" class="' +
              (bankGFilter === '' ? 'on' : '') + '">未分组</button>';
            bank.groups.forEach(function (g) {
              h += '<button type="button" data-gfilter="' + XZ.esc(g.id) + '" class="' +
                (bankGFilter === g.id ? 'on' : '') + '">' + XZ.esc(g.name) + '</button>';
            });
            var realG0 = bankGFilter !== 'all' && bankGFilter !== '';
            h += '<button type="button" class="askh-hist-gact" data-bankgnew="1">＋ 分组</button>';
            if (realG0) {
              h += '<button type="button" class="askh-hist-gact" data-bankgren="1">改名</button>' +
                '<button type="button" class="askh-hist-gact" data-bankgdel="1">删组</button>';
            }
            bankGFilterEl.innerHTML = h;
          }
          if (bankGid) {
            var cur = bankGid.value || '';
            var oh = '<option value="">未分组</option>';
            bank.groups.forEach(function (g) {
              oh += '<option value="' + XZ.esc(g.id) + '">' + XZ.esc(g.name) + '</option>';
            });
            bankGid.innerHTML = oh;
            bankGid.value = (cur && bank.groups.some(function (g) { return g.id === cur; })) ? cur : '';
          }
          /* 改名/删组跟着胶囊行重画，不再单独显隐。 */
        }
        function paintTip() {
          if (!bankTip) return;
          var bank = askBankOf(cid);
          var n = bank.items.filter(function (it) { return it.on && bankAllowed(it, cid); }).length;
          /* 报数已经在抬头那行（「N 道 · 这一位可问 M」），这里只说规矩，不再重复一遍数字。 */
          bankTip.textContent = '共享题库 · 所有联系人共用，每道题单独设「谁能问」';
        }
        /* 题库批量（2026-12-08）：条上的勾、底下的条、右上的「选择」三处同一条账。 */
        function bankPickSync() {
          if (bankPickBar) bankPickBar.hidden = !bankPickMode;
          if (bankPickCnt) bankPickCnt.textContent = '已选 ' + Object.keys(bankPicks).length + ' 道';
          if (bankPickModeBtn) bankPickModeBtn.textContent = '选择';
          /* 选择态里把那排（全可问/全不问/选择）收起来，别和底下的条重复。 */
          var pal = bd.querySelector('#askhBankPall');
          if (pal) pal.hidden = bankPickMode || !bankPallOpen;
          var moreB = bd.querySelector('[data-bankmore]');
          if (moreB) {
            moreB.setAttribute('aria-expanded', pal && !pal.hidden ? 'true' : 'false');
            moreB.classList.toggle('on', !!pal && !pal.hidden);
          }
          if (bankPickSel) {
            var cur = bankPickSel.value || '';
            var bank = askBankOf(cid);
            var h = '<option value="">未分组</option>';
            bank.groups.forEach(function (g) {
              h += '<option value="' + XZ.esc(g.id) + '">' + XZ.esc(g.name) + '</option>';
            });
            bankPickSel.innerHTML = h;
            bankPickSel.value = (cur && bank.groups.some(function (g) { return g.id === cur; })) ? cur : '';
          }
        }
        /* 题面底下的只读答案：不点「改正」也能看一眼这题有哪些选项；
           单选 / 多选的答案还能快捷存进字卡库（2026-12-24）：每句一枚「存」＋底下一枚「全部存进字卡库」。 */
        function bankOptsHTML(it) {
          var opts = it.opts || [];
          if (!opts.length) {
            var only = it.type === 'text' ? '文字题 · TA 从字卡库抽 ' + textRangeText(it) + ' 张答你'
              : it.type === 'sat' ? '评分 · 1~' + satMaxClamp(it.satMax) + ' 分' : '这道题还没有答案';
            return '<p class="askh-bank-optx">' + XZ.esc(only) + '</p>';
          }
          var canCard = bankCardable(it);
          var h = '<div class="askh-bank-opts">';
          opts.forEach(function (o, i) {
            h += '<span class="askh-bank-opt"><i>' + XZ.esc(letterOf(i)) + '</i>' +
              '<span>' + XZ.esc(o) + '</span>' +
              (canCard
                ? '<button type="button" class="askh-bank-optb" data-bankoptcard="' + XZ.esc(it.id) +
                  '" data-bankopti="' + i + '" title="把这句答案存进字卡库" aria-label="把这句答案存进字卡库">存</button>'
                : '') +
              '</span>';
          });
          if (it.type === 'multi') {
            h += '<em class="askh-bank-optn">最多勾 ' + (it.max || 3) + ' 个</em>';
          }
          if (canCard) {
            h += '<div class="askh-bank-optfoot">' +
              '<span>存进字卡库后，聊天里联系人可以用这些答案当字卡</span>' +
              '<button type="button" class="askh-bank-b" data-bankcard="' + XZ.esc(it.id) + '">全部存进字卡库</button>' +
              '</div>';
          }
          h += '</div>';
          return h;
        }
        /* 勾中的题一起办：停用 / 启用 / 删除 / 移入某个题库分组。 */
        function bankGroupNameOf(cid, gid) {
          var name = '';
          askBankOf(cid).groups.forEach(function (g) { if (g.id === gid) name = g.name; });
          return name;
        }
        function bankPickApply(kind) {
          var ids = Object.keys(bankPicks);
          if (!ids.length) { XZ.toast('先勾几道题'); return; }
          var n = ids.length;
          var finish = function (msg) {
            bankPicks = {};
            bankPickMode = false;
            paintBank();
            paint();
            if (paintBackCfgFn) paintBackCfgFn();
            XZ.toast(msg);
          };
          if (kind === 'off' || kind === 'on') {
            ids.forEach(function (id) { bankMark(cid, id, kind === 'on'); });
            finish((kind === 'on' ? '已启用 ' : '已停用 ') + n + ' 道');
            return;
          }
          if (kind === 'gid') {
            var gid = bankPickSel ? bankPickSel.value : '';
            ids.forEach(function (id) { bankSet(cid, id, { gid: gid }); });
            finish(gid ? '已移入「' + bankGroupNameOf(cid, gid) + '」' + n + ' 道' : '已移出分组 ' + n + ' 道');
            return;
          }
          if (kind === 'del') {
            var ask = XZ.confirm
              ? XZ.confirm({
                title: '删掉这 ' + n + ' 道题',
                body: '只从题型库里删，历史里的题不受影响。',
                okText: '删掉', danger: true
              })
              : Promise.resolve(true);
            ask.then(function (ok) {
              if (!ok) return;
              ids.forEach(function (id) { bankDel(cid, id); });
              finish('已删掉 ' + n + ' 道');
            });
          }
        }
        /* 群聊不参与反问（组卷/单题都跳过群），权限 chip 只摆单聊联系人。 */
        function permContacts() {
          return (XZ.contacts ? XZ.contacts() : []).filter(function (c) {
            return c.kind !== 'group';
          });
        }
        function paintFormPerms() {
          if (!bankPermsEl) return;
          bankPermsEl.innerHTML = permContacts().map(function (c) {
            var on = !!formPerms[c.id];
            return '<button type="button" class="askh-bank-pc' + (on ? ' on' : '') + '"'
              + ' data-bankpermc="' + XZ.esc(c.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">'
              + XZ.esc(c.name || '联系人') + '</button>';
          }).join('');
        }
        function paintBank() {
          var bank = askBankOf(cid);
          var canN = bank.items.filter(function (it) { return it.on && bankAllowed(it, cid); }).length;
          if (bankSum) {
            bankSum.textContent = bank.items.length
              ? bank.items.length + ' 道 · 这一位可问 ' + canN +
                (bank.groups.length ? ' · ' + bank.groups.length + ' 组' : '')
              : '还没有题';
          }
          paintTip();
          paintGroupControls();
          if (!bankList) return;
          var terms = String(bankQuery || '').toLowerCase().split(/\s+/).filter(Boolean);
          var show = bank.items.filter(function (it) {
            if (bankFilter !== 'all' && it.type !== bankFilter) return false;
            if (bankGFilter !== 'all' && (it.gid || '') !== bankGFilter) return false;
            if (!terms.length) return true;
            var g = null;
            bank.groups.forEach(function (x) { if (!g && x.id === it.gid) g = x; });
            var hay = [it.text, (it.opts || []).join(' '), g ? g.name : ''].join(' ').toLowerCase();
            return terms.every(function (t) { return hay.indexOf(t) >= 0; });
          });
          bankList.innerHTML = show.length
            ? show.map(function (it) {
              var g = null;
              bank.groups.forEach(function (x) { if (!g && x.id === it.gid) g = x; });
              var picked = !!bankPicks[it.id];
              var open = !!bankOpen[it.id];
              var canCard = bankCardable(it);
              return '<div class="askh-bank-i' + (bankPickMode ? ' pickmode' : '') +
                (picked ? ' picked' : '') + '">' +
                /* 两行一条：上行读题（题型/分组/AI 小标 ＋ 题面，最多两行），
                   下行放状态与动作——开关、能不能问、发/改/删不再和题面挤一行
                   （2026-12-08 用户「提问页面 UI 还能怎么优化」：原来六个零件
                   同权重平铺，读起来像一排调试按钮）。 */
                '<div class="askh-bank-l1">' +
                (bankPickMode
                  ? '<label class="askh-bank-pick" title="选中这道题">' +
                    '<input type="checkbox" data-bankpickb="' + XZ.esc(it.id) + '"' +
                    (picked ? ' checked' : '') + ' aria-label="选中这道题"></label>'
                  : '') +
                '<span class="askh-bank-tag">' + XZ.esc(TYPE_LABEL[it.type] || '单选') + '</span>' +
                (g ? '<span class="askh-bank-gtag">' + XZ.esc(g.name) + '</span>' : '') +
                (it.from === 'ai' ? '<span class="askh-bank-aitag" title="AI 出的题">AI</span>' : '') +
                /* 题面本身是按钮：点一下摊开只读答案（2026-12-08）；
                   右端那枚细箭头是「这儿能点开」的提示，展开时转成朝下。 */
                '<button type="button" class="askh-bank-qbtn" data-bankopenq="' + XZ.esc(it.id) + '"' +
                  ' aria-expanded="' + (open ? 'true' : 'false') + '"' +
                  (it.tag ? ' title="话题：' + XZ.esc(it.tag) + '"' : '') + '>' +
                  '<span class="askh-bank-q">' + XZ.esc(it.text) + '</span>' +
                  '<span class="askh-bank-go" aria-hidden="true"></span></button>' +
                '</div>' +
                (open ? bankOptsHTML(it) : '') +
                '<div class="askh-bank-l2">' +
                '<label class="askh-bank-sw" title="总开关：进不进题池；这一位还要有权限才会被抽到">' +
                '<input type="checkbox" data-bankon="' + XZ.esc(it.id) + '"' + (it.on ? ' checked' : '') + '>' +
                '<span>进池</span></label>' +
                /* 「可问」跟着「进池」走：两枚都是这一位能不能抽到它的状态；
                   原来它压在题面右端，把那枚展开箭头衬得像它的下拉。 */
                '<button type="button" class="askh-bank-perm' + (bankAllowed(it, cid) ? ' on' : '') + '"'
                  + ' data-bankperm="' + XZ.esc(it.id) + '"'
                  + ' aria-pressed="' + (bankAllowed(it, cid) ? 'true' : 'false') + '"'
                  + ' title="这一位能不能拿它反问（点一下切换）">'
                  + (bankAllowed(it, cid) ? '可问' : '不可问') + '</button>' +
                '<span class="askh-bank-acts">' +
                '<button type="button" class="askh-bank-b" data-banksend="' + XZ.esc(it.id) + '" title="发到聊天问 TA">发出去</button>' +
                (canCard
                  ? '<button type="button" class="askh-bank-b" data-bankcard="' + XZ.esc(it.id) +
                    '" title="把这道题的答案存进字卡库（聊天可用）">存字卡</button>'
                  : '') +
                '<button type="button" class="askh-bank-b" data-bankedit="' + XZ.esc(it.id) + '">改正</button>' +
                '<button type="button" class="askh-bank-b is-del" data-bankdel="' + XZ.esc(it.id) + '" aria-label="删掉这道题">删除</button>' +
                '</span>' +
                '</div>' +
                '</div>';
            }).join('')
            : (bank.items.length
              ? '<p class="askh-bank-empty">这一类/这一组里还没有题。切回「全部」看别的。</p>'
              : '<p class="askh-bank-empty">还没有题。可以手动加，也可以去历史里勾选「移到题库」。</p>');
          bankPickSync();
        }
        function openForm(it) {
          editId = it ? it.id : null;
          setFormType(it ? it.type : 'choice');
          paintGroupControls();
          formPerms = {};
          if (it) Object.keys(it.perms || {}).forEach(function (k) { formPerms[k] = true; });
          else {
            /* 新建默认只给当前这一位；群聊里新建不默认给任何人（群本身不问）。 */
            var curC = XZ.contact ? XZ.contact(cid) : null;
            if (!curC || curC.kind !== 'group') formPerms[cid] = true;
          }
          paintFormPerms();
          if (bankGid) bankGid.value = it ? (it.gid || '') : '';
          if (bankText) bankText.value = it ? it.text : '';
          if (bankOpts) bankOpts.value = it ? (it.opts || []).join('\n') : '';
          if (bankMax) bankMax.value = it && it.max ? it.max : 3;
          if (bankSatMax) bankSatMax.value = it && it.type === 'sat' ? satMaxClamp(it.satMax) : SAT_DEF;
          var trf = textRangeOf(it);
          if (bankTextMin) bankTextMin.value = trf.min;
          if (bankTextMax) bankTextMax.value = trf.max;
          if (bankForm) bankForm.hidden = false;
          try { if (bankText) bankText.focus(); } catch (e) {}
        }
        function closeForm() {
          editId = null;
          if (bankForm) bankForm.hidden = true;
        }
        function saveForm() {
          var text = bankText ? bankText.value : '';
          var opts = bankOpts ? String(bankOpts.value || '').split(/\r?\n/).map(function (s) {
            return s.trim();
          }).filter(Boolean) : [];
          var max = bankMax ? Math.max(2, Math.min(20, Math.round(Number(bankMax.value) || 3))) : 3;
          var satMax = bankSatMax ? satMaxClamp(bankSatMax.value) : SAT_DEF;
          if (bankSatMax) bankSatMax.value = satMax;
          var trMin = bankTextMin ? textMinClamp(bankTextMin.value) : TEXT_MIN_DEF;
          var trMax = bankTextMax ? textMaxClamp(bankTextMax.value) : TEXT_MAX_DEF;
          if (trMax < trMin) trMax = trMin;
          if (bankTextMin) bankTextMin.value = trMin;
          if (bankTextMax) bankTextMax.value = trMax;
          var gid = bankGid ? bankGid.value : '';
          var item = { type: formType, text: text, opts: opts, max: max, satMax: satMax,
            textMin: formType === 'text' ? trMin : null, textMax: formType === 'text' ? trMax : null,
            gid: gid, perms: formPerms };
          var wasEdit = !!editId;
          var r = editId ? { ok: !!bankSet(cid, editId, item) } : bankAdd(cid, item);
          if (!r.ok) {
            XZ.toast(r.why === 'dup' ? '题库里已经有这道题了'
              : r.why === 'full' ? '题库最多 ' + 200 + ' 道'
              : wasEdit ? '这一道存不下（选择题至少两个答案）'
              : '题面或答案没写全');
            return;
          }
          closeForm();
          paintBank();
          paint();
          if (paintBackCfgFn) paintBackCfgFn();
          XZ.toast(wasEdit ? '已存下' : '已加进题型库');
        }
        var bankHead = bd.querySelector('[data-bankopen]');
        if (bankHead && bankBd) {
          bankHead.addEventListener('click', function () {
            var open = bankBd.hidden;
            bankBd.hidden = !open;
            bankHead.setAttribute('aria-expanded', open ? 'true' : 'false');
            if (open) paintBank();
          });
        }
        if (bankFilterEl) {
          bankFilterEl.addEventListener('click', function (e) {
            var b = e.target && e.target.closest ? e.target.closest('[data-bfilter]') : null;
            if (!b) return;
            bankFilter = b.getAttribute('data-bfilter') || 'all';
            bankFilterEl.querySelectorAll('[data-bfilter]').forEach(function (x) {
              x.classList.toggle('on', x === b);
            });
            paintBank();
          });
        }
        if (bankGFilterEl) {
          bankGFilterEl.addEventListener('click', function (e) {
            var b = e.target && e.target.closest ? e.target.closest('[data-gfilter]') : null;
            if (!b) return;
            bankGFilter = b.getAttribute('data-gfilter') || 'all';
            if (bankGFilter === 'none') bankGFilter = '';
            paintBank();
          });
        }
        if (bankQ) {
          var bankQSync = function () {
            if (bankQx) bankQx.hidden = !String(bankQ.value || '').length;
          };
          var bankSearchT = 0;
          bankQ.addEventListener('input', function () {
            bankQuery = bankQ.value;
            bankQSync();
            clearTimeout(bankSearchT);
            bankSearchT = setTimeout(paintBank, 140);
          });
          bankQ.addEventListener('compositionend', function () {
            bankQuery = bankQ.value;
            bankQSync();
            clearTimeout(bankSearchT);
            paintBank();
          });
          if (bankQx) {
            bankQx.addEventListener('click', function () {
              clearTimeout(bankSearchT);
              bankQ.value = ''; bankQuery = ''; bankQSync(); paintBank();
              try { bankQ.focus(); } catch (e) {}
            });
          }
        }
        if (bankType) {
          bankType.addEventListener('click', function (e) {
            var b = e.target.closest ? e.target.closest('[data-btype]') : null;
            if (b) setFormType(b.getAttribute('data-btype'));
          });
        }
        if (bankBd) {
          bankBd.addEventListener('click', function (e) {
            var t = e.target && e.target.closest ? e.target : null;
            if (!t) return;
            /* 题库单选/多选答案 → 字卡库（2026-12-24）：整题一键存，或只存摊开里的某一句。 */
            var bcard = t.closest('[data-bankcard]');
            if (bcard) {
              cardSaveToast(bankToCards(cid, bcard.getAttribute('data-bankcard')));
              return;
            }
            var bopt = t.closest('[data-bankoptcard]');
            if (bopt) {
              cardSaveToast(bankToCards(cid, bopt.getAttribute('data-bankoptcard'),
                Number(bopt.getAttribute('data-bankopti'))));
              return;
            }
            /* 题面点一下摊开只读答案（不点「改正」也能看）。 */
            var opq = t.closest('[data-bankopenq]');
            if (opq) {
              var oqId = opq.getAttribute('data-bankopenq');
              bankOpen[oqId] = !bankOpen[oqId];
              paintBank();
              return;
            }
            /* 批量：选择态与四条动作。 */
            var bpm = t.closest('[data-bankpickmode]');
            if (bpm) {
              bankPickMode = !bankPickMode;
              if (!bankPickMode) bankPicks = {};
              paintBank();
              return;
            }
            if (t.closest('[data-bankpickall]')) {
              document.querySelectorAll('#askhBankList input[data-bankpickb]').forEach(function (cb) {
                cb.checked = true;
                bankPicks[cb.getAttribute('data-bankpickb')] = 1;
              });
              bankPickSync();
              return;
            }
            if (t.closest('[data-bankpicknone]')) {
              bankPicks = {};
              document.querySelectorAll('#askhBankList input[data-bankpickb]').forEach(function (cb) { cb.checked = false; });
              bankPickSync();
              return;
            }
            if (t.closest('[data-bankpickdone]')) {
              bankPickMode = false; bankPicks = {}; paintBank(); return;
            }
            if (t.closest('[data-bankpickoff]')) { bankPickApply('off'); return; }
            if (t.closest('[data-bankpickon]')) { bankPickApply('on'); return; }
            if (t.closest('[data-bankpickgroup]')) { bankPickApply('gid'); return; }
            if (t.closest('[data-bankpickdel]')) { bankPickApply('del'); return; }
            var add = t.closest('[data-banknew]');
            if (add) { openForm(null); return; }
            var gnew = t.closest('[data-bankgnew]');
            if (gnew) {
              bankRenaming = '';
              var geditN = bd.querySelector('#askhBankGEdit');
              if (geditN) geditN.hidden = false;
              if (bankGName) { bankGName.value = ''; try { bankGName.focus(); } catch (e) {} }
              return;
            }
            var gren = t.closest('[data-bankgren]');
            if (gren) {
              if (bankGFilter === 'all' || bankGFilter === '') return;
              bankRenaming = bankGFilter;
              var rnEl = bd.querySelector('#askhBankGName');
              var rsEl = bd.querySelector('[data-bankgsave]');
              var geditR = bd.querySelector('#askhBankGEdit');
              if (geditR) geditR.hidden = false;
              if (rnEl) {
                rnEl.value = '';
                askBankOf(cid).groups.forEach(function (g) { if (g.id === bankGFilter) rnEl.value = g.name; });
                try { rnEl.focus(); } catch (e) {}
              }
              return;
            }
            var gdel = t.closest('[data-bankgdel]');
            if (gdel) {
              if (bankGFilter === 'all' || bankGFilter === '') return;
              var delG = bankGFilter;
              var goDelG = function () {
                if (!bankGroupDel(cid, delG)) return;
                bankRenaming = '';
                if (bankGName) bankGName.value = '';
                var geditS2 = bd.querySelector('#askhBankGEdit');
                if (geditS2) geditS2.hidden = true;
                bankGFilter = 'all';
                paintBank();
                paint();
                if (paintBackCfgFn) paintBackCfgFn();
                XZ.toast('分组已删掉，题回到未分组');
              };
              if (XZ.confirm) XZ.confirm({
                title: '删掉这个分组？',
                body: '题本身不会删，只是回到「未分组」；分组名字会消失。',
                okText: '删 掉', danger: true
              }).then(function (yes) { if (yes) goDelG(); });
              else goDelG();
              return;
            }
            var bmore = t.closest('[data-bankmore]');
            if (bmore) {
              var pall = bd.querySelector('#askhBankPall');
              if (pall) {
                pall.hidden = !pall.hidden;
                bankPallOpen = !pall.hidden;
                bmore.setAttribute('aria-expanded', pall.hidden ? 'false' : 'true');
                bmore.classList.toggle('on', !pall.hidden);
              }
              return;
            }
            var gexp = t.closest('[data-bankexp]');
            if (gexp) {
              var bdData = bankExportData(cid, bankGFilter);
              var bName = '序字卡-题库-' + exportStamp() + '.json';
              var bWrote = XZ.download ? XZ.download(bName, JSON.stringify(bdData, null, 2), 'application/json') : false;
              XZ.toast(bWrote === false ? '导出没写成，再试一次。'
                : '已导出 ' + bdData.items.length + ' 道题（' + bdData.scope.group + '）');
              return;
            }
            var gsave = t.closest('[data-bankgsave]');
            if (gsave) {
              if (bankRenaming) {
                if (!bankGroupRename(cid, bankRenaming, bankGName ? bankGName.value : '')) {
                  XZ.toast('改不了：名字空着，或和别的组重名');
                  return;
                }
                bankRenaming = '';
                if (bankGName) bankGName.value = '';
                var geditS2 = bd.querySelector('#askhBankGEdit');
                if (geditS2) geditS2.hidden = true;
                paintBank();
                paint();
                if (paintBackCfgFn) paintBackCfgFn();
                XZ.toast('分组已改名');
                return;
              }
              var gr = bankGroupAdd(cid, bankGName ? bankGName.value : '');
              if (!gr.ok) {
                XZ.toast(gr.why === 'dup' ? '这个分组已经有了'
                  : gr.why === 'full' ? '分组最多 ' + 20 + ' 个'
                  : '先写一个分组名');
                return;
              }
              if (bankGName) { bankGName.value = ''; bankGName.hidden = true; }
              if (bankGSave) bankGSave.hidden = true;
              bankGFilter = gr.group.id;
              if (bankForm && !bankForm.hidden && bankGid) bankGid.value = gr.group.id;
              paintBank();
              paint();
              if (paintBackCfgFn) paintBackCfgFn();
              XZ.toast('已加分组「' + gr.group.name + '」');
              return;
            }
            /* 整本一次放给这一位 / 整本收回：批量导入之后不必逐条点。 */
            var pall = t.closest('[data-bankpall],[data-bankpnone]');
            if (pall) {
              var pOn = pall.hasAttribute('data-bankpall');
              var pb = askBankOf(cid);
              pb.items.forEach(function (it) {
                if (pOn) it.perms[cid] = true;
                else delete it.perms[cid];
              });
              bankSave(cid, pb);
              paintBank();
              paint();
              if (paintBackCfgFn) paintBackCfgFn();
              XZ.toast(pOn ? '这一位现在可问全部 ' + pb.items.length + ' 道'
                : '这一位已收回全部题库权限');
              return;
            }
            /* 行上的「可问 / 不可问」：切当前这一位的权限。
               别的联系人要在「改」里逐个勾（共享题库，一条题可以给多人）。 */
            var perm = t.closest('[data-bankperm]');
            if (perm) {
              var pmId = perm.getAttribute('data-bankperm');
              var pmIt = null;
              askBankOf(cid).items.forEach(function (it) { if (!pmIt && it.id === pmId) pmIt = it; });
              if (pmIt) bankPermSet(pmId, cid, !bankAllowed(pmIt, cid));
              paintBank();
              paint();
              if (paintBackCfgFn) paintBackCfgFn();
              return;
            }
            var permc = t.closest('[data-bankpermc]');
            if (permc) {
              var pcId = permc.getAttribute('data-bankpermc');
              if (formPerms[pcId]) delete formPerms[pcId];
              else formPerms[pcId] = true;
              paintFormPerms();
              return;
            }
            var send = t.closest('[data-banksend]');
            if (send) {
              if (XZ.careGuard && !XZ.careGuard('ask')) return;
              var sid = send.getAttribute('data-banksend');
              XZ.closeSheet();
              setTimeout(function () {
                var res = bankSend(cid, sid);
                XZ.toast(res ? (res.echo ? '已发到聊天 · TA 也问回你一道' : '已发到聊天，等 TA 答') : '这道题发不出去');
              }, 30);
              return;
            }
            var ed = t.closest('[data-bankedit]');
            if (ed) {
              var hit = null;
              askBankOf(cid).items.forEach(function (it) { if (it.id === ed.getAttribute('data-bankedit')) hit = it; });
              if (hit) openForm(hit);
              return;
            }
            var del = t.closest('[data-bankdel]');
            if (del) {
              var did = del.getAttribute('data-bankdel');
              var ask = XZ.confirm
                ? XZ.confirm({ title: '删掉这道题', body: '只从题型库里删，历史里的题不受影响。', okText: '删掉', danger: true })
                : Promise.resolve(true);
              ask.then(function (ok) {
                if (!ok) return;
                bankDel(cid, did);
                paintBank();
                paint();
                if (paintBackCfgFn) paintBackCfgFn();
                XZ.toast('已删掉');
              });
              return;
            }
            if (t.closest('[data-banksave]')) { saveForm(); return; }
            if (t.closest('[data-bankcancel]')) { closeForm(); return; }
          });
          bankBd.addEventListener('change', function (e) {
            var bpcb = e.target && e.target.closest ? e.target.closest('input[data-bankpickb]') : null;
            if (bpcb) {
              var bpid = bpcb.getAttribute('data-bankpickb');
              if (bpcb.checked) bankPicks[bpid] = 1; else delete bankPicks[bpid];
              bankPickSync();
              var card = bpcb.closest('.askh-bank-i');
              if (card) card.classList.toggle('picked', !!bpcb.checked);
              return;
            }
            var cb = e.target && e.target.closest ? e.target.closest('input[data-bankon]') : null;
            if (!cb) return;
            bankMark(cid, cb.getAttribute('data-bankon'), cb.checked);
            paintBank();
            paint();
            if (paintBackCfgFn) paintBackCfgFn();
          });
        }
        paintBankFn = paintBank;
        paintBank();
        /* AI 出题那块：值即时落账（改一格存一格），按钮才发请求。
           出完题/问出一道之后把题库与这一页的计数一起重画（题进了共享库）。 */
        if (XZ.AskAI && XZ.AskAI.wireBankBlock) {
          try {
            XZ.AskAI.wireBankBlock(bd, cid, function () {
              paintBank();
              paint();
              if (paintBackCfgFn) paintBackCfgFn();
            });
          } catch (e) {}
        }
      })();

      /* 初始 tag ＋ 直跳（2026-12-07）：AI 出题正门的「打开题库」带 {bank:true}
         进来——直接落在「题库」tag，把题库块摊开并滚到它那里，不用再点两层。
         ⚠ addEventListener('click', openHistory) 会把点击事件当首参传进来：
           事件对象上没有 .bank，opts.bank 为 undefined，走不进这支，安全。
         ⚠ 放在这里而不是 onReady 开头：题库那个折叠按钮的点击是在上面那段 IIFE
           里才绑上的，开早了 applyHistTab 的 hb.click() 没人接。 */
      var startTab = (opts && opts.bank === true) ? 'bank'
        : ((opts && opts.tab) || histStored || 'log');
      applyHistTab(startTab);
      if (startTab === 'bank') {
        setTimeout(function () {
          var bk = document.getElementById('askhBank');
          if (bk && bk.scrollIntoView) { try { bk.scrollIntoView({ block: 'start' }); } catch (e) {} }
        }, 80);
      }

      /* 搜索防抖（2026-12-08）：记录多时每敲一个字都整份重画会卡手；
         停 140ms 再画，输入法上屏（compositionend）与清空仍当场画。 */
      var histSearchT = 0;
      var paintHistSoon = function () {
        clearTimeout(histSearchT);
        histSearchT = setTimeout(function () { paint(); }, 140);
      };
      qEl.addEventListener('input', function (e) {
        XZ.keepCaret(qEl, function () { query = qEl.value; paintHistSoon(); }, e.isComposing);
      });
      qEl.addEventListener('compositionend', function () {
        clearTimeout(histSearchT);
        XZ.keepCaret(qEl, function () { query = qEl.value; paint(); }, false);
      });
      qxEl.addEventListener('click', function () {
        clearTimeout(histSearchT);
        query = '';
        qEl.value = '';
        paint();
        try { qEl.focus(); } catch (e) {}
      });

      bd.addEventListener('click', function (e) {
        /* 记录里摊开的提问卡配图也能点开看大图（2026-12-27 用户：「提问功能里的图片
           无法点击查看」）：走全站看图灯箱 XZ.imgLight，与聊天里点图同一盏。 */
        var hImg = e.target && e.target.closest ? e.target.closest('.askh-card img') : null;
        if (hImg) {
          e.preventDefault();
          var hSeed = { x: e.clientX, y: e.clientY };
          var hSrc = hImg.getAttribute('src') || '';
          if (hSrc) {
            if (XZ.imgLight) XZ.imgLight(hSrc, 'xzAskLight', hSeed);
          } else {
            var hKey = hImg.getAttribute('data-media') || '';
            if (hKey && XZ.media && XZ.media.src) {
              XZ.media.src(hKey).then(function (u) {
                if (u && XZ.imgLight) XZ.imgLight(u, 'xzAskLight', hSeed);
              });
            }
          }
          return;
        }
        /* 空态那枚「去提一道题」：收起记录页，就地打开出题面板。 */
        if (e.target.closest('[data-goask]')) {
          XZ.closeSheet();
          setTimeout(function () { open(); }, 60);
          return;
        }
        var chip = e.target.closest('.askh-seg [data-f]');
        if (chip) { filter = chip.dataset.f; paint(); return; }
        /* 记录分组（2026-12-07）：胶囊筛、＋分组、改名、删组、导出 JSON。 */
        var hchip = e.target.closest('[data-hfilter]');
        if (hchip) {
          var hv = hchip.getAttribute('data-hfilter');
          histFilter = hv === 'none' ? '' : (hv || 'all');
          paint();
          return;
        }
        var hnew = e.target.closest('[data-histgnew]');
        if (hnew) {
          histRenaming = '';
          var hin = document.getElementById('askHistGName');
          var heditN = document.getElementById('askHistGEdit');
          if (heditN) heditN.hidden = false;
          if (hin) { hin.value = ''; try { hin.focus(); } catch (e2) {} }
          return;
        }
        var hren = e.target.closest('[data-histgren]');
        if (hren) {
          if (histFilter === 'all' || histFilter === '') return;
          histRenaming = histFilter;
          var rin = document.getElementById('askHistGName');
          var heditR = document.getElementById('askHistGEdit');
          if (heditR) heditR.hidden = false;
          if (rin) { rin.value = histGroupName(cid, histFilter); try { rin.focus(); } catch (e2) {} }
          return;
        }
        var hsave = e.target.closest('[data-histgsave]');
        if (hsave) {
          var nameIn = document.getElementById('askHistGName');
          var nm = nameIn ? nameIn.value : '';
          if (histRenaming) {
            if (!histGroupRename(cid, histRenaming, nm)) { XZ.toast('改不了：名字空着，或和别的组重名'); return; }
            XZ.toast('分组已改名');
          } else {
            var gres = histGroupAdd(cid, nm);
            if (!gres.ok) {
              XZ.toast(gres.why === 'dup' ? '这个分组已经有了'
                : gres.why === 'full' ? '分组最多 ' + HIST_GROUP_MAX + ' 个' : '先写一个分组名');
              return;
            }
            histFilter = gres.group.id;
            XZ.toast('已加分组「' + gres.group.name + '」');
          }
          histRenaming = '';
          if (nameIn) nameIn.value = '';
          var heditS = document.getElementById('askHistGEdit');
          if (heditS) heditS.hidden = true;
          paint();
          return;
        }
        var hdel = e.target.closest('[data-histgdel]');
        if (hdel) {
          if (histFilter === 'all' || histFilter === '') return;
          var delGid = histFilter;
          var goDel = function () {
            if (!histGroupDel(cid, delGid)) return;
            histRenaming = '';
            var din = document.getElementById('askHistGName');
            var dedit = document.getElementById('askHistGEdit');
            if (din) din.value = '';
            if (dedit) dedit.hidden = true;
            histFilter = 'all';
            paint();
            XZ.toast('分组已删掉，记录回到未分组');
          };
          if (XZ.confirm) {
            XZ.confirm({
              title: '删掉这个分组？',
              body: '记录本身不会删，只是回到「未分组」；分组名字会消失。',
              okText: '删 掉', danger: true
            }).then(function (yes) { if (yes) goDel(); });
          } else goDel();
          return;
        }
        var hmore = e.target.closest('[data-histmore]');
        if (hmore) {
          var bulk = document.getElementById('askHistBulk');
          if (bulk) {
            bulk.hidden = !bulk.hidden;
            histMoreOpen = !bulk.hidden;
            hmore.setAttribute('aria-expanded', bulk.hidden ? 'false' : 'true');
            hmore.classList.toggle('on', !bulk.hidden);
          }
          return;
        }
        var hexp = e.target.closest('[data-histexp]');
        if (hexp) {
          var data = histExportData(cid, histFilter);
          var fname = '序字卡-提问记录-' + safeFilePart(XZ.contactName(cid)) + '-' + exportStamp() + '.json';
          var wrote = XZ.download ? XZ.download(fname, JSON.stringify(data, null, 2), 'application/json') : false;
          XZ.toast(wrote === false ? '导出没写成，再试一次。'
            : '已导出 ' + data.records.length + ' 条记录（' + data.scope.group + '）');
          return;
        }

        /* 「改一句」：反问时到底怎么念，先让人看一眼、再改一笔。
           自动能做的只有「名字 → 你 / 我」；「他/她」给一枚开关；
           其余（昵称、外号、奇怪的句子）自己写。就地摊开，不叠弹层。 */
        var be = e.target.closest('[data-backed]');
        if (be) {
          var beBox = be.closest('.askh-say');
          var beEdit = beBox && beBox.querySelector('.askh-say-edit');
          if (beEdit) {
            beEdit.hidden = false;
            be.hidden = true;
            var beTa = beEdit.querySelector('textarea');
            if (beTa) {
              try {
                beTa.focus();
                beTa.setSelectionRange(beTa.value.length, beTa.value.length);
              } catch (err) {}
            }
          }
          return;
        }
        var beCancel = e.target.closest('[data-edit-cancel]');
        if (beCancel) { paint(); return; }
        var beSave = e.target.closest('[data-edit-save]');
        if (beSave) {
          var beSay = beSave.closest('.askh-say');
          var beTa2 = beSay && beSay.querySelector('textarea');
          var beHe = beSay && beSay.querySelector('input[data-edit-he]');
          backTextSet(cid, beSave.getAttribute('data-edit-save'),
            beTa2 ? beTa2.value : '', beHe ? !!beHe.checked : false);
          paint();
          if (paintBackCfgFn) paintBackCfgFn();
          return;
        }

        /* 「清掉这张」：找不到/不想答的等待卡，确认后从聊天里删掉，解除「试一个」的挡。 */
        var dropP = e.target.closest('[data-droppend]');
        if (dropP) {
          var pd0 = taPendingInfo(cid);
          if (!pd0) { paintBackCfg(); return; }
          var askD = XZ.confirm
            ? XZ.confirm({ title: '清掉这张', body: pd0.kind === 'survey'
                ? 'TA 的这份问卷会从聊天里删掉。' : 'TA 的这道题会从聊天里删掉。',
                okText: '清掉', danger: true })
            : Promise.resolve(true);
          askD.then(function (ok) {
            if (!ok) return;
            dropPending(cid);
            paint();
            paintBackCfg();
            XZ.toast('已清掉');
          });
          return;
        }
        /* 「去聊天里答」：长按/试一个被挡时直达那张卡，别让人自己翻。 */
        var gop = e.target.closest('[data-gopend]');
        if (gop) {
          var pd = taPendingInfo(cid);
          if (!pd) { paintBackCfg(); return; }
          XZ.closeSheet();
          setTimeout(function () {
            if (typeof XZ.contactId === 'function' && XZ.contactId() !== cid && XZ.switchContact) XZ.switchContact(cid);
            if (XZ.view !== 'chuanxun' && XZ.go) XZ.go('home');
            if (XZ.cxFocusMsg) XZ.cxFocusMsg(pd.mid);
            else XZ.pendingCxFocus = { mid: pd.mid, nav: null };
          }, 40);
          return;
        }
        /* 选择题 → 移到题库：打开/收起每行左侧小方勾。 */
        var pm = e.target.closest('[data-pickmode]');
        if (pm) {
          pickMode = !pickMode;
          if (!pickMode) picks = {};
          pm.textContent = pickMode ? '完成' : '选择';
          paint();
          return;
        }
        var pa = e.target.closest('[data-pickall]');
        if (pa) {
          document.querySelectorAll('input[data-bankpick]').forEach(function (cb) {
            cb.checked = true;
            picks[cb.getAttribute('data-bankpick')] = 1;
          });
          paintPickBar();
          return;
        }
        var pn = e.target.closest('[data-picknone]');
        if (pn) {
          picks = {};
          document.querySelectorAll('input[data-bankpick]').forEach(function (cb) { cb.checked = false; });
          paintPickBar();
          return;
        }
        var mv = e.target.closest('[data-movepick]');
        if (mv) { movePicked(); return; }
        /* 归到记录分组（2026-12-08）：与「移到题库」并列，各用各的下拉。 */
        var mvg = e.target.closest('[data-movehistg]');
        if (mvg) { movePickedGroup(); return; }
        var pc = e.target.closest('[data-pickcancel]');
        if (pc) { pickMode = false; picks = {}; paint(); return; }
        /* 「试一份问卷」：不等概率，当场组一份看效果（仍守群聊/等答/池子）。 */
        var stry = e.target.closest('[data-surveytry]');
        if (stry) {
          var sr = askSurveyTry(cid);
          if (sr.ok) {
            XZ.toast('TA 出了一份问卷 · 回聊天里答');
            paint();
            if (paintBackCfgFn) paintBackCfgFn();
            return;
          }
          XZ.toast(sr.why === 'empty' ? '题池里还不够 2 道题'
            : sr.why === 'pending' ? pendToast(sr.pend)
            : sr.why === 'off' ? '先打开「TA 反问我」'
            : '群里不出问卷');
          if (sr.why === 'pending') paint();
          if (paintBackCfgFn) paintBackCfgFn();
          return;
        }
        /* 问卷题「再问一次」：只把这一题带回出题卷。 */
        var againQ = e.target.closest('[data-againq]');
        if (againQ) {
          var qk = splitQKey(againQ.getAttribute('data-againq'));
          if (qk) {
            var qm = null;
            XZ.chat(cid).msgs.forEach(function (x) { if (x.id === qk.mid) qm = x; });
            if (qm) {
              XZ.closeSheet();
              setTimeout(function () { reuseQ(qm, qk.qi); }, 30);
            }
          }
          return;
        }
        /* 「查看全部」：打开整份问卷详情（复用 XZ.Survey.detail）。 */
        var svyAll = e.target.closest('[data-svyall]');
        if (svyAll) {
          var svyMid = svyAll.getAttribute('data-svyall');
          XZ.closeSheet();
          setTimeout(function () {
            if (XZ.Survey && XZ.Survey.detail) XZ.Survey.detail(svyMid);
          }, 30);
          return;
        }
        /* 「整份收进题库」：把这道卷里的题逐题收进去，逐题写 bankId/关 backOn。 */
        var bankSvy = e.target.closest('[data-banksvy]');
        if (bankSvy) {
          var bsm = null;
          XZ.chat(cid).msgs.forEach(function (x) { if (x.id === bankSvy.getAttribute('data-banksvy')) bsm = x; });
          var bss = surveyOf(bsm);
          if (!bss) return;
          var sgid = pickGroupEl ? pickGroupEl.value : '';
          var sAdd = 0, sDup = 0;
          (bss.qs || []).forEach(function (q, i) {
            var r = bankSourceOf(bsm.id + '#' + i, sgid);
            if (r.ok) { if (r.banked) sDup++; else sAdd++; }
          });
          XZ.touch();
          if (paintBankFn) paintBankFn();
          paint();
          if (paintBackCfgFn) paintBackCfgFn();
          XZ.toast(sAdd ? '已收 ' + sAdd + ' 道进题库' + (sDup ? '（' + sDup + ' 道已在）' : '')
            : '这些题都已在题库里');
          return;
        }
        /* 「收进题库」：单题或问卷里的一题；写源上的 bankId 并关掉可反问。 */
        var bankFrom = e.target.closest('[data-bankfrom]');
        if (bankFrom) {
          var bfId = bankFrom.getAttribute('data-bankfrom');
          var bgid = pickGroupEl ? pickGroupEl.value : '';
          var br = bankSourceOf(bfId, bgid);
          if (paintBankFn) paintBankFn();
          paint();
          if (paintBackCfgFn) paintBackCfgFn();
          XZ.toast(br.ok ? (br.banked ? '题库里已经有这道题了' : '已收进题库')
            : '这道题收不进去（选择题至少要两个答案）');
          return;
        }

        /* 「存字卡」：历史记录里的答案 → 字卡库（2026-12-24；2027-01-02 改成自由勾选）。
           点一下摊开候选句子面板（默认全勾）；面板里勾/全选/清空后点「存入字卡库」。
           单题按 m.id、问卷某题按 mid#qi、整份问卷按 m.id。 */
        var histCard = e.target.closest('[data-histcard]');
        if (histCard) {
          var hck = histCard.getAttribute('data-histcard');
          if (cardOpen[hck]) delete cardOpen[hck];
          else { cardOpen[hck] = 1; cardSel[hck] = {}; }
          paint();
          return;
        }
        /* 选句面板：逐条勾选（就地同步，不整表重画）。 */
        var hcardPick = e.target.closest('input[data-hcardpick]');
        if (hcardPick) {
          var hcpKey = hcardPick.getAttribute('data-hcardpick');
          var hcpSel = cardSel[hcpKey] || {};
          hcpSel[Number(hcardPick.getAttribute('data-hi'))] = !!hcardPick.checked;
          cardSel[hcpKey] = hcpSel;
          syncCardPick(hcardPick.closest('.askh-cardpick'));
          return;
        }
        var hcardAll = e.target.closest('[data-hcardall]');
        if (hcardAll) {
          var hcaBox = hcardAll.closest('.askh-cardpick');
          if (hcaBox) {
            var hcaSel = cardSel[hcaBox.getAttribute('data-hcardbox')] = {};
            hcaBox.querySelectorAll('input[data-hcardpick]').forEach(function (cb) {
              cb.checked = true;
              hcaSel[Number(cb.getAttribute('data-hi'))] = true;
            });
            syncCardPick(hcaBox);
          }
          return;
        }
        var hcardNone = e.target.closest('[data-hcardnone]');
        if (hcardNone) {
          var hcnBox = hcardNone.closest('.askh-cardpick');
          if (hcnBox) {
            hcnBox.querySelectorAll('input[data-hcardpick]').forEach(function (cb) { cb.checked = false; });
            syncCardPick(hcnBox);
          }
          return;
        }
        var hcardSave = e.target.closest('[data-hcardsave]');
        if (hcardSave) {
          var hcsKey = hcardSave.getAttribute('data-hcardsave');
          var hcsItems = histCardItems(cid, hcsKey) || [];
          var hcsSel = cardSel[hcsKey] || {};
          var hcsTexts = hcsItems.filter(function (it, i) { return hcsSel[i] !== false; })
            .map(function (it) { return it.t; });
          if (!hcsTexts.length) { XZ.toast('先勾一下要存的答案'); return; }
          var hcsRes = histSaveCards(cid, hcsKey, hcsTexts);
          cardSaveToast(hcsRes);
          if (hcsRes && hcsRes.ok) { delete cardOpen[hcsKey]; delete cardSel[hcsKey]; }
          paint();
          return;
        }

        /* 「删掉这条 / 删掉这题 / 删掉整份」（2026-12-11 用户「打错字了，删不掉历史里的题」）：
           记录本体就是聊天里那张消息，删它就两处一起消失。问卷子题按 mid#qi 删。
           ⚠ 确认框里说清「聊天里那张卡也会一起删」——这不是只在历史页隐藏。 */
        var hdel = e.target.closest('[data-histdel]');
        if (hdel) {
          var delId = hdel.getAttribute('data-histdel');
          var dq = splitQKey(delId);
          var dTitle = dq ? '删掉这一题？' : '删掉这条提问记录？';
          var dBody = dq
            ? '问卷里的这一题会从记录里删掉，聊天里那张问卷卡也跟着少一题。删掉收不回来。'
            : '这张题卡会从提问记录和聊天里一起删掉，收不回来。';
          var dAsk = XZ.confirm
            ? XZ.confirm({ title: dTitle, body: dBody, okText: '删 掉', danger: true })
            : Promise.resolve(true);
          dAsk.then(function (yes) {
            if (!yes) return;
            var dr = histDel(cid, delId);
            if (!dr.ok) { XZ.toast('这条已经不在了'); paint(); return; }
            /* 开合/勾选态里指向被删对象的键一并清掉，问卷子题下标会前移。 */
            var dPrefix = (dq ? dq.mid : delId) + '#';
            [opened, picks].forEach(function (bag) {
              Object.keys(bag).forEach(function (k) {
                if (k === delId || k.indexOf(dPrefix) === 0) delete bag[k];
              });
            });
            paint();
            if (paintBackCfgFn) paintBackCfgFn();
            if (paintBankFn) paintBankFn();
            XZ.toast(dr.kind === 'q' ? '这题已删掉' : '这条记录已删掉');
          });
          return;
        }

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

  /* TA 拒答（2027-01-02）：概率按人落 settings.byCid[cid].askRefusePct（0~100，出厂 2）。 */
  XZ.askRefusePct = function (cid) { return refusePct(cid || XZ.contactId()); };
  XZ.askRefuseSet = function (v, cid) {
    cid = cid || XZ.contactId();
    var n = Number(v);
    if (!isFinite(n)) n = ASK_REFUSE_PCT;
    n = Math.max(0, Math.min(100, Math.round(n)));
    if (XZ.settingSet) XZ.settingSet(cid, 'askRefusePct', n);
    XZ.touch();
    return n;
  };
  /* 我拒绝回答 TA 的反问卡：返回是否落账。 */
  XZ.askRefuseAnswer = function (cid, mid) {
    return refuseAsk(cid || XZ.contactId(), mid);
  };
  /* 反问的外部读写口（提问记录页、回复设置行、量具共用）：
     · askBackPct(cid)            这一位的反问概率（0~100，出厂 15）
     · askBackSet(v, cid)         写这一位的概率（夹到 0~100，落盘）
     · askBackPool(cid)           当前能反问的题（我发的、答过的单选/多选、勾着的）
     · askBackMark(cid,mid,on)    历史页那枚「可反问」勾选（写回那条消息的 backOn）
     · askBackMarkAll(cid,on)     全选 / 清空（只动能反问的那批）
     · askBackSay(cid,mid)        这一道反问时会怎么念（手改优先，其次自动换人称）
     · askBackTextSet(cid,mid,t,h) 手改那一句 / 「他她指 TA」开关（空＝恢复自动） */
  XZ.askBackPct = function (cid) { return backPct(cid || XZ.contactId()); };
  XZ.askBackSet = function (v, cid) {
    cid = cid || XZ.contactId();
    var n = Number(v);
    if (!isFinite(n)) n = BACK_PCT;
    n = Math.max(0, Math.min(100, Math.round(n)));
    if (XZ.settingSet) XZ.settingSet(cid, 'askBackPct', n);
    XZ.touch();
    return n;
  };
  XZ.askBackPool = function (cid) { return backPool(cid || XZ.contactId()); };
  XZ.askBackMark = function (cid, mid, allow) {
    return backMark(cid || XZ.contactId(), mid, allow);
  };
  XZ.askBackMarkAll = function (cid, on) {
    return backMarkAll(cid || XZ.contactId(), on);
  };
  XZ.askBackSay = function (cid, id) {
    cid = cid || XZ.contactId();
    if (/^bank:/.test(String(id || ''))) {
      var bit = findBankItem(cid, id);
      return bit ? (bit.backText || backSay(cid, bit.text, !!bit.backHe)) : '';
    }
    var qk = splitQKey(id);
    if (qk) {
      var sm = null;
      ((XZ.chat(cid) || {}).msgs || []).forEach(function (x) { if (x.id === qk.mid) sm = x; });
      var ss = surveyOf(sm);
      var q = ss && (ss.qs || [])[qk.qi];
      return q ? (q.backText || backSay(cid, q.text, !!q.backHe)) : '';
    }
    var m = null;
    ((XZ.chat(cid) || {}).msgs || []).forEach(function (x) { if (x.id === id) m = x; });
    return m ? backSayOf(cid, m) : '';
  };
  XZ.askBackTextSet = function (cid, mid, text, he) {
    return backTextSet(cid || XZ.contactId(), mid, text, he);
  };
  /* 问卷概率 / 换题型（第六轮）：与历史页、回复设置那一行写同一格。
     · askSurveyPct(cid)             这一位出问卷的概率（0~100，出厂 10）
     · askSurveySet(v, cid)          写概率（夹到 0~100）
     · askTypes(cid)                 {on,text,single}
     · askTypesSet(cid,{on,text,single}) 写换题型参数（缺格保留现值）
     · askSurveyTry(cid)             当场组一份问卷（不等概率；看效果 / 排查） */
  XZ.askSurveyPct = function (cid) { return surveyPct(cid || XZ.contactId()); };
  /* 发出提问时当场反问：0~100，按人落 settings.byCid[cid].askEchoPct。 */
  XZ.askEchoPct = function (cid) { return echoPct(cid || XZ.contactId()); };
  /* 正常聊天回话时反问：0~100，按人落 settings.byCid[cid].askChatPct。 */
  XZ.askChatPct = function (cid) { return chatBackPct(cid || XZ.contactId()); };
  XZ.askChatSet = function (v, cid) {
    cid = cid || XZ.contactId();
    var n = Number(v);
    if (!isFinite(n)) n = ASK_CHAT_PCT;
    n = Math.max(0, Math.min(100, Math.round(n)));
    if (XZ.settingSet) XZ.settingSet(cid, 'askChatPct', n);
    XZ.touch();
    return n;
  };
  XZ.askEchoSet = function (v, cid) {
    cid = cid || XZ.contactId();
    var n = Number(v);
    if (!isFinite(n)) n = ASK_ECHO_PCT;
    n = Math.max(0, Math.min(100, Math.round(n)));
    if (XZ.settingSet) XZ.settingSet(cid, 'askEchoPct', n);
    XZ.touch();
    return n;
  };
  XZ.askSurveySet = function (v, cid) {
    cid = cid || XZ.contactId();
    var n = Number(v);
    if (!isFinite(n)) n = ASK_SURVEY_PCT;
    n = Math.max(0, Math.min(100, Math.round(n)));
    if (XZ.settingSet) XZ.settingSet(cid, 'askSurveyPct', n);
    XZ.touch();
    return n;
  };
  /* 问卷题目从哪抽：{history, bank}；默认两边都开。 */
  XZ.askSurveyFrom = function (cid) { return surveyFrom(cid || XZ.contactId()); };
  XZ.askSurveyFromSet = function (cid, patch) {
    cid = cid || XZ.contactId();
    var cur = surveyFrom(cid);
    var next = {
      history: patch && patch.history !== undefined ? !!patch.history : cur.history,
      bank: patch && patch.bank !== undefined ? !!patch.bank : cur.bank
    };
    if (XZ.settingSet) XZ.settingSet(cid, 'askSurveyFrom', next);
    XZ.touch();
    return next;
  };
  XZ.askTypes = function (cid) { return typesCfg(cid || XZ.contactId()); };
  XZ.askTypesSet = function (cid, patch) {
    cid = cid || XZ.contactId();
    var cur = typesCfg(cid);
    var next = {
      on: patch && patch.on !== undefined ? !!patch.on : cur.on,
      text: patch && patch.text !== undefined ? patch.text : cur.text,
      sat: patch && patch.sat !== undefined ? patch.sat : cur.sat,
      single: patch && patch.single !== undefined ? patch.single : cur.single
    };
    next.text = Math.max(0, Math.min(100, Math.round(Number(next.text) || 0)));
    next.sat = Math.max(0, Math.min(100, Math.round(Number(next.sat) || 0)));
    next.single = Math.max(0, Math.min(100, Math.round(Number(next.single) || 0)));
    if (XZ.settingSet) XZ.settingSet(cid, 'askTypes', next);
    XZ.touch();
    return next;
  };
  /* 答题时换题型（2026-12-24；2026-12-27 加评分）：与提问记录页「答题换题型」、回复设置那一行写同一格。
     · askAnsTypes(cid)              {on,text,sat,multi,single}
     · askAnsTypesSet(cid, patch)    写配置（缺格保留现值，百分比夹 0~100）
     · askAnsTypePick(cid, type)     按配置抽一次（survey.js 与量具共用） */
  XZ.askAnsTypes = function (cid) { return ansTypesCfg(cid || XZ.contactId()); };
  XZ.askAnsTypesSet = function (cid, patch) {
    cid = cid || XZ.contactId();
    var cur = ansTypesCfg(cid);
    var next = {
      on: patch && patch.on !== undefined ? !!patch.on : cur.on,
      text: patch && patch.text !== undefined ? patch.text : cur.text,
      sat: patch && patch.sat !== undefined ? patch.sat : cur.sat,
      multi: patch && patch.multi !== undefined ? patch.multi : cur.multi,
      single: patch && patch.single !== undefined ? patch.single : cur.single
    };
    next.text = Math.max(0, Math.min(100, Math.round(Number(next.text) || 0)));
    next.sat = Math.max(0, Math.min(100, Math.round(Number(next.sat) || 0)));
    next.multi = Math.max(0, Math.min(100, Math.round(Number(next.multi) || 0)));
    next.single = Math.max(0, Math.min(100, Math.round(Number(next.single) || 0)));
    if (XZ.settingSet) XZ.settingSet(cid, 'askAnsTypes', next);
    XZ.touch();
    return next;
  };
  XZ.askAnsTypePick = function (cid, type) {
    return ansTypeRoll(cid || XZ.contactId(), type);
  };
  XZ.askSurveyTry = function (cid) { return askSurveyTry(cid || XZ.contactId()); };
  /* asTick 的钩子：TA 主动开口那一拍先掷问卷（core.js 里防 undefined 调用）。 */
  XZ.askSurveyTick = function (cid) { return askSurveyTick(cid || XZ.contactId()); };
  /* 题型库读写口（历史页 UI、量具共用）。 */
  XZ.askBank = function (cid) { return askBankOf(cid || XZ.contactId()); };
  XZ.askBankAdd = function (cid, item) { return bankAdd(cid || XZ.contactId(), item); };
  XZ.askBankSet = function (cid, id, patch) { return bankSet(cid || XZ.contactId(), id, patch); };
  XZ.askBankDel = function (cid, id) { return bankDel(cid || XZ.contactId(), id); };
  XZ.askBankMark = function (cid, id, on) { return bankMark(cid || XZ.contactId(), id, on); };
  XZ.askBankGroupAdd = function (cid, name) { return bankGroupAdd(cid || XZ.contactId(), name); };
  XZ.askBankGroupRename = function (cid, id, name) { return bankGroupRename(cid || XZ.contactId(), id, name); };
  XZ.askBankGroupDel = function (cid, id) { return bankGroupDel(cid || XZ.contactId(), id); };
  XZ.askBankImport = function (cid, list, from) { return bankImport(cid || XZ.contactId(), list, from); };
  /* 提问记录的分组与两份导出（2026-12-07；量具直调用）。 */
  XZ.askHistGroups = function (cid) { return histGroupsOf(cid || XZ.contactId()); };
  XZ.askHistGroupAdd = function (cid, name) { return histGroupAdd(cid || XZ.contactId(), name); };
  XZ.askHistGroupRename = function (cid, id, name) { return histGroupRename(cid || XZ.contactId(), id, name); };
  XZ.askHistGroupDel = function (cid, id) { return histGroupDel(cid || XZ.contactId(), id); };
  XZ.askHistGroupSet = function (cid, mid, gid) { return histGroupSet(cid || XZ.contactId(), mid, gid); };
  /* 删一条提问记录（mid 或 mid#qi）：本体＝聊天里那张卡，两处一起删。供量具直调。 */
  XZ.askHistDel = function (cid, id) { return histDel(cid || XZ.contactId(), id); };
  XZ.askHistExport = function (cid, scope) { return histExportData(cid || XZ.contactId(), scope || 'all'); };
  XZ.askBankExport = function (cid, scope) { return bankExportData(cid || XZ.contactId(), scope || 'all'); };
  XZ.askBankHas = function (cid, text) { return bankHas(cid || XZ.contactId(), text); };
  /* 题库单选/多选答案存入字卡库（公用·主字卡组「题库答案」）；optIdx 不给＝整题全部答案。 */
  XZ.askBankToCards = function (cid, id, optIdx) {
    return bankToCards(cid || XZ.contactId(), id, optIdx);
  };
  /* 提问记录（历史）里的答案存入字卡库；key＝m.id 或 m.id#qi（整份问卷用 m.id）。
     optIdx 给下标＝老口径只取原选项；不给＝全部能当字卡的候选句子（含文字答句）。 */
  XZ.askHistToCards = function (cid, key, optIdx) {
    return histToCards(cid || XZ.contactId(), key, optIdx);
  };
  /* 历史记录里一条/一题能当字卡的候选句子：[{t:'句子', tag:'TA 选的/选项/…'}]。 */
  XZ.askHistCardItems = function (cid, key) {
    return histCardItems(cid || XZ.contactId(), key);
  };
  /* 自由勾选存字卡：texts 给选中的句子数组（不给＝全存）。 */
  XZ.askHistCards = function (cid, key, texts) {
    return histSaveCards(cid || XZ.contactId(), key, texts);
  };
  /* 共享题库：这一道给不给他问。cid 是**被授权的那位**，不是改题的人。 */
  XZ.askBankPerm = function (cid, id, on) { return bankPermSet(id, cid || XZ.contactId(), on); };
  XZ.askBankCan = function (cid, id) {
    var hit = null;
    askBankOf(cid).items.forEach(function (it) { if (!hit && it.id === id) hit = it; });
    return bankAllowed(hit, cid || XZ.contactId());
  };
  /* 统一题池：pool＝当前可用（on）；poolAll＝连禁用的一起（历史页报数用）。 */
  XZ.askPool = function (cid) { return poolItems(cid || XZ.contactId()); };
  XZ.askPoolAll = function (cid) { return allPoolItems(cid || XZ.contactId()); };
  /* 反问时的称呼（第三轮）：两种模式 / 别名增删 / 重新识别。
     · askBackNames(cid)              { mode, ta, me, autoTa, autoMe, extraTa, extraMe }
     · askBackNamesMode(cid,'manual') 切模式（自动→手动会把现读的名字铺进列表）
     · askBackNameAdd(cid,'ta'|'me',name) / askBackNameDel(...)
     · askBackNamesReseed(cid)        把现在的名字加进列表 */
  XZ.askBackNames = function (cid) { return namesOf(cid || XZ.contactId()); };
  XZ.askBackNamesMode = function (cid, mode) {
    return namesMode(cid || XZ.contactId(), mode);
  };
  XZ.askBackNameAdd = function (cid, side, name) {
    return nameAdd(cid || XZ.contactId(), side === 'me' ? 'me' : 'ta', name);
  };
  XZ.askBackNameDel = function (cid, side, name) {
    return nameDel(cid || XZ.contactId(), side === 'me' ? 'me' : 'ta', name);
  };
  XZ.askBackNamesReseed = function (cid) {
    return namesReseed(cid || XZ.contactId());
  };
  /* 「试一个」：当场抽一道问回来；返回 {ok, why?, id?, text?}。
     量具与设置页都用它，别在别处另写一份随机。 */
  XZ.askBackTry = function (cid) { return backTry(cid || XZ.contactId()); };
  /* 这一位被反问过几次（给量具 / 排查看；界面不直接调）。 */
  XZ.askBackUsedTotal = function (cid) { return backUsedTotal(cid || XZ.contactId()); };
  /* 最短间隔（第四轮）：读 {on,min}；写 on ＋ min（分钟，1~1440）。 */
  XZ.askBackGap = function (cid) { return backGapCfg(cid || XZ.contactId()); };
  XZ.askBackGapSet = function (cid, on, min) {
    cid = cid || XZ.contactId();
    var v = Math.round(Number(min));
    if (!isFinite(v) || v < 1) v = 30;
    v = Math.max(1, Math.min(1440, v));
    if (XZ.settingSet) {
      XZ.settingSet(cid, 'askBackGapOn', !!on);
      XZ.settingSet(cid, 'askBackGap', v);
    }
    XZ.touch();
    return backGapCfg(cid);
  };

  XZ.Ask = {
    open: open,
    close: closePanel,
    settings: openSettings,
    render: render,
    sweep: sweep,
    arm: arm,
    summary: summary,
    ansText: ansText,
    history: openHistory,
    histDel: histDel,
    reuse: reuse,
    /* 反问卡作答：单选取一个下标、多选取一组；由聊天页的点击委派调用。 */
    answer: answer,
    /* 文字题反问卡：写一句。 */
    answerText: answerText,
    /* 拒绝回答 TA 的反问卡（2027-01-02）。 */
    refuse: refuseAsk,
    /* 排序题反问卡：点选入列 / 重排 / 排好了。 */
    answerSeqToggle: answerSeqToggle,
    answerSeqClear: answerSeqClear,
    answerSeqDone: answerSeqDone,
    /* 卡里没点「答」的那句草稿（重画后还带回来；刷新即丢）。 */
    textDraft: function (mid, text) {
      if (!mid) return '';
      if (text !== undefined) textDrafts[mid] = String(text == null ? '' : text).replace(/\s+/g, ' ');
      return textDrafts[mid] || '';
    },
    backPool: backPool,
    backMark: backMark,
    /* 问卷交卷后由 survey.js 调：先掷「出一份问卷」，没中再掷单题反问。 */
    maybeAskBack: maybeAskBack,
    maybeEchoBack: maybeEchoBack,
    maybeChatBack: maybeChatBack,
    /* 长按 TA 的题卡「反问 TA」：把这题原样发回给 TA。 */
    echoToTa: echoToTa,
    /* 长按我的题卡「重新提问」：照原题再发一张，让 TA 再答一次。 */
    reask: reaskAsk,
    /* 题库行尾「发」：把题库这一道发到聊天问 TA。 */
    bankSend: bankSend,
    /* 指定题库里的一道由 TA 问回来（AI 出题那一支用）：返回落下的消息或 null。 */
    taAskBank: taAskBank,
    /* TA 的等待卡（单题/问卷）：一次只挂一张的闸，AI 出题那边也要看它。 */
    pendingInfo: taPendingInfo,
    bankPerm: bankPermSet,
    bankCan: bankAllowed,
    dropPending: dropPending,
    maybeAskSurvey: maybeAskSurvey,
    askSurveyTry: askSurveyTry,
    /* 统一题池（问卷组卷 / 量具用）：条目形状见文件里「统一题池」那段。 */
    pool: poolItems,
    poolAll: allPoolItems,
    /* 组卷摊开（量具直调）：按 tag/题型各取一个再补满。 */
    spreadPick: spreadPick
  };

  /* 手机切回前台时，后台被节流的定时器可能已经晚了：
     回来先补一发，题卡不会卡在「等你回答」。 */
  try {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') sweep();
    });
  } catch (e) {}
})();
