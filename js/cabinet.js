/* 柜子（#/cabinet，2026-11-19；2026-11-20 加柜型铺子与缩放）——
   3 层若干位置，把「拆到过或买过的」周边摆出来，我和 TA 都能摆。
   柜型只留悬浮亚克力架与白漆展柜；旧档已购记录保留，不再出售灰木柜与壁龛。

   柜型（XZ.CAB_TYPES，code-as-data）：每种柜型带自己的槽位图与出厂装修；
   买一口新柜子＝记进 owned 并当场换上。默认的悬浮架免费，其余要花
   settings.rpWallet 里的钱（我花 my、TA 花 ta，可透支为负——红包同口径）。

   ⚠ 2026-11-28：展柜只放周边，不摆字卡。原来的「纸条」把字卡库的句子
   （XZ.pick('main')）写在层板前沿，看着就是一排字卡——整段已退场，
   别再加回（包括 data.cabinet.notes 那一栏：老档留着不读、不再新写）。

   数据口径（data.cabinet 整格在 XZ.load 白名单里，漏登记＝刷新即丢）：
   data.cabinet = { [cid]: {
     style:  'shelf'|'glass'                                 （在用哪口）
     owned:  { [typeId]: { by:'me'|'ta', at } }                （买过的柜型）
     zoom:   0.75~1.5                                          （缩放档位）
     buyAt:  ts                                                （TA 上次买柜）
     deco:   { wall, body, back, light, doors, backK, backIn },
     items:  [{ id, name, k, in, hid, tier, by, slot, rot, at, off }],
     layouts: { shelf|glass: [{id,slot,rot,off}] }             （两种柜型各记一份当前布局）
     presets: { shelf|glass: [{id,name,at,items:[{id,slot,rot,off}]}] } （多套命名布局）
     tidyBackup: { style, items:[{id,slot,rot}] }              （整理前的一次布局）
     nextAt, seenAt
   } }
   · items 存**快照**：池子里下架、重开一盒都不毁柜子。k 是 img-… 裸钥匙，
     XZ.idbRefs 认得它，不会被「查看存储」当孤儿清掉。
   · off＝这件收在柜子背后（换到小柜时位子不够）：不占槽、不渲染，
     换回大柜时位子空着就自动归位。
   · 只摆**拆到过的**（g.mine / g.ta），不摆铺子库存。

   TA 来摆／买柜（XZ.cabTick，挂 app.js 的 30 秒钟，boxTick 同族）：
   2~6 小时一拍，摆一件；隔 48 小时再有 6% 看一眼铺子，
   **攒够钱**才买一口没买过的并当场换上。都不落聊天行，只走横幅＋「新」标。 */

(function () {
  'use strict';
  var XZ = window.XZ;

  /* 槽位号的数据上限（data 里 slot 一律 0~15；具体柜子用到几号看柜型） */
  XZ.CAB_MAX = 16;
  XZ.CAB_PRESET_MAX = 12;
  /* TA 来摆的节奏（小时） */
  XZ.CAB_GAP_MIN = 2;
  XZ.CAB_GAP_MAX = 6;
  /* 到点后：摆一件（2026-11-28 起不再压纸条） */
  XZ.CAB_PLACE_PCT = 65;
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
  /* 白漆柜：15 位＝上 3＋中 6＋下 6，一口比悬浮架大一号 */
  var SLOTS_CASE = [
    { l: 0, x: 22, r: 'f' }, { l: 0, x: 50, r: 'f' }, { l: 0, x: 78, r: 'f' },
    { l: 1, x: 10, r: 'f' }, { l: 1, x: 37, r: 'f' }, { l: 1, x: 63, r: 'f' }, { l: 1, x: 90, r: 'f' },
    { l: 1, x: 24, r: 'b' }, { l: 1, x: 76, r: 'b' },
    { l: 2, x: 10, r: 'f' }, { l: 2, x: 37, r: 'f' }, { l: 2, x: 63, r: 'f' }, { l: 2, x: 90, r: 'f' },
    { l: 2, x: 24, r: 'b' }, { l: 2, x: 76, r: 'b' }
  ];
  var FORM_SLOTS = { shelf: XZ.CAB_SLOTS, case: SLOTS_CASE };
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
      desc: '白漆柜体＋纸背板，最干净' }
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

  function snapshotItems(g) {
    return g.items.map(function (it) {
      return { id: it.id, slot: it.slot, rot: it.rot, off: !!it.off };
    });
  }

  function saveLayout(g, style) { g.layouts[style] = snapshotItems(g); }

  function applySnapshot(g, saved) {
    var map = slotsOf(g), mlen = map.length;
    if (!Array.isArray(saved)) {
      var taken = {};
      g.items.forEach(function (it) {
        it.off = it.slot >= mlen;
        if (!it.off) taken[it.slot] = 1;
      });
      g.items.forEach(function (it) {
        if (it.off && it.slot < mlen && !taken[it.slot]) { it.off = false; taken[it.slot] = 1; }
      });
      return;
    }
    var byId = {}, used = {}, assign = {};
    saved.forEach(function (s) {
      if (s && s.id && !byId[s.id]) byId[s.id] = s;
    });
    g.items.forEach(function (it) {
      var s = byId[it.id];
      if (!s || typeof s.slot !== 'number') return;
      var slot = Math.floor(s.slot);
      if (s.off || slot < 0 || slot >= mlen) {
        assign[it.id] = { slot: it.slot, rot: num(s.rot, it.rot), off: true };
      } else if (!used[slot]) {
        used[slot] = 1;
        assign[it.id] = { slot: slot, rot: num(s.rot, it.rot), off: false };
      }
    });
    g.items.forEach(function (it) {
      if (assign[it.id]) return;
      var slot = -1;
      if (it.slot >= 0 && it.slot < mlen && !used[it.slot]) slot = it.slot;
      if (slot < 0) {
        for (var i = 0; i < mlen; i++) if (!used[i]) { slot = i; break; }
      }
      assign[it.id] = slot >= 0
        ? { slot: slot, rot: it.rot, off: false }
        : { slot: it.slot, rot: it.rot, off: true };
      if (slot >= 0) used[slot] = 1;
    });
    g.items.forEach(function (it) {
      var a = assign[it.id];
      if (!a) return;
      it.slot = a.slot;
      it.rot = a.rot;
      it.off = a.off;
    });
  }

  function applyLayout(g, style) { applySnapshot(g, g.layouts[style]); }

  function cleanSnapshot(arr) {
    if (!Array.isArray(arr)) return [];
    var ids = {}, used = {}, out = [];
    arr.forEach(function (s) {
      if (!isObj(s) || !s.id || ids[s.id]) return;
      var slot = typeof s.slot === 'number' && isFinite(s.slot) ? Math.floor(s.slot) : -1;
      var off = !!s.off || slot < 0 || slot >= XZ.CAB_MAX;
      if (!off && used[slot]) return;
      ids[s.id] = 1;
      if (!off) used[slot] = 1;
      out.push({ id: String(s.id), slot: slot, rot: num(s.rot, 0), off: off });
    });
    return out;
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

    /* 柜型只留悬浮架与白漆柜；旧档的灰木/壁龛记录不删，当前柜型回落白漆柜。 */
    var retiredStyle = g.style === 'wood' || g.style === 'niche';
    if (!cabTypeOfId(g.style)) g.style = g.style ? 'glass' : 'shelf';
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
    if (g.style === 'glass') g.deco.body = 'white';
    if (retiredStyle) {
      g.deco.back = 'plain';
      g.deco.light = 'cool';
    }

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
    /* 2026-11-26：上面那条漏拷 bug 已经落进存档的快照不会自愈——按 id
       回小票/箱子账把 shop/em/gid/cat/src/spec 补回来，让无图字节的店货
       画默认线稿，而不是空 img 破图。补不到的老条目留空，由页面兜底。 */
    var broken = items.filter(function (it) {
      return !it.k && !it.in && !it.shop && it.id;
    });
    if (broken.length) {
      var refs = {};
      try {
        XZ.cabShopOwned(c).concat(XZ.cabOwned(c)).forEach(function (r) {
          if (r && r.id && !refs[r.id]) refs[r.id] = r;
        });
      } catch (e) {}
      broken.forEach(function (it) {
        var r = refs[it.id];
        if (!r) return;
        it.shop = !!r.shop;
        it.em = str(r.em);
        it.gid = str(r.gid);
        it.cat = str(r.cat);
        it.src = str(r.src);
        it.spec = str(r.spec);
      });
    }
    g.items = items;
    var rawLayouts = isObj(g.layouts) ? g.layouts : {};
    var rawPresets = isObj(g.presets) ? g.presets : {};
    g.layouts = {};
    g.presets = {};
    ['shelf', 'glass'].forEach(function (style) {
      g.layouts[style] = cleanSnapshot(rawLayouts[style]);
      var seen = {};
      g.presets[style] = (Array.isArray(rawPresets[style]) ? rawPresets[style] : []).filter(function (p) {
        if (!isObj(p) || !p.id || !p.name || !Array.isArray(p.items) || seen[p.id]) return false;
        seen[p.id] = 1;
        return true;
      }).slice(0, XZ.CAB_PRESET_MAX).map(function (p) {
        return {
          id: String(p.id), name: str(p.name).slice(0, 12), at: num(p.at, Date.now()),
          items: cleanSnapshot(p.items)
        };
      });
    });
    /* 2026-11-28：纸条整段退场，老档里残留的 g.notes 不再清洗、不再读、不再写。
       留着那一栏只是为了不动存档结构；展柜只认 items（周边）。 */

    g.seenAt = num(g.seenAt, 0);
    if (!isObj(g.tidyBackup) || g.tidyBackup.style !== g.style || !Array.isArray(g.tidyBackup.items))
      delete g.tidyBackup;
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
    var entries = XZ.buyBook(c).slice(), seen = {};
    entries.forEach(function (e) { if (e && e.id) seen[e.id] = true; });
    /* 买得多了，老小票会被 buyBook 截掉（SHOP_KEEP）。溢出的那份留在
       g.boughtKeep 里，只补充展柜「可摆的来源」——柜里那件本身早有快照。 */
    var g = XZ.boxRoot(c), kept = (g && Array.isArray(g.boughtKeep)) ? g.boughtKeep : [];
    kept.forEach(function (e) {
      if (!e || !e.id || seen[e.id]) return;
      if (e.gid && !XZ.goodsOf(e.gid)) return;
      if (!e.gid && !(e.n && e.em)) return;
      seen[e.id] = true;
      entries.push(e);
    });
    return entries.map(function (e) {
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

  XZ.cabSwap = function (cid, idA, idB) {
    var c = cid || XZ.contactId();
    if (!idA || !idB || idA === idB) return false;
    var g = XZ.cabRoot(c), a = null, b = null;
    g.items.forEach(function (it) {
      if (it.id === idA) a = it;
      if (it.id === idB) b = it;
    });
    if (!a || !b || a.off || b.off) return false;
    var slot = a.slot;
    a.slot = b.slot;
    b.slot = slot;
    XZ.touch();
    return true;
  };

  function tidyOrder(g) {
    if (g.style === 'glass')
      return [1, 4, 10, 7, 0, 9, 3, 11, 2, 12, 5, 13, 6, 8, 14];
    return [0, 3, 8, 1, 7, 2, 4, 9, 5, 10, 6, 11];
  }

  XZ.cabTidy = function (cid) {
    var c = cid || XZ.contactId();
    var g = XZ.cabRoot(c);
    var vis = g.items.filter(function (it) { return !it.off; })
      .sort(function (a, b) { return a.slot - b.slot || a.at - b.at; });
    if (vis.length < 2) return false;
    g.tidyBackup = {
      style: g.style,
      items: vis.map(function (it) { return { id: it.id, slot: it.slot, rot: it.rot }; })
    };
    var order = tidyOrder(g);
    vis.forEach(function (it, i) { it.slot = order[i]; it.rot = 0; });
    XZ.touch();
    return true;
  };

  XZ.cabRestoreLayout = function (cid) {
    var c = cid || XZ.contactId();
    var g = XZ.cabRoot(c), backup = g.tidyBackup;
    if (!backup || backup.style !== g.style) return false;
    var map = slotsOf(g), used = {}, assign = {};
    backup.items.forEach(function (saved) {
      if (!saved || assign[saved.id] || typeof saved.slot !== 'number') return;
      var slot = Math.floor(saved.slot);
      if (slot < 0 || slot >= map.length || used[slot]) return;
      assign[saved.id] = { slot: slot, rot: num(saved.rot, 0) };
      used[slot] = 1;
    });
    g.items.filter(function (it) { return !it.off; }).forEach(function (it) {
      if (assign[it.id]) return;
      var slot = -1;
      if (it.slot >= 0 && it.slot < map.length && !used[it.slot]) slot = it.slot;
      if (slot < 0) {
        for (var i = 0; i < map.length; i++) if (!used[i]) { slot = i; break; }
      }
      if (slot >= 0) { assign[it.id] = { slot: slot, rot: it.rot }; used[slot] = 1; }
    });
    g.items.forEach(function (it) {
      if (!it.off && assign[it.id]) {
        it.slot = assign[it.id].slot;
        it.rot = assign[it.id].rot;
      }
    });
    delete g.tidyBackup;
    XZ.touch();
    return true;
  };

  XZ.cabSavePreset = function (cid, name) {
    var c = cid || XZ.contactId();
    name = String(name || '').trim().slice(0, 12);
    if (!name) return null;
    var g = XZ.cabRoot(c);
    if (g.presets[g.style].length >= XZ.CAB_PRESET_MAX) return null;
    var preset = {
      id: 'cp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: name, at: Date.now(), items: snapshotItems(g)
    };
    g.presets[g.style].unshift(preset);
    XZ.touch();
    return preset;
  };

  XZ.cabApplyPreset = function (cid, pid) {
    var c = cid || XZ.contactId();
    var g = XZ.cabRoot(c);
    var preset = g.presets[g.style].filter(function (p) { return p.id === pid; })[0];
    if (!preset) return false;
    applySnapshot(g, preset.items);
    delete g.tidyBackup;
    XZ.touch();
    return true;
  };

  XZ.cabDelPreset = function (cid, pid) {
    var c = cid || XZ.contactId();
    var g = XZ.cabRoot(c), list = g.presets[g.style];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id !== pid) continue;
      list.splice(i, 1);
      XZ.touch();
      return true;
    }
    return false;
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

  /* 2026-11-28：纸条（cabNoteAdd / cabNotes / cabNoteLatest / slotInLayer）
     整段退场——展柜只放周边，字卡库的句子不再写进层板。 */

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
  /* 换柜：先存当前柜型布局，再恢复目标柜型自己的布局；首次切换才按槽位号迁移。 */
  XZ.cabSwitch = function (cid, typeId) {
    var t = cabTypeOfId(typeId);
    if (!t) return false;
    var c = cid || XZ.contactId();
    var g = XZ.cabRoot(c);
    if (g.style === t.id) return true;
    saveLayout(g, g.style);
    g.style = t.id;
    delete g.tidyBackup;
    var p = t.deco || {};
    ['wall', 'body', 'back', 'light'].forEach(function (k) { if (p[k]) g.deco[k] = p[k]; });
    g.deco.doors = p.doors === 2 ? 2 : 0;
    applyLayout(g, t.id);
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
     ⚠ 2026-11-28：只摆周边，不再压纸条（字卡库的句子不上层板）。
     都不落聊天行：柜子是「去一趟才看见」的地方，system 太吵；
     不在柜子页时走横幅（uid 走 cabinet: 前缀，不占聊天会话的「走进即收」）。 */
  XZ.cabTick = function () {
    var cs = (XZ.data.contacts && XZ.data.contacts.length)
      ? XZ.data.contacts : [{ id: 'c0' }];
    cs.forEach(function (c) {
      if (!c || !c.id) return;
      if (!XZ.permOn('cabinet', c.id)) return;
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

      var placed = null;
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
            rot: rot(), at: Date.now(), off: false,
            /* 2026-11-26：小票账上买来的周边没有图字节，靠这几格画默认线稿。
               以前这里只抄前九格，把 em/shop/gid/cat/src/spec 全丢了，
               TA 自动摆出来就成了空 img（浏览器破图标＋名字）。跟
               cabPlace 用同一份字段，别再只抄一半。 */
            em: pickIt.em || '', shop: !!pickIt.shop,
            gid: pickIt.gid || '', cat: pickIt.cat || '',
            src: pickIt.src || '', spec: pickIt.spec || ''
          };
          g.items.push(placed);
        }
      }
      if (!placed && !bought) return;

      XZ.touch();
      var body;
      if (bought && placed) {
        body = 'TA 买了一口「' + bought.name + '」，把「' + placed.name + '」摆了进去';
      } else if (bought) {
        body = 'TA 买了一口「' + bought.name + '」';
      } else {
        body = 'TA 往柜子里摆了一枚「' + placed.name + '」';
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

  /* 展柜竖海报：1080×1440，全部素材来自本机，不请求网络。 */
  function shotLoad(src) {
    return new Promise(function (resolve) {
      if (!src) { resolve(null); return; }
      var im = new Image();
      im.onload = function () { resolve(im); };
      im.onerror = function () { resolve(null); };
      im.src = src;
    });
  }
  function shotSvgURL(svg) {
    if (svg.indexOf('xmlns=') < 0) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  function shotItemArt(it) {
    if (it.in) return shotLoad(it.in).then(function (im) { return { img: im, text: it.em || it.name || '物' }; });
    if (it.k) return Promise.resolve(XZ.media.url(it.k)).catch(function () { return ''; }).then(function (u) {
      return shotLoad(u).then(function (im) { return { img: im, text: it.em || it.name || '物' }; });
    });
    if (XZ.goodsArtHTML) {
      var wrap = document.createElement('div');
      wrap.innerHTML = XZ.goodsArtHTML(it, 'cab-goods', it.em || '物');
      var svg = wrap.querySelector('svg');
      if (svg) return shotLoad(shotSvgURL(svg.outerHTML)).then(function (im) {
        return { img: im, text: it.em || it.name || '物' };
      });
    }
    return Promise.resolve({ img: null, text: it.em || it.name || '物' });
  }
  function shotRound(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  function shotContain(ctx, im, x, y, w, h) {
    var s = Math.min(w / im.naturalWidth, h / im.naturalHeight);
    var dw = im.naturalWidth * s, dh = im.naturalHeight * s;
    ctx.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
  function shotCover(ctx, im, x, y, w, h) {
    var s = Math.max(w / im.naturalWidth, h / im.naturalHeight);
    var dw = im.naturalWidth * s, dh = im.naturalHeight * s;
    ctx.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
  function shotText(ctx, text, x, y, size, color, align, weight) {
    ctx.font = (weight || 400) + ' ' + size + 'px "Noto Sans SC","Microsoft YaHei",sans-serif';
    ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, x, y);
  }
  XZ.cabShot = function (cid) {
    var c = cid || XZ.contactId(), g = XZ.cabRoot(c), t = XZ.cabStyleOf(c);
    var vis = g.items.filter(function (it) { return !it.off; });
    var back = null;
    if (g.deco.back === 'photo' && (g.deco.backIn || g.deco.backK)) {
      back = g.deco.backIn ? shotLoad(g.deco.backIn) : Promise.resolve(XZ.media.url(g.deco.backK)).catch(function () { return ''; }).then(shotLoad);
    } else back = Promise.resolve(null);
    return Promise.all([back, Promise.all(vis.map(shotItemArt))]).then(function (res) {
      var backImg = res[0], arts = res[1];
      var W = 1080, H = 1440, cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      var ctx = cv.getContext('2d');
      var night = document.documentElement.getAttribute('data-theme') === 'night';
      var bg = night ? '#262626' : '#f8f9f8', bg2 = night ? '#202020' : '#eef0ef';
      var ink = night ? '#f1f1f1' : '#242424', sub = night ? '#bdbdbd' : '#666666';
      var line = night ? 'rgba(255,255,255,.14)' : 'rgba(32,32,32,.14)';
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      var wall = ctx.createLinearGradient(0, 0, 0, H); wall.addColorStop(0, bg); wall.addColorStop(1, bg2);
      ctx.fillStyle = wall; ctx.fillRect(0, 0, W, H);
      if (g.deco.wall === 'plaster') {
        ctx.strokeStyle = night ? 'rgba(255,255,255,.035)' : 'rgba(32,32,32,.035)'; ctx.lineWidth = 1;
        for (var yy = 0; yy < H; yy += 44) { ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(W, yy); ctx.stroke(); }
      } else if (g.deco.wall === 'slat') {
        ctx.strokeStyle = night ? 'rgba(255,255,255,.035)' : 'rgba(32,32,32,.035)'; ctx.lineWidth = 1;
        for (var xx = 0; xx < W; xx += 43) { ctx.beginPath(); ctx.moveTo(xx, 0); ctx.lineTo(xx, H); ctx.stroke(); }
      }
      var beam = ctx.createLinearGradient(0, 0, W, H);
      beam.addColorStop(0, night ? 'rgba(255,255,255,.025)' : 'rgba(255,255,255,.55)');
      beam.addColorStop(.48, 'rgba(255,255,255,0)'); beam.addColorStop(1, night ? 'rgba(0,0,0,.06)' : 'rgba(32,32,32,.035)');
      ctx.fillStyle = beam; ctx.fillRect(0, 0, W, H);
      var conv = XZ.lang && XZ.lang.conv ? XZ.lang.conv : function (s) { return s; };
      var rawName = (XZ.contact(c) || {}).name;
      var nm = rawName && rawName !== '联系人' ? rawName : XZ.ta('TA', c);
      shotText(ctx, conv('序字卡 · 展柜'), 88, 92, 28, sub, 'left', 500);
      shotText(ctx, conv(nm + '的柜子'), 88, 168, 58, ink, 'left', 600);
      var d = new Date(), date = (d.getMonth() + 1) + '月' + d.getDate() + '日';
      shotText(ctx, conv(t.name + ' · ' + vis.length + '/' + XZ.cabStats(c).max + ' · ' + date), 88, 214, 26, sub);
      var A = { x: 110, y: 280, w: 860, h: 980 };
      function shelfBoard(x, y, w, h) {
        var gr = ctx.createLinearGradient(0, y, 0, y + h);
        gr.addColorStop(0, night ? '#858585' : '#ffffff'); gr.addColorStop(1, night ? '#5f5f5f' : '#e7e7e7');
        ctx.fillStyle = gr; ctx.fillRect(x, y, w, h);
        ctx.fillStyle = night ? 'rgba(255,255,255,.16)' : 'rgba(32,32,32,.12)'; ctx.fillRect(x, y + h - 2, w, 2);
        ctx.strokeStyle = line; ctx.lineWidth = 1; ctx.strokeRect(x + .5, y + .5, w - 1, h - 1);
      }
      function drawItem(it, art, box) {
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,.20)';
        ctx.beginPath(); ctx.ellipse(box.x + box.w / 2, box.y + box.h + 4, box.w * .30, 8, 0, 0, Math.PI * 2); ctx.fill();
        ctx.translate(box.x + box.w / 2, box.y + box.h);
        ctx.rotate((it.rot || 0) * Math.PI / 180);
        if (art && art.img) shotContain(ctx, art.img, -box.w / 2, -box.h, box.w, box.h);
        else {
          shotRound(ctx, -box.w / 2, -box.h, box.w, box.h, 12);
          ctx.fillStyle = night ? '#3a3a3a' : '#f3f3f3'; ctx.fill(); ctx.strokeStyle = line; ctx.stroke();
          shotText(ctx, conv(art && art.text || it.name || '物'), 0, -box.h / 2 + 12, Math.min(42, box.w / 4), ink, 'center', 500);
        }
        ctx.restore();
      }
      if (t.form === 'shelf') {
        var lh = A.h * .27, tops = [.02, .34, .66], slots = XZ.cabSlotsOf(c);
        for (var l = 0; l < 3; l++) {
          var top = A.y + A.h * tops[l], boardY = top + lh - 16;
          if (l > 0) {
            ctx.fillStyle = night ? 'rgba(255,255,255,.05)' : 'rgba(255,255,255,.34)';
            shotRound(ctx, A.x + A.w * .06, boardY - 22, A.w * .88, 22, 4); ctx.fill();
            ctx.strokeStyle = night ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.55)'; ctx.stroke();
          }
          shelfBoard(A.x, boardY, A.w, 16);
        }
        vis.forEach(function (it) {
          var s = slots[it.slot]; if (!s) return;
          var top = A.y + A.h * tops[s.l], boardY = top + lh - 16;
          var wRatio = s.l === 0 ? .36 : (s.r === 'b' ? .25 : .27);
          var hRatio = s.l === 0 ? .72 : (s.r === 'b' ? .56 : .68);
          var bw = A.w * wRatio, bh = lh * hRatio, base = boardY - (s.r === 'b' ? 24 : 4);
          drawItem(it, arts[vis.indexOf(it)], { x: A.x + A.w * s.x / 100 - bw / 2, y: base - bh, w: bw, h: bh });
        });
      } else {
        ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.22)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 16;
        shotRound(ctx, A.x - 18, A.y - 18, A.w + 36, A.h + 36, 10); ctx.fillStyle = night ? '#6a6a6a' : '#f4f4f4'; ctx.fill(); ctx.restore();
        ctx.strokeStyle = line; ctx.lineWidth = 2; shotRound(ctx, A.x - 18, A.y - 18, A.w + 36, A.h + 36, 10); ctx.stroke();
        var ix = A.x + 22, iy = A.y + 66, iw = A.w - 44, ih = A.h - 108;
        ctx.fillStyle = night ? '#2d2d2d' : '#fbfbfb'; ctx.fillRect(ix, iy, iw, ih);
        if (backImg) { ctx.globalAlpha = .55; shotCover(ctx, backImg, ix, iy, iw, ih); ctx.globalAlpha = 1; ctx.fillStyle = night ? 'rgba(0,0,0,.28)' : 'rgba(255,255,255,.28)'; ctx.fillRect(ix, iy, iw, ih); }
        else if (g.deco.back === 'grid') {
          ctx.strokeStyle = night ? 'rgba(255,255,255,.05)' : 'rgba(32,32,32,.05)'; ctx.lineWidth = 1;
          for (var gx = ix; gx < ix + iw; gx += 28) { ctx.beginPath(); ctx.moveTo(gx, iy); ctx.lineTo(gx, iy + ih); ctx.stroke(); }
          for (var gy = iy; gy < iy + ih; gy += 28) { ctx.beginPath(); ctx.moveTo(ix, gy); ctx.lineTo(ix + iw, gy); ctx.stroke(); }
        }
        if (g.deco.light !== 'off') {
          var glow = ctx.createLinearGradient(0, iy, 0, iy + 180);
          glow.addColorStop(0, night ? 'rgba(255,255,255,.10)' : 'rgba(255,255,255,.55)'); glow.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = glow; ctx.fillRect(ix, iy, iw, 180);
        }
        var weights = [1.24, .88, .88], total = 3, cursor = iy, caseSlots = XZ.cabSlotsOf(c);
        for (var cl = 0; cl < 3; cl++) {
          var ch = ih * weights[cl] / total, cby = cursor + ch - 7;
          shelfBoard(ix, cby, iw, 7);
          vis.forEach(function (it) {
            var s = caseSlots[it.slot]; if (!s || s.l !== cl) return;
            var wr = cl === 0 ? .26 : (s.r === 'b' ? .19 : .21), hr = cl === 0 ? .70 : (s.r === 'b' ? .52 : .64);
            var cw = iw * wr, hh = ch * hr, base = cby - (s.r === 'b' ? 14 : 4);
            drawItem(it, arts[vis.indexOf(it)], { x: ix + iw * s.x / 100 - cw / 2, y: base - hh, w: cw, h: hh });
          });
          cursor += ch;
        }
        var glass = ctx.createLinearGradient(ix, iy, ix + iw, iy + ih);
        glass.addColorStop(0, night ? 'rgba(255,255,255,.06)' : 'rgba(255,255,255,.22)');
        glass.addColorStop(.28, 'rgba(255,255,255,.02)'); glass.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = glass; ctx.fillRect(ix, iy, iw, ih);
        ctx.fillStyle = night ? '#4a4a4a' : '#e4e4e4'; ctx.fillRect(A.x - 18, A.y + A.h + 18, A.w + 36, 20);
        shotText(ctx, conv(nm + '的柜子'), A.x + A.w / 2, A.y + 42, 24, sub, 'center', 500);
      }
      ctx.strokeStyle = line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(88, 1358); ctx.lineTo(W - 88, 1358); ctx.stroke();
      shotText(ctx, conv('序字卡 · @言序'), 88, 1402, 24, sub);
      shotText(ctx, conv(date), W - 88, 1402, 24, sub, 'right');
      return new Promise(function (resolve, reject) {
        cv.toBlob(function (blob) {
          if (!blob) { reject(new Error('图片生成失败')); return; }
          var stamp = d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2) + '-' + ('0' + d.getHours()).slice(-2) + ('0' + d.getMinutes()).slice(-2);
          resolve({ blob: blob, name: '展柜-' + nm + '-' + stamp + '.png', width: W, height: H });
        }, 'image/png');
      });
    });
  };

  /* 这一口的总览（页头/入口用）：n 只数**在架上**的。
     ⚠ 2026-11-28 起不再有纸条，返回体只报周边数量。 */
  XZ.cabStats = function (cid) {
    var g = XZ.cabRoot(cid), n = 0;
    g.items.forEach(function (it) { if (!it.off) n++; });
    return { n: n, max: slotsOf(g).length };
  };
})();
