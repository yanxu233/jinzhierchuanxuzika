/* 柜子（#/cabinet，2026-11-19；2026-11-20 加柜型铺子与缩放）——
   用户选定 D：悬浮亚克力架。3 层若干位置，把「拆到过的」周边摆出来，
   我和 TA 都能摆；柜子本身有四种柜型（默认悬浮架免费，其余是大件
   家具价），我和 TA 都能买、都能换。

   柜型（XZ.CAB_TYPES，code-as-data）：每种柜型带自己的槽位图与出厂装修；
   买一口新柜子＝记进 owned 并当场换上。默认的悬浮架免费，其余要花
   settings.rpWallet 里的钱（我花 my、TA 花 ta，可透支为负——红包同口径）。

   数据口径（data.cabinet 整格在 XZ.load 白名单里，漏登记＝刷新即丢）：
   data.cabinet = { [cid]: {
     style:  'shelf'|'glass'|'wood'|'niche'|'lamp'|'double'   （在用哪口）
     owned:  { [typeId]: { by:'me'|'ta', at } }                （买过的柜型）
     zoom:   0.75~1.5                                          （缩放档位）
     buyAt:  ts                                                （TA 上次买柜）
     deco:   { wall, body, back, light, doors, backK, backIn },
     items:  [{ id, name, k, in, hid, tier, by, slot, rot, at, off }],
     notes:  [{ text, at, slot }],
     nextAt, seenAt
   } }
   · items 存**快照**：池子里下架、重开一盒都不毁柜子。k 是 img-… 裸钥匙，
     XZ.idbRefs 认得它，不会被「查看存储」当孤儿清掉。
   · off＝这件收在柜子背后（换到小柜时位子不够）：不占槽、不渲染，
     换回大柜时位子空着就自动归位。
   · 只摆**拆到过的**（g.mine / g.ta），不摆铺子库存。

   TA 来摆／买柜（XZ.cabTick，挂 app.js 的 30 秒钟，boxTick 同族）：
   2~6 小时一拍，65% 摆一件、40% 压纸条；隔 48 小时再有 6% 看一眼铺子，
   **攒够钱**才买一口没买过的并当场换上。纸条文字只走 XZ.pick('main')——
   TA 的话永远来自字卡库，不另写一套文案。都不落聊天行，只走横幅＋「新」标。 */

(function () {
  'use strict';
  var XZ = window.XZ;

  /* 槽位号的数据上限（data 里 slot 一律 0~15；具体柜子用到几号看柜型） */
  XZ.CAB_MAX = 16;
  /* 纸条留档上限（只存档，页面每层只露最新一张） */
  XZ.CAB_NOTE_MAX = 40;
  /* TA 来摆的节奏（小时） */
  XZ.CAB_GAP_MIN = 2;
  XZ.CAB_GAP_MAX = 6;
  /* 到点后：摆一件／压纸条／没东西可摆时只留纸条 */
  XZ.CAB_PLACE_PCT = 65;
  XZ.CAB_NOTE_PCT = 40;
  XZ.CAB_LONE_NOTE_PCT = 30;
  /* TA 自己买柜：两次至少隔 48 小时，到拍 6% 掷一次 */
  XZ.CAB_TA_BUY_PCT = 6;
  XZ.CAB_TA_BUY_COOLDOWN = 48 * 3600000;
  /* 缩放档位 */
  XZ.CAB_ZOOM_MIN = 0.75;
  XZ.CAB_ZOOM_MAX = 1.5;

  /* ---------- 槽位图（按柜型的 form 各一张） ----------
     l＝层（0 上／1 中／2 下），x＝横向百分比，r＝f 前排／b 后排。
     后排的 x 故意错开前排，物件才露得出来。 */
  /* 悬浮架（D，免费默认）：12 位＝上 2＋中 5＋下 5 */
  XZ.CAB_SLOTS = [
    { l: 0, x: 30, r: 'f' }, { l: 0, x: 70, r: 'f' },
    { l: 1, x: 15, r: 'f' }, { l: 1, x: 50, r: 'f' }, { l: 1, x: 85, r: 'f' },
    { l: 1, x: 32, r: 'b' }, { l: 1, x: 68, r: 'b' },
    { l: 2, x: 15, r: 'f' }, { l: 2, x: 50, r: 'f' }, { l: 2, x: 85, r: 'f' },
    { l: 2, x: 32, r: 'b' }, { l: 2, x: 68, r: 'b' }
  ];
  /* 柜体类（A/B/E/F）：15 位＝上 3＋中 6＋下 6，一口比悬浮架大一号 */
  var SLOTS_CASE = [
    { l: 0, x: 22, r: 'f' }, { l: 0, x: 50, r: 'f' }, { l: 0, x: 78, r: 'f' },
    { l: 1, x: 10, r: 'f' }, { l: 1, x: 37, r: 'f' }, { l: 1, x: 63, r: 'f' }, { l: 1, x: 90, r: 'f' },
    { l: 1, x: 24, r: 'b' }, { l: 1, x: 76, r: 'b' },
    { l: 2, x: 10, r: 'f' }, { l: 2, x: 37, r: 'f' }, { l: 2, x: 63, r: 'f' }, { l: 2, x: 90, r: 'f' },
    { l: 2, x: 24, r: 'b' }, { l: 2, x: 76, r: 'b' }
  ];
  /* 壁龛（C）：8 位＝三排纯前排，龛浅不放台阶 */
  var SLOTS_NICHE = [
    { l: 0, x: 30, r: 'f' }, { l: 0, x: 70, r: 'f' },
    { l: 1, x: 20, r: 'f' }, { l: 1, x: 50, r: 'f' }, { l: 1, x: 80, r: 'f' },
    { l: 2, x: 20, r: 'f' }, { l: 2, x: 50, r: 'f' }, { l: 2, x: 80, r: 'f' }
  ];
  var FORM_SLOTS = { shelf: XZ.CAB_SLOTS, case: SLOTS_CASE, niche: SLOTS_NICHE };
  XZ.CAB_LAYERS = 3;

  /* ---------- 柜型铺子 ----------
     price 单位分；默认悬浮架免费且开局已购。柜子是家具，不是周边——
     定价按「大件」走（相对 8~88 元的周边，柜子是几十倍的大额消费）。
     柜形全部收在站内那套中性纸/木语言里，不引入第二种材质系。
     deco 是换上这套柜子时顺手铺好的装修（之后仍可在「装修」里改）。 */
  XZ.CAB_TYPES = [
    { id: 'shelf',  form: 'shelf', page: 'cab-page-d',
      name: '悬浮亚克力架', max: 12, price: 0,
      deco: { wall: 'paper', body: 'white' },
      desc: '三块等宽浮架，最轻' },
    { id: 'glass',  form: 'case', page: 'cab-page-case',
      name: '白漆展柜', max: 15, price: 2880000,
      deco: { wall: 'paper', body: 'white', back: 'plain', light: 'cool' },
      desc: '白漆柜体＋纸背板，最干净' },
    { id: 'wood',   form: 'case', page: 'cab-page-case',
      name: '灰木展柜', max: 15, price: 4880000,
      deco: { wall: 'paper', body: 'wood', back: 'paper', light: 'cool' },
      desc: '灰木柜体，纸背板' },
    { id: 'niche',  form: 'niche', page: 'cab-page-niche',
      name: '墙内壁龛', max: 8, price: 1280000,
      deco: { wall: 'plaster', body: 'white', back: 'paper' },
      desc: '墙里凹进去的一格，最安静' }
  ];
  function cabTypeOfId(id) {
    for (var i = 0; i < XZ.CAB_TYPES.length; i++) {
      if (XZ.CAB_TYPES[i].id === id) return XZ.CAB_TYPES[i];
    }
    return null;
  }
  XZ.cabTypeOf = cabTypeOfId;

  /* 装修各组：全部中性灰阶，背板只有纸/格/自传——不引入第二种材质系 */
  XZ.CAB_DECOS = {
    wall: [['paper', '素纸'], ['plaster', '灰泥'], ['slat', '木格栅']],
    body: [['white', '白漆'], ['wood', '灰木'], ['dark', '深灰']],
    back: [['plain', '素白'], ['paper', '灰纸纹'], ['grid', '细格'], ['photo', '自传一张']],
    light: [['cool', '冷白'], ['moon', '月光'], ['off', '关']]
  };

  function pick(arr, ok) { return ok.indexOf(arr) >= 0 ? arr : ok[0]; }
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function num(x, d) { return (typeof x === 'number' && isFinite(x)) ? x : d; }
  function str(x, d) { return typeof x === 'string' ? x : (d || ''); }
  function gapMs() {
    return (XZ.CAB_GAP_MIN + Math.random() * (XZ.CAB_GAP_MAX - XZ.CAB_GAP_MIN)) * 3600000;
  }
  function rot() { return Math.round((Math.random() * 2.4 - 1.2) * 10) / 10; }
  function zoomClamp(z) {
    z = num(z, 1);
    if (z < XZ.CAB_ZOOM_MIN) z = XZ.CAB_ZOOM_MIN;
    if (z > XZ.CAB_ZOOM_MAX) z = XZ.CAB_ZOOM_MAX;
    return Math.round(z * 100) / 100;
  }

  /* 这一格用的是哪张槽位图 */
  function slotsOf(g) {
    var t = cabTypeOfId(g.style);
    return (t && FORM_SLOTS[t.form]) || XZ.CAB_SLOTS;
  }
  XZ.cabSlotsOf = function (cid) { return slotsOf(XZ.cabRoot(cid)); };
  XZ.cabStyleOf = function (cid) {
    return cabTypeOfId(XZ.cabRoot(cid).style) || XZ.CAB_TYPES[0];
  };

  function slotTaken(g, i) {
    for (var j = 0; j < g.items.length; j++) {
      if (!g.items[j].off && g.items[j].slot === i) return true;
    }
    return false;
  }

  /* ---------- 这一位的柜子：懒补厂＋读档清洗 ----------
     形状不干净一律就地收干净（别抛错把整页打不开）。换过小柜之后
     位子不够的那几件标 off 收在背后，不占槽也不渲染。 */
  XZ.cabRoot = function (cid) {
    var c = cid || XZ.contactId();
    var all = XZ.data.cabinet;
    if (!isObj(all)) all = XZ.data.cabinet = {};
    var g = all[c];
    if (!isObj(g)) g = all[c] = {};

    /* 柜型：不认得的回默认悬浮架 */
    if (!cabTypeOfId(g.style)) g.style = 'shelf';
    if (!isObj(g.owned)) g.owned = {};
    if (!g.owned.shelf) g.owned.shelf = { by: 'me', at: 0 };
    g.zoom = zoomClamp(g.zoom);
    g.buyAt = num(g.buyAt, 0);

    var d = isObj(g.deco) ? g.deco : {};
    g.deco = {
      wall: pick(d.wall, ['paper', 'plaster', 'slat']),
      body: pick(d.body, ['white', 'wood', 'dark']),
      back: pick(d.back, ['plain', 'paper', 'grid', 'photo']),
      light: pick(d.light, ['cool', 'moon', 'off']),
      doors: d.doors === 2 ? 2 : 0,
      backK: str(d.backK),
      backIn: str(d.backIn)
    };

    var map = slotsOf(g), mlen = map.length;
    var seen = {}, usedVis = {}, items = [];
    (Array.isArray(g.items) ? g.items : []).forEach(function (it) {
      if (!isObj(it) || !it.id || seen[it.id]) return;
      seen[it.id] = 1;
      var slot = (typeof it.slot === 'number' && it.slot >= 0 && it.slot < XZ.CAB_MAX)
        ? Math.floor(it.slot) : -1;
      var off = false;
      if (slot < 0) { slot = 0; off = true; }
      else if (slot >= mlen) off = true;
      else if (usedVis[slot]) {
        /* 原位被占：可见位里找空位，找不到就收在背后 */
        var f = -1;
        for (var s = 0; s < mlen; s++) if (!usedVis[s]) { f = s; break; }
        if (f >= 0) slot = f; else off = true;
      }
      if (!off) usedVis[slot] = 1;
      items.push({
        id: String(it.id),
        name: str(it.name, '周边'),
        k: str(it.k),
        in: str(it.in),
        hid: !!it.hid,
        tier: str(it.tier),
        by: it.by === 'ta' ? 'ta' : 'me',
        /* 2026-11-20 夜：自己买的那些没有图字节（出厂店池没图），
           靠 em（一枚字印）与 shop（来路）画出来——两条都只做回溯兼容，别当必填。
           2026-11-21 四渠道：src（store/online/custom）与 spec（定制要求）也进柜，
           详情层按来路写明白；老档没有这两格＝空串，零迁移。 */
        em: str(it.em),
        shop: !!it.shop,
        gid: str(it.gid),
        cat: str(it.cat),
        src: str(it.src),
        spec: str(it.spec),
        slot: slot,
        rot: num(it.rot, 0),
        at: num(it.at, Date.now()),
        off: !!off
      });
    });
    g.items = items;

    var notes = [];
    (Array.isArray(g.notes) ? g.notes : []).forEach(function (n) {
      if (!isObj(n) || typeof n.text !== 'string' || !n.text.trim()) return;
      var slot = (typeof n.slot === 'number' && n.slot >= 0 && n.slot < XZ.CAB_MAX)
        ? Math.floor(n.slot) : 5;
      notes.push({ text: n.text.slice(0, 120), at: num(n.at, Date.now()), slot: slot });
    });
    g.notes = notes.slice(0, XZ.CAB_NOTE_MAX);

    g.seenAt = num(g.seenAt, 0);
    /* 首拍只排期：第一次进来 20~60 分钟后才来，不会一开站柜子里多一件。
       老档排得太远（超过 8 小时）当场收进新口径。 */
    if (typeof g.nextAt !== 'number' || !isFinite(g.nextAt)) {
      g.nextAt = Date.now() + (20 + Math.random() * 40) * 60000;
    } else if (g.nextAt > Date.now() + 8 * 3600000) {
      g.nextAt = Date.now() + gapMs();
    }
    return g;
  };

  /* ---------- 我／TA 拆到过的东西（可摆的来源） ----------
     side 不给＝两边都要；by 记谁拆到的（页面标签与 TA 只摆自己那批用）。 */
  /* 小票账上的谷子（2026-11-20 夜，2026-11-21 扩成四渠道）：每一件都是「可以摆出来的」
     来源，跟拆到的并在一处——柜子不区分来路，只分谁摆的（by 记在我/TA 名下）。
     目录条目走 XZ.goodsOf（店池＋网店都认）；定制条目没有 gid，名字与字印在条目上
     （n/em），src 记来路（store/online/custom，详情层写明白）。id 用 'sh_…'/'ol_…'/'cu_…'
     打头，与池子里的 id 不撞。这些谷子没有图字节，画的时候靠 em（字印）＋
     .cab-goods 那块纸牌（view-cabinet 的 imgHTML）。 */
  XZ.cabShopOwned = function (cid) {
    var c = cid || XZ.contactId();
    if (!XZ.buyBook) return [];
    return XZ.buyBook(c).map(function (e) {
      var gd = e.gid ? XZ.goodsOf(e.gid) : null;
      return {
        id: e.id, name: e.n || (gd ? gd.n : '周边'), k: '', in: '', hid: false, tier: '',
        by: e.by === 'me' ? 'me' : 'ta', shop: true,
        em: e.em || (gd ? gd.em : '物'), at: e.at,
        gid: e.gid || '', cat: e.cat || '',
        src: e.src || 'store', spec: e.spec || ''
      };
    });
  };
  XZ.cabOwned = function (cid, side) {
    var c = cid || XZ.contactId();
    /* 账在 boxRoot 那一本（mine／ta），不在柜子这一格上——别拿 cabRoot 去翻 */
    var b = XZ.boxRoot(c);
    var out = [];
    var sides = side ? [side] : ['me', 'ta'];
    sides.forEach(function (s) {
      if (s !== 'me' && s !== 'ta') return;
      var rec = s === 'me' ? b.mine : b.ta;
      if (!isObj(rec)) return;
      Object.keys(rec).forEach(function (id) {
        if (!(rec[id] > 0)) return;
        var it = XZ.boxOf(id);
        if (!it) return;
        out.push({
          id: id, name: it.name, k: it.k, in: it.in, hid: it.hid,
          tier: it.tier, own: it.own, by: s
        });
      });
    });
    /* 小票账上买到的那些也在这一列（2026-11-20 夜店池起家，2026-11-21 扩成
       四渠道双向）：各归各的那一侧——TA 买的（店里/网上/定制）在 TA 侧，
       我买的在我侧；side 给了就只出那一侧。 */
    if (sides.indexOf('ta') >= 0 || sides.indexOf('me') >= 0) {
      out = out.concat(XZ.cabShopOwned(c).filter(function (it) {
        return sides.indexOf(it.by) >= 0;
      }));
    }
    return out;
  };
  XZ.cabOf = function (cid, id) {
    if (!id) return null;
    var g = XZ.cabRoot(cid);
    for (var i = 0; i < g.items.length; i++) if (g.items[i].id === id) return g.items[i];
    return null;
  };
  XZ.cabFree = function (cid) {
    var g = XZ.cabRoot(cid), map = slotsOf(g), out = [];
    for (var i = 0; i < map.length; i++) if (!slotTaken(g, i)) out.push(i);
    return out;
  };

  /* 选一个落点：优先眼平层（中层）、优先前排、旁边已有东西就避开一点
     （留白比摆满好看）。TA 与我共用这一处，页面不许另写一套选位。 */
  function bestSlot(g) {
    var map = slotsOf(g);
    var counts = [0, 0, 0];
    g.items.forEach(function (it) {
      if (it.off) return;
      var s = map[it.slot];
      if (s) counts[s.l]++;
    });
    var best = -1, bestScore = Infinity;
    for (var i = 0; i < map.length; i++) {
      if (slotTaken(g, i)) continue;
      var s = map[i], adj = 0;
      g.items.forEach(function (it) {
        if (it.off) return;
        var o = map[it.slot];
        if (o && o.l === s.l && Math.abs(o.x - s.x) < 26) adj++;
      });
      var score = counts[s.l] * 2.2 + Math.abs(s.l - 1) * 0.7 +
        (s.r === 'b' ? 1.2 : 0) + adj * 1.1 + Math.random() * 0.3;
      if (score < bestScore) { bestScore = score; best = i; }
    }
    return best;
  }

  /* 摆一件：只认拆到过的（箱子里没有的 id 一律不摆）。
     slot 不给／被占了＝按 bestSlot 落；返回落好的那一条，摆不下返回 null。 */
  XZ.cabPlace = function (cid, id, slot) {
    var c = cid || XZ.contactId();
    var g = XZ.cabRoot(c);
    if (!id || g.items.length >= XZ.CAB_MAX) return null;
    if (XZ.cabOf(c, id)) return null;
    var src = null;
    XZ.cabOwned(c).forEach(function (it) { if (it.id === id) src = it; });
    if (!src) return null;
    var map = slotsOf(g);
    slot = (typeof slot === 'number' && slot >= 0 && slot < map.length) ? Math.floor(slot) : -1;
    if (slot < 0 || slotTaken(g, slot)) slot = bestSlot(g);
    if (slot < 0) return null;
    var it = {
      id: src.id, name: src.name, k: src.k, in: src.in, hid: src.hid,
      tier: src.tier, by: src.by, slot: slot, rot: rot(), at: Date.now(), off: false,
      em: src.em || '', shop: !!src.shop,
      gid: src.gid || '', cat: src.cat || '',
      src: src.src || '', spec: src.spec || ''
    };
    g.items.push(it);
    XZ.touch();
    return it;
  };

  XZ.cabMove = function (cid, id, slot) {
    var c = cid || XZ.contactId();
    var g = XZ.cabRoot(c);
    var map = slotsOf(g);
    slot = (typeof slot === 'number' && slot >= 0 && slot < map.length) ? Math.floor(slot) : -1;
    if (slot < 0 || slotTaken(g, slot)) return false;
    var it = XZ.cabOf(c, id);
    if (!it) return false;
    it.slot = slot;
    it.rot = rot();
    XZ.touch();
    return true;
  };

  /* 收起来：只摘柜子里的这一条，账本与池子都不动（随时还能再摆） */
  XZ.cabTake = function (cid, id) {
    var c = cid || XZ.contactId();
    var g = XZ.cabRoot(c);
    for (var i = 0; i < g.items.length; i++) {
      if (g.items[i].id === id) {
        g.items.splice(i, 1);
        XZ.touch();
        return true;
      }
    }
    return false;
  };

  /* ---------- 纸条 ---------- */
  XZ.cabNoteAdd = function (cid, text, slot) {
    var c = cid || XZ.contactId();
    text = String(text || '').trim();
    if (!text) return null;
    var g = XZ.cabRoot(c);
    var map = slotsOf(g);
    slot = (typeof slot === 'number' && slot >= 0 && slot < map.length) ? Math.floor(slot) : -1;
    if (slot < 0) slot = Math.min(5, map.length - 1);
    var n = { text: text.slice(0, 120), at: Date.now(), slot: slot };
    g.notes.unshift(n);
    if (g.notes.length > XZ.CAB_NOTE_MAX) g.notes.length = XZ.CAB_NOTE_MAX;
    XZ.touch();
    return n;
  };
  XZ.cabNotes = function (cid) { return XZ.cabRoot(cid).notes; };
  /* 这一层最新的一张纸条（页面每层只露一张） */
  XZ.cabNoteLatest = function (cid, layer) {
    var g = XZ.cabRoot(cid), map = slotsOf(g), best = null;
    g.notes.forEach(function (n) {
      var s = map[n.slot];
      if (!s || s.l !== layer) return;
      if (!best || n.at > best.at) best = n;
    });
    return best;
  };
  function slotInLayer(g, layer, avoid) {
    var map = slotsOf(g), cands = [];
    for (var i = 0; i < map.length; i++) {
      if (map[i].l === layer) cands.push(i);
    }
    var free = cands.filter(function (i) { return !slotTaken(g, i) && i !== avoid; });
    var pool = free.length ? free : cands;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /* ---------- 装修 ---------- */
  XZ.cabDeco = function (cid) { return XZ.cabRoot(cid).deco; };
  XZ.cabSetDeco = function (cid, key, val) {
    var ok = { wall: ['paper', 'plaster', 'slat'], body: ['white', 'wood', 'dark'],
      back: ['plain', 'paper', 'grid', 'photo'],
      light: ['cool', 'moon', 'off'] };
    if (!ok[key] || ok[key].indexOf(val) < 0) return false;
    var c = cid || XZ.contactId();
    var g = XZ.cabRoot(c);
    g.deco[key] = val;
    XZ.touch();
    return true;
  };
  /* 自传背板：o 是 XZ.media.pickImage 给的回执 {key, inline} */
  XZ.cabPhotoSet = function (cid, o) {
    if (!o || !(o.key || o.inline)) return false;
    var c = cid || XZ.contactId();
    var g = XZ.cabRoot(c);
    g.deco.backK = str(o.key);
    g.deco.backIn = str(o.inline);
    g.deco.back = 'photo';
    XZ.touch();
    return true;
  };
  XZ.cabPhotoClear = function (cid) {
    var g = XZ.cabRoot(cid);
    g.deco.back = 'plain';
    XZ.touch();
  };

  /* ---------- 柜型：换一口 / 买一口 / 缩放 ---------- */
  /* 换柜：记下柜型、铺好这套柜子的出厂装修；位子不够的旧摆设先收在
     背后（off），换回大柜时位子空着就自动归位。 */
  XZ.cabSwitch = function (cid, typeId) {
    var t = cabTypeOfId(typeId);
    if (!t) return false;
    var c = cid || XZ.contactId();
    var g = XZ.cabRoot(c);
    g.style = t.id;
    var p = t.deco || {};
    ['wall', 'body', 'back', 'light'].forEach(function (k) { if (p[k]) g.deco[k] = p[k]; });
    g.deco.doors = p.doors === 2 ? 2 : 0;
    var map = slotsOf(g), mlen = map.length, taken = {};
    g.items.forEach(function (it) {
      it.off = it.slot >= mlen;
      if (!it.off) taken[it.slot] = 1;
    });
    g.items.forEach(function (it) {
      if (it.off && it.slot < mlen && !taken[it.slot]) { it.off = false; taken[it.slot] = 1; }
    });
    XZ.touch();
    return true;
  };
  /* 买柜：柜子是大件——TA 只花自己攒下的钱，不够就不买（攒着）；
     我这边确认框点了才扣，可透支为负（红包同口径）。 */
  XZ.cabBuy = function (cid, typeId, by) {
    var t = cabTypeOfId(typeId);
    if (!t) return null;
    var c = cid || XZ.contactId();
    var g = XZ.cabRoot(c);
    if (g.owned[t.id]) return null;
    var w = XZ.rpWallet(c);
    if (by === 'ta') {
      if (w.ta < t.price) return null;
      w.ta -= t.price;
    } else {
      w.my -= t.price;
    }
    g.owned[t.id] = { by: by === 'ta' ? 'ta' : 'me', at: Date.now() };
    g.buyAt = Date.now();
    XZ.touch();
    XZ.cabSwitch(c, t.id);
    return t;
  };
  /* 缩放：只落盘不派事件（页面自己把 transform 抹上去） */
  XZ.cabZoomOf = function (cid) { return num(XZ.cabRoot(cid).zoom, 1); };
  XZ.cabZoom = function (cid, z) {
    var g = XZ.cabRoot(cid);
    g.zoom = zoomClamp(z);
    XZ.save();
    return g.zoom;
  };

  /* 新东西（看过的界线之外）：入口那枚「柜子 · N」与霜边都用它 */
  XZ.cabNewCount = function (cid) {
    var g = XZ.cabRoot(cid), s = g.seenAt || 0, n = 0;
    g.items.forEach(function (it) { if (it.at > s) n++; });
    g.notes.forEach(function (x) { if (x.at > s) n++; });
    return n;
  };
  /* 看过：只落盘、不派 xz:data（页面自己会摘霜边，别整页重画） */
  XZ.cabSeen = function (cid) {
    var g = XZ.cabRoot(cid);
    g.seenAt = Date.now();
    XZ.save();
  };

  /* ---------- TA 来摆／买柜（30 秒钟到点兑现，boxTick 同族） ----------
     过点只摆一件再重排；隔 48 小时再有 6% 自己买一口没买过的柜子并换上。
     都不落聊天行：柜子是「去一趟才看见」的地方，system 太吵；
     不在柜子页时走横幅（uid 走 cabinet: 前缀，不占聊天会话的「走进即收」）。 */
  XZ.cabTick = function () {
    if (!XZ.permOn('cabinet')) return;
    var cs = (XZ.data.contacts && XZ.data.contacts.length)
      ? XZ.data.contacts : [{ id: 'c0' }];
    cs.forEach(function (c) {
      if (!c || !c.id) return;
      var cid = c.id;
      var g = XZ.cabRoot(cid);
      if (Date.now() < g.nextAt) return;
      g.nextAt = Date.now() + gapMs();

      /* 先看要不要买柜：只买**攒够钱**的那几口，买了当场换上，
         后面的摆件落进新柜子 */
      var bought = null;
      if (Date.now() - num(g.buyAt, 0) > XZ.CAB_TA_BUY_COOLDOWN &&
          Math.random() * 100 < XZ.CAB_TA_BUY_PCT) {
        var tw = XZ.rpWallet(cid);
        var cands = XZ.CAB_TYPES.filter(function (t) {
          return !g.owned[t.id] && tw.ta >= t.price;
        });
        if (cands.length) {
          bought = cands[Math.floor(Math.random() * cands.length)];
          XZ.cabBuy(cid, bought.id, 'ta');
        }
      }

      var placed = null, noted = false;
      var unplaced = XZ.cabOwned(cid, 'ta').filter(function (it) {
        return !XZ.cabOf(cid, it.id);
      });
      if (unplaced.length && Math.random() * 100 < XZ.CAB_PLACE_PCT) {
        var pickIt = unplaced[Math.floor(Math.random() * unplaced.length)];
        var slot = bestSlot(g);
        if (slot >= 0) {
          placed = {
            id: pickIt.id, name: pickIt.name, k: pickIt.k, in: pickIt.in,
            hid: pickIt.hid, tier: pickIt.tier, by: 'ta', slot: slot,
            rot: rot(), at: Date.now(), off: false
          };
          g.items.push(placed);
        }
      }
      var pct = placed ? XZ.CAB_NOTE_PCT : XZ.CAB_LONE_NOTE_PCT;
      if (Math.random() * 100 < pct) {
        var say = XZ.pick('main');
        if (say) {
          var map = slotsOf(g);
          var layer = placed ? (map[placed.slot] ? map[placed.slot].l : 1)
            : Math.floor(Math.random() * XZ.CAB_LAYERS);
          var ns = placed ? placed.slot : slotInLayer(g, layer);
          g.notes.unshift({ text: String(say).slice(0, 120), at: Date.now(), slot: ns });
          if (g.notes.length > XZ.CAB_NOTE_MAX) g.notes.length = XZ.CAB_NOTE_MAX;
          noted = true;
        }
      }
      if (!placed && !noted && !bought) return;

      XZ.touch();
      var body;
      if (bought && placed) {
        body = 'TA 买了一口「' + bought.name + '」，把「' + placed.name + '」摆了进去' +
          (noted ? '，压了一张纸条' : '');
      } else if (bought) {
        body = 'TA 买了一口「' + bought.name + '」';
      } else if (placed) {
        body = 'TA 往柜子里摆了一枚「' + placed.name + '」' + (noted ? '，压了一张纸条' : '');
      } else {
        body = 'TA 在柜子里留了一张纸条';
      }
      body = XZ.ta(body, cid);
      if (XZ.view !== 'cabinet' && XZ.notify && XZ.notify.send) {
        XZ.notify.send({
          title: XZ.contactName(cid),
          body: body,
          src: 'chat',
          uid: 'cabinet:' + cid,
          /* cid 故意留空：人在聊天页时也别把这条吞掉（它不属于那本聊天） */
          cid: '',
          action: function () { XZ.go('cabinet'); }
        });
      }
    });
  };

  /* 这一口的总览（页头/入口用）：n 只数**在架上**的 */
  XZ.cabStats = function (cid) {
    var g = XZ.cabRoot(cid), n = 0;
    g.items.forEach(function (it) { if (!it.off) n++; });
    return { n: n, max: slotsOf(g).length, notes: g.notes.length };
  };
})();
