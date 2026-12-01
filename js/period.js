/* 经期记录内核（#/period）—— XZ.Period
   「我的」身体账，跟联系人无关：全局一本 data.period，不按 cid 分。
   用户口径（2026-11-20）：只记和预测经期的日期，不做症状/情绪/体重那些复杂的。
   参考 mochicard 的经期记录，但文案与实现全自己写，不抄。

   数据形状（data.period，load 白名单已登记）：
     {
       cycles: [ { id:'pd-…', start:'YYYY-MM-DD', end:'YYYY-MM-DD'|'', note:'' } ],  // 按 start 升序
       cycleLen: 28,   // 手动基准周期（天），只在历史不足两条时兜底
       periodLen: 5    // 经期天数基准，记录没填结束日时用它推算跨度
     }
   ⚠ 读只走 XZ.Period.records/settings/…，写只走 add/update/remove/setSettings，
     别处不要直接翻 data.period——脏值清洗与各处刷新都收在这一层。

   配色：这个页面是纯灰阶，不上冰蓝也不上粉红（用户 2026-11-20 口径）。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  var DEF_CYCLE = 28, DEF_PERIOD = 5;
  var MIN_CYCLE = 18, MAX_CYCLE = 60;   // 相邻两次开始间隔的合理区间，超了当脏值丢
  var RECENT_GAPS = 4;                   // 平均周期只看最近几段，早期数据不该一直拖着预测
  var STALE_EXTRA = 3;                   // 进行中记录超过平均天数这么多天＝多半忘了填结束日
  var VOLATILE_DEV = 7;                  // 最近间隔的平均绝对偏差 ≥7 天＝「平均」已不代表任何一次
  var LONG_PERIOD = 15;                  // 单次跨度超过这个天数＝多半结束日填错，给核对提示（不自动改）

  /* ---------- 日期工具（本地时区，不用 toISOString 免得差一天） ---------- */
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function fmt(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return fmt(new Date()); }
  /* YYYY-MM-DD → 当天 00:00 的 Date；非法返回 null */
  function parse(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    var y = +m[1], mo = +m[2], da = +m[3];
    var d = new Date(y, mo - 1, da, 0, 0, 0, 0);
    if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) return null;
    return d;
  }
  function valid(s) { return !!parse(s); }
  function addDays(s, n) { var d = parse(s); if (!d) return ''; d.setDate(d.getDate() + n); return fmt(d); }
  /* 有效间隔（最近若干段，从旧到新）——算平均周期和波动都走它，口径一致 */
  function recentGaps() {
    var rec = XZ.Period.records(), gaps = [], i, g;
    for (i = 1; i < rec.length; i++) {
      g = diff(rec[i - 1].start, rec[i].start);
      if (g >= MIN_CYCLE && g <= MAX_CYCLE) gaps.push(g);
    }
    return gaps.slice(-RECENT_GAPS);
  }

  /* 预测日的浮动窗口跟着历史波动走：规律就窄，忽长忽短就宽。
     不足两段历史时回落到 ±2，最少 ±1、最多 ±4。 */
  function fuzzOf() {
    var gaps = recentGaps(), i, mean = 0, dev = 0;
    if (gaps.length < 2) return 2;
    for (i = 0; i < gaps.length; i++) mean += gaps[i];
    mean /= gaps.length;
    for (i = 0; i < gaps.length; i++) dev += Math.abs(gaps[i] - mean);
    /* 这里不能用 clampInt：波动为 0 会被它的「越界回落默认」吃掉，规律反而变 ±2 */
    return Math.max(1, Math.min(4, Math.round(dev / gaps.length)));
  }

  /* 周期起伏判据（2026-11-30）：21/35 来回跳平均出 28，可 28 从没来过。
     这种档不许拿平均数当预测——按最近一次真实间隔走，并把起伏说给用户听。 */
  function isVolatile(gaps) {
    if (!gaps || gaps.length < 2) return false;
    var i, mean = 0, dev = 0;
    for (i = 0; i < gaps.length; i++) mean += gaps[i];
    mean /= gaps.length;
    for (i = 0; i < gaps.length; i++) dev += Math.abs(gaps[i] - mean);
    return dev / gaps.length >= VOLATILE_DEV;
  }

  /* 预测日的不确定窗口：给一个死日子容易误导 */
  function rangeOf(start) {
    if (!valid(start)) return { lo: '', hi: '' };
    var f = fuzzOf();
    return { lo: addDays(start, -f), hi: addDays(start, f) };
  }
  /* b - a，单位天（同一天＝0） */
  function diff(a, b) {
    var da = parse(a), db = parse(b);
    if (!da || !db) return 0;
    return Math.round((db.getTime() - da.getTime()) / 86400000);
  }

  function root() {
    var d = XZ.data;
    if (!d.period || typeof d.period !== 'object' || Array.isArray(d.period)) {
      d.period = { cycles: [], cycleLen: DEF_CYCLE, periodLen: DEF_PERIOD };
    }
    if (!Array.isArray(d.period.cycles)) d.period.cycles = [];
    return d.period;
  }

  function clampInt(v, lo, hi, def) {
    var n = Math.round(Number(v));
    if (!isFinite(n) || n < lo || n > hi) return def;
    return n;
  }

  /* 一条记录洗干净：开始日必须合法；结束日早于开始日＝当没填（进行中）；备注限长。 */
  function clean(c) {
    if (!c || typeof c !== 'object') return null;
    var start = valid(c.start) ? c.start : '';
    if (!start) return null;
    var end = valid(c.end) && diff(start, c.end) >= 0 ? c.end : '';
    return {
      id: typeof c.id === 'string' && c.id ? c.id : ('pd-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)),
      start: start,
      end: end,
      note: typeof c.note === 'string' ? c.note.slice(0, 60) : ''
    };
  }

  function uid() { return 'pd-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* 写入前先看这一天有没有被占：同日重复、区间重叠、上一次仍未收尾。
     add 永远先查未收尾；update 只查重叠，避免改老备注时被另一条历史记录挡住。 */
  function check(input, exceptId, adding) {
    var c = clean(input);
    if (!c) return { ok: false, code: 'invalid' };
    var rec = XZ.Period.records(), i, other, sp, end;
    /* 只有「最近一条记录」还没收尾才挡新的一次（2026-11-30）：
       更早那次忘了填结束日是老账，降级成列表里的一个标记，不阻断、也不再弹提示。 */
    var lastRec = rec.length ? rec[rec.length - 1] : null;
    var openPrev = lastRec && !lastRec.end ? lastRec : null;
    for (i = 0; i < rec.length; i++) {
      other = rec[i];
      if (exceptId && other.id === exceptId) continue;
      if (other.start === c.start) return { ok: false, code: 'duplicate', conflict: other };
      if (adding && openPrev && other.id === openPrev.id && other.start < c.start) {
        return { ok: false, code: 'open-previous', conflict: other };
      }
      sp = XZ.Period.spanOf(other);
      end = c.end || XZ.Period.spanOf(c).end;
      if (c.start <= sp.end && sp.start <= end) {
        return { ok: false, code: 'overlap', conflict: other };
      }
    }
    return { ok: true, record: c };
  }

  XZ.Period = {
    check: check,

    today: today,
    fmt: fmt,
    parse: parse,
    valid: valid,
    addDays: addDays,
    diff: diff,
    rangeOf: rangeOf,
    basis: function () {
      var gaps = recentGaps();
      return {
        count: gaps.length, gaps: gaps.slice(), fuzz: fuzzOf(),
        volatile: isVolatile(gaps), baseline: XZ.Period.settings().cycleLen
      };
    },

    /* 记录列表，按开始日升序（新的在后） */
    records: function () {
      var seen = {};
      return root().cycles.map(clean).filter(function (c) {
        if (!c) return false;
        if (seen[c.start]) return false;   // 同一天只留一条
        seen[c.start] = 1;
        return true;
      }).sort(function (a, b) { return a.start < b.start ? -1 : a.start > b.start ? 1 : 0; });
    },

    settings: function () {
      var r = root();
      return {
        cycleLen: clampInt(r.cycleLen, MIN_CYCLE, MAX_CYCLE, DEF_CYCLE),
        periodLen: clampInt(r.periodLen, 1, 15, DEF_PERIOD)
      };
    },
    setSettings: function (patch) {
      var r = root(), p = patch || {}, s = XZ.Period.settings();
      if (p.cycleLen !== undefined) r.cycleLen = clampInt(p.cycleLen, MIN_CYCLE, MAX_CYCLE, s.cycleLen);
      if (p.periodLen !== undefined) r.periodLen = clampInt(p.periodLen, 1, 15, s.periodLen);
      XZ.touch();
      return XZ.Period.settings();
    },

    /* 平均周期：只看最近几段相邻「开始日」的间隔，且越近权重越大
       （最远 1、最近 N）——早期不规律的周期不该一直拖着下次预测。
       脏间隔（不在 18~60）丢掉；一段都没有就回落到手动基准。 */
    avgCycle: function () {
      var gaps = recentGaps(), i, w, sum = 0, wt = 0;
      if (!gaps.length) return XZ.Period.settings().cycleLen;
      for (i = 0; i < gaps.length; i++) {
        w = i + 1;
        sum += gaps[i] * w;
        wt += w;
      }
      return clampInt(sum / wt, MIN_CYCLE, MAX_CYCLE, DEF_CYCLE);
    },
    /* 预测用周期（2026-11-30）：起伏大时按最近一次真实间隔，不报一个从没发生过的平均数。
       avgCycle 仍是真平均（顶部统计格照实显示），两个口径分开，别互相顶替。 */
    predictCycle: function () {
      var gaps = recentGaps();
      return isVolatile(gaps) ? gaps[gaps.length - 1] : XZ.Period.avgCycle();
    },
    /* 平均经期天数：有结束日的记录取跨度；没有就回落到手动基准。 */
    avgPeriod: function () {
      var rec = XZ.Period.records(), spans = [], i, s;
      for (i = 0; i < rec.length; i++) {
        if (!rec[i].end) continue;
        s = diff(rec[i].start, rec[i].end) + 1;
        if (s >= 1 && s <= 15) spans.push(s);
      }
      if (!spans.length) return XZ.Period.settings().periodLen;
      var sum = 0;
      for (i = 0; i < spans.length; i++) sum += spans[i];
      return clampInt(sum / spans.length, 1, 15, DEF_PERIOD);
    },

    /* 一次记录的跨度（含首尾）：没填结束日的进行中记录按平均经期天数算到今天。
       过去没填结束日的老记录也按平均天数画，不无限延长到今天。 */
    spanOf: function (c) {
      c = clean(c);
      if (!c) return { start: '', end: '', days: 0, long: false };
      var len = XZ.Period.avgPeriod();
      var end = c.end || addDays(c.start, len - 1);
      var days = diff(c.start, end) + 1;
      /* 只有真填了结束日才可能是超长：进行中那条按平均天数画，不会误报 */
      return { start: c.start, end: end, days: days, long: !!c.end && days > LONG_PERIOD };
    },

    /* 下一次开始日：最后一次开始 + 预测周期；但不早于「这一次结束日的次日」。
       2026-11-30：41 天那种长跨度，拿开始日 + 28 天会算出「这次还没完就已经下次了」，
       大卡于是报一个在过去的日子。取两者较晚的那个，正常 5 天经期不受影响。 */
    nextStart: function () {
      var rec = XZ.Period.records();
      if (!rec.length) return null;
      var last = rec[rec.length - 1];
      var fromStart = addDays(last.start, XZ.Period.predictCycle());
      var afterEnd = addDays(XZ.Period.spanOf(last).end, 1);
      return fromStart > afterEnd ? fromStart : afterEnd;
    },
    /* 未来 n 次预测（含下一次）：{start, end, lo, hi, n}
       lo/hi 是开始日前后各 FUZZ 天的窗口，展示层用它说「前后几天」，不把话说死。 */
    predict: function (n) {
      n = clampInt(n, 1, 12, 3);
      var first = XZ.Period.nextStart();
      if (!first) return [];
      var cyc = XZ.Period.predictCycle(), len = XZ.Period.avgPeriod();
      var out = [], i, st, rg;
      for (i = 0; i < n; i++) {
        st = addDays(first, i * cyc);
        rg = rangeOf(st);
        out.push({ start: st, end: addDays(st, len - 1), lo: rg.lo, hi: rg.hi, n: i + 1 });
      }
      return out;
    },

    /* 某天落在哪条已记的经期（含首尾）。进行中的记录过了推算结束日，
       再认 STALE_EXTRA 天（跟 stale 同一道闸）——否则推算日一过就跳出经期态，
       「已经第 N 天还没记结束」永远说不出来；但也别无限延长，早成老账的交给 stale。 */
    activeOn: function (day) {
      if (!valid(day)) return null;
      var rec = XZ.Period.records(), i, c, sp;
      for (i = rec.length - 1; i >= 0; i--) {
        c = rec[i];
        sp = XZ.Period.spanOf(c);
        if (c.end ? (day >= sp.start && day <= sp.end)
                  : (day >= sp.start && day <= addDays(sp.end, STALE_EXTRA))) return c;
      }
      return null;
    },

    /* 某天是什么：'period' 实际经期 / 'predict' 预测经期 / '' 平常。
       实际记录优先于预测；预测只给未来的日子（今天及以后），过去的预测不画。 */
    dayState: function (day) {
      if (!valid(day)) return '';
      if (XZ.Period.activeOn(day)) return 'period';
      var i, todayStr = today();
      if (day < todayStr) return '';
      var ps = XZ.Period.predict(6);
      for (i = 0; i < ps.length; i++) {
        if (day >= ps[i].start && day <= ps[i].end) return 'predict';
      }
      return '';
    },

    /* 今天的状态摘要（给顶部大卡）：
       { kind:'period'|'wait'|'empty', dayN, days, next, cycle, len }
       kind=period 今天正处在经期第 dayN 天；wait 距下次 days 天；empty 还没记录。 */
    status: function () {
      var todayStr = today(), c = XZ.Period.activeOn(todayStr), sp;
      if (c) {
        sp = XZ.Period.spanOf(c);
        return {
          /* 经期中也把「预计哪天结束、下次何时」带上——这时候恰恰最想知道。
             over：推算的结束日已过、又还没被判 stale 的那三五天，不能说成「约过去某天结束」。 */
          kind: 'period', dayN: diff(sp.start, todayStr) + 1,
          days: 0, next: XZ.Period.nextStart(), endSp: sp.end,
          over: !c.end && todayStr > sp.end,
          cycle: XZ.Period.avgCycle(), len: XZ.Period.avgPeriod()
        };
      }
      var next = XZ.Period.nextStart();
      if (!next) {
        return { kind: 'empty', dayN: 0, days: 0, next: '', endSp: '', over: false, cycle: XZ.Period.avgCycle(), len: XZ.Period.avgPeriod() };
      }
      return {
        kind: 'wait', dayN: 0, days: diff(todayStr, next),
        next: next, endSp: '', over: false, cycle: XZ.Period.avgCycle(), len: XZ.Period.avgPeriod()
      };
    },

    /* 进行中、却已经明显超过平均天数的记录：多半是忘了填结束日。
       spanOf 按平均天数画早结束了，页面会误判不在经期，下次预测也跟着偏早。 */
    stale: function () {
      var rec = XZ.Period.records(), todayStr = today(), i, c = null;
      /* 提示「日期最近的那条未收尾」，不是数组最后一条——补记一条更早的日子也认得出来。
         但超过一个周期的陈年旧账不再弹提示，列表标记够了，别天天烦人。 */
      for (i = rec.length - 1; i >= 0; i--) {
        if (!rec[i].end) { c = rec[i]; break; }
      }
      if (!c || diff(c.start, todayStr) > MAX_CYCLE) return null;
      return todayStr > addDays(XZ.Period.spanOf(c).end, STALE_EXTRA) ? c : null;
    },

    /* ---------- 写 ---------- */
    add: function (input) {
      var chk = check(input, null, true);
      if (!chk.ok) return null;
      var c = chk.record;
      c.id = uid();
      root().cycles.push(c);
      XZ.touch();
      return c;
    },
    update: function (id, patch) {
      var arr = root().cycles, i, hit = null;
      for (i = 0; i < arr.length; i++) if (arr[i] && arr[i].id === id) { hit = arr[i]; break; }
      if (!hit) return null;
      var chk = check({
        id: id,
        start: patch && patch.start !== undefined ? patch.start : hit.start,
        end: patch && patch.end !== undefined ? patch.end : hit.end,
        note: patch && patch.note !== undefined ? patch.note : hit.note
      }, id, false);
      if (!chk.ok) return null;
      var merged = chk.record;
      merged.id = id;
      arr[i] = merged;
      XZ.touch();
      return merged;
    },
    remove: function (id) {
      var arr = root().cycles, i;
      for (i = 0; i < arr.length; i++) if (arr[i] && arr[i].id === id) { arr.splice(i, 1); XZ.touch(); return true; }
      return false;
    },
    byId: function (id) {
      var arr = root().cycles, i;
      for (i = 0; i < arr.length; i++) if (arr[i] && arr[i].id === id) return clean(arr[i]);
      return null;
    }
  };
})();
