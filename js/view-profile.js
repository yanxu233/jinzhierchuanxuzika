  /* 联系人主页（#/profile）
   聊天页顶栏那枚头像点进来：这一整页只管「看这一位」。
   2026-11-19 定稿：快捷入口——
   日程（给 TA 写的，到点 TA 在聊天里提起）／状态（TA 的状态记录，按天一条一条；每日留言搬进右上角「翻日历」）／
   信件（与这一位的往来信）／存款（我的 / TA 两本余额 + 流水）／
   礼物（礼物柜，照 mochi giftbox）／外卖（这一位的点单记录，2026-11-30 补）——抽字符／抽盲盒
   2026-11-20 按用户口径搬去顶栏中间两枚圆钮（昵称页里已有，顶栏那句是重复）。
   ⚠ 音乐（一起听）2026-11-20 晚按用户口径搬回侧边栏「其他功能」，
   这排不再有「音乐」页签；播放器仍是 #/player 那一整页。
   ⚠ 抽字卡不在这排：2026-11-19 晚用户拍板「抽字卡就是在聊天里显示和使用的功能」，
   抽屉只住在聊天底栏 #cdPanel（paneCards 经 XZ.cdPaneMount 挂载），别加回来。
   点入口不换页，就地换 #pfPane 的内容；默认停在「日程」。
   零件仍旧走 muse 那套：面板、圆角、阴影只画一次（版式在 css/muse-views.css 的 .pfpage 一段）。
   改资料只有一条路：点头像／点角上那支笔（XZ.openContactEditor）。
   2026-11-18 晚用户再点两口：
   ① 面板头不写标题——入口那枚 tag 已经说了名字，再写一遍是复读
     （用户原话：「tag里已经写了日程 下面有写日程两个字」）；五块一律直入内容。
     信件那枚「去写信」胶囊 2026-11-20 晚也撤了（跟日程／状态同一形制）。
   ② 右上角日历按 日／周／月 三档翻（原来只能一天一天翻），选完段就地重画当前面板；
     2026-11-20 晚再定：五块都吃这个时间（默认今天），周／月档把整段摊开、按天分组。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  var I = {
    /* 日程：一枚图钉（TA 的日常，寻踪） */
    sched: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s6.5-5.4 6.5-10.5a6.5 6.5 0 1 0-13 0C5.5 15.6 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.4"/></svg>',
    /* 状态：一段折线（寻踪的脚印） */
    status: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 12h4l2.2-5.5 3.6 11L15.5 12h5"/></svg>',
    /* 信件：一个信封（与信箱列表共用 XZ.icon.mail，2026-11-18 统一画法） */
    mail: XZ.icon.mail,
    /* 存款：一只钱包 */
    bank: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.4" y="6" width="17.2" height="13" rx="2.4"/><path d="M16.4 12.5h.01M3.4 9.4h17.2"/></svg>',
    /* 礼物：一只礼盒 */
    gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="9.4" width="16" height="11.2" rx="1.8"/><path d="M2.8 9.4h18.4M12 9.4v11.2M12 9.2c-1.4 0-4.4-.5-4.4-2.8 0-1.5 1.1-2.4 2.3-2.4 1.7 0 2.1 2.4 2.1 5.2Zm0 0c1.4 0 4.4-.5 4.4-2.8 0-1.5-1.1-2.4-2.3-2.4-1.7 0-2.1 2.4-2.1 5.2Z"/></svg>',
    /* 外卖：一只直身打包纸袋（与聊天页底栏那枚同一画法） */
    takeout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.6 8.4h16.8v10a2 2 0 0 1-2 2H5.6a2 2 0 0 1-2-2Z"/><path d="M8.4 8.4V7.2a3.6 3.6 0 0 1 7.2 0v1.2"/><path d="M3.6 12.2h16.8"/></svg>',
    /* 铅笔：改头像、改资料 */
    pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.4 19.6h3.8L18.6 9.2a2 2 0 0 0-2.8-2.8L5.2 16.8v2.8Z"/><path d="m14.4 8 2.8 2.8"/></svg>',
    /* 小圆点：此刻状态前的那一枚 */
    dot: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="5"/></svg>',
    /* 刷新：一枚循环箭头（寻踪页那枚同款） */
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v5h-5"/></svg>',
    /* 日历：右上角那枚「翻到哪一天」 */
    cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.6" y="5" width="16.8" height="15" rx="2.2"/><path d="M8 2.8v4M16 2.8v4M3.6 10h16.8"/></svg>',
    /* 今日留言：一张小纸条（联系人主页入口速览，2026-12-26） */
    memo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="4.4" y="4.6" width="15.2" height="14.8" rx="3"/><path d="M8.2 9.2h7.6M8.2 12.4h7.6M8.2 15.6h4.4"/></svg>',
    /* 纪念日：线稿心（与每日留言的实心 .heart 区分，速览入口里更轻） */
    heartLine: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20.1 5.2 13a4.6 4.6 0 0 1 6.4-6.6l.4.4.4-.4a4.6 4.6 0 0 1 6.4 6.6z"/></svg>',
    /* 笔刷 2026-12-01 晚撤场：主页美化搬进侧边栏「美化设置 → 主页」后，右上角这枚就成了重复入口
       （用户圈图：「圈起来的地方的按钮删掉」）。I.brush 留着给别处按需用，别在这页摆回去。 */
    brush: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14.6 4.8 19.2 9.4"/><path d="M4.4 19.6c1.8.4 3.4-.2 4.3-1.1.9-.9 1.4-2.2 1.1-3.6l8.6-8.6a1.7 1.7 0 0 0-2.4-2.4L7.4 13.4c-1.4-.3-2.7.2-3.6 1.1-.9.9-1.5 2.5-1.1 4.3l.3 1.5z"/></svg>',
    /* 左右箭头：日程记录翻日期 */
    left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 6 8.5 12l6 6"/></svg>',
    right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m9.5 6 6 6-6 6"/></svg>',
    /* 心：每日留言卡右下那枚（2026-11-19 标题进卡后照参考卡补的记号） */
    heart: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M12 20.1 5.2 13a4.6 4.6 0 0 1 6.4-6.6l.4.4.4-.4a4.6 4.6 0 0 1 6.4 6.6z"/></svg>',
    /* 拖拽把手：六粒点（纪念日卡片右侧，按住上下拖排序；2026-11-21） */
    grip: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.35"/><circle cx="15" cy="6" r="1.35"/><circle cx="9" cy="12" r="1.35"/><circle cx="15" cy="12" r="1.35"/><circle cx="9" cy="18" r="1.35"/><circle cx="15" cy="18" r="1.35"/></svg>'
  };

  /* 六枚快捷入口表（2026-12-16 从 ViewProfile.mount 里提出来；同日撤掉「小屋」）：
     真页与「主页美化」的实时预览共用同一份，图标/名字/顺序只写一遍。 */
  var PF_TABS_ALL = [
    { k: 'sched', ico: I.sched, label: '日程' },
    { k: 'status', ico: I.status, label: '状态' },
    { k: 'letter', ico: I.mail, label: '信件' },
    { k: 'bank', ico: I.bank, label: '存款' },
    { k: 'gift', ico: I.gift, label: '礼物' },
    { k: 'takeout', ico: I.takeout, label: '外卖' }
  ];

  /* 旧回礼池 XZ.GIFT_BACK 只留兼容；自动回赠已移除，不再从这里触发。 */

  /* 从 #/profile?cid=c0 里取这一位；没带就取当前开着的那位。 */
  function cidFromHash() {
    var q = location.hash.split('?')[1] || '';
    var m = /[?&]cid=([^&]+)/.exec(q);
    return m ? decodeURIComponent(m[1]) : '';
  }

  /* ---------- 主页美化（2026-12-01，用户口径「用户自由美化」） ----------
     这一位单独一套：存 data.settings.profileByCid[cid]（settings 在 load 白名单里，
     整格浅合并，新键随存档走、跟整包导出）。选单式，不做 CSS 编辑器；
     值只认下面这几档白名单，脏档读出来一律回默认（同 custom-look 的 TUNE 口径）。
     头图照片走 XZ.media：主档只留钥匙，读侧取不到再退 inline；删图顺手 forget。 */
  var PF_DEF = {
    hero: 'none', heroKey: '', heroInline: '',
    bg: 'paper', ava: 'circle', ring: 'wide',
    nameFont: 'serif', nameSize: 'm', tabs: 'pill',
    card: 'paper', cardR: 'm',
    showState: true, showRel: true
  };
  var PF_OPTS = {
    hero: ['none', 'mist', 'photo'],
    bg: ['paper', 'mist', 'gray'],
    ava: ['circle', 'squircle', 'tile'],
    ring: ['wide', 'hair', 'none'],
    nameFont: ['serif', 'sans', 'fang'],
    nameSize: ['s', 'm', 'l'],
    tabs: ['pill', 'bare', 'outline'],
    /* 内页卡片材质与圆角（2026-12-16）：只染主页里日程/状态/信件/存款/礼物/外卖这些卡片。 */
    card: ['paper', 'glass', 'bare'],
    cardR: ['s', 'm', 'l']
  };
  function pfPick(v, key) {
    return PF_OPTS[key].indexOf(v) >= 0 ? v : PF_DEF[key];
  }
  function pfRoot(cid) {
    var d = XZ.data;
    if (!d) return {};
    d.settings = d.settings || {};
    var all = d.settings.profileByCid;
    if (!all || typeof all !== 'object') all = d.settings.profileByCid = {};
    var c = all[cid];
    if (!c || typeof c !== 'object') c = all[cid] = {};
    return c;
  }
  XZ.pfLookOf = function (cid) {
    cid = cid || XZ.contactId();
    var c = pfRoot(cid);
    var o = {};
    Object.keys(PF_DEF).forEach(function (k) { o[k] = PF_DEF[k]; });
    Object.keys(PF_OPTS).forEach(function (k) { o[k] = pfPick(c[k], k); });
    o.showState = c.showState !== false;
    o.showRel = c.showRel !== false;
    o.heroKey = typeof c.heroKey === 'string' ? c.heroKey : '';
    o.heroInline = typeof c.heroInline === 'string' ? c.heroInline : '';
    /* 照片没了（换机器、清过本机存储）就退雾面，别留一块空头图。 */
    if (o.hero === 'photo' && !o.heroKey) o.hero = 'mist';
    return o;
  };
  XZ.pfLookSet = function (cid, patch) {
    cid = cid || XZ.contactId();
    var c = pfRoot(cid);
    Object.keys(patch || {}).forEach(function (k) { if (k in PF_DEF) c[k] = patch[k]; });
    XZ.touch();
    return XZ.pfLookOf(cid);
  };

  /* 把这一位的设置落到页上：真主页与面板里的实时预览都是 .pfpage，
     一起挂 data-* 与 --pf-hero-img，规则全在 v243 / v447 段。
     头图字节异步取；节点已拆掉就什么都不做（不把上一张残影留在这页）。 */
  function pfApply(cid) {
    var pages = [].slice.call(document.querySelectorAll('.pfpage'));
    if (!pages.length) return;
    var L = XZ.pfLookOf(cid);
    pages.forEach(function (page) {
      page.setAttribute('data-pf-hero', L.hero);
      page.setAttribute('data-pf-bg', L.bg);
      page.setAttribute('data-pf-ava', L.ava);
      page.setAttribute('data-pf-ring', L.ring);
      page.setAttribute('data-pf-font', L.nameFont);
      page.setAttribute('data-pf-size', L.nameSize);
      page.setAttribute('data-pf-tabs', L.tabs);
      page.setAttribute('data-pf-card', L.card);
      page.setAttribute('data-pf-cardr', L.cardR);
      page.setAttribute('data-pf-state', L.showState ? '1' : '0');
      page.setAttribute('data-pf-rel', L.showRel ? '1' : '0');
      if (L.hero === 'photo' && L.heroKey && XZ.media && XZ.media.src) {
        Promise.resolve(XZ.media.src(L.heroKey, L.heroInline || undefined)).then(function (u) {
          if (!page.isConnected) return;
          if (u) page.style.setProperty('--pf-hero-img', 'url("' + u + '")');
          else page.style.removeProperty('--pf-hero-img');
        }).catch(function () { page.style.removeProperty('--pf-hero-img'); });
      } else {
        page.style.removeProperty('--pf-hero-img');
      }
    });
  }
  XZ.pfApply = pfApply;

  /* ---------- 主页实时预览（2026-12-16，用户：美化设置里要有联系人主页的实时预览）----------
     跟「聊天」页的真样张同一个口径：不手画近似图，直接用主页同一套 .pfpage 结构与样式，
     把这一位此刻的数据（头像、名字、状态、关系摘要、开着的页签）填进去，按 430 宽等比缩放。
     面板里的选单改一格 -> pfApply(cid) 同步给真主页与预览这一份 .pfpage（同一组 data-pf-*），
     所以颜色/头像形状/名字字与字号/页签款/头图/内页卡片与圆角都当场跟着变。
     ⚠ 预览不接输入：不绑事件、pointer-events:none；里面一个 id 都不写（不与真页撞 id）。 */
  function pfPreviewTabList(cid) {
    return PF_TABS_ALL.filter(function (t) {
      return !XZ.featOn || XZ.featOn(t.k, cid);
    });
  }
  function pfPreviewRel(cid) {
    var msgs = (XZ.data && XZ.data.chats && XZ.data.chats[cid] && XZ.data.chats[cid].msgs) || [];
    var day = todayKey(), n = 0, lastAt = 0;
    msgs.forEach(function (m) {
      if (!m) return;
      var at = m.t || (m.rp && m.rp.ts) || 0;
      if (!at || keyOf(at) !== day) return;
      n++;
      if (at > lastAt) lastAt = at;
    });
    if (!n) return '今天还没有聊过';
    return '今天共 ' + n + ' 条消息' + (lastAt ? ' · 最近 ' + XZ.hm(lastAt) : '');
  }
  /* 速览数据（主页与美化预览共用）：今日留言给文案/标签，纪念日取「每日」锚点，
     没有就取最近一个将来/今天，再没有才取第一条；每年纪念日按 yearly 口径算倒计时。 */
  function pfGlanceInfo(cid) {
    var info = {
      dailyOn: !(XZ.isGroup && XZ.isGroup(cid)) && (!XZ.featOn || XZ.featOn('status', cid)),
      dailyText: '每天留一句话 · 点这里写一句',
      dailyTag: '写一句',
      annText: '纪念日 · 点这里设一个',
      annToday: false,
      annN: 0
    };
    if (info.dailyOn) {
      var k = todayKey();
      var dn = XZ.dailyOf ? XZ.dailyOf(cid) : null;
      var text = (dn && dn.d === k && dn.text) ? dn.text : '';
      var log = (XZ.dailyLog ? XZ.dailyLog(cid) : []) || [];
      var hit = null, i;
      for (i = 0; i < log.length; i++) if (log[i] && log[i].d === k) { hit = log[i]; break; }
      if (text) {
        info.dailyText = text;
        if (hit && hit.mine) {
          info.dailyTag = hit.ta ? '已来回'
            : (hit.taAt && hit.taAt > Date.now() ? '已回 · 等 TA' : '已回一句');
        } else info.dailyTag = '回一句';
      }
    }
    var list = (XZ.annivOf ? XZ.annivOf(cid) : []) || [];
    if (!list.length) return info;
    var pick = null, j;
    for (j = 0; j < list.length; j++) if (list[j] && list[j].main) { pick = list[j]; break; }
    if (!pick) {
      var bestN = Infinity;
      for (j = 0; j < list.length; j++) {
        if (!list[j]) continue;
        var dd = XZ.annivDays(list[j].date, list[j].yearly);
        if (dd.kind !== 'past' && dd.n < bestN) { bestN = dd.n; pick = list[j]; }
      }
    }
    if (!pick) pick = list[0];
    var d0 = XZ.annivDays(pick.date, pick.yearly);
    var dayTxt = d0.kind === 'future' ? ('还有 ' + d0.n + ' 天')
      : (d0.kind === 'today' ? '今天' : ('第 ' + d0.n + ' 天'));
    info.annText = (pick.name || '纪念日') + ' · ' + dayTxt +
      (list.length > 1 ? ' · 共 ' + list.length + ' 个' : '');
    info.annToday = d0.kind === 'today';
    info.annN = list.length;
    return info;
  }
  /* 预览里露的那一块内容：按第一位开着的页签给对应面板的真实骨架（有账用账里的，
     空着就像聊天预览那样补一行示例，免得预览是一张空纸）。 */
  function pfPreviewPane(cid, k) {
    var now = Date.now(), day = todayKey();
    var hm = function (t) { return XZ.hm ? XZ.hm(t) : ''; };
    var tw = XZ.taWordOf ? XZ.taWordOf(cid) : 'TA';
    if (k === 'status') {
      var sl = (XZ.statusLogOf ? XZ.statusLogOf(cid) : []).filter(function (x) {
        return x && x.t && keyOf(x.t) === day;
      });
      var sx = sl[sl.length - 1] || { text: XZ.statusOf(cid) || '等你找我', t: now - 8 * 60000 };
      return '<div class="pf-sheet"><div class="dl-dayhd"><h2 class="dl-day">今天</h2>' +
        '<span class="pf-meta">共 ' + (sl.length || 1) + ' 条</span>' +
        '<span class="dl-refresh" aria-hidden="true">' + I.refresh + '</span></div>' +
        '<div class="dl-hist"><div class="dl-item"><span class="dl-ico" aria-hidden="true">' + I.status + '</span>' +
        '<div class="dl-main"><b class="dl-title">' + XZ.esc(sx.text) + '</b>' +
        '<time class="dl-time">' + hm(sx.t) + '</time></div></div></div></div>';
    }
    if (k === 'letter') {
      var ll = (XZ.letters ? XZ.letters() : []).filter(function (l) {
        return l && XZ.letterCid && XZ.letterCid(l) === cid && l.t && keyOf(l.t) === day;
      });
      var lx = ll[ll.length - 1] || { from: 'ta', kind: 'proactive', t: now - 20 * 60000, text: '今天路过那家店，想起你说过想去。' };
      var lhead = lx.from === 'me' ? '我寄出的' : tw + (lx.kind === 'proactive' ? '主动写来的' : '回的');
      var lsub = (lx.text || '').trim() || ('（' + ((lx.cards || []).length) + ' 张字卡）');
      return '<div class="pf-sheet"><div class="dl-dayhd"><h2 class="dl-day">今天</h2>' +
        '<span class="pf-meta">共 ' + (ll.length || 1) + ' 封</span></div>' +
        '<div class="lt-list"><div class="lt-item"><span class="lt-ico" aria-hidden="true">' + I.mail + '</span>' +
        '<span class="lt-row"><b class="lt-tt">' + XZ.esc(lhead) + '</b>' +
        '<span class="lt-sub">' + XZ.esc(lsub) + '</span>' +
        '<time class="lt-tm">' + hm(lx.t) + '</time></span></div></div></div>';
    }
    if (k === 'bank') {
      var w = XZ.rpWallet ? XZ.rpWallet(cid) : { my: 0, ta: 0 };
      var rpN = function (v) { return XZ.rpNum ? XZ.rpNum(v) : String(v); };
      return '<div class="bank-hero">' +
        '<div class="bank-card"><span class="bank-l">我 的</span><b class="bank-n"><span class="v">' + XZ.esc(rpN(w.my)) + '</span><span class="u">元</span></b></div>' +
        '<div class="bank-card"><span class="bank-l">' + XZ.esc(XZ.contactName(cid)) + ' 的</span><b class="bank-n"><span class="v">' + XZ.esc(rpN(w.ta)) + '</span><span class="u">元</span></b></div>' +
        '</div><div class="dl-dayhd"><h2 class="dl-day">今天</h2></div>' +
        '<div class="rp-list"><div class="rp-item"><div class="rp-main"><span class="rp-who">我发出</span>' +
        '<span class="rp-st claimed">已领取</span></div>' +
        '<b class="rp-fen out">−520<i>元</i></b><time class="rp-t">' + hm(now - 12 * 60000) + '</time></div></div>';
    }
    if (k === 'gift') {
      var gl = XZ.giftsOf ? XZ.giftsOf(cid) : [];
      var gin = gl.filter(function (x) { return x && x.side === 'in'; }).length;
      var gout = gl.filter(function (x) { return x && x.side === 'out'; }).length;
      return '<div class="gb-hero">' +
        '<div class="gb-stat"><b>' + gin + '</b><span>' + XZ.esc(tw) + '送我的</span></div>' +
        '<div class="gb-stat"><b>' + gout + '</b><span>我送' + XZ.esc(tw) + '的</span></div></div>' +
        '<div class="gb-tabs"><span class="gb-tab sel">我送的</span><span class="gb-tab">' + XZ.esc(tw) + '送的</span></div>' +
        '<div class="dl-dayhd"><h2 class="dl-day">今天</h2></div>' +
        '<div class="gb-grid"><span class="gb-card"><span class="gb-emoji">🎁</span>' +
        '<span class="gb-name">一枚小礼物</span><span class="gb-wish">“路过看到，就买了”</span>' +
        '<span class="gb-meta">我 送 ' + XZ.esc(tw) + ' · ' + hm(now - 30 * 60000) + '</span></span></div>';
    }
    if (k === 'takeout') {
      var to = XZ.takeoutOf ? XZ.takeoutOf(cid) : [];
      var tmine = to.filter(function (o) { return o && o.by !== 'ta'; }).length;
      var tta = to.filter(function (o) { return o && o.by === 'ta'; }).length;
      return '<div class="gb-hero">' +
        '<div class="gb-stat"><b>' + tmine + '</b><span>我点的</span></div>' +
        '<div class="gb-stat"><b>' + tta + '</b><span>' + XZ.esc(tw) + '请的</span></div></div>' +
        '<div class="gb-tabs"><span class="gb-tab sel">我点的</span><span class="gb-tab">' + XZ.esc(tw) + '请的</span></div>' +
        '<div class="dl-dayhd"><h2 class="dl-day">今天</h2></div>' +
        '<div class="wm-hist"><div class="wm-hord"><div class="wm-hhd"><b>巷口小馆</b><span>已送到</span><time>' + hm(now - 40 * 60000) + '</time></div>' +
        '<p class="wm-hitems">热汤面 ×1</p><div class="wm-hft"><span>26 元 · 送到你这边</span></div></div></div>';
    }
    var dl = (XZ.dlLogOf ? XZ.dlLogOf(cid) : []).filter(function (x) {
      return x && x.t && keyOf(x.t) === day;
    });
    var x = dl[dl.length - 1] || { t: now - 4 * 60000, whole: '在整理字卡', place: '在地铁站', msg: '想你了，不多，就一点点' };
    return '<div class="pf-sheet"><div class="dl-dayhd"><h2 class="dl-day">今天</h2>' +
      '<span class="pf-meta">共 ' + (dl.length || 1) + ' 条</span>' +
      '<span class="dl-refresh" aria-hidden="true">' + I.refresh + '</span></div>' +
      '<div class="dl-hist"><div class="dl-item"><span class="dl-ico" aria-hidden="true">' +
      dlIconOf(x.whole || x.action || x.place || '') + '</span><div class="dl-main">' +
      '<b class="dl-title">' + XZ.esc(x.whole || x.action || x.place || '—') + '</b>' +
      (!x.whole && x.place ? '<span class="dl-sub">' + XZ.esc(x.place) + '</span>' : '') +
      (!x.whole && x.msg ? '<span class="dl-say">“' + XZ.esc(x.msg) + '”</span>' : '') +
      '<time class="dl-time">' + hm(x.t) + '</time></div></div></div></div>';
  }
  /* 10 球挑战落在主页的小角标（2026-12-16）：有记录才露，文本「投篮 8/10」。 */
  function pfBasketBadge(cid) {
    var rec = XZ.toyBasketOf ? XZ.toyBasketOf(cid) : null;
    if (!rec) return '';
    return '投篮 ' + rec.made + '/' + rec.attempts;
  }
  XZ.pfBasketBadge = pfBasketBadge;
  function pfPreviewHTML(cid) {
    var c = XZ.contact ? (XZ.contact(cid) || {}) : {};
    var L = XZ.pfLookOf(cid);
    var tabs = pfPreviewTabList(cid);
    var firstK = (tabs[0] && tabs[0].k) || 'sched';
    var status = XZ.statusOf ? XZ.statusOf(cid) : '';
    var has = XZ.miscHas ? XZ.miscHas('status', cid) : false;
    var stTxt = status || (has ? '还没抽状态' : '还没有状态卡');
    var attrs =
      'data-pf-hero="' + XZ.esc(L.hero) + '" data-pf-bg="' + XZ.esc(L.bg) +
      '" data-pf-ava="' + XZ.esc(L.ava) + '" data-pf-ring="' + XZ.esc(L.ring) +
      '" data-pf-font="' + XZ.esc(L.nameFont) + '" data-pf-size="' + XZ.esc(L.nameSize) +
      '" data-pf-tabs="' + XZ.esc(L.tabs) + '" data-pf-state="' + (L.showState ? '1' : '0') +
      '" data-pf-rel="' + (L.showRel ? '1' : '0') + '" data-pf-card="' + XZ.esc(L.card) +
      '" data-pf-cardr="' + XZ.esc(L.cardR) + '"';
    var ava = c.avatar ? '<img src="' + XZ.esc(c.avatar) + '" alt="">' : (XZ.face ? XZ.face() : '');
    var pfb = pfBasketBadge(cid);
    var gi = pfGlanceInfo(cid);
    var tabsHTML = tabs.length
      ? '<nav class="pf-tabs" aria-label="快捷入口">' + tabs.map(function (t, i) {
          return '<span class="pf-tab' + (i === 0 ? ' on' : '') + '">' + t.ico + '<span>' + t.label + '</span></span>';
        }).join('') + '</nav>'
      : '<p class="pf-featempty">这一位的入口都收起来了。</p>';
    var pageHTML =
      '<div class="view pfpage" ' + attrs + '>' +
      '<header class="topbar pf-bar">' +
      '<span class="tb" aria-hidden="true">' + (XZ.icon && XZ.icon.close ? XZ.icon.close : '') + '</span>' +
      '<span class="tb-acts"><span class="tb" aria-hidden="true">' + I.cal + '</span></span>' +
      '</header>' +
      '<div class="vbody pf-body">' +
      '<section class="pf-hero">' +
      '<div class="pf-hero-bg" aria-hidden="true"></div>' +
      '<span class="pf-big">' +
      '<span class="pf-ava">' + ava + '</span>' +
      '<span class="pf-pen" aria-hidden="true">' + I.pen + '</span>' +
      '</span>' +
      '<div class="pf-nmrow"><h1 class="pf-nm">' + XZ.esc(c.name || '联系人') + '</h1>' +
      (pfb ? '<span class="pf-badge">' + XZ.esc(pfb) + '</span>' : '') + '</div>' +
      '<div class="pf-now"><span class="pf-nowico" aria-hidden="true">' + I.status + '</span>' +
      '<span class="pf-state' + (status ? '' : ' pf-none') + '">' + XZ.esc(stTxt) + '</span></div>' +
      '<div class="pf-meta-row"><p class="pf-rel">' + XZ.esc(pfPreviewRel(cid)) + '</p>' +
      '<div class="pf-pills">' +
      (gi.dailyOn ? '<span class="pf-annpill pf-dailypill">' + I.memo +
        '<span class="pf-annpill-t">今日留言</span></span>' : '') +
      '<span class="pf-annpill' + (gi.annToday ? ' is-today' : '') + '">' + I.heartLine +
      '<span class="pf-annpill-t">' + XZ.esc(gi.annText) + '</span></span></div></div>' +
      '</section>' +
      tabsHTML +
      '<div class="pf-pane">' + (tabs.length ? pfPreviewPane(cid, firstK) : '') + '</div>' +
      '</div></div>';
    /* 预览框的关键几何也写一份行内（2026-12-21）：SV 壳缓存可能把旧 CSS 与新 JS 混在一起，
       缺了 .pf-pv 那几条时也得是「相对框 + 裁边」，别让缩放样张溢出或跑去跟别的层对齐。 */
    return '<div class="lk-pv pf-pv" id="pfPv"><div class="pf-real" aria-hidden="true" style="position:relative;overflow:hidden;min-height:0">' + pageHTML + '</div></div>';
  }
  XZ.pfPreviewHTML = pfPreviewHTML;
  /* 真样张等比缩放：虚拟页 430×560（顶栏＋名片＋页签＋第一张卡），按预览框宽度缩。
     ⚠ 用 transform 缩，不改内部 px（头像 112、名字 21px、页签 38 那套不能动）。 */
  function fitPfPvEl(pv, tries) {
    if (!pv || !pv.isConnected) return;
    var box = pv.querySelector('.pf-real');
    if (!box) return;
    var inner = box.querySelector('.pfpage');
    if (!inner) return;
    var bw = box.clientWidth;
    if (bw < 40) {
      /* 面板刚挂上／还在隐藏态时时宽可能读到 0（旧代码会退成 0.45 缩成一条）：
         等一两帧到它有真宽再算，最多试 30 帧。 */
      tries = (tries || 0) + 1;
      if (tries <= 30) requestAnimationFrame(function () { fitPfPvEl(pv, tries); });
      return;
    }
    var W = 430, H = 560;
    var k = Math.max(0.45, Math.min(1, bw / W));
    /* 2026-12-21（iPhone 17 Pro Max · iOS 27.2.1 · Safari 添加到主屏「美化主页偏移」）：
       缩放原点原来只写在 CSS 的 .pf-pv .pf-real .pfpage 里；壳缓存新旧混着（或规则没跟上）时
       会退回默认 50% 50%，430 宽的样张按中心缩完整体右移半截、右侧被裁掉。
       行内再钉一次 transform-origin/top/left，原点不靠外部样式；宽变了按新宽重缩。 */
    inner.style.position = 'absolute';
    inner.style.left = '0';
    inner.style.top = '0';
    inner.style.transformOrigin = 'top left';
    inner.style.width = W + 'px';
    inner.style.height = H + 'px';
    inner.style.transform = 'scale(' + k + ')';
    box.style.height = Math.round(H * k) + 'px';
    pv.__pfFitW = bw;
  }
  function refitPfPvs() {
    var list = document.querySelectorAll('#pfPv');
    for (var i = 0; i < list.length; i++) {
      var pv = list[i];
      if (!pv.isConnected) continue;
      var box = pv.querySelector('.pf-real');
      if (!box || box.clientWidth < 40) continue;
      if (pv.__pfFitW === box.clientWidth) continue;
      fitPfPvEl(pv);
    }
  }
  var pfFitBound = false;
  function bindPfFit() {
    if (pfFitBound) return;
    pfFitBound = true;
    window.addEventListener('resize', function () { requestAnimationFrame(refitPfPvs); });
    /* 键盘起落／可视区变化也走 xz:vp；宽没变时 refitPfPvs 自己跳过 */
    document.addEventListener('xz:vp', function () { requestAnimationFrame(refitPfPvs); });
  }
  function fitPfPv(bd) {
    var pv = (bd || document).querySelector ? (bd || document).querySelector('#pfPv') : document.getElementById('pfPv');
    if (!pv) return;
    bindPfFit();
    fitPfPvEl(pv);
  }
  XZ.fitPfPv = fitPfPv;
  /* 预览滚到控件区时收成一条（与聊天预览同一副口径：只有真吸到滚动口顶才收，
     塌完剩下的滚动范围不够停就不硬收，免得短面板抖）。 */
  function wirePfPv(bd) {
    var pvEl = bd.querySelector('#pfPv');
    if (!pvEl) return;
    bindPfFit();
    /* 挂上后再补一拍：路由页刚切过来／面板展开动画还没完时第一拍量到的宽可能不是最终宽 */
    requestAnimationFrame(function () { fitPfPvEl(pvEl); });
    bd.classList.add('lk-no-anchor');
    var pbody = bd.closest ? bd.closest('.pane-body') : null;
    var miniBlocked = false, miniDelta = -1;
    function measureMiniDelta() {
      if (!pvEl.isConnected) return;
      var h0 = pvEl.offsetHeight;
      pvEl.classList.add('is-mini');
      var h1 = pvEl.offsetHeight;
      pvEl.classList.remove('is-mini');
      miniDelta = Math.max(0, h0 - h1);
    }
    function onScroll() {
      if (!pvEl.isConnected) return;
      var sc = pbody || bd;
      var y = bd.scrollTop || (pbody ? pbody.scrollTop : 0);
      var mini = pvEl.classList.contains('is-mini');
      var scTop = sc.getBoundingClientRect().top + (sc.clientTop || 0);
      var pinned = pvEl.getBoundingClientRect().top <= scTop + 0.5;
      if (!pinned || y <= 8) {
        miniBlocked = false;
        if (mini) pvEl.classList.remove('is-mini');
        if (y <= 8) measureMiniDelta();
        return;
      }
      if (mini || miniBlocked) return;
      if (miniDelta < 0) measureMiniDelta();
      /* 塌完剩下的滚动范围还够 24px 才收：短面板一收就没得滚，会「收→归零→展」抖。
         够滚时浏览器把 scrollTop 跟着夹小，下面内容在屏幕上的位置不变，所以不跳。 */
      if ((sc.scrollHeight - miniDelta - sc.clientHeight) < 24) { miniBlocked = true; return; }
      pvEl.classList.add('is-mini');
      if ((sc.scrollHeight - sc.clientHeight) < 8) {
        pvEl.classList.remove('is-mini');
        try { sc.scrollTop = y; } catch (e) {}
        miniBlocked = true;
      }
    }
    bd.addEventListener('scroll', onScroll);
    if (pbody) pbody.addEventListener('scroll', onScroll);
    try { onScroll(); } catch (e) {}
  }


  /* 美化面板：一行一枚标签＋一排 chips，点一下当场落账并刷页面（面板底下看得到）。
     「显示」两枚写成 显示／隐藏，跟别的选择行同一套外形。
     ⚠ 「名字旁字符」那排 2026-12-01 随页上的 .pf-gl 一起撤了（用户：不要显示字符）；
       字符仍可在抽屉联系人行那枚挂饰上挑、换，只是这一页不再摆。 */
  XZ.openProfileLook = function (cid) {
    if (typeof XZ.sheet !== 'function') return null;
    cid = cid || cidFromHash() || XZ.contactId();
    /* 群聊不是联系人（2026-12-15）：群没有主页美化，落到上一个单聊联系人；
       只剩群聊时不开面板。 */
    if (XZ.isGroup && XZ.isGroup(cid)) {
      cid = XZ.heroContactId ? XZ.heroContactId() : '';
      if (!cid || (XZ.isGroup && XZ.isGroup(cid))) {
        if (XZ.toast) XZ.toast('群聊不是联系人，没有主页美化。');
        return null;
      }
    }
    var name = XZ.contactName(cid);
    var ROWS = [
      { k: 'hero', label: '头图', opts: [['none', '无'], ['mist', '雾面'], ['photo', '照片']] },
      { k: 'bg', label: '底色', opts: [['paper', '纸白'], ['mist', '淡灰'], ['gray', '素灰']] },
      { k: 'ava', label: '头像', opts: [['circle', '圆形'], ['squircle', '圆角'], ['tile', '方角']] },
      { k: 'ring', label: '相框', opts: [['wide', '留白'], ['hair', '发丝'], ['none', '无']] },
      { k: 'nameFont', label: '名字', opts: [['serif', '衬线'], ['sans', '黑体'], ['fang', '手写']] },
      { k: 'nameSize', label: '字号', opts: [['s', '小'], ['m', '中'], ['l', '大']] },
      { k: 'tabs', label: '页签', opts: [['pill', '胶囊'], ['bare', '素排'], ['outline', '描边']] }
    ];
    var INNER = [
      { k: 'card', label: '卡片', opts: [['paper', '纸卡'], ['glass', '玻璃'], ['bare', '平铺']] },
      { k: 'cardR', label: '圆角', opts: [['s', '小'], ['m', '中'], ['l', '大']] }
    ];
    var TOGS = [
      { k: 'showState', label: '状态行' },
      { k: 'showRel', label: '关系摘要' }
    ];
    var ov = XZ.sheet('主页美化',
      /* 实时预览（2026-12-16）：上面这块就是这一位的联系人主页真样张（同一套 .pfpage），
         改下面任何一格都当场在它身上变。 */
      pfPreviewHTML(cid) +
      '<div class="pf-lk pcard">' +
        '<p class="pf-lk-lead">只改「' + XZ.esc(name) + '」这一页；上面是这一页的实时预览，换一位是另一套。</p>' +
        ROWS.map(function (r) {
          return '<div class="pf-lk-row"><span class="pf-lk-lb">' + r.label + '</span>' +
            '<div class="cd-chips">' +
            r.opts.map(function (o) {
              return '<button type="button" data-pf="' + r.k + '" data-v="' + o[0] + '">' + o[1] + '</button>';
            }).join('') + '</div></div>';
        }).join('') +
        '<div class="pf-lk-row"><span class="pf-lk-lb">照片</span>' +
          '<div class="cd-chips">' +
            '<button type="button" data-pfa="pic">选一张照片</button>' +
            '<button type="button" data-pfa="picdel">移除照片</button>' +
          '</div></div>' +
        '<div class="pf-lk-sec">内页</div>' +
        INNER.map(function (r) {
          return '<div class="pf-lk-row"><span class="pf-lk-lb">' + r.label + '</span>' +
            '<div class="cd-chips">' +
            r.opts.map(function (o) {
              return '<button type="button" data-pf="' + r.k + '" data-v="' + o[0] + '">' + o[1] + '</button>';
            }).join('') + '</div></div>';
        }).join('') +
        '<div class="pf-lk-sec">显示</div>' +
        TOGS.map(function (t) {
          return '<div class="pf-lk-row"><span class="pf-lk-lb">' + t.label + '</span>' +
            '<div class="cd-chips">' +
            '<button type="button" data-pf="' + t.k + '" data-v="on">显示</button>' +
            '<button type="button" data-pf="' + t.k + '" data-v="off">隐藏</button>' +
            '</div></div>';
        }).join('') +
        /* 恢复默认与气泡页同一副页尾行（2026-12-01）：原来是一枚通栏大钮，
           跟「美化设置」里别的页相比像另一个 App；现在左标题右钮、上缘发丝线。 */
        '<div class="lk-foot-row pf-lk-foot"><span class="k">恢复默认<small>头图、底色、头像、相框、名字、字号、页签、内页卡片、圆角与两项显示一次还原</small></span>' +
        '<button class="pbtn ghost pf-lk-reset" type="button" data-pfa="reset">还 原</button></div>' +
      '</div>',
      function (bd) {
        function paint() {
          var L = XZ.pfLookOf(cid);
          bd.querySelectorAll('[data-pf]').forEach(function (b) {
            var k = b.getAttribute('data-pf'), v = b.getAttribute('data-v');
            var on = (k === 'showState' || k === 'showRel')
              ? (L[k] ? 'on' : 'off') === v : L[k] === v;
            b.classList.toggle('on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
        }
        function forgetKey(key) {
          if (!key) return;
          /* forget 只收 objectURL 缓存，字节还在 IDB —— 两处都清，别把废图留在本机。 */
          if (XZ.media && XZ.media.forget) { try { XZ.media.forget(key); } catch (e) {} }
          if (XZ.idbDel) { try { XZ.idbDel(key); } catch (e) {} }
        }
        bd.addEventListener('click', function (e) {
          var b = e.target.closest ? e.target.closest('[data-pf]') : null;
          if (b) {
            var k = b.getAttribute('data-pf'), v = b.getAttribute('data-v');
            var patch = {};
            patch[k] = (k === 'showState' || k === 'showRel') ? (v === 'on') : v;
            XZ.pfLookSet(cid, patch);
            paint(); pfApply(cid);
            return;
          }
          var a = e.target.closest ? e.target.closest('[data-pfa]') : null;
          if (!a) return;
          var act = a.getAttribute('data-pfa');
          if (act === 'pic') {
            if (!XZ.media || !XZ.media.pickImage) return;
            XZ.media.pickImage(function (r) {
              var old = XZ.pfLookOf(cid).heroKey;
              if (old && old !== r.key) forgetKey(old);
              XZ.pfLookSet(cid, { hero: 'photo', heroKey: r.key, heroInline: r.inline || '' });
              pfApply(cid); paint();
              if (XZ.toast) XZ.toast('头图换好了');
            }, function () { if (XZ.toast) XZ.toast('这张图读不进来'); });
            return;
          }
          if (act === 'picdel') {
            var L0 = XZ.pfLookOf(cid);
            forgetKey(L0.heroKey);
            XZ.pfLookSet(cid, { hero: L0.hero === 'photo' ? 'none' : L0.hero, heroKey: '', heroInline: '' });
            pfApply(cid); paint();
            return;
          }
          if (act === 'reset') {
            var c = pfRoot(cid);
            var oldKey = c.heroKey;
            forgetKey(oldKey);
            Object.keys(PF_DEF).forEach(function (k) { delete c[k]; });
            XZ.touch();
            pfApply(cid); paint();
            if (XZ.toast) XZ.toast('已恢复默认');
          }
        });
        paint();
        pfApply(cid);
        fitPfPv(bd);
        wirePfPv(bd);
      });
    return ov;
  };

  /* 日程一条左边那格图标：**按句子稳定选一枚**（同一句话永远是同一枚，
     不做动画也不轮换）。参考图里每条前面一格圆角图标，看着不是一堆同一个记号；
     我们没有「类型」这个字段，就按句子的哈希挑——别引入新的数据。 */
  var DL_ICONS = [
    /* 图钉（就是「日程」那枚） */
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s6.5-5.4 6.5-10.5a6.5 6.5 0 1 0-13 0C5.5 15.6 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.4"/></svg>',
    /* 茶杯 */
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.6 8.6h11v5.6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M15.6 10h1.6a2.6 2.6 0 0 1 0 5.2h-1.6"/><path d="M3.6 21.4h13.6"/></svg>',
    /* 本子 */
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="4.6" y="3.4" width="14.8" height="17.2" rx="2.2"/><path d="M8.6 3.4v17.2"/></svg>',
    /* 音符 */
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="17.2" r="3"/><circle cx="17.4" cy="15" r="3"/><path d="M10 17.2V6.4l10.4-2.2V15"/></svg>',
    /* 太阳 */
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.6 5.6 7.2 7.2M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6"/></svg>',
    /* 月亮 */
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.4A8.2 8.2 0 0 1 9.6 4 8.4 8.4 0 1 0 20 14.4z"/></svg>',
    /* 叶子 */
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19.4 4.6c-8 0-13.2 3.6-13.2 9.2a4.6 4.6 0 0 0 4.6 4.6c5.6 0 8.6-5.2 8.6-13.8z"/><path d="M8.4 19.6c1.4-3.6 3.6-6.4 7.2-8.6"/></svg>',
    /* 笔 */
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.4 19.6h3.8L18.6 9.2a2 2 0 0 0-2.8-2.8L5.2 16.8v2.8Z"/><path d="m14.4 8 2.8 2.8"/></svg>'
  ];
  function dlIconOf(text) {
    var h = 0, t = String(text == null ? '' : text);
    for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 9973;
    return DL_ICONS[h % DL_ICONS.length];
  }
  /* 节标题：今天／昨天／26.11.18（只写一天，见 paneSched 的注） */
  function dayWord(k) {
    if (k === todayKey()) return '今天';
    var y = new Date(); y.setDate(y.getDate() - 1); y.setHours(0, 0, 0, 0);
    if (k === y.toDateString()) return '昨天';
    return dayStamp(Date.parse(k));
  }

  /* 日期牌：参考图那种 26.11.18 */
  function dayStamp(ts) {
    var d = ts ? new Date(ts) : new Date();
    if (!d || isNaN(d.getTime())) d = new Date();
    return String(d.getFullYear()).slice(2) + '.' +
      ('0' + (d.getMonth() + 1)).slice(-2) + '.' +
      ('0' + d.getDate()).slice(-2);
  }

  /* 今日留言的键：与 XZ.data.daily 同一副（new Date().toDateString()） */
  function todayKey() { return new Date().toDateString(); }
  function keyOf(ts) { return new Date(ts).toDateString(); }

  /* ---------- 翻日期的三档：日／周／月（右上角日历按钮，2026-11-18 补全） ----------
     view = { day, span }：day 是锚点（toDateString 键），span 是档位。
     周从周一起算，月按自然月；一段的覆盖区间都算成 [lo, hi) 毫秒。 */
  function dayAt(dayKey) {
    var d = new Date(Date.parse(dayKey));
    if (!d || isNaN(d.getTime())) d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }
  function spanRange(day, span) {
    var d0 = dayAt(day);
    if (span === 'week') {
      d0.setDate(d0.getDate() - (d0.getDay() + 6) % 7);
      var w1 = new Date(d0); w1.setDate(w1.getDate() + 7);
      return [d0.getTime(), w1.getTime()];
    }
    if (span === 'month') {
      d0.setDate(1);
      var m1 = new Date(d0); m1.setMonth(m1.getMonth() + 1);
      return [d0.getTime(), m1.getTime()];
    }
    var d1 = new Date(d0); d1.setDate(d1.getDate() + 1);
    return [d0.getTime(), d1.getTime()];
  }
  function inSpan(ts, day, span) {
    /* 2026-12-26 用户口径：各页签默认摊**全部**（「全部」档不按日子过滤）。 */
    if (span === 'all') return ts > 0;
    var r = spanRange(day, span);
    return ts >= r[0] && ts < r[1];
  }
  function spanNow(day, span) { return span === 'all' || inSpan(Date.now(), day, span); }
  /* 短签（面板里「正在看 …」）：26.11.18 ／ 11.16 – 11.22 ／ 26.11 */
  function spanText(day, span) {
    var d = dayAt(day);
    if (span === 'all') return '全部';
    if (span === 'month') return String(d.getFullYear()).slice(2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2);
    if (span === 'week') {
      var r = spanRange(day, span);
      var a = new Date(r[0]), b = new Date(r[1] - 1);
      return (a.getMonth() + 1) + '.' + a.getDate() + ' – ' + (b.getMonth() + 1) + '.' + b.getDate();
    }
    return dayStamp(d.getTime());
  }
  /* 全签（日历面板正中那枚）：带「今天／本周／本月」前缀；全部档写「全部记录」 */
  function spanLabel(day, span) {
    if (span === 'all') return '全部记录';
    var now = spanNow(day, span);
    if (span === 'month') {
      var d = dayAt(day);
      return (now ? '本月 · ' : '') + d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月';
    }
    if (span === 'week') return (now ? '本周 · ' : '') + spanText(day, span);
    return (now ? '今天 · ' : '') + spanText(day, span);
  }
  function spanStep(day, span, dir) {
    if (span === 'all') return day;
    var d = dayAt(day);
    if (span === 'month') {
      /* 先落到 1 号再跨月：31 号往回跨短月会滚出去（3.31 → 3.3，还是当月） */
      d.setDate(1);
      d.setMonth(d.getMonth() + dir);
    }
    else if (span === 'week') d.setDate(d.getDate() + 7 * dir);
    else d.setDate(d.getDate() + dir);
    return d.toDateString();
  }
  function spanBackWord(span) {
    return span === 'week' ? '本周' : span === 'month' ? '本月' : '今天';
  }
  /* 日期牌上的星期（2026-12-04）：翻到某一天，最先想知道的是那天星期几。 */
  var WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  /* 2026-12-26 用户口径：各页签默认摊**全部**（全部档按天分组摊开全部历史）；
     日档只摊一天；周／月档把这一段摊开、按天分组。rows = [{t, html}]。
     同日晚再改：全部档记录多时默认不折叠太占屏，现按「近 7 天（展开）／按周（折叠）／
     按月（折叠）」自动折起来：今天往前 7 天内摊开按天，8~30 天按周折叠，30 天以前按月折叠；
     点分组标题展开／收起，状态记在 view.fold，xz:data 重画后不丢。 */
  function dayGroupsHTML(rows) {
    var out = '', cur = '';
    rows.forEach(function (r) {
      var k = keyOf(r.t);
      if (k !== cur) {
        cur = k;
        out += '<div class="dl-daysub">' + XZ.esc(dayWord(k)) + '</div>';
      }
      out += r.html;
    });
    return out;
  }
  function foldRangeTitle(s, e) {
    var a = new Date(s), b = new Date(e), cy = new Date().getFullYear();
    function f(d) {
      return (d.getFullYear() === cy ? '' : d.getFullYear() + '.') +
        (d.getMonth() + 1) + '.' + d.getDate();
    }
    return f(a) + ' – ' + f(b);
  }
  function foldBoxHTML(key, title, count, inner, open) {
    return '<div class="dl-fold' + (open ? ' is-open' : '') + '" data-fold="' + XZ.esc(key) + '">' +
      '<button class="dl-foldhd" type="button" data-fold-btn aria-expanded="' + (open ? 'true' : 'false') + '">' +
      '<span class="dl-foldtt"><b class="dl-foldt">' + XZ.esc(title) + '</b>' +
      '<span class="dl-foldn">共 ' + count + ' 条</span></span>' +
      '<span class="dl-foldarr" aria-hidden="true">' + I.right + '</span></button>' +
      '<div class="dl-foldbd"' + (open ? '' : ' hidden') + '>' + inner + '</div></div>';
  }
  function foldRows(rows, view) {
    rows.sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
    var folds = view.fold || (view.fold = {});
    var d7 = new Date(); d7.setHours(0, 0, 0, 0); d7.setDate(d7.getDate() - 6);
    var d30 = new Date(); d30.setHours(0, 0, 0, 0); d30.setDate(d30.getDate() - 29);
    var cut7 = d7.getTime(), cut30 = d30.getTime();
    var near = [], weeks = {}, wOrder = [], months = {}, mOrder = [];
    rows.forEach(function (r) {
      var t = r.t || 0;
      if (t >= cut7) { near.push(r); return; }
      if (t >= cut30) {
        var wd = dayAt(keyOf(t));
        wd.setDate(wd.getDate() - (wd.getDay() + 6) % 7);
        var wk = wd.getTime();
        if (!weeks[wk]) {
          weeks[wk] = { key: 'w:' + keyOf(wk), start: wk, end: wk + 6 * 86400000, rows: [] };
          wOrder.push(wk);
        }
        weeks[wk].rows.push(r);
        return;
      }
      var md = new Date(t);
      var mk = md.getFullYear() + '-' + ('0' + (md.getMonth() + 1)).slice(-2);
      if (!months[mk]) { months[mk] = { key: 'm:' + mk, ym: mk, rows: [] }; mOrder.push(mk); }
      months[mk].rows.push(r);
    });
    wOrder.sort(function (a, b) { return b - a; });
    mOrder.sort().reverse();
    var out = '';
    function isOpen(key, def) { return folds[key] === undefined ? def : !!folds[key]; }
    if (near.length) {
      out += foldBoxHTML('near7', '近 7 天', near.length, dayGroupsHTML(near), isOpen('near7', true));
    }
    if (wOrder.length) {
      out += '<div class="dl-foldsec">按周</div>';
      wOrder.forEach(function (wk) {
        var b = weeks[wk];
        out += foldBoxHTML(b.key, foldRangeTitle(b.start, b.end), b.rows.length,
          dayGroupsHTML(b.rows), isOpen(b.key, false));
      });
    }
    if (mOrder.length) {
      out += '<div class="dl-foldsec">按月</div>';
      mOrder.forEach(function (mk) {
        var b = months[mk], parts = mk.split('-');
        out += foldBoxHTML(b.key, parts[0] + ' 年 ' + (+parts[1]) + ' 月', b.rows.length,
          dayGroupsHTML(b.rows), isOpen(b.key, false));
      });
    }
    return out;
  }
  function spanRows(rows, view) {
    rows.sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
    if (view.span === 'all') return foldRows(rows, view);
    var out = '', cur = '';
    rows.forEach(function (r) {
      var k = keyOf(r.t);
      if (view.span !== 'day' && k !== cur) {
        cur = k;
        out += '<div class="dl-daysub">' + XZ.esc(dayWord(k)) + '</div>';
      }
      out += r.html;
    });
    return out;
  }
  /* 面板头：回程小签＋时间段标题。
     日档写「今天／昨天／26.11.18」（与旧口径一致），周／月写「本周 …／2026 年 11 月」，
     全部档写「全部」。 */
  function spanHead(root, h2id, backId, view) {
    var isNow = spanNow(view.day, view.span);
    if (backId) {
      var back = root.querySelector('#' + backId);
      if (back) {
        back.style.display = isNow ? 'none' : '';
        if (!isNow) back.textContent = '正在看 ' + spanText(view.day, view.span) + ' · 回到' + spanBackWord(view.span);
      }
    }
    if (h2id) {
      var h = root.querySelector('#' + h2id);
      if (h) {
        h.textContent = view.span === 'day' ? dayWord(view.day)
          : (view.span === 'all' ? '全部' : spanLabel(view.day, view.span));
      }
    }
    return isNow;
  }
  function spanEmptyWord(view) {
    if (view.span === 'all') return '目前';
    if (view.span === 'week') return '这一周';
    if (view.span === 'month') return '这个月';
    return view.day === todayKey() ? '今天' : '这一天';
  }
  /* 空态：一枚纸卡（一只淡图标＋一句说明）。原先只丢一行灰字在空白里，
     面板空得像没加载完；纸卡把空也当成一块内容来收。
     文案由各面板拼好（含转义）再传进来，这里只负责壳。 */
  function emptyCard(ico, text) {
    return '<div class="pf-empty">' +
      '<span class="pf-empty-ico" aria-hidden="true">' + ico + '</span>' +
      '<p>' + text + '</p>' +
      '</div>';
  }
  /* 「TA 的 / 我的」双栏（2026-12-18）：日程／状态／信件三块共用；
     TA 的在左、默认落在 TA 那栏，我的排在后面；沿用礼物柜 / 外卖那副 .gb-tabs 页签
     （2026-12-18 v466 起统一成玻璃胶囊），data-k 一律 me / ta。 */
  function sideTabsHTML(side, tw) {
    return '<div class="gb-tabs pf-side-tabs" role="tablist">' +
      '<button class="gb-tab' + (side === 'ta' ? ' sel' : '') + '" data-k="ta" type="button" role="tab"' +
      ' aria-selected="' + (side === 'ta' ? 'true' : 'false') + '">' + XZ.esc(tw) + '的</button>' +
      '<button class="gb-tab' + (side === 'me' ? ' sel' : '') + '" data-k="me" type="button" role="tab"' +
      ' aria-selected="' + (side === 'me' ? 'true' : 'false') + '">我的</button>' +
      '</div>';
  }
  function bindSideTabs(root, onPick) {
    var row = root.querySelector('.pf-side-tabs');
    if (!row) return;
    row.addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.gb-tab') : null;
      if (!b || !b.dataset.k) return;
      onPick(b.dataset.k === 'me' ? 'me' : 'ta');
    });
  }
  /* 我的条目右侧那枚小叉（删掉自己发布的日程 / 状态；TA 的条目没有）。 */
  function myDelBtn(id) {
    return '<button class="pf-idel" type="button" data-del="' + XZ.esc(id || '') +
      '" aria-label="删掉这条" title="删掉这条">×</button>';
  }

  /* ---------- 今日留言面板 ----------
     2026-11-19 三改起是**主要入口**：状态页那张留言卡点一下就开这一张
     （卡上不再摆表单）。回话、TA 接的那句、往日都在这面板里。
     cid 由开面板的一方给（联系人页当前这一位），回复别记到别人账上；
     文案照 2026-11-19 的口径：留言场景不用「寄」字，按钮＝「回 一 句」。 */
  XZ.openDailyMsg = function (cid) {
    cid = cid || XZ.contactId();
    if (XZ.featOn && !XZ.featOn('status', cid)) { if (XZ.toast) XZ.toast('「状态」已关闭 · 去 设置 → 功能开关 打开'); return; }
    /* 群聊没有每日留言（2026-12-15 入口直挡）：别开出一张空面板再等人回一句才报错。 */
    if (XZ.isGroup && XZ.isGroup(cid)) {
      if (XZ.toast) XZ.toast('群聊没有每日留言。');
      return;
    }
    var tw = XZ.taWordOf(cid);
    var body =
      '<div class="dm-hd"><span class="pf-meta" id="dmDay"></span></div>' +
      '<div class="dm-thread" id="dmThread"></div>' +
      '<div class="dm-form" id="dmForm">' +
      '<input class="input" id="dmText" maxlength="120" placeholder="回' + XZ.esc(tw) + '一句…">' +
      '<button class="pbtn" id="dmSend" type="button">回 一 句</button>' +
      '</div>' +
      '<p class="dm-stat" id="dmStat"></p>' +
      '<div class="dm-sec">往 日</div>' +
      '<div class="dm-past" id="dmPast"></div>';

    var onData = function () {};
    XZ.sheet('今 日 留 言', body, function (bd) {
      function paintPast() {
        var today = todayKey();
        var past = XZ.dailyLog(cid).filter(function (x) { return x && x.d !== today; }).reverse();
        var box = bd.querySelector('#dmPast');
        if (!past.length) { box.innerHTML = '<p class="dm-empty">还没有往日的留言。</p>'; return; }
        box.innerHTML = past.map(function (e) {
          var rows = [];
          if (e.text) rows.push('<div class="dm-row ta">' + XZ.esc(e.text) + '</div>');
          if (e.mine) rows.push('<div class="dm-row me">' + XZ.esc(e.mine) + '</div>');
          if (e.ta) rows.push('<div class="dm-row ta">' + XZ.esc(e.ta) + '</div>');
          return '<div class="dm-day"><div class="dm-day-d">' + dayStamp(e.t) + '</div>' + rows.join('') + '</div>';
        }).join('');
      }
      function paint() {
        var e = XZ.dailyEntry(todayKey(), cid);
        bd.querySelector('#dmDay').textContent = dayStamp(e.t);
        var rows = [];
        if (e.text) rows.push('<div class="dm-row ta">' + XZ.esc(e.text) + '</div>');
        if (e.mine) rows.push('<div class="dm-row me">' + XZ.esc(e.mine) + '</div>');
        if (e.ta) rows.push('<div class="dm-row ta">' + XZ.esc(e.ta) + '</div>');
        bd.querySelector('#dmThread').innerHTML = rows.join('');
        bd.querySelector('#dmForm').style.display = e.mine ? 'none' : '';
        var st = bd.querySelector('#dmStat');
        if (e.mine && e.taAt && e.taAt > Date.now()) st.textContent = tw + '约在 ' + XZ.leftText(e.taAt - Date.now()) + '后回你。';
        else if (e.mine && !e.ta) st.textContent = tw + '今天没接话。';
        else st.textContent = '';
        paintPast();
      }
      function send() {
        var inp = bd.querySelector('#dmText');
        var v = (inp.value || '').trim();
        if (!v) { XZ.toast('想好再回，空着发不出去。'); return; }
        var r = XZ.dailyReply(v, cid);
        /* 群聊没有每日留言（2026-12-05）：群不是一个会话的联系人对象，直说一句。 */
        if (!r.ok) { XZ.toast(r.why === 'group' ? '群聊没有每日留言。' : '今天已经回过了。'); paint(); return; }
        inp.value = '';
        XZ.toast('回过去了。');
        paint();
        if (r.scheduled && r.at > Date.now()) {
          setTimeout(function () { XZ.dailyTick(); }, r.at - Date.now() + 250);
        }
      }
      bd.querySelector('#dmSend').addEventListener('click', send);
      bd.querySelector('#dmText').addEventListener('keydown', function (e) {
        /* 安卓输入法选候选字那一下也会派 Enter——别把半句话当成「回一句」发出去。
           个别 WebView 把组合中的回车报成 keyCode 229，一并挡。 */
        if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send(); }
      });
      var onDataInner = function () { paint(); };
      onData = onDataInner;
      document.addEventListener('xz:data', onDataInner);
      paint();
    }, {
      onClose: function () {
        document.removeEventListener('xz:data', onData);
      }
    });
  };

  /* ---------- 六枚入口的面板 ---------- */

  /* 日程：TA 的日常（寻踪，照 mochi 的 checkin 设计）。日常是**联系人自己的**，不是我写的——
     三组字卡（在哪里／在做什么／想对你说）2027-01-02 起不再每次三条齐——从有卡的类别里
     随机抽 1~3 类（也能整句或只带图）；刷新换一条，旧的落历史账。
     2026-11-20 晚按用户给的参考图改了两处（原话「关于日程显示的效果，我想要的是图片上这样的。
     所以才让你在右上角设计切换时间的功能。我只需要每天只显示每天的数据。」）：
     ① 默认只摊**今天**（view.span === 'day'）：顶上「今天／昨天／26.11.18」一枚节标题，
        下面一条一条；切到周／月档则把这一段的记录摊开、按天分组（2026-11-20 晚再定）。
        翻日子只在**右上角那枚日历按钮**里。
     ② 一条的形制＝左边一格圆角图标（按句子稳定选一枚线图标）＋ 粗题（在做什么）
        ＋ 灰注（在哪里）＋ 想说的话 ＋ 时刻。
     原来那张「三栏卡 ＋ 刷 新」撤了（参考图上没有这么一张，而且它跟今天第一条是同一份内容）；
     刷新收成节标题右端一枚小圆钮，**只在看「今天」时露面**——它只往今天的账上添一条。 */
  function paneSched(root, cid, view) {
    if (XZ.featOn && !XZ.featOn('sched', cid)) return;
    var tw = XZ.taWordOf(cid);
    var side = view.dlSide === 'me' ? 'me' : 'ta';
    var pickImg = '';
    root.innerHTML =
      '<button class="tf-backtoday" id="dlViewing" type="button" style="display:none"></button>' +
      /* 我的 / TA 的两本日程（2026-12-18）：先两格计数，再双栏切换；
         TA 的照旧是寻踪抽签的日常，我的那栏自己写、自己发。 */
      '<div class="gb-hero pf-side-hero">' +
      '<div class="gb-stat"><b id="dlTaN">0</b><span>' + XZ.esc(tw) + '的日程</span></div>' +
      '<div class="gb-stat"><b id="dlMeN">0</b><span>我的日程</span></div>' +
      '</div>' +
      sideTabsHTML(side, tw) +
      /* 2026-11-21：清单收进一张白纸卡，空白才有边界（v60 段）。 */
      '<div class="pf-sheet">' +
      '<div class="dl-dayhd">' +
      '<h2 class="dl-day" id="dlDay"></h2>' +
      '<span class="pf-meta" id="dlCount"></span>' +
      '<button class="dl-refresh" id="dlRefresh" type="button" aria-label="换一条日程" title="换一条日程">' + I.refresh + '</button>' +
      '</div>' +
      '<div class="pf-mypost" id="dlMyForm">' +
      '<div class="pf-mypost-row">' +
      '<input class="input" id="dlMyPlace" maxlength="30" placeholder="在哪里…" aria-label="在哪里">' +
      '<input class="input" id="dlMyAction" maxlength="60" placeholder="在做什么…" aria-label="在做什么">' +
      '</div>' +
      '<div class="pf-mypost-row">' +
      '<input class="input" id="dlMyMsg" maxlength="120" placeholder="想说什么…" aria-label="想说什么">' +
      '<button class="pbtn pf-mypost-btn" id="dlMyPost" type="button">发 布</button>' +
      '</div>' +
      '<div class="pf-mypost-row pf-mypost-imgrow">' +
      '<button class="pf-mypost-pick" id="dlMyPick" type="button">＋ 带一张图</button>' +
      '<span class="pf-mypost-prev" id="dlMyPrev" hidden></span>' +
      '</div>' +
      '</div>' +
      '<div class="dl-hist" id="dlHist"></div>' +
      '</div>';

    function paint() {
      var mine = side === 'me';
      var taLog = XZ.dlLogOf(cid);
      root.querySelector('#dlMeN').textContent = XZ.dlMineOf(cid).length;
      root.querySelector('#dlTaN').textContent = taLog.length;
      root.querySelector('#dlMyForm').style.display = mine ? '' : 'none';
      if (!mine) {
        /* 卡：进面板先看一眼——账本还空着（第一次生成没落历史）先落一条，
           到点没更新的也先补一条（无声；带推送的自动更新归 dlTick 那一拍） */
        if (!taLog.length) XZ.dlRefresh(cid, false);
        var c = XZ.dlOf(cid);
        if (c.nextAt && Date.now() >= c.nextAt) XZ.dlRefresh(cid, false);
        taLog = XZ.dlLogOf(cid);
        root.querySelector('#dlTaN').textContent = taLog.length;
      }

      var isNow = spanHead(root, 'dlDay', 'dlViewing', view);
      /* 刷新只往今天的账上添一条：当前这一段含今天（全部／日档今天／本周／本月）且是 TA 那栏就露面 */
      var isToday = view.span === 'day' && view.day === todayKey();
      root.querySelector('#dlRefresh').style.display = (!mine && isNow) ? '' : 'none';

      /* 选中这一段里的记录，新的在上；周／月按天分组（spanRows）。
         2026-12-07 双抽屉：whole＝聊天字卡抽的整句日程（不拆三行）；
         img＝【图片】分类随手带上的那张，缩略图就地补（idb: 钥匙异步取回）。 */
      var rows = [];
      (mine ? XZ.dlMineOf(cid) : taLog).forEach(function (x) {
        if (!x || !x.t || !inSpan(x.t, view.day, view.span)) return;
        var title = x.whole || x.action || x.place || x.msg || (x.img ? '一条带图日程' : '—');
        var sub = (!x.whole && x.place && title !== x.place) ? x.place : '';
        var say = (!x.whole && x.msg && title !== x.msg) ? x.msg : '';
        rows.push({
          t: x.t,
          html: '<div class="dl-item' + (mine ? ' is-mine' : '') + '">' +
            '<span class="dl-ico" aria-hidden="true">' + dlIconOf(x.whole || x.action || x.place || '') + '</span>' +
            '<div class="dl-main">' +
            '<b class="dl-title">' + XZ.esc(title) + '</b>' +
            (sub ? '<span class="dl-sub">' + XZ.esc(sub) + '</span>' : '') +
            (say ? '<span class="dl-say">“' + XZ.esc(say) + '”</span>' : '') +
            (x.img ? '<span class="dl-thumb">' +
              (XZ.isIdbKey(x.img)
                ? '<img alt="" data-ref="' + XZ.esc(x.img.slice(XZ.IDB_PREFIX.length)) + '">'
                : '<img alt="" src="' + XZ.esc(x.img) + '">') + '</span>' : '') +
            '<time class="dl-time">' + XZ.hm(x.t) + '</time>' +
            '</div>' +
            (mine && x.id ? myDelBtn(x.id) : '') + '</div>'
        });
      });
      var box = root.querySelector('#dlHist');
      root.querySelector('#dlCount').textContent = rows.length ? '共 ' + rows.length + ' 条' : '';
      if (!rows.length) {
        box.innerHTML = emptyCard(I.sched,
          mine
            ? (isToday ? '今天还没发布自己的日程。在上面写一句发出去。'
              : (isNow ? '还没发布自己的日程。在上面写一句发出去。' : spanEmptyWord(view) + '没有我的日程记录。'))
            : (isToday ? '今天还没有日程记录。点「今天」旁边那枚小圆钮换一条。'
              : (isNow ? '还没有日程记录。点标题旁边那枚小圆钮换一条。' : spanEmptyWord(view) + '没有日程记录。')));
        return;
      }
      box.innerHTML = spanRows(rows, view);
      box.querySelectorAll('img[data-ref]').forEach(function (img) {
        var key = img.getAttribute('data-ref');
        if (key && XZ.media && XZ.media.src) {
          function gone() {
            if (!img || !img.parentNode) return;
            var span = document.createElement('span');
            span.className = 'img-missing';
            span.textContent = '图不见了';
            try { img.parentNode.replaceChild(span, img); } catch (e) {}
          }
          XZ.media.src(key).then(function (u) {
            if (u) { if (img.isConnected) img.src = u; }
            else gone();
          }, gone);
        }
      });
    }

    function updatePickPrev() {
      var prev = root.querySelector('#dlMyPrev');
      var pick = root.querySelector('#dlMyPick');
      if (!prev) return;
      if (!pickImg) {
        prev.hidden = true;
        prev.innerHTML = '';
        if (pick) pick.textContent = '＋ 带一张图';
        return;
      }
      prev.hidden = false;
      prev.innerHTML = '<img alt=""><button class="pf-mypost-imgx" id="dlMyImgX" type="button" aria-label="去掉这张图" title="去掉这张图">×</button>';
      var img = prev.querySelector('img');
      if (XZ.isIdbKey(pickImg)) {
        if (img && XZ.media && XZ.media.src) {
          XZ.media.src(pickImg.slice(XZ.IDB_PREFIX.length)).then(function (u) {
            if (u && img.isConnected) img.src = u;
          }).catch(function () {});
        }
      } else if (img) img.src = pickImg;
      if (pick) pick.textContent = '换一张图';
    }
    /* 选图弹层：从字卡库【表情包】【图片】里挑一张给这条日程带上；也能从本机选一张。 */
    function openPickSheet() {
      var pool = XZ.dlImgPick ? XZ.dlImgPick(cid) : [];
      if (!pool.length) { XZ.toast('字卡库的【表情包】【图片】里还没有图。'); return; }
      var cats = ['表情包', '图片'].filter(function (c) {
        return pool.some(function (e) { return e.cat === c; });
      });
      if (!cats.length) return;
      var curCat = cats[0];
      var body =
        '<div class="gb-tabs pf-pick-tabs" id="dlPickCats">' +
        cats.map(function (c, i) {
          return '<button class="gb-tab' + (i === 0 ? ' sel' : '') + '" data-c="' + XZ.esc(c) +
            '" type="button">' + XZ.esc(c) + '</button>';
        }).join('') +
        '</div>' +
        '<div class="pf-pick-grid" id="dlPickGrid"></div>' +
        '<div class="pf-pick-foot"><button class="pbtn ghost pf-pick-local" id="dlPickLocal" type="button">从本机选一张</button></div>';
      XZ.sheet('给日程带一张图', body, function (bd) {
        function paintGrid() {
          var grid = bd.querySelector('#dlPickGrid');
          var list = pool.filter(function (e) { return e.cat === curCat; });
          grid.innerHTML = list.map(function (e) {
            return '<button class="pf-pick-cell" type="button" data-card="' + XZ.esc(e.card) +
              '" aria-label="' + XZ.esc(e.cat) + '">' +
              '<img alt="" data-ref="' + XZ.esc(XZ.isIdbKey(e.card) ? e.card.slice(XZ.IDB_PREFIX.length) : '') + '">' +
              '</button>';
          }).join('') || '<p class="pf-pick-empty">这一类里还没有图。</p>';
          grid.querySelectorAll('img[data-ref]').forEach(function (img) {
            var cell = img.closest ? img.closest('.pf-pick-cell') : null;
            var card = cell ? cell.getAttribute('data-card') : '';
            if (!card) return;
            if (XZ.isIdbKey(card) && XZ.media && XZ.media.src) {
              XZ.media.src(card.slice(XZ.IDB_PREFIX.length)).then(function (u) {
                if (u && img.isConnected) img.src = u;
              }).catch(function () {});
            } else img.src = card;
          });
        }
        bd.querySelector('#dlPickCats').addEventListener('click', function (ev) {
          var b = ev.target.closest ? ev.target.closest('.gb-tab') : null;
          if (!b) return;
          curCat = b.dataset.c;
          bd.querySelectorAll('#dlPickCats .gb-tab').forEach(function (x) {
            x.classList.toggle('sel', x === b);
          });
          paintGrid();
        });
        bd.querySelector('#dlPickGrid').addEventListener('click', function (ev) {
          var b = ev.target.closest ? ev.target.closest('.pf-pick-cell') : null;
          if (!b) return;
          pickImg = b.getAttribute('data-card') || '';
          updatePickPrev();
          XZ.closeSheet();
        });
        bd.querySelector('#dlPickLocal').addEventListener('click', function () {
          if (!XZ.media || !XZ.media.pickImage) return;
          XZ.media.pickImage(function (r) {
            if (!r || !r.key) return;
            pickImg = r.inline || (XZ.IDB_PREFIX + r.key);
            updatePickPrev();
            XZ.closeSheet();
          }, function () { XZ.toast('这张图读不进来。'); });
        });
        paintGrid();
      });
    }
    function postMy() {
      var placeEl = root.querySelector('#dlMyPlace');
      var actionEl = root.querySelector('#dlMyAction');
      var msgEl = root.querySelector('#dlMyMsg');
      var e = XZ.dlMinePost(cid, {
        place: placeEl ? placeEl.value : '',
        action: actionEl ? actionEl.value : '',
        msg: msgEl ? msgEl.value : '',
        img: pickImg
      });
      if (!e) { XZ.toast('先写点什么或带一张图再发布。'); return; }
      [placeEl, actionEl, msgEl].forEach(function (el) { if (el) el.value = ''; });
      pickImg = '';
      updatePickPrev();
      view.day = todayKey();
      if (!spanNow(view.day, view.span)) view.span = 'day';
      XZ.toast('日程已发布。');
      paint();
    }

    bindSideTabs(root, function (k) {
      side = k;
      view.dlSide = k;
      root.querySelectorAll('.pf-side-tabs .gb-tab').forEach(function (b) {
        var on = b.dataset.k === k;
        b.classList.toggle('sel', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      paint();
    });
    root.querySelector('#dlMyPost').addEventListener('click', postMy);
    root.querySelector('#dlMyForm').addEventListener('click', function (ev) {
      var pick = ev.target.closest ? ev.target.closest('#dlMyPick') : null;
      if (pick) { openPickSheet(); return; }
      var x = ev.target.closest ? ev.target.closest('#dlMyImgX') : null;
      if (x) { pickImg = ''; updatePickPrev(); }
    });
    root.querySelector('#dlMyForm').addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' || ev.isComposing || ev.keyCode === 229) return;
      ev.preventDefault();
      postMy();
    });
    root.querySelector('#dlHist').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.pf-idel') : null;
      if (!b) return;
      if (XZ.dlMineDel(cid, b.getAttribute('data-del'))) {
        XZ.toast('删掉了。');
        paint();
      }
    });

    /* 刷新：当着面换一条（不往聊天推——推送是自动更新那一支的事） */
    root.querySelector('#dlRefresh').addEventListener('click', function () {
      XZ.dlRefresh(cid, false);
      XZ.toast('换了一条日程。');
      paint();
    });
    root.querySelector('#dlViewing').addEventListener('click', function () {
      view.day = todayKey();
      paint();
    });

    paint();
  }

  /* 状态：这一位的**状态记录**，按天一条一行（2026-11-20 用户口径：
     「联系人的状态为什么不是每一条都保存，像日程一样显示」）。
     每一次「换 一 个」都落一条进 statusLog（core 的 XZ.rollStatus），这里按天摊开：
     默认只看今天（日档）；周／月档把这一段摊开、按天分组。
     翻日子照旧走右上角那枚日历（日／周／月三档）。
     ⚠ 每日留言不再占这一页（用户 2026-11-20「移动到切换日期的功能里」）——
       它在日历面板里，跟着选中的那一天一起看。 */
  function paneStatus(root, cid, view) {
    if (XZ.featOn && !XZ.featOn('status', cid)) return;
    var tw = XZ.taWordOf(cid);
    var side = view.stSide === 'me' ? 'me' : 'ta';
    root.innerHTML =
      '<button class="tf-backtoday" id="stViewing" type="button" style="display:none"></button>' +
      '<div class="gb-hero pf-side-hero">' +
      '<div class="gb-stat"><b id="stTaN">0</b><span>' + XZ.esc(tw) + '的状态</span></div>' +
      '<div class="gb-stat"><b id="stMeN">0</b><span>我的状态</span></div>' +
      '</div>' +
      sideTabsHTML(side, tw) +
      '<div class="pf-sheet">' +
      '<div class="dl-dayhd">' +
      '<h2 class="dl-day" id="stDay"></h2>' +
      '<span class="pf-meta" id="stCount"></span>' +
      '<button class="dl-refresh" id="pfRoll" type="button" aria-label="换一个状态" title="换一个状态">' + I.refresh + '</button>' +
      '</div>' +
      '<div class="pf-mypost" id="stMyForm">' +
      '<div class="pf-mypost-row">' +
      '<input class="input" id="stMyText" maxlength="60" placeholder="写一句你那边的状态…" aria-label="我的状态">' +
      '<button class="pbtn pf-mypost-btn" id="stMyPost" type="button">发 布</button>' +
      '</div>' +
      '</div>' +
      '<div class="dl-hist" id="stHist"></div>' +
      '</div>';

    function paint() {
      var mine = side === 'me';
      var taLog = XZ.statusLogOf(cid);
      root.querySelector('#stMeN').textContent = XZ.myStatusLogOf(cid).length;
      root.querySelector('#stTaN').textContent = taLog.length;
      root.querySelector('#stMyForm').style.display = mine ? '' : 'none';
      var isNow = spanHead(root, 'stDay', 'stViewing', view);
      /* 2026-11-20 用户口径：换状态那枚钮跟日程那枚一样，收在节标题右端，
         不再贴在头像底下；2026-12-26 起默认全部档也含着今天，照样露面。 */
      root.querySelector('#pfRoll').style.display = (!mine && isNow) ? '' : 'none';

      /* 选中这一段里的状态记录，新的在上；周／月按天分组 */
      var rows = [];
      (mine ? XZ.myStatusLogOf(cid) : taLog).forEach(function (x) {
        if (!x || !x.t || !inSpan(x.t, view.day, view.span)) return;
        rows.push({
          t: x.t,
          html: '<div class="dl-item' + (mine ? ' is-mine' : '') + '">' +
            '<span class="dl-ico" aria-hidden="true">' + I.status + '</span>' +
            '<div class="dl-main">' +
            '<b class="dl-title">' + XZ.esc(x.text) + '</b>' +
            '<time class="dl-time">' + XZ.hm(x.t) + '</time>' +
            '</div>' +
            (mine && x.id ? myDelBtn(x.id) : '') + '</div>'
        });
      });
      var box = root.querySelector('#stHist');
      root.querySelector('#stCount').textContent = rows.length ? '共 ' + rows.length + ' 条' : '';
      if (!rows.length) {
        var isToday = view.span === 'day' && view.day === todayKey();
        box.innerHTML = emptyCard(I.status,
          mine
            ? (isToday ? '今天还没发布自己的状态。在上面写一句发出去。'
              : (isNow ? '还没发布自己的状态。在上面写一句发出去。' : spanEmptyWord(view) + '没有我的状态记录。'))
            : (isToday ? '今天还没有换过状态。点「今天」旁边那枚小圆钮抽一张。'
              : (isNow ? '还没有换过状态。点标题旁边那枚小圆钮抽一张。' : spanEmptyWord(view) + '没有状态记录。')));
        return;
      }
      box.innerHTML = spanRows(rows, view);
    }

    function postMy() {
      var inp = root.querySelector('#stMyText');
      var e = XZ.myStatusPost(cid, inp ? inp.value : '');
      if (!e) { XZ.toast('先写一句再发布。'); return; }
      if (inp) inp.value = '';
      view.day = todayKey();
      if (!spanNow(view.day, view.span)) view.span = 'day';
      XZ.toast('状态已发布。');
      paint();
    }

    bindSideTabs(root, function (k) {
      side = k;
      view.stSide = k;
      root.querySelectorAll('.pf-side-tabs .gb-tab').forEach(function (b) {
        var on = b.dataset.k === k;
        b.classList.toggle('sel', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      paint();
    });
    root.querySelector('#stMyPost').addEventListener('click', postMy);
    root.querySelector('#stMyForm').addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' || ev.isComposing || ev.keyCode === 229) return;
      ev.preventDefault();
      postMy();
    });
    root.querySelector('#stHist').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.pf-idel') : null;
      if (!b) return;
      if (XZ.myStatusDel(cid, b.getAttribute('data-del'))) {
        XZ.toast('删掉了。');
        paint();
      }
    });

    root.querySelector('#stViewing').addEventListener('click', function () {
      view.day = todayKey();
      paint();
    });

    /* 换一个：抽一张状态钉在这一位身上（落进状态的历史账）。库里空着就不硬抽。 */
    root.querySelector('#pfRoll').addEventListener('click', function () {
      if (!XZ.miscPool('status', cid).length) {
        XZ.toast('现在抽不出状态：独立库和系统预设都没有卡' +
          (XZ.miscSrcOf().useChat ? '，聊天字卡册里也没有' : '') + '。');
        return;
      }
      XZ.rollStatus(cid);
    });

    paint();
  }

  /* 信件：与日程／状态同一个形制（2026-11-20 用户口径：「点击信件也不应该显示圈起来
     的地方，应该和其他页面一样，视觉统一」）——顶上不再单摆「去写信」胶囊、也不再把
     今天那封摊成一张大纸卡；只留一枚时间节标题 ＋ 一条一条的清单。
     写信的入口仍在抽屉「信箱」（#/letter），这一页只负责看往来。
     账本还是 data.letters 那一本，这里只滤出这一位的；点一条开读信页。
     2026-11-20 晚：五块都吃右上角选中的时间（默认今天），周／月按天分组。 */
  function paneLetter(root, cid, view) {
    var tw = XZ.taWordOf(cid);
    var side = view.ltSide === 'me' ? 'me' : 'ta';
    root.innerHTML =
      '<button class="tf-backtoday" id="ltViewing" type="button" style="display:none"></button>' +
      '<div class="gb-hero pf-side-hero">' +
      '<div class="gb-stat"><b id="ltTaN">0</b><span>' + XZ.esc(tw) + '寄来的</span></div>' +
      '<div class="gb-stat"><b id="ltMeN">0</b><span>我寄出的</span></div>' +
      '</div>' +
      sideTabsHTML(side, tw) +
      '<div class="pf-sheet">' +
      '<div class="dl-dayhd">' +
      '<h2 class="dl-day" id="ltDay"></h2>' +
      '<span class="pf-meta" id="ltCount"></span>' +
      '</div>' +
      '<div class="lt-list" id="ltList"></div>' +
      '</div>';

    function paint() {
      /* 2026-11-21 起面板头只剩时间一枚大标题，跟日程／状态／礼物同一形制——
         原先「往来信 ＋ 右侧小字今天」两截，小字那枚又小又飘；而且「往来信」
         跟页签「信件」是复读（见文件头那条口径）。 */
      spanHead(root, 'ltDay', 'ltViewing', view);

      var all = XZ.letters().filter(function (l) { return l && XZ.letterCid(l) === cid; });
      var mineList = all.filter(function (l) { return l.from === 'me'; });
      var taList = all.filter(function (l) { return l.from !== 'me'; });
      root.querySelector('#ltMeN').textContent = mineList.length;
      root.querySelector('#ltTaN').textContent = taList.length;
      var want = side === 'me' ? mineList : taList;
      var rows = [];
      want.forEach(function (l) {
        if (!l.t || !inSpan(l.t, view.day, view.span)) return;
        var mine = l.from === 'me';
        /* 未读只对 TA 写来的信挂一枚淡提示类（不加重圆点，靠字重／墨色层级说话） */
        var unread = !mine && !l.read;
        var head2 = mine ? '我寄出的' : (l.kind === 'proactive' ? tw + '主动写来的' : tw + '回的');
        var sub = (l.text || '').trim() || '（' + (l.cards || []).length + ' 张字卡）';
        /* 行里只写时刻：日档下面板头已经写了日子（今天／26.11.18），
           周／月档由 spanRows 的按天节标题交代——再写一遍日期是复读。 */
        rows.push({
          t: l.t,
          html: '<button class="lt-item' + (unread ? ' is-unread' : '') + '" data-id="' + XZ.esc(l.id || '') + '" type="button">' +
            '<span class="lt-ico" aria-hidden="true">' + I.mail + '</span>' +
            '<span class="lt-row">' +
            '<b class="lt-tt">' + XZ.esc(head2) + '</b>' +
            '<span class="lt-sub">' + XZ.esc(sub) + '</span>' +
            '<time class="lt-tm">' + XZ.hm(l.t) + '</time>' +
            '</span></button>'
        });
      });

      var hist = root.querySelector('#ltList');
      root.querySelector('#ltCount').textContent = rows.length ? '共 ' + rows.length + ' 封' : '';
      if (!rows.length) {
        var sideEmpty = side === 'me'
          ? (mineList.length ? spanEmptyWord(view) + '没有我寄出的信。' : '还没写过信。抽屉「信箱」里写一封吧。')
          : (taList.length ? spanEmptyWord(view) + '没有往来信。'
            : (all.length ? '还没收到过信。抽屉「信箱」里写一封，' + XZ.esc(tw) + '会回。'
              : '还没通过信。抽屉「信箱」里写一封，' + XZ.esc(tw) + '会回。'));
        hist.innerHTML = emptyCard(I.mail, sideEmpty);
        return;
      }
      hist.innerHTML = spanRows(rows, view);
    }
    function openOne(id) {
      var l = XZ.letters().filter(function (x) { return x && x.id === id; })[0];
      if (!l || !XZ.openLetterSheet) return;
      XZ.openLetterSheet(l, {
        onRead: paint,
        onDelete: paint,
        /* 读完就能回：把稿纸指给这一位，跳去写信页落笔（聊天里当面摊开同一口径） */
        onReply: function (m) {
          XZ.pendingCompose = XZ.letterCid(m);
          XZ.pendingReplyTo = m.id;
          if (XZ.go) XZ.go('letter');
        }
      });
    }
    bindSideTabs(root, function (k) {
      side = k;
      view.ltSide = k;
      root.querySelectorAll('.pf-side-tabs .gb-tab').forEach(function (b) {
        var on = b.dataset.k === k;
        b.classList.toggle('sel', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      paint();
    });
    root.querySelector('#ltList').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.lt-item') : null;
      if (!b || !b.dataset.id) return;
      openOne(b.dataset.id);
    });
    root.querySelector('#ltViewing').addEventListener('click', function () {
      view.day = todayKey();
      paint();
    });
    paint();
  }

  /* 存款：我 + 这位联系人两本余额 + 这本聊天里的红包流水。
     账本按人一本（settings.rpWalletByCid[cid]，单位分）。 */
  function paneBank(root, cid, view) {
    if (XZ.featOn && !XZ.featOn('bank', cid)) return;
    root.innerHTML =
      '<button class="tf-backtoday" id="bkV" type="button" style="display:none"></button>' +
      '<div class="bank-hero">' +
      '<div class="bank-card"><span class="bank-l">我 的</span><b class="bank-n" id="bkMy"></b></div>' +
      '<div class="bank-card"><span class="bank-l" id="bkTaL"></span><b class="bank-n" id="bkTa"></b></div>' +
      '</div>' +
      '<div class="dl-dayhd">' +
      '<h2 class="dl-day" id="bkDay"></h2>' +
      '<span class="pf-meta" id="bkCount"></span>' +
      '</div>' +
      '<div class="rp-list" id="bkList"></div>';

    function paint() {
      if (XZ.rpSweep() && XZ.touch) XZ.touch();
      var w = XZ.rpWallet(cid);
      /* 数目＋「元」分两截：元收小一档、整行不断行——不然大额会把「元」挤到下一行。
         标题跟礼物／日程同一形制：一枚时间大标题，「流水」不写（页签已是「存款」）。 */
      root.querySelector('#bkMy').innerHTML =
        '<span class="v">' + XZ.esc(XZ.rpNum(w.my)) + '</span><span class="u">元</span>';
      root.querySelector('#bkTaL').textContent = XZ.contactName(cid) + ' 的';
      root.querySelector('#bkTa').innerHTML =
        '<span class="v">' + XZ.esc(XZ.rpNum(w.ta)) + '</span><span class="u">元</span>';

      spanHead(root, 'bkDay', 'bkV', view);

      /* 流水跟右上角选中的时间走（余额是资产，不随时间变） */
      var all = (XZ.data.chats[cid] && XZ.data.chats[cid].msgs || []).filter(function (m) {
        return m && m.kind === 'rp' && m.rp;
      });
      var ST = { pending: '待领取', claimed: '已领取', expired: '已过期 · 退回' };
      var rows = [];
      all.forEach(function (m) {
        var t = m.rp.ts || m.t;
        if (!t || !inSpan(t, view.day, view.span)) return;
        var mine = m.from === 'me';
        var stKey = m.rp.status || 'pending';
        /* 收下的那些状态（received/returned）没有短词，宁可不挂胶囊——
           空胶囊只剩一小截灰底，看着像没写完。 */
        var stTxt = ST[stKey] || '';
        /* 与信件同一口径：行里只写时刻，日子由面板头／按天节标题交代。
           账本式：谁＋状态在左，金额带正负符号靠右，时刻压在金额下面。 */
        rows.push({
          t: t,
          html: '<div class="rp-item">' +
            '<div class="rp-main">' +
            '<span class="rp-who">' + (mine ? '我发出' : XZ.esc(XZ.contactName(cid)) + '发来') + '</span>' +
            (stTxt ? '<span class="rp-st ' + XZ.esc(stKey) + '">' + XZ.esc(stTxt) + '</span>' : '') +
            '</div>' +
            '<b class="rp-fen ' + (mine ? 'out' : 'in') + '">' + (mine ? '−' : '+') +
            XZ.rpNum(m.rp.fen || 0) + '<i>元</i></b>' +
            '<time class="rp-t">' + XZ.hm(t) + '</time>' +
            '</div>'
        });
      });
      var box = root.querySelector('#bkList');
      root.querySelector('#bkCount').textContent = rows.length ? '共 ' + rows.length + ' 笔' : '';
      box.classList.toggle('is-empty', !rows.length);
      if (!rows.length) {
        box.innerHTML = emptyCard(I.bank,
          !all.length
            ? '还没有红包往来。聊天页底栏那枚红包发一笔，这里就有了。'
            : spanEmptyWord(view) + '没有红包流水。');
        return;
      }
      box.innerHTML = spanRows(rows, view);
    }
    root.querySelector('#bkV').addEventListener('click', function () {
      view.day = todayKey();
      paint();
    });
    paint();
  }

  /* 礼物柜（礼物屋的册子，照 mochi giftbox 的形制）：收到 / 送出两册 + 心意留言 + 回礼。 */
  function paneGift(root, cid, view) {
    /* 页签记在 view 上（2026-12-01）：xz:data 一来整块面板重画，记模块层会丢，
       记这里重画后还落回原来那一侧。须在 innerHTML 之前取——模板要用它落 sel。 */
    var tab = view.gbTab || 'out';
    root.innerHTML =
      '<button class="tf-backtoday" id="gbViewing" type="button" style="display:none"></button>' +
      '<div class="gb-hero">' +
      '<div class="gb-stat"><b id="gbIn">0</b><span>' + XZ.esc(XZ.taWordOf(cid)) + '送我的</span></div>' +
      '<div class="gb-stat"><b id="gbOut">0</b><span>我送' + XZ.esc(XZ.taWordOf(cid)) + '的</span></div>' +
      '</div>' +
      '<div class="gb-tabs">' +
      '<button class="gb-tab' + (tab === 'out' ? ' sel' : '') + '" data-k="out" type="button">我送的</button>' +
      '<button class="gb-tab' + (tab === 'in' ? ' sel' : '') + '" data-k="in" type="button">' + XZ.esc(XZ.taWordOf(cid)) + '送的</button>' +
      '</div>' +
      '<div class="dl-dayhd"><h2 class="dl-day" id="gbDay"></h2><span class="pf-meta" id="gbCount"></span></div>' +
      '<div class="gb-grid" id="gbGrid"></div>';

    function paint() {
      spanHead(root, 'gbDay', 'gbViewing', view);
      var all = XZ.giftsOf(cid);
      root.querySelector('#gbIn').textContent = all.filter(function (x) { return x.side === 'in'; }).length;
      root.querySelector('#gbOut').textContent = all.filter(function (x) { return x.side === 'out'; }).length;

      /* 礼物记录跟右上角选中的时间走；总数仍是全部（资产不看时间） */
      var rows = [];
      all.forEach(function (x) {
        if (x.side !== tab || !x.t || !inSpan(x.t, view.day, view.span)) return;
        var from = x.side === 'in' ? XZ.esc(XZ.taWordOf(cid)) + ' 送我' : '我 送 ' + XZ.esc(XZ.taWordOf(cid));
        /* 礼物包装留存（2026-12-26）：当初 TA 送的时候包成礼物 UI 的那几件，
           礼物册里记着同一副 wrapStyle——卡片按当时的配色/底纹/贴纸/丝带再摆一遍，
           作为拆过之后的留存记录；没包过的照旧白纸卡。 */
        var gw = (x.wrap && XZ.giftWrapStyleOf) ? XZ.giftWrapStyleOf(x) : null;
        var gwVars = gw && XZ.giftWrapVars ? XZ.giftWrapVars(gw) : '';
        var gwCls = gw && XZ.giftWrapCls ? XZ.giftWrapCls(gw) : '';
        var gwDeco = gw ? (gw.deco || []).map(function (e, i) {
          return '<span class="gb-gwdeco gb-gwdeco-' + (i + 1) + '" aria-hidden="true">' + XZ.esc(e) + '</span>';
        }).join('') : '';
        rows.push({
          t: x.t,
          html: '<button class="gb-card' + (gw ? ' gb-wrapped ' + gwCls : '') + '" data-id="' + XZ.esc(x.id) +
            '" type="button"' + (gwVars ? ' style="' + XZ.esc(gwVars) + '"' : '') + '>' +
            (gw ? '<span class="gift-wrap-pattern gb-wrap-pattern" aria-hidden="true"></span>' +
              '<span class="gb-wrapdeco" aria-hidden="true">' + gwDeco + '</span>' : '') +
            '<span class="gb-emoji">' + XZ.esc(x.emoji) + '</span>' +
            '<span class="gb-name">' + XZ.esc(x.name) + '</span>' +
            /* 「他硬塞的」（2026-12-05）：礼物卡上拒收过又被强制收下的那几件。
               标在册子上是为了让柜子和卡说得一致——不然用户翻柜子会以为
               自己当初是好好收下的。 */
            (x.forced ? '<span class="gb-forced">硬塞的</span>' : '') +
            (x.price ? '<span class="gb-price">' + XZ.rpFen(x.price) + '</span>' : '') +
            '<span class="gb-wish">' + XZ.esc(x.wish ? '“' + x.wish + '”' : '') + '</span>' +
            '<span class="gb-meta">' + XZ.esc(from) + ' · ' + XZ.hm(x.t) + '</span>' +
            (gw ? '<span class="gb-wrapnote">礼物包装</span>' : '') +
            '</button>'
        });
      });
      var grid = root.querySelector('#gbGrid');
      root.querySelector('#gbCount').textContent = rows.length ? '共 ' + rows.length + ' 件' : '';
      if (!rows.length) {
        grid.innerHTML = emptyCard(I.gift,
          all.filter(function (x) { return x.side === tab; }).length
            ? spanEmptyWord(view) + '没有礼物记录。'
            : (tab === 'out' ? '还没送过。' : XZ.esc(XZ.taWordOf(cid)) + '还没送过你东西。'));
        return;
      }
      grid.innerHTML = spanRows(rows, view);
    }
    root.querySelector('#gbViewing').addEventListener('click', function () {
      view.day = todayKey();
      paint();
    });
    root.querySelector('.gb-tabs').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.gb-tab') : null;
      if (!b) return;
      tab = b.dataset.k;
      view.gbTab = tab;
      root.querySelectorAll('.gb-tab').forEach(function (t) { t.classList.toggle('sel', t === b); });
      paint();
    });

    /* 送礼 / 记一件入口已撤（2026-11-28 用户口径）；送礼仍走聊天页礼物屋。 */

    /* 卡片点开：详情弹层——心意留言、上面的对话（双方都能追）、删这件 */
    root.querySelector('#gbGrid').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.gb-card') : null;
      if (!b) return;
      var e = XZ.giftsOf(cid).filter(function (x) { return x && x.id === b.dataset.id; })[0];
      if (!e) return;
      var ew = (e.wrap && XZ.giftWrapStyleOf) ? XZ.giftWrapStyleOf(e) : null;
      var ewVars = ew && XZ.giftWrapVars ? XZ.giftWrapVars(ew) : '';
      var ewCls = ew && XZ.giftWrapCls ? XZ.giftWrapCls(ew) : '';
      var ewDeco = ew ? (ew.deco || []).map(function (x, i) {
        return '<span class="gb-gwdeco gb-gwdeco-' + (i + 1) + '" aria-hidden="true">' + XZ.esc(x) + '</span>';
      }).join('') : '';
      var body =
        '<div class="gb-detail">' +
        (ew ? '<div class="gb-detail-box ' + ewCls + '" style="' + XZ.esc(ewVars) + '">' +
            '<span class="gift-wrap-pattern" aria-hidden="true"></span>' +
            '<span class="gb-wrapdeco" aria-hidden="true">' + ewDeco + '</span>' +
            '<span class="gb-detail-emoji">' + XZ.esc(e.emoji) + '</span>' +
            '<span class="gb-detail-wrapnote">当时包成了礼物</span></div>'
          : '<span class="gb-detail-emoji">' + XZ.esc(e.emoji) + '</span>') +
        '<b class="gb-detail-name">' + XZ.esc(e.name) + '</b>' +
        (e.price ? '<span class="gb-detail-price">' + XZ.rpFen(e.price) + '</span>' : '') +
        '<p class="gb-detail-wish">' + XZ.esc(e.wish ? '“' + e.wish + '”' : '没写心意。') + '</p>' +
        '<span class="gb-detail-meta">' + dayStamp(e.t) + '</span>' +
        '</div>' +
        '<div class="dm-sec">这件上的话</div>' +
        '<div class="dm-thread" id="gdReps"></div>' +
        '<div class="dm-form"><input class="input" id="gdText" maxlength="60" placeholder="再说一句…">' +
        '<button class="pbtn" id="gdSend" type="button">说</button></div>' +
        '<button class="pbtn ghost wide" id="gdDel" type="button">把这件从柜子里拿走</button>';
      XZ.sheet('礼 物', body, function (bd) {
        function paintReps() {
          bd.querySelector('#gdReps').innerHTML = (e.replies || []).map(function (r) {
            var who = r.who === 'me' ? '我' : XZ.taWordOf(cid);
            return '<div class="dm-row ' + (r.who === 'me' ? 'me' : 'ta') + '">' + XZ.esc(who + '：' + r.text) + '</div>';
          }).join('') || '<p class="dm-empty">还没说过来话。</p>';
        }
        bd.querySelector('#gdSend').addEventListener('click', function () {
          var inp = bd.querySelector('#gdText');
          var v = (inp.value || '').trim();
          if (!v) { XZ.toast('想好再说。'); return; }
          XZ.giftReply(cid, e.id, 'me', v);
          /* 我追的一句也落进聊天（TA 收礼回话那路同款，不建卡片） */
          XZ.push('me', '（关于「' + e.name + '」）' + v, null, cid);
          inp.value = '';
          paintReps();
        });
        bd.querySelector('#gdDel').addEventListener('click', function () {
          XZ.giftDel(cid, e.id);
          XZ.toast('拿走了。');
          paint();
        });
        paintReps();
      });
    });
    paint();
  }

  /* 外卖记录（2026-11-30，用户报「联系人主页缺少外卖记录」；2026-12-01 补上「我点的／TA请的」
     两枚页签，与礼物柜同一套 .gb-tabs 形制）：
     账本本来就是 data.takeout[cid]（跟聊天页「订单」同一本，不另存一份），
     这里只做**这一位的账**：我点的与 TA 请的分两数、两页签，下面按右上角选中的时间摊订单。
     一单一行纸卡，沿用聊天页订单那套 .wm-hord 行语言（店名／状态／时刻 → 菜名 → 金额与去向），
     把那几枚按钮（详情／再来一单）摘掉——这是记录页，点单仍在聊天页底栏。 */
  function paneTakeout(root, cid, view) {
    var tw = XZ.taWordOf(cid);
    /* 页签记在 view 上：xz:data 重画后还落回原来那一侧（与礼物柜同款，见 paneGift）。
       须在 innerHTML 之前取——模板要用它落 sel。 */
    var tab = view.wmTab || 'out';
    root.innerHTML =
      '<button class="tf-backtoday" id="wmViewing" type="button" style="display:none"></button>' +
      '<div class="gb-hero">' +
      '<div class="gb-stat"><b id="wmMine">0</b><span>我点的</span></div>' +
      '<div class="gb-stat"><b id="wmTa">0</b><span>' + XZ.esc(tw) + '请的</span></div>' +
      '</div>' +
      '<div class="gb-tabs">' +
      '<button class="gb-tab' + (tab === 'out' ? ' sel' : '') + '" data-k="out" type="button">我点的</button>' +
      '<button class="gb-tab' + (tab === 'in' ? ' sel' : '') + '" data-k="in" type="button">' + XZ.esc(tw) + '请的</button>' +
      '</div>' +
      '<div class="dl-dayhd"><h2 class="dl-day" id="wmDay"></h2><span class="pf-meta" id="wmCount"></span></div>' +
      '<div class="wm-hist" id="wmList"></div>';

    var ST = { placed: '接单中', accepted: '已接单', onway: '在路上', arrived: '已送到' };

    function paint() {
      spanHead(root, 'wmDay', 'wmViewing', view);
      var all = XZ.takeoutOf(cid) || [];
      root.querySelector('#wmMine').textContent = all.filter(function (o) { return o && o.by !== 'ta'; }).length;
      root.querySelector('#wmTa').textContent = all.filter(function (o) { return o && o.by === 'ta'; }).length;

      var rows = [];
      all.forEach(function (o) {
        if (!o || !o.id) return;
        if ((o.by === 'ta') !== (tab === 'in')) return;
        var t = o.placedAt || 0;
        if (!t || !inSpan(t, view.day, view.span)) return;
        var st = XZ.takeoutStatusAt(o);
        var tone = XZ.takeoutTone(o.shopId);
        var names = (o.items || []).map(function (it) {
          return XZ.esc(it.name || '一份') + ' ×' + Math.max(1, Math.round(it.qty || 1));
        }).join('、');
        var dest = o.to === 'me' ? '送到你这边' : '送到' + XZ.esc(tw) + '那边';
        if (o.by === 'ta') dest += ' · ' + XZ.esc(tw) + ' 请你';
        rows.push({
          t: t,
          html: '<div class="wm-hord" style="--shop-ink:' + tone.ink + ';--shop-soft:' + tone.soft +
            ';--shop-line:' + tone.line + '">' +
            '<div class="wm-hhd"><b>' + XZ.esc(o.shop || '外卖') + '</b>' +
            '<span>' + XZ.esc(ST[st] || '接单中') + '</span><time>' + XZ.hm(t) + '</time></div>' +
            '<p class="wm-hitems">' + (names || '一单外卖') + '</p>' +
            '<div class="wm-hft"><span>' + XZ.rpFen(o.fen || 0) + ' · ' + XZ.esc(dest) + '</span></div>' +
            '</div>'
        });
      });

      var box = root.querySelector('#wmList');
      root.querySelector('#wmCount').textContent = rows.length ? '共 ' + rows.length + ' 单' : '';
      if (!rows.length) {
        var sideCount = all.filter(function (o) { return o && (o.by === 'ta') === (tab === 'in'); }).length;
        box.innerHTML = emptyCard(I.takeout,
          sideCount
            ? spanEmptyWord(view) + '没有外卖记录。'
            : (tab === 'out'
              ? '你还没点过外卖。聊天页底栏那枚外卖点一顿，这里就有了。'
              : XZ.esc(tw) + '还没请过你。'));
        return;
      }
      box.innerHTML = spanRows(rows, view);
    }
    root.querySelector('#wmViewing').addEventListener('click', function () {
      view.day = todayKey();
      paint();
    });
    root.querySelector('.gb-tabs').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.gb-tab') : null;
      if (!b) return;
      tab = b.dataset.k;
      view.wmTab = tab;
      root.querySelectorAll('.gb-tab').forEach(function (t) { t.classList.toggle('sel', t === b); });
      paint();
    });
    paint();
  }

  /* ---------- 字卡抽屉（本体；只挂在聊天底栏 #cdPanel，经 XZ.cdPaneMount 挂载） ----------
     2026-11-19 晚用户口径：「抽字卡就是在聊天里显示和使用的功能」——抽屉不在联系人页摆页签，
     这一份 paneCards 只有聊天底栏一个家。只留一件事：
       · 随机抽取四屉 × 两种模式（照表情包【想收到】同一套，XZ.cdDraw 唯一入口）：
         想收到的／正在想的／没说出口的／秘密——四屉 2026-11-21 起同一口池子＝
         字卡库「公用＋专属」两本书的主字卡（XZ.pool('main')；用户圈四枚 chip 口径
         「应该都是从字卡库的【公用字卡】和【专属字卡】里抽取」，原三本主题册退役不再当池子）——
         我自己抽＝800ms 短拍；请 TA 抽＝静候 3 秒＋答应概率
         XZ.CD_OK_PCT（拒绝只落回话，不落账、不消费冷却）；四屉各一本 10 分钟冷却、
         整屉覆盖、跨屉去重。抽到的卡点一张直接发进聊天——联系人页不许调聊天页的
         reply()（三页红线），TA 的回话走 core 的 XZ.cardReplyLater（延迟照
         settings.replyMin~replyMax，落账走 asSpeak 那套）。
       ⚠ 2026-11-21 用户圈图口径：「不需要显示我圈起来的部分，我只需要可以抽顶部的
       四个部分」——原先的翻库视图（公用/专属、搜索框、分组 chips、整本卡列表、
       「翻回自己的库」）整块撤下，抽屉只摆四屉 + 当前那一屉的内容。
     读写只走 XZ.*（cdDrawOf / cdPoolOf / cdDraw），页面间不互相调函数。
     状态记在模块层（cdPane）：换页签／离开页面＝静候中那屉不要了（timer 里查 .cd-pane
     还在不在），冷却是「抽完才起算」的绝对时刻，不吃这个亏。 */
  var cdPane = { view: '' };
  var cdPaneBusy = false, cdPaneMode = 'ta', cdPaneRefuse = false, cdPaneTimer = 0;

  /* ---------- 半屏字卡抽屉（2026-12-12；用户「抽字卡页面需要可以打开字卡抽屉，可以搜索字卡，
     类似言字卡的心讯的字卡抽屉」） ----------
     形制照言字卡 js/xinxun.js 的 .xn-qpane：贴底半屏、透明遮罩只拦手不遮色、
     「收起」胶囊／点遮罩／Esc 三路收、点一张推过去（这里＝发进聊天）当场收起、
     搜索词跨开合活、左端「直接发／多选」两档。几何全在 CSS（.cdq-*），JS 不写高度。
     ⚠ 浮层做单例挂在 body，**不挂在 #cdPanel 里**：paneCards 每次开面板都会重写
       root.innerHTML，挂在里面会被冲掉。发送回调在每次 open 时现传，不存旧闭包。
     ⚠ 池子照 XZ.libGroups（「我能不能挑它发出去」那一把尺：公用＋大众＋这一位的
       专属主字卡，停用的组也还在），不是 XZ.pool（TA 取卡用，会漏掉停用卡）。
       搜索范围＝正文 ＋ 分组名 ＋ 分类（与心讯 xnCardHay 同口径）。 */
  var cdq = {
    el: null, open: false, cid: '', q: '', mode: 'one', picks: [],
    pool: null, hand: [], shown: 0, typeT: 0, raf: 0,
    onSend: null, onDone: null
  };
  var CDQ_PAGE = 24, CDQ_MORE = 24;

  function cdqPool(cid) {
    var groups = XZ.libGroups ? XZ.libGroups(cid) : [];
    var seen = {}, out = [];
    (groups || []).forEach(function (g) {
      if (!g) return;
      var gn = g.name || '', cat = g.category || '主字卡';
      (g.cards || []).forEach(function (t) {
        if (typeof t !== 'string' || !t || seen[t]) return;
        seen[t] = 1;                       /* 同一句收在几组里只列一次，来源取第一组 */
        out.push({ t: t, g: gn, hay: (t + ' ' + gn + ' ' + cat).toLowerCase() });
      });
    });
    return out;
  }

  function cdqEnsure() {
    if (cdq.el) return cdq.el;
    var mask = document.createElement('div');
    mask.className = 'cdq-mask';
    mask.hidden = true;
    var pane = document.createElement('div');
    pane.className = 'cdq-pane';
    pane.hidden = true;
    pane.innerHTML =
      '<div class="cdq-top">' +
      '<button class="cdq-mode" type="button" data-cdq="mode" aria-pressed="false" title="点一下切到多选，攒几张一起发">直接发</button>' +
      '<span class="cdq-grip" aria-hidden="true"></span>' +
      '<button class="cdq-fold" type="button" data-cdq="fold">收起</button>' +
      '</div>' +
      '<div class="cdq-search">' +
      '<input class="cdq-input" type="search" autocomplete="off" placeholder="搜字卡：句子、分组或分类" aria-label="搜索字卡">' +
      '<button class="cdq-clear" type="button" data-cdq="clear" aria-label="清空搜索" hidden>×</button>' +
      '</div>' +
      '<div class="cdq-hint"><span class="cdq-n"></span><span class="cdq-tip"></span>' +
      '<button class="cdq-push" type="button" data-cdq="push" hidden>一起发</button></div>' +
      '<div class="cdq-grid"></div>';
    document.body.appendChild(mask);
    document.body.appendChild(pane);
    var el = cdq.el = {
      mask: mask, pane: pane,
      input: pane.querySelector('.cdq-input'),
      clear: pane.querySelector('.cdq-clear'),
      mode: pane.querySelector('.cdq-mode'),
      fold: pane.querySelector('.cdq-fold'),
      push: pane.querySelector('.cdq-push'),
      n: pane.querySelector('.cdq-n'),
      tip: pane.querySelector('.cdq-tip'),
      grid: pane.querySelector('.cdq-grid')
    };
    mask.addEventListener('click', cdqClose);
    pane.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-cdq],.cdq-card') : null;
      if (!b || !cdq.open) return;
      if (b.classList.contains('cdq-card')) {
        var x = cdq.hand[+b.dataset.i];
        if (!x) return;
        if (cdq.mode === 'multi') {
          var i = cdq.picks.indexOf(x.t);
          if (i >= 0) cdq.picks.splice(i, 1); else cdq.picks.push(x.t);
          var on = i < 0;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
          cdqPicksPaint();
        } else {
          /* 先留住发送口：cdqClose 会把 onSend 清空（回调是每次开面板现传的） */
          var send = cdq.onSend;
          cdqClose();
          if (send) send([x.t]);
        }
        return;
      }
      var act = b.dataset.cdq;
      if (act === 'fold') cdqClose();
      else if (act === 'clear') {
        cdq.q = '';
        el.input.value = '';
        cdqSearchPaint();
        cdqFilter();
        el.input.focus();
      } else if (act === 'mode') {
        cdq.mode = cdq.mode === 'one' ? 'multi' : 'one';
        cdq.picks = [];
        cdqModePaint();
        cdqFilter();
      } else if (act === 'push' && cdq.picks.length) {
        var list = cdq.picks.slice();
        var sendAll = cdq.onSend;
        cdqClose();
        if (sendAll) sendAll(list);
      }
    });
    el.input.addEventListener('input', function () {
      cdq.q = el.input.value || '';
      cdqSearchPaint();
      if (cdq.typeT) clearTimeout(cdq.typeT);
      cdq.typeT = setTimeout(function () { cdq.typeT = 0; if (cdq.open) cdqFilter(); }, 120);
    });
    el.grid.addEventListener('scroll', function () {
      if (cdq.raf || cdq.shown >= cdq.hand.length) return;
      cdq.raf = requestAnimationFrame(function () {
        cdq.raf = 0;
        var g = cdq.el.grid;
        if (g.scrollTop + g.clientHeight >= g.scrollHeight - 80) cdqAppend(CDQ_MORE);
      });
    });
    document.addEventListener('keydown', function (e) {
      if (!cdq.open || e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();          /* 别让聊天页那一层跟着把面板也收了 */
      cdqClose();
    }, true);
    return el;
  }

  function cdqSearchPaint() {
    var el = cdq.el;
    if (el && el.clear) el.clear.hidden = !cdq.q;
  }
  function cdqModePaint() {
    var el = cdq.el;
    if (!el || !el.mode) return;
    var multi = cdq.mode === 'multi';
    el.mode.textContent = multi ? '多选' : '直接发';
    el.mode.classList.toggle('on', multi);
    el.mode.setAttribute('aria-pressed', multi ? 'true' : 'false');
    el.mode.title = multi ? '点一张选中 · 攒几张一起发 · 点一下改回直接发' : '点一张就发进聊天 · 点一下改多选';
    cdqPicksPaint();
  }
  function cdqPicksPaint() {
    var el = cdq.el;
    if (!el) return;
    var n = cdq.picks.length;
    el.push.hidden = cdq.mode !== 'multi';
    el.push.disabled = !n;
    el.push.textContent = n > 1 ? '一起发（' + n + '）' : '发这一张';
    el.tip.textContent = cdq.mode === 'multi'
      ? (n ? '已选 ' + n + ' 张 · 再点一张可取消' : '点一张选中，可多选')
      : '点一张发进聊天';
  }
  function cdqAppend(n) {
    var el = cdq.el;
    if (!el) return;
    var end = Math.min(cdq.hand.length, cdq.shown + n), html = '';
    for (var i = cdq.shown; i < end; i++) {
      var x = cdq.hand[i];
      var on = cdq.mode === 'multi' && cdq.picks.indexOf(x.t) >= 0;
      html += '<button type="button" class="cd-card cdq-card' + (on ? ' on' : '') +
        '" data-i="' + i + '" data-t="' + XZ.esc(x.t) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        XZ.esc(x.t) + '<span class="cdq-src">' + XZ.esc(x.g) + '</span></button>';
    }
    el.grid.insertAdjacentHTML('beforeend', html);
    cdq.shown = end;
  }
  function cdqFilter() {
    var el = cdq.el;
    if (!el || !cdq.open) return;
    var q = (cdq.q || '').trim().toLowerCase();
    if (!cdq.pool) cdq.pool = cdqPool(cdq.cid);
    cdq.hand = q ? cdq.pool.filter(function (x) { return x.hay.indexOf(q) >= 0; }) : cdq.pool.slice();
    cdq.shown = 0;
    el.grid.innerHTML = '';
    el.n.textContent = cdq.hand.length + ' 张';
    if (!cdq.hand.length) {
      el.grid.innerHTML = '<p class="stk-empty"><span>' +
        (q ? '没搜到这一张 · 换个词试试' : '字卡库里还没有能挑的主字卡') + '</span></p>';
    } else cdqAppend(CDQ_PAGE);
    cdqPicksPaint();
  }
  function cdqClose() {
    if (!cdq.open) return;
    cdq.open = false;
    if (cdq.typeT) { clearTimeout(cdq.typeT); cdq.typeT = 0; }
    if (cdq.el) {
      cdq.el.mask.hidden = true;
      cdq.el.pane.hidden = true;
      /* 卡格留在 DOM 里下次开不必重建，选中态必须无条件摘（心讯 #3101 同款坑） */
      cdq.el.grid.querySelectorAll('.cdq-card.on').forEach(function (b) {
        b.classList.remove('on');
        b.setAttribute('aria-pressed', 'false');
      });
    }
    cdq.picks = [];
    cdq.onSend = null;
    var done = cdq.onDone;
    cdq.onDone = null;
    if (done) { try { done(); } catch (e) {} }
  }
  XZ.cdQOpen = function (cid, onSend, onDone) {
    if (XZ.featOn && !XZ.featOn('cards')) return;
    var el = cdqEnsure();
    cdq.cid = cid || XZ.contactId();
    cdq.onSend = onSend;
    cdq.onDone = onDone;
    cdq.pool = cdqPool(cdq.cid);       /* 每次开现取：库里刚加了卡要看得见 */
    cdq.open = true;
    el.mask.hidden = false;
    el.pane.hidden = false;
    el.input.value = cdq.q;            /* 搜索词跨开合活 */
    cdqSearchPaint();
    cdqModePaint();
    cdqFilter();
  };
  XZ.cdQClose = cdqClose;
  /* 量具探针（只读）：开着没有、搜到几张、当前模式/词 */
  XZ.cdQState = function () {
    return { open: !!cdq.open, q: cdq.q, mode: cdq.mode, picks: cdq.picks.slice(),
      pool: cdq.pool ? cdq.pool.length : 0, hand: cdq.hand.length, shown: cdq.shown };
  };

  function paneCards(root, cid) {
    if (XZ.featOn && !XZ.featOn('cards')) return;
    /* 冷却倒计时（2026-12-08）：面板开着不动时脚注每秒往下走，到点重画一次
       把两枚模式钮长出来。token 防「关了又开」留下两只钟抢着写同一个根节点。 */
    var coolStop = null;
    var coolTok = (root.__cdCoolTok = (root.__cdCoolTok || 0) + 1);
    function defOf(k) {
      var d = null;
      (XZ.CD_DRAWS || []).forEach(function (x) { if (x.k === k) d = x; });
      return d;
    }
    function firstKey() {
      var first = (XZ.CD_DRAWS || [])[0];
      return first ? first.k : '';
    }
    function coolLeft(k) {
      var at = XZ.cdDrawAt ? XZ.cdDrawAt(cid, k) : 0;
      /* 冷却长度走设置（2026-12-08）：0＝无冷却，抽完可以马上再抽。 */
      var ms = XZ.drawCoolMs ? XZ.drawCoolMs() : 0;
      return at && ms > 0 ? at + ms - Date.now() : 0;
    }
    function coolSay(ms) {
      var s = Math.ceil(ms / 1000);
      var m = Math.floor(s / 60);
      s = s % 60;
      return m > 0 ? m + ' 分 ' + s + ' 秒' : s + ' 秒';
    }
    /* 点「随手抽几张」＝只开抽屉视图（不抽）；抽不抽由屉里两枚模式钮说了算。 */
    function tryDraw(k) {
      if (!k || cdPaneBusy) return;
      if (cdPane.view !== k) cdPaneRefuse = false;
      cdPane.view = k;
      paint();
    }
    function ask(kind, mode) {
      if (cdPaneBusy) return;
      var def = defOf(kind);
      if (!def) return;
      cdPaneRefuse = false;
      if (coolLeft(kind) > 0) { paint(); return; }
      if (!XZ.cdPoolOf(def).length) { paint(); return; }
      cdPaneMode = mode === 'me' ? 'me' : 'ta';
      cdPaneBusy = true;
      paint(); /* cdPaneBusy 时正文＝等待块（文案随模式走） */
      cdPaneTimer = setTimeout(function () {
        cdPaneTimer = 0;
        cdPaneBusy = false;
        /* 人走了（翻去别的页签／离开这一页）＝这屉不要了：不落账、不消费冷却。 */
        if (!root.isConnected || !root.querySelector('.cd-pane') || cdPane.view !== kind) return;
        if (cdPaneMode === 'ta') {
          /* 请 TA 抽：答应有概率——拒绝只落回话，不抽、不消费冷却。 */
          var pct = Math.max(0, Math.min(100, Math.round(+XZ.CD_OK_PCT || 0) || 0));
          if (!(Math.random() * 100 < pct)) {
            cdPaneRefuse = true;
            paint();
            XZ.toast('「' + XZ.contactName(cid) + '」这次没有答应');
            return;
          }
        }
        XZ.cdDraw(cid, kind, cdPaneMode);
        paint();
      }, cdPaneMode === 'me' ? 800 : 3000);
    }
    function wireAsk(box, kind) {
      box.querySelectorAll('[data-cdact]').forEach(function (b) {
        b.addEventListener('click', function () { ask(kind, b.dataset.cdact); });
      });
    }
    function send(t) {
      if (!t) return;
      XZ.push('me', t, null, cid);
      XZ.touch();
      /* 回话分两路：挂在**聊天壳**里（#cdPanel，paneCards 现在唯一的家）就走聊天页
         自己的 reply()（XZ.cxReply——正在输入／已读不回那一整套形态）；
         别的挂点兜底走 core 的 XZ.cardReplyLater（保底必回一句）。 */
      if (XZ.view === 'chuanxun' && XZ.cxReply) XZ.cxReply(false);
      else if (XZ.cardReplyLater) XZ.cardReplyLater(cid);
      XZ.toast('已发进聊天');
      paint();
    }
    /* 半屏字卡抽屉挑出来的卡：一张或几张都走这一口——逐条落进聊天，
       但 touch／回话／提示只来一次（多选时别连珠炮似地响）。 */
    function sendBatch(list) {
      if (!list || !list.length) return;
      list.forEach(function (t) { if (t) XZ.push('me', t, null, cid); });
      XZ.touch();
      if (XZ.view === 'chuanxun' && XZ.cxReply) XZ.cxReply(false);
      else if (XZ.cardReplyLater) XZ.cardReplyLater(cid);
      XZ.toast(list.length > 1 ? '已发 ' + list.length + ' 张进聊天' : '已发进聊天');
      paint();
    }
    function goLib() {
      /* 抽屉不再分「当前是哪本书」，空池指路直接落字卡库（默认公用·主字卡，页内可切专属）。 */
      location.hash = '#/cards?cat=' + encodeURIComponent('主字卡');
    }
    function actRow(kind) {
      return '<div class="stk-wrow">' +
        '<button class="stk-go" type="button" data-cdact="me"' +
        ' title="当场随机抽 2~10 张，整屉覆盖上一回">我自己抽一屉</button>' +
        '<button class="stk-go" type="button" data-cdact="ta"' +
        ' title="向 TA 申请让 TA 给你抽；TA 可能答应，也可能这次先不答应">请 ' +
        XZ.esc(XZ.taWordOf(cid)) + ' 抽一屉</button>' +
        '</div>';
    }
    function paintShelf(box, kind) {
      var def = defOf(kind);
      if (!def) {
        var fk = firstKey();
        cdPane.view = fk;
        if (fk && fk !== kind) paint();
        return;
      }
      var body = box.querySelector('.cd-body');
      if (!body) return;
      var name = XZ.esc(XZ.contactName(cid));
      var cap = '<div class="cd-sh-cap">「' + name + '」 · ' + XZ.esc(def.n) + '</div>';
      if (cdPaneBusy) {
        /* 等待块：请 TA 抽＝静候 3 秒；我自己抽＝洗一洗的短拍。 */
        body.innerHTML = cap + '<div class="stk-wait">' +
          '<span class="stk-wdots" aria-hidden="true"><i></i><i></i><i></i></span>' +
          (cdPaneMode === 'me'
            ? '<p>正在随机为你抽取…</p><span>洗一洗，马上就好</span>'
            : '<p>「' + name + '」正在随机为你抽取中…</p>' +
              '<span>静候 3 秒 · ' + XZ.esc(XZ.taWordOf(cid)) + ' 这就去挑' + XZ.esc(def.n) + '</span>') +
          '</div>';
        return;
      }
      if (cdPaneRefuse) {
        body.innerHTML = cap + '<div class="stk-empty stk-refuse">' +
          '<p>「' + name + '」想了想，这次先没答应。</p>' +
          '<span>可以再求一次，或者自己抽一屉——点头不点头的分寸在 ' + XZ.esc(XZ.taWordOf(cid)) + '。</span>' +
          '<div class="stk-wrow">' +
          '<button class="stk-go" type="button" data-cdact="ta">再求一次</button>' +
          '<button class="stk-go" type="button" data-cdact="me">我自己抽</button>' +
          '</div></div>';
        wireAsk(body, kind);
        return;
      }
      var rec = (XZ.cdDrawOf ? XZ.cdDrawOf(cid)[kind] : null) || { cards: [], at: 0, by: '' };
      var cards = rec.cards || [];
      var left = coolLeft(kind);
      var poolN = XZ.cdPoolOf ? XZ.cdPoolOf(def).length : 0;
      if (cards.length) {
        var byTxt = rec.by === 'me' ? '我抽的' : XZ.taWordOf(cid) + ' 抽的';
        var d = rec.at ? new Date(rec.at) : null;
        body.innerHTML = cap +
          '<div class="cd-grp">' +
          cards.map(function (t) {
            return '<button class="cd-card" type="button" data-t="' + XZ.esc(t) + '">' + XZ.esc(t) + '</button>';
          }).join('') +
          '</div>' +
          '<div class="stk-wfoot"><span>上次抽取：' +
          (d ? (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 ' + XZ.hm(rec.at) : '') +
          ' · ' + XZ.esc(byTxt) +
          (left > 0 ? ' · ' + coolSay(left) + '后能再抽' : '') +
          '</span></div>' +
          (left > 0 || !poolN ? '' : actRow(kind));
        body.querySelectorAll('.cd-card[data-t]').forEach(function (b) {
          b.addEventListener('click', function () { send(b.dataset.t); });
        });
        wireAsk(body, kind);
      } else {
        var e1, e2, ebtn = '';
        if (!poolN) {
          /* 四屉同一口池子（2026-11-21）：空态不再分「哪本册子」——统一指路两本书 */
          e1 = '字卡库里还没有能抽的主字卡。';
          e2 = '往字卡库「公用」或「专属」两本书里添几句主字卡，才有得为你挑。';
          ebtn = '<button class="stk-go" type="button" data-act="cd-lib">去字卡库</button>';
        } else {
          /* 冷却那条跟着设置走（2026-12-08）：0＝无冷却时别再写「冷却 10 分钟」。 */
          var coolMin = XZ.drawCoolMin ? XZ.drawCoolMin() : 0;
          e1 = '这一屉还没抽过。';
          e2 = '自己抽一屉当场就好；请 ' + XZ.esc(XZ.taWordOf(cid)) + ' 抽要静候 3 秒，' +
            XZ.esc(XZ.taWordOf(cid)) + ' 可能答应、也可能这次先不答应。' +
            (coolMin > 0 ? '每抽完冷却 ' + coolMin + ' 分钟' : '冷却已关，抽完可以马上再抽') +
            '，新的一屉盖过旧的。';
        }
        body.innerHTML = cap + '<div class="stk-empty"><p>' + e1 + '</p><span>' + e2 + '</span>' + ebtn + '</div>' +
          (!poolN ? '' : actRow(kind));
        body.querySelectorAll('[data-act="cd-lib"]').forEach(function (b) {
          b.addEventListener('click', goLib);
        });
        wireAsk(body, kind);
      }
    }
    function paint() {
      if (!root.isConnected) return;
      /* 2026-11-21 用户圈图口径：只留顶部四屉，翻库那套（书／搜索／分组／整本卡列表）整块撤下。
         打开面板先落在第一屉（还没抽过＝空态提示），之后停在上次看的那一屉。 */
      if (!defOf(cdPane.view)) cdPane.view = firstKey();
      /* 抽控行（2026-11-19 三改口径「省略重复的字、并列一行」）：行头一枚小注
         「随手抽几张」，四枚短 chip 只留各自的差别（def.s）——
         ⚠ 别改回「四枚各写全一句」那版，占半屏全是重复的字。 */
      var draws = (XZ.CD_DRAWS || []).map(function (x) {
        return '<button class="stk-draw' + (cdPane.view === x.k ? ' on' : '') + '" type="button"' +
          ' data-act="cd-draw" data-kind="' + XZ.esc(x.k) + '"' +
          ' title="随机抽 2~10 张 · 抽不抽、谁抽，点开这一屉再说">' + XZ.esc(x.s || x.n) + '</button>';
      }).join('');
      root.innerHTML =
        '<div class="cd-pane">' +
        '<div class="cd-acts"><span class="cd-acts-t">随手抽几张</span>' + draws +
        '<button class="cd-qlib" type="button" data-act="cd-qopen" aria-expanded="false"' +
        ' title="打开字卡抽屉，搜索字卡库，点一张发进聊天">字卡抽屉</button></div>' +
        '<div class="cd-body"></div>' +
        '</div>';
      var box = root.querySelector('.cd-pane');
      if (cdPane.view) paintShelf(box, cdPane.view);
      box.querySelectorAll('[data-act="cd-draw"]').forEach(function (b) {
        b.addEventListener('click', function () { tryDraw(b.dataset.kind); });
      });
      /* 半屏抽屉：本体在模块层做单例，这里只给入口与「本次面板的发送口」。 */
      box.querySelectorAll('[data-act="cd-qopen"]').forEach(function (b) {
        b.addEventListener('click', function () {
          XZ.cdQOpen(cid, sendBatch, function () { b.setAttribute('aria-expanded', 'false'); });
          b.setAttribute('aria-expanded', 'true');
        });
      });
      /* 冷却到点自刷：脚注倒计时每秒走，到 0 这一拍重画（模式钮跟着回来）。
         收起面板／换页由 alive() 判掉，钟自己收。 */
      if (coolStop) { coolStop(); coolStop = null; }
      if (XZ.coolClock && coolLeft(cdPane.view) > 0) {
        coolStop = XZ.coolClock({
          alive: function () { return root.__cdCoolTok === coolTok && root.isConnected && !root.hidden && !!root.querySelector('.cd-pane'); },
          left: function () { return coolLeft(cdPane.view); },
          foot: function () { return root.querySelector('.stk-wfoot span'); },
          say: coolSay,
          onZero: paint
        });
      }
    }
    paint();
  }
  /* 聊天底栏「抽字卡」面板的挂载钩子（2026-11-19 晚用户拍板「抽字卡就是在聊天里
     显示和使用的功能」）：面板壳在 view-chuanxun（#cdPanel），本体仍是这一份
     paneCards——只暴露挂载点，不复制实现。联系人页不再摆「字卡」页签
     （中午曾错放进快捷入口，当晚删除；root 卸载即安全断抽）。 */
  XZ.cdPaneMount = paneCards;


  XZ.ViewProfile = {
    mount: function (root) {
      var c0 = XZ.contact(cidFromHash() || XZ.contactId());
      /* 群聊不是联系人（2026-12-15）：主页是「一位人」的账（日程/状态/每日留言/信件/
         存款/礼物/外卖），直接路由带群 cid 也绝不出这一页，退回聊天页。 */
      if (!c0 || (XZ.isGroup && XZ.isGroup(c0.id))) { location.hash = '#/home'; return; }
      var cid = c0.id;

      /* 五枚（2026-11-19 参考稿甲案；音乐 2026-11-20 晚搬回侧边栏）：抽周边不挤这排——
         「玩」的功能跟这五枚「档案」不是一个气质，三字标签也把「二字」节奏挤垮了，
         2026-11-20 曾挪到顶栏圆钮（#pfBarActs），同日夜里整枚搬去抽屉顶栏并改名「周边」
         （app.js 的 data-act="box"），联系人页顶栏那一排连壳一起摘掉——别再往回加。
         抽字符 2026-11-20 晚按用户口径整枚搬去侧边栏；2026-12-01 起连联系人页
         头像下面那条「抽字符」也撤了——名字旁挂饰（抽屉联系人行的 .c-gl）负责挑字，
         字池入口收进那枚的挑字面板（「去字池抽一枚」）。这一页不再有它，别加回来。
         字卡抽屉不在这排——2026-11-19 晚用户拍板「抽字卡就是在聊天里显示和使用的功能」，
         抽屉只住在聊天底栏（#cdPanel，paneCards 经 XZ.cdPaneMount 挂载），
         中午曾错放进这一排的那枚「字卡」页签同日删除，别加回来。
         装扮不占这一排：2026-11-19 按用户口径搬进抽屉（顶部栏最左那枚 → 这一位 → 装扮权限，
         XZ.openDecoPanel，app.js）。
         两张玩卡（2026-11-20 起是顶栏圆钮）都不嵌面板、各跳独立整页（2026-11-19 晚用户口径：
         「为什么点抽字符打开的不是独立页面」——嵌入会顶走日程/状态这些正在看的内容）：
         抽周边 #/box（抽字符搬去侧边栏后仍跳 #/glyph，整页本体不变）。 */
      var TABS_ALL = PF_TABS_ALL;
      /* 功能开关（2026-12-03；2026-12-08 补按人）：页签 id 与 XZ.FEATS 的 id 同名——
         关了哪个功能，这一页就不摆哪枚页签（CSS 也按 html[data-feat-*] 藏一份，这边先按表
         生成，免得关着一半时页签行还按六等分留空位）。日程/状态/信件/存款是 per 功能，
         要带这一页的 cid 判：只对甲收掉日程，乙的主页仍摆着。六个全关＝这一页只留名片。 */
      var TABS = TABS_ALL.filter(function (t) {
        return !XZ.featOn || XZ.featOn(t.k, cid);
      });

      root.innerHTML =
        '<div class="view pfpage">' +
        '<header class="topbar pf-bar">' +
        '<button class="tb" data-act="close" aria-label="回到聊天" title="回到聊天">' + XZ.icon.close + '</button>' +
        /* 2026-11-20 用户口径：名字在页里已经写了一遍（头像下面那行），顶栏那枚重复、
           还平白占着整条中轴——摘掉，换成玩一玩的几枚钮（原先是页签行下那两张玩卡）。
           抽字符 2026-11-20 晚搬去侧边栏；虚拟精神体 2026-11-20 晚按用户口径撤下这排
           （改从聊天页长按顶栏头像进，见 view-chuanxun 的顶栏长按）。
           抽周边 2026-11-20 夜整枚搬去抽屉顶栏、并改名「周边」（app.js 的 data-act="box"）——
           这一排就此空了，连壳一起摘掉：两条入口指向同一页＝多设计一个。 */
        '<div class="tb-acts">' +
        /* 笔刷 2026-12-01 晚撤（用户圈图「圈起来的地方的按钮删掉」）：
           主页美化现在只从侧边栏「美化设置 → 主页」进；这一排只留翻日期。 */
        '<button class="tb" data-act="date" aria-label="日历 · 纪念日 · 当日留言" title="日历 · 纪念日 · 当日留言">' + I.cal + '</button>' +
        '</div>' +
        '</header>' +
        '<div class="vbody pf-body">' +

        /* ---------- 大头像：角上那枚笔就是改头像 ---------- */
        '<section class="pf-hero">' +
        /* 头图带（2026-12-01）：无／雾面／照片三档，照片字节在 IDB，CSS 只管铺与淡出。 */
        '<div class="pf-hero-bg" aria-hidden="true"></div>' +
        '<button class="pf-big" id="pfBig" type="button" aria-label="改这一位" title="改这一位">' +
        '<span class="pf-ava" id="pfAva"></span>' +
        '<span class="pf-pen" aria-hidden="true">' + I.pen + '</span>' +
        '</button>' +
        /* 名字：2026-12-01 按用户口径不再在名字旁挂字符（「圈起来的地方不要显示字符」），
           字符只留在抽屉联系人行那枚 .c-gl 上。 */
        '<div class="pf-nmrow">' +
        '<h1 class="pf-nm" id="pfName"></h1>' +
        '<span class="pf-badge" id="pfBadge" hidden></span>' +
        '</div>' +
        /* ---------- 此刻：状态跟「换一个」 ---------- */
        /* 2026-11-19 用户直派：状态前面那粒蓝点（.pf-dot）删掉，太丑。
           2026-11-20 晚照参考图补回一枚**线图标**（不是那粒蓝点）：小小的、灰的，
           只当「一个记号」，不抢字。 */
        '<div class="pf-now">' +
        '<span class="pf-nowico" aria-hidden="true">' + I.status + '</span>' +
        '<span class="pf-state" id="pfState"></span>' +
        '</div>' +
        /* 关系摘要（2026-11-21 加，2026-11-28 改口径）：只统计今天的条数与最近一次，
           用聊天账本现算，不落新字段。2026-12-26 二改：今日留言不再在名片与页签之间
           摆整行卡（用户：「直接在这里显示今日留言，这个UI在上面把我的页面变丑了」），
           与纪念日一起收成名片下方同行小胶囊，点开仍是留言面板；摘要文案口径不动。 */
        '<div class="pf-meta-row">' +
        '<p class="pf-rel" id="pfRel"></p>' +
        '<div class="pf-pills">' +
        '<button class="pf-annpill pf-dailypill" id="pfDailyPill" type="button" aria-label="今日留言" title="今日留言"></button>' +
        '<button class="pf-annpill" id="pfAnnivPill" type="button" aria-label="纪念日" title="纪念日"></button>' +
        '</div>' +
        '</div>' +
        /* 抽字符 2026-12-01 按用户口径也撤了：名字旁已经能挂字符（抽屉联系人行的
           .c-gl），这一页不再摆「抽字符」这条；字池入口收进那枚挂饰的挑字面板
           （面板页脚「去字池抽一枚」）。别再在这里加回来。 */
        '</section>' +

        /* ---------- 六枚快捷入口：不换页，就地换 #pfPane ----------
           功能开关（2026-12-03）收掉几枚之后，这一行只剩还开着的；一枚不剩时
           整条 nav 不画（留一条空胶囊更像坏了），名片下面给一句去哪儿打开。 */
        (TABS.length
          ? '<nav class="pf-tabs" id="pfTabs" aria-label="快捷入口">' +
            TABS.map(function (t, i) {
              return '<button class="pf-tab' + (i === 0 ? ' on' : '') + '" type="button" data-k="' + t.k +
                '" title="' + t.label + '" aria-label="' + t.label + '">' + t.ico + '<span>' + t.label + '</span></button>';
            }).join('') +
            '</nav>'
          : '<p class="pf-featempty">这一位的入口都收起来了。想用哪一块，去侧边栏「功能开关」打开。</p>') +

        /* ---------- 面板：一枚入口一块，showPane 就地换 ---------- */
        '<div class="pf-pane" id="pfPane"></div>' +

        '</div>' +
        '</div>';

      var avaEl = root.querySelector('#pfAva');
      var nameEl = root.querySelector('#pfName');
      var badgeEl = root.querySelector('#pfBadge');
      var stEl = root.querySelector('#pfState');
      var relEl = root.querySelector('#pfRel');
      var paneEl = root.querySelector('#pfPane');
      /* 默认停第一枚还开着的（原本写死 sched：关了日程就落进一块空面板）。 */
      var active = (TABS[0] && TABS[0].k) || '';
      /* 右上角日历按钮管的「正在看哪一段」：day 是锚点、span 是档位（全部／日／周／月），
         各面板都听它；2026-12-26 用户口径：默认摊全部记录（顶部关系摘要仍只统计今天）。
         view.fold 记全部档里「近 7 天／按周／按月」各组的展开状态（近 7 天默认开，周月默认折）。 */
      var view = { day: todayKey(), span: 'all', fold: {} };
      paneEl.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('[data-fold-btn]') : null;
        if (!btn || !paneEl.contains(btn)) return;
        var wrap = btn.closest('.dl-fold');
        if (!wrap) return;
        var key = wrap.getAttribute('data-fold') || '';
        var open = !wrap.classList.contains('is-open');
        wrap.classList.toggle('is-open', open);
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        var bd = wrap.querySelector('.dl-foldbd');
        if (bd) bd.hidden = !open;
        view.fold = view.fold || {};
        view.fold[key] = open;
      });

      /* 各面板各画各的；xz:data 来了就重画当前这块。
         五块都是普通面板，自己 innerHTML 覆盖，不挂 document 级监听。
         周边/展柜 2026-12-01 退场，这一页不再有它们的面板或入口。 */
      var painters = {
        sched: function () { paneSched(paneEl, cid, view); },
        status: function () { paneStatus(paneEl, cid, view); },
        letter: function () { paneLetter(paneEl, cid, view); },
        bank: function () { paneBank(paneEl, cid, view); },
        gift: function () { paneGift(paneEl, cid, view); },
        takeout: function () { paneTakeout(paneEl, cid, view); }
      };

      /* 这枚页签还开着吗（功能开关，2026-12-03）：关着的页签不画，也就不能停在上面。 */
      function tabOn(k) {
        for (var i = 0; i < TABS.length; i++) if (TABS[i].k === k) return true;
        return false;
      }
      function showPane(k) {
        /* 关掉的那块（例如在「功能开关」里收了日程，再点回来）落回第一枚还开着的；
           一枚都不剩就什么都不画，pane 留空。 */
        if (!tabOn(k)) k = (TABS[0] && TABS[0].k) || '';
        active = k;
        root.querySelectorAll('.pf-tab').forEach(function (b) {
          b.classList.toggle('on', b.dataset.k === k);
        });
        /* 右上角那枚日历按钮是**整页**的时间开关（2026-11-20 晚用户口径：
           这一页就是按切换的时间显示记录的，默认今天，想看别的日期／区间只能切它），
           不随面板摘放——原先按 active 藏了信件/存款/礼物三块，看着像抽风。 */
        paneEl.innerHTML = '';
        if (k && painters[k]) painters[k]();
      }
      /* 权限中心「细调」跳进来（2026-11-19）：直接落到「装扮」那枚页签。 */
      XZ.pfShowPane = showPane;

      /* 名片下那行关系摘要（2026-11-21 加，2026-11-28 用户圈图改口径）：
         只统计**今天**（本地日）的条数与最近一次，不再把全部历史条数摆出来；
         下方「今天」那块写着 1 条，上面却写 549 条，两把尺摆一起读着像坏的。
         只数现有聊天账本，不新增字段；首条消息会被裁剪，所以不写「认识多少天」。 */
      function paintRel() {
        var msgs = (XZ.data.chats && XZ.data.chats[cid] && XZ.data.chats[cid].msgs) || [];
        var day = todayKey();
        var n = 0, lastAt = 0;
        msgs.forEach(function (m) {
          if (!m) return;
          var at = m.t || (m.rp && m.rp.ts) || 0;
          if (!at || keyOf(at) !== day) return;
          n++;
          if (at > lastAt) lastAt = at;
        });
        if (!n) { relEl.textContent = '今天还没有聊过'; return; }
        relEl.textContent = '今天共 ' + n + ' 条消息' + (lastAt ? ' · 最近 ' + XZ.hm(lastAt) : '');
      }

      /* 2026-11-28：页尾那句「先到这儿／下一次日常」整块删除（用户口径：很奇怪）。
         列表末尾留白即可，不再收口成一句话；I.clock / .pf-foot 一并退场。 */

      /* 速览（今日留言胶囊＋纪念日胶囊）：都收在名片下方 .pf-pills 里，不再占一整行卡；
         点今日留言胶囊仍直接开留言面板。数据口径走 pfGlanceInfo，与美化预览共用。 */
      function paintGlance() {
        var canDaily = (!XZ.featOn || XZ.featOn('status', cid)) &&
          !(XZ.isGroup && XZ.isGroup(cid));
        if (canDaily) { XZ.dailyEnsure(cid); XZ.dailyEntry(todayKey(), cid); }
        var info = pfGlanceInfo(cid);
        var dp = root.querySelector('#pfDailyPill');
        if (dp) {
          dp.hidden = !canDaily;
          if (canDaily) {
            dp.innerHTML = I.memo + '<span class="pf-annpill-t">今日留言</span>';
            dp.title = '今日留言' + (info.dailyTag ? ' · ' + info.dailyTag : '');
            dp.setAttribute('aria-label', dp.title);
          }
        }
        var pill = root.querySelector('#pfAnnivPill');
        if (pill) {
          pill.classList.toggle('is-today', !!info.annToday);
          pill.title = info.annText;
          pill.innerHTML = I.heartLine +
            '<span class="pf-annpill-t">' + XZ.esc(info.annText) + '</span>';
        }
      }

      function paint() {
        var c = XZ.contact(cid);
        if (!c) { location.hash = '#/home'; return; }
        avaEl.innerHTML = c.avatar ? '<img src="' + XZ.esc(c.avatar) + '" alt="">' : XZ.face();
        nameEl.textContent = c.name || '联系人';
        if (badgeEl) {
          var btx = pfBasketBadge(cid);
          badgeEl.textContent = btx;
          badgeEl.hidden = !btx;
          badgeEl.title = btx ? ('10 球挑战 · 最好 ' + btx) : '';
        }

        /* 此刻：钉在这一位身上的那一句。库里空着就说清楚，别装成有。 */
        var status = XZ.statusOf(c.id);
        var has = XZ.miscHas('status', cid);
        stEl.textContent = status || (has ? '还没抽状态' : '还没有状态卡');
        /* 别用 .empty：那是全站「空状态块」的类名（自带底色与内边距），
           挂上来会给这一行套一块白板。这里另起一个名。 */
        stEl.classList.toggle('pf-none', !status);

        paintRel();
        paintGlance();
        /* active 可能指向一枚已被「功能开关」收掉的页签（开着这一页时在别处改的）：
           落到第一枚还开着的；一枚都不剩就不画面板（pane 空着，不硬塞日程）。 */
        if (!tabOn(active)) active = (TABS[0] && TABS[0].k) || '';
        if (active && painters[active]) painters[active]();
        /* 美化跟着这一位重挂（换了一位、或在面板里改完 xz:data 重画）。 */
        pfApply(cid);
      }
      function openEditor() {
        if (XZ.openContactEditor) XZ.openContactEditor(cid);
      }

      /* 左上「×」回上一页（兜底聊天页）：这一页正常从聊天页点头像进来。 */
      root.querySelector('[data-act="close"]').addEventListener('click', function () {
        XZ.back('home');
      });
      /* 右上那枚笔刷 2026-12-01 晚撤场：主页美化只从侧边栏「美化设置 → 主页」进
         （app.js 的 openAppearance，用的仍是 XZ.openProfileLook 这张面板）。 */
      /* 名字旁的字符 2026-12-01 撤场：页上不再有 #pfGl，挑字只走抽屉那枚 .c-gl。
         别把下面这段按旧注释加回来（用户口径：圈起来的地方不要显示字符）。 */
      /* 右上角那枚日历：切换日期独立在这里（用户 2026-11-18 三次口径；当日晚再补全）——
         日／周／月三档 ‹ › 翻 ＋ 回到今天／本周／本月；
         2026-12-04 用户口径：「有记录的日子」那一段整块撤掉，翻日子只靠 ‹ ›。
         选完当前面板就地重画。 */
      function openCalendarSheet(opts) {
        opts = opts || {};
        /* tmp 在 onReady 与 onClose 外面就声明——两边都要摸它（onClose 里没有 tmp 会直接炸） */
        var tmp = { day: view.day, span: view.span };
        /* 2026-12-04：标题带上「正在翻哪本账」——这枚日历六块面板上都恒在位，
           一律写「翻 日 历」等于不说；也顺 2026-11-18 那条「面板头不复读」的口径。
           ⚠ 必须定义在 XZ.sheet 调用之前这一层：写在 onReady 里，外面那份取不到。 */
        function sheetTitle() {
          var nm = '';
          for (var i = 0; i < TABS.length; i++) if (TABS[i].k === active) nm = TABS[i].label;
          return nm ? nm + ' · 翻日子' : '翻日子';
        }
        var body =
          '<div class="pf-spans" id="dsSpans">' +
          '<button class="pf-span" data-s="all" type="button">全部</button>' +
          '<button class="pf-span" data-s="day" type="button">日</button>' +
          '<button class="pf-span" data-s="week" type="button">周</button>' +
          '<button class="pf-span" data-s="month" type="button">月</button>' +
          '</div>' +
          '<div class="pf-daynav">' +
          '<button class="pf-nav" data-act="prev" aria-label="上一段">' + I.left + '</button>' +
          '<span class="pf-nav-d" id="dsDay"></span>' +
          /* 2026-12-04：回程收进日期牌里（原先单独一行，一翻走就把下面整块推下去 30px）。 */
          '<button class="tf-backtoday ds-back" id="dsBack" type="button" style="display:none"></button>' +
          '<button class="pf-nav" data-act="next" aria-label="下一段">' + I.right + '</button>' +
          '</div>' +
          /* 2026-11-20 用户口径：照言字卡补「纪念日」——一般记的是在一起多少天。
             只落名字与起始日，第几天现场按今天算；点卡片就地改，＋设一个就地添。 */
          '<div class="an-head">' +
          '<span class="dm-sec">纪 念 日</span>' +
          '<button class="an-add" id="dsAnnAdd" type="button">＋ 设 一 个</button>' +
          '</div>' +
          '<div class="an-form" id="dsAnnForm"></div>' +
          '<div class="an-list" id="dsAnn"></div>' +
          /* 2026-12-04 用户口径：「有记录的日子」那一段整块撤掉（标题＋一行天列表）——
             翻日期只留上面 ‹ › 一支，日子不再堆成清单。 */
          /* 2026-11-20 用户口径：每日留言搬进「翻日历」——选到哪一天，这里就摆那一天那条
             （题／我回的那句／TA 接的那句；今天还能点着去回一句）。 */
          '<div class="dm-sec">当 日 留 言</div>' +
          '<div class="ds-daily" id="dsDaily"></div>';
        XZ.sheet(sheetTitle(), body, function (bd) {
          function paintSpans() {
            bd.querySelectorAll('.pf-span').forEach(function (b) {
              b.classList.toggle('sel', b.dataset.s === tmp.span);
            });
          }
          function paintDay() {
            var lab = spanLabel(tmp.day, tmp.span);
            /* 日档补周几：翻到某一天，最先想知道的就是那天星期几。
               周／月档是一段区间，加周几反而误导。 */
            if (tmp.span === 'day') lab += ' · ' + WD[dayAt(tmp.day).getDay()];
            bd.querySelector('#dsDay').textContent = lab;
            var isNow = spanNow(tmp.day, tmp.span);
            var back = bd.querySelector('#dsBack');
            back.style.display = isNow ? 'none' : '';
            if (!isNow) back.textContent = '回' + spanBackWord(tmp.span);
            var nav = bd.querySelector('.pf-daynav');
            if (nav) nav.classList.toggle('is-all', tmp.span === 'all');
          }
          /* 当日留言：选到哪一天就摆那一天那块账（不新建账——只看不写）。
             今天那块的正文跟 data.daily 同步（与 XZ.dailyEntry 同一条口径）；
             今天的块还给一枚「回 一 句」，点开原来的留言面板（回话／TA 接的那句都在那儿）。 */
          function paintDaily() {
            var k = tmp.day;
            if (k === todayKey()) XZ.dailyEnsure(cid);
            var e = XZ.dailyLog(cid).filter(function (x) { return x && x.d === k; })[0] || null;
            if (k === todayKey()) {
              if (!e) e = { d: k, t: Date.now(), text: '', mine: '', ta: '' };
              var dailyNow = XZ.dailyOf(cid);
              if (dailyNow && dailyNow.d === k && dailyNow.text) e.text = dailyNow.text;
            }
            var box = bd.querySelector('#dsDaily');
            if (!e || !(e.text || e.mine || e.ta)) {
              /* 2026-12-04：今天空着时给一枚「写 一 句」——翻到空日子最想做的就是留一句，
                 从前这里只有一行灰字，等于把人挡在门外。过去的日子不给写。 */
              var isToday = k === todayKey();
              box.innerHTML = '<div class="dm-empty-row">' +
                '<p class="dm-empty">' + (isToday ? '今天还没有留言。' : '这一天没有留言。') + '</p>' +
                (isToday
                  ? '<button class="ds-dmgo" id="dsDmGo" type="button">写 一 句</button>'
                  : '') +
                '</div>';
              var go0 = box.querySelector('#dsDmGo');
              if (go0) go0.addEventListener('click', function () { XZ.openDailyMsg(cid); });
              return;
            }
            var rows = [];
            if (e.text) rows.push('<div class="dm-row ta">' + XZ.esc(e.text) + '</div>');
            if (e.mine) rows.push('<div class="dm-row me">' + XZ.esc(e.mine) + '</div>');
            if (e.ta) rows.push('<div class="dm-row ta">' + XZ.esc(e.ta) + '</div>');
            /* 2026-12-04：日档卡片顶上那行日期戳撤掉——上面日期牌已经写着「今天 · 26.12.04」，
               同一页写两遍同一件事。2026-12-26：默认「全部」档时日期牌写「全部记录」，
               不是某一天，这里把这一天（今天／昨天）补回来，免得不知道是哪天的留言。 */
            var dSt = tmp.span === 'day' ? ''
              : '<div class="dm-day-d">' + XZ.esc(dayWord(k)) + ' · ' + dayStamp(e.t) + '</div>';
            box.innerHTML = '<div class="dm-day">' + dSt +
              '<div class="dm-thread">' + rows.join('') + '</div>' +
              (k === todayKey() && e.text
                ? '<button class="ds-dmgo" id="dsDmGo" type="button">' +
                  (e.mine ? '看 看 今 日 留 言' : '回 一 句') + '</button>'
                : '') +
              '</div>';
            var go = box.querySelector('#dsDmGo');
            if (go) go.addEventListener('click', function () { XZ.openDailyMsg(cid); });
          }
          /* ---------- 纪念日（2026-11-20，照言字卡补） ----------
             用户口径：一般记的是「在一起多少天」。只存名字与起始日（core 的 XZ.anniv*），
             第几天／还有几天在这里现场算：起始日＝第 1 天、将来＝还有 N 天、当天＝今天。
             添／改都在这一层就地展开，不叠第二个 sheet——叠了会把整张日历盖掉。 */
          function anStamp(ymd) { return String(ymd || '').replace(/-/g, '.'); }
          function paintAnniv() {
            var list = XZ.annivOf(cid);
            var box = bd.querySelector('#dsAnn');
            if (!list.length) {
              /* 2026-12-04：空态从一块 88px 的大白卡（一颗心＋一句话）收成一行——
                 那块卡把下面的「当 日 留 言」整个挤出首屏，信息量却只有一句。 */
              box.innerHTML = '<button class="an-empty-line" id="dsAnnEmpty" type="button">' +
                '还没有纪念日 · 点这里设一个</button>';
              var ez = box.querySelector('#dsAnnEmpty');
              if (ez) ez.addEventListener('click', function () { openAnnForm(''); });
              return;
            }
            box.innerHTML = list.map(function (a) {
              var d = XZ.annivDays(a.date, a.yearly);
              var num = d.kind === 'today'
                ? '<b class="an-today">今天</b>'
                : '<em>' + (d.kind === 'future' ? '还有' : '第') + '</em><b>' + d.n + '</b><small>天</small>';
              return '<div class="an-card" data-id="' + XZ.esc(a.id) + '" role="button" tabindex="0">' +
                '<span class="an-main">' +
                '<span class="an-name"><span class="an-nm">' + XZ.esc(a.name) + '</span>' +
                (a.main ? '<i class="an-tag">每日</i>' : '') +
                (a.yearly ? '<i class="an-tag an-tag-yearly">每年</i>' : '') + '</span>' +
                '<span class="an-date">' + anStamp(a.date) + (a.yearly ? ' · 每年' : (d.kind === 'future' ? '' : ' 起')) + '</span>' +
                '</span>' +
                '<span class="an-tail">' +
                '<span class="an-days">' + num + '</span>' +
                '<span class="an-grip" title="按住拖动排序" aria-hidden="true">' + I.grip + '</span>' +
                '</span>' +
                '</div>';
            }).join('');
          }
          /* 卡片点击编辑（2026-11-21 用户口径）：点哪一张，编辑表单就展开在
             哪一张的位置上（原卡片暂时收起），不再跳到列表顶上——
             「点一下就能改」要看得见它去哪了。＋设一个仍用列表顶上那格。 */
          var annInline = null;
          function clearAnnForm() {
            var top = bd.querySelector('#dsAnnForm');
            if (top) top.innerHTML = '';
            if (annInline && annInline.parentNode) annInline.parentNode.removeChild(annInline);
            annInline = null;
            bd.querySelectorAll('.an-card.is-editing').forEach(function (c) {
              c.classList.remove('is-editing');
            });
          }
          function openAnnForm(id) {
            clearAnnForm();
            var cur = null;
            XZ.annivOf(cid).forEach(function (a) { if (a.id === id) cur = a; });
            var now = new Date();
            var ymd = now.getFullYear() + '-' +
              ('0' + (now.getMonth() + 1)).slice(-2) + '-' + ('0' + now.getDate()).slice(-2);
            var html =
              '<div class="an-form-in">' +
              '<div class="an-frow"><label for="anName">叫什么</label>' +
              '<input class="input" id="anName" maxlength="20" placeholder="在一起 / TA 的生日" value="' +
              XZ.esc(cur ? cur.name : '') + '"></div>' +
              '<div class="an-frow"><label for="anDate">' + (cur ? '哪一天起' : '从哪天起') + '</label>' +
              /* 2026-11-21：原生 type=date 弹的是浏览器日历，换成站内自绘字段（XZ.dateField）。
                 这里只给桩子（无 type），组件接管后收成 hidden；读值照旧走 #anDate.value。 */
              '<input class="input" id="anDate" value="' + XZ.esc(cur ? cur.date : ymd) + '"></div>' +
              /* 2026-12-04 用户口径：要能**专门**指定这一位「在一起」的那一天；
                 设了之后，每天聊天里会有一条系统消息写着在一起第几天。 */
              '<div class="an-frow an-fmain"><label for="anMain">在一起</label>' +
              '<label class="an-chk"><input type="checkbox" id="anMain"' +
              ((cur && cur.main) ? ' checked' : '') + '>' +
              '<span>当作这一位的在一起纪念日</span></label></div>' +
              /* 2026-12-26：生日／周年每年重复，只认月日；按今年/明年算「还有 N 天」或「今天」。 */
              '<div class="an-frow an-fmain"><label for="anYearly">每年</label>' +
              '<label class="an-chk"><input type="checkbox" id="anYearly"' +
              ((cur && cur.yearly) ? ' checked' : '') + '>' +
              '<span>每年重复（生日／周年，按每年倒计时）</span></label></div>' +
              '<div class="an-fbtns">' +
              '<button class="pbtn" id="anSave" type="button">存 下</button>' +
              (cur ? '<button class="an-cancel" id="anCal" type="button">加到日历</button>' : '') +
              '<button class="an-cancel" id="anCancel" type="button">取 消</button>' +
              (cur ? '<button class="an-del" id="anDel" type="button">删 掉</button>' : '') +
              '</div></div>';
            var box = null;
            if (cur) {
              var card = bd.querySelector('.an-card[data-id="' + XZ.esc(cur.id) + '"]');
              if (card && card.parentNode) {
                var wrap = document.createElement('div');
                wrap.className = 'an-form an-form-inline';
                wrap.innerHTML = html;
                card.classList.add('is-editing');
                card.parentNode.insertBefore(wrap, card.nextSibling);
                annInline = wrap;
                box = wrap;
              }
            }
            if (!box) {
              box = bd.querySelector('#dsAnnForm');
              box.innerHTML = html;
            }
            var nEl = box.querySelector('#anName');
            var dEl = box.querySelector('#anDate');
            var mEl = box.querySelector('#anMain');
            var yEl = box.querySelector('#anYearly');
            XZ.dateField(dEl);                /* 站内自绘日历，替掉浏览器默认那张 */
            box.querySelector('#anSave').addEventListener('click', function () {
              var nm = nEl.value.trim();
              if (!nm) { XZ.toast('先给它起个名字。'); nEl.focus(); return; }
              if (!/^\d{4}-\d{2}-\d{2}$/.test(dEl.value)) { XZ.toast('先选一个日子。'); return; }
              var yr = !!(yEl && yEl.checked);
              var one = cur ? XZ.annivUpdate(cid, cur.id, nm, dEl.value, yr)
                            : XZ.annivAdd(cid, nm, dEl.value, yr);
              /* 锚点：勾了＝这条；编辑已有锚点且取消勾＝这一天不再发系统消息。
                 新增一条没勾「在一起」时不动原来的锚点（2026-12-26 补：原来会把锚点清空）。 */
              if (mEl && mEl.checked && one) XZ.annivSetMain(cid, one.id);
              else if (cur && (!mEl || !mEl.checked)) {
                var mn = XZ.annivMain(cid);
                if (mn && mn.id === cur.id) XZ.annivSetMain(cid, '');
              }
              clearAnnForm();
              paintAnniv();
              paintGlance();
              XZ.toast(cur ? '改好了。' : '记下了。');
            });
            var calBtn = box.querySelector('#anCal');
            if (calBtn) calBtn.addEventListener('click', function () {
              if (!XZ.native || !XZ.native.calendarAdd) { XZ.toast('这台设备不支持写入系统日历'); return; }
              var nm = nEl.value.trim() || cur.name || '纪念日';
              if (!/^\d{4}-\d{2}-\d{2}$/.test(dEl.value)) { XZ.toast('先选一个日子。'); return; }
              XZ.native.calendarAdd(nm, dEl.value, '来自序字卡 · ' + (XZ.contactName ? XZ.contactName(cid) : ''));
              XZ.toast('已打开系统日历');
            });
            box.querySelector('#anCancel').addEventListener('click', function () {
              clearAnnForm();
            });
            var del = box.querySelector('#anDel');
            if (del) del.addEventListener('click', function () {
              XZ.confirm({
                title: '删掉这个纪念日？', body: '删了就找不回来了。',
                okText: '删掉', cancelText: '再想想', danger: true
              }).then(function (yes) {
                if (!yes) return;
                XZ.annivDel(cid, cur.id);
                clearAnnForm();
                paintAnniv();
                paintGlance();
                XZ.toast('删掉了。');
              });
            });
            if (!cur) { try { nEl.focus({ preventScroll: true }); } catch (e) {} }
            if (box.scrollIntoView) { try { box.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
          }
          bd.querySelector('#dsAnnAdd').addEventListener('click', function () { openAnnForm(''); });
          /* ---------- 拖拽排序（2026-11-21） ----------
             只有卡片右侧那枚把手起拖，卡片本体照旧点开改——
             手指按在把手上时 touch-action:none，不跟面板滚动抢手势。
             拖动时直接在 DOM 里挪位置（所见即所得），松手才把顺序落账（XZ.annivReorder）。 */
          var drag = null, lastDragEnd = 0;
          function dragMove(ev) {
            if (!drag || ev.pointerId !== drag.pid) return;
            ev.preventDefault();
            var cards = [].slice.call(drag.box.querySelectorAll('.an-card')).filter(function (c) {
              return c !== drag.el;
            });
            var next = null;
            for (var i = 0; i < cards.length; i++) {
              var r = cards[i].getBoundingClientRect();
              if (ev.clientY < r.top + r.height / 2) { next = cards[i]; break; }
            }
            if (next) drag.box.insertBefore(drag.el, next);
            else drag.box.appendChild(drag.el);
            drag.moved = true;
          }
          function dragEnd(ev) {
            if (!drag) return;
            if (ev && ev.pointerId != null && ev.pointerId !== drag.pid) return;
            document.removeEventListener('pointermove', dragMove);
            document.removeEventListener('pointerup', dragEnd);
            document.removeEventListener('pointercancel', dragEnd);
            var el = drag.el, box = drag.box, moved = drag.moved;
            el.classList.remove('dragging');
            drag = null;
            if (!moved) return;
            lastDragEnd = Date.now();
            var ids = [].slice.call(box.querySelectorAll('.an-card')).map(function (c) {
              return c.dataset.id;
            });
            if (XZ.annivReorder(cid, ids)) { paintAnniv(); paintGlance(); }
          }
          bd.querySelector('#dsAnn').addEventListener('pointerdown', function (ev) {
            var g = ev.target.closest ? ev.target.closest('.an-grip') : null;
            if (!g) return;
            var card = g.closest('.an-card');
            if (!card) return;
            if (ev.pointerType === 'mouse' && ev.button !== 0) return;
            drag = { el: card, box: bd.querySelector('#dsAnn'), pid: ev.pointerId, moved: false };
            card.classList.add('dragging');
            ev.preventDefault();
            document.addEventListener('pointermove', dragMove);
            document.addEventListener('pointerup', dragEnd);
            document.addEventListener('pointercancel', dragEnd);
          });
          bd.querySelector('#dsAnn').addEventListener('click', function (ev) {
            if (ev.target.closest && ev.target.closest('.an-grip')) return;
            if (Date.now() - lastDragEnd < 300) return;
            var b = ev.target.closest ? ev.target.closest('.an-card') : null;
            if (b) openAnnForm(b.dataset.id);
          });
          bd.querySelector('#dsAnn').addEventListener('keydown', function (ev) {
            if (ev.key !== 'Enter' && ev.key !== ' ') return;
            var b = ev.target.closest ? ev.target.closest('.an-card') : null;
            if (!b) return;
            ev.preventDefault();
            openAnnForm(b.dataset.id);
          });
          bd.querySelector('#dsSpans').addEventListener('click', function (ev) {
            var b = ev.target.closest ? ev.target.closest('.pf-span') : null;
            if (!b) return;
            tmp.span = b.dataset.s;
            paintSpans(); paintDay(); paintDaily();
          });
          bd.querySelector('.pf-daynav').addEventListener('click', function (ev) {
            var b = ev.target.closest ? ev.target.closest('.pf-nav') : null;
            if (!b) return;
            if (tmp.span === 'all') return;
            var nk = spanStep(tmp.day, tmp.span, b.dataset.act === 'prev' ? -1 : 1);
            /* 明天／下周／下月还没来，不给翻 */
            if (spanRange(nk, tmp.span)[0] > dayAt(todayKey()).getTime()) return;
            tmp.day = nk;
            paintDay(); paintDaily();
          });
          bd.querySelector('#dsBack').addEventListener('click', function () {
            tmp.day = todayKey();
            paintDay(); paintDaily();
          });
          paintSpans(); paintDay(); paintAnniv(); paintDaily();
          if (opts.annForm) openAnnForm('');
        },         {
          /* 关面板（或点外面）就算选定：翻到哪段就停在哪儿 */
          onClose: function () {
            view.day = tmp.day;
            view.span = tmp.span;
            (painters[active])();
            paintGlance();
          }
        });
      }
      root.querySelector('[data-act="date"]').addEventListener('click', function () {
        openCalendarSheet({});
      });
      /* 速览胶囊（2026-12-26）：今日留言直接开留言面板，纪念日开日历面板（空着时展开表单）。 */
      root.querySelector('#pfDailyPill').addEventListener('click', function () {
        if (this.hidden) return;
        XZ.openDailyMsg(cid);
      });
      root.querySelector('#pfAnnivPill').addEventListener('click', function () {
        openCalendarSheet({ annForm: !XZ.annivOf(cid).length });
      });
      /* 改资料只有一条路：头像角上那支笔（点大头像或点笔都进联系人面板）。 */
      root.querySelector('#pfBig').addEventListener('click', openEditor);

      /* 五枚入口：就地换面板。 */
      root.querySelector('#pfTabs').addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('.pf-tab') : null;
        if (!b) return;
        showPane(b.dataset.k);
      });

      /* 顶栏那排玩一玩的钮（抽字符 → 精神体 → 抽周边）2026-11-20 夜全数搬走；
         头像下面那条「抽字符」2026-12-01 也撤了（入口并到抽屉联系人行名字旁的挂饰）。
         这一页不再有「跳独立整页」的入口，别在这里加回来——同一个功能两处入口＝多设计一个。 */

      function onData() { paint(); }
      document.addEventListener('xz:data', onData);
      paint();

      return function () {
        document.removeEventListener('xz:data', onData);
      };
    }
  };
})()
