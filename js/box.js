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
  XZ.boxGapCfg = function () {
    var k = (XZ.data.settings && XZ.data.settings.boxGap) || 'norm';
    if (!XZ.BOX_GAP_PRESETS[k]) k = 'norm';
    var c = XZ.BOX_GAP_PRESETS[k];
    return { k: k, n: c.n, min: c.min, max: c.max };
  };
  function boxGap() {
    var c = XZ.boxGapCfg();
    return (c.min + Math.random() * (c.max - c.min)) * 60000;
  }
  /* 换节奏：存设置，并把已经排得太远的那几次钟收进新范围（快档当场见效） */
  XZ.boxSetGap = function (k) {
    if (!XZ.BOX_GAP_PRESETS[k]) k = 'norm';
    XZ.data.settings.boxGap = k;
    var c = XZ.boxGapCfg();
    var d = XZ.data.boxes || {};
    Object.keys(d).forEach(function (cid) {
      var g = d[cid];
      if (g && typeof g.nextAt === 'number' && g.nextAt > Date.now() + c.max * 60000)
        g.nextAt = Date.now() + boxGap();
    });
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
    if (typeof g.left !== 'number' || !isFinite(g.left) || g.left < 0) g.left = XZ.BOX_DAILY;
    if (typeof g.spent !== 'number' || !isFinite(g.spent)) g.spent = 0;
    if (g.payMe !== 'ta') g.payMe = 'me';
    /* TA 拆我的周边只花 TA 自己的余额（2026-11-19 用户口径）；旧档的 'me' 一并纠正 */
    g.payTa = 'ta';
    var today = new Date().toDateString();
    if (g.day !== today) { g.day = today; g.left = XZ.BOX_DAILY; }
    if (typeof g.nextAt !== 'number' || !isFinite(g.nextAt))
      g.nextAt = Date.now() + GAP_SEED_MIN + Math.random() * (GAP_SEED_MAX - GAP_SEED_MIN);
    else if (g.nextAt > Date.now() + XZ.boxGapCfg().max * 60000)
      g.nextAt = Date.now() + boxGap();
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
    if (!XZ.permOn('box')) return;
    var cs = (XZ.data.contacts && XZ.data.contacts.length)
      ? XZ.data.contacts : [{ id: 'c0' }];
    cs.forEach(function (c) {
      if (!c || !c.id) return;
      var g = XZ.boxRoot(c.id);
      if (Date.now() < g.nextAt) return;
      /* 夜间免打扰（2026-11-20）：夜里 TA 不来拆盲盒——到点让过去，钟往后排，不补拆。 */
      if (XZ.nightOn && XZ.nightOn()) { g.nextAt = Date.now() + boxGap(); return; }
      g.nextAt = Date.now() + boxGap();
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
        var say = XZ.pick('main');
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
    var s = XZ.data.settings || (XZ.data.settings = {});
    var mode = s.urgeMode || 'page';
    if (mode === 'off') return;
    /* 跟「TA 来抽你的周边」总开关联动：这个行为关着，就别再催人补货。 */
    if (!XZ.permOn('box')) return;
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
    var cid = (XZ.data.contacts && XZ.data.contacts[0] && XZ.data.contacts[0].id) || 'c0';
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
    g.bought = out.slice(0, XZ.SHOP_KEEP);
    return g.bought;
  };
  /* 兼容别名（展柜/量具的老口径） */
  XZ.shopBook = function (cid) { return XZ.buyBook(cid); };
  XZ.buyAdd = function (cid, e) {
    if (!e) return null;
    var g = XZ.boxRoot(cid);
    XZ.buyBook(cid);                 /* 先清洗一遍，再往最前面塞新的 */
    g.bought.unshift(e);
    if (g.bought.length > XZ.SHOP_KEEP) g.bought.length = XZ.SHOP_KEEP;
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

  /* 我在店里买一件（逛周边店渠道，我的那侧）：确定性，看见什么拿什么。
     余额可透支为负（抽赏/红包同口径）；0 元件免费。落 system＋谷子卡＋小票。 */
  XZ.storeBuyMe = function (cid, gid) {
    var c = cid || XZ.contactId();
    var gd = XZ.goodsOf(gid);
    if (!gd) return null;
    /* 补货池里的单品只在挂着「本期限定」时买得成（现货售罄就等补货） */
    if (XZ.STORE_MORE && XZ.STORE_MORE.some(function (x) { return x.id === gid; }) &&
        XZ.storeNowGoods(c) && XZ.storeNowGoods(c).id !== gid) return null;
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
    var gd = XZ.goodsOf(gid);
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
    var it = gid ? XZ.goodsOf(gid) : null;
    if (!it) it = XZ.SHOP_GOODS[Math.floor(Math.random() * XZ.SHOP_GOODS.length)];
    if (!it) return null;
    var fen = it.p || 0;
    var w = XZ.rpWallet(c);
    if ((w.ta || 0) < fen) return null;
    payFen('ta', fen, c);
    var at = Date.now();
    var e = {
      id: 'sh_' + at.toString(36) + '_' + it.id + Math.floor(Math.random() * 900 + 100),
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
    if (!XZ.permOn('shop')) return;
    var cs = (XZ.data.contacts && XZ.data.contacts.length)
      ? XZ.data.contacts : [{ id: 'c0' }];
    cs.forEach(function (c) {
      if (!c || !c.id) return;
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

  /* ---------- 店里补货（2026-11-21 查资料回填：现货售罄→补货是谷子店的标准节奏）----------
     隔一阵从补货池（STORE_MORE 六件）里上一件「本期限定」，替换上一期——
     没赶上就等下一轮（限时受注的口径：错过了等复刻）。落一行 system 门铃；
     货架顶部挂「本期限定」一格，在挂期间照价买（storeBuyMe 认它），TA 也会赶限定。
     不挂权限闸——补货是「店」的行为，不是我/TA 的行为；夜里照补（货是白天到的）。 */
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
      XZ.push('system', '谷子店上了新货——本期限定「' + it.n + '」，想要就得趁这一轮', null, c.id);
      XZ.touch();
    });
  };
  /* 这一刻店里挂没挂限定、挂的是哪件 */
  XZ.storeNowGoods = function (cid) {
    var g = XZ.boxRoot(cid);
    var it = g.storeNow ? XZ.goodsOf(g.storeNow) : null;
    return (it && XZ.STORE_MORE.some(function (x) { return x.id === it.id; })) ? it : null;
  };

  /* TA 网购与定制的钟＋订单结算（buyTick，挂 app.js 的 30 秒钟，shopTick 同族）：
     · TA 网购：8~20 小时一单，付钱在先（余额不够这一趟不下单），包裹 25~70 分钟后到；
       到了 TA 自己拆——system＋谷子卡＋小票，订单出列。
     · TA 定制：26~60 小时一单（最稀罕的一条路），制作 90~240 分钟；
       做好了 TA 自己取——同上落三样。
     · 我那侧的订单到点只改 status:'ready'（等亲手拆），不自动落。
     夜里 TA 不下单也不拆包裹（夜间免打扰同口径：到点让过去、钟往后排；
     已在途的包裹照常到——快递不认识宵禁）。 */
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
          if (o.status !== 'ready') { o.status = 'ready'; dirty = true; }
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
        dirty = true;
      });
      if (dirty) XZ.touch();
    });
  };

  /* ---------- 谷子的默认图（2026-11-21 三改：不要画人）----------
     店／网店／定制的谷子每件默认配一幅彩色商品图，照真谷子形制画
     （吧唧＝金属圈锡徽章、立牌＝亚克力角色牌＋透明底座、流沙＝液体亮片、
     毛绒＝团子……）。⚠ 三改口径：**画面上不画人脸／签名小人**——先前那副
     CHIBI 粉发小人贴在十几件上，缩到货架 44~64px 小格五官糊成一团＝脏点，
     用户三度评「画人太丑，不要画人」。第四改（v84）：满屏同一颗星又太单调，
     改为**一物一符号**——每件按自己的工艺给专属识别元素：礼盒＝缎带结、
     吧唧＝镭射六瓣膜、立牌＝亚克力厚边＋月牙、印章＝盖出的印迹、
     冰箱贴＝磁片＋水晶簇、胶片＝齿孔＋画格风景、娃娃＝背影蝴蝶结……
     全站默认图**不画人、不用星**，靠形制本身区分。
     ⚠ 这是**内容图**（商品照片层），同头像/毛色：用户内容不上全站「只冰蓝」
     的 UI 规矩；UI 件照旧灰阶。用户可以给任何一件换上自己的图
     （media.pickImage 压缩落库，settings.shopArt 记裸钥匙），「撤掉」回默认。
     认不出图种的（老档条目）回字印纸牌——那条老路保留。code-as-data、离线可用。 */
  var SVG96 = function (defs, body) {
    return '<svg viewBox="0 0 96 96" aria-hidden="true">' +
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
  var SPARK = function (cx, cy, r, fill, op) {
    return '<path d="M' + cx + ' ' + (cy - r) +
      'L' + (cx + r * 0.3).toFixed(1) + ' ' + (cy - r * 0.3).toFixed(1) +
      'L' + (cx + r) + ' ' + cy +
      'L' + (cx + r * 0.3).toFixed(1) + ' ' + (cy + r * 0.3).toFixed(1) +
      'L' + cx + ' ' + (cy + r) +
      'L' + (cx - r * 0.3).toFixed(1) + ' ' + (cy + r * 0.3).toFixed(1) +
      'L' + (cx - r) + ' ' + cy +
      'L' + (cx - r * 0.3).toFixed(1) + ' ' + (cy - r * 0.3).toFixed(1) + 'Z"' +
      ' fill="' + fill + '"' + (op != null ? ' opacity="' + op + '"' : '') + '/>';
  };
  var HAIR = function () { return LG('xz-hair', [['0', '#b3d5ec'], ['1', '#8fb8d8']]); };
  var HAIRP = function () { return LG('xz-hairp', [['0', '#f6c1cf'], ['1', '#eb9ab4']]); };
  var GOLD = function () { return LG('xz-gold', [['0', '#f6d878'], ['1', '#d9a53f']]); };
  var RING = function (cx, cy, r, c) {
    return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + (c || '#e0b44f') + '" stroke-width="3"/>';
  };
  var GLIT = function (cx, cy, r, c) {
    return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + c + '"/>';
  };
  XZ.SHOP_ART = {
    _def: SVG96(GOLD() + LG('df-side', [['0', '#f3f6fa'], ['1', '#dde7f0']]),
      '<path d="M22 36 48 24l26 12-26 12z" fill="url(#xz-gold)"/>' +
      '<path d="M28 40v22l20 10 20-10V40z" fill="url(#df-side)"/>' +
      '<path d="M48 48v24" stroke="#c9d6e2" stroke-width="3"/>' +
      /* 礼盒的专属符号＝缎带蝴蝶结（不是星） */
      '<path d="M48 25c-8-9-18-7-16 1 1 5 9 6 16-1z" fill="#e7bd63"/>' +
      '<path d="M48 25c8-9 18-7 16 1-1 5-9 6-16-1z" fill="#e7bd63"/>' +
      '<circle cx="48" cy="25" r="3.4" fill="#f6d878"/>' +
      '<path d="M44 28l-5 12M52 28l5 12" stroke="#e0b44f" stroke-width="2.4" stroke-linecap="round"/>'),
    /* 吧唧：锡徽章的专属符号＝镭射膜六瓣分色＋马口铁高光弧（不靠人像、不靠星） */
    badge: SVG96(GOLD(),
      '<circle cx="48" cy="47" r="33" fill="url(#xz-gold)"/>' +
      '<circle cx="48" cy="47" r="28.5" fill="#fffdf8"/>' +
      '<path d="M48 47 L48 20 A27 27 0 0 1 71 33 Z" fill="#f9c9d6" opacity=".75"/>' +
      '<path d="M48 47 L71 33 A27 27 0 0 1 71 61 Z" fill="#bfe0f2" opacity=".75"/>' +
      '<path d="M48 47 L71 61 A27 27 0 0 1 48 74 Z" fill="#f5e3a8" opacity=".8"/>' +
      '<path d="M48 47 L48 74 A27 27 0 0 1 25 61 Z" fill="#f9c9d6" opacity=".7"/>' +
      '<path d="M48 47 L25 61 A27 27 0 0 1 25 33 Z" fill="#bfe0f2" opacity=".7"/>' +
      '<path d="M48 47 L25 33 A27 27 0 0 1 48 20 Z" fill="#f5e3a8" opacity=".75"/>' +
      '<circle cx="48" cy="47" r="8" fill="#fffdf8"/>' +
      '<circle cx="48" cy="47" r="28.5" fill="none" stroke="#e7bd63" stroke-width="1.6"/>' +
      '<path d="M30 31a26 26 0 0 1 17-8" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".62" fill="none"/>' +
      '<path d="M44 87h8" stroke="#c9b688" stroke-width="3" stroke-linecap="round"/>'),
    /* 立牌：专属符号＝亚克力厚度边＋透明底座，牌面一块月牙 */
    stand: SVG96(LG('sd-ac', [['0', '#dceefb'], ['1', '#bcdcef']]),
      '<rect x="30" y="14" width="40" height="48" rx="5" fill="#a9cde4" opacity=".5"/>' +
      '<rect x="27" y="12" width="40" height="48" rx="5" fill="url(#sd-ac)"/>' +
      '<rect x="27" y="12" width="40" height="48" rx="5" fill="none" stroke="#9fc4dd" stroke-width="2"/>' +
      '<path d="M52 24a11 11 0 1 0 7 18 11 11 0 0 1-7-18z" fill="#f5d76e"/>' +
      '<path d="M31 17h8" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".9"/>' +
      '<path d="M30 52 60 22" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".35"/>' +
      '<path d="M33 60h28l8 12H25z" fill="#e6f2fb"/>' +
      '<path d="M33 60h28l8 12H25z" fill="none" stroke="#bcdcef" stroke-width="2"/>' +
      '<path d="M33 60h28" stroke="#fff" stroke-width="2" opacity=".8"/>'),
    /* 摇摇乐：专属符号＝吊环＋两侧摆动弧，圆牌里是会晃的亮片 */
    swing: SVG96(LG('sw-sky', [['0', '#f9d3e0'], ['1', '#bfe0f2']]),
      RING(48, 13, 4.5) + '<path d="M48 17v5" stroke="#e0b44f" stroke-width="3"/>' +
      '<path d="M30 22q-5 6-3 12M66 22q5 6 3 12" stroke="#d9b45e" stroke-width="2" fill="none" stroke-linecap="round" opacity=".8"/>' +
      '<circle cx="48" cy="52" r="26" fill="url(#sw-sky)"/>' +
      '<circle cx="48" cy="52" r="26" fill="none" stroke="#eec9d8" stroke-width="2.4"/>' +
      GLIT(40, 46, 3.2, '#fff') + GLIT(57, 43, 2.4, '#f5d76e') +
      GLIT(52, 62, 2.8, '#fff') + GLIT(36, 60, 2, '#e8a8bd') + GLIT(60, 58, 1.8, '#fff') +
      '<path d="M35 36a20 20 0 0 1 12-6" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none" opacity=".65"/>'),
    /* 纸雕灯：专属符号＝灯罩里层层纸雕剪影透暖光 */
    lamp: SVG96(LG('lp-glow', [['0', '#3a5170'], ['1', '#e8c877']]),
      '<path d="M48 10v7M28 16l5 5M68 16l-5 5" stroke="#f0cf7a" stroke-width="3" stroke-linecap="round"/>' +
      '<rect x="33" y="26" width="30" height="46" rx="11" fill="#2e3f55"/>' +
      '<rect x="37" y="30" width="22" height="38" rx="8" fill="url(#lp-glow)"/>' +
      '<path d="M37 58l7-9 6 7 4-6 5 8z" fill="#2e3f55" opacity=".55"/>' +
      '<path d="M37 64q6-7 11 0t11 0v4H37z" fill="#2e3f55" opacity=".7"/>' +
      '<circle cx="50" cy="40" r="4" fill="#fff2cc" opacity=".9"/>' +
      '<path d="M40 78h16" stroke="#e0b44f" stroke-width="3.4" stroke-linecap="round"/>'),
    /* 挂件：专属符号＝金环挂牌里一颗菱形切面宝石 */
    charm: SVG96(GOLD(),
      RING(48, 14, 4.5) + '<path d="M48 18v8" stroke="#e0b44f" stroke-width="3"/>' +
      '<rect x="30" y="30" width="36" height="40" rx="11" fill="#dceefb" opacity=".95"/>' +
      '<rect x="30" y="30" width="36" height="40" rx="11" fill="none" stroke="#bcdcef" stroke-width="2"/>' +
      '<path d="M48 38l11 11-11 11-11-11z" fill="url(#xz-gold)"/>' +
      '<path d="M48 38l11 11H37z" fill="#f9e6a8"/>' +
      '<path d="M37 49h22l-11 11z" fill="#c8973a" opacity=".8"/>' +
      '<path d="M31 34h7" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".85"/>'),
    /* 流沙：专属符号＝会流的沙浪＋悬浮气泡 */
    sflow: SVG96(GOLD() + LG('sf-sea', [['0', '#f6c9d8'], ['1', '#a9d0e8']]),
      RING(48, 14, 4.5) + '<path d="M48 18v5" stroke="#e0b44f" stroke-width="3"/>' +
      '<rect x="29" y="24" width="38" height="56" rx="15" fill="url(#sf-sea)" opacity=".92"/>' +
      '<rect x="29" y="24" width="38" height="56" rx="15" fill="none" stroke="#eec9d8" stroke-width="2.4"/>' +
      GLIT(40, 38, 3, '#fff') + GLIT(55, 33, 2, '#fff') + GLIT(58, 69, 2.4, '#fff') +
      '<path d="M33 54c5-3.6 10-3.6 15 0s10 3.6 15 0" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" opacity=".9"/>' +
      '<path d="M33 62c5-3.6 10-3.6 15 0s10 3.6 15 0" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" opacity=".7"/>' +
      GLIT(38, 70, 1.8, '#f5d76e') + GLIT(50, 72, 1.6, '#fff')),
    /* 金属挂件：专属符号＝金字牌上的压印内框与刻线 */
    metal: SVG96(GOLD(),
      RING(48, 13, 4.5) + '<path d="M48 17v8" stroke="#d9a53f" stroke-width="3"/>' +
      '<rect x="31" y="28" width="34" height="42" rx="9" fill="url(#xz-gold)"/>' +
      '<rect x="31" y="28" width="34" height="42" rx="9" fill="none" stroke="#c8973a" stroke-width="2"/>' +
      '<rect x="36" y="34" width="24" height="30" rx="5" fill="none" stroke="#fff8e1" stroke-width="1.6" opacity=".85"/>' +
      '<path d="M40 43h16M40 48h16M40 53h12" stroke="#fff8e1" stroke-width="2" stroke-linecap="round" opacity=".8"/>' +
      '<path d="M38 37l9-7" stroke="#fff8e1" stroke-width="3" stroke-linecap="round" opacity=".55"/>'),
    /* 夹子：专属符号＝两个弹簧圆孔＋中间铆钉 */
    clip: SVG96(null, '<path d="M30 72V40l18-13 18 13v32z" fill="#cfe6f6" opacity=".95"/>' +
      '<path d="M30 72V40l18-13 18 13v32" fill="none" stroke="#a9cfdf" stroke-width="2.4"/>' +
      '<path d="M30 48h36" stroke="#9fc4dd" stroke-width="3"/>' +
      '<circle cx="41" cy="27" r="4" fill="none" stroke="#9fc4dd" stroke-width="3"/>' +
      '<circle cx="55" cy="27" r="4" fill="none" stroke="#9fc4dd" stroke-width="3"/>' +
      '<circle cx="48" cy="48" r="4" fill="#e0b44f"/>' +
      '<circle cx="48" cy="48" r="1.6" fill="#fff8e1"/>' +
      '<path d="M34 60h28" stroke="#9fc4dd" stroke-width="2" opacity=".7"/>'),
    /* 色纸【二改】：专属符号＝一幅小风景矢量图——天空渐变＋暖阳＋两层远山＋湖面倒影。
       原先的汉字笔迹／圆点曲线都撤了：任何「点＋弧线」构图缩到小格都有被看成五官的风险，
       直接上风景，干净且认得出是色纸印画。 */
    shikishi: SVG96(
      LG('sk-sky', [['0', '#fde4ee'], ['.55', '#d9ecf8'], ['1', '#bcdcf0']]) +
      LG('sk-far', [['0', '#b9d5ec'], ['1', '#9fc3e0']]) +
      LG('sk-near', [['0', '#8fb8d8'], ['1', '#6f9cc4']]) +
      LG('sk-lake', [['0', '#c9e4f4'], ['1', '#e7d7ee']]),
      '<rect x="19" y="20" width="58" height="56" rx="7" fill="#fffaf0"/>' +
      '<rect x="19" y="20" width="58" height="56" rx="7" fill="none" stroke="#ead9b8" stroke-width="2.4"/>' +
      '<rect x="23" y="24" width="50" height="48" rx="4" fill="url(#sk-sky)"/>' +
      '<circle cx="60" cy="36" r="6.5" fill="#fff3d2"/>' +
      '<circle cx="60" cy="36" r="9.5" fill="none" stroke="#f9d9a8" stroke-width="1.2" opacity=".55"/>' +
      '<path d="M28 34q3-3.6 6-1 3-3.6 6 0" stroke="#fff" stroke-width="2" fill="none" opacity=".85" stroke-linecap="round"/>' +
      '<path d="M43 41q2-2.4 4-1" stroke="#fff" stroke-width="1.6" fill="none" opacity=".7" stroke-linecap="round"/>' +
      '<path d="M23 60 34 46 44 57 55 48 73 63V66H23Z" fill="url(#sk-far)"/>' +
      '<path d="M23 66 32 55 41 64 51 53 62 65 73 59V66H23Z" fill="url(#sk-near)"/>' +
      '<rect x="23" y="66" width="50" height="6" fill="url(#sk-lake)"/>' +
      '<path d="M27 68h13M46 70h18M33 71h9" stroke="#fff" stroke-width="1.2" stroke-linecap="round" opacity=".75"/>' +
      '<rect x="23" y="24" width="50" height="48" rx="4" fill="none" stroke="#fff" stroke-width="1.2" opacity=".5"/>'),
    /* 明信片：专属符号＝邮票＋斜盖的圆形邮戳＋书写线 */
    post: SVG96(LG('po-sky', [['0', '#f9d3e0'], ['1', '#bfe0f2']]),
      '<rect x="17" y="26" width="62" height="44" rx="6" fill="#fff"/>' +
      '<path d="M17 32a6 6 0 0 1 6-6h50a6 6 0 0 1 6 6v15H17z" fill="url(#po-sky)"/>' +
      '<rect x="57" y="34" width="15" height="15" rx="2" fill="#f9d9e2"/>' +
      '<rect x="57" y="34" width="15" height="15" rx="2" fill="none" stroke="#efb9cd" stroke-width="1.6"/>' +
      '<circle cx="64.5" cy="41.5" r="4.5" fill="none" stroke="#e3b8c6" stroke-width="1.4"/>' +
      '<path d="M62 41.5h5" stroke="#e3b8c6" stroke-width="1.2"/>' +
      '<path d="M25 54h24M25 60h28" stroke="#ddd3c2" stroke-width="2.6" stroke-linecap="round"/>' +
      '<ellipse cx="41" cy="44" rx="9" ry="6" fill="none" stroke="#e3b8c6" stroke-width="1.8" transform="rotate(-12 41 44)" opacity=".9"/>' +
      '<path d="M35 44h12" stroke="#e3b8c6" stroke-width="1.4" transform="rotate(-12 41 44)" opacity=".9"/>'),
    /* 贴纸：专属符号＝模切白边＋镭射斜光条 */
    sticker: SVG96(LG('sk-sky', [['0', '#fbe3ec'], ['1', '#d4e9f6']]),
      '<rect x="14" y="12" width="68" height="68" rx="23" fill="#fff"/>' +
      '<rect x="14" y="12" width="68" height="68" rx="23" fill="none" stroke="#e8e2d8" stroke-width="1.6"/>' +
      '<rect x="22" y="20" width="52" height="52" rx="17" fill="url(#sk-sky)"/>' +
      '<path d="M28 58 58 28M34 64 64 34M25 44 44 25" stroke="#fff" stroke-width="3" opacity=".55" stroke-linecap="round"/>' +
      '<path d="M52 62 62 52" stroke="#f2a7bb" stroke-width="3" opacity=".5" stroke-linecap="round"/>' +
      '<circle cx="62" cy="26" r="2.6" fill="#fff"/>'),
    /* 胶片卡【二改】：专属符号＝真胶片齿孔＋画格里能看见的风景（不再是黑片） */
    film: SVG96(LG('fm-scene', [['0', '#f9c9d6'], ['.5', '#bfe0f2'], ['1', '#f5e3a8']]),
      '<rect x="24" y="15" width="48" height="66" rx="6" fill="#4a4f5c"/>' +
      '<rect x="24" y="15" width="48" height="66" rx="6" fill="none" stroke="#6a7080" stroke-width="1.6"/>' +
      '<rect x="32" y="28" width="32" height="40" rx="2.5" fill="#fbeef4"/>' +
      '<path d="M32 28h32v22H32z" fill="url(#fm-scene)"/>' +
      '<circle cx="55" cy="37" r="4.5" fill="#fff6d8"/>' +
      '<path d="M32 50l9-10 7 8 5-6 11 12H32z" fill="#7fa8c8" opacity=".85"/>' +
      '<path d="M32 55h32v13H32z" fill="#a9cfdf" opacity=".7"/>' +
      '<rect x="32" y="28" width="32" height="40" rx="2.5" fill="none" stroke="#d8cbb4" stroke-width="1.4"/>' +
      '<rect x="27" y="19" width="6" height="4" rx="1" fill="#b9bfcb"/><rect x="37" y="19" width="6" height="4" rx="1" fill="#b9bfcb"/>' +
      '<rect x="47" y="19" width="6" height="4" rx="1" fill="#b9bfcb"/><rect x="57" y="19" width="6" height="4" rx="1" fill="#b9bfcb"/>' +
      '<rect x="27" y="73" width="6" height="4" rx="1" fill="#b9bfcb"/><rect x="37" y="73" width="6" height="4" rx="1" fill="#b9bfcb"/>' +
      '<rect x="47" y="73" width="6" height="4" rx="1" fill="#b9bfcb"/><rect x="57" y="73" width="6" height="4" rx="1" fill="#b9bfcb"/>'),
    /* 印章【三改】：圆柱手柄仍像图钉——把盖出的印迹放大做圆、压在右下角，
       印面加深色底座。识别点落在「印出来的那枚章」上，不是手柄。 */
    stamp: SVG96(LG('st-ink', [['0', '#f9c9d6'], ['1', '#eb9ab4']]),
      '<g transform="rotate(-12 68 69)">' +
      '<circle cx="68" cy="69" r="14" fill="url(#st-ink)" opacity=".55"/>' +
      '<circle cx="68" cy="69" r="11" fill="none" stroke="#eb9ab4" stroke-width="1.6" opacity=".85"/>' +
      '<path d="M68 61v16M60 69h16" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".9"/>' +
      '</g>' +
      '<ellipse cx="36" cy="20" rx="11" ry="4.5" fill="#cfe6f6"/>' +
      '<path d="M25 20v12c0 5 22 5 22 0V20z" fill="#dbeefc"/>' +
      '<path d="M28 32h16l3 8H25z" fill="#bcdcef"/>' +
      '<rect x="20" y="40" width="34" height="13" rx="3" fill="#eef7fd"/>' +
      '<rect x="20" y="40" width="34" height="13" rx="3" fill="none" stroke="#9fc4dd" stroke-width="2.4"/>' +
      '<path d="M24 46h26" stroke="url(#st-ink)" stroke-width="3.4" stroke-linecap="round"/>' +
      '<path d="M30 21v9" stroke="#fff" stroke-width="2" opacity=".75"/>'),
    /* 冰箱贴【二改】：专属符号＝吸在冰箱门上的磁片＋长短不齐的水晶簇（不再是六臂雪花） */
    crystal: SVG96(LG('cr-ice', [['0', '#d6ecfa'], ['1', '#8fc3e8']]) +
      LG('cr-fridge', [['0', '#fafcfe'], ['1', '#eef4f9']]),
      '<rect x="20" y="18" width="56" height="60" rx="5" fill="url(#cr-fridge)"/>' +
      '<rect x="20" y="18" width="56" height="60" rx="5" fill="none" stroke="#e2ebf3" stroke-width="2"/>' +
      '<path d="M20 68h56" stroke="#e2ebf3" stroke-width="2"/>' +
      '<rect x="32" y="31" width="36" height="36" rx="8" fill="#c9d6e2" opacity=".35"/>' +
      '<rect x="30" y="28" width="36" height="36" rx="8" fill="url(#cr-ice)"/>' +
      '<rect x="30" y="28" width="36" height="36" rx="8" fill="none" stroke="#fff" stroke-width="2" opacity=".8"/>' +
      '<path d="M40 56l3-14 4 14z" fill="#fff" opacity=".9"/>' +
      '<path d="M47 58l4-20 4 20z" fill="#fff" opacity=".95"/>' +
      '<path d="M55 56l3-11 3 11z" fill="#fff" opacity=".85"/>' +
      '<path d="M34 62h28" stroke="#8fc3e8" stroke-width="2" stroke-linecap="round" opacity=".7"/>' +
      '<circle cx="58" cy="34" r="2.4" fill="#f5d76e"/>'),
    /* 香水：专属符号＝玻璃瓶＋喷头＋瓶颈标签 */
    parfum: SVG96(GOLD() + LG('pf-rose', [['0', '#f9c9d6'], ['1', '#f2a7bb']]),
      '<rect x="40" y="12" width="16" height="11" rx="3" fill="url(#xz-gold)"/>' +
      '<path d="M43 23v9h10v-9z" fill="#e8f1f9"/>' +
      '<rect x="35" y="32" width="26" height="38" rx="7" fill="#f5fafe"/>' +
      '<rect x="35" y="32" width="26" height="38" rx="7" fill="none" stroke="#d5e6f2" stroke-width="2"/>' +
      '<path d="M38 46h20v17a5 5 0 0 1-5 5h-10a5 5 0 0 1-5-5z" fill="url(#pf-rose)"/>' +
      '<rect x="40" y="52" width="16" height="11" rx="2" fill="#fffaf0" opacity=".95"/>' +
      '<path d="M43 57h10M43 60h7" stroke="#e0b44f" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="M39 35v9" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".85"/>'),
    /* 帆布包：专属符号＝织带提手＋正面贴袋与缝线 */
    bag: SVG96(GOLD(),
      '<path d="M27 36h42l-4 40H31z" fill="#fdf6ea"/>' +
      '<path d="M27 36h42l-4 40H31z" fill="none" stroke="#e8dcc0" stroke-width="2.4"/>' +
      '<path d="M37 36c0-9 4.7-15 11-15s11 6 11 15" stroke="#e0cfa8" stroke-width="4" fill="none" stroke-linecap="round"/>' +
      '<path d="M36 52h24v14H36z" fill="#f5e9d2"/>' +
      '<path d="M36 52h24v14H36z" fill="none" stroke="#e0cfa8" stroke-width="1.8" stroke-dasharray="3 2"/>' +
      '<path d="M42 59h12" stroke="#d9b45e" stroke-width="2.4" stroke-linecap="round"/>'),
    /* Q版娃娃【三改】：背影靠发丝纹理＋双马尾＋蝴蝶结＋褶皱裙认出。
       原先脸位那条高光弧线缩到小格像闭眼，撞「不画五官」红线，撤掉换成发丝分缕。 */
    doll: SVG96(HAIRP() + LG('dl-fur', [['0', '#fdf1e6'], ['1', '#f0d8bf']]) +
      LG('dl-skirt', [['0', '#f9c9d6'], ['1', '#e79ab4']]),
      /* 腿＋鞋（先画，上段被裙摆盖住） */
      '<path d="M42 70v11M54 70v11" stroke="#f0d8bf" stroke-width="5" stroke-linecap="round"/>' +
      '<ellipse cx="41" cy="82" rx="6" ry="3.5" fill="#e0b44f"/>' +
      '<ellipse cx="55" cy="82" rx="6" ry="3.5" fill="#e0b44f"/>' +
      /* 手臂：小袖＋手 */
      '<path d="M36 47l-6 17M60 47l6 17" stroke="#f6c1cf" stroke-width="6" stroke-linecap="round"/>' +
      '<circle cx="30" cy="64" r="3.6" fill="#f0d8bf"/><circle cx="66" cy="64" r="3.6" fill="#f0d8bf"/>' +
      /* 蓬蓬裙：褶皱片＋裙摆弧 */
      '<path d="M36 59q12-4 24 0l8 18q-20 7-40 0z" fill="url(#dl-skirt)"/>' +
      '<path d="M41 60l-3 16M48 59v17M55 60l3 16" stroke="#d97f9e" stroke-width="1.4" opacity=".5"/>' +
      '<path d="M32 77q16 6 32 0" stroke="#d97f9e" stroke-width="1.8" fill="none"/>' +
      /* 上身小背心 */
      '<path d="M39 44h18l3 16H36z" fill="#fbe3ec"/>' +
      '<path d="M39 47q9 5 18 0" stroke="#fff" stroke-width="1.8" fill="none" opacity=".8"/>' +
      /* 双马尾：带扎带的蓬松卷 */
      '<ellipse cx="27" cy="31" rx="8" ry="12" fill="url(#xz-hairp)" transform="rotate(-14 27 31)"/>' +
      '<ellipse cx="69" cy="31" rx="8" ry="12" fill="url(#xz-hairp)" transform="rotate(14 69 31)"/>' +
      '<path d="M31 23l-5 4M65 23l5 4" stroke="#eb9ab4" stroke-width="2.6" stroke-linecap="round"/>' +
      /* 后脑勺：发丝分缕（背影纹理，不是脸） */
      '<ellipse cx="48" cy="28" rx="17" ry="19" fill="url(#xz-hairp)"/>' +
      '<path d="M40 14q-5 10-3 21M48 11q-2 13 0 23M56 14q5 10 3 21" stroke="#fff" stroke-width="1.8" fill="none" opacity=".4" stroke-linecap="round"/>' +
      /* 头顶蝴蝶结＋垂带 */
      '<path d="M48 8c-6-6-13-4-11 2 1 3 6 4 11-2zM48 8c6-6 13-4 11 2-1 3-6 4-11-2z" fill="#f5d76e"/>' +
      '<circle cx="48" cy="8" r="3" fill="#e0b44f"/>' +
      '<path d="M45 10l-3 9M51 10l3 9" stroke="#e7bd63" stroke-width="2" stroke-linecap="round"/>'),
    /* 毛绒挂件【二改】：小熊头挂件——两只带内耳的熊耳＋渐变绒面＋毛边＋丝带。
       不画五官，靠耳朵轮廓和胸口一朵带花心的小花认出（花压低，不跟耳朵凑成脸）。 */
    plushk: SVG96(GOLD() + LG('pk-fur', [['0', '#fff6e9'], ['1', '#ecd9bc']]),
      RING(48, 12, 4.5) + '<path d="M48 16v7" stroke="#e0b44f" stroke-width="3"/>' +
      /* 熊耳：外绒＋内耳 */
      '<circle cx="31" cy="30" r="9.5" fill="url(#pk-fur)"/><circle cx="31" cy="30" r="4.6" fill="#f2a7bb" opacity=".85"/>' +
      '<circle cx="65" cy="30" r="9.5" fill="url(#pk-fur)"/><circle cx="65" cy="30" r="4.6" fill="#f2a7bb" opacity=".85"/>' +
      /* 头身：一颗圆润的绒团 */
      '<circle cx="48" cy="50" r="22" fill="url(#pk-fur)"/>' +
      /* 毛边：沿轮廓的短绒线 */
      '<path d="M28 38l-3-3M25 46l-4-1M26 55l-4 2M31 63l-3 3M38 69l-2 4M48 72v4M58 69l2 4M65 63l3 3M70 55l4 2M71 46l4-1M68 38l3-3" stroke="#d9c4a5" stroke-width="2" stroke-linecap="round" opacity=".55"/>' +
      /* 斜挎丝带＋小吊牌：绝不用对称弧线（两耳＋弧＝眯眼笑脸，撞不画五官红线） */
      '<path d="M33 39 60 45" stroke="#f2a7bb" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<circle cx="62" cy="46" r="3.2" fill="#f5d76e"/>' +
      /* 胸口小花：五瓣＋花心，压到 y57 远离耳朵 */
      '<circle cx="48" cy="56" r="2.4" fill="#f5d76e"/>' +
      '<circle cx="48" cy="50.5" r="3" fill="#f2a7bb"/>' +
      '<circle cx="53.2" cy="54.3" r="3" fill="#f2a7bb"/>' +
      '<circle cx="51.2" cy="60.2" r="3" fill="#f2a7bb"/>' +
      '<circle cx="44.8" cy="60.2" r="3" fill="#f2a7bb"/>' +
      '<circle cx="42.8" cy="54.3" r="3" fill="#f2a7bb"/>' +
      /* 两只小短手 */
      '<ellipse cx="27" cy="55" rx="5" ry="7.5" fill="url(#pk-fur)" transform="rotate(22 27 55)"/>' +
      '<ellipse cx="69" cy="55" rx="5" ry="7.5" fill="url(#pk-fur)" transform="rotate(-22 69 55)"/>'),
    /* 毛绒玩偶【二改】：头身连成一体的坐姿小熊（不再是断开的两个球＝雪人）。
       带内耳、手脚、肚子缝线、抱一颗心；不画五官。 */
    plush: SVG96(LG('pl-fur', [['0', '#fff6e9'], ['1', '#ead6b8']]) +
      LG('pl-heart', [['0', '#f9c9d6'], ['1', '#e58fae']]),
      /* 耳朵：带内耳 */
      '<circle cx="30" cy="21" r="9" fill="url(#pl-fur)"/><circle cx="30" cy="21" r="4.4" fill="#f2a7bb" opacity=".8"/>' +
      '<circle cx="66" cy="21" r="9" fill="url(#pl-fur)"/><circle cx="66" cy="21" r="4.4" fill="#f2a7bb" opacity=".8"/>' +
      /* 坐姿身形：头身相连的葫芦轮廓 */
      '<path d="M48 17c-13 0-22 8-22 19 0 7 4 12 9 15-8 3-13 10-13 18 0 11 11 18 26 18s26-7 26-18c0-8-5-15-13-18 5-3 9-8 9-15 0-11-9-19-22-19z" fill="url(#pl-fur)"/>' +
      /* 肚子缝线（毛绒玩偶的拼接线） */
      '<path d="M48 59v22" stroke="#d9c4a5" stroke-width="1.6" stroke-dasharray="3 3" opacity=".65"/>' +
      /* 抱心的两只手 */
      '<ellipse cx="30" cy="63" rx="6" ry="9" fill="url(#pl-fur)" transform="rotate(28 30 63)"/>' +
      '<ellipse cx="66" cy="63" rx="6" ry="9" fill="url(#pl-fur)" transform="rotate(-28 66 63)"/>' +
      /* 两只脚＋肉垫 */
      '<ellipse cx="34" cy="83" rx="8" ry="6" fill="url(#pl-fur)"/>' +
      '<ellipse cx="62" cy="83" rx="8" ry="6" fill="url(#pl-fur)"/>' +
      '<ellipse cx="34" cy="84" rx="3.6" ry="2.6" fill="#f2a7bb" opacity=".55"/>' +
      '<ellipse cx="62" cy="84" rx="3.6" ry="2.6" fill="#f2a7bb" opacity=".55"/>' +
      /* 怀里那颗心＋高光 */
      '<path d="M48 63c3-4 9-3 9 2 0 4-5 7-9 10-4-3-9-6-9-10 0-5 6-6 9-2z" fill="url(#pl-heart)"/>' +
      '<path d="M44 65q2-2 4-1" stroke="#fff" stroke-width="1.6" fill="none" opacity=".8" stroke-linecap="round"/>'),
    /* 拍立得：专属符号＝白边相框＋相纸里那张小风景 */
    instax: SVG96(LG('ix-sky', [['0', '#fbe3ec'], ['1', '#d4e9f6']]),
      '<rect x="20" y="16" width="56" height="60" rx="4" fill="#fff"/>' +
      '<rect x="20" y="16" width="56" height="60" rx="4" fill="none" stroke="#e8e2d4" stroke-width="2"/>' +
      '<rect x="26" y="22" width="44" height="40" rx="2.5" fill="url(#ix-sky)"/>' +
      '<rect x="26" y="22" width="44" height="40" rx="2.5" fill="none" stroke="#f0e6d2" stroke-width="1.4"/>' +
      '<circle cx="58" cy="32" r="5" fill="#fff6d8"/>' +
      '<path d="M26 50l12-14 9 11 7-8 16 18H26z" fill="#a9cde4" opacity=".9"/>' +
      '<path d="M26 54h44v8H26z" fill="#bfe0f2" opacity=".7"/>' +
      '<path d="M34 72h28" stroke="#d9a53f" stroke-width="2.6" stroke-linecap="round" opacity=".9"/>'),
    /* 镭射票：专属符号＝票根穿孔线＋副券上的编号与条码 */
    laser: SVG96(LG('ls-iri', [['0', '#f6c1cf'], ['.35', '#c9e2f4'], ['.7', '#f5e3a8'], ['1', '#c9e2f4']]),
      '<rect x="16" y="30" width="64" height="36" rx="6" fill="url(#ls-iri)"/>' +
      '<rect x="16" y="30" width="64" height="36" rx="6" fill="none" stroke="#e7b64f" stroke-width="2"/>' +
      '<path d="M58 30v36" stroke="#fff" stroke-width="2" stroke-dasharray="3 4" opacity=".9"/>' +
      '<path d="M62 38h14M62 43h11M62 48h14" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".95"/>' +
      '<path d="M63 55v7M67 55v7M71 55v7M75 55v7" stroke="#fff" stroke-width="1.6" opacity=".9"/>' +
      '<path d="M22 60 44 34M28 64 52 34" stroke="#fff" stroke-width="3" opacity=".45" stroke-linecap="round"/>'),
    /* 流麻：专属符号＝麻将牌形夹层＋会沉的细沙与气泡 */
    masse: SVG96(LG('ma-sea', [['0', '#f6c9d8'], ['1', '#a9d0e8']]),
      '<rect x="26" y="16" width="44" height="64" rx="10" fill="#f4f0e8"/>' +
      '<rect x="26" y="16" width="44" height="64" rx="10" fill="none" stroke="#e0d8c4" stroke-width="2.4"/>' +
      '<rect x="31" y="21" width="34" height="54" rx="7" fill="url(#ma-sea)" opacity=".92"/>' +
      GLIT(39, 32, 2.6, '#fff') + GLIT(56, 29, 2, '#fff') +
      '<path d="M34 52c4-3.2 8.6-3.2 13 0s9 3.2 13 0" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".9"/>' +
      '<path d="M34 60c4-3.2 8.6-3.2 13 0s9 3.2 13 0" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".7"/>' +
      GLIT(40, 69, 1.8, '#f5d76e') + GLIT(50, 71, 1.6, '#fff')),
    /* 咕卡：专属符号＝透明卡上层层叠贴的圆／方／三角贴纸 */
    guka: SVG96(GOLD(),
      '<path d="M48 8v8" stroke="#c9d6e2" stroke-width="2.6"/>' +
      '<rect x="24" y="16" width="48" height="56" rx="9" fill="#fdf4f8"/>' +
      '<rect x="24" y="16" width="48" height="56" rx="9" fill="none" stroke="#f0d3e0" stroke-width="2.4"/>' +
      '<circle cx="37" cy="34" r="9" fill="#f9c9d6" opacity=".9"/>' +
      '<rect x="47" y="28" width="16" height="16" rx="4" fill="#bfe0f2" opacity=".9" transform="rotate(12 55 36)"/>' +
      '<path d="M40 60l8-12 8 12z" fill="#f5e3a8" opacity=".9"/>' +
      '<path d="M32 44h32" stroke="#e0b44f" stroke-width="2" stroke-dasharray="2 3" opacity=".7"/>' +
      '<path d="M36 68h24" stroke="#e0b44f" stroke-width="2" opacity=".6"/>'),
    /* 书签：专属符号＝长条＋顶端打孔穿结＋烫金字线 */
    bookmk: SVG96(LG('bm-grad', [['0', '#f9c9d6'], ['1', '#a9d0e8']]),
      '<path d="M31 16h34v50l-17-11-17 11z" fill="url(#bm-grad)"/>' +
      '<path d="M31 16h34v50l-17-11-17 11z" fill="none" stroke="#fff" stroke-width="1.6" opacity=".55"/>' +
      '<circle cx="48" cy="22" r="3.4" fill="#fffaf0"/>' +
      '<path d="M48 12v6" stroke="#e0b44f" stroke-width="2"/>' +
      '<path d="M44 16l4-6 4 6z" fill="#e0b44f"/>' +
      '<path d="M40 36h16M40 42h12M40 48h16" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".8"/>'),
    /* —— 补货池六件（本期限定轮换上架）—— */
    /* 耳夹：专属符号＝一对金属夹＋水滴宝石坠 */
    ear: SVG96(GOLD() + LG('ea-gem', [['0', '#f9c9d6'], ['1', '#f2a7bb']]),
      '<path d="M30 40a10 10 0 0 1 20 0" fill="none" stroke="#e0b44f" stroke-width="3.6" stroke-linecap="round"/>' +
      '<path d="M46 40a10 10 0 0 1 20 0" fill="none" stroke="#e0b44f" stroke-width="3.6" stroke-linecap="round"/>' +
      '<path d="M40 40v6M56 40v6" stroke="#e0b44f" stroke-width="2"/>' +
      '<path d="M40 46c4 5 5 7 5 9a5 5 0 0 1-10 0c0-2 1-4 5-9z" fill="url(#ea-gem)"/>' +
      '<path d="M56 46c3.4 4.2 4.3 6 4.3 7.6a4.3 4.3 0 0 1-8.6 0c0-1.6.9-3.4 4.3-7.6z" fill="url(#ea-gem)" opacity=".85"/>'),
    /* 戒指：专属符号＝金环镶粉心 */
    ring: SVG96(GOLD() + LG('ri-gem', [['0', '#f9c9d6'], ['1', '#f2a7bb']]),
      '<ellipse cx="48" cy="52" rx="17" ry="19" fill="none" stroke="url(#xz-gold)" stroke-width="6"/>' +
      '<ellipse cx="48" cy="52" rx="17" ry="19" fill="none" stroke="#fff3cf" stroke-width="1.8" opacity=".8"/>' +
      '<path d="M48 22c3.6-4.6 11-3.4 11 2.4 0 4.6-5.2 7.4-11 12-5.8-4.6-11-7.4-11-12 0-5.8 7.4-7 11-2.4z" fill="url(#ri-gem)"/>' +
      '<path d="M44 20l4-2" stroke="#fff" stroke-width="1.8" stroke-linecap="round" opacity=".9"/>'),
    /* 项链：专属符号＝细链＋蓝宝石水滴坠 */
    neck: SVG96(LG('nk-gem', [['0', '#cfe9fa'], ['1', '#8fc3e8']]),
      '<path d="M30 18c0 22 8 32 18 32s18-10 18-32" fill="none" stroke="#e0b44f" stroke-width="2.6" stroke-linecap="round"/>' +
      '<path d="M48 50v5"/>' +
      '<path d="M48 55c6 8 8 11 8 14a8 8 0 0 1-16 0c0-3 2-6 8-14z" fill="url(#nk-gem)"/>' +
      '<ellipse cx="45" cy="66" rx="2" ry="3" fill="#fff" opacity=".8"/>'),
    /* 手链：专属符号＝串珠弧（粉/蓝/金） */
    brace: SVG96(LG('bc-bead', [['0', '#f9c9d6'], ['1', '#bfe0f2']]),
      '<path d="M22 58a26 15 0 0 1 52 0" fill="none" stroke="#e8dcc0" stroke-width="2"/>' +
      '<circle cx="26" cy="57" r="5" fill="url(#bc-bead)"/><circle cx="37" cy="49" r="5" fill="#f5d76e"/>' +
      '<circle cx="48" cy="46" r="5.5" fill="url(#bc-bead)"/><circle cx="59" cy="49" r="5" fill="#f9c9d6"/>' +
      '<circle cx="70" cy="57" r="5" fill="url(#bc-bead)"/>' +
      '<circle cx="37" cy="47.6" r="1.6" fill="#fff" opacity=".9"/><circle cx="48" cy="44.4" r="1.8" fill="#fff" opacity=".9"/>'),
    /* 贝雷帽【二改】：斜戴的软帽——圆顶歪斜＋厚帽檐＋顶揪＋绒面细点＋高光。
       不再是扁半圆（那像个盖子）。 */
    beret: SVG96(LG('be-felt', [['0', '#f9d3e0'], ['1', '#dc7c9b']]) +
      LG('be-brim', [['0', '#e8a8bd'], ['1', '#c96f90']]),
      /* 落在纸面的投影 */
      '<ellipse cx="48" cy="72" rx="30" ry="5" fill="#d8c8ce" opacity=".32"/>' +
      /* 帽身：斜的圆顶 */
      '<path d="M22 58c-4-14 8-28 27-29 18-1 29 11 26 25-1 6-5 9-11 10-13 2-35 3-42-6z" fill="url(#be-felt)"/>' +
      /* 帽檐：有厚度的一圈 */
      '<path d="M20 57q28 11 56 0l-2 7q-26 9-52 0z" fill="url(#be-brim)"/>' +
      /* 顶揪（帽顶的小柄，贝雷帽的识别点） */
      '<path d="M62 24c3-5 8-5 9-1 1 3-2 6-6 6z" fill="#c96f90"/>' +
      /* 绒面细点 */
      '<circle cx="35" cy="42" r="1" fill="#fff" opacity=".4"/><circle cx="45" cy="36" r="1" fill="#fff" opacity=".4"/>' +
      '<circle cx="55" cy="39" r="1" fill="#fff" opacity=".4"/><circle cx="40" cy="49" r="1" fill="#fff" opacity=".4"/>' +
      '<circle cx="60" cy="48" r="1" fill="#fff" opacity=".4"/>' +
      /* 布面高光 */
      '<path d="M30 45q4-9 13-12" stroke="#fff" stroke-width="2.6" fill="none" opacity=".4" stroke-linecap="round"/>'),
    /* 晴雨伞：专属符号＝八股彩胶伞面＋弯钩伞柄 */
    umb: SVG96(LG('um-sky', [['0', '#bfe0f2'], ['.5', '#f9d3e0'], ['1', '#bfe0f2']]),
      '<path d="M14 50a34 34 0 0 1 68 0z" fill="url(#um-sky)"/>' +
      '<path d="M14 50a34 34 0 0 1 68 0" fill="none" stroke="#e8a8bd" stroke-width="2.2"/>' +
      '<path d="M31 50a17 34 0 0 1 1-33M48 16v34M65 50a17 34 0 0 0-1-33M23 22l7 9M73 22l-7 9" stroke="#fff" stroke-width="2" fill="none" opacity=".75"/>' +
      '<path d="M48 50v26c0 5-6 5-6 1" fill="none" stroke="#c9b688" stroke-width="3" stroke-linecap="round"/>')
  };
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
    if (kind && XZ.SHOP_ART[kind]) return '<span class="' + (cls || 'goods-art') + '" aria-hidden="true">' + XZ.SHOP_ART[kind] + '</span>';
    return '<span class="' + (cls || 'goods-art') + ' plain" aria-hidden="true"><i class="ga-em">' + XZ.esc(em || '物') + '</i></span>';
  };
})();
