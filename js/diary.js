/* 序字卡 · 反向监视：TA 的日记（js/diary.js，2026-12-16）
   ------------------------------------------------------------
   监视页新页签「TA 的日记」的内核：偷看 TA 写的一页日记。
   · 按联系人、按天各一页；第一次翻到某天时由当时的真实账现织一页
     （今天聊了几句、状态/日程、每日留言、信、礼物、外卖、字符、
     精神体、天气……），织完存进 data.diary[cid][day] —— 同一天内容不漂，
     回头再看还是那一页。写过的页全部留着（2026-12-24：不再按 14 天删，保存全部历史）。
   · 不是随机鸡汤：每页至少带 2 条「从你的账里来」的事实句；没账的日子
     老实写「今天没什么可记的」，再补两句有日期的氛围话。
   · 跳过逻辑：两天以上没打开，也照样一天一页（按各自那天的消息数算），
     不补写「昨天」冒充今天。
   · 只读不改原有任何桶；写只碰 data.diary（已在 core load 白名单）。
   ------------------------------------------------------------ */
(function () {
  'use strict';
  var XZ = window.XZ;
  if (!XZ) return;

  var WX_NAME = {
    rain: '下雨', sleet: '雨夹雪', snow: '下雪', flake: '小雪', fog: '薄雾',
    glow: '雪光', storm: '雷雨', wind: '大风', afterrain: '雨后', clear: '晴天', none: '很安静'
  };
  var WX_PAST = ['晴', '阴', '有风', '下了点雨', '起了雾', '很安静'];
  var TITLES = [
    '今天想把话写短一点', '窗边坐了很久', '把你说的话想了一遍', '没什么大事',
    '留了一盏灯', '今天的风很轻', '记一笔小事', '有点懒得写', '想把今天收好'
  ];
  var MOODS = ['安静', '晴', '有点想你', '懒', '踏实', '心软', '平平的', '还好'];
  var TAILS = [
    '剩下的就不写了，明天再说。',
    '写完这一页，就该关灯了。',
    '字写得有点歪，你看到也别笑。',
    '今天到这儿吧。',
    '要是你正好翻到这一页，就当我在跟你说话。',
    '明天也照常过。'
  ];

  function esc(s) { return XZ.esc ? XZ.esc(s) : String(s == null ? '' : s); }
  function pad(n) { return ('0' + n).slice(-2); }
  function keyOfDate(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function todayKey() { return keyOfDate(new Date()); }
  function dayStart(key) {
    var p = String(key || '').split('-');
    var d = new Date(Number(p[0]) || 1970, (Number(p[1]) || 1) - 1, Number(p[2]) || 1);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  function dayLabel(key) {
    var p = String(key || '').split('-');
    var d = new Date(Number(p[0]) || 1970, (Number(p[1]) || 1) - 1, Number(p[2]) || 1);
    var wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
    return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 · ' + wd;
  }
  function dayOffsetKey(off) {
    var d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + (Number(off) || 0));
    return keyOfDate(d);
  }
  function hash32(str) {
    var h = 2166136261;
    str = String(str || '');
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function rngOf(seed) {
    var s = seed >>> 0;
    return function () {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  function pick(arr, rng) {
    if (!arr || !arr.length) return '';
    return arr[Math.floor(rng() * arr.length) % arr.length];
  }
  function bucketFor(cid) {
    var d = XZ.data || (XZ.data = {});
    var all = d.diary;
    if (!all || typeof all !== 'object' || Array.isArray(all)) all = d.diary = {};
    var c = all[cid];
    if (!c || typeof c !== 'object' || Array.isArray(c)) c = all[cid] = {};
    return c;
  }

  /* 把某一天的真实账收成几条事实句（没有的那一格就跳过）。
     2026-12-24 修：聊天句单列入 chatOut，其余来源进 extra 用当天种子洗牌后补到 5 句——
     ① 系统旁白（XZ.push('system', …) 没有 kind）不再算进「说了 N 句话」，只认 me/ta；
     ② 忙日不再按固定顺序把后半段来源与收尾句一起挤掉（build 只截 5 句事实 + 1 句收尾）。 */
  function factsOf(cid, day) {
    var chatOut = [];
    var extra = [];
    var rng = rngOf(hash32(cid + '|' + day + '|facts'));
    var isToday = day === todayKey();
    var start = dayStart(day), end = start + 24 * 3600 * 1000;
    function inDay(t) { return typeof t === 'number' && t >= start && t < end; }
    function add(s) {
      s = String(s || '').trim();
      if (!s) return;
      extra.push(s);
    }
    function addChat(s) {
      s = String(s || '').trim();
      if (!s) return;
      chatOut.push(s);
    }
    /* 聊天（只算你与 TA 真说的话；系统旁白与撤回/屏蔽的不算） */
    try {
      var msgs = (XZ.data && XZ.data.chats && XZ.data.chats[cid] && XZ.data.chats[cid].msgs) || [];
      var n = 0, line = '';
      msgs.forEach(function (m) {
        if (!m || !inDay(m.t) || m.blocked) return;
        if (m.from !== 'me' && m.from !== 'ta') return;
        if (m.kind && m.kind !== 'text' && m.kind !== 'voice' && m.kind !== 'img') return;
        n++;
      });
      for (var i = msgs.length - 1; i >= 0; i--) {
        var m = msgs[i];
        if (!m || !inDay(m.t) || m.blocked || !m.text || typeof m.text !== 'string') continue;
        if (m.from !== 'ta') continue;
        line = m.text.trim();
        if (line) break;
      }
      if (n > 0) {
        addChat(i2(n) + ' 今天你找我说了 ' + n + ' 句话，' +
          (n >= 20 ? '屏幕亮了又暗好几回。' : n >= 5 ? '不多不少，够我把每一句都看一遍。' : '每一句我都看完了。'));
        if (line) addChat('最后那句是「' + cut(line, 40) + '」。我回得不算快，但一直在听。');
      } else {
        addChat('今天你没怎么说话。我把手机翻了两遍，确认不是网断了。');
      }
    } catch (e) {}
    /* 状态 / 日程 */
    try {
      var st = '';
      var sl = XZ.statusLogOf ? (XZ.statusLogOf(cid) || []) : [];
      for (var j = sl.length - 1; j >= 0; j--) {
        if (sl[j] && inDay(sl[j].t) && sl[j].text) { st = sl[j].text; break; }
      }
      if (!st && isToday && XZ.statusOf) st = XZ.statusOf(cid) || '';
      if (st) add('今天我这边的心绪是「' + st + '」。');
    } catch (e) {}
    try {
      var whole = '';
      var dl = XZ.dlLogOf ? (XZ.dlLogOf(cid) || []) : [];
      for (var k = dl.length - 1; k >= 0; k--) {
        var x = dl[k];
        if (!x || !inDay(x.t)) continue;
        whole = XZ.dlDigest ? XZ.dlDigest(x) : (x.whole || ((x.action || '') + (x.place ? ' · ' + x.place : '')));
        if (whole) break;
      }
      if (!whole && isToday && XZ.dlOf) {
        var cur = XZ.dlOf(cid);
        if (cur) whole = XZ.dlDigest ? XZ.dlDigest(cur) : (cur.whole || ((cur.action || '') + (cur.place ? ' · ' + cur.place : '')));
      }
      if (whole) add('日程上写着：' + cut(whole, 40) + '。我照着做了大半。');
    } catch (e) {}
    /* 每日留言 */
    try {
      var dm = '';
      try {
        if (XZ.dailyLog) {
          var dlog = XZ.dailyLog(cid) || [];
          for (var q = dlog.length - 1; q >= 0; q--) {
            if (dlog[q] && dlog[q].d === day) { dm = dlog[q].text || ''; break; }
          }
        }
      } catch (e2) {}
      if (!dm && isToday && XZ.dailyOf) {
        var dnow = XZ.dailyOf(cid);
        if (dnow && dnow.d === day) dm = dnow.text || '';
      }
      if (dm) add('每日留言那句是「' + cut(dm, 36) + '」，我看完，又在心里接了一句。');
    } catch (e) {}
    /* 信 / 礼物 / 外卖 / 红包 */
    try {
      var lb = XZ.letterBook ? (XZ.letterBook(cid) || []) : [];
      var ln = 0;
      lb.forEach(function (l) {
        if (!l) return;
        var t = l.t || l.at || 0;
        if (inDay(t)) ln++;
      });
      if (ln) add('信箱里今天多了 ' + ln + ' 封。我挑了一封，读了两遍。');
    } catch (e) {}
    try {
      var gs = XZ.giftsOf ? (XZ.giftsOf(cid) || []) : [];
      var g = null;
      gs.forEach(function (x) { if (x && inDay(x.t)) g = x; });
      if (g) add('你送的那件「' + cut(g.name || '小礼物', 18) + '」还放在顺手的地方，没舍得挪。');
    } catch (e) {}
    try {
      var to = (XZ.data && XZ.data.takeout && XZ.data.takeout[cid]) || [];
      var toN = 0;
      if (Array.isArray(to)) {
        to.forEach(function (o) { if (o && inDay(o.t || o.at || 0)) toN++; });
      } else if (to && typeof to === 'object') {
        Object.keys(to).forEach(function (kk) {
          var o = to[kk];
          if (o && inDay(o.t || o.at || 0)) toN++;
        });
      }
      if (toN) add('今天有人请了一顿，包装袋我还留着。');
    } catch (e) {}
    /* 字符 / 精神体 / 纪念日 */
    try {
      if (XZ.glyphRoot) {
        var gr = XZ.glyphRoot(cid);
        var gk = Object.keys(gr.mine || {}).length + Object.keys(gr.ta || {}).length;
        if (gk && rng() < 0.6) add('集邮册里的字符又多了几枚，你抽到的那枚最好看。');
      }
    } catch (e) {}
    try {
      var sp = XZ.data && XZ.data.spirit && XZ.data.spirit[cid];
      if (sp) add('精神体今天趴了很久，尾巴偶尔动一下，像在听我们说话。');
    } catch (e) {}
    try {
      var ann = XZ.annivOf ? (XZ.annivOf(cid) || []) : [];
      var mainA = null;
      ann.forEach(function (a) { if (a && a.main) mainA = a; });
      if (mainA && XZ.annivDays) {
        var dd = XZ.annivDays(mainA.date, mainA.yearly);
        if (dd && dd.kind === 'today') add('今天是「' + mainA.name + '」，我什么都没说，但我们都知道。');
        else if (dd && dd.kind === 'future' && dd.n <= 7) add('再过 ' + dd.n + ' 天就是「' + mainA.name + '」了。');
      }
    } catch (e) {}
    /* 天气 */
    try {
      var wx = '';
      if (isToday && XZ.season && XZ.season.weather) wx = WX_NAME[XZ.season.weather()] || '';
      if (!wx) wx = pick(WX_PAST, rng);
      if (isToday && wx && wx !== '很安静') add('窗外' + wx + '。');
      else if (wx) add('那天' + wx + '。');
    } catch (e) {}
    /* 聊天句最多 2 句；其余来源用当天种子洗牌后补到 5 句（忙日不再按死顺序丢掉后半段/收尾） */
    var out = chatOut.slice(0, 2);
    var rest = extra.slice();
    for (var a = rest.length - 1; a > 0; a--) {
      var b = Math.floor(rng() * (a + 1));
      var tmp = rest[a]; rest[a] = rest[b]; rest[b] = tmp;
    }
    while (out.length < 5 && rest.length) out.push(rest.shift());
    /* 氛围兜底：至少 3 行 */
    if (out.length < 3) {
      var fill = [
        '屋里很静，能听见自己的呼吸。',
        '把今天收进这一页里，就不用怕忘了。',
        '有些话写下来比说出来容易。',
        '明天要是你还来，我就还在这儿。'
      ];
      while (out.length < 3) {
        var s = pick(fill, rng);
        if (out.indexOf(s) < 0) out.push(s);
        else break;
      }
    }
    return out;
  }
  function i2(n) { return String(n); }
  function cut(s, n) {
    s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n) + '…' : s;
  }

  function build(cid, day) {
    var rng = rngOf(hash32(cid + '|' + day + '|page'));
    /* 事实最多 5 句（factsOf 自己会收口），收尾句固定排第 6 行，不再被 slice 切掉 */
    var lines = factsOf(cid, day).slice(0, 5);
    var tail = pick(TAILS, rng);
    if (lines.indexOf(tail) < 0) lines.push(tail);
    return {
      v: 1,
      d: day,
      at: Date.now(),
      title: pick(TITLES, rng),
      mood: pick(MOODS, rng),
      lines: lines.slice(0, 6),
      seen: false
    };
  }

  XZ.Diary = {
    todayKey: todayKey,
    dayLabel: dayLabel,
    dayOffsetKey: dayOffsetKey,
    /* 某位最早有记录的那一天（聊天/状态/日程/每日留言/信/礼物/外卖/已存日记里最早的日期）；
       一条记录都没有时回今天——翻页下限定在这里，所有历史都能翻到。 */
    earliestKey: function (cid) {
      cid = cid || (XZ.contactId && XZ.contactId()) || 'c0';
      var min = '';
      function take(k) {
        k = String(k || '');
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && (!min || k < min)) min = k;
      }
      function takeT(t) {
        t = Number(t);
        if (isFinite(t) && t > 0) take(keyOfDate(new Date(t)));
      }
      try {
        var msgs = (XZ.data && XZ.data.chats && XZ.data.chats[cid] && XZ.data.chats[cid].msgs) || [];
        for (var i = 0; i < msgs.length; i++) if (msgs[i]) takeT(msgs[i].t);
      } catch (e) {}
      try {
        (XZ.statusLogOf ? (XZ.statusLogOf(cid) || []) : []).forEach(function (x) { if (x) takeT(x.t); });
      } catch (e) {}
      try {
        (XZ.dlLogOf ? (XZ.dlLogOf(cid) || []) : []).forEach(function (x) { if (x) takeT(x.t); });
      } catch (e) {}
      try {
        (XZ.dailyLog ? (XZ.dailyLog(cid) || []) : []).forEach(function (x) { if (x) take(x.d); });
      } catch (e) {}
      try {
        (XZ.letterBook ? (XZ.letterBook(cid) || []) : []).forEach(function (x) { if (x) takeT(x.t || x.at); });
      } catch (e) {}
      try {
        (XZ.giftsOf ? (XZ.giftsOf(cid) || []) : []).forEach(function (x) { if (x) takeT(x.t); });
      } catch (e) {}
      try {
        var to = XZ.data && XZ.data.takeout && XZ.data.takeout[cid];
        if (Array.isArray(to)) to.forEach(function (o) { if (o) takeT(o.t || o.at); });
        else if (to && typeof to === 'object') Object.keys(to).forEach(function (kk) { var o = to[kk]; if (o) takeT(o.t || o.at); });
      } catch (e) {}
      try {
        Object.keys(bucketFor(cid)).forEach(take);
      } catch (e) {}
      return min || todayKey();
    },
    /* 取某一页（没有就现织并存底）。写过的页全部留着，不再按天数删。 */
    page: function (cid, day) {
      cid = cid || (XZ.contactId && XZ.contactId()) || 'c0';
      day = day || todayKey();
      var c = bucketFor(cid);
      var p = c[day];
      if (p && typeof p === 'object' && Array.isArray(p.lines) && p.lines.length) return p;
      p = build(cid, day);
      c[day] = p;
      if (XZ.touch) XZ.touch();
      return p;
    },
    /* 「偷看」＝取这一页并记下翻过（seen=true）。 */
    peek: function (cid, day) {
      var p = XZ.Diary.page(cid, day);
      if (!p.seen) { p.seen = true; if (XZ.touch) XZ.touch(); }
      return p;
    },
    /* 某位已存下的页（按日期倒序）。 */
    list: function (cid) {
      cid = cid || (XZ.contactId && XZ.contactId()) || 'c0';
      var c = bucketFor(cid);
      return Object.keys(c).sort().reverse().map(function (k) { return c[k]; });
    }
  };
})();
