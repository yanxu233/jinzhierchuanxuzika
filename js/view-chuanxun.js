/* 传讯 · 聊天页（也是主页）
   ------------------------------------------------------------
   照参考图那一套重排：
     ① 顶端是「头像压头图」的头部：大圆头像 + 名字气泡，
        用户自己上传的图当模糊底（没上传就用柔色渐变）。
     ② 顶栏两枚浮钮：左＝切功能页（抽屉），右＝通话。
     ③ 气泡两色：TA 白、我淡蓝；时间戳居中一行。
     ④ 底栏两行（照 2026-11-18 参考图）：
        第一行「+ · 写一句 · 语音」——左端 + 打开手机相册发图，
        右端语音，输入有字时语音当场换成发送；
        第二行六枚功能钮（抽字卡 / 礼物 / 外卖 / 发红包 / 表情包 / 问答）。
         红包（2026-11-18）占了原来拍一拍那枚的位置；**2026-11-21 重排成序字卡自己的
         「一张待写的礼帖」**（用户：「和 mochi 太像了」）——见下面 rp 那段注释；
         礼物（2026-11-18 参考心意集市；2026-11-22 从「礼物屋」改名）排在抽字卡后面，
         外卖（2026-11-22）紧挨礼物：一个是挑一件送，一个是点一顿等它到；
         拍一拍入口＝聊天页里点 TA 消息旁那枚头像（2026-11-18 用户又删掉
         字卡抽屉里那枚「拍 TA 一下」，入口只剩头像这一条）。

   信箱是另一页（#/letter），从左边抽屉里进。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  var I = {
    /* 顶栏：切功能页（三道横线）与通话（话筒）。24×24、1.6 细线、圆头圆角。 */
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M8.2 4.6 5.6 5.8c-1 .5-1.4 1.7-1 2.8 2 5.6 6.2 9.8 11.8 11.8 1.1.4 2.3 0 2.8-1l1.2-2.6-4-1.9-1.6 1.7a13 13 0 0 1-4.4-4.4l1.7-1.6-1.9-4Z"/></svg>',
    /* 底栏第一行右端：语音（输入有字时被发送换下）；第二行：表情包、拍一拍、提问 */
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>',
    pic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.4" y="5" width="17.2" height="14" rx="2.4"/><circle cx="8.6" cy="10" r="1.5"/><path d="m4.6 17 4.6-4.4 3.4 3 3-2.6 4 3.6"/></svg>',
    /* 第一行左端的「+」（2026-11-18 照参考图）：两笔细线，跟话筒一个分量 */
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 5.5v13M5.5 12h13"/></svg>',
    face: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.4"/><path d="M8.8 10h.01M15.2 10h.01M8.4 14.6c.9 1.2 2.1 1.8 3.6 1.8s2.7-.6 3.6-1.8"/></svg>',
    /* 红包（2026-11-18，照 mochi 的 rpIco）：一只信封——封口那道弧 ＋ 封蜡圆点。
       形制来自 mochi（rect + 弧 + circle），线宽收成本站底栏的 1.5。
       （当年写拍一拍那枚时备注过「ICON_ENV 信封不能拿」——那是说别拿信封当
         「拍一拍」的记号；如今这枚格子本身换成了红包，信封反而是正解。） */
    /* 红包（2026-11-19 换成 mochi 项目的红包矢量，几何原样、线宽 1.5 适配底栏同排）：
       竖长圆角封 + 弧形封口，印章圆嵌在封口弧上方的口袋里（不再悬在弧线下沿）。 */
    rp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9c3 2 6 3 9 3s6-1 9-3"/><circle cx="12" cy="9" r="1.4"/></svg>',
    /* 礼物屋（2026-11-18 照 mochi 的心意集市）：一只礼盒——盖、盒身、竖缎带，
       盖上两个半结。1.5 细线，跟底栏这一排同一个分量。
       ⚠ 2026-11-22 起界面只叫「礼物」（「礼物屋」那三个字太长，底栏这排只有图标与提示语）。 */
    gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5.4 11.6v7.8a1.6 1.6 0 0 0 1.6 1.6h10a1.6 1.6 0 0 0 1.6-1.6v-7.8"/><rect x="3.8" y="7.2" width="16.4" height="4.4" rx="1.2"/><path d="M12 21V7.2"/><path d="M12 7.2H8.7a2.3 2.3 0 1 1 0-4.6C11.2 2.6 12 7.2 12 7.2Z"/><path d="M12 7.2h3.3a2.3 2.3 0 1 0 0-4.6C12.8 2.6 12 7.2 12 7.2Z"/></svg>',
    /* 外卖（2026-11-22，底栏第六枚）：一只带提手的打包盒——盒身下收、盒盖一道横缝、
       提手一枚小弧。跟礼物那只有缎带的方礼盒分得开（一个收口带提手、一个直身带结）；
       骑手车 22px 下太碎、碗筷读作「吃饭」读不出「送到手上」，三版 4x 渲过
       （_scratch/wm_icons.html → _shots/wm_icons.png），这张是判据。 */
    takeout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.4 8.6h15.2l-1.5 10.8a1.7 1.7 0 0 1-1.7 1.4H7.6a1.7 1.7 0 0 1-1.7-1.4Z"/><path d="M5.2 11.2h13.6"/><path d="M9.6 8.6V6.4a2.4 2.4 0 0 1 4.8 0v2.2"/></svg>',
    /* 拍一拍：一只手（举起的手，掌心朝前）。⚠ 2026-11-18 起这枚图标已从底栏撤下
       （红包占了那一格），拍一拍面板改从「字卡」抽屉里进——图标留着，
       用户哪天想把拍一拍请回底栏，直接换回来就行。
       ⚠ 别换成 mochi 那一枚（src/template.html 的「拍一拍」分类页签：
         圆 ＋ 一道竖弧 ＋ 中心一点）——那是他们给分类页签画的记号，
         一眼看不出是在「拍」。手才说得清。
         （mochi 的 ICON_ENV 信封更不能拿：那是拍一拍**消息正文**前面挂的装饰。）
       ⚠ 2026-11-18：试过「实心掌 ＋ 三根粗指」（想给 21px 撑出分量），
         用户一眼否掉——「越设计越丑」。实心块在一排 1.5 细线里是块黑砖：
         体积撑起来了、气质全丢了。**手这个题材不能靠加粗/填实解决。**
       ⚠ 真因是「指太胖」不是「指太多」：上一版指宽 2.8、中心距 2.8，
         缝只剩 0.9 网格 ＝ 21px 下 0.79px，必然糊成一团；再叠一个歪的拇指回勾
         （掌心被挤成斜的 D 形），就成了用户说的「丑」。
         现在这一版：指宽收到 2.2、中心距 3.2（缝 1.0），掌换成一条宽 U 兜住指根，
         **不画拇指、不画掌心线**（少两段就会干净两档）。全部 1.5 细线，跟着底栏走。
         量过：显示尺寸 21px（.cx-nav button svg 定的，不是 .cb 的 19px），
         指宽 1.93px、缝 0.88px——四指分得开。 */
    poke: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M7.2 12V7a1.1 1.1 0 0 1 2.2 0v5"/><path d="M10.4 12V4.2a1.1 1.1 0 0 1 2.2 0v7.8"/><path d="M13.6 12V5.6a1.1 1.1 0 0 1 2.2 0v6.4"/><path d="M16.8 12V8.2a1.1 1.1 0 0 1 2.2 0v3.8"/><path d="M7.2 12v3.2a5.6 5.6 0 0 0 5.6 5.6a5.6 5.6 0 0 0 5.6-5.6V12"/></svg>',
    ask: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.4"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.5 2.3c-.8.4-1.1 1-1.1 1.8v.4"/><circle cx="12" cy="16.6" r=".9" fill="currentColor" stroke="none"/></svg>',
    /* 发送：一枚纸飞机 */
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.4 11.2 20.6 4 13.4 20.6 11.8 14.4 3.4 11.2Z"/><path d="m11.8 14.4 8.8-10.4"/></svg>',
    /* 字卡抽屉：一叠卡（后面一张探出来半个角）。
       跟言字卡那枚「字卡抽屉」记号同源（两张卡叠着），
       但线宽跟本站底栏一致（1.5、圆头圆角）。 */
    card: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="8.2" y="3.4" width="11.6" height="14.6" rx="2.2"/><path d="M15.8 20.6H6.4A2.4 2.4 0 0 1 4 18.2V8.6"/><path d="M11.4 8.4h5.2M11.4 12h3.4"/></svg>',
    /* 语音气泡里的播放三角 */
    play: '<svg viewBox="0 0 24 24"><path d="M8 5.2v13.6L19 12 8 5.2Z"/></svg>',
    /* ---------- 长按消息菜单的四枚（2026-11-18）：复制 / 引用 / 撤回 / 删除。
       都是 24 格 1.5 细线、圆头圆角，颜色跟所在容器的字色走（红线：矢量图标不用 --accent）。 */
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="8.8" y="8.8" width="11.8" height="11.8" rx="2.2"/><path d="M15.2 5.4V5A1.6 1.6 0 0 0 13.6 3.4H5A1.6 1.6 0 0 0 3.4 5v8.6A1.6 1.6 0 0 0 5 15.2h.4"/></svg>',
    quote: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12.4a7.5 7.5 0 0 1-7.5 7.5H4.8l2.1-2.7A7.5 7.5 0 1 1 20 12.4Z"/><path d="M9.2 10.1h.01M13.6 10.1h.01"/></svg>',
    revoke: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8.4 5 4.4 9l4 4"/><path d="M4.4 9h10.2a5.5 5.5 0 1 1-4.7 8.3"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.4 6.4h15.2"/><path d="M9.4 6.4V4.8a1.6 1.6 0 0 1 1.6-1.6h2a1.6 1.6 0 0 1 1.6 1.6v1.6"/><path d="m6.6 6.4.8 12a1.7 1.7 0 0 0 1.7 1.6h5.8a1.7 1.7 0 0 0 1.7-1.6l.8-12"/><path d="M10.2 10.4v6.4M13.8 10.4v6.4"/></svg>',
    /* 通话用的四枚：摄像机、关掉的摄像机、关掉的话筒、扬声器 */
    video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.8" y="6.6" width="12.2" height="10.8" rx="2.6"/><path d="m15 10.8 5.2-2.9v8.2L15 13.2"/></svg>',
    videoOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.8" y="6.6" width="12.2" height="10.8" rx="2.6"/><path d="m15 10.8 5.2-2.9v8.2L15 13.2"/><path d="m3.4 3.4 17.2 17.2"/></svg>',
    micOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/><path d="m3.6 3.6 16.8 16.8"/></svg>',
    spk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.4h2.8L11.2 6v12L6.8 14.6H4z"/><path d="M14.6 9.2a3.9 3.9 0 0 1 0 5.6"/><path d="M17.4 6.6a7.6 7.6 0 0 1 0 10.8"/></svg>',
    /* 通话动作排那枚「声音」（TA 自动播报）开关：气泡＋三道声波，与免提喇叭分得开；
       关掉那档加一道斜杠，跟 micOff 一个语言。 */
    vol: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M7 9.8v4.4M10.6 7v10M14.2 9v6M17.8 8.2v7.6"/></svg>',
    volOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M7 9.8v4.4M10.6 7v10M14.2 9v6M17.8 8.2v7.6"/><path d="m4.4 4.4 15.2 15.2"/></svg>',
    /* 收起：一枚干净的向下箭头（收到底栏那边去）。
       之前那版是「窗＋箭头＋底座」三件叠在 17px 里，糊成一坨。 */
    min: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5.4v12.2"/><path d="m6.8 11.8 5.2 5.2 5.2-5.2"/></svg>',
    /* 挂断：话筒平躺（填充）。小尺寸下比「电话旋转 135°」认得出来。 */
    hang: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 9.1c-1.7 0-3.3.3-4.8.8v2.3c0 .4-.2.8-.6 1-.8.4-1.6 1-2.3 1.7-.3.3-.8.3-1.1 0L1.2 12.9c-.3-.3-.3-.8 0-1.1C4.2 8.7 7.9 7.1 12 7.1s7.8 1.6 10.8 4.7c.3.3.3.8 0 1.1l-1.9 2c-.3.3-.8.3-1.1 0-.7-.7-1.5-1.3-2.4-1.7-.4-.2-.6-.6-.6-1v-2.3c-1.5-.5-3.1-.8-4.8-.8Z"/></svg>'
  };

  var typing = false;
  var pending = false;
  /* 「继续说」在途记一笔的闸 + 触屏防重入（言字卡 #152 同款 1.2s） */
  var nudgeQueued = false;
  var _csFiredAt = 0;

  /* ---------- 回不回的连击账（2026-11-19，言字卡 _rnStreak 同口径） ----------
     「已读不回」与「话没说出口」命中一轮记一笔；30 分钟窗口内连击，
     窗口外重新数。只存内存不进存档（言字卡同口径）：刷新归零不算丢账。 */
  var noReplyStreak = {};
  var RN_STREAK_MS = 30 * 60 * 1000;
  /* 已读不回第 2 连击起的小注（照言字卡「已读不回的说法」原文四句）。
     落的是 system 行，渲染走 sysLine → XZ.ta，「TA」会按称呼换词。 */
  var RN_TIPS = ['消息被阻挡 · 需要静心等待', 'TA 还没想好说什么', 'TA 在翻找字卡中', 'TA 还在忙碌中'];
  function streakN(cid) {
    var r = noReplyStreak[cid];
    if (!r) return 0;
    if (Date.now() - r.at > RN_STREAK_MS) return 0;
    return r.n;
  }
  function streakHit(cid) {
    var r = noReplyStreak[cid] || { n: 0, at: 0 };
    noReplyStreak[cid] = { n: r.n + 1, at: Date.now() };
  }
  function streakClear(cid) { delete noReplyStreak[cid]; }

  /* 群聊补句的概率（2026-11-21）：主答说完后，另抽一位成员补一句的机会（%）。
     0＝永远只有主答一个人说。要调群的热闹程度就改这一格——别处不掷第二枚。 */
  var GROUP_EXTRA_PCT = 25;

  /* 一条可引消息的「载荷」：文字给原文，图给占位文＋图片钥匙（图能画出缩略图），
     语音/红包/礼物/占卜/一起听只给占位；撤回/其他卡由调用方跳过。
     ⚠ 图钥匙口径：m.media 是**裸 key**（XZ.media.url 直接 idbGet 它），
       m.inline 是 file:// 兜底的 dataURL——两样都原样搬进 m.quote，
       渲染时与本体气泡走同一条 hydrateMedia 管线（2026-11-19）。 */
  function quotePayloadOf(m) {
    var k = m && m.kind;
    if (k === 'image') return { text: '[图片]', img: m.media || '', inline: m.inline || '' };
    var t = '';
    if (!k || k === 'daily') {
      /* 撤过字卡的那条（2026-11-19）：引用只给剩下的卡——撤回的原文
         不借引用再露一次；全撤光了给一枚占位，免得引用块只剩「名字：」。 */
      t = (Array.isArray(m.cardRetracted) && m.cardRetracted.length && XZ.liveTextOf)
        ? (XZ.liveTextOf(m) || '[字卡已撤回]') : (m.text || '');
    }
    else if (k === 'voice') t = '[语音]';
    else if (k === 'poke') t = XZ.pokeSay(m.from, m.text, undefined,
      (m.pokeWho && XZ.isGroup()) ? XZ.memberName(XZ.contactId(), m.pokeWho) : '');
    else if (k === 'rp') t = '[红包]';
    else if (k === 'gift') t = '[礼物] ' + ((m.gift && m.gift.name) || '礼物');
    else if (k === 'takeout') t = '[外卖] ' + ((m.takeout && m.takeout.shop) || '外卖') +
      ((m.takeout && m.takeout.items && m.takeout.items.length)
        ? ' · ' + m.takeout.items.map(function (x) { return x.name || ''; }).filter(Boolean).join('、')
        : '');
    /* 占卜：老档单张存对象，新档一手是数组（2026-11-20 起可抽 1~3 张）。 */
    else if (k === 'divine') t = '[占卜] ' + (Array.isArray(m.divine)
      ? m.divine.filter(Boolean).map(function (c) { return c.name || ''; }).filter(Boolean).join('、')
      : ((m.divine && m.divine.name) || ''));
    else if (k === 'plinv') t = '[一起听] ' + ((m.plinv && m.plinv.name) || '');
    else t = m.text || '';
    return { text: t };
  }

  /* TA 自动引用认的 kind（旧口径白名单）：文字/日常/图/语音/拍一拍/红包/礼物/占卜/一起听。
      题卡、字符、表情包等卡类不进「最近一条可引的话」——它们不是一句话。
     （长按菜单引用是用户主动，口径不同：所有消息都能引，见 setQuote。） */
  var TA_QUOTABLE = { '': 1, daily: 1, image: 1, voice: 1, poke: 1, rp: 1, gift: 1, divine: 1, plinv: 1 };

  /* 我最近一条可引的话（TA 引用你时取载荷用；与长按菜单 quoteTextOf 同一口径）：
     文字给原文，图/语音/红包/礼物/占卜/一起听给占位（图另带钥匙）；
     撤回的那条没有正文，跳过往前找。返回 {text,img?,inline?}。 */
  function taQuoteOf(cid) {
    var msgs = XZ.chat(cid).msgs;
    for (var k = msgs.length - 1; k >= 0; k--) {
      var m = msgs[k];
      if (!m || m.from !== 'me') continue;
      if (!TA_QUOTABLE[m.kind || '']) continue;   /* revoke 不在白名单，自动跳过 */
      var p = quotePayloadOf(m);
      if (p.text) return p;
    }
    return null;
  }

  /* TA 自动撤回与补发（2026-11-19，言字卡 rcProb/rcRefix 同口径）：
     一批回话落地后掷 rcProb，中了过 1.5~3.5 秒撤这条——**先撤字卡**：
     文字气泡能拆成两张以上的卡就只撤其中 1~3 张（XZ.revokeCards），气泡留在
     原地、剩下的卡照拼，撤掉的那几张折进「撤回了 N 张字卡」里点开可看
     （言字卡 cardRetracted 同款，2026-11-19 用户口径「要能撤某几个字卡里的
     内容，而不是只能撤回一整条消息」）；整条撤回（XZ.revokeMsg，渲染照旧落
     一行「TA 撤回了一条消息」）只给单卡气泡与图/语音这些拆不了卡的。
     再掷 rcRefix，中的话 0.6~1.8 秒后补发一句（取词照旧 planReply、媒体掷签照常）。
     红包、礼物、占卜、邀请卡不撤；我插过话＝这批早被打断，也不撤。
     补发不为答复另画卡，就是一条普通气泡。 */
  function taMaybeRecall(cid, s) {
    if (!XZ.permOn('recall')) return;
    var rp = s.rcProb == null ? 25 : s.rcProb;
    if (!(rp > 0) || Math.random() * 100 >= rp) return;
    var msgs = XZ.chat(cid).msgs;
    var target = null;
    for (var k = msgs.length - 1; k >= 0; k--) {
      var m = msgs[k];
      if (m && m.from === 'me') break;
      if (m && m.from === 'ta' && (!m.kind || m.kind === 'image' || m.kind === 'voice')) { target = m; break; }
    }
    if (!target) return;
    var refix = s.rcRefix == null ? 35 : s.rcRefix;
    var willResend = refix > 0 && Math.random() * 100 < refix;
    function resend() {
      setTimeout(function () {
        var plan = XZ.planReply(1);
        if (!plan.length) return;
        var med = (XZ.bubbleMedia && XZ.bubbleMedia(cid, plan[0])) || null;
        var m2 = XZ.push('ta', med ? med.text : plan[0], med ? med.extra : null, cid);
        if (med && XZ.stkFavCollect) XZ.stkFavCollect(cid, med);
        XZ.touch();
        var o = {
          title: XZ.contactName(cid),
          body: med ? (med.label || m2.text) : m2.text,
          src: 'chat',
          uid: 'chat:' + cid,
          cid: cid,
          med: med,
          action: function () { XZ.notify.openChat(cid); }
        };
        if (XZ.view === 'chuanxun') XZ.notifyFor('chuanxun', o);
        else XZ.notify.send(o);
      }, 600 + Math.random() * 1200);
    }
    setTimeout(function () {
      /* 这几秒里人可能把那条删了/自己撤过了，改写前再看一眼 */
      if (msgs.indexOf(target) < 0 || target.kind === 'revoke') return;
      /* 撤字卡优先（见上）：只有纯文字气泡能拆卡，图/语音/卡类一律整条撤。 */
      var nCards = (!target.kind && XZ.revokeCards) ? XZ.revokeCards(target) : 0;
      if (nCards > 0) {
        XZ.touch();
        if (willResend) resend();
        return;
      }
      XZ.revokeMsg(target);
      XZ.touch();
      if (!willResend) return;
      resend();
    }, 1500 + Math.random() * 2000);
  }

  /* ---------------- 回复链（离开这页也照样走） ---------------- */
  /* force：true＝快档（800~1800ms）；{ quick:true }＝「继续说」快速档（300~1000ms，
     条数封顶一条——言字卡 continueChat csNormal 关的同口径，2026-11-18）；
     false／不给＝按正常回复时间（replyMin~replyMax 等待、条数照 bubbles 掷）；
     { rearm:true, cid, wait, dice }＝boot 补钟档（2026-11-19）：刷新/重开时在途
     那一轮的 setTimeout 已经死了，按存档里的 cxReplyAt 补掷——过点当场掷、
     没到点等差值；dice 带的是这一轮本来的骰子资格（保底轮补钟也不掷），
     不带 dice 字段的补钟按正常档掷（已读不回／话没说出口照常）。 */
  function reply(force) {
    if (pending) return;
    var obj = force && typeof force === 'object' ? force : null;
    var quick = !!(obj && obj.quick);
    var rearm = !!(obj && obj.rearm);
    var normal = !force || rearm;   /* 正常档＝要掷「回不回」那两枚的档 */
    pending = true;
    typing = true;
    /* 记下「问的是哪一位」：等复的这几秒里人可能已经切走了，
       回话必须落回原来那本聊天，不能串到别人头上。 */
    var cid = (rearm && obj.cid) || XZ.contactId();
    var s = XZ.data.settings;
    var delay;
    if (rearm) delay = Math.max(600, obj.wait || 0);
    else if (!force) delay = (s.replyMin + Math.random() * Math.max(0.5, s.replyMax - s.replyMin)) * 1000;
    else if (quick) delay = 300 + Math.random() * 700;
    else delay = 800 + Math.random() * 1000;
    /* 视频通话在身（言字卡 vcFastReply 同口径，2026-11-21）：对讲节奏——
       等待压到 0.6~2 秒。条数/读不回/已读不回那些概率一概不动，只压等待；
       语音通话不掺（言字卡只有视频那一档有这层）。 */
    if (sess && sess.video && sess.st === 'connected') delay = Math.min(delay, 600 + Math.random() * 1400);
    /* 保底（言字卡同口径）：上一轮「已读不回/话没说出口」没回你，这一轮必回——
       等待压到 45 秒内，下面那两枚骰子也不掷。连着的不回最多一次。
       两枚都亲手填成 100（「我就要他不回」）＝保底当场让开（言字卡 _silentForced 同口径）。 */
    var rnBase = s.rnOn !== false ? Math.max(0, Math.min(100, s.rnProb == null ? 20 : s.rnProb)) : 0;
    var stBase = s.strayOn !== false ? Math.max(0, Math.min(100, s.strayProb == null ? 5 : s.strayProb)) : 0;
    var forced = normal && streakN(cid) > 0 && !(rnBase >= 100 || stBase >= 100);
    if (forced) delay = Math.min(delay, 45000);
    /* 到点落盘（2026-11-19，问答 dueAt 同一条课）：回话钟是纯 setTimeout，
       刷新/切后台被杀/重开＝在途那一轮凭空消失——你发的话既没有回话
       也没有「对方已读不回」，整个断在半路。把到点时刻写进存档，
       app.js boot 在 load 后调 XZ.cxReplay() 补钟。快档/快速档在两秒内落地、
       人正盯着看，不作这份盘。 */
    var dice = rearm ? obj.dice === true : (normal && !forced);
    if (normal) XZ.data.cxReplyAt = { cid: cid, at: Date.now() + Math.max(600, delay), dice: dice };
    XZ.touch();

    /* 「继续说」撞上在途＝记一笔（言字卡 #532 同口径）：点了没反应是本仓零容忍的一族，
       等这一封落地后自动补一轮，别让人白点。 */
    var settle = function () {
      if (!nudgeQueued) return;
      nudgeQueued = false;
      setTimeout(function () { reply({ quick: true }); }, 400 + Math.random() * 400);
    };

    setTimeout(function () {
      pending = false;
      typing = false;
      /* 这一轮已开掷，落档的那只钟当场摘（下一轮排期时会再写） */
      XZ.data.cxReplyAt = null;
      /* ---- 回不回的闸（2026-11-19，言字卡 rn／stray 同口径） ----
         只在正常档掷（「让对方继续说」那两档必答——点了没反应是零容忍一族）。
         顺序：先「话没说出口」再「已读不回」，中哪枚这一轮都不写字，
         只落一行系统话（渲染同 sysLine，称呼会跟着换）。
         保底＝上一轮没回（forced），这一轮两枚都不掷、必回。
         补钟档的骰子资格跟排期时落档的那一份走（dice）。 */
      if (dice) {
        var silent = null;
        if (stBase > 0 && Math.random() * 100 < stBase) {
          silent = { text: '有句话没说出口' };
        } else if (rnBase > 0 && Math.random() * 100 < rnBase) {
          silent = { text: '对方已读不回', rn: true };
        }
        if (silent) {
          streakHit(cid);
          var line = silent.text;
          /* 连续第 2 次起按 rnTipProb 换一句小注（言字卡 RN_TIP 同口径） */
          if (silent.rn && streakN(cid) >= 2 && s.rnTipOn !== false) {
            var tp = s.rnTipProb == null ? 35 : s.rnTipProb;
            if (tp > 0 && Math.random() * 100 < tp) {
              line = RN_TIPS[Math.floor(Math.random() * RN_TIPS.length)];
            }
          }
          XZ.push('system', line, null, cid);
          XZ.touch();
          if (XZ.rpAutoTry) XZ.rpAutoTry(cid);
          if (XZ.plAfterReply) XZ.plAfterReply(cid);
          settle();
          return;
        }
      }
      streakClear(cid);
      /* 群聊这一轮（2026-11-21）：先定主答——整轮的气泡都署他、主字卡池按
         他那一本收窄（planReply/pick/pool 的 cid 链）。拍一拍那一路显式指定
         被拍的成员（obj.sender）；指定的那位若已不在群里，退回均匀抽。
         没掷出人（成员全被删了）就退化成无署名一轮，不拦回话。 */
      var isG = XZ.isGroup(cid);
      var primary = '';
      if (isG) {
        primary = (obj && obj.sender &&
          XZ.liveMembers(cid).some(function (mm) { return mm.id === obj.sender; }))
          ? obj.sender : (XZ.pickSpeaker(cid) || '');
      }
      /* 回话前先掷一次「这一轮是什么形态」：中了就改成拍你一下，
         这一轮**不再写字**（言字卡 behavior.touchProb 同口径——
         拍一拍是换掉这一轮，不是多加一条）。
         群里不掷这枚（2026-11-21）：「TA 拍了拍我」在群里说不出主语，
         拍一拍成员走消息头像点开那套（pokeSender 那条线，见列表点击分发）。 */
      var pp = s.pokeProb == null ? 10 : s.pokeProb;
      if (!isG && XZ.permOn('poke') && pp > 0 && Math.random() * 100 < pp) {
        var act = XZ.pokePick ? XZ.pokePick() : '';
        XZ.push('ta', act, { kind: 'poke' }, cid);
        XZ.touch();
        var pn = {
          title: XZ.contactName(cid),
          body: XZ.pokeSay('ta', act),
          src: 'chat',
          uid: 'chat:' + cid,
          cid: cid,
          action: function () { XZ.notify.openChat(cid); }
        };
        /* 会话级判据（notify.js watching）：正看着这一位就不弹；看着别人就弹并点一下切过来 */
        if (XZ.view === 'chuanxun') XZ.notifyFor('chuanxun', pn);
        else XZ.notify.send(pn);
        /* rpAutoTry 声明在 mount 闭包里，reply 够不着——走 XZ 上的量具钩子（mount 后一定已挂） */
        if (XZ.rpAutoTry) XZ.rpAutoTry(cid);
        if (XZ.plAfterReply) XZ.plAfterReply(cid);   // 一起听：TA 回完一批话掷一次「邀你听」（player.js）
        settle();
        return;
      }
      var plan = XZ.planReply(quick ? 1 : 0, isG ? primary : undefined);
      if (!plan.length) {
        /* 空字池的兜底（2026-11-20 出厂即空库配套）：正文没货不等于这一轮哑掉——
           表情包/图片/语音/emoji 有货就直接单发一张（XZ.mediaReply，不掷概率）；
           全空才落「字卡库空着」的系统行。落账/收纳/通知照单条气泡那套走。
           群里这一张也署主答（2026-11-21）。 */
        var medOnly = (XZ.mediaReply && XZ.mediaReply(cid)) || null;
        if (medOnly) {
          XZ.push('ta', medOnly.text,
            Object.assign({}, medOnly.extra || null, (isG && primary) ? { sender: primary } : null), cid);
          if (XZ.stkFavCollect) XZ.stkFavCollect(cid, medOnly);
          XZ.touch();
          var om = {
            title: XZ.contactName(cid),
            body: (isG && primary ? XZ.memberName(cid, primary) + '：' : '') + (medOnly.label || medOnly.text),
            src: 'chat',
            uid: 'chat:' + cid,
            cid: cid,
            med: medOnly,
            action: function () { XZ.notify.openChat(cid); }
          };
          if (XZ.view === 'chuanxun') XZ.notifyFor('chuanxun', om);
          else XZ.notify.send(om);
          if (XZ.rpAutoTry) XZ.rpAutoTry(cid);
          if (XZ.plAfterReply) XZ.plAfterReply(cid);
          taMaybeRecall(cid, s);
          settle();
          return;
        }
        XZ.push('system', '字卡库空着，TA 没有话可说', null, cid);
        XZ.touch();
        settle();
        return;
      }
      /* 引用（2026-11-19，言字卡 doQuote 同口径，一轮一次）：中了把
         「你最近一条可引的话」作为引用块挂在这一批第一条上——.msg-quote
         渲染本就不分边，msgKey 已含 quote（红线 #10 同族）。 */
      var pendQuote = null;
      var qp = s.quoteProb == null ? 30 : s.quoteProb;
      if (XZ.permOn('quote') && qp > 0 && Math.random() * 100 < qp) {
        var qt = taQuoteOf(cid);
        if (qt) pendQuote = { from: 'me', text: qt.text, img: qt.img || '', inline: qt.inline || '' };
      }
      /* 一轮收口的共同出口（群聊补句共用同一份，别把 rpAutoTry/plAfterReply 那几行抄两遍） */
      function roundDone() {
        XZ.touch();
        if (XZ.rpAutoTry) XZ.rpAutoTry(cid);
        if (XZ.plAfterReply) XZ.plAfterReply(cid);
        taMaybeRecall(cid, s);
        settle();
      }
      /* 群里补一句（2026-11-21）：主答说完掷 GROUP_EXTRA_PCT，中了另抽一位补一条——
         一个人说了算的群不像群（言字卡群聊的多位开口同一感觉）。
         补句不另发通知（这一轮的横幅已经出去了），落账照单条气泡那套走。 */
      function extraSpeaker() {
        if (isG && primary && GROUP_EXTRA_PCT > 0 && Math.random() * 100 < GROUP_EXTRA_PCT) {
          var other = XZ.pickSpeaker(cid, primary);
          if (other) {
            setTimeout(function () {
              var t2 = XZ.planReply(1, other)[0];
              if (t2) {
                var med2 = (XZ.bubbleMedia && XZ.bubbleMedia(cid, t2)) || null;
                var ex2 = Object.assign({}, (med2 && med2.extra) || null, { sender: other });
                XZ.push('ta', med2 ? med2.text : t2, ex2, cid);
                if (med2 && XZ.stkFavCollect) XZ.stkFavCollect(cid, med2);
              }
              XZ.touch();
              roundDone();
            }, 300 + Math.random() * 650);
            return;
          }
        }
        roundDone();
      }
      var i = 0;
      (function next() {
        if (i >= plan.length) { extraSpeaker(); return; }
        var text = plan[i++];
        /* 媒体掷签（XZ.bubbleMedia，2026-11-18）：这一条先掷表情包/图片/语音/emoji/颜文字——
            中了真图/语音整条换成媒体消息，emoji 换一张卡，颜文字拼在正文后面；
            全部落空（null）＝照常发字。通知文案跟着形态走（媒体给 [表情包] 这类占位）。 */
        var med = (XZ.bubbleMedia && XZ.bubbleMedia(cid, text)) || null;
        var out = med ? med.text : text;
        var extra = med ? med.extra : null;
        /* 图文并发（2026-11-19，言字卡 tsEnabled 同口径）：这条没被媒体**换走**、
           又有正文，就再掷「附带」——中了把几张图拼进**同一条**气泡：
           正文照说（m.text 不动）、图跟在下面（kind:'image' + imgs）。
           一条只带一种（先图片、没中再表情包），张数 tsMin~tsMax；判定在 core 的
           XZ.tsAttach 一处。附带的表情包照样走【喜欢】的收纳（只认第一张，与整条换同款）。 */
        var ts = (!med && XZ.tsAttach && XZ.tsAttach(cid, text)) || null;
        if (ts) {
          extra = Object.assign({}, extra || {}, ts.extra);
          if (XZ.stkFavCollect && ts.cat === '表情包') {
            XZ.stkFavCollect(cid, { cat: ts.cat, card: ts.picks[0].card, book: ts.picks[0].book });
          }
        }
        if (pendQuote) {
          /* 引用块与媒体载荷合并着一次性写定（m.quote 发出后不再动） */
          extra = Object.assign({}, extra || {}, { quote: pendQuote });
          pendQuote = null;
        }
        /* 群里这一条署主答（2026-11-21）：显式 sender 优先于 push 的自动署名，
           一轮之内是同一个人在说话，不是每条换一张脸。 */
        if (isG && primary) extra = Object.assign({}, extra || {}, { sender: primary });
        XZ.push('ta', out, extra, cid);
        /* 表情收纳（2026-11-18）：TA 刚用的这一张有概率被记进表情面板左边的【喜欢】
            ——掷签与落库全在 core.js 的 XZ.stkFavCollect，这里只是「TA 用过了」这个时刻的通知。
            【想收到】不在这条链上（2026-11-19 改成面板里点一下让 TA 抽，XZ.stkWantDraw）。 */
        if (med && XZ.stkFavCollect) XZ.stkFavCollect(cid, med);
        XZ.touch();
        var o = {
          title: XZ.contactName(cid),
          body: (isG && primary ? XZ.memberName(cid, primary) + '：' : '') +
            (med ? (med.label || out) : (ts ? out + ' ' + ts.label : out)),
          src: 'chat',
          uid: 'chat:' + cid,
          cid: cid,
          med: med || ts,
          action: function () { XZ.notify.openChat(cid); }
        };
        if (XZ.view === 'chuanxun') XZ.notifyFor('chuanxun', o);
        else XZ.notify.send(o);
        setTimeout(next, 300 + Math.random() * 650);
      })();
    }, Math.max(600, delay));
  }
  XZ.cxReply = reply;

  /* boot 补钟（2026-11-19）：回话钟是纯 setTimeout，刷新/切后台被杀/重开就没了——
     在途那一轮跟着作废＝用户看到的「发完消息切走，回来既没有回话也没有
     对方已读不回，被截断了」。app.js boot 在 XZ.load() 之后调这里：
     存档里挂着 cxReplyAt 就补——过点了当场掷（回信语义，不过宽限），
     没到点等差值；骰子资格跟落档那一份走；联系人已经删了就只清账不掷。 */
  XZ.cxReplay = function () {
    var r = XZ.data && XZ.data.cxReplyAt;
    if (!r || typeof r.at !== 'number' || !isFinite(r.at) || !r.cid) return false;
    var alive = (XZ.data.contacts || []).some(function (c) { return c && c.id === r.cid; });
    XZ.data.cxReplyAt = null;
    if (!alive || pending) return false;
    reply({ rearm: true, cid: r.cid, wait: Math.max(0, r.at - Date.now()), dice: r.dice === true });
    return true;
  };

  /* 让对方继续说（言字卡 continueChat 同口径，2026-11-18）：
     点聊天页顶部 TA 的名字＝唯一入口，让 TA 接着当前话题再说一轮。
     · csNormal 开＝按正常回复时间（replyMin~replyMax 等待、条数照 bubbles 掷）；
     · csNormal 关（出厂）＝立即快速回**一条**（300~1000ms、planReply(1) 封顶）；
     · 在途再点＝记一笔，这一封落地后自动补一轮（nudgeQueued，见 reply 里的 settle）；
     · 1.2s 防重入：触屏 pointerdown + 合成 click 只算一次。 */
  XZ.cxContinue = function () {
    var now = Date.now();
    if (now - _csFiredAt < 1200) return;
    _csFiredAt = now;
    if (pending) { nudgeQueued = true; return; }
    var s = XZ.data.settings;
    reply(s.csNormal ? false : { quick: true });
  };

  /* ---------- 表情包点击行为三档（2026-11-19，言字卡 STICKER_IMG_MODE 同款） ----------
     点表情包面板里的图，是「当场单独发出」还是「先放进输入栏」：
       auto（缺省）＝旧行为：输入栏有字（或已经攒着附件）就插进去随文字一起发，
                     空着就直接发出；
       insert     ＝总是插进输入栏上方的附件条，可连点攒多张，点「发送」跟文字一起走；
       direct     ＝总是当场单独发出，输入栏里的字原样留着。
     三档循环由 chip 点出来，存本机 localStorage（跟言字卡同一口径：本机偏好，
     不进 data、不随整档导出跑到别人机器上）；点击时**现读**——改完立即生效。 */
  XZ.STK_SEND_KEY = 'xuzika-stk-send';
  XZ.stkSendMode = function () {
    try {
      var v = localStorage.getItem(XZ.STK_SEND_KEY);
      return (v === 'insert' || v === 'direct') ? v : 'auto';
    } catch (e) { return 'auto'; }
  };
  XZ.stkSendModeSet = function (v) {
    try {
      localStorage.setItem(XZ.STK_SEND_KEY, (v === 'insert' || v === 'direct') ? v : 'auto');
    } catch (e) {}
  };
  XZ.stkSendModeNext = function () {
    var m = XZ.stkSendMode();
    return m === 'auto' ? 'insert' : (m === 'insert' ? 'direct' : 'auto');
  };

  /* ---------- 文字类点击行为两档（2026-11-20，言字卡 STICKER_TEXT_DIRECT 同款） ----------
     颜文字/emoji 是文本卡，没有「附件条」一说：
       direct（缺省）＝旧行为：点一下当场发出；
       fill          ＝先填进输入栏，面板不关、可连点多条，点「发送」才发出。
     与图片类的三档是两枚独立记忆（同一口径：本机 localStorage，不进 data、不随导出跑）。 */
  XZ.STK_TEXT_KEY = 'xuzika-stk-text';
  XZ.stkTextMode = function () {
    try { return localStorage.getItem(XZ.STK_TEXT_KEY) === 'fill' ? 'fill' : 'direct'; }
    catch (e) { return 'direct'; }
  };
  XZ.stkTextModeSet = function (v) {
    try { localStorage.setItem(XZ.STK_TEXT_KEY, v === 'fill' ? 'fill' : 'direct'); } catch (e) {}
  };

  /* ---------- 顶栏上下位置与隐藏（2026-11-20，本机校准） ----------
     不同手机屏幕高度/刘海不同，顶栏贴得太顶或太低时各机各调：
       · 位置＝CSS 变量 --cx-top-shift（px，-40~160，0＝出厂），挂在 html 上，
         .cx-hero 的上内距与两枚浮钮的 top 一起吃它（muse-views.css v35）——
         整条顶栏一起挪，头像名字不脱队，20px 那条起跑线原样保留；
       · 隐藏＝hero 拨 .cx-hero--hide（display:none），顶部中央留一枚很小的
         「⌄」浮标请回来——左上抽屉钮是聊天页唯一的功能入口，藏干净了
         必须留一条回程（零容忍一族）；手动开关，不做滚动自动藏
         （滚动区顶上就是消息，手势必然打架）。
     两样都是本机偏好（stkSend 同一课：不进 data、不随整档导出），
     现读现写；调整态（openTopAdj）与聊天美化两处入口共用这一口。 */
  XZ.CX_TOP_KEY = 'xuzika-cx-top';
  var CX_TOP_MIN = -40, CX_TOP_MAX = 160;
  XZ.cxTopClamp = function (v) {
    v = Math.round(Number(v) || 0);
    if (!isFinite(v)) v = 0;
    return Math.max(CX_TOP_MIN, Math.min(CX_TOP_MAX, v));
  };
  XZ.cxTopShift = function () {
    try {
      var v = parseInt(localStorage.getItem(XZ.CX_TOP_KEY), 10);
      return isFinite(v) ? Math.max(CX_TOP_MIN, Math.min(CX_TOP_MAX, v)) : 0;
    } catch (e) { return 0; }
  };
  /* 照 app.js applyLook 的手法：变量写死在 html 上；0＝摘掉，回落出厂 */
  XZ.cxTopShiftApply = function () {
    var v = XZ.cxTopShift();
    try {
      if (v) document.documentElement.style.setProperty('--cx-top-shift', v + 'px');
      else document.documentElement.style.removeProperty('--cx-top-shift');
    } catch (e) {}
  };
  XZ.cxTopShiftSet = function (px) {
    var v = XZ.cxTopClamp(px);
    try {
      if (v) localStorage.setItem(XZ.CX_TOP_KEY, String(v));
      else localStorage.removeItem(XZ.CX_TOP_KEY);
    } catch (e) {}
    XZ.cxTopShiftApply();
    return v;
  };
  XZ.CX_HERO_KEY = 'xuzika-cx-hero';
  XZ.cxHeroHide = function () {
    try { return localStorage.getItem(XZ.CX_HERO_KEY) === '1'; } catch (e) { return false; }
  };
  /* 拨类就地生效：scope 传 mount 的 root 或 document；聊天页不在场时只落账 */
  XZ.cxHeroPaint = function (scope) {
    var s = scope || document;
    var hero = s.querySelector('.cx-hero');
    if (!hero) return;
    var hide = XZ.cxHeroHide();
    hero.classList.toggle('cx-hero--hide', hide);
    var chip = s.querySelector('.cx-hero-reveal');
    if (chip) chip.hidden = !hide;
  };
  XZ.cxHeroHideSet = function (on) {
    try {
      localStorage.setItem(XZ.CX_HERO_KEY, on ? '1' : '0');
    } catch (e) {}
    XZ.cxHeroPaint(document);
  };

  /* ---------- 底栏面板高度（2026-11-20，本机校准） ----------
     表情包 / 拍一拍 / 红包 / 礼物屋 / 字卡抽屉 / 问答六块共用同一个上限，
     出厂 48vh；不同手机屏不同，嫌矮或嫌高时各机各调。存本机 localStorage，
     不进 data、不随整档导出（顶栏位置同一条课）。
     入口①设置页的滑杆；入口②聊天页面板顶上那枚小把手（拖着走）。 */
  XZ.CX_PANEL_KEY = 'xuzika-cx-panel';
  var CX_PANEL_MIN = 24, CX_PANEL_MAX = 80, CX_PANEL_DEF = 48;
  XZ.cxPanelDef = CX_PANEL_DEF;
  XZ.cxPanelMin = CX_PANEL_MIN;
  XZ.cxPanelMax = CX_PANEL_MAX;
  XZ.cxPanelClamp = function (v) {
    v = Math.round(Number(v));
    if (!isFinite(v)) v = CX_PANEL_DEF;
    return Math.max(CX_PANEL_MIN, Math.min(CX_PANEL_MAX, v));
  };
  XZ.cxPanelH = function () {
    try {
      var v = parseInt(localStorage.getItem(XZ.CX_PANEL_KEY), 10);
      return isFinite(v) ? Math.max(CX_PANEL_MIN, Math.min(CX_PANEL_MAX, v)) : CX_PANEL_DEF;
    } catch (e) { return CX_PANEL_DEF; }
  };
  /* 0/默认＝摘掉变量，回落 CSS 里的 48vh；其余写成 --cx-panel-h */
  XZ.cxPanelApply = function (v) {
    v = XZ.cxPanelClamp(v === undefined ? XZ.cxPanelH() : v);
    try {
      if (v === CX_PANEL_DEF) document.documentElement.style.removeProperty('--cx-panel-h');
      else document.documentElement.style.setProperty('--cx-panel-h', v + 'vh');
    } catch (e) {}
    return v;
  };
  XZ.cxPanelSet = function (vh) {
    var v = XZ.cxPanelClamp(vh);
    try {
      if (v === CX_PANEL_DEF) localStorage.removeItem(XZ.CX_PANEL_KEY);
      else localStorage.setItem(XZ.CX_PANEL_KEY, String(v));
    } catch (e) {}
    XZ.cxPanelApply(v);
    return v;
  };

  /* ---------- 战果卡存成图片（2026-11-19） ----------
     纯本机 canvas 画一张卡（不上传、不引库）：标题、按赏分行、隐藏与总花费，
     右下角落「序字卡 · 抽周边」。画完 toBlob 直接下载。 */
  function saveBoxSumCard(bm) {
    var bs = bm || {};
    var by = bs.by || {};
    var W = 640, H = 420;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var cv = document.createElement('canvas');
    cv.width = W * dpr; cv.height = H * dpr;
    var x = cv.getContext('2d');
    x.scale(dpr, dpr);
    var g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#fffdf8'); g.addColorStop(1, '#f3ede2');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    function rr(x0, y0, w, h, r) {
      x.beginPath();
      x.moveTo(x0 + r, y0);
      x.arcTo(x0 + w, y0, x0 + w, y0 + h, r);
      x.arcTo(x0 + w, y0 + h, x0, y0 + h, r);
      x.arcTo(x0, y0 + h, x0, y0, r);
      x.arcTo(x0, y0, x0 + w, y0, r);
      x.closePath();
    }
    x.strokeStyle = 'rgba(150,125,90,.35)'; x.lineWidth = 2;
    rr(18, 18, W - 36, H - 36, 22); x.stroke();
    /* 票根头：黑金色带（与聊天战果卡同一条） */
    var band = x.createLinearGradient(18, 18, W - 18, 18);
    band.addColorStop(0, '#241d15'); band.addColorStop(.6, '#3c3024'); band.addColorStop(1, '#241d15');
    x.fillStyle = band;
    rr(19, 19, W - 38, 62, 20); x.fill();
    x.textAlign = 'left';
    x.fillStyle = '#f6ead2';
    x.font = '600 28px "PingFang SC","Microsoft YaHei",sans-serif';
    x.fillText('整盒战果', 44, 60);
    x.textAlign = 'right';
    x.fillStyle = '#e8cf9a';
    x.font = '400 17px "PingFang SC","Microsoft YaHei",sans-serif';
    x.fillText((bs.n || 0) + ' 枚全收', W - 44, 60);
    var tiers = XZ.BOX_TIERS.filter(function (t) { return by[t] > 0; });
    var cols = Math.min(4, Math.max(1, tiers.length));
    var cellW = (W - 88) / cols;
    x.textAlign = 'center';
    tiers.forEach(function (t, i) {
      var cx = 44 + cellW * (i % cols) + cellW / 2;
      var cy = 148 + Math.floor(i / cols) * 74;
      x.fillStyle = '#fff';
      rr(cx - cellW / 2 + 6, cy, cellW - 12, 58, 12); x.fill();
      x.strokeStyle = 'rgba(150,125,90,.22)'; x.lineWidth = 1; x.stroke();
      x.fillStyle = XZ.tierInk(t);
      x.fillRect(cx - cellW / 2 + 8, cy + 9, 3, 40);
      x.fillStyle = '#4a3b28';
      x.font = '400 16px "PingFang SC","Microsoft YaHei",sans-serif';
      x.fillText(XZ.tierName(t), cx + 2, cy + 24);
      x.fillStyle = XZ.tierInk(t);
      x.font = '600 20px "PingFang SC","Microsoft YaHei",sans-serif';
      x.fillText(String(by[t]), cx + 2, cy + 48);
    });
    x.textAlign = 'left';
    x.fillStyle = '#6b5943';
    x.font = '400 17px "PingFang SC","Microsoft YaHei",sans-serif';
    x.fillText((bs.hid ? '隐藏款 ' + bs.hid + ' 枚 · ' : '') +
      (bs.spent > 0 ? '一共花了 ' + XZ.rpFen(bs.spent) : '一分没花'), 44, H - 66);
    x.fillStyle = '#b6a68f';
    x.font = '400 14px "PingFang SC","Microsoft YaHei",sans-serif';
    x.fillText('序字卡 · 抽周边', 44, H - 38);
    cv.toBlob(function (b) {
      if (!b) { XZ.toast('这张图没画出来，再试一次。'); return; }
      var a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = '整盒战果-' + (bs.n || 0) + '枚.png';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        URL.revokeObjectURL(a.href);
        if (a.parentNode) a.parentNode.removeChild(a);
      }, 1000);
      XZ.toast('战果卡存成图片了。');
    }, 'image/png');
  }

  /* ---------- 谷子形制（2026-11-20）：存图 canvas 与屏上同一套 ----------
     架上/聊天卡走 CSS（.bx-sh），存图 canvas 没有元素可包，就在这里按
     XZ.merchShapeOf 画同一副形制：徽章金属圆圈、挂件圆角小图、立牌底座、
     纸品白边、贴纸白衬、毛绒软圆。plain 照旧方框。 */
  function drawShaped(x, img, ix, iy, side, shape) {
    function rrect(x0, y0, w, h, r) {
      x.beginPath();
      x.moveTo(x0 + r, y0);
      x.arcTo(x0 + w, y0, x0 + w, y0 + h, r);
      x.arcTo(x0 + w, y0 + h, x0, y0 + h, r);
      x.arcTo(x0, y0 + h, x0, y0, r);
      x.arcTo(x0, y0, x0 + w, y0, r);
      x.closePath();
    }
    /* cover 裁切进 clip（与原方框同一套算式） */
    function cover(cx, cy, cw, ch, clipFn) {
      x.save();
      clipFn();
      var s0 = Math.min(img.width / cw, img.height / ch);
      var dw = img.width / s0, dh = img.height / s0;
      x.drawImage(img, cx + (cw - dw) / 2, cy + (ch - dh) / 2, dw, dh);
      x.restore();
    }
    function metal() {
      var mg = x.createLinearGradient(ix, iy, ix + side, iy + side);
      mg.addColorStop(0, '#e6dfcf'); mg.addColorStop(.45, '#f8f4ea'); mg.addColorStop(1, '#d5cdba');
      return mg;
    }
    if (shape === 'badge') {
      var cxm = ix + side / 2, cym = iy + side / 2, rad = side / 2;
      x.lineWidth = 7; x.strokeStyle = metal();
      x.beginPath(); x.arc(cxm, cym, rad - 3.5, 0, Math.PI * 2); x.stroke();
      cover(ix, iy, side, side, function () {
        x.beginPath(); x.arc(cxm, cym, rad - 7, 0, Math.PI * 2); x.clip();
      });
      return;
    }
    if (shape === 'badge-sq') {
      var ins = 7;
      x.lineWidth = 6; x.strokeStyle = metal();
      rrect(ix + 3.5, iy + 3.5, side - 7, side - 7, side * 0.17); x.stroke();
      cover(ix, iy, side, side, function () {
        rrect(ix + ins, iy + ins, side - ins * 2, side - ins * 2, side * 0.15); x.clip();
      });
      return;
    }
    if (shape === 'charm') {
      /* 挂件/项链（2026-11-20 用户口径）：顶上的挂孔圆圈太丑，已删；
         只留一张圆角小图，和架上、聊天里同一副样子。 */
      cover(ix, iy, side, side, function () {
        rrect(ix, iy, side, side, 10); x.clip();
      });
      x.strokeStyle = 'rgba(150,125,90,.22)'; x.lineWidth = 1;
      rrect(ix, iy, side, side, 10); x.stroke();
      return;
    }
    if (shape === 'stand') {
      var bh = 16;
      cover(ix, iy, side, side - bh, function () { rrect(ix, iy, side, side - bh, 8); x.clip(); });
      /* 亚克力高光 */
      x.save();
      rrect(ix, iy, side, side - bh, 8); x.clip();
      var sg = x.createLinearGradient(ix, iy, ix + side * 0.6, iy + side - bh);
      sg.addColorStop(0, 'rgba(255,255,255,.32)');
      sg.addColorStop(.3, 'rgba(255,255,255,.05)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = sg;
      x.fillRect(ix, iy, side, side - bh);
      x.restore();
      x.strokeStyle = 'rgba(150,125,90,.22)'; x.lineWidth = 1;
      rrect(ix, iy, side, side - bh, 8); x.stroke();
      /* 底座 */
      var bw = side * 1.06, bx0 = ix - (bw - side) / 2, by0 = iy + side - bh + 7;
      x.fillStyle = 'rgba(255,255,255,.78)';
      rrect(bx0, by0, bw, bh - 9, 3); x.fill();
      x.strokeStyle = 'rgba(150,125,90,.3)';
      rrect(bx0, by0, bw, bh - 9, 3); x.stroke();
      return;
    }
    if (shape === 'paper' || shape === 'sticker') {
      var pad = shape === 'paper' ? 5 : 3;
      var rr2 = shape === 'paper' ? 10 : 14;
      x.fillStyle = '#fff';
      rrect(ix - pad, iy - pad, side + pad * 2, side + pad * 2, rr2); x.fill();
      x.strokeStyle = shape === 'paper' ? 'rgba(150,125,90,.3)' : 'rgba(150,125,90,.14)';
      x.lineWidth = 1;
      rrect(ix - pad, iy - pad, side + pad * 2, side + pad * 2, rr2); x.stroke();
      cover(ix, iy, side, side, function () {
        rrect(ix, iy, side, side, shape === 'paper' ? 6 : 10); x.clip();
      });
      return;
    }
    if (shape === 'plush') {
      x.save();
      x.shadowColor = 'rgba(60,45,25,.18)'; x.shadowBlur = 14; x.shadowOffsetY = 6;
      x.fillStyle = '#fff';
      rrect(ix, iy, side, side, side * 0.24); x.fill();
      x.restore();
      cover(ix, iy, side, side, function () { rrect(ix, iy, side, side, side * 0.22); x.clip(); });
      return;
    }
    /* plain：照旧方框 */
    cover(ix, iy, side, side, function () { rrect(ix, iy, side, side, 12); x.clip(); });
    x.strokeStyle = 'rgba(150,125,90,.22)'; x.lineWidth = 1;
    rrect(ix, iy, side, side, 12); x.stroke();
  }

  /* ---------- 单枚抽选券：详情层 ＋ 存图（2026-11-19） ----------
     详情层点聊天里的周边卡打开：大图、竖版票根、赏级/类目/票号/来路、
     说法，底部「存成图片」。存图沿用战果卡那套纯本机 canvas（不上传）。
     图从本机取（inline 或 IndexedDB），取不到就画虚线占位，不阻塞下载。 */
  function boxCardImage(bo) {
    return new Promise(function (res) {
      if (bo.in) { res(bo.in); return; }
      if (bo.k && XZ.media && XZ.media.url) {
        XZ.media.url(bo.k).then(function (u) { res(u || ''); }, function () { res(''); });
        return;
      }
      res('');
    });
  }
  function boxNoText(n) {
    return n ? 'No.' + ('00' + n).slice(-3) : '';
  }
  function saveBoxCard(bo) {
    bo = bo || {};
    boxCardImage(bo).then(function (src) {
      var W = 460, H = 620;
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      var cv = document.createElement('canvas');
      cv.width = W * dpr; cv.height = H * dpr;
      var x = cv.getContext('2d');
      x.scale(dpr, dpr);
      function rr(x0, y0, w, h, r) {
        x.beginPath();
        x.moveTo(x0 + r, y0);
        x.arcTo(x0 + w, y0, x0 + w, y0 + h, r);
        x.arcTo(x0 + w, y0 + h, x0, y0 + h, r);
        x.arcTo(x0, y0 + h, x0, y0, r);
        x.arcTo(x0, y0, x0 + w, y0, r);
        x.closePath();
      }
      function paint(img) {
        var ink = XZ.tierInk(bo.tier);
        var tier = bo.tier === 'FIN' ? 'LAST' : (bo.tier || (bo.hid ? '?' : '·'));
        var no = boxNoText(XZ.boxNoOf(bo));
        var g = x.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, '#fffdf8'); g.addColorStop(1, '#f3ede2');
        x.fillStyle = g; x.fillRect(0, 0, W, H);
        x.strokeStyle = 'rgba(150,125,90,.35)'; x.lineWidth = 2;
        rr(18, 18, W - 36, H - 36, 22); x.stroke();
        /* 左色带（左侧两角圆，贴着票面的一侧是直的） */
        var sx = 20, sy = 20, sw = 68, sh = H - 40, sr = 18;
        x.fillStyle = ink;
        x.beginPath();
        x.moveTo(sx + sr, sy);
        x.lineTo(sx + sw, sy); x.lineTo(sx + sw, sy + sh);
        x.lineTo(sx + sr, sy + sh);
        x.quadraticCurveTo(sx, sy + sh, sx, sy + sh - sr);
        x.lineTo(sx, sy + sr);
        x.quadraticCurveTo(sx, sy, sx + sr, sy);
        x.closePath(); x.fill();
        x.textAlign = 'center';
        x.fillStyle = 'rgba(255,255,255,.82)';
        x.font = '400 13px "PingFang SC","Microsoft YaHei",sans-serif';
        /* 题字「抽数」（2026-11-20 改名，原「心动赏」；两字竖排居中一点） */
        ['抽', '数'].forEach(function (c, i) { x.fillText(c, sx + sw / 2, 64 + i * 19); });
        x.fillStyle = '#fff';
        x.font = '600 40px "PingFang SC","Microsoft YaHei",sans-serif';
        x.fillText(tier, sx + sw / 2, 268);
        if (no) {
          x.save();
          x.translate(sx + sw / 2, sy + sh - 24);
          x.rotate(-Math.PI / 2);
          x.textAlign = 'left';
          x.fillStyle = 'rgba(255,255,255,.8)';
          x.font = '600 13px "PingFang SC","Microsoft YaHei",sans-serif';
          x.fillText(no, 0, 4);
          x.restore();
        }
        /* 右侧票面：图 → 名字 → 赏级/类目 → 说法 */
        var fx = sx + sw + 22, fw = W - fx - 24;
        if (img) {
          var side = Math.min(fw, 250), iy = 52;
          /* 谷子形制（2026-11-20）：屏上什么形，存图就什么形（drawShaped 单口） */
          drawShaped(x, img, fx, iy, side, XZ.merchShapeOf(bo));
        } else {
          x.strokeStyle = 'rgba(150,125,90,.35)';
          x.setLineDash([5, 5]);
          rr(fx, 52, Math.min(fw, 250), 250, 12); x.stroke();
          x.setLineDash([]);
          x.fillStyle = '#b6a68f';
          x.font = '400 15px "PingFang SC","Microsoft YaHei",sans-serif';
          x.fillText('图不见了', fx + Math.min(fw, 250) / 2, 184);
        }
        x.textAlign = 'left';
        x.fillStyle = '#3f3223';
        x.font = '600 26px "PingFang SC","Microsoft YaHei",sans-serif';
        var nm = bo.name || '已下架';
        x.fillText(nm.length > 11 ? nm.slice(0, 11) + '…' : nm, fx, 348);
        x.fillStyle = ink;
        x.font = '400 15px "PingFang SC","Microsoft YaHei",sans-serif';
        x.fillText((bo.hid ? '隐藏赏' : XZ.tierName(bo.tier)) +
          (bo.cat ? ' · ' + bo.cat : '') + (no ? ' · ' + no : ''), fx, 380);
        x.fillStyle = '#6b5943';
        x.font = '400 15px "PingFang SC","Microsoft YaHei",sans-serif';
        var note = XZ.ta(XZ.boxNote(bo), XZ.contactId());
        var line = '', ly = 416;
        for (var i = 0; i < note.length; i++) {
          var t = line + note[i];
          if (x.measureText(t).width > fw - 8) { x.fillText(line, fx, ly); line = note[i]; ly += 24; }
          else line = t;
          if (ly > 500) break;
        }
        if (line) x.fillText(line, fx, ly);
        x.fillStyle = '#b6a68f';
        x.font = '400 14px "PingFang SC","Microsoft YaHei",sans-serif';
        x.fillText('序字卡 · 抽周边', 44, H - 36);
        cv.toBlob(function (b) {
          if (!b) { XZ.toast('这张券没画出来，再试一次。'); return; }
          var a = document.createElement('a');
          a.href = URL.createObjectURL(b);
          a.download = '周边-' + (nm || '一枚') + '.png';
          document.body.appendChild(a);
          a.click();
          setTimeout(function () {
            URL.revokeObjectURL(a.href);
            if (a.parentNode) a.parentNode.removeChild(a);
          }, 1000);
          XZ.toast('这张抽选券存成图片了。');
        }, 'image/png');
      }
      if (!src) { paint(null); return; }
      var img = new Image();
      img.onload = function () { paint(img); };
      img.onerror = function () { paint(null); };
      img.src = src;
    });
  }
  /* 复制一句：票面信息 ＋ 说法，粘贴出去就是一句「我拆到了什么」 */
  function copyBoxLine(bo) {
    var no = boxNoText(XZ.boxNoOf(bo));
    var line = '「' + (bo.name || '周边') + '」 ' +
      (bo.hid ? '隐藏赏' : (XZ.tierName(bo.tier) || '周边')) +
      (no ? ' · ' + no : '') + (bo.cat ? ' · ' + bo.cat : '') + ' —— ' +
      XZ.ta(XZ.boxNote(bo), XZ.contactId()) + '／序字卡 · 抽周边';
    /* 复制跟显示走（2026-11-21）：繁體模式下贴出去的也是繁體。 */
    line = XZ.lang.conv(line);
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = line;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      XZ.toast(ok ? '复制好了。' : '复制没成，长按选一下。');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(line).then(function () { XZ.toast('复制好了。'); }, fallback);
    } else fallback();
  }
  function openBoxDetail(m) {
    var bo = m && m.box;
    if (!bo) return;
    var ink = XZ.tierInk(bo.tier);
    var tier = bo.tier === 'FIN' ? 'LAST' : (bo.tier || (bo.hid ? '?' : '·'));
    var no = boxNoText(XZ.boxNoOf(bo));
    /* 只有「我拆的」（own='ta'）才谈得上摆柜；柜子没空位就不给这枚钮 */
    var canCab = !!(bo.id && bo.own === 'ta' && XZ.cabOf && XZ.cabFree &&
      !XZ.cabOf(XZ.contactId(), bo.id) && XZ.cabFree(XZ.contactId()).length);
    var rows = [
      ['赏级', bo.hid ? '隐藏赏' : (XZ.tierName(bo.tier) || '周边')],
      ['类目', bo.cat || '·'],
      ['票号', no || '·'],
      ['来路', bo.own === 'ta' ? '你拆到的' : XZ.ta('TA 拆到的')]
    ];
    boxCardImage(bo).then(function (src) {
      XZ.sheet('这一枚周边',
        '<div class="bx-detail" style="--tc:' + ink + '">' +
        '<div class="bx-dt-face">' +
        '<span class="tk-spine"><span class="tk-brand">抽数</span>' +
        '<b' + (bo.tier === 'FIN' ? ' class="fin"' : '') + '>' + XZ.esc(tier) + '</b>' +
        (no ? '<i>' + XZ.esc(no) + '</i>' : '') + '</span>' +
        (src ? XZ.merchFaceHTML(bo,
          '<img class="bx-dt-img" src="' + XZ.esc(src) + '" alt="' + XZ.esc(bo.name || '周边') + '">')
          : '<span class="bx-dt-noimg">图不见了</span>') +
        '</div>' +
        '<div class="bx-dt-nm">' + XZ.esc(bo.name || '已下架') + '</div>' +
        '<dl class="bx-dt-kv">' + rows.map(function (r) {
          return '<div><dt>' + XZ.esc(r[0]) + '</dt><dd>' + XZ.esc(r[1]) + '</dd></div>';
        }).join('') + '</dl>' +
        '<p class="bx-dt-note">' + XZ.esc(XZ.ta(XZ.boxNote(bo), XZ.contactId())) + '</p>' +
        '<div class="bx-dt-acts">' +
        '<button class="pbtn wide bx-dt-save" type="button" data-box-save>存成图片</button>' +
        '<div class="bx-dt-sub">' +
        (canCab ? '<button class="pbtn ghost" type="button" data-box-cab>摆进柜子</button>' : '') +
        '<button class="pbtn ghost" type="button" data-box-copy>复制一句</button>' +
        '</div></div>' +
        '</div>',
        function (bd) {
          bd.querySelector('[data-box-save]').addEventListener('click', function () { saveBoxCard(bo); });
          var cabBtn = bd.querySelector('[data-box-cab]');
          if (cabBtn) cabBtn.addEventListener('click', function () {
            if (!XZ.cabPlace(XZ.contactId(), bo.id)) { XZ.toast('柜子满了，先收一件。'); return; }
            cabBtn.textContent = '已摆进柜子';
            cabBtn.disabled = true;
            XZ.toast('摆进柜子了。');
          });
          bd.querySelector('[data-box-copy]').addEventListener('click', function () { copyBoxLine(bo); });
        });
    });
  }

  /* ---------------- 视图 ---------------- */
  XZ.ViewChuanxun = {
    mount: function (root) {
      /* 进聊天页＝当前这位的消息已经看得见，属于 TA 的横幅当场收起（言字卡同口径） */
      if (XZ.notify && XZ.notify.dismissChat) XZ.notify.dismissChat(XZ.contactId());
      /* 换人、改名、换头像都要重画头部：以前只重画了消息列表，
         所以在「这一位」里改完名字看着像没生效。 */
      var onData = function () { applyDeco(); paintHero(); paintList(); };
      document.addEventListener('xz:data', onData);
      /* 外卖的接单/路上/送到按绝对时刻推：页面上每 5 秒结一次（状态变了 core 才 touch，
         没变就不重画）。进页先补一拍——离开这段时间里到点的单要当场落到「已送达」。 */
      if (XZ.takeoutSettle) XZ.takeoutSettle(XZ.contactId());
      var wmTimer = setInterval(function () {
        if (XZ.takeoutSettle) XZ.takeoutSettle(XZ.contactId());
      }, 5000);

      /* 装扮权限（抽屉「这一位」组的整页面板，2026-11-19）：TA 换上的那身——
         气泡颜色／圆角／这一场的背景图，按联系人各存一份（data.deco[cid]）。
         变量挂在 .cx 这一层（不是 documentElement）：只染聊天这一页，
         别的页照旧走全局那套（聊天美化 XZ.applyLook）。
         签名比对：没变就一个属性都不碰（红线 #10 的防闪屏口径）。 */
      var decoEl = null;
      var lastDecoSig = '';
      function applyDeco() {
        if (!decoEl || !XZ.decoOf) return;
        var d = XZ.decoOf(XZ.contactId());
        var sig = JSON.stringify(d.bub) + '|' + (d.bg ? d.bg.at : '');
        if (sig === lastDecoSig) return;
        lastDecoSig = sig;
        /* 自定义气泡 CSS 方案上墙（core 里一条 <style> 只装当前那套；没开方案＝清空）。
           d.bub 整个进了签名，换方案/删方案都会走到这里。 */
        if (XZ.bubCssApply) XZ.bubCssApply(XZ.contactId());
        var put = function (k, v) {
          if (v === null || v === undefined || v === '') decoEl.style.removeProperty(k);
          else decoEl.style.setProperty(k, v);
        };
        /* 索引越界＝「随主题」（LOOK[0]），别让一条坏数据把气泡弄黑（lookAt 同口径）。 */
        function look(list, i) {
          var o = list && list[i];
          return (o && typeof o === 'object') ? o : (list && list[0]);
        }
        var L = XZ.LOOK || {};
        var ta = look(L.ta, d.bub ? d.bub.ta : 0);
        put('--msg-in-bg', ta ? ta.bg : null);
        put('--msg-in-ink', ta ? ta.text : null);
        var rad = look(L.radius, d.bub ? d.bub.radius : 0);
        put('--chat-bubble-radius', rad ? rad.v : null);
        var bgAt = d.bg ? d.bg.at : '';
        if (bgAt && XZ.isIdbKey(bgAt)) {
          decoEl.classList.add('deco-cx');
          XZ.media.url(bgAt.slice(XZ.IDB_PREFIX.length)).then(function (u) {
            put('--cx-img', u ? 'url("' + u + '")' : null);
          }).catch(function () {});
        } else {
          decoEl.classList.remove('deco-cx');
          put('--cx-img', null);
        }
      }

      /* 录音状态：null / 'recording' */
      var recording = null, recTimer = null, recSec = 0;

      /* 贴底只认「跟随态」，不认死阈值（AGENTS.md 红线 9）。
         软键盘一弹，容器矮 340px 但 scrollTop 没动，同一份内容的 gap 立刻
         变成 340——旧代码拿它当「人在翻历史」，连自己发的那条都不拉到底。 */
      var follow = true, seenLast = '', room = null, resizeWatch = null, lastSetTop = -1;
      function gapOf(sc) { return sc ? sc.scrollHeight - sc.clientHeight - sc.scrollTop : 0; }
      /* 程序化贴底的时戳：长按菜单的 scroll 收起只认「人翻的」，
         TA 回话一落地 bottom() 先动 scrollTop，那一刻把人正开着的菜单收走＝「点了没反应」一族。 */
      var menuScrollGuard = 0;
      function bottomNow() {
        var sc = root.querySelector('#chatScroll');
        if (!sc) return;
        menuScrollGuard = Date.now();
        sc.scrollTop = sc.scrollHeight;
        lastSetTop = sc.scrollTop;
      }
      function onScroll() {
        var gap = gapOf(room);
        /* 图片、字卡撑高内容时浏览器不会动 scrollTop：gap 是被内容撑大的，
           不是人在翻历史，别把跟随态抖掉（否则发图之后就再也不贴底）。 */
        if (gap > 80 && Math.abs(room.scrollTop - lastSetTop) <= 2) return;
        follow = gap < 80;
        paintHeroDim();
      }
      /* 顶栏淡出＝美化设置里的可选开关（2026-11-19 用户定的：
         「透明效果应该变成自由设置开启或关闭，默认关闭，在美化设置里」）。
         settings.heroFade 开着时，翻历史（不贴底）把头像＋名字那一格淡到 .28
         让位——消息本来就从它们底下穿过，压着看是乱的；贴底实回来。
         默认关：用户先嫌它无故常驻、又嫌透明不好看，出厂一律实色。
         ⚠ 只淡 .cx-hero-mid（头像＋名字）——左上抽屉钮、右上通话钮是导航，别淡。
         onScroll 与 paintHero 都走这一枚：美化设置里切换后 xz:data 一到就当场生效。 */
      function paintHeroDim() {
        var hero = root.querySelector('.cx-hero');
        if (!hero) return;
        hero.classList.toggle('cx-hero--dim', XZ.data.settings.heroFade === true && !follow);
      }

      root.innerHTML =
        '<div class="view cx">' +

        /* ---------- 头部：头图 + 头像 + 名字 ----------
           那一句话（签名）以前就压在名字底下，长句会盖住下面第一条消息
           （2026-11-18 用户截图里那行英文就是）。签名、今日一句、当前状态
           一并搬进点头像弹出的名片里，头图这一格只留头像与昵称。 */
        /* 顶栏藏起来后的「⌄」浮标（2026-11-20）：顶部中央露这一枚小的，
           点它整条顶栏请回来——左上抽屉钮是聊天页唯一的功能入口，
           藏干净了必须留一条回程（零容忍一族）。
           与 .cx-hero 是兄弟不是子节点：hero display:none 时它得活着。 */
        '<button class="cx-hero-reveal" id="cxHeroReveal" type="button" hidden aria-label="显示顶栏" title="显示顶栏">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m6.5 9.5 5.5 5.5 5.5-5.5"/></svg>' +
        '</button>' +
        '<header class="cx-hero">' +
        '<div class="cx-hero-bg" id="cxHeroBg"></div>' +
        '<button class="cx-fab" data-act="menu" data-tip="功能页" aria-label="切换功能页面">' + I.menu + '</button>' +
        '<button class="cx-fab" data-act="call" data-tip="通话" aria-label="通话" aria-haspopup="menu" aria-expanded="false" aria-controls="cxCallMenu">' + I.phone + '</button>' +
        /* 通话菜单（2026-11-21 用户口径）：点这枚话筒，紧跟着它**下面**再落两枚
           ——语音、视频，只画矢量图不写字（写了两行字整个顶栏就花了）。
           两枚跟话筒同尺寸同材质（39 × --chrome-* 玻璃 ＋ --shadow-float），
           竖着排成同一列、右缘跟话筒对齐，看着像是话筒自己展开的两格。
           ⚠ 它是 .cx-hero 的子节点（不是挂 body 的 fixed 浮层）：
             顶栏上下挪位置（屏幕适配）时跟着走，不用另算一遍坐标。
           文字只留在 aria-label / title（桌面悬停看得见，界面里不出字）。 */
        '<div class="cx-callmenu" id="cxCallMenu" role="group" aria-label="发起通话" hidden>' +
        '<button type="button" class="cx-callopt" data-call="voice" aria-label="语音通话" title="语音通话">' + I.phone + '</button>' +
        '<button type="button" class="cx-callopt" data-call="video" aria-label="视频通话" title="视频通话">' + I.video + '</button>' +
        '</div>' +
        '<div class="cx-hero-mid">' +
        /* 头像是这一格唯一的控件：点开就是联系人主页（#/profile）。
           换人、改资料仍走左边抽屉——主页只管「看这一位」。 */
        '<button class="cx-ava" id="cxAva" type="button" aria-label="联系人主页" title="联系人主页"></button>' +
        '<span class="cx-name" id="cxName"></span>' +
        '</div>' +
        '</header>' +

        /* 搜索跳转的浮动小条（2026-11-20 用户补「命中之间上一条/下一条」）：
           点搜索结果里的某一条后留在聊天页，条上显示关键词与「第 N / M 条」，
           ‹ › 在命中之间走、× 收起。定位仍走 focusMsg（居中＋亮一下）。
           只在有关键词跳转时出现；月历跳转/换一位时收走。 */
        '<div class="cx-findbar" id="cxFindBar" hidden>' +
        '<button type="button" data-find="search" aria-label="回到搜索面板" title="回到搜索面板">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="10.8" cy="10.8" r="6.2"/><path d="m15.4 15.4 4.4 4.4"/></svg></button>' +
        '<span class="cf-q" id="cfQ"></span>' +
        '<span class="cf-n" id="cfN"></span>' +
        '<button type="button" data-find="prev" aria-label="上一条" title="上一条">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m14.5 6.5-5 5.5 5 5.5"/></svg></button>' +
        '<button type="button" data-find="next" aria-label="下一条" title="下一条">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m9.5 6.5 5 5.5-5 5.5"/></svg></button>' +
        '<button type="button" data-find="close" aria-label="收起搜索跳转" title="收起">' + XZ.icon.close + '</button>' +
        '</div>' +

        /* ---------- 视频通话舞台（2026-11-21 用户口径：直接占聊天页上半屏）----------
           视频通话接通后，这块真占位（flex 里的一块，不是浮上去的卡）：把消息区挤到下半屏，
           两边不重叠。内容由通话层填（头像/表情/名字/计时/一排设计过的钮）。 */
        '<div class="cx-vstage" id="cxVstage" hidden></div>' +
        /* ---------- 消息 ---------- */
        '<div class="vbody chat-scroll" id="chatScroll">' +
        '<div class="chat-list" id="chatList"></div>' +
        '</div>' +

        /* ---------- 底栏 ---------- */
        '<div class="composer">' +
        /* 面板顶上的小把手（2026-11-20）：拖着它调六块面板的共同上限。
           它是 .composer 的独立一行，不在面板 innerHTML 里——各面板重画时
           把手不会被一起换掉；2026-11-21 起常态不画（用户口径「单纯打开功能
           不该看见它」），长按打开着的面板才现身，收起跟着藏。 */
        '<div class="cx-panel-grip" id="cxPanelGrip" hidden role="separator" aria-label="拖动调整面板高度" title="拖动调整面板高度">' +
        '<i></i><span></span></div>' +
        /* 面板挂在底栏**最前面**：打开时把输入行与功能钮往下推、聊天区往上收。
           以前它排在 nav 之后，等于长在了底栏外面——下半截直接被屏幕裁掉。 */
        '<div class="stk-panel" id="stkPanel" hidden></div>' +
        '<div class="cd-panel" id="cdPanel" hidden></div>' +
        '<div class="poke-panel" id="pokePanel" hidden></div>' +
        '<div class="rp-panel" id="rpPanel" hidden></div>' +
        '<div class="gift-panel" id="giftPanel" hidden></div>' +
        /* 外卖（2026-11-22）：底栏第六枚，跟礼物同一副面板骨架。前面是点单、后面是结算，
           两页共用 #takeoutPanel 一层（礼物详情换页同一条课）。 */
        '<div class="wm-panel" id="takeoutPanel" hidden></div>' +
        /* 问答面板（2026-11-20 晚用户口径）：从底部弹层改成和其余四枚同一处的就地面板。 */
        '<div class="ask-panel" id="askPanel" hidden></div>' +
        '<div class="cx-rec" id="cxRec" hidden>' +
        '<span class="rdot"></span>' +
        '<span class="rtxt">正在录音</span>' +
        '<span class="rtime" id="cxRecTime">0.0"</span>' +
        '<button type="button" data-act="rec-cancel">取消</button>' +
        '<button type="button" data-act="rec-send">发送</button>' +
        '</div>' +
        '<div class="quote-bar" id="quoteBar" hidden></div>' +
        /* 附件条（2026-11-19，言字卡 composerAttach 同款）：表情包「插入」档攒起来的图，
           跟文字**同一条气泡**发（图文并发）。跟引用条同一张纸（--paper + 细线 + 小影），
           缩略图带 × 可单摘、右端「全部移除」。 */
        '<div class="attach-bar" id="attachBar" hidden>' +
        '<div class="attach-list" id="attachList"></div>' +
        '<span class="attach-tip" id="attachTip"></span>' +
        '<button type="button" class="attach-all" data-act="attach-clear">全部移除</button>' +
        '</div>' +
        '<div class="composer-row">' +
        /* 左端这一枚「+」：打开相册**插入**图（2026-11-20 定稿，言字卡同款）——
           挑的图进附件条跟文字攒成一条，点「发送」才寄出，不再当场直发。
           以前图片是第二行的一枚功能钮，字卡抽屉占着左端圆片——
           现在参考图口径：+ 在左、话筒在右，字卡抽屉挪进第二行。 */
        '<button class="cb" type="button" data-act="image" aria-label="插入图片（可与文字一起发）" title="插入图片">' + I.plus + '</button>' +
        '<input id="cxInput" type="text" placeholder="写一句，或挑一张" autocomplete="off" enterkeyhint="send">' +
        /* 右端话筒：按住不录、点一下开录（录音条在 .cx-rec）。
           输入框有字时它被发送换下（.composer-row.has-text，css 画的），
           发送键常驻第二枚位置，不挤话筒。 */
        '<button class="cb cx-mic" type="button" data-act="voice" aria-label="发送语音" title="发送语音">' + I.mic + '</button>' +
        '<button class="send" id="cxSend" type="button" aria-label="发送" title="发送">' + I.send + '</button>' +
        '</div>' +
        '<nav class="cx-nav">' +
        /* 第二行六枚（2026-11-18 用户定的顺序，2026-11-22 加外卖）：
           抽字卡 → 礼物 → 外卖 → 发红包 → 表情包 → 问答。
           抽字卡是**就地面板**（2026-11-19 晚用户拍板「抽字卡就是在聊天里显示和使用的功能」）：
           点了在聊天里开 #cdPanel，点一张当场发出——本体是 view-profile 的 paneCards
           （XZ.cdPaneMount 挂载），这里只管壳的开合；联系人页「字卡」页签同挂一份实现。 */
        /* 礼物屋（2026-11-18 参考心意集市，目录走生活感）：分类挑礼物、写一句、送出去；
           账与红包同一本，全站只叫「余额」。 */
        '<button type="button" data-act="cards" data-tip="抽字卡" aria-label="抽字卡" title="抽字卡">' + I.card + '</button>' +
        '<button type="button" data-act="gift" data-tip="礼物" aria-label="礼物" title="礼物">' + I.gift + '</button>' +
        /* 外卖（2026-11-22 用户口径）：底栏第六枚，礼物之后、红包之前。
           点一顿饭自己吃或给 TA 点；菜单与状态在 #takeoutPanel，卡片 kind:'takeout'。 */
        '<button type="button" data-act="takeout" data-tip="外卖" aria-label="外卖" title="外卖">' + I.takeout + '</button>' +
         /* 红包（2026-11-18）：占了原拍一拍那枚的位置。发红包面板照 mochi 的
            设计（我发/TA发、特殊金额、随机、自定义、留言、封面、余额）；
            拍一拍入口＝聊天页里点 TA 消息旁那枚头像。 */
        '<button type="button" data-act="rp" data-tip="发红包" aria-label="发红包" title="发红包">' + I.rp + '</button>' +
        '<button type="button" data-act="sticker" data-tip="表情包" aria-label="表情包" title="表情包">' + I.face + '</button>' +
        '<button type="button" data-act="ask" data-tip="问答" aria-label="问答" title="问答">' + I.ask + '</button>' +
        '</nav>' +
        '</div>' +
        '</div>';

      var heroBg = root.querySelector('#cxHeroBg');
      var avaEl = root.querySelector('#cxAva');
      var nameEl = root.querySelector('#cxName');
      if (XZ.callHeroPaint) XZ.callHeroPaint();   /* 视频通话在身：顶栏头像放大＋表情徽 */
      /* 装扮权限的落点：.cx 这一层（上面 applyDeco 用）；root.innerHTML 刚画完才有它。 */
      decoEl = root.querySelector('.view.cx');
      var shownCid = XZ.contactId();
      /* 头图与头像只在内容真变了才写 DOM：发一条消息会连着派两次 xz:data，
         每次都重设背景图 / 重建头像 SVG，画面就跟着抖两下。 */
      var lastBgImg = '', lastAvaHTML = '';

      function paintHero() {
        var pic = (XZ.pics && XZ.pics().chuanxun) || '';
        var c = XZ.contact();
        /* 换了一位：前一页那位「正在输入」的小气泡不该跟过来，
           引用条上挂着的那句也一样（那是从上一本聊天里引的）。 */
        if (XZ.contactId() !== shownCid) {
          shownCid = XZ.contactId(); typing = false;
          follow = true; seenLast = '';
          pendingQuote = null;
          /* 拍一拍的目标也跟着换人清（2026-11-21）：别把上一位（群里那位成员）带过来。 */
          pokeSender = '';
          /* 换了这一本：搜索跳老消息时扩过的渲染窗口收回到最近 120 条 */
          listFrom = -120;
          findNav = null;
          paintFind();
          paintQuoteBar();
          /* 聊天美化 v2：这一位自己的外观覆盖跟着换（含壁纸图库那张）。 */
          if (XZ.applyLook) XZ.applyLook();
        }
        /* 用户自己上传的图当头图底；没上传就用柔色渐变占位，
           别塞固定风景照。
           ⚠ 2026-11-19：这块渐变原来带蓝（#dfe6ef→#e6ecf2），
             它铺满聊天页整个头图，是全站最大的一块「莫须有的蓝」——
             底色一蓝，上面所有字都跟着发蓝。改成中性灰：
             头图只负责托住头像，不负责给页面上色。 */
        var bg = pic ? 'url("' + pic + '")' : 'linear-gradient(150deg,#e3e3e3,#f0f0f0 55%,#eaeaea)';
        if (bg !== lastBgImg) { heroBg.style.backgroundImage = bg; lastBgImg = bg; }
        var face = XZ.faceHTML();
        if (face !== lastAvaHTML) { avaEl.innerHTML = face; lastAvaHTML = face; }
        nameEl.textContent = c.name || '联系人';
        /* 「点昵称让 TA 继续说」的入口态跟着设置走：开着才给手型与提示，
           关掉＝名字回归纯显示（言字卡 render.js cursor 同口径）。 */
        var csOn = XZ.data.settings.csTriggerName !== false;
        nameEl.classList.toggle('cs-on', csOn);
        nameEl.title = csOn ? '点一下，让 TA 继续说' : '';
        /* 美化设置里切了「翻历史淡出顶栏」也走这里：xz:data 一到当场套上／摘下。 */
        paintHeroDim();
        /* 群不摆通话钮（2026-11-21）：通话是「两个人」的事，群里的对方不存在。
           摆着一枚点了没反应的钮是本仓零容忍的一族——就地藏。 */
        var callBtn = root.querySelector('[data-act="call"]');
        if (callBtn) callBtn.hidden = XZ.isGroup();
      }

      /* ---------- 事件 ---------- */
      /* 点按保险：面板里一格卡就是一条消息（表情包/拍一拍/字卡），点下去当场进聊天。
         手机上「想滑动、手蹭了一下」的按住在漂移没超出 slop 时会被浏览器当成点击——
         实测 6px 漂移就发得出去，用户那边就成了「我没发送，它莫名其妙自己冒出来」。
         所以三块面板统一上一道保险：按下到抬起之间漂出 8px（＝这不是一次「点」）
         就把 click 拦在容器层，真正的滑动（实测 18px 起浏览器本来就不派 click）不受影响。 */
      function guardDrift(p) {
        var sx = 0, sy = 0, drift = false;
        p.addEventListener('pointerdown', function (e) { sx = e.clientX; sy = e.clientY; drift = false; }, true);
        p.addEventListener('pointermove', function (e) {
          if (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8) drift = true;
        }, true);
        p.addEventListener('click', function (e) {
          if (!drift) return;
          drift = false;
          e.stopPropagation();
          e.preventDefault();
        }, true);
      }
      ['#stkPanel', '#cdPanel', '#pokePanel', '#rpPanel', '#giftPanel', '#takeoutPanel', '#askPanel'].forEach(function (sel) {
        var el = root.querySelector(sel);
        if (el) guardDrift(el);
      });

      root.querySelector('[data-act="menu"]').addEventListener('click', function () {
        hidePanels();
        if (XZ.openDrawer) XZ.openDrawer();
      });
      /* ---------- 通话菜单（2026-11-21）----------
         点右上角那枚话筒＝在它正下方落下两枚圆钮（上语音、下视频，只画矢量图）；
         话筒当场换成 ×——否则上面一枚听筒、下面又一枚听筒，看的人得先愣一下
         才知道哪个是开关。再点一次 / 点别处 / Esc / 滚聊天 / 换页都收。
         有一通在（含收成小窗）时点话筒照旧是「把这通电话叫回来」，不摊菜单——
         点了没反应是这一仓零容忍的一族。 */
      var callMenuDoc = null, callMenuKey = null;
      /* 收起用的 ×：比 XZ.icon.close（9 格）画大一圈（12 格），
         跟话筒那枚 15 格的图形放在同一列里才不显小。 */
      var CALL_X_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
      function closeCallMenu() {
        var menu = root.querySelector('#cxCallMenu');
        var btn = root.querySelector('[data-act="call"]');
        if (menu && !menu.hidden) {
          menu.hidden = true;
          if (btn) {
            btn.classList.remove('is-open');
            btn.setAttribute('aria-expanded', 'false');
            btn.setAttribute('aria-label', '通话');
            btn.innerHTML = I.phone;
          }
        }
        if (callMenuDoc) { document.removeEventListener('pointerdown', callMenuDoc, true); callMenuDoc = null; }
        if (callMenuKey) { document.removeEventListener('keydown', callMenuKey, true); callMenuKey = null; }
      }
      function openCallMenu() {
        var menu = root.querySelector('#cxCallMenu');
        var btn = root.querySelector('[data-act="call"]');
        if (!menu || !btn || !menu.hidden) return;
        menu.hidden = false;
        btn.classList.add('is-open');
        btn.setAttribute('aria-expanded', 'true');
        btn.setAttribute('aria-label', '收起通话菜单');
        btn.innerHTML = CALL_X_IC;
        /* 外面按一下＝收（按在菜单里、按在话筒上都不算外面：话筒那一下走它自己的开合） */
        callMenuDoc = function (e) {
          if (menu.contains(e.target) || btn.contains(e.target)) return;
          closeCallMenu();
        };
        document.addEventListener('pointerdown', callMenuDoc, true);
        callMenuKey = function (e) {
          if (e.key !== 'Escape') return;
          closeCallMenu();
          btn.focus();
        };
        document.addEventListener('keydown', callMenuKey, true);
      }
      (function () {
        var btn = root.querySelector('[data-act="call"]');
        var menu = root.querySelector('#cxCallMenu');
        if (!btn || !menu) return;
        btn.addEventListener('click', function () {
          if (XZ.isGroup()) return;   /* 群里没有通话，钮也已藏起，这道挡程序口 */
          if (XZ.callState && XZ.callState()) { closeCallMenu(); if (XZ.openCall) XZ.openCall(); return; }
          if (menu.hidden) openCallMenu(); else closeCallMenu();
        });
        menu.addEventListener('click', function (e) {
          var b = e.target && e.target.closest ? e.target.closest('[data-call]') : null;
          if (!b) return;
          var kind = b.getAttribute('data-call');
          closeCallMenu();
          if (XZ.openCall) XZ.openCall(kind);
        });
        /* 滚聊天（含贴底补底那一下）＝收走，别让一张菜单悬在半空 */
        var scroller = root.querySelector('#chatScroll');
        if (scroller) scroller.addEventListener('scroll', closeCallMenu, { passive: true });
      })();
      /* 触屏按住头像：在 touchstart 就把浏览器的手势接管掐掉。
         ⚠ 2026-11-24 红米 K80 APK 复报「长按头像后卡顿死机」：上一版只在
         contextmenu 上 preventDefault，可 Android WebView 的长按**选择态**
         在 contextmenu 之前就起来了（选区手柄＋放大镜），之后整页点什么都不响应。
         touchstart 非被动 preventDefault 是唯一在系统判定长按之前能拦下的位置。
         代价两样，都已在下面补上：
           ① 合成 click 不再派（短按改由顶栏 pointerup 自己开联系人主页）；
           ② 从这一枚起手不能再滚屏（它只有 60px，且本来就只接站内手势）。 */
      avaEl.addEventListener('touchstart', function (e) { e.preventDefault(); }, { passive: false });
      avaEl.addEventListener('click', function () {
        /* 触屏短按已在 pointerup 里开过（touchstart 被挡后多数 WebView 不会
           再补合成 click）；个别浏览器仍补一发时靠这个时间闸挡住，不开两次。 */
        if (Date.now() - avaTapAt < 700) return;
        if (XZ.openProfile) XZ.openProfile();
      });
      /* 点顶部昵称＝让对方继续说的唯一入口（开关关着＝点了没反应是「看着能点实则没反应」，
         所以 paintHero 已把手型与 title 一起摘了；这里再挡一道是防程序调用）。 */
      nameEl.addEventListener('click', function () {
        if (XZ.data.settings.csTriggerName === false) return;
        if (XZ.cxContinue) XZ.cxContinue();
      });
      root.querySelector('[data-act="sticker"]').addEventListener('click', toggleStickers);
      /* 抽字卡＝就地面板（2026-11-19 晚用户拍板）：聊天里开、聊天里用，
         点一张当场发出。本体是 view-profile 的 paneCards（XZ.cdPaneMount 挂载），
         这里只管壳的开合——别把面板实现复制进聊天页。 */
      root.querySelector('[data-act="cards"]').addEventListener('click', toggleCards);
      root.querySelector('[data-act="rp"]').addEventListener('click', toggleRp);
      root.querySelector('[data-act="gift"]').addEventListener('click', toggleGift);
      root.querySelector('[data-act="takeout"]').addEventListener('click', toggleTakeout);
      root.querySelector('[data-act="ask"]').addEventListener('click', toggleAsk);
      root.querySelector('[data-act="image"]').addEventListener('click', function () { hidePanels(); sendImage(); });
      root.querySelector('[data-act="voice"]').addEventListener('click', function () { hidePanels(); toggleRecord(); });
      root.querySelector('[data-act="rec-cancel"]').addEventListener('click', cancelRecord);
      root.querySelector('[data-act="rec-send"]').addEventListener('click', finishRecord);
      root.querySelector('[data-act="attach-clear"]').addEventListener('click', function () {
        attachList = [];
        renderAttach();
      });
      /* 点面板外面＝收面板（2026-11-20 用户报：表情包／抽字卡／礼物屋／红包／拍一拍
         打开后点聊天区、顶栏、屏幕别处都收不掉，只认抬头那枚「收起」，像卡住了）。
         底栏（.composer）里的点击不在此列：那几枚钮各有自己的开合逻辑，
         这里先收、那边再开就成了点一下闪一次；输入行、附件条与面板本身也都在底栏里。
         挂**捕获**（第三枚 true）：面板里点一下分组 chip 会立刻重画、把被点的节点换掉，
         等冒泡到这儿时 target 已经不在文档里，closest('.composer') 会失手＝把面板关掉。
         捕获这一刻节点还连着底栏，判断才作数。
         用 click、不是 pointerdown：长按消息那一套挂在 pointerdown 上，
         收面板跟它互不相干。 */
      root.addEventListener('click', function (e) {
        var open = ['#stkPanel', '#cdPanel', '#pokePanel', '#rpPanel', '#giftPanel', '#takeoutPanel'].some(function (sel) {
          var el = root.querySelector(sel);
          return el && !el.hidden;
        });
        if (!open) return;
        var t = e.target;
        if (t && t.closest && t.closest('.composer')) return;
        /* 点 TA 那枚头像本身是「开拍一拍」的入口（列表里的 click 代理先开面板）：
           这一下不能再当成「点别处」把它收掉。 */
        if (t && t.closest && t.closest('.msg .mav:not(.me)')) return;
        hidePanels();
      }, true);
      /* 换人、改资料都走左边抽屉（抽屉头部那一枚就是入口）：
         头部只负责显示，不挂控件。 */

      /* ---------- 发送键不收键盘（2026-11-22 红米 K80 APK 实测：点发送键盘自动收起） ----------
         病根：触屏点钮＝浏览器先把焦点从输入框挪到按钮上，输入框一 blur 键盘就收。
         修法是把「抢焦点」这道默认动作拦掉，输入框全程不 blur，键盘、光标、草稿都留着：
         · 触屏：touchstart/touchend preventDefault（会连带吞掉合成的 click），
           松手那一下就地发送——手指没蹭出去才算按（蹭出去＝想滚屏，不发）；
         · 鼠标：mousedown preventDefault（click 照发，仍走 click 那条路）；
         · click 兜底留给没被上面两条盖住的设备，350ms 去重防个别 WebView
           在已取消的触摸上仍补发合成 click 造成双发。
         :active 在 preventDefault 后不再生效，按压反馈手动画（.pressing，CSS 末尾 v97）。 */
      var sendBtn = root.querySelector('#cxSend');
      var lastBtnSend = 0;
      function sendOnce() {
        var now = Date.now();
        if (now - lastBtnSend < 350) return;
        lastBtnSend = now;
        send();
      }
      if (sendBtn) {
        sendBtn.addEventListener('mousedown', function (e) {
          e.preventDefault();   /* 不抢焦点＝输入框不 blur；click 照发 */
          sendBtn.classList.add('pressing');
          var un = function () {
            window.removeEventListener('mouseup', un, true);
            sendBtn.classList.remove('pressing');
          };
          window.addEventListener('mouseup', un, true);
        });
        var sMoved = false, sX = 0, sY = 0;
        sendBtn.addEventListener('touchstart', function (e) {
          e.preventDefault();   /* 焦点不被挪走＝键盘不收（连带吞掉合成 click） */
          var t = e.touches && e.touches[0];
          sMoved = false;
          if (t) { sX = t.clientX; sY = t.clientY; }
          sendBtn.classList.add('pressing');
        }, { passive: false });
        sendBtn.addEventListener('touchmove', function (e) {
          if (sMoved) return;
          var t = e.touches && e.touches[0];
          if (!t) return;
          if (Math.abs(t.clientX - sX) > 12 || Math.abs(t.clientY - sY) > 12) sMoved = true;
        }, { passive: true });
        sendBtn.addEventListener('touchend', function (e) {
          e.preventDefault();
          sendBtn.classList.remove('pressing');
          if (!sMoved) sendOnce();   /* 松手就发，微信同款手感 */
        }, { passive: false });
        sendBtn.addEventListener('touchcancel', function () {
          sMoved = true;   /* 手势被系统抢走＝不发 */
          sendBtn.classList.remove('pressing');
        });
        sendBtn.addEventListener('click', sendOnce);
      }
      /* 输入胶囊的空白处（左端圆钮与右端发送之间那一整条）点下去就该能写字：
         以前只有正中间那段 <input> 是活的，点它左右的留白毫无反应——
         胶囊越圆，这条留白越宽，看着像坏了。 */
      var rowEl = root.querySelector('.composer-row');
      if (rowEl) {
        rowEl.addEventListener('click', function (e) {
          if (e.target.closest('button')) return;
          var inp = root.querySelector('#cxInput');
          if (inp) inp.focus();
        });
      }
      /* 来信那一行可点：直达**那一封**（2026-11-18 照言字卡 openLetterByLid）。
         旧写法只把人扔到信箱列表，信多的时候还得自己找一遍；信被删过则说一句实话，
         不留「看着能点、点下去什么都没发生」的那一族。 */
      var chatListEl = root.querySelector('#chatList');
      if (chatListEl) {
        chatListEl.addEventListener('click', function (e) {
          /* 聊天页里点 TA 消息旁那枚头像＝打开拍一拍面板（2026-11-18 用户口径：
             「聊天页面点击联系人的头像，单击打开拍一拍」）。只认 TA 那枚——
             我自己那枚是 .mav.me，不在此列；顶栏 #cxAva 仍走联系人页，别动。
             只开不关：面板已经开着就什么都不做（点头像的意图是「拍他」，不是「收面板」）。 */
          var pkAva = e.target && e.target.closest ? e.target.closest('.msg .mav') : null;
          if (pkAva && !pkAva.classList.contains('me')) {
            /* 群里点的是某位成员（2026-11-21）：记下这一行的发言人，
               拍一拍面板与落下的那句都落在他身上（pokeSender）。单聊恒空串。 */
            pokeSender = '';
            if (XZ.isGroup()) {
              var pkMsg = pkAva.closest('.msg');
              var pkId = pkMsg ? (pkMsg.getAttribute('data-mid') || '') : '';
              if (pkId) {
                XZ.chat().msgs.forEach(function (x) {
                  if (x && x.id === pkId) pokeSender = x.sender || '';
                });
              }
            }
            var pp = root.querySelector('#pokePanel');
            if (pp && pp.hidden) togglePoke();
            return;
          }
          /* TA 撤回留底的点开/收起（2026-11-19）：只认挂了 data-rv 的 .revoke.rv 行，
             点一下展开灰显原气泡、再点收起；自己撤回的行没有 .rv，点不动。 */
          var rvLine = e.target && e.target.closest ? e.target.closest('.msg.sys.revoke.rv[data-rv]') : null;
          if (rvLine) { toggleRvPeek(rvLine); return; }
          /* 撤字卡的「撤回了 N 张字卡 ▾」（2026-11-19）：点开在气泡下面插一行
             灰显的撤件清单（逐张原文），再点收起（rv-peek 同一家折叠手法）。 */
          var crBtn = e.target && e.target.closest ? e.target.closest('[data-card-recall]') : null;
          if (crBtn) { toggleCardRecall(crBtn); return; }
          /* 战果卡「存图」：本机 canvas 画一张卡下载（不上传） */
          var bsBtn = e.target && e.target.closest ? e.target.closest('.bs-save') : null;
          if (bsBtn) {
            var bm = rpMsgById(bsBtn.getAttribute('data-bmid') || '');
            if (bm && bm.box) saveBoxSumCard(bm.box);
            return;
          }
          /* 周边卡底部的「我也去拆一枚」：直达抽周边整页（用户口径：
             聊天里只看得到 TA 拆的，想自己抽不知道点哪儿）。 */
          var boxGo = e.target && e.target.closest ? e.target.closest('[data-box-go]') : null;
          if (boxGo) { location.hash = '#/box'; return; }
          /* 点周边卡＝打开这一枚的详情层（大图/赏级/票号/说法 ＋ 存图） */
          var boxCard = e.target && e.target.closest ? e.target.closest('.box-card.tk-card') : null;
          if (boxCard) {
            var boxRow = boxCard.closest('.msg[data-mid]');
            var boxMsg = boxRow && rpMsgById(boxRow.getAttribute('data-mid') || '');
            if (boxMsg && boxMsg.box) openBoxDetail(boxMsg);
            return;
          }
          /* 抽字符那条（「X 抽到了字符「…」」）：点一下摊开详情（寓意/档位/谁抽的）。
             用户口径（2026-11-20）：「只是可以点击这条消息展开查看具体内容」。 */
          var glEl = e.target && e.target.closest ? e.target.closest('.msg.sys.glyph-sys') : null;
          if (glEl) {
            var gRow = glEl.closest('.msg[data-mid]');
            var gMid = gRow && gRow.getAttribute('data-mid');
            var gMsg = null, gMsgs = XZ.chat().msgs;
            for (var gi = gMsgs.length - 1; gi >= 0; gi--) {
              if (gMsgs[gi].id === gMid) { gMsg = gMsgs[gi]; break; }
            }
            if (gMsg && gMsg.glyph && XZ.openGlyphSheet) XZ.openGlyphSheet(gMsg.glyph);
            return;
          }
          var el = e.target && e.target.closest ? e.target.closest('.msg.sys[data-letter]') : null;
          if (!el) return;
          var id = el.getAttribute('data-letter');
          if (!id || !XZ.letterById || !XZ.letterById(id)) {
            XZ.toast('它可能已经被删掉了。');
            return;
          }
          XZ.pendingLetter = id;
          location.hash = '#/letter';
          /* 已经停在信箱页（点的是同一页上的旧指针）＝不会触发重挂，当场开 */
          if (XZ.openLetterById) { XZ.openLetterById(id); XZ.pendingLetter = ''; }
        });
      }

      /* ---------- 长按消息：复制 / 引用 / 撤回 / 删除（2026-11-18） ----------
         长按 500ms（红包卡那套 550ms 手势的同一族时序）浮出一枚小菜单，
         桌面右键同款。四项各有各的口径：
           复制＝有纯文本的消息才显示；
           引用＝所有消息都能被引（没字的落「[图片]」这类占位，用户口径：
                  「所有消息都要可以引用才对」）；
           撤回＝只认自己发的（微信口径），撤完原气泡变一行「你撤回了一条消息」；
           删除＝回复设置里「删除消息」打开了才出现（照 mochi：有损操作不默认给）。
         桌面上不动它时右键也开这枚菜单。 */
      var msgMenu = null, msgMenuDoc = null, msgMenuKey = null;
      var menuPressT = null, menuPressed = false, lpX = 0, lpY = 0;
      /* 引用条挂着的那笔（{from, text}）：发送时一次写定进 m.quote */
      var pendingQuote = null;
      var MENU_MS = 500, MENU_SLOP = 8;

      function closeMsgMenu() {
        if (msgMenu && msgMenu.parentNode) msgMenu.parentNode.removeChild(msgMenu);
        msgMenu = null;
        if (msgMenuDoc) {
          document.removeEventListener('pointerdown', msgMenuDoc, true);
          msgMenuDoc = null;
        }
        if (msgMenuKey) {
          document.removeEventListener('keydown', msgMenuKey, true);
          msgMenuKey = null;
        }
      }
      /* 菜单挂在 body 上：fixed 定位不被任何带 transform 的祖先改坐标系；
         换页时由 mount 的 cleanup 收走。定位贴着按住的那一条（我的靠右、TA 的靠左），
         上下夹在视口里——顶栏与底栏那一带不让它去。 */
      function openMsgMenu(m, row) {
        closeMsgMenu();
        /* 长按的 500ms 里 TA 来一条消息 → paintList 整表重建，pointerdown 时
           抓的 row 已 detach，getBoundingClientRect() 全 0，菜单被钉到左上角。
           按 msg id 找回现在这一行；找不到了（消息被撤回/删除）宁可不开。 */
        if (row && !row.isConnected) {
          var list = root.querySelector('#chatList');
          row = list ? list.querySelector('.msg[data-mid="' + (window.CSS && CSS.escape ? CSS.escape(m.id) : m.id) + '"]') : null;
        }
        if (!row || !row.isConnected) return;
        var its = menuItemsFor(m);
        if (!its.length) return;
        msgMenu = document.createElement('div');
        msgMenu.className = 'msg-menu';
        msgMenu.setAttribute('role', 'menu');
        its.forEach(function (it) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'mm-i';
          b.setAttribute('data-mm', it.act);
          b.innerHTML = it.icon + '<span>' + it.label + '</span>';
          b.addEventListener('click', function () {
            closeMsgMenu();
            doMsgAct(it.act, m);
          });
          msgMenu.appendChild(b);
        });
        document.body.appendChild(msgMenu);
        var r = row.getBoundingClientRect();
        var mw = msgMenu.offsetWidth, mh = msgMenu.offsetHeight;
        var vw = window.innerWidth, vh = window.innerHeight;
        var x = m.from === 'me' ? r.right - mw : r.left;
        x = Math.max(10, Math.min(x, vw - mw - 10));
        var y = r.top - mh - 8;
        if (y < 64) y = Math.min(r.bottom + 8, vh - mh - 10);
        y = Math.max(56, Math.min(y, vh - mh - 10));
        msgMenu.style.left = x + 'px';
        msgMenu.style.top = y + 'px';
        /* 外面按一下 / Esc＝收；列表滚动在下面另一处收 */
        msgMenuDoc = function (e) {
          if (msgMenu && !msgMenu.contains(e.target)) closeMsgMenu();
        };
        document.addEventListener('pointerdown', msgMenuDoc, true);
        msgMenuKey = function (e) {
          if (e.key === 'Escape') closeMsgMenu();
        };
        document.addEventListener('keydown', msgMenuKey, true);
      }

      /* 菜单四项的取舍 */
      function copyTextOf(m) {
        var k = m.kind;
        if (k === 'image' || k === 'voice' || k === 'poke' || k === 'revoke' || k === 'plinv') return '';
        /* 撤过字卡的那条：复制只给剩下的卡（撤掉的原文属 TA，别跟着复制走） */
        if (Array.isArray(m.cardRetracted) && m.cardRetracted.length && XZ.liveTextOf) {
          return XZ.liveTextOf(m) || '';
        }
        return m.text || '';
      }
      /* 引文口径：与 TA 自动引用（quotePayloadOf）同一把尺，文字原文、媒体占位。
         setQuote 已直接用 quotePayloadOf 取载荷（带图钥匙），这里保留给量具/别处读纯文本。 */
      function quoteTextOf(m) {
        return quotePayloadOf(m).text;
      }
      function menuItemsFor(m) {
        var its = [];
        if (copyTextOf(m)) its.push({ act: 'copy', label: '复制', icon: I.copy });
        its.push({ act: 'quote', label: '引用', icon: I.quote });
        if (m.from === 'me') its.push({ act: 'revoke', label: '撤回', icon: I.revoke });
        if (XZ.data.settings.msgDelete) its.push({ act: 'del', label: '删除', icon: I.trash });
        return its;
      }
      function doMsgAct(act, m) {
        if (act === 'copy') copyMsgText(m);
        else if (act === 'quote') setQuote(m);
        else if (act === 'revoke') revokeMsg(m);
        else if (act === 'del') deleteMsg(m);
      }
      /* 复制：剪贴板 API 优先；file:// 或老浏览器回落 execCommand，再不行说人话 */
      function legacyCopy(t) {
        try {
          var ta = document.createElement('textarea');
          ta.value = t;
          ta.style.cssText = 'position:fixed;left:-999px;top:0;opacity:0';
          document.body.appendChild(ta);
          ta.select();
          var ok = document.execCommand('copy');
          document.body.removeChild(ta);
          return ok;
        } catch (e) { return false; }
      }
      function copyMsgText(m) {
        /* 复制跟显示走（2026-11-21）：繁體模式下划选复制到手的是繁體，菜单「复制」也必须是繁體——
           引用（setQuote）走原文，那条要落进存档，一个字形都不许换。 */
        var t = XZ.lang.conv(copyTextOf(m));
        if (!t) return;
        var ok = function () { XZ.toast('已复制'); };
        var no = function () { XZ.toast('这台浏览器不让网页复制。'); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(t).then(ok, function () { if (legacyCopy(t)) ok(); else no(); });
        } else if (legacyCopy(t)) ok(); else no();
      }
      /* 引用（微信式）：输入框上方挂一条引用栏，发出去的那条带 m.quote；
         ✕ 或发完即清，切联系人也清（paintHero 里） */
      function setQuote(m) {
        /* 文字给原文、图给占位＋图片钥匙（同一把 quotePayloadOf，与 TA 自动引用同口径）
           群聊（2026-11-21）：sender 一并记下——引用块署的是成员名，不是整群。 */
        var p = quotePayloadOf(m);
        pendingQuote = { from: m.from, sender: m.sender || '', text: p.text, img: p.img || '', inline: p.inline || '' };
        paintQuoteBar();
        var inp = root.querySelector('#cxInput');
        if (inp) inp.focus();
      }
      /* 引用块抬头署谁（群聊 2026-11-21）：我的话＝我；群里带 sender 的＝成员名
         （活名优先，人没了快照兜底——memberName 一把尺）；其余＝这一位的名字。 */
      function quoteWho(q) {
        if (q.from === 'me') return XZ.meName() || '我';
        if (q.sender && XZ.isGroup()) return XZ.memberName(XZ.contactId(), q.sender);
        return XZ.contactName();
      }
      function paintQuoteBar() {
        var bar = root.querySelector('#quoteBar');
        if (!bar) return;
        if (!pendingQuote) { bar.hidden = true; bar.innerHTML = ''; return; }
        bar.hidden = false;
        bar.innerHTML =
          '<span class="qb-ic" aria-hidden="true">' + I.quote + '</span>' +
          '<span class="qb-txt">' + XZ.esc(quoteWho(pendingQuote)) +
          '：' + XZ.esc(pendingQuote.text) + '</span>' +
          '<button type="button" class="qb-x" aria-label="取消引用">' + (XZ.icon ? XZ.icon.close : '×') + '</button>';
        var x = bar.querySelector('.qb-x');
        if (x) x.addEventListener('click', function () { pendingQuote = null; paintQuoteBar(); });
      }

      /* ---------- 附件条（2026-11-19，言字卡 _attachList 同款） ----------
         表情包面板「插入」档点进来的图攒在这里，发送时跟文字**同一条气泡**寄出
         （图文并发）：一张写 m.media／m.inline，两张以上另写 m.imgs（与 ask 的
         optImgs、信件的 m.imgs 同一形）。条上每张缩略图有自己的 ×（单摘），
         右端「全部移除」。切联系人也该清（mount 卸载即清，闭包状态随页走）。 */
      var attachList = [];   /* [{k, in, big, cat, book}]：k＝idb 钥匙、in＝内联档、big＝图片大档 */
      function syncSendState() {
        var inp = root.querySelector('#cxInput');
        var has = (inp && inp.value.trim().length > 0) || attachList.length > 0;
        var btn = root.querySelector('#cxSend');
        if (btn) btn.classList.toggle('on', has);
        var row = root.querySelector('.composer-row');
        if (row) row.classList.toggle('has-text', has);
      }
      function renderAttach() {
        var bar = root.querySelector('#attachBar');
        if (!bar) return;
        bar.hidden = !attachList.length;
        var list = root.querySelector('#attachList');
        if (list) {
          list.innerHTML = attachList.map(function (it, i) {
            return '<span class="attach-item">' +
              '<img class="attach-thumb" alt="待发送的图"' +
              (it.in ? ' src="' + XZ.esc(it.in) + '"' : ' data-ak="' + XZ.esc(it.k || '') + '"') + '>' +
              '<button type="button" class="attach-x" data-ax="' + i + '" aria-label="移除这一张">×</button>' +
              '</span>';
          }).join('');
          /* 钥匙图的缩略图从本机取回来（内联档上面已当 src 直给了）。 */
          list.querySelectorAll('[data-ak]').forEach(function (img) {
            var k = img.getAttribute('data-ak');
            if (!k) return;
            XZ.media.url(k).then(function (u) { if (u) img.src = u; }).catch(function () {});
          });
          list.querySelectorAll('.attach-x').forEach(function (x) {
            x.addEventListener('click', function () {
              var i = Math.round(+(x.getAttribute('data-ax') || -1));
              if (i >= 0 && i < attachList.length) { attachList.splice(i, 1); renderAttach(); }
            });
          });
        }
        var tip = root.querySelector('#attachTip');
        if (tip) tip.textContent = attachList.length > 1
          ? '已插入 ' + attachList.length + ' 张，可继续挑；点「发送」跟文字一起发'
          : '已插入一张，可继续输入文字一起发';
        syncSendState();
      }
      function addAttach(it) {
        if (!it) return;
        attachList.push(it);
        renderAttach();
      }
      /* 撤回：原地改写那一条（from/t/id 留着），载荷全清。
         题卡的补答、红包的处置认的都是消息对象上的载荷，改写后自然找不到。
         改写本体在 core 的 XZ.revokeMsg（2026-11-19 抽出去共用）：
         TA 自动撤回（taMaybeRecall）走的是同一口，别在这里另写一份。 */
      function revokeMsg(m) {
        XZ.revokeMsg(m);
        XZ.touch();
      }
      /* 删除：站内确认框（清空聊天那一条路的单条版），splice 掉那一条 */
      function deleteMsg(m) {
        XZ.confirm({
          title: '删除这条消息？',
          body: '这一条会从聊天记录里消失，收不回来。',
          okText: '删除', danger: true
        }).then(function (yes) {
          if (!yes) return;
          var msgs = XZ.chat().msgs;
          for (var i = 0; i < msgs.length; i++) {
            if (msgs[i] === m) { msgs.splice(i, 1); break; }
          }
          XZ.touch();
        });
      }
      /* 命中可长按的那一行：system 通知行不挂 data-mid（没得操作）；
         待领取的红包卡有自己的手势（点击＝领取、长按 550ms＝退回），别抢。 */
      function msgRowOf(e) {
        if (!e.target || !e.target.closest) return null;
        var row = e.target.closest('.msg[data-mid]');
        if (!row) return null;
        var m = rpMsgById(row.getAttribute('data-mid') || '');
        if (!m) return null;
        if (e.target.closest('[data-rp]') && m.rp && (m.rp.status || 'pending') === 'pending') return null;
        return { m: m, row: row };
      }
      function clearMenuPress() {
        if (menuPressT) { clearTimeout(menuPressT); menuPressT = null; }
      }
      if (chatListEl) {
        chatListEl.addEventListener('pointerdown', function (e) {
          if (e.button && e.button !== 0) return;
          menuPressed = false;
          clearMenuPress();
          var hit = msgRowOf(e);
          if (!hit) return;
          lpX = e.clientX; lpY = e.clientY;
          menuPressT = setTimeout(function () {
            menuPressT = null;
            menuPressed = true;
            openMsgMenu(hit.m, hit.row);
          }, MENU_MS);
        });
        /* 手指蹭出去 8px（＝在滑动，不是在按住）就取消这一按 */
        chatListEl.addEventListener('pointermove', function (e) {
          if (!menuPressT) return;
          if (Math.abs(e.clientX - lpX) > MENU_SLOP || Math.abs(e.clientY - lpY) > MENU_SLOP) clearMenuPress();
        });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) {
          chatListEl.addEventListener(ev, clearMenuPress);
        });
        /* 桌面右键＝长按同款（右键之后没有 click，不用 menuPressed） */
        chatListEl.addEventListener('contextmenu', function (e) {
          var hit = msgRowOf(e);
          if (!hit) return;
          e.preventDefault();
          openMsgMenu(hit.m, hit.row);
        });
        /* 长按出过菜单之后的那一下 click 要吞掉：capture 层拦，
           不然 TA 的头像（拍一拍）、语音条（播放）会跟着被点响。 */
        chatListEl.addEventListener('click', function (e) {
          if (!menuPressed) return;
          menuPressed = false;
          e.preventDefault();
          e.stopPropagation();
        }, true);
        /* 列表一滚（长按中或菜单开着）都收掉：滚动的手不是在挑菜单。
           但程序化贴底（bottomNow 刚设过 scrollTop，比如 TA 回话落地）不算——
           那一刻把菜单收走，就成了「长按点了没反应」。 */
        var menuScroller = root.querySelector('#chatScroll');
        if (menuScroller) menuScroller.addEventListener('scroll', function () {
          if (Date.now() - menuScrollGuard < 250) return;
          clearMenuPress();
          closeMsgMenu();
        });
      }
      root.querySelector('#cxInput').addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send(); }
      });
      /* 有字才亮「发送」并换下话筒（.composer-row.has-text，css 画的显隐）；
          攒了附件也算「手里有东西」（2026-11-19）：附件条在的时候发送键得亮着。 */
      root.querySelector('#cxInput').addEventListener('input', syncSendState);

      /* ---------- 发送文字（或文字＋附件：图文并发，2026-11-19） ---------- */
      function send() {
        var inp = root.querySelector('#cxInput');
        if (!inp) return;
        var t = inp.value.trim();
        if (!t && !attachList.length) return;
        /* 引用条挂着的那笔随这一句一起寄出（m.quote，发送时一次写定） */
        var extra = pendingQuote ? { quote: pendingQuote } : null;
        pendingQuote = null;
        /* 附件攒着：文字与图**同一条气泡**寄出（kind:'image'，正文在 m.text）。
           第一张落 m.media/m.inline（旧读侧都认它），两张以上另写 m.imgs 全清单
           （与信件夹图同一形）。发出去的那几张也走【喜欢】的收纳口径。 */
        if (attachList.length) {
          var first = attachList[0];
          extra = Object.assign({}, extra || {}, {
            kind: 'image',
            imgKind: first.big ? 'image' : 'sticker',
            media: first.k || '',
            inline: first.in || ''
          });
          if (attachList.length > 1) {
            extra.imgs = attachList.map(function (it) { return { k: it.k || '', in: it.in || '' }; });
          }
          attachList.forEach(function (it) {
            if (it.k && it.cat) collectMine(it.cat, XZ.IDB_PREFIX + it.k, it.book);
          });
        }
        XZ.push('me', t, extra);
        paintQuoteBar();
        attachList = [];
        renderAttach();
        inp.value = '';
        /* 发出去的那一下：安卓上 8ms 轻震（XZ.haptic，其他平台自动跳过） */
        if (XZ.haptic) XZ.haptic(8);
        syncSendState();
        XZ.touch();
        reply(false);
        /* 发出去的那一下：输入栏轻轻一沉。 */
        var row = root.querySelector('.composer-row');
        if (row) {
          row.classList.add('sent');
          setTimeout(function () { row.classList.remove('sent'); }, 320);
        }
      }

      /* ---------- 底栏面板（礼物屋 / 表情包 / 拍一拍 / 红包 / 字卡抽屉） ----------
         两块面板共用一条规矩：同时只开一块；打开时挂在底栏最前面，
         把输入行与功能钮往下推——面板属于底栏，不是浮在屏幕外面的东西。
         开着的面板要把**自己那枚钮**点亮（.cx-nav button.on）：
         六枚图标全是「开合／就地把事办」：图片那枚（2026-11-20 起）也是插进
         附件条就地攒，不再跳出发送流程。 */
      function markNav(act, on) {
        var b = root.querySelector('.cx-nav [data-act="' + act + '"]');
        if (b) b.classList.toggle('on', !!on);
      }

      /* 面板顶上那枚把手：**长按打开着的面板 500ms 才现身**（2026-11-21 用户口径：
         「我只是单纯的打开功能，为什么出现这个」——跟着开面板一起冒出来的横杠
         没人看懂是干嘛的。常态不画，长按才请出来；请出来时带一枚写明用途的小签
         「拖动调整面板高度」，拖着上下改 --cx-panel-h。拖动只动现场（CSS 变量＋
         把手上的百分数），松手才落本机——顶栏滑杆同一条课（XZ.cxPanelSet）。 */
      var GRIP_LABEL = '拖动调整面板高度';
      var gripEl = root.querySelector('#cxPanelGrip');
      /* 调整态里请出把手（带写明用途的小签）；常态不画——长按底栏进调整态时才叫它 */
      function gripAdj() {
        if (!gripEl) return;
        gripEl.hidden = false;
        gripEl.classList.add('adj');
        var out = gripEl.querySelector('span');
        if (out) out.textContent = GRIP_LABEL;
      }
      function gripPaint(on) {
        if (!gripEl) return;
        gripEl.hidden = !on;
        if (!on) { gripEl.classList.remove('on'); gripEl.classList.remove('adj'); }
      }
      function revealPanel(p) {
        if (!p) return;
        p.hidden = false;
      }
      /* 出题面板自己收（ask.js 的 closePanel）时不会走 hidePanels，
         它派一发 xz:panel-hidden，这里把把手一并收掉。 */
      var onPanelHidden = function () { gripPaint(false); };
      document.addEventListener('xz:panel-hidden', onPanelHidden);
      if (gripEl) {
        var gripDragged = false;    /* 拖过之后的那一下 click 不算「点横杠收掉它」 */
        gripEl.addEventListener('pointerdown', function (e) {
          if (e.button && e.button !== 0) return;
          e.preventDefault();
          gripDragged = false;      /* 上一次拖完没收到的 click 不留给这一次（防「点了没反应」） */
          var startY = e.clientY, base = XZ.cxPanelH(), val = base, moved = false;
          var out = gripEl.querySelector('span');
          gripEl.classList.add('on');
          if (out) out.textContent = val + '%';
          var move = function (ev) {
            var dy = startY - ev.clientY;
            if (!moved && Math.abs(dy) < 3) return;
            moved = true;
            val = XZ.cxPanelClamp(base + dy / (window.innerHeight || 1) * 100);
            XZ.cxPanelApply(val);
            if (out) out.textContent = val + '%';
          };
          var up = function () {
            window.removeEventListener('pointermove', move, true);
            window.removeEventListener('pointerup', up, true);
            window.removeEventListener('pointercancel', up, true);
            gripEl.classList.remove('on');
            /* 调整态还挂着：小签从百分数回到「拖动调整面板高度」那句 */
            if (gripEl.classList.contains('adj') && out) out.textContent = GRIP_LABEL;
            if (moved) { gripDragged = true; XZ.cxPanelSet(val); }
          };
          window.addEventListener('pointermove', move, true);
          window.addEventListener('pointerup', up, true);
          window.addEventListener('pointercancel', up, true);
        });
        /* 点一下横杠（没拖）＝把调整态收掉；拖完松手派出的那一下 click 放行 */
        gripEl.addEventListener('click', function () {
          if (gripDragged) { gripDragged = false; return; }
          gripPaint(false);
        });
      }

      /* ---------- 底栏调整态（2026-11-21）：长按底栏 → 屏底浮一条「面板高度」滑杆 ----------
         用户口径：「长按底部栏……要能打开可以调整功能页面长度的页面」。只请出那条横杠
         不够——没开面板时拖了也看不见效果，所以长按底栏进的是一个真正的调整态：
         屏底一条 .cx-panadj（复用 .cx-topadj 那副形制：滑杆＋读数＋回到默认/好了），
         拉杆当场改六块面板共同上限（input 只动现场，change 才落账，音量杆同一条课）。
         没开面板时顺手摊表情包面板当预览（panAdjAuto 记号，收工时一并收回）。
         触发面＝整个 .composer（面板、输入行、功能钮那排都算「底栏」），输入框不接
         （选词是浏览器自己的长按语义）。长按过后的那一下 click 在 capture 层吞掉
         （topAdj 同款）：字卡抽屉、表情包都是「点卡即发」，长按完松手不能算「点」。
         触屏长按会在 ~500ms 冒出浏览器自己的 contextmenu、还可能派 pointercancel 把
         计时掐掉——所以非输入区的 contextmenu 一律挡（输入框留着粘贴/选词菜单）。 */
      var panAdj = null, panAdjDoc = null, panAdjAuto = false;
      var barPressT = null, barPX = 0, barPY = 0, barPressed = false;
      function panRead(v) { return v + '% · 约 ' + Math.round((window.innerHeight || 0) * v / 100) + 'px'; }
      function panAdjSync(v) {
        XZ.cxPanelApply(v);
        if (panAdj) {
          var s = panAdj.querySelector('input');
          if (s && Number(s.value) !== v) s.value = v;
          var o = panAdj.querySelector('.cx-topadj-val');
          if (o) o.textContent = panRead(v);
        }
      }
      function clearBarPress() { if (barPressT) { clearTimeout(barPressT); barPressT = null; } }
      function closePanAdj() {
        if (panAdj && panAdj.parentNode) panAdj.parentNode.removeChild(panAdj);
        panAdj = null;
        if (panAdjDoc) {
          document.removeEventListener('keydown', panAdjDoc, true);
          panAdjDoc = null;
        }
        gripPaint(false);
        /* 预览面板是我们自己摊开的才收回；用户中途自己开的别动 */
        if (panAdjAuto) {
          panAdjAuto = false;
          var sp = root.querySelector('#stkPanel');
          var othersOpen = ['#cdPanel', '#pokePanel', '#rpPanel', '#giftPanel', '#takeoutPanel', '#askPanel'].some(function (sel) {
            var el = root.querySelector(sel); return el && !el.hidden;
          });
          if (sp && !sp.hidden && !othersOpen) hidePanels();
        }
      }
      function openPanAdj() {
        if (panAdj) return;   /* 已经开着：再长按不重来 */
        if (topAdj) closeTopAdj();   /* 两条调整条不叠着放（同槽同 z） */
        var cur = XZ.cxPanelH();
        panAdj = document.createElement('div');
        /* 复用 .cx-topadj 那副形制（滑杆面孔、读数、按钮排全同一套），只多一枚 .cx-panadj 记号 */
        panAdj.className = 'cx-topadj cx-panadj';
        panAdj.innerHTML =
          '<div class="cx-topadj-row">' +
          '<span class="cx-topadj-k">面板高度</span>' +
          '<input type="range" min="' + (XZ.cxPanelMin || 24) + '" max="' + (XZ.cxPanelMax || 80) + '" step="1" value="' + cur + '" aria-label="底栏面板高度">' +
          '<span class="cx-topadj-val">' + panRead(cur) + '</span>' +
          '</div>' +
          '<div class="cx-topadj-btns">' +
          '<button type="button" class="pbtn ghost" data-a="pad-reset">回到默认</button>' +
          '<button type="button" class="pbtn" data-a="pad-done">好了</button>' +
          '</div>';
        document.body.appendChild(panAdj);
        panAdj.addEventListener('input', function (e) {
          if (e.target && e.target.tagName === 'INPUT') panAdjSync(XZ.cxPanelClamp(e.target.value));
        });
        panAdj.addEventListener('change', function (e) {
          if (e.target && e.target.tagName === 'INPUT') XZ.cxPanelSet(e.target.value);
        });
        panAdj.addEventListener('click', function (e) {
          var b = e.target && e.target.closest ? e.target.closest('button') : null;
          if (!b) return;
          var act = b.getAttribute('data-a');
          if (act === 'pad-reset') { XZ.cxPanelSet(XZ.cxPanelDef || 48); panAdjSync(XZ.cxPanelH()); }
          else if (act === 'pad-done') closePanAdj();
        });
        panAdjDoc = function (e) {
          if (e.key !== 'Escape') return;
          if (msgMenu || document.querySelector('.ov, .drawer-ov')) return;
          closePanAdj();
        };
        document.addEventListener('keydown', panAdjDoc, true);
        /* 没开面板＝拖了也看不见：摊表情包面板当预览（收工时按记号收回） */
        var anyOpen = ['#stkPanel', '#cdPanel', '#pokePanel', '#rpPanel', '#giftPanel', '#takeoutPanel', '#askPanel'].some(function (sel) {
          var el = root.querySelector(sel); return el && !el.hidden;
        });
        if (!anyOpen) { panAdjAuto = true; toggleStickers(); }
        gripAdj();
        if (XZ.toast) XZ.toast('拖杆调面板高度，点「好了」收工');
      }
      /* 触发面＝整个底栏（.composer）：长按 500ms 进调整态（msgMenu／topAdj 同族时序），
         8px slop 内手蹭不算（在滚内容不是在按）。 */
      var barEl = root.querySelector('.composer');
      if (barEl) {
        barEl.addEventListener('pointerdown', function (e) {
          clearBarPress();
          barPressed = false;
          if (e.button && e.button !== 0) return;
          if (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
          barPX = e.clientX; barPY = e.clientY;
          barPressT = setTimeout(function () {
            barPressT = null;
            barPressed = true;
            openPanAdj();
            if (XZ.haptic) XZ.haptic(8);
          }, 500);
        });
        barEl.addEventListener('pointermove', function (e) {
          if (!barPressT) return;
          if (Math.abs(e.clientX - barPX) > 8 || Math.abs(e.clientY - barPY) > 8) clearBarPress();
        });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) {
          barEl.addEventListener(ev, clearBarPress);
        });
        /* 长按成的那一下 click 一律吞（capture 层，topAdj 同款） */
        barEl.addEventListener('click', function (e) {
          if (!barPressed) return;
          barPressed = false;
          e.preventDefault();
          e.stopPropagation();
        }, true);
        /* 触屏长按 ~500ms 会冒原生 contextmenu（还会派 pointercancel 掐掉计时）：
           底栏里非输入区一律挡，输入框留着粘贴/选词菜单。 */
        barEl.addEventListener('contextmenu', function (e) {
          if (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
          e.preventDefault();
        });
      }

      function hidePanels() {
        ['#stkPanel', '#cdPanel', '#pokePanel', '#rpPanel', '#giftPanel', '#takeoutPanel', '#askPanel'].forEach(function (sel) {
          var el = root.querySelector(sel);
          if (!el) return;
          el.hidden = true;
          el.innerHTML = '';
        });
        gripPaint(false);
        markNav('sticker', false);
        markNav('cards', false);
        markNav('rp', false);
        markNav('gift', false);
        markNav('takeout', false);
        markNav('ask', false);
      }

      /* ---------- 图片（2026-11-20 定稿，言字卡 #chatImageBtn 同款） ----------
         + 号＝「插入」不是「直发」：挑图（可多选）全进输入栏上方的附件条，
         跟文字攒成**一条消息**点「发送」才寄出。以前「输入栏空着就当场单独发一张」
         的口径作废——用户要的是言字卡那套「先插入、后发送」。 */
      function sendImage() {
        XZ.media.pickImages(function (rs) {
          (rs || []).forEach(function (r) {
            addAttach({ k: r.key || '', in: r.inline || '', big: true, cat: '图片', book: 'public' });
          });
          /* 插完把焦点还给输入栏：接着打字就是图文一条。 */
          var inp = root.querySelector('#cxInput');
          if (inp) inp.focus();
        }, function (err) {
          XZ.toast((err && err.message) || '这张图读不出来');
        });
      }

      /* ---------- 语音 ---------- */
      function toggleRecord() {
        if (recording === 'recording') { finishRecord(); return; }
        if (!XZ.media.canRecord()) {
          XZ.toast('这台设备没给麦克风权限，或者浏览器不支持录音。');
          return;
        }
        var box = root.querySelector('#cxRec');
        box.hidden = false;
        recording = 'recording';
        recSec = 0;
        XZ.media.startRecord(function (sec) {
          recSec = sec;
          var t = root.querySelector('#cxRecTime');
          if (t) t.textContent = sec.toFixed(1) + '"';
        }, function (blob, dur) {
          var box2 = root.querySelector('#cxRec');
          if (box2) box2.hidden = true;
          recording = null;
          XZ.media.put(XZ.media.keyOf('voice'), blob).then(function (key) {
            XZ.push('me', '', { kind: 'voice', media: key, dur: Math.round(dur * 10) / 10 });
            if (XZ.haptic) XZ.haptic(8);
            XZ.touch();
            reply(true);
          }).catch(function () {
            XZ.toast('本机存不下这段语音。');
          });
        }, function (err) {
          var b = root.querySelector('#cxRec');
          if (b) b.hidden = true;
          recording = null;
          XZ.toast((err && err.message) || '麦克风没打开');
        });
      }

      function cancelRecord() {
        XZ.media.cancelRecord();
        var box = root.querySelector('#cxRec');
        if (box) box.hidden = true;
        recording = null;
      }

      function finishRecord() {
        if (recording !== 'recording') return;
        XZ.media.stopRecord();
      }

      /* ---------- 消息列表 ---------- */
      function bottom() {
        if (!follow) return;
        bottomNow();
        /* 图片、字体落位常常在下一帧才把 scrollHeight 撑开，补一次；
           真机的键盘收起动画是连续好几帧的布局变化，RO 兜大变化、这里兜收尾——补三帧。 */
        var n = 0;
        (function retry() {
          if (++n > 3) return;
          requestAnimationFrame(function () { if (follow) { bottomNow(); retry(); } });
        })();
      }

      /* 已画在列表里的每一项签名。
         以前发一条要连带把全部气泡的 innerHTML 重写两遍（自己一条 + TA 的
         「正在输入」），有图的那几条每张都重新取一次 blob URL，肉眼就是闪。
         现在只要确认「老样子是新的前缀」，就只在末尾追加新气泡。 */
      var renderedKeys = [], renderedCtx = '';
      /* 渲染窗口的起点：默认 -120＝最近 120 条（红线 #10 的增量口径）。
         搜索面板跳到一条更早的消息时，起点往前挪到它跟前（再留 30 条上下文），
         下一次 paintList 整表重画；换一位、重新进页时回到 -120。 */
      var listFrom = -120;

      function msgKey(m) {
        /* 题卡作答改的是同一条消息：签名必须跟着变，才不会把旧卡留在屏上。
            红包卡同理：领取/退回/过期改的是 m.rp，不进签名的话状态永远停在「待领取」。
            quote（长按菜单的「引用」）在发送时一次写定，进签名只为保险。
            imgs（图文并发的多图清单，2026-11-19）同族——红线 #10。
            cardRetracted（撤字卡的下标，2026-11-19）同族：撤掉几张就得当场重画。
            sender（群聊署名，2026-11-21）同族：同一轮换人重发时旧气泡得跟着换脸。 */
        return [m.id, m.from, m.sender || '', m.kind, m.t, m.text, m.media, m.inline,
          m.imgs ? JSON.stringify(m.imgs) : '',
          m.ask ? JSON.stringify(m.ask) : '',
          m.divine ? JSON.stringify(m.divine) : '',
          m.rp ? JSON.stringify(m.rp) : '',
          m.gift ? JSON.stringify(m.gift) : '',
          m.takeout ? JSON.stringify(m.takeout) : '',
          m.plinv ? JSON.stringify(m.plinv) : '',
          m.glyph ? JSON.stringify(m.glyph) : '',
          m.box ? JSON.stringify(m.box) : '',
          m.shop ? JSON.stringify(m.shop) : '',
          m.junk ? JSON.stringify(m.junk) : '',
          m.cardRetracted ? JSON.stringify(m.cardRetracted) : '',

          m.quote ? JSON.stringify(m.quote) : ''].join('|');
      }

      /* system 行的称呼（2026-11-18 用户报：「红包消息还是 TA」）。
         这些行是**我们自己写的文案**（到账／领取／退回／通话／信箱指针），不是用户敲的字，
         所以进 DOM 这一刻按当前这一位的称呼换词（她／他／TA）。
         为什么不能只靠 XZ.taPaint：它把整片 `.msg` 划成正文，一个字都不许换，
         而 system 行恰好就落在 `.msg` 里 —— 于是卡的抬头换了、底下那行回执永远是 TA。
         为什么不能整体丢给 XZ.ta：行里嵌着联系人名字，名字里带「他／她」会被改掉，
         所以先按名字劈开，只换名字之外的那几段。 */
      function sysLine(m) {
        var t = (m && m.text) || '';
        var cid = XZ.contactId();
        var nm = XZ.contactName();
        if (!nm || t.indexOf(nm) < 0) return XZ.ta(t, cid);
        return t.split(nm).map(function (seg) { return XZ.ta(seg, cid); }).join(nm);
      }

      function listItems(msgs) {
        var items = [], prevDay = '';
        /* 2026-11-21 撤回：消息行不再带表情徽/小注（用户「莫名其妙的设计」），表情只在通话舞台那一处 */

        if (!msgs.length) {
          items.push({ k: 'empty', h: '<div class="sheet-empty chat-empty">' +
            '<p class="se-txt">纸是新的。</p>' +
            '<span class="se-hint">' + (XZ.isGroup() ? '先说一句，群里会有人从字卡库里挑话回你' : '先说一句，TA 会从字卡库里挑话回你') + '</span>' +
            '</div>' });
        }

        msgs.forEach(function (m) {
          var d = new Date(m.t).toDateString();
          if (d !== prevDay) {
            items.push({ k: 'day:' + d, h: '<div class="chat-day"><span>' + XZ.chatDayLabel(m.t) + '</span></div>' });
            prevDay = d;
          }
          if (m.from === 'system') {
            /* 带 letter 的那一行是「信箱来信」的指针（XZ.mailDeliver 写的）：
               挂 data-letter 给列表的点击代理认，点它就去信箱看那一封。
               其余 system 行（字卡库空着之类）保持原样，不可点。 */
            items.push({
              k: msgKey(m),
              /* data-smid：给「搜索聊天记录」定位用（这行不进长按菜单，
                 所以不能用 data-mid——msgRowOf 认的是它）。 */
              h: '<div class="msg sys' + (m.letter ? ' sys-letter' : '') + '"' +
                ' data-smid="' + XZ.esc(m.id) + '"' +
                (m.letter ? ' data-letter="' + XZ.esc(m.letter) + '"' : '') + '>' +
                '<span>' + XZ.esc(sysLine(m)) + '</span></div>'
            });
            return;
          }
          /* 撤回（长按菜单，2026-11-18）＝居中的系统一行：原气泡消失，原地留一句
             「你撤回了一条消息」（只能撤自己发的，微信口径）。文案渲染时现拼
             （pokeText 同手法）。撤回后的记录 kind='revoke'、无正文，
             原文留底在 m.recall（XZ.revokeMsg 写的）。
             2026-11-19 起 TA 撤回的那行**可以点开看**（用户口径）：虚线下划线
             （sys-letter 同族）认得出能点，点一下在底下灰显那条原气泡，再点收起。
             自己撤回的不可点——自己写的话自己知道；留底之前撤的（老记录）没有
             m.recall，也不可点，不做「看着能点、点下去什么都没有」的那一族。 */
          if (m.kind === 'revoke') {
            var rv = m.from !== 'me' && recallPeekable(m);
            /* 属性用 data-rv 不用 data-mid：msgRowOf 认 .msg[data-mid]，
               挂上去的话长按/右键这行会浮出长按菜单（旧版没有的行为）。 */
            items.push({ k: msgKey(m), h: '<div class="msg sys revoke' + (rv ? ' rv' : '') + '"' +
              ' data-smid="' + XZ.esc(m.id) + '"' +
              (rv ? ' data-rv="' + XZ.esc(m.id) + '"' : '') +
              '><span>' + XZ.esc(revokeText(m)) + '</span></div>' });
            return;
          }
          /* 拍一拍＝居中的系统一行（与言字卡同口径）：不发成气泡、不占某一边，
             也不带头像与时间戳——它说的是「谁拍了谁」，不是一句对话。
             只留一句话，**不挂矢量图标**（用户 2026-11-17：这一行不用显示那只手）。
             记录里仍留 kind:'poke'（导入导出与列表摘要还认这一格），只是画法换了。 */
          if (m.kind === 'poke') {
            items.push({ k: msgKey(m), h: '<div class="msg sys poke" data-mid="' + XZ.esc(m.id) + '"><span>' + XZ.esc(pokeText(m)) + '</span></div>' });
            return;
          }
          /* 礼物＝递过去的一张便笺（2026-11-21 重设，用户：「跟 mochi 太像了，要序字卡自己的」）。
             ⚠ 旧版是照 mochi 的票根骨架：卡头「礼物｜待领取｜¥xx」＋ 居中大 emoji ＋ 卡尾虚线。
               那一套跟红包卡同一家纸，等于两件事都像 mochi——整张退场，别再照着拼回来。
             现在的物件＝一张便笺，用的是站里自己四样东西：
               ① 贴纸：emoji 直接贴在纸上（转 -5°，不铺底块——贴纸就是贴纸）；
               ② 稿纸：留言写在两道横线上（写信页 .lt-paper 同一条线，26px 周期）；
               ③ 落款：谁给的＋日期，楷体右沉（信纸落款同族）；
               ④ 蜡印：落款末尾一枚细圆印，**未收盖「赠」、收下盖「收」**——印是这站唯一的
                  状态记号（与信纸的寄／收同一副印），不靠色、不靠胶囊。
             状态另在右上角一行小字说清（待她收／她已收／待你收），那是读屏与眼前都要的一条实话。
             价格退到落款行左端、楷体小字（0 元写「心意」）：便笺上是一句手写的价，不是回执的 mono 数字。
             TA 领取后补的话接着这张纸往下写（.gift-reps，同一条稿纸线，谁说的写在行首）。
             我送出 → TA 3~8 秒必领（XZ.giftRespond）；TA 回一件 → 我点卡领取（XZ.giftClaim）。
             老档 m.gift 没有 status 的按已收渲染——「送出即成立」那一版的旧卡零迁移。
             ⚠ 只认带 m.gift 数据的卡片消息——联系人页心意柜手记的那批
             kind:'gift' 只有正文（「送出一件礼物：…」），
             走下面的普通气泡，别把它们画成空卡。 */
          if (m.kind === 'gift' && m.gift) {
            var gft = m.gift || {};
            var gFen = Math.round(gft.fen || 0);
            var gSt = gft.status || 'received';
            var gPend = gSt === 'pending';
            var gWord = XZ.taWord();
            var gStTxt = gPend
              ? (m.from === 'me' ? '待' + gWord + '收' : '待你收')
              : (m.from === 'me' ? gWord + '已收' : '已收');
            /* 落款日期走「月.日」——楷体里「11.21」像手写的，不像 dayLabel 那把标尺 */
            var gT = new Date(m.t || Date.now());
            var gDay = (gT.getMonth() + 1) + '.' + ('0' + gT.getDate()).slice(-2);
            var gWho = m.from === 'me' ? (XZ.meName() || '我') : XZ.contactName();
            var gReps = (gft.reps || []).map(function (r) {
              return '<div class="gift-rep"><span class="gift-rep-who">' +
                (r.who === 'ta' ? XZ.esc(XZ.contactName()) : XZ.esc(XZ.meName() || '我')) +
                '：</span>' + XZ.esc(r.text || '') + '</div>';
            }).join('');
            items.push({ k: msgKey(m),
              h: '<div class="msg gift" data-mid="' + XZ.esc(m.id) + '"><div class="gift-card' +
                (gPend ? ' pend' : ' opened') + '" data-gift="' + XZ.esc(m.id) + '">' +
                '<div class="gift-note">' +
                '<div class="gift-top">' +
                '<span class="gift-stk">' + XZ.esc(gft.emoji || '🎁') + '</span>' +
                '<span class="gift-name">' + XZ.esc(gft.name || '礼物') + '</span>' +
                '<span class="gift-state">' + XZ.esc(gStTxt) + '</span></div>' +
                '<div class="gift-wishwrap"><p class="gift-wish">' +
                XZ.esc(gft.wish || '') + '</p></div>' +
                '<div class="gift-ft">' +
                '<span class="gift-price">' + (gFen > 0 ? XZ.rpFen(gFen) : '心意') + '</span>' +
                '<span class="gift-sign">' + XZ.esc(gWho) + ' · ' + gDay + '</span>' +
                '<span class="gift-seal" aria-hidden="true">' + (gPend ? '赠' : '收') + '</span></div>' +
                '</div>' +
                (gReps ? '<div class="gift-reps">' + gReps + '</div>' : '') +
                '</div></div>' });
            return;
          }
          /* 外卖＝一张送到手上时还捏着的小票（2026-11-22）。
             跟礼物便笺、红包题签、问答卡匣各是一件东西：小票的语汇是**条目、合计、时刻**。
             三件东西是这张卡独有的：
               ① 三节点进度轨（接单—路上—送到）：外卖跟礼物不一样的地方就在「等它到」；
               ② 条目行＋合计（mono 数字、tabular-nums），备注走楷体一句；
               ③ 一枚**方印**「送 / 到」——圆的蜡印是礼物的，方章是这张单自己的记号。
             全灰阶：这张卡没有「状态色」这回事，深浅与本子的印泥说话。
             卡不可点（没有领取这回事）；长按菜单照常，m.text 存店名与菜名供复制/导出。
             状态与时刻在 m.takeout 里，core 的 takeoutSettle 改它、msgKey 跟着重画。 */
          if (m.kind === 'takeout' && m.takeout) {
            var wmc = m.takeout;
            var wSt = wmc.status || 'placed';
            var wArrived = wSt === 'arrived';
            var wStep = wArrived ? 2 : (wSt === 'onway' ? 1 : 0);
            var wStTxt = wSt === 'accepted' ? '商家已接单'
              : wSt === 'onway' ? '骑手在路上'
              : wArrived ? '已送达' : '商家接单中';
            var wT = new Date(wArrived ? (wmc.arrivedAt || Date.now())
              : ((wmc.stepAt && wmc.stepAt[2]) || Date.now()));
            var wHM = ('0' + wT.getHours()).slice(-2) + ':' + ('0' + wT.getMinutes()).slice(-2);
            var wEta = wArrived ? (wHM + ' 送达') : ('约 ' + wHM + ' 送到');
            var wSign = new Date(wmc.placedAt || m.t);
            var wDay = (wSign.getMonth() + 1) + '.' + ('0' + wSign.getDate()).slice(-2);
            var wWho = m.from === 'me' ? (XZ.meName() || '我') : XZ.contactName();
            var wLabels = ['接单', '路上', '送到'];
            var wRail = '';
            for (var wi = 0; wi < 3; wi++) {
              if (wi) wRail += '<span class="wm-line' + (wi <= wStep ? ' on' : '') + '"></span>';
              wRail += '<span class="wm-node' + (wi <= wStep ? ' on' : '') +
                (wi === wStep && !wArrived ? ' now' : '') + '"><i></i><b>' + wLabels[wi] + '</b></span>';
            }
            var wRows = (wmc.items || []).map(function (it) {
              var q = Math.max(1, Math.round(it.qty || 1));
              return '<div class="wm-row"><span class="wm-nm">' + XZ.esc(it.name || '一份外卖') + '</span>' +
                '<span class="wm-qt">×' + q + '</span>' +
                '<span class="wm-pr">' + XZ.rpFen((it.fen || 0) * q) + '</span></div>';
            }).join('');
            items.push({ k: msgKey(m),
              h: '<div class="msg takeout" data-mid="' + XZ.esc(m.id) + '"><div class="wm-card" data-st="' + wSt + '">' +
                '<div class="wm-hd"><span class="wm-lbl">外卖</span>' +
                '<span class="wm-st">' + XZ.esc(wStTxt) + '</span></div>' +
                '<div class="wm-shop">' + XZ.esc(wmc.shop || '外卖') + '</div>' +
                '<div class="wm-eta">' + XZ.esc(wEta) + '</div>' +
                '<div class="wm-rail">' + wRail + '</div>' +
                '<div class="wm-lines">' + wRows + '</div>' +
                '<div class="wm-total"><span>合计</span><b>' + XZ.rpFen(wmc.fen || 0) + '</b></div>' +
                (wmc.note ? '<p class="wm-note">' + XZ.esc(wmc.note) + '</p>' : '') +
                '<div class="wm-ft">' +
                '<span class="wm-addr">' + XZ.esc(wmc.to === 'me' ? '送到你这边' : '送到' + XZ.taWord() + '那边') + '</span>' +
                '<span class="wm-sign">' + XZ.esc(wWho) + ' · ' + wDay + '</span>' +
                '<span class="wm-seal" aria-hidden="true">' + (wArrived ? '到' : '送') + '</span>' +
                '</div></div></div>' });
            return;
          }
          /* 红包＝居中一张窄卡（2026-11-18 二改，用户圈图之后重排）。
             结构三区，两条线把它们分开：卡头（宋体「红包」＋状态／下缘实线）→
             卡身（金额居中、留言在下）→ 卡尾（谁发出／上缘虚线，像票根的撕线）。
             ⚠ 原稿右下角那枚绝对定位的圆印（封／启／退）已撤：
               用户圈着它问「这是什么东西」——28px 细描边圆圈 + 一个字，
               既像按钮又解释不了自己。状态改由卡头那行字说清，不靠记号。
             ⚠ 金额的「¥」与「元」必须分开排（数字 mono 一档、两枚单位小一号），
               别再拼成「87.73 元」一整串——那是回执，不是卡片。
             状态四档与手势不变：我发的与 TA 发的靠 data-side 分流（点击领取只认 TA 发的）。 */
          if (m.kind === 'rp') {
            var rp = m.rp || {};
            var rpSt = rp.status || 'pending';
            var rpOpened = rpSt === 'received';
            var rpDead = rpSt === 'expired' || rpSt === 'returned';
            var rpSide = m.from === 'me' ? 'out' : 'in';
            var rpWord = XZ.taWord();
            var rpStTxt = rpOpened ? (rpSide === 'out' ? rpWord + '已领取' : '已领取')
              : rpDead ? (rpSt === 'expired' ? '已过期 · 退回' : '已退回')
              : (rpSide === 'out' ? '待' + rpWord + '领取' : '待领取');
            var rpFen = Math.round(rp.fen || 0);
            var rpAmt = rpFen > 0
              ? '<span class="rp-cur">¥</span>' + XZ.rpFixed(rpFen) + '<span class="rp-unit">元</span>'
              : '<span class="rp-noamt">心意红包</span>';
            /* 封面只占一扇画窗（v91），老档 cover:1 回落 rp-cover-<side>。 */
            var rpHasArt = !!(rp.coverRef || rp.cover);
            /* 2026-11-21 用户：「发出来的卡片 UI 和 mochi 太像」——票根骨架整张退场。
               改成站里的**题签短笺**：左边一道竖题签写「红包」；右边
               状态 → 金额＋中文大写 → 留言写在稿纸线上 → 落款（我 发出 · 月.日）。
               ⚠ **卡上不盖印**（2026-11-21 用户：「为什么红包里还要显示【封】，莫名其妙的设计」）：
                 状态只说一次，就在右上角那行小字；再盖一枚「封／启／退」＝同一件事说两遍，
                 而且那枚圆印从 2026-11-19 起就被问过「这是什么东西」。别加回来。
                 （礼物卡那枚 赠/收 是另一页的口径，别顺手一起改。） */
            var rpD = new Date(rp.ts || Date.now());
            var rpDay = (rpD.getMonth() + 1) + '.' + ('0' + rpD.getDate()).slice(-2);
            items.push({ k: msgKey(m),
              h: '<div class="msg rp" data-mid="' + XZ.esc(m.id) + '"><div class="rp-card' +
                (rpOpened || rpDead ? '' : ' pend') + (rpOpened ? ' opened' : '') + (rpDead ? ' expired' : '') + '"' +
                ' data-rp="' + XZ.esc(m.id) + '" data-side="' + rpSide + '"' +
                (rp.cover ? ' data-cover="' + rpSide + '"' : '') +
                (rp.coverRef ? ' data-cover-ref="' + XZ.esc(rp.coverRef) + '"' : '') + '>' +
                '<span class="rp-spine" aria-hidden="true">红包</span>' +
                '<div class="rp-note">' +
                '<div class="rp-top"><span class="rp-state">' + rpStTxt + '</span></div>' +
                (rpHasArt ? '<div class="rp-art" hidden></div>' : '') +
                /* ⚠ 金额类名是 rp-amtv，不是 rp-amt——后者是红包面板金额 chips 的类，
                   撞上后白胶囊/圆角会糊到卡片金额上（2026-11-18 用户报的「蓝虚线」一轮连带抓出）。 */
                '<div class="rp-amtv">' + rpAmt + '</div>' +
                /* 2026-11-21 用户：「2 行字，应该 1 行字」——卡上金额只留这一行，
                   中文大写留在礼帖面板书写时用，不再上卡重复说同一笔钱。 */
                (rp.wish ? '<div class="rp-wishwrap"><p class="rp-wish">' + XZ.esc(rp.wish) + '</p></div>' : '') +
                '<div class="rp-ft"><span class="rp-from">' +
                (rpSide === 'out' ? '我 发出' : XZ.esc(XZ.contactName()) + ' 发出') + '</span>' +
                '<span class="rp-date">' + rpDay + '</span></div>' +
                '</div></div></div>' });
            return;
          }
          /* 一起听的邀请卡（js/player.js 的 XZ.PlInv）：居中的一张卡，与红包同形制。
             点它＝开播并进播放器页；画手与点击都在 player 那一件里，这里只分发。 */
          if (m.kind === 'plinv') {
            items.push({ k: msgKey(m), h: XZ.PlInv ? XZ.PlInv.render(m)
              : '<div class="msg sys"><span>' + XZ.esc(m.plinv && m.plinv.name || '一起听') + '</span></div>' });
            return;
          }
          /* 抽字符（js/glyph.js 的 glyphTick/glyphDraw 落的）：
              2026-11-20 五改定稿——聊天里**不是一张卡，是一条事件记号**：
                细线夹一枚字（emoji ＋ 英文词 ＋ 中文名），实测 108×14px；
                寓意收进 title（悬停可看），没有寓意行、没有说法行。
              用户连着三轮否掉大卡（「太大了」「还是很丑、很突兀、太长太大」
              「依旧没有合理设计UI」），结论：抽字符只是**一次事件**，不该占卡位。
              ⚠ 也不再落 `system` 门铃行——2026-11-19 那行与卡重复两遍，同日撤掉。
              「没控制住／特意为你挑」那套两档说法已整批作废（抽字符本来就是随机）。
              档位与重复记在 m.glyph（进 msgKey，红线 #10 同族）；
              m.text 落一句可读文案，单聊导出 TXT/JSON 自然带得上。
              老消息（旧字池，m.glyph.ch 单字）仍按老样子画，不开天窗。 */
          if (m.kind === 'glyph' && m.glyph) {
            var gl = m.glyph || {};
            var glObj = gl.id ? XZ.glyphOf(gl.id) : null;
            if (glObj) {
              var glT = glObj.tier || gl.tier || 'norm';
              /* 2026-11-20 六改（用户报「我主动抽取的字符，聊天里的系统消息是什么玩意？
                 不应该直接显示用户昵称抽到了字符xx吗」）：**回到系统消息那一路**，
                 但把「谁抽的」写进去——`{昵称} 抽到了字符「W · 中文名」`。
                 我抽的写我的昵称（XZ.meName），TA 抽的写他那一位的名字（XZ.contactName）。
                 形制沿用 `.msg.sys`（居中一行旁注），emoji 13px 走在最前，
                 稀有/闪光在行尾缀一枚 ✦ —— 不再有自己的小卡、也不再有第二种样式。 */
              var glCid = XZ.contactId();
              var glWho = m.from === 'me' ? (XZ.meName(glCid) || '我') : XZ.contactName(glCid);
              var glMark = glT === 'flash' ? ' ✦✦' : glT === 'rare' ? ' ✦' : '';
              /* 2026-11-20 七改（用户报「不该显示【展开】的两个字，但可以点击展开」）：
                 行里**只写英文词**，不带中文名——中文名恰好跟「展开」这种动作词撞上时，
                 读着像这条消息上挂了个按钮（UNFOLD 的中文名就叫「展开」）。
                 中文名与寓意都放进点开的详情页（`XZ.openGlyphSheet`）。 */
              /* 2026-11-20 九改（用户报「我是要真实的 emoji 字符」）：
                 **字符本体就是那枚 emoji**——书名号里只放 emoji，不再挂英文词。
                 `我 抽到了字符「📜」`；英文词/中文名/寓意都在点开的详情里。 */
              var glPre = XZ.ta(glWho + ' 抽到了字符「', glCid);
              items.push({ k: msgKey(m),
                h: '<div class="msg sys glyph-sys" data-mid="' + XZ.esc(m.id) + '" data-glyph="1"><span>' +
                XZ.esc(glPre) + '<b class="gc-em">' + XZ.glyphEmblemHTML(glObj, 15) + '</b>' +
                XZ.esc('」' + glMark) +
                '</span></div>' });
              return;
            }
            /* 旧字池老消息（m.glyph.ch 单字）：照旧一张小卡；「没控制住」那句撤掉，
               重复才补一句（空着就不画那一行，别留一块空 padding）。 */
            var glNote = gl.dup ? XZ.ta('又是一枚重复的', XZ.contactId()) : '';
            items.push({ k: msgKey(m),
              h: '<div class="msg glyph" data-mid="' + XZ.esc(m.id) + '"><div class="glyph-card">' +
              '<div class="glyph-hd"><span class="glyph-title">字符</span>' +
              '<span class="glyph-tier">·</span></div>' +
              '<div class="glyph-ch">' + XZ.esc(gl.ch || '字') + '</div>' +
              (glNote ? '<div class="glyph-note">' + XZ.esc(glNote) + '</div>' : '') +
              '</div></div>' });
            return;
          }
          /* 周边卡（js/box.js 的 boxDraw/boxTick 落的）：居中一张，与字符符牌同一副骨架——
             卡头「周边」＋档位小注（隐藏款报「隐藏赏」；普通款报「B赏 · 类目」，一番赏口径）
             → 图 → 名字 → 一句说法。
             ⚠ m.box 自足（名字与钥匙都在消息里）：枚从架子上下架了历史卡照画。
             图走 img[data-media] ＝ 本体那条 hydrateMedia 管线；inline 兜底直接当 src。
             m.box 进 msgKey（红线 #10 同族）；m.text 落可读文案，单聊导出带得上。 */
          /* 杂物卡（kind 'junk'，js/box.js 的 boxAnomaly 落的）：拆盒时从盒底摸出一件
             TA 偷偷塞进来的东西——一张小纸片，字印＋名字＋TA 留在上面的那句话。
             与周边卡同一副 .box-card 骨架，只是没有图、也没有价。 */
          if (m.kind === 'junk' && m.junk) {
            var jk = m.junk || {};
            items.push({ k: msgKey(m),
              h: '<div class="msg box" data-mid="' + XZ.esc(m.id) + '"><div class="box-card junk-card">' +
              '<div class="box-hd"><span class="box-title">杂物</span>' +
              '<span class="box-tier">' + XZ.ta('TA 塞的') + '</span></div>' +
              '<span class="junk-em">' + XZ.esc(jk.em || '物') + '</span>' +
              '<div class="box-name">' + XZ.esc(jk.n || '不知名物件') + '</div>' +
              '<div class="box-note">' + XZ.esc(XZ.ta(jk.note || '', XZ.contactId())) + '</div>' +
              '</div></div>' });
            return;
          }
          /* 谷子卡（kind 'shop'，js/box.js 四渠道落的）：店里买的／网上拆包裹拆开的／
             定制做好取回的那一件——一枚字印纸牌，与杂物卡同一副骨架，多一行来路
             （店里买的／网上买的／定制的 ＋ 价）与抬头（tag：TA 的谷子＝我收 TA 的、
             你的谷子＝TA 收集我——四渠道双向都成立）。note 只在 TA 那侧有（TA 的声音），
             spec（定制要求）谁侧都给。m.shop 进 msgKey（红线 #10 同族）。 */
          if (m.kind === 'shop' && m.shop) {
            var sk = m.shop || {};
            var srcTxt = sk.src === 'custom' ? '定制的' : (sk.src === 'online' ? '网上买的' : '店里买的');
            items.push({ k: msgKey(m),
              h: '<div class="msg box" data-mid="' + XZ.esc(m.id) + '"><div class="box-card junk-card shop-card">' +
              '<div class="box-hd"><span class="box-title">谷子</span>' +
              '<span class="box-tier">' + XZ.esc(XZ.ta(sk.tag || '', XZ.contactId())) + '</span></div>' +
              XZ.goodsArtHTML(sk, 'goods-art lg', sk.em || '物') +
              '<div class="box-name">' + XZ.esc(sk.n || '周边') + '</div>' +
              ((sk.spec || sk.note) ? '<div class="box-note">' + XZ.esc(
                (sk.spec ? XZ.ta(sk.spec, XZ.contactId()) : '') +
                (sk.spec && sk.note ? '——' : '') +
                (sk.note ? XZ.ta(sk.note, XZ.contactId()) : '')) + '</div>' : '') +
              '<div class="shop-src">' + XZ.esc(srcTxt) +
              ' · ' + (sk.p > 0 ? XZ.rpFen(sk.p) : '免费') + '</div>' +
              '</div></div>' });
            return;
          }
          /* 整盒战果卡（kind 'boxsum'）：一盒拆完自动落一张——
             收了哪几赏、几枚隐藏、一共花了多少；与单枚卡同一套壳。 */
          if (m.kind === 'boxsum' && m.box) {
            var bs = m.box || {};
            var bys = bs.by || {};
            var rows = XZ.BOX_TIERS.filter(function (t) { return bys[t] > 0; }).map(function (t) {
              return '<span class="bs-row" style="--tc:' + XZ.tierInk(t) + '"><i>' +
                XZ.esc(XZ.tierName(t)) + '</i><b>' + bys[t] + '</b></span>';
            }).join('');
            items.push({ k: msgKey(m),
              h: '<div class="msg box" data-mid="' + XZ.esc(m.id) + '"><div class="box-card box-sum">' +
              '<div class="sum-band"><span class="box-title">整盒战果</span>' +
              '<span class="box-tier">' + (bs.n || 0) + ' 枚全收</span>' +
              '<button class="bs-save" type="button" data-bmid="' + XZ.esc(m.id) + '">存图</button></div>' +
              '<div class="bx-sum-grid">' + rows + '</div>' +
              '<div class="box-note">' + (bs.hid ? '隐藏款 ' + bs.hid + ' 枚 · ' : '') +
              (bs.spent > 0 ? '一共花了 ' + XZ.esc(XZ.rpFen(bs.spent)) : '一分没花') + '</div>' +
              '</div></div>' });
            return;
          }
          if (m.kind === 'box' && m.box) {
            var bo = m.box || {};
            var bInk = XZ.tierInk(bo.tier);
            var bLetter = bo.tier === 'FIN' ? 'LAST' : (bo.tier || (bo.hid ? '?' : '周'));
            var bNo = XZ.boxNoOf(bo) ? boxNoText(XZ.boxNoOf(bo)) : '';
            items.push({ k: msgKey(m),
              h: '<div class="msg box" data-mid="' + XZ.esc(m.id) + '"><div class="box-card tk-card' +
              (bo.hid ? ' h-flash' : '') + (bo.tier === 'FIN' ? ' fin-card' : '') +
              '" style="--tc:' + bInk + '">' +
              /* 竖版抽选券：左侧一条通高赏级色带（竖排「抽数」→ 赏级大字 →
                 竖排票号），右侧缩略图＋文字三列，整张卡约 230×82。 */
              '<span class="tk-spine"><span class="tk-brand">抽数</span>' +
              '<b' + (bo.tier === 'FIN' ? ' class="fin"' : '') + '>' + XZ.esc(bLetter) + '</b>' +
              (bNo ? '<i>' + bNo + '</i>' : '') + '</span>' +
              (bo.k || bo.in
                ? XZ.merchFaceHTML(bo,
                  '<img class="box-img" alt="' + XZ.esc(bo.name || '周边') + '"' +
                  (bo.in ? ' src="' + XZ.esc(bo.in) + '"' : ' data-media="' + XZ.esc(bo.k) + '"') + '>')
                : '<span class="bx-noimg">图不见了</span>') +
              '<div class="box-hd"><span class="box-title">周边</span>' +
              '<span class="box-tier">' +
              (bo.hid ? '隐藏赏' : ((bo.tier ? XZ.tierName(bo.tier) : '') || '周边')) + '</span></div>' +
              '<div class="box-name">' + XZ.esc(bo.name || '已下架') + '</div>' +
              '<div class="box-note">' + XZ.esc(XZ.ta(XZ.boxNote(bo), XZ.contactId())) + '</div>' +
              '<button class="box-go" type="button" data-box-go>我也去拆一枚 ›</button>' +
              '</div></div>' });
            return;
          }
          var mine = m.from === 'me';
          /* 群聊署名（2026-11-21，言字卡 render.js 同位）：TA 侧带 m.sender 的
             头像换发言人自己的脸，气泡上方一行小字署名——活名优先，快照兜底。
             单聊（snd 空）一个字都不变。 */
          var snd = (!mine && m.sender && XZ.isGroup()) ? m.sender : '';
          var sndName = snd ? XZ.memberName(XZ.contactId(), snd) : '';
          /* 表情不再挂到消息行上 */
          var ava = mine
            ? '<span class="mav me" aria-label="' + XZ.esc(XZ.meName()) + '">' + XZ.meHTML() + '</span>'
            : '<span class="mav" title="拍一拍" role="button" tabindex="0" aria-label="拍一拍">' +
              (snd ? XZ.memberFaceHTML(snd) : XZ.faceHTML()) + '</span>';
          var wrap = mine
            ? '<div class="mwrap">' + bodyOf(m) + '<span class="mt">' + XZ.hms(m.t) + '</span></div>' + ava
            : ava + '<div class="mwrap">' + (snd ? '<div class="msg-sender">' + XZ.esc(sndName) + '</div>' : '') +
              bodyOf(m) + '<span class="mt">' + XZ.hms(m.t) + '</span></div>';
          items.push({ k: msgKey(m), h: '<div class="msg ' + (mine ? 'msg-out' : 'msg-in') + '" data-mid="' + XZ.esc(m.id) + '">' + wrap + '</div>' });
        });

        return items;
      }

      /* 「正在输入」不算一条消息：它总排在最后，新话是插到它前面的。
         把它混进签名会让每次发消息都误判成「老内容变了」，白整表重画一次。 */
      function typingHTML() {
        return '<div class="msg msg-in"><span class="mav">' + XZ.faceHTML() + '</span>' +
          '<div class="mwrap"><div class="msg-bubble dots"><i></i><i></i><i></i></div></div></div>';
      }
      /* 这枚节点永远挂在列表最末：它是「还没说完」的那一格。
         增量分支（append）只把新气泡接到末尾、不动它，于是「正在输入」会被
         留在刚落地的那条回复**上面**——读起来成了「他说完最后一句才开始打字」
         （用户 2026-11-18 截图：…… 夹在「怎么了」和「刚刚又想到你了。」中间）。
         所以每回都把它挪回末尾，而不是只在缺席时补一枚。 */
      function syncTyping(list) {
        var dots = list.querySelector('.msg-bubble.dots');
        var node = dots ? dots.parentNode.parentNode : null;
        if (typing) {
          if (!node) list.insertAdjacentHTML('beforeend', typingHTML());
          else if (node !== list.lastElementChild) list.appendChild(node);
        } else if (node && node.parentNode) node.parentNode.removeChild(node);
      }

      function paintList() {
        var list = root.querySelector('#chatList');
        if (!list) return;
        var msgs = XZ.chat().msgs;
        var items = listItems(msgs.slice(listFrom));
        /* 自己发的这条一定要看得见：哪怕刚才人在翻历史，也跟着落到最新。 */
        var last = msgs[msgs.length - 1];
        if (last && last.from === 'me' && last.id !== seenLast) { follow = true; seenLast = last.id; }
        var keys = items.map(function (it) { return it.k; });
        /* 换头像也得算进这份签名里（用户 2026-11-18：上传了 TA 和我的头像，
           聊天页看着一点没变）。头像挂在每一条气泡旁边，历史上所有消息都用它，
           可它不在消息本身里 —— 只改头像时 keys 一条没变、名字也没变，
           append 分支就当成「只多了几条新话」，已渲染的旧气泡一直挂着老头像；
           表现为头图换了、新发的消息换了，旧消息纹丝不动。
           dataURL 头部（data:image/jpeg;base64,）人人相同，取尾巴才分得开，
           所以用「长度 + 末 24 字」。 */
        var avaKey = function (s) {
          s = s || '';
          return s ? (s.length + ':' + s.slice(-24)) : '';
        };
        /* 称呼也得算进签名（2026-11-18）：system 行（到账／领取回执）进 DOM 时按 taWord 换词，
           可它不在消息里 —— 只改性别时 keys 一条没变，append 分支就当成「没有新话」，
           于是卡的抬头换了、底下那行回执还挂着 TA（用户报的那一轮）。
           群成员的名字与头像也算进去（2026-11-21 群聊）：署名是**现取**的，
           改名/换头像/删人时旧气泡得跟着换，不然又是「头像换了屏上不动」那一族。 */
        var grpSig = '';
        if (XZ.isGroup()) {
          grpSig = XZ.membersOf().map(function (mm) {
            var ava2 = '', list2 = XZ.contacts();
            for (var gi = 0; gi < list2.length; gi++) {
              if (list2[gi].id === mm.id) { ava2 = list2[gi].avatar || ''; break; }
            }
            return mm.name + ':' + avaKey(ava2);
          }).join(',');
        }
        var ctx = [
          XZ.contactId(), XZ.meName(), XZ.contactName(), XZ.taWord(),
          avaKey(XZ.contact().avatar), avaKey(XZ.meOf().avatar), grpSig
        ].join('|');
        /* 长度相等也要走增量：「正在输入」气泡出现/收起时消息没多，
           但 typing 的显隐交给 syncTyping，别为它整表重画。 */
        var append = renderedCtx === ctx && renderedKeys.length > 0 && keys.length >= renderedKeys.length;
        if (append) {
          for (var a = 0; a < renderedKeys.length; a++) {
            if (keys[a] !== renderedKeys[a]) { append = false; break; }
          }
        }
        if (append) {
          var frag = document.createDocumentFragment();
          var box = document.createElement('div');
          for (var n = renderedKeys.length; n < items.length; n++) {
            box.innerHTML = items[n].h;
            while (box.firstChild) {
              /* 只给增量补进来的新话挂入场动画（msgin，muse-views v16）：
                 整表重画不挂——不然每次重画，旧消息全跟着重播一遍。 */
              if (box.firstChild.classList) box.firstChild.classList.add('msg-in');
              frag.appendChild(box.firstChild);
            }
          }
          list.appendChild(frag);
          hydrateMedia(list, true);
        } else {
          /* 换人、改名、题卡落答案、消息被改：这些才值得整表重画。 */
          list.innerHTML = items.map(function (it) { return it.h; }).join('') + (typing ? typingHTML() : '');
          hydrateMedia(list, false);
        }
        if (append) syncTyping(list);
        renderedKeys = keys;
        renderedCtx = ctx;
        bottom();
      }

      /* ---------- 搜索命中的浮动小条（2026-11-20） ----------
         nav＝{ ids:[消息id…], i:当前下标, q:关键词 }。点结果跳过来时由搜索面板传进来；
         条上 ‹ › 在命中之间走（按结果列表的顺序），× 收起。 */
      var findNav = null;
      var findBar = root.querySelector('#cxFindBar');
      function paintFind() {
        if (!findBar) return;
        if (!findNav || !findNav.ids || !findNav.ids.length) {
          findBar.hidden = true;
          return;
        }
        findBar.hidden = false;
        var qEl = findBar.querySelector('#cfQ');
        var nEl = findBar.querySelector('#cfN');
        if (qEl) qEl.textContent = findNav.q ? '「' + findNav.q + '」' : '搜索';
        if (nEl) nEl.textContent = (findNav.i + 1) + ' / ' + findNav.ids.length;
        var prev = findBar.querySelector('[data-find="prev"]');
        var next = findBar.querySelector('[data-find="next"]');
        if (prev) prev.disabled = findNav.i <= 0;
        if (next) next.disabled = findNav.i >= findNav.ids.length - 1;
      }
      if (findBar) {
        findBar.addEventListener('click', function (e) {
          var b = e.target && e.target.closest ? e.target.closest('[data-find]') : null;
          if (!b) return;
          var act = b.getAttribute('data-find');
          if (act === 'search') {
            /* 回搜索面板：带着当前关键词重开（改词/换筛子都在那边），条自己收走 */
            var sq = findNav ? findNav.q : '';
            findNav = null;
            paintFind();
            if (XZ.openChatSearch) XZ.openChatSearch(XZ.contactId(), sq);
            return;
          }
          if (act === 'close') { findNav = null; paintFind(); return; }
          if (!findNav) return;
          var ni = findNav.i + (act === 'prev' ? -1 : 1);
          if (ni < 0 || ni >= findNav.ids.length) return;
          findNav.i = ni;
          paintFind();
          focusMsg(findNav.ids[ni], findNav);
        });
      }

      /* ---------- 落到某条消息（搜索聊天记录，2026-11-20） ----------
         搜到的可能是 120 条窗口之外的老消息：先把渲染起点挪到它跟前
         （前留 30 条上下文），再摘掉贴底跟随、滚到那一条并亮一下。
         follow 必须摘：paintList 末尾的 bottom() 会把位置拽回最新。
         nav 传进来＝同时亮出「第 N / M 条」小条；没传＝收走（月历跳转/普通定位）。 */
      function focusMsg(mid, nav) {
        findNav = (nav && nav.ids && nav.ids.length) ? nav : null;
        paintFind();
        var msgs = XZ.chat().msgs;
        var idx = -1;
        for (var i = 0; i < msgs.length; i++) {
          if (msgs[i].id === mid) { idx = i; break; }
        }
        if (idx < 0) { XZ.toast('这条找不到了，可能已经被清掉。'); return false; }
        /* 只有目标落在 120 条窗口之外才扩（窗口内照旧画最近 120 条，
           不能因为跳一条新消息就把下面更近的那些裁掉）。 */
        if (idx < msgs.length - 120 && (listFrom < 0 || idx < listFrom)) {
          listFrom = Math.max(0, idx - 30);
        }
        follow = false;
        var last = msgs[msgs.length - 1];
        if (last) seenLast = last.id;   /* 别让「我发的最后一条」那条分支把跟随态翻回来 */
        paintList();
        var sc = root.querySelector('#chatScroll');
        var list = root.querySelector('#chatList');
        var esc = (window.CSS && CSS.escape) ? CSS.escape(mid) : mid;
        var row = list ? list.querySelector('.msg[data-mid="' + esc + '"], .msg[data-smid="' + esc + '"]') : null;
        if (!sc || !row) { XZ.toast('这条找不到了，可能已经被清掉。'); return false; }
        requestAnimationFrame(function () {
          if (!row.isConnected) return;
          var r = row.getBoundingClientRect(), s = sc.getBoundingClientRect();
          var want = (r.top - s.top) - Math.max(12, (sc.clientHeight - r.height) / 2);
          sc.scrollTop += Math.round(want);
          lastSetTop = sc.scrollTop;
          /* 连跳下一条时把上一条的高亮摘掉——不然屏上会同时亮着两条，看着像没跳 */
          var olds = list.querySelectorAll('.msg-hit');
          for (var oi = 0; oi < olds.length; oi++) olds[oi].classList.remove('msg-hit');
          row.classList.remove('msg-hit');
          void row.offsetWidth;             /* 连点同一条也要重播那一下高亮 */
          row.classList.add('msg-hit');
          setTimeout(function () { if (row.isConnected) row.classList.remove('msg-hit'); }, 2600);
        });
        return true;
      }

      /* 拍一拍的文案：记录里只有**动作原文**（m.text，空＝只是拍一下），
         主语与名字在这里现拼——改了名，历史那几行跟着改。
         群里拍的（m.pokeWho，2026-11-21）＝拍了某位成员，名字按那位现拼。 */
      function pokeText(m) {
        return XZ.pokeSay(m.from, m.text, undefined,
          (m.pokeWho && XZ.isGroup()) ? XZ.memberName(XZ.contactId(), m.pokeWho) : '');
      }

      /* 撤回那一行的文案：只可能是「我」撤回（撤回只认自己发的，微信口径），
         TA 侧的写法留着只是兜底。名字不走存档、当场现拼。
         ⚠ 2026-11-19：自己撤回的那一行写「**你**撤回了一条消息」——
           微信口径，也是 AGENTS §长按消息写死的那句。
           原来这里拼的是 meName（默认「我」），屏幕上就成了「我撤回了一条消息」
           ——那句话是**对用户说**的，撤回的就是用户自己，所以人称是「你」。
           量具 tools/_smoke_msg_menu.cjs 一直照这句断言（之前一直报红）。 */
      function revokeText(m) {
        return m.from === 'me' ? '你撤回了一条消息' : XZ.taWord() + ' 撤回了一条消息';
      }

      /* ---------- TA 撤回的留底点开（2026-11-19） ----------
         m.recall 只收了气泡级字段，能重画的也就这几种：普通文字（含 daily）、
         图片/表情包、语音、贴纸卡。红包/礼物/占卜/邀请卡本来就不撤（长按撤回
         只认我发的、而我不点开自己），所以白名单外一律不可点。 */
      var RV_PEEK_KINDS = { '': 1, daily: 1, image: 1, voice: 1, sticker: 1 };
      function recallPeekable(m) {
        var r = m && m.recall;
        if (!r || !RV_PEEK_KINDS[r.kind || '']) return false;
        if (r.kind === 'image') return !!(r.media || r.inline || (Array.isArray(r.imgs) && r.imgs.length));
        if (r.kind === 'voice') return !!r.media;
        return !!(r.text || '').length;
      }
      /* 留底搬回一枚伪消息喂给 bodyOf：kind/text/media 都在 recall 抽屉里，
         渲染管线（含图片的 data-media、语音的 data-voice）原样复用。 */
      function rvMsgOf(m) {
        var r = m.recall || {};
        return { kind: r.kind || '', text: r.text || '', media: r.media || '',
          inline: r.inline || '', imgKind: r.imgKind || '', dur: r.dur || 0,
          imgs: r.imgs || null, quote: r.quote || null, t: m.t };
      }
      function rvPeekHTML(m) {
        var body = '';
        try { body = bodyOf(rvMsgOf(m)); } catch (e) { body = ''; }
        if (!body) return '';
        /* 照 TA 气泡那副骨架画（头像＋mwrap＋时刻），整行压灰——
           是「他还留着的那句」，不是新消息，别挂 msgin 入场动画。 */
        return '<div class="msg msg-in rv-peek"><span class="mav">' + XZ.faceHTML() + '</span>' +
          '<div class="mwrap">' + body + '<span class="mt">' + XZ.hms(m.t) + '</span></div></div>';
      }
      function toggleRvPeek(line) {
        var next = line.nextElementSibling;
        if (next && next.classList && next.classList.contains('rv-peek')) {
          next.parentNode.removeChild(next);
          return;
        }
        var id = line.getAttribute('data-rv') || '';
        var m = null;
        XZ.chat().msgs.forEach(function (x) { if (x && x.id === id) m = x; });
        if (!recallPeekable(m)) { XZ.toast('这条没有留底。'); return; }
        line.insertAdjacentHTML('afterend', rvPeekHTML(m));
        var list = root.querySelector('#chatList');
        if (list) hydrateMedia(list, false);   /* 图与语音的字节还在本机，展开才取 */
      }

      /* 撤字卡的撤件清单（2026-11-19，言字卡 card-recall-detail 同款）：
         按钮在气泡里，点开在**这一行**（.msg）后面插一行灰显气泡，逐张列
         「（已撤回）原文」——撤掉的原文只在这里看得见（正文与取词口径都已剥掉）。
         再点一下收起。与 rv-peek 同一家折叠手法（insertAdjacentHTML afterend），
         临时展开、不落库；列表重画时自然消失。 */
      function cardRecallPeekHTML(m) {
        var segs = XZ.rcSegsOf(m.text);
        var gone = Array.isArray(m.cardRetracted) ? m.cardRetracted : [];
        var rows = segs.filter(function (s, i) { return gone.indexOf(i) >= 0; })
          .map(function (s) { return '<span class="cr-row">（已撤回）' + XZ.esc(s) + '</span>'; });
        if (!rows.length) return '';
        return '<div class="msg msg-in cr-peek"><span class="mav">' + XZ.faceHTML() + '</span>' +
          '<div class="mwrap"><div class="msg-bubble cr-list">' + rows.join('') + '</div></div></div>';
      }
      function toggleCardRecall(btn) {
        var row = btn.closest ? btn.closest('.msg[data-mid]') : null;
        if (!row) return;
        var next = row.nextElementSibling;
        if (next && next.classList && next.classList.contains('cr-peek')) {
          next.parentNode.removeChild(next);
          btn.setAttribute('aria-expanded', 'false');
          return;
        }
        var id = row.getAttribute('data-mid') || '';
        var m = null;
        XZ.chat().msgs.forEach(function (x) { if (x && x.id === id) m = x; });
        if (!m || !Array.isArray(m.cardRetracted) || !m.cardRetracted.length) return;
        var html = cardRecallPeekHTML(m);
        if (!html) return;
        row.insertAdjacentHTML('afterend', html);
        btn.setAttribute('aria-expanded', 'true');
      }

      /* 消息的正文：几种形态各有各的样子 */
      function bodyOf(m) {
        /* 问问TA 的题卡：小标 ＋ 题目 ＋ 选项 ＋ 落款（未答/已答两种面） */
        if (m.kind === 'ask' && XZ.Ask) return XZ.Ask.render(m);
        if (m.kind === 'divine') {
          /* 老档 m.divine 是单张对象；2026-11-20 起一手 1~3 张，存成数组（渲染归一化两种都认）。 */
          var cards = Array.isArray(m.divine) ? m.divine.filter(Boolean) : (m.divine ? [m.divine] : []);
          /* 写下的问题（2026-11-22）落在牌卡最上面一行，没有就一点不占地方。 */
          var qline = m.q ? '<span class="dq">问 · ' + XZ.esc(m.q) + '</span>' : '';
          /* 牌面图从 IndexedDB 按 deck+i 取（2026-11-22 起不再随包）：写 data-dvart，
             交给 hydrateMedia 里那段专门的处理——没导入图的牌静默收起，旁边牌名照常。 */
          function dartOf(c) {
            var key = XZ.dvArtKey ? XZ.dvArtKey(c) : '';
            return key ? '<img class="dart" data-dvart="' + XZ.esc(key) + '" alt="">' : '';
          }
          if (cards.length > 1) {
            return '<div class="msg-bubble divine dmulti">' + qline + cards.map(function (c) {
              return '<div class="drow">' + dartOf(c) +
                '<div class="dtext">' +
                '<span class="dcap">' + XZ.esc(XZ.deckName(c.deck || 'tarot')) + ' · ' + XZ.esc(c.en || '') + '</span>' +
                '<b>' + XZ.esc(c.name || '牌') + '</b>' +
                '<i>' + XZ.esc(c.mean || '') + '</i></div></div>';
            }).join('') + '</div>';
          }
          var c = cards[0] || {};
          var row = dartOf(c) +
            '<div class="dtext">' +
            '<span class="dcap">' + XZ.esc(XZ.deckName(c.deck || 'tarot')) + ' · ' + XZ.esc(c.en || '') + '</span>' +
            '<b>' + XZ.esc(c.name || '牌') + '</b>' +
            '<i>' + XZ.esc(c.mean || '') + '</i></div>';
          if (qline) return '<div class="msg-bubble divine hasq">' + qline + '<div class="dq-row">' + row + '</div></div>';
          return '<div class="msg-bubble divine">' + row + '</div>';
        }
        if (m.kind === 'sticker') {
          var g = XZ.findSticker ? XZ.findSticker(m.text) : 'face';
          return '<div class="msg-bubble stk ' + g + '">' + XZ.esc(m.text) + '</div>';
        }
        /* 拍一拍不在这里画：paintList 里已经截成居中的系统一行，走不到 bodyOf。 */
        if (m.kind === 'image') {
          /* 两档：相册/图片＝photo 大档 220，表情包＝小档 110。
             老存档没有 imgKind 的按大档算——旧图片从来都是大图，不把历史消息突然缩小。
             图文并发（2026-11-19，言字卡 tsEnabled 同款）：带正文的图走**文字气泡的底子**
             （正文在上、图在下），纯图保持原样（小图不包边）。两张以上并排成两列网格
             （.pic-grid）；第一张从 m.media/m.inline 取，imgs 是全清单（含第一张）。 */
          var photo = m.imgKind !== 'sticker';
          var list = (Array.isArray(m.imgs) && m.imgs.length) ? m.imgs
            : [{ k: m.media || '', in: m.inline || '' }];
          var imgsHtml = list.map(function (it) {
            it = (it && typeof it === 'object') ? it : { k: String(it || ''), in: '' };
            return '<img alt="' + (photo ? '图片' : '表情包') + '"' +
              (it.k ? ' data-media="' + XZ.esc(it.k) + '"' : '') +
              (it.in ? ' src="' + XZ.esc(it.in) + '"' : '') + '>';
          }).join('');
          var grid = list.length > 1 ? '<span class="pic-grid' +
            (list.length > 2 ? ' cols-3' : '') + '">' + imgsHtml + '</span>' : imgsHtml;
          if (m.text) {
            return '<div class="msg-bubble pic' + (photo ? ' photo' : '') + ' with-txt">' +
              quoteHTML(m) +
              '<span class="pic-txt">' + XZ.esc(m.text) + '</span>' +
              grid + '</div>';
          }
          return '<div class="msg-bubble pic' + (photo ? ' photo' : '') + '">' + grid + '</div>';
        }
        if (m.kind === 'voice') {
          return '<div class="msg-bubble voice" data-voice="' + XZ.esc(m.media || '') + '">' +
            '<span class="vplay">' + I.play + '</span>' +
            '<span class="vwave"><i></i><i></i><i></i><i></i></span>' +
            '<span class="vdur">' + (m.dur || 1) + '"</span></div>';
        }
        /* 普通文字气泡：长按菜单「引用」发出去的消息带一小块引用原文
           （m.quote = { from, text }，发送时一次写定；名字渲染时现拼）。
           带图的气泡（with-txt）走同一个 quoteHTML（2026-11-19 抽出来共用）。 */
        /* TA 撤过卡的那条（m.cardRetracted，2026-11-19，言字卡 cardRetracted 同款）：
           气泡留在原地，撤掉的那几张不进正文——余下的卡照拼（间距用空格，
           与 XZ.liveTextOf 同一口径），尾部挂一枚「撤回了 N 张字卡 ▾」小钮，
           点开在气泡下面灰显每张原文（.cr-peek，rv-peek 同一家折叠手法）。
           全撤光了正文落「…」兜底；没撤过（没有 cardRetracted）照旧整串画。 */
        var gone = Array.isArray(m.cardRetracted) ? m.cardRetracted : null;
        if (gone && gone.length && XZ.rcSegsOf) {
          var segs = XZ.rcSegsOf(m.text);
          var live = [], dead = 0;
          segs.forEach(function (s, i) {
            if (gone.indexOf(i) >= 0) dead++;
            else live.push(XZ.esc(s));
          });
          var btn = dead ? '<button type="button" class="card-recall" data-card-recall aria-expanded="false">撤回了 ' + dead + ' 张字卡 ▾</button>' : '';
          return '<div class="msg-bubble has-card-recall">' + quoteHTML(m) +
            '<span class="cr-live">' + (live.length ? live.join(' ') : '…') + '</span>' + btn + '</div>';
        }
        /* MiniMax 朗读（2026-11-20 夜）：只给 TA 的文字消息挂一枚小喇叭。
           speakBtnHTML 里自己判开关/音色/可念正文，没绑的 TA 一个字都不多。
           语音条、图文并发、题卡那些分支在上面就 return 了，走不到这里。 */
        var mmSpeak = (XZ.MiniMax && XZ.MiniMax.speakBtnHTML) ? XZ.MiniMax.speakBtnHTML(m) : '';
        return '<div class="msg-bubble">' + quoteHTML(m) + XZ.esc(m.text) + mmSpeak + '</div>';
      }

      /* 引用小块（m.quote = { from, text, img?, inline? }）：名字渲染时现拼。
         文字给「名字：原文」，图给一枚小缩略图（言字卡同款——被引的是图片
         就直接看见那张图，不再只印「[图片]」四字）。
         ⚠ 缩略图的 data-media 走本体那条 hydrateMedia 管线取字节；q.inline
           是 file:// 兜底的 dataURL，直接当 src 用（有 src 时 hydrate 会跳过）。
         ⚠ .msg-quote 基础款是 -webkit-box + line-clamp，塞 img 会被当竖排子项撑断，
           带图这支单挂 .qimg 换 flex（css/muse-views.css）。
         老档 m.quote 只有 {from,text}、没有 img ⇒ 照旧画文字，自然兼容。 */
      function quoteHTML(m) {
        if (!m.quote) return '';
        var q = m.quote;
        var who = XZ.esc(quoteWho(q));
        if (q.img || q.inline) {
          return '<div class="msg-quote qimg">' + who + '：' +
            '<img class="q-thumb" alt="引用的图片"' +
            (q.img ? ' data-media="' + XZ.esc(q.img) + '"' : '') +
            (q.inline ? ' src="' + XZ.esc(q.inline) + '"' : '') + '></div>';
        }
        return '<div class="msg-quote">' + who + '：' + XZ.esc(q.text || '') + '</div>';
      }

      /* 图片与语音的字节在本机 IndexedDB 里，取出来才填进去。
         onlyNew＝末尾追加那一路：老图片已经取过 blob URL，别再取一遍
         （每次重新 set src 也会让图空一帧）。 */
      /* 本机里那张图没了（清过缓存、换了设备、导入的档指着一张不在的图）：
         别闷着——浏览器的破图标很难看。换成一枚细线空框，上面写一句「图不见了」。
         （§13「图片读进来失败要有话，不能闷着」那条。） */
      function markImgMissing(img) {
        if (!img || !img.parentNode || img.__xzMissing) return;
        img.__xzMissing = 1;
        var box = document.createElement('span');
        box.className = 'img-missing';
        box.textContent = '图不见了';
        try { img.parentNode.replaceChild(box, img); } catch (e) {}
      }
      function hydrateMedia(list, onlyNew) {
        list.querySelectorAll('img[data-media]').forEach(function (img) {
          if (onlyNew && img.__xzHydrated) return;
          var key = img.getAttribute('data-media');
          if (!key || img.getAttribute('src')) return;
          img.__xzHydrated = 1;
          /* 懒加载（2026-11-19）：整表重画最多 120 条，屏外的图不必都抢着取字节解码。
             属性要在 src 赋值之前挂上才生效——这里先挂，下面 .then 里才写 src；
             盒子是定值＋aspect-ratio、:not([src]) 有呼吸占位，懒加载不跳版。 */
          img.loading = 'lazy';
          img.decoding = 'async';
          XZ.media.url(key).then(function (u) {
            if (!u) { markImgMissing(img); return; }
            /* 落定淡入（imgin，muse-views v16）：图从本机取回来的那一刻
               从 30% 浮到实色，与等待时的 shimmer 交接——不再瞬间蹦出来。
               挂在 load 上而不是 src 赋值上：慢图也不会错过这一拍。 */
            img.addEventListener('load', function () { img.classList.add('arrive'); }, { once: true });
            /* 地址拿到了但解不开（字节坏了）：同样给话，别留一张灰图。 */
            img.addEventListener('error', function () { markImgMissing(img); }, { once: true });
            img.setAttribute('src', u);
          }).catch(function () { markImgMissing(img); });
        });
        /* 占卜牌面（2026-11-22）：图按 dvimg: 钥匙存在本机，没导入是常态——
           取到就落 src，取不到静默把 img 收掉（旁边 .dtext 的牌名牌意照常），
           不走上面那套「图不见了」报错，也不该占一个灰框。 */
        list.querySelectorAll('img[data-dvart]').forEach(function (img) {
          if (onlyNew && img.__xzHydrated) return;
          img.__xzHydrated = 1;
          var key = img.getAttribute('data-dvart');
          XZ.media.url(key).then(function (u) {
            if (!u || !img.parentNode) { if (img.parentNode) img.remove(); return; }
            img.addEventListener('error', function () { img.remove(); }, { once: true });
            img.src = u;
          }).catch(function () { if (img.parentNode) img.remove(); });
        });
        list.querySelectorAll('[data-voice]').forEach(function (el) {
          if (el.getAttribute('data-wired')) return;
          el.setAttribute('data-wired', '1');
          el.addEventListener('click', function () { playVoice(el); });
        });
        /* MiniMax 朗读键：绑定与「正在朗读」态接回来都交给模块自己。 */
        if (XZ.MiniMax && XZ.MiniMax.wire) XZ.MiniMax.wire(list);
        /* 红包卡：封面从本机取，点击/长按在 wireRpCard 里接 */
        list.querySelectorAll('[data-rp]').forEach(function (card) {
          if (card.getAttribute('data-wired')) return;
          card.setAttribute('data-wired', '1');
          wireRpCard(card);
        });
        /* 礼物卡（2026-11-19）：点击在 wireGiftCard 里接——只有待领的才有动作 */
        list.querySelectorAll('[data-gift]').forEach(function (card) {
          if (card.getAttribute('data-wired')) return;
          card.setAttribute('data-wired', '1');
          wireGiftCard(card);
        });
        /* 一起听邀请卡：点击在 XZ.PlInv.wire 里接（player.js） */
        list.querySelectorAll('[data-plinv]').forEach(function (card) {
          if (card.getAttribute('data-wired')) return;
          card.setAttribute('data-wired', '1');
          if (XZ.PlInv && XZ.PlInv.wire) XZ.PlInv.wire(card);
        });
      }

      /* ---------- 红包卡上的两种手势 ----------
         点一下＝领（只认 TA 发的、还没领的）；长按 550ms＝退回（确认后钱退给 TA）。
         我发的未领卡点了只提醒一句，不做任何事——领取是 TA 的事，定时器会来。 */
      var rpPressT = null, rpPressed = false;
      function rpMsgById(id) {
        var m = null;
        XZ.chat().msgs.forEach(function (x) { if (x && x.id === id) m = x; });
        return m;
      }
      function wireRpCard(card) {
        var id = card.getAttribute('data-rp') || '';
        var coverRef = card.getAttribute('data-cover-ref') ||
          (card.getAttribute('data-cover') ? 'rp-cover-' + card.getAttribute('data-cover') : '');
        var art = card.querySelector('.rp-art');
        if (coverRef && art) {
          XZ.idbGet(coverRef).then(function (u) {
            if (!u || !card.parentNode) { if (art.parentNode) art.parentNode.removeChild(art); return; }
            var img = document.createElement('img');
            img.src = u;
            img.alt = '';
            art.appendChild(img);
            art.hidden = false;
            card.classList.add('has-art');
          }).catch(function () { if (art.parentNode) art.parentNode.removeChild(art); });
        }
        card.addEventListener('pointerdown', function () {
          var m = rpMsgById(id);
          rpPressed = false;
          if (!m || !m.rp || m.from === 'me' || (m.rp.status || 'pending') !== 'pending') return;
          rpPressT = setTimeout(function () {
            rpPressT = null;
            rpPressed = true;
            XZ.confirm({ title: '退回这个红包？', body: XZ.rpFen(m.rp.fen) + ' 会退回 ' + XZ.contactName() + ' 的余额。', ok: '退回' })
              .then(function (yes) { if (yes) rpReturn(rpMsgById(id)); });
          }, 550);
        });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
          card.addEventListener(ev, function () { if (rpPressT) { clearTimeout(rpPressT); rpPressT = null; } });
        });
        card.addEventListener('click', function () {
          if (rpPressed) { rpPressed = false; return; }
          var m = rpMsgById(id);
          if (!m || !m.rp || (m.rp.status || 'pending') !== 'pending') return;
          if (m.from === 'me') { XZ.toast('等待 ' + XZ.taWord() + ' 领取'); return; }
          rpClaim(m);
        });
      }

      /* 我领了 TA 发的：钱进我的账，聊天里留一行回执，TA 按概率搭一句 */
      function rpClaim(m) {
        if (!m || !m.rp || m.from === 'me' || (m.rp.status || 'pending') !== 'pending') return;
        /* 用户亲手点卡领的：到账回执要看得见（红线 9「我发无条件贴底」同族——
           这是用户此刻的动作，不是 TA 自主来消息）。翻历史里点旧卡也拉到最新。 */
        follow = true;
        m.rp.status = 'received';
        m.rp.openedAt = Date.now();
        XZ.rpWalletAdd('my', m.rp.fen || 0, XZ.contactId());
        XZ.push('system', '红包到账，余额 +' + XZ.rpFen(m.rp.fen));
        XZ.touch();
        rpFeedback('in');
      }

      /* 我退回了 TA 发的：钱退 TA 的账 */
      function rpReturn(m) {
        if (!m || !m.rp || m.from === 'me' || (m.rp.status || 'pending') !== 'pending') return;
        follow = true; /* 同 rpClaim：用户亲手点的回执，拉到最新 */
        m.rp.status = 'returned';
        XZ.rpWalletAdd('ta', m.rp.fen || 0, XZ.contactId());
        XZ.push('system', '你退回了红包（' + XZ.rpFen(m.rp.fen) + ' 已退回 TA 的余额）');
        XZ.touch();
      }

      /* ---------- 礼物卡的手势（2026-11-19，红包那套的减配版） ----------
         点一下：TA 的待领卡＝我领取（XZ.giftClaim，领后概率补一句留言）；
         我发的待领卡只提醒一句——领取是 TA 的事，rpRespond 同款定时器会来。
         **没有自己的长按手势**：礼物不退人（core 里就不设退回档），
         所以长按消息菜单照常能用（复制/引用）——msgRowOf 不排除礼物卡，
         与红包卡「有自己的手势所以排除」口径不同，别给礼物卡加长按。 */
      function wireGiftCard(card) {
        var id = card.getAttribute('data-gift') || '';
        card.addEventListener('click', function () {
          var m = rpMsgById(id);
          if (!m || !m.gift || (m.gift.status || 'received') !== 'pending') return;
          if (m.from === 'me') { XZ.toast('等待 ' + XZ.taWord() + ' 领取'); return; }
          XZ.giftClaim(XZ.contactId(), m.id);
        });
      }

      var playing = null;
      function playVoice(el) {
        var key = el.getAttribute('data-voice');
        if (!key) return;
        if (playing && playing.el === el) { playing.audio.pause(); if (playing.un) playing.un(); return; }
        if (playing) { playing.audio.pause(); if (playing.un) playing.un(); playing.el.classList.remove('playing'); }
        XZ.media.url(key).then(function (u) {
          if (!u) { XZ.toast('这段语音已经不在本机上了。'); return; }
          var a = new Audio(u);
          /* 静音模式下照常播完（气泡动效不假停），只是没声；切回有声立刻恢复。 */
          var un = XZ.sound.guardAudio ? XZ.sound.guardAudio(a) : null;
          a.addEventListener('ended', function () {
            el.classList.remove('playing');
            if (un) un();
            playing = null;
          });
          a.play().then(function () {
            el.classList.add('playing');
            playing = { el: el, audio: a, un: un };
          }).catch(function () {
            if (un) un();
            XZ.toast('浏览器把这个音频拦下了。');
          });
        }).catch(function () {
          XZ.toast('这段语音已经不在本机上了。');
        });
      }

      /* ---------- 表情包 ----------
         照言字卡那副抽屉的骨架，但只用得上两本书、四个类：
           书名（公用 / 专属）在右上，分类是下面一排细页签，再下面是分组 chips，最后是组。
         两级切换**不同构**——书是小胶囊，类是下划线页签，组是横滚 chips
         （字卡库那边踩过：两级做得一样大，用户分不清谁管谁）。
         空类不摆页签（2026-11-18 用户点名：公用一张图片类都没有，「图片」还占一格，莫名其妙）；
         一个类里有多组时才摆 chips，点哪组看哪组——拍一拍面板同一条规矩。 */
      var stk = { book: 'public', cat: '表情包', gid: '', shelf: '', mng: false, mgGid: '' };
      /* 拍一拍面板记住上次停在哪一本、哪一组（跟 stk 同一条规矩）；
         mng/mgGid＝「我的」本册管理器的开合与展开的组（stk.mng/mgGid 同形）。 */
      var poke = { book: 'public', gid: '', mng: false, mgGid: '' };
      /* 群里拍谁（2026-11-21）：点成员头像那一刻记下的发言人 id。
         单聊恒空串；切了人就清（paintHero 的换人分支），别把上一位的名字带过来。 */
      var pokeSender = '';
      /* 拍一拍面板的目标名字与预览句：群里点了成员头像再开面板＝拍那位（言字卡 #184 同口径）；
         单聊/直接开＝这一位。 */
      function pokeTargetName() {
        return (XZ.isGroup() && pokeSender) ? XZ.memberName(XZ.contactId(), pokeSender) : XZ.contactName();
      }
      function pokeSayFor(action) {
        return XZ.pokeSay('me', action, undefined,
          (XZ.isGroup() && pokeSender) ? XZ.memberName(XZ.contactId(), pokeSender) : '');
      }

      /* ---------- 【想收到】＝抽一屉，两种模式（2026-11-19 用户口径，同日二改） ----------
         点【想收到】那枚 chip 只开抽屉视图，抽不抽由屉里两枚钮说了算：
           · **我自己抽**（wantMode='me'）：当场随机抽 2~10 张（XZ.stkWantDraw），洗一洗的短拍；
           · **请 TA 抽**（wantMode='ta'）：向联系人申请——先演 3 秒「静候」，
             到点掷「TA 答应的概率」（XZ.STK_WANT_OK_PCT，出厂 70）：答应了 TA 给你抽一屉；
             拒绝了只落一块回话（「想了想，这次先没答应」）＋一枚 toast，
             **不抽也不消费冷却**——可以再求一次，或者换自己抽。
         两种模式共用同一本冷却：每类（表情包/颜文字/emoji）各 10 分钟，
         **抽完才起算**（拒绝不算抽完），冷却钟存绝对时刻（wantDrawAt，「存时刻不存 setTimeout」口径）。
         静候那几秒只是演给眼睛的；抽到一半关面板／切类／退架子＝这屉不要了，不落账。 */
      var wantBusy = false, wantTimer = 0, wantMode = 'ta', wantRefuse = false;
      function wantDrawAtOf(cat) {
        return (XZ.stkWantDrawAt ? XZ.stkWantDrawAt(XZ.contactId())[cat] : 0) || 0;
      }
      function wantCoolLeft(cat) {
        var at = wantDrawAtOf(cat);
        return at ? at + (XZ.STK_WANT_COOL || 6e5) - Date.now() : 0;
      }
      /* 这一类「能不能抽」的两本账：raw＝库里这一类的卡数（去重、去内联 data:），
         ok＝再让开已在【喜欢】里的（core 抽取同一条口径——只让喜欢，别让上一屉：
         用 XZ.stkFavAt 会连【想收到】一起查，抽过一屉就把池子让空了）。
         ok=0 时不演静候——演完抽不出来更尴尬，空态里把话说清就行。 */
      function wantPoolInfo(cat) {
        var seen = {}, raw = 0, ok = 0;
        var like = XZ.stkFav ? (XZ.stkFav(XZ.contactId()).like || []) : [];
        (XZ.stickerGroups ? XZ.stickerGroups() : []).forEach(function (g) {
          if (g.cat !== cat) return;
          g.list.forEach(function (t) {
            if (typeof t !== 'string' || !t || /^data:/i.test(t)) return;
            if (seen[t]) return;
            seen[t] = 1;
            raw++;
            if (!like.some(function (r) { return r.t === t && r.cat === cat; })) ok++;
          });
        });
        return { raw: raw, ok: ok };
      }
      function coolSay(ms) {
        var s = Math.ceil(ms / 1000);
        var m = Math.floor(s / 60);
        s = s % 60;
        return m > 0 ? m + ' 分 ' + s + ' 秒' : s + ' 秒';
      }
      function wantAsk(mode) {
        if (wantBusy) return;
        var cat = stk.cat;
        wantRefuse = false;
        /* 冷却里点（按钮本就不在，这条只是防御）＝只看不抽。 */
        if (wantCoolLeft(cat) > 0) { stk.shelf = 'want'; paintStickers(); return; }
        if (!wantPoolInfo(cat).ok) { stk.shelf = 'want'; paintStickers(); return; }
        wantMode = mode === 'me' ? 'me' : 'ta';
        wantBusy = true;
        stk.shelf = 'want';
        paintStickers(); /* wantBusy 时正文＝等待块（文案随 wantMode 走） */
        var wait = wantMode === 'me' ? 800 : 3000;
        wantTimer = setTimeout(function () {
          wantTimer = 0;
          wantBusy = false;
          var p = root.querySelector('#stkPanel');
          /* 人走了（关了面板 / 切了类 / 退了架子）＝这屉不要了：不落账、不消费冷却。 */
          if (!p || p.hidden || stk.shelf !== 'want' || stk.cat !== cat) return;
          if (wantMode === 'ta') {
            /* 请 TA 抽：TA 答应有概率（XZ.STK_WANT_OK_PCT，出厂 70）——
               拒绝只落回话，不抽、不消费冷却（「每抽完冷却 10 分钟」只认抽完的那一回）。 */
            var pct = Math.max(0, Math.min(100, Math.round(+XZ.STK_WANT_OK_PCT || 0) || 0));
            if (!(Math.random() * 100 < pct)) {
              wantRefuse = true;
              paintStickers();
              XZ.toast('「' + XZ.contactName() + '」这次没有答应');
              return;
            }
          }
          XZ.stkWantDraw(XZ.contactId(), cat, wantMode);
          paintStickers();
        }, wait);
      }

      function toggleStickers() {
        var p = root.querySelector('#stkPanel');
        if (!p) return;
        if (!p.hidden) { hidePanels(); return; }
        hidePanels();
        pickStickerTab();
        paintStickers();
        revealPanel(p);
        markNav('sticker', true);
        bottom();
      }

      /* 抽字卡面板：壳的开合照表情包面板同一副规矩（同时只开一块、开时点亮自己那枚钮）。
         本体每次现挂（XZ.cdPaneMount = view-profile 的 paneCards）——root 一卸，
         静候中的那屉由 paneCards 自己的 isConnected 守卫掐断，不留跑空的钟。 */
      function toggleCards() {
        var p = root.querySelector('#cdPanel');
        if (!p) return;
        if (!p.hidden) { hidePanels(); return; }
        hidePanels();
        if (XZ.cdPaneMount) XZ.cdPaneMount(p, XZ.contactId());
        revealPanel(p);
        markNav('cards', true);
        bottom();
      }

      /* 打开时落在「有东西可看」的那一格：上次停的地方还有卡就用它。
         先在**当前这本书**里找第一个有卡的类——这本书整个空了才借另一本。
         （旧版从公用开始扫，点「专属」会被弹回公用——书是用户亲手点的，不许弹。） */
      /* 面板浏览口径＝三本一起看（2026-11-20 加「我的」）：公用/专属/我的。
         注意【想收到】的抽取池（wantPoolInfo）仍走 XZ.stickerGroups 两本——
         TA 替你挑东西，不摸「我的」这本私账。 */
      function stkAll() {
        return XZ.stickerGroupsAll ? XZ.stickerGroupsAll() : (XZ.stickerGroups ? XZ.stickerGroups() : []);
      }
      function pickStickerTab() {
        var all = stkAll();
        if (all.some(function (g) { return g.scope === stk.book && g.cat === stk.cat; })) return;
        var here = XZ.STK_CATS.filter(function (c) {
          return all.some(function (g) { return g.scope === stk.book && g.cat === c; });
        });
        if (here.length) { stk.cat = here[0]; return; }
        /* 开面板那一刻的兜底：这本书四类全空，就按 公用→专属→我的 找第一本有货的。 */
        var rest = ['public', 'own', 'mine'].filter(function (b) { return b !== stk.book; });
        for (var i = 0; i < rest.length; i++) {
          var there = XZ.STK_CATS.filter(function (c) {
            return all.some(function (g) { return g.scope === rest[i] && g.cat === c; });
          });
          if (there.length) { stk.book = rest[i]; stk.cat = there[0]; return; }
        }
      }

      /* 点书之后只在本书里找落脚的类：书是用户亲手点的，空了就摆空态指路，
         **绝不借另一本**（借了＝点专属被弹回公用）。 */
      function pickStickerCat() {
        var all = stkAll();
        if (all.some(function (g) { return g.scope === stk.book && g.cat === stk.cat; })) return;
        var here = XZ.STK_CATS.filter(function (c) {
          return all.some(function (g) { return g.scope === stk.book && g.cat === c; });
        });
        if (here.length) stk.cat = here[0];
      }

      /* 点击行为模式钮（2026-11-20 从分类行下面那排搬进**顶栏**——原来单独占一行，
         挡住下面的分组 chips；言字卡「自动 · 切换」同款一枚短词胶囊）：
           真图两类（表情包/图片）三档：自动／插入／直发（XZ.stkSendMode）；
           文字两类（颜文字/emoji）两档：直发／填入（XZ.stkTextMode，2026-11-20 新增）。
         长句活在 title/aria 里；点一下循环，回执走 toast，改完立即生效（点击时现读）。 */
      function hdModeChip() {
        var isImg = stk.cat === '表情包' || stk.cat === '图片';
        var say, sub;
        if (isImg) {
          var m = XZ.stkSendMode ? XZ.stkSendMode() : 'auto';
          say = (m === 'insert' ? '插入' : m === 'direct' ? '直发' : '自动') + ' · 切换';
          sub = m === 'insert' ? '点表情包会先放进输入栏，可以连点多张；点「发送」时它们会跟文字一起发出去'
            : m === 'direct' ? '点表情包会当场单独发出；输入栏里的字原样留着'
            : '有字时点会插进去、随文字一起发；没字时点会直接发出。点这里可改成「总是插入」或「总是直接发送」';
        } else {
          var t = XZ.stkTextMode ? XZ.stkTextMode() : 'direct';
          say = (t === 'fill' ? '填入' : '直发') + ' · 切换';
          sub = t === 'fill' ? '点' + stk.cat + '会先填进输入栏，可以连点多条；点「发送」才发出'
            : '点' + stk.cat + '会当场发出。点这里可改成「先填进输入栏」';
        }
        return '<button type="button" class="stk-mode" data-act="stk-mode" title="' + XZ.esc(sub) +
          '" aria-label="' + XZ.esc(sub) + '">' + say + '</button>';
      }

      /* 「我的」管理器（2026-11-20）：本书内就地管理——建组/改组名/删组/添卡/删卡，
         不跳字卡库（这本册子本来就不住在库里）。文字两类 textarea 一行一条；
         真图两类 file input 逐张压缩落库（装扮池批量同款：一张一张串行、独立成败、坏图计数跳过）。 */
      function myManagerBody() {
        var gs = XZ.myStkGroups ? XZ.myStkGroups() : [];
        var html = '<div class="stk-my">';
        html += '<div class="stk-my-new">' +
          '<select class="stk-my-cat" aria-label="新建组的类别">' +
          XZ.STK_CATS.map(function (c) {
            return '<option value="' + c + '"' + (c === stk.cat ? ' selected' : '') + '>' + c + '</option>';
          }).join('') +
          '</select>' +
          '<input type="text" class="rp-input stk-my-nm" placeholder="新组名（留空用类别名）">' +
          '<button class="stk-go" type="button" data-myact="new">新建组</button>' +
          '</div>';
        if (!gs.length) html += '<div class="stk-my-none">还没有组。上面建一组，再往里添卡。</div>';
        gs.forEach(function (g) {
          var open = stk.mgGid === g.id;
          html += '<div class="stk-my-g' + (open ? ' open' : '') + '">' +
            '<button type="button" class="stk-my-head" data-myopen="' + g.id + '">' +
            '<span class="stk-my-tag">' + XZ.esc(g.cat) + '</span>' +
            '<b>' + XZ.esc(g.name) + '</b><i>' + g.list.length + '</i></button>';
          if (open) {
            html += '<div class="stk-my-detail">' +
              '<div class="stk-my-row">' +
              '<input type="text" class="rp-input stk-my-nm2" value="' + XZ.esc(g.name) + '" maxlength="20" aria-label="组名">' +
              '<button class="stk-go" type="button" data-myact="rename" data-mg="' + g.id + '">改组名</button>' +
              '<button class="stk-go danger" type="button" data-myact="delgroup" data-mg="' + g.id + '">删组</button>' +
              '</div>';
            if (g.cat === '表情包' || g.cat === '图片') {
              html += '<div class="stk-my-addrow">' +
                '<label class="stk-go stk-my-file">添加图片（可多选）' +
                '<input type="file" accept="image/*" multiple hidden data-myfile="' + g.id + '">' +
                '</label></div>';
            } else {
              html += '<div class="stk-my-addrow">' +
                '<textarea class="rp-input stk-my-tx" rows="3" placeholder="一行一条，可一次贴多行"></textarea>' +
                '<button class="stk-go" type="button" data-myact="addtx" data-mg="' + g.id + '">添加</button>' +
                '</div>';
            }
            var pic = g.cat === '表情包' || g.cat === '图片';
            html += '<div class="stk-my-cards">' + g.list.map(function (c) {
              if (pic) {
                return '<span class="stk-my-c"><img alt="" data-ref="' + XZ.esc(c) + '">' +
                  '<button type="button" class="stk-my-x" data-mydel="' + g.id + '" data-myc="' + XZ.esc(c) + '" aria-label="删除这张">×</button></span>';
              }
              return '<span class="stk-my-c t"><span class="stk-my-tx">' + XZ.esc(c) + '</span>' +
                '<button type="button" class="stk-my-x" data-mydel="' + g.id + '" data-myc="' + XZ.esc(c) + '" aria-label="删除这条">×</button></span>';
            }).join('') + (g.list.length ? '' : '<span class="stk-my-none">组里还没有卡。</span>') + '</div>';
            html += '</div>';
          }
          html += '</div>';
        });
        html += '</div>';
        return html;
      }

      function paintStickers() {
        var p = root.querySelector('#stkPanel');
        if (!p) return;
        var all = stkAll();
        function countOf(book, cat) {
          return all.filter(function (g) { return g.scope === book && g.cat === cat; })
            .reduce(function (n, g) { return n + g.list.length; }, 0);
        }
        /* 三本书（2026-11-20 加「我的」）：公用 = 库里公用的；专属 = 库里绑给这一位的；
           我的 = 我自己攒的（data.myStk，管理就在本书里：管理钮开本册管理器）。 */
        var books = '<button type="button" data-book="public"' + (stk.book === 'public' ? ' class="on"' : '') + '>公用</button>' +
          '<button type="button" data-book="own"' + (stk.book === 'own' ? ' class="on"' : '') + '>专属</button>' +
          '<button type="button" data-book="mine"' + (stk.book === 'mine' ? ' class="on"' : '') + '>我的</button>';
        /* 空类不摆页签：一张卡都没有的类占着一格，看着像坏了。整本书空了才整排收起。 */
        var catList = XZ.STK_CATS.filter(function (c) { return countOf(stk.book, c) > 0; });
        var cats = catList.map(function (c) {
          return '<button type="button" data-cat="' + c + '"' + (c === stk.cat ? ' class="on"' : '') + '>' +
            c + '<i>' + countOf(stk.book, c) + '</i></button>';
        }).join('');

        var groups = all.filter(function (g) { return g.scope === stk.book && g.cat === stk.cat; });
        /* 上次那组不在本书本类了就落回第一组（书或类换过都算不在了） */
        if (!groups.some(function (g) { return g.id === stk.gid; })) {
          stk.gid = groups.length ? groups[0].id : '';
        }
        var cur = null;
        groups.forEach(function (g) { if (g.id === stk.gid) cur = g; });
        var many = groups.length > 1;

        /* 表情收纳的两个架子（2026-11-18；【想收到】2026-11-19 改制）：摆在这一排 chips 的**最左边**，
            一道竖线隔开。两类三条路子，别混：
            · 只有「表情包 / 颜文字 / emoji」三类有架子（core 的 XZ.STK_FAV_CATS）；图片不摆。
            · 【喜欢】是概率收纳（机制不变）：TA 发的、我发的，按 stkLikePct 记进来；
              认「这一类 ＋ 这一本」，切书切类都跟着走。
            · 【想收到】是 TA 随机抽取：点那枚 chip 就让 TA 抽一屉 2~10 张，
              整屉覆盖上一回；**公用专属两本一起摆**（TA 挑东西不分会哪本），
              三类各有一本 10 分钟冷却（wantDrawAt 按类记账）。 */
        var fav = (XZ.stkFav && XZ.contactId) ? XZ.stkFav(XZ.contactId()) : { like: [], want: [] };
        var canFav = (XZ.STK_FAV_CATS || []).indexOf(stk.cat) >= 0;
        /* 图片那一类没有架子：停在上面的架子要清掉，不然切过来还剩个空壳状态 */
        if (!canFav) stk.shelf = '';
        function favOf(shelf, book) {
          var list = (fav[shelf] || []).filter(function (r) { return r.cat === stk.cat; });
          /* 【喜欢】仍认「这一类 ＋ 这一本」（机制不变）；【想收到】不分书。 */
          if (shelf === 'like') list = list.filter(function (r) { return r.book === book; });
          return list;
        }
        var shelfChips = canFav ? (XZ.STK_SHELVES || []).map(function (x) {
          return '<button type="button" class="pk-chip shelf' + (stk.shelf === x.k ? ' on' : '') +
            '" data-shelf="' + x.k + '">' + x.n + '<i>' + favOf(x.k, stk.book).length + '</i></button>';
        }).join('') : '';

        /* 分组 chips：一行横滚，点哪组看哪组（拍一拍面板 .pk-chip 同形）。
           只有一组不摆——一个标题重复一遍，是噪音。
           两个架子在的时候这一排恒在（哪怕只有一组）：架子本身就住在这排里。 */
        var groupChips = many ? groups.map(function (g) {
          return '<button type="button" class="pk-chip' + (g.id === stk.gid && !stk.shelf ? ' on' : '') + '" data-g="' + g.id + '">' +
            XZ.esc(g.n) + '<i>' + g.list.length + '</i></button>';
        }).join('') : '';
        var chips = (canFav || many)
          ? '<div class="pk-chips stk-gchips">' + shelfChips +
            (canFav && many ? '<span class="pk-sep" aria-hidden="true"></span>' : '') +
            groupChips + '</div>'
          : '';

        var body;
        if (stk.shelf === 'want' && wantBusy) {
          /* 等待块（2026-11-19）：请 TA 抽＝静候 3 秒；我自己抽＝洗一洗的短拍。
             三枚点与「正在输入」同一副 blink 动画（--accent，全站那一支蓝做光）。 */
          body = '<div class="stk-wait">' +
            '<span class="stk-wdots" aria-hidden="true"><i></i><i></i><i></i></span>' +
            (wantMode === 'me'
              ? '<p>正在随机为你抽取…</p><span>洗一洗，马上就好</span>'
              : '<p>「' + XZ.esc(XZ.contactName()) + '」正在随机为你抽取中…</p>' +
                '<span>静候 3 秒 · TA 这就去挑想收到的' + XZ.esc(stk.cat) + '</span>') +
            '</div>';
        } else if (stk.shelf === 'want' && wantRefuse) {
          /* TA 没答应（2026-11-19 二改）：只落一块回话，不抽、不消费冷却——
             可以再求一次，或者换自己抽；别把「拒绝」做成一片死静。 */
          body = '<div class="stk-empty stk-refuse">' +
            '<p>「' + XZ.esc(XZ.contactName()) + '」想了想，这次先没答应。</p>' +
            '<span>可以再求一次，或者自己抽一屉——TA 点头不点头的分寸在 TA。</span>' +
            '<div class="stk-wrow">' +
            '<button class="stk-go" type="button" data-wact="ta">再求一次</button>' +
            '<button class="stk-go" type="button" data-wact="me">我自己抽</button>' +
            '</div></div>';
        } else if (stk.shelf) {
          var items = favOf(stk.shelf, stk.book).slice().sort(function (a, b) {
            return (b.at || 0) - (a.at || 0);
          });
          /* 【想收到】两种模式的抽屉钮（2026-11-19 二改）：冷却过了才摆，
             冷却里那一行只报时间与剩余。 */
          var wantLeft = stk.shelf === 'want' ? wantCoolLeft(stk.cat) : 0;
          var wantInfo = stk.shelf === 'want' ? wantPoolInfo(stk.cat) : { raw: 0, ok: 0 };
          function wantActRow() {
            return '<div class="stk-wrow">' +
              '<button class="stk-go" type="button" data-wact="me"' +
              ' title="当场随机抽 2~10 张，整屉覆盖上一回">我自己抽一屉</button>' +
              '<button class="stk-go" type="button" data-wact="ta"' +
              ' title="向 TA 申请让 TA 给你抽；TA 可能答应，也可能这次先不答应">请 ' +
              XZ.esc(XZ.taWord()) + ' 抽一屉</button>' +
              '</div>';
          }
          if (items.length) {
            var sPic = stk.cat === '表情包';
            var sThing = stk.cat === 'emoji';
            body = '<div class="stk-grp"><div class="stk-grid' + (sPic ? ' pic' : '') + (sThing ? ' thing' : '') + '">' +
              items.map(function (r) {
                var bk = (r.book === 'own' || r.book === 'mine') ? r.book : 'public';
                if (sPic) {
                  return '<button class="stk p" type="button" data-pic="' + XZ.esc(r.t) + '"' +
                    ' data-kind="sticker" data-fcat="' + XZ.esc(r.cat) + '" data-fbook="' +
                    XZ.esc(bk) + '">' +
                    '<img alt="" data-ref="' + XZ.esc(r.t) + '"></button>';
                }
                return '<button class="stk' + (sThing ? ' thing' : '') + '" type="button" data-t="' +
                  XZ.esc(r.t) + '" data-fcat="' + XZ.esc(r.cat) + '" data-fbook="' +
                  XZ.esc(bk) + '">' + XZ.esc(r.t) + '</button>';
              }).join('') +
              '</div></div>';
            /* 【想收到】的屉底：上回什么时候抽的、谁抽的 + 冷却还剩几分几秒；
               到点了紧跟着摆两枚模式钮（时间必须摆在明面上，2026-11-19 用户口径）。 */
            if (stk.shelf === 'want') {
              var wAt = wantDrawAtOf(stk.cat);
              if (wAt) {
                var wd = new Date(wAt);
                var byTxt = items[0] && items[0].by === 'me'
                  ? '我抽的' : XZ.taWord() + ' 抽的';
                body += '<div class="stk-wfoot"><span>上次抽取：' +
                  (wd.getMonth() + 1) + ' 月 ' + wd.getDate() + ' 日 ' + XZ.hm(wAt) +
                  ' · ' + byTxt +
                  (wantLeft > 0 ? ' · ' + coolSay(wantLeft) + '后能再抽' : '') +
                  '</span></div>';
              }
              if (wantLeft <= 0 && wantInfo.ok > 0) body += wantActRow();
            }
          } else {
            var shelfName = stk.shelf === 'like' ? '喜欢' : '想收到';
            if (stk.shelf === 'want') {
              /* 【想收到】空了要说清「为什么空、去哪儿办」：
                 一库里没这一类（去字卡库）；二这一类全在【喜欢】里（没得挑）；
                 三能抽只是还没抽过（两种模式自己挑）。 */
              var wp1, wp2, wbtn = '';
              if (!wantInfo.raw) {
                wp1 = '字卡库里还没有' + XZ.esc(stk.cat) + '。';
                wp2 = '添几张，才有得为你挑。';
                wbtn = '<button class="stk-go" type="button" data-act="stk-manage">去字卡库</button>';
              } else if (!wantInfo.ok) {
                wp1 = '这一类的都进过【喜欢】了。';
                wp2 = '往字卡库再添几张新的，才有得为你挑。';
                wbtn = '<button class="stk-go" type="button" data-act="stk-manage">去字卡库</button>';
              } else {
                wp1 = '还没有抽过这一类。';
                wp2 = '自己抽一屉，或向 TA 申请让 TA 给你抽——都是 2~10 张，新的一屉盖过旧的。';
              }
              body = '<div class="stk-empty">' +
                '<p>' + wp1 + '</p><span>' + wp2 + '</span>' + wbtn +
                (wantInfo.ok && wantLeft <= 0 ? wantActRow() : '') +
                '</div>';
            } else {
              /* 空架子要**说清怎么才会有**，并指路另一本——不然点了喜欢只见一片空白，
                 跟「坏了」分不清（本仓零容忍的那一族）。 */
              var otherBook = stk.book === 'mine' ? 'public' : (stk.book === 'public' ? 'own' : 'public');
              var otherN = favOf(stk.shelf, otherBook).length;
              body = '<div class="stk-empty">' +
                '<p>还没有收进【' + shelfName + '】的' + XZ.esc(stk.cat) + '。</p>' +
                '<span>' + XZ.esc(XZ.contactName()) + ' 用过的、或你发过的那一张，有概率记进这里；概率在回复设置的【聊天】里调。</span>' +
                (otherN ? '<button class="stk-go" type="button" data-act="stk-other">去' +
                  (otherBook === 'own' ? '专属' : '公用') + '看（' + otherN + '）</button>' : '') +
                '</div>';
            }
          }
        } else if (!groups.length) {
          if (stk.book === 'mine') {
            /* 「我的」这本书空了：去处就在本书里——开本册管理器现添，不指去字卡库。 */
            body = '<div class="stk-empty">' +
              '<p>这一本还没有' + XZ.esc(stk.cat) + '。</p>' +
              '<span>点右上「管理」现建一组，添几张进来。</span>' +
              '<button class="stk-go" type="button" data-act="stk-my-open">去添加</button>' +
              '</div>';
          } else {
            body = '<div class="stk-empty">' +
              '<p>这一本还没有' + XZ.esc(stk.cat) + '。</p>' +
              '<span>字卡库里添几张，这里就会出现。</span>' +
              '<button class="stk-go" type="button" data-act="stk-manage">去字卡库</button>' +
              '</div>';
          }
        } else {
          var thing = cur.g === 'thing';
          var pic = cur.kind === 'pic';
          body = '<div class="stk-grp">' +
            '<div class="stk-grid' + (thing ? ' thing' : '') + (pic ? ' pic' : '') + '">' +
            cur.list.map(function (t) {
              if (pic) {
                /* 档位随类目走：表情包＝110，图片＝220（照言字卡两档）。
                   data-fcat / data-fbook 只给「我发出去之后要不要进架子」用，
                   别跟抬头那排切书的 data-book 混用一个名（那枚绑的是筛书）。 */
                return '<button class="stk p" type="button" data-pic="' + XZ.esc(t) + '"' +
                  ' data-kind="' + (cur.cat === '图片' ? 'image' : 'sticker') + '"' +
                  ' data-fcat="' + XZ.esc(cur.cat) + '" data-fbook="' + XZ.esc(cur.scope || 'public') + '">' +
                  '<img alt="" data-ref="' + XZ.esc(t) + '"></button>';
              }
              return '<button class="stk' + (thing ? ' thing' : '') + '" type="button" data-t="' + XZ.esc(t) +
                '" data-fcat="' + XZ.esc(cur.cat) + '" data-fbook="' + XZ.esc(cur.scope || 'public') + '">' +
                XZ.esc(t) + '</button>';
            }).join('') +
            '</div></div>';
        }

        p.innerHTML =
          '<div class="stk-hd">' +
          '<span class="stk-t">表情包</span>' +
          '<div class="stk-books">' + books + '</div>' +
          hdModeChip() +
          '<button class="stk-mng" type="button" data-act="stk-manage">' +
          (stk.book === 'mine' && stk.mng ? '返回' : '管理') + '</button>' +
          '<button class="stk-x" type="button" data-act="stk-close">收起</button>' +
          '</div>' +
          (catList.length && !(stk.book === 'mine' && stk.mng) ? '<div class="stk-cats">' + cats + '</div>' : '') +
          (!(stk.book === 'mine' && stk.mng) ? chips : '') +
          '<div class="stk-body">' + (stk.book === 'mine' && stk.mng ? myManagerBody() : body) + '</div>';

        /* 真图的地址要从本机取回来 */
        p.querySelectorAll('img[data-ref]').forEach(function (img) {
          var ref = img.getAttribute('data-ref');
          if (!ref) return;
          if (/^(data:|https?:)/i.test(ref)) { img.src = ref; return; }
          if (ref.indexOf(XZ.IDB_PREFIX) === 0) {
            XZ.media.url(ref.slice(XZ.IDB_PREFIX.length)).then(function (u) {
              if (u) img.src = u;
            }).catch(function () {});
          }
        });
        p.querySelectorAll('[data-book]').forEach(function (b) {
          b.addEventListener('click', function () {
            var changed = stk.book !== b.dataset.book;
            stk.book = b.dataset.book;
            if (changed) {
              stk.mng = false; stk.mgGid = '';  /* 换书＝退出管理器，别把 A 本的管理界面摆进 B 本 */
              pickStickerCat();
            }
            paintStickers();  /* 点同一本也重画：组在面板外被动过时（量具/导入），点一下书就是刷新 */
          });
        });
        p.querySelectorAll('[data-cat]').forEach(function (b) {
          /* 切类顺手把「拒绝」的那块回话收掉——它说的是上一类的事（2026-11-19）。 */
          b.addEventListener('click', function () { stk.cat = b.dataset.cat; wantRefuse = false; paintStickers(); });
        });
        p.querySelectorAll('.stk-gchips [data-shelf]').forEach(function (b) {
          b.addEventListener('click', function () {
            var k = b.dataset.shelf;
            /* 再点一下同一个架子＝退出架子、回到组（不用另给一枚「全部」）。
               静候中的那一拍顺手把钟停了——退出＝不要这屉了，冷却也没被消费。 */
            if (stk.shelf === k) {
              if (wantBusy && wantTimer) { clearTimeout(wantTimer); wantTimer = 0; wantBusy = false; }
              wantRefuse = false;
              stk.shelf = '';
              paintStickers();
              return;
            }
            /* 【想收到】＝开抽屉视图（2026-11-19 二改）：抽不抽、谁抽，由屉里
               两枚模式钮说了算（我自己抽／请 TA 抽），chip 不再直接触发抽取。 */
            if (k === 'want') { wantRefuse = false; stk.shelf = 'want'; paintStickers(); return; }
            stk.shelf = k;
            paintStickers();
          });
        });
        /* 两种模式的抽屉钮（2026-11-19 二改）：me＝当场随机；ta＝向联系人申请。 */
        p.querySelectorAll('[data-wact]').forEach(function (b) {
          b.addEventListener('click', function () { wantAsk(b.dataset.wact === 'me' ? 'me' : 'ta'); });
        });
        p.querySelectorAll('.stk-gchips .pk-chip[data-g]').forEach(function (b) {
          b.addEventListener('click', function () { stk.gid = b.dataset.g; stk.shelf = ''; paintStickers(); });
        });
        p.querySelectorAll('[data-act="stk-other"]').forEach(function (b) {
          b.addEventListener('click', function () {
            /* 另一本里才有这几张：只切书，不替他把架子/类也换掉 */
            stk.book = stk.book === 'public' ? 'own' : 'public';
            paintStickers();
          });
        });
        p.querySelectorAll('.stk[data-t]').forEach(function (b) {
          b.addEventListener('click', function () {
            /* 文字类两档（2026-11-20）：填入＝先进输入栏（面板不关、可连点），
               直发＝当场发出（旧行为）。架子（喜欢/想收到）里点出来的同一套分流。 */
            if ((XZ.stkTextMode ? XZ.stkTextMode() : 'direct') === 'fill') {
              fillTextToInput(b.dataset.t);
              return;
            }
            sendSticker(b.dataset.t, b.dataset.fcat, b.dataset.fbook);
          });
        });
        p.querySelectorAll('.stk[data-pic]').forEach(function (b) {
          b.addEventListener('click', function () {
            /* 点击行为三档（2026-11-19，言字卡同款）：insert＝先放进附件条
               （面板不关、可连点攒多张）；direct＝当场单独发；auto＝有字／有附件就插、
               空着就直发（旧行为）。架子（喜欢/想收到）里点出来的同一套分流。 */
            var ref = b.getAttribute('data-pic');
            var kind = b.getAttribute('data-kind');
            var cat = b.getAttribute('data-fcat');
            var book = b.getAttribute('data-fbook');
            var mode = XZ.stkSendMode ? XZ.stkSendMode() : 'auto';
            var inp = root.querySelector('#cxInput');
            var busy = attachList.length > 0 || (inp && inp.value.trim().length > 0);
            if (mode === 'insert' || (mode === 'auto' && busy)) {
              insertPic(ref, kind, cat, book);
              return;
            }
            sendPic(ref, kind, cat, book);
          });
        });
        p.querySelectorAll('[data-act="stk-mode"]').forEach(function (b) {
          b.addEventListener('click', function () {
            /* 顶栏那枚模式钮：真图两类掷图片三档，文字两类掷文字两档——两枚独立记忆。 */
            var isImg = stk.cat === '表情包' || stk.cat === '图片';
            if (isImg) {
              var next = XZ.stkSendModeNext();
              XZ.stkSendModeSet(next);
              XZ.toast(next === 'insert' ? '已切换：点表情包先放进输入栏，可攒多张一起发'
                : next === 'direct' ? '已切换：点表情包当场单独发出'
                : '已切换：有字就插进去一起发，没字就直接发出');
            } else {
              var toFill = (XZ.stkTextMode ? XZ.stkTextMode() : 'direct') !== 'fill';
              XZ.stkTextModeSet(toFill ? 'fill' : 'direct');
              XZ.toast(toFill ? '已切换：点' + stk.cat + '先填进输入栏，可连点多条'
                : '已切换：点' + stk.cat + '当场发出');
            }
            paintStickers();
          });
        });
        p.querySelectorAll('[data-act="stk-close"]').forEach(function (b) {
          b.addEventListener('click', hidePanels);
        });
        /* 「管理」两副面孔（2026-11-20）：公用/专属 → 直达字卡库的**这一格**
           （跳过去还停在主字卡，等于让人再找一次）；「我的」→ 就地开/关本册管理器。 */
        p.querySelectorAll('[data-act="stk-manage"]').forEach(function (b) {
          b.addEventListener('click', function () {
            if (stk.book === 'mine') { stk.mng = !stk.mng; stk.mgGid = ''; paintStickers(); return; }
            hidePanels();
            location.hash = '#/cards?scope=' + encodeURIComponent(stk.book) +
              '&cat=' + encodeURIComponent(stk.cat);
          });
        });
        /* 「我的」管理器的事件（2026-11-20）。建组/改组名/删组/添文字卡在这里；
           图片走 file input 的 change（下面一段）；删卡走每张卡上那枚 ×。 */
        p.querySelectorAll('[data-act="stk-my-open"]').forEach(function (b) {
          b.addEventListener('click', function () { stk.mng = true; paintStickers(); });
        });
        p.querySelectorAll('[data-myopen]').forEach(function (b) {
          b.addEventListener('click', function () {
            stk.mgGid = stk.mgGid === b.dataset.myopen ? '' : b.dataset.myopen;
            paintStickers();
          });
        });
        p.querySelectorAll('[data-myact]').forEach(function (b) {
          b.addEventListener('click', function () {
            var act = b.dataset.myact;
            if (act === 'new') {
              var catSel = p.querySelector('.stk-my-cat');
              var nmEl = p.querySelector('.stk-my-new .stk-my-nm');
              var g = XZ.myStkAddGroup(catSel ? catSel.value : stk.cat, nmEl ? nmEl.value : '');
              if (g) { stk.mgGid = g.id; XZ.toast('组建好了，往里添几张'); }
              paintStickers();
              return;
            }
            var gid = b.dataset.mg;
            if (act === 'rename') {
              var row = p.querySelector('.stk-my-g.open .stk-my-nm2');
              if (row && !XZ.myStkRenameGroup(gid, row.value)) XZ.toast('组名没变');
              paintStickers();
              return;
            }
            if (act === 'delgroup') {
              var g0 = XZ.myStkGroup(gid);
              if (!g0) return;
              var doDel = g0.list.length
                ? XZ.confirm({ title: '删掉「' + g0.name + '」', body: '组里 ' + g0.list.length + ' 张一起删，收不回来。', okText: '删组', danger: true })
                : Promise.resolve(true);
              doDel.then(function (yes) {
                if (!yes) return;
                XZ.myStkDelGroup(gid);
                if (stk.mgGid === gid) stk.mgGid = '';
                paintStickers();
              });
              return;
            }
            if (act === 'addtx') {
              var tx = p.querySelector('.stk-my-g.open .stk-my-tx');
              var lines = tx ? tx.value.split('\n').map(function (s) { return s.trim(); })
                .filter(function (s) { return s; }) : [];
              if (!lines.length) { XZ.toast('先写几条，一行一条'); return; }
              var n = XZ.myStkAddCards(gid, lines);
              XZ.toast(n === lines.length ? '添了 ' + n + ' 条' : '添了 ' + n + ' 条，重复的让开了');
              paintStickers();
              return;
            }
          });
        });
        /* 真图两类添图（2026-11-20）：file input 逐张压缩落库——装扮池批量同款，
           一张一张串行、每张独立成败，坏图计数跳过（并行等齐的旧写法碰一张坏图就整批卡死）。 */
        p.querySelectorAll('input[data-myfile]').forEach(function (f) {
          f.addEventListener('change', function () {
            var gid = f.dataset.myfile;
            var fs = Array.prototype.slice.call(f.files || []);
            f.value = '';
            if (!fs.length || !gid) return;
            var ok = 0, fail = 0, chain = Promise.resolve();
            fs.forEach(function (file) {
              chain = chain.then(function () {
                return new Promise(function (done) {
                  function got(url) {
                    if (!url) { fail++; done(); return; }
                    XZ.media.putData(url).then(function (r) {
                      if (r && r.key && XZ.myStkAddCards(gid, ['idb:' + r.key])) ok++;
                      else fail++;
                      done();
                    }, function () { fail++; done(); });
                  }
                  function bad() { fail++; done(); }
                  try { XZ.readImageScaled(file, XZ.picPx ? XZ.picPx('chuanxun') : 900, got, bad); }
                  catch (e) { bad(); }
                });
              });
            });
            chain.then(function () {
              XZ.toast(ok ? '添了 ' + ok + ' 张' + (fail ? '，' + fail + ' 张没读出来/存不下' : '')
                : '这些图都读不出来或存不下，换几张试试。');
              paintStickers();
            });
          });
        });
        p.querySelectorAll('.stk-my-x').forEach(function (b) {
          b.addEventListener('click', function () {
            if (XZ.myStkDelCards(b.dataset.mydel, [b.dataset.myc])) paintStickers();
          });
        });
      }

      /* 「插入」档（2026-11-19）：这一张先放进输入栏上方的附件条，面板不关、
         不发消息——攒到点「发送」那一刻跟文字同一条气泡走（图文并发）。
         卡面来源（cat/book）跟着附件走，真发出时在 send() 里走 collectMine——
         「我发出去的那张才算」，中途拿 × 摘掉的不过账。 */
      function insertPic(ref, kind, cat, book) {        if (!ref) return;
        var hasKey = ref.indexOf(XZ.IDB_PREFIX) === 0;
        addAttach({
          k: hasKey ? ref.slice(XZ.IDB_PREFIX.length) : '',
          in: hasKey ? '' : ref,
          big: kind !== 'sticker',          /* 图片大档 220；表情包小档 110 */
          cat: cat || (kind === 'sticker' ? '表情包' : '图片'),
          book: (book === 'own' || book === 'mine') ? book : 'public'
        });
      }

      function sendPic(ref, kind, cat, book) {
        if (!ref) return;
        var hasKey = ref.indexOf(XZ.IDB_PREFIX) === 0;
        var k = kind === 'sticker' ? 'sticker' : 'image';
        hidePanels(); /* 先收面板再落消息：贴底落在最终布局上（sendRp 同口径） */
        XZ.push('me', '', hasKey
          ? { kind: 'image', imgKind: k, media: ref.slice(XZ.IDB_PREFIX.length) }
          : { kind: 'image', imgKind: k, media: '', inline: ref });
        XZ.touch();
        /* 只收钥匙不 collect 内联 dataURL：那种卡塞进架子＝把一张大图钉进 localStorage。
           面板里的卡都是 idb: 钥匙（导入时就落库了），走不到这一支。 */
        if (hasKey) collectMine(cat || (k === 'sticker' ? '表情包' : '图片'), ref, book);
        reply(false);
      }

      function sendSticker(t, cat, book) {
        if (!t) return;
        hidePanels(); /* 先收面板再落消息（sendPic 同口径） */
        XZ.push('me', t, { kind: 'sticker', sticker: t });
        XZ.touch();
        collectMine(cat, t, book);
        reply(false);
      }

      /* 「填入」档（2026-11-20，言字卡 insertTextToChatInput 同款）：颜文字/emoji
         先进输入栏，面板不关、可连点多条；发不发、跟什么字一起发，由「发送」定。
         已有字时先隔一个空格再接，别把两条颜文字黏成一个词。 */
      function fillTextToInput(t) {
        if (!t) return;
        var inp = root.querySelector('#cxInput');
        if (!inp) return;
        var cur = inp.value;
        inp.value = cur ? (/[ \t]$/.test(cur) ? cur + t : cur + ' ' + t) : t;
        syncSendState();
        try { inp.focus(); } catch (e) {}
      }

      /* 我发出去的那张也可能被 TA 收进【喜欢】/【想收到】（2026-11-18 用户补：
         「应该在我使用时，也有概率被联系人归入」）。掷签、查重、落库全在 core 的
         XZ.stkFavCollect 一处，这里只报「我刚用了哪一张、哪一类、哪一本」。 */
      function collectMine(cat, card, book) {
        if (!XZ.stkFavCollect || !cat || !card) return;
        XZ.stkFavCollect(XZ.contactId(), { cat: cat, card: card, book: (book === 'own' || book === 'mine') ? book : 'public' });
      }

      /* ---------- 拍一拍 ----------
         照言字卡那套重排（2026-11-18 用户报「库里导入了拍一拍，面板不显示」）：
         入口 2026-11-18 起改在「字卡」抽屉里（底栏那枚格子让给了红包）。
           · 抬头三枚页签：公用 / 专属 / 我的（2026-11-21 加第三本，表情包面板
             同一副骨架——「我的」＝我自己攒的册子，data.myPoke，跟字卡库硬隔离，
             管理就在本书里：右上「管理」开本册管理器，公用/专属照旧去字卡库）；
           · 分组 chips 一行横滚，带张数，点哪组看哪组——以前是把所有组
             连名带卡摊成一长条，组一多就成了没有落点的流水；
           · 头一条永远是「只是拍一拍」＝不带动作；
           · 底下能现写一句：存进**当前选中的组**（「我的」书一组都没有时
             自动建「常用」组），或直接拍。
         取数走 XZ.pokeGroupsFor（我能发的口径）：总闸、停用不再把面板掏空——
         以前用的是 pokeGroups（TA 抽话的口径），「这一位从哪儿取卡」的闸一关，
         明明库里有拍一拍，面板也空成「库里还没有」；「我的」书也只进这条浏览口径，
         TA 主动拍的池（pokeGroups/pokePick）永不摸这本私账。
         每条两行：上面是库里的**原文**，下面是发出去**实际的那一行**
         （差一个人称，得让人当场看见）。名字一律现取（XZ.pokeSay），
         改了名历史那几行跟着改。
         列表两列网格（2026-11-20 用户报「一行只有一个拍一拍，页面很多空白」）：
         每条两行不变，短句一屏放两倍；长句就地折行，空态跨两列。 */
      function togglePoke() {
        var p = root.querySelector('#pokePanel');
        if (!p) return;
        if (!p.hidden) { hidePanels(); return; }
         hidePanels();
         pickPokeBook();
         paintPoke();
         revealPanel(p);
         /* 入口＝聊天页里点 TA 的头像（2026-11-18 用户删掉字卡抽屉里那枚）：
            没有对应的功能钮，不点亮谁；面板仍兼在 hidePanels 的统一熄灯体系里。 */
         bottom();
      }

      /* 只在**打开那一刻**挑一本有东西的书；进来之后的页签点击不再自动弹走——
         专属书删空了用户点「专属」就该看见空态与去处，弹回公用书等于把路藏了。
         开面板那一刻的兜底：这本书整个空了，按 公用→专属→我的 找第一本有货的。 */
      function pickPokeBook() {
        var all = XZ.pokeGroupsFor ? XZ.pokeGroupsFor() : [];
        if (all.some(function (g) { return g.scope === poke.book; })) return;
        var rest = ['public', 'own', 'mine'].filter(function (b) { return b !== poke.book; });
        for (var i = 0; i < rest.length; i++) {
          var has = all.some(function (g) { return g.scope === rest[i]; });
          if (has) { poke.book = rest[i]; return; }
        }
      }

      /* 「我的」本册管理器（2026-11-21，表情包 myManagerBody 同一副骨架，少一层类）：
         就地建组/改组名/删组/添句（textarea 一行一句）/删句，不跳字卡库——
         这本册子本来就不住在库里。零件全借 .stk-my*，材质照面板那张纸。 */
      function pokeManagerBody() {
        var gs = XZ.myPokeGroups ? XZ.myPokeGroups() : [];
        var html = '<div class="stk-my">';
        html += '<div class="stk-my-new">' +
          '<input type="text" class="rp-input stk-my-nm" placeholder="新组名（留空用「常用」）" maxlength="20">' +
          '<button class="stk-go" type="button" data-myact="new">新建组</button>' +
          '</div>';
        if (!gs.length) html += '<div class="stk-my-none">还没有组。上面建一组，再往里添几句。</div>';
        gs.forEach(function (g) {
          var open = poke.mgGid === g.id;
          html += '<div class="stk-my-g' + (open ? ' open' : '') + '">' +
            '<button type="button" class="stk-my-head" data-myopen="' + g.id + '">' +
            '<b>' + XZ.esc(g.name) + '</b><i>' + g.list.length + '</i></button>';
          if (open) {
            html += '<div class="stk-my-detail">' +
              '<div class="stk-my-row">' +
              '<input type="text" class="rp-input stk-my-nm2" value="' + XZ.esc(g.name) + '" maxlength="20" aria-label="组名">' +
              '<button class="stk-go" type="button" data-myact="rename" data-mg="' + g.id + '">改组名</button>' +
              '<button class="stk-go danger" type="button" data-myact="delgroup" data-mg="' + g.id + '">删组</button>' +
              '</div>' +
              '<div class="stk-my-addrow">' +
              '<textarea class="rp-input stk-my-tx" rows="3" placeholder="一行一句动作，可一次贴多行"></textarea>' +
              '<button class="stk-go" type="button" data-myact="addtx" data-mg="' + g.id + '">添加</button>' +
              '</div>' +
              '<div class="stk-my-cards">' + g.list.map(function (c) {
                return '<span class="stk-my-c t"><span class="stk-my-tx">' + XZ.esc(c) + '</span>' +
                  '<button type="button" class="stk-my-x" data-mydel="' + g.id + '" data-myc="' + XZ.esc(c) + '" aria-label="删除这句">×</button></span>';
              }).join('') + (g.list.length ? '' : '<span class="stk-my-none">组里还没有句子。</span>') + '</div>' +
              '</div>';
          }
          html += '</div>';
        });
        html += '</div>';
        return html;
      }

      function paintPoke() {
        var p = root.querySelector('#pokePanel');
        if (!p) return;
        var all = XZ.pokeGroupsFor ? XZ.pokeGroupsFor() : [];
        var groups = all.filter(function (g) { return g.scope === poke.book; });
        /* 上次那组不在了就落回本书第一组（书本身不换） */
        if (!groups.some(function (g) { return g.id === poke.gid; })) {
          poke.gid = groups.length ? groups[0].id : '';
        }
        var cur = null;
        groups.forEach(function (g) { if (g.id === poke.gid) cur = g; });
        var mngOpen = poke.book === 'mine' && poke.mng;

        /* 三本书（2026-11-21 加「我的」）：公用 = 库里公用的；专属 = 库里绑给这一位的；
           我的 = 我自己攒的（data.myPoke，管理就在本书里：右上「管理」开本册管理器）。 */
        var books = '<button type="button" data-book="public"' + (poke.book === 'public' ? ' class="on"' : '') + '>公用</button>' +
          '<button type="button" data-book="own"' + (poke.book === 'own' ? ' class="on"' : '') + '>专属</button>' +
          '<button type="button" data-book="mine"' + (poke.book === 'mine' ? ' class="on"' : '') + '>我的</button>';

        var chips = groups.map(function (g) {
          return '<button type="button" class="pk-chip' + (g.id === poke.gid ? ' on' : '') + '" data-g="' + g.id + '"' +
            (g.off ? ' title="这一组在字卡库里已停用"' : '') + '>' +
            XZ.esc(g.n) + '<i>' + g.list.length + '</i></button>';
        }).join('');

        var body;
        if (!groups.length) {
          /* 书空了「只是拍一拍」也还在——拍一拍不因为库空就消失（言字卡同一条课）。 */
          if (poke.book === 'mine') {
            /* 「我的」空了去处就在本书里：开本册管理器现建组（这本册子不住在库里，
               不指去字卡库）；下面写一句「存入」也会自动建「常用」组接住。 */
            body =
              '<button type="button" class="pk-i" data-a="">' +
              '<span class="pk-say">只是拍一拍</span>' +
              '<span class="pk-line">' + XZ.esc(pokeSayFor('')) + '</span>' +
              '</button>' +
              '<div class="stk-empty">' +
              '<p>这一本还没有拍一拍。</p>' +
              '<span>点右上「管理」现建一组，添几句进来。</span>' +
              '<button class="stk-go" type="button" data-act="pk-my-open">去添加</button>' +
              '</div>';
          } else {
            /* 公用/专属空了指路字卡库：分类选「拍一拍」，添几张这里就有。 */
            body =
              '<button type="button" class="pk-i" data-a="">' +
              '<span class="pk-say">只是拍一拍</span>' +
              '<span class="pk-line">' + XZ.esc(pokeSayFor('')) + '</span>' +
              '</button>' +
              '<div class="stk-empty">' +
              '<p>' + (poke.book === 'own' ? '还没有专属拍一拍。' : '还没有公用拍一拍。') + '</p>' +
              '<span>字卡库里添几张（分类选「拍一拍」），这里就会出现。</span>' +
              '<button class="stk-go" type="button" data-act="pk-manage">去字卡库</button>' +
              '</div>';
          }
        } else {
          body =
            '<button type="button" class="pk-i" data-a="">' +
            '<span class="pk-say">只是拍一拍</span>' +
            '<span class="pk-line">' + XZ.esc(pokeSayFor('')) + '</span>' +
            '</button>' +
            (cur ? cur.list.map(function (a) {
              return '<button type="button" class="pk-i" data-a="' + XZ.esc(a) + '">' +
                '<span class="pk-say">' + XZ.esc(a) + '</span>' +
                '<span class="pk-line">' + XZ.esc(pokeSayFor(a)) + '</span>' +
                '</button>';
            }).join('') : '') +
            (cur && cur.off ? '<p class="pk-empty">「' + XZ.esc(cur.n) + '」在库里已停用：这里还能发，但 TA 不会抽到它。</p>' : '');
        }

        if (mngOpen) {
          /* 管理器整块换掉正文，底下那行「写一句/存入/拍」也收——
             管理视图里没有「当前组」可存（表情包面板同一副开合）。 */
          p.innerHTML =
            '<div class="stk-hd">' +
            '<span class="stk-t">拍 · ' + XZ.esc(pokeTargetName()) + '</span>' +
            '<div class="stk-books">' + books + '</div>' +
            '<button class="stk-mng" type="button" data-act="pk-mng">返回</button>' +
            '<button class="stk-x" type="button" data-act="pk-close">收起</button>' +
            '</div>' +
            '<div class="pk-body"><div class="stk-body">' + pokeManagerBody() + '</div></div>';
        } else {
          p.innerHTML =
            '<div class="stk-hd">' +
            '<span class="stk-t">拍 · ' + XZ.esc(pokeTargetName()) + '</span>' +
            '<div class="stk-books">' + books + '</div>' +
            (poke.book === 'mine' ? '<button class="stk-mng" type="button" data-act="pk-mng">管理</button>' : '') +
            '<button class="stk-x" type="button" data-act="pk-close">收起</button>' +
            '</div>' +
            '<div class="pk-chips"' + (groups.length ? '' : ' hidden') + '>' + chips + '</div>' +
            '<div class="pk-body">' +
            '<div class="pk-list">' + body + '</div>' +
            '<div class="pk-new">' +
            '<input id="pkInput" type="text" placeholder="写一句：拍了拍你的头" autocomplete="off" maxlength="40">' +
            '<button type="button" data-act="pk-save" title="存进当前选中的分组">存入</button>' +
            '<button type="button" data-act="pk-go">拍</button>' +
            '</div>' +
            '</div>';
        }

        p.querySelectorAll('[data-book]').forEach(function (b) {
          b.addEventListener('click', function () {
            var changed = poke.book !== b.dataset.book;
            poke.book = b.dataset.book;
            if (changed) { poke.mng = false; poke.mgGid = ''; } /* 换书＝退出管理器，别把 A 本的管理界面摆进 B 本 */
            paintPoke();
          });
        });
        p.querySelectorAll('.pk-chip').forEach(function (b) {
          b.addEventListener('click', function () { poke.gid = b.dataset.g; paintPoke(); });
        });
        p.querySelectorAll('.pk-i').forEach(function (b) {
          b.addEventListener('click', function () { doPoke(b.dataset.a || ''); });
        });
        p.querySelectorAll('[data-act="pk-close"]').forEach(function (b) {
          b.addEventListener('click', hidePanels);
        });
        /* 「管理」只在「我的」这一本摆：就地开/关本册管理器；
           公用/专属的管理住在字卡库，空态里那枚「去字卡库」管指路。 */
        p.querySelectorAll('[data-act="pk-mng"]').forEach(function (b) {
          b.addEventListener('click', function () { poke.mng = !poke.mng; poke.mgGid = ''; paintPoke(); });
        });
        /* 「我的」空态那枚「去添加」：直接进管理器，不换书。 */
        p.querySelectorAll('[data-act="pk-my-open"]').forEach(function (b) {
          b.addEventListener('click', function () { poke.mng = true; poke.mgGid = ''; paintPoke(); });
        });
        /* 「去字卡库」直达拍一拍那一格：跳过去还停在主字卡，等于让人再找一次。 */
        p.querySelectorAll('[data-act="pk-manage"]').forEach(function (b) {
          b.addEventListener('click', function () {
            hidePanels();
            location.hash = '#/cards?scope=' + encodeURIComponent(poke.book) +
              '&cat=' + encodeURIComponent('拍一拍');
          });
        });
        var inp = p.querySelector('#pkInput');
        if (inp) {
          inp.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); doPoke(inp.value.trim()); }
          });
        }
        p.querySelectorAll('[data-act="pk-go"]').forEach(function (b) {
          b.addEventListener('click', function () { doPoke(inp ? inp.value.trim() : ''); });
        });
        p.querySelectorAll('[data-act="pk-save"]').forEach(function (b) {
          b.addEventListener('click', function () {
            var t = inp ? inp.value.trim() : '';
            if (!t) {
              XZ.toast('先写一句要做的事，比如「拍了拍你的头」。');
              if (inp) inp.focus();
              return;
            }
            /* 存进**当前选中的组**（言字卡同口径）：哪组亮着就归哪组。
               公用/专属一组都没有时交给 pokeSave 去建组；
               「我的」一组都没有时自动建「常用」（日程字卡库空组下直接添
               会自动建「常用」同一条口径）。addCards / myPokeAddCards 自带原文去重。 */
            var r;
            if (poke.book === 'mine') {
              var g = cur || (XZ.myPokeAddGroup ? XZ.myPokeAddGroup('常用') : null);
              var mn = (g && XZ.myPokeAddCards) ? XZ.myPokeAddCards(g.id, [t]) : 0;
              r = { group: g, added: mn > 0 };
            } else if (cur) {
              var n = XZ.addCards(cur.id, [t]);
              r = { group: cur, added: n > 0 };
            } else {
              r = XZ.pokeSave(t);
            }
            XZ.touch();
            XZ.toast('存进「' + ((r && r.group && r.group.name) || '拍一拍') + '」，下次从上面挑。');
            paintPoke();
          });
        });
        /* 「我的」管理器的事件（表情包 stk-my 同一套）。建组/改组名/删组/添句在这里；
           删句走每句上那枚 ×（data-mydel）。 */
        p.querySelectorAll('[data-myopen]').forEach(function (b) {
          b.addEventListener('click', function () {
            poke.mgGid = poke.mgGid === b.dataset.myopen ? '' : b.dataset.myopen;
            paintPoke();
          });
        });
        p.querySelectorAll('[data-myact]').forEach(function (b) {
          b.addEventListener('click', function () {
            var act = b.dataset.myact;
            if (act === 'new') {
              var nmEl = p.querySelector('.stk-my-new .stk-my-nm');
              var g = XZ.myPokeAddGroup(nmEl ? nmEl.value : '');
              if (g) { poke.mgGid = g.id; XZ.toast('组建好了，往里添几句'); }
              paintPoke();
              return;
            }
            var gid = b.dataset.mg;
            if (act === 'rename') {
              var row = p.querySelector('.stk-my-g.open .stk-my-nm2');
              if (row && !XZ.myPokeRenameGroup(gid, row.value)) XZ.toast('组名没变');
              paintPoke();
              return;
            }
            if (act === 'delgroup') {
              var g0 = XZ.myPokeGroup(gid);
              if (!g0) return;
              var doDel = g0.list.length
                ? XZ.confirm({ title: '删掉「' + g0.name + '」', body: '组里 ' + g0.list.length + ' 句一起删，收不回来。', okText: '删组', danger: true })
                : Promise.resolve(true);
              doDel.then(function (yes) {
                if (!yes) return;
                XZ.myPokeDelGroup(gid);
                if (poke.mgGid === gid) poke.mgGid = '';
                paintPoke();
              });
              return;
            }
            if (act === 'addtx') {
              var tx = p.querySelector('.stk-my-g.open .stk-my-tx');
              var lines = tx ? tx.value.split('\n').map(function (s) { return s.trim(); })
                .filter(function (s) { return s; }) : [];
              if (!lines.length) { XZ.toast('先写几句，一行一句'); return; }
              var ad = XZ.myPokeAddCards(gid, lines);
              XZ.toast(ad === lines.length ? '添了 ' + ad + ' 句' : '添了 ' + ad + ' 句，重复的让开了');
              paintPoke();
              return;
            }
          });
        });
        p.querySelectorAll('.stk-my-x').forEach(function (b) {
          b.addEventListener('click', function () {
            if (XZ.myPokeDelCards(b.dataset.mydel, [b.dataset.myc])) paintPoke();
          });
        });
      }

      function doPoke(action) {
        var a = String(action || '').trim();
        /* 记录里存的是**动作原文**，不是拼好的那句：
           换一位、改名之后，历史那几行才跟着变。
           群里拍成员（2026-11-21）：m.pokeWho 记下拍的是谁——渲染、引用与导出
           都按那位现拼名字；回话也由被拍的那位来（言字卡 #184 同口径）。 */
        hidePanels(); /* 先收面板再落消息（sendPic 同口径） */
        var who = (XZ.isGroup() && pokeSender) ? pokeSender : '';
        XZ.push('me', a, { kind: 'poke', pokeWho: who });
        XZ.touch();
        reply(who ? { sender: who } : true);
      }

      /* ---------- 红包（2026-11-18 首版照 mochi；2026-11-21 重排成序字卡的礼帖） ----------
         用户原话：「发红包的 UI 和 mochi 太像了，不行，要设计序字卡自己的 ui」。
         正面＝**一张待写的礼帖**：抬头（给谁 · 我发/TA发）→ 金额（一个大输入框，
         中文大写当场跟着写）→ 一排常用数（小字，不是金额胶囊墙）→
         留言（书写线 ＋ 从字卡库挑一句）→ 落款（余额小字）→ 寄出。
         与 mochi 的五段表单（余额行 / 封面行 / 情侣特殊金额 / 随机幸运金额 / 自定义金额）
         就此分开；金额只有一处，封面搬去「设置」背面。
         「设置」翻到背面：封面（我/TA 各一张，存本机）＋ TA 自动发红包的概率与每日上限。
         账本在 core（XZ.rpWallet，单位分）；余额不足也照发（可透支为负）。
         聊天里是一张居中的红包卡（金额下带同一支 rpUpper 写的大写）：
         待领取 → 点开领取／长按退回／24 小时过期退回；
         我发出去的由 TA 在 3~8 秒内处置（rpRespond：九成领走、一成半退回、其余留着）。 */
      var rp = { side: 'out', fen: null, set: false };
      /* 一排常用数按从小到大排（旧口径 13.14 夹在 5200 与 1314 之间，读着一跳一跳）。 */
      var RP_SPECIAL_FEN = [520, 1314, 5200, 52000, 131400, 520000];
      var RP_THX = ['谢谢亲爱的～', '收到啦❤', '嘿嘿谢谢宝宝', '爱你哟', '🥰 谢谢', '开心！谢谢～', '么么哒'];
      var RP_THX_IN = ['被你领走啦～', '就知道你会手快', '嘿嘿，被你抢到了', '我的红包还合口味吗', '领了我的红包，说点好听的～', '手速可以呀😉'];
      var QIXI_DATES = ['2024-08-10', '2025-08-29', '2026-08-19', '2027-08-08', '2028-08-26', '2029-08-15', '2030-08-04'];
      function isQixi() {
        var d = new Date();
        var k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        return QIXI_DATES.indexOf(k) >= 0;
      }
      function pickOf(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
      /* mochi genRpAmount 的口径：四成抽特殊金额、八成 52000 元以内随机、
         其余在 TA 余额内随机；自动红包不受余额约束（可透支），只封顶。 */
      function genRpFen(cid) {
        var r = Math.random(), amt;
        if (r < 0.4) amt = pickOf(RP_SPECIAL_FEN);
        else if (r < 0.8) amt = Math.floor(Math.random() * 5200000) + 1;
        else amt = Math.floor(Math.random() * Math.max(1, XZ.rpWallet(cid).ta)) + 1;
        return Math.min(Math.max(1, Math.round(amt)), 5200000);
      }

      /* 中文大写金额（礼帖上「大写」那一行）：壹拾叁元壹角肆分 / 伍拾贰元整 / 心意。
         只认分，>0。财政大写从元起、角分不足补零、末尾写「整」。
         2026-11-21 用户「要设计序字卡自己的 UI」——把钱写成中文大写，是钱帖/支票的老写法，
         比 mochi 那面金额胶囊墙更贴「字」这个站。 */
      function rpUpper(fen) {
        fen = Math.round(fen || 0);
        if (!fen || fen <= 0) return '';
        var D = '零壹贰叁肆伍陆柒捌玖';
        var U = ['', '拾', '佰', '仟'];
        var G = ['', '万', '亿', '万亿'];
        var yuan = Math.floor(fen / 100);
        var jiao = Math.floor(fen / 10) % 10;
        var f = fen % 10;
        var s = '';
        if (yuan > 0) {
          var groups = [], n = yuan;
          while (n > 0) { groups.push(n % 10000); n = Math.floor(n / 10000); }
          var out = '';
          for (var gi = groups.length - 1; gi >= 0; gi--) {
            var g = groups[gi], gs = '', zero = false;
            for (var i = 3; i >= 0; i--) {
              var d = Math.floor(g / Math.pow(10, i)) % 10;
              if (d === 0) { if (gs) zero = true; }
              else {
                if (zero) { gs += '零'; zero = false; }
                gs += D[d] + U[i];
              }
            }
            if (gs) {
              if (out && g < 1000 && out.slice(-1) !== '零') out += '零';
              out += gs + G[gi];
            } else if (out && out.slice(-1) !== '零') {
              out += '零';
            }
          }
          out = out.replace(/零+$/, '').replace(/零{2,}/g, '零');
          s = out + '元';
        }
        if (!jiao && !f) s += '整';
        else {
          if (jiao) s += D[jiao] + '角';
          else if (s) s += '零';
          if (f) s += D[f] + '分';
        }
        return s;
      }

      /* 常用数的字面：5.2 元写「5.20」（有位小数就写两位），整数不拖零。 */
      function rpAmtLabel(f) {
        var v = (f || 0) / 100;
        return v % 1 === 0 ? String(v) : v.toFixed(2);
      }

      function toggleRp() {
        var p = root.querySelector('#rpPanel');
        if (!p) return;
        if (!p.hidden) { hidePanels(); return; }
        hidePanels();
        rp.side = 'out';
        rp.fen = null;
        rp.set = false;
        paintRp();
        revealPanel(p);
        markNav('rp', true);
        /* 面板形态：没有暗场可点，收起只走抬头那枚「收起」（与礼物屋／表情包同一条路）。 */
        p.onclick = null;
        bottom();
      }

      /* 封面册（v91）：我发 / TA 发各一本，一次可传多张，发时各自随机抽。
         设置背面按 side 画一格封面架：缩略图各带一枚小 ×，末尾一枚「＋ 添加」。 */
      function rpRenderCover() {
        var p = root.querySelector('#rpPanel');
        if (!p) return;
        ['out', 'in'].forEach(function (side) {
          var shelf = p.querySelector('[data-cover-shelf="' + side + '"]');
          var count = p.querySelector('[data-cover-count="' + side + '"]');
          if (!shelf) return;
          var keys = XZ.rpCoverKeys(side).slice();
          Promise.all(keys.map(function (k) {
            return XZ.idbGet(k).then(function (u) { return u ? { k: k, u: u } : null; })
              .catch(function () { return null; });
          })).then(function (imgs) {
            if (!shelf.parentNode) return;
            var live = imgs.filter(Boolean);
            if (count) count.textContent = '共 ' + live.length + ' 张 · 随机取用';
            shelf.innerHTML = live.map(function (o) {
              return '<span class="rp-covthumb"><img src="' + o.u + '" alt="">' +
                '<button type="button" class="rp-covx" data-act="rp-cover-del" data-side="' + side +
                '" data-key="' + XZ.esc(o.k) + '" aria-label="删除这张封面">×</button></span>';
            }).join('') +
              '<button type="button" class="rp-covadd" data-act="rp-cover-up" data-side="' + side + '">＋ 添加</button>';
          });
        });
      }

      function paintRp() {
        var p = root.querySelector('#rpPanel');
        if (!p) return;
        if (rp.set) { paintRpSettings(); return; }
        p.classList.remove('rp-lib-on');
        /* 2026-11-21 用户：「发红包的 UI 和 mochi 太像了」——整页重排成**一张待写的礼帖**：
           抬头（给谁 · 我发/TA发）→ 金额（唯一的输入主角，直接写在纸上）→
           一排常用数（小字，不是金额胶囊墙）→ 留言（书写线＋从字卡库挑一句）→
           落款（余额小字）→ 寄出。
           与 mochi 的分界：不再有「余额行 / 封面行 / 情侣特殊金额 / 随机幸运金额 / 自定义金额」
           五段表单；金额本身就是输入框，中文大写当场跟着写；留言能从站里的字卡库抽一张。
           ⚠ 类名留了 .rp-amt[data-rpfen] / .rp-amt.rand / #rpWish / [data-rpside] / .rp-balance，
             旧量具照旧按它们找（2026-11-21 前的口径没断）。 */
        var name = XZ.contactName();
        p.innerHTML =
          '<div class="stk-hd">' +
          '<span class="stk-t"><small>红包 · ' + XZ.esc(name) + '</small><b>写一张红包</b></span>' +
          '<button class="stk-mng" type="button" data-act="rp-set">设置</button>' +
          '<button class="stk-x" type="button" data-act="rp-close">收起</button>' +
          '</div>' +
          '<div class="rp-body">' +
          '<div class="rp-lede">' +
          '<span class="rp-to" id="rpTo"></span>' +
          '<span class="rp-side">' +
          '<button type="button" data-rpside="out" class="on">我发</button>' +
          '<button type="button" data-rpside="in">TA 发</button>' +
          '</span>' +
          '</div>' +
          '<label class="rp-hero">' +
          '<span class="rp-amtline">' +
          '<span class="cur">¥</span>' +
          '<input class="rp-amtin" id="rpAmt" type="text" inputmode="decimal" autocomplete="off" placeholder="0.00" aria-label="红包金额">' +
          '<span class="unit">元</span>' +
          '</span>' +
          '<span class="rp-upper" id="rpUpper"></span>' +
          '</label>' +
          '<div class="rp-sechd"><span>金额</span><span class="rp-secline"></span>' +
          '<button class="rp-amt rand" type="button" data-act="rp-draw">抽一个</button></div>' +
          '<div class="rp-picks">' +
          RP_SPECIAL_FEN.map(function (f) {
            return '<button type="button" class="rp-amt" data-rpfen="' + f + '">' + rpAmtLabel(f) + '</button>';
          }).join('') +
          '</div>' +
          '<div class="rp-wish">' +
          '<div class="rp-wishline">' +
          '<span class="q">“</span>' +
          '<input class="rp-wishin" id="rpWish" type="text" maxlength="40" placeholder="写一句心意，或从字卡库里挑">' +
          '<span class="q">”</span>' +
          '</div>' +
          '<div class="rp-wishacts">' +
          '<button class="rp-link" type="button" data-act="rp-lib">从字卡库挑一句</button>' +
          '<span class="rp-libn" id="rpLibN"></span>' +
          '</div>' +
          '<div class="rp-lib" id="rpLib" hidden></div>' +
          '</div>' +
          '<button class="rp-balance" type="button" data-act="rp-edit" title="申请余额"></button>' +
          '</div>' +
          /* 发送挂在 .rp-body **外面**：正文比 48vh 长，滚的是中间那段，这枚永远在脚上。 */
          '<button class="rp-send" type="button" data-act="rp-send">' +
          '<span class="rp-send-t">寄出</span><span class="rp-send-a" id="rpSendAmt"></span></button>';

        function toLine() {
          var em = '<em>' + XZ.dayLabel(Date.now()) + '</em>';
          return (rp.side === 'out' ? '给「' + XZ.esc(name) + '」的红包' : '以「' + XZ.esc(name) + '」的名义') + em;
        }
        /* 金额那一行：大写金额就是「写上去的字」，空/0/心意三档各说各的。 */
        function paintAmt() {
          var input = p.querySelector('#rpAmt');
          var up = p.querySelector('#rpUpper');
          var snd = p.querySelector('#rpSendAmt');
          if (!input || !up) return;
          var raw = String(input.value || '').trim();
          var v = parseFloat(raw.replace(/[^\d.]/g, ''));
          if (raw === '' || isNaN(v)) {
            up.textContent = '写个数，或者抽一个';
            up.classList.add('hint');
            if (snd) snd.textContent = '';
            return;
          }
          var fen = Math.round(v * 100);
          up.classList.remove('hint');
          if (fen <= 0) {
            up.textContent = '心意红包';
            if (snd) snd.textContent = ' · 心意';
          } else {
            up.textContent = rpUpper(fen);
            if (snd) snd.textContent = ' · ¥' + XZ.rpFixed(fen);
          }
        }
        function clearSel() {
          p.querySelectorAll('.rp-picks .rp-amt').forEach(function (x) { x.classList.remove('sel'); });
        }
        function setAmt(fen) {
          var input = p.querySelector('#rpAmt');
          if (!input) return;
          input.value = XZ.rpFixed(fen);
          paintAmt();
        }
        /* 从字卡库挑一句：读 XZ.pool('main')（公用＋专属，跟 TA 回话同一口池子）。
           只读、不改卡；点一行把原文填进留言那行，再点一次「从字卡库挑一句」关上。 */
        function libRows() {
          var pool = (XZ.pool && XZ.pool('main')) || [];
          var seen = {}, rows = [];
          pool.forEach(function (t) {
            var s = String(t == null ? '' : t).trim();
            if (!s || seen[s] || s.length > 40) return;
            seen[s] = 1;
            rows.push(s);
          });
          return rows;
        }
        function paintLib() {
          var box = p.querySelector('#rpLib');
          var n = p.querySelector('#rpLibN');
          if (!box) return;
          var rows = libRows();
          if (n) n.textContent = rows.length ? '共 ' + rows.length + ' 句' : '字卡库还是空的';
          if (!rows.length) {
            box.innerHTML = '<div class="rp-libempty">字卡库里还没有主字卡。去字卡库的「公用」或「专属」添几句，这里就能挑。</div>';
            return;
          }
          box.innerHTML =
            '<div class="rp-libhd"><span>字卡库</span><span class="n">' + rows.length + ' 句</span></div>' +
            rows.slice(0, 60).map(function (s, i) {
              return '<button class="rp-librow" type="button" data-libid="' + i + '">' + XZ.esc(s) + '</button>';
            }).join('');
          box.querySelectorAll('.rp-librow').forEach(function (b) {
            b.addEventListener('click', function () {
              var wish = p.querySelector('#rpWish');
              if (wish) { wish.value = rows[parseInt(b.dataset.libid, 10)] || ''; wish.focus(); }
              box.hidden = true;
              p.classList.remove('rp-lib-on');
            });
          });
        }

        p.querySelector('#rpTo').innerHTML = toLine();
        /* 还没点开就先报一句「共 N 句」，右侧不留一块空（池子空也照实说）。 */
        var libNow = libRows();
        p.querySelector('#rpLibN').textContent = libNow.length ? '共 ' + libNow.length + ' 句' : '字卡库还是空的';
        paintRpBalance();
        paintAmt();

        p.querySelector('[data-act="rp-close"]').addEventListener('click', hidePanels);
        p.querySelector('[data-act="rp-set"]').addEventListener('click', function () { rp.set = true; paintRp(); });
        p.querySelector('[data-act="rp-edit"]').addEventListener('click', function () { openRpEdit(); });
        p.querySelectorAll('[data-rpside]').forEach(function (b) {
          b.addEventListener('click', function () {
            rp.side = b.dataset.rpside || 'out';
            p.querySelectorAll('[data-rpside]').forEach(function (x) { x.classList.toggle('on', x === b); });
            p.querySelector('#rpTo').innerHTML = toLine();
          });
        });
        p.querySelectorAll('.rp-picks .rp-amt[data-rpfen]').forEach(function (b) {
          b.addEventListener('click', function () {
            clearSel();
            b.classList.add('sel');
            setAmt(parseInt(b.dataset.rpfen, 10));
          });
        });
        p.querySelector('.rp-amt.rand').addEventListener('click', function () {
          clearSel();
          setAmt(Math.floor(Math.random() * 20000) + 1);
        });
        p.querySelector('#rpAmt').addEventListener('input', function () {
          clearSel();
          paintAmt();
        });
        p.querySelector('[data-act="rp-lib"]').addEventListener('click', function () {
          var box = p.querySelector('#rpLib');
          if (!box) return;
          if (box.hidden) {
            paintLib();
            box.hidden = false;
            /* 挑句那一阵把面板放高一点（.rp-lib-on）：不内滚，就不会把金额切掉半行。 */
            p.classList.add('rp-lib-on');
          } else {
            box.hidden = true;
            p.classList.remove('rp-lib-on');
          }
        });
        p.querySelector('[data-act="rp-send"]').addEventListener('click', sendRp);
      }

      function paintRpBalance() {
        /* 红包与礼物屋共用**这位联系人**那本账（settings.rpWalletByCid[cid]），
           全站只叫「余额」（2026-11-18 用户定的）。 */
        var cid = XZ.contactId();
        var w = XZ.rpWallet(cid);
        var plain = '余额 ' + XZ.rpFen(w.my) + ' · ' + XZ.contactName(cid) + '的余额 ' + XZ.rpFen(w.ta) + ' · 点这里申请';
        /* 红包页把两笔数字挑出来走 mono；屏上文字一字未改（量具按 textContent 认）。 */
        var html = '余额 <b>' + XZ.rpFen(w.my) + '</b> · ' + XZ.esc(XZ.contactName(cid)) +
          '的余额 <b>' + XZ.rpFen(w.ta) + '</b> · 点这里申请';
        var p = root.querySelector('#rpPanel');
        var el = p && p.querySelector('.rp-balance');
        if (el) el.innerHTML = html;
        p = root.querySelector('#giftPanel');
        el = p && p.querySelector('.rp-balance');
        if (el) el.textContent = plain;
        /* 外卖面板同一本余额：下单前先让人看见还剩多少（跟礼物同一条口径）。 */
        p = root.querySelector('#takeoutPanel');
        el = p && p.querySelector('.rp-balance');
        if (el) el.textContent = plain;
      }

      /* 背面：封面（我/TA 各一张）＋ TA 自动发红包的概率与每日上限。
         封面 2026-11-21 从正面搬过来——正面是「写帖」的地方，不摆上传行。 */
      function paintRpSettings() {
        var p = root.querySelector('#rpPanel');
        if (!p) return;
        p.classList.remove('rp-lib-on');
        var cfg = XZ.rpAutoCfg();
        function coverShelf(side, label) {
          return '<div class="rp-covsec">' +
            '<div class="rp-covtop"><span>' + label + '</span>' +
            '<span class="rp-covn" data-cover-count="' + side + '"></span></div>' +
            '<div class="rp-shelf" data-cover-shelf="' + side + '"></div></div>';
        }
        p.innerHTML =
          '<div class="stk-hd">' +
          '<span class="stk-t"><small>红包 · 设置</small><b>封面与节奏</b></span>' +
          '<button class="stk-x" type="button" data-act="rp-set-done">完成</button>' +
          '</div>' +
          '<div class="rp-body">' +
          '<div class="rp-sechd"><span>封面</span><span class="rp-secline"></span></div>' +
          '<div class="rp-covers">' +
          coverShelf('out', '我的封面') +
          coverShelf('in', XZ.esc(XZ.contactName()) + '的封面') +
          '</div>' +
          '<p class="rp-set-hint">一次可添多张。发红包时各从自己那本里随机抽一张，画在卡的画窗里；不设就是素纸。</p>' +
          '<div class="rp-sechd"><span>TA 自动发红包</span><span class="rp-secline"></span></div>' +
          '<div class="rp-set-row"><span>概率</span>' +
          '<input id="rpAutoPct" type="number" min="0" max="100" step="1" value="' + cfg.pct + '"><i>%</i></div>' +
          '<div class="rp-set-row"><span>每日上限</span>' +
          '<input id="rpAutoDaily" type="number" min="0" step="1" value="' + cfg.daily + '"><i>0＝不限</i></div>' +
          '<p class="rp-set-hint">TA 回话之后按这个概率顺手发一个红包，钱从 TA 的余额里扣（不够也照发）。</p>' +
          '<button class="rp-send" type="button" data-act="rp-set-save">保存</button>' +
          '</div>';
        XZ.rpCoverMigrate().then(rpRenderCover);
        p.querySelectorAll('[data-cover-shelf]').forEach(function (sh) {
          sh.addEventListener('click', function (e) {
            var x = e.target.closest && e.target.closest('[data-act="rp-cover-del"]');
            if (x) {
              XZ.rpCoverRemove(x.dataset.side, x.dataset.key);
              XZ.idbDel(x.dataset.key).then(rpRenderCover).catch(rpRenderCover);
              XZ.toast('这张封面收起来了。');
              return;
            }
            if (e.target.closest && e.target.closest('[data-act="rp-cover-up"]')) {
              rpPickCovers(sh.getAttribute('data-cover-shelf'));
            }
          });
        });
        p.querySelector('[data-act="rp-set-done"]').addEventListener('click', function () { rp.set = false; paintRp(); });
        p.querySelector('[data-act="rp-set-save"]').addEventListener('click', function () {
          var pct = parseFloat(p.querySelector('#rpAutoPct').value);
          var daily = parseInt(p.querySelector('#rpAutoDaily').value, 10);
          if (!isNaN(pct)) XZ.rpAutoCfg().pct = Math.max(0, Math.min(100, pct));
          if (!isNaN(daily)) XZ.rpAutoCfg().daily = Math.max(0, daily);
          XZ.touch();
          XZ.toast('设置存好了。');
          rp.set = false;
          paintRp();
        });
      }

      /* 申请余额（mochi rpEditWallet 同口径）：选收款方、输入金额、当场入账，可连续申请。
         红包与礼物屋共用当前联系人那本 settings.rpWalletByCid[cid]，弹层里也只说「余额」。 */
      function openRpEdit() {
        var cid = XZ.contactId();
        var name = XZ.contactName(cid);
        var side = 'my';
        XZ.sheet('申请余额',
          '<div class="rp-edit">' +
          '<div class="rp-edit-hint" id="rpEditHint"></div>' +
          '<div class="stk-books rp-edit-side"><button type="button" data-s="my" class="on">我</button>' +
          '<button type="button" data-s="ta">' + XZ.esc(name) + '</button></div>' +
          '<input class="rp-input" id="rpEditAmt" type="number" min="0" step="0.01" placeholder="申请金额（元）">' +
          '<button class="rp-send" type="button" data-act="rp-edit-go">申请</button>' +
          '</div>',
          function (bd) {
            var hint = bd.querySelector('#rpEditHint');
            function paintHint() {
              var w = XZ.rpWallet(cid);
              hint.textContent = '当前：我的余额 ' + XZ.rpFen(w.my) + ' · ' + name + '的余额 ' + XZ.rpFen(w.ta) +
                '。选收款方、输入金额点「申请」，当场入账；可继续申请，点 × 结束。';
            }
            paintHint();
            bd.querySelectorAll('[data-s]').forEach(function (b) {
              b.addEventListener('click', function () {
                side = b.dataset.s;
                bd.querySelectorAll('[data-s]').forEach(function (x) { x.classList.toggle('on', x === b); });
              });
            });
            bd.querySelector('[data-act="rp-edit-go"]').addEventListener('click', function () {
              var v = parseFloat(bd.querySelector('#rpEditAmt').value);
              if (isNaN(v) || v <= 0) { XZ.toast('申请金额要大于 0'); return; }
              XZ.rpWalletAdd(side, Math.round(v * 100), cid);
              paintHint();
              paintRpBalance();
              bd.querySelector('#rpEditAmt').value = '';
              XZ.toast('到账了。');
            });
          });
      }

      /* 批量上传：多选后逐张缩到 400px 存 IDB，键写进那一侧的清单。
         一张读不出来不挡后面的；全部结束再重画封面架与计数。 */
      function rpPickCovers(side) {
        var input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.multiple = true;
        input.style.display = 'none';
        document.body.appendChild(input);
        input.addEventListener('change', function () {
          var files = Array.prototype.slice.call(input.files || []);
          if (input.parentNode) input.parentNode.removeChild(input);
          if (!files.length) return;
          var added = 0;
          function next(i) {
            if (i >= files.length) {
              rpRenderCover();
              XZ.toast(added ? ('收好了 ' + added + ' 张封面。') : '这些图都读不出来。');
              return;
            }
            /* 画窗实际不到 300px 宽，400px 足够；压缩后字节进 IDB，主档只存钥匙。 */
            XZ.readImageScaled(files[i], 400, function (dataUrl) {
              var key = XZ.rpCoverNewKey(side);
              XZ.idbSet(key, dataUrl).then(function () {
                if (XZ.rpCoverAdd(side, key)) added++;
                next(i + 1);
              }).catch(function () { next(i + 1); });
            }, function () { next(i + 1); });
          }
          next(0);
        });
        input.click();
      }

      function sendRp() {
        var p = root.querySelector('#rpPanel');
        if (!p) return;
        /* 2026-11-21 金额只有一处：礼帖上那个大输入框。空＝没写，0＝心意红包。 */
        var amtIn = p.querySelector('#rpAmt');
        var wishIn = p.querySelector('#rpWish');
        var raw = String((amtIn && amtIn.value) || '').trim();
        if (raw === '') { XZ.toast('先写个金额，或者抽一个'); return; }
        var v = parseFloat(raw.replace(/[^\d.]/g, ''));
        if (isNaN(v) || v < 0) { XZ.toast('金额要是个数'); return; }
        var fen = Math.round(v * 100);
        /* 与 TA 自动红包同一个封顶（520 万元），别让一次输入把账本捅穿。 */
        if (fen > 5200000) fen = 5200000;
        var wish = ((wishIn && wishIn.value) || '').trim() || (isQixi() ? '七夕快乐' : '心意');
        var cid = XZ.contactId();
        var out = rp.side === 'out';
        /* 先收面板再落消息：贴底要落在「面板已收」的最终布局上，
           别让 RO 追着「面板收起」的中间态跑（真机键盘收起动画是连续好几帧）。
           「TA 发」页签也是我亲手点的发送——照红线 9 的例外族算「我发」：
           翻历史时发它也必须带到最新，否则卡画了、人还停在原地（用户报的「红包卡
           出现了但聊天不在最新位置」＝这条缺口的原文）。 */
        hidePanels();
        if (!out) follow = true;
        XZ.rpWalletAdd(out ? 'my' : 'ta', -fen, cid);
        /* 封面各抽各的：我发抽我的册，模拟 TA 发抽 TA 的册；抽中那把钥匙写进消息，
           之后删册里别的图也不影响这张卡。 */
        var ck = XZ.rpCoverPick(out ? 'out' : 'in');
        var m = XZ.push(out ? 'me' : 'ta', wish,
          { kind: 'rp', rp: { fen: fen, wish: wish, status: 'pending', ts: Date.now(), cover: ck ? 1 : 0, coverRef: ck } }, cid);
        XZ.touch();
        if (out) {
          /* 我发的：TA 3~8 秒内处置。记着 cid——这几秒里人可能已经切走，账要落回这本聊天。 */
          setTimeout(function () { rpRespond(m.id, cid); }, 3000 + Math.random() * 5000);
        } else {
          rpNotifyRp(cid, XZ.rpFen(fen));
        }
      }

      /* TA 处置我发的红包（mochi handleSendResponse 同口径）：
         15% 退回（钱回我账上）、75% 领走（钱进 TA 账上＋按概率搭一句）、其余留着不处置。
         聊天里各留一行系统回执。量具也走这一枚（XZ.rpRespond），不靠等定时器。 */
      function rpRespond(id, cid) {
        var chat = XZ.chat(cid);
        var m = null;
        chat.msgs.forEach(function (x) { if (x && x.id === id) m = x; });
        if (!m || !m.rp || m.from !== 'me' || (m.rp.status || 'pending') !== 'pending') return;
        var r = Math.random();
        if (r < 0.15) {
          m.rp.status = 'returned';
          XZ.rpWalletAdd('my', m.rp.fen || 0, cid);
          XZ.push('system', XZ.contactName(cid) + ' 退回了你的红包（' + XZ.rpFen(m.rp.fen) + ' 已退回你的余额）', null, cid);
        } else if (r < 0.9) {
          m.rp.status = 'received';
          m.rp.openedAt = Date.now();
          XZ.rpWalletAdd('ta', m.rp.fen || 0, cid);
          XZ.push('system', XZ.contactName(cid) + ' 领取了你的红包（' + XZ.rpFen(m.rp.fen) + ' 已进 TA 的余额）', null, cid);
          rpFeedback('out', cid);
        } else {
          return; /* 维持待领取 */
        }
        XZ.touch();
      }
      XZ.rpRespond = rpRespond; /* 量具钩子：不靠 3~8 秒定时器也能驱动流转 */
      /* 红包领后捎一句（mochi rpCollectFeedback 同口径）：
         dir='out'＝TA 领了我的红包（道谢），dir='in'＝我领了 TA 的红包（TA 搭话）。
         六成走预设话术、四成从主字卡抽一张，固定只发一条、不经回复管线。 */
      function rpFeedback(dir, cid) {
        if (Math.random() >= 0.6) return;
        var cid2 = cid || XZ.contactId();
        setTimeout(function () {
          var msg;
          if (Math.random() < 0.6) {
            var pool = dir === 'in' ? RP_THX_IN : RP_THX;
            msg = pickOf(pool);
          } else {
            msg = XZ.pick('main') || '';
          }
          if (!msg) return;
          XZ.push('ta', msg, null, cid2);
          XZ.touch();
        }, 600 + Math.random() * 1200);
      }

      function rpNotifyRp(cid, amtTxt) {
        var o = {
          title: XZ.contactName(cid),
          body: '发来一个红包 · ' + amtTxt,
          src: 'chat',
          uid: 'chat:' + cid,
          cid: cid,
          action: function () { XZ.notify.openChat(cid); }
        };
        if (XZ.view === 'chuanxun') XZ.notifyFor('chuanxun', o);
        else XZ.notify.send(o);
      }

      /* TA 自动发红包（mochi trySystemAutoSend 同口径）：挂在回复链上——
         TA 回完话掷一次概率；钱从 TA 的账上扣（可透支），当日计数超上限就不发。
         七夕当天概率翻倍、金额走 777 档（池子照 mochi）。 */
      function rpAutoTry(cid) {
        if (!XZ.permOn('rpAuto')) return;
        var cfg = XZ.rpAutoCfg();
        if (cfg.pct <= 0) return;
        var cnt = XZ.rpDaily();
        if (cfg.daily > 0 && cnt.n >= cfg.daily) return;
        var qixi = isQixi();
        if (Math.random() >= (cfg.pct / 100) * (qixi ? 2 : 1)) return;
        var fen, wish;
        if (qixi && Math.random() < 0.6) {
          fen = pickOf([777, 7777, 77777]);
          wish = pickOf(['七夕快乐', '七夕快乐呀', '宝宝七夕快乐', '今天七夕，给你花']);
        } else {
          fen = genRpFen(cid);
          wish = pickOf(['心意', '给你花', '小礼物', '辛苦啦', '开心一下']);
        }
        XZ.rpWalletAdd('ta', -fen, cid);
        cnt.n += 1;
        setTimeout(function () {
          var ck = XZ.rpCoverPick('in');
          XZ.push('ta', wish, { kind: 'rp', rp: { fen: fen, wish: wish, status: 'pending', ts: Date.now(), cover: ck ? 1 : 0, coverRef: ck } }, cid);
          XZ.touch();
          rpNotifyRp(cid, XZ.rpFen(fen));
        }, 800 + Math.random() * 1400);
      }
      XZ.rpAutoTry = rpAutoTry; /* 量具钩子：概率与定时器都由量具定，别靠等 */
      /* 权限中心「细调」跳进来（2026-11-19）：翻到红包面板的设置背面。
         面板没开先照 toggleRp 的路子开（挂 nav 高亮），再翻背面。 */
      XZ.rpAutoSettings = function () {
        var p = root.querySelector('#rpPanel');
        if (!p) return;
        if (p.hidden) toggleRp();
        rp.set = true;
        paintRp();
      };

      /* ---------- 礼物屋（2026-11-18 参考心意集市，目录与口径按本站重设） ----------
         面板＝清单，只管「挑一件」：抬头 → 余额行（点开「申请余额」sheet，与红包共用同一本账）→
         分类 chips → 商品格子。**点商品 → 面板原地换页进详情**（2026-11-19 三改定）：
         不开第二层弹层（两层摞着被用户退回「很突兀」，更早的整页版也被退回）——
         清单和详情共用 #giftPanel 一层，详情＝大 emoji/名字/价格/默认那句/可改的留言，
         送出行钉在面板底部。送出，面板收起回聊天看卡。
         商品库是 core 出厂的一份（XZ.GIFTS，代码即库），走**生活感**——
         早饭、烤红薯、留一盏灯这类过日子的小件，不照搬 mochi 的玫瑰/戒指；
         不做自定义商品，要的是「挑一件、写一句、送出去」这条主线。
         ⚠ 全站只说「余额」：余额行与申请 sheet 同一个叫法，不再两套词。
         聊天里是一张居中的礼物卡（kind:'gift'）：emoji 站 C 位，
         送出后待 TA 领取——TA 必领（3~8 秒，XZ.giftRespond），领取后
         60% 在卡上回一句、60% 回一件（出一张待我领的卡，mochi 手感）；
         礼物不设退回与过期（礼物不退人，与红包语义不同）。 */
      var gf = { cat: XZ.GIFT_CATS[0], id: null, q: '', expanded: false };
      function toggleGift() {
        var p = root.querySelector('#giftPanel');
        if (!p) return;
        if (!p.hidden) { hidePanels(); return; }
        hidePanels();
        /* 2026-11-22 用户改：默认落在最近用过的第一类，不常去的类折进「更多」。
           仍然没有「全部」——礼物屋不是仓库，进了就是来挑的。 */
        gf.cat = XZ.giftRecentCats()[0] || XZ.GIFT_CATS[0];
        gf.expanded = false;
        gf.id = null;
        gf.q = '';
        paintGift();
        revealPanel(p);
        markNav('gift', true);
        bottom();
      }

      /* 搜索命中：跨全部 12 类找（名字／出厂那句／类名／emoji），有词时不再受当前分类限制。
         没词就按当前类——礼物屋默认还是「进了就是来挑的」，搜索是临时的找法。 */
      function giftHits() {
        var q = (gf.q || '').trim().toLowerCase();
        if (!q) return XZ.GIFTS.filter(function (g) { return g.cat === gf.cat; });
        return XZ.GIFTS.filter(function (g) {
          return ((g.name || '') + ' ' + (g.wish || '') + ' ' + (g.cat || '') + ' ' + (g.emoji || ''))
            .toLowerCase().indexOf(q) >= 0;
        });
      }

      /* 只重画商品格子——搜索框每敲一个字都走这里，不整块重排面板，
         否则 input 节点被换掉、焦点与光标当场丢掉（用户「无法搜索」多半就卡在这）。 */
      function paintGiftGrid() {
        var p = root.querySelector('#giftPanel');
        if (!p) return;
        var box = p.querySelector('.gift-grid');
        if (!box) return;
        var q = (gf.q || '').trim();
        var gifts = giftHits();
        if (!gifts.length) {
          box.innerHTML = '<p class="gf-none">没找到「' + XZ.esc(q) + '」这样的礼物，换个词试试。</p>';
          return;
        }
        box.innerHTML = gifts.map(function (g) {
          return '<button type="button" class="gift-item' + (g.id === gf.id ? ' sel' : '') + '"' +
            ' data-gfid="' + XZ.esc(g.id) + '" title="' + XZ.esc(g.wish || '') + '">' +
            '<span class="gi-emoji">' + XZ.esc(g.emoji || '🎁') + '</span>' +
            '<span class="gi-name">' + XZ.esc(g.name) + '</span>' +
            '<span class="gi-price">' + (g.fen > 0 ? XZ.rpFen(g.fen) : '心意') + '</span>' +
            (q ? '<span class="gi-cat">' + XZ.esc(g.cat) + '</span>' : '') +
            '</button>';
        }).join('');
        box.querySelectorAll('.gift-item').forEach(function (b) {
          b.addEventListener('click', function () {
            var id = b.dataset.gfid || null;
            var hit = null;
            XZ.GIFTS.forEach(function (x) { if (x.id === id) hit = x; });
            if (!hit) return;
            gf.id = id;
            box.querySelectorAll('.gift-item').forEach(function (x) { x.classList.toggle('sel', x === b); });
            openGiftDetail(hit);
          });
        });
      }

      /* 12 类 chips 是一条横滚排：切类／重开面板后把选中那枚滚进视野
         （与周边页 #bxTags 同一条课），别让新类停在屏外让人以为没这一类。 */
      function giftCatsIntoView(p) {
        var box = p && p.querySelector('.gift-cats');
        var on = box && box.querySelector('button.on');
        if (!box || !on) return;
        var bl = on.getBoundingClientRect(), cl = box.getBoundingClientRect();
        if (bl.left < cl.left) box.scrollLeft -= (cl.left - bl.left + 6);
        else if (bl.right > cl.right) box.scrollLeft += (bl.right - cl.right + 6);
      }

      /* 分类条（2026-11-22 用户「可以折叠起来，默认最近使用的放前面，其他分类选择后打开」）：
         折叠态＝最近用过的几枚 ＋ 一枚「更多 N」；展开态＝全 12 类（常用仍在前）＋「收起」。
         从「更多」里点了一类就把它提到队首并自动收回折叠——选过的类下次直接露在外面。
         这枚钮是操作不是分类，所以不挂 data-gfcat，量具与切类逻辑都靠这个区分。 */
      function giftCatChips() {
        var rec = XZ.giftRecentCats();
        var cats = gf.expanded ? XZ.giftCatOrder() : rec;
        var html = cats.map(function (c) {
          return '<button type="button" data-gfcat="' + XZ.esc(c) + '"' + (c === gf.cat ? ' class="on"' : '') + '>' +
            XZ.esc(XZ.GIFT_CAT_ICON[c] || '') + ' ' + XZ.esc(c) + '</button>';
        }).join('');
        var left = XZ.GIFT_CATS.length - rec.length;
        return html + '<button type="button" class="gf-more" data-act="gf-more"' +
          ' aria-expanded="' + (gf.expanded ? 'true' : 'false') + '">' +
          (gf.expanded ? '收起' : (left > 0 ? '更多 ' + left : '全部')) + '</button>';
      }

      function paintGift() {
        var p = root.querySelector('#giftPanel');
        if (!p) return;
        var q = (gf.q || '').trim();
        p.innerHTML =
          '<div class="stk-hd">' +
          '<span class="stk-t">礼物 · ' + XZ.esc(XZ.contactName()) + '</span>' +
          '<button class="stk-x" type="button" data-act="gf-close">收起</button>' +
          '</div>' +
          '<div class="rp-body">' +
          '<div class="gf-search"><input id="gfQ" class="rp-input" type="search" autocomplete="off"' +
          ' placeholder="搜礼物，比如 围巾、热汤" value="' + XZ.esc(gf.q || '') + '"></div>' +
          '<button class="rp-balance" type="button" data-act="gf-edit" title="申请余额"></button>' +
          '<div class="gift-cats">' + giftCatChips() + '</div>' +
          '<div class="gift-grid"></div>' +
          '</div>';

        paintRpBalance();
        paintGiftGrid();
        giftCatsIntoView(p);

        p.querySelector('[data-act="gf-close"]').addEventListener('click', hidePanels);
        /* 申请弹层与红包面板同一副：都说「余额」 */
        p.querySelector('[data-act="gf-edit"]').addEventListener('click', function () { openRpEdit(); });
        /* 展开／收起分类条：整块重画（chips 数量变了），此时搜索框必是空的，不会丢输入焦点 */
        var moreBtn = p.querySelector('[data-act="gf-more"]');
        if (moreBtn) moreBtn.addEventListener('click', function () {
          gf.expanded = !gf.expanded;
          paintGift();
        });
        /* 搜索：只重画格子，保留输入焦点；有词时跨类找，结果带一枚类名小标 */
        var qi = p.querySelector('#gfQ');
        if (qi) qi.addEventListener('input', function () { gf.q = qi.value || ''; paintGiftGrid(); });
        p.querySelectorAll('[data-gfcat]').forEach(function (b) {
          b.addEventListener('click', function () {
            gf.cat = b.dataset.gfcat || XZ.GIFT_CATS[0];
            XZ.giftCatUse(gf.cat);   /* 选过的类提到队首、落盘；下次打开就露在外面 */
            gf.expanded = false;     /* 从「更多」里选完自动收回折叠 */
            /* 点分类＝回「按类挑」，清掉搜索词，别让搜索结果盖着新类 */
            gf.q = '';
            if (qi) qi.value = '';
            /* 只换类不动选中件：类里没有它就把选中清了，别留一个看不见的选中 */
            var still = XZ.GIFTS.some(function (g) { return g.id === gf.id && g.cat === gf.cat; });
            if (!still) gf.id = null;
            /* 常用顺序与折叠态都变了，必须整块重绘 chips（不是只刷格子） */
            paintGift();
          });
        });
      }

      /* 礼物详情（2026-11-19 三改定）：不开第二层弹层——就在礼物屋面板里原地换页。
         前两版都被用户退回：full 整页版「莫名其妙变成全屏」，XZ.sheet 半屏抽屉版
         摞在清单上面「很突兀」（三层叠罗汉：聊天/清单/抽屉）。现在清单和详情
         共用 #giftPanel 一层，像表情包面板换分组一样切内容：
         抬头「‹ 挑礼物」返回＋商品名＋收起；体＝大 emoji/名字/价格/本来那句/留言；
         送出行钉在面板底部（.gf-foot），不跟着体滚。
         返回＝回清单（选中件还亮着），送出＝整个面板收起回聊天。 */
      function openGiftDetail(g) {
        var p = root.querySelector('#giftPanel');
        if (!p) return;
        gf.id = g.id;
        p.innerHTML =
          '<div class="stk-hd">' +
          '<button class="stk-x" type="button" data-act="gf-back">‹ 挑礼物</button>' +
          '<span class="stk-t">' + XZ.esc(g.name) + '</span>' +
          '<button class="stk-x" type="button" data-act="gf-close">收起</button>' +
          '</div>' +
          '<div class="rp-body"><div class="gd-view">' +
          '<div class="gd-hero">' +
          '<div class="gd-emoji">' + XZ.esc(g.emoji || '🎁') + '</div>' +
          '<div class="gd-name">' + XZ.esc(g.name) + '</div>' +
          '<div class="gd-price">' + (g.fen > 0 ? XZ.rpFen(g.fen) : '心意') + '</div>' +
          '</div>' +
          '<div class="gd-say-t">本来想跟你说</div>' +
          '<p class="gd-say">' + XZ.esc(g.wish || '一份心意') + '</p>' +
          '<label class="gd-field"><span class="rp-sec-t">写给 ' + XZ.esc(XZ.contactName()) + ' 的话</span>' +
          '<input class="rp-input" id="gfWish" type="text" maxlength="20" placeholder="留空就送上面那句"></label>' +
          '</div></div>' +
          '<div class="gf-foot"><button class="pbtn wide" type="button" data-act="gf-send">送给 ' + XZ.esc(XZ.contactName()) + '</button></div>';
        p.querySelector('[data-act="gf-back"]').addEventListener('click', function () { paintGift(); });
        p.querySelector('[data-act="gf-close"]').addEventListener('click', hidePanels);
        p.querySelector('[data-act="gf-send"]').addEventListener('click', function () { sendGift(g, p); });
      }

      /* 送出：留言来自详情页的 #gfWish（不是清单面板）。仍认旧调用（无 bd）＝用默认那句。 */
      function sendGift(g, bd) {
        if (!g && bd === undefined) {
          /* 老签名 sendGift()：从清单选中件兜底（兼容任何外部直接调用） */
          XZ.GIFTS.forEach(function (x) { if (x.id === gf.id) g = x; });
          bd = null;
        }
        if (!g) { XZ.toast('先在格子里挑一件礼物'); return; }
        var wishIn = bd && bd.querySelector('#gfWish');
        var wish = ((wishIn && wishIn.value) || '').trim() || g.wish || '心意';
        var cid = XZ.contactId();
        /* 余额不足也照送（可透支为负）——与发红包同一条口径 */
        XZ.rpWalletAdd('my', -(g.fen || 0), cid);
        /* 先落册子再推卡：m.gift.lid 记册子里那条的 id——TA 领取后在卡上回的话
           要经 giftReply 落回同一件，卡与册子是同一本账（2026-11-19）。 */
        var e = XZ.giftAdd(cid, 'out', g.name, g.emoji, wish, g.fen || 0);
        /* 先收面板再落消息：贴底落在最终布局上（sendRp 同一条课）。 */
        hidePanels();
        var m = XZ.push('me', wish, { kind: 'gift', gift: { id: g.id, lid: e.id, name: g.name, emoji: g.emoji, fen: g.fen || 0, wish: wish, ts: Date.now(), status: 'pending', reps: [] } }, cid);
        XZ.touch();
        /* TA 必领（2026-11-19 用户拍板）：3~8 秒后走 core 的 giftRespond——
           领取＋60% 在卡上回一句＋60% 回一件（出一张待我领的卡）。
           cid 记下来：这几秒里人可能切走，账要落回这本聊天（rpRespond 同一条课）。
           老的回礼 setTimeout 块已删——回一件由 giftRespond 统一掷。 */
        setTimeout(function () { XZ.giftRespond(cid, m.id); }, 3000 + Math.random() * 5000);
      }

      /* ---------- 外卖（2026-11-22，底栏第六枚） ----------
         礼物是「挑一件送出去」，送出即成立；外卖是「点一顿、等它到」——
         面板分两页：点单（店 chips ＋ 菜单行 ＋ 步进器 ＋ 购物车）与结算（条数、送到哪、
         备注、合计）。两页共用 #takeoutPanel 一层，跟礼物详情同一条换页手法。
         购物车**按店各一辆**（carts[shopId]）：切店不丢，也不会拼出一张跨店单。
         钱走同一本「余额」（rpWalletByCid）；下单后卡片进聊天，状态由 core 的
         XZ.takeoutSettle 按时刻推进（接单/路上/送到），TA 到点回一句普通气泡。
         「给谁点」记本机 localStorage（不进 data）；群聊只点自己那份。 */
      var WM_TO_KEY = 'xuzika-waimai-to', WM_SHOP_KEY = 'xuzika-waimai-shop';
      function wmPref(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
      function wmSetPref(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
      var wm = {
        shopId: XZ.TAKEOUT_SHOPS[0].id,
        to: wmPref(WM_TO_KEY, 'ta') === 'me' ? 'me' : 'ta',
        carts: {},       /* { shopId: { itemId: qty } } */
        note: '',
        page: 'list'     /* 'list' | 'check' */
      };
      function wmShop() { return XZ.takeoutShop(wm.shopId) || XZ.TAKEOUT_SHOPS[0]; }
      function wmCart() {
        if (!wm.carts[wm.shopId]) wm.carts[wm.shopId] = {};
        return wm.carts[wm.shopId];
      }
      function wmLines() {
        var cart = wmCart(), out = [];
        wmShop().items.forEach(function (it) {
          var q = cart[it.id] || 0;
          if (q > 0) out.push({ it: it, q: q });
        });
        return out;
      }
      function wmFen() {
        return wmLines().reduce(function (n, l) { return n + l.it.fen * l.q; }, 0);
      }
      function wmCount() {
        return wmLines().reduce(function (n, l) { return n + l.q; }, 0);
      }
      function wmToName() { return wm.to === 'me' ? '你' : XZ.taWord(); }

      function toggleTakeout() {
        var p = root.querySelector('#takeoutPanel');
        if (!p) return;
        if (!p.hidden) { hidePanels(); return; }
        hidePanels();
        /* 群聊里没有「给 TA 点」这一档：群不是一个能收外卖的人。 */
        wm.to = XZ.isGroup() ? 'me' : (wmPref(WM_TO_KEY, 'ta') === 'me' ? 'me' : 'ta');
        wm.page = 'list';
        wm.note = '';
        var last = wmPref(WM_SHOP_KEY, '');
        wm.shopId = XZ.takeoutShop(last) ? last : XZ.TAKEOUT_SHOPS[0].id;
        paintTakeout();
        revealPanel(p);
        markNav('takeout', true);
        bottom();
      }

      function wmShopChips() {
        return XZ.TAKEOUT_SHOPS.map(function (s) {
          return '<button type="button" data-wmshop="' + XZ.esc(s.id) + '"' +
            (s.id === wm.shopId ? ' class="on"' : '') +
            ' aria-pressed="' + (s.id === wm.shopId ? 'true' : 'false') + '">' +
            XZ.esc(s.icon || '') + ' ' + XZ.esc(s.name) + '</button>';
        }).join('');
      }

      function wmMenuRows() {
        var cart = wmCart();
        return wmShop().items.map(function (it) {
          var q = cart[it.id] || 0;
          return '<div class="wm-item" data-wmrow="' + XZ.esc(it.id) + '">' +
            '<span class="wm-emoji" aria-hidden="true">' + XZ.esc(it.emoji || '🍽️') + '</span>' +
            '<span class="wm-main"><b>' + XZ.esc(it.name) + '</b>' +
            '<small>' + XZ.esc(it.note || '') + '</small></span>' +
            '<span class="wm-price">' + XZ.rpFen(it.fen) + '</span>' +
            '<span class="wm-step">' +
            (q > 0
              ? '<button type="button" class="wm-dec" data-wmdec="' + XZ.esc(it.id) + '"' +
                ' aria-label="减一份 ' + XZ.esc(it.name) + '" title="减一份">−</button>' +
                '<b aria-label="已选 ' + q + ' 份">' + q + '</b>'
              : '') +
            '<button type="button" class="wm-inc" data-wminc="' + XZ.esc(it.id) + '"' +
            ' aria-label="加一份 ' + XZ.esc(it.name) + '" title="加一份">+</button>' +
            '</span></div>';
        }).join('');
      }

      function wmFootHTML() {
        var n = wmCount(), fen = wmFen();
        return '<div class="wm-foot">' +
          '<span class="wm-sum">共 <b>' + n + '</b> 件 · <b>' + XZ.rpFen(fen) + '</b></span>' +
          (n ? '<button type="button" class="wm-clear" data-act="wm-clear">清空</button>' : '') +
          '<button type="button" class="pbtn" data-act="wm-check"' + (n ? '' : ' disabled') + '>下单</button>' +
          '</div>';
      }

      function wmBindCommon(p) {
        var close = p.querySelector('[data-act="wm-close"]');
        if (close) close.addEventListener('click', hidePanels);
        var wal = p.querySelector('[data-act="wm-wallet"]');
        if (wal) wal.addEventListener('click', function () { openRpEdit(); });
      }

      function paintTakeout(keepScroll) {
        var p = root.querySelector('#takeoutPanel');
        if (!p) return;
        /* 加减菜要整块重画（数量、合计、步进器都变），但别把滚到一半的菜单顶回开头：
           进面板/换店＝从头看；同店加减/换「给谁点」＝留在原地。 */
        var oldBody = p.querySelector('.rp-body');
        var keepTop = keepScroll && oldBody ? oldBody.scrollTop : 0;
        var shop = wmShop();
        var group = XZ.isGroup();
        p.innerHTML =
          '<div class="stk-hd">' +
          '<span class="stk-t">外卖 · ' + XZ.esc(XZ.contactName()) + '</span>' +
          '<button class="stk-x" type="button" data-act="wm-close">收起</button>' +
          '</div>' +
          '<div class="rp-body wm-body">' +
          (group
            ? '<p class="wm-hint">群聊里只点自己的那份。</p>'
            : '<div class="wm-seg" role="group" aria-label="点给谁">' +
              '<button type="button" data-wmto="ta"' + (wm.to === 'ta' ? ' class="on"' : '') + '>点给' + XZ.esc(XZ.taWord()) + '</button>' +
              '<button type="button" data-wmto="me"' + (wm.to === 'me' ? ' class="on"' : '') + '>自己吃</button></div>') +
          '<button class="rp-balance" type="button" data-act="wm-wallet" title="申请余额"></button>' +
          '<div class="wm-shops">' + wmShopChips() + '</div>' +
          '<div class="wm-shop-hd"><b>' + XZ.esc(shop.name) + '</b>' +
          '<span>' + XZ.esc(shop.note || '') + '</span></div>' +
          '<div class="wm-menu">' + wmMenuRows() + '</div>' +
          '</div>' +
          wmFootHTML();

        paintRpBalance();
        /* 记住的那家店可能在横滚条外（比如上次点的是「甜水铺」）：把它滚进眼前，
           别让人打开面板先看到一排没选中的店（礼物分类同一条课）。 */
        var shopBox = p.querySelector('.wm-shops');
        var shopOn = shopBox && shopBox.querySelector('button.on');
        if (shopBox && shopOn) {
          var bl = shopOn.getBoundingClientRect(), cl = shopBox.getBoundingClientRect();
          if (bl.left < cl.left) shopBox.scrollLeft -= (cl.left - bl.left + 6);
          else if (bl.right > cl.right) shopBox.scrollLeft += (bl.right - cl.right + 6);
        }
        if (keepTop) {
          var newBody = p.querySelector('.rp-body');
          if (newBody) newBody.scrollTop = keepTop;
        }
        wmBindCommon(p);
        p.querySelectorAll('[data-wmto]').forEach(function (b) {
          b.addEventListener('click', function () {
            wm.to = b.getAttribute('data-wmto') === 'me' ? 'me' : 'ta';
            if (!XZ.isGroup()) wmSetPref(WM_TO_KEY, wm.to);
            paintTakeout(true);
          });
        });
        p.querySelectorAll('[data-wmshop]').forEach(function (b) {
          b.addEventListener('click', function () {
            var id = b.getAttribute('data-wmshop') || '';
            if (!XZ.takeoutShop(id)) return;
            wm.shopId = id;
            wmSetPref(WM_SHOP_KEY, id);
            paintTakeout();
          });
        });
        p.querySelectorAll('[data-wminc]').forEach(function (b) {
          b.addEventListener('click', function () {
            var cart = wmCart(), id = b.getAttribute('data-wminc');
            if (!XZ.takeoutItem(wm.shopId, id)) return;
            cart[id] = (cart[id] || 0) + 1;
            paintTakeout(true);
          });
        });
        /* 整行也是「加一份」：24px 的步进钮在手机上偏小，行本身给一个大热区；
           点行内的 +/− 不重复加（按钮那一下自己管）。guardDrift 已挡住滑动误触。 */
        p.querySelectorAll('[data-wmrow]').forEach(function (row) {
          row.addEventListener('click', function (e) {
            if (e.target && e.target.closest && e.target.closest('button')) return;
            var id = row.getAttribute('data-wmrow');
            if (!XZ.takeoutItem(wm.shopId, id)) return;
            var cart = wmCart();
            cart[id] = (cart[id] || 0) + 1;
            paintTakeout(true);
          });
        });
        p.querySelectorAll('[data-wmdec]').forEach(function (b) {
          b.addEventListener('click', function () {
            var cart = wmCart(), id = b.getAttribute('data-wmdec');
            if (!cart[id]) return;
            cart[id] -= 1;
            if (cart[id] <= 0) delete cart[id];
            paintTakeout(true);
          });
        });
        var clr = p.querySelector('[data-act="wm-clear"]');
        if (clr) clr.addEventListener('click', function () {
          wm.carts[wm.shopId] = {};
          paintTakeout(true);
        });
        var chk = p.querySelector('[data-act="wm-check"]');
        if (chk) chk.addEventListener('click', function () {
          if (!wmCount()) { XZ.toast('还没挑菜'); return; }
          wm.page = 'check';
          paintCheckout();
        });
      }

      function paintCheckout() {
        var p = root.querySelector('#takeoutPanel');
        if (!p) return;
        var oldBody = p.querySelector('.rp-body');
        var keepTop = oldBody ? oldBody.scrollTop : 0;
        var shop = wmShop(), lines = wmLines(), fen = wmFen();
        var group = XZ.isGroup();
        var rows = lines.map(function (l) {
          return '<div class="wm-row"><span class="wm-nm">' + XZ.esc(l.it.name) + '</span>' +
            '<span class="wm-qt">×' + l.q + '</span>' +
            '<span class="wm-pr">' + XZ.rpFen(l.it.fen * l.q) + '</span></div>';
        }).join('');
        p.innerHTML =
          '<div class="stk-hd">' +
          '<button class="stk-x" type="button" data-act="wm-back">‹ 再挑挑</button>' +
          '<span class="stk-t">' + XZ.esc(shop.name) + '</span>' +
          '<button class="stk-x" type="button" data-act="wm-close">收起</button>' +
          '</div>' +
          '<div class="rp-body wm-body wm-check">' +
          '<div class="wm-lines">' + rows + '</div>' +
          '<div class="wm-total"><span>合计</span><b>' + XZ.rpFen(fen) + '</b></div>' +
          /* 「送到」在结算页也能改（2026-11-22 用户报「不能选择给我自己点外卖」）：
             点单屏顶部那枚 seg 有人到结算页才想起来改，这里给同一副两档，就地换。
             群聊仍是固定「你这边」（群不是能收外卖的人，placeTakeout 同一口径）。 */
          '<div class="wm-field"><span class="rp-sec-t">送到</span>' +
          (group
            ? '<p class="wm-to">你这边</p>'
            : '<div class="wm-seg wm-seg-to" role="group" aria-label="送到哪">' +
              '<button type="button" data-wmto="ta"' + (wm.to === 'ta' ? ' class="on"' : '') + '>点给' + XZ.esc(XZ.taWord()) + '</button>' +
              '<button type="button" data-wmto="me"' + (wm.to === 'me' ? ' class="on"' : '') + '>自己吃</button></div>') +
          '</div>' +
          '<label class="wm-field"><span class="rp-sec-t">备注</span>' +
          '<input class="rp-input" id="wmNote" type="text" maxlength="40" autocomplete="off"' +
          ' placeholder="少辣、放门口……" value="' + XZ.esc(wm.note) + '"></label>' +
          '<p class="wm-hint">这顿饭从「余额」里扣，不够也照点。</p>' +
          '</div>' +
          '<div class="wm-foot"><button class="pbtn wide" type="button" data-act="wm-place">' +
          '确认下单 · ' + XZ.rpFen(fen) + '</button></div>';

        if (keepTop) {
          var newBody = p.querySelector('.rp-body');
          if (newBody) newBody.scrollTop = keepTop;
        }
        wmBindCommon(p);
        p.querySelector('[data-act="wm-back"]').addEventListener('click', function () {
          wm.page = 'list';
          paintTakeout();
        });
        p.querySelectorAll('[data-wmto]').forEach(function (b) {
          b.addEventListener('click', function () {
            wm.to = b.getAttribute('data-wmto') === 'me' ? 'me' : 'ta';
            if (!XZ.isGroup()) wmSetPref(WM_TO_KEY, wm.to);
            paintCheckout();
          });
        });
        var note = p.querySelector('#wmNote');
        if (note) note.addEventListener('input', function () { wm.note = note.value || ''; });
        p.querySelector('[data-act="wm-place"]').addEventListener('click', placeTakeout);
      }

      /* 下单：扣余额 → 落订单 → 推一张小票卡。stepAt 三个绝对时刻交给 core 推状态。 */
      function placeTakeout() {
        var lines = wmLines();
        if (!lines.length) { XZ.toast('还没挑菜'); return; }
        var shop = wmShop(), fen = 0, items = [];
        lines.forEach(function (l) {
          fen += l.it.fen * l.q;
          items.push({ id: l.it.id, name: l.it.name, emoji: l.it.emoji, fen: l.it.fen, qty: l.q });
        });
        var cid = XZ.contactId();
        var to = XZ.isGroup() ? 'me' : wm.to;
        var stepAt = XZ.takeoutPlan();
        var o = XZ.takeoutAdd(cid, {
          id: XZ.uid('wm'), shopId: shop.id, shop: shop.name,
          items: items, fen: fen, note: (wm.note || '').trim(), to: to,
          placedAt: Date.now(), stepAt: stepAt, status: 'placed', replied: false
        });
        /* 余额不足也照点（可透支为负）——与礼物/红包同一条口径。 */
        XZ.rpWalletAdd('my', -fen, cid);
        wm.carts[shop.id] = {};
        wm.note = '';
        wm.page = 'list';
        /* 先收面板再落消息：贴底落在最终布局上（sendGift 同一条课）。 */
        hidePanels();
        var txt = shop.name + ' · ' + items.map(function (x) { return x.name; }).join('、');
        XZ.push('me', txt, {
          kind: 'takeout',
          takeout: {
            id: o.id, shopId: shop.id, shop: shop.name, items: items, fen: fen,
            note: o.note, to: to, stepAt: stepAt, status: 'placed',
            placedAt: o.placedAt, arrivedAt: 0
          }
        }, cid);
        XZ.touch();
        XZ.toast(to === 'me' ? '下单了，等它送到' : '给' + XZ.taWord() + '点好了，等它送到');
      }

      /* ---------- 提问（问问 TA） ----------
         出题面板与作答都在 js/ask.js（XZ.Ask）：题卡是**我的气泡里的一张卷子**，
         TA 到点在同一张卡上作答，不另起一条 TA 气泡。
         2026-11-20 晚用户口径：面板从底部弹层改成就地面板，开合照其余四枚来。 */
      function toggleAsk() {
        var p = root.querySelector('#askPanel');
        if (!p || !XZ.Ask) return;
        if (!p.hidden) { hidePanels(); return; }
        hidePanels();
        XZ.Ask.open();
        revealPanel(p);
        markNav('ask', true);
        bottom();
      }

      /* 跟随态由 scroll 事件维护；容器高（键盘/面板）与内容高（图片/字体）
         这两种变化不发 scroll 事件，交给 ResizeObserver 补底。 */
      room = root.querySelector('#chatScroll');
      if (room) {
        room.addEventListener('scroll', onScroll);
        if (typeof ResizeObserver !== 'undefined') {
          resizeWatch = new ResizeObserver(function () { if (follow) bottomNow(); });
          resizeWatch.observe(room);
          var listEl = root.querySelector('#chatList');
          if (listEl) resizeWatch.observe(listEl);
        }
      }

      /* ---------- 顶栏调整态（2026-11-20）：上下挪位置 / 隐藏顶栏 ----------
         两个入口：长按顶栏的钮 500ms（头像不在此列——头像长按归虚拟精神体，
         见下）；聊天美化里「去调一调」（不在聊天页时置 XZ.pendingTopAdj 旗子，
         mount 尾部接旗子开）。
         态里屏底浮一条滑杆（.cx-topadj，msgMenu 同款挂 body），拖着顶上的
         钮走或拉杆都行；拖动只动现场（CSS 变量），松手/拉完才落本机
         （XZ.cxTopShiftSet，音量杆 input/change 同一条课）。
         「好了」/Esc 收工；态里顶栏整个是一枚把手——普通点击全吞，
         抽屉、名片都不响。 */
      var topAdj = null;          /* 调整态的滑杆条（挂 body） */
      var topAdjDoc = null;       /* Esc 监听 */
      var topAdjDrag = null;      /* 拖动中的 window 监听（收尾时摘） */
      var topPressed = false;     /* 长按/拖过之后吞掉那一下 click */
      var topPressT = null, topPX = 0, topPY = 0;
      var topFromAva = false, topPressAt = 0;   /* 这一按是不是落在头像上、按下时刻 */
      var avaTapAt = 0;           /* 触屏短按自己开过主页的时刻（挡重复 click） */
      var TOP_PRESS_MS = 500, TOP_PRESS_SLOP = 8;

      function topAdjReadout(v) { return v ? (v > 0 ? '+' : '') + v + 'px' : '默认'; }

      function topAdjSync(v) {
        /* 拖动/拉杆中的现场：只动 CSS 变量与杆上读数，不落本机 */
        var r = document.documentElement;
        if (v) r.style.setProperty('--cx-top-shift', v + 'px');
        else r.style.removeProperty('--cx-top-shift');
        if (topAdj) {
          var s = topAdj.querySelector('input');
          if (s && Number(s.value) !== v) s.value = v;
          var o = topAdj.querySelector('.cx-topadj-val');
          if (o) o.textContent = topAdjReadout(v);
        }
      }

      function closeTopAdj() {
        if (topAdj && topAdj.parentNode) topAdj.parentNode.removeChild(topAdj);
        topAdj = null;
        if (topAdjDoc) {
          document.removeEventListener('keydown', topAdjDoc, true);
          topAdjDoc = null;
        }
        if (topAdjDrag) {
          window.removeEventListener('pointermove', topAdjDrag.move, true);
          window.removeEventListener('pointerup', topAdjDrag.up, true);
          window.removeEventListener('pointercancel', topAdjDrag.up, true);
          topAdjDrag = null;
        }
        document.body.classList.remove('xz-topadj');
      }

      function openTopAdj() {
        closeTopAdj();
        if (panAdj) closePanAdj();   /* 底栏调整条同槽同 z，两条不叠着放 */
        var cur = XZ.cxTopShift();
        topAdj = document.createElement('div');
        topAdj.className = 'cx-topadj';
        topAdj.innerHTML =
          '<div class="cx-topadj-row">' +
          '<span class="cx-topadj-k">顶栏位置</span>' +
          '<input type="range" min="-40" max="160" step="1" value="' + cur + '" aria-label="顶栏上下位置">' +
          '<span class="cx-topadj-val">' + topAdjReadout(cur) + '</span>' +
          '</div>' +
          '<div class="cx-topadj-btns">' +
          '<button type="button" class="pbtn ghost" data-a="adj-reset">回到默认</button>' +
          '<button type="button" class="pbtn ghost" data-a="adj-hide">隐藏顶栏</button>' +
          '<button type="button" class="pbtn" data-a="adj-done">好了</button>' +
          '</div>';
        document.body.appendChild(topAdj);
        document.body.classList.add('xz-topadj');
        topAdj.addEventListener('input', function (e) {
          if (e.target && e.target.tagName === 'INPUT') topAdjSync(XZ.cxTopClamp(e.target.value));
        });
        topAdj.addEventListener('change', function (e) {
          if (e.target && e.target.tagName === 'INPUT') XZ.cxTopShiftSet(e.target.value);
        });
        topAdj.addEventListener('click', function (e) {
          var b = e.target && e.target.closest ? e.target.closest('button') : null;
          if (!b) return;
          var act = b.getAttribute('data-a');
          if (act === 'adj-reset') { XZ.cxTopShiftSet(0); topAdjSync(0); }
          else if (act === 'adj-hide') { XZ.cxHeroHideSet(true); closeTopAdj(); }
          else if (act === 'adj-done') closeTopAdj();
        });
        /* Esc 收工（msgMenu 同族：document 捕获层，退出时摘）。
           别抢最上层：弹层（.ov）/抽屉（.drawer-ov）/长按菜单还开着时
           先让给它们收——同屏只关自己这一层（layer_keys 口径）。 */
        topAdjDoc = function (e) {
          if (e.key !== 'Escape') return;
          if (msgMenu || document.querySelector('.ov, .drawer-ov')) return;
          closeTopAdj();
        };
        document.addEventListener('keydown', topAdjDoc, true);
        if (XZ.toast) XZ.toast('拖着顶上的钮调，或拉下面的杆');
      }

      /* 调整态里按住钮/头像＝拖着整条顶栏上下走（8px slop 内不算拖）。
         window 监听只在真拖时挂（notify 横幅那套手法），松手即摘。 */
      function topAdjStartDrag(e) {
        if (!topAdj || (e.button && e.button !== 0)) return;
        var startY = e.clientY, base = XZ.cxTopShift(), dragVal = base, moved = false;
        var move = function (ev) {
          var dy = ev.clientY - startY;
          if (!moved && Math.abs(dy) < TOP_PRESS_SLOP) return;
          moved = true;
          dragVal = XZ.cxTopClamp(base + dy);
          topAdjSync(dragVal);
        };
        var up = function () {
          window.removeEventListener('pointermove', move, true);
          window.removeEventListener('pointerup', up, true);
          window.removeEventListener('pointercancel', up, true);
          topAdjDrag = null;
          if (moved) { topPressed = true; XZ.cxTopShiftSet(dragVal); }
        };
        topAdjDrag = { move: move, up: up };
        window.addEventListener('pointermove', move, true);
        window.addEventListener('pointerup', up, true);
        window.addEventListener('pointercancel', up, true);
      }

      /* 入口①：长按顶栏的钮 500ms 进调整态（msgMenu 同族时序）。
         头像单独一条：长按头像＝打开这一位的虚拟精神体（2026-11-20 用户口径），
         短按仍是点头像进联系人主页（avaEl 的 click）。 */
      function clearTopPress() { if (topPressT) { clearTimeout(topPressT); topPressT = null; } }
      /* 长按头像已满 500ms：等这一按结束（pointerup）再跳精神体页。
         ⚠ 2026-11-22 的第一版等到 pointerup 就 setTimeout(0) 换页，桌面够用；
         2026-11-24 红米 K80 APK 复报「卡顿死机」——Android WebView 的触摸管线
         比桌面晚落定，setTimeout(0) 仍会赶在收尾帧前把 DOM 拆掉。现在两处一起改：
           ① 头像 touchstart 一律 preventDefault（原生选择态/取图菜单起不来，
              见 avaEl 那段），
           ② 松手后再留 120ms 给触摸管线收尾，且这一跳跳过 View Transitions
              快照（长按手势 + 整页快照同帧会卡住 WebView 主线程）。
         pointercancel（来电横幅/系统手势抢走）＝不进，也不吞下一次点击。 */
      function armAvaNav() {
        var up = function () {
          window.removeEventListener('pointerup', up, true);
          window.removeEventListener('pointercancel', cancel, true);
          setTimeout(function () {
            XZ.skipVtOnce = true;
            location.hash = '#/spirit?cid=' + encodeURIComponent(XZ.contactId());
          }, 120);
        };
        var cancel = function () {
          window.removeEventListener('pointerup', up, true);
          window.removeEventListener('pointercancel', cancel, true);
          topPressed = false;
        };
        window.addEventListener('pointerup', up, true);
        window.addEventListener('pointercancel', cancel, true);
      }
      var topBarEl = root.querySelector('.cx-hero');
      if (topBarEl) {
        topBarEl.addEventListener('pointerdown', function (e) {
          clearTopPress();
          topPressed = false;
          if (topAdj) { topAdjStartDrag(e); return; }
          if (e.button && e.button !== 0) return;
          var hit = e.target && e.target.closest && e.target.closest('.cx-fab, .cx-ava');
          if (!hit) return;
          var fromAva = !!(hit.closest && hit.closest('.cx-ava'));
          topFromAva = fromAva;
          topPressAt = Date.now();
          topPX = e.clientX; topPY = e.clientY;
          topPressT = setTimeout(function () {
            topPressT = null;
            topPressed = true;
            if (fromAva) {
              /* 长按头像：跳独立整页看两位精神体；这一下 click 由下面的
                 capture 层吞掉，不落到「点头像进主页」。
                 群没有精神体（2026-11-21）：精神体是「一位人」的延伸，
                 群头像不接这个手势（按住没反应就当没有这一发），短按照旧进群编辑器。 */
              if (XZ.isGroup()) { topPressed = false; clearTopPress(); return; }
              /* ⚠ 手指还按着：此刻不能换页（2026-11-22 红米 K80 APK 实测）。
                 hash 一变路由当场 stage.innerHTML=''，触摸流还挂在聊天页那一帧
                 的节点上——WebView 的 click 管线断在死节点上：精神体页开着，
                 整页却点什么都没反应。先记旗，等松手（window 捕获层 pointerup）
                 再跳；pointercancel（系统手势抢走）＝不进。 */
              armAvaNav();
            } else {
              openTopAdj();
            }
          }, TOP_PRESS_MS);
        });
        /* 按住时手蹭出去 8px（＝在滑不是在按）就取消这一按 */
        topBarEl.addEventListener('pointermove', function (e) {
          if (!topPressT) return;
          if (Math.abs(e.clientX - topPX) > TOP_PRESS_SLOP || Math.abs(e.clientY - topPY) > TOP_PRESS_SLOP) clearTopPress();
        });
        ['pointercancel', 'pointerleave'].forEach(function (ev) {
          topBarEl.addEventListener(ev, clearTopPress);
        });
        /* 松手这一拍：短按头像自己补开联系人主页。
           头像的 touchstart 被 preventDefault 挡掉了原生手势，连带合成 click
           也一起没了（2026-11-24 实测）；鼠标/键盘那条路照旧走 avaEl 的 click。
           长按（topPressT 已空、topPressed 为真）与滑走（timer 已清）都不进这里。 */
        topBarEl.addEventListener('pointerup', function (e) {
          var tap = !!topPressT && topFromAva && !topPressed;
          clearTopPress();
          if (tap && e.pointerType !== 'mouse') {
            avaTapAt = Date.now();
            if (XZ.openProfile) XZ.openProfile();
          }
        });
        /* 触屏长按 ~500ms 会冒原生 contextmenu（红米 K80 这类 WebView 还会顺势进
           文本选择态，之后整页点什么都不响应）：顶栏非输入区一律挡（barEl 同款，
           长按头像/长按顶钮这两个手势都靠这一层把原生行为让开）。 */
        topBarEl.addEventListener('contextmenu', function (e) {
          if (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
          e.preventDefault();
        });
        /* 态里的点击一律吞（capture 层）：长按进态后那一下、态里随手点的
           一下都不许响到抽屉/名片/继续说——顶栏此刻是把手不是按钮。
           滑杆条挂在 body 上，不在这层里，条上的钮照常点。 */
        topBarEl.addEventListener('click', function (e) {
          if (topAdj || topPressed) {
            topPressed = false;
            e.preventDefault();
            e.stopPropagation();
          }
        }, true);
      }

      /* 藏着时的「⌄」浮标：点它整条顶栏请回来（cxHeroHideSet 拨类＋落账） */
      var chipEl = root.querySelector('#cxHeroReveal');
      if (chipEl) chipEl.addEventListener('click', function () { XZ.cxHeroHideSet(false); });

      /* 出口与跨页旗子：聊天美化「去调一调」从别的页来时置旗，mount 接着开 */
      XZ.cxTopAdjust = openTopAdj;
      if (XZ.pendingTopAdj) { XZ.pendingTopAdj = ''; openTopAdj(); }

      /* 搜索聊天记录点结果后落到的消息（app.js 的 XZ.openChatSearch 调它）。
         同页直调；从别的页来时先置 pendingCxFocus 旗子，mount 记到这一刻补上
         ——等这一帧的贴底与首画都落定再滚，量出来的位置才是最终布局。
         pending 里带 nav（命中清单）时一并还原「上一条/下一条」小条。 */
      XZ.cxFocusMsg = focusMsg;
      if (XZ.pendingCxFocus) {
        var focusPending = XZ.pendingCxFocus;
        XZ.pendingCxFocus = '';
        setTimeout(function () {
          if (!focusPending) return;
          if (typeof focusPending === 'string') focusMsg(focusPending);
          else focusMsg(focusPending.mid, focusPending.nav || null);
        }, 0);
      }
      /* 搜索结果的「引用」：把那条消息放进输入框上方的引用栏（setQuote 同一口） */
      XZ.cxQuote = function (mid) {
        var msgs = XZ.chat().msgs;
        for (var i = 0; i < msgs.length; i++) {
          if (msgs[i].id === mid) { setQuote(msgs[i]); return true; }
        }
        XZ.toast('这条找不到了，可能已经被清掉。');
        return false;
      };
      if (XZ.pendingCxQuote) {
        var quotePending = XZ.pendingCxQuote;
        XZ.pendingCxQuote = '';
        setTimeout(function () { if (quotePending && XZ.cxQuote) XZ.cxQuote(quotePending); }, 0);
      }

      applyDeco();
      /* 聊天美化 v2（2026-11-21）：这一位的外观覆盖（气泡/时间/栏位/壁纸）
         在挂载时套上；切人会再走一遍（paintHero 里那支）。 */
      if (XZ.applyLook) XZ.applyLook();
      paintHero();
      /* 本机校准两样就位：位置变量写上 html，隐藏拨类（浮标跟着反相） */
      XZ.cxTopShiftApply();
      XZ.cxPanelApply();
      XZ.cxHeroPaint(root);
      /* 待领取超过 24 小时的红包卡先清一遍（就地转「已过期 · 退回」，钱退回发的人），
         再画列表——不然历史里挂着永远「待领取」的死卡。 */
      if (XZ.rpSweep && XZ.rpSweep()) XZ.touch();
      paintList();
      bottom();
      XZ.markSeen('chuanxun');
      /* 上次没答完的题：进来就补（刷新、切页、退回前台回来都走这一发） */
      if (XZ.Ask) setTimeout(function () { XZ.Ask.sweep(); }, 0);
      /* 落到这一位的聊天页：TA 可能当场把最新那封未读信摊开（言字卡 mbMaybePushOpen）。
         等骨架与贴底落定再掷，先亮信纸、底下还在翻页会像卡住。 */
      if (XZ.maybePushLetter) setTimeout(function () { XZ.maybePushLetter(); }, 1800);

      return function () {
        document.removeEventListener('xz:data', onData);
        document.removeEventListener('xz:panel-hidden', onPanelHidden);
        if (resizeWatch) resizeWatch.disconnect();
        if (recTimer) clearInterval(recTimer);
        if (wmTimer) clearInterval(wmTimer);
        XZ.media.cancelRecord();
        /* 长按菜单挂在 body 上（fixed 定位），换页时得自己收走 */
        closeMsgMenu();
        clearMenuPress();
        /* 顶栏通话菜单：document 上挂了「点外面」与 Esc 两枚监听，换页一并摘 */
        closeCallMenu();
        /* 调整态的滑杆条同样挂 body；出口与长按计时一并清干净 */
        closeTopAdj();
        clearTopPress();
        closePanAdj();
        clearBarPress();
        XZ.cxTopAdjust = null;
        findNav = null;
        XZ.cxFocusMsg = null;
        XZ.cxQuote = null;
      };
    }
  };

  /* ---------------- 通话 ----------------
     点顶栏那枚话筒：在它下面摊开「语音通话 / 视频通话」两行（.cx-callmenu），
     选了哪一行就进哪一档（openCall(kind)）。

     本站不做真实通话（没有真人，也不开摄像头）——这是一通**模拟**，机制照言字卡：
       呼叫 settings.call.ringMin~ringMax 秒后按四档概率掷一次结局
       （接通 / 拒绝 / 未接 / 忙线；四档全 0 回退 60/15/15/10）；
       接通先掷「接通问候」（语音字卡池抽 1~5 条，有声播＋字幕；池空回落文本），
       之后 TA 每隔一阵挑一句——话只落这一通的记录（data.calls 那条 rec.lines），
       **不进聊天**（言字卡口径：通话里的对话不进聊天页），聊天里只有结算行。
     TA 也会打来（XZ.callTick 在 30 秒心跳里到点触发）：全屏来电，接听 / 拒绝 /
       超时未接；页面在后台时等 3 分钟（看不见的来电不秒收），回前台按正常响铃重起算。
     来电一律语音（triggerIncoming 钉死 video=false）：TA 自己打来不挑视频，
       想视频由我这边的菜单发起；接通后动作排那枚「视频 / 语音」还能就地互切。
     「我」的小窗只是一枚印章——本机没有摄像头画面，不假装有。
     机制参数都在「这台设备 → 通话设置」（XZ.openCallSettings）；
     每一通的账与话在抽屉「通话记录」（XZ.openCallLog）。 */

  var liveOv = null;   /* 正在通话的那层（同一时刻只允许一通） */

  var restoreLive = null;  /* 通话被收成小窗时，点话筒／点纸签都走它 */
  var sess = null;     /* 这一通的全部状态（量具读 XZ.callState） */
  /* 舞台的会话级实现（挂到 sess 上，供 XZ.callHeroPaint / 会话内调用）。
     这是「视频通话＝聊天页上半屏」的那一块：真占位，不是浮层。 */
  /* 舞台的会话级实现（定义在 openSession 里、挂到 sess 上；上面 B10 只是占位注释）。 */

  /* ---------- 视频通话舞台（2026-11-21 用户口径：直接占聊天页上半屏）----------
     视频通话接通后，聊天页上半屏被 #cxVstage 真占住（flex 里的一块，不是浮层）：
     顶上「视频通话」小字、大头像＋表情徽、名字、计时、一排设计过的钮
     （静音/声音/语音/免提/挂断——全走 .call-btn 那套语言，亮起＝tint 底）。
     舞台的函数住在会话闭包里（sess.stageInit 等）；mount 重挂聊天页时调这里重建。
     语音档不用舞台（全屏页＋收起小卡照旧）。 */
  XZ.callHeroPaint = function () {
    /* 刷新接回（resumed）走的是「收成小窗、页面落聊天页」：sess.mini 为真时
       重挂聊天页别把视频舞台又建回来，否则刚刷新就被半屏舞台盖住（2026-11-21）。 */
    if (!sess || sess.mini) return;
    if (sess.st === 'connected' && sess.video && sess.stageInit) sess.stageInit();
  };

  /* 量具口：现在有没有通话、是什么态 */
  XZ.callState = function () {
    return sess ? {
      state: sess.st, cid: sess.cid, video: !!sess.video,
      incoming: !!sess.incoming, id: sess.rec ? sess.rec.id : ''
    } : null;
  };

  /* 主叫那通掷结局：四档概率（和为 0 时回退默认，言字卡 _pickCallOutcome 同口径） */
  function pickOutcome(c) {
    var w = [['answer', c.answerProb], ['reject', c.rejectProb], ['miss', c.missProb], ['busy', c.busyProb]];
    var sum = 0;
    w.forEach(function (x) { sum += x[1]; });
    if (sum <= 0) { w = [['answer', 60], ['reject', 15], ['miss', 15], ['busy', 10]]; sum = 100; }
    var r = Math.random() * sum;
    for (var i = 0; i < w.length; i++) { r -= w[i][1]; if (r < 0) return w[i][0]; }
    return 'answer';
  }
  function between(a, b) { return a + Math.random() * Math.max(0, b - a); }

  /* kind＝'voice' | 'video'（不传＝语音）。顶栏话筒下面那两行菜单都走它；
     量具与快捷键直接调它＝打语音那一档，不用先摊菜单。 */
  function openCall(kind) {
    /* 群不通话（2026-11-21）：按钮已在群里藏起，程序口（量具、快捷键）再挡一道。 */
    if (XZ.isGroup()) return;
    /* 收起来了还点话筒：把这通电话叫回来，而不是什么都不发生。 */
    if (restoreLive) { restoreLive(); return; }
    if (liveOv) return;
    startCall(kind === 'video' ? 'video' : 'voice');
  }
  XZ.openCall = openCall;

  function startCall(kind) {
    if (liveOv || sess) return;
    openSession({ cid: XZ.contactId(), video: kind === 'video' });
  }

  /* 这一通：主叫（startCall）与来电（XZ.callTick 到点）走同一副骨架。
     opts = { cid, video, incoming }；账照旧开拨那一刻就落（XZ.callOpen），
     结局与时长收尾回填（XZ.callEnd），TA 的话随说随记进 rec.lines。 */
  function openSession(opts) {
    var video = !!opts.video;
    var incoming = !!opts.incoming;
    var resumed = !!opts.resume;   /* 刷新接回的那一通：账已存在、直接进接通态 */
    var cid = opts.cid || XZ.contactId();
    var name = XZ.contactName(cid) || 'TA';
    var c = XZ.callCfg(cid);   /* 按人各一本：这一通吃谁的账（合并视图） */
    /* 通话落账（言字卡 callOpen 同口径）：开拨那一刻就把这一通记进 data.calls，
       结局与时长在结束那一刻回填（XZ.callEnd），TA 说的话随说随记进 rec.lines。
       刷新接回的那一通用回**同一本账**（opts.resume＝找到的那条记录），不新开。 */
    var rec = resumed ? opts.resume : XZ.callOpen(cid, video ? 'video' : 'voice');
    /* 视频的「对面镜头」：整页背景用用户给这一位传的那张聊天的图，
       镜头里是 TA 的头像——场景归背景、人归镜头，两边不重复。
       没传场景图，背景就只剩雾蓝那点光，不硬凑一张风景照。 */
    var pic = (XZ.pics && XZ.pics().chuanxun) || '';
    var app = document.getElementById('app');

    var ov = document.createElement('div');
    ov.className = 'call-ov';
    ov.dataset.kind = video ? 'video' : 'voice';
    ov.dataset.state = resumed ? 'connected' : (incoming ? 'incoming' : 'calling');
    ov.innerHTML =
      '<div class="call-bg"></div><div class="call-scrim"></div>' +
      '<div class="call-head"><span class="call-kind"></span></div>' +
      '<div class="call-stage">' +
      '<div class="call-orb"><span class="call-ring"></span><span class="call-ring"></span>' +
      '<div class="call-face">' + XZ.faceHTML() + '</div>' +
      /* 表情徽（言字卡 VC_EXPRS 同口径）：挂在头像角上，现场随机、不进存档 */
      '<span class="call-expr" aria-live="polite"><span class="ce-e"></span><span class="ce-t"></span></span></div>' +
      '<h2 class="call-name"></h2>' +
      '<p class="call-state">正在呼叫…</p>' +
      '<p class="call-timer" hidden>0:00</p>' +
      '<div class="call-sub" aria-live="polite"></div>' +
      '</div>' +
      /* 视频档的消息流：头像区在顶上占一块，消息住它下面，互不重叠 */
      '<div class="call-stream" aria-live="polite"></div>' +
      /* 「我」的小窗两档都渲染，语音档由 CSS 藏——语音↔视频就地切不用动 DOM。 */
      '<div class="call-me" aria-hidden="true">' +
      '<div class="call-me-face">' + XZ.face() + '</div>' +
      '<span class="call-me-tx">你</span>' +
      '<span class="call-me-off">' + I.videoOff + '</span></div>' +
      '<div class="call-acts"></div>';
    app.appendChild(ov);
    liveOv = ov;
    sess = { cid: cid, name: name, video: video, incoming: incoming, ov: ov, rec: rec, st: incoming ? 'incoming' : 'calling' };

    /* ---------- 视频通话舞台（聊天页上半屏，真占位）----------
       顶上「视频通话」小字、大头像＋表情徽、名字、计时、一排设计过的钮
       （.call-btn 那套语言：44 盘＋文字，亮起＝tint 底＋墨字，挂断＝墨底）。
       钮的点击全部转给全屏那排按钮（同一套 toggle/switchKind/hangup，不抄判定），
       点完把态同步回舞台；「展开」＝回全屏预览页。 */
    var stage = null;
    function stageBtn(k, ic, lb, end) {
      return '<button type="button" class="call-btn' + (end ? ' call-end' : '') + '" data-act="' + k + '">' +
        '<span class="cb-ic">' + ic + '</span><span class="cb-lb">' + lb + '</span></button>';
    }
    function stageInit() {
      var host = document.getElementById('cxVstage');
      if (!host) { stage = null; return; }
      stage = host;
      host.hidden = false;
      host.classList.add('on');
      var root = document.querySelector('.view.cx');
      if (root) root.classList.add('vstage');
      var snd = 0;
      /* 五枚钮不收成一排（2026-11-21 用户：「五排矢量图按钮，不能收纳起来，很突兀」）：
         台面上只留「语音／更多／挂断」，静音·声音·免提收进「更多」那一行，点开才摊。 */
      host.innerHTML =
        '<button type="button" class="cvs-expand" aria-label="展开通话页" title="展开通话页">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4.5H4.5V9M15 4.5h4.5V9M9 19.5H4.5V15M15 19.5h4.5V15"/></svg></button>' +
        '<div class="cvs-kind">视频通话</div>' +
        '<div class="cvs-face">' + XZ.faceHTML(cid) + '</div>' +
        '<div class="cvs-id"><span class="cvs-name">' + XZ.esc(name) + '</span>' +
        '<span class="cvs-expr"><span class="ce-e"></span><span class="ce-t"></span></span></div>' +
        '<div class="cvs-timer">' + (timerEl.textContent || '0:00') + '</div>' +
        '<div class="cvs-more" hidden>' +
        stageBtn('mute', I.mic, '静音') +
        stageBtn('taudio', I.vol, '声音') +
        stageBtn('spk', I.spk, '免提') +
        '</div>' +
        '<div class="cvs-acts">' +
        stageBtn('vsw', I.phone, '语音') +
        '<button type="button" class="call-btn cvs-morebtn" aria-expanded="false" aria-label="更多控制">' +
        '<span class="cb-ic"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5.6" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18.4" cy="12" r="1.7"/></svg></span>' +
        '<span class="cb-lb">更多</span></button>' +
        '<button type="button" class="call-btn cvs-minibtn" aria-label="收成小框">' +
        '<span class="cb-ic">' + I.min + '</span><span class="cb-lb">小框</span></button>' +
        stageBtn('end', I.hang, '挂断', true) +
        '</div>';
      /* 小框＝收成右下那枚浮标小卡（半屏舞台是「收起/展开」那一层，小框再小一级）。 */
      var miniBtn = host.querySelector('.cvs-minibtn');
      miniBtn.addEventListener('click', function () { minimize(true); });
      var moreBtn = host.querySelector('.cvs-morebtn');
      moreBtn.addEventListener('click', function () {
        var box = host.querySelector('.cvs-more');
        var open = box.hidden;
        box.hidden = !open;
        moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        moreBtn.classList.toggle('on', open);
      });
      host.querySelector('.cvs-expand').addEventListener('click', function () {
        if (ov.hidden) restore();
      });
      host.querySelectorAll('[data-act]').forEach(function (b) {
        b.addEventListener('click', function () {
          var src = ov.querySelector('[data-act="' + b.dataset.act + '"]');
          if (src) src.click();
          ['mute', 'taudio', 'spk'].forEach(stageSyncBtn);
          if (b.dataset.act === 'vsw') stagePaint();
        });
      });
      stagePaint();
    }
    function stageSyncBtn(k) {
      if (!stage) return;
      var src = ov.querySelector('[data-act="' + k + '"]');
      var dst = stage.querySelector('[data-act="' + k + '"]');
      if (!src || !dst) return;
      dst.classList.toggle('on', src.classList.contains('on'));
      dst.setAttribute('aria-pressed', src.classList.contains('on') ? 'true' : 'false');
      var lb = src.querySelector('.cb-lb'), dlb = dst.querySelector('.cb-lb');
      if (lb && dlb) dlb.textContent = lb.textContent;
      var ic = src.querySelector('.cb-ic'), dic = dst.querySelector('.cb-ic');
      if (ic && dic) dic.innerHTML = ic.innerHTML;
    }
    function stagePaint() {
      if (!stage) return;
      var kk = stage.querySelector('.cvs-kind');
      if (kk) kk.textContent = video ? '视频通话' : '语音通话';
      var vswLb = stage.querySelector('[data-act="vsw"] .cb-lb');
      if (vswLb) vswLb.textContent = video ? '语音' : '视频';
      var vswIc = stage.querySelector('[data-act="vsw"] .cb-ic');
      if (vswIc) vswIc.innerHTML = video ? I.phone : I.video;
      ['mute', 'taudio', 'spk'].forEach(stageSyncBtn);
      stageExpr();
      var tm = stage.querySelector('.cvs-timer');
      if (tm) tm.textContent = timerEl.textContent || '0:00';
    }
    function stageExpr() {
      if (!stage || !sess) return;
      var e = stage.querySelector('.cvs-expr .ce-e'), t = stage.querySelector('.cvs-expr .ce-t');
      var ex = sess.expr || {};
      if (e) e.textContent = ex.e || '';
      if (t) t.textContent = ex.t || '';
    }
    function stageHide() {
      if (!stage) return;
      stage.hidden = true;
      stage.classList.remove('on');
      stage.innerHTML = '';
      var root = document.querySelector('.view.cx');
      if (root) root.classList.remove('vstage');
      stage = null;
    }
    sess.stageInit = stageInit;
    sess.stageHide = stageHide;
    sess.stagePaint = stagePaint;
    /* 通话铃声：呼叫一起就循环响，接通/忙线/取消/关闭时停。
       sound.js 缺席时静默跳过（防御）。
       ⚠ 刷新接回（resumed）不再摇铃：那一通早就接通了，一进来就响＝
         用户报的「接了电话还一直响」（2026-11-21 实抓，resume 支忘了停）。 */
    if (!resumed && XZ.sound && XZ.sound.ringStart) XZ.sound.ringStart(video);

    ov.querySelector('.call-kind').textContent = video ? '视频通话' : '语音通话';
    ov.querySelector('.call-name').textContent = name;
    ov.querySelector('.call-state').textContent = incoming ? '来电…' : '正在呼叫…';
    if (pic) ov.style.setProperty('--call-pic', 'url("' + pic + '")');

    var acts = ov.querySelector('.call-acts');
    /* 动作排按当前档现排（语音／视频互切会整排 rebuild）：
       vsw＝互切键，语音档画「视频」、视频档画「语音」——只在接通态亮（CSS 管显隐），
       呼叫中来电面都不给。 */
    function planFor() {
      /* 两档各六枚：48 圆盘放得下（CSS v76 收尺寸）。
         taudio＝TA 自动播报的开关（默认开，设置里那格是默认值）；
         vsw＝语音↔视频就地互切（视频档写「语音」、语音档写「视频」）；
         摄像头那枚装饰钮退场——视频档常显「我」的小窗，不再假装有镜头可关。 */
      /* 2026-11-21 三改（用户：「为什么图上页面，按钮那么多，没有折叠起来」）：
         全屏页与聊天页舞台同一套收纳——台面留 视频/语音、更多、收起、挂断，
         静音·声音·免提三枚打 grp:'more' 收进上面那一行，点「更多」才摊。 */
      return [
        { k: 'mute', ic: I.mic, off: I.micOff, lb: '静音', on: '已静音', grp: 'more' },
        { k: 'taudio', ic: I.volOff, off: I.vol, lb: '已静音', on: '声音', startOn: true, grp: 'more' },
        { k: 'spk', ic: I.spk, lb: '免提', on: '免提中', grp: 'more' },
        { k: 'vsw', ic: video ? I.phone : I.video, lb: video ? '语音' : '视频' },
        { k: 'min', ic: I.min, lb: '半屏' },   /* 全屏 → 聊天页上半屏；再小一级在舞台上那枚「小框」 */
        { k: 'end', ic: I.hang, lb: '挂断', end: true }
      ];
    }
    var PLAN = planFor();
    /* 来电面只有拒绝／接听两枚；接起那一刻 rebuild 成通话中的那排。
       文字标签常显——只画图标在手机上一眼认不出哪个是免提。 */
    function buildActs(kind) {
      acts.innerHTML = '';
      var list = kind === 'incoming'
        ? [{ k: 'reject', ic: I.hang, lb: '拒绝', end: true },
           { k: 'answer', ic: I.phone, lb: '接听' }]
        : planFor();
      /* 收起来的那一行（静音·声音·免提）先建好，默认 hidden */
      var ext = null, main = null;
      if (kind !== 'incoming') {
        acts.innerHTML = '<div class="call-ext" hidden></div><div class="call-acts-main"></div>';
        ext = acts.querySelector('.call-ext');
        main = acts.querySelector('.call-acts-main');
      }
      function mkBtn(b) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'call-btn' + (b.end ? ' call-end' : '') + (b.k === 'answer' ? ' call-answer' : '');
        btn.dataset.act = b.k;
        /* startOn＝开局就是激活态（播报默认开着）——图标/文案/aria 都按激活画 */
        if (!b.end) {
          var on0 = !!b.startOn;
          btn.classList.toggle('on', on0);
          btn.setAttribute('aria-pressed', on0 ? 'true' : 'false');
        }
        btn.setAttribute('aria-label', b.startOn && b.on ? b.on : b.lb);
        btn.innerHTML = '<span class="cb-ic">' + (b.startOn && b.off ? b.off : b.ic) + '</span><span class="cb-lb">' + (b.startOn && b.on ? b.on : b.lb) + '</span>';
        return btn;
      }
      function moreBtn() {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'call-btn call-morebtn';
        btn.setAttribute('aria-expanded', 'false');
        btn.setAttribute('aria-label', '更多控制');
        btn.innerHTML = '<span class="cb-ic"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5.6" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18.4" cy="12" r="1.7"/></svg></span><span class="cb-lb">更多</span>';
        btn.addEventListener('click', function () {
          var open = ext.hidden;
          ext.hidden = !open;
          btn.setAttribute('aria-expanded', open ? 'true' : 'false');
          btn.classList.toggle('on', open);
        });
        return btn;
      }
      list.forEach(function (b) {
        if (!b) return;
        var btn = mkBtn(b);
        if (!main) { acts.appendChild(btn); return; }
        if (b.grp === 'more') { ext.appendChild(btn); return; }
        if (b.k === 'min') main.appendChild(moreBtn());   /* 「更多」排在收起/挂断之前 */
        main.appendChild(btn);
      });
    }
    buildActs(incoming ? 'incoming' : 'call');

    /* ---------- 播报队（言字卡 #2087 自动念同源，两档通话都念）----------
       TA 每落一句就进队：真语音卡播 bytes、文本走 MiniMax（XZ.MiniMax.speak，
       同句同音色查缓存不重复花额度）。一次只响一条，逐句接力；每条有 hold
       ＝字幕最短停留（念不出来的时候也按它排，不一口气刷完）。
       · 动作排那枚「声音」开关当场开闭：关＝停当前句＋清空队，开＝下一句起念；
       · 点字幕跳过当前句（言字卡 _vcSkipActive 同款）；
       · 挂断/收口整队作废；静音模式总闸由 guardAudio 联动；
       · 没绑音色/没 Key＝安静跳过（hold 照排），不堵队也不假装念。
       · 看门狗：聊天页小喇叭会顶掉正在念的这条（同一台喇叭），它的 onEnded
         不会回来——每条挂一枚时长上限，到点自行放行，队列不会卡死。 */
    var spkQ = [], spkRun = 0, spkBusy = false, spkAudio = null, spkWatch = null;
    var spkOn = c.callSpeak !== false;   /* 默认值在通话设置，本通开关在动作排 */
    function spkRelease() {
      if (spkWatch) { clearTimeout(spkWatch); spkWatch = null; }
      spkBusy = false;
      spkPump();
    }
    function spkPump() {
      if (st !== 'connected' || !spkOn || spkBusy) return;
      var item = spkQ.shift();
      if (!item) return;
      spkBusy = true;
      if (item.shown) showSub(item.shown);
      var run = spkRun;
      var t0 = Date.now();
      var finished = false;
      var finish = function () {
        if (finished || run !== spkRun) return;
        finished = true;
        spkAudio = null;
        var left = (item.hold || 0) - (Date.now() - t0);
        if (left > 0) greetT = setTimeout(spkRelease, left);
        else spkRelease();
      };
      /* 看门狗：任何一条最多占队这么久（防聊天页点播顶掉后 onEnded 不回） */
      spkWatch = setTimeout(function () { finish(); }, Math.min(60000, 9000 + (item.text || '').length * 200 + (item.voice ? 40000 : 0)));
      if (item.voice && item.media && XZ.media && XZ.media.url) {
        Promise.resolve(XZ.media.url(item.media)).then(function (u) {
          if (finished || run !== spkRun) return;
          if (!u) { finish(); return; }
          try {
            var a = new Audio(u);
            if (XZ.sound && XZ.sound.guardAudio) XZ.sound.guardAudio(a);
            spkAudio = a;
            a.onended = function () { if (spkAudio === a) spkAudio = null; finish(); };
            a.onerror = function () { if (spkAudio === a) spkAudio = null; finish(); };
            var p = a.play();
            if (p && p.catch) p.catch(function () { finish(); });
          } catch (e) { finish(); }
        }).catch(function () { finish(); });
      } else if (item.text && XZ.MiniMax && XZ.MiniMax.speak) {
        XZ.MiniMax.speak(cid, item.text, finish);
      } else {
        finish();   /* 没声可放：hold 照排，字幕不憋着 */
      }
    }
    function spkPush(item) {
      spkQ.push(item);
      if (spkQ.length > 12) spkQ.splice(0, spkQ.length - 12);   /* 说不过来丢最旧 */
      spkPump();
    }
    /* 点字幕跳过当前句（言字卡 _vcSkipActive 同款）：这条就地停，下一句接着来。 */
    function spkSkip() {
      if (!spkBusy) return;
      spkRun++;
      if (spkAudio) { try { spkAudio.pause(); } catch (e) {} spkAudio = null; }
      if (XZ.MiniMax && XZ.MiniMax.stop) XZ.MiniMax.stop();
      spkBusy = false;
      spkPump();
    }
    function spkStopAll() {
      spkRun++;
      spkQ = [];
      if (spkWatch) { clearTimeout(spkWatch); spkWatch = null; }
      if (spkAudio) { try { spkAudio.pause(); } catch (e) {} spkAudio = null; }
      if (XZ.MiniMax && XZ.MiniMax.stop) XZ.MiniMax.stop();
      spkBusy = false;
    }
    var stateEl = ov.querySelector('.call-state');
    var timerEl = ov.querySelector('.call-timer');
    var subEl = ov.querySelector('.call-sub');
    var exprEl = ov.querySelector('.call-expr');
    var exprE = exprEl.querySelector('.ce-e');
    var exprT = exprEl.querySelector('.ce-t');
    var streamEl = ov.querySelector('.call-stream');

    /* ---------- 表情徽（言字卡 VC_EXPRS 18 档同口径，2026-11-21）----------
       现场随机，不进存档、不进记录。两池＋闲池：TA 的话落下来→说池；
       我发消息→听池；闲着每秒 6% 掷一次（闲池）。与消息到点同刻换一档，
       同一句不连档（连抽到同一条就重抽一次）。 */
    var EXPR_TALK = [
      ['😊', '轻轻说着'], ['🙂', '慢慢说着'], ['😌', '语气放松'],
      ['😳', '说得有点害羞'], ['😤', '说得很起劲'], ['😄', '说着说着笑了']
    ];
    var EXPR_LISTEN = [
      ['🙂', '安静地听'], ['😊', '听着你说话'], ['😌', '放松地听'],
      ['🤔', '在琢磨'], ['😯', '有点意外'], ['🥰', '听得很开心']
    ];
    var EXPR_IDLE = [
      ['🙂', '放空'], ['😴', '有点困'], ['🤔', '想着什么'],
      ['😶', '发呆'], ['🥱', '打了个呵欠'], ['😕', '有点走神']
    ];
    var exprCur = '', watchT = null, lastMsgN = -1;
    /* 表情节奏（2026-11-21 用户「更换太频繁」＋言字卡 #2296 exprEvery/exprHold 同口径）：
       闲时平均 30 秒才换一档、换过至少停 6 秒；TA 的话落下来 50% 换、我发消息 60% 换。 */
    var EXPR_EVERY = 30, EXPR_HOLD = 6, EXPR_ON_TA = 50, EXPR_ON_ME = 60;
    var lastExprAt = 0;
    function canExpr() { return Date.now() - lastExprAt >= EXPR_HOLD * 1000; }
    function exprRoll(pool) {
      /* 表情徽只归视频档（2026-11-21 用户口径：语音通话不显示联系人表情）。
         唯一收口在这儿：语音档既不掷也不写 sess.expr／不弹动画；
         切到视频那一瞬由 switchKind 补掷一档，切回语音 CSS 按 data-kind 藏掉。 */
      if (!video) return;
      var src = pool || EXPR_IDLE;
      var pick = src[Math.floor(Math.random() * src.length)];
      if (src.length > 1 && pick[0] + pick[1] === exprCur) pick = src[(src.indexOf(pick) + 1) % src.length];
      exprCur = pick[0] + pick[1];
      exprE.textContent = pick[0];
      exprT.textContent = pick[1];
      exprEl.classList.add('on');
      exprEl.classList.remove('pop');
      void exprEl.offsetWidth;   /* 重排一下，动画每次都从头播 */
      exprEl.classList.add('pop');
      lastExprAt = Date.now();
      /* 舞台上的表情跟着换（视频通话那一面） */
      if (sess) sess.expr = { e: pick[0], t: pick[1] };
      if (typeof stageExpr === 'function') stageExpr();
    }
    /* 消息流（视频档才显示）：从聊天账里捡新消息画成气泡，贴底自动跟。
       两档都跑这枚看门狗——它同时负责表情换档：TA 的话→说池、我的话→听池。 */
    function msgsOf() {
      var ch = XZ.data.chats && XZ.data.chats[cid];
      return (ch && ch.msgs) || [];
    }
    function streamText(m) {
      /* 有正文就显示正文（问答选项、图附言这类都带 text）；没正文才按类落占位——
         用户验收那张图里流里显示的就是原文。 */
      if (m.text) return m.text;
      if (m.kind === 'image') return '[图片]';
      if (m.kind === 'voice') return '[语音]';
      if (m.kind === 'poke') return '[拍了拍]';
      if (m.kind === 'rp') return '[红包]';
      if (m.kind === 'gift') return '[礼物]';
      if (m.kind === 'takeout') return '[外卖]';
      if (m.kind === 'divine') return '[占卜]';
      if (m.kind === 'ask') return '[问答]';
      if (m.kind === 'revoke') return '撤回了一条消息';
      return '';
    }
    function streamAppend(ms) {
      if (!streamEl) return;
      for (var i = 0; i < ms.length; i++) {
        var m = ms[i];
        var row = document.createElement(m.from === 'system' ? 'div' : 'div');
        if (m.from === 'system') {
          row.className = 'cs-sys';
          row.textContent = m.text || '';
        } else {
          row.className = 'cs-b' + (m.from === 'me' ? ' me' : '');
          row.textContent = streamText(m);
        }
        streamEl.appendChild(row);
      }
      while (streamEl.children.length > 80) streamEl.removeChild(streamEl.firstChild);
      streamEl.scrollTop = streamEl.scrollHeight;
    }
    function streamFill() {
      var ms = msgsOf();
      var tail = ms.slice(Math.max(0, ms.length - 20));
      if (streamEl) streamEl.innerHTML = '';
      streamAppend(tail);
      lastMsgN = ms.length;
    }
    function watchTick() {
      if (st !== 'connected') return;
      var ms = msgsOf();
      if (lastMsgN < 0) { lastMsgN = ms.length; return; }
      if (ms.length > lastMsgN) {
        var news = ms.slice(lastMsgN);
        lastMsgN = ms.length;
        if (video) streamAppend(news);
        var last = news[news.length - 1];
        if (last && last.from === 'ta') {
          if (canExpr() && Math.random() * 100 < EXPR_ON_TA) exprRoll(EXPR_TALK);
        } else if (last && last.from === 'me') {
          if (canExpr() && Math.random() * 100 < EXPR_ON_ME) exprRoll(EXPR_LISTEN);
        }
      } else if (canExpr() && Math.random() < 1 / (EXPR_EVERY * 2) && exprEl) {
        exprRoll(EXPR_IDLE);   /* 500ms 一拍：均值 30 秒换一档（言字卡 exprEvery 同口径） */
      }
    }
    function watchStart() {
      if (watchT) return;
      streamFill();
      exprRoll(EXPR_IDLE);   /* 视频档接通先亮一档（语音档在 exprRoll 入口直接 return） */
      watchT = setInterval(watchTick, 500);
    }
    function watchStop() {
      if (watchT) { clearInterval(watchT); watchT = null; }
    }
    var st = resumed ? 'connected' : (incoming ? 'incoming' : 'calling');
    var t0 = 0, tick = null, sayT = null, ringT = null, closeT = null, autoT = null, greetT = null, miniT = null;
    var visFn = null;   /* 来电的后台宽限：翻面前后台时重挂那一枚钟 */
    var visSync = null;   /* 接通后回前台当场补一格计时（见 armTimeSync） */
    var miniMode = false;   /* 收起那一态（视频＝上半屏舞台、语音＝浮标小卡） */
    var miniEl = null;      /* 语音档收起后那枚浮标小卡（视频档不用它，2026-11-21） */

    /* ---------- 活标记（刷新不断话，言字卡 _callLive* 同口径）----------
       sessionStorage 记「本页正在打哪一通」：每标签一份——刷新不丢、关页即没，
       另一枚页面不会抢着接别人的电话；localStorage 心跳 15 秒一发＋pagehide 补发，
       异常收口要报「活到几时」（core.js XZ.callLiveSeenAt 读它）。 */
    var beatT = null, hideFn = null;
    function liveWrite() {
      if (!rec || rec.outcome) return;
      var at = Date.now();
      try {
        sessionStorage.setItem('xuzika-call-live', JSON.stringify({
          id: rec.id, cid: cid, at: at, connAt: Number(rec.connAt) || 0,
          video: !!video, incoming: !!incoming
        }));
      } catch (e) {}
      try { localStorage.setItem('xuzika-call-live-seen', JSON.stringify({ id: rec.id, at: at })); } catch (e) {}
    }
    function liveStart() {
      liveWrite();
      if (beatT) return;
      beatT = setInterval(liveWrite, 15000);
      hideFn = function () { try { liveWrite(); } catch (e) {} };
      window.addEventListener('pagehide', hideFn);
    }
    function liveClear() {
      if (beatT) { clearInterval(beatT); beatT = null; }
      if (hideFn) { window.removeEventListener('pagehide', hideFn); hideFn = null; }
      try { sessionStorage.removeItem('xuzika-call-live'); } catch (e) {}
      try { localStorage.removeItem('xuzika-call-live-seen'); } catch (e) {}
    }

    function stopTimers() {
      clearTimeout(ringT); clearTimeout(sayT); clearTimeout(closeT); clearTimeout(autoT); clearTimeout(greetT);
      if (miniT) { clearTimeout(miniT); miniT = null; }
      ringT = sayT = closeT = autoT = greetT = null;
      watchStop();   /* 表情/消息流看门狗随状态收 */
      if (tick) { clearInterval(tick); tick = null; }
      spkStopAll();   /* 播报队随状态收：挂断/没接通不再念 */
      if (visFn) { document.removeEventListener('visibilitychange', visFn); visFn = null; }
      if (visSync) {
        document.removeEventListener('visibilitychange', visSync);
        window.removeEventListener('pageshow', visSync);
        visSync = null;
      }
      if (typeof stageHide === 'function') stageHide();   /* 舞台随这一通摘掉 */
      /* 语音档收起时那枚浮标小卡也得摘：不收它＝挂了还在屏上（2026-11-21 用户报「点挂断没反应」，实抓 pill 留着），
         再点它还会去开一通已经不存在的通话。 */
      if (miniEl) { if (miniEl.parentNode) miniEl.parentNode.removeChild(miniEl); miniEl = null; }
    }
    function setState(s) { st = s; if (sess) sess.st = s; ov.dataset.state = s; }   /* sess.st 要跟着走：快回判定与探针都读它 */
    function line(txt) {
      XZ.push('system', txt, null, cid);
      XZ.touch();
    }

    function showSub(text) {
      var p = document.createElement('p');
      p.className = 'call-line';
      p.textContent = text;
      subEl.appendChild(p);
      while (subEl.children.length > 2) subEl.removeChild(subEl.firstChild);
    }
    subEl.addEventListener('click', function () { spkSkip(); });   /* 点字幕＝跳过当前句 */

    /* 接通之后：TA 每隔一阵挑一句。话只落这一通的记录（rec.lines）＋字幕，
       **不进聊天**（言字卡口径：通话里的对话不进聊天页），聊天里只有结算行。 */
    /* TA 说一句：字幕＋进聊天页＋记录留底＋自动念。两个说话链共用这一个口。 */
    function taSayLine() {
      if (st !== 'connected') return false;
      var text = XZ.pick('main');
      if (!text) return false;
      showSub(text);
      /* TA 的话直接进聊天页（气泡/朗读走老链路，像普通消息一样）；
         记录页照旧留底；字幕照出。上限 200 条封顶，防一通超长电话把存档撑胖。 */
      XZ.push('ta', text, null, cid);
      XZ.touch();
      if (rec && rec.lines && rec.lines.length < 200) rec.lines.push({ text: text, t: Date.now() });
      if (spkOn) spkPush({ text: text, hold: 600 });   /* 自动念（开关在动作排，默认值在通话设置） */
      try { XZ.save(); } catch (e) {}
      return true;
    }
    /* 语音档全屏的定时说话（talkMin~talkMax）。**视频档不跑这条**——
       言字卡的视频通话是「消息面」：全屏时 TA 不自己刷消息，等你在聊天页开口他才回；
       收成小框后才按 miniTalkTick 低频掷签（_vcMiniSay 同口径）。 */
    /* 两档全屏都**不跑定时说话**（2026-11-21 言字卡口径，用户「声音关了频率还是太高」）：
       言字卡的语音通话里 TA 只有接通那串问候，不主动刷消息；想聊就在聊天页打字，
       他照常回（视频档还会压到 0.6~2 秒的对讲节奏）。唯一的“自己开口”是
       视频通话收成小框后的低频掷签 miniTalkTick。 */

    /* 视频档收成小框后的低频掷签（言字卡 _vcMiniSay 同口径）：每 12~28 秒掷一枚、
       45% 中一句。比语音档那种「接通就一直说」疏得多——视频的脸是消息面，
       TA 开口该跟着你说话走，不是刷屏。 */
    function miniTalkTick() {
      miniT = null;
      if (st !== 'connected' || !video || !miniMode || !c.talkEnable) return;
      if (Math.random() * 100 < 45) taSayLine();
      miniT = setTimeout(miniTalkTick, between(c.talkMin, c.talkMax) * 1000);
    }

    /* 接通问候（言字卡 mmCallGreet 同口径）：概率掷中，从这位 TA 的语音字卡池
       抽 1~5 条逐条播（有声＋字幕）；池空回落主字卡文本（只出字幕）。 */
    function greet() {
      if (st !== 'connected' || !c.voiceGreetEnable) return;
      if (!(c.voiceGreetProb > 0) || Math.random() * 100 >= c.voiceGreetProb) return;
      var n = c.voiceGreetMin + Math.floor(Math.random() * (c.voiceGreetMax - c.voiceGreetMin + 1));
      var seq = XZ.callGreetPool ? XZ.callGreetPool(cid, n) : [];
      seq.forEach(function (g) {
        var shown = g.voice ? '[语音]' : g.text;
        if (!shown) return;
        /* 聊天页与记录先落账，字幕等播报队念到它再出（一次一句的「电话感」）。 */
        if (g.voice && g.media) {
          XZ.push('ta', '', { kind: 'voice', media: g.media, dur: g.dur || 3 }, cid);
        } else if (g.text) {
          XZ.push('ta', g.text, null, cid);
        }
        XZ.touch();
        if (rec && rec.lines && rec.lines.length < 200) {
          rec.lines.push({ text: shown, t: Date.now(), voice: !!g.voice, media: g.media || '', dur: g.dur || 0 });
        }
        try { XZ.save(); } catch (e) {}
        spkPush({
          shown: shown,
          voice: !!g.voice, media: g.media || '',
          text: g.voice ? '' : (g.text || ''),
          hold: 1400 + Math.random() * 900
        });
      });
    }

    function connected() {
      if (st !== 'calling' && st !== 'incoming') return;
      setState('connected');
      if (XZ.sound && XZ.sound.ringStop) XZ.sound.ringStop();
      stateEl.textContent = '已接通';
      timerEl.hidden = false;
      t0 = Date.now();
      if (rec && !rec.connAt) { rec.connAt = t0; XZ.save(); }
      liveWrite();   /* 标记当场刷一遍（别让「刚接通就刷新」落在旧读数上） */
      /* 视频档：舞台直接占住聊天页上半屏（真占位）；语音档没有舞台 */
      if (video) stageInit();
      watchStart();  /* 表情与消息流看门狗从这一刻起跑（顺手补上首档表情） */
      tick = setInterval(function () {
        paintTime(XZ.durText((Date.now() - t0) / 1000));
      }, 500);
      armTimeSync();   /* 挂后台再回来：当场补一格，别先亮一拍旧读数 */
      /* 先问候（600ms 后起），说话的钟错开一拍——两串别叠在同一秒开口 */
      greetT = setTimeout(greet, 600);
      /* 接通不再排定时说话（见 say 那段注释）：全屏那两档都不自发发消息 */
      /* 自动挂断（言字卡同款）：出厂关；开了按设置的分钟区间 */
      if (!c.noAutoHangup) {
        autoT = setTimeout(function () { hangup('auto'); }, between(c.callMinLen, c.callMaxLen) * 60000);
      }
    }

    /* ---------- 缩成小窗 ----------
       通话不该霸住整屏：想翻一句字卡、去信箱看一眼，电话都该还在。
       收起来之后是一枚「纸签」：左端一道装订线、一枚小头像、名字与计时，
       右端一枚冰蓝挂断。能拖着走，位置记在本机（下次还落在那儿）。 */
    function paintTime(txt) {
      timerEl.textContent = txt;
      if (stage) {
        var stEl = stage.querySelector('.cvs-timer');
        if (stEl) stEl.textContent = txt;
      }
      /* 小框上那行也跟着走（2026-11-22 红米 K80 实测「挂后台回来小框卡住不计时」）：
         原来只在 minimize 那一刻写死一笔，之后没人再碰它——挂过一次后台
         （或者干脆一直收成小框），上面永远是最初那一格。miniTimeText() 读的
         正是刚刷过的 timerEl，视频/语音前缀也随档自动换。 */
      if (miniEl) {
        var mtEl = miniEl.querySelector('.cm-time');
        if (mtEl) mtEl.textContent = miniTimeText();
      }
    }
    /* 小卡上那行字：「语音 · 0:12」。用字说清是哪一种通话，
       比在 34px 的卡里塞一枚 11px 的摄像机图标认得出来。 */
    function miniTimeText() {
      return (video ? '视频' : '语音') + ' · ' +
        (st === 'connected' ? timerEl.textContent : '呼叫中');
    }

    /* 接通后回前台的瞬间把时长当场补到当前位置：挂后台那阵 setInterval 被节流
       （安卓 WebView 挂 5 分钟后最疏到一分钟一拍，冻住的机型干脆不拍），只靠钟
       的下一拍会先亮一小会儿旧读数。时长本来就是 Date.now()-t0 现算的真值，
       翻回来立刻重画一遍——全屏那行、舞台那行、小框那行（paintTime 一把尺）都带上。
       visibilitychange 覆盖安卓/iOS 回前台；pageshow 补 bfcache 恢复那一支。 */
    function armTimeSync() {
      if (visSync) return;
      visSync = function () {
        if (document.visibilityState !== 'visible' || st !== 'connected') return;
        paintTime(XZ.durText((Date.now() - t0) / 1000));
      };
      document.addEventListener('visibilitychange', visSync);
      window.addEventListener('pageshow', visSync);
    }

    function minimize(floatOnly) {
      if (st === 'incoming' || st === 'ending' || st === 'ended' || st === 'busy' || st === 'missed' || st === 'reject') return;
      /* ⚠ 舞台那一层也算「收着」（miniMode 真、但没有小卡）：从舞台再往下一级（小框）要放行，
         只有「已经落成小卡」或「不是往小框收」时才早退（2026-11-21 L8 实抓）。 */
      if (miniMode && (miniEl || !floatOnly)) return;
      /* floatOnly＝刷新接回那条路：无论语音/视频都收成浮标小卡，不占聊天页上半屏 */
      /* 收起：视频档只是把全屏预览页藏起来——聊天页上半屏的舞台本来就在；
         语音档收成右下角那枚浮标小卡（老样子）。 */
      /* 视频档：舞台只在聊天页才有——不在聊天页（或舞台没挂上）时退回浮标小卡，
         别让「收起」在别的页面上变成一声不响（2026-11-21 用户报「点了缩不成小框」）。 */
      if (video && !floatOnly && stage && document.getElementById('cxVstage')) {
        ov.hidden = true;
        restoreLive = restore;
        miniMode = true; sess.mini = true;
        if (c.talkEnable && st === 'connected' && !miniT) {
          miniT = setTimeout(miniTalkTick, between(c.talkMin, c.talkMax) * 1000);
        }
        return;
      }
      if (stage) stageHide();   /* 收成小框＝舞台退场（2026-11-21 用户：视频没有缩成小框的钮） */
      var m = document.createElement('div');
      m.className = 'call-mini';
      m.setAttribute('role', 'button');
      m.setAttribute('tabindex', '0');
      m.setAttribute('aria-label', '展开通话：' + name);
      m.innerHTML =
        '<span class="cm-ava">' + XZ.faceHTML(cid) + '</span>' +
        '<span class="cm-tx">' +
        '<span class="cm-name">' + XZ.esc(name) + '</span>' +
        '<span class="cm-time"></span>' +
        '</span>' +
        '<button class="cm-hang" type="button" aria-label="挂断">' + I.hang + '</button>';
      app.appendChild(m);
      miniEl = m;
      miniMode = true; sess.mini = true;   /* 语音档收起同样走 restore 那条路（闸认它） */
      restoreLive = restore;
      m.querySelector('.cm-time').textContent = miniTimeText();
      placeMini(m);
      bindMini(m);
      ov.hidden = true;
      try { m.focus(); } catch (e) {}
    }

    /* 上次拖到哪儿了 —— 夹在容器里再落位，别让旧坐标把它推出屏 */
    function placeMini(m) {
      var pos = null;
      try { pos = JSON.parse(localStorage.getItem('xuzika-call-mini') || 'null'); } catch (e) {}
      if (!pos || typeof pos.left !== 'number' || typeof pos.top !== 'number') return;
      var host = app.getBoundingClientRect();
      m.style.left = Math.max(8, Math.min(host.width - m.offsetWidth - 8, pos.left)) + 'px';
      m.style.top = Math.max(8, Math.min(host.height - m.offsetHeight - 8, pos.top)) + 'px';
      m.style.right = 'auto';
      m.style.bottom = 'auto';
    }

    function bindMini(m) {
      var drag = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0;

      m.addEventListener('pointerdown', function (e) {
        if (e.target.closest('.cm-hang')) return;   /* 挂断不参与拖动 */
        drag = true; moved = false;
        sx = e.clientX; sy = e.clientY;
        var r = m.getBoundingClientRect();
        var host = app.getBoundingClientRect();
        ox = r.left - host.left; oy = r.top - host.top;
        /* 先把 right/bottom 定位换算成 left/top，拖动时才不会跳一下 */
        m.style.left = ox + 'px';
        m.style.top = oy + 'px';
        m.style.right = 'auto';
        m.style.bottom = 'auto';
        try { m.setPointerCapture(e.pointerId); } catch (err) {}
        m.classList.add('drag');
      });

      m.addEventListener('pointermove', function (e) {
        if (!drag) return;
        var dx = e.clientX - sx, dy = e.clientY - sy;
        if (!moved) {
          if (Math.abs(dx) + Math.abs(dy) < 5) return;
          moved = true;
        }
        var host = app.getBoundingClientRect();
        var x = Math.max(8, Math.min(host.width - m.offsetWidth - 8, ox + dx));
        var y = Math.max(8, Math.min(host.height - m.offsetHeight - 8, oy + dy));
        m.style.left = x + 'px';
        m.style.top = y + 'px';
      });

      m.addEventListener('pointerup', function (e) {
        if (!drag) return;
        drag = false;
        m.classList.remove('drag');
        if (moved) {
          try {
            localStorage.setItem('xuzika-call-mini',
              JSON.stringify({ left: parseFloat(m.style.left) || 0, top: parseFloat(m.style.top) || 0 }));
          } catch (err) {}
        } else if (!e.target.closest('.cm-hang')) {
          restore();
        }
      });
      m.addEventListener('pointercancel', function () {
        drag = false;
        m.classList.remove('drag');
      });

      m.querySelector('.cm-hang').addEventListener('click', function (e) {
        e.stopPropagation();
        hangup();
      });
      m.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); restore(); }
      });
    }

    function restore() {
      if (!miniMode) return;
      miniMode = false; sess.mini = false;
      restoreLive = null;
      if (miniEl) { if (miniEl.parentNode) miniEl.parentNode.removeChild(miniEl); miniEl = null; }
      ov.hidden = false;
      if (video && sess && sess.st === 'connected' && sess.stageInit && !stage) sess.stageInit();
      if (miniT) { clearTimeout(miniT); miniT = null; }   /* 展开＝小框掷签停 */
      var b = ov.querySelector('[data-act="min"]');
      if (b) { try { b.focus(); } catch (e) {} }
    }

    /* 来电超时没人接：按未接收口（言字卡 finishIncoming('miss') 同款） */
    function incomingMiss() {
      if (st !== 'incoming') return;
      setState('missed');
      stopTimers();
      if (XZ.sound && XZ.sound.ringStop) XZ.sound.ringStop();
      stateEl.textContent = '未接来电';
      closeT = setTimeout(function () {
        line(name + (video ? ' 的视频通话没接' : ' 的来电没接'));
        XZ.callEnd(rec, 'miss', 0);
        close();
      }, 1500);
    }

    /* 主叫没接通的结局（言字卡 resolveCall 同款文案）：reject／miss／busy。
       屏上状态一行＋1.5 秒后聊天落一行，账当场收（outcome 分型）。 */
    function resolveOutcome(outcome) {
      if (st !== 'calling') return;
      var map = {
        reject: ['TA 拒绝了', 'TA 拒绝了你的通话'],
        miss: ['TA 没接', 'TA 没接你的电话'],
        busy: ['TA 忙线中', 'TA 忙线中，请稍后再试']
      };
      var m = map[outcome] || map.miss;
      setState(outcome);
      stopTimers();
      XZ.callEnd(rec, outcome, 0);
      if (XZ.sound && XZ.sound.ringStop) XZ.sound.ringStop();
      stateEl.textContent = m[0];
      closeT = setTimeout(function () { line(m[1]); close(); }, 1500);
    }

    function close() {
      stopTimers();
      if (XZ.sound && XZ.sound.ringStop) XZ.sound.ringStop();
      document.removeEventListener('keydown', onKey);
      restoreLive = null;
      miniMode = false;
      if (ov.parentNode) {
        ov.classList.add('out');
        setTimeout(function () {
          if (ov.parentNode) ov.parentNode.removeChild(ov);
          if (liveOv === ov) liveOv = null;
        }, 240);
      } else if (liveOv === ov) {
        liveOv = null;
      }
      /* 这一通收干净：状态摘掉；下一通来电的钟照言字卡在收口时重排
         （打过一通＝这通占掉的间隔重新计）。总闸关着不排。 */
      liveClear();   /* 活标记随这一通收掉＝下一趟载入不该再接回它 */
      sess = null;
      var cc = XZ.callCfg(cid);   /* 按人各一本：下一通的间隔按刚打完这位的账排 */
      if (cc.incomingEnable) XZ.callSchedule(cid);
    }

    function hangup() {
      if (st === 'ended') return;
      /* 来电面那枚红钮／Escape＝拒绝这一通 */
      if (st === 'incoming') { rejectIncoming(); return; }
      var was = st;
      setState('ended');
      var dur = was === 'connected' ? (Date.now() - t0) / 1000 : 0;
      /* 结局落账：接通过＝answer 带真实时长；呼叫中挂断＝我取消 */
      XZ.callEnd(rec, was === 'connected' ? 'answer' : 'cancel', dur * 1000);
      if (was === 'connected') {
        line('与 ' + name + (video ? ' 的视频通话 · ' : ' 的通话 · ') + XZ.durText(dur));
      } else if (was === 'calling') {
        line('你取消了给 ' + name + ' 的' + (video ? '视频' : '') + '呼叫');
      }
      close();
    }

    /* 来电：接听（言字卡 answerIncoming 同款——先落一行，再进接通态） */
    function answerIncoming() {
      if (st !== 'incoming') return;
      stopTimers();
      if (XZ.sound && XZ.sound.ringStop) XZ.sound.ringStop();
      line('你接听了 ' + name + (video ? ' 的视频通话' : ' 的来电'));
      buildActs('call');
      connected();
    }
    /* 来电：拒绝（我亲手按的那一下，outcome 记 reject） */
    function rejectIncoming() {
      if (st !== 'incoming') return;
      setState('ending');
      stopTimers();
      if (XZ.sound && XZ.sound.ringStop) XZ.sound.ringStop();
      line('你拒绝了 ' + name + (video ? ' 的视频通话' : ' 的来电'));
      XZ.callEnd(rec, 'reject', 0);
      close();
    }

    /* 语音 ↔ 视频就地切（言字卡：接通后那枚「视频通话」键 ∶ 「回到语音通话」）。
       切的是这一通自己的档：data-kind 驱动画面、动作排 rebuild、记录 mode、
       挂断结算文案跟着最终档走——账不新开，播报队照念（两档都念）。 */
    function switchKind() {
      if (st !== 'connected') return;
      video = !video;
      if (sess) sess.video = video;   /* 探针/快回判定读 sess.video，互切要同步 */
      ov.dataset.kind = video ? 'video' : 'voice';
      ov.querySelector('.call-kind').textContent = video ? '视频通话' : '语音通话';   /* 顶上类型字跟着档走 */
      PLAN = planFor();
      buildActs('call');
      if (rec) { rec.mode = video ? 'video' : 'voice'; try { XZ.save(); } catch (e) {} }
      /* 舞台随档：切到视频＝舞台建起来；切回语音＝舞台退场、回语音全屏页 */
      if (video) { stageInit(); }
      else { stageHide(); if (ov.hidden) restore(); }
      /* 说话只有一条路：视频档收成小框后的低频掷签。切档只把它起/停：
         切到语音＝语音小框不说话（言字卡 #985）；切到视频且在小框＝掷签排上。 */
      if (miniT) { clearTimeout(miniT); miniT = null; }
      /* 表情徽随档切换：切到视频补掷一档（语音档一路没掷，DOM 里是空的）；
         切回语音清掉残留文字与 on，CSS 再按 data-kind 兜底藏掉。 */
      if (video) {
        lastExprAt = 0; exprRoll(EXPR_IDLE);
      } else {
        exprEl.classList.remove('on', 'pop');
        exprE.textContent = ''; exprT.textContent = '';
        if (sess) sess.expr = null;
      }
      if (video) streamFill();   /* 切到视频＝把这一通的对话摊到消息流里 */
      if (video && miniMode) {
        if (c.talkEnable) miniT = setTimeout(miniTalkTick, between(c.talkMin, c.talkMax) * 1000);
      }
    }

    function toggle(k) {
      var btn = acts.querySelector('[data-act="' + k + '"]');
      if (!btn) return;
      var b = PLAN.filter(function (x) { return x && x.k === k; })[0];
      var on = !btn.classList.contains('on');
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.querySelector('.cb-lb').textContent = on ? (b.on || b.lb) : b.lb;
      btn.querySelector('.cb-ic').innerHTML = on && b.off ? b.off : b.ic;
      if (k === 'taudio') {
        spkOn = on;
        if (!spkOn) spkStopAll();   /* 关＝停当前句＋清空队；开＝下一句起念 */
      }
    }

    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); hangup(); }
    }

    acts.addEventListener('click', function (e) {
      var btn = e.target.closest('.call-btn');
      if (!btn) return;
      var act = btn.dataset.act;
      if (act === 'end') hangup();
      else if (act === 'min') minimize();
      else if (act === 'answer') answerIncoming();
      else if (act === 'reject') rejectIncoming();
      else if (act === 'vsw') switchKind();
      else toggle(act);
    });
    document.addEventListener('keydown', onKey);

    if (resumed) {
      /* 接回那一通：计时、账、心跳照旧接着走，但**不再全屏弹出来**——
         刷新回来直接看到聊天页，这一通收在浮标小卡里（2026-11-21 用户实报
         「每次刷新重新打开都进语音通话页，莫名其妙，应该直接显示聊天页面」）。
         想看全屏点小卡展开即可，跟手动「收起」是同一副小卡、同一条 restore 路。
         不重念接通问候（那是「又接了一次」，不是这一通的开头）；
         自动挂断的钟按「本该挂断的那一刻」续上（已经过了就再给 15 秒），
         不因为一次刷新就永远不会自动挂断。 */
      buildActs('call');
      setState('connected');
      stateEl.textContent = '已接通';
      timerEl.hidden = false;
      t0 = Number(rec.connAt) > 0 ? Number(rec.connAt) : Date.now();
      /* 先画一格再挂钟：挂钟第一拍在 500ms 后，不先画这一下，刷新回来会
         先亮一朵「0:00」再跳回真实时长（计时看着像从头开始）。 */
      paintTime(XZ.durText((Date.now() - t0) / 1000));
      tick = setInterval(function () {
        paintTime(XZ.durText((Date.now() - t0) / 1000));
      }, 500);
      armTimeSync();   /* 接回那一通同样要照顾「挂后台回来」这一支 */
      watchStart();   /* 接回那一通的消息/表情看门狗照跑（语音档不掷表情，见 exprRoll） */
      if (!c.noAutoHangup) {
        var spanR = between(c.callMinLen, c.callMaxLen) * 60000;
        var leftR = Math.max(15000, spanR - Math.max(0, Date.now() - t0));
        autoT = setTimeout(function () { hangup('auto'); }, leftR);
      }
      liveStart();   /* 心跳接着走：刚接回来又想刷新一次也接得上 */
      /* 最后一步收成浮标小卡：页面直接落聊天页，不再全屏弹通话页。
         传 true＝视频档也走浮标（不占聊天页上半屏）；计时/账/心跳都已挂好，
         收起只藏界面不动它们。restoreLive 由 minimize 设好，点小卡即可展开。 */
      minimize(true);
    } else if (incoming) {
      /* 来电响铃：后台那档等 3 分钟（言字卡 CALL_BG_HOLD_MS 同口径——
         看不见的来电不秒收，回前台按正常响铃重起算）；翻面只重挂钟。 */
      function armIncoming() {
        var hidden = document.hidden;
        clearTimeout(ringT);
        ringT = setTimeout(incomingMiss, hidden ? 3 * 60 * 1000 : between(c.incomingRingMin, c.incomingRingMax) * 1000);
        if (hidden && XZ.notify && XZ.notify.bg) {
          XZ.notify.bg({ title: name + (video ? ' 邀请你视频通话' : ' 来电了'), body: '点按回到序字卡' });
        }
      }
      visFn = function () { if (st === 'incoming') armIncoming(); };
      document.addEventListener('visibilitychange', visFn);
      armIncoming();
    } else {
      /* 主叫：响 settings.call 那一段秒数，掷一次结局（言字卡 _pickCallOutcome 口径） */
      var outcome = pickOutcome(c);
      ringT = setTimeout(function () {
        if (outcome === 'answer') { line(name + ' 接通了'); connected(); return; }
        resolveOutcome(outcome);
      }, between(c.ringMin, c.ringMax) * 1000);
    }
  }

  /* ---------- TA 来电（言字卡 maybeTriggerIncomingCall 同口径）----------
     30 秒一拍的心跳里调（app.js 已接）。排期在 data.callAt（XZ.callSchedule 写）；
     到点且没在通话中＝全屏来电；排期丢了／过了宽限＝重排不弹（冷启动不吓人）；
     正在通话＝这通占了线，把下一通往后排。总闸关着＝清钟不排。 */
  var CALL_GRACE_MS = 10 * 60 * 1000;
  XZ.callTick = function () {
    var d = XZ.data;
    /* 通话中只让路、**不清钟**：收口时 close() 会重排下一通；以前在这里清 callAt，
       正好撞上收口那 240ms 窗口就把刚排好的钟抹了（2026-11-21 量具 D1 偶发实抓）。 */
    if (sess || liveOv) return;
    /* 来电落在谁头上（言字卡 _incomingCid 同口径）：当前聊天那一位，
       不在通讯录就第一位；一位都没有＝不打。 */
    var cs = d.contacts || [];
    var tcid = XZ.contactId();
    if (!cs.some(function (x) { return x && x.id === tcid; })) tcid = (cs.length && cs[0]) ? cs[0].id : '';
    var c = XZ.callCfg(tcid || undefined);   /* 按人各一本：会不会打来、隔多久，由将打来的这位自己的账定 */
    if (!tcid || !c.incomingEnable) {
      if (d.callAt) { d.callAt = 0; try { XZ.save(); } catch (e) {} }
      return;
    }
    var nextAt = Number(d.callAt) || 0;
    if (!nextAt || Date.now() - nextAt > CALL_GRACE_MS) { XZ.callSchedule(tcid); return; }
    if (Date.now() < nextAt) return;
    /* 夜间免打扰（2026-11-20，言字卡「不会主动打来」同口径）：夜里到点的这通让过去，
       重排下一次——早上不补打；你自己拨的不归它管。 */
    if (XZ.nightOn && XZ.nightOn()) { XZ.callSchedule(tcid); return; }
    d.callAt = 0;
    try { XZ.save(); } catch (e) {}
    triggerIncoming(tcid);
  };

  function triggerIncoming(tcid) {
    if (sess || liveOv) { XZ.callSchedule(tcid); return; }
    var cs = XZ.data.contacts || [];
    var cid = tcid || XZ.contactId();
    var ok = cs.some(function (x) { return x && x.id === cid; });
    if (!ok) cid = (cs.length && cs[0]) ? cs[0].id : '';
    if (!cid) return;
    var c = XZ.callCfg(cid);
    var video = false;   /* 视频通话退场：来电一律语音（incomingVideoProb 留档不用） */
    openSession({ cid: cid, video: video, incoming: true });
  }

  /* ---------- 刷新不断话（2026-11-21，言字卡 #2262 callRestoreOrSettle 同口径）----------
     载入后第一件事（app.js boot 调）：能接回就接回——sessionStorage 活标记找到账、
     人还在、接通过（connAt 在）、设置没关、最后一枚心跳之后没超过 30 分钟、
     本该自动挂断的那档还没过＝接回这一通（计时从原那一刻接着走、不重念问候），
     **但收在浮标小卡里、页面直接落聊天页**（2026-11-21 用户口径：刷新不该全屏弹通话页）；
     接不回的一律当场收口：接通过的记 drop（时长按最后一枚心跳补，core.js callSettleAll），
     没接通的来电记 miss、主叫记 cancel；孤儿标记一并扫掉。返回 true＝接回来了。 */
  function callLiveMark() {
    try {
      var o = JSON.parse(sessionStorage.getItem('xuzika-call-live') || 'null');
      return (o && typeof o === 'object' && o.id != null) ? o : null;
    } catch (e) { return null; }
  }
  function callLiveWipe() {
    try { sessionStorage.removeItem('xuzika-call-live'); } catch (e) {}
    try { localStorage.removeItem('xuzika-call-live-seen'); } catch (e) {}
  }
  XZ.callResumeAttach = function (rec) {
    if (sess || liveOv || !rec) return false;
    openSession({ cid: rec.cid, video: rec.mode === 'video', incoming: !!rec.incoming, resume: rec });
    return true;
  };
  XZ.callRestoreOrSettle = function () {
    if (sess) return false;   /* 已经有通话在身上（正常不会发生：boot 只跑一趟） */
    var live = callLiveMark();
    var keep = null;
    if (live && XZ.callCfg().resumeOnReload !== false) {   /* 这枚开关只认全局那本 */
      var recs = XZ.data.calls || [];
      for (var i = 0; i < recs.length; i++) {
        var r = recs[i];
        if (!r || String(r.id) !== String(live.id) || r.outcome) continue;
        var who = (XZ.data.contacts || []).some(function (x) { return x && x.id === r.cid; });
        if (!who || !(Number(r.connAt) > 0)) break;   /* 人没了／压根没接通＝按收口走 */
        var at = Math.max(XZ.callLiveSeenAt(r.id) || 0, Number(live.at) || 0, Number(r.connAt) || 0);
        var cs = XZ.callCfg(r.cid);
        var capMs = cs.noAutoHangup ? 0 : Math.max(0.05, cs.callMaxLen) * 60000;
        if (Date.now() - at <= XZ.CALL_RESUME_MAX_MS && !(capMs > 0 && Date.now() - Number(r.connAt) > capMs)) keep = r;
        break;
      }
    }
    var changed = XZ.callSettleAll(keep ? keep.id : null);
    if (keep) { XZ.callResumeAttach(keep); changed = true; }
    else callLiveWipe();
    return !!keep;
  };

  /* 联系人的改名 / 换头像 / 增删都在 app.js 的 XZ.openContactEditor 里：
     聊天页的头像、抽屉里的联系人列表共用同一副面板，别各画一套。 */
})();
