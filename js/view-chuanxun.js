/* 传讯 · 聊天页（也是主页）
   ------------------------------------------------------------
   照参考图那一套重排：
     ① 顶端是「头像压头图」的头部：大圆头像 + 名字气泡，
        用户自己上传的图当模糊底（没上传就用柔色渐变）。
     ② 顶栏两枚浮钮：左＝切功能页（抽屉），右＝通话。
     ③ 气泡两色：TA 白、我淡蓝；时间戳居中一行。
     ④ 底栏两行（照 2026-11-18 参考图）：
        第一行「+ · 写一句 · 表情包 · 语音」——左端 + 打开手机相册发图，
        右端语音，输入有字时语音当场换成发送；
        第二行五枚功能钮（抽字卡 / 商场 / 外卖 / 发红包 / 问答）。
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
    rp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.6" y="3.6" width="16.8" height="16.8" rx="2"/><path d="M3.6 9.6c2.8 1.8 5.6 2.7 8.4 2.7s5.6-.9 8.4-2.7"/><circle cx="12" cy="9.6" r="1.4"/></svg>',
    /* 礼物屋（2026-11-18 照 mochi 的心意集市）：一只礼盒——盖、盒身、竖缎带，
       盖上两个半结。1.5 细线，跟底栏这一排同一个分量。
       ⚠ 2026-11-24 起界面叫「商场」（2026-11-22 曾叫「礼物」，更早叫「礼物屋」）；
       底栏这排只有图标与提示语，改名只动 data-tip/aria/title，图标留着这枚礼盒。 */
    gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5.6 11.4v7.4a1.6 1.6 0 0 0 1.6 1.6h9.6a1.6 1.6 0 0 0 1.6-1.6v-7.4"/><rect x="3.6" y="7.2" width="16.8" height="4.2" rx="1.2"/><path d="M12 20.4V7.2"/><path d="M12 7.2H8.9a1.8 1.8 0 1 1 0-3.6C11.1 3.6 12 7.2 12 7.2Z"/><path d="M12 7.2h3.1a1.8 1.8 0 1 0 0-3.6C12.9 3.6 12 7.2 12 7.2Z"/></svg>',
    /* 外卖（2026-11-22 上线；2026-11-28 用户圈图重画这枚）：一只直身打包纸袋——
       方直袋身＋一道折口＋半圆提手。旧版是「上宽下窄的梯形盒＋小提手」，用户报不好看，
       六版 22px 实尺渲过（_scratch/wm_icon_v2.html → wm_icon_v2.png），用户亲选这一版。
       全站矢量口径不变：24 格、1.5 细线（底栏实尺 1.8）、圆头圆角、currentColor。
       ⚠ 同一枚常量也画外卖小票卡头（.wm-a-bag），换图标只改这一处。 */
    takeout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.6 8.4h16.8v10a2 2 0 0 1-2 2H5.6a2 2 0 0 1-2-2Z"/><path d="M8.4 8.4V7.2a3.6 3.6 0 0 1 7.2 0v1.2"/><path d="M3.6 12.2h16.8"/></svg>',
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
    card: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="8.6" y="3.6" width="11.8" height="14.4" rx="2.2"/><path d="M16.4 20.4H6.2A2.6 2.6 0 0 1 3.6 17.8V9.2"/><path d="M11.8 8.8h5.2M11.8 12.2h3.4"/></svg>',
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
    hang: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 9.1c-1.7 0-3.3.3-4.8.8v2.3c0 .4-.2.8-.6 1-.8.4-1.6 1-2.3 1.7-.3.3-.8.3-1.1 0L1.2 12.9c-.3-.3-.3-.8 0-1.1C4.2 8.7 7.9 7.1 12 7.1s7.8 1.6 10.8 4.7c.3.3.3.8 0 1.1l-1.9 2c-.3.3-.8.3-1.1 0-.7-.7-1.5-1.3-2.4-1.7-.4-.2-.6-.6-.6-1v-2.3c-1.5-.5-3.1-.8-4.8-.8Z"/></svg>',
    /* 底栏长按菜单三枚（2026-11-28）：常驻/隐藏/面板高度。
       跟底栏同一副 24 格 1.5 细线、圆头圆角；眼睛用 16.8 外接框，跟功能钮同尺寸。 */
    navShow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.6 12c2.2-3.2 5.1-4.8 8.4-4.8s6.2 1.6 8.4 4.8c-2.2 3.2-5.1 4.8-8.4 4.8S5.8 15.2 3.6 12Z"/><circle cx="12" cy="12" r="2.2"/></svg>',
    navHide: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.6 12c2.2-3.2 5.1-4.8 8.4-4.8s6.2 1.6 8.4 4.8c-2.2 3.2-5.1 4.8-8.4 4.8S5.8 15.2 3.6 12Z"/><circle cx="12" cy="12" r="2.2"/><path d="m4.4 4.4 15.2 15.2"/></svg>',
    navSlider: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8.4h16M4 15.6h16"/><rect x="8.4" y="6.2" width="3.6" height="4.4" rx="1.2"/><rect x="12" y="13.4" width="3.6" height="4.4" rx="1.2"/></svg>',
    /* 调整按钮（2026-11-29）：两排小方＝两行图标。跟底栏同一副 24 格 1.5 细线。 */
    navOrder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.4" y="4.8" width="4.6" height="5.2" rx="1.3"/><rect x="9.7" y="4.8" width="4.6" height="5.2" rx="1.3"/><rect x="16" y="4.8" width="4.6" height="5.2" rx="1.3"/><rect x="3.4" y="13.4" width="4.6" height="5.2" rx="1.3"/><rect x="9.7" y="13.4" width="4.6" height="5.2" rx="1.3"/><rect x="16" y="13.4" width="4.6" height="5.2" rx="1.3"/></svg>',
    /* 长按菜单新增的两枚（2026-11-30）：多选＝一枚勾选框；从别处引用＝两节链条。
       跟菜单同族 24 格 1.5 细线，圆头圆角。 */
    sel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.6" y="3.6" width="16.8" height="16.8" rx="4"/><path d="m7.4 12.2 3.1 3.1 6.2-6.6"/></svg>',
    where: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14l4-4"/><path d="M8.4 15.6 6.9 17.1a3.5 3.5 0 0 1-5-5l1.5-1.5"/><path d="M15.6 8.4l1.5-1.5a3.5 3.5 0 0 1 5 5l-1.5 1.5"/></svg>',
    /* 被监视状态标上那枚很小的眼睛（跟底栏 navShow 同族，框更小） */
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2.8 12c2.4-3.6 5.5-5.4 9.2-5.4s6.8 1.8 9.2 5.4c-2.4 3.6-5.5 5.4-9.2 5.4S5.2 15.6 2.8 12Z"/><circle cx="12" cy="12" r="2.4"/></svg>'
  };

  /* 「对方正在输入」这枚点：typingSet 写、XZ.cxTyping 与列表重画读。
     ⚠ 声明必须留在这一层（2026-11-30：改写聊天页时把这行 var 弄丢了，
     严格模式下第一次读就 ReferenceError，整页 mount 直接失败）。 */
  var typing = false;
  function typingSet(on, cid) {
    typing = !!on;
    if (document.hidden && XZ.apkFloatSync) {
      try { XZ.apkFloatSync({ cid: cid || XZ.contactId(), body: '' }); } catch (e) {}
    }
  }
  XZ.cxTyping = function (cid) {
    return !!(typing && activeReply && (!cid || activeReply.cid === cid));
  };
  var pending = false;
  /* 当前在途的一轮聊天回复。问答卡作答也是一次真实答复：它到点时必须
     把这轮等待结清，不能先显示答案、几秒后再补一条「对方已读不回」。 */
  var activeReply = null;
  /* 「继续说」在途记一笔的闸 + 触屏防重入（言字卡 #152 同款 1.2s） */
  var nudgeQueuedCid = '';
  /* 上一轮多气泡还没收尾时，用户又发了一句：不能撞 pending 后直接丢。
     普通发送按发送时的联系人排队；快速「继续说」按来源联系人单独合并。 */
  var queuedNormalReplies = [];
  var _csFiredAt = 0;

  /* ---------- 多选转发（2026-11-30） ----------
     勾选**跨会话累积**，并且跨页面/刷新保活：切联系人时聊天页不重挂，
     离开聊天页或整页刷新时把账写进 sessionStorage（只活这个标签页）。
     离开聊天页 **不清**——用户可能去信箱/设置看一眼再回来接着勾；
     只有「取消 / 转发完成」才清。items 保序，map 只做 O(1) 判重。 */
  var fwdSel = { on: false, items: [], map: Object.create(null) };
  var FWD_SEL_MAX = 30;
  var FWD_SEL_KEY = 'xuzika-fwdsel';
  function fwdSelKey(cid, mid) { return cid + '|' + mid; }
  function fwdSelHas(cid, mid) { return !!fwdSel.map[fwdSelKey(cid, mid)]; }
  function fwdSelCount() { return fwdSel.items.length; }
  function fwdSelSrcCount() {
    var seen = Object.create(null), n = 0;
    fwdSel.items.forEach(function (it) {
      if (!seen[it.cid]) { seen[it.cid] = 1; n++; }
    });
    return n;
  }
  function fwdSelSave() {
    try {
      if (fwdSel.on && fwdSel.items.length) {
        sessionStorage.setItem(FWD_SEL_KEY, JSON.stringify({ on: true, items: fwdSel.items }));
      } else {
        sessionStorage.removeItem(FWD_SEL_KEY);
      }
    } catch (e) {}
  }
  function fwdSelRebuild() {
    fwdSel.map = Object.create(null);
    fwdSel.items.forEach(function (it) {
      if (it && it.cid && it.mid) fwdSel.map[fwdSelKey(it.cid, it.mid)] = 1;
    });
  }
  function fwdSelCidAlive(cid) {
    var l = XZ.contacts();
    for (var i = 0; i < l.length; i++) if (l[i] && l[i].id === cid) return true;
    return false;
  }
  /* 删过联系人、清过聊天、消息被撤回成不可转的：恢复时一并摘掉 */
  function fwdSelPrune() {
    var keep = [];
    fwdSel.items.forEach(function (it) {
      if (!it || !it.cid || !it.mid || !fwdSelCidAlive(it.cid)) return;
      var ms = XZ.chat(it.cid).msgs || [];
      for (var i = ms.length - 1; i >= 0; i--) {
        if (ms[i] && ms[i].id === it.mid) {
          if (fwdEligible(ms[i])) keep.push({ cid: it.cid, mid: it.mid });
          return;
        }
      }
    });
    fwdSel.items = keep;
    fwdSelRebuild();
    return keep.length;
  }
  function fwdSelLoad() {
    try {
      var raw = sessionStorage.getItem(FWD_SEL_KEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (!o || !o.on || !Array.isArray(o.items)) return;
      fwdSel.on = true;
      fwdSel.items = o.items.filter(function (it) {
        return it && typeof it.cid === 'string' && typeof it.mid === 'string';
      }).slice(0, FWD_SEL_MAX);
      fwdSelRebuild();
      fwdSelPrune();
      if (!fwdSel.items.length) fwdSel.on = false;
    } catch (e) {
      fwdSel.on = false;
      fwdSel.items = [];
      fwdSelRebuild();
    }
  }
  fwdSelLoad();

  /* ---------- 回不回的连击账（2026-11-19，言字卡 _rnStreak 同口径） ----------
     「已读不回」命中一轮记一笔（2026-11-28 前还包括「话没说出口」，那个形态已删）；
     30 分钟窗口内连击，窗口外重新数。只存内存不进存档（言字卡同口径）：刷新归零不算丢账。 */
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

  /* 连续发送时，命中「已读不回」的消息不能排在普通回复链后面等，
     否则上一轮等 40 秒，后一条的 5 秒上限就形同虚设。这里把沉默结果挂在
     原消息上，按它自己的发送时间独立计时；消息自带字段，刷新也能扫回来。 */
  var silenceTimers = {};
  function silenceKey(cid, mid) { return cid + ':' + mid; }
  function rnLineOf(cid, s) {
    streakHit(cid);
    var line = '对方已读不回';
    if (streakN(cid) >= 2 && s.rnTipOn !== false) {
      var tp = s.rnTipProb == null ? 35 : s.rnTipProb;
      if (tp > 0 && Math.random() * 100 < tp) line = RN_TIPS[Math.floor(Math.random() * RN_TIPS.length)];
    }
    return line;
  }
  function fireSilence(cid, mid, at) {
    var msgs = XZ.chat(cid).msgs || [];
    var m = msgs.find(function (x) { return x && x.id === mid; });
    if (!m || m.noReplyDone || !m.noReplyAt || Date.now() < at) return false;
    delete silenceTimers[silenceKey(cid, mid)];
    m.noReplyDone = true;
    delete m.noReplyAt;
    /* 这期间联系人已经用普通消息答复过，就不再落「已读不回」。 */
    var answered = msgs.some(function (x) { return x && x.from === 'ta' && x.t >= m.t; });
    if (!answered) XZ.push('system', rnLineOf(cid, XZ.settingsOf(cid)), null, cid);
    XZ.touch();
    return true;
  }
  function armSilence(cid, m) {
    if (!m || !m.noReplyAt || m.noReplyDone) return;
    var key = silenceKey(cid, m.id);
    if (silenceTimers[key]) clearTimeout(silenceTimers[key]);
    silenceTimers[key] = setTimeout(function () {
      delete silenceTimers[key];
      fireSilence(cid, m.id, m.noReplyAt || 0);
    }, Math.max(0, m.noReplyAt - Date.now()));
  }
  function scheduleSilence(cid, m, at) {
    if (!m) return false;
    m.noReplyAt = at;
    m.noReplyDone = false;
    armSilence(cid, m);
    XZ.touch();
    return true;
  }
  function cancelSilenceBefore(cid, at) {
    var changed = false;
    (XZ.chat(cid).msgs || []).forEach(function (m) {
      if (!m || m.from !== 'me' || !m.noReplyAt || m.noReplyDone || m.t > at) return;
      m.noReplyDone = true;
      delete m.noReplyAt;
      var key = silenceKey(cid, m.id);
      if (silenceTimers[key]) { clearTimeout(silenceTimers[key]); delete silenceTimers[key]; }
      changed = true;
    });
    if (changed) XZ.touch();
    return changed;
  }
  XZ.cxFlushSilence = function () {
    var chats = (XZ.data && XZ.data.chats) || {};
    Object.keys(chats).forEach(function (cid) {
      ((chats[cid] && chats[cid].msgs) || []).forEach(function (m) {
        if (!m || m.from !== 'me' || !m.noReplyAt || m.noReplyDone) return;
        if (Date.now() >= m.noReplyAt) fireSilence(cid, m.id, m.noReplyAt);
        else armSilence(cid, m);
      });
    });
  };

  /* 群聊补句的概率（2026-11-21）：主答说完后，另抽一位成员补一句的机会（%）。
     0＝永远只有主答一个人说。要调群的热闹程度就改这一格——别处不掷第二枚。 */
  var GROUP_EXTRA_PCT = 25;

  /* 一条可引消息的「载荷」：文字给原文，图给占位文＋图片钥匙（图能画出缩略图），
     语音/红包/礼物/占卜/一起听（老消息兼容）只给占位；撤回/其他卡由调用方跳过。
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
    /* 一起听 2026-11-26 退场：老档里残留的邀请消息仍给占位，别让引用块空白。 */
    else if (k === 'plinv') t = '[一起听] ' + ((m.plinv && m.plinv.name) || '');
    /* 转发/转来（2026-11-30）：引用只给一句提要，逐条正文在卡片里。 */
    else if (k === 'fwd') t = (m.fwd && m.fwd.leak ? '[转来] ' : '[转发] ') +
      (((m.fwd && Array.isArray(m.fwd.items)) ? m.fwd.items.length : 0) || 0) + ' 条消息';
    else t = m.text || '';
    return { text: t };
  }

  /* TA 自动引用认的 kind（旧口径白名单）：文字/日常/图/语音/拍一拍/红包/礼物/占卜。
      题卡、字符、表情包等卡类不进「最近一条可引的话」——它们不是一句话。
     （长按菜单引用是用户主动，口径不同：所有消息都能引，见 setQuote。） */
  var TA_QUOTABLE = { '': 1, daily: 1, image: 1, voice: 1, poke: 1, rp: 1, gift: 1, divine: 1 };

  /* 我最近一条可引的话（TA 引用你时取载荷用；与长按菜单 quoteTextOf 同一口径）：
     文字给原文，图/语音/红包/礼物/占卜给占位（图另带钥匙）；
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

  /* ---------- 跨会话的引用与转发（2026-11-30，被监视状态） ----------
     监视期里，TA 能看到「别处」：回话可以引用你另一段对话里的话，
     也可以把别处的一段原样转来。用户那一侧是常驻能力（多选/转发），
     跨会话引用只在监视期开（那是「被看见」的一部分）。
     取词与落卡都在这里，core 只管监视期本身。 */
  /* 能跨会话引用的 kind：一句话或一段可读的话。
     拍一拍/题卡/表情包/周边这些卡不算话；系统行、撤回不进；
     转发卡也不进（它只有一句提要，引用它没有意义）。 */
  var CROSS_KINDS = { '': 1, daily: 1, image: 1, voice: 1, rp: 1, gift: 1, divine: 1, takeout: 1 };
  function crossPayloadOf(m) {
    if (!m || m.from === 'system' || m.kind === 'revoke') return null;
    if (!CROSS_KINDS[m.kind || '']) return null;
    var p = quotePayloadOf(m);
    if (!p || !(p.text || p.img || p.inline)) return null;
    return p;
  }
  /* 能原样转发的：有可读正文/图的普通消息（系统行、撤回、拍一拍跳过；
     转发本身可以再转一次，但只留一句提要——别把嵌套正文越滚越大） */
  function fwdEligible(m) {
    if (!m || m.from === 'system' || m.kind === 'revoke' || m.kind === 'poke') return false;
    var p = quotePayloadOf(m);
    return !!(p && (p.text || p.img || p.inline));
  }
  function quoteWhoOf(cid, m) {
    if (!m) return '';
    if (m.from === 'me') return XZ.meName(cid) || '我';
    if (m.sender && XZ.isGroup(cid)) return XZ.memberName(cid, m.sender) || XZ.contactName(cid);
    return XZ.contactName(cid);
  }
  /* 转发要「原生的」：不能只搬一句文字占位，得把原消息的可画载荷整个快照下来。
     按白名单深拷（不 copy id/t/recall 这些无关字段），inline 太大时丢掉——
     有 media 钥匙就从本机取字节，没钥匙才用 inline。 */
  var FWD_MSG_KEYS = ['kind', 'text', 'media', 'inline', 'imgs', 'imgKind', 'dur',
    'ask', 'divine', 'rp', 'gift', 'giftbox', 'takeout', 'box', 'shop', 'junk',
    'glyph', 'plinv', 'mentions', 'sender', 'pokeWho', 'q', 'cardRetracted',
    'letter', 'quote', 'sticker', 'fwdFrom'];
  function fwdNativeOf(cid, m) {
    var o = { id: m.id, from: m.from, t: m.t, text: m.text || '', kind: m.kind || '', __srcCid: cid || '' };
    FWD_MSG_KEYS.forEach(function (k) {
      var v = m[k];
      if (v == null) return;
      if (k === 'inline' && typeof v === 'string' && v.length > 200000) return;
      try { o[k] = (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v; } catch (e) {}
    });
    /* 再转一次转发卡时别无限套娃：只留一句提要，让普通气泡画它 */
    if (o.kind === 'fwd') { delete o.fwd; o.text = '[转发] ' + (((m.fwd && m.fwd.items) || []).length || 0) + ' 条消息'; }
    return o;
  }
  /* 转发卡里的一行快照：名字此刻取（转出去以后源会话删了也读得懂），
     原消息载荷留在 it.m，画图/卡片时交给原生渲染器。 */
  function fwdSnapshotOf(cid, m) {
    var p = quotePayloadOf(m) || { text: '' };
    var it = {
      who: quoteWhoOf(cid, m),
      text: p.text || '',
      kind: m.kind || '',
      t: m.t || Date.now(),
      m: fwdNativeOf(cid, m)
    };
    if (p.img) it.img = p.img;
    /* inline 只在没有钥匙时留，且别把几百 KB 的 dataURL 复制进另一条消息 */
    if (!p.img && p.inline && p.inline.length <= 200000) it.inline = p.inline;
    return it;
  }
  /* 单联系人（或别的会话都没料）时，偷看对象换成**这一本自己的时间纵深**——
     半小时前／几天前说过的话、以及你撤回的那句。原理：「被看见」不靠还有别的人，
     靠你在这台设备上留下的东西；一个联系人也有过去。
     返回与跨会话引用同形状的载荷（多 tago＝多久以前，recall＝撤回的那句）。 */
  function peekOwnChat(cid) {
    var msgs = XZ.chat(cid).msgs || [];
    var now = Date.now();
    var olds = [], recalls = [];
    for (var i = msgs.length - 1, back = 0; i >= 0 && back < 90; i--, back++) {
      var m = msgs[i];
      if (!m || m.from === 'system') continue;
      if (m.kind === 'revoke') {
        var r = m.recall || null;
        if (r && (r.text || r.inline)) recalls.push({ m: m, text: r.text || '', inline: r.inline || '' });
        continue;
      }
      /* 只翻「过去」：半小时以前才算——十来条以外的「刚才那句」不算偷看
         （对话一密就会把几分钟前的话挤到很靠前，光按条数会翻错）。 */
      if (now - (m.t || 0) < 30 * 60000) continue;
      var p = crossPayloadOf(m);
      if (p) olds.push({ m: m, p: p });
    }
    var useR = recalls.length && (!olds.length || Math.random() < 0.55);
    var pick;
    if (useR) {
      pick = recalls[Math.floor(Math.random() * recalls.length)];
      return {
        from: pick.m.from || 'me', sender: pick.m.sender || '',
        text: pick.text || '[图片]', img: '', inline: pick.inline || '',
        recall: true, tago: Math.max(0, now - (pick.m.t || 0))
      };
    }
    if (!olds.length) return null;
    pick = olds[Math.floor(Math.random() * olds.length)];
    return {
      from: pick.m.from || 'me', sender: pick.m.sender || '',
      text: pick.p.text || '', img: pick.p.img || '', inline: pick.p.inline || '',
      tago: Math.max(0, now - (pick.m.t || 0))
    };
  }
  /* 监视期里，TA 的自动引用改成「从别处抽一句」，我说过的和对方说过的都算——
     微信转发聊天记录不挑说话人，这里也一样。只从别的**单聊**取（群成员署名会串味）。
     第二参 forceCid 给量具钉来源，正常路径不传。 */
  function watchLeakQuote(cid, forceCid) {
    if (!XZ.watchOn || !XZ.watchOn()) return null;
    if (!cid || XZ.isGroup(cid)) return null;
    if (!XZ.permOn('quote', cid)) return null;
    var c = XZ.watchCfg();
    if (!(c.quotePct > 0) || Math.random() * 100 >= c.quotePct) return null;
    var picks = [];
    var list = forceCid ? [XZ.contact(forceCid)].filter(Boolean) : XZ.contacts();
    list.forEach(function (o) {
      if (!o || !o.id || (!forceCid && (o.id === cid || o.kind === 'group'))) return;
      var ms = XZ.chat(o.id).msgs || [];
      for (var i = ms.length - 1, n = 0; i >= 0 && n < 3; i--) {
        var m = ms[i];
        var p = crossPayloadOf(m);
        if (!p) continue;
        picks.push({ p: p, cid: o.id, name: o.name || '', from: m.from, sender: m.sender || '' });
        n++;
      }
    });
    if (!picks.length) {
      /* 别处都没料（单联系人最常见）：回落到这一本的时间纵深，别让监视期空转。
         forceCid 是量具钉来源用的，那种调用不该偷偷换池子。 */
      if (forceCid) return null;
      var own = peekOwnChat(cid);
      if (!own) return null;
      if (XZ.watchMarkSeen) XZ.watchMarkSeen({ kind: own.recall ? 'recall' : 'old', cid: cid, text: own.text || '' });
      return own;
    }
    var hit = picks[Math.floor(Math.random() * picks.length)];
    if (XZ.watchMarkSeen) XZ.watchMarkSeen({ kind: 'xchat', cid: hit.cid, name: hit.name });
    return {
      from: hit.from, sender: hit.sender,
      text: hit.p.text, img: hit.p.img || '', inline: hit.p.inline || '',
      xcid: hit.cid, xname: hit.name
    };
  }
  /* 监视期里，TA 把别处的一段转来当前会话（一张「转来」卡）。
     force 给量具/调试直调；正常路径自己掷 leakPct 并守 3 分钟冷却。 */
  function watchLeakForward(cid, force, forceSrc) {
    if (!XZ.watchOn || !XZ.watchOn()) return null;
    if (!cid || XZ.isGroup(cid)) return null;
    var c = XZ.watchCfg();
    if (!force) {
      if (!(c.leakPct > 0) || Math.random() * 100 >= c.leakPct) return null;
      if (!XZ.watchLeakReady || !XZ.watchLeakReady()) return null;
    }
    var srcs = [];
    if (forceSrc) {
      var one = XZ.contact(forceSrc);
      if (one) srcs.push(one);
    } else {
      XZ.contacts().forEach(function (o) {
        if (!o || !o.id || o.id === cid || o.kind === 'group') return;
        var ms = XZ.chat(o.id).msgs || [];
        for (var i = ms.length - 1; i >= 0; i--) {
          if (fwdEligible(ms[i])) { srcs.push(o); break; }
        }
      });
    }
    if (!srcs.length) return null;
    var o = srcs[Math.floor(Math.random() * srcs.length)];
    var ms = XZ.chat(o.id).msgs || [];
    var mine = [], theirs = [];
    for (var i = ms.length - 1; i >= 0 && mine.length + theirs.length < 8; i--) {
      if (!fwdEligible(ms[i])) continue;
      (ms[i].from === 'me' ? mine : theirs).push(i);
    }
    if (!mine.length && !theirs.length) return null;
    var n = 1 + Math.floor(Math.random() * 2);
    /* 两边都有话时至少一边一句——「我和联系人说的话都能转」不是碰运气 */
    if (mine.length && theirs.length) n = Math.max(n, 2);
    var items = [];
    function take(pool) {
      var k = Math.floor(Math.random() * pool.length);
      var at = pool.splice(k, 1)[0];
      items.push(fwdSnapshotOf(o.id, ms[at]));
    }
    /* 两条时优先一边一句（微信转发聊天记录不挑说话人）；只有一边有话就照有的一边给 */
    if (n > 1 && mine.length && theirs.length) { take(mine); take(theirs); }
    var pool = mine.concat(theirs);
    while (items.length < n && pool.length) take(pool);
    items.sort(function (a, b) { return (a.t || 0) - (b.t || 0); });
    var f = { items: items, fcid: o.id, fname: o.name || '', leak: true, at: Date.now() };
    var m = XZ.push('ta', '', { kind: 'fwd', fwd: f }, cid);
    if (XZ.watchMarkLeak) XZ.watchMarkLeak();
    return m;
  }
  XZ.watchLeakQuote = watchLeakQuote;
  XZ.watchMaybeLeak = watchLeakForward;
  /* 转发/转来卡片（bodyOf 里的 kind:'fwd'）。
     真正画法装在聊天页闭包里——它要借用 bodyOf/listItems 这些**原生渲染器**，
     才能把图片、语音、红包/礼物/外卖/周边等互动卡按原样画出来，而不是文字占位。 */
  var fwdRenderHook = null;
  function fwdHTML(f) { return fwdRenderHook ? fwdRenderHook(f) : ''; }
  /* 多选勾中的条目 → 一张转发卡寄到 target。返回是否落账。 */
  /* 快照里只有 inline、没有 media 钥匙的大图：转发前先转存 IndexedDB 换钥匙，
     别把同一张图的 base64 复制进每一条转发卡（主档会越用越大）。
     转存失败就保留 inline 兜底，图不能丢。 */
  function fwdUpgradeInline(items) {
    if (!XZ.media || !XZ.media.putData) return Promise.resolve();
    var jobs = [];
    items.forEach(function (it) {
      var m = it && it.m;
      if (!m || m.media || !m.inline || typeof m.inline !== 'string') return;
      jobs.push(XZ.media.putData(m.inline).then(function (r) {
        if (!r || !r.key || r.inline) return;   /* 写不进去：保留 inline */
        m.media = r.key;
        delete m.inline;
        it.img = r.key;
        it.inline = '';
      }, function () {}));
    });
    return Promise.all(jobs);
  }
  function forwardSelectionTo(target) {
    if (!target || !fwdSel.items.length) return Promise.resolve(false);
    var items = [], srcs = [], cids = [], seenSrc = Object.create(null);
    fwdSel.items.forEach(function (it) {
      if (!it || !it.cid || !XZ.contact(it.cid)) return;
      var ms = XZ.chat(it.cid).msgs || [], m = null;
      for (var i = ms.length - 1; i >= 0; i--) {
        if (ms[i] && ms[i].id === it.mid) { m = ms[i]; break; }
      }
      if (!m || !fwdEligible(m)) return;
      var snap = fwdSnapshotOf(it.cid, m);
      var src = XZ.contactName(it.cid);
      snap.src = src;
      if (!seenSrc[src]) { seenSrc[src] = 1; srcs.push(src); }
      if (cids.indexOf(it.cid) < 0) cids.push(it.cid);
      items.push(snap);
    });
    if (!items.length) { XZ.toast('这几条已经找不到了。'); return Promise.resolve(false); }
    if (items.length > FWD_SEL_MAX) items = items.slice(0, FWD_SEL_MAX);
    var f = { items: items, srcs: srcs, at: Date.now() };
    if (cids.length === 1) { f.fcid = cids[0]; f.fname = srcs[0]; }
    return fwdUpgradeInline(items).then(function () {
      XZ.push('me', '', { kind: 'fwd', fwd: f }, target);
      XZ.touch();
      XZ.toast('已转发给「' + XZ.contactName(target) + '」');
      return true;
    });
  }
  XZ.forwardSelectionTo = forwardSelectionTo;
  /* 多选态的 DOM 出口由 mount 挂上来；转发完成后叫它收场（离开聊天页只摘出口、不清账）。 */
  var selExitFn = null;
  function fwdSelReset() {
    fwdSel.on = false;
    fwdSel.items = [];
    fwdSel.map = Object.create(null);
    fwdSelSave();
    if (selExitFn) { try { selExitFn(); } catch (e) {} }
  }
  XZ.fwdSelReset = fwdSelReset;
  XZ.fwdSelState = function () {
    return { on: fwdSel.on, n: fwdSel.items.length, srcs: fwdSelSrcCount(), items: fwdSel.items.slice() };
  };
  XZ.fwdSelOn = function () { return !!fwdSel.on; };
  XZ.fwdSelCountOf = function (cid) {
    var n = 0;
    fwdSel.items.forEach(function (it) { if (it && it.cid === cid) n++; });
    return n;
  };

  /* ---------- 被监视状态：说明层 + 两个选择器（2026-11-30） ---------- */
  XZ.openWatchInfo = function () {
    var state = XZ.watchStatusText();
    var grp = XZ.isGroup && XZ.isGroup();
    var nm = XZ.watchByName ? XZ.watchByName() : '';
    var who = nm ? '「' + nm + '」' : '有人';
    var seen = XZ.watchSeenText ? XZ.watchSeenText() : '';
    /* 单联系人时别再说「别处」（那会让人以为功能坏了）：被看见的是你自己的过去。 */
    var alone = (XZ.contacts ? XZ.contacts().filter(function (o) {
      return o && o.id && o.kind !== 'group';
    }).length : 0) <= 1;
    var body = '<div class="watch-info">' +
      (grp
        ? '<p>这段时间里，不同会话之间的话会串在一起。群聊里 TA 不会主动串话，但你可以从别处挑一句来引用，也可以多选转到别段对话。</p>'
        : (alone
          ? '<p>这段时间里，' + XZ.esc(who) + '在看你的这台设备：它会翻到你和它早前说过的话、你撤回的那句。只有一位联系人也不影响——被看见的是你自己的过去。</p>'
          : '<p>这段时间里，' + XZ.esc(who) + '在看你的这台设备：它会翻到你和它早前说过的话、你撤回的那句，也会把别段对话里的话串过来。</p>')) +
      (grp ? '' : '<p>你也可以从别处挑一句来引用。多选几条消息，可以一并转到另一段对话。</p>') +
      '<div class="watch-state"><span class="ws-k">现在</span><b>' + XZ.esc(state) + '</b></div>' +
      (seen ? '<div class="watch-state"><span class="ws-k">它刚看了</span><b>' + XZ.esc(seen) + '</b></div>' : '') +
      '<p class="watch-foot">在「回复设置 → 被监视状态」里可以调概率、隔多久、持续多久，或者关掉。</p>' +
      '</div>';
    XZ.sheet('被 监 视', body);
  };
  /* 从别处挑一句：一页抽屉，会话可展开；点一条就挂到输入栏的引用条上。 */
  XZ.openWatchQuotePicker = function () {
    var cur = XZ.contactId();
    var list = XZ.contacts().filter(function (c) { return c && c.id !== cur; });
    var any = false;
    var html = list.map(function (c) {
      var ms = XZ.chat(c.id).msgs || [];
      var rows = [];
      for (var i = ms.length - 1; i >= 0 && rows.length < 12; i--) {
        var m = ms[i];
        var p = crossPayloadOf(m);
        if (!p) continue;
        any = true;
        rows.push('<button type="button" class="wq-m" data-wcid="' + XZ.esc(c.id) + '" data-wmid="' + XZ.esc(m.id) + '">' +
          '<span class="wq-who">' + XZ.esc(quoteWhoOf(c.id, m)) + '</span>' +
          '<span class="wq-tx">' + XZ.esc(p.text || '[图片]') + '</span></button>');
      }
      return '<section class="wq-c" data-wcid="' + XZ.esc(c.id) + '">' +
        '<button type="button" class="wq-hd">' +
        '<span class="wq-ava">' + XZ.faceHTML(c.id) + '</span>' +
        '<span class="wq-nm">' + XZ.esc(c.name) + '</span>' +
        '<small>' + rows.length + ' 条可引</small></button>' +
        '<div class="wq-ms" hidden>' +
        (rows.length ? rows.join('') : '<p class="hint">这一段里没有能引的话。</p>') +
        '</div></section>';
    }).join('');
    if (!list.length || !any) {
      XZ.sheet('从 别 处 引 用',
        '<p class="hint">' + (list.length ? '别的会话里还没有能引的话。' : '还没有别的对话可以引。') + '</p>');
      return;
    }
    XZ.sheet('从 别 处 引 用',
      '<p class="hint">别处会话里你说过的和对方说过的都能挑，挂到输入栏一起发；发出去会标明来自哪一段对话。</p>' + html,
      function (bd) {
        bd.querySelectorAll('.wq-hd').forEach(function (b) {
          b.addEventListener('click', function () {
            var sec = b.closest('.wq-c');
            var ms = sec && sec.querySelector('.wq-ms');
            if (!ms) return;
            ms.hidden = !ms.hidden;
            b.classList.toggle('open', !ms.hidden);
          });
        });
        bd.querySelectorAll('.wq-m').forEach(function (b) {
          b.addEventListener('click', function () {
            var wcid = b.getAttribute('data-wcid') || '';
            var wmid = b.getAttribute('data-wmid') || '';
            var ms = XZ.chat(wcid).msgs || [], m = null;
            for (var i = 0; i < ms.length; i++) if (ms[i] && ms[i].id === wmid) { m = ms[i]; break; }
            var p = m && crossPayloadOf(m);
            if (!p) { XZ.toast('这句话找不到了。'); return; }
            var payload = {
              from: m.from, sender: m.sender || '', text: p.text,
              img: p.img || '', inline: p.inline || '',
              xcid: wcid, xname: XZ.contactName(wcid)
            };
            XZ.closeSheet();
            if (XZ.cxSetQuotePayload) XZ.cxSetQuotePayload(payload);
            else XZ.toast('聊天页还没准备好，稍后再点一次。');
          });
        });
      });
  };
  /* 转发到哪一段：一次选一个目标，勾选可以横跨好几段对话。 */
  XZ.openForwardPicker = function () {
    if (!fwdSel.on || !fwdSel.items.length) return;
    var cur = XZ.contactId();
    var n = fwdSel.items.length;
    var rows = XZ.contacts().map(function (c) {
      return '<button type="button" class="fwd-pick" data-fwd="' + XZ.esc(c.id) + '">' +
        '<span class="fp-ava">' + XZ.faceHTML(c.id) + '</span>' +
        '<span class="fp-txt"><b>' + XZ.esc(c.name) + '</b>' +
        '<small>' + (c.id === cur ? '当前这一段' : (c.kind === 'group' ? '群聊' : '单聊')) + '</small></span>' +
        (c.id === cur ? '<span class="fp-cur">当前</span>' : '') + '</button>';
    }).join('');
    XZ.sheet('转 发 到',
      '<p class="hint">选一段对话，把这 ' + n + ' 条并成一张转发卡寄过去。</p>' +
      '<div class="fwd-picks">' + rows + '</div>',
      function (bd) {
        bd.querySelectorAll('[data-fwd]').forEach(function (b) {
          b.addEventListener('click', function () {
            var target = b.getAttribute('data-fwd') || '';
            XZ.closeSheet();
            if (!target) return;
            forwardSelectionTo(target).then(function (ok) { if (ok) fwdSelReset(); });
          });
        });
      });
  };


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
    if (!XZ.permOn('recall', cid)) return;
    var rp = s.rcProb == null ? 25 : s.rcProb;
    if (!(rp > 0) || Math.random() * 100 >= rp) return;
    var msgs = XZ.chat(cid).msgs;
    var target = null;
    for (var k = msgs.length - 1; k >= 0; k--) {
      var m = msgs[k];
      if (m && m.from === 'me') break;
      /* 外卖到点回执（core 的 takeoutSettle 落的 m.takeoutSay）不是「说不出口的话」：
         撤了聊天里就空一行，通知却已经发出去了（2026-11-28 用户报「有通知、
         聊天里没有相关消息」）。见到它就当这批没有可撤的话，不再往前翻。 */
      if (m && m.takeoutSay) break;
      if (m && m.from === 'ta' && (!m.kind || m.kind === 'image' || m.kind === 'voice')) { target = m; break; }
    }
    if (!target) return;
    var refix = s.rcRefix == null ? 35 : s.rcRefix;
    var willResend = refix > 0 && Math.random() * 100 < refix;
    function resend() {
      setTimeout(function () {
        var plan = XZ.planReply(1, cid, cid);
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

  function replyPoolEmpty(cid) {
    if (!XZ.isGroup(cid)) return XZ.pool('main', cid, cid).length === 0;
    /* 第三参把语境钉在这一本群上（2026-11-28 绑群配套）：绑给这个群的专属也算数——
       只要有一路有货，就不该报「字卡库空着」。 */
    var members = XZ.liveMembers(cid);
    return !members.length || members.every(function (m) { return XZ.pool('main', m.id, cid).length === 0; });
  }

  /* 把正常回复的等待与「回不回」一次算清。排队中的消息也用发送这一刻的
     计划，不能等前一轮结束才重新掷签、重新计算 5 秒上限。 */
  function planNormal(cid, rearm, trigger) {
    var s = XZ.settingsOf(cid);
    var emptyText = replyPoolEmpty(cid);
    var delay;
    if (rearm) delay = Math.max(600, rearm.wait || 0);
    else {
      var lo = Math.max(1, Math.min(600, Number(s.replyMin) || 1));
      var hi = Math.max(lo, Math.min(600, Number(s.replyMax) || 40));
      delay = (lo + Math.random() * (hi - lo)) * 1000;
    }
    if (sess && sess.video && sess.st === 'connected') delay = Math.min(delay, 600 + Math.random() * 1400);
    if (emptyText) delay = Math.min(delay, 1200);
    var rnBase = s.rnOn !== false ? Math.max(0, Math.min(100, s.rnProb == null ? 20 : s.rnProb)) : 0;
    var forced = !rearm && streakN(cid) > 0 && !(rnBase >= 100);
    if (forced) delay = Math.min(delay, 45000);
    var dice = rearm ? rearm.dice === true : !forced;
    var silentKind = rearm && typeof rearm.silent === 'string' ? rearm.silent : null;
    if (dice && silentKind === null) silentKind = (rnBase > 0 && Math.random() * 100 < rnBase) ? 'rn' : '';
    if (silentKind === 'rn') delay = Math.min(delay, 5000);
    return {
      at: Date.now() + Math.max(600, delay), delay: delay, dice: dice, silentKind: silentKind,
      rnBase: rnBase, forced: forced, triggerAt: (trigger && trigger.t) || Date.now()
    };
  }

  /* ---------------- 回复链（离开这页也照样走） ---------------- */
  /* force：true＝快档（800~1800ms）；{ quick:true }＝「继续说」快速档（300~1000ms，
     条数封顶一条——言字卡 continueChat csNormal 关的同口径，2026-11-18）；
     false／不给＝按正常回复时间（replyMin~replyMax 等待、条数照 bubbles 掷）；
     { rearm:true, cid, wait, dice, silent }＝boot 补钟档（2026-11-19）：刷新/重开时在途
     那一轮的 setTimeout 已经死了，按存档里的 cxReplyAt 补掷——过点当场掷、
     没到点等差值；dice 带的是这一轮本来的骰子资格（保底轮补钟也不掷），
     silent 带发送时已经掷出的沉默结果（''＝会回，rn＝不会回）；
     老档没有 silent 字段时才在到点时补掷。 */
  function reply(force) {
    var obj = force && typeof force === 'object' ? force : null;
    var quick = !!(obj && obj.quick);
    var rearm = !!(obj && obj.rearm);
    var fast = !!(obj && obj.fast);
    /* 断点续发（2026-12-01）：这一批话说到一半被重载/进程被杀截断——
       存档里带着 plan（剩下几条）与 primary（群里的主答），回来接着说完。
       ⚠ 不能重新走一遍「回不回／拍一拍」的闸：骰子在第一笔落笔前就用掉了，
       再掷一次会变成「TA 说到一半又重新开始」（用户报的那一屏）。 */
    var resumePlan = (obj && obj.resume && Array.isArray(obj.plan))
      ? obj.plan.filter(function (x) { return typeof x === 'string' && x; }) : null;
    var resume = !!(resumePlan && resumePlan.length);
    var resumePrimary = (resume && typeof obj.primary === 'string') ? obj.primary : '';
    var normal = !force || rearm || !!(obj && !obj.quick && !obj.rearm && !fast);
    var cid = (obj && obj.cid) || XZ.contactId();
    var trigger = obj && obj.trigger;
    /* 正常档在发送这一刻就把结果与到点时刻算清；排队中的消息也沿用这份计划。 */
    var planned = normal ? (obj && obj.planned) : null;
    if (normal && !planned) planned = planNormal(cid, rearm ? obj : null, trigger);
    if (pending) {
      if (normal && !rearm) {
        /* 已读不回不占普通回复链：按这条消息自己的 5 秒钟独立落状态。 */
        if (planned.silentKind === 'rn' && trigger && scheduleSilence(cid, trigger, planned.at)) return false;
        queuedNormalReplies.push(Object.assign({}, obj || {}, { cid: cid, planned: planned, trigger: trigger }));
      } else if (!force || obj) {
        queuedNormalReplies.push(Object.assign({}, obj || {}, { cid: cid }));
      }
      return false;
    }
    pending = true;
    typingSet(true, cid);
    var round = {
      cid: cid, timer: null, cancel: null,
      triggerAt: planned ? planned.triggerAt : Date.now()
    };
    activeReply = round;
    var s = XZ.settingsOf(cid);
    var delay;
    if (rearm) delay = Math.max(600, obj.wait || 0);
    else if (normal) delay = Math.max(0, planned.at - Date.now());
    else if (quick) delay = 300 + Math.random() * 700;
    else delay = 800 + Math.random() * 1000;
    var dice = planned ? planned.dice === true : false;
    var silentKind = planned ? planned.silentKind : null;
    var rnBase = planned ? planned.rnBase : 0;
    /* 到点落盘：快速档不作这份盘；正常档连触发时间一起存，旧问答据此判断
       该不该结清这一轮。排队消息保留原 at，不重新起算。
       续发轮把「还没说的那几条」一起带上（plan）：这一轮再被截断，下次回来还是接着说完。 */
    if (normal) XZ.cxReplySet(cid, {
      at: planned.at, dice: dice, silent: silentKind || '', triggerAt: round.triggerAt,
      plan: resume ? resumePlan.slice() : [], primary: resume ? resumePrimary : ''
    });
    XZ.touch();

    /* 「继续说」撞上在途＝记一笔（言字卡 #532 同口径）：点了没反应是本仓零容忍的一族，
       等这一封落地后自动补一轮，别让人白点。
       ⚠ 一轮的闸要留到**最后一笔气泡落账**才放（2026-11-26 审计）：气泡链每笔隔
       300~650ms，原先钟一响就 pending=false，用户接着发一句就并行开第二轮，
       两轮气泡交错、cxReplyAt 还被后来那轮盖掉。所有出口（含各条早退）都走 settle，
       一次性标保证只收一次口。 */
    var settled = false, guardT = null;
    var settle = function () {
      if (settled) return;
      settled = true;
      /* 这一轮到此为止（说完了／被问答作答结清／兜底闸到点）：在途档里若还留着
         「剩下几条」的续发计划，一并摘掉，免得下次 boot 又把这一批补一遍。 */
      try { XZ.cxReplyDel(round.cid); } catch (e0) {}
      if (round.timer) { clearTimeout(round.timer); round.timer = null; }
      if (activeReply === round) activeReply = null;
      if (guardT) { clearTimeout(guardT); guardT = null; }
      pending = false;
      /* 「正在输入」那枚点要跟着这一轮收掉：最后一笔落账时 typing 还是 true，
         这条 touch 让 paintList 把它摘掉，别让点永远挂在屏上。 */
      if (typing) { typingSet(false, round.cid); XZ.touch(); }
      if (queuedNormalReplies.length) {
        var nextReply = queuedNormalReplies.shift();
        nudgeQueuedCid = '';
        setTimeout(function () { reply(nextReply); }, 250);
        return;
      }
      if (nudgeQueuedCid) {
        var nudgeCid = nudgeQueuedCid;
        nudgeQueuedCid = '';
        setTimeout(function () { reply({ quick: true, cid: nudgeCid }); }, 400 + Math.random() * 400);
      }
      if (XZ.cxReplay) setTimeout(function () { try { XZ.cxReplay(); } catch (e) {} }, 250);
    };
    /* 问答作答／其它明确答复调用：只结清同一联系人的当前轮，不动别的会话。
       钟与在途档一起摘掉，旧 setTimeout 之后即使侥幸醒来也会被 settled 挡住。 */
    round.cancel = function () {
      if (settled) return false;
      XZ.cxReplyDel(cid);
      streakClear(cid);
      settle();
      return true;
    };

    round.timer = setTimeout(function () {
      round.timer = null;
      /* 兜底闸：链上万一抛错断了，也别把 pending 永久卡住（最多 5 条 × 950ms，
         30 秒远长于正常一轮；到点还没收口就当成这一轮没了）。 */
      guardT = setTimeout(settle, 30000);
      /* 这一轮已开掷，落档的那只钟当场摘（下一轮排期时会再写） */
      XZ.cxReplyDel(cid);
      var isG = XZ.isGroup(cid);
      var primary = '';
      var plan = [];
      var pendQuote = null;
      if (resume) {
        /* 断点续发（2026-12-01）：这一批话说到一半被重载/进程被杀截断——
           闸（已读不回／拍一拍）在第一笔落笔前就掷过了，这里只把剩下的说完，
           不重掷、也不重新排期；群里的主答沿用存档那一位（别在中途换一张脸），
           人已经不在群里了就重抽。 */
        plan = resumePlan.slice();
        if (isG) {
          primary = (resumePrimary && XZ.liveMembers(cid).some(function (mm) { return mm.id === resumePrimary; }))
            ? resumePrimary : (XZ.pickSpeaker(cid) || '');
        }
      } else {
      /* ---- 回不回的闸（2026-11-19，言字卡 rn 同口径；2026-11-28 删「话没说出口」） ----
         结果已在发送时掷定并随钟落档；这里只按那个结果落行，不再重掷。
         保底轮 dice=false，必回。
         老档没有 silent 字段时，silentKind 仍是 null，沿用到点补掷。 */
      if (dice) {
        var silent = null;
        if (silentKind === null) {
          silentKind = (rnBase > 0 && Math.random() * 100 < rnBase) ? 'rn' : '';
        }
        if (silentKind === 'rn') silent = { text: '对方已读不回', rn: true };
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
          typingSet(false, cid);
          XZ.touch();
          if (XZ.rpAutoTry) XZ.rpAutoTry(cid);
          settle();
          return;
        }
      }
      streakClear(cid);
      /* 群聊这一轮（2026-11-21）：先定主答——整轮的气泡都署他、主字卡池按
         他那一本收窄（planReply/pick/pool 的 cid 链）。拍一拍那一路显式指定
         被拍的成员（obj.sender）；指定的那位若已不在群里，退回均匀抽。
         没掷出人（成员全被删了）就退化成无署名一轮，不拦回话。 */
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
      if (!isG && XZ.permOn('poke', cid) && pp > 0 && Math.random() * 100 < pp) {
        var act = XZ.pokePick ? XZ.pokePick() : '';
        XZ.push('ta', act, { kind: 'poke' }, cid);
        typingSet(false, cid);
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
        settle();
        return;
      }
      plan = XZ.planReply(quick ? 1 : 0, isG ? primary : undefined, cid);
      if (!plan.length) {
        /* 空字池的兜底（2026-11-20 出厂即空库配套）：正文没货不等于这一轮哑掉——
           表情包/图片/语音/emoji 有货就直接单发一张（XZ.mediaReply，不掷概率）；
           全空才落「字卡库空着」的系统行。落账/收纳/通知照单条气泡那套走。
           群里这一张也署主答（2026-11-21）。 */
        var medOnly = (XZ.mediaReply && XZ.mediaReply(cid, cid)) || null;
        if (medOnly) {
          XZ.push('ta', medOnly.text,
            Object.assign({}, medOnly.extra || null, (isG && primary) ? { sender: primary } : null), cid);
          if (XZ.stkFavCollect) XZ.stkFavCollect(cid, medOnly);
          typingSet(false, cid);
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
          taMaybeRecall(cid, s);
          settle();
          return;
        }
        XZ.push('system', '字卡库空着，点这里去添几句', { emptyCards: true }, cid);
        typingSet(false, cid);
        XZ.touch();
        settle();
        return;
      }
      /* 引用（2026-11-19，言字卡 doQuote 同口径，一轮一次）：中了把
         「你最近一条可引的话」作为引用块挂在这一批第一条上——.msg-quote
         渲染本就不分边，msgKey 已含 quote（红线 #10 同族）。
         被监视状态（2026-11-30）：监视期先试「从别处引一句我今过的话」，
         没中就照旧引当前这一段；两条路一轮只会中一条。 */
      if (XZ.watchOn && XZ.watchOn()) pendQuote = watchLeakQuote(cid);
      if (!pendQuote) {
        var qp = s.quoteProb == null ? 30 : s.quoteProb;
        if (XZ.permOn('quote', cid) && qp > 0 && Math.random() * 100 < qp) {
          var qt = taQuoteOf(cid);
          if (qt) pendQuote = { from: 'me', text: qt.text, img: qt.img || '', inline: qt.inline || '' };
        }
      }
      }
      /* 一轮收口的共同出口（群聊补句共用同一份，别把 rpAutoTry 那行抄两遍） */
      function roundDone() {
        /* 监视期：这一轮收口时再把别处的一段「转来」（3 分钟冷却，群不参与） */
        if (XZ.watchOn && XZ.watchOn()) watchLeakForward(cid);
        XZ.touch();
        if (XZ.rpAutoTry) XZ.rpAutoTry(cid);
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
              var t2 = XZ.planReply(1, other, cid)[0];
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
        /* 这一轮已经被结清（问答作答／兜底闸）：旧批不再接着往下说，
           免得和新一轮的气泡交错（屏幕上就是「说到一半又冒出三点」）。 */
        if (settled) return;
        if (i >= plan.length) { extraSpeaker(); return; }
        var text = plan[i++];
        var gap = 300 + Math.random() * 650;
        /* 一笔气泡自己的错不许把整批带走（2026-12-01）：以前链上任何一处抛错
           （通知、重画、收纳），这一批剩下的就静默丢光，半小时后才被兜底闸当成
           「这一轮没了」——用户看到的就是「TA 说到一半停住」。 */
        try {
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
          /* 三点只表示「等第一条回话」；第一条一落地就撤，不能跟整轮气泡链的 pending 绑在一起。 */
          typingSet(false, cid);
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
        } catch (e) {
          try { console.warn('[xz] 回话气泡落账出错', e); } catch (_) {}
        }
        /* 这一批还剩几条落进在途档（2026-12-01）：刷新/进程被杀回来接着说完。
           plan 为空＝这批已经说完，把钟摘掉，别让 boot 又补一轮。
           ⚠ 只给正常档作这份盘（快档/快速档两秒内落地，AGENTS §4 的老口径）；
           记账放在通知之后、下一拍之前：通知抛错也照样记上。 */
        if (normal) {
          try {
            var rest = plan.slice(i);
            if (rest.length) {
              XZ.cxReplySet(cid, {
                at: Date.now() + gap, dice: false, silent: '', triggerAt: round.triggerAt,
                plan: rest, primary: (isG && primary) ? primary : ''
              });
            } else {
              XZ.cxReplyDel(cid);
            }
          } catch (e2) {}
        }
        setTimeout(next, gap);
      })();
    }, Math.max(0, delay));
  }
  XZ.cxReply = reply;
  XZ.cxPending = function () { return pending; };
  /* 问答卡给出答案＝这一位已经答复。ask.js 传入题卡消息：只结清题卡之前
     还没回复的那一轮；旧题晚答不能把随后新消息的回复轮一起取消。 */
  XZ.cxMarkAnswered = function (cid, askMsg) {
    var at = typeof askMsg === 'number' ? askMsg : (askMsg && askMsg.t) || Date.now();
    var changed = false;
    var r = activeReply;
    if (r && r.cid === cid && r.triggerAt <= at && r.cancel && r.cancel()) changed = true;
    if (cancelSilenceBefore(cid, at)) changed = true;
    return changed;
  };

  /* boot 补钟（2026-11-19）：回话钟是纯 setTimeout，刷新/切后台被杀/重开就没了——
     在途那一轮跟着作废＝用户看到的「发完消息切走，回来既没有回话也没有
     对方已读不回，被截断了」。app.js boot 在 XZ.load() 之后调这里：
     存档里挂着 cxReplyAt 就补——过点了当场掷（回信语义，不过宽限），
     没到点等差值；骰子资格跟落档那一份走；联系人已经删了就只清账不掷。 */
  XZ.cxReplay = function () {
    if (XZ.cxFlushSilence) XZ.cxFlushSilence();
    var map = (XZ.data && XZ.data.cxReplyAtByCid) || {};
    var cids = Object.keys(map);
    for (var i = 0; i < cids.length; i++) {
      var dead = cids[i];
      var alive = (XZ.data.contacts || []).some(function (c) { return c && c.id === dead; });
      if (!alive) XZ.cxReplyDel(dead);
    }
    /* 上一轮还在掷时留着其它联系人的钟；当前轮 settle 会再调用这里。 */
    if (pending) return false;
    for (var j = 0; j < cids.length; j++) {
      var cid = cids[j], r = map[cid];
      if (!r || typeof r.at !== 'number' || !isFinite(r.at)) { XZ.cxReplyDel(cid); continue; }
      if (!(XZ.data.contacts || []).some(function (c) { return c && c.id === cid; })) continue;
      XZ.cxReplyDel(cid);
      /* 断点续发（2026-12-01）：上一批话说到一半被重载/进程被杀截断时，存档里带着
         「还没说的那几条」（plan）——回来接着说完，别从「回不回」重掷一轮
         （那样等于把 TA 已经说出口的那半批重新排一次，屏幕上就是「说到一半又
         从头来」）。没有 plan 的老档照旧按骰子补一轮。 */
      var leftPlan = Array.isArray(r.plan)
        ? r.plan.filter(function (x) { return typeof x === 'string' && x; }) : [];
      reply({ rearm: true, cid: cid, wait: Math.max(0, r.at - Date.now()),
        dice: leftPlan.length ? false : (r.dice === true),
        silent: leftPlan.length ? '' : (typeof r.silent === 'string' ? r.silent : undefined),
        resume: leftPlan.length > 0, plan: leftPlan,
        primary: (leftPlan.length && typeof r.primary === 'string') ? r.primary : '',
        trigger: { t: r.triggerAt || r.at } });
      return true;
    }
    return false;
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
    if (pending) { nudgeQueuedCid = XZ.contactId(); return; }
    var s = XZ.settingsOf(XZ.contactId());
    reply({ quick: !s.csNormal, cid: XZ.contactId() });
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
       · 位置＝CSS 变量 --cx-top-shift（px，-20~160），挂在 html 上，
         .cx-hero 的上内距与两枚浮钮的 top 一起吃它（muse-views.css v35）——
         整条顶栏一起挪，头像名字不脱队；
       · APK 全屏默认 -20：抵掉旧的 20px 起跑线，直接贴安全区下沿；
         浏览器与显示系统状态栏仍默认 0，用户手调过的值照旧优先；
       · 隐藏＝hero 拨 .cx-hero--hide（display:none），顶部中央留一枚很小的
         「⌄」浮标请回来——左上抽屉钮是聊天页唯一的功能入口，藏干净了
         必须留一条回程（零容忍一族）；手动开关，不做滚动自动藏
         （滚动区顶上就是消息，手势必然打架）。
     两样都是本机偏好（stkSend 同一课：不进 data、不随整档导出），
     现读现写；调整态（openTopAdj）与聊天美化两处入口共用这一口。 */
  XZ.CX_TOP_KEY = 'xuzika-cx-top';
  function cxSafeTop() {
    var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--xzk-safe-top'));
    return isFinite(v) ? Math.max(0, v) : 0;
  }
  XZ.cxTopDefault = function () {
    if (XZ.apk && XZ.apk.on()) {
      try { if (!window.XZAndroid.isStatusBarShown()) return -20; } catch (e) {}
    }
    return 0;
  };
  var CX_TOP_MIN = -20, CX_TOP_MAX = 160;
  XZ.cxTopClamp = function (v) {
    v = Math.round(Number(v) || 0);
    if (!isFinite(v)) v = 0;
    return Math.max(CX_TOP_MIN, Math.min(CX_TOP_MAX, v));
  };
  XZ.cxTopShift = function () {
    try {
      var v = parseInt(localStorage.getItem(XZ.CX_TOP_KEY), 10);
      return isFinite(v) ? Math.max(CX_TOP_MIN, Math.min(CX_TOP_MAX, v)) : XZ.cxTopDefault();
    } catch (e) { return XZ.cxTopDefault(); }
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
    var v = XZ.cxTopClamp(px), def = XZ.cxTopDefault();
    try {
      /* 0 在 APK 全屏下是「保留旧起点」的显式选择，不能再用摘键代表；
         只有等于当前默认才摘键，让默认随状态栏显隐自己切换。 */
      if (v === def) localStorage.removeItem(XZ.CX_TOP_KEY);
      else localStorage.setItem(XZ.CX_TOP_KEY, String(v));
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
    /* 天气小牌跟顶栏一起收（2026-11-28）：藏了顶栏就不在聊天页留一枚孤零零的牌。 */
    if (XZ.cxWxChipPaint) XZ.cxWxChipPaint();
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

  /* ---------- 功能栏收纳（2026-11-28 用户口径；同日二改：出厂即收起）----------
     第二行功能钮（.cx-nav）默认收起，输入行上方那行 6 枚（发图片 + 原五枚）由
     「+」请出；长按底栏 → 「恢复常驻显示」才把它钉回常驻；
     跟面板高度同一族：只存本机 localStorage，不进 data、不随整档导出。
     钥匙三态：没有＝出厂（收起）；'1'＝收起；'0'＝常驻显示。
     ⚠ 别再退回「无钥匙＝显示」：2026-11-28 用户要求**默认隐藏第二行**，
       判 `=== '1'` 会让新档/清过缓存的一律常驻，等于没改。
     ⚠ 老档里点过「隐藏这一行」存的 '1' 仍读作收起，不用迁移。 */
  XZ.CX_NAV_HIDE_KEY = 'xuzika-cx-nav-hide';
  XZ.cxNavHidden = function () {
    try { return localStorage.getItem(XZ.CX_NAV_HIDE_KEY) !== '0'; } catch (e) { return true; }
  };
  XZ.cxNavSetHidden = function (v) {
    try { localStorage.setItem(XZ.CX_NAV_HIDE_KEY, v ? '1' : '0'); } catch (e) {}
    return !!v;
  };

  /* ---------- 底栏按钮的位置与顺序（2026-11-29）----------
     用户口径：「自由调整底部导航栏两行里按钮的位置和顺序」；同日追加「语音也要可以调」。
     两行＝输入行（.composer-row：＋ / 输入框 / 表情包 / 语音 / 发送）与功能栏
     （.cx-nav；收起态由「+」请出的 #cxNavPop 是同一组、多一枚发图片）。
     除两枚钉死的之外，其余都能在两行之间搬、也能在行内换顺序：
       · 「+」——收起态下它是请出功能栏的唯一入口，搬进第二行会跟着第二行一起藏起来；
       · 「发送」——有字才出现的状态键，不是常驻入口，固定占输入行最右的 32px 槽位。
     「语音」现在也能摆：它不再是发送的替身，而是普通一枚 .cb。
     发送键仍绝对定位盖在那一格上——语音正好在最右时盖它，否则由 .cx-sendpad
     这枚同宽隐形占位撑住（输入框宽度两态恒定，v158 的 caret 口径不破）。
     形状 { left, right, nav }：left/right 以输入框为界；语音在哪一组由用户定。
     输入行最多 4 枚（含语音，不含发送），超了输入框被挤没。
     ⚠ 只存本机 localStorage：底栏怎么摆是这台机器的手感，不进 data、不随导出走。
     ⚠ 老档／手改档／坏 JSON 一律走 cxNavNorm：不认识的键丢掉、重复只留第一枚、
       「+」没有就补回输入行最前、缺的键回它出生那一组（mic 的出生位＝right 末尾）。 */
  XZ.CX_NAV_ORDER_KEY = 'xuzika-cx-nav-order';
  var CX_ROW1_MAX = 4;
  var NAV_MOVABLE = ['image', 'sticker', 'mic', 'cards', 'gift', 'takeout', 'rp', 'ask'];
  var NAV_DEF_ORDER = { left: ['image'], right: ['sticker', 'mic'], nav: ['cards', 'gift', 'takeout', 'rp', 'ask'] };
  /* 一枚钮一副身份：n＝行名（读屏与编辑器）、act＝聊天页的 data-act、icon＝矢量。
     表里的次序就是出厂排列；语音跟其余几枚一样可拖。 */
  var NAV_BTNS = [
    { k: 'image', n: '插入图片', act: 'image', icon: I.plus },
    { k: 'sticker', n: '表情包', act: 'sticker', icon: I.face },
    { k: 'mic', n: '语音', act: 'voice', icon: I.mic },
    { k: 'cards', n: '抽字卡', act: 'cards', icon: I.card },
    { k: 'gift', n: '商场', act: 'gift', icon: I.gift },
    { k: 'takeout', n: '外卖', act: 'takeout', icon: I.takeout },
    { k: 'rp', n: '发红包', act: 'rp', icon: I.rp },
    { k: 'ask', n: '提问', act: 'ask', icon: I.ask }
  ];
  var NAV_BTN_OF = {};
  NAV_BTNS.forEach(function (b) { NAV_BTN_OF[b.k] = b; });

  function cxNavNorm(o) {
    var out = { left: [], right: [], nav: [] }, seen = {};
    ['left', 'right', 'nav'].forEach(function (z) {
      var arr = o && o[z];
      if (!Array.isArray(arr)) return;
      arr.forEach(function (k) {
        if (NAV_MOVABLE.indexOf(k) < 0 || seen[k]) return;
        seen[k] = 1;
        out[z].push(k);
      });
    });
    /* 「+」只能待在输入行：缺了补最前，手改到第二行就搬回来 */
    if (!seen.image) { out.left.unshift('image'); seen.image = 1; }
    else if (out.nav.indexOf('image') >= 0) {
      out.nav = out.nav.filter(function (k) { return k !== 'image'; });
      out.left.unshift('image');
    }
    /* 缺的键回它出生那一组（顺序照出厂） */
    ['left', 'right', 'nav'].forEach(function (z) {
      NAV_DEF_ORDER[z].forEach(function (k) {
        if (seen[k]) return;
        seen[k] = 1;
        out[z].push(k);
      });
    });
    /* 输入行超编：从右端往回收，多出来的排到功能栏最前（相对顺序不丢） */
    while (out.left.length + out.right.length > CX_ROW1_MAX) {
      if (out.right.length) out.nav.unshift(out.right.pop());
      else out.nav.unshift(out.left.pop());
    }
    return out;
  }
  XZ.cxNavOrderDef = function () { return JSON.parse(JSON.stringify(NAV_DEF_ORDER)); };
  XZ.cxNavOrder = function () {
    try {
      var raw = localStorage.getItem(XZ.CX_NAV_ORDER_KEY);
      return cxNavNorm(raw ? JSON.parse(raw) : null);
    } catch (e) { return cxNavNorm(null); }
  };
  XZ.cxNavOrderSet = function (o) {
    var v = cxNavNorm(o);
    try {
      /* 回到出厂就摘钥匙：跟「没排过」一个态，别留一份写着默认值的存档 */
      if (JSON.stringify(v) === JSON.stringify(cxNavNorm(null))) localStorage.removeItem(XZ.CX_NAV_ORDER_KEY);
      else localStorage.setItem(XZ.CX_NAV_ORDER_KEY, JSON.stringify(v));
    } catch (e) {}
    return v;
  };
  /* 生成一枚底栏钮：inRow1＝输入行那副 .cb（19px），否则功能栏那副（22px＋data-tip）。
     isTail＝它是输入框右边最后一枚：只有这时语音才压在发送槽上（加 .cx-sendtail）。
     ⚠ 语音在输入行带 .cx-mic（老选择器与量具认它），在功能栏则是普通一枚；
       不要把 .cx-mic 带到 .cx-nav —— 那是「输入行语音」的记号。 */
  function cxNavBtnHTML(k, inRow1, isTail) {
    var b = NAV_BTN_OF[k];
    if (!b) return '';
    if (inRow1) {
      var cls = 'cb';
      if (k === 'sticker') cls += ' cx-sticker';
      if (k === 'mic') cls += ' cx-mic' + (isTail ? ' cx-sendtail' : '');
      return '<button class="' + cls + '" type="button" data-act="' + b.act + '"' +
        ' data-navkey="' + k + '" aria-label="' + b.n + '" title="' + b.n + '">' + b.icon + '</button>';
    }
    return '<button type="button" data-act="' + b.act + '" data-navkey="' + k + '" data-tip="' + b.n + '"' +
      ' aria-label="' + b.n + '" title="' + b.n + '">' + b.icon + '</button>';
  }
  function cxNavRowHTML(o, side) {
    var arr = (side ? o[side] : o.nav) || [];
    return arr.map(function (k, i) {
      return cxNavBtnHTML(k, !!side, side === 'right' && i === arr.length - 1);
    }).join('');
  }
  /* 发送键固定占输入行最右 32px：语音正好是 right 最后一枚就由它站那一格，
     否则补一枚同宽隐形占位——有字时发送键盖在占位上，绝不改盖别的钮。 */
  function cxSendPadHTML(o) {
    var r = o.right || [];
    if (r.length && r[r.length - 1] === 'mic') return '';
    return '<span class="cx-sendpad" aria-hidden="true"></span>';
  }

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
      /* 二进制也走唯一出口：APK 里转给原生桥写「下载」，浏览器仍是 objectURL */
      XZ.downloadBlob('整盒战果-' + (bs.n || 0) + '枚.png', b);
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
          XZ.downloadBlob('周边-' + (nm || '一枚') + '.png', b);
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
      var hiddenDirty = false;
      var repaintChat = function () { applyDeco(); paintHero(); paintList(); };
      var onData = function () {
        /* 后台不看画面：回话钟／30 秒的账照走照落，但别在看不见的时候
           每笔气泡都重算 120 条签名再重写 DOM——回前台补画一次就够了。 */
        if (document.hidden) { hiddenDirty = true; return; }
        repaintChat();
        if (XZ.markChatSeen) { try { XZ.markChatSeen(XZ.contactId()); } catch (e) {} }
      };
      var onVisible = function () {
        if (document.hidden) return;
        /* 后台冻结过的独立「已读不回」钟，回前台按绝对时刻立即补落。 */
        if (XZ.cxFlushSilence) XZ.cxFlushSilence();
        if (!hiddenDirty) return;
        hiddenDirty = false;
        repaintChat();
        if (XZ.markChatSeen) { try { XZ.markChatSeen(XZ.contactId()); } catch (e) {} }
      };
      document.addEventListener('xz:data', onData);
      document.addEventListener('visibilitychange', onVisible);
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
        /* 天气主题（2026-11-28）：只给 .cx 挂一个档名，外观全在 CSS v147。
           'auto' 由 html[data-weather] 驱动，切天气时不用 JS 重画就跟着换；
           自定义 CSS 方案在用时不挂，沿用「方案盖过色板」的老口径。 */
        var wx = (d.bub && d.bub.wx) || 'off';
        if (d.bub && d.bub.at >= 0 && d.bub.pool[d.bub.at]) wx = 'off';
        if (wx !== 'off') decoEl.setAttribute('data-wx-bub', wx);
        else decoEl.removeAttribute('data-wx-bub');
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
      var scrollFrame = 0, resizeFrame = 0, heroEl = null, heroDim = false;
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
      function flushScroll() {
        scrollFrame = 0;
        if (!room) return;
        var gap = gapOf(room);
        /* 图片、字卡撑高内容时浏览器不会动 scrollTop：gap 是被内容撑大的，
           不是人在翻历史，别把跟随态抖掉（否则发图之后就再也不贴底）。 */
        if (gap > 80 && Math.abs(room.scrollTop - lastSetTop) <= 2) return;
        follow = gap < 80;
        paintHeroDim();
        if (Date.now() - menuScrollGuard >= 250) {
          clearMenuPress();
          closeMsgMenu();
        }
        if (callMenuDoc) closeCallMenu();
      }
      function onScroll() {
        if (scrollFrame) return;
        scrollFrame = requestAnimationFrame(flushScroll);
      }
      /* 顶栏淡出＝美化设置里的可选开关（2026-11-19 用户定的：
         「透明效果应该变成自由设置开启或关闭，默认关闭，在美化设置里」）。
         settings.heroFade 开着时，翻历史（不贴底）把头像＋名字那一格淡到 .28
         让位——消息本来就从它们底下穿过，压着看是乱的；贴底实回来。
         默认关：用户先嫌它无故常驻、又嫌透明不好看，出厂一律实色。
         ⚠ 只淡 .cx-hero-mid（头像＋名字）——左上抽屉钮、右上通话钮是导航，别淡。
         onScroll 与 paintHero 都走这一枚：美化设置里切换后 xz:data 一到就当场生效。 */
      function paintHeroDim() {
        if (!heroEl || !heroEl.isConnected) heroEl = root.querySelector('.cx-hero');
        if (!heroEl) return;
        var next = XZ.data.settings.heroFade === true && !follow;
        if (next === heroDim) return;
        heroDim = next;
        heroEl.classList.toggle('cx-hero--dim', next);
      }

      /* 底栏两行的排列读本机那一份（#/barbtn 改的就是它）；生成之后 DOM 不再变，
         量具按 [data-act] / [data-navkey] 找钮，两副行照样命中。 */
      var navOrder = XZ.cxNavOrder();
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
        /* v156（2026-11-28，用户选 D）：名字与天气上下写进同一枚胶囊。
           ⚠ 天气行必须在 `#cxName` **外面**——paintHero 每次 `nameEl.textContent = c.name`
           会冲掉它里面的一切子节点；用 .cx-namecard 把两名兄弟包成一枚胶囊。
           ⚠ `#cxWxChip` 仍是按钮：hero 整条 pointer-events:none，小牌自己写 auto，
           才能点／长按（这一条 v140 就钉过，别因为挪了 DOM 又丢）。
           读 ambient.probe()/sample()，不碰 settings；点一下＝听一声那一档短音。 */
        '<div class="cx-namecard">' +
        '<span class="cx-name" id="cxName"></span>' +
        '<button class="cx-wxchip" id="cxWxChip" type="button" data-tap-silent hidden aria-label="天气与背景音" title="点一下听一声">' +
        '<span class="cwc-n" id="cwcName"></span>' +
        '<span class="cwc-w" id="cwcWave" aria-hidden="true"><i></i><i></i><i></i></span>' +
        '</button>' +
        '</div>' +
        '</div>' +
        '</header>' +
        /* 被监视状态标（2026-11-30）：监视期才露，一枚很小的眼睛＋三个字。
           ⚠ 它是 .cx-hero 的**兄弟**，不是子节点——屏幕适配里「隐藏顶栏」给
           .cx-hero 上 display:none，放进去会跟着一起消失（v228 修）。
           绝对定位在左上角钮下面，z 比 hero 高一层，自己写 pointer-events:auto。 */
        '<button class="cx-watch" id="cxWatch" type="button" hidden aria-label="被监视状态" title="被监视状态">' +
        '<span class="cwx-ic" aria-hidden="true">' + I.eye + '</span><span class="cwx-tx">被监视</span></button>' +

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
        /* 功能栏收纳态（2026-11-28）：长按底栏选「隐藏这一行」后，第二行 .cx-nav 收起；
           这一行改由第一行的「+」请出来，挂在输入行**上方**，等分排——
           最左是图片矢量（发图，跟 + 号同一条「插入后发送」流程），后面按用户在
           #/barbtn 排好的功能栏顺序生成（跟常驻行同一组 data-act，开合/点亮照旧）。
           ⚠ 顺序不在这里写死：XZ.cxNavOrder() 是唯一真值。 */
        '<nav class="cx-nav cx-nav-pop" id="cxNavPop" hidden aria-label="功能栏">' +
        '<button type="button" data-act="pic" data-tip="发图片" aria-label="发送图片" title="发送图片">' + I.pic + '</button>' +
        cxNavRowHTML(navOrder) +
        '</nav>' +
        '<div class="composer-row">' +
        /* 输入行也按同一份布局生成：left 在输入框左、right 在右；语音跟其余几枚
           一样由用户摆（2026-11-29 用户口径「语音也要可以调」）。
           发送键仍 absolute 固定在最右 32px 槽位：right 末尾正好是语音就盖它，
           否则补一枚 .cx-sendpad 占位——输入框宽度两态恒定（v158 的 caret 口径）。
           ⚠ 只有「+」是固定位：收起态请出功能栏的唯一入口，XZ.cxNavOrder 会把它拉回输入行。
           ⚠ 「+」在展开态仍走 sendImage（插入附件条），收起态请出上一行——两条行为
           都挂在 [data-act="image"] 上，位置换了行为不换。 */
        cxNavRowHTML(navOrder, 'left') +
        '<input id="cxInput" type="text" autocomplete="off" enterkeyhint="send">' +
        cxNavRowHTML(navOrder, 'right') +
        cxSendPadHTML(navOrder) +
        '<button class="send" id="cxSend" type="button" aria-label="发送" title="发送">' + I.send + '</button>' +
        '</div>' +
        /* 第二行：抽字卡 / 商场 / 外卖 / 发红包 / 问答（出厂顺序照 NAV_DEF_ORDER.nav；
           用户可在 #/barbtn 搬位置、换顺序，这里只负责照单生成）。
           抽字卡是**就地面板**（2026-11-19 晚用户拍板）：点了在聊天里开 #cdPanel，
           点一张当场发出——本体是 view-profile 的 paneCards（XZ.cdPaneMount 挂载），
           这里只管壳的开合；联系人页「字卡」页签同挂一份实现。 */
        '<nav class="cx-nav">' +
        cxNavRowHTML(navOrder) +
        '</nav>' +
        '</div>' +
        /* 多选条（2026-11-30）：进多选态时把 composer 顶掉、占同一个底栏位。
           [hidden] 必须由 CSS 显式 display:none——这条自己写了 display:flex。 */
        '<div class="cx-selbar" id="cxSelBar" hidden>' +
        '<span class="sb-n" id="cxSelN" aria-live="polite">已选 0 条</span>' +
        '<button type="button" class="sb-go" data-sel="fwd" disabled>转发</button>' +
        '<button type="button" class="sb-x" data-sel="cancel">取消</button>' +
        '</div>' +
        '</div>';

      var heroBg = root.querySelector('#cxHeroBg');
      var avaEl = root.querySelector('#cxAva');
      var nameEl = root.querySelector('#cxName');
      /* v163（2026-11-28 用户报「点昵称没反应」）：v156 把名字与天气合成 .cx-namecard
         之后，可点区域仍只有文字本身（实测 38×15），外面那枚 67×42 的实心胶囊
         点下去穿到消息上——看得见能点、真按下去没反应。整枚胶囊一起开口，见下方 click。 */
      var nameCardEl = root.querySelector('.cx-namecard');
      if (XZ.callHeroPaint) XZ.callHeroPaint();   /* 视频通话在身：顶栏头像放大＋表情徽 */
      /* 装扮权限的落点：.cx 这一层（上面 applyDeco 用）；root.innerHTML 刚画完才有它。 */
      decoEl = root.querySelector('.view.cx');
      var shownCid = XZ.contactId();
      var draftTextByCid = Object.create(null);
      var attachByCid = Object.create(null);
      var attachList = [];
      /* 头图与头像只在内容真变了才写 DOM：发一条消息会连着派两次 xz:data，
         每次都重设背景图 / 重建头像 SVG，画面就跟着抖两下。 */
      var lastBgImg = '', lastAvaHTML = '';

      function paintHero() {
        var pic = (XZ.pics && XZ.pics().chuanxun) || '';
        var c = XZ.contact();
        /* 换了一位：前一页那位「正在输入」的小气泡不该跟过来，
           引用条上挂着的那句也一样（那是从上一本聊天里引的）。 */
        if (XZ.contactId() !== shownCid) {
          saveChatDraft(shownCid);
          typingSet(false, shownCid);
          shownCid = XZ.contactId();
          restoreChatDraft(shownCid);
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
        var csOn = XZ.settingsOf().csTriggerName !== false;
        nameEl.classList.toggle('cs-on', csOn);
        nameEl.title = csOn ? '点一下，让 TA 继续说' : '';
        /* 整枚名牌（名字＋天气那层胶囊）跟着开口：CSS 只认 .cx-namecard.cs-on 的
           pointer-events；title 也挂在外层，悬停整枚胶囊都看得到提示。 */
        if (nameCardEl) {
          nameCardEl.classList.toggle('cs-on', csOn);
          nameCardEl.title = csOn ? '点一下，让 TA 继续说' : '';
        }
        /* 美化设置里切了「翻历史淡出顶栏」也走这里：xz:data 一到当场套上／摘下。 */
        paintHeroDim();
        /* 被监视状态标（2026-11-30）：进来／结束都靠这一枚跟着 xz:data 换。
           title 里带状态摘要（还剩几分钟），点开是完整说明。 */
        var watchEl = root.querySelector('#cxWatch');
        if (watchEl) {
          var won = !!(XZ.watchOn && XZ.watchOn());
          watchEl.hidden = !won;
          if (won) {
            /* 监视者有名字就点名（2026-11-30）：只有一位联系人时它就是这位。 */
            var wnm = XZ.watchByName ? XZ.watchByName() : '';
            var wtx = watchEl.querySelector('.cwx-tx');
            if (wtx) wtx.textContent = wnm ? wnm + ' 在看' : '被监视';
            watchEl.title = XZ.watchStatusText();
            watchEl.setAttribute('aria-label', (wnm ? wnm + ' 正在看' : '被监视') + '，点开看详情');
          }
        }
        /* 群通话（2026-11-26）：群里也摆话筒了，点开菜单、选哪一位再说；
           名单里一个活人都没有时才藏（摆一枚点了没反应的钮是本仓零容忍的一族）。 */
        var callBtn = root.querySelector('[data-act="call"]');
        if (callBtn) callBtn.hidden = XZ.isGroup() && !XZ.liveMembers(XZ.contactId()).length;
        /* 通话小卡是挂在 #app 上的，切页回来顶栏是新节点、类名不会跟着回来：
           这里重新认一次「有没有压住话筒」（2026-12-01）。 */
        if (XZ.callMiniMark) XZ.callMiniMark();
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
      /* 被监视状态标（2026-11-30）：点开说明层。它只在监视期露，见 paintHero。 */
      var watchChipEl = root.querySelector('#cxWatch');
      if (watchChipEl) watchChipEl.addEventListener('click', function () {
        if (XZ.openWatchInfo) XZ.openWatchInfo();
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
        /* 群通话的选人那一层（2026-11-26）：菜单仍只有语音/视频两枚（量具按枚数下钩），
           选中哪一档再摊这张名单，选一位才真正开拨。 */
        function openGroupCallPicker(kind) {
          var gid = XZ.contactId();
          var ms = XZ.liveMembers(gid);
          if (!ms.length) { XZ.toast('群里还没有能通话的成员'); return; }
          var rows = ms.map(function (mm) {
            return '<button type="button" class="member-pick" data-call-member="' + XZ.esc(mm.id) + '">' +
              '<span class="mp-ava">' + XZ.memberFaceHTML(mm.id) + '</span>' +
              '<span class="mp-nm">' + XZ.esc(XZ.memberName(gid, mm.id)) + '</span>' +
              '<span class="mp-check" aria-hidden="true"></span>' +
              '</button>';
          }).join('');
          XZ.sheet(kind === 'video' ? '视频通话 · 选一位' : '语音通话 · 选一位',
            '<p class="hint">这一通打给谁？选一位群成员，账仍记在这个群里。</p>' +
            '<div class="member-list call-pick-list">' + rows + '</div>',
            function (bd) {
              bd.querySelectorAll('[data-call-member]').forEach(function (b) {
                b.addEventListener('click', function () {
                  XZ.closeSheet();
                  if (XZ.openCall) XZ.openCall(kind, b.dataset.callMember);
                });
              });
            });
        }
        btn.addEventListener('click', function () {
          if (XZ.callState && XZ.callState()) { closeCallMenu(); if (XZ.openCall) XZ.openCall(); return; }
          if (menu.hidden) openCallMenu(); else closeCallMenu();
        });
        menu.addEventListener('click', function (e) {
          var b = e.target && e.target.closest ? e.target.closest('[data-call]') : null;
          if (!b) return;
          var kind = b.getAttribute('data-call');
          closeCallMenu();
          if (XZ.isGroup()) { openGroupCallPicker(kind); return; }
          if (XZ.openCall) XZ.openCall(kind);
        });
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
         所以 paintHero 已把手型与 title 一起摘了；这里再挡一道是防程序调用）。
         v163（2026-11-28 用户报「点昵称没反应」）：v156 之后名字被 .cx-namecard 包住，
         实心胶囊的 padding 是观众真正去点的地方——绑在胶囊上（名字在它里面，事件照旧冒上来），
         天气小牌那一枚自己有声，别顺手把「继续说」也带上。 */
      (nameCardEl || nameEl).addEventListener('click', function (e) {
        if (e && e.target && e.target.closest &&
          e.target.closest('#cxWxChip')) return;
        if (XZ.settingsOf().csTriggerName === false) return;
        if (XZ.cxContinue) XZ.cxContinue();
      });
      /* 功能栏收纳（2026-11-28）：常驻行与「+」弹出的 6 枚行共用同一组 data-act，
         绑定一律遍历两处，别让隐藏态下那五枚成了空壳。 */
      function bindNavAct(act, fn) {
        root.querySelectorAll('[data-act="' + act + '"]').forEach(function (b) {
          b.addEventListener('click', fn);
        });
      }
      function applyNavMode() {
        var nav = root.querySelector('.cx-nav:not(.cx-nav-pop)');
        var pop = root.querySelector('#cxNavPop');
        var hidden = !!(XZ.cxNavHidden && XZ.cxNavHidden());
        if (nav) nav.hidden = hidden;
        /* 每次套用出厂/收纳态都把弹出行收回：换人或刷新后不该残留上一次的展开 */
        if (pop) pop.hidden = true;
        /* 收纳态那枚「+」开的是功能行不是相册：手型之外的 title / aria-label 也要跟着改，
           否则读屏与悬停都还报「插入图片」，点了却冒出一排钮（看着能做 A 实际做 B）。 */
        var plus = root.querySelector('[data-act="image"]');
        if (plus) {
          var label = hidden ? '更多功能' : '插入图片（可与文字一起发）';
          plus.setAttribute('aria-label', label);
          plus.setAttribute('title', hidden ? '更多功能' : '插入图片');
        }
        return hidden;
      }
      applyNavMode();
      /* 表情包与语音可能被用户搬到功能栏（#/barbtn）：两处都绑，别只绑第一行那一枚。
         （同一组 data-act 在常驻行与弹出行各有一份，bindNavAct 遍历所有匹配。） */
      bindNavAct('sticker', toggleStickers);
      /* 抽字卡＝就地面板（2026-11-19 晚用户拍板）：聊天里开、聊天里用，
         点一张当场发出。本体是 view-profile 的 paneCards（XZ.cdPaneMount 挂载），
         这里只管壳的开合——别把面板实现复制进聊天页。 */
      bindNavAct('cards', toggleCards);
      bindNavAct('rp', toggleRp);
      bindNavAct('gift', function () { if (giftCtl) giftCtl.toggle(); });
      bindNavAct('takeout', toggleTakeout);
      bindNavAct('ask', toggleAsk);
      /* 弹出行最左那枚图片：跟第一行「+」同一条插入流程（先攒附件、点发送才寄出）。 */
      bindNavAct('pic', function () { hidePanels(); sendImage(); });
      /* 第一行的「+」：常驻态＝插入图片（老口径）；收纳态＝请出/收起上方那行功能钮。 */
      root.querySelector('[data-act="image"]').addEventListener('click', function () {
        if (XZ.cxNavHidden()) {
          hidePanels();
          var pop = root.querySelector('#cxNavPop');
          if (pop) pop.hidden = !pop.hidden;
          if (XZ.haptic) XZ.haptic(6);
          return;
        }
        hidePanels(); sendImage();
      });
      bindNavAct('voice', function () { hidePanels(); toggleRecord(); });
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
        if (XZ.view !== 'chuanxun') return;
        var open = ['#stkPanel', '#cdPanel', '#pokePanel', '#rpPanel', '#giftPanel', '#takeoutPanel'].some(function (sel) {
          var el = root.querySelector(sel);
          return el && !el.hidden;
        });
        /* 「+」请出来的那行功能钮（收纳态）也算一层：点聊天区、顶栏就该收掉，
           不然它会一直杵在输入行上方，只认再点一次「+」（2026-11-28 用户实报）。 */
        var pop = root.querySelector('#cxNavPop');
        var popOpen = !!(pop && !pop.hidden);
        if (!open && !popOpen) return;
        var t = e.target;
        if (t && t.closest && t.closest('.composer')) return;
        /* 点 TA 那枚头像本身是「开拍一拍」的入口（列表里的 click 代理先开面板）：
           这一下不能再当成「点别处」把它收掉。 */
        if (t && t.closest && t.closest('.msg .mav:not(.me)')) return;
        if (popOpen) pop.hidden = true;
        if (open) hidePanels();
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
          if (!inp) return;
          /* 点在输入框自己身上、或它本来就聚焦时，**不要再 focus() 一次**：
             安卓 WebView 会把这次重复聚焦当成重新接管输入法，把光标甩到
             整句末尾——「点中间、字却跑到最末」的老毛病里这一下也是推手。
             原生已经把光标放到手指点的那一位，别去打断它。 */
          if (e.target === inp || document.activeElement === inp) return;
          inp.focus();
        });
      }
      /* 来信那一行可点：直达**那一封**（2026-11-18 照言字卡 openLetterByLid）。
         旧写法只把人扔到信箱列表，信多的时候还得自己找一遍；信被删过则说一句实话，
         不留「看着能点、点下去什么都没发生」的那一族。 */
      var chatListEl = root.querySelector('#chatList');
      if (chatListEl) {
        chatListEl.addEventListener('click', function (e) {
          /* 多选态（2026-11-30）：点任意一条＝勾选/取消，先把别的点击行为全让过去 */
          if (fwdSel.on) {
            var selRow = e.target && e.target.closest ? e.target.closest('.msg[data-mid]') : null;
            if (selRow) {
              e.preventDefault();
              var selMid = selRow.getAttribute('data-mid') || '';
              var selMsg = rpMsgById(selMid);
              if (selMsg && fwdEligible(selMsg)) selToggle(XZ.contactId(), selMid, selRow);
              else XZ.toast('这一条不能转发。');
            }
            return;
          }
          /* 转发卡（像微信聊天记录）：没打开只是提要卡，点开整页看完整原样消息 */
          var fwdOpen = e.target && e.target.closest ? e.target.closest('.fwd-card[data-fwd-open]') : null;
          if (fwdOpen) {
            var fwdRow = fwdOpen.closest('.msg[data-mid]');
            var fwdMsg = fwdRow && rpMsgById(fwdRow.getAttribute('data-mid') || '');
            if (fwdMsg && fwdMsg.fwd && openForwardDetail) openForwardDetail(fwdMsg.fwd);
            return;
          }
          /* 详情页里是原样消息快照（图/红包/礼物/外卖卡），卡内领取/拆盒等按钮
             不许落到源消息上，整块交给 CSS 做成只读。 */
          if (e.target && e.target.closest && e.target.closest('[data-fwd-native]')) return;
          var cardsGo = e.target && e.target.closest ? e.target.closest('[data-empty-cards],.msg.sys[data-cards]') : null;
          if (cardsGo) { XZ.go('cards'); return; }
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
      var menuHold = null;   /* 长按统一走 XZ.holdPress（置旗→松手→cancel 回滚） */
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
        var menuTopMin = cxSafeTop() + 56;
        if (y < menuTopMin + 8) y = Math.min(r.bottom + 8, vh - mh - 10);
        y = Math.max(menuTopMin, Math.min(y, vh - mh - 10));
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
        if (k === 'image' || k === 'voice' || k === 'poke' || k === 'revoke') return '';
        if (k === 'fwd') {
          var fw = m.fwd || {};
          var n = (Array.isArray(fw.items) ? fw.items.length : 0) || 0;
          return (fw.leak ? '[转来] ' : '[转发] ') + n + ' 条消息' +
            (fw.fname ? ' · 来自与「' + fw.fname + '」的对话' : '');
        }
        /* 一起听 2026-11-26 退场：老档邀请消息没有正文，复制给歌名（跟搜索同一口径） */
        if (k === 'plinv') return String((m.plinv && m.plinv.name) || '');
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
        /* 被监视状态（2026-11-30）：监视期才给「从别处引用」——平时看不见这一项 */
        if (XZ.watchOn && XZ.watchOn()) its.push({ act: 'xquote', label: '从别处引用', icon: I.where });
        /* 多选是常驻能力：不归监视期管；拍一拍这类没有可转正文的行不摆这一项 */
        if (fwdEligible(m)) its.push({ act: 'sel', label: '多选', icon: I.sel });
        if (m.from === 'me') its.push({ act: 'revoke', label: '撤回', icon: I.revoke });
        if (XZ.settingsOf().msgDelete) its.push({ act: 'del', label: '删除', icon: I.trash });
        return its;
      }
      function doMsgAct(act, m) {
        if (act === 'copy') copyMsgText(m);
        else if (act === 'quote') setQuote(m);
        else if (act === 'xquote') XZ.openWatchQuotePicker();
        else if (act === 'sel') enterSel(m);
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
         （活名优先，人没了快照兜底——memberName 一把尺）；其余＝这一位的名字。
         跨会话（2026-11-30）：q.xcid 指来源那一段，名字按那一段取，不借当前的。 */
      function quoteWho(q) {
        if (q.xcid) {
          if (q.from === 'me') return XZ.meName(q.xcid) || '我';
          if (q.sender && XZ.isGroup(q.xcid)) return XZ.memberName(q.xcid, q.sender) || XZ.contactName(q.xcid);
          return XZ.contactName(q.xcid);
        }
        if (q.from === 'me') return XZ.meName() || '我';
        if (q.sender && XZ.isGroup()) return XZ.memberName(XZ.contactId(), q.sender);
        return XZ.contactName();
      }
      /* 从别处引用（2026-11-30）：选择器挂上来的载荷，形与长按引用一样，多 xcid/xname。 */
      XZ.cxSetQuotePayload = function (payload) {
        if (!payload) return;
        if (!payload.text && !payload.img && !payload.inline) return;
        pendingQuote = {
          from: payload.from || 'me', sender: payload.sender || '',
          text: payload.text || '', img: payload.img || '', inline: payload.inline || '',
          xcid: payload.xcid || '', xname: payload.xname || ''
        };
        paintQuoteBar();
        var inp = root.querySelector('#cxInput');
        if (inp) inp.focus();
      };
      XZ.cxPendingQuote = function () { return pendingQuote; };
      function paintQuoteBar() {
        var bar = root.querySelector('#quoteBar');
        if (!bar) return;
        if (!pendingQuote) { bar.hidden = true; bar.innerHTML = ''; return; }
        bar.hidden = false;
        var src = pendingQuote.xcid
          ? '来自与「' + XZ.esc(pendingQuote.xname || XZ.contactName(pendingQuote.xcid) || '别处') + '」的对话 · '
          : '';
        bar.innerHTML =
          '<span class="qb-ic" aria-hidden="true">' + I.quote + '</span>' +
          '<span class="qb-txt">' + src + XZ.esc(quoteWho(pendingQuote)) +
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
      /* 草稿与附件只属于当前这本会话；切人时先存旧、再恢复新的。 */
      function saveChatDraft(cid) {
        if (!cid) return;
        var inp = root.querySelector('#cxInput');
        draftTextByCid[cid] = inp ? inp.value : '';
        attachByCid[cid] = attachList.slice();
      }
      function restoreChatDraft(cid) {
        attachList = (attachByCid[cid] || []).slice();
        var inp = root.querySelector('#cxInput');
        if (inp) inp.value = draftTextByCid[cid] || '';
        renderAttach();
        syncSendState();
      }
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
      /* 删除：站内确认框（清空聊天那一条路的单条版），splice 掉那一条。
         2026-11-30：splice 之后把这条带的媒体字节一并收掉——以前只删消息，
         图/语音字节还躺在 IndexedDB，用户看着删了其实还占着空间。
         ⚠ 顺序不能反：必须先摘消息，dropMsgMedia 的判活才认得出孤儿。 */
      function deleteMsg(m) {
        XZ.confirm({
          title: '删除这条消息？',
          body: '这一条会从聊天记录里消失，收不回来。',
          okText: '删除', danger: true
        }).then(function (yes) {
          if (!yes) return;
          var msgs = XZ.chat().msgs;
          var removed = null;
          for (var i = 0; i < msgs.length; i++) {
            if (msgs[i] === m) { removed = msgs.splice(i, 1)[0]; break; }
          }
          if (removed && XZ.dropMsgMedia) XZ.dropMsgMedia(removed);
          XZ.touch();
        });
      }
      /* 命中可长按的那一行：system 通知行不挂 data-mid（没得操作）；
         待领取的红包卡有自己的手势（点击＝领取、长按 550ms＝退回），别抢。 */
      function msgRowOf(e) {
        /* 多选态里长按不再浮菜单：这一按只算「点」，交给列表 click 去勾选 */
        if (fwdSel.on) return null;
        if (!e.target || !e.target.closest) return null;
        var row = e.target.closest('.msg[data-mid]');
        if (!row) return null;
        var m = rpMsgById(row.getAttribute('data-mid') || '');
        if (!m) return null;
        if (e.target.closest('[data-rp]') && m.rp && (m.rp.status || 'pending') === 'pending') return null;
        return { m: m, row: row };
      }
      function clearMenuPress() {
        /* 滚动导致的取消：只撤这一按，监听器留着（下次还能长按）。 */
        if (menuHold) menuHold.cancel();
      }

      /* ---------- 多选 / 转发（2026-11-30，用户口径「不同会话的消息可以勾选多选并转发」） ----------
         状态在模块层 fwdSel（切会话不丢），这里只管这一页的 DOM：
         进多选态 → composer 让位给 .cx-selbar，点任意 .msg[data-mid] 勾选，
         转发时把账交给 XZ.openForwardPicker（目标选完由 forwardSelectionTo 落卡）。 */
      function selRootEl() { return root.querySelector('.view.cx'); }
      function selBarEl() { return root.querySelector('#cxSelBar'); }
      function selPaintBar() {
        var bar = selBarEl();
        if (!bar) return;
        bar.hidden = !fwdSel.on;
        var n = fwdSelCount(), srcs = fwdSelSrcCount();
        var cnt = bar.querySelector('#cxSelN');
        if (cnt) cnt.textContent = fwdSel.on
          ? ('已选 ' + n + ' 条' + (srcs > 1 ? ' · ' + srcs + ' 段对话' : ''))
          : '已选 0 条';
        var go = bar.querySelector('[data-sel="fwd"]');
        if (go) go.disabled = !n;
      }
      function selMarkRow(row, on) {
        if (!row) return;
        row.classList.toggle('sel', !!on);
        if (on) row.setAttribute('aria-selected', 'true');
        else row.removeAttribute('aria-selected');
      }
      /* 整表重画后把勾选态套回去（append 与全量两条路都走 paintList 末尾这一发） */
      function selSyncMarks() {
        var list = root.querySelector('#chatList');
        if (!list) return;
        var cid = XZ.contactId();
        list.querySelectorAll('.msg[data-mid]').forEach(function (row) {
          var mid = row.getAttribute('data-mid') || '';
          row.classList.toggle('sel', fwdSelHas(cid, mid));
        });
      }
      function selToggle(cid, mid, row) {
        if (!cid || !mid) return;
        var key = fwdSelKey(cid, mid);
        if (fwdSel.map[key]) {
          delete fwdSel.map[key];
          for (var i = fwdSel.items.length - 1; i >= 0; i--) {
            if (fwdSel.items[i].cid === cid && fwdSel.items[i].mid === mid) {
              fwdSel.items.splice(i, 1);
              break;
            }
          }
          selMarkRow(row, false);
        } else {
          if (fwdSel.items.length >= FWD_SEL_MAX) {
            XZ.toast('一次最多转 ' + FWD_SEL_MAX + ' 条。');
            return;
          }
          fwdSel.map[key] = 1;
          fwdSel.items.push({ cid: cid, mid: mid });
          selMarkRow(row, true);
        }
        selPaintBar();
        fwdSelSave();
        if (XZ.haptic) XZ.haptic(4);
      }
      function enterSel(m) {
        if (!m) return;
        if (!fwdEligible(m)) { XZ.toast('这一条不能转发。'); return; }
        if (!fwdSel.on) {
          fwdSel.on = true;
          var cx = selRootEl();
          if (cx) cx.classList.add('sel-mode');
        }
        hidePanels();
        var list = root.querySelector('#chatList');
        var esc = (window.CSS && CSS.escape) ? CSS.escape(m.id) : m.id;
        var row = list ? list.querySelector('.msg[data-mid="' + esc + '"]') : null;
        selToggle(XZ.contactId(), m.id, row);
        selSyncMarks();
        selPaintBar();
        fwdSelSave();
      }
      function selExit() {
        fwdSel.on = false;
        fwdSel.items = [];
        fwdSel.map = Object.create(null);
        var cx = selRootEl();
        if (cx) cx.classList.remove('sel-mode');
        var list = root.querySelector('#chatList');
        if (list) {
          list.querySelectorAll('.msg.sel').forEach(function (r) {
            r.classList.remove('sel');
            r.removeAttribute('aria-selected');
          });
        }
        selPaintBar();
        fwdSelSave();
      }
      selExitFn = selExit;
      var selBarNode = selBarEl();
      if (selBarNode) {
        selBarNode.addEventListener('click', function (e) {
          var b = e.target && e.target.closest ? e.target.closest('[data-sel]') : null;
          if (!b) return;
          var act = b.getAttribute('data-sel');
          if (act === 'cancel') selExit();
          else if (act === 'fwd' && fwdSel.items.length && XZ.openForwardPicker) XZ.openForwardPicker();
        });
      }

      if (chatListEl) {
        /* 2026-11-28 收编：计时到只置旗，等松手才挂菜单。手指还按着就动 DOM
           是红米 K80 卡死的同一条病根；右键仍就地开（桌面没有「松手」这一拍）。 */
        menuHold = XZ.holdPress(chatListEl, {
          ms: MENU_MS, slop: MENU_SLOP, ctx: 'mouse',
          hit: msgRowOf,
          fire: function (h) { openMsgMenu(h.m, h.row); }
        });
      }
      var cxInputEl = root.querySelector('#cxInput');
      cxInputEl.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send(); }
      });
      /* 有字才亮「发送」并换下话筒（.composer-row.has-text，css 画的显隐）；
          攒了附件也算「手里有东西」（2026-11-19）：附件条在的时候发送键得亮着。
         ⚠ 2026-11-29 用户报「APK 输入栏还是没法在中间插字、字总被甩到最末」：
           这条回调当初漏包 keepCaret（AGENTS v158 写着全站收编，聊天输入这支没接上）。
           桌面量不出来（宽度两态恒定），可安卓 WebView 的输入法会在回调**之后**把
           光标丢到 value 末尾——组词期间尤其明显。两件：
           ① 包 XZ.keepCaret：按 input 前后选区/盒子判，被挪了就在下一帧与 120ms 后补回；
           ② 组词那一下整段不跑（composing），组词收尾再补一次状态——
              安卓有不少输入法不补发终态 input（v142 信箱搜索那条病历同款）。 */
      function cxSyncSendState(e) {
        var composing = !!(e && e.isComposing);
        if (XZ.keepCaret) XZ.keepCaret(cxInputEl, syncSendState, composing);
        else if (!composing) syncSendState();
      }
      cxInputEl.addEventListener('input', cxSyncSendState);
      cxInputEl.addEventListener('compositionend', function () { cxSyncSendState(null); });

      /* ---------- 发送文字（或文字＋附件：图文并发，2026-11-19） ---------- */
      function send() {
        var inp = root.querySelector('#cxInput');
        if (!inp) return;
        var t = inp.value.trim();
        if (!t && !attachList.length) return;
        var sendCid = XZ.contactId();
        /* 群里的 @ 点名（2026-11-26）：按「活着的成员 + 群内称呼」认，
           @ 后面写名字给人看，extra.mentions 存稳定 id 给机器用
           （改名/换群内称呼都不影响已落账的点名）。被点的那位优先回话。 */
        var mentionIds = [], replyTo = '';
        if (XZ.isGroup() && t.indexOf('@') >= 0) {
          var gidNow = XZ.contactId();
          XZ.liveMembers(gidNow).forEach(function (mm) {
            var nm = XZ.memberName(gidNow, mm.id);
            if (nm && t.indexOf('@' + nm) >= 0 && mentionIds.indexOf(mm.id) < 0) mentionIds.push(mm.id);
          });
          if (mentionIds.length) replyTo = mentionIds[0];
        }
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
        if (mentionIds.length) extra = Object.assign({}, extra || {}, { mentions: mentionIds });
        var sentMsg = XZ.push('me', t, extra, sendCid);
        paintQuoteBar();
        attachList = [];
        attachByCid[sendCid] = [];
        renderAttach();
        inp.value = '';
        draftTextByCid[sendCid] = '';
        /* 发出去的那一下：安卓上 8ms 轻震（XZ.haptic，其他平台自动跳过） */
        if (XZ.haptic) XZ.haptic(8);
        syncSendState();
        XZ.touch();
        reply(replyTo ? { sender: replyTo, cid: sendCid, trigger: sentMsg } : { cid: sendCid, trigger: sentMsg });
        /* mochi 心意集市口径：TA 自动送礼是独立行为，不是对我送礼的回赠。
           只在用户发消息后掷一次，2.5 秒后再按结果独立决定是否送。 */
        setTimeout(function () { XZ.giftAutoTry(sendCid); }, 2500);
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
         开着的面板要把**自己那枚钮**点亮（输入行与 .cx-nav 各自的 .on）：
         面板入口都是「开合／就地把事办」：图片那枚（2026-11-20 起）也是插进
         附件条就地攒，不再跳出发送流程。 */
      function markNav(act, on) {
        /* 常驻行与收纳态弹出行是同一组 act，两处的点亮一起走（2026-11-28） */
        var bs = root.querySelectorAll('.composer-row [data-act="' + act + '"], .cx-nav [data-act="' + act + '"]');
        for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('on', !!on);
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
      var barMenu = null, barMenuDoc = null, barMenuKey = null;
      var barHold = null;   /* 底栏长按开菜单（收纳/高度）：统一走 XZ.holdPress */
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
      function clearBarPress() { if (barHold) barHold.cancel(); }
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

      /* ---------- 底栏长按菜单（2026-11-28；2026-11-29 加「调整按钮」）----------
         隐藏这一行 / 调整按钮 / 面板高度：三件都是「这一条底栏自己的事」。
         以前长按底栏直接进 .cx-panadj 调整态；用户要能顺手把第二行功能钮收起来，
         改成先浮一枚小菜单（复用 .msg-menu 那副纸面，固定定位不受底栏 transform 影响）。
         调整按钮进 #/barbtn 路由页（设置 → 这台设备 → 底栏按钮 同一页）；长按只是快捷口，
         不是唯一进路。高度那一档仍进原调整态，拖杆／回到默认／好了全部照旧。 */
      function closeBarMenu() {
        if (barMenu && barMenu.parentNode) barMenu.parentNode.removeChild(barMenu);
        barMenu = null;
        if (barMenuDoc) {
          document.removeEventListener('pointerdown', barMenuDoc, true);
          barMenuDoc = null;
        }
        if (barMenuKey) {
          document.removeEventListener('keydown', barMenuKey, true);
          barMenuKey = null;
        }
      }
      function openBarMenu() {
        closeBarMenu();
        if (topAdj) closeTopAdj();
        if (panAdj) closePanAdj();
        var hidden = !!(XZ.cxNavHidden && XZ.cxNavHidden());
        var items = hidden
          ? [{ act: 'show', label: '恢复常驻显示', icon: I.navShow },
             { act: 'layout', label: '调整按钮', icon: I.navOrder },
             { act: 'height', label: '调整面板高度', icon: I.navSlider }]
          : [{ act: 'hide', label: '隐藏这一行', icon: I.navHide },
             { act: 'layout', label: '调整按钮', icon: I.navOrder },
             { act: 'height', label: '调整面板高度', icon: I.navSlider }];
        barMenu = document.createElement('div');
        barMenu.className = 'msg-menu cx-barmenu';
        barMenu.setAttribute('role', 'menu');
        items.forEach(function (it) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'mm-i';
          b.setAttribute('data-bm', it.act);
          b.innerHTML = it.icon + '<span>' + it.label + '</span>';
          b.addEventListener('click', function () {
            closeBarMenu();
            if (it.act === 'hide' || it.act === 'show') {
              var v = XZ.cxNavSetHidden(it.act === 'hide');
              applyNavMode();
              if (XZ.toast) XZ.toast(v ? '功能栏收起来了，点「+」请出来。' : '功能栏回到常驻显示。');
            } else if (it.act === 'layout') {
              /* 真路由：离开聊天页去排，回来时聊天页重新挂载、按新顺序生成。
                 别在这就地重画 DOM——拖到一半的聊天页正被人看着，重建会闪。
                 设置 → 这台设备 →「底栏按钮」是同一页（长按不是唯一进路）。 */
              if (XZ.go) XZ.go('barbtn');
            } else openPanAdj();
          });
          barMenu.appendChild(b);
        });
        document.body.appendChild(barMenu);
        var comp = root.querySelector('.composer');
        var r = comp ? comp.getBoundingClientRect() : null;
        var mw = barMenu.offsetWidth, mh = barMenu.offsetHeight;
        var x = Math.max(10, Math.min((r ? r.left + r.width / 2 : window.innerWidth / 2) - mw / 2, window.innerWidth - mw - 10));
        var y = r ? r.top - mh - 10 : window.innerHeight - mh - 110;
        y = Math.max(10, Math.min(y, window.innerHeight - mh - 10));
        barMenu.style.left = x + 'px';
        barMenu.style.top = y + 'px';
        barMenuDoc = function (e) { if (barMenu && !barMenu.contains(e.target)) closeBarMenu(); };
        document.addEventListener('pointerdown', barMenuDoc, true);
        barMenuKey = function (e) { if (e.key === 'Escape') closeBarMenu(); };
        document.addEventListener('keydown', barMenuKey, true);
      }

      /* 触发面＝整个底栏（.composer）：长按 500ms 开菜单（msgMenu／topAdj 同族时序），
         8px slop 内手蹭不算（在滚内容不是在按）。 */
      var barEl = root.querySelector('.composer');
      if (barEl) {
        /* 计时到只置旗、松手才开菜单；桌面右键就地开（ctx:'mouse'），
           输入框仍留粘贴/选词菜单（hit 挡掉，下面那条再按「非输入区」挡原生菜单）。 */
        barHold = XZ.holdPress(barEl, {
          ms: 500, ctx: 'mouse',
          hit: function (e) {
            if (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return null;
            return true;
          },
          fire: function () {
            openBarMenu();
            if (XZ.haptic) XZ.haptic(8);
          }
        });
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
        var recCid = XZ.contactId();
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
            XZ.push('me', '', { kind: 'voice', media: key, dur: Math.round(dur * 10) / 10 }, recCid);
            if (XZ.haptic) XZ.haptic(8);
            XZ.touch();
            reply({ cid: recCid, fast: true });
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
        /* 图片、字体落位常常在下一帧才把 scrollHeight 撑开，所以补一帧；
           真机键盘收起是连续几帧的布局变化，那种情况才补满三帧。
           原先每回都补三帧＝每次重画多三次 scrollHeight/scrollTop 强制布局，
           纯文字消息根本用不上——按「有没有还在取字节的图／键盘顶着」分档。 */
        var list = root.querySelector('#chatList');
        var busy = (list && list.querySelector('img[data-media]:not([src])')) ||
          document.documentElement.hasAttribute('data-kb');
        var max = busy ? 3 : 1;
        var n = 0;
        (function retry() {
          if (++n > max) return;
          requestAnimationFrame(function () { if (follow) { bottomNow(); retry(); } });
        })();
      }

      /* 已画在列表里的每一项签名。
         以前发一条要连带把全部气泡的 innerHTML 重写两遍（自己一条 + TA 的
         「正在输入」），有图的那几条每张都重新取一次 blob URL，肉眼就是闪。
         现在只要确认「老样子是新的前缀」，就只在末尾追加新气泡。 */
      var renderedKeys = [], renderedMsgKeys = [], renderedCtx = '', renderedNodes = [];
      var bubbleWatch = null, bubbleFx = false, bubbleFxEl = null;
      var BUBBLE_FX = '.msg-bubble:is(:not(.pic):not(.voice):not(.divine):not(.stk):not(.dots):not(.askc):not(.cr-list))';
      function syncBubbleFx(scope, reset) {
        var on = XZ.skinOf() === 'snow' && typeof IntersectionObserver !== 'undefined';
        var view = root.querySelector('.cx') || root;
        bubbleFxEl = view;
        view.classList.toggle('xz-bubble-fx', on);
        if (!on) {
          if (bubbleWatch) bubbleWatch.disconnect();
          bubbleWatch = null; bubbleFx = false;
          view.querySelectorAll('.msg-bubble.xz-far').forEach(function (el) { el.classList.remove('xz-far'); });
          return;
        }
        if (!bubbleWatch) {
          bubbleWatch = new IntersectionObserver(function (entries) {
            if (!bubbleFx || XZ.skinOf() !== 'snow') return;
            entries.forEach(function (entry) {
              entry.target.classList.toggle('xz-far', !entry.isIntersecting);
            });
          }, { root: room, rootMargin: '240px 0px', threshold: 0 });
        }
        var watchAll = reset || !bubbleFx;
        if (watchAll) bubbleWatch.disconnect();
        bubbleFx = true;
        var target = watchAll ? (root.querySelector('#chatList') || root) : scope;
        (target || root).querySelectorAll(BUBBLE_FX).forEach(function (el) {
          bubbleWatch.observe(el);
        });
      }
      /* 渲染窗口的起点：默认 -120＝最近 120 条（红线 #10 的增量口径）。
         搜索面板跳到一条更早的消息时，起点往前挪到它跟前（再留 30 条上下文），
         下一次 paintList 整表重画；换一位、重新进页时回到 -120。 */
      var listFrom = -120;

      var inlineSigs = new Map(), inlineSigChars = 0;
      function inlineSig(s) {
        if (!s || s.length < 192) return s || '';
        if (inlineSigs.has(s)) return inlineSigs.get(s);
        var h = 2166136261;
        for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
        var out = '@' + s.length + ':' + (h >>> 0).toString(36);
        if (inlineSigChars + s.length > 2097152) { inlineSigs.clear(); inlineSigChars = 0; }
        inlineSigs.set(s, out);
        inlineSigChars += s.length;
        return out;
      }
      function payloadSig(v) {
        if (!v) return '';
        return JSON.stringify(v, function (k, val) {
          return (k === 'in' || k === 'inline') && typeof val === 'string' ? inlineSig(val) : val;
        });
      }

      function msgKey(m) {
        /* 题卡作答改的是同一条消息：签名必须跟着变，才不会把旧卡留在屏上。
            红包卡同理：领取/退回/过期改的是 m.rp，不进签名的话状态永远停在「待领取」。
            quote（长按菜单的「引用」）在发送时一次写定，进签名只为保险。
            imgs（图文并发的多图清单，2026-11-19）同族——红线 #10。
            cardRetracted（撤字卡的下标，2026-11-19）同族：撤掉几张就得当场重画。
            sender（群聊署名，2026-11-21）同族：同一轮换人重发时旧气泡得跟着换脸。 */
        return [m.id, m.from, m.sender || '', m.kind, m.t, m.text, m.media, inlineSig(m.inline),
          m.imgs ? payloadSig(m.imgs) : '',
          m.ask ? payloadSig(m.ask) : '',
          m.divine ? payloadSig(m.divine) : '',
          m.rp ? payloadSig(m.rp) : '',
          m.gift ? payloadSig(m.gift) : '',
          m.giftbox ? payloadSig(m.giftbox) : '',
          m.takeout ? payloadSig(m.takeout) : '',
          m.plinv ? payloadSig(m.plinv) : '',
          m.glyph ? payloadSig(m.glyph) : '',
          m.box ? payloadSig(m.box) : '',
          m.shop ? payloadSig(m.shop) : '',
          m.junk ? payloadSig(m.junk) : '',
          m.cardRetracted ? payloadSig(m.cardRetracted) : '',
          m.emptyCards ? 1 : '',

          m.quote ? payloadSig(m.quote) : '',
          m.fwd ? payloadSig(m.fwd) : ''].join('|');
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

      function listKeys(msgs, msgKeys) {
        if (!msgs.length) return ['empty'];
        var keys = [], prevDay = '';
        msgs.forEach(function (m, i) {
          var d = new Date(m.t).toDateString();
          if (d !== prevDay) { keys.push('day:' + d); prevDay = d; }
          keys.push(msgKeys[i]);
        });
        return keys;
      }

      /* msgKeys 由 paintList 算过一遍：这里按消息对象复用，别让整表重画时
         同一条消息再跑十几次 JSON.stringify（每条 msgKey 里挂着十来个载荷签名）。 */
      function listItems(msgs, skipMessages, msgKeys, srcCid) {
        var items = [], prevDay = '';
        srcCid = srcCid || '';
        /* 转发详情借这个渲染器画来源会话的原卡：名字/称呼按来源取，不借目标会话。
           平时 srcCid 为空，全部回落现有口径，零行为变化。 */
        function nm() { return srcCid ? XZ.contactName(srcCid) : XZ.contactName(); }
        function meNm() { return srcCid ? (XZ.meName(srcCid) || '我') : (XZ.meName() || '我'); }
        function word() { return srcCid ? XZ.taWordOf(srcCid) : XZ.taWord(); }
        function grp() { return srcCid ? XZ.isGroup(srcCid) : XZ.isGroup(); }
        var start = Math.max(0, skipMessages || 0);
        var keyBy = null;
        if (msgKeys) {
          keyBy = new Map();
          msgs.forEach(function (m, i) { keyBy.set(m, msgKeys[i]); });
        }
        function keyOf(m) { return keyBy ? (keyBy.get(m) || msgKey(m)) : msgKey(m); }
        /* 2026-11-21 撤回：消息行不再带表情徽/小注（用户「莫名其妙的设计」），表情只在通话舞台那一处 */

        if (!msgs.length) {
          if (!start) {
            var noCards = replyPoolEmpty(XZ.contactId());
            items.push({ k: 'empty', h: '<div class="sheet-empty chat-empty">' +
              '<p class="se-txt">纸是新的。</p>' +
              '<span class="se-hint">' + (grp() ? '先说一句，群里会有人从字卡库里挑话回你' : '先说一句，TA 会从字卡库里挑话回你') + '</span>' +
              (noCards ? '<button type="button" class="se-go" data-empty-cards>去添字卡</button>' : '') +
              '</div>' });
          }
          return items;
        }

        /* 增量跳过的是消息条数，不是 DOM 行数；日期分隔行仍按上一条消息续接，
           这样窗口右移时不会把同一天的标题再画一遍。 */
        for (var si = 0; si < start && si < msgs.length; si++) {
          prevDay = new Date(msgs[si].t).toDateString();
        }
        msgs.slice(start).forEach(function (m) {
          var d = new Date(m.t).toDateString();
          var dayChanged = d !== prevDay;
          prevDay = d;
          if (dayChanged) {
            items.push({ k: 'day:' + d, h: '<div class="chat-day"><span>' + XZ.chatDayLabel(m.t) + '</span></div>' });
          }
          if (m.from === 'system') {
            /* 带 letter 的那一行是「信箱来信」的指针（XZ.mailDeliver 写的）：
               挂 data-letter 给列表的点击代理认，点它就去信箱看那一封。
               其余 system 行（字卡库空着之类）保持原样，不可点。 */
            items.push({
              k: keyOf(m),
              /* data-smid：给「搜索聊天记录」定位用（这行不进长按菜单，
                 所以不能用 data-mid——msgRowOf 认的是它）。 */
              h: '<div class="msg sys' + (m.letter ? ' sys-letter' : '') + (m.emptyCards ? ' sys-cards' : '') + '"' +
                ' data-smid="' + XZ.esc(m.id) + '"' +
                (m.letter ? ' data-letter="' + XZ.esc(m.letter) + '"' : '') +
                (m.emptyCards ? ' data-cards="1"' : '') + '>' +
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
            items.push({ k: keyOf(m), h: '<div class="msg sys revoke' + (rv ? ' rv' : '') + '"' +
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
            items.push({ k: keyOf(m), h: '<div class="msg sys poke" data-mid="' + XZ.esc(m.id) + '"><span>' + XZ.esc(pokeText(m)) + '</span></div>' });
            return;
          }
          /* 礼物卡 A－1（2026-11-28）：商品海报，262px 宽。
             图区先说清「送了什么」：自建商品有上传图就显示图片，否则显示 emoji；
             正文再读名字、留言、来源与价格，状态只在标题行说一次。 */
          if (m.kind === 'gift' && m.gift) {
            var gft = m.gift || {};
            var gFen = Math.round(gft.fen || 0);
            var gSt = gft.status || 'received';
            var gPend = gSt === 'pending';
            var gWord = word();
            var gStTxt = gPend
              ? (m.from === 'me' ? '待' + gWord + '收' : '待你收')
              : (m.from === 'me' ? gWord + '已收' : '已收');
            /* 落款日期走「月.日」——楷体里「11.21」像手写的，不像 dayLabel 那把标尺 */
            var gT = new Date(m.t || Date.now());
            var gDay = (gT.getMonth() + 1) + '.' + ('0' + gT.getDate()).slice(-2);
            var gWho = m.from === 'me' ? (meNm() || '我') : nm();
            var gSource = gft.id ? ('商场' + (gft.cat ? ' · ' + gft.cat : '')) : '礼物';
            var gImg = typeof gft.imgRef === 'string' && gft.imgRef.indexOf(XZ.IDB_PREFIX) === 0 ? gft.imgRef : '';
            var gReps = (gft.reps || []).map(function (r) {
              return '<div class="gift-rep"><span class="gift-rep-who">' +
                (r.who === 'ta' ? XZ.esc(nm()) : XZ.esc(meNm() || '我')) +
                '：</span>' + XZ.esc(r.text || '') + '</div>';
            }).join('');
            items.push({ k: keyOf(m),
              h: '<div class="msg gift" data-mid="' + XZ.esc(m.id) + '"><div class="gift-card' +
                (gPend ? ' pend' : ' opened') + '" data-gift="' + XZ.esc(m.id) + '">' +
                '<div class="gift-poster">' +
                '<div class="gift-stage"><span class="gift-kicker">一份礼物</span>' +
                '<span class="gift-stk">' + XZ.shopArtHTML(gft, 'gift-art') + '</span>' +
                (gImg ? '<img class="gift-img" data-gift-img="' + XZ.esc(gImg) + '" alt="">' : '') + '</div>' +
                '<div class="gift-body">' +
                '<div class="gift-title"><span class="gift-name">' + XZ.esc(gft.name || '礼物') + '</span>' +
                '<span class="gift-state">' + XZ.esc(gStTxt) + '</span></div>' +
                '<p class="gift-wish">' + XZ.esc(gft.wish || '') + '</p>' +
                '<div class="gift-meta"><span class="gift-source">' + XZ.esc(gSource) + '</span>' +
                '<span class="gift-price">' + (gFen > 0 ? XZ.rpFen(gFen) : '心意') + '</span>' +
                '<span class="gift-sign">' + XZ.esc(gWho) + ' · ' + gDay + '</span>' +
                '<span class="gift-seal" aria-hidden="true">' + (gPend ? '赠' : '收') + '</span></div>' +
                '</div></div>' +
                (gReps ? '<div class="gift-reps">' + gReps + '</div>' : '') +
                '</div></div>' });
            return;
          }
          /* 礼盒（2026-11-29 批量赠送）：一次送多件合成一张纸卡——
             顶上一叠 emoji，中间逐行「名字 ×份 / 单价」，底部合计与留言。
             状态／回应沿用礼物那副印与回应区，领取只动 m.giftbox 一个 payload。 */
          if (m.kind === 'giftbox' && m.giftbox) {
            var gb = m.giftbox || {}, gbItems = gb.items || [];
            var gbPend = (gb.status || 'received') === 'pending';
            var gbWord = word();
            var gbSt = gbPend
              ? (m.from === 'me' ? '待' + gbWord + '收' : '待你收')
              : (m.from === 'me' ? gbWord + '已收' : '已收');
            var gbT = new Date(m.t || Date.now());
            var gbDay = (gbT.getMonth() + 1) + '.' + ('0' + gbT.getDate()).slice(-2);
            var gbWho = m.from === 'me' ? (meNm() || '我') : nm();
            var gbStack = gbItems.slice(0, 3).map(function (it) {
              return '<span class="giftbox-stk">' + XZ.shopArtHTML(it || {}, 'giftbox-art') + '</span>';
            }).join('');
            var gbRows = gbItems.map(function (it) {
              var ref = it && typeof it.imgRef === 'string' && it.imgRef.indexOf(XZ.IDB_PREFIX) === 0
                ? it.imgRef : '';
              return '<div class="giftbox-line">' +
                '<span class="gbl-emoji">' + XZ.shopArtHTML(it || {}, 'gbl-art') +
                (ref ? '<img class="gbl-userimg" data-gift-img="' + XZ.esc(ref) + '" alt="">' : '') + '</span>' +
                '<span class="gbl-name">' + XZ.esc((it && it.name) || '礼物') + '</span>' +
                '<span class="gbl-qty">×' + Math.max(1, Math.round((it && it.qty) || 1)) + '</span>' +
                '<span class="gbl-price">' + (it && it.fen > 0 ? XZ.rpFen(it.fen) : '心意') + '</span>' +
                '</div>';
            }).join('');
            var gbReps = (gb.reps || []).map(function (r) {
              return '<div class="gift-rep"><span class="gift-rep-who">' +
                (r.who === 'ta' ? XZ.esc(nm()) : XZ.esc(meNm() || '我')) +
                '：</span>' + XZ.esc(r.text || '') + '</div>';
            }).join('');
            items.push({ k: keyOf(m),
              h: '<div class="msg giftbox" data-mid="' + XZ.esc(m.id) + '"><div class="giftbox-card' +
                (gbPend ? ' pend' : ' opened') + '" data-giftbox="' + XZ.esc(m.id) + '">' +
                '<div class="giftbox-head"><span class="giftbox-kicker">一份礼盒</span>' +
                '<span class="giftbox-n">' + gbItems.length + ' 样</span>' +
                '<span class="giftbox-state">' + XZ.esc(gbSt) + '</span></div>' +
                '<div class="giftbox-stage">' + gbStack + '</div>' +
                '<div class="giftbox-lines">' + gbRows + '</div>' +
                '<div class="giftbox-foot"><span class="giftbox-total">' +
                ((gb.fen || 0) > 0 ? XZ.rpFen(gb.fen) : '心意') + '</span></div>' +
                '<p class="giftbox-wish">' + XZ.esc(gb.wish || '') + '</p>' +
                '<div class="giftbox-meta"><span class="giftbox-sign">' + XZ.esc(gbWho) + ' · ' + gbDay + '</span>' +
                '<span class="giftbox-seal" aria-hidden="true">' + (gbPend ? '赠' : '收') + '</span></div>' +
                (gbReps ? '<div class="gift-reps">' + gbReps + '</div>' : '') +
                '</div></div>' });
            return;
          }
          /* 外卖＝一张送到手上时还捏着的小票（2026-11-22）。
             跟礼物便笺、红包题签、问答卡匣各是一件东西：小票的语汇是**条目、合计、时刻**。
             三件东西是这张卡独有的：
               ① 状态与预计送达并排，等待过程不再铺三节点进度轨；
               ② 条目行＋合计（mono 数字、tabular-nums），备注走楷体一句；
               ③ 送到对象与落款收在卡尾，不再盖重复的「送 / 到」方印。
             全灰阶：这张卡没有「状态色」这回事，深浅与本子的印泥说话。
             卡不可点（没有领取这回事）；长按菜单照常，m.text 存店名与菜名供复制/导出。
             状态与时刻在 m.takeout 里，core 的 takeoutSettle 改它、msgKey 跟着重画。 */
          if (m.kind === 'takeout' && m.takeout) {
            var wmc = m.takeout;
            var wSt = wmc.status || 'placed';
            var wArrived = wSt === 'arrived';
            var wStTxt = wSt === 'accepted' ? '商家已接单'
              : wSt === 'onway' ? '骑手在路上'
              : wArrived ? '已送达' : '商家接单中';
            var wT = new Date(wArrived ? (wmc.arrivedAt || Date.now())
              : ((wmc.stepAt && wmc.stepAt[2]) || Date.now()));
            var wHM = ('0' + wT.getHours()).slice(-2) + ':' + ('0' + wT.getMinutes()).slice(-2);
            var wEta = wArrived ? (wHM + ' 送达') : ('约 ' + wHM + ' 送到');
            var wSign = new Date(wmc.placedAt || m.t);
            var wDay = (wSign.getMonth() + 1) + '.' + ('0' + wSign.getDate()).slice(-2);
            var wWho = m.from === 'me' ? (meNm() || '我') : nm();
            var wRows = (wmc.items || []).map(function (it) {
              var q = Math.max(1, Math.round(it.qty || 1));
              return '<div class="wm-row"><span class="wm-card-art" aria-hidden="true">' + XZ.TakeoutPanel.artHTML(it) + '</span>' +
                '<span class="wm-nm">' + XZ.esc(it.name || '一份外卖') + (it.spec ? '<small class="wm-item-spec">' + XZ.esc(it.spec) + '</small>' : '') + '</span>' +
                '<span class="wm-qt">×' + q + '</span>' +
                '<span class="wm-pr">' + XZ.rpFen((it.fen || 0) * q) + '</span></div>';
            }).join('');
            items.push({ k: keyOf(m),
              h: '<div class="msg takeout" data-mid="' + XZ.esc(m.id) + '"><div class="wm-card wm-card-a" data-motif="' + XZ.takeoutMotif(XZ.takeoutShop(wmc.shopId)) + '" style="' + XZ.TakeoutPanel.toneStyle(XZ.takeoutShop(wmc.shopId)) + '" data-st="' + wSt + '">' +
                '<div class="wm-hd wm-a-head"><span class="wm-a-bag" aria-hidden="true">' + I.takeout + '</span>' +
                '<div class="wm-a-title"><span class="wm-lbl">外卖</span><div class="wm-shop">' + XZ.esc(wmc.shop || '外卖') + '</div>' +
                '<div class="wm-eta">' + XZ.esc(wEta) + '</div>' +
                (wmc.by === 'ta' ? '<span class="wm-by">' + XZ.esc(word() + ' 请你') + '</span>' : '') + '</div>' +
                '<span class="wm-a-watermark" aria-hidden="true">' + XZ.takeoutMotifIcon(XZ.takeoutShop(wmc.shopId)) + '</span>' +
                '<span class="wm-st">' + XZ.esc(wStTxt) + '</span></div>' +
                '<div class="wm-a-body"><div class="wm-lines">' + wRows + '</div>' +
                '<div class="wm-total"><span>合计</span><b>' + XZ.rpFen(wmc.fen || 0) + '</b></div>' +
                (wmc.note ? '<p class="wm-note">' + XZ.esc(wmc.note) + '</p>' : '') +
                '<div class="wm-ft">' +
                '<span class="wm-addr">' + XZ.esc(wmc.to === 'me' ? '送到你这边' : '送到' + word() + '那边') + '</span>' +
                '<span class="wm-sign">' + XZ.esc(wWho) + ' · ' + wDay + '</span>' +
                '</div></div></div></div>' });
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
            var rpWord = word();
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
            items.push({ k: keyOf(m),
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
                (rpSide === 'out' ? '我 发出' : XZ.esc(nm()) + ' 发出') + '</span>' +
                '<span class="rp-date">' + rpDay + '</span></div>' +
                '</div></div></div>' });
            return;
          }
          /* 一起听 2026-11-26 退场：老档里残留的邀请消息降级成一行系统文字，
             不再画卡、不再有点击入口（XZ.PlInv 已随 player.js 归档）。 */
          if (m.kind === 'plinv') {
            items.push({ k: keyOf(m), h: '<div class="msg sys"><span>一起听 · ' +
              XZ.esc((m.plinv && m.plinv.name) || '') + '</span></div>' });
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
              items.push({ k: keyOf(m),
                h: '<div class="msg sys glyph-sys" data-mid="' + XZ.esc(m.id) + '" data-glyph="1"><span>' +
                XZ.esc(glPre) + '<b class="gc-em">' + XZ.glyphEmblemHTML(glObj, 15) + '</b>' +
                XZ.esc('」' + glMark) +
                '</span></div>' });
              return;
            }
            /* 旧字池老消息（m.glyph.ch 单字）：照旧一张小卡；「没控制住」那句撤掉，
               重复才补一句（空着就不画那一行，别留一块空 padding）。 */
            var glNote = gl.dup ? XZ.ta('又是一枚重复的', XZ.contactId()) : '';
            items.push({ k: keyOf(m),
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
            items.push({ k: keyOf(m),
              h: '<div class="msg box" data-mid="' + XZ.esc(m.id) + '"><div class="box-card junk-card">' +
              '<div class="box-hd"><span class="box-title">杂物</span>' +
              '<span class="box-tier">' + XZ.ta('TA 塞的') + '</span></div>' +
              '<span class="junk-em">' + XZ.esc(jk.em || '物') + '</span>' +
              '<div class="box-name">' + XZ.esc(jk.n || '不知名物件') + '</div>' +
              '<div class="box-note">' + XZ.esc(XZ.ta(jk.note || '', XZ.contactId())) + '</div>' +
              '</div></div>' });
            return;
          }
          /* 谷子卡（kind 'shop'，js/box.js 四渠道落的）：收藏票根——左图右文，
             中间一道撕口，编号由消息 id 稳定生成，不新增存档字段。
             tag／note／spec／来路与价仍走原数据，m.shop 进 msgKey。 */
          if (m.kind === 'shop' && m.shop) {
            var sk = m.shop || {};
            var srcTxt = sk.src === 'custom' ? '定制的' : (sk.src === 'online' ? '网上买的' : '店里买的');
            var stubSeed = String(m.id || sk.gid || 'shop'), stubHash = 0;
            for (var si = 0; si < stubSeed.length; si++) stubHash = ((stubHash << 5) - stubHash + stubSeed.charCodeAt(si)) | 0;
            var stubNo = ('00' + Math.abs(stubHash) % 1000).slice(-3);
            items.push({ k: keyOf(m),
              h: '<div class="msg box" data-mid="' + XZ.esc(m.id) + '"><div class="box-card junk-card shop-card shop-stub">' +
              '<div class="shop-stub-art">' + XZ.goodsArtHTML(sk, 'goods-art lg', sk.em || '物') + '</div>' +
              '<div class="shop-stub-copy"><div class="box-hd"><span class="box-title">COLLECTION · ' + stubNo + '</span>' +
              '<span class="box-tier">' + XZ.esc(XZ.ta(sk.tag || '', XZ.contactId())) + '</span></div>' +
              '<div class="box-name">' + XZ.esc(sk.n || '周边') + '</div>' +
              ((sk.spec || sk.note) ? '<div class="box-note">' + XZ.esc(
                (sk.spec ? XZ.ta(sk.spec, XZ.contactId()) : '') +
                (sk.spec && sk.note ? '——' : '') +
                (sk.note ? XZ.ta(sk.note, XZ.contactId()) : '')) + '</div>' : '') +
              '<div class="shop-src"><span>' + XZ.esc(srcTxt) + '</span><b>' +
              (sk.p > 0 ? XZ.rpFen(sk.p) : '免费') + '</b></div></div></div></div>' });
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
            items.push({ k: keyOf(m),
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
            items.push({ k: keyOf(m),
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
          var snd = (!mine && m.sender && grp()) ? m.sender : '';
          var sndName = snd ? XZ.memberName(srcCid || XZ.contactId(), snd) : '';
          /* 表情不再挂到消息行上 */
          var ava = mine
            ? '<span class="mav me" aria-label="' + XZ.esc(meNm()) + '">' + XZ.meHTML() + '</span>'
            : '<span class="mav" title="拍一拍" role="button" tabindex="0" aria-label="拍一拍">' +
              (snd ? XZ.memberFaceHTML(snd) : XZ.faceHTML()) + '</span>';
          var wrap = mine
            ? '<div class="mwrap">' + bodyOf(m) + '<span class="mt">' + XZ.hms(m.t) + '</span></div>' + ava
            : ava + '<div class="mwrap">' + (snd ? '<div class="msg-sender">' + XZ.esc(sndName) + '</div>' : '') +
              bodyOf(m) + '<span class="mt">' + XZ.hms(m.t) + '</span></div>';
          items.push({ k: keyOf(m), h: '<div class="msg ' + (mine ? 'msg-out' : 'msg-in') + '" data-mid="' + XZ.esc(m.id) + '">' + wrap + '</div>' });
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

      /* 整表重画／增量补气泡时先摘掉全页观察器再接回（core 的 XZ.domBatch 本就是
         为这种批量替换留的，之前一直没人调用）。繁體档除外：那一档靠 lang.js 的
         观察器把新落进来的字转成繁體，摘掉会让新消息停在简体，那一档仍走观察器。 */
      function massDom(fn) {
        if (XZ.lang && XZ.lang.on && XZ.lang.on()) return fn();
        if (XZ.domBatch) return XZ.domBatch(fn);
        return fn();
      }
      function paintList() {
        var list = root.querySelector('#chatList');
        if (!list) return;
        var msgs = XZ.chat().msgs;
        var visible = msgs.slice(listFrom);
        var msgKeys = visible.map(msgKey);
        var keys = listKeys(visible, msgKeys);
        /* 自己发的这条一定要看得见：哪怕刚才人在翻历史，也跟着落到最新。 */
        var last = msgs[msgs.length - 1];
        if (last && last.from === 'me' && last.id !== seenLast) { follow = true; seenLast = last.id; }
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
          /* 群里每位成员的头像都要现取：先按 id 建一次索引，
             别在成员循环里反复扫整本联系人（人一多这里就是热路径）。 */
          var byId = new Map();
          XZ.contacts().forEach(function (c) { if (c && c.id) byId.set(c.id, c); });
          grpSig = XZ.membersOf().map(function (mm) {
            var c = byId.get(mm.id);
            return mm.name + ':' + avaKey(c ? c.avatar : '');
          }).join(',');
        }
        var ctx = [
          XZ.contactId(), XZ.meName(), XZ.contactName(), XZ.taWord(),
          avaKey(XZ.contact().avatar), avaKey(XZ.meOf().avatar), grpSig
        ].join('|');
        /* 历史超过 120 条后窗口会整体前移：旧末条在新窗口里的位置决定重叠长度，
           再校验这段重叠是否连续。定位＋校验都是 O(n)，不会每发一句重扫整本聊天。 */
        var append = renderedCtx === ctx && renderedMsgKeys.length > 0 && msgKeys.length >= renderedMsgKeys.length;
        var trim = 0;
        if (append) {
          var oldLast = renderedMsgKeys[renderedMsgKeys.length - 1];
          var lastAt = msgKeys.indexOf(oldLast);
          var overlap = lastAt + 1;
          if (lastAt < 0 || overlap > renderedMsgKeys.length) {
            append = false;
          } else {
            trim = renderedMsgKeys.length - overlap;
            for (var oi = 0; oi < overlap; oi++) {
              if (renderedMsgKeys[trim + oi] !== msgKeys[oi]) { append = false; break; }
            }
          }
        }
        if (append) {
          var skipMessages = renderedMsgKeys.length - trim;
          var fresh = listItems(visible, skipMessages, msgKeys);
          var frag = document.createDocumentFragment();
          var box = document.createElement('div');
          var added = [];
          for (var n = 0; n < fresh.length; n++) {
            box.innerHTML = fresh[n].h;
            while (box.firstChild) {
              /* 只给增量补进来的新话挂入场动画（msgin，muse-views v16）：
                 整表重画不挂——不然每次重画，旧消息全跟着重播一遍。 */
              if (box.firstChild.classList) box.firstChild.classList.add('msg-in');
              added.push(box.firstChild);
              frag.appendChild(box.firstChild);
            }
          }
          if (trim > 0) {
            var firstKept = renderedMsgKeys[trim];
            var startItem = renderedKeys.indexOf(firstKept);
            var keepDay = -1;
            var firstDay = 'day:' + new Date(visible[trim].t).toDateString();
            for (var di = startItem - 1; di >= 0; di--) {
              if (renderedKeys[di] === firstDay) { keepDay = di; break; }
            }
            for (var ri = 0; ri < startItem; ri++) {
              if (ri === keepDay) continue;
              var oldNode = renderedNodes[ri];
              if (oldNode && oldNode.parentNode) oldNode.parentNode.removeChild(oldNode);
            }
            renderedNodes = keepDay >= 0
              ? [renderedNodes[keepDay]].concat(renderedNodes.slice(startItem))
              : renderedNodes.slice(startItem);
          }
          hydrateMedia(frag, true);
          massDom(function () { list.appendChild(frag); });
          renderedNodes = renderedNodes.concat(added);
          syncBubbleFx(frag);
        } else {
          /* 换人、改名、题卡落答案、消息被改：这些才值得整表重画。 */
          var rendered = listItems(visible, 0, msgKeys);
          massDom(function () {
            list.innerHTML = rendered.map(function (it) { return it.h; }).join('') + (typing ? typingHTML() : '');
          });
          renderedNodes = Array.prototype.slice.call(list.children, 0, rendered.length);
          hydrateMedia(list, false);
          syncBubbleFx(list, true);
        }
        if (append) syncTyping(list);
        renderedKeys = keys;
        renderedMsgKeys = msgKeys;
        renderedCtx = ctx;
        /* 多选态：整表重画/增量追加后把勾选标记套回新行（2026-11-30） */
        if (fwdSel.on) selSyncMarks();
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

      /* 群里的 @ 点名：先转义，再把 @名字 包一层。m.mentions 存的是稳定 id，
         显示名现取（改群内称呼、改联系人名字都跟着走）；原文一个字都不直接进 DOM。 */
      function markedText(m) {
        var s = XZ.esc(m.text == null ? '' : m.text);
        if (!XZ.isGroup() || !Array.isArray(m.mentions) || !m.mentions.length) return s;
        var names = [];
        m.mentions.forEach(function (id) {
          var nm = XZ.memberName(XZ.contactId(), id);
          if (nm && names.indexOf(nm) < 0) names.push(nm);
        });
        if (!names.length) return s;
        names.sort(function (a, b) { return b.length - a.length; });
        var pat = names.map(function (n) {
          return '@' + XZ.esc(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        }).join('|');
        try {
          return s.replace(new RegExp(pat, 'g'), function (hit) {
            return '<span class="msg-mention">' + hit + '</span>';
          });
        } catch (e) { return s; }
      }

      /* ---------- 转发卡的真正画法（2026-11-30，用户「要转发原生的」） ----------
         每条快照 it.m 是原消息的完整可画载荷：普通气泡/题卡/图片/语音走 bodyOf；
         红包、礼物、外卖、周边这类互动卡走 listItems 的原生分支（剥掉外层 .msg 壳）。
         于是转发卡里看到的就是原图与原型卡，不是「[图片]」「[红包]」文字占位。
         ⚠ 卡内按钮由 CSS 变成不可点，转发件不是原件，别让领取/拆盒误操作到源消息。 */
      var FWD_CARD_KINDS = { rp: 1, gift: 1, giftbox: 1, takeout: 1, glyph: 1, box: 1 };
      function fwdNativeBody(m) {
        if (!m) return '';
        if (!FWD_CARD_KINDS[m.kind || '']) {
          try { return bodyOf(m); } catch (e) { return ''; }
        }
        try {
          var key = msgKey(m);
          var arr = listItems([m], 0, [key], m.__srcCid || '');
          for (var i = 0; i < arr.length; i++) {
            if (arr[i].k !== key) continue;
            var h = arr[i].h || '';
            var a = h.indexOf('>'), b = h.lastIndexOf('</div>');
            return (a >= 0 && b > a) ? h.slice(a + 1, b) : '';
          }
        } catch (e) {}
        return '';
      }
      function fwdRender(f) {
        f = f || {};
        var items = (Array.isArray(f.items) ? f.items : []).filter(Boolean);
        var srcs = [];
        items.forEach(function (it) {
          if (it && it.src && srcs.indexOf(it.src) < 0) srcs.push(it.src);
        });
        var srcLine = '';
        if (f.fname) srcLine = '来自与「' + f.fname + '」的对话';
        else if (srcs.length > 1) srcLine = '来自 ' + srcs.length + ' 段对话';
        else if (srcs.length === 1) srcLine = '来自与「' + srcs[0] + '」的对话';
        var multi = srcs.length > 1;
        /* 没打开前是正常的聊天卡：只给一段提要，不把整串话摊在消息列表里 */
        var rows = items.slice(0, 3).map(function (it) {
          var who = (multi && it.src && it.src !== it.who ? it.src + ' · ' : '') + (it.who || '');
          var img = (it.img || it.inline)
            ? '<img class="fwd-thumb" alt="转发的图片"' +
              (it.img ? ' data-media="' + XZ.esc(it.img) + '"' : '') +
              (it.inline ? ' src="' + XZ.esc(it.inline) + '"' : '') + '>'
            : '';
          return '<div class="fwd-prev">' +
            (who ? '<b>' + XZ.esc(who) + '</b>' : '') +
            '<span class="fwd-prev-tx">' + XZ.esc(it.text || '') + '</span>' + img + '</div>';
        }).join('');
        var more = items.length > 3 ? '<div class="fwd-prev-more">…… 还有 ' + (items.length - 3) + ' 条</div>' : '';
        return '<div class="fwd-card' + (f.leak ? ' leak' : '') + '" data-fwd-open>' +
          '<div class="fwd-hd"><span class="fwd-k">' + (f.leak ? '转来' : '转发') + '</span>' +
          (srcLine ? '<span class="fwd-src">' + XZ.esc(srcLine) + '</span>' : '') + '</div>' +
          '<div class="fwd-prevs">' + rows + more + '</div>' +
          '<div class="fwd-ft">' + items.length + ' 条聊天记录 · 点开看完整 <span class="fwd-go">›</span></div></div>';
      }
      /* 点开＝像微信「转发聊天记录」那样给一整页：每条都按原样画（图、语音、卡），
         不是列表里的那截提要。转发件是快照，卡内按钮仍只读。 */
      /* 详情里点图片看大图：src 已 hydrate 就直接用，没 src 就按 data-media 取字节 */
      function fwdImgSrc(img) {
        var src = img && img.getAttribute ? (img.getAttribute('src') || '') : '';
        if (src) return Promise.resolve(src);
        var key = img && img.getAttribute ? (img.getAttribute('data-media') || '') : '';
        if (key && XZ.media && XZ.media.url) return XZ.media.url(key);
        return Promise.resolve('');
      }
      function openFwdLight(img) {
        fwdImgSrc(img).then(function (u) {
          if (!u) { XZ.toast('这张图已经不在本机上了。'); return; }
          var old = document.getElementById('xzFwdLight');
          if (old) old.remove();
          var d = document.createElement('div');
          d.id = 'xzFwdLight';
          d.className = 'wf-light';
          d.innerHTML = '<img alt=""><button type="button" class="wf-light-x" aria-label="关闭">×</button>';
          d.querySelector('img').src = u;
          d.addEventListener('click', function (ev) {
            if (ev.target === d || (ev.target.closest && ev.target.closest('.wf-light-x'))) d.remove();
          });
          document.body.appendChild(d);
        });
      }
      function openForwardDetail(f) {
        if (!f || !XZ.sheet) return;
        var items = (Array.isArray(f.items) ? f.items : []).filter(Boolean);
        /* 按来源会话分组：一段一个抬头（头像＋名字＋条数），下面整段跟着排。
           来源 cid 在快照 it.m.__srcCid；老档没有就用 it.src 的名字兜底。 */
        var groups = [], gidx = Object.create(null);
        items.forEach(function (it) {
          var cid = (it.m && it.m.__srcCid) || it.srcCid || f.fcid || '';
          var name = it.src || (cid && fwdSelCidAlive(cid) ? XZ.contactName(cid) : (f.fname || ''));
          var key = cid ? ('c:' + cid) : ('n:' + name);
          var g = gidx[key];
          if (!g) { g = { cid: cid, name: name, items: [] }; gidx[key] = g; groups.push(g); }
          if (!g.name && name) g.name = name;
          g.items.push(it);
        });
        var srcs = groups.length;
        var body = '<div class="fwd-detail">' +
          '<p class="fwd-detail-hd">' + (f.leak ? '转来' : '转发') + ' · ' +
          (srcs > 1 ? srcs + ' 段对话' : '来自与「' + XZ.esc(groups[0] ? (groups[0].name || '别处') : '别处') + '」的对话') +
          ' · 共 ' + items.length + ' 条</p>' +
          groups.map(function (g) {
            var ava = (g.cid && fwdSelCidAlive(g.cid))
              ? '<span class="fwd-dgroup-ava">' + XZ.faceHTML(g.cid) + '</span>' : '';
            var rows = g.items.map(function (it) {
              var native = it.m ? fwdNativeBody(it.m) : '';
              if (!native) native = '<div class="msg-bubble">' + XZ.esc(it.text || '') + '</div>';
              return '<section class="fwd-detail-row" data-from="' + XZ.esc((it.m && it.m.from) || '') + '">' +
                '<div class="fwd-detail-who">' + XZ.esc(it.who || '') + '</div>' +
                '<div class="fwd-detail-body" data-fwd-native>' + native + '</div></section>';
            }).join('');
            return '<section class="fwd-dgroup">' +
              '<div class="fwd-dgroup-hd">' + ava +
              '<b>' + XZ.esc(g.name || '另一段对话') + '</b>' +
              '<small>' + g.items.length + ' 条</small></div>' +
              rows + '</section>';
          }).join('') +
          '<p class="fwd-detail-ft">这是一份原样快照，卡片里的按钮不生效；图片可以点开看，语音可以点播</p></div>';
        var bdRef = null;
        XZ.sheet('转发记录', body, function (bd) {
          bdRef = bd;
          if (hydrateMedia) hydrateMedia(bd, false);
          /* 图片/语音在快照里仍可看/可听；领取、拆盒这类会改状态的按钮仍只读（CSS） */
          bd.addEventListener('click', function (e) {
            var v = e.target && e.target.closest ? e.target.closest('[data-voice]') : null;
            if (v && bd.contains(v)) { playVoice(v); return; }
            var img = e.target && e.target.closest ? e.target.closest('.fwd-detail-body img') : null;
            if (img && bd.contains(img)) openFwdLight(img);
          });
        }, {
          full: true,
          onClose: function () {
            if (playing && playing.el && bdRef && bdRef.contains(playing.el)) {
              try { playing.audio.pause(); } catch (e) {}
              if (playing.un) playing.un();
              playing.el.classList.remove('playing');
              playing = null;
            }
          }
        });
      }
      XZ.openForwardDetail = openForwardDetail;
      fwdRenderHook = fwdRender;

      /* 消息的正文：几种形态各有各的样子 */
      function bodyOf(m) {
        /* 转发/转来（2026-11-30）：一张纸卡，不套普通气泡 */
        if (m.kind === 'fwd' && m.fwd) return fwdHTML(m.fwd);
        /* 问问TA 的题卡：小标 ＋ 题目 ＋ 选项 ＋ 落款（未答/已答两种面） */
        if (m.kind === 'ask' && XZ.Ask) return XZ.Ask.render(m);
        if (m.kind === 'divine') {
          /* 老档 m.divine 是单张对象；2026-11-20 起一手 1~3 张，存成数组（渲染归一化两种都认）。 */
          var cards = Array.isArray(m.divine) ? m.divine.filter(Boolean) : (m.divine ? [m.divine] : []);
          /* 写下的问题（2026-11-22）落在牌卡最上面一行，没有就一点不占地方。 */
          var qline = m.q ? '<span class="dq">问 · ' + XZ.esc(m.q) + '</span>' : '';
          /* 2026-11-26 纯文字：牌面图与 dvimg: 取图整段退场。牌名牌意现查牌库，
             老消息里只有 mean 的照样读；塔罗带 u 的标一枚「逆」。 */
          function dmOf(c, rev) {
            var full = XZ.divineCardOf ? XZ.divineCardOf(c.deck || 'tarot', c.i) : null;
            if (full && XZ.divineMeaning) return XZ.divineMeaning(full, rev);
            return { kw: c.kw || c.mean || '', text: c.core || c.mean || '', rev: !!rev };
          }
          function rowOf(c) {
            var m = dmOf(c, !!c.u);
            var deckLabel = XZ.deckName ? XZ.deckName(c.deck || 'tarot') : (c.deck === 'lenormand' ? '雷诺曼' : '塔罗');
            return '<div class="dtext">' +
              '<span class="dcap">' + XZ.esc(deckLabel) + ' · ' + XZ.esc(c.en || '') + '</span>' +
              '<b>' + XZ.esc(c.name || '牌') + (m.rev ? '<em class="dv-orient">逆</em>' : '') + '</b>' +
              '<i>' + XZ.esc(m.kw) + '</i>' +
              (m.text && m.text !== m.kw ? '<small class="dcore">' + XZ.esc(m.text) + '</small>' : '') +
              '</div>';
          }
          if (cards.length > 1) {
            return '<div class="msg-bubble divine dmulti">' + qline + cards.map(function (c) {
              return '<div class="drow">' + rowOf(c) + '</div>';
            }).join('') + '</div>';
          }
          var c = cards[0] || {};
          var row = rowOf(c);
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
              '<span class="pic-txt">' + markedText(m) + '</span>' +
              grid + '</div>';
          }
          return '<div class="msg-bubble pic' + (photo ? ' photo' : '') + '">' + grid + '</div>';
        }
        if (m.kind === 'voice') {
          /* 时长是外来的一个字段（导入/老档都可能塞进字串或 NaN），
             先收成有限正数再落 DOM，别让原始值直接进 innerHTML。 */
          var dur = Number(m.dur);
          if (!isFinite(dur) || dur <= 0) dur = 1;
          return '<div class="msg-bubble voice" data-voice="' + XZ.esc(m.media || '') + '">' +
            '<span class="vplay">' + I.play + '</span>' +
            '<span class="vwave"><i></i><i></i><i></i><i></i></span>' +
            '<span class="vdur">' + XZ.esc(String(dur)) + '"</span></div>';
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
        return '<div class="msg-bubble">' + quoteHTML(m) + markedText(m) + mmSpeak + '</div>';
      }

      /* 引用小块（m.quote = { from, text, img?, inline? }）：名字渲染时现拼。
         文字给「名字：原文」，图给一枚小缩略图（言字卡同款——被引的是图片
         就直接看见那张图，不再只印「[图片]」四字）。
         跨会话（2026-11-30）：q.xcid 在时顶上多一行「来自与「X」的对话」，
         正文收进 .qx-in；其余照旧画（5 种引用样式都还认这一层）。
         ⚠ 缩略图的 data-media 走本体那条 hydrateMedia 管线取字节；q.inline
           是 file:// 兜底的 dataURL，直接当 src 用（有 src 时 hydrate 会跳过）。
         ⚠ .msg-quote 基础款是 -webkit-box + line-clamp，塞 img 会被当竖排子项撑断，
           带图这支单挂 .qimg 换 flex（css/muse-views.css）。
         老档 m.quote 只有 {from,text}、没有 img ⇒ 照旧画文字，自然兼容。 */
      /* 「多久以前」的短说法：偷看同一会话时写在来源行上。
         取不到时间（老档没 t）就写「早前」，别编一个假分钟数。 */
      function agoLabel(ms) {
        ms = Math.max(0, +ms || 0);
        if (!ms) return '早前';
        var min = Math.round(ms / 60000);
        if (min < 60) return Math.max(1, min) + ' 分钟前';
        var hr = Math.round(min / 60);
        if (hr < 24) return hr + ' 小时前';
        return Math.round(hr / 24) + ' 天前';
      }
      function quoteHTML(m) {
        if (!m.quote) return '';
        var q = m.quote;
        var who = XZ.esc(quoteWho(q));
        var img = '';
        if (q.img || q.inline) {
          img = '<img class="q-thumb" alt="引用的图片"' +
            (q.img ? ' data-media="' + XZ.esc(q.img) + '"' : '') +
            (q.inline ? ' src="' + XZ.esc(q.inline) + '"' : '') + '>';
        }
        /* 偷看同一会话（2026-11-30）：来源行点明「翻到了什么时候」，
           撤回的那句写「你撤回的那句」——这是单联系人也成立的「被看见」。 */
        if (q.recall || q.tago) {
          var srcLine = q.recall ? '你撤回的那句' : ('翻到了你' + agoLabel(q.tago) + '说的');
          return '<div class="msg-quote xchat' + (img ? ' qimg' : '') + '">' +
            '<span class="qx-src">' + XZ.esc(srcLine) + '</span>' +
            '<span class="qx-in">' + who + '：' + (img || XZ.esc(q.text || '')) + '</span></div>';
        }
        if (q.xcid) {
          var xname = XZ.contact(q.xcid) ? XZ.contactName(q.xcid) : (q.xname || '');
          return '<div class="msg-quote xchat' + (img ? ' qimg' : '') + '">' +
            '<span class="qx-src">来自与「' + XZ.esc(xname || '别处') + '」的对话</span>' +
            '<span class="qx-in">' + who + '：' + (img || XZ.esc(q.text || '')) + '</span></div>';
        }
        if (img) return '<div class="msg-quote qimg">' + who + '：' + img + '</div>';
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
            img.addEventListener('load', function () {
              if (!img.isConnected) return;
              img.classList.add('arrive');
            }, { once: true });
            /* 地址拿到了但解不开（字节坏了）：同样给话，别留一张灰图。 */
            img.addEventListener('error', function () { markImgMissing(img); }, { once: true });
            img.setAttribute('src', u);
          }).catch(function () { markImgMissing(img); });
        });
        /* 占卜牌面 2026-11-26 起纯文字，原先按 dvimg: 取图那一段已退场；
           老消息里即使还留着 <img data-dvart> 也不再 hydrate，让它静静收着。 */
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
        /* 礼物卡／礼盒卡：点击都在 wireGiftCard 里接——只有待领的才有动作 */
        list.querySelectorAll('[data-gift],[data-giftbox]').forEach(function (card) {
          if (card.getAttribute('data-wired')) return;
          card.setAttribute('data-wired', '1');
          wireGiftCard(card);
        });
      }

      /* ---------- 红包卡上的两种手势 ----------
         点一下＝领（只认 TA 发的、还没领的）；长按 550ms＝退回（确认后钱退给 TA）。
         我发的未领卡点了只提醒一句，不做任何事——领取是 TA 的事，定时器会来。 */
      /* 红包长按 550ms＝退回；收尾统一走 XZ.holdPress（置旗→松手→cancel 回滚）。 */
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
        XZ.holdPress(card, {
          ms: 550,
          hit: function () {
            var m = rpMsgById(id);
            return (m && m.rp && m.from !== 'me' && (m.rp.status || 'pending') === 'pending')
              ? { id: id } : null;
          },
          fire: function () {
            var m = rpMsgById(id);
            if (!m || !m.rp || m.from === 'me' || (m.rp.status || 'pending') !== 'pending') return;
            XZ.confirm({ title: '退回这个红包？', body: XZ.rpFen(m.rp.fen) + ' 会退回 ' + XZ.contactName() + ' 的余额。', ok: '退回' })
              .then(function (yes) { if (yes) rpReturn(rpMsgById(id)); });
          }
        });
        card.addEventListener('click', function () {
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
        var id = card.getAttribute('data-gift') || card.getAttribute('data-giftbox') || '';
        /* 礼盒里每件都可能有自己的上传图，逐个回填（单件卡只有一枚）。 */
        card.querySelectorAll('img[data-gift-img]').forEach(function (img) {
          img.loading = 'lazy';
          img.decoding = 'async';
          XZ.shopImgGet(img.getAttribute('data-gift-img')).then(function (src) {
            if (!src) { img.classList.add('is-missing'); return; }
            if (!card.isConnected) return;
            img.addEventListener('load', function () {
              if (!card.isConnected) return;
              if (img.parentNode) img.parentNode.classList.add('has-img');
              if (card.classList.contains('gift-card')) card.classList.add('has-img');
              img.classList.add('arrive');
            }, { once: true });
            img.addEventListener('error', function () { img.classList.add('is-missing'); }, { once: true });
            img.src = src;
          }).catch(function () { img.classList.add('is-missing'); });
        });
        card.addEventListener('click', function () {
          var m = rpMsgById(id);
          var p = XZ.giftPayload(m);
          if (!p || (p.status || 'received') !== 'pending') return;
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
        else {
          /* 本体在 view-profile.js（2026-11-27 起按需加载）：第一次点抽字卡才取那一份，
             取回来再挂进这口壳；面板这期间已经展开，不让人对着空壳等。 */
          var pr = XZ.preloadRoute && XZ.preloadRoute('profile');
          if (pr && pr.then) pr.then(function () {
            if (p.isConnected && !p.hidden && XZ.cdPaneMount) XZ.cdPaneMount(p, XZ.contactId());
          }).catch(function () {});
        }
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

        /* 真图的地址要从本机取回来；本机字节不在了别留一只空框（2026-11-30）。 */
        function markStkMissing(img) {
          var btn = img.parentNode;
          if (btn && btn.classList) btn.classList.add('is-missing');
        }
        p.querySelectorAll('img[data-ref]').forEach(function (img) {
          var ref = img.getAttribute('data-ref');
          if (!ref) return;
          if (/^(data:|https?:)/i.test(ref)) { img.src = ref; return; }
          if (ref.indexOf(XZ.IDB_PREFIX) === 0) {
            XZ.media.url(ref.slice(XZ.IDB_PREFIX.length)).then(function (u) {
              if (u) img.src = u; else markStkMissing(img);
            }).catch(function () { markStkMissing(img); });
          } else markStkMissing(img);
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
        var sentMsg = XZ.push('me', '', hasKey
          ? { kind: 'image', imgKind: k, media: ref.slice(XZ.IDB_PREFIX.length) }
          : { kind: 'image', imgKind: k, media: '', inline: ref });
        XZ.touch();
        /* 只收钥匙不 collect 内联 dataURL：那种卡塞进架子＝把一张大图钉进 localStorage。
           面板里的卡都是 idb: 钥匙（导入时就落库了），走不到这一支。 */
        if (hasKey) collectMine(cat || (k === 'sticker' ? '表情包' : '图片'), ref, book);
        reply({ cid: XZ.contactId(), trigger: sentMsg });
      }

      function sendSticker(t, cat, book) {
        if (!t) return;
        hidePanels(); /* 先收面板再落消息（sendPic 同口径） */
        var sentSticker = XZ.push('me', t, { kind: 'sticker', sticker: t });
        XZ.touch();
        collectMine(cat, t, book);
        reply({ cid: XZ.contactId(), trigger: sentSticker });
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
            if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); doPoke(inp.value.trim()); }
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
        var sentPoke = XZ.push('me', a, { kind: 'poke', pokeWho: who });
        XZ.touch();
        reply(who ? { sender: who, trigger: sentPoke } : { trigger: sentPoke });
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
      /* IDB 里那枚地址是外来数据（导入的档／被改过的记录都能塞任意字串），
         不能拼进 src 就完事——只放行 data:image 的 base64、blob: 与同源 http(s)，
         其余给空 src（坏图退化成一张空框，不拿整页当它的执行现场）。 */
      function coverSrc(u) {
        if (typeof u !== 'string') return '';
        var s = u.trim();
        if (/^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+$/i.test(s)) return XZ.esc(s);
        if (/^blob:/i.test(s)) return XZ.esc(s);
        var m = /^(https?:\/\/)([^/?#]+)([/?#].*)?$/i.exec(s);
        if (m && (m[1] + m[2]).toLowerCase() === (location.protocol + '//' + location.host).toLowerCase()) {
          return XZ.esc(s);
        }
        return '';
      }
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
              return '<span class="rp-covthumb"><img src="' + coverSrc(o.u) + '" alt="">' +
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
        /* 2026-11-29 全站查同类：金额框每敲一位就换上方那行大写/合计，
           包 keepCaret；组词/粘贴收尾再补一次。 */
        var rpAmtEl = p.querySelector('#rpAmt');
        rpAmtEl.addEventListener('input', function (e) {
          var run = function () { clearSel(); paintAmt(); };
          if (XZ.keepCaret) XZ.keepCaret(rpAmtEl, run, e.isComposing);
          else if (!e.isComposing) run();
        });
        rpAmtEl.addEventListener('compositionend', function () { clearSel(); paintAmt(); });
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
        /* 红包与外卖共用**这位联系人**那本账（settings.rpWalletByCid[cid]），
           全站只叫「余额」（2026-11-18 用户定的）。
           2026-11-29：商场面板那行余额连带「点这里申请」已按用户口径删掉，
           这里不再刷它；账本身没变，申请余额仍从红包／外卖面板进。 */
        var cid = XZ.contactId();
        var w = XZ.rpWallet(cid);
        /* 红包页把两笔数字挑出来走 mono；屏上文字一字未改（量具按 textContent 认）。 */
        var html = '余额 <b>' + XZ.rpFen(w.my) + '</b> · ' + XZ.esc(XZ.contactName(cid)) +
          '的余额 <b>' + XZ.rpFen(w.ta) + '</b> · 点这里申请';
        var p = root.querySelector('#rpPanel');
        var el = p && p.querySelector('.rp-balance');
        if (el) el.innerHTML = html;
        /* 外卖面板同一本余额：下单前先让人看见还剩多少（跟礼物同一条口径）。 */
        p = root.querySelector('#takeoutPanel');
        el = p && p.querySelector('.rp-balance');
        if (el) el.textContent = '余额 ' + XZ.TakeoutPanel.moneyShort(w.my) + ' · ' + XZ.contactName(cid) +
          '的余额 ' + XZ.TakeoutPanel.moneyShort(w.ta) + ' · 申请余额';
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
        if (!XZ.permOn('rpAuto', cid)) return;
        var cfg = XZ.rpAutoCfg(cid);
        if (cfg.pct <= 0) return;
        var cnt = XZ.rpDaily(cid);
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

      var giftCtl = XZ.GiftPanel.create(root.querySelector('#giftPanel'), {
        close: hidePanels,
        reveal: revealPanel,
        nav: function (on) { markNav('gift', on); },
        bottom: bottom,
        full: function (state) { XZ._giftPageState = state; XZ.go('shop'); }
      });

      var wmCtl = XZ.TakeoutPanel.create(root.querySelector('#takeoutPanel'), {
        root: root, bottom: bottom, markNav: markNav, hidePanels: hidePanels,
        revealPanel: revealPanel, paintRpBalance: paintRpBalance,
        openRpEdit: openRpEdit, hydrateMedia: hydrateMedia
      });
      function toggleTakeout() { wmCtl.open(); }

      /* ---------- 外卖控制器已提升到文件级 XZ.TakeoutPanel（聊天面板与 #/takeout 共用） ----------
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
        room.addEventListener('scroll', onScroll, { passive: true });
        if (typeof ResizeObserver !== 'undefined') {
          resizeWatch = new ResizeObserver(function () {
            if (!follow || resizeFrame) return;
            resizeFrame = requestAnimationFrame(function () {
              resizeFrame = 0;
              if (follow) bottomNow();
            });
          });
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

      function topAdjReadout(v) { return v === XZ.cxTopDefault() ? '默认' : (v > 0 ? '+' : '') + v + 'px'; }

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
          '<input type="range" min="-20" max="160" step="1" value="' + cur + '" aria-label="顶栏上下位置">' +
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
          if (act === 'adj-reset') { var d = XZ.cxTopDefault(); XZ.cxTopShiftSet(d); topAdjSync(d); }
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
      /* 非头像那枚（.cx-fab）长按 500ms 进顶栏调整态：跟头像同一条铁律——
         计时到只置旗，等松手才加 DOM。pointercancel＝系统抢走，不进。 */
      function armTopAdj() {
        var up = function () {
          window.removeEventListener('pointerup', up, true);
          window.removeEventListener('pointercancel', cancel, true);
          openTopAdj();
          if (XZ.haptic) XZ.haptic(8);
        };
        var cancel = function () {
          window.removeEventListener('pointerup', up, true);
          window.removeEventListener('pointercancel', cancel, true);
          topPressed = false;
        };
        window.addEventListener('pointerup', up, true);
        window.addEventListener('pointercancel', cancel, true);
      }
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
              armTopAdj();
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

      /* 天气／背景音小牌（2026-11-28）：聊天页唯一一处「在播」可视化。
         ⚠ 2026-11-28 用户圈图「圈起来的地方不该显示天气」：牌面只写音色变体，
         不再把「雪／雾／雨…」那截天气名摆出来——天气仍决定音色与亮灭，只是不落字。
         ⚠ 只读 ambient.probe()/sample()；settings 一个字不碰。
         点一下＝ambient.step()（雪族＝踩雪 granular 短音，其余族＝同族轻短音）＋一团雪雾。 */
      var wxChip = root.querySelector('#cxWxChip');
      var wxName = root.querySelector('#cwcName');
      var wxBars = wxChip ? wxChip.querySelectorAll('.cwc-w i') : [];
      var wxFrame = 0, wxLast = 0, wxStepTimer = 0;
      var wlpT = 0, wlpFired = false, wxShownMin = -1;
      function wlpStop() { if (wlpT) { clearTimeout(wlpT); wlpT = 0; } }
      function wxChipLabel(p, w) {
        /* v156（2026-11-28，用户口径「天气文字跟着背景天气显示」）：
           非场景时念**当前天气档位名**（下雨／下雪／薄雾…，XZ.WX_NAME 与天气面板/底栏同源），
           切档走 xz:weather → paintWxChip 当场跟着换；不再念音色变体名（听着「近一些的雨」、
           外面却下着雪，对不上）。场景模式仍念场景名（海边／林间），不然听着海边写着下雨。 */
        var wxn = (XZ.WX_NAME && w) ? XZ.WX_NAME[w] : '';
        var txt = p && p.scene ? (p.sceneName || '场景环境音') : (wxn || '背景音');
        /* 睡眠定时开着时把剩余分钟挂在后面（2026-11-28 晚）：不进面板也知道还剩多久。 */
        var leftMin = p && p.sleepLeftMs ? Math.max(1, Math.ceil(p.sleepLeftMs / 60000)) : 0;
        if (leftMin) txt += ' · 还有 ' + leftMin + ' 分';
        return txt;
      }
      function paintWxChip() {
        if (!wxChip) return;
        var p = (XZ.sound && XZ.sound.ambient) ? XZ.sound.ambient.probe() : null;
        /* 公开读口叫 weather()（XZ.season === XZ.weather），不是 current()。 */
        var w = (XZ.weather && XZ.weather.weather) ? XZ.weather.weather() : 'none';
        var live = !!(p && p.active);
        /* 场景音跟天气无关：天气停在「停」也不该把还在播的场景小牌藏掉。 */
        wxChip.hidden = !p || (w === 'none' && !p.scene) || (XZ.cxHeroHide && XZ.cxHeroHide());
        wxChip.classList.toggle('is-live', live);
        if (wxName) wxName.textContent = wxChipLabel(p, w);
        wxShownMin = p && p.sleepLeftMs ? Math.max(1, Math.ceil(p.sleepLeftMs / 60000)) : 0;
        wxChip.setAttribute('aria-label', live ? '天气与背景音在播，点一下听一声，长按换一种' : '天气与背景音已停');
        /* 关掉总闸时明说「点一下不响」——用户报过「天气只能调音量、关不掉」，
           这里让他一眼看出这枚小牌也归那枚开关管。 */
        wxChip.title = live ? '点一下听一声 · 长按换一种'
          : ((p && p.on === false) ? '天气声音已关，点一下不响' : '背景音停了');
        /* v157：停了收成一条贴底的线，不再三根缩成 2×1.6px 的点——
           那三点跟省略号「…」一模一样，被读成「薄雾…字没显示全」（用户 2026-11-28 报）。 */
        if (!live) for (var i = 0; i < wxBars.length; i++) wxBars[i].style.transform = 'scaleY(.06)';
        /* 停了／藏了就别空转 rAF；再开时这一支把它请回来（后台由浏览器自己节流）。 */
        if (!wxChip.hidden && live && !wxFrame && XZ.sound && XZ.sound.ambient && XZ.sound.ambient.sample)
          wxFrame = requestAnimationFrame(wxTick);
      }
      function wxTick(ts) {
        wxFrame = 0;
        if (!wxChip || !wxChip.isConnected) return;
        if (wxChip.hidden || !wxChip.classList.contains('is-live')) return;
        if (document.hidden) { wxFrame = requestAnimationFrame(wxTick); return; }
        if (!wxLast || ts - wxLast >= 160) {
          wxLast = ts;
          var s = XZ.sound.ambient.sample();
          var v = Math.max(0, Math.min(1, s.rms * 22));
          for (var i = 0; i < wxBars.length; i++) {
            /* v157：静止也留 .3/.62/.42 的高低差——一眼是电平条，不是省略号三点。
               有声时在这个底上叠 rms（上限 1，不冒出格）。 */
            var base = [.3, .62, .42][i] || .42;
            var s2 = Math.min(1, base + v * (.55 + (i === 1 ? .45 : .15)));
            wxBars[i].style.transform = 'scaleY(' + s2.toFixed(3) + ')';
          }
          /* 睡眠倒计时：只在分钟数变的时候动一次 DOM，不每帧刷字。 */
          if (XZ.sound.ambient.sleep && wxName) {
            var sl = XZ.sound.ambient.sleep();
            var leftMin = sl.leftMs ? Math.max(1, Math.ceil(sl.leftMs / 60000)) : 0;
            if (leftMin !== wxShownMin) {
              wxShownMin = leftMin;
              var w2 = (XZ.weather && XZ.weather.weather) ? XZ.weather.weather() : 'none';
              wxName.textContent = wxChipLabel(XZ.sound.ambient.probe(), w2);
            }
          }
        }
        wxFrame = requestAnimationFrame(wxTick);
      }
      if (wxChip) {
        /* 长按 500ms＝同档换一声（跟长按头像开精神体、长按免打扰钮同一族手势）；
           短按仍是踩雪／同族短音。长按出过声后跟来的那一下 click 由 wlpFired 吞掉；
           触屏长按冒的原生菜单一律挡住，不双开。 */
        wxChip.addEventListener('pointerdown', function () {
          wlpFired = false; wlpStop();
          wlpT = setTimeout(function () {
            wlpT = 0; wlpFired = true;
            if (!XZ.sound || !XZ.sound.ambient) return;
            var amb = XZ.sound.ambient, q = amb.probe();
            /* 场景在播时长按＝换下一个地方（含「跟着天气」）；否则仍是换这一档的下一种。 */
            var n = (q && q.scene && amb.nextScene) ? amb.nextScene() : amb.nextVariant();
            if (!n) return;
            paintWxChip();
            XZ.toast(q && q.scene ? ('换成' + n + '了。') : ('这档换成' + n + '了。'));
          }, 500);
        });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (t) { wxChip.addEventListener(t, wlpStop); });
        wxChip.addEventListener('contextmenu', function (e) {
          e.preventDefault();   /* 触屏长按冒的原生菜单挡住（免打扰钮同款） */
        });
        wxChip.addEventListener('click', function () {
          if (wlpFired) { wlpFired = false; return; }   /* 长按后跟来的那一下 click：吞 */
          if (XZ.sound && XZ.sound.ambient) XZ.sound.ambient.step();
          wxChip.classList.remove('is-step');
          void wxChip.offsetWidth;
          wxChip.classList.add('is-step');
          if (wxStepTimer) clearTimeout(wxStepTimer);
          wxStepTimer = setTimeout(function () { wxChip.classList.remove('is-step'); }, 380);
        });
      }
      XZ.cxWxChipPaint = paintWxChip;
      paintWxChip();
      function onWx() { paintWxChip(); }
      document.addEventListener('xz:weather', onWx);
      document.addEventListener('xz:mute', onWx);
      document.addEventListener('xz:wx-sleep', onWx);
      document.addEventListener('xz:wx-scene', onWx);

      /* 出口与跨页旗子：聊天美化「去调一调」从别的页来时置旗，mount 接着开 */
      XZ.cxTopAdjust = openTopAdj;
      if (XZ.pendingTopAdj) { XZ.pendingTopAdj = ''; openTopAdj(); }

      /* 搜索聊天记录点结果后落到的消息（app.js 的 XZ.openChatSearch 调它）。
         同页直调；从别的页来时先置 pendingCxFocus 旗子，mount 记到这一刻补上
         ——等这一帧的贴底与首画都落定再滚，量出来的位置才是最终布局。
         pending 里带 nav（命中清单）时一并还原「上一条/下一条」小条。 */
      XZ.cxFocusMsg = focusMsg;
      /* 横滑开抽屉前要收掉底栏面板（与顶栏三横线按钮同一口径）；离开聊天页摘掉。 */
      XZ.cxHidePanels = hidePanels;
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

      /* 小框回话（2026-11-28）：APK 通知栏「回一句」、悬浮小窗、长按图标「回一句」
         都落到这里。跟 send() 同一套收尾（落库、轻震、存档、回复、自动送礼），
         但不读输入框、不带附件——那两样只有人真的站在这一页时才成立。
         core 的 XZ.quickSay/quickPoke 先判这口在不在，不在才走「先落库 + cxReplyAt 补钟」。 */
      XZ.cxQuickSay = function (text, opId, quote) {
        var t = String(text == null ? '' : text).trim();
        if (!t) return false;
        var sendCid = XZ.contactId();
        var added = XZ.quickPush ? XZ.quickPush(sendCid, opId, t, quote ? { quote: quote } : null) : (XZ.push('me', t, quote ? { quote: quote } : null, sendCid), true);
        if (added) {
          if (XZ.haptic) XZ.haptic(8);
          XZ.touch();
          reply({ cid: sendCid });
          setTimeout(function () { XZ.giftAutoTry(sendCid); }, 2500);
        }
        return true;
      };
      XZ.cxQuickPoke = function (opId) {
        var sendCid = XZ.contactId();
        var action = (XZ.pokePick && XZ.pokePick()) || '';
        var added = XZ.quickPush ? XZ.quickPush(sendCid, opId, action, { kind: 'poke' }) : (XZ.push('me', action, { kind: 'poke' }, sendCid), true);
        if (added) {
          hidePanels();
          XZ.touch();
          reply(true);
        }
        return true;
      };
      /* 小框里的图 / 语音：跟上面 send 的图片支、录音回调落同一副消息格式，
         只是入口换成原生的 dataURL（WebView 那头已经压到 6MB 内）。 */
      XZ.cxQuickImage = function (dataUrl, opId) {
        var sendCid = XZ.contactId();
        return XZ.media.putData(dataUrl).then(function (r) {
          var added = XZ.quickPush ? XZ.quickPush(sendCid, opId, '', { kind: 'image', imgKind: 'image',
            media: (r && r.key) || '', inline: (r && r.inline) || '' }) : (XZ.push('me', '', { kind: 'image', imgKind: 'image',
            media: (r && r.key) || '', inline: (r && r.inline) || '' }, sendCid), true);
          XZ.touch();
          if (added) reply({ cid: sendCid });
        });
      };
      XZ.cxQuickVoice = function (o, opId) {
        var sendCid = XZ.contactId();
        return fetch(String((o && o.data) || '')).then(function (r) { return r.blob(); }).then(function (blob) {
          return XZ.media.put(XZ.media.keyOf('voice'), blob).then(function (key) {
            var added = XZ.quickPush ? XZ.quickPush(sendCid, opId, '', { kind: 'voice', media: key, dur: (o && o.dur) || 1 })
              : (XZ.push('me', '', { kind: 'voice', media: key, dur: (o && o.dur) || 1 }, sendCid), true);
            XZ.touch();
            if (added) reply({ cid: sendCid, fast: true });
          });
        });
      };
      /* 长按桌面图标「回一句」：进聊天页后把光标放进输入框（视图自己等挂载，原生不排死等）。 */
      XZ.cxFocusInput = function () {
        var inp = root.querySelector('#cxInput');
        if (!inp) return false;
        try { inp.focus(); } catch (e) {}
        return true;
      };

      function onSkin() { syncBubbleFx(root.querySelector('#chatList'), true); }
      document.addEventListener('xz:skin', onSkin);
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
      /* 多选态（2026-11-30）：从别的页面/刷新回来时接着上次勾；
         先在真实消息里核一遍（删过/清过的摘掉），再把条与标记接回来。 */
      if (fwdSel.on) {
        fwdSelPrune();
        fwdSelSave();
        if (!fwdSel.items.length) fwdSel.on = false;
      }
      if (fwdSel.on) {
        var selCx = selRootEl();
        if (selCx) selCx.classList.add('sel-mode');
        selSyncMarks();
      }
      selPaintBar();
      if (XZ.markChatSeen) XZ.markChatSeen(XZ.contactId());
      else XZ.markSeen('chuanxun');
      /* 聊天页常亮（2026-11-28，APK）：开关在设置页「聊天时屏幕常亮」。 */
      if (XZ.apkKeepOn) { try { XZ.apkKeepOn(true); } catch (e) {} }
      /* 小框回话的补钟（2026-11-28）：人在别的页时从通知栏回的那几句，落库时
         记了 cxReplyAt——进聊天页当场接回来（XZ.cxReplay 幂等：没钟/在掷就空手，
         在掷时留钟等下一拍）。三拍兜住「上一轮还没 settle」的窗口。 */
      if (XZ.cxReplay) {
        try { XZ.cxReplay(); } catch (e) {}
        setTimeout(function () { if (XZ.cxReplay) { try { XZ.cxReplay(); } catch (e) {} } }, 1500);
        setTimeout(function () { if (XZ.cxReplay) { try { XZ.cxReplay(); } catch (e) {} } }, 3200);
      }
      /* 上次没答完的题：进来就补（刷新、切页、退回前台回来都走这一发） */
      if (XZ.Ask) setTimeout(function () { XZ.Ask.sweep(); }, 0);
      /* 落到这一位的聊天页：TA 可能当场把最新那封未读信摊开（言字卡 mbMaybePushOpen）。
         等骨架与贴底落定再掷，先亮信纸、底下还在翻页会像卡住。 */
      if (XZ.maybePushLetter) setTimeout(function () { XZ.maybePushLetter(); }, 1800);

      return function () {
        if (giftCtl) giftCtl.destroy();
        document.removeEventListener('xz:data', onData);
        document.removeEventListener('visibilitychange', onVisible);
        /* 离开聊天页：常亮交回系统。 */
        if (XZ.apkKeepOn) { try { XZ.apkKeepOn(false); } catch (e) {} }
        document.removeEventListener('xz:skin', onSkin);
        document.removeEventListener('xz:panel-hidden', onPanelHidden);
        if (resizeWatch) resizeWatch.disconnect();
        if (bubbleWatch) bubbleWatch.disconnect();
        bubbleFx = false;
        if (bubbleFxEl) bubbleFxEl.classList.remove('xz-bubble-fx');
        bubbleFxEl = null;
        if (room) room.removeEventListener('scroll', onScroll);
        if (scrollFrame) cancelAnimationFrame(scrollFrame);
        if (resizeFrame) cancelAnimationFrame(resizeFrame);
        inlineSigs.clear();
        inlineSigChars = 0;
        if (recTimer) clearInterval(recTimer);
        if (wmTimer) clearInterval(wmTimer);
        XZ.media.cancelRecord();
        /* 长按菜单挂在 body 上（fixed 定位），换页时得自己收走 */
        closeMsgMenu();
        clearMenuPress();
        if (menuHold) { menuHold(); menuHold = null; }
        /* 顶栏通话菜单：document 上挂了「点外面」与 Esc 两枚监听，换页一并摘 */
        closeCallMenu();
        /* 调整态的滑杆条同样挂 body；出口与长按计时一并清干净 */
        closeTopAdj();
        clearTopPress();
        closePanAdj();
        closeBarMenu();
        clearBarPress();
        XZ.cxTopAdjust = null;
        findNav = null;
        XZ.cxFocusMsg = null;
        XZ.cxHidePanels = null;
        XZ.cxQuote = null;
        XZ.cxTyping = null;
        XZ.cxSetQuotePayload = null;
        XZ.cxPendingQuote = null;
        fwdRenderHook = null;   /* 转发卡的原生渲染器只在这一页挂载期间有效 */
        XZ.openForwardDetail = null;
        /* 多选（2026-11-30）：离开聊天页**不清**账（sessionStorage 接着保存），
           只把 DOM 出口摘掉；回来照旧接着勾，取消/转发完成才清。 */
        fwdSelPrune();
        fwdSelSave();
        selExitFn = null;
        XZ.cxQuickSay = null;
        XZ.cxQuickPoke = null;
        XZ.cxQuickImage = null;
        XZ.cxQuickVoice = null;
        XZ.cxFocusInput = null;
        /* 天气小牌的三条 document 监听与 rAF／两个计时器：换页一并摘，别指向旧 root。 */
        document.removeEventListener('xz:weather', onWx);
        document.removeEventListener('xz:mute', onWx);
        document.removeEventListener('xz:wx-sleep', onWx);
        document.removeEventListener('xz:wx-scene', onWx);
        if (wxFrame) cancelAnimationFrame(wxFrame);
        if (wxStepTimer) clearTimeout(wxStepTimer);
        wlpStop();
        if (XZ.cxWxChipPaint) XZ.cxWxChipPaint = null;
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
    /* 半屏舞台重挂聊天页时要回来；只有真正的悬浮小框不重挂舞台。 */
    if (!sess || sess.view === 'mini') return;
    if (sess.st === 'connected' && sess.video && sess.stageInit) sess.stageInit();
  };

  /* 量具口：现在有没有通话、是什么态 */
  XZ.callState = function () {
    return sess ? {
      state: sess.st, cid: sess.cid, video: !!sess.video,
      incoming: !!sess.incoming, id: sess.rec ? sess.rec.id : '',
      view: sess.view || 'full', mini: sess.view === 'mini'
    } : null;
  };

  /* ---------- 系统级通话悬浮小窗（APK 专属）----------
     网页那枚 .call-mini 只在 App 内飘；这一套把通话状态交给原生挂到 WindowManager，
     App 退到后台/切到别的 App 也还在、点得动。规则三条：
       ① 只在 document.hidden（App 不在前台）时落窗——前台仍用网页那枚小卡，
          两套不同时亮；回前台当场收窗（visibilitychange）。
       ② 状态与静态信息（名字/头像/接通时刻）从这一通的会话里取，不进存档桶。
       ③ 点击一律回传网页既有判定（answer/reject/hangup/restore）——判定与账本
          只留一份，原生不抄第二套。浏览器/没授权的 APK 整段空转。 */
  var floatMeta = null;           /* { name, avatar, startAt }，openSession 起、close 收 */
  var floatActionHandler = null;  /* 会话闭包接回传用 */
  function floatPayload() {
    var cs = XZ.callState && XZ.callState();
    var st = cs && cs.state;
    if (!cs || !floatMeta || (st !== 'connected' && st !== 'calling' && st !== 'incoming')) return null;
    var theme = (XZ.data && XZ.data.settings && XZ.data.settings.theme) || 'glass';
    return {
      state: st,
      name: floatMeta.name || 'TA',
      video: !!cs.video,
      startAt: floatMeta.startAt || 0,
      avatar: floatMeta.avatar || '',
      night: theme === 'night',
      /* 外貌三档在网页折好再交给原生（follow 现读这一通的档位）：
         deco＝按钮收起点一下才浮出，bubble＝先只留头像，classic＝按钮常显。 */
      style: (XZ.callFloatVisual ? XZ.callFloatVisual(cs.cid) : 'classic')
    };
  }
  function syncFloat() {
    var nat = XZ.native;
    if (!nat || !nat.floatAvailable) return;
    /* 开关关掉或权限没给：收窗。权限提示由设置页负责，不在这里强行跳系统设置。 */
    if (XZ.apkCallFloatOn && !XZ.apkCallFloatOn()) { if (nat.floatHide) nat.floatHide(); return; }
    if (nat.floatPerm && !nat.floatPerm()) { if (nat.floatHide) nat.floatHide(); return; }
    var p = floatPayload();
    /* 前台、没通话：收窗（幂等，没窗也无害） */
    if (!p || !document.hidden) { if (nat.floatHide) nat.floatHide(); return; }
    if (nat.floatSync) nat.floatSync(p);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) syncFloat();
    else if (XZ.native && XZ.native.floatHide) XZ.native.floatHide();
  });
  /* 设置页打开通话小窗时，如果人正在别的应用里，就地补显示，不用等下一次状态变化。 */
  document.addEventListener('xz:callfloat', syncFloat);
  /* 原生小窗点按钮 → 拉回 App → 这里转给会话闭包那套判定 */
  XZ.callFloatAction = function (action) {
    var h = floatActionHandler;
    if (!h) return false;
    try { h(action); return true; } catch (e) { return false; }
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
  /* kind＝'voice' | 'video'；member 只在群通话里传（选中的那位成员 id）。
     老调用（量具、快捷键）不传 member，行为与从前一模一样。 */
  function openCall(kind, member) {
    /* 收起来了还点话筒：把这通电话叫回来，而不是什么都不发生。 */
    if (restoreLive) { restoreLive(); return; }
    if (liveOv) return;
    startCall(kind === 'video' ? 'video' : 'voice', member);
  }
  XZ.openCall = openCall;

  function startCall(kind, member) {
    if (liveOv || sess) return;
    if (XZ.callFloatPermNote) XZ.callFloatPermNote();
    openSession({ cid: XZ.contactId(), video: kind === 'video', member: member || '' });
  }

  /* 这一通：主叫（startCall）与来电（XZ.callTick 到点）走同一副骨架。
     opts = { cid, video, incoming }；账照旧开拨那一刻就落（XZ.callOpen），
     结局与时长收尾回填（XZ.callEnd），TA 的话随说随记进 rec.lines。 */
  function openSession(opts) {
    var video = !!opts.video;
    var incoming = !!opts.incoming;
    var resumed = !!opts.resume;   /* 刷新接回的那一通：账已存在、直接进接通态 */
    var cid = opts.cid || XZ.contactId();
    /* 群通话（2026-11-26）：账仍记在群这本上，对面那一位单独记一笔 member；
       名字、头像、音色、机制参数都按他取，不拿群名去称呼一个人。 */
    var member = opts.member || (opts.resume && opts.resume.member) || '';
    if (member && !XZ.liveMembers(cid).some(function (mm) { return mm.id === member; })) member = '';
    var name = (member && XZ.memberName(cid, member)) || XZ.contactName(cid) || 'TA';
    var face = member ? XZ.memberFaceHTML(member) : XZ.faceHTML();
    var c = XZ.callCfg(member || cid);   /* 按人各一本：这一通吃谁的账（合并视图） */
    /* 通话落账（言字卡 callOpen 同口径）：开拨那一刻就把这一通记进 data.calls，
       结局与时长在结束那一刻回填（XZ.callEnd），TA 说的话随说随记进 rec.lines。
       刷新接回的那一通用回**同一本账**（opts.resume＝找到的那条记录），不新开。 */
    var rec = resumed ? opts.resume : XZ.callOpen(cid, video ? 'video' : 'voice', member || undefined);
    var resumeIncoming = !!(resumed && incoming && !Number(rec.connAt));
    if (incoming && !resumed) { rec.incoming = true; XZ.save(); }
    /* 视频的「对面镜头」：整页背景用用户给这一位传的那张聊天的图，
       镜头里是 TA 的头像——场景归背景、人归镜头，两边不重复。
       没传场景图，背景就只剩雾蓝那点光，不硬凑一张风景照。 */
    var pic = (XZ.pics && XZ.pics().chuanxun) || '';
    var app = document.getElementById('app');

    var ov = document.createElement('div');
    ov.className = 'call-ov';
    ov.dataset.kind = video ? 'video' : 'voice';
    ov.dataset.state = resumeIncoming ? 'incoming' : (resumed ? 'connected' : (incoming ? 'incoming' : 'calling'));
    ov.innerHTML =
      '<div class="call-bg"></div><div class="call-scrim"></div>' +
      '<div class="call-head"><span class="call-kind"></span></div>' +
      '<div class="call-stage">' +
      '<div class="call-orb"><span class="call-ring"></span><span class="call-ring"></span>' +
      '<div class="call-face">' + face + '</div>' +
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
    sess = { cid: cid, member: member, name: name, video: video, incoming: incoming, ov: ov, rec: rec, st: resumeIncoming ? 'incoming' : (resumed ? 'connected' : (incoming ? 'incoming' : 'calling')), view: 'full' };
    /* 系统悬浮窗这一通的静态信息：头像走联系人的 dataURL（原生解不开 svg，没图就回退首字）。 */
    var ct = XZ.contact && XZ.contact(cid);
    var av = ct && typeof ct.avatar === 'string' && /^data:image\//i.test(ct.avatar) ? ct.avatar : '';
    floatMeta = { name: name, avatar: av, startAt: 0 };
    floatActionHandler = function (action) {
      if (action === 'answer') answerIncoming();
      else if (action === 'reject') rejectIncoming();
      else if (action === 'hangup') hangup();
      else if (action === 'expand') restore();
    };
    var nativeCallShown = false;
    function callNoticeCancel() {
      if (XZ.native && XZ.native.callCancel) { try { XZ.native.callCancel(cid); } catch (e) {} }
    }
    function callNoticeShow() {
      if (!incoming) return false;
      if (!document.hidden) { callNoticeCancel(); return false; }
      if (XZ.native && XZ.native.callAvailable && XZ.notify && XZ.notify.incoming) {
        return !!XZ.notify.incoming({
          cid: cid, title: name + (video ? ' 邀请你视频通话' : ' 来电了'),
          body: '点按回到序字卡', avatar: av, video: video
        });
      }
      if (XZ.notify && XZ.notify.bg) {
        try { XZ.notify.bg({ cid: cid, title: name + ' 来电了', body: '点按回到序字卡' }); } catch (e) {}
      }
      return false;
    }
    nativeCallShown = callNoticeShow();
    syncFloat();   /* 后台来电/后台拨号当场落窗（前台这支自己收，幂等） */

    /* ---------- 视频通话舞台（聊天页上半屏，真占位）----------
       顶上「视频通话」小字、大头像＋表情徽、名字、计时、一排设计过的钮
       （.call-btn 那套语言：44 盘＋文字，亮起＝tint 底＋墨字，挂断＝墨底）。
       钮的点击全部转给全屏那排按钮（同一套 toggle/switchKind/hangup，不抄判定），
       点完把态同步回舞台；「展开」＝回全屏预览页。 */
    var stage = null, stageTimerEl = null;
    function stageBtn(k, ic, lb, end, sub) {
      return '<button type="button" class="call-btn' + (end ? ' call-end' : '') + '" data-act="' + k + '">' +
        '<span class="cb-ic">' + ic + '</span><span class="cb-lb">' + lb + '</span>' +
        (sub ? '<span class="cb-sub">' + sub + '</span>' : '') + '</button>';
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
        '<div class="cvs-face">' + face + '</div>' +
        '<div class="cvs-id"><span class="cvs-name">' + XZ.esc(name) + '</span>' +
        '<span class="cvs-expr"><span class="ce-e"></span><span class="ce-t"></span></span></div>' +
        '<div class="cvs-timer">' + (timerEl.textContent || '0:00') + '</div>' +
        modeHTML().replace('class="call-mode"', 'class="call-mode cvs-mode"') +
        '<div class="cvs-acts">' +
        stageBtn('vsw', I.phone, '语音', false, '换回语音') +
        stageBtn('taudio', I.vol, 'TA 语音', false, '自动念 TA 的话') +
        '<button type="button" class="call-btn cvs-minibtn" aria-label="收成小框">' +
        '<span class="cb-ic">' + I.min + '</span><span class="cb-lb">小框</span>' +
        '<span class="cb-sub">收成小窗</span></button>' +
        stageBtn('end', I.hang, '挂断', true, '结束这通') +
        '</div>';
      /* 计时那格建一次缓存引用：半秒一拍的钟不必每次 querySelector 整座舞台。 */
      stageTimerEl = host.querySelector('.cvs-timer');
      /* 小框＝收成右下那枚浮标小卡（半屏舞台是「收起/展开」那一层，小框再小一级）。 */
      var miniBtn = host.querySelector('.cvs-minibtn');
      miniBtn.addEventListener('click', function () { minimize(true); });
      host.querySelector('.cvs-expand').addEventListener('click', function () {
        if (ov.hidden) restore();
      });
      host.querySelectorAll('[data-act]').forEach(function (b) {
        b.addEventListener('click', function () {
          var src = ov.querySelector('[data-act="' + b.dataset.act + '"]');
          if (src) src.click();
          stageSyncBtn('taudio');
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
      /* 小字跟着主标签走：关掉播报时「自动念 TA 的话」要换成「不念 TA 的话」。 */
      var sub = src.querySelector('.cb-sub'), dsub = dst.querySelector('.cb-sub');
      if (sub && dsub) dsub.textContent = sub.textContent;
    }
    function stagePaint() {
      if (!stage) return;
      var kk = stage.querySelector('.cvs-kind');
      if (kk) kk.textContent = video ? '视频通话' : '语音通话';
      var vswLb = stage.querySelector('[data-act="vsw"] .cb-lb');
      if (vswLb) vswLb.textContent = video ? '语音' : '视频';
      var vswSub = stage.querySelector('[data-act="vsw"] .cb-sub');
      if (vswSub) vswSub.textContent = video ? '换回语音' : '换成视频';
      var vswIc = stage.querySelector('[data-act="vsw"] .cb-ic');
      if (vswIc) vswIc.innerHTML = video ? I.phone : I.video;
      stageSyncBtn('taudio');
      paintMode();
      stageExpr();
      var tt = timerEl.textContent || '0:00';
      if (stageTimerEl && stageTimerEl.textContent !== tt) stageTimerEl.textContent = tt;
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
      stageTimerEl = null;
    }
    sess.stageInit = stageInit;
    sess.stageHide = stageHide;
    sess.stagePaint = stagePaint;
    /* 通话铃声：呼叫一起就循环响，接通/忙线/取消/关闭时停。
       sound.js 缺席时静默跳过（防御）。
       ⚠ 刷新接回（resumed）不再摇铃：那一通早就接通了，一进来就响＝
         用户报的「接了电话还一直响」（2026-11-21 实抓，resume 支忘了停）。 */
    if ((!resumed || resumeIncoming) && !nativeCallShown && XZ.sound && XZ.sound.ringStart) XZ.sound.ringStart(video);

    ov.querySelector('.call-kind').textContent = video ? '视频通话' : '语音通话';
    ov.querySelector('.call-name').textContent = name;
    ov.querySelector('.call-state').textContent = incoming ? '来电…' : '正在呼叫…';
    if (pic) ov.style.setProperty('--call-pic', 'url("' + pic + '")');

    var acts = ov.querySelector('.call-acts');
    /* 动作排按当前档现排（语音／视频互切会整排 rebuild）：
       vsw＝互切键，语音档画「视频」、视频档画「语音」——只在接通态亮（CSS 管显隐），
       呼叫中来电面都不给。
       ⚠ 2026-12-01（用户：「图上功能有什么作用不明显，比如静音我是关闭自动播放联系人
         语音的功能」）：撤掉「静音（我的麦克风）／免提（扬声器）」这两枚——这个站内
         模拟通话里它们点了不产生任何实际效果，只是亮一下，正是「一眼望去不知道干什么」
         的来源；也撤掉「更多」那一层收纳。台面只留四枚真按钮，每枚图标下面补一行
         9px 小字（.cb-sub），把「TA 语音＝自动念 TA 说的话」这种意思写在脸上。
       键名 taudio / vsw / min / end 一个没改（量具与舞台转发照旧按 data-act 找）。 */
    function planFor() {
      return [
        { k: 'taudio', ic: I.volOff, off: I.vol, lb: '已静音', on: 'TA 语音',
          sub: '不念 TA 的话', subOn: '自动念 TA 的话', startOn: true },
        { k: 'vsw', ic: video ? I.phone : I.video, lb: video ? '语音' : '视频',
          sub: video ? '换回语音' : '换成视频' },
        { k: 'min', ic: I.min, lb: video ? '半屏' : '小框',
          sub: video ? '回半屏' : '收成小窗' },   /* 语音只到小框；视频先到半屏，再由舞台进小框 */
        { k: 'end', ic: I.hang, lb: '挂断', sub: '结束这通', end: true }
      ];
    }
    var PLAN = planFor();
    /* 一枚按钮：图标＋主标签＋一行小字。来电面（拒绝／接听）也走它，只是没有小字。 */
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
      var lb = b.startOn && b.on ? b.on : b.lb;
      var sub = b.startOn ? (b.subOn || b.sub) : b.sub;
      btn.setAttribute('aria-label', lb + (sub ? ' · ' + sub : ''));
      btn.innerHTML = '<span class="cb-ic">' + (b.startOn && b.off ? b.off : b.ic) + '</span>' +
        '<span class="cb-lb">' + lb + '</span>' +
        (sub ? '<span class="cb-sub">' + sub + '</span>' : '');
      return btn;
    }
    /* 来电面只有拒绝／接听两枚；接起那一刻 rebuild 成通话中的那排。 */
    function buildActs(kind) {
      acts.innerHTML = '';
      if (kind === 'incoming') {
        [{ k: 'reject', ic: I.hang, lb: '拒绝', end: true },
         { k: 'answer', ic: I.phone, lb: '接听' }].forEach(function (b) {
          acts.appendChild(mkBtn(b));
        });
        return;
      }
      acts.innerHTML = modeHTML() + '<div class="call-acts-main"></div>';
      var main = acts.querySelector('.call-acts-main');
      PLAN = planFor();
      PLAN.forEach(function (b) { if (b) main.appendChild(mkBtn(b)); });
      paintMode();
    }
    buildActs(incoming ? 'incoming' : 'call');

    /* ---------- 通话增频 / 正常聊（2026-12-01）----------
       用户口径：「而且无法在这个页面切换。是通话时增加联系人主动发消息的频率，
       还是切换为挂机模式，就是正常聊天不会增加联系人主动发消息的频率。」
       这一枚胶囊就是那个开关，摆在动作排正上方、计时下面，常显——
       亮着＝通话增频（TA 会在电话里多说几句），按一下＝正常聊天（不加电话增频）。
       与「通话设置 → 通话里的动静」是同一本账（chatMode），写在**这一位联系人**
       名下（没开单独设置就顺手开一本，跟按人钉频率档同口径），下次打给 TA 沿用。
       群通话不摆（taSayLine 落群没有成员署名，增频本就空转）。 */
    function modeCallCid() { return member || cid; }
    function isGroupCall() {
      if (member) return true;
      var ct = XZ.contact && XZ.contact(cid);
      return !!(ct && ct.kind === 'group');
    }
    function chatModeNow() {
      var cc = XZ.callCfg(modeCallCid());
      return cc.chatMode === 'decor' ? 'decor' : 'boost';
    }
    function modeHTML() {
      if (isGroupCall()) return '';
      return '<button type="button" class="call-mode" data-act="mode" aria-pressed="true">' +
        '<span class="cm-led" aria-hidden="true"></span>' +
        '<span class="cm-tx"><span class="cm-t1">通话增频</span>' +
        '<span class="cm-t2">TA 会主动多说几句 · 点一下改成正常聊</span></span>' +
        '</button>';
    }
    /* 两个台面（全屏页／聊天页半屏舞台）的胶囊一起刷新；舞台这时可能还没建（null）。 */
    function paintMode() {
      var on = chatModeNow() === 'boost';
      var list = [ov.querySelector('.call-mode')];
      if (stage) list.push(stage.querySelector('.call-mode'));
      list.forEach(function (b) {
        if (!b) return;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.setAttribute('aria-label', on ? '通话增频，点一下改成正常聊' : '正常聊天，点一下恢复通话增频');
        var t1 = b.querySelector('.cm-t1'), t2 = b.querySelector('.cm-t2');
        if (t1) t1.textContent = on ? '通话增频' : '正常聊天';
        if (t2) {
          t2.textContent = on ? 'TA 会主动多说几句 · 点一下改成正常聊'
                              : '不加电话增频 · 点一下恢复通话增频';
        }
      });
    }
    /* 切档后把增频钟按新档重排：切到增频时先给一拍短间隔（5~12 秒），
       别让人等一个 20~60 秒的周期才看到反应；切到正常聊则按普通间隔空转。 */
    function rearmBoost(soon) {
      if (boostT) { clearTimeout(boostT); boostT = null; }
      if (st !== 'connected') return;
      var sp = boostSpan();
      var wait = soon ? between(5, 12) : between(sp[0], sp[1]);
      boostT = setTimeout(boostTick, wait * 1000);
    }
    function toggleMode() {
      if (isGroupCall()) return;
      var next = chatModeNow() === 'boost' ? 'decor' : 'boost';
      try {
        if (!XZ.callOwn(modeCallCid())) XZ.callOwnSet(modeCallCid(), true);
        XZ.callSet({ chatMode: next }, modeCallCid());
      } catch (e) {}
      paintMode();
      rearmBoost(next === 'boost');
    }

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
        XZ.MiniMax.speak(sess.member || cid, item.text, finish);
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
      if (m.kind === 'giftbox') return '[礼盒]';
      if (m.kind === 'takeout') return '[外卖]';
      if (m.kind === 'divine') return '[占卜]';
      if (m.kind === 'ask') return '[提问]';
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
      /* 后台这一拍整拍让位：看门狗只是「把新消息画进小窗＋换表情」，
         账照常落，回前台下一拍按 lastMsgN 一次性补上，不丢消息。 */
      if (document.hidden) return;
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
    var t0 = 0, tick = null, sayT = null, ringT = null, closeT = null, autoT = null, greetT = null, greetNextT = null, miniT = null, boostT = null;
    var visFn = null;   /* 来电的后台宽限：翻面前后台时重挂那一枚钟 */
    var visSync = null;   /* 接通后回前台当场补一格计时（见 armTimeSync） */
    var viewMode = 'full';   /* full → stage（仅视频）→ mini；语音跳过 stage */
    var miniEl = null;      /* 真正的悬浮小卡 */
    var miniSafeFn = null;  /* 状态栏显隐/安全区变化后重新夹回可视区 */
    var miniTimeEl = null;  /* 小卡里那行计时，建卡时取一次引用；字没变就不写 DOM */
    var miniKindEl = null, miniDurEl = null;  /* 同一行拆两半：类型前缀留 DOM（量具/读屏照读），浮标上不显示 */

    /* ---------- 活标记（刷新不断话，言字卡 _callLive* 同口径）----------
       sessionStorage 记「本页正在打哪一通」：每标签一份——刷新不丢、关页即没，
       另一枚页面不会抢着接别人的电话；localStorage 心跳 15 秒一发＋pagehide 补发，
       异常收口要报「活到几时」（core.js XZ.callLiveSeenAt 读它）。 */
    var beatT = null, hideFn = null, lastLiveS = '', lastSeenS = '';
    function liveWrite() {
      if (!rec || rec.outcome) return;
      /* 串只拼一次；连着两回同一毫秒（接通那笔紧跟 liveStart、pagehide 补发）
         拼出来一样就不落盘——心跳那 15 秒的 at 仍照旧往前走，
         core.js 的「最后活到几时」不能拿旧读数糊弄。 */
      var at = Date.now();
      var ls = JSON.stringify({
        id: rec.id, cid: cid, at: at, connAt: Number(rec.connAt) || 0,
        video: !!video, incoming: !!incoming
      });
      var ss = JSON.stringify({ id: rec.id, at: at });
      try {
        if (ls !== lastLiveS) { sessionStorage.setItem('xuzika-call-live', ls); lastLiveS = ls; }
      } catch (e) {}
      try {
        if (ss !== lastSeenS) { localStorage.setItem('xuzika-call-live-seen', ss); lastSeenS = ss; }
      } catch (e) {}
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
      lastLiveS = ''; lastSeenS = '';   /* 下一通得从头写，别被上一通的串挡住 */
    }

    function stopTimers() {
      clearTimeout(ringT); clearTimeout(sayT); clearTimeout(closeT); clearTimeout(autoT); clearTimeout(greetT); clearTimeout(greetNextT);
      if (miniT) { clearTimeout(miniT); miniT = null; }
      if (boostT) { clearTimeout(boostT); boostT = null; }   /* 增频说话钟随这一通收 */
      ringT = sayT = closeT = autoT = greetT = greetNextT = null;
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
      if (miniSafeFn) { window.removeEventListener('xz:apk-safe', miniSafeFn); miniSafeFn = null; }
      if (miniEl) { if (miniEl.parentNode) miniEl.parentNode.removeChild(miniEl); miniEl = null; miniTimeEl = null; miniKindEl = null; miniDurEl = null; }
      clearCovered();   /* 挂断/收口后小卡没了，顶栏话筒还回来 */
    }
    function setState(s) {
      st = s; if (sess) sess.st = s; ov.dataset.state = s;   /* sess.st 要跟着走：快回判定与探针都读它 */
      syncFloat();   /* 系统悬浮窗跟着状态走（前台/没通话自己收，幂等） */
    }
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

    /* TA 说一句：字幕＋进聊天页＋记录留底＋自动念。三条说话链（问候/增频/小框掷签）共用这一个口。 */
    function taSayLine() {
      if (st !== 'connected') return false;
      var text = XZ.pick('main', cid, cid);
      if (!text) return false;
      showSub(text);
      /* TA 的话直接进聊天页（气泡/朗读走老链路，像普通消息一样）；
         记录页照旧留底；字幕照出。上限 200 条封顶，防一通超长电话把存档撑胖。 */
      var said = XZ.push('ta', text, null, cid);
      /* 人不在聊天页（切到别的应用／其他功能页）时也得知道 TA 说了话（2026-12-01）；
         正看着这一位的通话页时 watching 会把这条吞掉，不会在挂断键上方压横幅。 */
      XZ.notifyTa(cid, said);
      XZ.touch();
      if (rec && rec.lines && rec.lines.length < 200) rec.lines.push({ text: text, t: Date.now() });
      if (spkOn) spkPush({ text: text, hold: 600 });   /* 自动念（开关在动作排，默认值在通话设置） */
      try { XZ.save(); } catch (e) {}
      return true;
    }
    /* 增频档的说话钟（2026-11-28 用户口径「通话时应该会增加联系人主动发消息的频率」，
       翻掉 2026-11-21「两档全屏不自发发消息」的旧口径——那套行为现在是装饰档 chatMode='decor'）：
       通话里每隔 boostMin~boostMax 秒掷 boostProb，中了 taSayLine 一句。全画面都跑
       （全屏/半屏舞台/小卡——挂着电话 TA 也活着）；只管单聊（群通话的说话仍只有接通
       问候——taSayLine 落群没有成员署名，别放大）；夜里让位（免打扰拦 TA 主动的事，
       通话里说话也算，挂着过夜不会吵）。
       钟常挂、每拍现读这一位的设置：中途把档切到装饰，下一拍自己哑掉；切回增频，
       下一拍接着说——不用挂断重打。装饰档期间这枚钟空转（很便宜），只为切档双向生效。 */
    /* 这一拍的间隔（2026-11-30 频率档）：增频档（非群）按这位的档位走——
       boostStyle=auto 就是 TA 自己挑的那档（懒签落 data.callBoostBy），
       钉档/自定义各按各的；其余（装饰档、群）照通话设置数值空转。
       档与间隔只认 XZ.callBoostOf 一处解析，别在这里另拿 boostMin 拼一遍。 */
    function boostSpan() {
      var cc = XZ.callCfg(cid);
      var grp = !!(XZ.contact && XZ.contact(cid) && XZ.contact(cid).kind === 'group');
      if (cc.chatMode === 'boost' && !grp && XZ.callBoostOf) {
        var bp = XZ.callBoostOf(cid);
        return [bp.min, bp.max];
      }
      return [cc.boostMin, cc.boostMax];
    }
    function boostTick() {
      boostT = null;
      if (st !== 'connected') return;
      var cc = XZ.callCfg(cid);
      var grp = !!(XZ.contact && XZ.contact(cid) && XZ.contact(cid).kind === 'group');
      if (cc.chatMode === 'boost' && !grp &&
          !(XZ.nightOn && XZ.nightOn())) {
        var bp = XZ.callBoostOf(cid);   /* 档位唯一解析口：auto＝这位自己挑的那档 */
        if (Math.random() * 100 < bp.prob) taSayLine();
      }
      var sp = boostSpan();
      boostT = setTimeout(boostTick, between(sp[0], sp[1]) * 1000);
    }

    /* 装饰档的全屏口径（2026-11-21 言字卡，用户「声音关了频率还是太高」，现由 chatMode='decor' 承担）：
       通话里 TA 只有接通那串问候，不主动刷消息；想聊就在聊天页打字，他照常回
       （视频档还会压到 0.6~2 秒的对讲节奏）。唯一例外仍是视频档收成小框后的
       低频掷签 miniTalkTick（增频档开着时它让给 boostTick，防双开）。 */

    /* 视频档收成小框后的低频掷签（言字卡 _vcMiniSay 同口径）：每 12~28 秒掷一枚、
       45% 中一句。比增频档那种「隔几十秒一句」疏得多——小框是低打扰的彩蛋。 */
    function miniTalkTick() {
      miniT = null;
      if (st !== 'connected' || !video || viewMode !== 'mini' || !c.talkEnable) return;
      if (XZ.callCfg(cid).chatMode === 'boost') {
        /* 增频档：boostTick 全画面接管，这枚只保持空转，切回装饰档立刻接上 */
        miniT = setTimeout(miniTalkTick, between(c.talkMin, c.talkMax) * 1000);
        return;
      }
      if (Math.random() * 100 < 45) taSayLine();
      miniT = setTimeout(miniTalkTick, between(c.talkMin, c.talkMax) * 1000);
    }

    /* 接通问候（言字卡 mmCallGreet 同口径）：概率掷中，从这位 TA 的语音字卡池
       抽 1~5 条逐条播（有声＋字幕）；池空回落主字卡文本（只出字幕）。 */
    function greet() {
      if (st !== 'connected' || !c.voiceGreetEnable) return;
      if (!(c.voiceGreetProb > 0) || Math.random() * 100 >= c.voiceGreetProb) return;
      var n = c.voiceGreetMin + Math.floor(Math.random() * (c.voiceGreetMax - c.voiceGreetMin + 1));
      var seq = (XZ.callGreetPool ? XZ.callGreetPool(cid, n) : []).filter(function (g) {
        return g && ((g.voice && g.media) || g.text);
      });
      var i = 0;
      /* 问候逐条落账，时间戳才跟着播出顺序走；整批 forEach 会全挤在同一秒。 */
      function step() {
        greetNextT = null;
        if (st !== 'connected' || i >= seq.length) return;
        var g = seq[i++];
        var shown = g.voice ? '[语音]' : g.text;
        var at = Date.now();
        var gm = null;
        if (g.voice && g.media) {
          gm = XZ.push('ta', '', { kind: 'voice', media: g.media, dur: g.dur || 3, t: at }, cid);
        } else if (g.text) {
          gm = XZ.push('ta', g.text, { t: at }, cid);
        }
        /* 接通问候逐条念，可能念到人已经切走（2026-12-01）：补一条提示；
           看着通话页时 watching 会吞掉。语音条目没有正文，用「[语音]」兜底。 */
        if (gm) XZ.notifyTa(cid, gm.text ? gm : { from: 'ta', text: shown });
        XZ.touch();
        if (rec && rec.lines && rec.lines.length < 200) {
          rec.lines.push({ text: shown, t: at, voice: !!g.voice, media: g.media || '', dur: g.dur || 0 });
        }
        try { XZ.save(); } catch (e) {}
        var wait = 1400 + Math.random() * 900;
        if (g.voice) wait = Math.max(wait, (Number(g.dur) || 3) * 1000 + 400);
        spkPush({
          shown: shown,
          voice: !!g.voice, media: g.media || '',
          text: g.voice ? '' : (g.text || ''),
          hold: wait
        });
        if (i < seq.length) greetNextT = setTimeout(step, wait);
      }
      step();
    }

    function connected() {
      if (st !== 'calling' && st !== 'incoming') return;
      setState('connected');
      if (XZ.sound && XZ.sound.ringStop) XZ.sound.ringStop();
      stateEl.textContent = '已接通';
      timerEl.hidden = false;
      t0 = Date.now();
      if (rec && !rec.connAt) { rec.connAt = t0; XZ.save(); }
      if (floatMeta) floatMeta.startAt = t0;   /* 悬浮窗计时起点＝这一通真实接通时刻 */
      syncFloat();
      liveWrite();   /* 标记当场刷一遍（别让「刚接通就刷新」落在旧读数上） */
      /* 视频档：舞台直接占住聊天页上半屏（真占位）；语音档没有舞台 */
      if (video) stageInit();
      watchStart();  /* 表情与消息流看门狗从这一刻起跑（顺手补上首档表情） */
      /* 一秒一拍就够：durText 按整秒出字，半秒拍只是把同一格连写两遍。 */
      tick = setInterval(function () {
        paintTime(XZ.durText((Date.now() - t0) / 1000));
      }, 1000);
      armTimeSync();   /* 挂后台再回来：当场补一格，别先亮一拍旧读数 */
      /* 先问候（600ms 后起），说话的钟错开一拍——两串别叠在同一秒开口 */
      greetT = setTimeout(greet, 600);
      /* 增频档的说话钟（boostTick）：接通即挂，钟常转、每拍按当前档自判——
         首拍间隔也走频率档（2026-11-30：auto＝这位自己挑的那档，见 boostSpan） */
      var b0 = boostSpan();
      boostT = setTimeout(boostTick, between(b0[0], b0[1]) * 1000);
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
      /* 三处都只在字真变了才写：整秒的钟原来半秒就把同样的字塞回去，
         stage/mini 那两处还得各查一遍 DOM（2026-11-26 审计）。 */
      if (timerEl.textContent !== txt) timerEl.textContent = txt;
      if (stageTimerEl && stageTimerEl.textContent !== txt) stageTimerEl.textContent = txt;
      /* 小框上那行也跟着走（2026-11-22 红米 K80 实测「挂后台回来小框卡住不计时」）：
         原来只在 minimize 那一刻写死一笔，之后没人再碰它——挂过一次后台
         （或者干脆一直收成小框），上面永远是最初那一格。paintMiniTime() 读的
         正是刚刷过的 timerEl，视频/语音前缀也随档自动换。 */
      if (miniTimeEl) paintMiniTime();
    }
    /* 小卡上那行字：「语音 · 0:12」。整串仍是这一副文本——量具按它认格式，
       读屏也照读；只是浮标上把类型前缀藏起来（v130，太长不好看）：
       一枚头像＋一枚挂断已经说清在通话，要盯的只有时长。展开回全屏页，
       语音/视频一眼认得出，那四个字在浮标上是重复话。 */
    function miniTimeParts() {
      var kind = (video ? '视频' : '语音') + ' · ';
      var dur = st === 'connected' ? timerEl.textContent : '呼叫中';
      return { kind: kind, dur: dur };
    }
    function paintMiniTime() {
      if (!miniKindEl || !miniDurEl) return;
      var p = miniTimeParts();
      if (miniKindEl.textContent !== p.kind) miniKindEl.textContent = p.kind;
      if (miniDurEl.textContent !== p.dur) miniDurEl.textContent = p.dur;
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
      if (viewMode === 'mini' || (viewMode === 'stage' && !floatOnly)) return;
      /* floatOnly＝刷新接回那条路：无论语音/视频都直接收成悬浮小卡。 */
      if (video && !floatOnly && stage && document.getElementById('cxVstage')) {
        ov.hidden = true;
        restoreLive = restore;
        viewMode = 'stage'; sess.view = viewMode;
        return;
      }
      if (stage) stageHide();
      /* 外貌三档（2026-11-30 v197）：跟 APK 系统浮窗共用一份折好的值。
         deco＝按钮收起点一下才浮出；bubble＝先只留头像＋计时；classic＝按钮常显。 */
      var visual = XZ.callFloatVisual ? XZ.callFloatVisual(cid) : 'classic';
      var m = document.createElement('div');
      m.className = 'call-mini call-mini--' + visual + (visual === 'classic' ? '' : ' is-folded');
      m.setAttribute('role', 'button');
      m.setAttribute('tabindex', '0');
      m.setAttribute('aria-label', visual === 'classic' ? '展开通话：' + name : '点一下浮出按钮：' + name);
      m.innerHTML =
        '<span class="cm-ava">' + (sess && sess.member ? XZ.memberFaceHTML(sess.member) : XZ.faceHTML(cid)) + '</span>' +
        '<span class="cm-tx">' +
        '<span class="cm-name">' + XZ.esc(name) + '</span>' +
        '<span class="cm-time"><span class="cm-kind"></span><span class="cm-dur"></span></span>' +
        '</span>' +
        '<span class="cm-acts">' +
        '<button class="cm-expand" type="button" aria-label="展开通话">展开</button>' +
        '<button class="cm-hang" type="button" aria-label="挂断">' + I.hang + '</button>' +
        '</span>';
      app.appendChild(m);
      miniEl = m;
      if (!miniSafeFn) miniSafeFn = function () { if (miniEl) placeMini(miniEl); };
      window.addEventListener('xz:apk-safe', miniSafeFn);
      viewMode = 'mini'; sess.view = viewMode;
      restoreLive = restore;
      miniTimeEl = m.querySelector('.cm-time');
      miniKindEl = m.querySelector('.cm-kind');
      miniDurEl = m.querySelector('.cm-dur');
      paintMiniTime();
      placeMini(m);
      bindMini(m);
      ov.hidden = true;
      if (video && c.talkEnable && st === 'connected' && !miniT) {
        miniT = setTimeout(miniTalkTick, between(c.talkMin, c.talkMax) * 1000);
      }
      try { m.focus(); } catch (e) {}
    }

    /* 顶栏那枚话筒（小卡压住它时收起来用） */
    function callFabEl() {
      var hero = app.querySelector('.cx-hero');
      return hero ? hero.querySelector('.cx-fab[data-act="call"]') : null;
    }
    /* 小卡压住顶栏话筒就把它收起来（2026-12-01）：
       小卡能贴到屏幕最上沿之后，落在话筒上只露半圈底边，看着像画歪了；
       盖住就藏、挪开就回，仍然整颗被小卡压着（点小卡照样能展开通话）。
       ⚠ 只在落位/翻面/松手时算一次，不在拖动帧里读布局。 */
    function markCovered() {
      var fab = callFabEl();
      if (!fab) return;
      var hit = false;
      if (miniEl && miniEl.parentNode) {
        var a = miniEl.getBoundingClientRect(), b = fab.getBoundingClientRect();
        hit = a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      }
      fab.classList.toggle('is-covered', hit);
    }
    XZ.callMiniMark = markCovered;
    function clearCovered() {
      var fab = callFabEl();
      if (fab) fab.classList.remove('is-covered');
    }

    /* 上次拖到哪儿了 —— 夹在容器里再落位，别让旧坐标把它推出屏。
       ⚠ 上沿只夹到 0（2026-12-01 用户：「无法移动到顶」）：这是自己摆的浮标、
         不是正文，旧口径按状态栏安全区让位，手指拖到那儿就停住，读成「拖不上去」。
         压到话筒时由 markCovered 把那枚钮收起来，不会露半圈边。 */
    function placeMini(m) {
      var pos = null;
      try { pos = JSON.parse(localStorage.getItem('xuzika-call-mini') || 'null'); } catch (e) {}
      if (!pos || typeof pos.left !== 'number' || typeof pos.top !== 'number') { markCovered(); return; }
      var host = app.getBoundingClientRect();
      m.style.left = Math.max(8, Math.min(host.width - m.offsetWidth - 8, pos.left)) + 'px';
      m.style.top = Math.max(0, Math.min(host.height - m.offsetHeight - 8, pos.top)) + 'px';
      m.style.right = 'auto';
      m.style.bottom = 'auto';
      markCovered();
    }

    function bindMini(m) {
      var drag = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0;
      /* 拖动只在按下时量一次容器与浮标尺寸，之后每帧只算坐标、不读布局；
         写入压进 rAF，pointermove 连发多少回都只落一帧。 */
      var hostW = 0, hostH = 0, mW = 0, mH = 0, dragFrame = 0, lastX = 0, lastY = 0;
      /* 位置只在松手那一刻落一次盘（pointermove 只改 style），
         串跟上一回一样就不写——拖出去又拖回原位不必白动 localStorage。 */
      var lastPosS = '';
      function saveMiniPos() {
        var s = JSON.stringify({ left: parseFloat(m.style.left) || 0, top: parseFloat(m.style.top) || 0 });
        if (s === lastPosS) return;
        try { localStorage.setItem('xuzika-call-mini', s); lastPosS = s; } catch (err) {}
      }
      /* 装饰档/气泡档：点一下在「收起」与「浮出按钮」之间翻面。翻面会改小卡宽度，
         就地夹回可视区（不写 localStorage——这只是临时摊开，不是搬位置）。 */
      function setFold(fold) {
        m.classList.toggle('is-folded', fold);
        m.setAttribute('aria-label', (fold ? '点一下浮出按钮：' : '展开通话：') + name);
        var host = app.getBoundingClientRect();
        m.style.left = Math.max(8, Math.min(host.width - m.offsetWidth - 8, parseFloat(m.style.left) || 0)) + 'px';
        m.style.top = Math.max(0, Math.min(host.height - m.offsetHeight - 8, parseFloat(m.style.top) || 0)) + 'px';
        markCovered();
      }

      m.addEventListener('pointerdown', function (e) {
        if (e.target.closest('.cm-hang,.cm-expand')) return;   /* 两枚钮不参与拖动 */
        drag = true; moved = false;
        sx = e.clientX; sy = e.clientY;
        var r = m.getBoundingClientRect();
        var host = app.getBoundingClientRect();
        ox = r.left - host.left; oy = r.top - host.top;
        hostW = host.width; hostH = host.height;
        mW = r.width; mH = r.height;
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
        lastX = Math.max(8, Math.min(hostW - mW - 8, ox + dx));
        lastY = Math.max(0, Math.min(hostH - mH - 8, oy + dy));
        if (dragFrame) return;
        dragFrame = requestAnimationFrame(function () {
          dragFrame = 0;
          if (!drag) return;
          m.style.left = lastX + 'px';
          m.style.top = lastY + 'px';
        });
      });

      m.addEventListener('pointerup', function (e) {
        if (!drag) return;
        drag = false;
        if (dragFrame) { cancelAnimationFrame(dragFrame); dragFrame = 0; }
        m.classList.remove('drag');
        if (moved) {
          /* 落盘读的是 style.left/top：把还没画出去的那一帧先补齐。 */
          m.style.left = lastX + 'px';
          m.style.top = lastY + 'px';
          saveMiniPos();
          markCovered();
        } else if (!e.target.closest('.cm-hang,.cm-expand')) {
          if (m.classList.contains('call-mini--classic')) restore();
          else setFold(!m.classList.contains('is-folded'));
        }
      });
      m.addEventListener('pointercancel', function () {
        drag = false;
        if (dragFrame) { cancelAnimationFrame(dragFrame); dragFrame = 0; }
        m.classList.remove('drag');
      });

      m.querySelector('.cm-hang').addEventListener('click', function (e) {
        e.stopPropagation();
        hangup();
      });
      m.querySelector('.cm-expand').addEventListener('click', function (e) {
        e.stopPropagation();
        restore();
      });
      m.addEventListener('keydown', function (e) {
        /* 焦点在两枚钮上时把 Enter/Space 让给钮自己（原生 click → hangup/restore），
           别被这层「展开」抢走——键盘用户得能把电话挂掉（2026-11-27 实抓）。 */
        if (e.target && e.target.closest && e.target.closest('.cm-hang,.cm-expand')) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (!m.classList.contains('call-mini--classic')) setFold(!m.classList.contains('is-folded'));
          else restore();
        }
      });
    }

    function restore() {
      if (viewMode === 'full') return;
      viewMode = 'full'; sess.view = viewMode;
      restoreLive = null;
      if (miniSafeFn) { window.removeEventListener('xz:apk-safe', miniSafeFn); miniSafeFn = null; }
      if (miniEl) { if (miniEl.parentNode) miniEl.parentNode.removeChild(miniEl); miniEl = null; miniTimeEl = null; miniKindEl = null; miniDurEl = null; }
      clearCovered();   /* 小卡没了，被它压着的话筒要还回来 */
      ov.hidden = false;
      if (video && sess && sess.st === 'connected' && sess.stageInit && !stage) sess.stageInit();
      if (miniT) { clearTimeout(miniT); miniT = null; }   /* 展开＝小框掷签停 */
      var b = ov.querySelector('[data-act="min"]');
      if (b) { try { b.focus(); } catch (e) {} }
    }

    /* 来电超时没人接：按未接收口（言字卡 finishIncoming('miss') 同款） */
    function incomingMiss() {
      if (st !== 'incoming') return;
      callNoticeCancel();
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
      viewMode = 'full';
      /* 活标记当场让位，别等 240ms 退场动画：那段时间点话筒会被 openCall 的
         `if (liveOv) return` 静默吞掉。动画只用 ov 这个局部变量收尾。 */
      if (liveOv === ov) liveOv = null;
      if (ov.parentNode) {
        ov.classList.add('out');
        setTimeout(function () {
          if (ov.parentNode) ov.parentNode.removeChild(ov);
        }, 240);
      }
      /* 这一通收干净：状态摘掉；下一通来电的钟照言字卡在收口时重排
         （打过一通＝这通占掉的间隔重新计）。总闸关着不排。 */
      liveClear();   /* 活标记随这一通收掉＝下一趟载入不该再接回它 */
      sess = null;
      floatMeta = null; floatActionHandler = null;
      if (XZ.native && XZ.native.floatHide) XZ.native.floatHide();   /* 悬浮窗随这一通收掉 */
      callNoticeCancel();
      var cc = XZ.callCfg(cid);   /* 按人各一本：下一通的间隔按刚打完这位的账排 */
      if (cc.incomingEnable) XZ.callSchedule(cid);
    }

    function hangup() {
      if (st === 'ended') return;
      /* 来电面那枚红钮／Escape＝拒绝这一通 */
      if (st === 'incoming') { rejectIncoming(); return; }
      callNoticeCancel();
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
      callNoticeCancel();
      stopTimers();
      if (XZ.sound && XZ.sound.ringStop) XZ.sound.ringStop();
      line('你接听了 ' + name + (video ? ' 的视频通话' : ' 的来电'));
      buildActs('call');
      connected();
    }
    /* 来电：拒绝（我亲手按的那一下，outcome 记 reject） */
    function rejectIncoming() {
      if (st !== 'incoming') return;
      callNoticeCancel();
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
      if (video && viewMode === 'mini') {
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
      var lb = on ? (b.on || b.lb) : b.lb;
      var sub = on ? (b.subOn || b.sub) : b.sub;
      btn.querySelector('.cb-lb').textContent = lb;
      btn.querySelector('.cb-ic').innerHTML = on && b.off ? b.off : b.ic;
      var sb = btn.querySelector('.cb-sub');
      if (sb) {
        if (sub) sb.textContent = sub;
        else sb.parentNode.removeChild(sb);
      }
      btn.setAttribute('aria-label', lb + (sub ? ' · ' + sub : ''));
      if (k === 'taudio') {
        spkOn = on;
        if (!spkOn) spkStopAll();   /* 关＝停当前句＋清空队；开＝下一句起念 */
      }
    }

    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); hangup(); }
    }

    acts.addEventListener('click', function (e) {
      /* 增频／正常聊那枚胶囊不是 .call-btn（它是一整条状态说明），单独接。 */
      if (e.target.closest && e.target.closest('.call-mode')) { toggleMode(); return; }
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

    if (resumed && !resumeIncoming) {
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
      /* 先画一格再挂钟：不先画这一下，刷新回来会先亮一朵「0:00」
         再跳回真实时长（计时看着像从头开始）。钟按整秒走，1 秒一拍够。 */
      paintTime(XZ.durText((Date.now() - t0) / 1000));
      tick = setInterval(function () {
        paintTime(XZ.durText((Date.now() - t0) / 1000));
      }, 1000);
      armTimeSync();   /* 接回那一通同样要照顾「挂后台回来」这一支 */
      watchStart();   /* 接回那一通的消息/表情看门狗照跑（语音档不掷表情，见 exprRoll） */
      /* 接回的通话增频钟也接着走：不重念问候，但档在增频就该有动静（间隔同走频率档） */
      var b0r = boostSpan();
      boostT = setTimeout(boostTick, between(b0r[0], b0r[1]) * 1000);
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
        if (hidden) {
          nativeCallShown = callNoticeShow();
          if (nativeCallShown && XZ.sound && XZ.sound.ringStop) XZ.sound.ringStop();
        } else {
          callNoticeCancel();
          if (nativeCallShown) {
            nativeCallShown = false;
            if (XZ.sound && XZ.sound.ringStart) XZ.sound.ringStart(video);
          }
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
    /* 群不主动来电话（2026-11-26）：来电只落在单聊那一位身上，群通话由人选人拨。 */
    if (XZ.isGroup(tcid)) tcid = '';
    var tcidOK = cs.some(function (x) { return x && x.id === tcid && x.kind !== 'group'; });
    if (!tcidOK) {
      var single = cs.filter(function (x) { return x && x.kind !== 'group'; })[0];
      tcid = single ? single.id : '';
    }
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
    var ok = cs.some(function (x) { return x && x.id === cid && x.kind !== 'group'; });
    if (!ok) {
      var s = cs.filter(function (x) { return x && x.kind !== 'group'; })[0];
      cid = s ? s.id : '';
    }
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
    openSession({ cid: rec.cid, video: rec.mode === 'video', incoming: !!rec.incoming, resume: rec, member: rec.member || '' });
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
    /* 进程被系统杀掉后 sessionStorage 活标记也没了，但原生来电通知还在。
       三分钟内未接的 incoming 账仍接回来，点通知／接听键才有会话可落。 */
    if (!keep) {
      var pending = XZ.data.calls || [];
      for (var j = pending.length - 1; j >= 0; j--) {
        var p = pending[j];
        if (p && p.incoming && !p.outcome && !Number(p.connAt) &&
            Date.now() - Number(p.startAt || 0) <= 3 * 60 * 1000) { keep = p; break; }
      }
    }
    var changed = XZ.callSettleAll(keep ? keep.id : null);
    if (keep) { XZ.callResumeAttach(keep); changed = true; }
    else callLiveWipe();
    return !!keep;
  };

  /* ===================================================================
     底栏按钮编辑页（#/barbtn，2026-11-29）
     -------------------------------------------------------------------
     用户口径：「自由调整底部导航栏两行里按钮的位置和顺序」＋「语音也要可以调」。
     页面上半是预览（按真底栏的比例缩着画），下面两张卡是可拖的清单：
       · 第一行清单里那枚虚线「输入框」是分界线——拖到它上面＝放输入框左边，
         拖到它下面＝放右边；语音也是一枚普通可拖行（不再画成固定）。
       · 第二行清单就是功能栏；拖进第一行＝搬上去，拖回来＝搬下来。
     拖动走 Pointer Events：鼠标从行上任意处起手，手指只认右边那枚把手
     （把手 touch-action:none，列表本身仍能纵向滚）。松手才写 localStorage，
     回聊天页重新挂载时按新顺序生成 DOM——不在拖的时候重建聊天页，避免闪。
     规则与 XZ.cxNavOrder 同一份：输入行最多 4 枚（含语音，发送不算）；「+」不能去第二行。
     发送键不在清单里：它固定占输入行最右 32px，有字才出现（预览里常显）。
     ⚠ 这里是**唯一的编辑口**；长按底栏「调整按钮」与设置目录那行都跳到这一页。 */
  var NVO_GRIP = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
    '<circle cx="9" cy="7" r="1.4"/><circle cx="15" cy="7" r="1.4"/>' +
    '<circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/>' +
    '<circle cx="9" cy="17" r="1.4"/><circle cx="15" cy="17" r="1.4"/></svg>';

  XZ.openBarBtnPanel = function () {
    var META = {};
    NAV_BTNS.forEach(function (b) { META[b.k] = b; });
    var order = XZ.cxNavOrder();
    var sel = null;   /* 点选中的行：页顶按钮上移/下移/换行（不用拖） */

    function itemHTML(k) {
      var b = META[k];
      if (!b) return '';
      return '<div class="nvo-item" data-k="' + k + '" role="button" tabindex="0" aria-pressed="false"' +
        ' aria-label="' + XZ.esc(b.n) + (k === 'image' ? ' · 固定第一行' : '') + '">' +
        '<span class="nvo-ic" aria-hidden="true">' + b.icon + '</span>' +
        '<span class="nvo-n">' + XZ.esc(b.n) + '</span>' +
        (k === 'image' ? '<span class="nvo-tag">固定</span>' : '') +
        '<span class="nvo-h" aria-hidden="true">' + NVO_GRIP + '</span>' +
        '</div>';
    }
    function row1HTML(o) {
      return o.left.map(itemHTML).join('') +
        '<div class="nvo-fixed" data-fixed="input">' +
        '<span class="nvo-fx">输入框</span><small>分界线：上面＝左边，下面＝右边 · 最右发送键固定</small></div>' +
        o.right.map(itemHTML).join('');
    }
    function navHTML(o) { return o.nav.map(itemHTML).join(''); }

    function readLayout(bd) {
      var out = { left: [], right: [], nav: [] };
      var seenInput = false;
      [].forEach.call(bd.querySelector('#nvoRow1').children, function (el) {
        if (el.getAttribute('data-fixed') === 'input') { seenInput = true; return; }
        if (!el.classList.contains('nvo-item')) return;
        (seenInput ? out.right : out.left).push(el.getAttribute('data-k'));
      });
      [].forEach.call(bd.querySelector('#nvoRow2').children, function (el) {
        if (el.classList.contains('nvo-item')) out.nav.push(el.getAttribute('data-k'));
      });
      return out;
    }
    /* ---- 点选 + 页顶动作条（2026-11-30）：不用拖也能排 ----
       点一行选中（触屏点行本体、鼠标点行、键盘 Enter/Space），页顶浮一条
       「上移 / 下移 / 移到另一行」；方向键也能直接挪。拖把手照旧，两套并行。 */
    function prevItem(item) {
      var p = item.previousElementSibling;
      while (p && !p.classList.contains('nvo-item')) p = p.previousElementSibling;
      return p;
    }
    function nextItem(item) {
      var n = item.nextElementSibling;
      while (n && !n.classList.contains('nvo-item')) n = n.nextElementSibling;
      return n;
    }
    function paintActs(bd) {
      var acts = bd.querySelector('#nvoActs');
      if (!acts) return;
      if (!sel || !sel.isConnected) { acts.hidden = true; return; }
      acts.hidden = false;
      var k = sel.getAttribute('data-k');
      var inRow1 = sel.parentNode === bd.querySelector('#nvoRow1');
      var title = bd.querySelector('#nvoActsK');
      if (title) title.textContent = '已选：' + ((META[k] && META[k].n) || k);
      var rowBtn = acts.querySelector('[data-mv="row"]');
      if (rowBtn) {
        rowBtn.textContent = inRow1 ? '移到第二行' : '移到第一行';
        var can = inRow1 ? k !== 'image'
          : bd.querySelector('#nvoRow1').querySelectorAll('.nvo-item').length < CX_ROW1_MAX;
        rowBtn.disabled = !can;
        rowBtn.title = !can ? (inRow1 ? '「+」只能留在第一行' : '第一行最多放 ' + CX_ROW1_MAX + ' 枚') : '';
      }
      var up = acts.querySelector('[data-mv="up"]');
      var down = acts.querySelector('[data-mv="down"]');
      if (up) up.disabled = !prevItem(sel);
      if (down) down.disabled = !nextItem(sel);
    }
    function paintSel(bd) {
      [].forEach.call(bd.querySelectorAll('.nvo-item'), function (el) {
        var on = el === sel;
        el.classList.toggle('is-sel', on);
        el.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      paintActs(bd);
      paintPreview(bd);
    }
    function selectItem(bd, item) {
      sel = item || null;
      paintSel(bd);
    }
    /* 同一下点按的 pointerup 与合成 click 只算一次（触屏从把手起手时两条都会来） */
    var tapGuardEl = null, tapGuardAt = 0;
    function toggleSel(bd, item) {
      sel = (sel === item) ? null : item;
      paintSel(bd);
    }
    function moveSel(bd, action) {
      if (!sel || !sel.isConnected) return;
      var item = sel;
      var list = item.parentNode;
      var l1 = bd.querySelector('#nvoRow1');
      var l2 = bd.querySelector('#nvoRow2');
      if (action === 'row') {
        if (list === l2) {
          if (l1.querySelectorAll('.nvo-item').length >= CX_ROW1_MAX) {
            XZ.toast('第一行最多放 ' + CX_ROW1_MAX + ' 枚，再多输入框就放不下了。');
            return;
          }
          l1.appendChild(item);
        } else {
          if (item.getAttribute('data-k') === 'image') {
            XZ.toast('「+」得留在第一行：收起功能栏时靠它把第二行请出来。');
            return;
          }
          l2.appendChild(item);
        }
      } else if (action === 'up') {
        var pv = prevItem(item);
        if (!pv) return;
        list.insertBefore(item, pv);
      } else if (action === 'down') {
        var nx = nextItem(item);
        if (!nx) return;
        list.insertBefore(item, nx.nextElementSibling);
      } else return;
      XZ.cxNavOrderSet(readLayout(bd));
      paintCounts(bd);
      paintPreview(bd);
      paintActs(bd);
      if (XZ.haptic) XZ.haptic(5);
    }

    /* data-k 只给量具认（预览是 aria-hidden 的照片，不接点击） */
    function pvIcon(k, ic) {
      var on = sel && sel.getAttribute('data-k') === k;
      return '<span class="nvo-pv-b' + (on ? ' is-sel' : '') + '" data-k="' + k + '">' + ic + '</span>';
    }
    function paintPreview(bd) {
      var o = readLayout(bd);
      var pv = bd.querySelector('#nvoPv');
      var note = bd.querySelector('#nvoPvNote');
      if (note) note.textContent = XZ.cxNavHidden()
        ? '第二行现在收着，点「+」请出来；常驻时就是同一组、不带最左那枚发图片。'
        : '第二行现在是常驻显示；收起时由「+」请出同一组、多一枚发图片。';
      if (!pv) return;
      pv.innerHTML =
        '<div class="nvo-pv-row">' +
        '<span class="nvo-pv-set">' + o.left.map(function (k) { return pvIcon(k, META[k].icon); }).join('') + '</span>' +
        '<span class="nvo-pv-in">说一句…</span>' +
        '<span class="nvo-pv-set">' + o.right.map(function (k) { return pvIcon(k, META[k].icon); }).join('') + '</span>' +
        /* 发送键不参与排序，固定画在最右（预览里常显，真底栏有字才出现） */
        '<span class="nvo-pv-send" data-k="send" aria-hidden="true">' + I.send + '</span>' +
        '</div>' +
        '<div class="nvo-pv-row is-nav">' +
        '<span class="nvo-pv-set">' + pvIcon('pic', I.pic) +
        o.nav.map(function (k) { return pvIcon(k, META[k].icon); }).join('') + '</span>' +
        '</div>';
    }
    function paintCounts(bd) {
      var o = readLayout(bd);
      var a = bd.querySelector('#nvoRow1N');
      var b = bd.querySelector('#nvoRow2N');
      if (a) a.textContent = (o.left.length + o.right.length) + ' / ' + CX_ROW1_MAX + ' 枚';
      if (b) b.textContent = o.nav.length + ' 枚';
    }

    /* 拖动：鼠标从行上任意处起手；手指只认行尾那枚把手（它的 touch-action:none）。 */
    function wireDrag(bd) {
      var l1 = bd.querySelector('#nvoRow1'), l2 = bd.querySelector('#nvoRow2');
      if (!l1 || !l2) return;
      var drag = null;
      function boundList(el) { return el === l1 || el === l2; }
      function restore(d) {
        var p = d.parent;
        if (!p) return;
        if (d.next && d.next.parentNode === p) p.insertBefore(d.item, d.next);
        else p.appendChild(d.item);
      }
      function release(d) {
        /* ⚠ 监听挂在 window 上，不靠 setPointerCapture：把行插到别的位置／给拖动中的行
           pointer-events:none（为了 elementFromPoint 拿到下面的行），浏览器会当场
           lostpointercapture——实测第一下 pointermove 就丢，后面的 up 落在别的节点上，
           松手既没存盘也没回弹。window 捕获不受这两件事影响。 */
        window.removeEventListener('pointermove', d.move, true);
        window.removeEventListener('pointerup', d.up, true);
        window.removeEventListener('pointercancel', d.cancel, true);
        d.item.classList.remove('is-drag', 'is-blocked');
        document.body.classList.remove('nvo-drag');
      }
      function onDown(e) {
        if (drag) return;
        var item = e.target && e.target.closest ? e.target.closest('.nvo-item') : null;
        if (!item || !item.parentNode || !boundList(item.parentNode)) return;
        if (e.pointerType === 'touch' && !(e.target.closest('.nvo-h'))) return;
        if (e.button != null && e.button !== 0) return;
        drag = {
          item: item, id: e.pointerId, x0: e.clientX, y0: e.clientY,
          parent: item.parentNode, next: item.nextSibling,
          before: JSON.stringify(readLayout(bd)),
          moved: false, blocked: false
        };
        drag.move = function (ev) { onMove(ev); };
        drag.up = function (ev) { onUp(ev); };
        drag.cancel = function (ev) { onCancel(ev); };
        window.addEventListener('pointermove', drag.move, true);
        window.addEventListener('pointerup', drag.up, true);
        window.addEventListener('pointercancel', drag.cancel, true);
        /* 不 preventDefault：鼠标点一下要能被 click 选中；拖动的文字选择交给 CSS user-select:none */
      }
      function onMove(e) {
        if (!drag || e.pointerId !== drag.id) return;
        if (!drag.moved) {
          if (Math.abs(e.clientX - drag.x0) < 5 && Math.abs(e.clientY - drag.y0) < 5) return;
          drag.moved = true;
          drag.item.classList.add('is-drag');
          document.body.classList.add('nvo-drag');
          if (XZ.haptic) XZ.haptic(4);
        }
        if (e.cancelable) e.preventDefault();
        var hit = document.elementFromPoint(e.clientX, e.clientY);
        if (!hit) return;
        var overItem = hit.closest ? hit.closest('.nvo-item') : null;
        var overFixed = hit.closest ? hit.closest('.nvo-fixed') : null;
        var overList = hit.closest ? hit.closest('.nvo-list') : null;
        if (overItem === drag.item) overItem = null;
        var list = overList || (overItem && overItem.parentNode) || (overFixed && overFixed.parentNode);
        if (!boundList(list)) return;
        var ref = null;
        if (overItem) {
          var r = overItem.getBoundingClientRect();
          ref = e.clientY < r.top + r.height / 2 ? overItem : overItem.nextElementSibling;
        } else if (overFixed) {
          var rf = overFixed.getBoundingClientRect();
          ref = e.clientY < rf.top + rf.height / 2 ? overFixed : overFixed.nextElementSibling;
        } else {
          /* 行被拖走之后，指针底下可能是列表顶端刚空出来的那格（elementFromPoint 只给
             列表本身）——这时别当「追加到末尾」，按纵向位置找第一枚中线在指针下面的行，
             插到它前面；没有才是真的追加（输入行末尾就是发送槽，追加没关系）。 */
          var kids = [].slice.call(list.children);
          for (var i = 0; i < kids.length; i++) {
            var kd = kids[i];
            if (kd === drag.item || !kd.classList.contains('nvo-item')) continue;
            var rk = kd.getBoundingClientRect();
            if (e.clientY < rk.top + rk.height / 2) { ref = kd; break; }
          }
        }
        if (ref !== drag.item && !(ref === drag.item.nextElementSibling)) {
          list.insertBefore(drag.item, ref);
        }
        /* 规则只在松手时判；拖的时候照跟手，松手再回弹＋说明（比拖到一半不许动直观）。 */
        drag.blocked = (list === l1 && l1.querySelectorAll('.nvo-item').length > CX_ROW1_MAX) ||
          (list === l2 && drag.item.getAttribute('data-k') === 'image');
        drag.item.classList.toggle('is-blocked', drag.blocked);
      }
      function onUp(e) {
        if (!drag || e.pointerId !== drag.id) return;
        var d = drag;
        drag = null;
        release(d);
        if (!d.moved) {
          /* 点一下（没拖）：交给点选；与合成 click 只算一次 */
          tapGuardEl = d.item;
          tapGuardAt = Date.now();
          toggleSel(bd, d.item);
          return;
        }
        if (d.blocked) {
          restore(d);
          XZ.toast(d.item.getAttribute('data-k') === 'image'
            ? '「+」得留在第一行：收起功能栏时靠它把第二行请出来。'
            : '第一行最多放 ' + CX_ROW1_MAX + ' 枚，再多输入框就放不下了。');
          paintCounts(bd);
          paintPreview(bd);
          selectItem(bd, d.item);
          return;
        }
        var now = JSON.stringify(readLayout(bd));
        if (now === d.before) { paintCounts(bd); paintPreview(bd); selectItem(bd, d.item); return; }
        XZ.cxNavOrderSet(JSON.parse(now));
        paintCounts(bd);
        paintPreview(bd);
        if (XZ.haptic) XZ.haptic(6);
        XZ.toast('底栏按钮的位置记下了');
        selectItem(bd, d.item);
      }
      function onCancel(e) {
        if (!drag || e.pointerId !== drag.id) return;
        var d = drag;
        drag = null;
        release(d);
        if (d.moved) restore(d);
        paintCounts(bd);
        paintPreview(bd);
      }
      l1.addEventListener('pointerdown', onDown);
      l2.addEventListener('pointerdown', onDown);
    }

    XZ.sheet('底栏按钮',
      '<p class="hint">按住行尾的把手上下拖；也可以点一下某一行选中，再用上面的按钮上移／下移／换行。松手就记住，回聊天页立刻生效。</p>' +
      /* 点选动作条：粘在滚动区顶上，滚到哪都够得着；没选中时整条收走 */
      '<div class="nvo-acts" id="nvoActs" hidden>' +
      '<span class="nvo-acts-k" id="nvoActsK"></span>' +
      '<button type="button" class="pbtn" data-mv="row">移到第二行</button>' +
      '<button type="button" class="pbtn ghost" data-mv="up">上移</button>' +
      '<button type="button" class="pbtn ghost" data-mv="down">下移</button>' +
      '</div>' +
      '<div class="pcard"><div class="pcard-hd">预览</div>' +
      '<div class="nvo-pv" id="nvoPv" aria-hidden="true"></div>' +
      '<p class="hint" id="nvoPvNote"></p></div>' +
      '<div class="pcard"><div class="pcard-hd">第一行 · 输入栏<span id="nvoRow1N"></span></div>' +
      '<div class="nvo-list" id="nvoRow1" data-no-swipe>' + row1HTML(order) + '</div>' +
      '<p class="hint">「+」固定在第一行：收起功能栏时靠它把第二行请出来。语音也能搬；最右的发送键不参与排序，有字才出现。</p></div>' +
      '<div class="pcard"><div class="pcard-hd">第二行 · 功能栏<span id="nvoRow2N"></span></div>' +
      '<div class="nvo-list" id="nvoRow2" data-no-swipe>' + navHTML(order) + '</div>' +
      '<p class="hint">第二行收起时由「+」请出，顺序跟这里一样；常驻时同一组、不带最左那枚发图片。</p></div>' +
      '<div class="nvo-act"><button class="pbtn ghost" id="nvoReset" type="button">恢复默认</button></div>',
      function (bd) {
        wireDrag(bd);
        /* 点选与键盘：点行本体＝选中/取消；Enter/Space 同；方向键直接挪。
           把手留给自己（点把手不选中，拖它才是本意）。 */
        function onPick(e) {
          var item = e.target && e.target.closest ? e.target.closest('.nvo-item') : null;
          if (!item || (e.target.closest && e.target.closest('.nvo-h'))) return;
          if (item === tapGuardEl && Date.now() - tapGuardAt < 400) return;
          toggleSel(bd, item);
        }
        function onKey(e) {
          var item = e.target && e.target.closest ? e.target.closest('.nvo-item') : null;
          if (!item) return;
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleSel(bd, item); return; }
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            if (sel !== item) selectItem(bd, item);
            moveSel(bd, e.key === 'ArrowUp' ? 'up' : e.key === 'ArrowDown' ? 'down' : 'row');
          }
        }
        ['#nvoRow1', '#nvoRow2'].forEach(function (q) {
          var list = bd.querySelector(q);
          if (!list) return;
          list.addEventListener('click', onPick);
          list.addEventListener('keydown', onKey);
        });
        var acts = bd.querySelector('#nvoActs');
        if (acts) acts.addEventListener('click', function (e) {
          var b = e.target && e.target.closest ? e.target.closest('[data-mv]') : null;
          if (!b || b.disabled) return;
          moveSel(bd, b.getAttribute('data-mv'));
        });
        paintCounts(bd);
        paintPreview(bd);
        paintActs(bd);
        var reset = bd.querySelector('#nvoReset');
        if (reset) reset.addEventListener('click', function () {
          var d = XZ.cxNavOrderDef();
          sel = null;
          XZ.cxNavOrderSet(d);
          bd.querySelector('#nvoRow1').innerHTML = row1HTML(d);
          bd.querySelector('#nvoRow2').innerHTML = navHTML(d);
          paintCounts(bd);
          paintPreview(bd);
          paintActs(bd);
          XZ.toast('底栏按钮回到出厂排列');
        });
      },
      { full: true });
  };

  /* 路由页：跟记录与统计／外观／回复设置同一副托管壳（app.js 的 XZ.mountPane）。 */
  /* ===================== 外卖共用控制器（聊天底栏面板 / #/takeout 独立页） =====================
     逻辑只有这一份：购物车、规格、结算、下单、订单、我的菜全在 create() 里。
     opts.page 只换外壳与排版；所有 data-act / data-wm* / id 钩子两处同形，量具照旧下钩。 */
  XZ.TakeoutPanel = {
    moneyShort: function (fen) {
      var yuan = (Number(fen) || 0) / 100;
      if (Math.abs(yuan) >= 10000) return (Math.round(yuan / 1000) / 10) + ' 万';
      return XZ.rpFen(fen);
    },
    artHTML: function (it) {
      if (it && it.imgRef) return '<img data-media="' + XZ.esc(it.imgRef.slice(XZ.IDB_PREFIX.length)) + '" alt="">';
      return XZ.takeoutArt(it);
    },
    toneStyle: function (shop) {
      var t = XZ.takeoutTone(shop);
      return '--shop-ink:' + t.ink + ';--shop-soft:' + t.soft + ';--shop-line:' + t.line;
    },
    create: function (panel, opts) {
      opts = opts || {};
      var pageMode = !!opts.page;
      var root = opts.root || panel;
      var bottom = opts.bottom || function () {};
      var markNav = opts.markNav || function () {};
      var hidePanels = opts.hidePanels || function () {};
      var revealPanel = opts.revealPanel || function () { panel.hidden = false; };
      var paintRpBalance = opts.paintRpBalance || function () {};
      var openRpEdit = opts.openRpEdit || function () {};
      var hydrateMedia = opts.hydrateMedia || function () {};
      var wmMoneyShort = XZ.TakeoutPanel.moneyShort;
      var wmArtHTML = XZ.TakeoutPanel.artHTML;
      var wmToneStyle = XZ.TakeoutPanel.toneStyle;
      var ctxEl = opts.contextEl || null;   /* 页面档的收件人纸卡：给谁点 / 余额搬出面板 */
      function paintPageContext() {
        if (!ctxEl) return;   /* ctxEl 就是 .takeout-to 这个槽本身，别再往里找一层 */
        ctxEl.innerHTML = XZ.isGroup()
          ? '<span class="takeout-to-hint">群聊里只点自己的那份。</span>'
          : '<div class="wm-seg wm-seg-to" role="group" aria-label="点给谁">' +
            '<button type="button" data-wmto="ta"' + (wm.to === 'ta' ? ' class="on"' : '') + '>点给' + XZ.esc(XZ.taWord()) + '</button>' +
            '<button type="button" data-wmto="me"' + (wm.to === 'me' ? ' class="on"' : '') + '>自己吃</button></div>';
        if (opts.paintRpBalance) opts.paintRpBalance();
      }
      if (ctxEl) ctxEl.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('[data-wmto]') : null;
        if (!b) return;
        wm.to = b.getAttribute('data-wmto') === 'me' ? 'me' : 'ta';
        if (!XZ.isGroup()) wmSetPref(WM_TO_KEY, wm.to);
        if (wm.page === 'check') paintCheckout();
        else if (wm.page === 'list') paintTakeout(true);
        else paintPageContext();
      });

      /* ---------- 外卖（2026-11-22，底栏第六枚） ----------
         礼物是「挑一件送出去」，送出即成立；外卖是「点一顿、等它到」——
         面板分两页：点单（店 chips ＋ 菜单行 ＋ 步进器 ＋ 购物车）与结算（条数、送到哪、
         备注、合计）。两页共用 #takeoutPanel 一层，跟礼物详情同一条换页手法。
         购物车**按店各一辆**（carts[shopId]）：切店不丢，也不会拼出一张跨店单。
         钱走同一本「余额」（rpWalletByCid）；下单后卡片进聊天，状态由 core 的
         XZ.takeoutSettle 按时刻推进（接单/路上/送到），TA 到点回一句普通气泡。
         「给谁点」记本机 localStorage（不进 data）；群聊只点自己那份。 */
      var WM_TO_KEY = 'xuzika-waimai-to', WM_SHOP_KEY = 'xuzika-waimai-shop',
        WM_CART_KEY = 'xuzika-waimai-cart', WM_NOTE_KEY = 'xuzika-waimai-note',
        WM_CAT_KEY = 'xuzika-waimai-cat';
      function wmPref(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
      function wmSetPref(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
      /* 购物车／备注／分类也记本机（不进 data）：以前只有「送到」和上次店落盘，
         切一次页或聊天重挂，挑到一半的车就没了。读的时候按现在的菜单过一遍，
         下架的菜、已不存在店的条目就地丢掉；每样最多 99 份（跟周边购物车同一上限）。 */
      function wmLoadCart() {
        var out = {};
        try {
          var raw = JSON.parse(localStorage.getItem(WM_CART_KEY) || '{}');
          if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
          Object.keys(raw).forEach(function (sid) {
            var shop = XZ.takeoutShop(sid), src = raw[sid];
            if (!shop || !src || typeof src !== 'object' || Array.isArray(src)) return;
            var cart = {};
            shop.items.forEach(function (it) {
              var v = src[it.id], q = typeof v === 'number' ? v : (v && v.q), spec = typeof v === 'object' && v ? String(v.spec || '').slice(0, 60) : '', extra = typeof v === 'object' && v ? Number(v.extra) || 0 : 0;
              if (typeof q === 'number' && isFinite(q) && q > 0) wmSetEntry(cart, it.id, q, spec, extra);
            });
            if (Object.keys(cart).length) out[sid] = cart;
          });
        } catch (e) { return {}; }
        return out;
      }
      function wmLoadCat() {
        var c = wmPref(WM_CAT_KEY, '全部');
        return (XZ.TAKEOUT_CATS || ['全部']).indexOf(c) >= 0 ? c : '全部';
      }
      function wmSave() {
        wmSetPref(WM_CART_KEY, JSON.stringify(wm.carts || {}));
        wmSetPref(WM_NOTE_KEY, wm.note || '');
        wmSetPref(WM_CAT_KEY, wm.cat || '全部');
      }
      var wm = {
        shopId: XZ.TAKEOUT_SHOPS[0].id,
        to: wmPref(WM_TO_KEY, 'ta') === 'me' ? 'me' : 'ta',
        carts: wmLoadCart(),     /* { shopId: { itemId: qty } } */
        note: String(wmPref(WM_NOTE_KEY, '') || '').slice(0, 40),
        cat: wmLoadCat(),        /* 店分类筛选（2026-11-24） */
        cartOpen: false, /* 购物车明细摊开没有 */
        page: 'list',    /* 'list' | 'check' | 'hist' | 'mine' */
        full: !!pageMode,   /* 独立页档显示「今天想吃什么」那行引言 */
        q: '',
        searchOpen: false
      };
      /* 备注快捷语：点一下加进 input，再点一下摘掉；全站只此一处口径。 */
      var WM_NOTE_PICKS = ['少辣', '不要香菜', '放门口', '多放醋', '少冰'];
      function wmShop() { return XZ.takeoutShop(wm.shopId) || XZ.takeoutShops()[0]; }
      function wmCats() { return XZ.TAKEOUT_CATS || ['全部']; }
      function wmShopsOfCat() {
        return XZ.takeoutShops().filter(function (s) {
          return wm.cat === '全部' || s.cat === wm.cat || (s.custom && s.items.some(function (it) { return it.cat === wm.cat; }));
        });
      }
      function wmMenuItems(shop) {
        if (!shop.custom || wm.cat === '全部') return shop.items;
        return shop.items.filter(function (it) { return it.cat === wm.cat; });
      }
      function wmStatusName(st) {
        return st === 'accepted' ? '已接单' : st === 'onway' ? '在路上'
          : st === 'arrived' ? '已送到' : '接单中';
      }
      function wmHM(t) {
        var d = new Date(t || Date.now());
        return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
      }
      function wmCart() {
        if (!wm.carts[wm.shopId]) wm.carts[wm.shopId] = {};
        return wm.carts[wm.shopId];
      }
      function wmEntry(cart, id) {
        var v = cart && cart[id];
        if (typeof v === 'number') return { q: v, spec: '', extra: 0 };
        if (v && typeof v === 'object') return {
          q: Math.max(0, Math.min(99, Math.floor(v.q || 0))),
          spec: String(v.spec || '').slice(0, 60),
          extra: Math.max(-999999, Math.min(999999, Number(v.extra) || 0))
        };
        return { q: 0, spec: '', extra: 0 };
      }
      function wmSetEntry(cart, id, q, spec, extra) {
        q = Math.max(0, Math.min(99, Math.floor(q || 0)));
        if (q <= 0) { delete cart[id]; return; }
        spec = String(spec || '').slice(0, 60);
        extra = Math.max(-999999, Math.min(999999, Number(extra) || 0));
        cart[id] = spec || extra ? { q: q, spec: spec, extra: extra } : q;
      }
      function wmSpecDefs(shop, it) {
        var text = ((it.name || '') + ' ' + (it.note || '') + ' ' + (it.cat || '') + ' ' + (shop.cat || '')).toLowerCase(), defs = [];
        function opts(list) { return list.map(function (x) { return { v: x[0], f: x[1] || 0 }; }); }
        if (/辣|麻|火锅|冒菜|烤串|小炒|家常|鸡肉|牛肉|肥牛/.test(text)) defs.push({ k: '辣度', d: '微辣', opts: opts([['不辣', 0], ['微辣', 0], ['中辣', 0], ['特辣', 0]]) });
        if (/奶茶|茶|拿铁|咖啡|糖水|甜|饮|汽水|果汁|乌龙|奶绿|柠檬茶|布丁|蛋糕|曲奇|蛋挞|可颂|西米|芒果|红豆|酒酿|姜撞奶|巴斯克/.test(text)) defs.push({ k: '甜度', d: '三分糖', opts: opts([['无糖', 0], ['三分糖', 0], ['五分糖', 0], ['七分糖', 0]]) });
        if (/奶茶|茶|拿铁|咖啡|饮|汽水|果汁|乌龙|奶绿|柠檬茶|冰|糖水|西米|芒果|红豆|酒酿|姜撞奶/.test(text)) defs.push({ k: '冰量', d: '去冰', opts: opts([['去冰', 0], ['少冰', 0], ['正常冰', 0]]) });
        if (/饭|面|粥|火锅|沙拉|碗|套餐|煲|炒饭|炒面|米粉|粉/.test(text)) defs.push({ k: '份量', d: '标准', opts: opts([['小份', 0], ['标准', 0], ['大份', 0]]) });
        if (/奶茶|茶|拿铁|咖啡|糖水|甜点|布丁|蛋糕|曲奇|蛋挞|可颂|西米|芒果|红豆|酒酿|姜撞奶|巴斯克/.test(text)) {
          defs.push({ k: '加料', d: '不加', opts: opts([['不加', 0], ['加珍珠', 300], ['加椰果', 300], ['加奶油', 400]]) });
        } else if (/面|饭|粥|火锅|麻辣|冒菜|烤串|小炒|家常|饺子|馄饨|烧卖|炒/.test(text)) {
          defs.push({ k: '加料', d: '不加', opts: opts([['不加', 0], ['加蛋', 300], ['加肉', 800], ['加蔬菜', 400]]) });
        }
        if (/饭|面|米粉|粉|炒饭|炒面|粥/.test(text)) {
          defs.push({ k: '换主食', d: '标准主食', opts: opts([['标准主食', 0], ['换意面', 400], ['加米饭', 200], ['不加主食', -300]]) });
        }
        return defs;
      }
      function wmSpecText(defs, picked) {
        return defs.map(function (d) { return picked[d.k] || d.d; }).join(' / ');
      }
      function wmSpecExtra(defs, picked) {
        return defs.reduce(function (n, d) {
          var hit = d.opts.filter(function (o) { return o.v === picked[d.k]; })[0];
          return n + (hit ? hit.f : 0);
        }, 0);
      }
      function wmLines() {
        var cart = wmCart(), out = [];
        wmShop().items.forEach(function (it) {
          var e = wmEntry(cart, it.id);
          if (e.q > 0) out.push({ it: it, q: e.q, spec: e.spec, extra: e.extra });
        });
        return out;
      }
      function wmFen() {
        return wmLines().reduce(function (n, l) { return n + Math.max(0, l.it.fen + l.extra) * l.q; }, 0);
      }
      function wmCount() {
        return wmLines().reduce(function (n, l) { return n + l.q; }, 0);
      }
      function wmToName() { return wm.to === 'me' ? '你' : XZ.taWord(); }
      function wmNorm(s) {
        s = String(s || '').toLowerCase();
        return XZ.lang && XZ.lang.norm ? XZ.lang.norm(s) : s;
      }
      function wmSearchRows(q) {
        var terms = wmNorm(q).split(/\s+/).filter(Boolean), out = [];
        if (!terms.length) return out;
        XZ.takeoutShops().forEach(function (shop) {
          shop.items.forEach(function (it) {
            var hay = wmNorm([shop.name, shop.note, shop.cat, it.cat, it.name, it.note, it.tag].join(' '));
            if (terms.every(function (t) { return hay.indexOf(t) >= 0; })) {
              out.push({ shop: shop, it: it });
            }
          });
        });
        return out;
      }
      function wmSearchBodyHTML(q) {
        if (!q) return '<p class="wm-empty">搜菜名、店名或口味，比如「牛肉」「甜点」。</p>';
        var rows = wmSearchRows(q);
        if (!rows.length) return '<p class="wm-empty">没有找到相关菜品，换个词试试。</p>';
        return '<div class="wm-shead">跨店找到 <b>' + rows.length + '</b> 道</div>' +
          rows.map(function (r) {
            return '<button type="button" class="wm-srow" style="' + wmToneStyle(r.shop) + '" data-wmshopid="' + XZ.esc(r.shop.id) +
              '" data-wmitem="' + XZ.esc(r.it.id) + '" aria-label="把' + XZ.esc(r.it.name) +
              '加入' + XZ.esc(r.shop.name) + '购物车">' +
              '<span class="wm-emoji" aria-hidden="true">' + wmArtHTML(r.it) + '</span>' +
              '<span class="wm-main"><b>' + XZ.esc(r.it.name) +
              (r.it.tag ? '<i class="wm-tag">' + XZ.esc(r.it.tag) + '</i>' : '') + '</b>' +
              '<small>' + XZ.esc(r.shop.name) + ' · ' + XZ.esc(r.it.note || '') + '</small></span>' +
              '<span class="wm-price">' + XZ.rpFen(r.it.fen) + '</span>' +
              '<span class="wm-sadd" aria-hidden="true">＋</span></button>';
          }).join('');
      }
      function wmPaintSearchResults() {
        var p = panel;
        var body = p && p.querySelector('.wm-searchbody');
        if (body) body.innerHTML = wmSearchBodyHTML(wm.q.trim());
      }
      function wmAddSearch(sid, id) {
        var shop = XZ.takeoutShop(sid), it = XZ.takeoutItem(sid, id);
        if (!shop || !it) return;
        if (!wm.carts[sid]) wm.carts[sid] = {};
        var e = wmEntry(wm.carts[sid], id);
        wmSetEntry(wm.carts[sid], id, e.q + 1, e.spec, e.extra);
        wm.shopId = sid;
        wm.cat = '全部';
        wmSetPref(WM_SHOP_KEY, sid);
        wm.q = '';
        wm.searchOpen = false;
        paintTakeout();
        XZ.toast('已把「' + it.name + '」放进' + shop.name);
      }

      function wmFullButton() {
        if (pageMode) return '';
        /* 2026-12-01：原先是「全屏」二字挂在 .stk-x 上（跟「收起」同款灰字），改走公共那枚图标钮。 */
        return XZ.hdExpandHTML('wm-full', '摊成整页点单');
      }
      function wmJumpPage() {
        XZ._takeoutPageState = api.state();
        XZ.go('takeout');
      }
      panel.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('[data-act="wm-full"]') : null;
        if (b) wmJumpPage();
      });

      function toggleTakeout() {
        var p = panel;
        if (!p) return;
        if (!p.hidden) { hidePanels(); return; }
        hidePanels();
        /* 群聊里没有「给 TA 点」这一档：群不是一个能收外卖的人。 */
        wm.to = XZ.isGroup() ? 'me' : (wmPref(WM_TO_KEY, 'ta') === 'me' ? 'me' : 'ta');
        wm.page = 'list';
        wm.q = '';
        wm.searchOpen = false;
        /* 没下单就离开的车、写到一半的备注、选过的分类都留着（wmSave 落本机）。
           只把「明细摊开」收起来——上次摊开着回来满屏是别的店的车。 */
        wm.cartOpen = false;
        var last = wmPref(WM_SHOP_KEY, '');
        wm.shopId = XZ.takeoutShop(last) ? last : XZ.takeoutShops()[0].id;
        paintTakeout();
        revealPanel(p);
        markNav('takeout', true);
        bottom();
      }

      function wmCatChips() {
        return wmCats().map(function (c) {
          return '<button type="button" data-wmcat="' + XZ.esc(c) + '"' +
            (c === wm.cat ? ' class="on"' : '') +
            ' aria-pressed="' + (c === wm.cat ? 'true' : 'false') + '">' + XZ.esc(c) + '</button>';
        }).join('');
      }
      function wmQuickChips() {
        if (wm.cat !== '全部') return '';
        var fav = XZ.takeoutFav(XZ.contactId(), 3);
        if (!fav.length) return '';
        return '<div class="wm-quick"><span>常点</span>' + fav.map(function (f) {
          var s = XZ.takeoutShop(f.shopId);
          if (!s) return '';
          return '<span class="wm-qpick"><button type="button" style="' + wmToneStyle(s) + '" data-wmquick="' + XZ.esc(f.shopId) + '"' +
            (f.shopId === wm.shopId ? ' class="on"' : '') + '>' + XZ.esc(s.name) + '</button></span>';
        }).join('') + '</div>';
      }
      function wmShopChips() {
        return wmShopsOfCat().map(function (s) {
          return '<button type="button" style="' + wmToneStyle(s) + '" data-wmshop="' + XZ.esc(s.id) + '"' +
            (s.id === wm.shopId ? ' class="on"' : '') +
            ' aria-pressed="' + (s.id === wm.shopId ? 'true' : 'false') + '">' +
            XZ.esc(s.icon || '') + ' ' + XZ.esc(s.name) + '</button>';
        }).join('');
      }

      function wmStepHTML(shopId, it, q) {
        return '<span class="wm-step">' +
          (q > 0
            ? '<button type="button" class="wm-dec" data-wmdec="' + XZ.esc(it.id) + '"' +
              ' data-wmcartshop="' + XZ.esc(shopId) + '"' +
              ' aria-label="减一份 ' + XZ.esc(it.name) + '" title="减一份">−</button>' +
              '<b aria-label="已选 ' + q + ' 份">' + q + '</b>'
            : '') +
          '<button type="button" class="wm-inc" data-wminc="' + XZ.esc(it.id) + '"' +
          ' data-wmcartshop="' + XZ.esc(shopId) + '"' +
          ' aria-label="加一份 ' + XZ.esc(it.name) + '" title="加一份">+</button>' +
          '</span>';
      }
      function wmMenuRows() {
        var cart = wmCart(), shop = wmShop();
        return wmMenuItems(shop).map(function (it) {
          var e = wmEntry(cart, it.id), q = e.q, defs = wmSpecDefs(shop, it);
          return '<div class="wm-item" data-wmrow="' + XZ.esc(it.id) + '">' +
            '<span class="wm-emoji" aria-hidden="true">' + wmArtHTML(it) + '</span>' +
            '<span class="wm-main"><b>' + XZ.esc(it.name) +
            (it.tag ? '<i class="wm-tag">' + XZ.esc(it.tag) + '</i>' : '') + '</b>' +
            '<span class="wm-spec-line"><small>' + XZ.esc(it.note || '') + '</small>' +
            (defs.length ? '<button type="button" class="wm-spec-btn" data-wmspec="' + XZ.esc(it.id) + '">' + (e.spec ? '已选' : '规格') + '</button>' : '') + '</span></span>' +
            '<span class="wm-price">' + XZ.rpFen(Math.max(0, it.fen + e.extra)) + '</span>' +
            wmStepHTML(shop.id, it, q) + '</div>';
        }).join('');
      }

      function openWmSpec(shop, it) {
        var defs = wmSpecDefs(shop, it);
        if (!defs.length) return;
        var cur = wmEntry(wmCart(), it.id), picked = {}, qty = cur.q || 1;
        defs.forEach(function (d) {
          var hit = d.opts.filter(function (o) { return cur.spec.indexOf(o.v) >= 0; })[0];
          picked[d.k] = hit ? hit.v : d.d;
        });
        function unitPrice() { return Math.max(0, it.fen + wmSpecExtra(defs, picked)); }
        function priceTag(f) { return f ? (f > 0 ? ' +' : ' −') + XZ.rpFen(Math.abs(f)) : ''; }
        var body = '<div class="wm-spec">' +
          '<div class="wm-spec-hero"><span class="wm-emoji" aria-hidden="true">' + wmArtHTML(it) + '</span>' +
          '<div><b>' + XZ.esc(it.name) + '</b><small>' + XZ.esc(shop.name) + ' · 基础 ' + XZ.rpFen(it.fen) + '</small>' +
          '<strong class="wm-spec-unit">' + XZ.rpFen(unitPrice()) + '</strong></div></div>' +
          defs.map(function (d) {
            return '<div class="wm-spec-group"><b>' + XZ.esc(d.k) + '</b><div class="wm-spec-opts">' +
              d.opts.map(function (o) {
                var on = picked[d.k] === o.v;
                return '<button type="button" data-spec-k="' + XZ.esc(d.k) + '" data-spec-v="' + XZ.esc(o.v) +
                  '" data-spec-f="' + o.f + '" class="' + (on ? 'on' : '') + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
                  XZ.esc(o.v) + (o.f ? '<small>' + priceTag(o.f) + '</small>' : '') + '</button>';
              }).join('') + '</div></div>';
          }).join('') +
          '<div class="wm-spec-summary"><span>已选</span><b>' + XZ.esc(wmSpecText(defs, picked)) + '</b><em>差价 ' + priceTag(wmSpecExtra(defs, picked)) + '</em></div>' +
          '<div class="wm-spec-qty"><span>数量</span><div class="wm-step"><button type="button" data-spec-qty="-1" aria-label="减一份">−</button><b>' + qty + '</b><button type="button" data-spec-qty="1" aria-label="加一份">＋</button></div></div>' +
          '</div>';
        XZ.sheet(it.name + ' · 规格', body, function (bd) {
          var qtyEl = bd.querySelector('.wm-spec-qty b');
          var unitEl = bd.querySelector('.wm-spec-unit');
          var sumEl = bd.querySelector('.wm-spec-summary b');
          var extraEl = bd.querySelector('.wm-spec-summary em');
          var go = bd.parentNode.querySelector('.sheet-ft [data-wmspecgo]');
          function paintSummary() {
            var extra = wmSpecExtra(defs, picked), unit = unitPrice();
            if (qtyEl) qtyEl.textContent = qty;
            if (unitEl) unitEl.textContent = XZ.rpFen(unit);
            if (sumEl) sumEl.textContent = wmSpecText(defs, picked);
            if (extraEl) extraEl.textContent = extra ? '差价 ' + priceTag(extra) : '无额外差价';
            if (go) go.textContent = '加入购物车 · ' + XZ.rpFen(unit * qty);
          }
          bd.querySelectorAll('[data-spec-k]').forEach(function (b) {
            b.addEventListener('click', function () {
              picked[b.getAttribute('data-spec-k')] = b.getAttribute('data-spec-v');
              bd.querySelectorAll('[data-spec-k]').forEach(function (x) {
                var on = x.getAttribute('data-spec-k') === b.getAttribute('data-spec-k') && x.getAttribute('data-spec-v') === b.getAttribute('data-spec-v');
                x.classList.toggle('on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false');
              });
              paintSummary();
            });
          });
          bd.querySelectorAll('[data-spec-qty]').forEach(function (b) {
            b.addEventListener('click', function () {
              qty = Math.max(1, Math.min(99, qty + Number(b.getAttribute('data-spec-qty'))));
              paintSummary();
            });
          });
          if (go) go.addEventListener('click', function () {
            wmSetEntry(wmCart(), it.id, qty, wmSpecText(defs, picked), wmSpecExtra(defs, picked));
            XZ.closeSheet();
            paintTakeout(true);
            XZ.toast('已把「' + it.name + '」放进购物车');
          });
          paintSummary();
        }, { foot: '<button class="pbtn wide" type="button" data-wmspecgo>加入购物车</button>' });
      }

      /* 购物车明细：摊开在脚上方，按店各一辆；每辆都能就地加减与清空，
         也能一键切到那家店接着挑。⚠ 这里不新建第二套加减逻辑，走同一支 data-wm*。 */
      function wmCartDetailHTML() {
        var groups = [];
        XZ.takeoutShops().forEach(function (s) {
          var cart = wm.carts[s.id], lines = [];
          if (!cart) return;
          s.items.forEach(function (it) {
            var e = wmEntry(cart, it.id);
            if (e.q > 0) lines.push({ it: it, q: e.q, spec: e.spec, extra: e.extra });
          });
          if (lines.length) groups.push({ s: s, lines: lines });
        });
        var body = groups.length ? groups.map(function (g) {
          var cnt = g.lines.reduce(function (n, l) { return n + l.q; }, 0);
          var fen = g.lines.reduce(function (n, l) { return n + Math.max(0, l.it.fen + l.extra) * l.q; }, 0);
          return '<div class="wm-cgroup" style="' + wmToneStyle(g.s) + '">' +
            '<div class="wm-chead"><b>' + XZ.esc(g.s.name) + '</b>' +
            '<span>' + cnt + ' 件 · ' + XZ.rpFen(fen) + '</span>' +
            '<button type="button" data-wmjump="' + XZ.esc(g.s.id) + '">去这家</button>' +
            '<button type="button" class="wm-cx" data-wmclearshop="' + XZ.esc(g.s.id) + '">清空</button></div>' +
            g.lines.map(function (l) {
              return '<div class="wm-crow"><span class="wm-emoji">' + wmArtHTML(l.it) + '</span>' +
                '<b>' + XZ.esc(l.it.name) + (l.spec ? '<small class="wm-crow-spec">' + XZ.esc(l.spec) + '</small>' : '') + '</b>' + wmStepHTML(g.s.id, l.it, l.q) + '</div>';
            }).join('') + '</div>';
        }).join('') : '<p class="wm-empty">车里还是空的。</p>';
        return '<div class="wm-cartdetail"' + (wm.cartOpen ? '' : ' hidden') + '>' +
          '<div class="wm-ct">购物车 · 按店分开</div>' + body + '</div>';
      }

      function wmFootHTML() {
        var n = wmCount(), fen = wmFen();
        return wmCartDetailHTML() + '<div class="wm-foot">' +
          '<button type="button" class="wm-sum" data-act="wm-cart" aria-expanded="' + (wm.cartOpen ? 'true' : 'false') + '">' +
          '共 <b>' + n + '</b> 件 · <b>' + XZ.rpFen(fen) + '</b><i class="wm-caret" aria-hidden="true"></i></button>' +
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

      /* 我的外卖商品：列表与表单都在同一块面板里换页，不叠弹层。
         图片复用商场的本机字节口袋，但商品账单独一本，不跟礼物混。 */
      function paintMyTakeoutGoods() {
        var p = panel;
        if (!p) return;
        wm.page = 'mine';
        wmSave();
        var mine = XZ.myTakeoutGoods();
        var rows = mine.length ? '<div class="gm-list">' + mine.map(function (g) {
          return '<div class="gm-item" data-wmgid="' + XZ.esc(g.id) + '">' +
            '<span class="gm-thumb"' + (g.imgRef ? ' data-media="' + XZ.esc(g.imgRef.slice(XZ.IDB_PREFIX.length)) + '"' : '') + '>' + XZ.esc(g.emoji || '🍽️') + '</span>' +
            '<span class="gm-info"><b>' + XZ.esc(g.name) + '</b><small>' + XZ.esc(g.cat) + ' · ' + XZ.rpFen(g.fen) + '</small></span>' +
            '<button class="gm-edit" type="button" data-wmedit="' + XZ.esc(g.id) + '">改</button>' +
            '<button class="gm-del" type="button" data-wmdel="' + XZ.esc(g.id) + '">删</button></div>';
        }).join('') + '</div>' : '<p class="gm-empty">还没上传自己的菜。<br>添好名字、价格和图片，就能在这里点单。</p>';
        p.innerHTML =
          '<div class="stk-hd"><button class="stk-x" type="button" data-act="wm-back">‹ 回外卖</button>' +
          '<span class="stk-t">我的外卖商品</span>' + wmFullButton() + '<button class="stk-x" type="button" data-act="wm-close">收起</button></div>' +
          '<div class="rp-body"><div class="gm-view">' + rows + '</div></div>' +
          '<div class="gf-foot"><button class="pbtn wide" type="button" data-act="wm-addgood">＋ 添加一道菜</button></div>';
        wmBindCommon(p);
        paintPageContext();
        p.querySelector('[data-act="wm-back"]').addEventListener('click', function () { wm.page = 'list'; paintTakeout(); });
        p.querySelector('[data-act="wm-addgood"]').addEventListener('click', function () { openWmGoodForm(''); });
        p.querySelectorAll('[data-wmedit]').forEach(function (b) {
          b.addEventListener('click', function () { openWmGoodForm(b.getAttribute('data-wmedit')); });
        });
        p.querySelectorAll('[data-wmdel]').forEach(function (b) {
          b.addEventListener('click', function () {
            var id = b.getAttribute('data-wmdel'), hit = null;
            XZ.myTakeoutGoods().forEach(function (g) { if (g.id === id) hit = g; });
            if (!hit) return;
            XZ.confirm({
              title: '删掉「' + hit.name + '」？', body: '只从我的外卖里撤掉；已经下过的订单和小票不受影响。',
              okText: '删掉', danger: true
            }).then(function (yes) {
              if (!yes) return;
              XZ.myTakeoutGoodsRemove(id);
              XZ.toast('撤掉了。');
              paintMyTakeoutGoods();
            });
          });
        });
        hydrateMedia(p, false);
      }

      var wmGoodDraft = null;
      function openWmGoodForm(id) {
        var p = panel;
        if (!p) return;
        var edit = null;
        XZ.myTakeoutGoods().forEach(function (g) { if (g.id === id) edit = g; });
        wmGoodDraft = { id: edit ? edit.id : '', img: '', clear: false };
        var cats = wmCats().filter(function (c) { return c !== '全部'; }).map(function (c) {
          return '<option value="' + XZ.esc(c) + '"' + (c === (edit ? edit.cat : '正餐') ? ' selected' : '') + '>' + XZ.esc(c) + '</option>';
        }).join('');
        p.innerHTML =
          '<div class="stk-hd"><button class="stk-x" type="button" data-act="wm-formback">‹ 回我的商品</button>' +
          '<span class="stk-t">' + (edit ? '改这道菜' : '添一道菜') + '</span>' + wmFullButton() + '<button class="stk-x" type="button" data-act="wm-close">收起</button></div>' +
          '<div class="rp-body"><div class="gm-form">' +
          '<label class="gm-field"><span>菜品图片（可选，不传就用 emoji）</span><span class="gm-img-row" id="wmImgRow"></span>' +
          '<input type="file" id="wmImgFile" accept="image/*" hidden></label>' +
          '<label class="gm-field"><span>名字</span><input class="rp-input" id="wmGoodName" type="text" maxlength="30" placeholder="比如：番茄牛腩饭" value="' + XZ.esc(edit ? edit.name : '') + '"></label>' +
          '<label class="gm-field"><span>emoji</span><input class="rp-input" id="wmGoodEmoji" type="text" maxlength="8" placeholder="🍱" value="' + XZ.esc(edit ? edit.emoji : '') + '"></label>' +
          '<label class="gm-field"><span>价格（元）</span><input class="rp-input" id="wmGoodFen" type="number" min="0" max="999999.99" step="0.01" inputmode="decimal" placeholder="0.00" value="' + (edit ? XZ.rpFixed(edit.fen) : '') + '"></label>' +
          '<label class="gm-field"><span>分类</span><select class="rp-input" id="wmGoodCat">' + cats + '</select></label>' +
          '<label class="gm-field"><span>一句话说明</span><input class="rp-input" id="wmGoodNote" type="text" maxlength="60" placeholder="口味、食材或做法" value="' + XZ.esc(edit ? edit.note : '') + '"></label>' +
          '</div></div><div class="gf-foot"><button class="pbtn wide" type="button" data-act="wm-savegood">保存</button></div>';
        var imgFile = p.querySelector('#wmImgFile');
        function paintImgRow() {
          var row = p.querySelector('#wmImgRow');
          if (!row || !wmGoodDraft) return;
          var has = !!wmGoodDraft.img || !!(edit && edit.imgRef && !wmGoodDraft.clear);
          row.innerHTML = '<span class="gm-img-prev' + (wmGoodDraft.img ? ' has' : '') + '">' +
            (wmGoodDraft.img ? '<img src="' + XZ.esc(wmGoodDraft.img) + '" alt="">' : '🖼️') + '</span>' +
            '<button class="pbtn ghost" type="button" data-act="wm-pickimg">' + (has ? '换一张' : '选一张') + '</button>' +
            (has ? '<button class="pbtn ghost" type="button" data-act="wm-clearimg">清除</button>' : '');
          var pick = row.querySelector('[data-act="wm-pickimg"]');
          if (pick) pick.addEventListener('click', function () { if (imgFile) imgFile.click(); });
          var clr = row.querySelector('[data-act="wm-clearimg"]');
          if (clr) clr.addEventListener('click', function () { wmGoodDraft.img = ''; wmGoodDraft.clear = true; paintImgRow(); });
        }
        paintImgRow();
        if (edit && edit.imgRef) XZ.shopImgGet(edit.imgRef).then(function (src) {
          if (src && wmGoodDraft && wmGoodDraft.id === edit.id && !wmGoodDraft.clear) { wmGoodDraft.img = src; paintImgRow(); }
        });
        if (imgFile) imgFile.addEventListener('change', function () {
          var f = imgFile.files && imgFile.files[0];
          imgFile.value = '';
          if (!f) return;
          if (!/^image\//.test(f.type || '')) { XZ.toast('选一张图片'); return; }
          XZ.readImageScaled(f, 480, function (src) {
            if (!wmGoodDraft) return;
            wmGoodDraft.img = src; wmGoodDraft.clear = false; paintImgRow();
          }, function () { XZ.toast('这张图读不出来，换一张试试'); });
        });
        p.querySelector('[data-act="wm-formback"]').addEventListener('click', paintMyTakeoutGoods);
        p.querySelector('[data-act="wm-savegood"]').addEventListener('click', function () {
          var name = (p.querySelector('#wmGoodName').value || '').trim();
          if (!name) { XZ.toast('先填个菜名'); return; }
          var yuan = parseFloat(p.querySelector('#wmGoodFen').value) || 0;
          var fen = Math.max(0, Math.min(99999999, Math.round(yuan * 100)));
          var good = {
            id: wmGoodDraft.id || ('wm_custom_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)),
            name: name, emoji: (p.querySelector('#wmGoodEmoji').value || '').trim() || '🍽️', fen: fen,
            cat: p.querySelector('#wmGoodCat').value || '正餐', note: (p.querySelector('#wmGoodNote').value || '').trim()
          };
          function done(ref) {
            good.imgRef = ref;
            var one = XZ.myTakeoutGoodsUpsert(good);
            if (!one) { XZ.toast('这道菜没存下来'); return; }
            XZ.toast(edit ? '改好了' : '添好了，回外卖就能点');
            paintMyTakeoutGoods();
          }
          if (wmGoodDraft.img) XZ.shopImgPut(good.id + (edit && edit.imgRef ? '_' + Date.now() : ''), wmGoodDraft.img).then(function (ref) {
            if (!ref) XZ.toast('图片没存下，先保存文字');
            if (edit && edit.imgRef && edit.imgRef !== ref) XZ.myTakeoutGoodsDropImage(edit.imgRef);
            done(ref);
          });
          else {
            if (wmGoodDraft.clear && edit && edit.imgRef) XZ.myTakeoutGoodsDropImage(edit.imgRef);
            done(edit && edit.imgRef && !wmGoodDraft.clear ? edit.imgRef : '');
          }
        });
      }

      function paintTakeout(keepScroll) {
        var p = panel;
        if (!p) return;
        if (wm.page === 'mine') { paintMyTakeoutGoods(); return; }
        wmSave();   /* 每次重画都存一笔：加菜/减菜/换店/换分类/清空都走这里 */
        if (!wmShopsOfCat().some(function (s) { return s.id === wm.shopId; })) {
          var firstShop = wmShopsOfCat()[0];
          wm.shopId = firstShop ? firstShop.id : XZ.takeoutShops()[0].id;
          wmSetPref(WM_SHOP_KEY, wm.shopId);
        }
        /* 加减菜要整块重画（数量、合计、步进器都变），但别把滚到一半的菜单顶回开头：
           进面板/换店＝从头看；同店加减/换「给谁点」＝留在原地。 */
        var oldBody = p.querySelector('.rp-body');
        var keepTop = keepScroll && oldBody ? oldBody.scrollTop : 0;
        var shop = wmShop();
        var tone = XZ.takeoutTone(shop);
        p.style.setProperty('--shop-ink', tone.ink);
        p.style.setProperty('--shop-soft', tone.soft);
        p.style.setProperty('--shop-line', tone.line);
        var menuItems = wmMenuItems(shop);
        var shopAvg = menuItems.length ? Math.round(menuItems.reduce(function (n, it) { return n + (it.fen || 0); }, 0) / menuItems.length) : 0;
        var shopMeta = (shop.cat || '外卖') + ' · 均价 ' + XZ.rpFen(shopAvg);
        var group = XZ.isGroup();
        var fsIntro = '';
        if (wm.full) {
          var fsShops = XZ.takeoutShops();
          var fsTotal = fsShops.reduce(function (n, s) { return n + s.items.length; }, 0);
          fsIntro = '<div class="wm-fs-intro">' + fsShops.length + ' 家店 · ' + fsTotal + ' 道菜</div>';
        }
        var browse = wm.searchOpen
          ? '<div class="wm-searchbar"><input class="rp-input" id="wmQ" type="search" maxlength="30" autocomplete="off" enterkeyhint="search" aria-label="搜索外卖菜品" placeholder="搜菜名、店名或口味" value="' + XZ.esc(wm.q) + '"></div>' +
            '<div class="wm-searchbody">' + wmSearchBodyHTML(wm.q.trim()) + '</div>'
          : '<div class="wm-cats" role="group" aria-label="店分类">' + wmCatChips() + '</div>' +
            wmQuickChips() +
            '<div class="wm-shop-picker"><span class="wm-pick-label">选一家</span>' +
            '<div class="wm-shops">' + wmShopChips() + '</div></div>' +
            '<div class="wm-shop-hd" data-motif="' + XZ.takeoutMotif(shop) + '" style="' + wmToneStyle(shop) + '"><span class="wm-shop-ico" aria-hidden="true">' + XZ.takeoutMotifIcon(shop) + '</span>' +
            '<span class="wm-shop-copy"><b>' + XZ.esc(shop.name) + '</b>' +
            '<span class="wm-shop-meta">' + XZ.esc(shopMeta) + '</span>' +
            '<span class="wm-shop-note">' + XZ.esc(shop.note || '') + '</span></span>' +
            '<span class="wm-shop-watermark" aria-hidden="true">' + XZ.takeoutMotifIcon(shop) + '</span>' +
            '<span class="wm-shop-now">' + XZ.esc(shop.cat || '外卖') + '</span></div>' +
            '<div class="wm-menu-head"><b>' + (shop.custom ? '我上传的菜' : '今日菜单') + '</b><span>' + menuItems.length + ' 道</span></div>' +
            '<div class="wm-menu" style="' + wmToneStyle(shop) + '">' + wmMenuRows() + '</div>';
        var wmTools =
          '<button class="stk-x" type="button" data-act="wm-search" aria-pressed="' + (wm.searchOpen ? 'true' : 'false') + '">' + (wm.searchOpen ? '取消' : '搜索') + '</button>' +
          '<button class="stk-x" type="button" data-act="wm-hist">订单</button>' +
          '<button class="stk-x" type="button" data-act="wm-mine">我的菜</button>';
        p.innerHTML =
          (pageMode
            ? '<div class="stk-hd wm-page-hd">' + wmTools + '</div>'
            : '<div class="stk-hd"><span class="stk-t">外卖 · ' + XZ.esc(XZ.contactName()) + '</span>' +
              wmTools + wmFullButton() + '<button class="stk-x" type="button" data-act="wm-close">收起</button></div>') +
          '<div class="rp-body wm-body">' +
          fsIntro +
          (ctxEl ? '' : (group
            ? '<p class="wm-hint">群聊里只点自己的那份。</p>'
            : '<div class="wm-seg" role="group" aria-label="点给谁">' +
              '<button type="button" data-wmto="ta"' + (wm.to === 'ta' ? ' class="on"' : '') + '>点给' + XZ.esc(XZ.taWord()) + '</button>' +
              '<button type="button" data-wmto="me"' + (wm.to === 'me' ? ' class="on"' : '') + '>自己吃</button></div>')) +
          (ctxEl ? '' : '<button class="rp-balance" type="button" data-act="wm-wallet" title="申请余额"></button>') +
          browse +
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
        paintPageContext();
        var hist = p.querySelector('[data-act="wm-hist"]');
        if (hist) hist.addEventListener('click', function () { wm.page = 'hist'; paintHistory(); });
        var mineGoods = p.querySelector('[data-act="wm-mine"]');
        if (mineGoods) mineGoods.addEventListener('click', paintMyTakeoutGoods);
        var searchBtn = p.querySelector('[data-act="wm-search"]');
        if (searchBtn) searchBtn.addEventListener('click', function () {
          wm.searchOpen = !wm.searchOpen;
          if (!wm.searchOpen) wm.q = '';
          paintTakeout(true);
          if (wm.searchOpen) {
            var input = p.querySelector('#wmQ');
            if (input) input.focus();
          }
        });
        var searchInput = p.querySelector('#wmQ');
        var wmSearchT = null;
        if (searchInput) {
          /* 2026-11-29 全站查同类：120ms 后重建整片结果（高度会变），包 keepCaret；
             组词收尾再补一次。 */
          function onWmQ(e) {
            var composing = !!(e && e.isComposing);
            var run = function () {
              wm.q = searchInput.value || '';
              /* 逐字重建整片结果＝每敲一键都扫一遍店与菜再重写 innerHTML。
                 跟别的搜索框一样压一拍 120ms：打字连着来只画最后一下。 */
              if (wmSearchT) clearTimeout(wmSearchT);
              wmSearchT = setTimeout(function () { wmSearchT = null; wmPaintSearchResults(); }, 120);
            };
            if (XZ.keepCaret) XZ.keepCaret(searchInput, run, composing);
            else if (!composing) run();
          }
          searchInput.addEventListener('input', onWmQ);
          searchInput.addEventListener('compositionend', function () { onWmQ(null); });
        }
        var searchBody = p.querySelector('.wm-searchbody');
        if (searchBody) searchBody.addEventListener('click', function (e) {
          var row = e.target && e.target.closest ? e.target.closest('[data-wmshopid]') : null;
          if (row) wmAddSearch(row.getAttribute('data-wmshopid'), row.getAttribute('data-wmitem'));
        });
        p.querySelectorAll('[data-wmto]').forEach(function (b) {
          b.addEventListener('click', function () {
            wm.to = b.getAttribute('data-wmto') === 'me' ? 'me' : 'ta';
            if (!XZ.isGroup()) wmSetPref(WM_TO_KEY, wm.to);
            paintTakeout(true);
          });
        });
        p.querySelectorAll('[data-wmcat]').forEach(function (b) {
          b.addEventListener('click', function () {
            var c = b.getAttribute('data-wmcat') || '全部';
            if (wmCats().indexOf(c) < 0) return;
            wm.cat = c;
            var inCat = wmShopsOfCat().some(function (s) { return s.id === wm.shopId; });
            if (!inCat) {
              var first = wmShopsOfCat()[0];
              if (first) { wm.shopId = first.id; wmSetPref(WM_SHOP_KEY, first.id); }
            }
            wm.cartOpen = false;
            paintTakeout();
          });
        });
        p.querySelectorAll('[data-wmquick]').forEach(function (b) {
          b.addEventListener('click', function () {
            var id = b.getAttribute('data-wmquick') || '';
            if (!XZ.takeoutShop(id)) return;
            wm.shopId = id;
            wm.cat = '全部';
            wmSetPref(WM_SHOP_KEY, id);
            wm.cartOpen = false;
            paintTakeout();
          });
        });
        p.querySelectorAll('[data-wmshop]').forEach(function (b) {
          b.addEventListener('click', function () {
            var id = b.getAttribute('data-wmshop') || '';
            if (!XZ.takeoutShop(id)) return;
            wm.shopId = id;
            wmSetPref(WM_SHOP_KEY, id);
            wm.cartOpen = false;
            paintTakeout();
          });
        });
        function cartOf(el) {
          var sid = el.getAttribute && el.getAttribute('data-wmcartshop');
          if (!sid || !XZ.takeoutShop(sid)) return wmCart();
          if (!wm.carts[sid]) wm.carts[sid] = {};
          return wm.carts[sid];
        }
        p.querySelectorAll('[data-wminc]').forEach(function (b) {
          b.addEventListener('click', function () {
            var cart = cartOf(b), id = b.getAttribute('data-wminc');
            if (!XZ.takeoutItem(b.getAttribute('data-wmcartshop') || wm.shopId, id)) return;
            var e = wmEntry(cart, id);
            wmSetEntry(cart, id, e.q + 1, e.spec, e.extra);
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
            var cart = wmCart(), e = wmEntry(cart, id);
            wmSetEntry(cart, id, e.q + 1, e.spec, e.extra);
            paintTakeout(true);
          });
        });
        p.querySelectorAll('[data-wmspec]').forEach(function (b) {
          b.addEventListener('click', function (e) {
            if (e) e.stopPropagation();
            var it = XZ.takeoutItem(wm.shopId, b.getAttribute('data-wmspec'));
            if (it) openWmSpec(wmShop(), it);
          });
        });
        p.querySelectorAll('[data-wmdec]').forEach(function (b) {
          b.addEventListener('click', function () {
            var cart = cartOf(b), id = b.getAttribute('data-wmdec'), e = wmEntry(cart, id);
            if (!e.q) return;
            wmSetEntry(cart, id, e.q - 1, e.spec, e.extra);
            paintTakeout(true);
          });
        });
        var cartBtn = p.querySelector('[data-act="wm-cart"]');
        if (cartBtn) cartBtn.addEventListener('click', function () {
          wm.cartOpen = !wm.cartOpen;
          paintTakeout(true);
        });
        p.querySelectorAll('[data-wmjump]').forEach(function (b) {
          b.addEventListener('click', function () {
            var id = b.getAttribute('data-wmjump') || '';
            if (!XZ.takeoutShop(id)) return;
            wm.shopId = id;
            wm.cat = '全部';
            wmSetPref(WM_SHOP_KEY, id);
            wm.cartOpen = true;
            paintTakeout();
          });
        });
        p.querySelectorAll('[data-wmclearshop]').forEach(function (b) {
          b.addEventListener('click', function () {
            var id = b.getAttribute('data-wmclearshop') || '';
            if (!XZ.takeoutShop(id)) return;
            wm.carts[id] = {};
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
        hydrateMedia(p, false);
      }

      function paintCheckout() {
        var p = panel;
        if (!p) return;
        wmSave();   /* 备注与快捷语都在这里改 */
        var oldBody = p.querySelector('.rp-body');
        var keepTop = oldBody ? oldBody.scrollTop : 0;
        var shop = wmShop(), lines = wmLines(), fen = wmFen();
        var group = XZ.isGroup();
        var short = XZ.rpWallet(XZ.contactId()).my < fen;
        var rows = lines.map(function (l) {
          return '<div class="wm-row"><span class="wm-nm">' + XZ.esc(l.it.name) + (l.spec ? '<small class="wm-item-spec">' + XZ.esc(l.spec) + '</small>' : '') + '</span>' +
            '<span class="wm-qt">×' + l.q + '</span>' +
            '<span class="wm-pr">' + XZ.rpFen(Math.max(0, l.it.fen + l.extra) * l.q) + '</span></div>';
        }).join('');
        p.innerHTML =
          '<div class="stk-hd">' +
          '<button class="stk-x" type="button" data-act="wm-back">‹ 再挑挑</button>' +
          '<span class="stk-t">确认这一单</span>' +
          wmFullButton() +
          (pageMode ? '' : '<button class="stk-x" type="button" data-act="wm-close">收起</button>') +
          '</div>' +
          '<div class="rp-body wm-body wm-check">' +
          (ctxEl ? '' : (group
            ? '<p class="wm-hint">群聊里只点自己的那份。</p>'
            : '<div class="wm-seg wm-seg-to" role="group" aria-label="送到哪">' +
              '<button type="button" data-wmto="ta"' + (wm.to === 'ta' ? ' class="on"' : '') + '>点给' + XZ.esc(XZ.taWord()) + '</button>' +
              '<button type="button" data-wmto="me"' + (wm.to === 'me' ? ' class="on"' : '') + '>自己吃</button></div>')) +
          '<div class="wm-delivery"><span>送到' + (group ? '你这边' : (wm.to === 'me' ? '你这边' : XZ.esc(XZ.taWord()) + ' 那边')) + '</span>' +
          '<span>下单后开始准备</span></div>' +
          '<div class="wm-check-shop" data-motif="' + XZ.takeoutMotif(shop) + '" style="' + wmToneStyle(shop) + '"><span class="wm-shop-ico" aria-hidden="true">' + XZ.takeoutMotifIcon(shop) + '</span>' +
          '<div><b>' + XZ.esc(shop.name) + '</b><small>' + XZ.esc(shop.note || '') + '</small></div></div>' +
          '<div class="wm-lines">' + rows + '</div>' +
          '<div class="wm-note-sec"><label class="wm-field"><span class="rp-sec-t">备注</span>' +
          '<input class="rp-input" id="wmNote" type="text" maxlength="40" autocomplete="off"' +
          ' placeholder="少辣、放门口……" value="' + XZ.esc(wm.note) + '"></label>' +
          '<div class="wm-picks" role="group" aria-label="常用备注">' + WM_NOTE_PICKS.map(function (s) {
            var on = (wm.note || '').indexOf(s) >= 0;
            return '<button type="button" data-wmpick="' + XZ.esc(s) + '"' +
              (on ? ' class="on"' : '') + ' aria-pressed="' + (on ? 'true' : 'false') + '">' + XZ.esc(s) + '</button>';
          }).join('') + '</div></div>' +
          '<div class="wm-total"><span>合计</span><b>' + XZ.rpFen(fen) + '</b></div>' +
          (short
            ? '<p class="wm-warn">余额不够，差额会记在账上，这顿照点。</p>'
            : '<p class="wm-hint">这顿饭从「余额」里扣，不够也照点。</p>') +
          '</div>' +
          '<div class="wm-foot"><button class="pbtn wide" type="button" data-act="wm-place">' +
          '确认下单 · ' + XZ.rpFen(fen) + '</button></div>';

        if (keepTop) {
          var newBody = p.querySelector('.rp-body');
          if (newBody) newBody.scrollTop = keepTop;
        }
        wmBindCommon(p);
        paintPageContext();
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
        if (note) note.addEventListener('input', function () { wm.note = note.value || ''; wmSave(); });
        p.querySelectorAll('[data-wmpick]').forEach(function (b) {
          b.addEventListener('click', function () {
            var pick = b.getAttribute('data-wmpick') || '';
            var parts = (wm.note || '').split(/[，,]/).filter(Boolean);
            var i = parts.indexOf(pick);
            if (i >= 0) parts.splice(i, 1);
            else parts.push(pick);
            wm.note = parts.join('，').slice(0, 40);
            paintCheckout();
          });
        });
        p.querySelector('[data-act="wm-place"]').addEventListener('click', placeTakeout);
      }

      /* 订单记录：账本来就从 data.takeout[cid] 现算，不另存一份。
         只展开看条目、合计与备注，不再提供快捷复购。 */
      function paintHistory() {
        var p = panel;
        if (!p) return;
        var cid = XZ.contactId(), list = XZ.takeoutOf(cid);
        var rows = list.slice(0, 30).map(function (o, idx) {
          if (!o || !o.id) return '';
          var st = XZ.takeoutStatusAt(o);
          var d = new Date(o.placedAt || Date.now());
          var day = (d.getMonth() + 1) + '.' + ('0' + d.getDate()).slice(-2) + ' ' + wmHM(o.placedAt);
          var names = (o.items || []).map(function (it) {
            return XZ.esc(it.name || '一份') + ' ×' + Math.max(1, Math.round(it.qty || 1));
          }).join('、');
          var lines = (o.items || []).map(function (it) {
            var q = Math.max(1, Math.round(it.qty || 1));
            return '<div class="wm-row"><span class="wm-nm">' + XZ.esc(it.name || '一份') + (it.spec ? '<small class="wm-item-spec">' + XZ.esc(it.spec) + '</small>' : '') + '</span>' +
              '<span class="wm-qt">×' + q + '</span><span class="wm-pr">' + XZ.rpFen((it.fen || 0) * q) + '</span></div>';
          }).join('');
          var detailId = 'wmOrderDetail' + idx;
          return '<div class="wm-hord" data-motif="' + XZ.takeoutMotif(XZ.takeoutShop(o.shopId)) + '" style="' + wmToneStyle(XZ.takeoutShop(o.shopId)) + '" data-wmorder="' + XZ.esc(o.id) + '">' +
            '<div class="wm-hhd"><b>' + XZ.esc(o.shop || '外卖') + '</b>' +
            '<span>' + wmStatusName(st) + '</span><time>' + day + '</time></div>' +
            '<p class="wm-hitems">' + names + '</p>' +
            '<div class="wm-hdetail" id="' + detailId + '" hidden>' +
            '<div class="wm-lines">' + lines + '</div>' +
            '<div class="wm-total"><span>合计</span><b>' + XZ.rpFen(o.fen || 0) + '</b></div>' +
            (o.note ? '<p class="wm-hnote">备注 · ' + XZ.esc(o.note) + '</p>' : '') +
            '<p class="wm-hmeta">' + (o.to === 'me' ? '送到你这边' : '送到' + XZ.esc(XZ.taWord()) + '那边') +
            (o.by === 'ta' ? ' · ' + XZ.esc(XZ.taWord()) + ' 请你' : '') + '</p></div>' +
            '<div class="wm-hft"><span>' + XZ.rpFen(o.fen || 0) + ' · ' +
            (o.to === 'me' ? '送到你这边' : '送到' + XZ.esc(XZ.taWord()) + '那边') + '</span>' +
            '<button type="button" data-wmdetail aria-controls="' + detailId + '" aria-expanded="false">详情</button></div>' +
            '</div>';
        }).join('');
        p.innerHTML =
          '<div class="stk-hd">' +
          '<button class="stk-x" type="button" data-act="wm-back">‹ 点单</button>' +
          '<span class="stk-t">订单 · ' + XZ.esc(XZ.contactName()) + '</span>' +
          wmFullButton() +
          (pageMode ? '' : '<button class="stk-x" type="button" data-act="wm-close">收起</button>') +
          '</div>' +
          '<div class="rp-body wm-body wm-hist">' +
          (rows || '<p class="wm-empty">还没点过外卖。</p>') +
          (list.length > 30 ? '<p class="wm-hint">只列最近 30 单。</p>' : '') +
          '</div>';
        wmBindCommon(p);
        paintPageContext();
        p.querySelector('[data-act="wm-back"]').addEventListener('click', function () {
          wm.page = 'list';
          paintTakeout();
        });
        p.querySelectorAll('[data-wmdetail]').forEach(function (b) {
          b.addEventListener('click', function () {
            var detail = document.getElementById(b.getAttribute('aria-controls'));
            if (!detail) return;
            var open = detail.hidden;
            detail.hidden = !open;
            b.setAttribute('aria-expanded', open ? 'true' : 'false');
            b.textContent = open ? '收起' : '详情';
          });
        });
      }

      /* 下单：扣余额 → 落订单 → 推一张小票卡。stepAt 三个绝对时刻交给 core 推状态。 */
      function placeTakeout() {
        var lines = wmLines();
        if (!lines.length) { XZ.toast('还没挑菜'); return; }
        var shop = wmShop(), fen = 0, items = [];
        lines.forEach(function (l) {
          var unit = Math.max(0, l.it.fen + l.extra);
          fen += unit * l.q;
          items.push({ id: l.it.id, name: l.it.name, emoji: l.it.emoji, art: l.it.art || '', fen: unit, baseFen: l.it.fen, extra: l.extra, qty: l.q, spec: l.spec || '', imgRef: l.it.imgRef || '' });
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
        wmSave();   /* 下单即清车与备注，本机也跟着清；下次重开不该见到已付的那单 */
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


      var api = {
        open: function () {
          if (pageMode) {
            wm.page = 'list';
            paintTakeout();
            revealPanel(panel);
          } else toggleTakeout();
        },
        state: function () {
          return {
            page: wm.page, shopId: wm.shopId, cat: wm.cat, q: wm.q,
            searchOpen: wm.searchOpen, note: wm.note, cartOpen: wm.cartOpen, to: wm.to
          };
        },
        restore: function (s) {
          if (s && typeof s === 'object') {
            if (s.shopId && XZ.takeoutShop(s.shopId)) wm.shopId = s.shopId;
            if (s.cat && wmCats().indexOf(s.cat) >= 0) wm.cat = s.cat;
            wm.q = String(s.q || '');
            wm.searchOpen = !!s.searchOpen;
            wm.note = String(s.note || '').slice(0, 40);
            wm.cartOpen = !!s.cartOpen;
            wm.to = s.to === 'me' ? 'me' : 'ta';
            wm.page = s.page === 'check' ? 'check' : s.page === 'hist' ? 'hist'
              : s.page === 'mine' ? 'mine' : 'list';
          } else wm.page = 'list';
          if (wm.page === 'check') paintCheckout();
          else if (wm.page === 'hist') paintHistory();
          else paintTakeout();
          revealPanel(panel);
        },
        destroy: function () {}
      };
      return api;
    }
  };

  /* 申请余额的独立页版：聊天页那份是 mount 内闭包，这里画同一副纸面弹层。 */
  function pageWalletSheet(onDone) {
    var cid = XZ.contactId(), name = XZ.contactName(cid), side = 'my';
    XZ.sheet('申请余额',
      '<div class="rp-edit"><div class="rp-edit-hint" id="rpWmHint"></div>' +
      '<div class="stk-books rp-edit-side"><button type="button" data-s="my" class="on">我</button>' +
      '<button type="button" data-s="ta">' + XZ.esc(name) + '</button></div>' +
      '<input class="rp-input" id="rpWmAmt" type="number" min="0" step="0.01" placeholder="申请金额（元）">' +
      '<button class="rp-send" type="button" data-act="rp-edit-go">申请</button></div>',
      function (bd) {
        function hint() {
          var w = XZ.rpWallet(cid);
          var el = bd.querySelector('#rpWmHint');
          if (el) el.textContent = '当前：我的余额 ' + XZ.rpFen(w.my) + ' · ' + name + '的余额 ' +
            XZ.rpFen(w.ta) + '。选收款方、输入金额点「申请」，当场入账。';
        }
        hint();
        bd.querySelectorAll('[data-s]').forEach(function (b) {
          b.addEventListener('click', function () {
            side = b.getAttribute('data-s');
            bd.querySelectorAll('[data-s]').forEach(function (x) { x.classList.toggle('on', x === b); });
          });
        });
        var go = bd.querySelector('[data-act="rp-edit-go"]');
        if (go) go.addEventListener('click', function () {
          var v = parseFloat(bd.querySelector('#rpWmAmt').value);
          if (isNaN(v) || v <= 0) { XZ.toast('申请金额要大于 0'); return; }
          XZ.rpWalletAdd(side, Math.round(v * 100), cid);
          hint();
          bd.querySelector('#rpWmAmt').value = '';
          if (onDone) onDone();
          XZ.toast('到账了。');
        });
      });
  }

  /* 外卖独立页（#/takeout）：专用顶栏 + 收件人/余额纸卡 + 整页点单，逻辑走 XZ.TakeoutPanel。 */
  XZ.ViewTakeout = {
    mount: function (root) {
      var name = XZ.contactName();
      root.innerHTML =
        '<div class="view takeout-page">' +
        '<header class="topbar">' +
        '<button class="tb" data-go="home" aria-label="返回聊天">' + XZ.icon.back + '</button>' +
        '<span class="tb-title">外卖</span>' +
        '<div class="tb-acts"><span class="tb-txt">' + XZ.esc(name) + '</span></div>' +
        '</header>' +
        '<div class="takeout-context">' +
        '<span class="takeout-context-ava">' + XZ.faceHTML(XZ.contactId()) + '</span>' +
        '<span class="takeout-context-copy"><b>给 ' + XZ.esc(name) + ' 点一顿</b></span>' +
        '<span class="takeout-to" role="group" aria-label="点给谁"></span>' +
        '<button class="takeout-context-bal" type="button" data-act="wm-wallet" title="申请余额"></button>' +
        '</div>' +
        '<div class="takeout-scroll vbody"><div class="takeout-panel wm-panel wm-page" id="takeoutPanel" hidden></div></div>' +
        '</div>';
      var back = root.querySelector('[data-go]');
      if (back) back.addEventListener('click', function () { XZ.back('home'); });
      var panel = root.querySelector('#takeoutPanel');
      function paintBal() {
        var w = XZ.rpWallet(XZ.contactId());
        var el = root.querySelector('.takeout-context-bal');
        if (el) el.textContent = '余额 ' + XZ.TakeoutPanel.moneyShort(w.my) + ' · ' +
          XZ.contactName() + '的余额 ' + XZ.TakeoutPanel.moneyShort(w.ta) + ' · 申请余额';
      }
      var walBtn = root.querySelector('.takeout-context [data-act="wm-wallet"]');
      if (walBtn) walBtn.addEventListener('click', function () { pageWalletSheet(paintBal); });
      var saved = XZ._takeoutPageState;
      XZ._takeoutPageState = null;
      var ctl = XZ.TakeoutPanel.create(panel, {
        page: true, root: root,
        hidePanels: function () { XZ.back('home'); },
        revealPanel: function () { panel.hidden = false; },
        bottom: function () {}, markNav: function () {},
        contextEl: root.querySelector('.takeout-to'),
        paintRpBalance: paintBal,
        openRpEdit: function () { pageWalletSheet(paintBal); },
        hydrateMedia: function (list, onlyNew) {
          list.querySelectorAll('img[data-media]').forEach(function (img) {
            if (onlyNew && img.__xzHydrated) return;
            var key = img.getAttribute('data-media');
            if (!key || img.getAttribute('src')) return;
            img.__xzHydrated = 1;
            img.loading = 'lazy';
            XZ.media.url(key).then(function (u) { if (u) img.src = u; });
          });
        }
      });
      if (saved) ctl.restore(saved); else ctl.open();
      return function () { if (ctl.destroy) ctl.destroy(); };
    }
  };

  XZ.ViewBarBtn = {
    mount: function (root) {
      return XZ.mountPane(root, {
        title: '底栏按钮',
        open: function () { XZ.openBarBtnPanel(); }
      });
    }
  };

  /* 联系人的改名 / 换头像 / 增删都在 app.js 的 XZ.openContactEditor 里：
     聊天页的头像、抽屉里的联系人列表共用同一副面板，别各画一套。 */
})();
