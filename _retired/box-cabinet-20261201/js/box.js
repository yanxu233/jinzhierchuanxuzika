/* 抽周边（#/box）——双向周边池：我的周边（我上传，TA 到点来抽）＋
   TA 的周边（也由我上传——TA 是虚构角色传不了图，我来抽）。
   一枚周边＝一张图 ＋ 一个类目单品 ＋ 一个价。图字节走本机 IndexedDB
   （media.js 的 pickImage/pickImages → 裸钥匙），data 里只有
   {id,name,k,in,hid,own,cat,p} 这一小格元数据，别把 base64 塞进主档。

   两个方向、两本付款方偏好（boxes[cid] 里，boxRoot 懒兜底）：
   · 我拆 TA 的周边（boxDraw）：从 settings.rpWallet 扣款，付款方
     取页面 toggle（g.payMe，默认我付）；拆中落聊天——一行 system 门铃
     ＋一张居中周边卡（kind 'box'，m.box.own:'ta'）；隐藏款必让 TA 搭话、
     普通款按 XZ.BOX_TA_SAY_PCT（%）概率搭一句（词走 XZ.pick('main')，池空不说）。
   · TA 拆我的周边（boxTick 到点）：只花 TA 自己的余额（不能让我替 TA 付）；门铃句
     带金额；额度仍是 XZ.BOX_DAILY（只管我拆，TA 拆不占）。
   · 余额可透支为负（红包/礼物屋同口径）。

   付款形式（2026-11-20 用户口径，settings.boxPayMode，两档随时切换、两方向通用）：
   · 'draw'（缺省＝原状）：抽到才付钱——拆到哪枚按那枚的价扣，指定费按枚价算；
   · 'pre'：抽前付·按抽数算——抽一次收一次单抽价（settings.boxDrawPrice，缺省 600 分），
     跟拆到哪枚无关；指定费按单抽价算；0 元枚也一样收（单抽价 0 才是免费）。

   分类表 XZ.MERCH_CATS：8 大类、单品带默认价（分）；批量上架支持
   「我固定归入」或「TA 随机归入」（随机时连默认价一起套，一批只落一句
   system 行）。价格事后可改（编辑 sheet）。

   隐藏款是**用户自标**的：册子里抽中前只显「?」，抽中那一刻才显形。
   抽取本身永远池内均匀随机，不设保底。

   ⚠ 硬隔离（同状态字卡库／字符池口径）：XZ.pool / XZ.pick 永远不读它、
     cardCount 不算它。
   ⚠ 两只桶都在 XZ.load 白名单里（boxPool 数组整体接档、boxes 按人一本——
     glyphs/dailylife 同一课）。旧档条目无 own/cat/p：懒兜底 own='me'、
     免费枚，不迁移不重写历史。
   ⚠ 下架一枚不清账本：历史聊天卡带着 m.box 自足，册子按池子渲染、
     下架的自然消失，账本里的旧键原样留着。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  /* 我每天可拆的枚数（零点补满；TA 拆不占这额度） */
  XZ.BOX_DAILY = 3;
  /* 每个池（我的周边／TA 的周边）最多摆多少枚 */
  XZ.BOX_MAX = 24;
  /* TA 拆盒时「路过没忍住」的概率（%）：只改说法，不改抽取 */
  XZ.BOX_STRAY_PCT = 25;
  /* 我拆 TA 的周边后，普通款让 TA 搭话的概率（%；隐藏款必说） */
  XZ.BOX_TA_SAY_PCT = 30;

  /* ---------- 盒里的意外：TA 偷偷塞进来的东西（2026-11-19） ----------
     每次真实拆中之后额外掷一次签：有概率摸出一件不是周边的杂物，或机器出点
     小故障（吐双份）。杂物**是 TA 塞的**——卡片与册子都写明了来路，
     不能写成来路不明的随机奖励。不占额度、不扣钱、也顶不掉真实的那一枚，
     只是拆盒时顺手带出来的插曲。
     开关与概率在抽周边页右上角的设置里（settings.junkOn / junkPct）。 */
  XZ.BOX_JUNK_ON = true;      /* 出厂开 */
  XZ.BOX_JUNK_PCT = 15;       /* 出厂触发概率（%） */
  /* 杂物表：em＝格子里那枚字印，n＝名字，note＝TA 留在上面的那句话。
     台词是固定预设（不是运行时现编），走 XZ.ta() 换称呼。 */
  XZ.BOX_JUNK = [
    { id: 'letter', em: '信', n: '半封没写完的信', note: '写到一半嫌太肉麻，揉成一团塞进去了。别拆穿我。' },
    { id: 'hair', em: '丝', n: '一根头发', note: '……不是我的。也可能是我掉的。' },
    { id: 'note', em: '条', n: '写着「别抽了」的纸条', note: '再抽下去，这个月的零花要被你掏空了。' },
    { id: 'receipt', em: '票', n: '上一位主人的收据', note: '这张真不是我的，你信吗。' },
    { id: 'button', em: '扣', n: '一颗纽扣', note: '掉的时候没敢说，怕你笑我。' },
    { id: 'ticket', em: '程', n: '用过的车票', note: '那天去看你，票还留着。' },
    { id: 'photo', em: '影', n: '一张拍糊的照片', note: '手抖了，但那天很开心。' },
    { id: 'key', em: '钥', n: '一把不知道开哪的钥匙', note: '先放你这儿，哪天想起来了再问你要。' },
    { id: 'candy', em: '糖', n: '化了半块的糖', note: '本来想给你，结果在盒子里待太久了。' },
    { id: 'sticky', em: '贴', n: '一张便利贴', note: '今天也不许抽。明天再说。' }
  ];
  /* 意外配置：缺键＝开、出厂 15%（老档零迁移） */
  XZ.boxJunkCfg = function () {
    var s = XZ.data.settings || (XZ.data.settings = {});
    var on = (s.junkOn === undefined || s.junkOn === null) ? XZ.BOX_JUNK_ON : !!s.junkOn;
    var pct = (typeof s.junkPct === 'number' && isFinite(s.junkPct)) ? s.junkPct : XZ.BOX_JUNK_PCT;
    return { on: on, pct: Math.max(0, Math.min(100, pct)) };
  };

  /* 付款形式配置（2026-11-20 用户口径）：缺键＝原状「抽到才付」、单抽价 600 分。
     单抽价在设置里自己填（元→分）；设 0＝抽前付也免费。 */
  XZ.BOX_PRE_PRICE_DEF = 600;
  XZ.boxPayCfg = function () {
    var s = XZ.data.settings || (XZ.data.settings = {});
    var mode = (s.boxPayMode === 'pre') ? 'pre' : 'draw';
    var fen = (typeof s.boxDrawPrice === 'number' && isFinite(s.boxDrawPrice) && s.boxDrawPrice >= 0)
      ? Math.floor(s.boxDrawPrice) : XZ.BOX_PRE_PRICE_DEF;
    return { mode: mode, fen: fen };
  };

  /* ---------- 一番赏赏级（2026-11-19 用户口径：真一番赏制）----------
     赏级 A~I ＋ 最终赏（FIN），与类目叠加共存（一枚＝单品＋赏级）。
     默认模板：A1·B1·C2·D2·E3·F4·G5·H5·最终赏1（共 24，正好一盒），
     页面上传每个赏时可改数量；单个赏里可以有多枚不同样式的图（一枚＝一张图）。
     按真实一番赏抽：盒内每一枚只能被拆一次（拆掉少一枚），不重复不保底；
     指定赏级要多付「指定费」＝枚价的 50%（向上取整到分），普通抽照旧全随机免费。
     「TA 随机归入」按模板比例配赏级，不满意点格子随便改。 */
  XZ.BOX_TIERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'FIN'];
  XZ.tierName = function (t) { return t === 'FIN' ? '最终赏' : (t ? t + '赏' : ''); };
  /* 赏级色板（2026-11-19 票根体系）：A 金、B 银、C 铜……最终赏黑金。
     页面票根、聊天周边卡、战果卡存图共用这一套，别再各处另调色。 */
  XZ.BOX_TIER_INK = {
    A: '#c8a04b', B: '#9aa4ad', C: '#b0793f', D: '#6f8f6a', E: '#7a6fa8',
    F: '#4f7f96', G: '#a05f5f', H: '#8b7a5e', I: '#7d7d7d', FIN: '#1f1b16'
  };
  XZ.tierInk = function (t) { return XZ.BOX_TIER_INK[t] || '#9c8f7d'; };
  /* 默认一番赏模板：[赏级, 数量]，总量 24＝一盒 */
  XZ.BOX_KUJI_TEMPLATE = [['A', 1], ['B', 1], ['C', 2], ['D', 2], ['E', 3], ['F', 4], ['G', 5], ['H', 5], ['FIN', 1]];
  /* 一盒的总枚数（模板之和；整盒上传按这个数校验张数） */
  XZ.BOX_KUJI_TOTAL = XZ.BOX_KUJI_TEMPLATE.reduce(function (s, p) { return s + p[1]; }, 0);
  XZ.BOX_TIER_FEE_PCT = 50;
  /* 最终赏一盒只有 1 枚，指定它要贵得多（2026-11-19：按赏级浮动） */
  XZ.BOX_FIN_FEE_PCT = 200;
  /* 查模板配额（不在模板里的赏给 0，页面上传时数量可自填） */
  XZ.boxTierQuota = function (t) {
    for (var i = 0; i < XZ.BOX_KUJI_TEMPLATE.length; i++) {
      if (XZ.BOX_KUJI_TEMPLATE[i][0] === t) return XZ.BOX_KUJI_TEMPLATE[i][1];
    }
    return 0;
  };
  /* 指定费：常规赏枚价的 50%、最终赏 200%，向上取整到分；0 元枚免费指定 */
  XZ.boxTierFee = function (p, t) {
    if (!(p > 0)) return 0;
    var pct = (t === 'FIN') ? XZ.BOX_FIN_FEE_PCT : XZ.BOX_TIER_FEE_PCT;
    return Math.ceil(p * pct / 100);
  };
  /* 一批的赏级配额：按模板比例折算成各赏几枚，洗匀后逐枚发
     （批量小的时候按模板顺序补零头——3 枚的小批就配成 A·B·C 这样的头三赏） */
  function dealTiers(n) {
    var arr = [], i;
    XZ.BOX_KUJI_TEMPLATE.forEach(function (pair) {
      var k = Math.round(n * pair[1] / 24);
      for (i = 0; i < k; i++) arr.push(pair[0]);
    });
    while (arr.length > n) arr.pop();
    var fi = 0;
    while (arr.length < n) {
      arr.push(XZ.BOX_KUJI_TEMPLATE[fi % XZ.BOX_KUJI_TEMPLATE.length][0]);
      fi++;
    }
    for (i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  /* 单枚自动分配赏级：按模板比例加权随机（单枚上架用；批量用 dealTiers 配整批） */
  function autoTier() {
    var r = Math.random() * 24, acc = 0;
    for (var i = 0; i < XZ.BOX_KUJI_TEMPLATE.length; i++) {
      acc += XZ.BOX_KUJI_TEMPLATE[i][1];
      if (r < acc) return XZ.BOX_KUJI_TEMPLATE[i][0];
    }
    return XZ.BOX_KUJI_TEMPLATE[XZ.BOX_KUJI_TEMPLATE.length - 1][0];
  }

  /* ---------- 分类表：8 大类，单品带默认价（分） ----------
     上架自动套价、事后可改；0 元＝免费（礼物屋「心意」同口径）。 */
  XZ.MERCH_CATS = {
    '服饰/穿搭': [['贝雷帽', 3900], ['衬衫', 5900], ['长裤', 5900], ['马甲', 4900], ['斗篷', 6900], ['半身裙', 4900]],
    '徽章/胸针': [['徽章', 800], ['58MM徽章', 800], ['50MM方形徽章', 800]],
    '立牌/摆件': [['亚克力立牌', 2500], ['亚克力挂摆件', 2200], ['亚克力摆件', 2800], ['亚克力摇摇乐', 3000], ['纸雕灯', 4500]],
    '挂件/夹子': [['亚克力挂件', 1500], ['流沙亚克力挂件', 2200], ['金属挂件', 1800], ['亚克力夹子', 1200], ['流沙麻将', 2200]],
    '卡牌/纸品': [['PET色纸', 1200], ['明信片', 500], ['软磁书签套组', 1800], ['Q版贴纸', 800], ['胶片卡套组', 1500], ['拍立得', 1200], ['镭射票', 1500], ['咕卡', 1000]],
    '生活/文具': [['单肩包', 4500], ['八股彩胶晴雨伞', 3500], ['亚克力印章', 2000], ['流沙冰箱贴', 1800], ['沐浴露', 3900], ['香水', 5900]],
    '配饰': [['耳夹', 1500], ['戒指', 1900], ['项链', 2900], ['手链', 2500]],
    '娃娃/玩偶': [['Q版娃娃', 6900], ['大头系列毛绒挂件', 3900], ['毛绒挂件', 3500], ['毛绒玩偶', 8800]]
  };
  /* 单品默认价查一眼（找不到给 0＝免费） */
  XZ.merchPriceOf = function (cat) {
    var ks = Object.keys(XZ.MERCH_CATS);
    for (var i = 0; i < ks.length; i++) {
      var arr = XZ.MERCH_CATS[ks[i]];
      for (var j = 0; j < arr.length; j++) if (arr[j][0] === cat) return arr[j][1];
    }
    return 0;
  };
  /* 单品所属大类（卡页/编辑 sheet 反查用；找不到给 ''） */
  XZ.merchGroupOf = function (cat) {
    var ks = Object.keys(XZ.MERCH_CATS);
    for (var i = 0; i < ks.length; i++) {
      var arr = XZ.MERCH_CATS[ks[i]];
      for (var j = 0; j < arr.length; j++) if (arr[j][0] === cat) return ks[i];
    }
    return '';
  };

  /* ---------- 谷子形制（2026-11-20 二版：用户自选＋预览）----------
     一版按类目自动套壳被否了（丑、还裁坏画面）。二版规矩：
     · 形制不自动套——枚上多一格 sh（''＝原图），编辑层里挑了才用；
     · 编辑层给八枚预览（就用这枚自己的图），看得见效果才定；
     · 架上、头卡、聊天卡、详情层、存图 canvas 统一按枚上的 sh 画。
     CSS 侧只做轻装饰（细环、柔影、纸白边），不重剪画面。 */
  XZ.MERCH_SHAPES = ['badge', 'badge-sq', 'charm', 'stand', 'paper', 'sticker', 'plush'];
  XZ.merchShapeOf = function (it) {
    var sh = it && it.sh;
    return (sh && XZ.MERCH_SHAPES.indexOf(sh) >= 0) ? sh : 'plain';
  };
  XZ.merchFaceHTML = function (it, imgHTML) {
    var sh = XZ.merchShapeOf(it);
    if (sh === 'plain') return imgHTML;
    return '<span class="bx-sh sh-' + sh + '">' + (imgHTML || '') + '</span>';
  };

  /* TA 下一次来周边架的间隔（glyphTick 同款）：默认 30~90 分钟随机＋首次进站快钟。
     2026-11-19 权限中心加「勤快 / 正常 / 慢」三档（存 settings.boxGap）：
     只影响之后排的钟；已经排上的那一次由 boxSetGap 当场收进新范围。 */
  var GAP_SEED_MIN = 5 * 60 * 1000, GAP_SEED_MAX = 15 * 60 * 1000;
  XZ.BOX_GAP_PRESETS = {
    fast: { n: '勤快', min: 10, max: 30 },
    norm: { n: '正常', min: 30, max: 90 },
    slow: { n: '慢', min: 120, max: 240 }
  };
  XZ.boxGapCfg = function (cid) {
    var k = XZ.settingsOf(cid).boxGap || 'norm';
    if (!XZ.BOX_GAP_PRESETS[k]) k = 'norm';
    var c = XZ.BOX_GAP_PRESETS[k];
    return { k: k, n: c.n, min: c.min, max: c.max };
  };
  function boxGap(cid) {
    var c = XZ.boxGapCfg(cid);
    return (c.min + Math.random() * (c.max - c.min)) * 60000;
  }
  /* 换节奏：只改这一位，并把这一位已经排得太远的钟收进新范围。 */
  XZ.boxSetGap = function (k, cid) {
    if (!XZ.BOX_GAP_PRESETS[k]) k = 'norm';
    cid = cid || XZ.contactId();
    XZ.settingSet(cid, 'boxGap', k);
    var c = XZ.boxGapCfg(cid);
    var g = XZ.boxRoot(cid);
    if (typeof g.nextAt === 'number' && g.nextAt > Date.now() + c.max * 60000)
      g.nextAt = Date.now() + boxGap(cid);
    XZ.touch();
    return c;
  };

  /* ---------- 双向池（一个数组、own 分池） ---------- */
  XZ.boxPool = function (own) {
    if (!Array.isArray(XZ.data.boxPool)) XZ.data.boxPool = [];
    var p = XZ.data.boxPool;
    /* 旧档懒兜底：无 own 归我的池（TA 以前拆的就是这一池）、无价＝免费、无赏级现补 */
    for (var i = 0; i < p.length; i++) {
      if (p[i] && p[i].own !== 'ta') p[i].own = 'me';
      if (p[i] && typeof p[i].p !== 'number') p[i].p = 0;
      if (p[i] && XZ.BOX_TIERS.indexOf(p[i].tier) < 0) p[i].tier = autoTier();
    }
    if (!own) return p;
    return p.filter(function (it) { return it && it.own === own; });
  };
  XZ.boxOf = function (id) {
    if (!id) return null;
    var p = XZ.boxPool();
    for (var i = 0; i < p.length; i++) if (p[i] && p[i].id === id) return p[i];
    return null;
  };
  function poolCount(own) {
    return XZ.boxPool(own).length;
  }
  /* 票号（2026-11-20 用户口径）：上架时随机摇一个号，同架不重复。
     1~99 够 24 枚的盒用；真摇满了再往 100 以后找，绝不撞号。
     旧档没有 no 的枚不迁移——显示时按池内位置兜底。 */
  function boxNoRand(own) {
    var p = XZ.boxPool(own), used = {};
    p.forEach(function (it) { if (it && it.no) used[it.no] = 1; });
    var free = [];
    for (var i = 1; i <= 99; i++) if (!used[i]) free.push(i);
    if (!free.length) {
      for (var j = 100; j <= 999; j++) if (!used[j]) { free.push(j); break; }
    }
    return free[Math.floor(Math.random() * free.length)] || 1;
  }
  XZ.boxNoRand = boxNoRand;
  /* 一枚的票号：优先用它上架时摇好的号，旧档没有就按池内位置兜底 */
  XZ.boxNoOf = function (it) {
    if (!it) return 0;
    if (typeof it.no === 'number' && it.no > 0) return it.no;
    var p = XZ.boxPool(it.own === 'ta' ? 'ta' : 'me');
    for (var i = 0; i < p.length; i++) {
      if (p[i] && p[i].id === it.id) return p[i].no || (i + 1);
    }
    return 0;
  };
  /* 上架一枚：{name, k, in, hid, own, cat, p}（超该池上限返回 null，页面自己给话） */
  XZ.boxAdd = function (o) {
    var own = (o && o.own === 'ta') ? 'ta' : 'me';
    if (poolCount(own) >= XZ.BOX_MAX) return null;
    var it = {
      id: 'bx-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      name: (o && o.name ? String(o.name) : '').trim() || '未命名',
      k: (o && o.k) || '',
      in: (o && o.in) || '',
      hid: !!(o && o.hid),
      own: own,
      cat: (o && o.cat ? String(o.cat) : '') || '',
      p: (o && typeof o.p === 'number' && isFinite(o.p) && o.p > 0) ? Math.floor(o.p) : 0,
      tier: (o && XZ.BOX_TIERS.indexOf(o.tier) >= 0) ? o.tier : autoTier(),
      no: (o && typeof o.no === 'number' && o.no > 0) ? Math.floor(o.no) : boxNoRand(own)
    };
    /* 形制（2026-11-20 二版）：上架就挑好了才带上；没带不落格（默认原图） */
    if (o && o.sh && XZ.MERCH_SHAPES.indexOf(o.sh) >= 0) it.sh = o.sh;
    XZ.data.boxPool.push(it);
    XZ.touch();
    return it;
  };
  /* 批量上架：items＝[{k,in}...]；mode 'rand'＝TA 随机归入（单品/默认价/赏级配额
     都由 TA 套），'fix'＝整批用传入 cat/p/tier（tier 不给就逐枚自动分配），
     'box'＝整盒按默认模板摊赏级（第 1 张 A、第 2 张 B、第 3~4 张 C……最后 1 张最终赏）。
     name＝自己给这批赏取的名字（第 8 参，可选）：给了就用它当名字，类目只归类目
     字段（rand 模式不听它——单品名由 TA 抽）；不给沿用类目名（老口径不变）。
     同名多枚自动带序号（「明信片-1」「明信片-2」），接着池里已有的同名单品续号，
     这样同一个赏里的多种样式事后分得清。
     不在聊天里落「TA 把这批 N 张归进了周边架」的 system 行（2026-11-20 用户口径：
     是自己上架，不需要这行提示；上架成功页面已有 toast）。
     有一张放不下就整批不动（页面先数好格子再叫它来）。 */
  XZ.boxBatchAdd = function (items, own, mode, cat, p, tier, cid, name) {
    var side = (own === 'ta') ? 'ta' : 'me';
    /* 入口归一化：调用方给 {k,in}（账本条目口径）或 {key,inline}（pickImages 口径）都认 */
    var arr = (Array.isArray(items) ? items : []).map(function (x) {
      return x ? { k: x.k || x.key || '', in: x.in || x.inline || '' } : null;
    }).filter(function (x) { return x && (x.k || x.in); });
    if (!arr.length || poolCount(side) + arr.length > XZ.BOX_MAX) return null;
    var added = [];
    var tierOK = XZ.BOX_TIERS.indexOf(tier) >= 0 ? tier : null;
    var fen = (typeof p === 'number' && isFinite(p)) ? p : 0;
    var catName = String(cat || '').trim();
    /* 名字：自己取的优先，没取就用类目名（老口径） */
    var baseName = String(name || '').trim() || catName;
    /* 同批多于一枚时才加序号（一枚就叫「明信片」，两枚才叫「明信片-1/-2」） */
    var multi = arr.length > 1 && !!baseName;
    var used = 0;
    if (multi) {
      XZ.boxPool().forEach(function (it) {
        if (it && (it.name === baseName || String(it.name).indexOf(baseName + '-') === 0)) used++;
      });
    }
    function nameOf(i) {
      if (!baseName) return '';
      return multi ? baseName + '-' + (used + i + 1) : baseName;
    }
    if (mode === 'rand') {
      var flat = [];
      Object.keys(XZ.MERCH_CATS).forEach(function (g) {
        XZ.MERCH_CATS[g].forEach(function (it) { flat.push(it); });
      });
      var tiers = dealTiers(arr.length);
      arr.forEach(function (x, i) {
        var pick = flat[Math.floor(Math.random() * flat.length)];
        var it = XZ.boxAdd({ name: pick[0], k: x.k, in: x.in, own: side, cat: pick[0], p: pick[1], tier: tiers[i] });
        if (it) added.push(it);
      });
    } else if (mode === 'box') {
      /* 整盒：按默认模板顺序摊赏级（一张一枚；同一赏内先来后到，互换无影响） */
      var seq = 0;
      XZ.BOX_KUJI_TEMPLATE.forEach(function (pair) {
        for (var i = 0; i < pair[1] && seq < arr.length; i++) {
          var x = arr[seq];
          var it = XZ.boxAdd({ name: nameOf(seq), k: x.k, in: x.in, own: side, cat: catName, p: fen, tier: pair[0] });
          if (it) added.push(it);
          seq++;
        }
      });
    } else {
      arr.forEach(function (x, i) {
        var it = XZ.boxAdd({
          name: nameOf(i), k: x.k, in: x.in, own: side, cat: catName,
          p: fen,
          tier: tierOK || undefined
        });
        if (it) added.push(it);
      });
    }
    return added;
  };
  XZ.boxSet = function (id, patch) {
    var it = XZ.boxOf(id);
    if (!it || !patch) return;
    if (typeof patch.name === 'string' && patch.name.trim()) it.name = patch.name.trim();
    if (patch.hid !== undefined) it.hid = !!patch.hid;
    if (patch.cat !== undefined) it.cat = String(patch.cat || '');
    if (patch.p !== undefined) it.p = (typeof patch.p === 'number' && isFinite(patch.p) && patch.p > 0) ? Math.floor(patch.p) : 0;
    if (patch.tier !== undefined && XZ.BOX_TIERS.indexOf(patch.tier) >= 0) it.tier = patch.tier;
    /* 票号（2026-11-20）：上架时随机摇；编辑层允许重摇一次 */
    if (typeof patch.no === 'number' && isFinite(patch.no) && patch.no > 0) it.no = Math.floor(patch.no);
    /* 形制（2026-11-20 二版）：''＝退回原图；认 MERCH_SHAPES 里的才写 */
    if (patch.sh !== undefined) {
      var sh = String(patch.sh || '');
      if (!sh || XZ.MERCH_SHAPES.indexOf(sh) >= 0) it.sh = sh;
      if (!it.sh) delete it.sh;
    }
    /* 换图（2026-11-20 抠图去背）：新钥匙/inline 整对换；旧钥匙留给「查看存储」
       的孤儿清理。历史聊天卡带着自己的 m.box，不受影响。 */
    if (patch.k !== undefined) it.k = String(patch.k || '');
    if (patch.in !== undefined) it.in = String(patch.in || '');
    XZ.touch();
  };
  /* 下架一枚：账本与历史卡不动（m.box 自足），idb 字节也不清（历史卡还引用着） */
  XZ.boxDel = function (id) {
    var p = XZ.boxPool();
    for (var i = 0; i < p.length; i++) {
      if (p[i] && p[i].id === id) { p.splice(i, 1); XZ.touch(); return true; }
    }
    return false;
  };

  /* 盒里还剩哪些枚没被拆走（真实一番赏口径：拆一枚少一枚，账本 mine/ta 里
     有记录的就算拆掉了）。tier 给了就只看那个赏级的余量。 */
  XZ.boxAvail = function (own, tier, cid) {
    var g = XZ.boxRoot(cid);
    var p = XZ.boxPool(own).filter(function (it) {
      return it && !g.mine[it.id] && !g.ta[it.id];
    });
    if (XZ.BOX_TIERS.indexOf(tier) >= 0) {
      p = p.filter(function (it) { return it.tier === tier; });
    }
    return p;
  };

  /* 池内均匀随机拆一枚（只在没拆过的余量里随机；tier 给了就只在该赏级里随机，
     指定本身不设保底）。盒拆空了返回 null。 */
  XZ.boxPick = function (own, tier, cid) {
    var p = XZ.boxAvail(own, tier, cid);
    if (!p.length) return null;
    return p[Math.floor(Math.random() * p.length)];
  };

  /* 余额扣款：pay 'me'|'ta' → 这位联系人那本 rpWalletByCid[cid] 的 my|ta（单位分）。
     可透支为负（红包/礼物屋同口径）；0 元不碰账。 */
  function payFen(pay, fen, cid) {
    if (!(fen > 0)) return;
    var w = XZ.rpWallet(cid);
    if (pay === 'ta') w.ta -= fen;
    else w.my -= fen;
    XZ.touch();
  }

  /* ---------- 这一本集邮账（glyphRoot 同手法：懒补厂＋懒重置） ----------
     mine＝我拆到的（TA 的周边）、ta＝TA 拆到的（我的周边）；
     payMe＝我拆 TA 周边时谁付（默认我付）、payTa＝TA 拆我周边时谁付（默认 TA 付）。
     下架的旧键原样留着（历史），统计与册子只按池子枚算。 */
  XZ.boxRoot = function (cid) {
    var c = cid || XZ.contactId();
    var d = XZ.data.boxes || (XZ.data.boxes = {});
    var g = (d[c] && typeof d[c] === 'object') ? d[c] : (d[c] = {});
    if (!g.mine || typeof g.mine !== 'object') g.mine = {};
    if (!g.ta || typeof g.ta !== 'object') g.ta = {};
    if (!Array.isArray(g.log)) g.log = [];
    /* 杂物册（TA 偷偷塞的）：{ 杂物 id: {n, at} }——懒补，旧档零迁移 */
    if (!g.junk || typeof g.junk !== 'object') g.junk = {};
    /* 逛店偏好：收藏、补货提醒与线上购物车都按联系人各一本。 */
    if (!g.fav || typeof g.fav !== 'object') g.fav = {};
    if (!g.alert || typeof g.alert !== 'object') g.alert = {};
    if (!g.cart || typeof g.cart !== 'object') g.cart = {};
    if (!g.storeStock || typeof g.storeStock !== 'object') g.storeStock = {};
    if (!Array.isArray(g.restockQueue)) g.restockQueue = [];
    if (!Array.isArray(g.notices)) g.notices = [];
    if (typeof g.left !== 'number' || !isFinite(g.left) || g.left < 0) g.left = XZ.BOX_DAILY;
    if (typeof g.spent !== 'number' || !isFinite(g.spent)) g.spent = 0;
    if (g.payMe !== 'ta') g.payMe = 'me';
    /* TA 拆我的周边只花 TA 自己的余额（2026-11-19 用户口径）；旧档的 'me' 一并纠正 */
    g.payTa = 'ta';
    var today = new Date().toDateString();
    if (g.day !== today) { g.day = today; g.left = XZ.BOX_DAILY; }
    if (typeof g.nextAt !== 'number' || !isFinite(g.nextAt))
      g.nextAt = Date.now() + GAP_SEED_MIN + Math.random() * (GAP_SEED_MAX - GAP_SEED_MIN);
    else if (g.nextAt > Date.now() + XZ.boxGapCfg(cid).max * 60000)
      g.nextAt = Date.now() + boxGap(cid);
    return g;
  };

  function boxLog(g, who, id, dup) {
    g.log.unshift({ t: Date.now(), who: who, id: id, dup: dup });
    if (g.log.length > 200) g.log.splice(200);
  }

  /* 票根号：优先用上架时摇好的 no（随机、稳定）；旧档没有才退回池内序号。
     卡片存下 no，枚后来下架了历史卡也还印得出来。 */
  function poolNo(own, id) {
    var p = XZ.boxPool(own);
    for (var i = 0; i < p.length; i++) if (p[i] && p[i].id === id) return p[i].no || (i + 1);
    return 0;
  }
  /* 抽一枚的纯账：查额度、抽余量、扣款、记账，返回 last（不落聊天）。
     额度不够／盒里没货返回 null。tier 已归一化过。
     价按付款形式取（boxPayCfg）：'draw'＝那枚的价（原状）；'pre'＝单抽价一口价。
     last.p 落的是实付价，卡、门铃句与 g.spent 全按它算。 */
  function drawOne(g, t, pay, cid) {
    if (g.left <= 0) return null;
    var it = XZ.boxPick('ta', t);
    if (!it) return null;
    g.left--;
    g.payMe = (pay === 'ta') ? 'ta' : 'me';
    var cfg = XZ.boxPayCfg();
    var fen = (cfg.mode === 'pre') ? cfg.fen : (it.p || 0);
    var fee = t ? XZ.boxTierFee(fen, t) : 0;
    payFen(g.payMe, fen + fee, cid);
    g.spent = (g.spent || 0) + fen + fee;
    var dup = !!(g.mine[it.id] || g.ta[it.id]);
    g.mine[it.id] = (g.mine[it.id] || 0) + 1;
    boxLog(g, 'me', it.id, dup);
    g.last = { id: it.id, no: poolNo('ta', it.id), name: it.name, k: it.k, in: it.in, hid: it.hid, dup: dup, t: Date.now(), who: 'me', cat: it.cat, p: fen, tier: it.tier, fee: fee, pay: g.payMe, sh: it.sh || '' };
    return g.last;
  }
  function boxOf(last) {
    return { id: last.id, no: last.no, name: last.name, k: last.k, in: last.in, hid: last.hid, own: 'ta', cat: last.cat, p: last.p, tier: last.tier, fee: last.fee, dup: last.dup, pay: last.pay, sh: last.sh || '' };
  }

  /* 盒里的意外：真实拆中之后掷一次签（单抽/连抽都只掷一次）。
     返回 'junk' | 'double' | ''。
     · junk：摸出一件 TA 偷偷塞进来的杂物（进杂物册，落一张杂物卡）
     · double：机器卡壳，这一枚吐双份（册子里那枚计数 +1）
     两样都不占额度、不扣钱、不动真实拆到的那一枚。 */
  XZ.boxAnomaly = function (cid, last) {
    var c = cid || XZ.contactId();
    var cfg = XZ.boxJunkCfg();
    if (!cfg.on || !cfg.pct || !last) return '';
    if (Math.random() * 100 >= cfg.pct) return '';
    var g = XZ.boxRoot(c);
    var r = Math.random() * 100;
    if (r < 74) {
      var fresh = XZ.BOX_JUNK.filter(function (j) { return !g.junk[j.id]; });
      var src = fresh.length ? fresh : XZ.BOX_JUNK;
      var j = src[Math.floor(Math.random() * src.length)];
      if (!j) return '';
      var rec = g.junk[j.id] || (g.junk[j.id] = { n: 0, at: 0 });
      rec.n = (rec.n || 0) + 1;
      if (!rec.at) rec.at = Date.now();
      XZ.push('system', XZ.ta('拆到盒底，摸出一件不属于周边的玩意儿——「' + j.n + '」。是 TA 偷偷塞进来的', c), null, c);
      XZ.push('ta', XZ.ta(j.note, c), {
        kind: 'junk', junk: { id: j.id, n: j.n, em: j.em, note: j.note }
      }, c);
      return 'junk';
    }
    g.mine[last.id] = (g.mine[last.id] || 0) + 1;
    boxLog(g, 'me', last.id, true);
    XZ.push('system', XZ.ta('盒子卡了一下，这一枚吐出了双份——「' + last.name + '」多了一枚，册子里叠成 ×' + g.mine[last.id], c), null, c);
    return 'double';
  };
  /* 单枚的门铃文案。withLast＝这句要不要带「最后一枚/整盒拆完」的收尾
     （连抽由汇总句统一说，卡片就不重复了）。 */
  function oneText(c, last, t, withLast) {
    var text = (t ? '指定' + XZ.tierName(t) + '，从 TA 的周边架拆走一枚「' + last.name + '」'
      : (last.tier === 'FIN' ? '拆出了最终赏「' + last.name + '」'
        : '从 TA 的周边架拆走一枚' + (last.tier ? XZ.tierName(last.tier) : '周边') + '「' + last.name + '」'));
    if (withLast && XZ.boxAvail('ta', null, c).length === 0) text += '，这是这一盒的最后一枚——整盒拆完了';
    if ((last.p || 0) + (last.fee || 0) > 0) {
      text += '，花了 ' + XZ.rpFen(last.p + last.fee) + (last.pay === 'ta' ? '（账记在 TA 那边）' : '') +
        (last.fee > 0 ? '（含指定费 ' + XZ.rpFen(last.fee) + '）' : '');
    }
    return text;
  }
  /* 整盒拆完的战果卡：这一盒收齐了哪几赏、几枚隐藏、一共花了多少。
     落完把本盒花费归零（下次上新从头记）。 */
  function pushSum(c, g) {
    var p = XZ.boxPool('ta');
    var by = {}, hid = 0;
    p.forEach(function (it) {
      if (!it) return;
      by[it.tier] = (by[it.tier] || 0) + 1;
      if (it.hid) hid++;
    });
    if (!p.length) return;
    var spent = g.spent || 0;
    var parts = XZ.BOX_TIERS.filter(function (t) { return by[t] > 0; }).map(function (t) {
      return XZ.tierName(t) + ' ' + by[t];
    }).join(' · ');
    var text = '这一盒拆完了——' + p.length + ' 枚全收：' + parts +
      (hid ? '，隐藏款 ' + hid + ' 枚' : '') +
      (spent > 0 ? '，一共花了 ' + XZ.rpFen(spent) : '');
    XZ.push('system', XZ.ta(text, c), null, c);
    XZ.push('me', text, { kind: 'boxsum', box: { sum: true, n: p.length, by: by, hid: hid, spent: spent } }, c);
    g.spent = 0;
  }

  /* 我拆一枚 TA 的周边：额度不够返回 null（页面自己给话）。
     pay＝付款方（'me'|'ta'，取页面 toggle，落到 g.payMe）；tier＝指定赏级
     （'A'|'B'|'C' 或空＝全随机）。指定要多付指定费（常规赏 50%、最终赏 200%），
     与枚价一起从对应钱包扣（可透支）；0 元枚免费指定。
     重复＝这本合册里已经有了，叠一枚计数。拆中落聊天：门铃＋周边卡＋TA 可能搭话。 */
  XZ.boxDraw = function (cid, pay, tier) {
    var c = cid || XZ.contactId();
    var g = XZ.boxRoot(c);
    var t = XZ.BOX_TIERS.indexOf(tier) >= 0 ? tier : null;
    var last = drawOne(g, t, pay, c);
    if (!last) return null;
    var text = oneText(c, last, t, true);
    XZ.push('system', XZ.ta(text, c), null, c);
    XZ.push('me', text, { kind: 'box', box: boxOf(last) }, c);
    /* TA 搭话：隐藏款必说、普通款按概率（词走 XZ.pick('main')，池空不说） */
    if (last.hid || Math.random() * 100 < XZ.BOX_TA_SAY_PCT) {
      var say = XZ.pick('main');
      if (say) XZ.push('ta', say, null, c);
    }
    /* 盒里的意外：落在真实卡之后、整盒战果之前 */
    XZ.boxAnomaly(c, last);
    if (XZ.boxAvail('ta', null, c).length === 0) pushSum(c, g);
    XZ.touch();
    return g.last;
  };

  /* 连抽：一次拆 2~5 枚（真实一番赏连抽同款），每枚仍不重复、各扣各的额度与钱；
     抽中最终赏自动停（别再放过压轴）；余量或额度不够就有几枚拆几枚。
     落一条汇总门铃 ＋ 每枚一张周边卡；整盒见底照落战果卡。 */
  XZ.boxDrawMany = function (cid, pay, tier, n) {
    var c = cid || XZ.contactId();
    var g = XZ.boxRoot(c);
    var want = Math.max(1, Math.min(5, Math.floor(n) || 1));
    var t = XZ.BOX_TIERS.indexOf(tier) >= 0 ? tier : null;
    var got = [], total = 0, stop = '';
    for (var i = 0; i < want; i++) {
      var last = drawOne(g, t, pay, c);
      if (!last) { stop = got.length ? 'empty' : 'none'; break; }
      got.push(last);
      total += (last.p || 0) + (last.fee || 0);
      if (last.tier === 'FIN') { stop = 'fin'; break; }
    }
    if (!got.length) return null;
    var names = got.map(function (l) {
      return (l.tier ? XZ.tierName(l.tier) : '') + '「' + l.name + '」';
    }).join('、');
    var head = (t ? '指定' + XZ.tierName(t) + '，' : '') + '连拆 ' + got.length + ' 枚：' + names;
    if (total > 0) head += '，一共花了 ' + XZ.rpFen(total) + (g.payMe === 'ta' ? '（账记在 TA 那边）' : '');
    if (stop === 'fin') head += '——拆到最终赏就停了';
    else if (XZ.boxAvail('ta', null, c).length === 0) head += '——整盒拆完了';
    XZ.push('system', XZ.ta(head, c), null, c);
    got.forEach(function (l) {
      XZ.push('me', oneText(c, l, t, false), { kind: 'box', box: boxOf(l) }, c);
    });
    var hi = got.some(function (l) { return l.hid || l.tier === 'FIN'; });
    if (hi || Math.random() * 100 < XZ.BOX_TA_SAY_PCT) {
      var say = XZ.pick('main');
      if (say) XZ.push('ta', say, null, c);
    }
    /* 连抽也只掷一次意外：吐双份时从这一批里随便挑一枚叠上 */
    XZ.boxAnomaly(c, got[Math.floor(Math.random() * got.length)]);
    if (XZ.boxAvail('ta', null, c).length === 0) pushSum(c, g);
    XZ.touch();
    return { got: got, total: total, stop: stop };
  };

  /* 端盒（2026-11-21，查资料回填：真吃谷玩法——整盒包圆，不赌了）：
     把 TA 这盒**剩下的全部**一次拆走，照价付款（draw 模式按枚价、pre 模式按单抽价），
     **不走每日额度**——额度管的是「抽」的节奏，端盒是「直接全要」的另一条路。
     每枚仍不重复、各落各的卡（oneText），落地后照常掷一次盒里的意外、整盒见底落战果卡。
     盒空返回 null（页面不给按）。pay 取 g.payMe 同款 toggle。 */
  XZ.boxBuyAll = function (cid, pay) {
    var c = cid || XZ.contactId();
    var g = XZ.boxRoot(c);
    var avail = XZ.boxAvail('ta');
    if (!avail.length) return null;
    g.payMe = (pay === 'ta') ? 'ta' : 'me';
    var cfg = XZ.boxPayCfg();
    var got = [], total = 0;
    avail.forEach(function (it) {
      var fen = (cfg.mode === 'pre') ? cfg.fen : (it.p || 0);
      payFen(g.payMe, fen, c);
      total += fen;
      var dup = !!(g.mine[it.id] || g.ta[it.id]);
      g.mine[it.id] = (g.mine[it.id] || 0) + 1;
      boxLog(g, 'me', it.id, dup);
      got.push({ id: it.id, no: poolNo('ta', it.id), name: it.name, k: it.k, in: it.in, hid: it.hid, dup: dup, t: Date.now(), who: 'me', cat: it.cat, p: fen, tier: it.tier, fee: 0, pay: g.payMe, sh: it.sh || '' });
    });
    var head = '端盒——把剩下的 ' + got.length + ' 枚整盒搬走了' +
      (total > 0 ? '，一共花了 ' + XZ.rpFen(total) + (g.payMe === 'ta' ? '（账记在 TA 那边）' : '') : '，这一盒本来免费');
    XZ.push('system', XZ.ta(head, c), null, c);
    got.forEach(function (l) {
      g.last = l;
      XZ.push('me', oneText(c, l, null, false), { kind: 'box', box: boxOf(l) }, c);
    });
    XZ.boxAnomaly(c, got[Math.floor(Math.random() * got.length)]);
    pushSum(c, g);
    XZ.touch();
    return { got: got, total: total };
  };

  /* TA 拆一枚我的周边（只由 boxTick 到点调；页面不直接调）：
     池子空返回 null（钟照排，人没东西可拆）。
     只花 TA 自己的余额（2026-11-19 用户口径：不能让我替 TA 付）。 */
  XZ.boxTaDraw = function (cid) {
    var c = cid || XZ.contactId();
    var g = XZ.boxRoot(c);
    var it = XZ.boxPick('me');
    if (!it) return null;
    /* 付款形式同我拆这一侧：'pre' 一抽一口价（单抽价），'draw' 按那枚的价（原状） */
    var cfg = XZ.boxPayCfg();
    var fen = (cfg.mode === 'pre') ? cfg.fen : (it.p || 0);
    payFen('ta', fen, c);
    var dup = !!(g.mine[it.id] || g.ta[it.id]);
    var mode = (Math.random() * 100 < XZ.BOX_STRAY_PCT) ? 'stray' : 'will';
    g.ta[it.id] = (g.ta[it.id] || 0) + 1;
    boxLog(g, 'ta', it.id, dup);
    g.last = { id: it.id, no: poolNo('me', it.id), name: it.name, k: it.k, in: it.in, hid: it.hid, dup: dup, t: Date.now(), who: 'ta', mode: mode, cat: it.cat, p: fen, tier: it.tier, pay: 'ta' };
    return { it: it, last: g.last };
  };

  /* 门铃句（TA 拆我的周边）：主语是 TA，动作是「抽到」，不是「拆走」；
     钱只说一句「用他的余额付了」，不再用「自己」——在聊天里分不清是谁。
     0 元＝免费带走；拆中最终赏或整盒见底另有说法。 */
  function taBell(last, it, cid, boxEmpty) {
    var fen = last.p || 0;
    var tn = it.tier ? XZ.tierName(it.tier) : '';
    var verb;
    if (it.tier === 'FIN') verb = 'TA 在你的周边架抽到了最终赏「' + it.name + '」';
    else if (last.mode === 'stray') verb = 'TA 路过你的周边架，顺手抽走了一枚' + (tn ? ' ' + tn : '') + '「' + it.name + '」';
    else if (it.hid) verb = 'TA 在你的周边架抽到了隐藏款「' + it.name + '」';
    else verb = 'TA 从你的周边架抽到一枚' + (tn ? ' ' + tn : '') + '「' + it.name + '」';
    if (boxEmpty) verb += '——这一盒抽完了';
    if (fen > 0) verb += '，用他的余额付了 ' + XZ.rpFen(fen);
    else verb += '，免费带走';
    return XZ.ta(verb, cid);
  }

  /* 落卡的说明（我拆 TA 周边两档 × 重复 ＋ TA 拆我周边两档 × 重复）：
     聊天卡卡尾与通知正文共用这一处，页面不许另写一套。 */
  XZ.boxNote = function (bx) {
    if (bx && bx.own === 'ta') {
      if (bx.hid) return bx.dup ? '隐藏款又拆中一次——这回叠着收' : '从 TA 的架上拆出了隐藏款！';
      return bx.dup ? '从 TA 的架上又拆出它——看来命里带它' : '从 TA 的架上拆出来的这一枚';
    }
    if (bx.mode === 'stray')
      return bx.dup ? '路过没忍住，抽出来又是一枚重复的'
        : '路过没忍住，随手抽的这一枚';
    return bx.dup ? '特意来抽的那一枚，拆开又是它——那就再集一枚'
      : '特意来你的周边架抽到的这一枚';
  };

  /* 到点来周边架拆一枚（挂 app.js 的 30 秒钟，glyphTick 同一族「到点兑现」制）：
     过点只拆一枚再重排；池子空只重排不落卡。 */
  XZ.boxTick = function () {
    var cs = (XZ.data.contacts && XZ.data.contacts.length)
      ? XZ.data.contacts : [{ id: 'c0' }];
    cs.forEach(function (c) {
      if (!c || !c.id) return;
      if (!XZ.permOn('box', c.id)) return;
      var g = XZ.boxRoot(c.id);
      if (Date.now() < g.nextAt) return;
      /* 夜间免打扰（2026-11-20）：夜里 TA 不来拆盲盒——到点让过去，钟往后排，不补拆。 */
      if (XZ.nightOn && XZ.nightOn()) { g.nextAt = Date.now() + boxGap(c.id); return; }
      g.nextAt = Date.now() + boxGap(c.id);
      var r = XZ.boxTaDraw(c.id);
      if (!r) return;
      var it = r.it, last = r.last;
      var text = taBell(last, it, c.id, XZ.boxAvail('me', null, c.id).length === 0);
      /* 先落一行 system 门铃、再落一张周边卡（glyphTick 同款：卡是盒、行是门铃） */
      XZ.push('system', text, null, c.id);
      XZ.push('ta', text, {
        kind: 'box',
        box: { id: it.id, name: it.name, k: it.k, in: it.in, hid: it.hid, own: 'me', cat: it.cat, p: last.p, tier: it.tier, dup: last.dup, mode: last.mode, pay: last.pay, sh: it.sh || '' }
      }, c.id);
      /* 隐藏款落地 TA 另激动一句：词永远走 XZ.pick('main')（池空不说） */
      if (it.hid) {
        var say = XZ.pick('main', c.id, c.id);
        if (say) XZ.push('ta', say, null, c.id);
      }
      XZ.touch();
      var o = {
        title: XZ.contactName(c.id),
        body: text,
        src: 'chat',
        uid: 'chat:' + c.id,
        cid: c.id,
        action: function () { XZ.notify.openChat(c.id); }
      };
      if (XZ.view === 'chuanxun') XZ.notifyFor('chuanxun', o);
      else XZ.notify.send(o);
    });
  };

  /* 催我上架（2026-11-19）：隔一阵提醒你给「我的周边」补几枚。
     默认 8~48 小时一钟；首次进站只排一首快钟、不立刻催（glyphTick 同口径）。
     只在架上空的时候催（我的周边不足 3 枚）。形式读 settings.urgeMode：
     off / page / chat / both，默认 page（页内提示条，见 view-box.js）。 */
  var URGE_SEED_MIN = 20 * 60000, URGE_SEED_MAX = 90 * 60000;
  function urgeGap() { return (8 + Math.random() * 40) * 3600000; }
  function urgeDayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  XZ.boxUrgeTick = function () {
    var cid = (XZ.data.contacts && XZ.data.contacts[0] && XZ.data.contacts[0].id) || 'c0';
    var s = XZ.behaviorOf(cid);
    var mode = s.urgeMode || 'page';
    if (mode === 'off') return;
    /* 跟「TA 来抽你的周边」总开关联动：这个行为关着，就别再催人补货。 */
    if (!XZ.permOn('box', cid)) return;
    var now = Date.now();
    if (!s.urgeNextAt) {
      s.urgeNextAt = now + URGE_SEED_MIN + Math.random() * (URGE_SEED_MAX - URGE_SEED_MIN);
      XZ.save();
      return;
    }
    if (now < s.urgeNextAt) return;
    /* 夜间免打扰（2026-11-20）：夜里不来催——钟往后排，不亮条也不落聊天。 */
    if (XZ.nightOn && XZ.nightOn()) { s.urgeNextAt = now + urgeGap(); XZ.save(); return; }
    s.urgeNextAt = now + urgeGap();
    /* 架上有货就不催：3 枚及以上 TA 自己会挑。 */
    if (XZ.boxAvail('me', null, cid).length >= 3) { XZ.save(); return; }
    var changed = false;
    if (mode === 'page' || mode === 'both') {
      /* 今天已经点过「知道了」就只换钟，不再亮条。 */
      s.urgeAt = s.urgeSeen !== urgeDayKey() ? now : 0;
      if (s.urgeAt) changed = true;
    }
    if (mode === 'chat' || mode === 'both') {
      /* 只落一条系统叙述行：聊天档不再另发一条 TA 气泡——
         同一句话发两遍会重影，且功能写死的话不冒充字卡库里的 TA 原话。 */
      var text = XZ.ta('来看了眼你的周边架，说架上有点空，想看你再摆几枚', cid);
      XZ.push('system', text, null, cid);
      changed = true;
    }
    if (changed) XZ.touch(); else XZ.save();
  };

  /* 这一本合册的统计（区头总览条用）：own 给了就只算那个池。
     「收了」＝我或 TA 拆到过都算，隐藏款只数抽中的那几枚。 */
  XZ.boxStatsOf = function (cid, own) {
    var g = XZ.boxRoot(cid);
    var p = XZ.boxPool(own);
    var got = 0, hid = 0, hidGot = 0;
    p.forEach(function (it) {
      if (!it) return;
      if (it.hid) hid++;
      if (g.mine[it.id] || g.ta[it.id]) {
        got++;
        if (it.hid) hidGot++;
      }
    });
    return { got: got, total: p.length, hid: hid, hidGot: hidGot };
  };

  /* 整盒改价：这一池所有枚一起改（只动价，名字/赏级/隐藏不动）。
     byCat＝按每枚自己的类目默认价套；否则统一改成 fen。返回改了几枚。 */
  XZ.boxReprice = function (own, fen, byCat) {
    var p = XZ.boxPool(own), n = 0;
    p.forEach(function (it) {
      if (!it) return;
      var v = byCat ? XZ.merchPriceOf(it.cat) : fen;
      it.p = (typeof v === 'number' && isFinite(v) && v > 0) ? Math.floor(v) : 0;
      n++;
    });
    if (n) XZ.touch();
    return n;
  };

  /* 往盒（跨盒收集册）：重开时把这一盒压成一页存档。
     存的是「这一盒」的账面：总枚数、拆了几枚、各赏拆到的分布、隐藏几枚、
     这一盒花了多少（只算我拆 TA 那本账，TA 拆的不动我的钱）。
     新页在前，最多留 30 页；存 data.boxArchive（load 白名单里有）。 */
  XZ.boxArch = function () {
    if (!Array.isArray(XZ.data.boxArchive)) XZ.data.boxArchive = [];
    return XZ.data.boxArchive;
  };
  function archPush(own, ids, n) {
    var by = {}, got = 0, hidGot = 0, spent = 0;
    var all = XZ.boxPool();
    var d = XZ.data.boxes || {};
    Object.keys(ids).forEach(function (id) {
      var it = null;
      for (var i = 0; i < all.length; i++) if (all[i] && all[i].id === id) { it = all[i]; break; }
      if (!it) return;
      var seen = false;
      Object.keys(d).forEach(function (cid) {
        var g = d[cid];
        if (g && ((g.mine && g.mine[id]) || (g.ta && g.ta[id]))) seen = true;
      });
      if (!seen) return;
      got++;
      if (it.hid) hidGot++;
      by[it.tier] = (by[it.tier] || 0) + 1;
    });
    Object.keys(d).forEach(function (cid) {
      var g = d[cid];
      if (g && typeof g.spent === 'number' && isFinite(g.spent)) spent += g.spent;
    });
    if (!got) return;   // 一枚都没拆过就重开：不留空页
    XZ.boxArch().unshift({
      at: Date.now(),
      own: own,
      n: n,
      got: got,
      by: by,
      hid: hidGot,
      spent: own === 'ta' ? spent : 0
    });
    if (XZ.data.boxArchive.length > 30) XZ.data.boxArchive.splice(30);
  }

  /* 重开一盒：把这个池的枚全部下架（图字节不清——历史聊天卡还引用着），
     并把**所有联系人**账本里这批枚的已拆记录一并抹掉（新盒新账，收集数归零）；
     log 流水保留（历史可查），额度／钱包／TA 的到点钟都不动。
     返回清掉的枚数。 */
  XZ.boxReset = function (own) {
    var side = (own === 'ta') ? 'ta' : 'me';
    var ids = {};
    var kept = [];
    XZ.boxPool().forEach(function (it) {
      if (it && it.own === side) ids[it.id] = 1;
      else kept.push(it);
    });
    var n = Object.keys(ids).length;
    if (!n) return 0;
    archPush(side, ids, n);
    XZ.data.boxPool = kept;
    var d = XZ.data.boxes;
    if (d) {
      Object.keys(d).forEach(function (cid) {
        var g = d[cid];
        if (!g) return;
        Object.keys(ids).forEach(function (id) {
          if (g.mine) delete g.mine[id];
          if (g.ta) delete g.ta[id];
        });
        /* 这一盒的花费也归零（新盒新账，战果卡从零起算） */
        if (side === 'ta') g.spent = 0;
      });
    }
    XZ.touch();
    return n;
  };
  /* ---------- 周边四渠道（2026-11-21，用户口径）----------
     用户原话：「就是需要按 逛周边店 抽赏 线上购买 定制 4种情况分开，
     要知道设计就是一个普通吃谷人会做的；联系人是用户喜欢的角色，
     同样，用户是联系人喜欢的角色。」
     一个普通吃谷人入手谷子就这四条路，四条各是各的脾气：
     · **逛周边店**：线下店里现货，看见什么拿什么——确定性，付钱就走。
     · **抽赏**：一番赏——赌，赏级随机、拆一枚少一枚（上面 boxDraw/boxTaDraw 那套）。
     · **线上购买**：网上下单——付钱在先、货在后，等快递到再拆。
     · **定制**：找店家订做——给要求、付制作费（默认价 ×2），等工期，一件一件来。
     双向都成立：我收 TA 的谷子（我是 TA 的粉丝），TA 收我的谷子（TA 是我的粉丝）。
     店/网上目录是同一份「单品类型」，谁买决定印的是谁。

     数据：收到的谷子落 `g.bought` 一本小票账（by:'me'|'ta' ＋ src:'store'|'online'|'custom'），
     在途的落 `g.orders`（下单→到货→拆开）。都挂在 data.boxes[cid] 这一格上，
     boxes 在 XZ.load 白名单里——不另开桶。
     ⚠ 用词：店＝「买/挑」，网上＝「下单/包裹/拆开」，定制＝「订做/做好了」，
       抽赏＝「拆/抽」——四条路各说各的话，别混。
     ⚠ 硬隔离不变：店/网上目录与 XZ.pool / cardCount 永不相干。 */

  XZ.SHOP_KEEP = 60;                    /* 小票留档上限（四渠道共用一本账） */
  XZ.SHOP_GAP_H = [6, 16];              /* TA 两次逛店之间（小时） */
  XZ.SHOP_SEED_MIN = [30, 90];          /* 首次进站快钟（分钟）：先排期，不立刻买 */
  /* 线上：付钱在先、货在后。发货到拆包 25~70 分钟（压过的时间刻度，boxTick 同族）。
     预定款（限时受注/预售）另有一档：付了款要等做货，3~5 小时后才发货。 */
  XZ.ONLINE_SHIP_MIN = [25, 70];
  XZ.ONLINE_PRE_MIN = [180, 300];
  XZ.ONLINE_GAP_H = [8, 20];            /* TA 两次网购之间（小时） */
  XZ.ONLINE_SEED_MIN = [40, 90];
  /* 定制：给要求、付制作费、等工期。90~240 分钟出成品。 */
  XZ.CUSTOM_MAKE_MIN = [90, 240];
  XZ.CUSTOM_GAP_H = [26, 60];           /* TA 两次定制之间（小时）——一件一件来，最稀罕 */
  XZ.CUSTOM_SEED_MIN = [60, 120];

  /* 店池：id／n 名字／cat 类目（价与形制都按类目走）／p 分／em 字印／note TA 的话。
     价照 XZ.MERCH_CATS 的默认价，别在这里另定一套物价。
     note 是 TA 的声音（TA 收到这件「你的谷子」时写在卡上的那句）——只画在 TA 那侧的卡上。 */
  XZ.SHOP_GOODS = [
    { id: 'stand',  n: '亚克力立牌',       cat: '亚克力立牌',       p: 2500, em: '牌', a: 'stand', note: '摆在桌角，灯一照就好看。' },
    { id: 'swing',  n: '亚克力摇摇乐',     cat: '亚克力摇摇乐',     p: 3000, em: '摇', a: 'swing', note: '推一下会晃很久，开会的时候手就没停过。' },
    { id: 'lamp',   n: '纸雕灯',           cat: '纸雕灯',           p: 4500, em: '灯', a: 'lamp', note: '晚上只开这一盏，屋子一下就安静了。' },
    { id: 'charm',  n: '亚克力挂件',       cat: '亚克力挂件',       p: 1500, em: '挂', a: 'charm', note: '挂在包上，走路一晃一晃的。' },
    { id: 'sflow',  n: '流沙亚克力挂件',   cat: '流沙亚克力挂件',   p: 2200, em: '沙', a: 'sflow', note: '摇一摇会下雪。走神的时候就摇两下。' },
    { id: 'metal',  n: '金属挂件',         cat: '金属挂件',         p: 1800, em: '金', a: 'metal', note: '比图上小一圈，反而更好看。' },
    { id: 'clip',   n: '亚克力夹子',       cat: '亚克力夹子',       p: 1200, em: '夹', a: 'clip', note: '夹在书里当书签，被同事笑了半天。' },
    { id: 'masse',  n: '流沙麻将',         cat: '流沙麻将',         p: 2200, em: '麻', a: 'masse', note: '翻过来细沙会流，能看半天。' },
    { id: 'shikishi', n: 'PET 色纸',       cat: 'PET色纸',          p: 1200, em: '纸', a: 'shikishi', note: '纸太好看了，到现在还没舍得拆封。' },
    { id: 'post',   n: '明信片',           cat: '明信片',           p: 500,  em: '片', a: 'post', note: '买了两张，一张留着，一张想寄出去。' },
    { id: 'instax', n: '拍立得',           cat: '拍立得',           p: 1200, em: '拍', a: 'instax', note: '白边框那张，烫金的字，先收着。' },
    { id: 'laser',  n: '镭射票',           cat: '镭射票',           p: 1500, em: '票', a: 'laser', note: '斜过来一晃，金的会流动。' },
    { id: 'guka',   n: '咕卡',             cat: '咕卡',             p: 1000, em: '咕', a: 'guka', note: '自己咕的，挂痛包上正合适。' },
    { id: 'sticker', n: 'Q 版贴纸',        cat: 'Q版贴纸',          p: 800,  em: '贴', a: 'sticker', note: '贴了一张在电脑上，剩下的收着。' },
    { id: 'film',   n: '胶片卡套组',       cat: '胶片卡套组',       p: 1500, em: '胶', a: 'film', note: '对着灯看才有那种颜色，白天看不出好。' },
    { id: 'stamp',  n: '亚克力印章',       cat: '亚克力印章',       p: 2000, em: '印', a: 'stamp', note: '盖在便签上，感觉自己像在认真办公。' },
    { id: 'magnet', n: '流沙冰箱贴',       cat: '流沙冰箱贴',       p: 1800, em: '冰', a: 'crystal', note: '冰箱上已经四枚了，你说是不是有点多。' },
    { id: 'parfum', n: '香水',             cat: '香水',             p: 5900, em: '香', a: 'parfum', note: '柜姐说这批就剩最后一瓶，我就拿了。' },
    { id: 'bag',    n: '单肩包',           cat: '单肩包',           p: 4500, em: '包', a: 'bag', note: '帆布的，装得下电脑和一堆没用的东西。' },
    { id: 'doll',   n: 'Q 版娃娃',         cat: 'Q版娃娃',          p: 6900, em: '娃', a: 'doll', note: '排队排了四十分钟。值。' },
    { id: 'plushk', n: '大头系列毛绒挂件', cat: '大头系列毛绒挂件', p: 3900, em: '绒', a: 'plushk', note: '捏起来手感太好，捏了一路。' },
    { id: 'plush',  n: '毛绒玩偶',         cat: '毛绒玩偶',         p: 8800, em: '偶', a: 'plush', note: '抱着睡了两晚，比枕头好使。' }
  ];
  /* 网店目录（线上购买渠道）：与店池同一份「单品类型」口径——名字/价/字印/note 同款，
     谁下单决定印的是谁。ol-only 的几件标 ol:1（页面上挂「线上限定」小签）。
     ⚠ 网店不是店池的复制粘贴：少了沐浴露/香水这类「要试了才买」的实物，
        多了两件 ol-only（徽章、软磁书签）。 */
  XZ.ONLINE_GOODS = [
    { id: 'ol-badge',  n: '58mm 徽章',        cat: '58MM徽章',    p: 800,  em: '章', a: 'badge', ol: 1, note: '线上限定的那版，跑了两家店都没货，网上才蹲到。' },
    { id: 'ol-stand',  n: '亚克力立牌',       cat: '亚克力立牌',  p: 2500, em: '牌', a: 'stand', note: '图片和实物一模一样，没有色差。放心拍。' },
    { id: 'ol-charm',  n: '亚克力挂件',       cat: '亚克力挂件',  p: 1500, em: '挂', a: 'charm', note: '包装得很好，拆了半天。' },
    { id: 'ol-shiki',  n: 'PET 色纸',         cat: 'PET色纸',     p: 1200, em: '纸', a: 'shikishi', note: '店家还多送了一张小卡。' },
    { id: 'ol-stick',  n: 'Q 版贴纸',         cat: 'Q版贴纸',     p: 800,  em: '贴', a: 'sticker', note: '贴纸到了就先贴了一张在手机壳上。' },
    { id: 'ol-magnet', n: '流沙冰箱贴',       cat: '流沙冰箱贴',  p: 1800, em: '冰', a: 'crystal', note: '快递盒上写了易碎，拆的时候轻了好多。' },
    { id: 'ol-lamp',   n: '纸雕灯',           cat: '纸雕灯',      p: 4500, em: '灯', a: 'lamp', note: '晚上通电那一下，值回全部运费。' },
    { id: 'ol-plushk', n: '大头系列毛绒挂件', cat: '大头系列毛绒挂件', p: 3900, em: '绒', a: 'plushk', note: '比想象的还软。抱住了。' },
    { id: 'ol-doll',   n: 'Q 版娃娃',         cat: 'Q版娃娃',     p: 6900, em: '娃', a: 'doll', pre: 1, note: '预售等了那么久，到手那刻全值了。' },
    { id: 'ol-bookmk', n: '软磁书签',         cat: '软磁书签套组', p: 1800, em: '签', a: 'bookmk', ol: 1, note: '夹在正在看的那本里，正好。' }
  ];
  /* 定制品类（定制渠道）：制作费＝该类目默认价 ×2（定制溢价，向下那枚整数不用算——
     全是分）。em 是成品上的字印。 */
  XZ.CUSTOM_CATS = [
    { cat: '亚克力立牌', em: '牌', a: 'stand' },
    { cat: '徽章',       em: '章', a: 'badge' },
    { cat: '亚克力挂件', em: '挂', a: 'charm' },
    { cat: 'PET色纸',    em: '纸', a: 'shikishi' },
    { cat: 'Q版贴纸',    em: '贴', a: 'sticker' },
    { cat: 'Q版娃娃',    em: '娃', a: 'doll' }
  ];
  XZ.CUSTOM_FEE_PCT = 200;
  XZ.customFeeOf = function (cat) {
    return Math.ceil((XZ.merchPriceOf(cat) || 0) * XZ.CUSTOM_FEE_PCT / 100);
  };
  /* TA 的定制要求池（TA 订做「我的谷子」时写在单子上的话）——TA 的声音，走 XZ.ta。 */
  XZ.TA_CUSTOM_SPECS = [
    '想要一枚刻着我给你起的小名的',
    '印一句「今天也要好好的」，我要带出门',
    '做成冬天那身衣服的样子',
    '想要一个抱着能睡的',
    '把那天笑起来的表情做上去',
    '背面刻上我们认识的日子',
    '要最小的那号，能挂在钥匙上',
    '做成小夜灯，一关灯就能看见'
  ];
  /* 店里的补货池（现货之外，隔一阵上「本期限定」——真谷子店「现货售罄→补货」的节奏）。
     六件都是 MERCH_CATS 里已有的单品（价照类目表），图各画各的。 */
  XZ.STORE_MORE = [
    { id: 'st-ear',    n: '耳夹',             cat: '耳夹',             p: 1500, em: '耳', a: 'ear',    note: '夹耳垂那种，不疼，就是取下来的时候要小心。' },
    { id: 'st-ring',   n: '戒指',             cat: '戒指',             p: 1900, em: '戒', a: 'ring',   note: '尺寸刚好，像是量过一样。' },
    { id: 'st-neck',   n: '项链',             cat: '项链',             p: 2900, em: '链', a: 'neck',   note: '链子很细，坠子是那颗星。' },
    { id: 'st-brace',  n: '手链',             cat: '手链',             p: 2500, em: '链', a: 'brace',  note: '一颗珠一颗珠串的，摇起来有声音。' },
    { id: 'st-beret',  n: '贝雷帽',           cat: '贝雷帽',           p: 3900, em: '帽', a: 'beret',  note: '戴上像去上学，很衬那身衣服。' },
    { id: 'st-umb',    n: '八股彩胶晴雨伞',   cat: '八股彩胶晴雨伞',   p: 3500, em: '伞', a: 'umb',    note: '伞面上印着那片天，下雨也愿意走。' }
  ];
  XZ.goodsOf = function (gid) {
    var i, a = XZ.SHOP_GOODS, b = XZ.ONLINE_GOODS, c = XZ.STORE_MORE;
    for (i = 0; i < a.length; i++) if (a[i].id === gid) return a[i];
    for (i = 0; i < b.length; i++) if (b[i].id === gid) return b[i];
    for (i = 0; i < c.length; i++) if (c[i].id === gid) return c[i];
    return null;
  };
  /* goodsOf 是「认得这件谷子」（展柜/图鉴/小票用），不是「这一条路买得到」。
     店只认店池＋补货池，网只认网店目录——UI 本来就按渠道限定，内部入口也得挡住
     直接拿别路的 gid 下单（以前 storeBuyMe/onlineOrder 会用 goodsOf 跨渠道买）。 */
  function storeGoodOf(gid) {
    var i, a = XZ.SHOP_GOODS, b = XZ.STORE_MORE;
    for (i = 0; i < a.length; i++) if (a[i].id === gid) return a[i];
    for (i = 0; i < b.length; i++) if (b[i].id === gid) return b[i];
    return null;
  }
  function onlineGoodOf(gid) {
    for (var i = 0; i < XZ.ONLINE_GOODS.length; i++) if (XZ.ONLINE_GOODS[i].id === gid) return XZ.ONLINE_GOODS[i];
    return null;
  }
  /* 兼容别名（cabinet.js／量具都还按 shopGoods 找店池） */
  XZ.shopGoods = function (gid) {
    for (var i = 0; i < XZ.SHOP_GOODS.length; i++) if (XZ.SHOP_GOODS[i].id === gid) return XZ.SHOP_GOODS[i];
    return null;
  };

  /* ---------- 小票账（四渠道一本：g.bought） ----------
     条目 {id, gid?, n?, em?, cat?, spec?, p, at, by:'me'|'ta', src:'store'|'online'|'custom'}。
     旧档（只有 gid/at/p 的店池条目）懒兜底 by:'ta'、src:'store'，零迁移。
     清洗：gid 在目录里认得出、或自带 n+em（定制）的才留——坏条目就地丢。 */
  XZ.buyBook = function (cid) {
    var g = XZ.boxRoot(cid);
    if (!Array.isArray(g.bought)) g.bought = [];
    var out = [];
    g.bought.forEach(function (e) {
      if (!e || typeof e !== 'object' || !e.id) return;
      var gd = e.gid ? XZ.goodsOf(e.gid) : null;
      if (e.gid && !gd) return;
      if (!gd && !(e.n && e.em)) return;
      out.push({
        id: String(e.id),
        gid: gd ? gd.id : '',
        n: gd ? gd.n : String(e.n || ''),
        em: gd ? gd.em : String(e.em || '物'),
        cat: gd ? (gd.cat || '') : String(e.cat || ''),
        spec: e.spec ? String(e.spec).slice(0, 40) : '',
        p: (typeof e.p === 'number' && isFinite(e.p) && e.p >= 0) ? Math.floor(e.p) : (gd ? gd.p : 0),
        at: (typeof e.at === 'number' && isFinite(e.at)) ? e.at : 0,
        by: e.by === 'me' ? 'me' : 'ta',
        src: (e.src === 'online' || e.src === 'custom') ? e.src : 'store'
      });
    });
    out.sort(function (a, b) { return b.at - a.at; });
    stashBoughtOverflow(g, out.slice(XZ.SHOP_KEEP), out.slice(0, XZ.SHOP_KEEP));
    g.bought = out.slice(0, XZ.SHOP_KEEP);
    return g.bought;
  };
  /* 展柜要认「这件买过」，不能随小票账截断一起消失：溢出的那部分另留一份
     只供展柜列来源（boughtKeep，200 条封顶），主账仍是 SHOP_KEEP 条。
     柜里已经摆出去的那件本来就有快照，这里补的是「还能再摆一次」的来源。
     ⚠ buyAdd 自己也截一次账，必须走同一口——只挡 buyBook 那边会漏掉每次新增。 */
  function stashBoughtOverflow(g, overflow, kept) {
    if (!overflow.length) return;
    if (!Array.isArray(g.boughtKeep)) g.boughtKeep = [];
    var known = {};
    kept.concat(g.boughtKeep).forEach(function (e) { if (e && e.id) known[e.id] = true; });
    overflow.forEach(function (e) {
      if (!e || !e.id || known[e.id]) return;
      known[e.id] = true;
      g.boughtKeep.push(e);
    });
    if (g.boughtKeep.length > 200) g.boughtKeep.splice(0, g.boughtKeep.length - 200);
  }
  /* 兼容别名（展柜/量具的老口径） */
  XZ.shopBook = function (cid) { return XZ.buyBook(cid); };
  XZ.buyAdd = function (cid, e) {
    if (!e) return null;
    var g = XZ.boxRoot(cid);
    XZ.buyBook(cid);                 /* 先清洗一遍，再往最前面塞新的 */
    g.bought.unshift(e);
    stashBoughtOverflow(g, g.bought.slice(XZ.SHOP_KEEP), g.bought.slice(0, XZ.SHOP_KEEP));
    g.bought.length = XZ.SHOP_KEEP;
    return e;
  };
  XZ.shopOf = function (id, cid) {
    if (!id) return null;
    var b = XZ.buyBook(cid);
    for (var i = 0; i < b.length; i++) if (b[i].id === id) return b[i];
    return null;
  };
  XZ.shopTotal = function (cid, by) {
    var t = 0;
    XZ.buyBook(cid).forEach(function (e) { if (!by || e.by === by) t += e.p || 0; });
    return t;
  };
  /* 一枚字印谷子卡（聊天里的 kind:'shop'）。note 只给 TA 那侧（那是 TA 的声音）；
     spec（定制要求）谁侧都给——那是这张卡自己的来历。 */
  function pushBuyCard(c, e, gd) {
    var tag = e.by === 'me' ? 'TA 的谷子' : '你的谷子';
    XZ.push(e.by === 'me' ? 'me' : 'ta', e.line || '', {
      kind: 'shop',
      shop: {
        gid: e.gid || (gd ? gd.id : ''),
        cat: e.cat || '',
        em: e.em || (gd ? gd.em : '物'),
        n: e.n || (gd ? gd.n : '周边'),
        p: e.p || 0,
        src: e.src || 'store',
        spec: e.spec || '',
        note: e.by === 'ta' ? (e.note || (gd ? gd.note : '')) : '',
        tag: tag
      }
    }, c);
  }

  /* ---------- 在途订单（g.orders）----------
     {id, src:'online'|'custom', gid?, cat?, em?, n?, spec?, p, at, arriveAt, by, status}
     status 只对我这一侧有意义：'go'＝在途/制作中，'ready'＝到了等我亲手拆。
     TA 那侧到点就自己拆掉（订单出列、进小票账），不停在中间。 */
  XZ.ordersOf = function (cid) {
    var g = XZ.boxRoot(cid);
    if (!Array.isArray(g.orders)) g.orders = [];
    g.orders = g.orders.filter(function (o) {
      return o && typeof o === 'object' && o.id &&
        (o.src === 'online' || o.src === 'custom') &&
        (o.by === 'me' || o.by === 'ta') &&
        typeof o.arriveAt === 'number' && isFinite(o.arriveAt);
    });
    if (g.orders.length > 24) g.orders.length = 24;
    return g.orders;
  };
  function shipMs() {
    var a = XZ.ONLINE_SHIP_MIN;
    return (a[0] + Math.random() * (a[1] - a[0])) * 60000;
  }
  function preMs() {
    var a = XZ.ONLINE_PRE_MIN;
    return (a[0] + Math.random() * (a[1] - a[0])) * 60000;
  }
  function makeMs() {
    var a = XZ.CUSTOM_MAKE_MIN;
    return (a[0] + Math.random() * (a[1] - a[0])) * 60000;
  }
  function orderId(pfx) {
    return pfx + Date.now().toString(36) + '_' + Math.floor(Math.random() * 900 + 100);
  }

  /* 限定库存：每期 2~6 件；旧档读到正在挂的限定款时懒补一次。 */
  function ensureStoreStock(g, it) {
    if (!it || typeof g.storeStock[it.id] !== 'number' || !isFinite(g.storeStock[it.id]) || g.storeStock[it.id] < 0) {
      g.storeStock[it.id] = 2 + Math.floor(Math.random() * 5);
    }
    return g.storeStock[it.id];
  }
  XZ.storeStockOf = function (cid, gid) {
    var g = XZ.boxRoot(cid), it = gid ? XZ.goodsOf(gid) : null;
    if (!it || !XZ.STORE_MORE.some(function (x) { return x.id === it.id; })) return 0;
    return ensureStoreStock(g, it);
  };
  XZ.storeSoldOut = function (cid, gid) {
    var now = XZ.storeNowGoods(cid);
    return !!(now && now.id === gid && XZ.storeStockOf(cid, gid) <= 0);
  };
  /* 补货队列：只收限定款；下一期轮到它时通知并自动出队。 */
  XZ.shopQueueOn = function (cid, gid) {
    var g = XZ.boxRoot(cid);
    return g.restockQueue.some(function (x) { return x && x.gid === gid; });
  };
  XZ.shopQueueToggle = function (cid, gid) {
    if (!gid || !XZ.STORE_MORE.some(function (x) { return x.id === gid; })) return false;
    var g = XZ.boxRoot(cid), on = !XZ.shopQueueOn(cid, gid);
    g.restockQueue = g.restockQueue.filter(function (x) { return x && x.gid !== gid; });
    if (on) g.restockQueue.push({ gid: gid, at: Date.now() });
    XZ.touch();
    return on;
  };
  /* 周边通知中心：到货与补货各留一条，最多 60 条；只存文字与定位钥匙。 */
  function addShopNotice(g, type, title, body, extra) {
    var n = Object.assign({ id: orderId('sn_'), type: type, title: title, body: body,
      at: Date.now(), read: false }, extra || {});
    g.notices.unshift(n);
    if (g.notices.length > 60) g.notices.length = 60;
    return n;
  }
  XZ.shopNoticeAdd = function (cid, type, title, body, extra) {
    var n = addShopNotice(XZ.boxRoot(cid), type, title, body, extra);
    XZ.touch();
    return n;
  };
  XZ.shopNotices = function (cid) {
    var g = XZ.boxRoot(cid);
    g.notices = g.notices.filter(function (n) { return n && n.id && n.title; });
    return g.notices;
  };
  XZ.shopNoticeUnread = function (cid) {
    return XZ.shopNotices(cid).filter(function (n) { return !n.read; }).length;
  };
  XZ.shopNoticeRead = function (cid, id) {
    var g = XZ.boxRoot(cid), hit = false;
    g.notices.forEach(function (n) { if (n && n.id === id && !n.read) { n.read = true; hit = true; } });
    if (hit) XZ.touch();
    return hit;
  };
  XZ.shopNoticeReadAll = function (cid) {
    var g = XZ.boxRoot(cid), hit = false;
    g.notices.forEach(function (n) { if (n && !n.read) { n.read = true; hit = true; } });
    if (hit) XZ.touch();
    return hit;
  };
  XZ.shopNoticeClearRead = function (cid) {
    var g = XZ.boxRoot(cid), before = g.notices.length;
    g.notices = g.notices.filter(function (n) { return n && !n.read; });
    if (g.notices.length !== before) XZ.touch();
    return before - g.notices.length;
  };

  /* 收藏与补货提醒：按联系人各一本，存在 boxes[cid] 里，老档零迁移。 */
  XZ.shopFavOn = function (cid, gid) {
    var g = XZ.boxRoot(cid);
    return !!(gid && g.fav[gid]);
  };
  XZ.shopFavToggle = function (cid, gid) {
    if (!gid || !XZ.goodsOf(gid)) return false;
    var g = XZ.boxRoot(cid), on = !g.fav[gid];
    if (on) g.fav[gid] = true; else delete g.fav[gid];
    if (!on) delete g.alert[gid];
    XZ.touch();
    return on;
  };
  XZ.shopAlertOn = function (cid, gid) {
    var g = XZ.boxRoot(cid);
    return !!(gid && g.fav[gid] && g.alert[gid]);
  };
  XZ.shopAlertToggle = function (cid, gid) {
    if (!gid || !XZ.goodsOf(gid)) return false;
    var g = XZ.boxRoot(cid);
    g.fav[gid] = true;
    var on = !g.alert[gid];
    if (on) g.alert[gid] = true; else delete g.alert[gid];
    XZ.touch();
    return on;
  };
  /* 线上购物车：只收网店目录，gid→数量；旧档没有就空车。 */
  XZ.shopCartList = function (cid) {
    var g = XZ.boxRoot(cid), out = [];
    XZ.ONLINE_GOODS.forEach(function (gd) {
      var q = Number(g.cart[gd.id] || 0);
      if (q > 0) out.push({ g: gd, q: Math.min(99, Math.floor(q)) });
    });
    return out;
  };
  XZ.shopCartSet = function (cid, gid, qty) {
    var gd = null;
    XZ.ONLINE_GOODS.forEach(function (x) { if (x.id === gid) gd = x; });
    if (!gd) return 0;
    var g = XZ.boxRoot(cid);
    var q = Math.max(0, Math.min(99, Math.floor(Number(qty) || 0)));
    if (q) g.cart[gid] = q; else delete g.cart[gid];
    XZ.touch();
    return q;
  };
  XZ.shopCartClear = function (cid) {
    var g = XZ.boxRoot(cid);
    g.cart = {};
    XZ.touch();
  };
  XZ.shopCartTotal = function (cid) {
    return XZ.shopCartList(cid).reduce(function (s, it) { return s + (it.g.p || 0) * it.q; }, 0);
  };

  /* 我在店里买一件（逛周边店渠道，我的那侧）：确定性，看见什么拿什么。
     余额可透支为负（抽赏/红包同口径）；0 元件免费。落 system＋谷子卡＋小票。 */
  XZ.storeBuyMe = function (cid, gid) {
    var c = cid || XZ.contactId();
    var gd = storeGoodOf(gid);
    if (!gd) return null;
    /* 补货池里的单品只在挂着「本期限定」且还有余量时买得成。 */
    if (XZ.STORE_MORE && XZ.STORE_MORE.some(function (x) { return x.id === gid; })) {
      var nowGoods = XZ.storeNowGoods(c);
      if (!nowGoods || nowGoods.id !== gid || XZ.storeStockOf(c, gid) <= 0) return null;
      XZ.boxRoot(c).storeStock[gid]--;
    }
    var fen = gd.p || 0;
    payFen('me', fen, c);
    var at = Date.now();
    var e = {
      id: orderId('sh_'), gid: gd.id, n: gd.n, em: gd.em, cat: gd.cat || '',
      p: fen, at: at, by: 'me', src: 'store'
    };
    XZ.buyAdd(c, e);
    XZ.push('system', '在谷子店里挑了一件「' + gd.n + '」' +
      (fen > 0 ? '，付了 ' + XZ.rpFen(fen) : '，没花钱'), null, c);
    e.line = '在谷子店挑的「' + gd.n + '」';
    pushBuyCard(c, e, gd);
    XZ.touch();
    return e;
  };
  /* 我在网上下单一件（线上购买渠道，我的那侧）：付钱在先、货在后。
     到了不自动拆——等我亲手点「拆包裹」。 */
  XZ.onlineOrder = function (cid, gid) {
    var c = cid || XZ.contactId();
    var gd = onlineGoodOf(gid);
    if (!gd) return null;
    var fen = gd.p || 0;
    payFen('me', fen, c);
    var at = Date.now();
    var o = {
      id: orderId('ol_'), src: 'online', gid: gd.id, n: gd.n, em: gd.em, cat: gd.cat || '',
      p: fen, at: at, arriveAt: at + (gd.pre ? preMs() : shipMs()), by: 'me', status: 'go', pre: !!gd.pre
    };
    XZ.ordersOf(c).unshift(o);
    XZ.push('system', '在网上' + (gd.pre ? '预定了' : '下单了') + '一件「' + gd.n + '」' +
      (fen > 0 ? '，付了 ' + XZ.rpFen(fen) : '，没花钱') +
      (gd.pre ? '——预定款要等做货，发货了再拆' : '——包裹在路上'), null, c);
    XZ.touch();
    return o;
  };
  /* 网购合并下单：一次可选多件，任一预定款就让整单走做货时长。
     订单保留 items 快照，同时写首件 gid/n 兼容旧渲染与旧量具。 */
  XZ.onlineOrderMany = function (cid, gids) {
    var c = cid || XZ.contactId();
    if (!Array.isArray(gids)) return null;
    var items = [];
    gids.forEach(function (gid) {
      if (!gid) return;
      var gd = null;
      XZ.ONLINE_GOODS.forEach(function (x) { if (x.id === gid) gd = x; });
      if (!gd) return;
      items.push({ gid: gd.id, n: gd.n, em: gd.em, cat: gd.cat || '', p: gd.p || 0, pre: !!gd.pre });
    });
    if (!items.length) return null;
    var fen = items.reduce(function (s, it) { return s + it.p; }, 0);
    var pre = items.some(function (it) { return it.pre; });
    payFen('me', fen, c);
    var at = Date.now();
    var o = {
      id: orderId('ol_'), src: 'online', gid: items[0].gid, n: items[0].n, em: items[0].em,
      cat: items[0].cat, items: items, p: fen, at: at,
      arriveAt: at + (pre ? preMs() : shipMs()), by: 'me', status: 'go', pre: pre
    };
    XZ.ordersOf(c).unshift(o);
    XZ.push('system', '在网上' + (pre ? '预定了' : '下单了') + items.length + ' 件谷子' +
      (fen > 0 ? '，付了 ' + XZ.rpFen(fen) : '，没花钱') +
      (pre ? '——里面有预定款，要等做货发货' : '——包裹在路上'), null, c);
    XZ.touch();
    return o;
  };

  /* 我下定制单（定制渠道，我的那侧）：给要求，付制作费（默认价 ×2），等工期。 */
  XZ.customOrder = function (cid, cat, spec) {
    var c = cid || XZ.contactId();
    var cc = null;
    XZ.CUSTOM_CATS.forEach(function (x) { if (x.cat === cat) cc = x; });
    if (!cc) return null;
    var txt = String(spec || '').trim().slice(0, 40);
    if (!txt) return null;
    var fen = XZ.customFeeOf(cc.cat);
    payFen('me', fen, c);
    var at = Date.now();
    var o = {
      id: orderId('cu_'), src: 'custom', cat: cc.cat, em: cc.em, spec: txt,
      p: fen, at: at, arriveAt: at + makeMs(), by: 'me', status: 'go'
    };
    XZ.ordersOf(c).unshift(o);
    XZ.push('system', '下了定制单：「' + cc.cat + '」' +
      (txt ? '（' + txt + '）' : '') +
      (fen > 0 ? '，付了 ' + XZ.rpFen(fen) : '，没花钱') + '，等着做好', null, c);
    XZ.touch();
    return o;
  };
  /* 拆一个到手的订单（我那侧，页面「拆包裹／取成品」那一枚钮）：
     落小票＋system＋谷子卡，订单出列。没到／不是我的返回 null。 */
  XZ.orderOpen = function (cid, oid) {
    var c = cid || XZ.contactId();
    var os = XZ.ordersOf(c);
    var o = null;
    os.forEach(function (x) { if (x.id === oid && x.by === 'me') o = x; });
    if (!o || Date.now() < o.arriveAt) return null;
    XZ.boxRoot(c).notices.forEach(function (n) { if (n && n.oid === o.id) n.read = true; });
    if (o.src === 'online' && Array.isArray(o.items) && o.items.length) {
      var first = null;
      XZ.push('system', '包裹到了——拆开是 ' + o.items.length + ' 件谷子', null, c);
      o.items.forEach(function (it) {
        var gd2 = XZ.goodsOf(it.gid);
        var e2 = {
          id: orderId('bk_'), gid: it.gid || '', n: it.n || (gd2 ? gd2.n : '周边'),
          em: it.em || (gd2 ? gd2.em : '物'), cat: it.cat || '',
          p: it.p || 0, at: Date.now(), by: 'me', src: 'online'
        };
        XZ.buyAdd(c, e2);
        e2.line = '网上买的「' + e2.n + '」';
        pushBuyCard(c, e2, gd2);
        if (!first) first = e2;
      });
      gRemove(c, o.id);
      XZ.touch();
      if (first) first.count = o.items.length;
      return first;
    }
    var gd = o.gid ? XZ.goodsOf(o.gid) : null;
    var e = {
      id: orderId('bk_'), gid: o.gid || '', n: o.n || (gd ? gd.n : o.cat),
      em: o.em || (gd ? gd.em : '物'), cat: o.cat || '',
      spec: o.spec || '', p: o.p || 0, at: Date.now(), by: 'me', src: o.src
    };
    XZ.buyAdd(c, e);
    if (o.src === 'custom') {
      XZ.push('system', '定制做好了——一件「' + e.n + '」' +
        (e.spec ? '，上面按说的做了：' + e.spec : ''), null, c);
      e.line = '定制的「' + e.n + '」';
    } else {
      XZ.push('system', '包裹到了——拆开是一件「' + e.n + '」', null, c);
      e.line = '网上买的「' + e.n + '」';
    }
    pushBuyCard(c, e, gd);
    gRemove(c, o.id);
    XZ.touch();
    return e;
  };
  function gRemove(c, oid) {
    var g = XZ.boxRoot(c);
    if (!Array.isArray(g.orders)) return;
    for (var i = 0; i < g.orders.length; i++) {
      if (g.orders[i] && g.orders[i].id === oid) { g.orders.splice(i, 1); return; }
    }
  }

  /* TA 在店里买一件（逛周边店渠道，TA 那侧；shopTick 与页面「让 TA 去逛一次」同一条路）。
     gid 不给＝随机挑一件；钱不够返回 null（不赊账、不白拿）。
     quiet=true 只记账不落聊天行。 */
  XZ.shopBuy = function (cid, gid, quiet) {
    var c = cid || XZ.contactId();
    var g = XZ.boxRoot(c);
    var it = gid ? storeGoodOf(gid) : null;
    if (!it) it = XZ.SHOP_GOODS[Math.floor(Math.random() * XZ.SHOP_GOODS.length)];
    if (!it) return null;
    var fen = it.p || 0;
    var w = XZ.rpWallet(c);
    if ((w.ta || 0) < fen) return null;
    if (XZ.STORE_MORE && XZ.STORE_MORE.some(function (x) { return x.id === it.id; })) {
      var nowGoods = XZ.storeNowGoods(c);
      if (!nowGoods || nowGoods.id !== it.id || XZ.storeStockOf(c, it.id) <= 0) return null;
      g.storeStock[it.id]--;
    }
    payFen('ta', fen, c);
    var at = Date.now();
    var e = {
      /* 跟其余三条路用同一枚 orderId，别另造一套带 gid 的 id 形状。 */
      id: orderId('sh_'),
      gid: it.id, n: it.n, em: it.em, cat: it.cat || '',
      p: fen, at: at, by: 'ta', src: 'store'
    };
    XZ.buyAdd(c, e);
    g.shopAt = at;
    if (!quiet) {
      var txt = 'TA 自己去逛了趟谷子店，买了一件「' + it.n + '」' +
        (fen > 0 ? '，从自己的余额付了 ' + XZ.rpFen(fen) : '，没花钱');
      XZ.push('system', XZ.ta(txt, c), null, c);
    }
    XZ.touch();
    return e;
  };
  function shopGap() {
    var a = XZ.SHOP_GAP_H;
    return (a[0] + Math.random() * (a[1] - a[0])) * 3600000;
  }
  /* 到点自己逛店（挂 app.js 的 30 秒钟，glyphTick 同一族「到点兑现」制）：
     首拍只排期（30~90 分钟后才去，一进站不会先买一件）；过点只买一件再重排；
     夜里不去（夜间免打扰同口径），钱不够这一趟不去。 */
  XZ.shopTick = function () {
    var cs = (XZ.data.contacts && XZ.data.contacts.length)
      ? XZ.data.contacts : [{ id: 'c0' }];
    cs.forEach(function (c) {
      if (!c || !c.id) return;
      if (!XZ.permOn('shop', c.id)) return;
      var g = XZ.boxRoot(c.id);
      if (typeof g.shopNextAt !== 'number' || !isFinite(g.shopNextAt)) {
        var sd = XZ.SHOP_SEED_MIN;
        g.shopNextAt = Date.now() + (sd[0] + Math.random() * (sd[1] - sd[0])) * 60000;
        XZ.save();
        return;
      }
      if (Date.now() < g.shopNextAt) return;
      g.shopNextAt = Date.now() + shopGap();
      if (XZ.nightOn && XZ.nightOn()) { XZ.save(); return; }
      /* 店里正挂着本期限定的话，TA 有三成概率是冲它来的（赶限定，真吃谷行为） */
      var now2 = g.storeNow && XZ.goodsOf(g.storeNow);
      if (now2 && Math.random() * 100 < 30) XZ.shopBuy(c.id, now2.id);
      else XZ.shopBuy(c.id);
    });
  };

  /* ---------- 店里补货（现货售罄→补货）----------
     每期从 STORE_MORE 轮换一件，带 2~6 件余量；售罄后可排队。
     到期出队或收藏提醒都会进周边消息中心，聊天仍留一行门铃。
     不挂权限闸——补货是「店」的行为；TA 挑货的随机规则不变。 */
  XZ.STORE_RESTOCK_GAP_H = [6, 16];
  XZ.STORE_RESTOCK_SEED_MIN = [40, 90];
  function restockGap() {
    var a = XZ.STORE_RESTOCK_GAP_H;
    return (a[0] + Math.random() * (a[1] - a[0])) * 3600000;
  }
  XZ.storeRestockTick = function () {
    var cs = (XZ.data.contacts && XZ.data.contacts.length)
      ? XZ.data.contacts : [{ id: 'c0' }];
    cs.forEach(function (c) {
      if (!c || !c.id) return;
      var g = XZ.boxRoot(c.id);
      if (typeof g.storeNextAt !== 'number' || !isFinite(g.storeNextAt)) {
        var sd = XZ.STORE_RESTOCK_SEED_MIN;
        g.storeNextAt = Date.now() + (sd[0] + Math.random() * (sd[1] - sd[0])) * 60000;
        XZ.save();
        return;
      }
      if (Date.now() < g.storeNextAt) return;
      g.storeNextAt = Date.now() + restockGap();
      var pool = (XZ.STORE_MORE || []).filter(function (x) { return x.id !== g.storeNow; });
      if (!pool.length) { XZ.save(); return; }
      var it = pool[Math.floor(Math.random() * pool.length)];
      g.storeNow = it.id;
      g.storeStock[it.id] = 2 + Math.floor(Math.random() * 5);
      var queued = XZ.shopQueueOn(c.id, it.id);
      if (queued) g.restockQueue = g.restockQueue.filter(function (x) { return x && x.gid !== it.id; });
      var alerted = !!(g.fav[it.id] && g.alert[it.id]);
      var bell = queued ? '你排队的「' + it.n + '」补货了——这期有余量，想要就得趁现在'
        : (alerted ? '你留意的「' + it.n + '」这期上架了——本期限定，想要就得趁这一轮'
        : '谷子店上了新货——本期限定「' + it.n + '」，想要就得趁这一轮');
      XZ.push('system', bell, null, c.id);
      addShopNotice(g, 'restock', queued ? '排队的谷子补货了' : '谷子店补货',
        queued ? '「' + it.n + '」这期上架，已经为你出队' : '「' + it.n + '」这期上架', { gid: it.id });
      if ((queued || alerted) && XZ.view !== 'box' && XZ.notifyFor) {
        XZ.notifyFor('chuanxun', {
          cid: c.id, src: 'chat', title: '谷子店补货',
          body: queued ? '你排队的「' + it.n + '」补货了' : '你留意的「' + it.n + '」上架了',
          /* ⚠ 通知点击的正路是 XZ.notify.openChat（XZ.openChat 根本不存在）；
             原来那支抛错被 notify.js 的 try/catch 吞掉，后面的 XZ.go('box') 也不执行＝点了没反应。 */
          action: function () { if (XZ.notify && XZ.notify.openChat) XZ.notify.openChat(c.id); XZ.go('box'); }
        });
      }
      XZ.touch();
    });
  };
  /* 这一刻店里挂没挂限定、挂的是哪件 */
  XZ.storeNowGoods = function (cid) {
    var g = XZ.boxRoot(cid);
    var it = g.storeNow ? XZ.goodsOf(g.storeNow) : null;
    if (it && XZ.STORE_MORE.some(function (x) { return x.id === it.id; })) {
      ensureStoreStock(g, it);
      return it;
    }
    return null;
  };

  /* TA 网购与定制的钟＋订单结算（buyTick，挂 app.js 的 30 秒钟，shopTick 同族）：
     · TA 网购：8~20 小时一单，付钱在先（余额不够这一趟不下单），包裹 25~70 分钟后到；
       到了 TA 自己拆——system＋谷子卡＋小票，订单出列。
     · TA 定制：26~60 小时一单（最稀罕的一条路），制作 90~240 分钟；
       做好了 TA 自己取——同上落三样。
     · 我那侧的订单到点只改 status:'ready'（等亲手拆），不自动落。
     夜里 TA 不下单也不拆包裹（夜间免打扰同口径：到点让过去、钟往后排）。
     注意两边不一样：我那侧的包裹到点照样标 ready（不用等我醒），
     TA 那侧的包裹要天亮才拆（下面 night 那道 return）。 */
  function taGapMs(arr) {
    return (arr[0] + Math.random() * (arr[1] - arr[0])) * 3600000;
  }
  function seedMs(arr) {
    return (arr[0] + Math.random() * (arr[1] - arr[0])) * 60000;
  }
  XZ.buyTick = function () {
    if (!XZ.permOn('shop')) return;
    var cs = (XZ.data.contacts && XZ.data.contacts.length)
      ? XZ.data.contacts : [{ id: 'c0' }];
    cs.forEach(function (c) {
      if (!c || !c.id) return;
      var cid = c.id;
      var g = XZ.boxRoot(cid);
      var now = Date.now();
      var night = XZ.nightOn && XZ.nightOn();
      var dirty = false;
      /* —— TA 网购的钟 —— */
      if (typeof g.onlineNextAt !== 'number' || !isFinite(g.onlineNextAt)) {
        g.onlineNextAt = now + seedMs(XZ.ONLINE_SEED_MIN);
        dirty = true;
      } else if (now >= g.onlineNextAt) {
        g.onlineNextAt = now + taGapMs(XZ.ONLINE_GAP_H);
        dirty = true;
        if (!night) {
          var gd = XZ.ONLINE_GOODS[Math.floor(Math.random() * XZ.ONLINE_GOODS.length)];
          var w = XZ.rpWallet(cid);
          if (gd && (w.ta || 0) >= (gd.p || 0)) {
            payFen('ta', gd.p || 0, cid);
            XZ.ordersOf(cid).unshift({
              id: orderId('ol_'), src: 'online', gid: gd.id, n: gd.n, em: gd.em,
              cat: gd.cat || '', p: gd.p || 0, at: now,
              arriveAt: now + (gd.pre ? preMs() : shipMs()), by: 'ta', status: 'go', pre: !!gd.pre
            });
            XZ.push('system', XZ.ta('TA 在网上下单了一件「' + gd.n + '」——是你的谷子' +
              ((gd.p || 0) > 0 ? '，从自己的余额付了 ' + XZ.rpFen(gd.p) : '') + '，等快递送来', cid), null, cid);
          }
        }
      }
      /* —— TA 定制的钟 —— */
      if (typeof g.customNextAt !== 'number' || !isFinite(g.customNextAt)) {
        g.customNextAt = now + seedMs(XZ.CUSTOM_SEED_MIN);
        dirty = true;
      } else if (now >= g.customNextAt) {
        g.customNextAt = now + taGapMs(XZ.CUSTOM_GAP_H);
        dirty = true;
        if (!night) {
          var cc = XZ.CUSTOM_CATS[Math.floor(Math.random() * XZ.CUSTOM_CATS.length)];
          var spec = XZ.TA_CUSTOM_SPECS[Math.floor(Math.random() * XZ.TA_CUSTOM_SPECS.length)];
          var fee = XZ.customFeeOf(cc.cat);
          var w2 = XZ.rpWallet(cid);
          if (cc && (w2.ta || 0) >= fee) {
            payFen('ta', fee, cid);
            XZ.ordersOf(cid).unshift({
              id: orderId('cu_'), src: 'custom', cat: cc.cat, em: cc.em, spec: spec,
              p: fee, at: now, arriveAt: now + makeMs(), by: 'ta', status: 'go'
            });
            XZ.push('system', XZ.ta('TA 找店家订做了一枚「' + cc.cat + '」' +
              (fee > 0 ? '，付了 ' + XZ.rpFen(fee) : '') + '——TA 的要求：' + spec, cid), null, cid);
          }
        }
      }
      /* —— 订单结算：TA 到点自己拆；我的标 ready —— */
      var os = XZ.ordersOf(cid);
      os.forEach(function (o) {
        if (now < o.arriveAt) return;
        if (o.by === 'me') {
          if (o.status !== 'ready') {
            o.status = 'ready'; dirty = true;
            var mineName = (o.items && o.items.length)
              ? o.items[0].n + ' 等 ' + o.items.length + ' 件' : (o.n || o.cat || '周边');
            addShopNotice(g, 'order', o.src === 'custom' ? '定制做好了' : '包裹到了',
              '你的「' + mineName + '」已经到手，去拆开吧', { oid: o.id });
          }
          return;
        }
        /* TA 侧：夜里只让包裹继续等，不拆——天亮再拆（快递到了，人还没起） */
        if (night) return;
        var gd = o.gid ? XZ.goodsOf(o.gid) : null;
        var e = {
          id: orderId('bk_'), gid: o.gid || '', n: o.n || (gd ? gd.n : o.cat),
          em: o.em || (gd ? gd.em : '物'), cat: o.cat || '',
          spec: o.spec || '', p: o.p || 0, at: now, by: 'ta', src: o.src
        };
        XZ.buyAdd(cid, e);
        if (o.src === 'custom') {
          XZ.push('system', XZ.ta('TA 的定制做好了——一件印着你的「' + e.n + '」' +
            (e.spec ? '（' + e.spec + '）' : ''), cid), null, cid);
          e.line = '给「' + XZ.meName(cid) + '」定制的' + e.n;
          e.note = e.spec;
        } else {
          XZ.push('system', XZ.ta('TA 网上买的包裹到了——TA 拆开是一件「' + e.n + '」，印的是你', cid), null, cid);
          e.line = '网上买的「' + e.n + '」';
        }
        e.by = 'ta';
        pushBuyCard(cid, e, gd);
        gRemove(cid, o.id);
        /* 不带 oid：这张单马上被 gRemove，通知里挂一个已删的订单钥匙没有意义
           （页面按 type 路由，也不会拿它去查单）。我那一侧还留着 ready 单，照带。 */
        addShopNotice(g, 'order', o.src === 'custom' ? 'TA 的定制做好了' : 'TA 的谷子到了',
          '「' + (e.n || '周边') + '」已经拆开，卡片在聊天里');
        dirty = true;
      });
      if (dirty) XZ.touch();
    });
  };

  /* ---------- 谷子的默认图（棚拍材质版）----------
     31 幅统一商品渲染：金属、亚克力、PET、毛绒、纸张各自有厚度、反光与纹理。
     默认图仍是内联 SVG，离线可用；每件带 data-symbol，守「一物一符号」。
     不画人、不画脸、不用满屏星；颜色只属于商品内容，UI 继续灰阶。
     用户可以给任何一件换上自己的图（media.pickImage 压缩落库，
     settings.shopArt 记裸钥匙），「撤掉」回默认；老档无图种仍回字印纸牌。 */
  var SVG96 = function (symbol, defs, body) {
    return '<svg viewBox="0 0 640 520" data-symbol="' + symbol + '" aria-hidden="true">' +
      (defs ? '<defs>' + defs + '</defs>' : '') + body + '</svg>';
  };
  var LG = function (id, stops, x1, y1, x2, y2) {
    return '<linearGradient id="' + id + '" x1="' + (x1 || 0) + '" y1="' + (y1 || 0) +
      '" x2="' + (x2 == null ? 1 : x2) + '" y2="' + (y2 == null ? 1 : y2) + '">' +
      stops.map(function (t) {
        return '<stop offset="' + t[0] + '" stop-color="' + t[1] + '"' +
          (t[2] != null ? ' stop-opacity="' + t[2] + '"' : '') + '/>';
      }).join('') + '</linearGradient>';
  };
  var RG = function (id, stops) {
    return '<radialGradient id="' + id + '" cx=".34" cy=".24" r=".86">' +
      stops.map(function (t) {
        return '<stop offset="' + t[0] + '" stop-color="' + t[1] + '"' +
          (t[2] != null ? ' stop-opacity="' + t[2] + '"' : '') + '/>';
      }).join('') + '</radialGradient>';
  };
  var RING = function (cx, cy, r, c, w) {
    return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' +
      (c || '#d5ad5e') + '" stroke-width="' + (w || 5) + '"/>';
  };
  var GLIT = function (cx, cy, r, c, op) {
    return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' +
      (c || '#fff7dd') + '"' + (op != null ? ' opacity="' + op + '"' : '') + '/>';
  };
  var GROUND = function (rx, ry) {
    return '<ellipse cx="320" cy="456" rx="' + (rx || 142) + '" ry="' + (ry || 17) +
      '" fill="#252a2d" opacity=".10"/>';
  };
  var BDEF = function (p, extra) {
    return '<filter id="sh-' + p + '" x="-40%" y="-40%" width="180%" height="190%">' +
      '<feDropShadow dx="0" dy="20" stdDeviation="16" flood-color="#263038" flood-opacity=".20"/>' +
      '<feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#263038" flood-opacity=".12"/></filter>' +
      LG(p + '-gold', [['0', '#fff0b8'], ['.28', '#c9953e'], ['.55', '#f5d98e'], ['1', '#a8742d']]) +
      LG(p + '-glass', [['0', '#f8fdff', .78], ['.42', '#d9ebf4', .26], ['1', '#9ab9c9', .5]]) +
      LG(p + '-sky', [['0', '#b9d8e7'], ['.58', '#efd5de'], ['1', '#f8e8d4']]) +
      LG(p + '-far', [['0', '#a9bfce'], ['1', '#7e9fb9']]) +
      LG(p + '-near', [['0', '#8faec5'], ['1', '#617f9c']]) +
      LG(p + '-lake', [['0', '#c9e0e8'], ['1', '#dccbd9']]) + (extra || '');
  };
  var SCDEF = function (p, x, y, w, h, r) {
    return '<clipPath id="' + p + '-clip"><rect x="' + x + '" y="' + y + '" width="' + w +
      '" height="' + h + '" rx="' + (r || 0) + '"/></clipPath>' +
      LG(p + '-sky', [['0', '#b9d8e7'], ['.58', '#efd5de'], ['1', '#f8e8d4']]) +
      LG(p + '-far', [['0', '#a9bfce'], ['1', '#7e9fb9']]) +
      LG(p + '-near', [['0', '#8faec5'], ['1', '#617f9c']]) +
      LG(p + '-lake', [['0', '#c9e0e8'], ['1', '#dccbd9']]);
  };
  var SCBODY = function (p, x, y, w, h, r, moon) {
    var sunX = x + w * .76, sunY = y + h * .24;
    return '<g clip-path="url(#' + p + '-clip)">' +
      '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="url(#' + p + '-sky)"/>' +
      '<circle cx="' + sunX + '" cy="' + sunY + '" r="' + Math.max(10, w * .075) + '" fill="#fff2d0"/>' +
      (moon ? '<circle cx="' + (sunX + 7) + '" cy="' + (sunY - 5) + '" r="' + Math.max(9, w * .07) + '" fill="#6f89aa"/>' : '') +
      '<path d="M' + x + ' ' + (y + h * .58) + ' Q' + (x + w * .22) + ' ' + (y + h * .34) + ' ' +
      (x + w * .43) + ' ' + (y + h * .53) + ' T' + (x + w) + ' ' + (y + h * .47) + ' V' + (y + h) + ' H' + x + 'Z" fill="url(#' + p + '-far)"/>' +
      '<path d="M' + x + ' ' + (y + h * .7) + ' Q' + (x + w * .25) + ' ' + (y + h * .52) + ' ' +
      (x + w * .5) + ' ' + (y + h * .66) + ' T' + (x + w) + ' ' + (y + h * .59) + ' V' + (y + h) + ' H' + x + 'Z" fill="url(#' + p + '-near)"/>' +
      '<rect x="' + x + '" y="' + (y + h * .82) + '" width="' + w + '" height="' + (h * .18) + '" fill="url(#' + p + '-lake)"/>' +
      '<path d="M' + (x + w * .16) + ' ' + (y + h * .88) + 'h' + (w * .18) + 'm' + (w * .12) + ' ' +
      (h * .035) + 'h' + (w * .22) + '" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".55"/>' +
      '<path d="M' + (x + 12) + ' ' + (y + 12) + 'h' + (w * .24) + '" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".42"/>' +
      '</g>' +
      '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + (r || 0) +
      '" fill="none" stroke="#fff" stroke-width="2" opacity=".58"/>';
  };
  var ART = {};

  ART._def = SVG96('gift-ribbon', BDEF('gift', LG('gift-side', [['0', '#f6f8fa'], ['1', '#dce5eb']])),
    GROUND(135, 16) + '<g filter="url(#sh-gift)">' +
    '<path d="M213 190 320 140 427 190 320 244Z" fill="#f2d58b"/>' +
    '<path d="M225 201v150l95 48 95-48V201L320 249Z" fill="url(#gift-side)"/>' +
    '<path d="M320 249v150" stroke="#c8d6df" stroke-width="5"/>' +
    '<path d="M320 146c-48-55-106-38-91 8 10 31 60 37 91-8z" fill="#e6bd63"/>' +
    '<path d="M320 146c48-55 106-38 91 8-10 31-60 37-91-8z" fill="#e6bd63"/>' +
    '<circle cx="320" cy="146" r="18" fill="#f4d78e"/>' +
    '<path d="M305 162l-21 66m51-66 21 66" stroke="#d0a34d" stroke-width="8" stroke-linecap="round"/>' +
    '<path d="M240 222h52" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".55"/></g>');

  ART.badge = SVG96('badge-film', BDEF('badge', SCDEF('badge-print', 192, 110, 256, 256, 128)),
    GROUND(137, 18) + '<g transform="translate(320 238) rotate(-8) translate(-320 -238)" filter="url(#sh-badge)">' +
    '<circle cx="320" cy="238" r="158" fill="url(#badge-gold)"/>' +
    '<circle cx="320" cy="238" r="145" fill="#5d4d38" opacity=".28"/>' +
    '<circle cx="320" cy="238" r="145" fill="url(#badge-gold)"/>' +
    '<circle cx="320" cy="238" r="135" fill="#fff8e8"/>' +
    SCBODY('badge-print', 192, 110, 256, 256, 128, false) +
    '<circle cx="320" cy="238" r="132" fill="none" stroke="#fff8df" stroke-width="3" opacity=".7"/>' +
    '<path d="M215 133a132 132 0 0 1 157-33" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".5"/>' +
    '</g>');

  ART.stand = SVG96('stand-acrylic', BDEF('stand', SCDEF('stand-print', 238, 76, 164, 304, 12)),
    GROUND(156, 18) + '<g filter="url(#sh-stand)">' +
    '<path d="M226 414q94-23 188 0l22 27q-116 24-232 0z" fill="url(#stand-glass)" stroke="#c3dbe7" stroke-width="3"/>' +
    '<ellipse cx="320" cy="414" rx="94" ry="18" fill="#fff" opacity=".3"/>' +
    '<g transform="translate(320 235) rotate(-4) translate(-320 -235)">' +
    '<rect x="246" y="70" width="164" height="304" rx="13" fill="url(#stand-glass)" stroke="#b6d1df" stroke-width="4"/>' +
    '<rect x="238" y="76" width="164" height="304" rx="12" fill="#f4fbfe" opacity=".42" stroke="#fff" stroke-width="3"/>' +
    SCBODY('stand-print', 238, 76, 164, 304, 12, true) +
    '<path d="M250 94 314 365" stroke="#fff" stroke-width="18" opacity=".14"/>' +
    '<path d="M252 92h18" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".8"/>' +
    '<path d="M402 101v267" stroke="#7897aa" stroke-width="3" opacity=".32"/></g></g>');

  ART.swing = SVG96('swing-arcs', BDEF('swing', LG('swing-liquid', [['0', '#f7d5e2'], ['1', '#b9dceb']])) ,
    GROUND(112, 15) + '<g filter="url(#sh-swing)">' +
    RING(320, 70, 24, '#d8ae58', 7) + '<path d="M320 94v24" stroke="#d8ae58" stroke-width="7"/>' +
    '<path d="M237 170q-44 58-20 119m186-119q44 58 20 119" fill="none" stroke="#d8ae58" stroke-width="5" stroke-linecap="round" opacity=".55"/>' +
    '<circle cx="320" cy="286" r="145" fill="url(#swing-liquid)" stroke="#eec9d8" stroke-width="7"/>' +
    '<circle cx="320" cy="286" r="128" fill="none" stroke="#fff" stroke-width="3" opacity=".6"/>' +
    GLIT(272, 238, 17, '#fff', .7) + GLIT(363, 221, 12, '#fff2cf', .8) + GLIT(349, 327, 16, '#fff', .58) +
    GLIT(253, 326, 10, '#dbaab8', .62) + GLIT(387, 289, 8, '#fff', .68) +
    '<path d="M236 218a121 121 0 0 1 93-54" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" opacity=".42"/></g>');

  ART.lamp = SVG96('lamp-layers', BDEF('lamp', LG('lamp-glow', [['0', '#405978'], ['1', '#f1d38b']])) ,
    GROUND(115, 16) + '<g filter="url(#sh-lamp)">' +
    '<path d="M320 72v26m-78 12 18 23m138-23-18 23" stroke="#e5c477" stroke-width="7" stroke-linecap="round"/>' +
    '<rect x="238" y="120" width="164" height="264" rx="58" fill="#33465e"/>' +
    '<rect x="253" y="135" width="134" height="234" rx="48" fill="url(#lamp-glow)"/>' +
    '<path d="M253 296q38-48 76-12t58-25v110H253Z" fill="#33465e" opacity=".62"/>' +
    '<path d="M253 331q42-44 79-5t55-23v66H253Z" fill="#33465e" opacity=".76"/>' +
    '<circle cx="325" cy="192" r="22" fill="#fff3cf" opacity=".88"/>' +
    '<path d="M282 150h43" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".46"/>' +
    '<path d="M278 400h84" stroke="#d7af5c" stroke-width="12" stroke-linecap="round"/></g>');

  ART.charm = SVG96('charm-gem', BDEF('charm', LG('charm-resin', [['0', '#e4f3fb'], ['1', '#b8d8e8']])) ,
    GROUND(108, 15) + '<g filter="url(#sh-charm)">' +
    RING(320, 82, 26, '#d8ae58', 7) + '<path d="M320 108v34" stroke="#d8ae58" stroke-width="7"/>' +
    '<rect x="236" y="144" width="168" height="236" rx="54" fill="url(#charm-resin)" stroke="#bcdcef" stroke-width="6"/>' +
    '<path d="M320 190l64 64-64 64-64-64z" fill="url(#charm-gold)"/>' +
    '<path d="M320 190l64 64H256z" fill="#fae8ad"/>' +
    '<path d="M256 254h128l-64 64z" fill="#bd8834" opacity=".75"/>' +
    '<path d="M253 170h43" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".72"/></g>');

  ART.sflow = SVG96('sflow-waves', BDEF('sflow', LG('sflow-sea', [['0', '#f6c9d8'], ['1', '#a9d0e8']])) ,
    GROUND(108, 15) + '<g filter="url(#sh-sflow)">' +
    RING(320, 82, 26, '#d8ae58', 7) + '<path d="M320 108v30" stroke="#d8ae58" stroke-width="7"/>' +
    '<rect x="235" y="138" width="170" height="258" rx="62" fill="url(#sflow-sea)" stroke="#eec9d8" stroke-width="6"/>' +
    '<path d="M244 280q38-30 76 0t76 0m-152 43q38-30 76 0t76 0" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".72"/>' +
    GLIT(278, 208, 14, '#fff', .72) + GLIT(366, 190, 10, '#fff', .7) + GLIT(360, 342, 13, '#fff2cf', .74) +
    '<path d="M255 166h48" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".55"/></g>');

  ART.metal = SVG96('metal-emboss', BDEF('metal'),
    GROUND(105, 15) + '<g filter="url(#sh-metal)">' +
    RING(320, 78, 24, '#c99a48', 7) + '<path d="M320 102v34" stroke="#c99a48" stroke-width="7"/>' +
    '<rect x="244" y="140" width="152" height="240" rx="44" fill="url(#metal-gold)" stroke="#b98431" stroke-width="5"/>' +
    '<rect x="265" y="165" width="110" height="188" rx="31" fill="none" stroke="#fff4cf" stroke-width="4" opacity=".72"/>' +
    '<path d="M288 213h64m-64 35h64m-64 35h43" stroke="#fff4cf" stroke-width="7" stroke-linecap="round" opacity=".68"/>' +
    '<path d="M278 178h58" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".48"/></g>');

  ART.clip = SVG96('clip-spring', BDEF('clip', LG('clip-blue', [['0', '#d7edf8'], ['1', '#a9cfdf']])) ,
    GROUND(122, 15) + '<g filter="url(#sh-clip)">' +
    '<path d="M232 382V222l88-70 88 70v160z" fill="url(#clip-blue)" stroke="#9fc4dd" stroke-width="6"/>' +
    '<path d="M232 282h176" stroke="#8fb6cb" stroke-width="9"/>' +
    RING(284, 170, 22, '#8fb6cb', 7) + RING(356, 170, 22, '#8fb6cb', 7) +
    '<circle cx="320" cy="282" r="22" fill="#d8ae58"/><circle cx="320" cy="282" r="8" fill="#fff4cf"/>' +
    '<path d="M262 334h116" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".55"/></g>');

  ART.masse = SVG96('masse-liquid', BDEF('masse', LG('masse-sea', [['0', '#d8edf6'], ['1', '#8ebbd3']])) ,
    GROUND(122, 15) + '<g transform="translate(320 252) rotate(-5) translate(-320 -252)" filter="url(#sh-masse)">' +
    '<rect x="218" y="116" width="204" height="270" rx="42" fill="#f7fbfd" stroke="#b7d4e2" stroke-width="6"/>' +
    '<rect x="234" y="132" width="172" height="238" rx="32" fill="url(#masse-sea)"/>' +
    '<path d="M234 276q43-31 86 0t86 0v94H234Z" fill="#c4e0eb" opacity=".7"/>' +
    '<circle cx="286" cy="203" r="20" fill="#fff" opacity=".72"/><circle cx="358" cy="236" r="14" fill="#fff2cf" opacity=".78"/>' +
    '<circle cx="323" cy="323" r="17" fill="#dbaab8" opacity=".58"/>' +
    '<path d="M260 156h54" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".62"/></g>');

  ART.shikishi = SVG96('shikishi-landscape', BDEF('shikishi', SCDEF('shikishi-print', 184, 68, 272, 372, 17)),
    GROUND(154, 18) + '<g transform="translate(320 254) rotate(-5) translate(-320 -254)" filter="url(#sh-shikishi)">' +
    '<rect x="177" y="76" width="272" height="372" rx="19" fill="#8b7c6a" opacity=".2"/>' +
    '<rect x="184" y="68" width="272" height="372" rx="17" fill="#f4ead8" stroke="#d6c6ac" stroke-width="3"/>' +
    '<rect x="195" y="79" width="250" height="350" rx="11" fill="#fffaf0"/>' +
    SCBODY('shikishi-print', 184, 68, 272, 372, 17, false) +
    '<path d="M210 104 345 393" stroke="#fff" stroke-width="35" opacity=".08"/>' +
    '<rect x="184" y="68" width="272" height="372" rx="17" fill="none" stroke="#fff" stroke-width="4" opacity=".7"/></g>');

  ART.post = SVG96('post-stamp', BDEF('post', SCDEF('post-print', 176, 98, 288, 196, 5)),
    GROUND(148, 17) + '<g transform="translate(320 252) rotate(4) translate(-320 -252)" filter="url(#sh-post)">' +
    '<rect x="164" y="82" width="312" height="250" rx="14" fill="#fffdf7" stroke="#e4dac8" stroke-width="3"/>' +
    SCBODY('post-print', 176, 98, 288, 196, 5, false) +
    '<rect x="402" y="119" width="48" height="48" rx="5" fill="#f7d9e2" stroke="#e4b9c8" stroke-width="3"/>' +
    '<circle cx="426" cy="143" r="14" fill="none" stroke="#d7a6b7" stroke-width="3"/>' +
    '<path d="M235 319h142m-142 25h174" stroke="#d8cebf" stroke-width="6" stroke-linecap="round"/>' +
    '<ellipse cx="330" cy="279" rx="62" ry="35" fill="none" stroke="#cfa8b5" stroke-width="4" opacity=".7" transform="rotate(-12 330 279)"/>' +
    '<path d="M285 278h87m-73 16h55" stroke="#cfa8b5" stroke-width="3" opacity=".7" transform="rotate(-12 330 279)"/></g>');

  ART.instax = SVG96('instax-photo', BDEF('instax', SCDEF('instax-print', 175, 64, 290, 286, 3)),
    GROUND(150, 18) + '<g transform="translate(320 250) rotate(7) translate(-320 -250)" filter="url(#sh-instax)">' +
    '<rect x="164" y="53" width="312" height="384" rx="8" fill="#f8f3e9" stroke="#fff" stroke-width="3"/>' +
    SCBODY('instax-print', 175, 64, 290, 286, 3, false) +
    '<rect x="175" y="64" width="290" height="286" rx="3" fill="none" stroke="#b9b1a4" stroke-width="2" opacity=".5"/>' +
    '<path d="M183 381h274" stroke="#d8d0c3" stroke-width="3" opacity=".5"/>' +
    '<path d="M177 65h286" stroke="#fff" stroke-width="4" opacity=".7"/></g>');

  ART.laser = SVG96('laser-barcode', BDEF('laser', LG('laser-holo', [['0', '#f7d4e1'], ['.35', '#c4e2ef'], ['.68', '#f5e5ac'], ['1', '#d9c7ea']])) ,
    GROUND(145, 17) + '<g transform="translate(320 250) rotate(-6) translate(-320 -250)" filter="url(#sh-laser)">' +
    '<path d="M188 100h264v300H188z" fill="url(#laser-holo)" stroke="#fff" stroke-width="4"/>' +
    '<path d="M214 100v300" stroke="#fff" stroke-width="3" stroke-dasharray="5 9" opacity=".72"/>' +
    '<circle cx="320" cy="221" r="58" fill="#fff" opacity=".22"/>' +
    '<path d="M283 221q37-52 74 0-37 52-74 0z" fill="#fff" opacity=".3"/>' +
    '<path d="M248 332h144m-144 22h144" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".55"/>' +
    '<path d="M260 375v28m12-28v28m12-28v28m18-28v28m9-28v28m17-28v28m12-28v28m13-28v28m17-28v28m12-28v28" stroke="#5f6270" stroke-width="4" opacity=".55"/>' +
    '<path d="M205 122h66" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".52"/></g>');

  ART.guka = SVG96('guka-layers', BDEF('guka', LG('guka-pink', [['0', '#f8dce6'], ['1', '#d6b9dc']])) ,
    GROUND(123, 15) + '<g filter="url(#sh-guka)">' +
    '<rect x="214" y="126" width="212" height="254" rx="28" fill="#d3c4e3" transform="rotate(8 320 253)"/>' +
    '<rect x="225" y="116" width="190" height="260" rx="26" fill="#f6e8ef" stroke="#fff" stroke-width="5" transform="rotate(-5 320 246)"/>' +
    '<rect x="239" y="132" width="162" height="224" rx="20" fill="url(#guka-pink)"/>' +
    '<circle cx="320" cy="218" r="42" fill="#fff" opacity=".35"/>' +
    '<path d="M276 298q44-38 88 0" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".58"/>' +
    '<path d="M258 154h48" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".55"/></g>');

  ART.sticker = SVG96('sticker-diecut', BDEF('sticker', SCDEF('sticker-print', 172, 108, 296, 260, 50)),
    GROUND(144, 17) + '<g transform="translate(320 242) rotate(-7) translate(-320 -242)" filter="url(#sh-sticker)">' +
    '<path d="M226 110q94-42 188 0 42 94 0 188-94 42-188 0-42-94 0-188z" fill="#fffdf7" stroke="#e9e2d7" stroke-width="4"/>' +
    SCBODY('sticker-print', 172, 108, 296, 260, 50, false) +
    '<path d="M201 160 378 337" stroke="#fff" stroke-width="18" opacity=".18"/>' +
    '<path d="M212 137h58" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".62"/></g>');

  ART.film = SVG96('film-frames', BDEF('film', SCDEF('film-print', 248, 142, 144, 190, 4)),
    GROUND(126, 16) + '<g transform="translate(320 250) rotate(4) translate(-320 -250)" filter="url(#sh-film)">' +
    '<rect x="218" y="80" width="204" height="340" rx="18" fill="#414853"/>' +
    '<rect x="232" y="96" width="176" height="308" rx="12" fill="#f6efe4"/>' +
    SCBODY('film-print', 248, 142, 144, 190, 4, false) +
    '<path d="M248 365h144" stroke="#c7bbaa" stroke-width="5" stroke-linecap="round"/>' +
    '<g fill="#aeb6c0"><rect x="232" y="110" width="22" height="12" rx="3"/><rect x="270" y="110" width="22" height="12" rx="3"/><rect x="308" y="110" width="22" height="12" rx="3"/><rect x="346" y="110" width="22" height="12" rx="3"/><rect x="384" y="110" width="22" height="12" rx="3"/><rect x="232" y="378" width="22" height="12" rx="3"/><rect x="270" y="378" width="22" height="12" rx="3"/><rect x="308" y="378" width="22" height="12" rx="3"/><rect x="346" y="378" width="22" height="12" rx="3"/><rect x="384" y="378" width="22" height="12" rx="3"/></g></g>');

  ART.stamp = SVG96('stamp-imprint', BDEF('stamp', LG('stamp-ink', [['0', '#f3c6d6'], ['1', '#d990aa']])) ,
    GROUND(139, 17) + '<g filter="url(#sh-stamp)">' +
    '<ellipse cx="259" cy="171" rx="72" ry="28" fill="#dceef7"/>' +
    '<path d="M215 172v58c0 38 88 38 88 0v-58z" fill="#dceef7"/>' +
    '<path d="M228 224h62l20 48H208z" fill="#bcdcef"/>' +
    '<rect x="198" y="270" width="174" height="66" rx="12" fill="#eef7fd" stroke="#9fc4dd" stroke-width="5"/>' +
    '<path d="M220 303h130" stroke="url(#stamp-ink)" stroke-width="14" stroke-linecap="round"/>' +
    '<g transform="rotate(-12 433 349)"><circle cx="433" cy="349" r="67" fill="url(#stamp-ink)" opacity=".32"/>' +
    '<circle cx="433" cy="349" r="51" fill="none" stroke="#d990aa" stroke-width="6" opacity=".75"/>' +
    '<path d="M433 315v68m-34-34h68" stroke="#fff" stroke-width="10" stroke-linecap="round" opacity=".78"/></g></g>');

  ART.crystal = SVG96('crystal-magnet', BDEF('crystal', SCDEF('crystal-inner', 240, 145, 160, 220, 40)),
    GROUND(139, 17) + '<g transform="translate(320 238) rotate(6) translate(-320 -238)" filter="url(#sh-crystal)">' +
    '<rect x="218" y="118" width="204" height="264" rx="48" fill="#dcecf4" stroke="#fff" stroke-width="5"/>' +
    '<rect x="240" y="145" width="160" height="220" rx="40" fill="url(#crystal-glass)"/>' +
    '<path d="M240 282q40-28 80 0t80 0v83H240Z" fill="#c5e0ec" opacity=".7"/>' +
    '<path d="M283 319l17-91 22 91z" fill="#fff" opacity=".86"/>' +
    '<path d="M318 326l22-123 24 123z" fill="#fff" opacity=".92"/>' +
    '<path d="M354 318l18-70 19 70z" fill="#fff" opacity=".78"/>' +
    '<path d="M265 178h52" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".66"/>' +
    GLIT(361, 182, 11, '#f5d76e', .82) + '</g>');

  ART.parfum = SVG96('parfum-bottle', BDEF('parfum', LG('parfum-rose', [['0', '#f4c6d5'], ['1', '#df97ad']])) ,
    GROUND(108, 15) + '<g filter="url(#sh-parfum)">' +
    '<rect x="285" y="76" width="70" height="62" rx="15" fill="url(#parfum-gold)"/>' +
    '<path d="M296 136v44h48v-44z" fill="#e8f1f9"/>' +
    '<rect x="248" y="174" width="144" height="220" rx="42" fill="#f5fafe" stroke="#d5e6f2" stroke-width="5"/>' +
    '<path d="M266 244h108v112a28 28 0 0 1-28 28h-52a28 28 0 0 1-28-28z" fill="url(#parfum-rose)"/>' +
    '<rect x="286" y="274" width="68" height="66" rx="8" fill="#fffaf0" opacity=".9"/>' +
    '<path d="M302 298h36m-36 18h25" stroke="#c99a48" stroke-width="5" stroke-linecap="round"/>' +
    '<path d="M270 198h46" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".62"/></g>');

  ART.bag = SVG96('bag-canvas', BDEF('bag', LG('bag-cloth', [['0', '#f1e6cf'], ['1', '#cdbb9b']])) ,
    GROUND(140, 17) + '<g filter="url(#sh-bag)">' +
    '<path d="M259 196q-4-112 61-112t61 112" fill="none" stroke="#b8a583" stroke-width="18"/>' +
    '<path d="M259 196q-4-112 61-112t61 112" fill="none" stroke="#e6d7ba" stroke-width="11"/>' +
    '<path d="M208 176h224l-18 232H226z" fill="url(#bag-cloth)" stroke="#bfae8f" stroke-width="4"/>' +
    '<path d="M226 196h188" stroke="#fff" stroke-width="5" opacity=".45"/>' +
    '<rect x="278" y="274" width="84" height="62" rx="8" fill="#f7efdf" stroke="#c9b89a" stroke-width="3"/>' +
    '<path d="M298 296h44m-44 18h29" stroke="#b9a788" stroke-width="5" stroke-linecap="round"/>' +
    '<path d="M244 222v152m152-152v152" stroke="#b8a583" stroke-width="3" opacity=".36"/></g>');

  ART.doll = SVG96('doll-back', BDEF('doll', LG('doll-hair', [['0', '#6f5961'], ['1', '#463c45']]) + LG('doll-dress', [['0', '#f1c7d5'], ['1', '#c98fa7']])) ,
    GROUND(112, 15) + '<g filter="url(#sh-doll)">' +
    '<path d="M257 175q-8-79 63-79t63 79v95q-63 38-126 0z" fill="url(#doll-hair)"/>' +
    '<path d="M268 145q52-42 104 0m-94 21q42-34 84 0m-74 23q32-25 64 0" fill="none" stroke="#9a7e87" stroke-width="5" opacity=".55"/>' +
    '<path d="M276 241h88l54 154H222z" fill="url(#doll-dress)"/>' +
    '<path d="M252 306q68 30 136 0m-124 47q56 25 112 0" fill="none" stroke="#fff" stroke-width="4" opacity=".32"/>' +
    '<path d="M286 245q34 24 68 0" fill="none" stroke="#f6e2ea" stroke-width="12"/>' +
    '<path d="M320 104c-22-24-52-11-45 12 5 17 30 22 45-12z" fill="#e7bd63"/>' +
    '<path d="M320 104c22-24 52-11 45 12-5 17-30 22-45-12z" fill="#e7bd63"/>' +
    '<circle cx="320" cy="104" r="13" fill="#f4d78e"/>' +
    '<path d="M278 395v32m84-32v32" stroke="#d9b7a4" stroke-width="18" stroke-linecap="round"/></g>');

  ART.plushk = SVG96('plushk-strap', BDEF('plushk', RG('plushk-cream', [['0', '#fffdf3'], ['.58', '#eee2c9'], ['1', '#cbbba0']]) + LG('plushk-strap', [['0', '#c4dce8'], ['1', '#7fa9bf']])) ,
    GROUND(145, 18) + '<g filter="url(#sh-plushk)">' +
    '<path d="M393 232c78-30 104-116 55-157" fill="none" stroke="#6f93a6" stroke-width="20" stroke-linecap="round" opacity=".18" transform="translate(5 7)"/>' +
    '<path d="M393 232c78-30 104-116 55-157" fill="none" stroke="url(#plushk-strap)" stroke-width="17" stroke-linecap="round"/>' +
    '<path d="M400 224c61-30 84-91 49-131" fill="none" stroke="#e7f2f6" stroke-width="4" stroke-linecap="round" opacity=".6"/>' +
    RING(448, 74, 24, '#d5ad5e', 8) +
    '<path d="M354 238c-50-28-66-79-38-115 24-30 63-36 97-20 37-44 107-30 125 12 20 43-5 86-44 102 14 37-4 74-37 91-38 19-81 0-97-30-31 12-62-2-74-22-14-19-11-42 2-57-17-9-24-31-17-50 7-20 29-31 51-27 12-36 49-56 84-47 33 8 54 35 56 66 32 1 60 21 68 49 9 34-10 64-40 75-13 39-47 65-83 60-32 39-86 50-126 23z" fill="url(#plushk-cream)"/>' +
    '<path d="M346 246c20 24 50 30 74 14" fill="none" stroke="#b5a58c" stroke-width="4" stroke-linecap="round" stroke-dasharray="4 8" opacity=".55"/>' +
    '<path d="M384 211c-15-20-10-42 8-53 17-10 37-3 44 12-18-8-32 1-34 15-2 12 3 22 12 28-11 8-22 8-30-2z" fill="#c48c9d"/>' +
    '<path d="M304 182q28-26 57-18" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" opacity=".32"/></g>');

  ART.plush = SVG96('plush-seated', BDEF('plush', RG('plush-cream', [['0', '#fffdf3'], ['.58', '#eee2c9'], ['1', '#cbbba0']])) ,
    GROUND(138, 17) + '<g filter="url(#sh-plush)">' +
    '<circle cx="262" cy="170" r="44" fill="url(#plush-cream)"/><circle cx="378" cy="170" r="44" fill="url(#plush-cream)"/>' +
    '<ellipse cx="320" cy="232" rx="118" ry="108" fill="url(#plush-cream)"/>' +
    '<ellipse cx="320" cy="330" rx="96" ry="112" fill="url(#plush-cream)"/>' +
    '<ellipse cx="247" cy="330" rx="42" ry="66" fill="url(#plush-cream)" transform="rotate(18 247 330)"/>' +
    '<ellipse cx="393" cy="330" rx="42" ry="66" fill="url(#plush-cream)" transform="rotate(-18 393 330)"/>' +
    '<ellipse cx="270" cy="414" rx="45" ry="30" fill="url(#plush-cream)"/><ellipse cx="370" cy="414" rx="45" ry="30" fill="url(#plush-cream)"/>' +
    '<path d="M320 288v66m-30 18q30 22 60 0" fill="none" stroke="#c8b89f" stroke-width="4" stroke-linecap="round" stroke-dasharray="4 7" opacity=".6"/>' +
    '<path d="M279 172q41-28 82 0" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".3"/></g>');

  ART.bookmk = SVG96('bookmk-magnetic', BDEF('bookmk', LG('bookmk-sky', [['0', '#c8e2ef'], ['1', '#d9c7e5']])) ,
    GROUND(100, 14) + '<g transform="translate(320 250) rotate(-4) translate(-320 -250)" filter="url(#sh-bookmk)">' +
    '<path d="M267 88h106v324l-53-34-53 34z" fill="url(#bookmk-sky)" stroke="#fff" stroke-width="5"/>' +
    '<path d="M282 105h76v274l-38-25-38 25z" fill="#fff" opacity=".24"/>' +
    '<circle cx="320" cy="194" r="35" fill="#fff2cf" opacity=".78"/>' +
    '<path d="M286 294q34-42 68 0v72h-68z" fill="#8faec5" opacity=".72"/>' +
    '<path d="M298 337h44" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".6"/>' +
    '<rect x="287" y="366" width="66" height="15" rx="7" fill="#d9b65f"/></g>');

  ART.ear = SVG96('ear-drop', BDEF('ear'),
    GROUND(104, 14) + '<g filter="url(#sh-ear)">' +
    RING(246, 159, 31, '#d5ad5e', 7) + RING(394, 159, 31, '#d5ad5e', 7) +
    '<path d="M246 190v54m148-54v54" stroke="#d5ad5e" stroke-width="7"/>' +
    '<path d="M246 244c-38 48-31 94 0 94s38-46 0-94z" fill="#f2c6d5" stroke="#fff" stroke-width="4"/>' +
    '<path d="M394 244c-38 48-31 94 0 94s38-46 0-94z" fill="#c4e2ef" stroke="#fff" stroke-width="4"/>' +
    '<path d="M231 286q15 22 30 0m117 0q15 22 30 0" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".62"/></g>');

  ART.ring = SVG96('ring-gem', BDEF('ring'),
    GROUND(111, 15) + '<g transform="translate(320 278) rotate(-8) translate(-320 -278)" filter="url(#sh-ring)">' +
    '<circle cx="320" cy="292" r="104" fill="none" stroke="url(#ring-gold)" stroke-width="30"/>' +
    '<circle cx="320" cy="292" r="104" fill="none" stroke="#fff0b8" stroke-width="5" opacity=".55"/>' +
    '<path d="M278 185h84l30 42-72 50-72-50z" fill="url(#ring-gold)"/>' +
    '<path d="M320 197l31 31-31 31-31-31z" fill="#f2c6d5"/>' +
    '<path d="M320 197l31 31h-62z" fill="#fff0f4" opacity=".72"/>' +
    '<path d="M289 228h62l-31 31z" fill="#c98fa7" opacity=".58"/></g>');

  ART.neck = SVG96('neck-drop', BDEF('neck'),
    GROUND(107, 14) + '<g filter="url(#sh-neck)">' +
    '<path d="M211 120q109 232 218 0" fill="none" stroke="url(#neck-gold)" stroke-width="8"/>' +
    '<path d="M211 120q109 232 218 0" fill="none" stroke="#fff0b8" stroke-width="3" opacity=".5"/>' +
    RING(320, 337, 20, '#d5ad5e', 6) +
    '<path d="M320 356c-48 57-38 107 0 107s48-50 0-107z" fill="#c4e2ef" stroke="#fff" stroke-width="4"/>' +
    '<path d="M300 405q20 25 40 0" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".62"/></g>');

  ART.brace = SVG96('brace-beads', BDEF('brace'),
    GROUND(120, 15) + '<g transform="translate(320 252) rotate(-12) translate(-320 -252)" filter="url(#sh-brace)">' +
    '<ellipse cx="320" cy="252" rx="137" ry="92" fill="none" stroke="#c7b28f" stroke-width="5"/>' +
    '<circle cx="207" cy="205" r="24" fill="#f2c6d5"/><circle cx="247" cy="169" r="24" fill="#f7e3b5"/>' +
    '<circle cx="302" cy="157" r="24" fill="#c4e2ef"/><circle cx="360" cy="169" r="24" fill="#d9c7e5"/>' +
    '<circle cx="407" cy="205" r="24" fill="#f2c6d5"/><circle cx="425" cy="262" r="24" fill="#f7e3b5"/>' +
    '<circle cx="399" cy="318" r="24" fill="#c4e2ef"/><circle cx="349" cy="345" r="24" fill="#d9c7e5"/>' +
    '<circle cx="291" cy="345" r="24" fill="#f2c6d5"/><circle cx="241" cy="318" r="24" fill="#f7e3b5"/>' +
    '<circle cx="215" cy="262" r="24" fill="#c4e2ef"/>' +
    '<path d="M238 184q82-57 164 0" fill="none" stroke="#fff" stroke-width="5" opacity=".35"/></g>');

  ART.beret = SVG96('beret-brim', BDEF('beret', RG('beret-cloth', [['0', '#efb7c9'], ['.65', '#c98fa7'], ['1', '#9f6f85']])) ,
    GROUND(143, 17) + '<g transform="translate(320 250) rotate(-7) translate(-320 -250)" filter="url(#sh-beret)">' +
    '<path d="M196 292q-18-141 124-166 142 25 124 166-124 55-248 0z" fill="url(#beret-cloth)"/>' +
    '<path d="M176 300q144 70 288 0 22 54-144 70-166-16-144-70z" fill="#a9778d"/>' +
    '<path d="M188 306q132 54 264 0" fill="none" stroke="#fff" stroke-width="6" opacity=".28"/>' +
    '<path d="M320 128v-34" stroke="#9f6f85" stroke-width="16" stroke-linecap="round"/>' +
    '<circle cx="320" cy="91" r="13" fill="#c98fa7"/>' +
    '<path d="M229 217q91-46 182 0" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".18"/>' +
    '<g fill="#fff" opacity=".16"><circle cx="260" cy="250" r="5"/><circle cx="298" cy="272" r="4"/><circle cx="352" cy="252" r="5"/><circle cx="390" cy="225" r="4"/></g></g>');

  ART.umb = SVG96('umbrella-canopy', BDEF('umb', LG('umb-canopy', [['0', '#f3c9d9'], ['.5', '#d8c9e7'], ['1', '#b8d9e8']])) ,
    GROUND(148, 17) + '<g filter="url(#sh-umb)">' +
    '<path d="M153 280q22-176 167-176t167 176q-56-38-111 0-56-38-112 0-55-38-111 0z" fill="url(#umb-canopy)" stroke="#fff" stroke-width="4"/>' +
    '<path d="M320 104v282q0 62 62 62 37 0 37-34" fill="none" stroke="#b99a62" stroke-width="13" stroke-linecap="round"/>' +
    '<path d="M320 112v270" stroke="#fff" stroke-width="4" opacity=".42"/>' +
    '<path d="M212 196q108-70 216 0" fill="none" stroke="#fff" stroke-width="6" opacity=".3"/>' +
    '<path d="M320 104q-28-34 0-55 28 21 0 55z" fill="#d5ad5e"/></g>');

  XZ.SHOP_ART = ART;
  /* 图种反查：gid → 目录条目的 a；cat → 定制品类的 a（定制谷子没有 gid）。 */
  XZ.goodsArtKind = function (ref) {
    if (ref && ref.a) return ref.a;
    if (ref && ref.gid) { var gd = XZ.goodsOf(ref.gid); if (gd && gd.a) return gd.a; }
    if (ref && ref.cat) {
      var i, cs = XZ.CUSTOM_CATS;
      for (i = 0; i < cs.length; i++) if (cs[i].cat === ref.cat && cs[i].a) return cs[i].a;
      var a = XZ.SHOP_GOODS, b = XZ.ONLINE_GOODS;
      for (i = 0; i < a.length; i++) if (a[i].cat === ref.cat && a[i].a) return a[i].a;
      for (i = 0; i < b.length; i++) if (b[i].cat === ref.cat && b[i].a) return b[i].a;
    }
    return '';
  };
  /* 用户自传的图：settings.shopArt = { gid: key }——key 是**裸 IDB 钥匙**
     （与 data-media 同一口径，media.url 直取），字节在本机 IDB；
     data: 内联一律不收（settings 不背大图）。 */
  XZ.shopArtKey = function (gid) {
    var m = XZ.data.settings && XZ.data.settings.shopArt;
    var k = m && m[gid];
    return (typeof k === 'string' && k && k.indexOf('data:') !== 0) ? k : '';
  };
  XZ.shopArtSet = function (gid, key) {
    if (!gid || !key || String(key).indexOf('data:') === 0) return null;
    var s = XZ.data.settings || (XZ.data.settings = {});
    if (!s.shopArt || typeof s.shopArt !== 'object') s.shopArt = {};
    s.shopArt[gid] = key;
    XZ.touch();
    return s.shopArt[gid];
  };
  XZ.shopArtDel = function (gid) {
    var s = XZ.data.settings;
    if (s && s.shopArt && s.shopArt[gid]) { delete s.shopArt[gid]; XZ.touch(); return true; }
    return false;
  };
  /* 画一幅谷子图：有自传图 → img[data-media]（各页自己的 hydrate 管）；
     没有的回默认 SVG；连图种都没有（老档条目）→ 字印纸牌（.plain，老路保留）。 */
  XZ.goodsArtHTML = function (ref, cls, em) {
    /* ref 两种来路：账本/订单条目带 gid，目录条目本身的主键叫 id——都认 */
    var gid = (ref && (ref.gid || ref.id)) || '';
    var key = gid ? XZ.shopArtKey(gid) : '';
    var kind = XZ.goodsArtKind(ref);
    var alt = ' alt="' + XZ.esc((ref && (ref.n || ref.name)) || (em || '周边')) + '"';
    if (key) return '<img class="' + (cls || 'goods-art') + ' user" loading="lazy" decoding="async"' + alt + ' data-media="' + XZ.esc(key) + '">';
    if (kind && XZ.SHOP_ART[kind]) {
      /* 每幅默认图自带一整套 <defs>（渐变／滤镜／clipPath），而同一款会在货架、
         购物车、订单、聊天卡里同时出现很多份。ID 不改名的话，url(#...) 认的
         永远是文档里第一份——那一份常在被 hidden 的面板里，渐变解析不到，
         商品本体就整块不画，只剩一枚实心阴影（2026-11-26 线上购买那列全空的真因）。
         给这一份单独命名空间，各自认各自的 defs。 */
      var svg = XZ.SHOP_ART[kind];
      var ns = 'ga' + (XZ._artSeq = (XZ._artSeq || 0) + 1);
      svg = svg.replace(/\bid="([^"]+)"/g, function (_, id) { return 'id="' + ns + '-' + id + '"'; })
               .replace(/url\(#([^)]+)\)/g, function (_, id) { return 'url(#' + ns + '-' + id + ')'; });
      return '<span class="' + (cls || 'goods-art') + '" aria-hidden="true">' + svg + '</span>';
    }
    return '<span class="' + (cls || 'goods-art') + ' plain" aria-hidden="true"><i class="ga-em">' + XZ.esc(em || '物') + '</i></span>';
  };
})();
