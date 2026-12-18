/* 表情包 · 从字卡库里取。
   这一站的气氛是纸和字，所以不做卡通图：颜文字那一类是小表情，emoji 那一类是物件，
   表情包／图片两类是真图（字节在本机 IndexedDB，卡里只留 idb:<key>）。
   零件只有一份——出厂那两组也住在字卡库里（js/seed.js 的 g-face / g-thing），
   这里只负责把库里的组摆成面板。

   面板是「按书按类翻」的：大众 / 公用 / 专属三本书，书里四类（表情包·图片·颜文字·emoji）。
   所以这里必须把 scope 与 cat 带出来，页面才好分组筛选——
   但**不在这里筛**：筛是页面的事（用户点了哪个页签），这里只回答「库里有什么」。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  /* 表情面板认的四类（主字卡不在这里：那是 TA 说话用的）
     顺序＝面板页签的默认顺序：先图，再小表情。 */
  XZ.STK_CATS = ['表情包', '图片', '颜文字', 'emoji'];

  /* 一组＝{ id, scope, cat, g, kind:'text'|'pic', n: 组名, list: [卡] }
     g 是给现有 CSS 用的：face 走颜文字那套排版，thing 走物件那套。 */
  function stkList(g, includeOff, inDrawer) {
    return (g.cards || []).filter(function (c) {
      if (!c) return false;
      if (includeOff) return true;   /* 面板浏览口径：停用/抽屉都不拦 */
      if (XZ.cardIsOff(g, c)) return false;
      /* TA 自动取卡这一口径还要过抽屉（2026-12-04）：只用当前启用的抽屉。 */
      return inDrawer ? inDrawer(g, c) : true;
    });
  }
  /* includeOff（2026-12-03）：面板浏览口径要看得见停用的卡（库里还留着、还能发），
     TA 取词那一口径必须跳过它们。 */
  XZ.stickerGroups = function (includeOff, cid) {
    var out = [];
    var id = cid || (XZ.contactId ? XZ.contactId() : '');
    var inDrawer = includeOff ? null : (XZ.drawerFilter ? XZ.drawerFilter(id) : null);
    (XZ.groups ? XZ.groups() : []).forEach(function (g) {
      if (!g) return;
      var cat = g.category;
      if (XZ.STK_CATS.indexOf(cat) < 0) return;
      var scope = g.scope === 'own' ? 'own' : (g.scope === 'mass' ? 'mass' : 'public');
      if (includeOff) {
        /* 面板浏览口径（2026-12-05）：字卡库里停用的组、给这位联系人禁掉的组、
           取卡总闸关着的组，库里仍看得见也翻得到——「我发什么」不受
           「TA 抽不抽得到」那几枚开关管（pokeGroupsFor 同一条课）。
           唯一照旧收窄的是「专属」：别人的专属不串进这一位。 */
        if (scope === 'own' && (g.contactId || '') !== id) return;
      } else if (!XZ.groupUsableFor(g, id)) return;
      var list = stkList(g, !!includeOff, inDrawer);
      if (!list.length) return;
      out.push({
        id: g.id,
        scope: scope,
        cat: cat,
        g: cat === 'emoji' ? 'thing' : 'face',
        kind: (cat === '表情包' || cat === '图片') ? 'pic' : 'text',
        n: g.name || cat,
        off: !!g.off,
        list: list
      });
    });
    return out;
  };

  XZ.findSticker = function (text) {
    var groups = XZ.stickerGroups();
    for (var i = 0; i < groups.length; i++) {
      if (groups[i].list.indexOf(text) >= 0) return groups[i].g;
    }
    return 'face';
  };

  /* ---------- 「我的」书并入面板取数（2026-11-20） ----------
     ⚠ 只给表情包面板的**浏览口径**用：XZ.stickerGroups() 保持大众/公用/专属三本——
     TA 的取词、回复媒体掷签、【想收到】抽屉的池子全吃它，不能混进「我的」；
     这枚多带一本 scope:'mine'（data.myStk，清洗在 core 的 XZ.myStkGroups）。 */
  XZ.stickerGroupsAll = function () {
    var out = XZ.stickerGroups(true);
    (XZ.myStkGroups ? XZ.myStkGroups() : []).forEach(function (g) {
      var cat = g.cat;
      var list = (g.list || []).filter(function (c) { return !!c; });
      if (!list.length) return;
      out.push({
        id: g.id,
        scope: 'mine',
        cat: cat,
        g: cat === 'emoji' ? 'thing' : 'face',
        kind: (cat === '表情包' || cat === '图片') ? 'pic' : 'text',
        n: g.name || cat,
        list: list
      });
    });
    return out;
  };

  /* 拍一拍的动作库：同样只认可用的组。
     卡是一句**动作**（「拍了拍你的头」），面板里点它就是发这一句；
     主语与名字由 XZ.pokeSay 现拼。 */
  XZ.pokeGroups = function (cid) {
    var out = [];
    var inDrawer = XZ.drawerFilter ? XZ.drawerFilter(cid) : null;
    (XZ.groups ? XZ.groups() : []).forEach(function (g) {
      if (!g || g.category !== '拍一拍') return;
      if (!XZ.groupUsable(g)) return;
      var list = (g.cards || []).filter(function (c) {
        if (!c || XZ.cardIsOff(g, c)) return false;
        return inDrawer ? inDrawer(g, c) : true;
      });
      if (!list.length) return;
      out.push({
        id: g.id,
        scope: g.scope === 'own' ? 'own' : (g.scope === 'mass' ? 'mass' : 'public'),
        n: g.name || '拍一拍',
        list: list
      });
    });
    return out;
  };

  /* 面板取数走的是**另一条口径**（跟 XZ.libGroups 同一条课，别跟上面那枚混）：
     拍一拍面板是「我发」的地方，不是 TA 取词——
     公用的都能发；专属的只发这一位名下的；
     停用的组卡还在库里，就还能挑出来发（off 只标记，不拦）；
     取卡总闸（这一位从哪儿取卡）管的是 TA 抽话，不管我发什么。
     上一版面板直接用 pokeGroups()＝总闸一关、组一停用就整块消失，
     用户报「字卡库里导入了拍一拍，面板里不显示」——就是这条口径混出来的。
     「我的」书（2026-11-21，表情包 stickerGroupsAll 同一条课）：第三本一起端出来
     （scope:'mine'，data.myPoke，core 清洗）——只给面板的**浏览口径**用，
     上面 pokeGroups()（TA 主动拍的池）照旧只认字卡库三本，永不摸这本私账。 */
  XZ.pokeGroupsFor = function (cid) {
    var id = cid || XZ.contactId();
    var out = [];
    (XZ.groups ? XZ.groups() : []).forEach(function (g) {
      if (!g || g.category !== '拍一拍') return;
      var scope = g.scope === 'own' ? 'own' : (g.scope === 'mass' ? 'mass' : 'public');
      if (scope === 'own' && (g.contactId || '') !== id) return;
      var list = (g.cards || []).filter(function (c) { return !!c; });
      if (!list.length) return;
      out.push({
        id: g.id,
        scope: scope,
        n: g.name || '拍一拍',
        off: !!g.off,
        list: list
      });
    });
    (XZ.myPokeGroups ? XZ.myPokeGroups() : []).forEach(function (g) {
      var list = (g.list || []).filter(function (c) { return !!c; });
      if (!list.length) return;
      out.push({
        id: g.id,
        scope: 'mine',
        n: g.name || '我的',
        off: false,
        list: list
      });
    });
    return out;
  };

  /* TA 主动拍你时抽一条动作：把可用的组摊平再随机取。
     一条都没有时返回 ''＝只是拍一下——拍一拍不该因为库空就消失。
     2026-12-04：抽签同时把**组 id** 带出来（pokePickOf），发送格式按组的绑定走；
     pokePick 仍只回动作原文，老调用处一个字不用改。 */
  XZ.pokePickOf = function () {
    var pool = [];
    XZ.pokeGroups().forEach(function (g) {
      (g.list || []).forEach(function (a) { pool.push({ a: a, gid: g.id }); });
    });
    return pool.length ? pool[Math.floor(Math.random() * pool.length)] : { a: '', gid: '' };
  };
  XZ.pokePick = function () {
    return XZ.pokePickOf().a;
  };

  /* 现写的一句存哪儿：存进第一组「拍一拍」（不管它是否停用／总闸关着——
     存不存得进去和抽不抽得到是两件事），一整类都没有时才新建一组。 */
  XZ.pokeSave = function (text) {
    var s = String(text == null ? '' : text).trim();
    if (!s) return null;
    var g = null;
    (XZ.groups ? XZ.groups() : []).forEach(function (x) {
      if (!g && x && x.category === '拍一拍') g = x;
    });
    if (!g) g = XZ.newGroup({ name: '小动作', category: '拍一拍', scope: 'public' });
    var added = XZ.addCards(g.id, [s]);
    return { group: g, added: added };
  };
})();
