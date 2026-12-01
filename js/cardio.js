/* ===========================================================
   序字卡 · cardio.js
   字卡库的进口与出口：认四家格式，出一家格式。

   认的（导入）：
     ① 序字卡导出的 { app:'xuzika-cards', groups:[…] }
     ② 言字卡的 { groups:[{name,category,scope,contactId,cards}] } 或顶层数组
     ③ mochi 全量 { app:'mochi-ccfull', data:{ ccPub, ccOwn, … } }
     ④ mochi 裸库 { text:[[组名,[卡…]]], kaomoji:…, emoji:… }
     ⑤ TXT（【组名】一行开一组，其余一行一张）

   出的（导出）：
     序字卡 JSON / 言字卡 JSON / mochi 全量 / mochi 单库（公用·专属）/ TXT

   内部分组一律先归一到 { name, category, scope, contactId, cards, ask, theme, private }，
   ask 是出题标记，theme/private 是抽字卡三本主题册的标记（秘密的 private
   必须跟着导出走，否则重新导入后它会漏进聊天池）。
   七类全收。带字节的三类（表情包／图片／语音）读进来是 data URL，
   写库时落进本机 IndexedDB，卡里只留 `idb:<key>`；导出时反着换回来。
   =========================================================== */
(function () {
  'use strict';
  var XZ = window.XZ;
  var io = XZ.io = XZ.io || {};

  /* mochi 的分类键 ↔ 序字卡的七类（tap/pai 都是「拍一拍」的老叫法，audio 同「语音」） */
  var MOCHI2CAT = {
    text: '主字卡', kaomoji: '颜文字', emoji: 'emoji',
    sticker: '表情包', image: '图片', img: '图片',
    poke: '拍一拍', tap: '拍一拍', pai: '拍一拍',
    voice: '语音', audio: '语音'
  };
  var CAT2MOCHI = { '主字卡': 'text', '颜文字': 'kaomoji', 'emoji': 'emoji', '表情包': 'sticker', '图片': 'image', '拍一拍': 'poke', '语音': 'voice' };
  /* 言字卡的分类名 → 序字卡的七类（「帮写字卡」「TA心里话」折进主字卡，句子一条不丢） */
  var ORD2CAT = { '主字卡': '主字卡', '帮写字卡': '主字卡', 'TA心里话': '主字卡', '颜文字': '颜文字', 'emoji': 'emoji', '表情包': '表情包', '图片': '图片', '拍一拍': '拍一拍', '语音': '语音' };
  /* 本站承载的七类（2026-11-17 放开：不再「只认不存」） */
  var LIVE = { '主字卡': 1, '颜文字': 1, 'emoji': 1, '表情包': 1, '图片': 1, '拍一拍': 1, '语音': 1 };
  /* 跳过的只剩「读不出来」的空卡 */
  var SKIPCN = { empty: '空卡' };

  function zeroSkipped() { return { empty: 0 }; }

  /* 一张卡在本模型里只有一句（或一个字节地址）；
     别家可能给 { text } 或 { url } / { src }，全收进来。 */
  function cardText(c) {
    if (typeof c === 'string') return c;
    if (!c || typeof c !== 'object') return '';
    if (typeof c.text === 'string') return c.text;
    if (typeof c.url === 'string') return c.url;
    if (typeof c.src === 'string') return c.src;
    if (typeof c.data === 'string') return c.data;
    return '';
  }

  /* 带字节的卡：data URL / 直链图片 / 本机钥匙 */
  function isBytes(s) {
    return /^data:[a-z]+\/[\w.+-]+;base64,/i.test(s) || /^https?:\/\//i.test(s) || /^idb:/i.test(s);
  }
  /* 本机钥匙的编号：拿内容算一个，同一张图重复导入会复用同一个 key，天然去重 */
  function hashKey(s) {
    var h = 2166136261, n = s.length;
    var step = Math.max(1, Math.floor(n / 700));
    var acc = String(n);
    for (var i = 0; i < n; i += step) acc += s.charAt(i);
    for (var j = 0; j < acc.length; j++) {
      h ^= acc.charCodeAt(j);
      h = Math.imul(h, 16777619);
    }
    return 'm-' + (h >>> 0).toString(36);
  }

  /* 单张字节上限：超过就不收。一张 20MB 的图能让标签页直接没气。 */
  var MAX_ONE = 6 * 1024 * 1024;

  /* 落库**串行**。
     几十张图一并 Promise.all，等于同时开几十个 IDB 事务、几十份大字符串同时拷贝，
     内存峰值能翻三四倍——这就是「导完直接卡死」的原因。
     另外：存不下时**返回空串让调用方跳过**，绝不把 base64 退回卡里——
     卡里一旦混进 base64，XZ.save 的 JSON.stringify 会把主线程钉死。 */
  var writeQ = Promise.resolve();
  function toKey(s) {
    if (/^idb:/i.test(s)) return Promise.resolve(s);
    /* 直链图片不必落库，浏览器自己去取，省一次搬运 */
    if (/^https?:\/\//i.test(s)) return Promise.resolve(s);
    if (s.length > MAX_ONE) return Promise.resolve('');
    var job = writeQ.then(function () {
      var key = hashKey(s);
      var ref = XZ.IDB_PREFIX + key;
      return XZ.idbGet(key).then(function (v) {
        if (v) return ref;
        return XZ.idbSet(key, s).then(function () { return ref; });
      });
    }).catch(function () { return ''; });
    writeQ = job.then(function () {}, function () {});
    return job;
  }
  /* 反过来：钥匙换回 data URL（导出用） */
  function toBytes(s) {
    if (!/^idb:/i.test(s)) return Promise.resolve(s);
    return XZ.idbGet(s.slice(XZ.IDB_PREFIX.length)).then(function (v) {
      return (v && typeof v === 'string') ? v : '';
    }).catch(function () { return ''; });
  }

  /* mochi 裸库长这样：{ text:[[组名,[卡…]],…], kaomoji:… }
     ⚠ 不能用「所有键都得是数组」来认——真库里常带 version / time / ordOwners
     这类元数据（ordOwners 是对象），一见到就把整份判成「认不出」。 */
  function isRawLib(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
    return Object.keys(o).some(function (k) {
      if (!MOCHI2CAT[k]) return false;
      var v = o[k];
      if (!Array.isArray(v)) return false;
      if (!v.length) return false;
      return Array.isArray(v[0]) && (v[0].length === 0 || typeof v[0][0] === 'string');
    });
  }

  /* ---------- 认格式 ---------- */
  io.detect = function (text) {
    var s = String(text == null ? '' : text).trim();
    if (!s) return { kind: 'empty' };
    var p = null;
    var c0 = s.charAt(0);
    if (c0 === '{' || c0 === '[') { try { p = JSON.parse(s); } catch (e) { p = null; } }
    if (p) {
      if (p.app === 'mochi-ccfull' && p.data && typeof p.data === 'object') return { kind: 'mochi-full', data: p };
      if (p.app === 'xuzika-cards' || p.app === 'xuzika') return { kind: 'xuzika', data: p };
      if (Array.isArray(p)) return { kind: 'ordinal', groups: p };
      if (Array.isArray(p.groups)) return { kind: 'ordinal', groups: p.groups };
      /* 没壳的 mochi：直接 { ccPub, ccOwn }，或者 { data:{…} } */
      if (p.ccPub || p.ccOwn || p.ccPubFun || p.ccOwnFun) return { kind: 'mochi-full', data: p };
      if (p.data && typeof p.data === 'object' &&
        (p.data.ccPub || p.data.ccOwn || isRawLib(p.data))) return { kind: 'mochi-full', data: p };
      if (isRawLib(p)) return { kind: 'mochi-lib', lib: p };
      return { kind: 'unknown', keys: Object.keys(p).slice(0, 8) };
    }
    /* 以 { 或 [ 开头却解析不出来：这是坏掉的 JSON。别当 TXT 处理——
       那样会把整份 JSON 当句子一句句塞进「未分组」，看着像导进去了，其实全是垃圾。 */
    if (c0 === '{' || c0 === '[') return { kind: 'bad-json' };
    if (s.indexOf('\n') >= 0 || /【[^】]+】/.test(s)) return { kind: 'txt', text: s };
    return { kind: 'unknown' };
  };

  /* ---------- 读成统一形状 ---------- */
  function fromMochiLib(lib, scope, skipped) {
    var out = [];
    Object.keys(lib || {}).forEach(function (k) {
      var cat = MOCHI2CAT[k];
      if (!cat) return;
      var pairs = lib[k];
      if (!Array.isArray(pairs)) return;
      pairs.forEach(function (pair) {
        if (!Array.isArray(pair) || typeof pair[0] !== 'string' || !Array.isArray(pair[1])) return;
        if (!LIVE[cat]) {
          pair[1].forEach(function (c) { if (c) skipped.empty++; });
          return;
        }
        var cards = [];
        pair[1].forEach(function (c) {
          var s = cardText(c);
          if (!s) { skipped.empty++; return; }
          cards.push(s);
        });
        out.push({ name: pair[0] || '未命名', category: cat, scope: scope, contactId: '', cards: cards, ask: false });
      });
    });
    return out;
  }

  function fromOrdinal(list, skipped) {
    var out = [];
    (list || []).forEach(function (g) {
      if (!g || typeof g !== 'object') return;
      if (g.system) return;
      var name = (typeof g.name === 'string' && g.name) ? g.name : '未命名';
      var cat = ORD2CAT[g.category] || '主字卡';
      var scope = g.scope === 'own' ? 'own' : 'public';
      var arr = Array.isArray(g.cards) ? g.cards : [];
      if (!LIVE[cat]) {
        arr.forEach(function (c) { if (c) skipped.empty++; });
        return;
      }
      var cards = [];
      arr.forEach(function (c) {
        var s = cardText(c);
        if (!s) { skipped.empty++; return; }
        cards.push(s);
      });
      out.push({
        name: name, category: cat, scope: scope,
        contactId: scope === 'own' ? (g.contactId || '') : '',
        cards: cards, ask: !!g.ask,
        theme: typeof g.theme === 'string' ? g.theme : '', private: !!g.private
      });
    });
    return out;
  }

  function fromTxt(text) {
    var out = [], cur = null;
    String(text).split(/\r?\n/).forEach(function (line) {
      var s = line.trim();
      if (!s) return;
      var m = /^【(.+)】$/.exec(s);
      if (m) {
        cur = { name: m[1].trim() || '未命名', category: '主字卡', scope: 'public', contactId: '', cards: [], ask: false };
        out.push(cur);
        return;
      }
      if (!cur) {
        cur = { name: '未分组', category: '主字卡', scope: 'public', contactId: '', cards: [], ask: false };
        out.push(cur);
      }
      if (cur.cards.indexOf(s) < 0) cur.cards.push(s);
    });
    return out;
  }

  /* 读一份东西：{ kind, label, groups:{public:[],own:[]}, lib, skipped, needScope } */
  io.read = function (text) {
    var d = io.detect(text);
    var res = { kind: d.kind, label: '', groups: { public: [], own: [] }, lib: null, mine: null, skipped: zeroSkipped(), needScope: false, detectKeys: d.keys || [] };
    if (d.kind === 'mochi-full') {
      res.label = 'mochi 字卡库';
      var src = d.data;
      /* 三种壳：{app,data:{ccPub…}} / {ccPub,ccOwn} / {data:{text:[…]}} */
      var data = (src.data && typeof src.data === 'object') ? src.data : src;
      var hasPub = !!(data.ccPub || data.ccPubFun);
      var hasOwn = !!(data.ccOwn || data.ccOwnFun);
      if (!hasPub && !hasOwn && isRawLib(data)) {
        /* 老版本：data 自己就是一个库，算公用那一本 */
        res.groups.public = fromMochiLib(data, 'public', res.skipped);
      } else {
        res.groups.public = fromMochiLib(data.ccPub, 'public', res.skipped)
          .concat(fromMochiLib(data.ccPubFun, 'public', res.skipped));
        res.groups.own = fromMochiLib(data.ccOwn, 'own', res.skipped)
          .concat(fromMochiLib(data.ccOwnFun, 'own', res.skipped));
      }
      return res;
    }
    if (d.kind === 'mochi-lib') {
      res.label = 'mochi 字卡库';
      res.lib = d.lib;
      res.needScope = true;
      return res;
    }
    if (d.kind === 'xuzika' || d.kind === 'ordinal') {
      res.label = d.kind === 'xuzika' ? '序字卡字卡' : '言字卡';
      var list = d.kind === 'xuzika' ? (d.data.groups || []) : d.groups;
      fromOrdinal(list, res.skipped).forEach(function (g) {
        res.groups[g.scope === 'own' ? 'own' : 'public'].push(g);
      });
      /* 「我的」册（2026-11-20）：自家包才带这一格；形状不对的条目整条让开。 */
      if (d.kind === 'xuzika' && Array.isArray(d.data.mine)) {
        res.mine = d.data.mine.filter(function (g) {
          return g && typeof g === 'object' &&
            typeof g.name === 'string' && !!g.name &&
            XZ.STK_CATS.indexOf(g.cat) >= 0 && Array.isArray(g.list);
        });
      }
      return res;
    }
    if (d.kind === 'txt') {
      res.label = 'TXT 字卡';
      res.groups.public = fromTxt(d.text);
      return res;
    }
    return res;
  };

  /* 裸库没写落哪一边，当场问一句再读 */
  io.fromLib = function (lib, scope) {
    var skipped = zeroSkipped();
    return { groups: fromMochiLib(lib, scope === 'own' ? 'own' : 'public', skipped), skipped: skipped };
  };

  /* 页面里新选的图／刚录的音：字节落本机，卡里只留钥匙 */
  io.putMedia = toKey;

  /* 存档体检：cards 里**不该**有 data: 的卡（字节一律走 IndexedDB）。
     早前导入失败可能写进过几条，一条 2MB 的 base64 就够让每次 save 的
     JSON.stringify 卡半天。启动时跑一遍：能落库的换成钥匙，落不下的摘掉。 */
  io.scrub = function () {
    var dirty = [];
    XZ.groups().forEach(function (g) {
      (g.cards || []).forEach(function (c, i) {
        if (typeof c === 'string' && /^data:/i.test(c)) dirty.push({ g: g, i: i, s: c });
      });
    });
    if (!dirty.length) return Promise.resolve(0);
    var chain = Promise.resolve();
    dirty.forEach(function (d) {
      chain = chain.then(function () { return toKey(d.s); }).then(function (ref) {
        d.ref = ref || '';
      });
    });
    return chain.then(function () {
      var byG = {};
      dirty.forEach(function (d) { (byG[d.g.id] = byG[d.g.id] || []).push(d); });
      Object.keys(byG).forEach(function (id) {
        var g = XZ.groupById(id);
        if (!g) return;
        byG[id].sort(function (a, b) { return b.i - a.i; }).forEach(function (d) {
          if (d.ref) g.cards[d.i] = d.ref;
          else g.cards.splice(d.i, 1);
        });
      });
      XZ.touch();
      return dirty.length;
    });
  };

  /* 读不出来的，说人话 */
  io.skipText = function (skipped) {
    var n = skipped && skipped.empty;
    return n ? n + ' 张空卡' : '';
  };

  /* ---------- 写库：合并键＝组名+分类+归属，卡按原文去重 ----------
     带字节的卡先落本机（IndexedDB），卡里只留 `idb:<key>`，所以要等 promise。
     图片一张一张排队落库，中途报进度（onProgress(done, total)）。 */
  io.merge = function (list, opts) {
    opts = opts || {};
    var scope = opts.scope || null;
    var cid = opts.contactId || XZ.contactId();
    var added = 0, made = 0, dropped = 0, done = 0, total = 0;
    var jobs = [];

    /* 先数一遍要落库的，进度条分母才稳 */
    (list || []).forEach(function (g) {
      (g && g.cards || []).forEach(function (c) {
        if (typeof c === 'string' && isBytes(c)) total++;
      });
    });

    (list || []).forEach(function (g) {
      if (!g || !g.cards || !g.cards.length) return;
      var sc = scope || (g.scope === 'own' ? 'own' : 'public');
      /* 自家包保留原 owner；外部包的 contactId 是别站编号，一律落到当前这一位。 */
      var owner = sc === 'own'
        ? ((opts.preserveOwners && g.contactId && XZ.contact(g.contactId)) ? g.contactId : cid)
        : '';
      var target = null;
      XZ.groups().forEach(function (x) {
        if (target) return;
        if (x.name !== g.name) return;
        if (x.category !== g.category) return;
        if ((x.scope || 'public') !== sc) return;
        if (sc === 'own' && (x.contactId || '') !== owner) return;
        target = x;
      });
      if (!target) {
        target = {
          id: XZ.uid('g'), name: g.name, category: g.category, scope: sc,
          contactId: owner, off: false, ask: !!g.ask,
          theme: typeof g.theme === 'string' ? g.theme : '', private: !!g.private,
          cards: []
        };
        XZ.groups().push(target);
        made++;
      }
      g.cards.forEach(function (c) {
        /* 带字节的卡不 trim：几 MB 的串每张复制一遍，几十张就是几十 MB 垃圾 */
        var s = (typeof c === 'string') ? c : String(c == null ? '' : c);
        if (!s) return;
        if (isBytes(s)) {
          jobs.push(toKey(s).then(function (ref) {
            done++;
            if (opts.onProgress) { try { opts.onProgress(done, total); } catch (e) {} }
            if (!ref) { dropped++; return; }        /* 太大 / 本机存不下：跳过，别退回 data */
            if (target.cards.indexOf(ref) >= 0) return;
            target.cards.push(ref);
            added++;
          }));
          return;
        }
        s = s.trim();
        if (!s) return;
        if (target.cards.indexOf(s) >= 0) return;
        target.cards.push(s);
        added++;
      });
    });
    return Promise.all(jobs).then(function () {
      XZ.touch();
      return { added: added, made: made, dropped: dropped };
    });
  };

  /* ---------- 「我的」册写库（2026-11-20）：自家包里的 mine 格 ----------
     字节落本机换钥匙；归并键＝cat+组名（同名组并进去，卡按原文去重）。
     一张一张排队落库，进度走 opts.onProgress（跟 io.merge 同一口径）。 */
  io.mergeMine = function (list, opts) {
    opts = opts || {};
    var added = 0, dropped = 0, done = 0, total = 0;
    var jobs = [];
    (list || []).forEach(function (g) {
      (g && g.list || []).forEach(function (c) {
        if (typeof c === 'string' && isBytes(c)) total++;
      });
    });
    (list || []).forEach(function (g) {
      if (!g || !Array.isArray(g.list) || !g.list.length) return;
      /* 归并：cat+组名对上的现有组直接用；没有就现建一本 */
      var target = null;
      XZ.myStkGroups().forEach(function (x) {
        if (target) return;
        if (x.cat !== g.cat || x.name !== g.name) return;
        target = x;
      });
      if (!target) target = XZ.myStkAddGroup(g.cat, g.name);
      if (!target) return;
      g.list.forEach(function (c) {
        var s = (typeof c === 'string') ? c : String(c == null ? '' : c);
        if (!s) return;
        if (isBytes(s)) {
          jobs.push(toKey(s).then(function (ref) {
            done++;
            if (opts.onProgress) { try { opts.onProgress(done, total); } catch (e) {} }
            if (!ref) { dropped++; return; }
            if (target.list.indexOf(ref) >= 0) return;
            target.list.push(ref);
            added++;
          }));
          return;
        }
        s = s.trim();
        if (!s) return;
        if (target.list.indexOf(s) >= 0) return;
        target.list.push(s);
        added++;
      });
    });
    return Promise.all(jobs).then(function () {
      if (added) XZ.touch();
      return { added: added, dropped: dropped };
    });
  };

  /* ---------- 出口 ---------- */
  function slim(g) {
    return {
      id: g.id, name: g.name, category: g.category,
      scope: g.scope || 'public', contactId: g.contactId || '',
      off: !!g.off, ask: !!g.ask,
      theme: typeof g.theme === 'string' ? g.theme : '', private: !!g.private,
      cards: (g.cards || []).slice()
    };
  }

  /* 「我的」册（2026-11-20）导出：钥匙换回字节（expandGroups 同一课）。
     形状＝{ cat, name, list:[卡] }，id 不带走（导入按 cat+name 归并）。 */
  function expandMine(groups) {
    return Promise.all((groups || []).map(function (g) {
      return Promise.all((g.list || []).map(toBytes)).then(function (arr) {
        return { cat: g.cat, name: g.name, list: arr.filter(function (x) { return !!x; }) };
      });
    }));
  }

  /* 钥匙换回字节：导出的包里必须是真能搬走的 data URL，不是本机钥匙 */
  function expandGroups(groups) {
    return Promise.all((groups || []).map(function (g) {
      return Promise.all((g.cards || []).map(toBytes)).then(function (arr) {
        var o = {};
        Object.keys(g).forEach(function (k) { o[k] = g[k]; });
        o.cards = arr.filter(function (x) { return !!x; });
        return o;
      });
    }));
  }

  /* 一本书：{ lib, owners }——owners 与 lib 逐组对齐（言字卡的扩展字段，mochi 会忽略） */
  function buildScope(scope, groups) {
    var lib = { text: [], kaomoji: [], emoji: [], sticker: [], image: [], poke: [], voice: [] };
    var owners = {};
    (groups || []).forEach(function (g) {
      if ((g.scope || 'public') !== scope) return;
      var k = CAT2MOCHI[g.category];
      if (!k) return;
      var cards = (g.cards || []).slice();
      if (!cards.length) return;
      lib[k].push([g.name, cards]);
      owners[k] = owners[k] || [];
      owners[k].push(scope === 'own' ? (g.contactId || '') : '');
    });
    return { lib: lib, owners: owners };
  }

  function buildTxt(groups, scope) {
    var out = [];
    (groups || []).forEach(function (g) {
      if (scope && (g.scope || 'public') !== scope) return;
      /* TXT 只写得下字：带字节的三类与拍一拍留在 JSON 里 */
      if (g.category !== '主字卡' && g.category !== '颜文字' && g.category !== 'emoji') return;
      if (!g.cards || !g.cards.length) return;
      out.push('【' + (g.name || '未分组') + '】');
      g.cards.forEach(function (c) { out.push(c); });
      out.push('');
    });
    return out.join('\n');
  }

  /* 出口全是异步的：带字节的卡要把本机钥匙换回 data URL 才搬得走 */
  io.emit = function (kind, scope) {
    return expandGroups(XZ.groups()).then(function (gs) {
      if (kind === 'xuzika') {
        /* 「我的」册跟着自家包走（2026-11-20）：言字卡/mochi 没这本书，不塞给它们。 */
        return expandMine(XZ.myStkGroups ? XZ.myStkGroups() : []).then(function (mine) {
          return JSON.stringify({
            app: 'xuzika-cards', v: 2, time: Date.now(),
            groups: gs.map(slim),
            mine: mine
          }, null, 2);
        });
      }
      if (kind === 'ordinal') {
        return JSON.stringify({ groups: gs.map(slim) }, null, 2);
      }
      if (kind === 'mochi-full') {
        var pub = buildScope('public', gs), own = buildScope('own', gs);
        var out = { app: 'mochi-ccfull', v: 1, scope: 'all', time: Date.now(), data: { ccPub: pub.lib, ccOwn: own.lib } };
        var hasOwner = Object.keys(own.owners).some(function (k) {
          return own.owners[k].some(function (id) { return !!id; });
        });
        if (hasOwner) out.ordOwners = own.owners;
        return JSON.stringify(out, null, 2);
      }
      if (kind === 'mochi-pub') return JSON.stringify(buildScope('public', gs).lib, null, 2);
      if (kind === 'mochi-own') return JSON.stringify(buildScope('own', gs).lib, null, 2);
      if (kind === 'txt') return buildTxt(gs, scope);
      return '';
    });
  };

  io.filename = function (kind, scope) {
    if (kind === 'xuzika') return '序字卡-字卡.json';
    if (kind === 'ordinal') return '言字卡-字卡.json';
    if (kind === 'mochi-full') return 'mochi自定义字卡全量.json';
    if (kind === 'mochi-pub') return 'mochi自定义字卡-公用.json';
    if (kind === 'mochi-own') return 'mochi自定义字卡-专属.json';
    if (kind === 'txt') return '序字卡-字卡-' + (scope === 'own' ? '专属' : '公用') + '.txt';
    return '字卡.json';
  };

  io.mime = function (kind) {
    return kind === 'txt' ? 'text/plain' : 'application/json';
  };
})();
